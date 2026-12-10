import { useId } from "react";

/**
 * The Sealbreak mark: a wax seal cracked in two. The result is sealed before anyone bets,
 * and the seal is broken on Arc once betting closes.
 */
const SEAL = "M61.0 32.0L60.6 33.5L60.0 34.9L59.3 36.3L58.8 37.7L58.4 39.1L58.2 40.5L58.0 42.0L57.7 43.4L57.1 44.8L56.4 46.1L55.3 47.1L54.1 48.1L52.9 48.9L51.8 49.8L50.7 50.7L49.8 51.8L48.9 52.9L48.0 54.0L46.9 55.0L45.7 55.8L44.4 56.3L43.0 56.7L41.6 57.1L40.3 57.4L39.0 58.0L37.7 58.8L36.4 59.7L35.0 60.7L33.5 61.4L32.0 61.8L30.4 61.7L28.9 61.0L27.6 60.0L26.3 58.7L25.2 57.4L24.1 56.4L22.9 55.7L21.6 55.4L20.1 55.2L18.6 55.2L17.1 55.0L15.6 54.5L14.4 53.8L13.3 52.8L12.5 51.5L11.7 50.3L10.9 49.1L10.0 48.0L9.0 46.9L7.9 45.9L6.9 44.8L6.0 43.6L5.3 42.3L4.9 40.8L4.8 39.3L4.8 37.8L4.9 36.3L4.9 34.9L4.8 33.4L4.6 32.0L4.5 30.6L4.5 29.1L4.7 27.7L5.3 26.3L6.1 25.1L7.0 23.9L7.9 22.8L8.6 21.6L9.1 20.3L9.2 18.8L9.2 17.2L9.2 15.4L9.4 13.7L9.9 12.1L10.9 10.9L12.2 10.0L13.8 9.5L15.5 9.3L17.1 9.1L18.6 8.9L20.0 8.4L21.2 7.8L22.4 6.9L23.6 6.1L24.9 5.4L26.2 4.9L27.7 4.8L29.1 4.9L30.6 5.2L32.0 5.4L33.4 5.5L34.8 5.5L36.2 5.4L37.7 5.2L39.2 5.1L40.7 5.3L42.1 5.7L43.4 6.3L44.7 7.2L45.8 8.0L47.0 8.8L48.3 9.6L49.6 10.2L51.0 10.9L52.3 11.7L53.5 12.7L54.3 14.0L54.7 15.5L54.9 17.1L54.8 18.8L54.8 20.4L54.9 21.8L55.4 23.0L56.2 24.1L57.4 25.2L58.6 26.3L59.8 27.6L60.7 29.0L61.1 30.5Z";
const LEFT = "M-10 -10 L36 -10 L36 0 L29 23 L37 33 L29.5 64 L29.5 74 L-10 74Z";
const RIGHT = "M74 -10 L36 -10 L36 0 L29 23 L37 33 L29.5 64 L29.5 74 L74 74Z";

export function LogoMark({ size = 28, title }: { size?: number; title?: string }) {
  const id = useId().replace(/:/g, "");
  const half = (side: "l" | "r", s: number) => (
    <g transform={`translate(${s * 2.1} ${-s * 0.8}) rotate(${s * 3} 32 32)`}>
      <g clipPath={`url(#${id}${side})`}>
        <path d={SEAL} fill="var(--logo-fill, var(--accent))" />
        <circle cx="32" cy="32" r="16.5" fill="none" stroke="var(--logo-ring, var(--seal2))" strokeWidth="3" />
      </g>
    </g>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? "img" : undefined} aria-hidden={title ? undefined : true} className="logomark">
      {title && <title>{title}</title>}
      <defs>
        <clipPath id={`${id}l`}><path d={LEFT} /></clipPath>
        <clipPath id={`${id}r`}><path d={RIGHT} /></clipPath>
      </defs>
      {half("l", -1)}
      {half("r", 1)}
    </svg>
  );
}

/** Mark + wordmark, as used in the nav and footer. */
export function Logo({ size = 28, by = false }: { size?: number; by?: boolean }) {
  return (
    <span className="logo">
      <LogoMark size={size} />
      <span className="wordmark">Seal<span>break</span></span>
      {by && <span className="by">by GrowTendril</span>}
    </span>
  );
}
