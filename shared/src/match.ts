import { createRng } from "./rng.ts";
import { getGame, type Attempt, type AttemptScore, type GameDef, type Turn } from "./games/index.ts";
import type { FighterEntry } from "./fighters.ts";
import type { CoachTip } from "./card.ts";

/** Outcome index meaning "void": every bet is refunded. Mirrors SealedArena.VOID. Unused by normal play. */
export const VOID_OUTCOME = 255;

/** On-chain outcome index of the "Draw" market option: always one past the last fighter. */
export const drawOutcome = (fighterCount: number) => fighterCount;

/** Labels for the on-chain outcomes of a match: each fighter, then "Draw". */
export const outcomeLabels = (fighters: { name: string }[]) => [...fighters.map((f) => f.name), "Draw"];

export interface Transcript {
  v: 1;
  kind: "sealed-arena/transcript";
  /** Random nonce so two transcripts never collide. */
  nonce: string;
  game: { id: string; name: string };
  /** Seed the secret was derived from (`game.generate(createRng(seed))`). */
  seed: string;
  publicInfo: unknown;
  secret: unknown;
  fighters: FighterEntry[];
  attempts: Attempt[];
  result: MatchResult;
  playedAt: string;
}

export interface MatchResult {
  /** Index into `fighters` of the winner, or drawOutcome(fighters.length) on a dead heat. */
  outcome: number;
  ranking: string[];
  scores: Record<string, AttemptScore>;
  summary: string;
}

export function scoreAttempt(game: GameDef<any, any>, secret: unknown, pub: unknown, a: Attempt): AttemptScore {
  const solvedAt = a.turns.findIndex((t) => t.solved);
  return {
    solved: solvedAt >= 0,
    turnsUsed: solvedAt >= 0 ? solvedAt + 1 : a.turns.length,
    invalidMoves: a.turns.filter((t) => !t.valid).length,
    progress: game.progress(secret, pub, a.turns),
    tempo: tempoOf(game, secret, pub, a),
  };
}

function tempoOf(game: GameDef<any, any>, secret: unknown, pub: unknown, a: Attempt): number {
  let sum = 0, last = 0;
  for (let i = 0; i < a.turns.length; i++) sum += last = game.progress(secret, pub, a.turns.slice(0, i + 1));
  // Unused turns count at the final closeness, so finishing early is never penalised.
  sum += (game.maxTurns - a.turns.length) * last;
  return sum / game.maxTurns;
}

/** Negative if `a` ranks ahead of `b`, 0 if indistinguishable. */
export function compareScores(a: AttemptScore, b: AttemptScore): number {
  if (a.solved !== b.solved) return a.solved ? -1 : 1;
  if (a.solved) {
    if (a.turnsUsed !== b.turnsUsed) return a.turnsUsed - b.turnsUsed;
  } else if (Math.abs(a.progress - b.progress) > 1e-9) {
    return b.progress - a.progress;
  }
  // Tiebreak: whoever homed in sooner. Padded to maxTurns, so early solvers are not penalised.
  if (Math.abs(a.tempo - b.tempo) > 1e-9) return b.tempo - a.tempo;
  return a.invalidMoves - b.invalidMoves;
}

export function decideResult(game: GameDef<any, any>, secret: unknown, pub: unknown, fighters: FighterEntry[], attempts: Attempt[]): MatchResult {
  const scores: Record<string, AttemptScore> = {};
  for (const a of attempts) scores[a.fighterId] = scoreAttempt(game, secret, pub, a);
  const ranking = fighters.map((f) => f.id).sort((x, y) => compareScores(scores[x]!, scores[y]!));
  const top = ranking[0]!;
  const tie = ranking.length > 1 && compareScores(scores[top]!, scores[ranking[1]!]!) === 0;
  const outcome = tie ? drawOutcome(fighters.length) : fighters.findIndex((f) => f.id === top);
  const name = (id: string) => fighters.find((f) => f.id === id)!.name;
  const s = scores[top]!;
  const summary = tie
    ? `Dead heat between ${ranking.filter((id) => compareScores(scores[id]!, s) === 0).map(name).join(" and ")}. Declared a draw.`
    : s.solved
      ? `${name(top)} solved it in ${s.turnsUsed} move${s.turnsUsed === 1 ? "" : "s"}.`
      : `Nobody solved it. ${name(top)} got closest (${Math.min(99, Math.floor(s.progress * 100))}% of the way).`;
  return { outcome, ranking, scores, summary };
}

export interface Check {
  label: string;
  ok: boolean;
  detail?: string;
}

