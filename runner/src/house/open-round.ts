import { randomBytes } from "node:crypto";
import { decodeEventLog, formatUnits, parseUnits } from "viem";
import { ROSTER, getGame, GAMES, playMatch, seal, sha256Hex, computeCommitment, outcomeLabels, fighterKey, bundleOutcomes, sealbreakAbi, USDC_DECIMALS, type Bundle, type FighterProfile, type RoundCard } from "@sealbreak/shared";
import { config, type BrainMode } from "../config.ts";
import { clients, sendAndWait, explorerTx, type Clients } from "../chain.ts";
import { blobStore, type BlobStore } from "../storage/index.ts";
import { claudeAvailable } from "../brains/claude.ts";
import { geminiAvailable } from "../brains/gemini.ts";
import { archiveTranscript, upsertRecord, type SealedRecord } from "../state.ts";
import { loadJournals, memoryFor } from "../journals.ts";
import { log, now, shuffle } from "./util.ts";
import { assignProviders, brainFor } from "./lineup.ts";
import { openTips, readTip } from "./tips.ts";

export interface NewRoundOptions {
  /** Force every sealed match to this game (default: a random game per match). */
  gameId?: string;
  fighterIds?: string[];
  matches?: number;
  bettingMinutes?: number;
  brain?: BrainMode;
}

/**
 * Play a bundle of matches between the same fighters, seal it on Walrus, and
 * open a betting round on Arc. After betting closes, an Arc block hash picks
 * which match counts, so even the house doesn't know the deciding result.
 */
/**
 * Cheap on-chain checks before anything is played or paid for on Walrus: the key must be a
 * registered house and hold the bond plus gas. Otherwise every round would be stored and then
 * rejected by createRound, spending WAL/SUI each time.
 */
async function assertCanOpenRound(cl: Clients) {
  const me = cl.account.address;
  if (!(await cl.publicClient.readContract({ ...cl.arena, functionName: "isHouse", args: [me] }))) {
    throw new Error(`HOUSE_PRIVATE_KEY's address ${me} is not a registered house on ${cl.arena.address}. Use the registered house key, or have the owner register it: ACTION=house HOUSE_ADDRESS=${me} ALLOW=1 npm run arena:admin -- --network arcMainnet`);
  }
  const bond = parseUnits(config.round.bondUsdc, USDC_DECIMALS);
  const balance = (await cl.publicClient.readContract({ ...cl.usdc, functionName: "balanceOf", args: [me] })) as bigint;
  const gas = config.network === "local" ? 0n : parseUnits("0.05", USDC_DECIMALS); // Arc pays gas in USDC
  if (balance < bond + gas) {
    throw new Error(`house ${me} holds ${formatUnits(balance, USDC_DECIMALS)} USDC; it needs the ${config.round.bondUsdc} USDC bond plus ~0.05 for gas`);
  }
}

export async function sealAndOpenRound(opts: NewRoundOptions = {}, deps?: { cl?: Clients; store?: BlobStore }) {
  const cl = deps?.cl ?? clients();
  await assertCanOpenRound(cl);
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
