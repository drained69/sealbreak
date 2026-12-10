import type { ReactNode } from "react";
import type { FighterEntry } from "@sealbreak/shared";
import { fmtDuration } from "../lib/format";
import type { Phase } from "../lib/store";

export function Avatar({ f, lg }: { f: Pick<FighterEntry, "emoji" | "color">; lg?: boolean }) {
  return (
    <span className={`avatar${lg ? " lg" : ""}`} style={{ background: `${f.color}1f`, borderColor: `${f.color}55` }}>
      {f.emoji}
    </span>
  );
}

export const DRAW_STYLE = { emoji: "🤝", color: "#9b9da0" };

const PHASE_LABEL: Record<Phase, string> = {
  betting: "Betting open",
  unsealing: "Unsealing",
  revealed: "Unsealed",
  cancelled: "Cancelled · bond paid out",
  expired: "Reveal missed",
};

export function PhaseBadge({ phase }: { phase: Phase }) {
  return (
    <span className={`badge ${phase}`}>
      {phase === "betting" && <span className="dot" />}
      {phase === "unsealing" && <span className="pulse">🔓</span>}
      {phase === "revealed" && <span>✓</span>}
      {PHASE_LABEL[phase]}
    </span>
  );
}

export function Countdown({ to, prefix }: { to: number; prefix?: string }) {
  const left = to - Date.now() / 1000;
  return <>{prefix}{fmtDuration(Math.max(0, left))}</>;
}

export function Ext({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <a className="link" href={href} target="_blank" rel="noreferrer">
      {children} ↗
    </a>
  );
}

export function Copy({ text, label }: { text: string; label?: string }) {
  return (
    <button className="btn ghost small" title="Copy" onClick={() => navigator.clipboard?.writeText(text)}>
      {label ?? "⧉"}
    </button>
  );
}

/** A value that privacy mode hides on screen (balances, stakes, payouts, addresses). Hover to peek. */
export function Priv({ children }: { children: ReactNode }) {
  return <span className="priv">{children}</span>;
}
