/**
 * Walrus blob IDs are not random names: they're derived from the blob's bytes by
 * Walrus's own erasure-coding (RS2 across the committee's shards). Recomputing the
 * ID from bytes you downloaded proves they're exactly what Walrus stores under that
 * ID, without trusting the aggregator that served them. The official Walrus client
 * runs the same check on every read.
 */

/** Shard count of the Walrus committee (mainnet and testnet both run 1000). */
export const WALRUS_SHARDS = 1000;

/** Where a blob lives on Sui, as returned by Morse when it was written. */
export interface WalrusRefs {
  /** Morse entry in the house's publication. */
  morseEntryId?: string;
  /** Sui object that owns the blob's storage (end epoch, deletable flag...). */
  suiBlobObject?: string;
  /** Sui transaction that certified it. */
  suiTx?: string;
}

/** Walrus's 43-character blob ID: the 32-byte ID as unpadded URL-safe base64. */
export function blobIdFromBytes(id: Uint8Array): string {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  for (let i = 0; i < id.length; i += 3) {
    const n = (id[i]! << 16) | ((id[i + 1] ?? 0) << 8) | (id[i + 2] ?? 0);
    const chars = i + 1 >= id.length ? 2 : i + 2 >= id.length ? 3 : 4;
    for (let k = 0; k < chars; k++) out += abc[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

export const isWalrusBlobId = (s: string) => /^[A-Za-z0-9_-]{43}$/.test(s);
