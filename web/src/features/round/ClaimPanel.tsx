import { useEffect, useState } from "react";
import type { Address } from "viem";
import { arena, errorMessage, publicClient, write } from "../../lib/chain";
import { phaseOf, refreshAccount, refreshRound, useStore, type RoundView } from "../../lib/store";
import { fmtUsdc } from "../../lib/format";
import { href } from "../../app/router";
import { Priv } from "../../ui/primitives";

export function ClaimPanel({ v }: { v: RoundView }) {
  const s = useStore();
  const [claimable, setClaimable] = useState<bigint>(0n);
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const phase = phaseOf(v.r);

  useEffect(() => {
    if (!s.account) return;
    Promise.all([
      publicClient.readContract({ ...arena, functionName: "claimable", args: [BigInt(v.id), s.account] }),
      publicClient.readContract({ ...arena, functionName: "claimed", args: [BigInt(v.id), s.account] }),
    ]).then(([c, d]) => { setClaimable(c as bigint); setClaimed(d as boolean); }).catch(() => {});
  }, [s.account, v.id, v.r.status, busy]);

  if (phase === "expired") {
    return (
      <div className="panel stack tone-bad">
        <h3>⏰ The house missed its reveal deadline</h3>
        <p className="small muted" style={{ margin: 0 }}>Anyone can cancel this round. Every bettor then gets their stake back plus a share of the house's {fmtUsdc(v.r.bond)} USDC bond.</p>
        {s.account && (
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true); setErr(undefined);
            try { await write(s.account!, { ...arena, functionName: "cancel", args: [BigInt(v.id)] }); await refreshRound(v.id); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
          }}>Cancel round & unlock refunds</button>
        )}
        {err && <div className="notice err">{err}</div>}
      </div>
    );
  }
  if (!s.account || (claimable === 0n && !claimed)) return null;
  // Settled as a void, or nobody backed the winner: everyone gets their stake back.
  const refund = v.r.status === 2 && (v.r.outcome === 255 || (v.pools[v.r.outcome] ?? 0n) === 0n);
  return (
    <div className="panel stack tone-good">
      {refund && !claimed && <p className="small muted" style={{ margin: 0 }}>{v.r.outcome === 255 ? "This round was voided." : `Nobody backed ${v.card?.outcomes[v.r.outcome] ?? "the winner"}, so every stake is returned in full and the house takes no fee.`}</p>}
      <div className="row between">
        <h3>{claimed ? "✓ Claimed" : phase === "cancelled" ? "Refund + bond share ready" : refund ? "Full refund ready" : "🎉 You called it"}</h3>
        <a className="link small" href={href(`receipt/${v.id}/${s.account}`)}>receipt →</a>
      </div>
      {!claimed && (
        <button className="btn primary block" disabled={busy} onClick={async () => {
          setBusy(true); setErr(undefined);
          try { await write(s.account as Address, { ...arena, functionName: "claim", args: [BigInt(v.id)] }); await refreshAccount(); setClaimed(true); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
        }}>{busy ? "Claiming…" : <>Claim <Priv>{fmtUsdc(claimable)}</Priv> USDC</>}</button>
      )}
      {err && <div className="notice err">{err}</div>}
    </div>
  );
}
