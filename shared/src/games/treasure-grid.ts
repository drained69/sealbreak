import type { GameDef, Turn } from "./types.ts";

export const GRID = 8;
export const COLS = "ABCDEFGH";

interface Secret { col: number; row: number }
interface Pub { size: number }
export type Band = "found" | "hot" | "warm" | "cool" | "cold";
interface Feedback { band: Band }

export function parseCell(move: string): { col: number; row: number } | null {
  const m = move.trim().toUpperCase().match(/^([A-H])\s*([1-8])$/);
  if (!m) return null;
  return { col: COLS.indexOf(m[1]!), row: Number(m[2]) - 1 };
}

export const cellName = (c: { col: number; row: number }) => `${COLS[c.col]}${c.row + 1}`;

const dist = (a: { col: number; row: number }, b: { col: number; row: number }) =>
  Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

export function bandFor(d: number): Band {
  if (d === 0) return "found";
  if (d <= 2) return "hot";
  if (d <= 4) return "warm";
  if (d <= 7) return "cool";
  return "cold";
}

const BAND_TEXT: Record<Band, string> = {
  found: "💎 found it!",
  hot: "🔥 hot (1–2 steps away)",
  warm: "🌤️ warm (3–4 steps)",
  cool: "🌥️ cool (5–7 steps)",
  cold: "🧊 cold (8+ steps)",
};

export function allCells() {
  const out: { col: number; row: number }[] = [];
  for (let row = 0; row < GRID; row++) for (let col = 0; col < GRID; col++) out.push({ col, row });
  return out;
}

export function consistentCells(turns: Turn[]) {
  const valid = turns.filter((t) => t.valid);
  return allCells().filter((c) =>
    valid.every((t) => bandFor(dist(c, parseCell(t.move)!)) === (t.feedback as Feedback).band),
  );
}

export const treasureGrid: GameDef<Secret, Pub> = {
  id: "treasure-grid",
  name: "Treasure Grid",
  emoji: "💎",
  tagline: "One gem on an 8×8 board. Six probes. Follow the heat.",
  maxTurns: 6,
  generate(rng) {
    return { secret: { col: rng.int(0, GRID - 1), row: rng.int(0, GRID - 1) }, publicInfo: { size: GRID } };
  },
  rules: () =>
    `A gem is buried on an 8×8 board. Columns are A–H, rows are 1–8 (cell "A1" is a corner, "H8" the opposite corner). ` +
    `You get 6 probes. Each probe returns how far you are from the gem in steps (|column difference| + |row difference|), ` +
    `as a band: hot = 1–2, warm = 3–4, cool = 5–7, cold = 8 or more, or "found". ` +
    `Find it in as few probes as possible. If nobody finds it, the closest single probe wins.`,
  moveFormat: () => `a cell like "D5" (column A–H, row 1–8)`,
  judge(secret, _pub, move) {
    const c = parseCell(move);
    if (!c) return { feedback: null, feedbackText: "invalid move", valid: false, solved: false };
    const band = bandFor(dist(c, secret));
    return { feedback: { band }, feedbackText: BAND_TEXT[band], valid: true, solved: band === "found" };
  },
  progress(secret, _pub, turns) {
    let best = 2 * (GRID - 1);
    for (const t of turns) {
      const c = t.valid ? parseCell(t.move) : null;
      if (c) best = Math.min(best, dist(c, secret));
    }
    return 1 - best / (2 * (GRID - 1));
  },
  heuristicMove(_pub, turns, style, rng) {
    const cands = consistentCells(turns);
    const pool = cands.length ? cands : allCells();
    switch (style) {
      case "methodical": {
        // Probe that minimises the expected number of candidates left.
        let best = pool[0]!, bestScore = Infinity;
        for (const g of allCells()) {
          const buckets = new Map<Band, number>();
          for (const c of pool) {
            const b = bandFor(dist(c, g));
            buckets.set(b, (buckets.get(b) ?? 0) + 1);
          }
          let score = 0;
          for (const n of buckets.values()) score += n * n;
          if (pool.some((c) => c.col === g.col && c.row === g.row)) score -= 0.5; // could win outright
          if (score < bestScore) [best, bestScore] = [g, score];
        }
        return { move: cellName(best), thought: `${pool.length} cells still possible; this probe splits them best.` };
      }
      case "bold": {
        const c = rng.pick(pool);
        return { move: cellName(c), thought: `Going straight for a possible gem square.` };
      }
      case "intuitive": {
        const cx = pool.reduce((s, c) => s + c.col, 0) / pool.length;
        const cy = pool.reduce((s, c) => s + c.row, 0) / pool.length;
        const c = pool.reduce((a, b) => (Math.hypot(a.col - cx, a.row - cy) <= Math.hypot(b.col - cx, b.row - cy) ? a : b));
        return { move: cellName(c), thought: `The heat centres around ${cellName(c)}.` };
      }
      case "chaotic": {
        const c = rng.next() < 0.25 ? rng.pick(allCells()) : rng.pick(pool);
        return { move: cellName(c), thought: rng.pick(["X marks the spot. Probably.", "Dig here!", "The map is upside down anyway."]) };
      }
    }
  },
};
