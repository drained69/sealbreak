import type { Hex, PublicClient } from "viem";
import { computeCommitment } from "./commitment.ts";
import { isRoundCard, type RoundCard } from "./card.ts";
import { sha256Hex, unseal } from "./seal.ts";
import { verifyTranscript, type Check, type Transcript } from "./match.ts";
import { sealedArenaAbi } from "./abi.ts";
import { getGame } from "./games/index.ts";

export interface RoundOnChain {
  house: string;
  createdAt: bigint;
  bettingEndsAt: bigint;
  revealDeadline: bigint;
  numOutcomes: number;
  outcome: number;
  status: number;
  feeBps: number;
  commitment: Hex;
  key: Hex;
  transcriptHash: Hex;
  bond: bigint;
  totalPool: bigint;
  cardBlobId: string;
  sealedBlobId: string;
}

/**
 * Independent verification of one round, from public data only: Arc state +
 * Walrus blobs. Mirrors what the web app's "Verify" panel does.
 */
export async function verifyRound(opts: {
  publicClient: PublicClient;
  arena: `0x${string}`;
  roundId: bigint;
  fetchBlob: (blobId: string) => Promise<Uint8Array>;
}): Promise<{ ok: boolean; checks: Check[]; card?: RoundCard; transcript?: Transcript; round: RoundOnChain }> {
  const round = (await opts.publicClient.readContract({ address: opts.arena, abi: sealedArenaAbi, functionName: "getRound", args: [opts.roundId] })) as unknown as RoundOnChain;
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
    push("Outcome count matches", card.outcomes.length === round.numOutcomes);
  }

  const sealed = await opts.fetchBlob(round.sealedBlobId);
  const sealedHash = await sha256Hex(sealed);
  push("Sealed transcript fetched from Walrus", sealed.length > 0, `${sealed.length} bytes`);
  if (card) push("Sealed bytes match the card's fingerprint", sealedHash === card.sealedSha256);

  if (round.status !== 2) {
    push("Unsealed on Arc", false, round.status === 1 ? "still sealed: wait for the reveal" : "round was cancelled; bond paid to bettors");
    return { ok: false, checks, card, round };
  }

  let transcript: Transcript | undefined;
  try {
    const plaintext = await unseal(sealed, round.key);
    push("Decrypts with the key revealed on Arc", true);
    push("sha256(transcript) matches the revealed hash", (await sha256Hex(plaintext)) === round.transcriptHash);
    transcript = JSON.parse(new TextDecoder().decode(plaintext)) as Transcript;
  } catch (e) {
    push("Decrypts with the key revealed on Arc", false, (e as Error).message);
  }
  push("Commitment = keccak(outcome, key, hash)", computeCommitment(round.outcome, round.key, round.transcriptHash) === round.commitment);

  if (transcript) {
    push("Revealed outcome matches the transcript", transcript.result.outcome === round.outcome);
    if (card) {
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      push(
        "Card advertised the same game, rules and fighters that played",
        card.game.id === transcript.game.id &&
          same(card.publicInfo, transcript.publicInfo) &&
          same(card.fighters.map((f) => f.id), transcript.fighters.map((f) => f.id)) &&
          card.rules === getGame(transcript.game.id).rules(transcript.publicInfo),
      );
      const playedAt = Math.floor(new Date(transcript.playedAt).getTime() / 1000);
      push(
        "Match was played before the market opened",
        card.sealedAt === transcript.playedAt && playedAt <= Number(round.createdAt) + 60,
        `played ${transcript.playedAt}, market opened ${new Date(Number(round.createdAt) * 1000).toISOString()}`,
      );
    }
    const v = verifyTranscript(transcript);
    checks.push(...v.checks);
  }
  return { ok: checks.every((c) => c.ok), checks, card, transcript, round };
}

