import { useSyncExternalStore } from "react";

export type Route =
  | { name: "home" }
  | { name: "round"; id: number }
  | { name: "fighters" }
  | { name: "fighter"; id: string }
  | { name: "bets" }
  | { name: "receipt"; id: number; bettor: string }
  | { name: "how" }
  | { name: "walrus" }
  | { name: "markets" }
  | { name: "privacy" }
  | { name: "market"; id: number };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  switch (parts[0]) {
    case "round": return parts[1] ? { name: "round", id: Number(parts[1]) } : { name: "home" };
    case "fighters": return parts[1] ? { name: "fighter", id: parts[1] } : { name: "fighters" };
    case "bets": return { name: "bets" };
    case "receipt": return { name: "receipt", id: Number(parts[1]), bettor: parts[2] ?? "" };
    case "how": return { name: "how" };
    case "walrus": return { name: "walrus" };
    case "privacy": return { name: "privacy" };
    case "markets": return parts[1] ? { name: "market", id: Number(parts[1]) } : { name: "markets" };
    default: return { name: "home" };
  }
}

const sub = (cb: () => void) => (window.addEventListener("hashchange", cb), () => window.removeEventListener("hashchange", cb));
export const useRoute = () => parseHash(useSyncExternalStore(sub, () => window.location.hash));
export const href = (path: string) => `#/${path.replace(/^\//, "")}`;
