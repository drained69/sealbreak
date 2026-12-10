import { useEffect } from "react";
import { phaseOf, refreshRound, useStore } from "../../lib/store";
import { fmtUsdc } from "../../lib/format";
import { href } from "../../app/router";
import { Countdown, PhaseBadge } from "../../ui/primitives";
import { JournalPanel } from "../fighters/Journal";
import { BetPanel } from "./BetPanel";
import { ClaimPanel } from "./ClaimPanel";
import { SealPanel } from "./SealPanel";
import { VerifyPanel } from "./VerifyPanel";
import { MatchesPanel } from "./MatchesPanel";
import { PickPanel } from "./PickPanel";
import { CoachingPanel } from "./CoachingPanel";
import { RulesPanel } from "./RulesPanel";
import { WalrusPanel } from "./WalrusPanel";

export function RoundPage({ id }: { id: number }) {
  const s = useStore();
  const v = s.rounds.get(id);
  useEffect(() => { void refreshRound(id).catch(() => {}); }, [id]);

  if (!v) return <div className="wrap"><div className="empty" style={{ marginTop: 40 }}>{s.loaded ? `Round #${id} not found.` : "Loading round from Arc…"}</div></div>;
  const phase = phaseOf(v.r);
  const card = v.card;

  return (
    <div className="wrap">
      <div className="roundhead">
        <div>
          <a className="muted small" href={href("")}>← All rounds</a>
          <div className="row" style={{ margin: "10px 0 6px" }}>
            <PhaseBadge phase={phase} />
            <span className="muted small">Round #{id}{card ? ` · ${card.matches.length} sealed match${card.matches.length === 1 ? "" : "es"} ${card.matches.map((m) => m.game.emoji).join("")}` : ""}</span>
          </div>
          <h1>{card ? card.fighters.map((f) => f.name).join(" vs ") : "Round"}</h1>
          {card && (
            <p className="muted" style={{ margin: "6px 0 0" }}>
              {card.matches.length > 1
                ? `${card.matches.length} matches already played and sealed. After betting closes, an Arc block hash picks the one that counts.`
                : card.matches[0]!.game.tagline}
            </p>
          )}
        </div>
        <div className="countdown">
          {phase === "betting" && <><span className="muted small">Betting closes in</span><b><Countdown to={Number(v.r.bettingEndsAt)} /></b></>}
          {phase === "unsealing" && <><span className="muted small">House must unseal within</span><b className="pulse"><Countdown to={Number(v.r.revealDeadline)} /></b></>}
          {phase === "revealed" && <><span className="muted small">Total pool</span><b>{fmtUsdc(v.r.totalPool)} USDC</b></>}
        </div>
      </div>

      {v.cardError && <div className="notice err">Couldn't load the public card from Walrus: {v.cardError}</div>}

      <div className="layout">
        <div className="stack">
          {card && <BetPanel v={v} />}
          {card && <MatchesPanel v={v} card={card} />}
          {card && <CoachingPanel v={v} card={card} />}
          {card && <JournalPanel fighters={card.fighters} />}
          {card && <RulesPanel card={card} />}
        </div>
        <div className="stack">
          <ClaimPanel v={v} />
          {v.r.numMatches > 1 && <PickPanel v={v} />}
          <SealPanel v={v} />
          <VerifyPanel v={v} />
          <WalrusPanel v={v} />
        </div>
      </div>
    </div>
  );
}
