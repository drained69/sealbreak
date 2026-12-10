import { useState } from "react";
import { phaseOf, useStore, type Phase, type RoundView } from "../../lib/store";
import { favourite, marketTotals, outcomeStats } from "../../lib/market";
import { fmtUsdc } from "../../lib/format";
import { href } from "../../app/router";
import { Avatar, Countdown, PhaseBadge } from "../../ui/primitives";
import { PoolShareBar } from "./PoolShareBar";

type Filter = "all" | "open" | "settling" | "settled" | "closed";
type Sort = "newest" | "pool" | "closing";

const FILTERS: { id: Filter; label: string; match: (p: Phase) => boolean }[] = [
  { id: "all", label: "All", match: () => true },
  { id: "open", label: "Open", match: (p) => p === "betting" },
  { id: "settling", label: "Unsealing", match: (p) => p === "unsealing" },
  { id: "settled", label: "Settled", match: (p) => p === "revealed" },
  { id: "closed", label: "Cancelled", match: (p) => p === "cancelled" || p === "expired" },
];

/** Every market on the arena contract, with live pools and odds. */
export function MarketsPage() {
  const s = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const all = [...s.rounds.values()];
  const t = marketTotals(all);
  const f = FILTERS.find((x) => x.id === filter)!;
  const rows = all.filter((v) => f.match(phaseOf(v.r))).sort((a, b) =>
    sort === "pool" ? (b.r.totalPool > a.r.totalPool ? 1 : b.r.totalPool < a.r.totalPool ? -1 : 0)
    : sort === "closing" ? Number(a.r.bettingEndsAt) - Number(b.r.bettingEndsAt)
    : b.id - a.id);
  const count = (id: Filter) => all.filter((v) => FILTERS.find((x) => x.id === id)!.match(phaseOf(v.r))).length;

  return (
    <div className="wrap">
      <div className="pagehead">
        <div>
          <span className="eyebrow">Markets</span>
          <h1>Every market, every pool</h1>
          <p className="muted">Live pools, odds and outcomes for each round, read straight from the Arc contract.</p>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span>Markets</span><b>{t.markets}</b><small>{t.settled} settled</small></div>
        <div className="kpi"><span>Open now</span><b>{t.open}</b><small>{t.settling} unsealing</small></div>
        <div className="kpi"><span>All-time volume</span><b>{fmtUsdc(t.volume)}</b><small>USDC staked</small></div>
        <div className="kpi"><span>Open interest</span><b>{fmtUsdc(t.openInterest)}</b><small>USDC waiting to settle</small></div>
        <div className="kpi"><span>Bonds at stake</span><b>{fmtUsdc(t.bonds)}</b><small>USDC the house forfeits if it doesn't reveal</small></div>
      </div>

      <div className="toolbar">
        <div className="segmented" role="tablist">
          {FILTERS.map((x) => (
            <button key={x.id} role="tab" aria-selected={filter === x.id} className={filter === x.id ? "on" : ""} onClick={() => setFilter(x.id)}>
              {x.label} <span className="count">{count(x.id)}</span>
            </button>
          ))}
        </div>
        <label className="sortby small muted">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="newest">Newest</option>
            <option value="pool">Biggest pool</option>
            <option value="closing">Closing soonest</option>
          </select>
        </label>
      </div>

      {!s.loaded ? <div className="skeleton" style={{ height: 240 }} />
        : rows.length === 0 ? <div className="empty">No {filter === "all" ? "" : `${f.label.toLowerCase()} `}markets yet.</div>
        : (
          <div className="panel flush">
            <div className="tablewrap">
              <table className="table markets">
                <thead>
                  <tr>
                    <th>Market</th>
                    <th>Status</th>
                    <th className="num">Pool (USDC)</th>
                    <th className="hide-sm">Split</th>
                    <th className="hide-sm">Favourite</th>
                    <th className="num hide-sm">Closes / settled</th>
                  </tr>
                </thead>
                <tbody>{rows.map((v) => <MarketRow key={v.id} v={v} />)}</tbody>
              </table>
            </div>
          </div>
        )}
    </div>
  );
}

function MarketRow({ v }: { v: RoundView }) {
  const phase = phaseOf(v.r);
  const stats = outcomeStats(v);
  const fav = favourite(stats);
  const card = v.card;
  const winner = v.r.status === 2 ? card?.outcomes[v.r.outcome] : undefined;
  const go = () => (window.location.hash = href(`markets/${v.id}`));
  return (
    <tr className="clickrow" onClick={go} onKeyDown={(e) => e.key === "Enter" && go()} tabIndex={0}>
      <td>
        <span className="row" style={{ gap: 10 }}>
          <span className="avatars">{card?.fighters.map((f) => <Avatar key={f.id} f={f} />)}</span>
          <span>
            <a href={href(`markets/${v.id}`)} onClick={(e) => e.stopPropagation()}><b>{card ? card.fighters.map((f) => f.name).join(" vs ") : `Market #${v.id}`}</b></a>
            <span className="tiny faint mono" style={{ display: "block" }}>#{v.id} · {v.r.numMatches} sealed{card ? ` ${card.matches.map((m) => m.game.emoji).join("")}` : ""}</span>
          </span>
        </span>
      </td>
      <td><PhaseBadge phase={phase} /></td>
      <td className="num mono">{fmtUsdc(v.r.totalPool)}</td>
      <td className="hide-sm" style={{ minWidth: 140 }}><PoolShareBar stats={stats} numFighters={card?.fighters.length ?? stats.length} compact /></td>
      <td className="hide-sm">{winner ? <span>♛ {winner}</span> : fav ? <span>{fav.label} <span className="faint mono">{(fav.implied * 100).toFixed(0)}%</span></span> : <span className="faint">–</span>}</td>
      <td className="num small hide-sm">{phase === "betting" ? <Countdown to={Number(v.r.bettingEndsAt)} /> : new Date(Number(v.r.bettingEndsAt) * 1000).toLocaleDateString([], { month: "short", day: "numeric" })}</td>
    </tr>
  );
}
