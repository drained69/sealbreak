import { config } from "../config.ts";
import { openRoundCount, revealDue, sealAndOpenRound } from "../house/index.ts";
import { parseArgs } from "./args.ts";

/**
 * The house daemon: keeps `HOUSE_OPEN_ROUNDS` rounds open for betting and
 * unseals each one as soon as its betting window closes.
 */
const a = parseArgs();
const target = typeof a.open === "string" ? Number(a.open) : config.house.targetOpenRounds;
const minutes = typeof a.minutes === "string" ? Number(a.minutes) : undefined;
let stopping = false;
process.on("SIGINT", () => { stopping = true; console.log("\nStopping after this tick…"); });

console.log(`🏟️  Sealbreak house on ${config.network} · arena ${config.arenaAddress} · storage ${config.storage} · keeping ${target} round(s) open`);

while (!stopping) {
  try {
    await revealDue();
    let open = await openRoundCount();
    while (open < target && !stopping) {
      await sealAndOpenRound({ bettingMinutes: minutes });
      open++;
    }
  } catch (e) {
    console.error(`⚠ house tick failed: ${(e as Error).message.split("\n")[0]}`);
  }
  for (let i = 0; i < config.house.pollSeconds && !stopping; i++) await new Promise((r) => setTimeout(r, 1000));
}
process.exit(0);
