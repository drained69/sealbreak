import type { Hex, PublicClient } from "viem";
import { computeCommitment, fighterKey, pickIndex } from "./commitment.ts";
import { isRoundCard, type CoachTip, type RoundCard } from "./card.ts";
import { sha256Hex, unseal } from "./seal.ts";
import { bundleOutcomes, isBundle, verifyBundle, type Bundle, type Check } from "./match.ts";
import { sealedArenaAbi } from "./abi.ts";
import { getGame } from "./games/index.ts";

export interface RoundOnChain {
  house: string;
  createdAt: bigint;
  bettingEndsAt: bigint;
  revealDeadline: bigint;
  numOutcomes: number;
  numMatches: number;
  outcome: number;
  pick: number;
  picked: boolean;
  status: number;
  feeBps: number;
  coachShareBps: number;
  drawBlock: bigint;
  commitment: Hex;
  key: Hex;
  transcriptHash: Hex;
  bond: bigint;
  totalPool: bigint;
  coachCut: bigint;
  cardBlobId: string;
  sealedBlobId: string;
}

export interface TipOnChain {
  coach: string;
  createdAt: bigint;
  roundId: bigint;
  outcome: number;
  fighterId: Hex;
  amount: bigint;
  text: string;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const tipKey = (c: CoachTip) => [c.tipId, c.fighterId, c.coach.toLowerCase(), c.amount, c.text];

/**
 * Independent verification of one round, from public data only: Arc state +
 * Walrus blobs. Mirrors what the web app's "Verify" panel does.
 */
export async function verifyRound(opts: {
  publicClient: PublicClient;
  arena: `0x${string}`;
  roundId: bigint;
  fetchBlob: (blobId: string) => Promise<Uint8Array>;
}): Promise<{ ok: boolean; checks: Check[]; card?: RoundCard; bundle?: Bundle; round: RoundOnChain }> {
  const read = (functionName: string, args: unknown[]) =>
    opts.publicClient.readContract({ address: opts.arena, abi: sealedArenaAbi, functionName: functionName as never, args: args as never });
  const round = (await read("getRound", [opts.roundId])) as unknown as RoundOnChain;
  const checks: Check[] = [];
  const push = (label: string, ok: boolean, detail?: string) => (checks.push({ label, ok, detail }), ok);

  if (round.status === 0) return { ok: false, checks: [{ label: "Round exists", ok: false }], round };

  const cardBytes = await opts.fetchBlob(round.cardBlobId);
  let card: RoundCard | undefined;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(cardBytes));
    if (isRoundCard(parsed)) card = parsed;
  } catch { /* handled below */ }
  push("Public card fetched from Walrus", !!card, round.cardBlobId);
  if (card) {
    push("Card commitment matches Arc", card.commitment.toLowerCase() === round.commitment.toLowerCase());
    push("Card points at the on-chain sealed blob", card.sealedBlobId === round.sealedBlobId);
    push("Outcome and match counts match", card.outcomes.length === round.numOutcomes && card.matches.length === round.numMatches);

    // Coaching: every tip on the card was really staked on Arc, for that fighter, with that exact text.
    const tipIds = (await read("getRoundTips", [opts.roundId])) as bigint[];
    const onChain: CoachTip[] = [];
    let textsOk = true;
    for (const id of tipIds) {
      const t = (await read("getTip", [id])) as unknown as TipOnChain;
      const c = card.coaching.find((x) => BigInt(x.tipId) === id);
      if (!c || fighterKey(c.fighterId) !== t.fighterId) textsOk = false;
      onChain.push({ tipId: Number(id), fighterId: c?.fighterId ?? "?", coach: t.coach, amount: String(t.amount), text: t.text });
    }
    push(
      "Coaching tips on the card match the stakes on Arc",
      textsOk && same(onChain.map(tipKey).sort(), card.coaching.map(tipKey).sort()),
      `${tipIds.length} tip${tipIds.length === 1 ? "" : "s"}`,
    );
  }

  const sealed = await opts.fetchBlob(round.sealedBlobId);
  const sealedHash = await sha256Hex(sealed);
  push("Sealed bundle fetched from Walrus", sealed.length > 0, `${sealed.length} bytes`);
  if (card) push("Sealed bytes match the card's fingerprint", sealedHash === card.sealedSha256);

  if (round.status !== 2) {
    push("Unsealed on Arc", false, round.status === 1 ? "still sealed: wait for the reveal" : "round was cancelled; bond paid to bettors");
    return { ok: false, checks, card, round };
  }

  let bundle: Bundle | undefined;
  try {
    const plaintext = await unseal(sealed, round.key);
    push("Decrypts with the key revealed on Arc", true);
    push("sha256(bundle) matches the revealed hash", (await sha256Hex(plaintext)) === round.transcriptHash);
    const parsed = JSON.parse(new TextDecoder().decode(plaintext));
    if (isBundle(parsed)) bundle = parsed;
  } catch (e) {
    push("Decrypts with the key revealed on Arc", false, (e as Error).message);
  }
  const outcomes = (await read("getMatchOutcomes", [opts.roundId])) as number[];
  push("Commitment = keccak(match outcomes, key, hash)", computeCommitment(outcomes, round.key, round.transcriptHash) === round.commitment);

  // The counted match was chosen by a block hash nobody knew while betting was open.
  if (round.numMatches > 1) {
    const block = await opts.publicClient.getBlock({ blockNumber: round.drawBlock });
    const pick = pickIndex(block.hash!, opts.roundId, round.numMatches);
    push(
      "Counted match picked by an Arc block hash after betting closed",
      round.picked && pick === round.pick && Number(block.timestamp) >= Number(round.bettingEndsAt) && round.outcome === outcomes[pick],
      `block #${round.drawBlock} → match ${pick + 1} of ${round.numMatches}`,
    );
  } else {
    push("Single sealed match counts", round.outcome === outcomes[0]);
  }

  if (bundle) {
    push("Revealed results match every sealed match", same(bundleOutcomes(bundle), outcomes.map(Number)));
    if (card) {
      push(
        "Card advertised the same fighters, games and rules that played",
        same(card.fighters.map((f) => f.id), bundle.fighters.map((f) => f.id)) &&
          card.matches.length === bundle.matches.length &&
          card.matches.every((m, i) => {
            const t = bundle!.matches[i]!;
            return m.game.id === t.game.id && same(m.publicInfo, t.publicInfo) && m.rules === getGame(t.game.id).rules(t.publicInfo);
          }),
      );
      push("Fighters read exactly the coaching tips on the card", same(card.coaching.map(tipKey), bundle.coaching.map(tipKey)));
      const playedAt = Math.floor(new Date(bundle.playedAt).getTime() / 1000);
      push(
        "Matches were played before the market opened",
        card.sealedAt === bundle.playedAt && playedAt <= Number(round.createdAt) + 60 && bundle.matches.every((m) => m.playedAt <= bundle!.playedAt),
        `played ${bundle.playedAt}, market opened ${new Date(Number(round.createdAt) * 1000).toISOString()}`,
      );
    }
    checks.push(...verifyBundle(bundle).checks);
  }
  return { ok: checks.every((c) => c.ok), checks, card, bundle, round };
}
