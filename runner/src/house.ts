import { randomBytes, randomInt } from "node:crypto";
import { decodeEventLog, formatUnits, parseUnits, type Hex } from "viem";
import {
  ROSTER, getGame, GAMES, playMatch, heuristicBrain, seal, sha256Hex, computeCommitment, outcomeLabels, fighterKey,
  bundleOutcomes, sealbreakAbi, USDC_DECIMALS, type Brain, type Bundle, type CoachTip, type FighterProfile, type RoundCard,
} from "@sealbreak/shared";
import { config, type BrainMode } from "./config.ts";
import { clients, sendAndWait, explorerTx, type Clients } from "./chain.ts";
import { blobStore, type BlobStore } from "./storage/index.ts";
import { claudeAvailable, claudeBrain } from "./brains/claude.ts";
import { geminiAvailable, geminiBrain } from "./brains/gemini.ts";
import { archiveTranscript, loadLedger, readTranscript, upsertRecord, type SealedRecord } from "./state.ts";
import { loadJournals, memoryFor, writeJournals } from "./journals.ts";

const log = (msg: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Unbiased Fisher-Yates shuffle using the OS CSPRNG. */
function shuffle<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export interface NewRoundOptions {
  /** Force every sealed match to this game (default: a random game per match). */
  gameId?: string;
  fighterIds?: string[];
  matches?: number;
  bettingMinutes?: number;
  brain?: BrainMode;
}

type Provider = "claude" | "gemini" | "heuristic";

/**
 * Which model plays each fighter this round. "mixed" (and "auto" with both keys) splits the line-up
 * between Claude and Gemini as evenly as possible and then shuffles who gets which, so neither a
 * fighter's identity nor its position in the line-up says which model is playing it. The choice is
 * fixed for the whole round, so each fighter keeps one brain across its matches. The public card
 * never names the model.
 */
function assignProviders(mode: BrainMode, n: number): Provider[] {
  const claude = claudeAvailable(), gemini = geminiAvailable();
  const resolved: BrainMode = mode !== "auto" ? mode
    : claude && gemini ? "mixed" : claude ? "claude" : gemini ? "gemini" : "heuristic";
  if (resolved === "mixed") {
    const first: Provider = randomInt(2) ? "claude" : "gemini";
    const second: Provider = first === "claude" ? "gemini" : "claude";
    return shuffle(Array.from({ length: n }, (_, i) => (i % 2 === 0 ? first : second)));
  }
  return Array.from({ length: n }, () => resolved as Provider);
}

function brainFor(p: Provider, seed: string): { brain: Brain; model: string } {
  return p === "claude" ? { brain: claudeBrain({ model: config.fighterModel, seed, log }), model: config.fighterModel }
    : p === "gemini" ? { brain: geminiBrain({ model: config.geminiModel, seed, log }), model: config.geminiModel }
    : { brain: heuristicBrain(seed), model: "heuristic" };
}

interface TipRow { id: bigint; coach: Hex; roundId: bigint; fighterId: Hex; amount: bigint; text: string }

async function readTip(cl: Clients, id: bigint): Promise<TipRow> {
  const t = (await cl.publicClient.readContract({ ...cl.arena, functionName: "getTip", args: [id] })) as Omit<TipRow, "id">;
  return { ...t, id };
}

/** Unused coaching tips for these fighters, biggest stakes first, up to TIPS_PER_FIGHTER each. */
export async function openTips(cl: Clients, roster: FighterProfile[], scan = 500): Promise<CoachTip[]> {
  const perFighter = config.round.tipsPerFighter;
  if (perFighter === 0) return [];
  const count = (await cl.publicClient.readContract({ ...cl.arena, functionName: "tipCount" })) as bigint;
  const keys = new Map(roster.map((f) => [fighterKey(f.id).toLowerCase(), f.id]));
  const rows: TipRow[] = [];
  for (let id = count; id >= 1n && id > count - BigInt(scan); id--) {
    const t = await readTip(cl, id);
    if (t.roundId === 0n && keys.has(t.fighterId.toLowerCase()) && t.coach.toLowerCase() !== cl.account.address.toLowerCase()) rows.push(t);
  }
  const out: CoachTip[] = [];
  for (const f of roster) {
    rows
      .filter((t) => keys.get(t.fighterId.toLowerCase()) === f.id)
      .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : Number(a.id - b.id)))
      .slice(0, perFighter)
      .forEach((t) => out.push({ tipId: Number(t.id), fighterId: f.id, coach: t.coach, amount: String(t.amount), text: t.text }));
  }
  return out.slice(0, 24); // MAX_TIPS_PER_ROUND
}

