import { useSyncExternalStore } from "react";

/**
 * Privacy mode: hides balances, stakes, payouts and wallet addresses on screen (for streaming,
 * screenshots or a shared screen). It only changes what this browser displays; it does not make
 * anything private on Arc, where every bet is public.
 */
const KEY = "sealbreak.privacy";
const listeners = new Set<() => void>();
let on = (() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } })();
const apply = () => document.documentElement.classList.toggle("privacy", on);
apply();

export function setPrivacy(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* storage blocked */ }
  apply();
  listeners.forEach((l) => l());
}

export const usePrivacy = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => on);

/** Save or clear a connection override, then reload so every client picks it up. */
export function saveOverride(key: "rpc" | "aggregator", value: string | undefined) {
  try {
    if (value) localStorage.setItem(`sealbreak.${key}`, value);
    else localStorage.removeItem(`sealbreak.${key}`);
  } catch { /* storage blocked */ }
  window.location.reload();
}
