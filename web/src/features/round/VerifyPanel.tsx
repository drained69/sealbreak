import { useState } from "react";
import { type RoundView } from "../../lib/store";
import { useVerification } from "../../lib/verify";

export function VerifyPanel({ v }: { v: RoundView }) {
  const st = useVerification(v.id, v.r.status, v.r.picked);
  const sealed = v.r.status !== 2;
  const [proof, setProof] = useState(false);
  const shown = st.checks.filter((c) => !(sealed && c.label === "Unsealed on Arc"));
  const passed = shown.filter((c) => c.ok).length;
  const allOk = !st.running && !st.error && shown.length > 0 && passed === shown.length;
  const summary = st.running ? null
    : !allOk ? { cls: "bad", head: "⚠️ Something doesn't add up", text: "At least one check failed. Don't bet on this round until it's explained." }
    : sealed ? { cls: "ok", head: "🔒 Fair so far", text: "The results were locked away on Walrus before betting opened, and Arc holds a fingerprint of them, so nobody can change them now." }
    : { cls: "ok", head: "✅ Fair and verified", text: "Your browser just re-checked everything: the results were locked before anyone bet, Arc picked the deciding match at random, and every move followed the rules." };
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>Is this round fair?</h3>
        <span className="badge walrus">checked in your browser</span>
      </div>
      {st.running && <div className="small muted pulse">Checking the sealed results on Walrus against Arc…</div>}
      {summary && (
        <div className={`fairbox ${summary.cls}`}>
          <b>{summary.head}</b>
          <span className="small">{summary.text}</span>
        </div>
      )}
      {st.error && <div className="notice err">{st.error}</div>}
      <button className="btn small ghost" style={{ alignSelf: "flex-start" }} onClick={() => setProof(!proof)}>
        {proof ? "Hide proof" : `See proof (${passed}/${shown.length} checks passed)`}
      </button>
      {proof && <p className="small muted" style={{ margin: 0 }}>
        {sealed ? "Before the reveal we can already check that the sealed blob on Walrus is the one committed on Arc." : "We fetched the sealed bundle from Walrus, decrypted it with the key revealed on Arc, checked the block-hash pick, and re-ran the referee on every move of every match."}
      </p>}
      {proof && <ul className="checks">
        {st.checks.filter((c) => !(sealed && c.label === "Unsealed on Arc")).map((c, i) => (
          <li key={i} className={c.ok ? "ok" : "bad"} style={{ animationDelay: `${i * 60}ms` }}>
            <span className="ic">{c.ok ? "✓" : "✕"}</span>
            <span>{c.label}{c.detail && <span className="d">{c.detail}</span>}</span>
          </li>
        ))}
      </ul>}
      {proof && sealed && !st.running && <div className="tiny faint">Full verification runs automatically after the reveal. You can also run <code>npm run verify -- {v.id}</code> yourself.</div>}
    </div>
  );
}
