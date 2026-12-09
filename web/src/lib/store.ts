import { useEffect, useSyncExternalStore } from "react";
import { hexToString, type Address } from "viem";
import type { RoundCard, RoundOnChain } from "@sealbreak/shared";
import { arena, guestAccount, publicClient, usdc } from "./chain";
import { fetchCard } from "./blobs";
import { settlePractice } from "./practice";

export type Phase = "betting" | "unsealing" | "revealed" | "cancelled" | "expired";

export interface RoundView {
  id: number;
  r: RoundOnChain;
  pools: bigint[];
  /** Result of every sealed match, once revealed. */
  matchOutcomes?: number[];
  card?: RoundCard;
  cardError?: string;
}

export interface TipView {
  id: number;
  coach: Address;
  createdAt: number;
  /** 0 = waiting for a round; -1 = withdrawn; otherwise the round it backed. */
  roundId: number;
  outcome: number;
  fighterId: string;
  amount: bigint;
  text: string;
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
  minTip?: bigint;
  /** 0 = no cap. */
  maxBet?: bigint;
  maxTip?: bigint;
  paused?: boolean;
  tips: Map<number, TipView>;
  /** Bumps every second so countdowns re-render. */
  tick: number;
}

let state: State = { loaded: false, rounds: new Map(), tips: new Map(), tick: 0 };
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
  const view: RoundView = { id, r, pools: [...pools].slice(0, r.numOutcomes), matchOutcomes: prev?.matchOutcomes, card: prev?.card, cardError: prev?.cardError };
  if (r.status === 2 && !view.matchOutcomes) {
    const mo = (await publicClient.readContract({ ...arena, functionName: "getMatchOutcomes", args: [BigInt(id)] })) as readonly number[];
    view.matchOutcomes = [...mo].map(Number);
  }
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
    const [count, minBet, maxBet, maxTip, paused] = await Promise.all([
      publicClient.readContract({ ...arena, functionName: "roundCount" }) as Promise<bigint>,
      state.minBet === undefined ? (publicClient.readContract({ ...arena, functionName: "minBet" }) as Promise<bigint>) : Promise.resolve(state.minBet),
      publicClient.readContract({ ...arena, functionName: "maxBet" }) as Promise<bigint>,
      publicClient.readContract({ ...arena, functionName: "maxTip" }) as Promise<bigint>,
      publicClient.readContract({ ...arena, functionName: "paused" }) as Promise<boolean>,
    ]);
    const ids: number[] = [];
    for (let i = Number(count); i >= 1; i--) {
      const known = state.rounds.get(i);
      // Settled rounds never change pools/status again, except claims (not tracked here).
      if (!known || known.r.status === 1 || (!known.card && !known.cardError)) ids.push(i);
    }
    const [loaded, tips] = await Promise.all([Promise.all(ids.map((id) => loadRound(id).catch(() => undefined))), loadTips()]);
    const rounds = new Map(state.rounds);
    loaded.forEach((v) => v && rounds.set(v.id, v));
    set({ rounds, tips, loaded: true, error: undefined, minBet, maxBet, maxTip, paused });
    settlePractice(rounds);
    if (state.account) await refreshAccount();
  } catch (e) {
    set({ loaded: true, error: (e as Error).message });
  } finally {
    refreshing = false;
  }
}

const WITHDRAWN = 2n ** 64n - 1n;

/** Coaching tips: new ones, plus any still waiting (they can be used or withdrawn). */
async function loadTips(): Promise<Map<number, TipView>> {
  const [count, minTip] = await Promise.all([
    publicClient.readContract({ ...arena, functionName: "tipCount" }) as Promise<bigint>,
    state.minTip === undefined ? (publicClient.readContract({ ...arena, functionName: "minTip" }) as Promise<bigint>) : Promise.resolve(state.minTip),
  ]);
  if (state.minTip === undefined) set({ minTip });
  const tips = new Map(state.tips);
  const ids: number[] = [];
  for (let i = Number(count); i >= 1; i--) {
    const t = tips.get(i);
    if (!t || t.roundId === 0) ids.push(i);
  }
  await Promise.all(ids.map(async (id) => {
    const t = (await publicClient.readContract({ ...arena, functionName: "getTip", args: [BigInt(id)] })) as {
      coach: Address; createdAt: bigint; roundId: bigint; outcome: number; fighterId: `0x${string}`; amount: bigint; text: string;
    };
    tips.set(id, {
      id,
      coach: t.coach,
      createdAt: Number(t.createdAt),
      roundId: t.roundId === WITHDRAWN ? -1 : Number(t.roundId),
      outcome: t.outcome,
      fighterId: hexToString(t.fighterId, { size: 32 }),
      amount: t.amount,
      text: t.text,
    });
  }));
  return tips;
}

export async function refreshTips() {
  set({ tips: await loadTips() });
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
  const saved = localStorage.getItem("sa:account");
  const guest = guestAccount();
  if (saved && guest && guest.address.toLowerCase() === saved.toLowerCase()) setAccount(guest.address);
  const eth = window.ethereum;
  if (eth) {
    eth.on?.("accountsChanged", (accs: string[]) => {
      if (state.account && guestAccount()?.address === state.account) return; // the extension doesn't control the guest wallet
      setAccount(accs[0] as Address | undefined);
    });
    if (saved && !(guest && guest.address.toLowerCase() === saved.toLowerCase())) {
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
