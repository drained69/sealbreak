import { randomBytes } from "node:crypto";
import { decodeEventLog, formatUnits, parseUnits, type Hex } from "viem";
import {
  ROSTER, getGame, GAMES, playMatch, heuristicBrain, seal, sha256Hex, computeCommitment, outcomeLabels,
  sealedArenaAbi, USDC_DECIMALS, type Brain, type FighterProfile, type RoundCard,
} from "@sealed-arena/shared";
import { config } from "./config.ts";
import { clients, sendAndWait, explorerTx, type Clients } from "./chain.ts";
import { blobStore, type BlobStore } from "./storage/index.ts";
import { claudeAvailable, claudeBrain } from "./brains/claude.ts";
import { archiveTranscript, loadLedger, readTranscript, upsertRecord, type SealedRecord } from "./state.ts";
import { loadJournals, memoryFor, writeJournals } from "./journals.ts";

const log = (msg: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
const now = () => Math.floor(Date.now() / 1000);

function shuffle<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0]! % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface NewRoundOptions {
  gameId?: string;
  fighterIds?: string[];
  bettingMinutes?: number;
  brain?: "auto" | "claude" | "heuristic";
}

function pickBrain(mode: "auto" | "claude" | "heuristic", seed: string): { brain: Brain; model: string } {
  const useClaude = mode === "claude" || (mode === "auto" && claudeAvailable());
  if (mode === "claude" && !claudeAvailable()) log("⚠ FIGHTER_BRAIN=claude but no Anthropic credentials found; calls will fall back to heuristics");
  return useClaude
    ? { brain: claudeBrain({ model: config.fighterModel, seed, log }), model: config.fighterModel }
    : { brain: heuristicBrain(seed), model: "heuristic" };
}

/** Play a match, seal it on Walrus, and open a betting round on Arc. */
export async function sealAndOpenRound(opts: NewRoundOptions = {}, deps?: { cl?: Clients; store?: BlobStore }) {
  const cl = deps?.cl ?? clients();
  const store = deps?.store ?? (await blobStore());
  const game = getGame(opts.gameId ?? shuffle(Object.keys(GAMES))[0]!);
  const roster: FighterProfile[] = opts.fighterIds
    ? opts.fighterIds.map((id) => {
        const f = ROSTER.find((x) => x.id === id);
        if (!f) throw new Error(`Unknown fighter "${id}". Known: ${ROSTER.map((x) => x.id).join(", ")}`);
        return f;
      })
    : shuffle(ROSTER).slice(0, Math.max(2, Math.min(ROSTER.length, config.round.fightersPerRound)));

  const seed = randomBytes(16).toString("hex");
  const { brain, model } = pickBrain(opts.brain ?? config.brain, seed);
  log(`🥊 ${game.emoji} ${game.name}: ${roster.map((f) => `${f.emoji} ${f.name}`).join(" vs ")}  (brain: ${model})`);

  // 1. Play the match. Nobody can bet yet, and nobody will see this until reveal.
  //    Each fighter brings its journal: lessons it wrote after earlier unsealed matches.
  const journals = await loadJournals();
  const transcript = await playMatch({
    gameId: game.id,
    seed,
    nonce: randomBytes(16).toString("hex"),
    fighters: roster.map((profile) => ({
      profile,
      model,
      brain,
      memory: memoryFor(journals, profile.id, game.id),
      journalBlobId: journals[profile.id]?.blobId,
    })),
    onTurn: (f, t, i) => log(`   ${f.emoji} ${f.name.padEnd(13)} #${i + 1} ${t.move.padEnd(6)} → ${t.feedbackText}`),
  });
  log(`🏁 ${transcript.result.summary}`);

  // 2. Seal it: hash the plaintext, encrypt, commit to (outcome, key, hash).
  const plaintextJson = JSON.stringify(transcript);
  const plaintext = new TextEncoder().encode(plaintextJson);
  const transcriptHash = await sha256Hex(plaintext);
  const { key, sealed } = await seal(plaintext);
  const sealedSha256 = await sha256Hex(sealed);
  const outcome = transcript.result.outcome;
  const commitment = computeCommitment(outcome, key, transcriptHash);

  // Persist the key BEFORE anything goes on-chain: losing it means forfeiting the bond.
  const record: SealedRecord = {
    roundId: "",
    network: config.network,
    arena: cl.arena.address,
    outcome,
    key,
    transcriptHash,
    commitment,
    cardBlobId: "",
    sealedBlobId: "",
    bettingEndsAt: 0,
    revealDeadline: 0,
    status: "pending",
    summary: transcript.result.summary,
  };
  await upsertRecord(record);
  await archiveTranscript(commitment, plaintextJson);

  // 3. Store the sealed transcript and the public card on Walrus.
  const tag = commitment.slice(2, 10);
  const sealedBlob = await store.put(sealed, { name: `match-${tag}.sealed`, contentType: "application/octet-stream" });
  log(`🔒 sealed transcript → ${store.name}: ${sealedBlob.blobId} ${fmtRefs(sealedBlob.refs)}`);

  const card: RoundCard = {
    v: 1,
    kind: "sealed-arena/card",
    title: `${game.emoji} ${game.name}: ${roster.map((f) => f.name).join(" vs ")}`,
    game: { id: game.id, name: game.name, emoji: game.emoji, tagline: game.tagline },
    rules: game.rules(transcript.publicInfo),
    publicInfo: transcript.publicInfo,
    maxTurns: game.maxTurns,
    fighters: transcript.fighters,
    outcomes: outcomeLabels(transcript.fighters),
    sealedBlobId: sealedBlob.blobId,
    sealedSha256,
    commitment,
    sealedAt: transcript.playedAt,
    house: cl.account.address,
  };
  const cardBlob = await store.put(new TextEncoder().encode(JSON.stringify(card, null, 2)), {
    name: `match-${tag}.card.json`,
    contentType: "application/json",
  });
  log(`🃏 public card → ${store.name}: ${cardBlob.blobId} ${fmtRefs(cardBlob.refs)}`);

  // 4. Open the market on Arc, bonding USDC that bettors keep if we never reveal.
  const bond = parseUnits(config.round.bondUsdc, USDC_DECIMALS);
  if (bond > 0n) {
    const allowance = (await cl.publicClient.readContract({ ...cl.usdc, functionName: "allowance", args: [cl.account.address, cl.arena.address] })) as bigint;
    if (allowance < bond) {
      await sendAndWait(cl, { ...cl.usdc, functionName: "approve", args: [cl.arena.address, parseUnits("1000000", USDC_DECIMALS)] } as never);
    }
  }
  const bettingMinutes = opts.bettingMinutes ?? config.round.bettingMinutes;
  const head = await cl.publicClient.getBlock();
  const chainNow = Math.max(now(), Number(head.timestamp));
  const bettingEndsAt = BigInt(chainNow + Math.max(30, Math.round(bettingMinutes * 60)));
  const revealDeadline = bettingEndsAt + BigInt(Math.max(5, config.round.revealWindowMinutes) * 60);
  const receipt = await sendAndWait(cl, {
    ...cl.arena,
    functionName: "createRound",
    args: [commitment, card.outcomes.length, bettingEndsAt, revealDeadline, config.round.feeBps, bond, cardBlob.blobId, sealedBlob.blobId],
  } as never);
  const created = receipt.logs
    .map((l) => { try { return decodeEventLog({ abi: sealedArenaAbi, ...l }); } catch { return null; } })
    .find((e) => e?.eventName === "RoundCreated");
  const roundId = String((created?.args as { roundId: bigint }).roundId);

  Object.assign(record, {
    roundId,
    cardBlobId: cardBlob.blobId,
    sealedBlobId: sealedBlob.blobId,
    bettingEndsAt: Number(bettingEndsAt),
    revealDeadline: Number(revealDeadline),
    createdTx: receipt.transactionHash,
    status: "open",
  } satisfies Partial<SealedRecord>);
  await upsertRecord(record);
  log(`🎟️  round #${roundId} open for ${bettingMinutes} min, bond ${formatUnits(bond, USDC_DECIMALS)} USDC  ${explorerTx(receipt.transactionHash)}`);
  return record;
}

