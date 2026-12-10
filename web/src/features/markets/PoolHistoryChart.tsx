import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatUnits } from "viem";
import { USDC_DECIMALS } from "@sealbreak/shared";
import { seriesVar } from "../../lib/series";
import type { BetEvent, OutcomeStats } from "../../lib/market";

interface Props {
  stats: OutcomeStats[];
  numFighters: number;
  bets: BetEvent[];
  /** Unix seconds. */
  start: number;
  end: number;
}

const usd = (v: bigint) => Number(formatUnits(v, USDC_DECIMALS));
const fmtNum = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: n < 10 ? 2 : 0 });
const clock = (t: number) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Money backing each outcome over the betting window: one step line per outcome, labelled at its end. */
export function PoolHistoryChart({ stats, numFighters, bets, start, end }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hoverT, setHoverT] = useState<number>();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cumulative series. Coaching stakes are in the pool from the moment the market opens.
  const series = useMemo(() => stats.map((s) => {
    const pts: { t: number; v: number }[] = [{ t: start, v: usd(s.coached) }];
    let acc = s.coached;
    for (const b of bets) if (b.outcome === s.index) { acc += b.amount; pts.push({ t: Math.max(start, b.time), v: usd(acc) }); }
    return { s, pts };
  }), [stats, bets, start]);

  const H = 220, padL = 44, padR = 118, padT = 12, padB = 26;
  const w = width - padL - padR, h = H - padT - padB;
  const maxV = Math.max(1, ...series.flatMap((x) => x.pts.map((p) => p.v)));
  const niceMax = (() => { const p = 10 ** Math.floor(Math.log10(maxV)); return Math.ceil(maxV / p) * p; })();
  const span = Math.max(1, end - start);
  const x = (t: number) => padL + ((Math.min(end, Math.max(start, t)) - start) / span) * w;
  const y = (v: number) => padT + h - (v / niceMax) * h;
  const valueAt = (pts: { t: number; v: number }[], t: number) => pts.reduce((v, p) => (p.t <= t ? p.v : v), pts[0]!.v);
  const path = (pts: { t: number; v: number }[]) => {
    let d = `M${x(pts[0]!.t)},${y(pts[0]!.v)}`;
    for (let i = 1; i < pts.length; i++) d += `H${x(pts[i]!.t)}V${y(pts[i]!.v)}`;
    return d + `H${x(end)}`;
  };

  // End labels, nudged apart so they never overlap.
  const labels = series.map(({ s, pts }) => ({ s, v: pts[pts.length - 1]!.v, y: y(pts[pts.length - 1]!.v) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) if (labels[i]!.y - labels[i - 1]!.y < 15) labels[i]!.y = labels[i - 1]!.y + 15;
  const overflow = labels.length ? labels[labels.length - 1]!.y - (padT + h) : 0;
  if (overflow > 0) labels.forEach((l) => (l.y -= overflow));

  const ticks = [0, 0.5, 1].map((f) => f * niceMax);
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < padL || px > padL + w) return setHoverT(undefined);
    setHoverT(start + ((px - padL) / w) * span);
  };

  return (
    <div className="histchart" ref={ref}>
      <svg width={width} height={H} onPointerMove={onMove} onPointerLeave={() => setHoverT(undefined)} role="img"
        aria-label={`USDC backing each outcome from ${clock(start)} to ${clock(end)}`}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={padL} x2={padL + w} y1={y(v)} y2={y(v)} className="grid" />
            <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="axis">{fmtNum(v)}</text>
          </g>
        ))}
        <text x={padL} y={H - 6} className="axis">{clock(start)}</text>
        <text x={padL + w} y={H - 6} textAnchor="end" className="axis">{clock(end)}</text>
        {series.map(({ s, pts }) => (
          <path key={s.index} d={path(pts)} fill="none" stroke={seriesVar(s.index, numFighters)} strokeWidth={2} strokeLinejoin="round" />
        ))}
        {labels.map((l) => (
          <g key={l.s.index}>
            <circle cx={padL + w} cy={y(l.v)} r={4} fill={seriesVar(l.s.index, numFighters)} stroke="var(--panel)" strokeWidth={2} />
            <text x={padL + w + 10} y={l.y + 4} className="endlabel">{l.s.label.length > 13 ? `${l.s.label.slice(0, 12)}…` : l.s.label} <tspan className="endval">{fmtNum(l.v)}</tspan></text>
          </g>
        ))}
        {hoverT !== undefined && (
          <g pointerEvents="none">
            <line x1={x(hoverT)} x2={x(hoverT)} y1={padT} y2={padT + h} className="crosshair" />
            {series.map(({ s, pts }) => (
              <circle key={s.index} cx={x(hoverT)} cy={y(valueAt(pts, hoverT))} r={4} fill={seriesVar(s.index, numFighters)} stroke="var(--panel)" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hoverT !== undefined && (
        <div className="charttip" style={{ left: Math.min(width - 190, x(hoverT) + 12) }}>
          <div className="tiny faint">{clock(hoverT)}</div>
          {series.map(({ s, pts }) => (
            <div key={s.index} className="row between" style={{ gap: 14 }}>
              <span className="row" style={{ gap: 6 }}><i className="swatch" style={{ background: seriesVar(s.index, numFighters) }} />{s.label}</span>
              <b className="mono">{fmtNum(valueAt(pts, hoverT))}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
