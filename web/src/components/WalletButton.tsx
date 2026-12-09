import { useState } from "react";
import { connectWallet, errorMessage, hasInjectedWallet, usdc, write } from "../lib/chain";
import { refreshAccount, setAccount, useStore } from "../lib/store";
import { fmtUsdc, short } from "../lib/format";
import { FAUCET_URL, IS_MAINNET, NETWORK } from "../config";

export function WalletButton() {
  const s = useStore();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  if (!s.account) {
    return (
      <div className="row">
        {err && <span className="tiny" style={{ color: "var(--bad)" }}>{err}</span>}
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            setErr(undefined);
            if (!hasInjectedWallet()) return setErr("Install MetaMask or Rabby");
            setBusy(true);
            try { setAccount(await connectWallet()); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
          }}
        >
          {busy ? "Connecting…" : "Connect wallet"}
        </button>
      </div>
    );
  }

  const faucet = async () => {
    setBusy(true);
    try {
      await write(s.account!, { ...usdc, functionName: "faucet", args: [] });
      await refreshAccount();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="row">
      {s.balance !== undefined && s.balance < 5_000_000n && !IS_MAINNET && (
        NETWORK === "local"
          ? <button className="btn small" disabled={busy} onClick={faucet}>+1000 test USDC</button>
          : <a className="btn small" href={FAUCET_URL} target="_blank" rel="noreferrer">Get test USDC ↗</a>
      )}
      <span className="netbadge" title={s.account}>
        <b style={{ color: "var(--text)" }}>{s.balance === undefined ? "…" : fmtUsdc(s.balance)}</b> USDC · {short(s.account, 4)}
      </span>
      <button className="btn ghost small" onClick={() => setAccount(undefined)} title="Disconnect">⏏</button>
    </div>
  );
}
