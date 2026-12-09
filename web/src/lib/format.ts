import { formatUnits, parseUnits } from "viem";
import { USDC_DECIMALS } from "@sealed-arena/shared";

export const fmtUsdc = (v: bigint, dp = 2) => {
  const n = Number(formatUnits(v, USDC_DECIMALS));
  return n.toLocaleString(undefined, { minimumFractionDigits: n % 1 === 0 && dp > 0 ? 0 : Math.min(dp, 2), maximumFractionDigits: dp });
};
export const parseUsdc = (s: string) => parseUnits(s.trim() || "0", USDC_DECIMALS);
export const short = (s: string, n = 6) => (s.length > 2 * n + 3 ? `${s.slice(0, n)}…${s.slice(-4)}` : s);

export function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "0s";
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60), s = Math.floor(seconds % 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${String(s).padStart(2, "0")}s`;
  return `${s}s`;
}

export const timeAgo = (unix: number) => {
  const s = Math.floor(Date.now() / 1000) - unix;
  return s < 60 ? "just now" : `${fmtDuration(s).split(" ")[0]} ago`;
};

/** Decimal odds for a parimutuel pool: what 1 USDC returns if this side wins (after fee). */
export function payoutMultiple(pool: bigint, total: bigint, feeBps: number): number | null {
  if (pool === 0n) return null;
  const distributable = Number(total) * (1 - feeBps / 10_000);
  return distributable / Number(pool);
}
