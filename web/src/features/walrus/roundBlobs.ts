import { type RoundView } from "../../lib/store";
import { type StoredBlob } from "./WalrusProof";

/** Every Walrus blob this round depends on, each re-checked in the browser against its blob ID. */
export function roundBlobs(v: RoundView): StoredBlob[] {
  const net = v.card?.storage?.network;
  const blobs: StoredBlob[] = [
    { label: "Round card", what: "the public line-up and rules", blobId: v.r.cardBlobId, network: net },
    { label: "Sealed bundle", what: "every match, encrypted until the reveal", blobId: v.r.sealedBlobId, refs: v.card?.storage?.sealed, network: net },
  ];
  for (const f of v.card?.fighters ?? [])
    if (f.journalBlobId) blobs.push({ label: `${f.emoji} ${f.name}'s journal`, what: "the memory it read before playing", blobId: f.journalBlobId, network: net });
  return blobs;
}
