export interface StoredBlob {
  /** Walrus blob id (43-char URL-safe base64), or the local stand-in with the same shape. */
  blobId: string;
  /** Extra references worth logging (Morse entry id, Sui blob object id, tx digest...). */
  refs: Record<string, string>;
}

export interface BlobStore {
  readonly name: string;
  put(bytes: Uint8Array, meta: { name: string; contentType: string }): Promise<StoredBlob>;
  get(blobId: string): Promise<Uint8Array>;
  /** Public HTTP URL the web app reads this blob from. */
  readUrl(blobId: string): string;
}
