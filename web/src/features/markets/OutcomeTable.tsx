import type { RoundCard } from "@sealbreak/shared";
import { fmtUsdc } from "../../lib/format";
import { seriesVar } from "../../lib/series";
import type { OutcomeStats } from "../../lib/market";
import { Avatar, DRAW_STYLE, Priv } from "../../ui/primitives";

/** Every number per outcome. Doubles as the accessible table view of the charts. */
export function OutcomeTable({ stats, card, settled, mine }: { stats: OutcomeStats[]; card?: RoundCard; settled: boolean; mine?: bigint[] }) {
  const n = card?.fighters.length ?? stats.length;
  return (
    <div className="tablewrap">
      <table className="table markettable">
        <thead>
          <tr>
            <th>Outcome</th>
            <th className="num">Pool (USDC)</th>
            <th className="num">Share</th>
            <th className="num" title="What the market thinks: this outcome's share of the pool">Implied</th>
            <th className="num" title="What 1 USDC returns if this outcome wins, after the house fee">{settled ? "Paid" : "Payout"}</th>
            <th className="num" title="Stakes from coaching tips, which ride as bets">Coached</th>
            {mine && <th className="num">You</th>}
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => {
            const f = card?.fighters[s.index] ?? { ...DRAW_STYLE, name: s.label };
            return (
              <tr key={s.index} className={s.won ? "won" : ""}>
                <td>
                  <span className="row" style={{ gap: 10 }}>
                    <i className="swatch" style={{ background: seriesVar(s.index, n) }} />
                    <Avatar f={f} />
                    <span><b>{s.label}</b>{s.won && <span className="crown">♛ winner</span>}</span>
                  </span>
                </td>
                <td className="num mono">{fmtUsdc(s.pool)}</td>
                <td className="num mono">{(s.share * 100).toFixed(1)}%</td>
                <td className="num mono">{s.pool > 0n ? `${(s.implied * 100).toFixed(0)}%` : "–"}</td>
                <td className="num mono">{settled ? (s.won && s.multiple ? `${s.multiple.toFixed(2)}×` : "–") : s.multiple ? `${s.multiple.toFixed(2)}×` : "–"}</td>
                <td className="num mono">{s.coached > 0n ? fmtUsdc(s.coached) : "–"}</td>
                {mine && <td className="num mono">{(mine[s.index] ?? 0n) > 0n ? <Priv>{fmtUsdc(mine[s.index]!)}</Priv> : "–"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
