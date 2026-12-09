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
            AI fighters play five matches first, coached by fans who stake USDC on their tips. All five are encrypted and sealed on Walrus before betting opens.
            You bet USDC on Arc. When betting closes, an Arc block hash picks which match counts, so not even the house knows the deciding result in advance.
            The seal breaks, the contract pays winners, and your browser re-checks every move. No oracle, no AI judge.
          </p>
          <div className="stats">
            <div className="stat"><b>{all.reduce((n, v) => n + (v.card?.matches.length ?? 0), 0)}</b><span>matches sealed</span></div>
            <div className="stat"><b>{fmtUsdc(wagered, 0)}</b><span>USDC wagered</span></div>
            <div className="stat"><b>{s.tips.size}</b><span>coaching tips</span></div>
          </div>
        </div>
        <div className="steps">
          {[
            ["📣", "Fans coach the fighters", "Stake USDC behind a strategy tip; the fighter reads it before it plays."],
            ["🥊", "Five matches, sealed on Walrus", "Claude-powered fighters play five hidden puzzles; everything is encrypted via Morse."],
            ["💸", "You bet USDC on Arc", "Parimutuel pools; coaches' stakes ride along; odds shift as the crowd bets."],
            ["🎲", "Arc picks the match that counts", "A block hash mined after betting closes chooses one of the five."],
            ["🔓", "Seal breaks, winners paid", "Key revealed on Arc; your browser re-runs the referee on every move."],
          ].map(([n, b, t]) => (
            <div key={b} className="step"><span className="n">{n}</span><div><b>{b}</b><span>{t}</span></div></div>
          ))}
        </div>
      </section>

      {s.error && <div className="notice err" style={{ marginTop: 20 }}>Can't reach Arc: {s.error}</div>}

      <Section title="🟢 Open for betting" items={live} empty={s.loaded ? "No open rounds right now. The house opens new rounds every few minutes. Meanwhile, coach a fighter." : "Loading rounds from Arc…"} />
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
