import { useMemo } from "react";
import { computeRatings, ROSTER, type MatchRecord } from "@sealed-arena/shared";
import { useStore } from "../lib/store";
import { href } from "../lib/router";
import { Avatar } from "../components/bits";
import { RoundTile } from "../components/RoundTile";
import { FullJournal } from "../components/Journal";

function useMatches(): MatchRecord[] {
  const s = useStore();
  return useMemo(
    () => [...s.rounds.values()].filter((v) => v.r.status === 2 && v.card).map((v) => ({ roundId: v.id, fighters: v.card!.fighters, outcome: v.r.outcome })),
    [s.rounds],
  );
}

export function FightersPage() {
  const stats = computeRatings(useMatches());
  const unrated = ROSTER.filter((f) => !stats.some((x) => x.id === f.id));
  return (
    <div className="wrap">
      <div className="roundhead"><div><h1>Fighter standings</h1><p className="muted" style={{ margin: "6px 0 0" }}>Elo ratings computed live from every unsealed match on Arc. Each match counts as head-to-heads: the winner beats every rival, the rest split.</p></div></div>
      <div className="panel" style={{ padding: 6, overflowX: "auto" }}>
        <table className="table">
          <thead><tr><th>#</th><th>Fighter</th><th>Rating</th><th>Record</th><th>Win %</th><th>Form</th></tr></thead>
          <tbody>
            {stats.map((f, i) => (
              <tr key={f.id} onClick={() => (location.hash = href(`fighters/${f.id}`))} style={{ cursor: "pointer" }}>
                <td className="faint">{i + 1}</td>
                <td><span className="row"><Avatar f={f} /> <b>{f.name}</b>{f.streak >= 3 && <span title="win streak">🔥{f.streak}</span>}</span></td>
                <td className="mono"><b>{Math.round(f.rating)}</b></td>
                <td className="mono">{f.wins}W {f.draws}D {f.matches - f.wins - f.draws}L</td>
                <td className="mono">{f.matches ? Math.round((f.wins / f.matches) * 100) : 0}%</td>
                <td><span className="form">{f.form.map((r, j) => <i key={j} className={r}>{r}</i>)}</span></td>
              </tr>
            ))}
            {unrated.map((f) => (
              <tr key={f.id} onClick={() => (location.hash = href(`fighters/${f.id}`))} style={{ cursor: "pointer" }}>
                <td className="faint">-</td><td><span className="row"><Avatar f={f} /> <b>{f.name}</b></span></td><td className="mono faint">1200</td><td className="faint" colSpan={3}>no unsealed matches yet</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FighterPage({ id }: { id: string }) {
  const s = useStore();
  const profile = ROSTER.find((f) => f.id === id);
  const stats = computeRatings(useMatches()).find((f) => f.id === id);
  const rounds = [...s.rounds.values()].filter((v) => v.card?.fighters.some((f) => f.id === id)).sort((a, b) => b.id - a.id);
  const f = profile ?? rounds[0]?.card?.fighters.find((x) => x.id === id);
  if (!f) return <div className="wrap"><div className="empty" style={{ marginTop: 40 }}>Unknown fighter.</div></div>;
  return (
    <div className="wrap">
      <div className="roundhead">
        <div>
          <a className="muted small" href={href("fighters")}>← Standings</a>
          <div className="row" style={{ marginTop: 12, gap: 14 }}>
            <Avatar f={f} lg />
            <div><h1>{f.name}</h1><div className="muted small">{stats ? `Rating ${Math.round(stats.rating)} · ${stats.wins}W ${stats.draws}D ${stats.matches - stats.wins - stats.draws}L` : "Unrated"}</div></div>
          </div>
        </div>
      </div>
      {profile && <div className="panel"><h3>Persona</h3><p className="muted" style={{ marginBottom: 0 }}>{profile.persona}</p><p className="tiny faint" style={{ marginBottom: 0 }}>Fallback brain when the model is unavailable: <b>{profile.style}</b>.</p></div>}
      <div className="section"><h2>Memory</h2></div>
      <FullJournal blobId={rounds.map((v) => v.card?.fighters.find((x) => x.id === id)?.journalBlobId).find(Boolean)} />
      <div className="section"><h2>Matches<span className="count">{rounds.length}</span></h2></div>
      {rounds.length ? <div className="grid g3">{rounds.map((v) => <RoundTile key={v.id} v={v} />)}</div> : <div className="empty">No matches yet.</div>}
    </div>
  );
}
