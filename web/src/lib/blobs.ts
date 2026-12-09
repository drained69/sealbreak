import { isRoundCard, type RoundCard } from "@sealed-arena/shared";
import { blobUrl } from "../config";

const cache = new Map<string, Promise<Uint8Array>>();

/** Fetch a blob from the Walrus aggregator. Blobs are immutable, so cache forever. */
export function fetchBlob(id: string): Promise<Uint8Array> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(blobUrl(id)).then(async (r) => {
      if (!r.ok) throw new Error(`Walrus aggregator returned ${r.status} for blob ${id}`);
      return new Uint8Array(await r.arrayBuffer());
    });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

export async function fetchCard(id: string): Promise<RoundCard> {
  const json = JSON.parse(new TextDecoder().decode(await fetchBlob(id)));
  if (!isRoundCard(json)) throw new Error("Blob is not a Sealed Arena round card");
  return json;
}
