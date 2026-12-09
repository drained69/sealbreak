import { useEffect, useSyncExternalStore } from "react";
import type { Address } from "viem";
import type { RoundCard, RoundOnChain } from "@sealed-arena/shared";
import { arena, publicClient, usdc } from "./chain";
import { fetchCard } from "./blobs";

export type Phase = "betting" | "unsealing" | "revealed" | "cancelled" | "expired";

export interface RoundView {
  id: number;
  r: RoundOnChain;
  pools: bigint[];
  card?: RoundCard;
  cardError?: string;
}

export const phaseOf = (r: RoundOnChain, now = Date.now() / 1000): Phase =>
  r.status === 2 ? "revealed"
  : r.status === 3 ? "cancelled"
  : now < Number(r.bettingEndsAt) ? "betting"
  : now <= Number(r.revealDeadline) ? "unsealing"
  : "expired";

interface State {
  loaded: boolean;
  error?: string;
  rounds: Map<number, RoundView>;
  account?: Address;
  balance?: bigint;
  allowance?: bigint;
  minBet?: bigint;
  /** Bumps every second so countdowns re-render. */
  tick: number;
}

let state: State = { loaded: false, rounds: new Map(), tick: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

async function loadRound(id: number): Promise<RoundView> {
  const [r, pools] = await Promise.all([
    publicClient.readContract({ ...arena, functionName: "getRound", args: [BigInt(id)] }) as Promise<unknown> as Promise<RoundOnChain>,
    publicClient.readContract({ ...arena, functionName: "getOutcomePools", args: [BigInt(id)] }) as Promise<readonly bigint[]>,
  ]);
  const prev = state.rounds.get(id);
  const view: RoundView = { id, r, pools: [...pools].slice(0, r.numOutcomes), card: prev?.card, cardError: prev?.cardError };
  if (!view.card && !view.cardError) {
    try {
      view.card = await fetchCard(r.cardBlobId);
    } catch (e) {
      view.cardError = (e as Error).message;
    }
  }
  return view;
}

let refreshing = false;
export async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const [count, minBet] = await Promise.all([
      publicClient.readContract({ ...arena, functionName: "roundCount" }) as Promise<bigint>,
      state.minBet === undefined ? (publicClient.readContract({ ...arena, functionName: "minBet" }) as Promise<bigint>) : Promise.resolve(state.minBet),
    ]);
    const ids: number[] = [];
    for (let i = Number(count); i >= 1; i--) {
      const known = state.rounds.get(i);
      // Settled rounds never change pools/status again, except claims (not tracked here).
      if (!known || known.r.status === 1 || (!known.card && !known.cardError)) ids.push(i);
    }
    const loaded = await Promise.all(ids.map((id) => loadRound(id).catch(() => undefined)));
    const rounds = new Map(state.rounds);
    loaded.forEach((v) => v && rounds.set(v.id, v));
    set({ rounds, loaded: true, error: undefined, minBet });
    if (state.account) await refreshAccount();
  } catch (e) {
    set({ loaded: true, error: (e as Error).message });
  } finally {
    refreshing = false;
  }
}

export async function refreshRound(id: number) {
  const v = await loadRound(id);
  const rounds = new Map(state.rounds);
  rounds.set(id, v);
  set({ rounds });
}

export async function refreshAccount() {
  const a = state.account;
  if (!a) return;
  const [balance, allowance] = await Promise.all([
    publicClient.readContract({ ...usdc, functionName: "balanceOf", args: [a] }) as Promise<bigint>,
    publicClient.readContract({ ...usdc, functionName: "allowance", args: [a, arena.address] }) as Promise<bigint>,
  ]);
  set({ balance, allowance });
}

export function setAccount(account?: Address) {
  set({ account, balance: undefined, allowance: undefined });
  if (account) {
    localStorage.setItem("sa:account", account);
    void refreshAccount();
  } else localStorage.removeItem("sa:account");
}

let started = false;
function start() {
  if (started) return;
  started = true;
  void refresh();
  setInterval(() => void refresh(), 6000);
  setInterval(() => set({ tick: state.tick + 1 }), 1000);
  const eth = window.ethereum;
  if (eth) {
    eth.on?.("accountsChanged", (accs: string[]) => setAccount(accs[0] as Address | undefined));
    const saved = localStorage.getItem("sa:account");
    if (saved) {
      eth.request({ method: "eth_accounts" }).then((accs) => {
        const list = accs as Address[];
        if (list.some((x) => x.toLowerCase() === saved.toLowerCase())) setAccount(list[0]);
      }).catch(() => {});
    }
  }
}

export function useStore(): State {
  useEffect(() => { start(); }, []);
  return useSyncExternalStore(subscribe, () => state);
}

export const getState = () => state;
