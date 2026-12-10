import { useState } from "react";
import { fmtUsdc } from "../../lib/format";
import { seriesVar } from "../../lib/series";
import type { OutcomeStats } from "../../lib/market";

const pct = (x: number) => `${(x * 100).toFixed(x > 0 && x < 0.1 ? 1 : 0)}%`;

/** Where the pool sits: one segmented bar, each outcome a segment, with a legend that names every colour. */
export function PoolShareBar({ stats, numFighters, compact }: { stats: OutcomeStats[]; numFighters: number; compact?: boolean }) {
  const [hover, setHover] = useState<number>();
  const funded = stats.filter((s) => s.pool > 0n);
  return (
    <div className={`sharebar${compact ? " compact" : ""}`}>
      <div className="sharebar-track" role="img" aria-label={stats.map((s) => `${s.label} ${pct(s.share)}`).join(", ")}>
        {funded.length === 0 && <span className="sharebar-empty">No bets yet</span>}
        {funded.map((s) => (
          <span
            key={s.index}
            className={`sharebar-seg${hover === s.index ? " hot" : ""}`}
            style={{ flexGrow: s.share, background: seriesVar(s.index, numFighters) }}
            onMouseEnter={() => setHover(s.index)}
            onMouseLeave={() => setHover(undefined)}
          >
            {!compact && hover === s.index && (
              <span className="tip"><b>{s.label}</b>{fmtUsdc(s.pool)} USDC · {pct(s.share)}</span>
            )}
          </span>
        ))}
      </div>
      {!compact && (
        <ul className="legend">
          {stats.map((s) => (
            <li key={s.index} onMouseEnter={() => setHover(s.index)} onMouseLeave={() => setHover(undefined)}>
              <i style={{ background: seriesVar(s.index, numFighters) }} />
              <span>{s.label}</span>
              <b>{pct(s.share)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
