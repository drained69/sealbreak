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

/** Sealbreak mark: a wax-seal rosette with a check, drawn in the GrowTendril accent green. */
export function SealMark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 3.5l2.7 2.2 3.4-.4 1.1 3.3 3.1 1.5-.6 3.4 2 2.9-2.4 2.5.1 3.5-3.4.8-1.7 3-3.3-1.1L13 27l-1.9-2.9-3.4-.6.1-3.5-2.5-2.4 2-2.9-.6-3.4 3.1-1.5 1.1-3.3 3.4.4z" fill="currentColor" />
      <path d="M11.6 16.4l3 3 5.8-6.2" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ by }: { by?: boolean }) {
  return (
    <span className="logo"><span className="mark"><SealMark /></span>Sealbreak{by && <span className="by">by GrowTendril</span>}</span>
  );
}
