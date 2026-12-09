import { sealAndOpenRound } from "../house.ts";
import { main, parseArgs } from "./args.ts";

const HELP = `Play one AI match, seal it on Walrus, and open a betting round on Arc.

  npm run round -- [--game deep-dive|codebreaker|treasure-grid]
                   [--fighters grinder,high-roller,oracle,chaos-monkey]
                   [--minutes 15] [--brain auto|claude|heuristic]`;

main(async () => {
  const a = parseArgs();
  if (a.help) return void console.log(HELP);
  await sealAndOpenRound({
    gameId: typeof a.game === "string" ? a.game : undefined,
    fighterIds: typeof a.fighters === "string" ? a.fighters.split(",").map((s) => s.trim()) : undefined,
    bettingMinutes: typeof a.minutes === "string" ? Number(a.minutes) : undefined,
    brain: typeof a.brain === "string" ? (a.brain as "auto") : undefined,
  });
});
