import { useSyncExternalStore } from "react";

/** Light or dark theme. Light by default; the choice is remembered in this browser. */
export type Theme = "light" | "dark";
const KEY = "sealbreak.theme";
const listeners = new Set<() => void>();
let theme: Theme = (() => { try { return localStorage.getItem(KEY) === "dark" ? "dark" : "light"; } catch { return "light"; } })();
const apply = () => {
  if (theme === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
};
apply();

export function setTheme(t: Theme) {
  theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* storage blocked */ }
  apply();
  listeners.forEach((l) => l());
}

export const useTheme = () =>
  useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => theme);