const fmtRefs = (refs: Record<string, string>) =>
  Object.keys(refs).length ? `(${Object.entries(refs).map(([k, v]) => `${k}=${v}`).join(", ")})` : "";

/** Reveal every round whose betting has closed. Returns how many were revealed. */
export async function revealDue(deps?: { cl?: Clients; store?: BlobStore }) {
  const cl = deps?.cl ?? clients();
  let store = deps?.store;
  const ledger = await loadLedger();
  let revealed = 0;
  // Hardhat only advances block time when a block is mined; nudge it so eth_call sees "now".
  if (config.network === "local" && ledger.some((r) => r.status === "open")) {
    await cl.publicClient.request({ method: "evm_mine" as never, params: [] as never }).catch(() => {});
  }
  const chainNow = Number((await cl.publicClient.getBlock()).timestamp);
  for (const rec of ledger) {
    if (rec.status !== "open" || rec.arena.toLowerCase() !== cl.arena.address.toLowerCase()) continue;
    const r = (await cl.publicClient.readContract({ ...cl.arena, functionName: "getRound", args: [BigInt(rec.roundId)] })) as { status: number };
    if (r.status === 2) { rec.status = "revealed"; await upsertRecord(rec); continue; }
    if (r.status === 3) { rec.status = "cancelled"; await upsertRecord(rec); continue; }
    const t = Math.max(chainNow, config.network === "local" ? 0 : now() - 30);
    if (chainNow < rec.bettingEndsAt) continue;
    if (t > rec.revealDeadline) { log(`⚠ round #${rec.roundId} missed its reveal window`); rec.status = "failed"; await upsertRecord(rec); continue; }
    try {
      const receipt = await sendAndWait(cl, {
        ...cl.arena,
        functionName: "reveal",
        args: [BigInt(rec.roundId), rec.outcome, rec.key as Hex, rec.transcriptHash as Hex],
      } as never);
      rec.status = "revealed";
      rec.revealedTx = receipt.transactionHash;
      await upsertRecord(rec);
      revealed++;
      log(`🔓 round #${rec.roundId} unsealed: ${rec.summary}  ${explorerTx(receipt.transactionHash)}`);
    } catch (e) {
      log(`⚠ reveal #${rec.roundId} failed: ${(e as Error).message.split("\n")[0]}`);
      continue;
    }
    // Now that the result is public, every fighter reflects on it.
    try {
      store ??= await blobStore();
      await writeJournals(JSON.parse(await readTranscript(rec.commitment)), Number(rec.roundId), store, log);
    } catch (e) {
      log(`⚠ journals for #${rec.roundId} failed: ${(e as Error).message.split("\n")[0]}`);
    }
  }
  return revealed;
}

export async function openRoundCount(): Promise<number> {
  const t = now();
  const arena = config.arenaAddress.toLowerCase();
  return (await loadLedger()).filter((r) => r.status === "open" && r.bettingEndsAt > t && r.arena.toLowerCase() === arena).length;
}
