import { useEffect, useState } from "react";
import { arena, publicClient } from "../../lib/chain";
import { phaseOf, refreshRound, useStore, type RoundView } from "../../lib/store";
import { betSummary, outcomeStats, favourite, useBets } from "../../lib/market";
import { fmtUsdc, short } from "../../lib/format";
import { explorerAddress } from "../../config";
import { href } from "../../app/router";
import { Countdown, Ext, PhaseBadge } from "../../ui/primitives";
import { PoolShareBar } from "./PoolShareBar";
import { PoolHistoryChart } from "./PoolHistoryChart";
import { OutcomeTable } from "./OutcomeTable";
import { ActivityFeed } from "./ActivityFeed";

const when = (t: number) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** Everything about one market: odds, depth, history, every bet, timeline and terms. */
export function MarketPage({ id }: { id: number }) {
  const s = useStore();
  const v = s.rounds.get(id);
  useEffect(() => { void refreshRound(id).catch(() => {}); }, [id]);
  if (!v) return <div className="wrap"><div className="empty" style={{ marginTop: 40 }}>{s.loaded ? `Market #${id} not found.` : "Loading market from Arc…"}</div></div>;
  return <Market v={v} />;
}

function Market({ v }: { v: RoundView }) {
  const s = useStore();
  const phase = phaseOf(v.r);
  const card = v.card;
  const stats = outcomeStats(v);
  const fav = favourite(stats);
  const n = card?.fighters.length ?? stats.length;
  const { bets, error, loading } = useBets(v);
  const sum = bets ? betSummary(bets) : undefined;
  const settled = v.r.status === 2;
  const [mine, setMine] = useState<bigint[]>();
  useEffect(() => {
    if (!s.account) return setMine(undefined);
    publicClient.readContract({ ...arena, functionName: "getStakes", args: [BigInt(v.id), s.account] })
      .then((x) => setMine([...(x as readonly bigint[])])).catch(() => {});
  }, [s.account, v.id, v.r.totalPool]);
  const coached = stats.reduce((a, x) => a + x.coached, 0n);
  // Mirrors the contract: no fee when the result is void or nobody backed the winner (everyone is refunded).
  const refunded = settled && (v.r.outcome === 255 || (stats[v.r.outcome]?.pool ?? 0n) === 0n);
  const fee = refunded ? 0n : (v.r.totalPool * BigInt(v.r.feeBps)) / 10_000n;
  const now = Date.now() / 1000;
  const chartEnd = Math.min(Number(v.r.bettingEndsAt), Math.max(now, Number(v.r.createdAt) + 60));

  return (
    <div className="wrap">
      <div className="roundhead">
        <div>
          <a className="muted small" href={href("markets")}>← All markets</a>
          <div className="row" style={{ margin: "10px 0 6px" }}>
            <PhaseBadge phase={phase} />
            <span className="muted small mono">Market #{v.id}</span>
          </div>
          <h1>{card ? card.fighters.map((f) => f.name).join(" vs ") : `Market #${v.id}`}</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            Parimutuel pool on Arc. Winners split everything staked, minus a {(v.r.feeBps / 100).toFixed(1)}% house fee, in proportion to their stake.
          </p>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <a className="btn primary" href={href(`round/${v.id}`)}>{phase === "betting" ? "Place a bet" : "Open round"}</a>
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span>Total pool</span><b>{fmtUsdc(v.r.totalPool)}</b><small>USDC</small></div>
        <div className="kpi"><span>Bets</span><b>{sum ? sum.bets : loading ? "…" : "–"}</b><small>{sum ? `${sum.bettors} bettor${sum.bettors === 1 ? "" : "s"}` : "from Arc logs"}</small></div>
        <div className="kpi"><span>Largest bet</span><b>{sum && sum.largest > 0n ? fmtUsdc(sum.largest) : "–"}</b><small>{sum && sum.bets ? `avg ${fmtUsdc(sum.average)}` : "USDC"}</small></div>
        <div className="kpi"><span>Favourite</span><b className="kpi-text">{fav ? fav.label : "–"}</b><small>{fav ? `${(fav.implied * 100).toFixed(0)}% implied · ${fav.multiple?.toFixed(2)}×` : "no bets yet"}</small></div>
        <div className="kpi"><span>{phase === "betting" ? "Closes in" : phase === "unsealing" ? "Reveal due in" : "Status"}</span>
          <b className="kpi-text">{phase === "betting" ? <Countdown to={Number(v.r.bettingEndsAt)} /> : phase === "unsealing" ? <Countdown to={Number(v.r.revealDeadline)} /> : settled ? "Settled" : phase === "cancelled" ? "Cancelled" : "Reveal missed"}</b>
          <small>{settled && card ? (refunded ? `${card.outcomes[v.r.outcome] ?? "Void"} won · all refunded` : `winner: ${card.outcomes[v.r.outcome]}`) : when(Number(phase === "betting" ? v.r.bettingEndsAt : v.r.revealDeadline))}</small></div>
      </div>

      <div className="layout">
        <div className="stack">
          <div className="panel stack">
            <div className="row between"><h3>Where the money is</h3><span className="tiny faint">share of the pool</span></div>
            <PoolShareBar stats={stats} numFighters={n} />
          </div>

          <div className="panel stack">
            <div className="row between"><h3>Pool over time</h3><span className="tiny faint">USDC backing each outcome, coaching stakes included</span></div>
            {bets ? <PoolHistoryChart stats={stats} numFighters={n} bets={bets} start={Number(v.r.createdAt)} end={chartEnd} />
              : error ? <div className="notice">Couldn't read bet history from Arc ({error.slice(0, 80)}). Pool totals above are live.</div>
              : <div className="skeleton" style={{ height: 220 }} />}
          </div>

          <div className="panel stack">
            <div className="row between"><h3>Outcomes</h3><span className="tiny faint">payout = what 1 USDC returns if it wins</span></div>
            <OutcomeTable stats={stats} card={card} settled={settled || v.r.status === 3} mine={mine} />
          </div>

          <div className="panel stack">
            <div className="row between"><h3>Activity</h3><span className="tiny faint">{sum ? `${sum.bets} bet${sum.bets === 1 ? "" : "s"}, newest first` : ""}</span></div>
            {bets ? <ActivityFeed bets={bets} labels={card?.outcomes ?? []} numFighters={n} me={s.account} />
              : error ? <p className="small muted" style={{ margin: 0 }}>Activity is unavailable right now.</p>
              : <div className="skeleton" style={{ height: 120 }} />}
          </div>
        </div>

        <div className="stack">
          <div className="panel stack">
            <h3>Timeline</h3>
            <ol className="timeline">
              <li className="done"><b>Matches played and sealed on Walrus</b><span>{card?.sealedAt ? when(Math.floor(new Date(card.sealedAt).getTime() / 1000)) : "before the market opened"}</span></li>
              <li className="done"><b>Market opened on Arc</b><span>{when(Number(v.r.createdAt))}</span></li>
              <li className={now >= Number(v.r.bettingEndsAt) ? "done" : "now"}><b>Betting closes</b><span>{when(Number(v.r.bettingEndsAt))}</span></li>
              {v.r.numMatches > 1 && <li className={v.r.picked ? "done" : ""}><b>Arc block hash picks the match that counts</b><span>{v.r.picked ? `match ${v.r.pick + 1} of ${v.r.numMatches}, block #${String(v.r.drawBlock)}` : v.r.drawBlock > 0n ? `block #${String(v.r.drawBlock)}` : "right after betting closes"}</span></li>}
              <li className={settled ? "done" : phase === "expired" || phase === "cancelled" ? "bad" : ""}><b>{phase === "cancelled" ? "Cancelled: refunds and bond paid out" : "House reveals the key, winners are paid"}</b><span>{settled ? "settled" : `deadline ${when(Number(v.r.revealDeadline))}`}</span></li>
            </ol>
          </div>

          <div className="panel stack">
            <h3>Terms</h3>
            <dl className="kv">
              <dt>House fee</dt><dd>{(v.r.feeBps / 100).toFixed(1)}%{refunded ? " (not charged: refunded)" : v.r.totalPool > 0n ? ` (${fmtUsdc(fee)} USDC)` : ""}</dd>
              <dt>Winning coaches' share</dt><dd>{v.r.coachShareBps / 100}% of the fee</dd>
              <dt>Coaching stakes</dt><dd>{fmtUsdc(coached)} USDC</dd>
              <dt>House bond</dt><dd>{fmtUsdc(v.r.bond)} USDC</dd>
              {s.minBet !== undefined && <><dt>Min bet</dt><dd>{fmtUsdc(s.minBet)} USDC</dd></>}
              {s.maxBet ? <><dt>Max bet</dt><dd>{fmtUsdc(s.maxBet)} USDC</dd></> : null}
              <dt>Sealed matches</dt><dd>{v.r.numMatches} (1 counts)</dd>
              <dt>House</dt><dd><Ext href={explorerAddress(v.r.house)}>{short(v.r.house)}</Ext></dd>
            </dl>
            <ul className="fineprint">
              <li>If nobody backed the winner, or the result is void, every stake is refunded in full and no fee is taken.</li>
              <li>If the house misses the reveal deadline, anyone can cancel: bettors get their stakes back plus the house bond.</li>
              <li>{phase === "betting" ? "Odds keep moving until betting closes. The payout shown is what you'd get if betting closed right now." : "Betting is closed, so these odds are final."}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
