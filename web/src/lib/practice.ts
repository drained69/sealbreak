// Practice mode: bet play money on the real rounds, no wallet needed. Everything lives in localStorage.
// Practice bets are settled from the real on-chain result, as if the bet had been in the real pool.
import { useSyncExternalStore } from "react";
import type { RoundView } from "./store";

export const PRACTICE_START = 100_000_000n; // 100 play USDC (6 decimals)
const KEY = "sa:practice";

export interface PracticeBet {
  roundId: number;
  outcome: number;
  amount: bigint;
  placedAt: number;
  /** undefined while the round is open; then the play-USDC paid back (0 for a loss). */
  payout?: bigint;
  result?: "won" | "lost" | "refund";
}

interface PracticeState { on: boolean; balance: bigint; bets: PracticeBet[] }

function load(): PracticeState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw) return {
      on: !!raw.on,
      balance: BigInt(raw.balance),
      bets: (raw.bets ?? []).map((b: Record<string, unknown>) => ({ ...b, amount: BigInt(b.amount as string), payout: b.payout === undefined ? undefined : BigInt(b.payout as string) })),
    };
  } catch { /* corrupt: start over */ }
  return { on: false, balance: PRACTICE_START, bets: [] };
}

let state = load();
const listeners = new Set<() => void>();
function set(next: PracticeState) {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
  listeners.forEach((l) => l());
}

export const usePractice = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
export const practiceOn = () => state.on;
export const setPractice = (on: boolean) => set({ ...state, on });
export const resetPractice = () => set({ on: state.on, balance: PRACTICE_START, bets: [] });

export function placePracticeBet(roundId: number, outcome: number, amount: bigint) {
  if (amount <= 0n) throw new Error("Enter an amount");
  if (amount > state.balance) throw new Error("Not enough play money. Reset it in My bets.");
  set({ ...state, balance: state.balance - amount, bets: [{ roundId, outcome, amount, placedAt: Date.now() }, ...state.bets] });
}

/** What a practice bet returns given the real round, mirroring the contract's payout rule. */
export function practicePayout(b: PracticeBet, v: RoundView): { payout: bigint; result: "won" | "lost" | "refund" } | undefined {
  if (v.r.status === 3) return { payout: b.amount, result: "refund" };
  if (v.r.status !== 2) return undefined;
  const winner = v.r.outcome;
  const realWinPool = v.pools[winner] ?? 0n;
  if (b.outcome !== winner) return realWinPool === 0n ? { payout: b.amount, result: "refund" } : { payout: 0n, result: "lost" };
  const total = v.r.totalPool + b.amount;
  const distributable = total - (total * BigInt(v.r.feeBps)) / 10_000n;
  return { payout: (distributable * b.amount) / (realWinPool + b.amount), result: "won" };
}

/** Settle any practice bets whose rounds have finished. Called whenever rounds refresh. */
export function settlePractice(rounds: Map<number, RoundView>) {
  let credit = 0n;
  let changed = false;
  const bets = state.bets.map((b) => {
    if (b.payout !== undefined) return b;
    const v = rounds.get(b.roundId);
    const r = v && practicePayout(b, v);
    if (!r) return b;
    changed = true;
    credit += r.payout;
    return { ...b, ...r };
  });
  if (changed) set({ ...state, balance: state.balance + credit, bets });
}
