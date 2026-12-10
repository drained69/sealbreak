import { useEffect, useRef, useState } from "react";
import { connectWallet, createGuest, errorMessage, forgetGuest, guestPrivateKey, hasInjectedWallet, importGuest, isGuest, publicClient, usdc, write } from "../../lib/chain";
import { refreshAccount, setAccount, useStore } from "../../lib/store";
import { fmtUsdc, short } from "../../lib/format";
import { pseudonym } from "../../lib/pseudonym";
import { CHAIN, FAUCET_URL, IS_MAINNET, NETWORK } from "../../config";
import { Copy, Priv } from "../../ui/primitives";

export function WalletButton() {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [menu, setMenu] = useState(false);

  const guest = isGuest(s.account);
  // A brand-new (empty) guest wallet: open the panel so people see how to fund it.
  const nudged = useRef<string>();
  useEffect(() => {
    if (guest && s.balance === 0n && nudged.current !== s.account) {
      nudged.current = s.account;
      setMenu(true);
    }
  }, [guest, s.balance, s.account]);

  if (!s.account) {
    const connect = async () => {
      setErr(undefined);
      if (!hasInjectedWallet()) { setMenu(true); return; }
      setBusy(true);
      try { setAccount(await connectWallet()); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
    };
    return (
      <div className="row" style={{ position: "relative" }}>
        {err && <span className="tiny" style={{ color: "var(--bad)" }}>{err}</span>}
        <button className="btn ghost" title="A wallet kept in this browser. No extension needed." onClick={() => { setErr(undefined); setAccount(createGuest()); setMenu(true); }}>
          {guestPrivateKey() ? "Guest wallet" : "Guest"}
        </button>
        <button className="btn primary" disabled={busy} onClick={connect}>{busy ? "Connecting…" : "Connect wallet"}</button>
        {menu && <NoWalletMenu onClose={() => setMenu(false)} onGuest={() => { setMenu(false); setAccount(createGuest()); setMenu(true); }} />}
      </div>
    );
  }

  // Local dev chain only: guests also need ETH for gas (on Arc, gas is paid in USDC).
  const faucet = async () => {
    setBusy(true);
    setErr(undefined);
    try {
      if (guest) await publicClient.request({ method: "hardhat_setBalance" as never, params: [s.account, "0x8AC7230489E80000"] as never });
      await write(s.account!, { ...usdc, functionName: "faucet", args: [] });
      await refreshAccount();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  const low = s.balance !== undefined && s.balance < 5_000_000n;
  return (
    <div className="row" style={{ position: "relative" }}>
      {err && <span className="tiny" style={{ color: "var(--bad)" }}>{err}</span>}
      {low && !IS_MAINNET && (
        NETWORK === "local"
          ? <button className="btn small" disabled={busy} onClick={faucet}>{busy ? "Adding…" : "+1000 test USDC"}</button>
          : <a className="btn small" href={FAUCET_URL} target="_blank" rel="noreferrer">Get test USDC ↗</a>
      )}
      <button className="netbadge" title={s.account} onClick={() => setMenu(!menu)} style={{ cursor: "pointer" }}>
        {guest && <span className="guesttag">guest</span>}
        <b style={{ color: "var(--text)" }}><Priv>{s.balance === undefined ? "…" : fmtUsdc(s.balance)}</Priv></b> USDC · <Priv>{short(s.account, 4)}</Priv> ▾
      </button>
      {menu && <WalletMenu guest={guest} low={low} onClose={() => setMenu(false)} />}
    </div>
  );
}

function WalletMenu({ guest, low, onClose }: { guest: boolean; low: boolean; onClose: () => void }) {
  const s = useStore();
  const [showKey, setShowKey] = useState(false);
  const [restore, setRestore] = useState("");
  const [err, setErr] = useState<string>();
  return (
    <div className="walletmenu panel stack">
      <div className="row between">
        <b>{guest ? "Guest wallet" : "Your wallet"}</b>
        <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="small">Address <code><Priv>{short(s.account!, 6)}</Priv></code> <Copy text={s.account!} /> <span className="tiny faint">· shown to others as {pseudonym(s.account!)}</span></div>
      <a className="link tiny" href="#/privacy" onClick={onClose}>Privacy & connection settings →</a>
      {guest && (
        <>
          <p className="tiny muted" style={{ margin: 0 }}>
            This wallet lives only in this browser. Anyone using this browser can spend it, and clearing site data deletes it, so keep small amounts and back up the key.
          </p>
          {low && (
            <div className="notice small">
              {NETWORK === "local"
                ? "Tap \"+1000 test USDC\" to fund it."
                : IS_MAINNET
                  ? "To add money, send USDC on the Arc network to the address above (from an exchange or another wallet). USDC also pays the tiny network fee."
                  : <>Get free test USDC at <a className="link" href={FAUCET_URL} target="_blank" rel="noreferrer">faucet.circle.com</a> (choose Arc Testnet, paste the address above).</>}
            </div>
          )}
          <div className="row wrapflex">
            <button className="btn small" onClick={() => setShowKey(!showKey)}>{showKey ? "Hide key" : "Back up key"}</button>
            <button className="btn small ghost" onClick={() => setAccount(undefined)}>Sign out</button>
            <button
              className="btn small ghost"
              onClick={() => {
                if (s.balance && s.balance > 0n && !confirm(`This wallet still holds ${fmtUsdc(s.balance)} USDC. Delete its key from this browser anyway? Without a backup the money is gone.`)) return;
                forgetGuest();
                setAccount(undefined);
              }}
            >
              Delete
            </button>
          </div>
          {showKey && (
            <div className="small">
              <div className="tiny bad">Never share this. Anyone with it controls the money.</div>
              <code style={{ wordBreak: "break-all" }}>{guestPrivateKey()}</code> <Copy text={guestPrivateKey()!} />
              <div className="tiny faint">You can import it into MetaMask or Rabby later ("Import account").</div>
            </div>
          )}
        </>
      )}
      {!guest && <button className="btn small ghost" onClick={() => setAccount(undefined)}>Disconnect</button>}
      {guest && (
        <details className="tiny">
          <summary className="muted">Restore a guest wallet from a backup key</summary>
          <div className="row" style={{ marginTop: 6 }}>
            <input className="tipbox" style={{ flex: 1 }} placeholder="0x…" value={restore} onChange={(e) => setRestore(e.target.value)} />
            <button
              className="btn small"
              onClick={() => {
                if (s.balance && s.balance > 0n && !confirm("This replaces the current guest wallet in this browser. Continue?")) return;
                try { setAccount(importGuest(restore)); setRestore(""); setErr(undefined); } catch { setErr("That isn't a valid private key."); }
              }}
            >
              Restore
            </button>
          </div>
          {err && <div className="bad">{err}</div>}
        </details>
      )}
    </div>
  );
}

/** Shown when "Connect wallet" is tapped but this browser has no wallet: open the site inside a wallet app, or install one. */
export function NoWalletMenu({ onClose, onGuest, inline }: { onClose: () => void; onGuest: () => void; inline?: boolean }) {
  const here = window.location.href;
  const bare = here.replace(/^https?:\/\//, "");
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const apps = [
    { name: "MetaMask", open: `https://metamask.app.link/dapp/${bare}`, get: "https://metamask.io/download/" },
    { name: "Coinbase Wallet", open: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(here)}`, get: "https://www.coinbase.com/wallet/downloads" },
    { name: "Rabby", open: undefined, get: "https://rabby.io/" },
  ];
  return (
    <div className={`walletmenu panel stack${inline ? " inline" : ""}`}>
      <div className="row between">
        <b>Connect a wallet</b>
        <button className="btn ghost small" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        {mobile
          ? "No wallet in this browser. Open Sealbreak inside your wallet app's browser and tap Connect wallet there:"
          : "No wallet extension found in this browser. Install one, then reload this page:"}
      </p>
      <div className="stack" style={{ gap: 6 }}>
        {apps.filter((a) => !mobile || a.open).map((a) => (
          <a key={a.name} className="btn small block" href={mobile ? a.open : a.get} target={mobile ? undefined : "_blank"} rel="noreferrer">
            {mobile ? `Open in ${a.name}` : `Get ${a.name} ↗`}
          </a>
        ))}
      </div>
      <p className="tiny faint" style={{ margin: 0 }}>The wallet will be asked to add the {CHAIN.name} network. Bets and fees are paid in USDC.</p>
      <button className="btn small ghost" onClick={onGuest}>Or use a guest wallet in this browser</button>
    </div>
  );
}