/**
 * Play a bundle of matches between the same fighters, seal it on Walrus, and
 * open a betting round on Arc. After betting closes, an Arc block hash picks
 * which match counts, so even the house doesn't know the deciding result.
 */
export async function sealAndOpenRound(opts: NewRoundOptions = {}, deps?: { cl?: Clients; store?: BlobStore }) {
  const cl = deps?.cl ?? clients();
  const store = deps?.store ?? (await blobStore());
  const roster: FighterProfile[] = opts.fighterIds
    ? opts.fighterIds.map((id) => {
        const f = ROSTER.find((x) => x.id === id);
        if (!f) throw new Error(`Unknown fighter "${id}". Known: ${ROSTER.map((x) => x.id).join(", ")}`);
        return f;
      })
    : shuffle(ROSTER).slice(0, Math.max(2, Math.min(ROSTER.length, config.round.fightersPerRound)));
  const k = Math.max(1, Math.min(8, opts.matches ?? config.round.matchesPerRound));
  if (opts.gameId) getGame(opts.gameId);
  // Mix the games so different fighters' styles get their chance: each game appears once before any repeats.
  const order = shuffle(Object.keys(GAMES));
  const gameIds = shuffle(Array.from({ length: k }, (_, i) => opts.gameId ?? order[i % order.length]!));

  // 0. Coaching: tips staked on Arc for these fighters. Their stakes become bets once the round opens.
  const coaching = await openTips(cl, roster);
  const tipsFor = (id: string) =>
    coaching.filter((c) => c.fighterId === id).map((c) => ({ text: c.text, amount: Number(formatUnits(BigInt(c.amount), USDC_DECIMALS)) }));
  for (const c of coaching) log(`📣 coach ${c.coach.slice(0, 8)}… → ${c.fighterId} (${formatUnits(BigInt(c.amount), USDC_DECIMALS)} USDC): "${c.text}"`);

  const brainMode = opts.brain ?? config.brain;
  const providers = assignProviders(brainMode, roster.length);
  if (providers.includes("claude") && !claudeAvailable()) log("⚠ Claude fighters but no Anthropic credentials found; their turns will fall back to heuristics");
  if (providers.includes("gemini") && !geminiAvailable()) log("⚠ Gemini fighters but no GEMINI_API_KEY found; their turns will fall back to heuristics");
  log(`🥊 ${k} sealed match${k === 1 ? "" : "es"}: ${roster.map((f) => `${f.emoji} ${f.name}`).join(" vs ")}  [${gameIds.map((g) => getGame(g).emoji).join(" ")}]`);

  // 1. Play every match. Nobody can bet yet, and nobody will see these until reveal.
  //    Each fighter brings its journal (its memory) and its coaches' tips.
  const journals = await loadJournals();
  const matches = await Promise.all(
    gameIds.map((gameId, i) => {
      const seed = randomBytes(16).toString("hex");
      return playMatch({
        gameId,
        seed,
        nonce: randomBytes(16).toString("hex"),
        fighters: roster.map((profile, fi) => {
          const b = brainFor(providers[fi]!, seed);
          return {
          profile,
          model: b.model,
          brain: b.brain,
          memory: memoryFor(journals, profile.id, gameId),
          coaching: tipsFor(profile.id),
          journalBlobId: journals[profile.id]?.blobId,
          };
        }),
        onTurn: k === 1 ? (f, t, n) => log(`   ${f.emoji} ${f.name.padEnd(13)} #${n + 1} ${t.move.padEnd(6)} → ${t.feedbackText}`) : undefined,
      }).then((m) => (log(`🏁 match ${i + 1}/${k} ${getGame(gameId).emoji} ${m.result.summary}`), m));
    }),
  );
  // Label each fighter with what actually played. If an AI never made a single move for a fighter
  // (bad key, outage), the card and replays say "built-in brain" rather than the model it was assigned.
  const aiPlayed = (m: (typeof matches)[number], id: string) => m.attempts.find((x) => x.fighterId === id)?.turns.some((t) => t.brain === "llm") ?? false;
  const bundleFighters = matches[0]!.fighters.map((f) => ({ ...f, model: matches.some((m) => aiPlayed(m, f.id)) ? f.model : "heuristic" }));
  for (const m of matches) for (const f of m.fighters) if (!aiPlayed(m, f.id)) f.model = "heuristic";
  const fellBack = bundleFighters.filter((f, i) => f.model === "heuristic" && providers[i] !== "heuristic");
  const model = [...new Set(bundleFighters.map((f) => f.model))].join(" vs ");
  if (fellBack.length) log(`⚠ no AI moves for ${fellBack.map((f) => f.name).join(", ")}: labelled "built-in brain" on the card`);
  const bundle: Bundle = {
    v: 2,
    kind: "sealbreak/bundle",
    nonce: randomBytes(16).toString("hex"),
    fighters: bundleFighters,
    coaching,
    matches,
    playedAt: new Date().toISOString(),
  };

  // 2. Seal it: hash the plaintext, encrypt, commit to (every outcome, key, hash).
  const plaintextJson = JSON.stringify(bundle);
  const plaintext = new TextEncoder().encode(plaintextJson);
  const transcriptHash = await sha256Hex(plaintext);
  const { key, sealed } = await seal(plaintext);
  const sealedSha256 = await sha256Hex(sealed);
  const outcomes = bundleOutcomes(bundle);
  const commitment = computeCommitment(outcomes, key, transcriptHash);

  // Persist the key BEFORE anything goes on-chain: losing it means forfeiting the bond.
  const record: SealedRecord = {
    roundId: "",
    network: config.network,
    arena: cl.arena.address,
    outcomes,
    summaries: matches.map((m) => `${m.game.name}: ${m.result.summary}`),
    tipIds: coaching.map((c) => c.tipId),
    key,
    transcriptHash,
    commitment,
    cardBlobId: "",
    sealedBlobId: "",
    bettingEndsAt: 0,
    revealDeadline: 0,
    status: "pending",
  };
  await upsertRecord(record);
  await archiveTranscript(commitment, plaintextJson);

  // 3. Store the sealed bundle and the public card on Walrus.
  const tag = commitment.slice(2, 10);
  const sealedBlob = await store.put(sealed, { name: `round-${tag}.sealed`, contentType: "application/octet-stream" });
  log(`🔒 sealed bundle → ${store.name}: ${sealedBlob.blobId} ${fmtRefs(sealedBlob.refs)}`);

  const card: RoundCard = {
    v: 2,
    kind: "sealbreak/card",
    title: roster.map((f) => f.name).join(" vs "),
    // The card never names the model behind a fighter: that would let bettors handicap by model.
    fighters: bundle.fighters.map(({ model: _model, ...f }) => f),
    outcomes: outcomeLabels(bundle.fighters),
    matches: matches.map((m) => {
      const g = getGame(m.game.id);
      return { game: { id: g.id, name: g.name, emoji: g.emoji, tagline: g.tagline }, rules: g.rules(m.publicInfo), publicInfo: m.publicInfo, maxTurns: g.maxTurns };
    }),
    coaching,
    sealedBlobId: sealedBlob.blobId,
    sealedSha256,
    commitment,
    sealedAt: bundle.playedAt,
    house: cl.account.address,
    storage: {
      network: config.storage === "local" ? "local" : config.walrusNetwork,
      sealed: {
        morseEntryId: sealedBlob.refs.morseEntryId,
        suiBlobObject: sealedBlob.refs.suiBlobObject,
        suiTx: sealedBlob.refs.suiTx,
      },
    },
  };
  const cardBlob = await store.put(new TextEncoder().encode(JSON.stringify(card, null, 2)), {
    name: `round-${tag}.card.json`,
    contentType: "application/json",
  });
  log(`🃏 public card → ${store.name}: ${cardBlob.blobId} ${fmtRefs(cardBlob.refs)}`);

  // 4. Open the market on Arc, bonding USDC that bettors keep if we never reveal.
  //    Coaching tips used here turn into bets on their fighters.
  const bond = parseUnits(config.round.bondUsdc, USDC_DECIMALS);
  if (bond > 0n) {
    const allowance = (await cl.publicClient.readContract({ ...cl.usdc, functionName: "allowance", args: [cl.account.address, cl.arena.address] })) as bigint;
    if (allowance < bond) {
      await sendAndWait(cl, { ...cl.usdc, functionName: "approve", args: [cl.arena.address, parseUnits("1000000", USDC_DECIMALS)] } as never);
    }
  }
  for (const c of coaching) {
    const t = await readTip(cl, BigInt(c.tipId));
    if (t.roundId !== 0n) throw new Error(`tip #${c.tipId} was withdrawn or used while the matches were played; not opening this round`);
  }
  const bettingMinutes = opts.bettingMinutes ?? config.round.bettingMinutes;
  const head = await cl.publicClient.getBlock();
  const chainNow = Math.max(now(), Number(head.timestamp));
  const bettingEndsAt = BigInt(chainNow + Math.max(30, Math.round(bettingMinutes * 60)));
  const revealDeadline = bettingEndsAt + BigInt(Math.max(5, config.round.revealWindowMinutes) * 60);
  const receipt = await sendAndWait(cl, {
    ...cl.arena,
    functionName: "createRound",
    args: [{
      commitment,
      numOutcomes: card.outcomes.length,
      numMatches: k,
      bettingEndsAt,
      revealDeadline,
      feeBps: config.round.feeBps,
      bond,
      cardBlobId: cardBlob.blobId,
      sealedBlobId: sealedBlob.blobId,
      fighterIds: roster.map((f) => fighterKey(f.id)),
      tipIds: coaching.map((c) => BigInt(c.tipId)),
    }],
  } as never);
  const created = receipt.logs
    .map((l) => { try { return decodeEventLog({ abi: sealbreakAbi, ...l }); } catch { return null; } })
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
  log(`🎟️  round #${roundId} open for ${bettingMinutes} min (${k} sealed, 1 will count; brain: ${model}), bond ${formatUnits(bond, USDC_DECIMALS)} USDC  ${explorerTx(receipt.transactionHash)}`);
  return record;
}

