import { useEffect, useState } from "react";
import { arena, errorMessage, payAndCall, publicClient } from "../../lib/chain";
import { phaseOf, refreshAccount, refreshRound, useStore, type RoundView } from "../../lib/store";
import { fmtUsdc, parseUsdc, payoutMultiple } from "../../lib/format";
import { explorerTx, IS_ARC, USDC_LABEL } from "../../config";
import { Avatar, DRAW_STYLE, Ext } from "../../ui/primitives";
import { href } from "../../app/router";
import { Priv } from "../../ui/primitives";

export function BetPanel({ v }: { v: RoundView }) {
  const s = useStore();
  const card = v.card!;
  const phase = phaseOf(v.r);
  const open = phase === "betting";
  const [sel, setSel] = useState<number | null>(null);
  const [amount, setAmount] = useState("5");
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState<{ ok: boolean; text: string; tx?: string }>();
  const [stakes, setStakes] = useState<bigint[]>([]);

  useEffect(() => {
    if (!s.account) return setStakes([]);
    publicClient.readContract({ ...arena, functionName: "getStakes", args: [BigInt(v.id), s.account] })
      .then((x) => setStakes([...(x as readonly bigint[])])).catch(() => {});
  }, [s.account, v.id, v.r.totalPool]);

  let amt = 0n;
  try { amt = parseUsdc(amount); } catch { /* invalid input */ }
  const total = v.r.totalPool;
  const tooSmall = s.minBet !== undefined && amt < s.minBet;
  const tooBig = !!s.maxBet && amt > s.maxBet;
  const insufficient = s.balance !== undefined && amt > s.balance;
  const projected = sel === null || amt === 0n ? null
    : (Number(amt) * (Number(total + amt) * (1 - v.r.feeBps / 10_000))) / Number((v.pools[sel] ?? 0n) + amt);

  const place = async () => {
    if (sel === null) return;
    setMsg(undefined);
    if (!s.account) return;
    try {
      setBusy("Placing bet…");
      const tx = await payAndCall(s.account, amt, "bet", [BigInt(v.id), sel, amt], s.allowance);
      setMsg({ ok: true, text: `Bet placed: ${amount} USDC on ${card.outcomes[sel]}.`, tx });
      await Promise.all([refreshRound(v.id), refreshAccount()]);
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) });
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="panel stack">
      <div className="row between">
        <h2>{open ? "Pick your winner" : "Market"}</h2>
        <a className="link small" href={href(`markets/${v.id}`)}>Full market data →</a>
      </div>
      <div className="grid" style={{ gap: 8 }}>
        {card.outcomes.map((label, i) => {
          const f = card.fighters[i] ?? { ...DRAW_STYLE, name: label };
          const pool = v.pools[i] ?? 0n;
          const mult = payoutMultiple(pool, total, v.r.feeBps);
          const won = v.r.status === 2 && v.r.outcome === i;
          // Void, or nobody backed the winner: the contract refunds every stake in full.
          const refunded = v.r.status === 2 && (v.r.outcome === 255 || (v.pools[v.r.outcome] ?? 0n) === 0n);
          const mine = stakes[i] ?? 0n;
          return (
            <button key={i} className={`outcome${sel === i ? " sel" : ""}${won ? " winner" : ""}`} disabled={!open} onClick={() => setSel(i)}>
              <Avatar f={f} lg />
              <div>
                <div style={{ fontWeight: 700 }}>{label} {won && <span className="crown">♛ winner</span>}</div>
                <div className="meta">
                  {i < card.fighters.length ? "AI fighter" : "dead heat: identical scores"}
                  {" · "}{fmtUsdc(pool)} USDC backed
                  {mine > 0n && <b style={{ color: "var(--seal)" }}> · you: <Priv>{fmtUsdc(mine)}</Priv></b>}
                </div>
              </div>
              {v.r.status === 2
                ? <div className="mult">{won && mult ? `${mult.toFixed(2)}×` : "-"}<small>{won ? (mult ? "paid out" : "nobody backed it") : refunded ? (pool > 0n ? "refunded" : "-") : "lost"}</small></div>
                : <div className="mult">{mult ? `${mult.toFixed(2)}×` : "-"}<small>{mult ? "current payout" : "no bets yet"}</small></div>}
            </button>
          );
        })}
      </div>
      <div className="row between tiny faint">
        <span>Pool <b className="mono" style={{ color: "var(--text)" }}>{fmtUsdc(total)} USDC</b></span>
        <span>{(v.r.feeBps / 100).toFixed(1)}% fee{s.maxBet ? ` · max bet ${fmtUsdc(s.maxBet)} USDC` : ""}</span>
      </div>

      {open && (
        <>
          <div className="amount">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Bet amount in USDC" />
            <span>USDC</span>
          </div>
          <div className="row between wrapflex">
            <div className="chips">
              {["1", "5", "10", "25", "100"].filter((x) => !s.maxBet || parseUsdc(x) <= s.maxBet).map((x) => <button key={x} className="btn small" onClick={() => setAmount(x)}>{x}</button>)}
            </div>
            {projected !== null && <span className="small muted">if it wins: <b style={{ color: "var(--good)" }}>≈{(projected / 1e6).toFixed(2)} USDC</b></span>}
          </div>
          {!s.account ? (
            <div className="notice">
              Tap "Connect wallet" at the top (or "Guest" for a wallet kept in this browser) to bet. {IS_ARC ? `You'll need ${USDC_LABEL} (it's also the network fee).` : ""}
            </div>
          ) : (
            <button className="btn block primary" disabled={sel === null || amt === 0n || tooSmall || tooBig || insufficient || s.paused || !!busy} onClick={place}>
              {busy ?? (sel === null ? "Choose who wins" : s.paused ? "Paused: new bets are off for now" : tooSmall ? `Minimum bet is ${fmtUsdc(s.minBet!)} USDC` : tooBig ? `Maximum bet is ${fmtUsdc(s.maxBet!)} USDC` : insufficient ? "Not enough USDC"
                : `Bet ${amount} USDC on ${card.outcomes[sel]}`)}
            </button>
          )}
          <p className="tiny faint" style={{ margin: 0 }}>
            Every match already happened. {card.matches.length > 1 ? `All ${card.matches.length} were` : "It was"} sealed on Walrus {card.sealedAt ? `at ${new Date(card.sealedAt).toLocaleString()}` : ""}, before this market opened.{card.matches.length > 1 ? " Which one decides the market is picked by an Arc block hash after betting closes, so nobody, not even the house, knows the deciding result now." : ""} Odds move as people bet; winners split the pool pro-rata when the round unseals.
          </p>
        </>
      )}
      {msg && <div className={`notice ${msg.ok ? "ok" : "err"}`}>{msg.text} {msg.tx && explorerTx(msg.tx) && <Ext href={explorerTx(msg.tx)}>view tx</Ext>}</div>}
    </div>
  );
}
