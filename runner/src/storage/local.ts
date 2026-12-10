import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BlobStore } from "./types.ts";
import { computeWalrusBlobId } from "../walrus-id.ts";

/**
 * Local stand-in for Walrus, for offline development. Blob IDs are real Walrus
 * blob IDs (computed with Walrus's own encoder), so the same bytes get the same
 * ID here and on Walrus, and the browser's ID check works locally too. Served by
 * `npm run blobs` on the same `/v1/blobs/<id>` path the Walrus aggregator uses.
 */
export class LocalBlobStore implements BlobStore {
  readonly name = "local (Walrus stand-in)";
  constructor(private dir: string, private port: number) {}

  async put(bytes: Uint8Array) {
    await mkdir(this.dir, { recursive: true });
    const blobId = computeWalrusBlobId(bytes);
    await writeFile(path.join(this.dir, blobId), bytes);
    return { blobId, refs: {} };
  }

  async get(blobId: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(blobId)) throw new Error("bad blob id");
    return new Uint8Array(await readFile(path.join(this.dir, blobId)));
  }

  readUrl(blobId: string) {
    return `http://localhost:${this.port}/v1/blobs/${blobId}`;
  }
}
