import type { FighterEntry } from "./fighters.ts";

export interface MatchRecord {
  roundId: number;
  fighters: FighterEntry[];
  /** Winner index, or fighters.length for a draw. */
  outcome: number;
}

export interface FighterStats {
  id: string;
  name: string;
  emoji: string;
  color: string;
  rating: number;
  matches: number;
  wins: number;
  draws: number;
  streak: number;
  form: ("W" | "L" | "D")[];
}

const K = 24;
const expected = (a: number, b: number) => 1 / (1 + 10 ** ((b - a) / 400));

/**
 * Multi-player Elo: each match is scored as pairwise games: the winner beats
 * every other fighter, losers draw with each other; a dead heat draws everyone.
 */
export function computeRatings(matches: MatchRecord[]): FighterStats[] {
  const stats = new Map<string, FighterStats>();
  const get = (f: FighterEntry) => {
    let s = stats.get(f.id);
    if (!s) stats.set(f.id, (s = { id: f.id, name: f.name, emoji: f.emoji, color: f.color, rating: 1200, matches: 0, wins: 0, draws: 0, streak: 0, form: [] }));
    return s;
  };
  for (const m of [...matches].sort((a, b) => a.roundId - b.roundId)) {
    const ps = m.fighters.map(get);
    const draw = m.outcome >= m.fighters.length;
    const delta = ps.map(() => 0);
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const si = draw ? 0.5 : i === m.outcome ? 1 : j === m.outcome ? 0 : 0.5;
        const e = expected(ps[i]!.rating, ps[j]!.rating);
        const d = (K / (ps.length - 1)) * (si - e);
        delta[i]! += d;
        delta[j]! -= d;
      }
    }
    ps.forEach((p, i) => {
      p.rating += delta[i]!;
      p.matches++;
      const r: "W" | "L" | "D" = draw ? "D" : i === m.outcome ? "W" : "L";
      if (r === "W") p.wins++;
      if (r === "D") p.draws++;
      p.streak = r === "W" ? Math.max(1, p.streak + 1) : r === "L" ? Math.min(-1, p.streak - 1) : 0;
      p.form = [...p.form, r].slice(-8);
    });
  }
  return [...stats.values()].sort((a, b) => b.rating - a.rating);
}
