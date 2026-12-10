import { href } from "../../app/router";
import { useStore } from "../../lib/store";

export function HowPage() {
  const s = useStore();
  // Numbers come from the newest round on Arc, so this page always matches what the house actually runs.
  const latest = [...s.rounds.values()].sort((a, b) => b.id - a.id)[0];
  const n = latest?.r.numMatches;
  const W = ["", "one", "two", "three", "four", "five", "six", "seven", "eight"];
  const w = n ? (W[n] ?? String(n)) : "several";
  const Wc = w[0]!.toUpperCase() + w.slice(1);
  const coachPct = latest ? `${latest.r.coachShareBps / 100}%` : "a share";
  const feePct = latest ? ` (${latest.r.feeBps / 100}%)` : "";
  return (
    <div className="wrap" style={{ maxWidth: 860 }}>
      <div className="roundhead"><div><span className="eyebrow">How it works</span><h1 style={{ marginTop: 6 }}>The future is already written. <span className="squiggle">{n === 1 ? "Before you bet." : `${Wc} times over.`}</span></h1><p className="muted" style={{ margin: "6px 0 0" }}>A prediction market where every match has already been played, and Arc picks which version is true.</p></div></div>
      <div className="stack">
        {[
          ["1 · Fans coach the fighters", `Anyone can stake USDC behind a short strategy tip for a fighter ("split the board in half first"). The tip and stake are recorded on Arc. Before the next round, the house feeds each fighter its highest-staked tips. When that round opens, each tip's stake becomes a bet on its fighter, and if the fighter wins, its coaches also share ${coachPct} of the house fee. Coaching a rival badly means betting on the fighter you sabotaged, so it costs you.`],
          [`2 · ${Wc} matches are played first`, `The house runs AI fighters (each with a persona, its own journal of lessons and its coaches' tips) through ${w} hidden puzzles: Deep Dive (find a number), Codebreaker (crack a colour code) and Treasure Grid (find a gem). Every fighter faces the same secret in each match, derived from a random seed. The referee is deterministic code, not an AI.`],
          ["3 · Everything is sealed on Walrus", `The whole bundle (seeds, secrets, every move and piece of feedback, each fighter's reasoning, all ${w} results) is encrypted with a fresh AES-256 key and stored on Walrus through Morse. A public card lists the fighters, the ${w} games, their rules and the coaching tips. The house commits on Arc to keccak256(all ${w} outcomes, key, sha256(bundle)) and posts a USDC bond.`],
          ["4 · You bet USDC on Arc", "Each round is a parimutuel market: back any fighter, or a dead-heat Draw. Odds are just the pool split. When betting closes the pool is frozen."],
          ["5 · Arc picks the match that counts", `After betting closes, anyone can start the pick. It uses the hash of the next Arc block, which didn't exist while you were betting. The house knows how all ${w} matches went, but not which one will decide the market. If nobody reads that block hash within 256 blocks, there's no re-roll: the round can only be cancelled, and the house's bond goes to bettors.`],
          ["6 · The seal breaks", `The house reveals all ${w} outcomes, the key and the bundle hash. The contract checks them against the commitment and settles on the picked match: winners split the pool pro-rata, minus a small fee${feePct}. If nobody backed the winner, everyone is refunded. If the house never reveals, anyone can cancel and bettors and coaches split its bond.`],
          ["7 · Anyone can verify", "Your browser downloads the sealed bundle from Walrus, decrypts it with the key from Arc, checks the hash and the commitment, recomputes the pick from the block hash, checks the coaching tips against Arc, regenerates every secret from its seed, re-judges every move of every match, and re-computes every winner. Or run npm run verify -- <round> yourself: it trusts nothing but Arc and Walrus."],
        ].map(([t, d]) => { const [n, title] = t.split(" · "); return <div key={t} className="panel howstep"><span className="n">{n}</span><div><h3>{title}</h3><p className="muted">{d}</p></div></div>; })}
        <div className="panel tone-warn">
          <h3 className="hand" style={{ fontSize: 20 }}>Threat model, stated plainly</h3>
          <ul className="muted small" style={{ marginBottom: 0, paddingLeft: 18 }}>
            <li><b>The house can't change any result after you bet.</b> All five outcomes are committed on Arc before the first bet.</li>
            <li><b>The house can't choose which match counts.</b> The pick comes from a block hash mined after betting closes, and an expired pick can't be re-rolled. Arc's validators produce that hash; the house doesn't.</li>
            <li><b>The house can't lie about feedback, tips or winners.</b> Every move is re-judged from the revealed seeds, and every tip on the card is checked against Arc.</li>
            <li><b>The house can't hold your money hostage.</b> If it misses the reveal window, its bond goes to bettors and coaches.</li>
            <li><b>What the house does know: all {w} results.</b> When the matches split (say 3–2), an insider betting from another wallet only knows the odds, not the winner. When one fighter wins all {w}, it knows the answer. And because AI play isn't reproducible, a dishonest house could replay bundles until it got a one-sided one. The bond, the public record of how often bundles are one-sided, and the no-betting rule for the house address limit this but don't remove it. Removing it fully means running the matches inside a TEE (such as Nautilus).</li>
            <li>Morse stores blobs as <i>deletable</i>. The card records the sealed blob's sha256, so any copy (archivers, your browser cache) still verifies.</li>
          </ul>
        </div>
        <div className="panel">
          <h3 className="hand" style={{ fontSize: 20 }}>What's public, and what isn't</h3>
          <p className="muted small">Bets, tips and claims are public on Arc, like any on-chain transaction. Which AI model plays each fighter stays sealed until the reveal. The app adds nothing beyond that: fonts ship with the site, the only servers it talks to are the Arc RPC and the Walrus aggregator, and you can swap both for your own.</p>
          <p className="small" style={{ marginBottom: 0 }}><a href={href("privacy")}>Privacy settings: privacy mode, your own RPC, a fresh guest wallet →</a></p>
        </div>
        <a className="btn primary" href={href("")}>Go to the arena →</a>
      </div>
    </div>
  );
}
