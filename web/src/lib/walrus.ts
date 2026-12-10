import { useEffect, useState } from "react";
import { blobIdFromBytes, WALRUS_SHARDS } from "@sealbreak/shared";
import { fetchBlob } from "./blobs";

// ───────────── Recompute Walrus blob IDs in the browser ─────────────
let worker: Worker | undefined;
let seq = 0;
const waiting = new Map<number, { resolve: (id: string) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./walrus.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; blobId?: Uint8Array; error?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.blobId) w.resolve(blobIdFromBytes(e.data.blobId));
      else w.reject(new Error(e.data.error ?? "encoder failed"));
    };
  }
  return worker;
}

/** The Walrus blob ID of these bytes, computed with Walrus's own encoder. */
export function walrusBlobId(bytes: Uint8Array): Promise<string> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    getWorker().postMessage({ id, bytes, shards: Number(import.meta.env.VITE_WALRUS_SHARDS ?? WALRUS_SHARDS) });
  });
}

// ───────────── Proofs ─────────────
export interface BlobProof {
  blobId: string;
  state: "waiting" | "checking" | "ok" | "bad" | "error";
  size?: number;
  ms?: number;
  error?: string;
}

const proofs = new Map<string, Promise<BlobProof>>();
let chain: Promise<unknown> = Promise.resolve();

/** Download a blob from Walrus and check its bytes really encode to its ID. One at a time, cached. */
export function proveBlob(blobId: string): Promise<BlobProof> {
  let p = proofs.get(blobId);
  if (!p) {
    p = (chain = chain.then(async (): Promise<BlobProof> => {
      const t0 = performance.now();
      try {
        const bytes = await fetchBlob(blobId);
        const computed = await walrusBlobId(bytes);
        return { blobId, state: computed === blobId ? "ok" : "bad", size: bytes.length, ms: Math.round(performance.now() - t0) };
      } catch (e) {
        return { blobId, state: "error", error: (e as Error).message };
      }
    })) as Promise<BlobProof>;
    p.then((r) => r.state === "error" && proofs.delete(blobId));
    proofs.set(blobId, p);
  }
  return p;
}

/** Live proof state for a list of blob IDs; pass run=false to wait for a click. */
export function useBlobProofs(ids: string[], run = true): Map<string, BlobProof> {
  const key = ids.join(",");
  const [state, setState] = useState<Map<string, BlobProof>>(new Map());
  useEffect(() => {
    let dead = false;
    const m = new Map(ids.map((id) => [id, { blobId: id, state: "waiting" } as BlobProof]));
    setState(new Map(m));
    if (!run) return;
    for (const id of ids) {
      proveBlob(id).then((r) => { if (!dead) { m.set(id, r); setState(new Map(m)); } });
    }
    return () => { dead = true; };
  }, [key, run]);
  return state;
}
