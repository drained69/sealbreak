import { useEffect, useMemo, useState } from "react";
import type { Transcript } from "@sealed-arena/shared";
import { Avatar } from "../components/bits";
import { Board } from "./Boards";

/** Step-through replay of a revealed match: every fighter's board, move list and reasoning. */
export function Replay({ t }: { t: Transcript }) {
  const maxSteps = Math.max(...t.attempts.map((a) => a.turns.length));
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    if (step >= maxSteps) return setPlaying(false);
    const h = setTimeout(() => setStep((s) => s + 1), step === 0 ? 500 : 1300);
    return () => clearTimeout(h);
  }, [playing, step, maxSteps]);

  const winnerId = t.fighters[t.result.outcome]?.id;
  const done = step >= maxSteps;
  const ranking = useMemo(() => new Map(t.result.ranking.map((id, i) => [id, i + 1])), [t]);

  return (
    <div className="stack">
      <div className="replay-controls">
        <button className="btn small" onClick={() => { if (done) setStep(0); setPlaying((p) => !p || done); }}>
          {playing && !done ? "⏸ Pause" : done ? "↺ Replay" : "▶ Play"}
        </button>
        <input type="range" min={0} max={maxSteps} value={step} onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }} />
        <span className="mono small muted">turn {Math.min(step, maxSteps)}/{maxSteps}</span>
      </div>
      <div className="lanes">
        {t.attempts.map((a) => {
          const f = t.fighters.find((x) => x.id === a.fighterId)!;
          const shown = a.turns.slice(0, step);
          const cur = shown[shown.length - 1];
          const score = t.result.scores[a.fighterId];
          return (
            <div key={a.fighterId} className={`lane${done && winnerId === f.id ? " won" : ""}`}>
              <div className="row between">
                <span className="row"><Avatar f={f} /> <b>{f.name}</b></span>
                {done && <span className="badge" style={{ color: winnerId === f.id ? "var(--seal)" : "var(--muted)", borderColor: "var(--line2)" }}>{winnerId === f.id ? "♛ winner" : `#${ranking.get(f.id)}`}</span>}
              </div>
              <div className="tiny faint" style={{ margin: "4px 0 6px" }}>{f.model === "heuristic" ? "built-in brain" : f.model}{score?.solved ? ` · solved in ${score.turnsUsed}` : ""}</div>
              <Board gameId={t.game.id} pub={t.publicInfo} secret={t.secret} turns={shown} />
              <div className="thought">
                {cur ? <>“{cur.thought}”{cur.brain === "heuristic" && f.model !== "heuristic" && <span className="faint"> (fallback brain)</span>}</> : <span className="faint">…thinking</span>}
              </div>
              <div className="movelist">
                {a.turns.map((turn, i) => (
                  <div key={i} className={i === step - 1 ? "cur" : i >= step ? "future" : ""}>
                    <span>{i + 1}. {turn.move}</span>
                    <span className="muted">{i < step ? turn.feedbackText : "?"}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {done && <div className="notice">🏁 {t.result.summary}</div>}
    </div>
  );
}
