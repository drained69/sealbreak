import { phaseOf, useStore, type RoundView } from "../lib/store";
import { RoundTile } from "../components/RoundTile";
import { fmtUsdc } from "../lib/format";
import { href } from "../lib/router";
import { setPractice, usePractice } from "../lib/practice";
import { createGuest } from "../lib/chain";
import { setAccount } from "../lib/store";
import { IS_MAINNET } from "../config";

export function Home() {
  const s = useStore();
  const practice = usePractice();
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
            AI fighters play five puzzle matches. The results are locked in a safe on Walrus before anyone can bet.
            You pick a winner with USDC on Arc. When betting closes, Arc randomly picks which of the five matches counts,
            so nobody, not even us, knows the result. Then the safe opens and winners are paid automatically.
          </p>
          <div className="row wrapflex" style={{ marginBottom: 22 }}>
            {practice.on
              ? <a className="btn practice" href="#open">🎮 You're in practice mode: pick a round below</a>
              : <button className="btn practice" onClick={() => { setPractice(true); document.getElementById("open")?.scrollIntoView({ behavior: "smooth" }); }}>🎮 Try with play money</button>}
            {!s.account && (
              <button className="btn primary" onClick={() => { setPractice(false); setAccount(createGuest()); document.getElementById("open")?.scrollIntoView({ behavior: "smooth" }); }}>
                💵 Play with {IS_MAINNET ? "real" : "test"} USDC
              </button>
            )}
            <a className="link small" href={href("how")}>How does it work?</a>
          </div>
          <div className="stats">
            <div className="stat"><b>{all.reduce((n, v) => n + (v.card?.matches.length ?? 0), 0)}</b><span>matches sealed</span></div>
            <div className="stat"><b>{fmtUsdc(wagered, 0)}</b><span>USDC wagered</span></div>
            <div className="stat"><b>{s.tips.size}</b><span>coaching tips</span></div>
          </div>
        </div>
        <div className="steps">
          {[
            ["📣", "Fans coach the fighters", "Back a strategy tip with USDC. The fighter reads it before it plays."],
            ["🥊", "Five matches, locked away", "AI fighters play five puzzles. The results are encrypted and stored on Walrus."],
            ["💸", "You pick a winner", "Bet USDC on Arc. Everyone who picks the winner splits the pot."],
            ["🎲", "Arc picks the match that counts", "Chosen at random after betting closes, so nobody can know it early."],
            ["🔓", "The safe opens, winners get paid", "Your browser re-checks every move, so you don't have to trust us."],
          ].map(([n, b, t]) => (
            <div key={b} className="step"><span className="n">{n}</span><div><b>{b}</b><span>{t}</span></div></div>
          ))}
        </div>
      </section>

      {s.error && <div className="notice err" style={{ marginTop: 20 }}>Can't reach Arc: {s.error}</div>}

      <div id="open" />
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
