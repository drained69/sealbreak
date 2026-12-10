import { useState } from "react";
import { useStore } from "../../lib/store";
import { useBlobProofs } from "../../lib/walrus";
import { href } from "../../app/router";
import { IS_ARC, WALRUS_NETWORK } from "../../config";
import { WalrusBlobList, fmtBytes, proofSummary, type StoredBlob } from "./WalrusProof";
import { roundBlobs } from "./roundBlobs";

/** Every blob Sealbreak has written to Walrus, with an in-browser check of all of them. */
export function WalrusPage() {
  const s = useStore();
  const [run, setRun] = useState(false);
  const rounds = [...s.rounds.values()].sort((a, b) => b.id - a.id);
  const seen = new Set<string>();
  const groups = rounds.map((v) => ({ v, blobs: roundBlobs(v).filter((b) => !seen.has(b.blobId) && seen.add(b.blobId)) }));
  const all: StoredBlob[] = groups.flatMap((g) => g.blobs);
  const proofs = useBlobProofs(all.map((b) => b.blobId), run);
  const sum = proofSummary(proofs);

  return (
    <div className="wrap stack" style={{ paddingTop: 30 }}>
      <div>
        <h1 style={{ margin: 0 }}>📦 Sealbreak on Walrus</h1>
        <p className="muted" style={{ maxWidth: 720 }}>
          Every round leaves its evidence on Walrus {IS_ARC ? `(${WALRUS_NETWORK})` : "(local stand-in)"}: the public card bettors read,
          the sealed bundle of AI matches (encrypted until Arc reveals the key), and each fighter's journal, the memory it read before it played.
          Arc only stores a 32-byte commitment and the money. Nothing on this page needs a Sealbreak server.
        </p>
      </div>

      <div className="walstats">
        <div className="panel"><div className="tiny faint">Blobs</div><div className="walbig">{all.length}</div></div>
        <div className="panel"><div className="tiny faint">Checked in your browser</div><div className="walbig">{run ? `${sum.ok}/${all.length}` : "—"}</div></div>
        <div className="panel"><div className="tiny faint">Bytes re-encoded</div><div className="walbig">{run ? fmtBytes(sum.bytes) : "—"}</div></div>
      </div>

      <div className="panel stack">
        <h3 style={{ margin: 0 }}>How the check works</h3>
        <p className="small muted" style={{ margin: 0 }}>
          A Walrus blob ID isn't a name someone picked. It's computed from the bytes: Walrus splits them into 1,000 erasure-coded slivers
          and hashes those slivers. Your browser downloads each blob and runs that same encoder (Walrus's own code, compiled to WebAssembly).
          If even one byte were different, the ID would come out different. So you don't need to trust the aggregator, the house or this website.
        </p>
        {!run && <button className="btn primary" onClick={() => setRun(true)} disabled={!all.length}>Verify all {all.length} blobs in my browser</button>}
        {run && sum.bad > 0 && <div className="verdict bad">{sum.bad} blob{sum.bad === 1 ? "" : "s"} failed. See below.</div>}
        {run && sum.ok === all.length && all.length > 0 && <div className="verdict ok">✅ All {all.length} blobs match their Walrus IDs.</div>}
      </div>

      {!s.loaded && <p className="muted">Loading rounds…</p>}
      {groups.filter((g) => g.blobs.length).map(({ v, blobs }) => (
        <div className="panel stack" key={v.id}>
          <div className="row between">
            <h3 style={{ margin: 0 }}>Round #{v.id}{v.card ? ` · ${v.card.title}` : ""}</h3>
            <a className="link small" href={href(`round/${v.id}`)}>Open round →</a>
          </div>
          <WalrusBlobList blobs={blobs} run={run} />
        </div>
      ))}
    </div>
  );
}
