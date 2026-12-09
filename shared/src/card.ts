import type { FighterEntry } from "./fighters.ts";
import type { Hex } from "viem";

/** Public round card stored on Walrus (unencrypted). Everything a bettor needs, nothing that leaks the result. */
export interface RoundCard {
  v: 1;
  kind: "sealed-arena/card";
  title: string;
  game: { id: string; name: string; emoji: string; tagline: string };
  rules: string;
  publicInfo: unknown;
  maxTurns: number;
  fighters: FighterEntry[];
  /** outcomes[i] is the label of on-chain outcome i. */
  outcomes: string[];
  sealedBlobId: string;
  sealedSha256: Hex;
  commitment: Hex;
  /** When the match was played and sealed (before betting opened). */
  sealedAt: string;
  house: string;
}

export function isRoundCard(x: unknown): x is RoundCard {
  return !!x && typeof x === "object" && (x as RoundCard).kind === "sealed-arena/card" && (x as RoundCard).v === 1;
}
