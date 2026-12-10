import { useEffect, useState } from "react";
import { arena, errorMessage, publicClient, write } from "../../lib/chain";
import { phaseOf, refreshRound, useStore, type RoundView } from "../../lib/store";

/** Anyone can trigger the random pick once betting closes, so it never depends on the house showing up. */
export function PickPanel({ v }: { v: RoundView }) {
  const s = useStore();
  const phase = phaseOf(v.r);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [head, setHead] = useState<bigint>();
  useEffect(() => {
    if (phase !== "unsealing" || v.r.picked || v.r.drawBlock === 0n) return;
    publicClient.getBlockNumber({ cacheTime: 0 }).then(setHead).catch(() => {});
  }, [phase, v.r.picked, v.r.drawBlock, s.tick]);
  const expired = head !== undefined && v.r.drawBlock > 0n && head > v.r.drawBlock + 256n;

  const pick = async () => {
    if (!s.account) return;
    setBusy(true); setErr(undefined);
    try { await write(s.account, { ...arena, functionName: "draw", args: [BigInt(v.id)] }); await refreshRound(v.id); } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <div className="panel stack">
      <h3>🎲 Which match counts?</h3>
      {v.r.picked ? (
        <p className="small muted" style={{ margin: 0 }}>
          <b style={{ color: "var(--text)" }}>Match {v.r.pick + 1} of {v.r.numMatches}</b>, picked by the hash of Arc block #{String(v.r.drawBlock)}, mined after betting closed.
        </p>
      ) : phase === "betting" ? (
        <p className="small muted" style={{ margin: 0 }}>Decided after betting closes by the hash of a future Arc block. Nobody can know it yet.</p>
      ) : v.r.status === 1 ? (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            {v.r.drawBlock === 0n
              ? "Betting is closed. Anyone can start the pick: it uses the hash of the next Arc block."
              : expired
                ? "The pick expired before anyone read it. There are no re-rolls, so this round can only be cancelled (bond to bettors)."
                : `Waiting on Arc block #${String(v.r.drawBlock)}. The house's reveal reads it; anyone can also lock it in.`}
          </p>
          {s.account && !expired && (
            <button className="btn" disabled={busy} onClick={pick}>{busy ? "Sending…" : v.r.drawBlock === 0n ? "Start the pick" : "Lock in the pick"}</button>
          )}
          {err && <div className="notice err">{err}</div>}
        </>
      ) : <p className="small muted" style={{ margin: 0 }}>No pick: the round was cancelled.</p>}
    </div>
  );
}
