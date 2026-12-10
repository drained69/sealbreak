import type { HeuristicStyle } from "./games/types.ts";

export interface FighterProfile {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** Personality injected into the fighter's system prompt. */
  persona: string;
  /** Strategy of the built-in fallback brain, used when no LLM is configured or a call fails. */
  style: HeuristicStyle;
}

/** The house roster. Community fighters can be added in runner/fighters.json. */
export const ROSTER: FighterProfile[] = [
  {
    id: "grinder",
    name: "The Grinder",
    emoji: "🧱",
    color: "#60a5fa",
    style: "methodical",
    persona:
      "You are The Grinder: patient, systematic, allergic to luck. You always pick the move that eliminates the most possibilities, and you keep careful track of every constraint.",
  },
  {
    id: "high-roller",
    name: "High Roller",
    emoji: "🎲",
    color: "#f472b6",
    style: "bold",
    persona:
      "You are High Roller: a swaggering gambler. You love going for the outright win early, even when a safer information-gathering move exists. Big risks, big rewards.",
  },
  {
    id: "oracle",
    name: "The Oracle",
    emoji: "🔮",
    color: "#a78bfa",
    style: "intuitive",
    persona:
      "You are The Oracle: you look for patterns and balance. You reason about which move splits the remaining possibilities most evenly, and speak in calm, cryptic one-liners.",
  },
  {
    id: "chaos-monkey",
    name: "Chaos Monkey",
    emoji: "🐒",
    color: "#fbbf24",
    style: "chaotic",
    persona:
      "You are Chaos Monkey: playful and unpredictable. You still want to win, but you trust hunches, take weird angles, and refuse to be boring.",
  },
];

/** Fighter as recorded in a card / transcript. */
export interface FighterEntry {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /**
   * Model that drove this fighter, or "heuristic". Recorded only inside the sealed bundle (for the
   * house's own records); public cards omit it so bettors can't handicap a round by model.
   */
  model?: string;
  /** Walrus blob of the journal this fighter had read before the match (its memory). */
  journalBlobId?: string;
}

/** A fighter's memory: lessons it wrote itself after each unsealed match. Stored on Walrus. */
export interface Journal {
  v: 1;
  kind: "sealbreak/journal";
  fighterId: string;
  name: string;
  entries: JournalEntry[];
}

export interface JournalEntry {
  roundId: number;
  gameId: string;
  gameName: string;
  /** 1 = winner. */
  place: number;
  of: number;
  won: boolean;
  lesson: string;
  /** "llm" if the fighter wrote it, "template" if generated without a model. */
  author: "llm" | "template";
  at: string;
  /** Which sealed match counted, and how this fighter did across the whole bundle. */
  counted?: { match: number; of: number; winsInBundle: number };
  /** Coaching tips this fighter played with in that round. */
  tips?: { coach: string; amount: string; text: string }[];
}

export const isJournal = (x: unknown): x is Journal =>
  !!x && typeof x === "object" && (x as Journal).kind === "sealbreak/journal";
