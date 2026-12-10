import { type Hex } from "viem";
import { type Bundle } from "@sealbreak/shared";
import { config } from "../config.ts";
import { clients, sendAndWait, explorerTx, type Clients } from "../chain.ts";
import { blobStore, type BlobStore } from "../storage/index.ts";
import { loadLedger, readTranscript, upsertRecord } from "../state.ts";
import { writeJournals } from "../journals.ts";
import { log, now, sleep } from "./util.ts";

interface RoundState { status: number; numMatches: number; picked: boolean; pick: number; drawBlock: bigint }

/** Wait until the chain is past `block` (mining on the local chain, polling on Arc). */
async function waitPastBlock(cl: Clients, block: bigint) {
  for (let i = 0; i < 120; i++) {
    if ((await cl.publicClient.getBlockNumber({ cacheTime: 0 })) > block) return;
    if (config.network === "local") await cl.publicClient.request({ method: "evm_mine" as never, params: [] as never });
    else await sleep(1000);
  }
  throw new Error(`chain did not pass block ${block}`);
}

/** Reveal every round whose betting has closed. Returns how many were revealed. */
export async function revealDue(deps?: { cl?: Clients; store?: BlobStore }) {
  const cl = deps?.cl ?? clients();
  let store = deps?.store;
  const ledger = await loadLedger();
  let revealed = 0;
  // Hardhat only advances block time when a block is mined; nudge it so eth_call sees "now".
  if (config.network === "local" && ledger.some((r) => r.status === "open")) {
    await cl.publicClient.request({ method: "evm_mine" as never, params: [] as never }).catch(() => {});
  }
  const chainNow = Number((await cl.publicClient.getBlock()).timestamp);
  for (const rec of ledger) {
    if (rec.status !== "open" || rec.arena.toLowerCase() !== cl.arena.address.toLowerCase()) continue;
    const id = BigInt(rec.roundId);
    const read = async () => (await cl.publicClient.readContract({ ...cl.arena, functionName: "getRound", args: [id] })) as RoundState;
    let r = await read();
    if (r.status === 2) { rec.status = "revealed"; await upsertRecord(rec); continue; }
    if (r.status === 3) { rec.status = "cancelled"; await upsertRecord(rec); continue; }
    const t = Math.max(chainNow, config.network === "local" ? 0 : now() - 30);
    if (chainNow < rec.bettingEndsAt) continue;
    if (t > rec.revealDeadline) { log(`⚠ round #${rec.roundId} missed its reveal window`); rec.status = "failed"; await upsertRecord(rec); continue; }
    try {
      // Bundles: schedule the pick for the next block (unless someone already did), then wait for it.
      if (r.numMatches > 1 && !r.picked) {
        if (r.drawBlock === 0n) {
          await sendAndWait(cl, { ...cl.arena, functionName: "draw", args: [id] } as never);
          r = await read();
          log(`🎲 round #${rec.roundId}: counted match will be picked by Arc block #${r.drawBlock}`);
        }
        await waitPastBlock(cl, r.drawBlock);
      }
      const receipt = await sendAndWait(cl, {
        ...cl.arena,
        functionName: "reveal",
        args: [id, rec.outcomes, rec.key as Hex, rec.transcriptHash as Hex],
      } as never);
      r = await read();
      rec.status = "revealed";
      rec.pick = r.pick;
      rec.revealedTx = receipt.transactionHash;
      await upsertRecord(rec);
      revealed++;
      log(`🔓 round #${rec.roundId} unsealed: match ${r.pick + 1}/${r.numMatches} counted. ${rec.summaries[r.pick]}  ${explorerTx(receipt.transactionHash)}`);
    } catch (e) {
      const msg = (e as Error).message;
      if (/DrawExpired/.test(msg)) {
        log(`⚠ round #${rec.roundId}: the pick expired before anyone read it; it can only be cancelled now`);
        rec.status = "failed";
        await upsertRecord(rec);
      } else log(`⚠ reveal #${rec.roundId} failed: ${msg.split("\n")[0]}`);
      continue;
    }
    // Now that the result is public, every fighter reflects on it.
    try {
      store ??= await blobStore();
      await writeJournals(JSON.parse(await readTranscript(rec.commitment)) as Bundle, rec.pick!, Number(rec.roundId), store, log);
    } catch (e) {
      log(`⚠ journals for #${rec.roundId} failed: ${(e as Error).message.split("\n")[0]}`);
    }
  }
  return revealed;
}
