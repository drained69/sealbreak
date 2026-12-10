import { config } from "../config.ts";
import { loadLedger } from "../state.ts";
import { now } from "./util.ts";

/**
 * The house: plays and seals each round's matches, opens the market on Arc, and reveals the result
 * once betting closes. Entry points used by the CLIs live here.
 */
export { sealAndOpenRound, type NewRoundOptions } from "./open-round.ts";
export { revealDue } from "./reveal.ts";
export { openTips } from "./tips.ts";

export async function openRoundCount(): Promise<number> {
  const t = now();
  const arena = config.arenaAddress.toLowerCase();
  return (await loadLedger()).filter((r) => r.status === "open" && r.bettingEndsAt > t && r.arena.toLowerCase() === arena).length;
}
