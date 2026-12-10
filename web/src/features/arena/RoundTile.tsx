import { Avatar, Countdown, DRAW_STYLE, PhaseBadge } from "../../ui/primitives";
import { fmtUsdc, payoutMultiple } from "../../lib/format";
import { phaseOf, type RoundView } from "../../lib/store";
import { href } from "../../app/router";
import { seriesVar } from "../../lib/series";
import type { RoundCard } from "@sealbreak/shared";

export const gameLine = (card: RoundCard) =>
  card.matches.length === 1 ? `${card.matches[0]!.game.emoji} ${card.matches[0]!.game.name}` : `${card.matches.length} sealed ${card.matches.map((m) => m.game.emoji).join("")}`;

export function RoundTile({ v }: { v: RoundView }) {
  const phase = phaseOf(v.r);
  const total = v.r.totalPool;
  const card = v.card;
  const revealed = v.r.status === 2;
  return (
    <a className="panel tile" href={href(`round/${v.id}`)}>
      <div className="row between">
        <span className="gameline">{card ? gameLine(card) : "…"} · #{v.id}</span>
        <PhaseBadge phase={phase} />
      </div>
      <div className="title">{card ? card.fighters.map((f) => f.name).join(" vs ") : v.cardError ? "Card unavailable" : "Loading card from Walrus…"}</div>
      {card && card.coaching.length > 0 && <div className="tiny muted" style={{ marginTop: -4 }}>📣 {card.coaching.length} coaching tip{card.coaching.length === 1 ? "" : "s"} in play</div>}
      {card && (
        <div>
          {card.outcomes.map((label, i) => {
            const f = card.fighters[i] ?? { ...DRAW_STYLE, name: label };
            const pool = v.pools[i] ?? 0n;
            const share = total > 0n ? Number((pool * 1000n) / total) / 10 : 0;
            const mult = payoutMultiple(pool, total, v.r.feeBps);
            const won = revealed && v.r.outcome === i;
            return (
              <div key={i} className={`fighterrow${won ? " winner" : ""}`}>
                <Avatar f={f} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row between">
                    <span className="name">{label}{won && <span className="crown">♛</span>}</span>
                    <span className="odds">{revealed ? (won ? "won" : "-") : mult ? `${mult.toFixed(2)}×` : "-"}</span>
                  </div>
                  <div className="bar" style={{ marginTop: 5 }}><i style={{ width: `${share}%`, background: seriesVar(i, card.fighters.length) }} /></div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="sep" />
      <div className="row between small">
        <span className="muted">Pool <b style={{ color: "var(--text)" }}>{fmtUsdc(total)} USDC</b></span>
        <span className="muted">
          {phase === "betting" && <Countdown to={Number(v.r.bettingEndsAt)} prefix="closes in " />}
          {phase === "unsealing" && "betting closed"}
          {phase === "revealed" && (card && card.matches.length > 1 ? `★ match ${v.r.pick + 1} counted · replay →` : "🔍 verify & replay →")}
          {phase === "expired" && "bond claimable"}
          {phase === "cancelled" && "refunds + bond"}
        </span>
      </div>
    </a>
  );
}
