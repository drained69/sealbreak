import { createWalletClient, formatUnits, http, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { config } from "../config.ts";
import { clients } from "../chain.ts";
import { revealDue, sealAndOpenRound } from "../house/index.ts";
import { fighterKey, verifyRound } from "@sealbreak/shared";
import { blobStore } from "../storage/index.ts";
import { computeWalrusBlobId } from "../storage/walrus-id.ts";
import { main } from "./args.ts";

/**
 * Local end-to-end smoke test: coach a fighter, open a 5-match round, bet on
 * every outcome, wait out the betting window, pick + reveal, verify from public
 * data, claim.
 */
main(async () => {
  if (config.network !== "local") throw new Error("smoke test only runs against NETWORK=local");
  const cl = clients();
  const store = await blobStore();

  // Hardhat dev account #2: a public, well-known test key.
  const fan = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
  const wc = createWalletClient({ chain: cl.chain, account: fan, transport: http(config.rpcUrl) });
  const wait = async (hash: `0x${string}`) => {
    const r = await cl.publicClient.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`tx ${hash} reverted`);
    return r;
  };
  await wait(await wc.writeContract({ ...cl.usdc, functionName: "approve", args: [cl.arena.address, parseUnits("1000", 6)] }));

  const tipText = "Be bold: go for the win early.";
  await wait(await wc.writeContract({ ...cl.arena, functionName: "coach", args: [fighterKey("oracle"), tipText, parseUnits("2", 6)] }));
  console.log(`✔ coached The Oracle: "${tipText}" (2 USDC)`);

  const rec = await sealAndOpenRound({ bettingMinutes: 0.5, matches: 5, fighterIds: ["grinder", "oracle", "chaos-monkey"] }, { cl, store });
  const id = BigInt(rec.roundId);
  if (!rec.tipIds.length) throw new Error("the house ignored the coaching tip");

  const round = await cl.publicClient.readContract({ ...cl.arena, functionName: "getRound", args: [id] });
  for (let o = 0; o < round.numOutcomes; o++) {
    await wait(await wc.writeContract({ ...cl.arena, functionName: "bet", args: [id, o, parseUnits(String(5 * (o + 1)), 6)] }));
  }
  console.log(`✔ bet on all ${round.numOutcomes} outcomes; the tip's 2 USDC rides on The Oracle`);

  const pre = await verifyRound({ publicClient: cl.publicClient as never, arena: cl.arena.address, roundId: id, fetchBlob: (b) => store.get(b) });
  const preFail = pre.checks.filter((c) => c.label !== "Unsealed on Arc" && !c.ok);
  if (preFail.length) throw new Error(`pre-reveal checks failed: ${preFail.map((c) => c.label).join(", ")}`);
  if (pre.card?.coaching[0]?.text !== tipText) throw new Error("tip missing from the public card");
  console.log("✔ sealed round checks out before reveal (card, coaching, fingerprint)");

  const wait_s = Number(round.bettingEndsAt) - Math.floor(Date.now() / 1000) + 2;
  console.log(`… waiting ${wait_s}s for betting to close`);
  await new Promise((r) => setTimeout(r, Math.max(0, wait_s) * 1000));
  if ((await revealDue({ cl })) < 1) throw new Error("reveal did not happen");

  const post = await verifyRound({ publicClient: cl.publicClient as never, arena: cl.arena.address, roundId: id, fetchBlob: (b) => store.get(b) });
  for (const c of post.checks) console.log(`  ${c.ok ? "✔" : "✖"} ${c.label}${c.detail && !c.ok ? `  (${c.detail})` : ""}`);
  if (!post.ok) throw new Error("verification failed");
  for (const b of [post.round.cardBlobId, post.round.sealedBlobId])
    if (computeWalrusBlobId(await store.get(b)) !== b) throw new Error(`blob ${b} does not match its Walrus blob ID`);
  console.log("✔ card and sealed bundle bytes re-encode to their Walrus blob IDs");

  const claimable = await cl.publicClient.readContract({ ...cl.arena, functionName: "claimable", args: [id, fan.address] });
  if (claimable > 0n) await wait(await wc.writeContract({ ...cl.arena, functionName: "claim", args: [id] }));
  const counted = post.bundle!.matches[post.round.pick]!;
  console.log(`✔ match ${post.round.pick + 1} of 5 counted (${counted.game.name}): ${counted.result.summary}`);
  console.log(`✔ claimed ${formatUnits(claimable, 6)} USDC (coach bonus ${formatUnits(post.round.coachCut, 6)} USDC to winning coaches)\n\n✅ smoke test passed`);
});