const fmtRefs = (refs: Record<string, string>) =>
  Object.keys(refs).length ? `(${Object.entries(refs).map(([k, v]) => `${k}=${v}`).join(", ")})` : "";

interface RoundState { status: number; numMatches: number; picked: boolean; pick: number; drawBlock: bigint }

/** Wait until the chain is past `block` (mining on the local chain, polling on Arc). */
async function waitPastBlock(cl: Clients, block: bigint) {
  for (let i = 0; i < 120; i++) {
    if ((await cl.publicClient.getBlockNumber({ cacheTime: 0 })) > block) return;
    if (config.network === "local") await cl.publicClient.request({ method: "evm_mine" as never, params: [] as never });
    else await sleep(1000);
  }
  throw new Error(`chain did not pass block ${block}`);
}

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
    const id = BigInt(rec.roundId);
    const read = async () => (await cl.publicClient.readContract({ ...cl.arena, functionName: "getRound", args: [id] })) as RoundState;
    let r = await read();
    if (r.status === 2) { rec.status = "revealed"; await upsertRecord(rec); continue; }
    if (r.status === 3) { rec.status = "cancelled"; await upsertRecord(rec); continue; }
    const t = Math.max(chainNow, config.network === "local" ? 0 : now() - 30);
    if (chainNow < rec.bettingEndsAt) continue;
    if (t > rec.revealDeadline) { log(`⚠ round #${rec.roundId} missed its reveal window`); rec.status = "failed"; await upsertRecord(rec); continue; }
    try {
      // Bundles: schedule the pick for the next block (unless someone already did), then wait for it.
      if (r.numMatches > 1 && !r.picked) {
        if (r.drawBlock === 0n) {
          await sendAndWait(cl, { ...cl.arena, functionName: "draw", args: [id] } as never);
          r = await read();
          log(`🎲 round #${rec.roundId}: counted match will be picked by Arc block #${r.drawBlock}`);
        }
        await waitPastBlock(cl, r.drawBlock);
      }
      const receipt = await sendAndWait(cl, {
        ...cl.arena,
        functionName: "reveal",
        args: [id, rec.outcomes, rec.key as Hex, rec.transcriptHash as Hex],
      } as never);
      r = await read();
      rec.status = "revealed";
      rec.pick = r.pick;
      rec.revealedTx = receipt.transactionHash;
      await upsertRecord(rec);
      revealed++;
      log(`🔓 round #${rec.roundId} unsealed: match ${r.pick + 1}/${r.numMatches} counted. ${rec.summaries[r.pick]}  ${explorerTx(receipt.transactionHash)}`);
    } catch (e) {
      const msg = (e as Error).message;
      if (/DrawExpired/.test(msg)) {
        log(`⚠ round #${rec.roundId}: the pick expired before anyone read it; it can only be cancelled now`);
        rec.status = "failed";
        await upsertRecord(rec);
      } else log(`⚠ reveal #${rec.roundId} failed: ${msg.split("\n")[0]}`);
      continue;
    }
    // Now that the result is public, every fighter reflects on it.
    try {
      store ??= await blobStore();
      await writeJournals(JSON.parse(await readTranscript(rec.commitment)) as Bundle, rec.pick!, Number(rec.roundId), store, log);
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
