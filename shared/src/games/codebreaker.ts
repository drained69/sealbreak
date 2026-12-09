import type { GameDef, Turn } from "./types.ts";

export const CODE_SYMBOLS = ["R", "O", "Y", "G", "B", "P"] as const;
export const CODE_LENGTH = 4;
export const SYMBOL_NAMES: Record<string, string> = { R: "red", O: "orange", Y: "yellow", G: "green", B: "blue", P: "purple" };

interface Secret { code: string }
interface Pub { symbols: string; length: number }
interface Feedback { exact: number; near: number }

function parse(move: string): string | null {
  const s = move.toUpperCase().replace(/[^A-Z]/g, "");
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_SYMBOLS.includes(ch as (typeof CODE_SYMBOLS)[number])) return null;
  return s;
}

export function scoreCode(secret: string, guess: string): Feedback {
  let exact = 0;
  const sc: Record<string, number> = {}, gc: Record<string, number> = {};
  for (let i = 0; i < CODE_LENGTH; i++) {
    if (secret[i] === guess[i]) exact++;
    else {
      sc[secret[i]!] = (sc[secret[i]!] ?? 0) + 1;
      gc[guess[i]!] = (gc[guess[i]!] ?? 0) + 1;
    }
  }
  let near = 0;
  for (const k of Object.keys(gc)) near += Math.min(gc[k]!, sc[k] ?? 0);
  return { exact, near };
}

let ALL: string[] | null = null;
export function allCodes(): string[] {
  if (ALL) return ALL;
  const out: string[] = [];
  const rec = (p: string) => {
    if (p.length === CODE_LENGTH) return void out.push(p);
    for (const s of CODE_SYMBOLS) rec(p + s);
  };
  rec("");
  return (ALL = out);
}

export function consistentCodes(turns: Turn[]): string[] {
  const valid = turns.filter((t) => t.valid);
  return allCodes().filter((c) =>
    valid.every((t) => {
      const f = t.feedback as Feedback;
      const s = scoreCode(c, parse(t.move)!);
      return s.exact === f.exact && s.near === f.near;
    }),
  );
}

export const codebreaker: GameDef<Secret, Pub> = {
  id: "codebreaker",
  name: "Codebreaker",
  emoji: "🧩",
  tagline: "Crack a 4-colour code. Every guess leaks a little.",
  maxTurns: 8,
  generate(rng) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += rng.pick(CODE_SYMBOLS);
    return { secret: { code }, publicInfo: { symbols: CODE_SYMBOLS.join(""), length: CODE_LENGTH } };
  },
  rules: () =>
    `A secret code of 4 colours is hidden. Colours: R=red, O=orange, Y=yellow, G=green, B=blue, P=purple. ` +
    `Colours may repeat. You get 8 guesses. After each guess the referee reports "exact" (right colour in the right slot) ` +
    `and "near" (right colour, wrong slot; each secret peg counts once). Crack it in as few guesses as possible. ` +
    `If nobody cracks it, the best single guess (2 points per exact, 1 per near) wins.`,
  moveFormat: () => `4 letters from R O Y G B P, e.g. "RRGB"`,
  judge(secret, _pub, move) {
    const g = parse(move);
    if (!g) return { feedback: null, feedbackText: "invalid move", valid: false, solved: false };
    const f = scoreCode(secret.code, g);
    const solved = f.exact === CODE_LENGTH;
    return {
      feedback: f,
      feedbackText: solved ? "🎯 cracked!" : `${"●".repeat(f.exact)}${"○".repeat(f.near)}${f.exact + f.near === 0 ? "—" : ""} (${f.exact} exact, ${f.near} near)`,
      valid: true,
      solved,
    };
  },
  progress(secret, _pub, turns) {
    let best = 0;
    for (const t of turns) {
      const g = t.valid ? parse(t.move) : null;
      if (!g) continue;
      const f = scoreCode(secret.code, g);
      best = Math.max(best, f.exact * 2 + f.near);
    }
    return best / (CODE_LENGTH * 2);
  },
  heuristicMove(_pub, turns, style, rng) {
    if (turns.length === 0) {
      const openers = { methodical: "RROO", bold: "RGBP", intuitive: "RROY", chaotic: "PYGO" } as const;
      return { move: openers[style], thought: "Opening probe." };
    }
    const cands = consistentCodes(turns);
    const pool = cands.length ? cands : allCodes();
    switch (style) {
      case "methodical":
        return { move: pool[0]!, thought: `${cands.length} codes still fit. Taking the first in order.` };
      case "bold":
        return { move: rng.pick(pool), thought: `${cands.length} candidates. Rolling the dice on one.` };
      case "intuitive": {
        // Minimax over a sample of candidates: minimise the worst-case remaining set.
        const sample = pool.length > 150 ? Array.from({ length: 150 }, () => rng.pick(pool)) : pool;
        let best = sample[0]!, bestWorst = Infinity;
        for (const g of sample) {
          const buckets = new Map<string, number>();
          for (const c of pool) {
            const f = scoreCode(c, g);
            const k = `${f.exact}${f.near}`;
            buckets.set(k, (buckets.get(k) ?? 0) + 1);
          }
          const worst = Math.max(...buckets.values());
          if (worst < bestWorst) [best, bestWorst] = [g, worst];
        }
        return { move: best, thought: `Picked the guess that leaves at most ${bestWorst} of ${pool.length} codes.` };
      }
      case "chaotic": {
        if (rng.next() < 0.3) {
          let m = "";
          for (let i = 0; i < CODE_LENGTH; i++) m += rng.pick(CODE_SYMBOLS);
          return { move: m, thought: "Ignoring the evidence. Art is chaos." };
        }
        return { move: rng.pick(pool), thought: "Fine, one that fits." };
      }
    }
  },
};
