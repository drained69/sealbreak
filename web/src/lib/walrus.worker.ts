// Runs Walrus's own erasure-coding encoder (WASM) off the main thread, so recomputing
// blob IDs never freezes the page. Receives bytes, returns the 32-byte blob ID.
import init, { BlobEncoder } from "@mysten/walrus-wasm";
import wasmUrl from "@mysten/walrus-wasm/web/walrus_wasm_bg.wasm?url";

let encoder: BlobEncoder | undefined;
const ready = init({ module_or_path: wasmUrl });

self.onmessage = async (e: MessageEvent<{ id: number; bytes: Uint8Array; shards: number }>) => {
  const { id, bytes, shards } = e.data;
  try {
    await ready;
    encoder ??= new BlobEncoder(shards);
    const [blobId] = encoder.compute_metadata(bytes) as [number[]];
    self.postMessage({ id, blobId: new Uint8Array(blobId) });
  } catch (err) {
    self.postMessage({ id, error: (err as Error).message ?? String(err) });
  }
};
