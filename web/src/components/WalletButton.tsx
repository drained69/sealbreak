import { useEffect, useRef, useState } from "react";
import { connectWallet, createGuest, errorMessage, forgetGuest, guestPrivateKey, hasInjectedWallet, importGuest, isGuest, publicClient, usdc, write } from "../lib/chain";
import { refreshAccount, setAccount, useStore } from "../lib/store";
import { fmtUsdc, short } from "../lib/format";
import { FAUCET_URL, IS_MAINNET, NETWORK } from "../config";
import { Copy } from "./bits";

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
    const injected = hasInjectedWallet();
    return (
      <div className="row">
        {err && <span className="tiny" style={{ color: "var(--bad)" }}>{err}</span>}
        <button
          className={`btn ${injected ? "ghost" : "primary"}`}
          title="A wallet kept in this browser. No extension needed."
          onClick={() => { setErr(undefined); setAccount(createGuest()); setMenu(true); }}
        >
          {guestPrivateKey() ? "Use guest wallet" : "Play without a wallet"}
        </button>
        {injected && (
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setErr(undefined);
              setBusy(true);
              try { setAccount(await connectWallet()); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
            }}
          >
            {busy ? "Connecting…" : "Connect wallet"}
          </button>
        )}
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
        <b style={{ color: "var(--text)" }}>{s.balance === undefined ? "…" : fmtUsdc(s.balance)}</b> USDC · {short(s.account, 4)} ▾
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
      <div className="small">Address <code>{short(s.account!, 6)}</code> <Copy text={s.account!} /></div>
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
