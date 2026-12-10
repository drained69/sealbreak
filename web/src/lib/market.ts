import { useEffect, useState } from "react";
import type { Address, Hash } from "viem";
import type { RoundCard } from "@sealbreak/shared";
import { arena, publicClient } from "./chain";
import { phaseOf, type Phase, type RoundView } from "./store";
import { payoutMultiple } from "./format";

// ───────────── Per-outcome numbers ─────────────

export interface OutcomeStats {
  index: number;
  label: string;
  pool: bigint;
  /** Share of the total pool, 0–1. */
  share: number;
  /** What 1 USDC returns if this outcome wins, after the house fee; null if nobody backed it. */
  multiple: number | null;
  /** Market-implied probability (pool share), 0–1. */
  implied: number;
  /** USDC staked on this outcome through coaching tips (those stakes ride as bets). */
  coached: bigint;
  won: boolean;
}

export const coachTotal = (card: RoundCard, outcome: number) =>
  card.coaching.filter((c) => card.fighters[outcome]?.id === c.fighterId).reduce((a, c) => a + BigInt(c.amount), 0n);

export function outcomeStats(v: RoundView): OutcomeStats[] {
  const total = v.r.totalPool;
  const labels = v.card?.outcomes ?? v.pools.map((_, i) => `Outcome ${i + 1}`);
  return labels.map((label, index) => {
    const pool = v.pools[index] ?? 0n;
    const share = total > 0n ? Number((pool * 1_000_000n) / total) / 1_000_000 : 0;
    return {
      index,
      label,
      pool,
      share,
      multiple: payoutMultiple(pool, total, v.r.feeBps),
      implied: share,
      coached: v.card ? coachTotal(v.card, index) : 0n,
      won: v.r.status === 2 && v.r.outcome === index,
    };
  });
}

/** The outcome with the biggest pool (the market favourite), if any money is in. */
export const favourite = (stats: OutcomeStats[]) =>
  stats.reduce<OutcomeStats | undefined>((best, s) => (s.pool > 0n && (!best || s.pool > best.pool) ? s : best), undefined);

// ───────────── Across all markets ─────────────

export interface MarketTotals {
  markets: number;
  open: number;
  settling: number;
  settled: number;
  cancelled: number;
  volume: bigint;
  openInterest: bigint;
  bonds: bigint;
  largest?: RoundView;
}

export function marketTotals(rounds: RoundView[]): MarketTotals {
  const t: MarketTotals = { markets: rounds.length, open: 0, settling: 0, settled: 0, cancelled: 0, volume: 0n, openInterest: 0n, bonds: 0n };
  for (const v of rounds) {
    const p = phaseOf(v.r);
    if (p === "betting") t.open++;
    else if (p === "unsealing") t.settling++;
    else if (p === "revealed") t.settled++;
    else t.cancelled++;
    t.volume += v.r.totalPool;
    if (p === "betting" || p === "unsealing") { t.openInterest += v.r.totalPool; t.bonds += v.r.bond; }
    if (!t.largest || v.r.totalPool > t.largest.r.totalPool) t.largest = v;
  }
  return t;
}

export const PHASE_ORDER: Phase[] = ["betting", "unsealing", "revealed", "expired", "cancelled"];

// ───────────── Bet activity from Arc logs ─────────────

export interface BetEvent {
  bettor: Address;
  outcome: number;
  amount: bigint;
  block: bigint;
  time: number;
  tx: Hash;
}

const blockTimes = new Map<bigint, number>();
async function timeOf(block: bigint): Promise<number> {
  let t = blockTimes.get(block);
  if (t === undefined) {
    t = Number((await publicClient.getBlock({ blockNumber: block })).timestamp);
    blockTimes.set(block, t);
  }
  return t;
}

/** First block at or after `ts`, by binary search over block timestamps (about 25 reads, cached). */
async function blockAtOrAfter(ts: number, latest: bigint): Promise<bigint> {
  let lo = 0n, hi = latest;
  if ((await timeOf(hi)) < ts) return hi;
  while (lo < hi) {
    const mid = (lo + hi) / 2n;
    if ((await timeOf(mid)) < ts) lo = mid + 1n; else hi = mid;
  }
  return lo;
}

const CHUNK = 5_000n;
const activity = new Map<number, Promise<BetEvent[]>>();

/** Every bet placed in a round, oldest first. Settled rounds are cached for the session. */
export function loadBets(v: RoundView): Promise<BetEvent[]> {
  const settled = v.r.status !== 1;
  const cached = activity.get(v.id);
  if (cached && settled) return cached;
  const p = (async () => {
    const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
    const from = await blockAtOrAfter(Number(v.r.createdAt), latest);
    const to = settled || Date.now() / 1000 > Number(v.r.bettingEndsAt)
      ? await blockAtOrAfter(Number(v.r.bettingEndsAt) + 1, latest)
      : latest;
    const out: BetEvent[] = [];
    for (let a = from > 2n ? from - 2n : 0n; a <= to; a += CHUNK) {
      const b = a + CHUNK - 1n < to ? a + CHUNK - 1n : to;
      const logs = await publicClient.getContractEvents({ ...arena, eventName: "BetPlaced", args: { roundId: BigInt(v.id) }, fromBlock: a, toBlock: b });
      for (const l of logs) {
        const args = l.args as { bettor: Address; outcome: number; amount: bigint };
        out.push({ bettor: args.bettor, outcome: Number(args.outcome), amount: args.amount, block: l.blockNumber!, time: 0, tx: l.transactionHash! });
      }
    }
    for (const e of out) e.time = await timeOf(e.block);
    return out.sort((x, y) => (x.block === y.block ? 0 : x.block < y.block ? -1 : 1));
  })();
  activity.set(v.id, p);
  p.catch(() => activity.delete(v.id));
  return p;
}

export function useBets(v: RoundView | undefined) {
  const [state, setState] = useState<{ bets?: BetEvent[]; error?: string; loading: boolean }>({ loading: true });
  const key = v ? `${v.id}:${v.r.totalPool}:${v.r.status}` : "";
  useEffect(() => {
    if (!v) return;
    let dead = false;
    setState((s) => ({ ...s, loading: true }));
    loadBets(v)
      .then((bets) => !dead && setState({ bets, loading: false }))
      .catch((e) => !dead && setState({ error: (e as Error).message, loading: false }));
    return () => { dead = true; };
  }, [key]);
  return state;
}

/** Bettor count, bet count, average and largest bet. */
export function betSummary(bets: BetEvent[]) {
  const bettors = new Set(bets.map((b) => b.bettor.toLowerCase()));
  const sum = bets.reduce((a, b) => a + b.amount, 0n);
  const largest = bets.reduce((a, b) => (b.amount > a ? b.amount : a), 0n);
  return { bets: bets.length, bettors: bettors.size, average: bets.length ? sum / BigInt(bets.length) : 0n, largest, volume: sum };
}
