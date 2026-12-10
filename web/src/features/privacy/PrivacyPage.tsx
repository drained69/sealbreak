import { useState } from "react";
import { createGuestFresh, guestPrivateKey, isGuest } from "../../lib/chain";
import { setAccount, useStore } from "../../lib/store";
import { saveOverride, setPrivacy, usePrivacy } from "../../lib/privacy";
import { fmtUsdc } from "../../lib/format";
import { BLOB_URL_TEMPLATE, DEFAULT_BLOB_URL_TEMPLATE, DEFAULT_RPC_URL, RPC_URL } from "../../config";

const PUBLIC_ON_ARC = [
  "Your wallet address, and every bet it places: round, fighter, amount and time.",
  "Coaching tips: the text, the stake and the coach's address.",
  "Claims, refunds and the house's bonds and reveals.",
];
const PUBLIC_ON_WALRUS = [
  "Round cards: the line-up, games, rules and coaching tips.",
  "Sealed bundles: encrypted until the house publishes the key on Arc, readable by anyone after.",
  "Fighter journals: the lessons each fighter wrote itself.",
];
const NEVER = [
  "No account, email or sign-up. No cookies, analytics or tracking scripts.",
  "No third-party fonts or CDNs: the page talks only to the Arc RPC and a Walrus aggregator (both changeable below).",
  "A guest wallet's private key never leaves this browser.",
  "Which AI model plays each fighter is never published before the reveal.",
];

/** What is public, what isn't, and the controls this app gives you. */
export function PrivacyPage() {
  const s = useStore();
  const privacy = usePrivacy();
  const [rpc, setRpc] = useState(RPC_URL === DEFAULT_RPC_URL ? "" : RPC_URL);
  const [agg, setAgg] = useState(BLOB_URL_TEMPLATE === DEFAULT_BLOB_URL_TEMPLATE ? "" : BLOB_URL_TEMPLATE);
  const guest = isGuest(s.account);

  const freshGuest = () => {
    if (guest && s.balance && s.balance > 0n && !confirm(`Your current guest wallet holds ${fmtUsdc(s.balance)} USDC. Back up its key first (wallet menu → Back up key), or that money is lost. Start a new one anyway?`)) return;
    setAccount(createGuestFresh());
  };

  return (
    <div className="wrap narrow">
      <div className="pagehead">
        <div>
          <span className="eyebrow">Privacy</span>
          <h1>What's public, and what isn't</h1>
          <p className="muted">Sealbreak settles on a public blockchain, so bets are public by design. Here's exactly what anyone can see, what never leaves your browser, and the controls you have.</p>
        </div>
      </div>

      <div className="privgrid">
        <div className="panel stack">
          <span className="badge arc">Public on Arc</span>
          <ul className="plainlist">{PUBLIC_ON_ARC.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div className="panel stack">
          <span className="badge walrus">Public on Walrus</span>
          <ul className="plainlist">{PUBLIC_ON_WALRUS.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div className="panel stack">
          <span className="badge betting">Never collected</span>
          <ul className="plainlist">{NEVER.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </div>

      <h2 className="sectiontitle">Your controls</h2>
      <div className="stack">
        <div className="panel setting">
          <div>
            <h3>Privacy mode</h3>
            <p className="small muted">Hides balances, stakes, payouts and wallet addresses on screen, for streaming, screenshots or a shared screen. Hover a hidden value to peek. It changes what this browser shows, not what's on Arc.</p>
          </div>
          <button className={`switch${privacy ? " on" : ""}`} role="switch" aria-checked={privacy} onClick={() => setPrivacy(!privacy)}><i /></button>
        </div>

        <div className="panel setting">
          <div>
            <h3>Fresh guest wallet</h3>
            <p className="small muted">
              Every new guest wallet is a brand-new address with no history, so bets from it aren't tied to your other wallets on-chain.
              Fund it from a source that isn't linked to you (the funding transaction is public too), and use a new one whenever you like.
              {guestPrivateKey() ? " Your current guest key is replaced in this browser." : ""}
            </p>
          </div>
          <button className="btn" onClick={freshGuest}>New guest wallet</button>
        </div>

        <div className="panel setting column">
          <div>
            <h3>Your own Arc RPC</h3>
            <p className="small muted">The RPC provider sees your IP address and which wallet you're looking at. Use your own node or a provider you trust. Leave empty for the default ({DEFAULT_RPC_URL}).</p>
          </div>
          <div className="row">
            <input className="field" placeholder={DEFAULT_RPC_URL} value={rpc} onChange={(e) => setRpc(e.target.value.trim())} />
            <button className="btn" onClick={() => saveOverride("rpc", rpc || undefined)}>Save</button>
            {RPC_URL !== DEFAULT_RPC_URL && <button className="btn ghost" onClick={() => saveOverride("rpc", undefined)}>Reset</button>}
          </div>
        </div>

        <div className="panel setting column">
          <div>
            <h3>Your own Walrus aggregator</h3>
            <p className="small muted">
              Any Walrus aggregator works, including one you run yourself: your browser re-checks every blob against its Walrus ID, so a server can't feed you different data.
              Use <code>{"{id}"}</code> where the blob ID goes. Leave empty for the default.
            </p>
          </div>
          <div className="row">
            <input className="field" placeholder={DEFAULT_BLOB_URL_TEMPLATE} value={agg} onChange={(e) => setAgg(e.target.value.trim())} />
            <button className="btn" disabled={!!agg && !agg.includes("{id}")} onClick={() => saveOverride("aggregator", agg || undefined)}>Save</button>
            {BLOB_URL_TEMPLATE !== DEFAULT_BLOB_URL_TEMPLATE && <button className="btn ghost" onClick={() => saveOverride("aggregator", undefined)}>Reset</button>}
          </div>
        </div>
      </div>

      <div className="panel tone-warn stack" style={{ marginTop: 20 }}>
        <h3>What this can't do</h3>
        <p className="small muted" style={{ margin: 0 }}>
          Bets on Arc are public transactions: amounts and outcomes are visible to everyone, and wallets can be linked through how they were funded.
          Hiding bet amounts themselves would need a change to the contract (sealed bets revealed after the close), which isn't live.
        </p>
      </div>
    </div>
  );
}
