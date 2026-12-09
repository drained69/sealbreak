import type { Rng } from "../rng.ts";

/** One move a fighter made, and what the referee answered. */
export interface Turn {
  /** Raw move string exactly as the fighter submitted it. */
  move: string;
  /** Referee feedback (game-specific JSON), or null if the move was invalid. */
  feedback: unknown | null;
  /** Human-readable rendering of the feedback, for agents and replays. */
  feedbackText: string;
  valid: boolean;
  solved: boolean;
  /** The fighter's one-line reasoning for this move. */
  thought: string;
  /** "llm" if a model chose the move, "heuristic" for the built-in fallback brain. */
  brain: "llm" | "heuristic";
  ms: number;
}

export interface Attempt {
  fighterId: string;
  turns: Turn[];
}

export interface AttemptScore {
  solved: boolean;
  turnsUsed: number;
  invalidMoves: number;
  /** Game-specific closeness in [0, 1] of the best move; ranks fighters who did not solve. */
  progress: number;
  /** Mean best-closeness-so-far after each turn: rewards getting close early. Tiebreaker. */
  tempo: number;
}

export interface Judgement {
  feedback: unknown | null;
  feedbackText: string;
  valid: boolean;
  solved: boolean;
}

/**
 * A puzzle every fighter plays independently against the same hidden secret.
 * Everything here must be deterministic: the browser re-runs `judge` on every
 * revealed move to prove the house reported feedback honestly.
 */
export interface GameDef<Secret = unknown, Pub = unknown> {
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  maxTurns: number;
  generate(rng: Rng): { secret: Secret; publicInfo: Pub };
  /** Rules shown to fighters and bettors. Must not leak the secret. */
  rules(pub: Pub): string;
  /** Short hint on the exact move syntax, e.g. `a number like "512"`. */
  moveFormat(pub: Pub): string;
  judge(secret: Secret, pub: Pub, move: string): Judgement;
  /** Closeness of the best valid guess so far, 0..1. */
  progress(secret: Secret, pub: Pub, turns: Turn[]): number;
  /** Fallback brain: produce a move without an LLM. `style` is the fighter's heuristic style. */
  heuristicMove(pub: Pub, turns: Turn[], style: HeuristicStyle, rng: Rng): { move: string; thought: string };
}

export type HeuristicStyle = "methodical" | "bold" | "intuitive" | "chaotic";
