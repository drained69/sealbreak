import { useEffect, useState } from "react";
import { arena, errorMessage, publicClient, write } from "../../lib/chain";
import { explorerTx as explorerLink } from "../../config";
import { phaseOf, refreshAccount, useStore } from "../../lib/store";
import { fmtUsdc } from "../../lib/format";
import { href } from "../../app/router";
import { PhaseBadge } from "../../ui/primitives";
import { gameLine } from "../arena/RoundTile";
import { Priv } from "../../ui/primitives";

interface Position { id: number; stakes: bigint[]; coached: bigint[]; claimable: bigint; claimed: boolean }

export function MyBetsPage() {
  const s = useStore();
  const [positions, setPositions] = useState<Position[] | null>(null);
  const [bump, setBump] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string }>();
  const ids = [...s.rounds.keys()].sort((a, b) => b - a);
  const key = `${s.account}:${ids.length}:${[...s.rounds.values()].filter((v) => v.r.status !== 1).length}:${bump}`;

  useEffect(() => {
    if (!s.account) return;
    let dead = false;
    Promise.all(ids.map(async (id) => {
      const [st, cs, c, d] = await Promise.all([
        publicClient.readContract({ ...arena, functionName: "getStakes", args: [BigInt(id), s.account!] }),
        publicClient.readContract({ ...arena, functionName: "getCoachStakes", args: [BigInt(id), s.account!] }),
        publicClient.readContract({ ...arena, functionName: "claimable", args: [BigInt(id), s.account!] }),
        publicClient.readContract({ ...arena, functionName: "claimed", args: [BigInt(id), s.account!] }),
      ]);
      return { id, stakes: [...(st as readonly bigint[])], coached: [...(cs as readonly bigint[])], claimable: c as bigint, claimed: d as boolean };
    })).then((all) => !dead && setPositions(all.filter((p) => p.stakes.some((x) => x > 0n))));
    return () => { dead = true; };
  }, [key]);

  if (!s.account) return <div className="wrap" style={{ paddingTop: 28 }}><div className="empty" style={{ marginTop: 20 }}>Connect a wallet (or tap "Guest" for a wallet kept in this browser) to see your real bets and receipts.</div></div>;
  const totalStaked = positions?.reduce((a, p) => a + p.stakes.reduce((x, y) => x + y, 0n), 0n) ?? 0n;
  const unclaimed = positions?.reduce((a, p) => a + p.claimable, 0n) ?? 0n;
  const ready = positions?.filter((p) => p.claimable > 0n) ?? [];
  const claimAll = async () => {
    setBusy(true);
    setMsg(undefined);
    try {
      const tx = await write(s.account!, { ...arena, functionName: "claimMany", args: [ready.map((p) => BigInt(p.id))] });
      setMsg({ ok: true, text: `Collected ${fmtUsdc(unclaimed)} USDC from ${ready.length} round${ready.length > 1 ? "s" : ""}.`, tx });
      await refreshAccount();
      setBump((b) => b + 1);
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="wrap">
      <div className="roundhead"><div><h1>My bets</h1><p className="muted" style={{ margin: "6px 0 0" }}>Every bet you placed, and every coaching tip the house used, read straight from the Arena contract.</p></div>
        <div className="stats"><div className="stat"><b><Priv>{fmtUsdc(totalStaked)}</Priv></b><span>USDC staked</span></div><div className="stat"><b style={{ color: unclaimed ? "var(--good)" : undefined }}><Priv>{fmtUsdc(unclaimed)}</Priv></b><span>ready to claim</span></div></div>
      </div>
      {ready.length > 0 && (
        <button className="btn primary block" style={{ marginBottom: 14 }} disabled={busy} onClick={claimAll}>
          {busy ? "Collecting…" : `Collect all winnings and refunds: ${fmtUsdc(unclaimed)} USDC`}
        </button>
      )}
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`} style={{ marginBottom: 14 }}>{msg.text} {msg.tx && explorerLink(msg.tx) && <a className="link" href={explorerLink(msg.tx)} target="_blank" rel="noreferrer">view tx</a>}</div>}
      {positions === null ? <div className="empty pulse">Reading positions…</div> : positions.length === 0 ? <div className="empty">No bets yet. <a className="link" href={href("")}>Find an open round →</a></div> : (
        <div className="panel" style={{ padding: 6, overflowX: "auto" }}>
          <table className="table">
            <thead><tr><th>Round</th><th>Status</th><th>Your picks</th><th>Result</th><th></th></tr></thead>
            <tbody>
              {positions.map((p) => {
                const v = s.rounds.get(p.id)!;
                const labels = v.card?.outcomes ?? [];
                const revealed = v.r.status === 2;
                const won = revealed && (p.stakes[v.r.outcome] ?? 0n) > 0n;
                return (
                  <tr key={p.id}>
                    <td><a className="link" href={href(`round/${p.id}`)}>#{p.id} {v.card ? gameLine(v.card) : ""}</a></td>
                    <td><PhaseBadge phase={phaseOf(v.r)} /></td>
                    <td className="small">{p.stakes.map((x, i) => x > 0n ? <div key={i}><Priv>{fmtUsdc(x)}</Priv> on <b>{labels[i] ?? `#${i}`}</b>{(p.coached[i] ?? 0n) > 0n && <span className="muted"> (📣 {fmtUsdc(p.coached[i]!)} as coach)</span>}</div> : null)}</td>
                    <td className="small">{revealed ? (won ? <b style={{ color: "var(--good)" }}>Won · {labels[v.r.outcome]}</b>
                      : v.r.outcome === 255 ? <span>Refunded · round voided</span>
                      : (v.pools[v.r.outcome] ?? 0n) === 0n ? <span>Refunded · nobody picked {labels[v.r.outcome]}</span>
                      : <span className="muted">Lost · {labels[v.r.outcome]} won</span>) : v.r.status === 3 ? "Refunded + bond" : "sealed"}</td>
                    <td>{p.claimable > 0n ? <a className="btn small primary" href={href(`round/${p.id}`)}>Claim {fmtUsdc(p.claimable)}</a> : (p.claimed || won) ? <a className="link small" href={href(`receipt/${p.id}/${s.account}`)}>receipt</a> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
