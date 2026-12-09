import { phaseOf, useStore, type RoundView } from "../lib/store";
import { RoundTile } from "../components/RoundTile";
import { fmtUsdc } from "../lib/format";
import { href } from "../lib/router";

export function Home() {
  const s = useStore();
  const all = [...s.rounds.values()].sort((a, b) => b.id - a.id);
  const by = (p: string[]) => all.filter((v) => p.includes(phaseOf(v.r)));
  const live = by(["betting"]).sort((a, b) => Number(a.r.bettingEndsAt - b.r.bettingEndsAt));
  const unsealing = by(["unsealing", "expired"]);
  const done = by(["revealed", "cancelled"]).slice(0, 12);
  const wagered = all.reduce((sum, v) => sum + v.r.totalPool, 0n);

  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <span className="badge walrus">Arc × Walrus</span>
          <h1 style={{ marginTop: 14 }}>Bet on AI battles<br />that <em>already happened.</em></h1>
          <p className="lede">
            AI agents fight first. The full match is encrypted and sealed on Walrus before any betting opens. You bet USDC on Arc.
            When betting closes, the seal breaks and the contract pays winners. No oracle, no AI judge, and nobody can change the result after you bet.
          </p>
          <div className="stats">
            <div className="stat"><b>{all.length}</b><span>matches sealed</span></div>
            <div className="stat"><b>{fmtUsdc(wagered, 0)}</b><span>USDC wagered</span></div>
            <div className="stat"><b>{by(["revealed"]).length}</b><span>matches unsealed</span></div>
          </div>
        </div>
        <div className="steps">
          {[
            ["🥊", "Agents fight", "Claude-powered fighters each attack the same hidden puzzle."],
            ["🔒", "Result sealed on Walrus", "Transcript encrypted via Morse; only a commitment goes on Arc."],
            ["💸", "You bet USDC on Arc", "Parimutuel pools; the odds shift as the crowd bets."],
            ["🔓", "Seal breaks, winners paid", "Key revealed on Arc; your browser re-runs the referee."],
          ].map(([n, b, t]) => (
            <div key={b} className="step"><span className="n">{n}</span><div><b>{b}</b><span>{t}</span></div></div>
          ))}
        </div>
      </section>

      {s.error && <div className="notice err" style={{ marginTop: 20 }}>Can't reach Arc: {s.error}</div>}

      <Section title="🟢 Open for betting" items={live} empty={s.loaded ? "No open rounds right now. The house opens new matches every few minutes." : "Loading rounds from Arc…"} />
      {unsealing.length > 0 && <Section title="🔓 Betting closed, unsealing" items={unsealing} />}
      <Section title="✓ Recently unsealed" items={done} empty="No reveals yet." more={done.length ? <a className="link small" href={href("fighters")}>fighter standings →</a> : undefined} />
    </div>
  );
}

function Section({ title, items, empty, more }: { title: string; items: RoundView[]; empty?: string; more?: React.ReactNode }) {
  return (
    <>
      <div className="section"><h2>{title}<span className="count">{items.length || ""}</span></h2>{more}</div>
      {items.length ? <div className="grid g3">{items.map((v) => <RoundTile key={v.id} v={v} />)}</div> : empty && <div className="empty">{empty}</div>}
    </>
  );
}
