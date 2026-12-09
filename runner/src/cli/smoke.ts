import { createWalletClient, formatUnits, http, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { config } from "../config.ts";
import { clients } from "../chain.ts";
import { revealDue, sealAndOpenRound } from "../house.ts";
import { verifyRound } from "@sealed-arena/shared";
import { blobStore } from "../storage/index.ts";
import { main } from "./args.ts";

/**
 * Local end-to-end smoke test: open a round, bet on every outcome from a dev
 * account, wait out the betting window, reveal, verify from public data, claim.
 */
main(async () => {
  if (config.network !== "local") throw new Error("smoke test only runs against NETWORK=local");
  const cl = clients();
  const store = await blobStore();
  const rec = await sealAndOpenRound({ bettingMinutes: 0.5 }, { cl, store });
  const id = BigInt(rec.roundId);

  // Hardhat dev account #2: a public, well-known test key.
  const bettor = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
  const wc = createWalletClient({ chain: cl.chain, account: bettor, transport: http(config.rpcUrl) });
  const wait = async (hash: `0x${string}`) => cl.publicClient.waitForTransactionReceipt({ hash });
  await wait(await wc.writeContract({ ...cl.usdc, functionName: "approve", args: [cl.arena.address, parseUnits("1000", 6)] }));
  const round = await cl.publicClient.readContract({ ...cl.arena, functionName: "getRound", args: [id] });
  for (let o = 0; o < round.numOutcomes; o++) {
    await wait(await wc.writeContract({ ...cl.arena, functionName: "bet", args: [id, o, parseUnits(String(5 * (o + 1)), 6)] }));
  }
  console.log(`✔ bet on all ${round.numOutcomes} outcomes`);

  const pre = await verifyRound({ publicClient: cl.publicClient as never, arena: cl.arena.address, roundId: id, fetchBlob: (b) => store.get(b) });
  if (pre.checks.filter((c) => c.label !== "Unsealed on Arc").some((c) => !c.ok)) throw new Error("pre-reveal checks failed");
  console.log("✔ sealed round checks out before reveal");

  const wait_s = Number(round.bettingEndsAt) - Math.floor(Date.now() / 1000) + 2;
  console.log(`… waiting ${wait_s}s for betting to close`);
  await new Promise((r) => setTimeout(r, Math.max(0, wait_s) * 1000));
  if ((await revealDue({ cl })) < 1) throw new Error("reveal did not happen");

  const post = await verifyRound({ publicClient: cl.publicClient as never, arena: cl.arena.address, roundId: id, fetchBlob: (b) => store.get(b) });
  for (const c of post.checks) console.log(`  ${c.ok ? "✔" : "✖"} ${c.label}`);
  if (!post.ok) throw new Error("verification failed");

  const claimable = await cl.publicClient.readContract({ ...cl.arena, functionName: "claimable", args: [id, bettor.address] });
  await wait(await wc.writeContract({ ...cl.arena, functionName: "claim", args: [id] }));
  console.log(`✔ claimed ${formatUnits(claimable, 6)} USDC. ${post.transcript!.result.summary}\n\n✅ smoke test passed`);
});
