import { config } from "../config.ts";
import { LocalBlobStore } from "./local.ts";
import type { BlobStore } from "./types.ts";

export async function blobStore(): Promise<BlobStore> {
  if (config.storage === "local") return new LocalBlobStore(config.blobDir, config.blobServerPort);
  const m = config.morse;
  if (!m.publicationId || !m.publisherCapId) {
    throw new Error("MORSE_PUBLICATION_ID / MORSE_PUBLISHER_CAP_ID missing: run `npm run morse:setup` once and paste its output into .env");
  }
  const { MorseBlobStore } = await import("./morse.ts");
  return new MorseBlobStore({
    suiPrivateKey: m.suiPrivateKey,
    publicationId: m.publicationId,
    publisherCapId: m.publisherCapId,
    collection: m.collection,
    epochs: m.epochs,
    uploadRelay: m.uploadRelay === "off" ? undefined : m.uploadRelay,
    aggregator: config.walrusAggregator,
  });
}
export type { BlobStore } from "./types.ts";
