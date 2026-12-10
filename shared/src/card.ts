import type { FighterEntry } from "./fighters.ts";
import type { Hex } from "viem";
import type { WalrusRefs } from "./walrus.ts";

/** A coaching tip as given to a fighter (mirrors Sealbreak.Tip + the text from the Coached event). */
export interface CoachTip {
  tipId: number;
  fighterId: string;
  coach: string;
  /** Stake in micro-USDC (6 decimals), as a decimal string. */
  amount: string;
  text: string;
}

/** One sealed match in a round, as advertised before betting. Nothing here leaks a result. */
export interface CardMatch {
  game: { id: string; name: string; emoji: string; tagline: string };
  rules: string;
  publicInfo: unknown;
  maxTurns: number;
}

/** Public round card stored on Walrus (unencrypted). Everything a bettor needs, nothing that leaks the result. */
export interface RoundCard {
  v: 2;
  kind: "sealbreak/card";
  title: string;
  fighters: FighterEntry[];
  /** outcomes[i] is the label of on-chain outcome i. */
  outcomes: string[];
  /** The sealed matches. After betting closes an Arc block hash picks the one that counts. */
  matches: CardMatch[];
  /** Coaching tips the fighters read before playing; each tip's stake is a bet on its fighter. */
  coaching: CoachTip[];
  sealedBlobId: string;
  sealedSha256: Hex;
  commitment: Hex;
  /** When the bundle was played and sealed (before betting opened). */
  sealedAt: string;
  house: string;
  /** Where the sealed bundle lives on Sui/Walrus (optional; cards from older houses lack it). */
  storage?: { network: string; sealed?: WalrusRefs };
}

export function isRoundCard(x: unknown): x is RoundCard {
  return !!x && typeof x === "object" && (x as RoundCard).kind === "sealbreak/card" && (x as RoundCard).v === 2;
}
