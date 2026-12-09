import type { GameDef, Turn } from "./types.ts";

interface Secret { target: number }
interface Pub { min: number; max: number }
type Dir = "higher" | "lower" | "correct";

const SIZES = [500, 1000, 2000] as const;

function parse(pub: Pub, move: string): number | null {
  const m = move.trim().match(/^-?\d+$/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isSafeInteger(n) && n >= pub.min && n <= pub.max ? n : null;
}

/** The interval still consistent with every valid feedback so far. */
export function deepDiveInterval(pub: Pub, turns: Turn[]): [number, number] {
  let lo = pub.min, hi = pub.max;
  for (const t of turns) {
    if (!t.valid) continue;
    const n = Number(t.move.trim());
    const dir = (t.feedback as { dir: Dir }).dir;
    if (dir === "higher") lo = Math.max(lo, n + 1);
    if (dir === "lower") hi = Math.min(hi, n - 1);
  }
  return lo <= hi ? [lo, hi] : [pub.min, pub.max];
}

export const deepDive: GameDef<Secret, Pub> = {
  id: "deep-dive",
  name: "Deep Dive",
  emoji: "🌊",
  tagline: "Find the hidden number. Seven guesses. Not enough to brute-force it.",
  maxTurns: 7,
  generate(rng) {
    const max = rng.pick(SIZES);
    return { secret: { target: rng.int(1, max) }, publicInfo: { min: 1, max } };
  },
  rules: (pub) =>
    `A secret whole number between ${pub.min} and ${pub.max} (inclusive) is hidden. ` +
    `You get 7 guesses. After each guess the referee says "higher" (the secret is larger), ` +
    `"lower" (the secret is smaller) or "correct". Perfect bisection needs ${Math.ceil(Math.log2(pub.max - pub.min + 1))} guesses, ` +
    `so you may have to gamble. If nobody finds it, the fighter whose best guess landed closest wins.`,
  moveFormat: (pub) => `a whole number from ${pub.min} to ${pub.max}, e.g. "${Math.round(pub.max / 2)}"`,
  judge(secret, pub, move) {
    const n = parse(pub, move);
    if (n === null) return { feedback: null, feedbackText: "invalid move", valid: false, solved: false };
    const dir: Dir = n === secret.target ? "correct" : n < secret.target ? "higher" : "lower";
    const feedbackText = dir === "correct" ? "🎯 correct!" : dir === "higher" ? "⬆️ higher" : "⬇️ lower";
    return { feedback: { dir }, feedbackText, valid: true, solved: dir === "correct" };
  },
  progress(secret, pub, turns) {
    let best = pub.max - pub.min;
    for (const t of turns) {
      const n = t.valid ? parse(pub, t.move) : null;
      if (n !== null) best = Math.min(best, Math.abs(n - secret.target));
    }
    return 1 - best / (pub.max - pub.min);
  },
  heuristicMove(pub, turns, style, rng) {
    const [lo, hi] = deepDiveInterval(pub, turns);
    const span = hi - lo;
    let n: number;
    let thought: string;
    switch (style) {
      case "methodical":
        n = Math.floor((lo + hi) / 2);
        thought = `Split ${lo}–${hi} down the middle.`;
        break;
      case "bold": {
        const f = 0.2 + rng.next() * 0.6;
        n = Math.round(lo + span * f);
        thought = `Feeling lucky inside ${lo}–${hi}. Swinging at ${n}.`;
        break;
      }
      case "intuitive": {
        const f = turns.length % 2 === 0 ? 0.382 : 0.618;
        n = Math.round(lo + span * f);
        thought = `Golden-ratio cut of ${lo}–${hi}.`;
        break;
      }
      case "chaotic":
        n = rng.next() < 0.2 ? rng.int(pub.min, pub.max) : rng.int(lo, hi);
        thought = rng.pick(["Vibes.", "The number spoke to me.", "Why not?", "Trust the chaos."]);
        break;
    }
    return { move: String(Math.min(pub.max, Math.max(pub.min, n))), thought };
  },
};
