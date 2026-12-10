import { BlobEncoder } from "@mysten/walrus-wasm";
import { blobIdFromBytes, WALRUS_SHARDS } from "@sealbreak/shared";

let encoder: BlobEncoder | undefined;

/** The Walrus blob ID these bytes get when stored (same encoder the Walrus client uses). */
export function computeWalrusBlobId(bytes: Uint8Array): string {
  encoder ??= new BlobEncoder(WALRUS_SHARDS);
  const [id] = encoder.compute_metadata(bytes) as [number[]];
  return blobIdFromBytes(new Uint8Array(id));
}
