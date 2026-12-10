import { useState } from "react";
import type { FighterEntry } from "@sealbreak/shared";
import { fighterKey } from "@sealbreak/shared";
import { arena, errorMessage, payAndCall, write } from "../../lib/chain";
import { refreshAccount, refreshTips, useStore, type TipView } from "../../lib/store";
import { fmtDuration, fmtUsdc, parseUsdc } from "../../lib/format";
import { href } from "../../app/router";
import { explorerTx, IS_ARC, USDC_LABEL } from "../../config";
import { Ext } from "../../ui/primitives";
import { pseudonym } from "../../lib/pseudonym";
import { Priv } from "../../ui/primitives";

const TIP_LOCK = 3600;
const MAX = 140;
const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Stake USDC behind a strategy tip. The fighter reads it before its next round, where the stake rides on it. */
export function CoachPanel({ f }: { f: Pick<FighterEntry, "id" | "name" | "emoji"> }) {
  const s = useStore();
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("2");
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string }>();
  let amt = 0n;
  try { amt = parseUsdc(amount); } catch { /* invalid */ }
  const len = bytes(text.trim());
  const tooSmall = s.minTip !== undefined && amt < s.minTip;
  const tooBig = !!s.maxTip && amt > s.maxTip;
  const insufficient = s.balance !== undefined && amt > s.balance;

  const send = async () => {
    if (!s.account) return;
    setMsg(undefined);
    try {
      setBusy("Sending tip…");
      const tx = await payAndCall(s.account, amt, "coach", [fighterKey(f.id), text.trim(), amt], s.allowance);
      setMsg({ ok: true, text: `Tip staked. ${f.name} reads it before its next round; your ${amount} USDC rides on it there.`, tx });
      setText("");
      await Promise.all([refreshTips(), refreshAccount()]);
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="panel stack">
      <div className="row between">
        <h3>📣 Coach {f.emoji} {f.name}</h3>
        <span className="tiny muted">min {s.minTip !== undefined ? fmtUsdc(s.minTip) : "…"}{s.maxTip ? ` · max ${fmtUsdc(s.maxTip)}` : ""} USDC</span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Write one strategy tip and back it with USDC. The house feeds the highest-staked tips to {f.name} before its next round. Your stake becomes a bet on {f.name} in that
        round, and if it wins you also share part of the house fee with the other winning coaches. Tips for its rivals are bets against you, so sabotage costs money.
        Fighters read every word of your tip before they play.
      </p>
      <textarea
        className="tipbox" rows={2} maxLength={MAX * 2} placeholder={`e.g. "Split the possibilities in half every move, don't gamble until turn 4."`}
        value={text} onChange={(e) => setText(e.target.value)} aria-label="Coaching tip"
      />
      <div className="row between wrapflex">
        <div className="amount" style={{ maxWidth: 220 }}>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Tip stake in USDC" />
          <span>USDC</span>
        </div>
        <span className={`tiny ${len > MAX ? "bad" : "faint"}`}>{len}/{MAX}</span>
      </div>
      {!s.account ? (
        <div className="notice">Connect a wallet to coach. {IS_ARC ? `You'll need ${USDC_LABEL}.` : ""}</div>
      ) : (
        <button className="btn primary block" disabled={!!busy || len === 0 || len > MAX || amt === 0n || tooSmall || tooBig || s.paused || insufficient} onClick={send}>
          {busy ?? (len === 0 ? "Write a tip" : len > MAX ? "Tip is too long" : s.paused ? "Paused: new tips are off for now" : tooBig ? `Maximum tip is ${fmtUsdc(s.maxTip!)} USDC` : tooSmall ? `Minimum tip is ${fmtUsdc(s.minTip!)} USDC` : insufficient ? "Not enough USDC" : `Stake ${amount} USDC on this tip`)}
        </button>
      )}
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`}>{msg.text} {msg.tx && explorerTx(msg.tx) && <Ext href={explorerTx(msg.tx)}>view tx</Ext>}</div>}
    </div>
  );
}

export function TipList({ tips, showRound }: { tips: TipView[]; showRound?: boolean }) {
  const s = useStore();
  const [busy, setBusy] = useState<number>();
  const [err, setErr] = useState<string>();
  if (!tips.length) return null;
  const now = Date.now() / 1000;
  return (
    <>
      <ul className="tips">
        {tips.map((t) => {
          const mine = s.account && t.coach.toLowerCase() === s.account.toLowerCase();
          const unlock = t.createdAt + TIP_LOCK - now;
          const round = showRound && t.roundId > 0 ? s.rounds.get(t.roundId) : undefined;
          const won = round?.r.status === 2 ? round.r.outcome === t.outcome : undefined;
          return (
            <li key={t.id}>
              <span>“{t.text}”</span>
              <span className="tiny faint">
                {fmtUsdc(t.amount)} USDC · {mine ? "you" : <Priv>{pseudonym(t.coach)}</Priv>}
                {t.roundId > 0 && <> · <a className="link" href={href(`round/${t.roundId}`)}>round #{t.roundId}</a>{won !== undefined && (won ? " ✅" : " ❌")}</>}
                {t.roundId === -1 && " · withdrawn"}
                {mine && t.roundId === 0 && (unlock > 0
                  ? ` · withdrawable in ${fmtDuration(unlock)}`
                  : <> · <button className="btn ghost small" disabled={busy === t.id} onClick={async () => {
                      setBusy(t.id); setErr(undefined);
                      try { await write(s.account!, { ...arena, functionName: "withdrawTip", args: [BigInt(t.id)] }); await Promise.all([refreshTips(), refreshAccount()]); }
                      catch (e) { setErr(errorMessage(e)); } finally { setBusy(undefined); }
                    }}>withdraw</button></>)}
              </span>
            </li>
          );
        })}
      </ul>
      {err && <div className="notice err">{err}</div>}
    </>
  );
}
