import { formatUnits } from "viem";
import { clients, explorerTx, sendAndWait } from "../chain.ts";
import { main, parseArgs } from "./args.ts";

const HELP = `Cancel rounds whose reveal deadline has passed.

  npm run cancel -- --round 7[,8,...]

Anyone may cancel such a round. If nobody staked in it, the contract returns the bond to the
house that opened it; otherwise bettors and coaches can then claim their stake plus a share of
the bond. Sent from HOUSE_PRIVATE_KEY, which pays the (USDC) gas.`;

main(async () => {
  const a = parseArgs();
  if (a.help || typeof a.round !== "string") return void console.log(HELP);
  const cl = clients();
  const now = (await cl.publicClient.getBlock()).timestamp; // chain time decides, not this machine's clock
  for (const id of a.round.split(",").map((s) => BigInt(s.trim()))) {
    const r = (await cl.publicClient.readContract({ ...cl.arena, functionName: "getRound", args: [id] })) as {
      status: number; revealDeadline: bigint; totalPool: bigint; bond: bigint; house: string;
    };
    if (r.status !== 1) { console.log(`round ${id}: not open (status ${r.status}), skipping`); continue; }
    if (now <= r.revealDeadline) { console.log(`round ${id}: reveal window still open for ${(r.revealDeadline - now) / 60n} min; reveal it instead (npm run reveal)`); continue; }
    const receipt = await sendAndWait(cl, { ...cl.arena, functionName: "cancel", args: [id] } as never);
    const where = r.totalPool === 0n
      ? `bond ${formatUnits(r.bond, 6)} USDC returned to house ${r.house}`
      : `stakers can now claim stake + share of the ${formatUnits(r.bond, 6)} USDC bond`;
    console.log(`round ${id}: cancelled, ${where}  ${explorerTx(receipt.transactionHash)}`);
  }
});
