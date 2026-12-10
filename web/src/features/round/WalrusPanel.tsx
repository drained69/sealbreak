import { useState } from "react";
import { type RoundView } from "../../lib/store";
import { href } from "../../app/router";
import { WalrusBlobList } from "../walrus/WalrusProof";
import { roundBlobs } from "../walrus/roundBlobs";

export function WalrusPanel({ v }: { v: RoundView }) {
  const [run, setRun] = useState(false);
  const blobs = roundBlobs(v);
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>📦 Stored on Walrus</h3>
        <a className="link small" href={href("walrus")}>All blobs →</a>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Arc holds the money and the commitment. Walrus holds the evidence: the card, the sealed matches and each fighter's memory.
        A Walrus blob ID is a fingerprint of the bytes, so your browser can re-encode what it downloads and check it, without trusting the server it came from.
      </p>
      {run ? <WalrusBlobList blobs={blobs} /> : <button className="btn small" onClick={() => setRun(true)}>Check {blobs.length} blobs in my browser</button>}
    </div>
  );
}