/**
 * Re-run the referee over a revealed transcript. This is what the browser does
 * after a reveal: it proves the secret came from the seed, every piece of
 * feedback was honest, no fighter overran the turn limit, and the declared
 * winner really won.
 */
export function verifyTranscript(t: Transcript): { ok: boolean; checks: Check[]; result?: MatchResult } {
  const checks: Check[] = [];
  let game: GameDef<any, any>;
  try {
    game = getGame(t.game.id);
  } catch (e) {
    return { ok: false, checks: [{ label: "Known game", ok: false, detail: String(e) }] };
  }

  const regen = game.generate(createRng(t.seed));
  const secretOk = JSON.stringify(regen.secret) === JSON.stringify(t.secret) && JSON.stringify(regen.publicInfo) === JSON.stringify(t.publicInfo);
  checks.push({ label: "Secret derives from the sealed seed", ok: secretOk });

  const ids = t.fighters.map((f) => f.id);
  const rosterOk = t.attempts.length === t.fighters.length && t.attempts.every((a, i) => a.fighterId === ids[i]);
  checks.push({ label: "One attempt per fighter", ok: rosterOk });

  let feedbackOk = true;
  let limitsOk = true;
  const problems: string[] = [];
  for (const a of t.attempts) {
    if (a.turns.length > game.maxTurns) {
      limitsOk = false;
      problems.push(`${a.fighterId} used ${a.turns.length} > ${game.maxTurns} turns`);
    }
    a.turns.forEach((turn: Turn, i) => {
      const j = game.judge(t.secret, t.publicInfo, turn.move);
      if (j.valid !== turn.valid || j.solved !== turn.solved || JSON.stringify(j.feedback) !== JSON.stringify(turn.feedback)) {
        feedbackOk = false;
        problems.push(`${a.fighterId} turn ${i + 1}: recorded ${JSON.stringify(turn.feedback)}, referee says ${JSON.stringify(j.feedback)}`);
      }
      if (turn.solved && i !== a.turns.length - 1) {
        limitsOk = false;
        problems.push(`${a.fighterId} kept playing after solving`);
      }
    });
  }
  checks.push({ label: "Every move re-judged: feedback was honest", ok: feedbackOk, detail: feedbackOk ? undefined : problems.join("; ") });
  checks.push({ label: "Turn limits respected", ok: limitsOk });

  const result = decideResult(game, t.secret, t.publicInfo, t.fighters, t.attempts);
  const outcomeOk = result.outcome === t.result.outcome;
  checks.push({
    label: "Referee re-run agrees on the winner",
    ok: outcomeOk,
    detail: outcomeOk ? result.summary : `transcript claims ${t.result.outcome}, re-run gives ${result.outcome}`,
  });

  return { ok: checks.every((c) => c.ok), checks, result };
}

/** What is sealed on Walrus: several matches between the same fighters. One of them will count. */
export interface Bundle {
  v: 2;
  kind: "sealed-arena/bundle";
  nonce: string;
  fighters: FighterEntry[];
  /** Tips every fighter read before playing (the same tips for every match in the bundle). */
  coaching: CoachTip[];
  matches: Transcript[];
  playedAt: string;
}

export const isBundle = (x: unknown): x is Bundle =>
  !!x && typeof x === "object" && (x as Bundle).kind === "sealed-arena/bundle" && Array.isArray((x as Bundle).matches);

export const bundleOutcomes = (b: Bundle) => b.matches.map((m) => m.result.outcome);

/** Re-run the referee on every match in a bundle. */
export function verifyBundle(b: Bundle): { ok: boolean; checks: Check[]; results: (MatchResult | undefined)[] } {
  const checks: Check[] = [];
  const ids = JSON.stringify(b.fighters.map((f) => f.id));
  checks.push({
    label: "Same fighters in every sealed match",
    ok: b.matches.length > 0 && b.matches.every((m) => JSON.stringify(m.fighters.map((f) => f.id)) === ids),
  });
  const seeds = new Set(b.matches.map((m) => m.seed));
  checks.push({ label: "Every sealed match is a different puzzle", ok: seeds.size === b.matches.length });
  const results: (MatchResult | undefined)[] = [];
  b.matches.forEach((m, i) => {
    const v = verifyTranscript(m);
    results.push(v.result);
    const failed = v.checks.filter((c) => !c.ok);
    checks.push({
      label: `Match ${i + 1} (${m.game.name}) re-refereed`,
      ok: v.ok,
      detail: v.ok ? v.result?.summary : failed.map((c) => `${c.label}${c.detail ? `: ${c.detail}` : ""}`).join("; "),
    });
  });
  return { ok: checks.every((c) => c.ok), checks, results };
}
