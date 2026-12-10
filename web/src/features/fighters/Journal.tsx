import { useEffect, useState } from "react";
import { isJournal, type FighterEntry, type Journal } from "@sealbreak/shared";
import { fetchBlob } from "../../lib/blobs";
import { blobUrl } from "../../config";
import { href } from "../../app/router";
import { Avatar, Ext } from "../../ui/primitives";

export function useJournal(blobId?: string) {
  const [j, setJ] = useState<Journal | null>();
  useEffect(() => {
    if (!blobId) return setJ(null);
    fetchBlob(blobId)
      .then((b) => {
        const x = JSON.parse(new TextDecoder().decode(b));
        setJ(isJournal(x) ? x : null);
      })
      .catch(() => setJ(null));
  }, [blobId]);
  return j;
}

function Lessons({ j, limit }: { j: Journal; limit?: number }) {
  const entries = [...j.entries].reverse().slice(0, limit);
  return (
    <ul className="checks" style={{ marginTop: 8 }}>
      {entries.map((e) => (
        <li key={e.roundId} className={e.won ? "ok" : ""}>
          <span className="ic" style={{ background: e.won ? undefined : "var(--panel2)", color: e.won ? undefined : "var(--muted)" }}>{e.won ? "W" : e.place}</span>
          <span>“{e.lesson}”<span className="d"><a className="link" href={href(`round/${e.roundId}`)}>#{e.roundId}</a> · {e.gameName}{e.counted && e.counted.of > 1 ? ` · won ${e.counted.winsInBundle}/${e.counted.of} sealed` : ""}{e.tips?.length ? ` · 📣 ${e.tips.length} tip${e.tips.length === 1 ? "" : "s"}: ${e.tips.map((t) => `“${t.text}”`).join(" ")}` : ""}{e.author === "template" ? " · auto-noted" : ""}</span></span>
        </li>
      ))}
    </ul>
  );
}

/** What each fighter had in its memory going into this match, so bettors can read it first. */
export function JournalPanel({ fighters }: { fighters: FighterEntry[] }) {
  if (!fighters.some((f) => f.journalBlobId)) return null;
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>📓 What the fighters remembered going in</h3>
        <span className="badge walrus">memory on Walrus</span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>After every unsealed match each fighter writes itself a lesson. It read these before this match, so they're worth reading before you bet.</p>
      {fighters.map((f) => <FighterJournal key={f.id} f={f} />)}
    </div>
  );
}

function FighterJournal({ f }: { f: FighterEntry }) {
  const j = useJournal(f.journalBlobId);
  return (
    <div>
      <div className="row between">
        <span className="row"><Avatar f={f} /> <b>{f.name}</b></span>
        {f.journalBlobId ? <span className="tiny"><Ext href={blobUrl(f.journalBlobId)}>journal blob</Ext></span> : <span className="tiny faint">no journal yet</span>}
      </div>
      {j && j.entries.length > 0 && <Lessons j={j} limit={3} />}
    </div>
  );
}

export function FullJournal({ blobId }: { blobId?: string }) {
  const j = useJournal(blobId);
  if (!blobId) return <div className="empty">No journal yet. It starts after the fighter's first unsealed match.</div>;
  if (!j) return <div className="empty pulse">Reading journal from Walrus…</div>;
  return <div className="panel"><div className="row between"><h3>📓 Journal · {j.entries.length} lessons</h3><Ext href={blobUrl(blobId)}>blob</Ext></div><Lessons j={j} /></div>;
}
