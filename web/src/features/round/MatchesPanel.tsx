import { useState } from "react";
import type { RoundCard } from "@sealbreak/shared";
import { type RoundView } from "../../lib/store";
import { useVerification } from "../../lib/verify";
import { Replay } from "../replay/Replay";

/** The sealed matches: what's in the bundle before the reveal, every result and a replay after. */
export function MatchesPanel({ v, card }: { v: RoundView; card: RoundCard }) {
  const st = useVerification(v.id, v.r.status, v.r.picked);
  const revealed = v.r.status === 2;
  const counted = revealed || v.r.picked ? v.r.pick : undefined;
  const [sel, setSel] = useState<number>();
  const shown = sel ?? counted ?? 0;
  const bundle = revealed ? st.bundle : undefined;
  const t = bundle?.matches[shown];
  const name = (o: number | undefined) => (o === undefined ? "" : card.outcomes[o] ?? (o === 255 ? "Void" : `#${o}`));

  return (
    <div className="panel stack">
      <div className="row between">
        <h2>{card.matches.length > 1 ? `${card.matches.length} sealed matches` : "The match"}</h2>
        {revealed ? <span className="badge revealed">unsealed bundle</span> : <span className="badge">🔒 results hidden</span>}
      </div>
      {card.matches.length > 1 && (
        <div className="matchstrip">
          {card.matches.map((m, i) => {
            const o = v.matchOutcomes?.[i];
            const f = o !== undefined ? card.fighters[o] : undefined;
            return (
              <button key={i} className={`matchchip${i === shown && revealed ? " sel" : ""}${i === counted ? " counted" : ""}`} disabled={!revealed} onClick={() => setSel(i)}>
                <span className="tiny faint">{i === counted ? "★ " : ""}Match {i + 1}</span>
                <span>{m.game.emoji} {m.game.name}</span>
                <span className="small">{o === undefined ? <span className="faint">🔒 sealed</span> : <>{f ? `${f.emoji} ` : "🤝 "}<b>{name(o)}</b></>}</span>
              </button>
            );
          })}
        </div>
      )}
      {!revealed && (
        <p className="small muted" style={{ margin: "4px 0 0" }}>
          {card.matches.length > 1
            ? v.r.picked
              ? `Arc picked match ${v.r.pick + 1}. Its result unlocks when the house publishes the key.`
              : "The house knows how every match went, but not which one will count: that's decided by an Arc block hash after betting closes. Results and replays unlock at the reveal."
            : "Results and the replay unlock at the reveal."}
        </p>
      )}
      {revealed && !bundle && <p className="muted small pulse" style={{ margin: 0 }}>Decrypting the bundle from Walrus…</p>}
      {t && (
        <>
          {card.matches.length > 1 && (
            <div className="row between small">
              <b>{t.game.name}{shown === counted ? " · the match that counted" : " · didn't count"}</b>
              <span className="muted">{tally(card, v.matchOutcomes ?? [])}</span>
            </div>
          )}
          <Replay key={shown} t={t} />
        </>
      )}
    </div>
  );
}

export function tally(card: RoundCard, outcomes: number[]) {
  const wins = card.outcomes.map((label, i) => [label, outcomes.filter((o) => o === i).length] as const).filter(([, n]) => n > 0);
  return wins.map(([l, n]) => `${l} ${n}`).join(" · ");
}
