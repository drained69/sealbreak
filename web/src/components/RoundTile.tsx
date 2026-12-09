import { Avatar, Countdown, DRAW_STYLE, PhaseBadge } from "./bits";
import { fmtUsdc, payoutMultiple } from "../lib/format";
import { phaseOf, type RoundView } from "../lib/store";
import { href } from "../lib/router";

export function RoundTile({ v }: { v: RoundView }) {
  const phase = phaseOf(v.r);
  const total = v.r.totalPool;
  const card = v.card;
  const revealed = v.r.status === 2;
  return (
    <a className="panel tile" href={href(`round/${v.id}`)}>
      <div className="row between">
        <span className="gameline">{card ? `${card.game.emoji} ${card.game.name}` : "…"} · #{v.id}</span>
        <PhaseBadge phase={phase} />
      </div>
      <div className="title">{card ? card.fighters.map((f) => f.name).join(" vs ") : v.cardError ? "Card unavailable" : "Loading card from Walrus…"}</div>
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
                    <span className="odds">{mult ? `${mult.toFixed(2)}×` : "-"}</span>
                  </div>
                  <div className="bar" style={{ marginTop: 5 }}><i style={{ width: `${share}%`, background: f.color }} /></div>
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
          {phase === "revealed" && "🔍 verify & replay →"}
          {phase === "expired" && "bond claimable"}
          {phase === "cancelled" && "refunds + bond"}
        </span>
      </div>
    </a>
  );
}
