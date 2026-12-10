import { useEffect, useState } from "react";
import type { Address } from "viem";
import { arena, publicClient } from "../../lib/chain";
import { refreshRound, useStore } from "../../lib/store";
import { fmtUsdc } from "../../lib/format";
import { blobUrl } from "../../config";
import { href } from "../../app/router";
import { Avatar, DRAW_STYLE, Ext } from "../../ui/primitives";
import { Logo } from "../../ui/Logo";
import { gameLine } from "../arena/RoundTile";
import { pseudonym } from "../../lib/pseudonym";
import { Priv } from "../../ui/primitives";

/** Shareable proof of a call: what you backed, when it was sealed, and what it paid. Readable without a wallet. */
export function ReceiptPage({ id, bettor }: { id: number; bettor: string }) {
  const s = useStore();
  const v = s.rounds.get(id);
  const [stakes, setStakes] = useState<bigint[]>();
  const [coach, setCoach] = useState<{ stakes: bigint[]; pools: bigint[] }>();
  const [payout, setPayout] = useState<bigint>();
  useEffect(() => { void refreshRound(id).catch(() => {}); }, [id]);
  useEffect(() => {
    if (!/^0x[0-9a-fA-F]{40}$/.test(bettor)) return;
    Promise.all([
      publicClient.readContract({ ...arena, functionName: "getStakes", args: [BigInt(id), bettor as Address] }),
      publicClient.readContract({ ...arena, functionName: "getCoachStakes", args: [BigInt(id), bettor as Address] }),
      publicClient.readContract({ ...arena, functionName: "getCoachPools", args: [BigInt(id)] }),
    ]).then(([st, cs, cp]) => {
      setCoach({ stakes: [...(cs as readonly bigint[])], pools: [...(cp as readonly bigint[])] });
      setStakes([...(st as readonly bigint[])]);
    });
  }, [id, bettor]);

  useEffect(() => {
    if (!v || !stakes || v.r.status !== 2) return;
    const win = stakes[v.r.outcome] ?? 0n;
    const winPool = v.pools[v.r.outcome] ?? 0n;
    const total = stakes.reduce((a, b) => a + b, 0n);
    if (winPool === 0n) return setPayout(total);
    if (win === 0n) return setPayout(0n);
    // Mirrors Sealbreak.claimable: pro-rata share after the fee, plus the coach bonus for winning tips.
    const base = (win * (v.r.totalPool - (v.r.totalPool * BigInt(v.r.feeBps)) / 10_000n)) / winPool;
    const cs = coach?.stakes[v.r.outcome] ?? 0n, cp = coach?.pools[v.r.outcome] ?? 0n;
    setPayout(base + (cs > 0n && cp > 0n ? (v.r.coachCut * cs) / cp : 0n));
  }, [v, stakes, coach]);

  if (!v?.card || !stakes) return <div className="wrap"><div className="empty" style={{ marginTop: 40 }}>Loading receipt…</div></div>;
  const card = v.card;
  const staked = stakes.reduce((a, b) => a + b, 0n);
  const revealed = v.r.status === 2;
  const refunded = revealed && (v.r.outcome === 255 || (v.pools[v.r.outcome] ?? 0n) === 0n);
  const winner = revealed ? card.outcomes[v.r.outcome] : undefined;
  const wf = revealed ? card.fighters[v.r.outcome] ?? DRAW_STYLE : undefined;
  const profit = payout !== undefined ? payout - staked : undefined;
  const url = location.href;

  return (
    <div className="wrap">
      <div className="receipt stack">
        <div className="row between"><Logo /><span className="muted small">Round #{id}</span></div>
        <div>
          <div className="muted small">{gameLine(card)}</div>
          <h2 style={{ fontSize: 24 }}>{card.fighters.map((f) => f.name).join(" vs ")}</h2>
        </div>
        <div className="panel tight">
          <div className="muted tiny">CALLED BY <Priv>{pseudonym(bettor)}</Priv></div>
          {stakes.map((x, i) => x > 0n && (
            <div key={i} className="row" style={{ marginTop: 8 }}>
              <Avatar f={card.fighters[i] ?? DRAW_STYLE} />
              <b style={{ flex: 1 }}>{card.outcomes[i]}{(coach?.stakes[i] ?? 0n) > 0n && <span className="tiny muted"> · 📣 coached</span>}</b>
              <span className="mono">{fmtUsdc(x)} USDC</span>
              {revealed && <span title={refunded ? "refunded in full" : undefined}>{refunded ? "↩️" : i === v.r.outcome ? "✅" : "❌"}</span>}
            </div>
          ))}
        </div>
        {revealed && refunded ? (
          <div className="notice">{v.r.outcome === 255 ? "This round was voided" : `Nobody backed ${winner}`}, so every stake was refunded in full and the house took no fee.</div>
        ) : revealed ? (
          <div className="row between">
            <div><div className="muted tiny">WINNER</div><div className="row" style={{ marginTop: 4 }}>{wf && <Avatar f={wf} />}<b>{winner}</b></div></div>
            <div style={{ textAlign: "right" }}><div className="muted tiny">PAID</div><div className="big" style={{ color: profit && profit > 0n ? "var(--good)" : "var(--text)" }}>{payout !== undefined ? fmtUsdc(payout) : "…"}</div><div className="small muted">{profit !== undefined && profit > 0n ? `+${fmtUsdc(profit)} USDC profit` : "USDC"}</div></div>
          </div>
        ) : v.r.status === 3 ? (
          <div className="notice">The house missed its reveal deadline. This bettor was refunded in full, plus a share of the house's bond.</div>
        ) : <div className="notice">Still sealed. The result exists, but nobody outside the house knows it yet.</div>}
        <div className="tiny faint">
          Sealed on Walrus {new Date(card.sealedAt).toLocaleString()}, before betting opened{card.matches.length > 1 && revealed ? ` · match ${v.r.pick + 1} of ${card.matches.length} counted` : ""} · <Ext href={blobUrl(v.r.sealedBlobId)}>sealed blob</Ext> · settled on Arc
        </div>
        <div className="row">
          <a className="btn small" href={href(`round/${id}`)}>Verify & replay</a>
          <a className="btn small" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(`I called ${card.outcomes[stakes.findIndex((x) => x > 0n)]} in a sealed AI battle on Sealbreak (Arc × Walrus). The matches were locked on Walrus before I bet, and Arc picked which one counted. 🔒🎲`)}&url=${encodeURIComponent(url)}`}>Share on X ↗</a>
        </div>
        <div className="tiny faint">This link contains the bettor's wallet address. Anyone you share it with can look up that wallet's other bets on Arc.</div>
      </div>
    </div>
  );
}
