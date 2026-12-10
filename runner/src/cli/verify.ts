import { createPublicClient, http, type PublicClient } from "viem";
import { config } from "../config.ts";
import { chain } from "../chain.ts";
import { verifyRound } from "@sealbreak/shared";
import { main, parseArgs } from "./args.ts";
import { computeWalrusBlobId } from "../storage/walrus-id.ts";

/**
 * Verify a round from public data only (Arc RPC + a Walrus aggregator). Needs no
 * keys and does not trust this project's website or house.
 *
 *   npm run verify -- 12
 *   npm run verify -- 12 --aggregator https://aggregator.walrus-testnet.walrus.space
 */
main(async () => {
  const a = parseArgs();
  const id = process.argv.slice(2).find((x) => /^\d+$/.test(x));
  if (!id) throw new Error("usage: npm run verify -- <roundId> [--aggregator URL]");
  const base = typeof a.aggregator === "string" ? a.aggregator
    : config.storage === "local" ? `http://localhost:${config.blobServerPort}` : config.walrusAggregator;
  const publicClient = createPublicClient({ chain: chain(), transport: http(config.rpcUrl) }) as PublicClient;
  const fetched = new Map<string, Uint8Array>();
  const res = await verifyRound({
    publicClient,
    arena: config.arenaAddress,
    roundId: BigInt(id),
    fetchBlob: async (blobId) => {
      const r = await fetch(`${base.replace(/\/$/, "")}/v1/blobs/${blobId}`);
      if (!r.ok) throw new Error(`blob ${blobId}: HTTP ${r.status}`);
      const bytes = new Uint8Array(await r.arrayBuffer());
      fetched.set(blobId, bytes);
      return bytes;
    },
  });
  console.log(`\nRound #${id}${res.card ? `: ${res.card.title}` : ""}\n`);
  for (const c of res.checks) console.log(`  ${c.ok ? "✔" : "✖"} ${c.label}${c.detail ? `  (${c.detail})` : ""}`);
  if (res.bundle) {
    console.log("");
    res.bundle.matches.forEach((m, i) =>
      console.log(`  ${i === res.round.pick ? "★ counted" : "         "} match ${i + 1}: ${m.game.name}: ${m.result.summary}`));
  }
  // Walrus storage proof: recompute each blob ID from the bytes the aggregator served.
  let walrusOk = fetched.size > 0;
  console.log("\n  Walrus storage proof (blob IDs recomputed from the downloaded bytes):");
  for (const [blobId, bytes] of fetched) {
    const ok = computeWalrusBlobId(bytes) === blobId;
    walrusOk &&= ok;
    console.log(`  ${ok ? "✔" : "✖"} ${blobId}  ${bytes.length} bytes${ok ? "" : "  (bytes don't match this blob ID)"}`);
  }
  console.log(`\n${res.ok ? "✅ VERIFIED: this result was sealed before betting opened and the referee was honest." : "❌ NOT VERIFIED"}`);
  console.log(walrusOk ? "✅ WALRUS: every byte read matches its Walrus blob ID; no aggregator had to be trusted." : "⚠ WALRUS: some bytes did not match their blob IDs.");
  if (!res.ok || !walrusOk) process.exitCode = 2;
});
