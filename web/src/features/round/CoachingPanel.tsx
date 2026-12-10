import type { RoundCard } from "@sealbreak/shared";
import { type RoundView } from "../../lib/store";
import { fmtUsdc } from "../../lib/format";
import { href } from "../../app/router";
import { Avatar } from "../../ui/primitives";
import { pseudonym } from "../../lib/pseudonym";
import { Priv } from "../../ui/primitives";

export function CoachingPanel({ v, card }: { v: RoundView; card: RoundCard }) {
  if (!card.coaching.length) {
    return (
      <div className="panel">
        <div className="row between"><h3>📣 Coaching</h3><a className="link small" href={href("fighters")}>coach a fighter →</a></div>
        <p className="small muted" style={{ marginBottom: 0 }}>No coaches backed these fighters before they played. Tip a fighter on its page: your tip is fed to it before its next round, and your stake rides on it there.</p>
      </div>
    );
  }
  const counted = v.r.status === 2 ? v.r.outcome : undefined;
  return (
    <div className="panel stack">
      <div className="row between">
        <h3>📣 What the coaches told them</h3>
        <span className="muted small">winning coaches share {v.r.coachShareBps / 100}% of the house fee</span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Fans staked USDC behind these tips before the matches were played. Every fighter read its tips in every sealed match, and each stake is a bet on that fighter in this round.</p>
      {card.fighters.map((f, i) => {
        const tips = card.coaching.filter((c) => c.fighterId === f.id);
        if (!tips.length) return null;
        return (
          <div key={f.id}>
            <div className="row"><Avatar f={f} /> <b>{f.name}</b>{counted === i && <span className="crown">♛</span>}</div>
            <ul className="tips">
              {tips.map((c) => (
                <li key={c.tipId}><span>“{c.text}”</span><span className="tiny faint">{fmtUsdc(BigInt(c.amount))} USDC · <Priv>{pseudonym(c.coach)}</Priv></span></li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
