import { readFileSync } from "node:fs";
import path from "node:path";
import { createPublicClient, formatUnits, http, type Address } from "viem";
import { sealbreakAbi, usdcAbi } from "@sealbreak/shared";
import { chain } from "../chain.ts";
import { config, ROOT } from "../config.ts";
import { main, parseArgs } from "./args.ts";

const HELP = `Read-only: list USDC the Sealbreak contract still owes people.

  NETWORK=arc-mainnet npm run claims [-- --from <block>]

Shows unclaimed winnings / refunds / bond shares per round and address,
rounds still waiting for a reveal or cancel, and coaching tips that can be withdrawn.
Needs no private key.`;

const STATUS = ["None", "Open", "Revealed", "Cancelled"] as const;
const CHUNK = 5_000n;
const usd = (v: bigint) => `${formatUnits(v, 6)} USDC`;

main(async () => {
  const a = parseArgs();
  if (a.help) return void console.log(HELP);

  const pc = createPublicClient({ chain: chain(), transport: http(config.rpcUrl, { retryCount: 8, retryDelay: 1_500 }) });
  const arena = { address: config.arenaAddress, abi: sealbreakAbi } as const;
  let deployBlock = 0n;
  try {
    deployBlock = BigInt(JSON.parse(readFileSync(path.join(ROOT, "contracts", "deployments", `${config.network}.json`), "utf8")).deployBlock ?? 0);
  } catch {}
  const from = typeof a.from === "string" ? BigInt(a.from) : deployBlock;

  const [roundCount, tipCount, latest, held] = await Promise.all([
    pc.readContract({ ...arena, functionName: "roundCount" }) as Promise<bigint>,
    pc.readContract({ ...arena, functionName: "tipCount" }) as Promise<bigint>,
    pc.getBlockNumber(),
    pc.readContract({ address: config.usdcAddress, abi: usdcAbi, functionName: "balanceOf", args: [config.arenaAddress] }) as Promise<bigint>,
  ]);
  const now = BigInt(Math.floor(Date.now() / 1000));
  console.log(`Contract ${config.arenaAddress} on ${config.network}: ${roundCount} rounds, ${tipCount} tips, holds ${usd(held)}\n`);

  // Everyone who has a stake in a round (bets and used tips both emit BetPlaced).
  const stakers = new Map<bigint, Set<Address>>();
  const ranges: [bigint, bigint][] = [];
  for (let s = from; s <= latest; s += CHUNK) ranges.push([s, s + CHUNK - 1n < latest ? s + CHUNK - 1n : latest]);
  let done = 0;
  // One request at a time with a short pause: the public Arc RPC rate-limits eth_getLogs.
  for (let i = 0; i < ranges.length; i++) {
    const [f, t] = ranges[i]!;
    const batch = [await pc.getContractEvents({ ...arena, eventName: "BetPlaced", fromBlock: f, toBlock: t })];
    await new Promise((res) => setTimeout(res, 250));
    for (const logs of batch) for (const l of logs) {
      const { roundId, bettor } = l.args as { roundId: bigint; bettor: Address };
      if (!stakers.has(roundId)) stakers.set(roundId, new Set());
      stakers.get(roundId)!.add(bettor);
    }
    done += batch.length;
    process.stderr.write(`\r  scanning bets: ${done}/${ranges.length} block ranges`);
  }
  process.stderr.write("\n\n");

  let owed = 0n, openPools = 0n;
  const pending: string[] = [];
  for (let id = 1n; id <= roundCount; id++) {
    const r = (await pc.readContract({ ...arena, functionName: "getRound", args: [id] })) as {
      status: number; bettingEndsAt: bigint; revealDeadline: bigint; totalPool: bigint; bond: bigint;
    };
    const st = STATUS[r.status] ?? String(r.status);
    if (r.status === 1) {
      openPools += r.totalPool + r.bond;
      const phase = now < r.bettingEndsAt ? "betting open"
        : now <= r.revealDeadline ? `waiting for reveal (deadline in ${Number(r.revealDeadline - now) / 60 | 0} min)`
        : "REVEAL MISSED: anyone can cancel() now, then stakers claim stake + bond share";
      pending.push(`  round ${id}: ${phase}; pool ${usd(r.totalPool)}, bond ${usd(r.bond)}`);
      continue;
    }
    const who = [...(stakers.get(id) ?? [])];
    const amounts: bigint[] = [];
    for (const b of who) amounts.push((await pc.readContract({ ...arena, functionName: "claimable", args: [id, b] })) as bigint);
    const rows = who.map((b, i) => [b, amounts[i]!] as const).filter(([, v]) => v > 0n);
    if (!rows.length) continue;
    console.log(`Round ${id} (${st}):`);
    for (const [b, v] of rows) { console.log(`  ${b}  ${usd(v)}`); owed += v; }
  }
  if (owed === 0n) console.log("No unclaimed winnings, refunds or bond shares.");
  else console.log(`\nTotal unclaimed: ${usd(owed)}`);

  console.log(pending.length ? `\nRounds still open (${usd(openPools)} locked incl. bonds):\n${pending.join("\n")}` : "\nNo open rounds.");

  let tipsHeld = 0n;
  const tipRows: string[] = [];
  for (let t = 1n; t <= tipCount; t++) {
    const tip = (await pc.readContract({ ...arena, functionName: "getTip", args: [t] })) as { coach: Address; roundId: bigint; amount: bigint; createdAt: bigint };
    if (tip.roundId !== 0n) continue; // used in a round, or withdrawn
    tipsHeld += tip.amount;
    const unlocked = now >= tip.createdAt + 3600n;
    tipRows.push(`  tip ${t}: ${tip.coach}  ${usd(tip.amount)}${unlocked ? " (withdrawable)" : " (locked < 1h)"}`);
  }
  console.log(tipRows.length ? `\nUnused coaching tips (${usd(tipsHeld)}):\n${tipRows.join("\n")}` : "\nNo unused coaching tips.");

  const accounted = owed + openPools + tipsHeld;
  console.log(`\nContract holds ${usd(held)}; accounted for ${usd(accounted)}; difference ${usd(held - accounted)} (rounding dust / direct transfers).`);
});
