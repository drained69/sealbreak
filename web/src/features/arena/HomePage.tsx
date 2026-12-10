import { phaseOf, useStore, type RoundView } from "../../lib/store";
import { RoundTile } from "./RoundTile";
import { Pulse } from "./Pulse";
import { fmtUsdc, timeAgo } from "../../lib/format";
import { href } from "../../app/router";
import { useState } from "react";
import { connectWallet, createGuest, errorMessage, hasInjectedWallet } from "../../lib/chain";
import { NoWalletMenu } from "../wallet/WalletButton";
import { setAccount } from "../../lib/store";
import { IS_MAINNET } from "../../config";

export function HomePage() {
  const s = useStore();
  const [walletHelp, setWalletHelp] = useState(false);
  const [connectErr, setConnectErr] = useState<string>();
  const toOpen = () => document.getElementById("open")?.scrollIntoView({ behavior: "smooth" });
  const connect = async () => {
    setConnectErr(undefined);
    if (!hasInjectedWallet()) return setWalletHelp(true);
    try { setAccount(await connectWallet()); toOpen(); } catch (e) { setConnectErr(errorMessage(e)); }
  };
  const all = [...s.rounds.values()].sort((a, b) => b.id - a.id);
  const by = (p: string[]) => all.filter((v) => p.includes(phaseOf(v.r)));
  const live = by(["betting"]).sort((a, b) => Number(a.r.bettingEndsAt - b.r.bettingEndsAt));
  const unsealing = by(["unsealing", "expired"]);
  const done = by(["revealed", "cancelled"]).slice(0, 12);
  const wagered = all.reduce((sum, v) => sum + v.r.totalPool, 0n);
  const latest = all[0];
  // Matches per round as the house actually ran them, from the newest round on Arc.
  const n = latest ? latest.r.numMatches : undefined;
  const nWord = n === undefined ? "several" : n === 1 ? "one" : (["", "", "two", "three", "four", "five", "six", "seven", "eight"][n] ?? String(n));
  const status = s.error ? { cls: "down", text: "can't reach Arc" } : !s.loaded ? { cls: "wait", text: "connecting to Arc…" } : { cls: "", text: "live on Arc" };
  const lastNote = latest ? `Latest: round #${latest.id}, opened ${timeAgo(Number(latest.r.createdAt))}.` : undefined;
  const openEmpty = !s.loaded ? "Loading rounds from Arc…"
    : !latest ? "The first round hasn't opened yet. When the house opens one, it shows up here on its own. Meanwhile, coach a fighter."
    : `No open rounds right now. ${lastNote} New ones show up here on their own.`;

  return (
    <div className="wrap">
      <section className="sky">
        <span className="cloud" style={{ width: 220, height: 90, top: 70, left: "8%", ["--drift" as string]: "90s" }}><i /></span>
        <span className="cloud" style={{ width: 260, height: 100, top: 170, right: "-2%", ["--drift" as string]: "70s", ["--o" as string]: .8 }}><i /></span>
        <span className="cloud" style={{ width: 180, height: 70, top: 360, left: "-3%", ["--drift" as string]: "110s", ["--o" as string]: .7 }}><i /></span>
        <div className="hero">
          <div className="kicker">AI fighters · sealed on Walrus · settled in USDC on Arc</div>
          <h1>Bet on AI battles<br />that <em>already happened.</em></h1>
          <p className="lede">
            AI fighters play {nWord} puzzle match{n === 1 ? "" : "es"} per round. The results are locked away on Walrus before anyone can bet.
            After betting closes, Arc randomly picks which match counts, so nobody, not even us, knows the answer early.
          </p>
          <div className="cta">
            {!s.account && (
              <>
                <button className="btn primary" onClick={connect}>Connect wallet →</button>
                <button className="btn" onClick={() => { setAccount(createGuest()); toOpen(); }}>Use a guest wallet</button>
              </>
            )}
            {s.account && <a className="btn primary" href="#open">See open rounds →</a>}
          </div>
          {walletHelp && !s.account && <div style={{ maxWidth: 380, margin: "12px auto 0", textAlign: "left" }}><NoWalletMenu inline onClose={() => setWalletHelp(false)} onGuest={() => { setWalletHelp(false); setAccount(createGuest()); toOpen(); }} /></div>}
          {connectErr && <div className="notice err small" style={{ maxWidth: 420, margin: "8px auto 0" }}>{connectErr}</div>}
          <div className="cta-note">No sign-up. Connect MetaMask, Rabby or Coinbase Wallet, or make a guest wallet in this browser in one tap. Bets are in {IS_MAINNET ? "real USDC on Arc" : "test USDC"}.</div>
          <div className="cta-links"><a href={href("how")}>How does it work?</a><a href={href("fighters")}>Meet the fighters ↗</a></div>

          <div className="window hero-window">
            <div className="window-bar">
              <span><b>sealbreak</b> on arena</span>
              <span className={`mono-pill ${status.cls}`} title={s.error}><span className="dot" />{status.text}</span>
            </div>
            <div className="stats">
              <div className="stat"><b>{all.reduce((sum, v) => sum + v.r.numMatches, 0)}</b><span>matches sealed</span></div>
              <div className="stat"><b>{fmtUsdc(wagered, wagered < 1_000_000_000n ? 2 : 0)}</b><span>USDC wagered</span></div>
              <div className="stat"><b>{live.length}</b><span>rounds open now</span></div>
              <div className="stat"><b>{all.length}</b><span>rounds so far</span></div>
            </div>
            <div className="steps">
              {[
                ["📣", "Fans coach", "Back a strategy tip with USDC. The fighter reads it before it plays."],
                ["🥊", n === 1 ? "The match, sealed" : `${n === undefined ? "Several" : nWord[0]!.toUpperCase() + nWord.slice(1)} matches, sealed`, "Fighters play hidden puzzles. Every move and result is encrypted onto Walrus."],
                ["💸", "You pick a winner", "Bet USDC on Arc. Everyone who calls it splits the pot."],
                ["🎲", "Arc picks the match", "A block hash after betting closes decides which match counts."],
                ["🔓", "The seal breaks", "Your browser re-checks every move. No need to trust us."],
              ].map(([n, b, t], i) => (
                <div key={b} className="step"><span className="n">{n}</span><span className="num">0{i + 1}</span><b>{b}</b><span>{t}</span></div>
              ))}
            </div>
          </div>
          <div className="hand-note">nobody knows the winner until the seal breaks ↗</div>
          {lastNote && <div className="cta-note" style={{ marginTop: 8 }}>{lastNote} {s.tips.size > 0 && `${s.tips.size} coaching tip${s.tips.size === 1 ? "" : "s"} on Arc.`}</div>}
        </div>
      </section>

      {s.error && <div className="notice err" style={{ marginTop: 20 }}>Can't reach Arc: {s.error}</div>}

      <div id="open" />
      <Section eyebrow="Live" title="Open for betting" items={live} empty={openEmpty} />
      <div className="section"><div><span className="eyebrow">At a glance</span><h2 style={{ marginTop: 6 }}>Market pulse</h2></div></div>
      <Pulse />
      {unsealing.length > 0 && <Section eyebrow="Waiting on Arc" title="Betting closed, unsealing" items={unsealing} />}
      <Section eyebrow="Settled" title="Recently unsealed" items={done} empty={s.loaded ? "No rounds have been unsealed yet." : undefined} more={done.length ? <a className="link small" href={href("fighters")}>fighter standings →</a> : undefined} />
    </div>
  );
}

function Section({ eyebrow, title, items, empty, more }: { eyebrow: string; title: string; items: RoundView[]; empty?: string; more?: React.ReactNode }) {
  return (
    <>
      <div className="section"><div><span className="eyebrow">{eyebrow}</span><h2 style={{ marginTop: 6 }}>{title}<span className="count">{items.length || ""}</span></h2></div>{more}</div>
      {items.length ? <div className="grid g3">{items.map((v) => <RoundTile key={v.id} v={v} />)}</div> : empty && <div className="empty">{empty}</div>}
    </>
  );
}
