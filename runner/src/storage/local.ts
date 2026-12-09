import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import type { BlobStore } from "./types.ts";

/**
 * Local stand-in for Walrus, for offline development. Content-addressed like
 * Walrus (ids are 43-char URL-safe base64), served by `npm run blobs` on the
 * same `/v1/blobs/<id>` path the Walrus aggregator uses.
 */
export class LocalBlobStore implements BlobStore {
  readonly name = "local (Walrus stand-in)";
  constructor(private dir: string, private port: number) {}

  async put(bytes: Uint8Array) {
    await mkdir(this.dir, { recursive: true });
    const blobId = createHash("sha256").update(bytes).digest("base64url").slice(0, 43);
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
