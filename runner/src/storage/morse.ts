import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import {
  addEntryFromBytes,
  DefaultWalrusWriteAdapter,
  KeypairAdapter,
  morseConfig,
  toPublicationId,
  toPublisherCapId,
} from "@arcadiasystems/morse-sdk";
import type { BlobStore } from "./types.ts";
import { assertWalrusNetworkAllowed, config } from "../config.ts";
import { computeWalrusBlobId } from "../walrus-id.ts";

export interface MorseStoreOptions {
  suiPrivateKey: string;
  publicationId: string;
  publisherCapId: string;
  collection: string;
  epochs: number;
  uploadRelay?: string;
  aggregator: string;
}

/**
 * Stores blobs on Walrus (testnet by default, mainnet with MORSE_NETWORK) through Morse: every card and sealed
 * transcript becomes an entry in the house's Morse publication, so the whole
 * match archive is browsable as a Morse collection.
 */
export class MorseBlobStore implements BlobStore {
  readonly name = "Walrus via Morse";
  private cfg = morseConfig({ network: config.walrusNetwork });
  private client = new SuiGrpcClient({ network: config.walrusNetwork, baseUrl: this.cfg.rpcUrl });
  private keypair: Ed25519Keypair;
  private adapter: KeypairAdapter;
  private walrus: DefaultWalrusWriteAdapter;

  constructor(private o: MorseStoreOptions) {
    assertWalrusNetworkAllowed();
    this.keypair = Ed25519Keypair.fromSecretKey(o.suiPrivateKey);
    this.adapter = new KeypairAdapter(this.keypair, this.client);
    this.walrus = DefaultWalrusWriteAdapter.fromConfig(
      {
        network: config.walrusNetwork,
        suiClient: this.client,
        ...(o.uploadRelay ? { uploadRelay: { host: o.uploadRelay, sendTip: { max: 10_000_000 } } } : {}),
      } as Parameters<typeof DefaultWalrusWriteAdapter.fromConfig>[0],
      this.keypair,
    );
  }

  async put(bytes: Uint8Array, meta: { name: string; contentType: string }) {
    const r = await addEntryFromBytes(this.adapter, this.cfg, {
      walrus: this.walrus,
      publicationId: toPublicationId(this.o.publicationId),
      publisherCapId: toPublisherCapId(this.o.publisherCapId),
      collectionName: this.o.collection,
      name: meta.name,
      bytes,
      contentType: meta.contentType,
      upload: { epochs: this.o.epochs, deletable: true },
    });
    // Walrus derives the ID from the bytes; check we agree, so readers' browsers will too.
    const expected = computeWalrusBlobId(bytes);
    if (expected !== r.blobId) {
      console.warn(`⚠ Walrus returned blob ID ${r.blobId} but these bytes encode to ${expected}. Browser storage proofs would flag it; please report this.`);
    }
    return {
      blobId: r.blobId,
      refs: { morseEntryId: String(r.entryId), suiBlobObject: r.blobObjectId, suiTx: r.digest },
    };
  }

  async get(blobId: string) {
    const res = await fetch(this.readUrl(blobId));
    if (!res.ok) throw new Error(`aggregator ${res.status} for ${blobId}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    // Warn rather than throw so a live house never stalls on this; `npm run verify` and the browser are strict.
    if (computeWalrusBlobId(bytes) !== blobId) console.warn(`⚠ aggregator returned bytes that don't match blob ${blobId}`);
    return bytes;
  }

  readUrl(blobId: string) {
    return `${this.o.aggregator.replace(/\/$/, "")}/v1/blobs/${blobId}`;
  }
}
