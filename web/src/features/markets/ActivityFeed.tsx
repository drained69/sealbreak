import { fmtUsdc, timeAgo } from "../../lib/format";
import { seriesVar } from "../../lib/series";
import type { BetEvent } from "../../lib/market";
import { explorerAddress, explorerTx } from "../../config";
import { Ext, Priv } from "../../ui/primitives";
import { pseudonym } from "../../lib/pseudonym";

/** Every bet in the market, newest first, straight from Arc's event log. */
export function ActivityFeed({ bets, labels, numFighters, me }: { bets: BetEvent[]; labels: string[]; numFighters: number; me?: string }) {
  if (!bets.length) return <p className="small muted" style={{ margin: 0 }}>No bets yet. The first one sets the odds.</p>;
  return (
    <ul className="activity">
      {[...bets].reverse().slice(0, 60).map((b) => {
        const mine = me && b.bettor.toLowerCase() === me.toLowerCase();
        return (
          <li key={`${b.tx}:${b.outcome}:${b.amount}`}>
            <i className="swatch" style={{ background: seriesVar(b.outcome, numFighters) }} />
            <span className="who">{mine ? <b>You</b> : <Ext href={explorerAddress(b.bettor)}><Priv>{pseudonym(b.bettor)}</Priv></Ext>}</span>
            <span className="what">backed <b>{labels[b.outcome] ?? `#${b.outcome}`}</b></span>
            <span className="amt mono">{fmtUsdc(b.amount)} USDC</span>
            <span className="when tiny faint">{explorerTx(b.tx) ? <a href={explorerTx(b.tx)} target="_blank" rel="noreferrer">{timeAgo(b.time)}</a> : timeAgo(b.time)}</span>
          </li>
        );
      })}
    </ul>
  );
}
