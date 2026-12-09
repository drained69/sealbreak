import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import type { Hex } from "viem";
import { config } from "./config.ts";

/** The house's secret ledger. Never commit it: it holds the keys that unseal every open round. */
export interface SealedRecord {
  /** Empty until the createRound tx lands. Records are keyed by commitment. */
  roundId: string;
  network: string;
  arena: string;
  /** Outcome of each sealed match, in bundle order. */
  outcomes: number[];
  /** Summary of each sealed match. */
  summaries: string[];
  tipIds: number[];
  key: Hex;
  transcriptHash: Hex;
  commitment: Hex;
  cardBlobId: string;
  sealedBlobId: string;
  bettingEndsAt: number;
  revealDeadline: number;
  createdTx?: string;
  revealedTx?: string;
  status: "pending" | "open" | "revealed" | "cancelled" | "failed";
  /** Set at reveal: index of the match the Arc block hash picked. */
  pick?: number;
}

const file = () => path.join(config.stateDir, `${config.network}-rounds.json`);

export async function loadLedger(): Promise<SealedRecord[]> {
  try {
    return JSON.parse(await readFile(file(), "utf8"));
  } catch {
    return [];
  }
}

export async function saveLedger(records: SealedRecord[]) {
  await mkdir(config.stateDir, { recursive: true });
  const tmp = file() + ".tmp";
  await writeFile(tmp, JSON.stringify(records, null, 2), { mode: 0o600 });
  await rename(tmp, file());
}

export async function upsertRecord(rec: SealedRecord) {
  const all = await loadLedger();
  const i = all.findIndex((r) => r.commitment === rec.commitment);
  if (i >= 0) all[i] = rec;
  else all.push(rec);
  await saveLedger(all);
}

/** Keep the plaintext bundle too, so the house can always re-publish it. */
export async function archiveTranscript(name: string, json: string) {
  const dir = path.join(config.stateDir, "transcripts");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${name}.json`), json, { mode: 0o600 });
}

export async function readTranscript(name: string): Promise<string> {
  return readFile(path.join(config.stateDir, "transcripts", `${name}.json`), "utf8");
}
