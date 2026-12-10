import type { WalrusRefs } from "@sealbreak/shared";
import { useBlobProofs, type BlobProof } from "../../lib/walrus";
import { blobUrl, IS_ARC, WALRUS_NETWORK, WALRUSCAN_URL } from "../../config";
import { short } from "../../lib/format";
import { Ext } from "../../ui/primitives";

export interface StoredBlob {
  label: string;
  blobId: string;
  /** What this blob is, in plain words. */
  what?: string;
  refs?: WalrusRefs;
  network?: string;
}

export const suiscanObject = (network: string, id: string) => `https://suiscan.xyz/${network}/object/${id}`;
export const suiscanTx = (network: string, id: string) => `https://suiscan.xyz/${network}/tx/${id}`;

function Status({ p }: { p?: BlobProof }) {
  if (!p || p.state === "waiting") return <span className="faint">waiting…</span>;
  if (p.state === "checking") return <span className="faint">checking…</span>;
  if (p.state === "ok") return <span className="good">✓ bytes match blob ID{p.size !== undefined ? ` · ${fmtBytes(p.size)}` : ""}</span>;
  if (p.state === "bad") return <span className="bad">✗ bytes do NOT match this blob ID</span>;
  return <span className="bad" title={p.error}>couldn't download ({p.error?.slice(0, 60)})</span>;
}

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);

/** A list of Walrus blobs, each re-downloaded and re-encoded in the browser to prove the bytes are the ones Walrus certified. */
export function WalrusBlobList({ blobs, run = true }: { blobs: StoredBlob[]; run?: boolean }) {
  const proofs = useBlobProofs(blobs.map((b) => b.blobId), run);
  return (
    <ul className="checks walruslist">
      {blobs.map((b) => {
        const p = proofs.get(b.blobId);
        const net = b.network && b.network !== "local" ? b.network : IS_ARC ? WALRUS_NETWORK : undefined;
        return (
          <li key={b.label + b.blobId} className={p?.state === "ok" ? "ok" : p?.state === "bad" || p?.state === "error" ? "bad" : ""}>
            <span className="ic">{p?.state === "ok" ? "✓" : p?.state === "bad" || p?.state === "error" ? "!" : "·"}</span>
            <span>
              <b>{b.label}</b>{b.what ? <span className="muted"> · {b.what}</span> : null}
              <span className="d">
                <Ext href={blobUrl(b.blobId)}>{short(b.blobId, 8)}</Ext>
                {net && <> · <Ext href={WALRUSCAN_URL.replace("{id}", b.blobId)}>Walruscan</Ext></>}
                {net && b.refs?.suiBlobObject && <> · <Ext href={suiscanObject(net, b.refs.suiBlobObject)}>Sui blob object</Ext></>}
                {net && b.refs?.suiTx && <> · <Ext href={suiscanTx(net, b.refs.suiTx)}>Sui tx</Ext></>}
                {b.refs?.morseEntryId && <> · Morse entry <span title={b.refs.morseEntryId}>{short(b.refs.morseEntryId, 6)}</span></>}
                <br /><Status p={p} />
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function proofSummary(proofs: Map<string, BlobProof>) {
  const all = [...proofs.values()];
  return {
    total: all.length,
    ok: all.filter((p) => p.state === "ok").length,
    bad: all.filter((p) => p.state === "bad" || p.state === "error").length,
    bytes: all.reduce((s, p) => s + (p.size ?? 0), 0),
  };
}
