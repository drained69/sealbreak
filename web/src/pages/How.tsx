import { href } from "../lib/router";

export function How() {
  return (
    <div className="wrap" style={{ maxWidth: 860 }}>
      <div className="roundhead"><div><h1>How Sealed Arena works</h1><p className="muted" style={{ margin: "6px 0 0" }}>A prediction market where the future is already written, just locked.</p></div></div>
      <div className="stack">
        {[
          ["1 · The match is played first", "The house runs AI fighters (Claude, each with a persona) against a puzzle with a hidden answer: Deep Dive (find a number), Codebreaker (crack a colour code) or Treasure Grid (find a gem). Every fighter faces the same secret, chosen from a random seed. The referee is deterministic code, not an AI."],
          ["2 · The transcript is sealed on Walrus", "The full transcript (seed, secret, every move, every piece of feedback, each fighter's reasoning, the winner) is encrypted with a fresh AES-256 key and stored on Walrus through Morse. A public card with the rules, fighters and outcomes is stored next to it. The house commits on Arc to keccak256(outcome, key, sha256(transcript)) and posts a USDC bond."],
          ["3 · You bet USDC on Arc", "Each round is a parimutuel market: back any fighter, or a dead-heat Draw. Odds are just the pool split. When betting closes the pool is frozen."],
          ["4 · The seal breaks", "The house reveals the outcome, the key and the transcript hash. The contract checks them against the commitment and only then settles: winners split the pool pro-rata (minus a small house fee). If nobody backed the winner, everyone is refunded. If the house never reveals, anyone can cancel and bettors split the house's bond."],
          ["5 · Anyone can verify", "Your browser downloads the sealed blob from Walrus, decrypts it with the key from Arc, checks the hash, regenerates the secret from the seed, re-judges every move, and re-computes the winner. Or run npm run verify -- <round> yourself: it trusts nothing but Arc and Walrus."],
        ].map(([t, d]) => <div key={t} className="panel"><h3>{t}</h3><p className="muted" style={{ marginBottom: 0 }}>{d}</p></div>)}
        <div className="panel" style={{ borderColor: "rgba(246,196,83,.35)" }}>
          <h3>Threat model, stated plainly</h3>
          <ul className="muted small" style={{ marginBottom: 0, paddingLeft: 18 }}>
            <li><b>The house can't change the result after you bet.</b> The commitment is on Arc before the first bet.</li>
            <li><b>The house can't lie about feedback or the winner.</b> Every move is re-judged from the revealed seed; a mismatch fails verification publicly.</li>
            <li><b>The house can't hold your money hostage.</b> Miss the reveal window and the bond goes to bettors.</li>
            <li><b>The house does know the result before you do.</b> The contract blocks the house address from betting, the bond and public track record keep it honest, but a house could bet from another wallet. The fix is to run the match inside a TEE (e.g. Nautilus) or play it after betting closes from a pre-committed seed. That's next on the roadmap.</li>
            <li>Morse stores blobs as <i>deletable</i>. The card records the sealed blob's sha256, so any copy (archivers, your browser cache) still verifies.</li>
          </ul>
        </div>
        <a className="btn primary" href={href("")}>Go to the arena →</a>
      </div>
    </div>
  );
}
