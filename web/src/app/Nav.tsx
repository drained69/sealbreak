import { useEffect, useState } from "react";
import { href, type Route } from "./router";
import { useStore } from "../lib/store";
import { setPrivacy, usePrivacy } from "../lib/privacy";
import { setTheme, useTheme } from "../lib/theme";
import { CHAIN } from "../config";
import { Logo } from "../ui/Logo";
import { WalletButton } from "../features/wallet/WalletButton";

const LINKS: { label: string; path: string; match: Route["name"][] }[] = [
  { label: "Arena", path: "", match: ["home", "round"] },
  { label: "Markets", path: "markets", match: ["markets", "market"] },
  { label: "Fighters", path: "fighters", match: ["fighters", "fighter"] },
  { label: "My bets", path: "bets", match: ["bets", "receipt"] },
  { label: "Walrus", path: "walrus", match: ["walrus"] },
  { label: "How it works", path: "how", match: ["how"] },
];

export function Nav({ route }: { route: Route }) {
  const s = useStore();
  const privacy = usePrivacy();
  const theme = useTheme();
  const dark = theme === "dark";
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [route]);
  const cls = (m: Route["name"][]) => (m.includes(route.name) ? "active" : "");
  return (
    <nav className="nav">
      <div className="wrap">
        <a href={href("")} aria-label="Sealbreak home" className="brandlink"><Logo by /></a>
        <div className={`navlinks${open ? " open" : ""}`}>
          {LINKS.map((l) => <a key={l.label} className={cls(l.match)} href={href(l.path)}>{l.label}</a>)}
          <a className={`menuonly ${cls(["privacy"])}`} href={href("privacy")}>Privacy</a>
          <button className="menuonly menutoggle" onClick={() => setPrivacy(!privacy)}>{privacy ? "Show amounts" : "Hide amounts on screen"}</button>
          <button className="menuonly menutoggle" onClick={() => setTheme(dark ? "light" : "dark")}>{dark ? "Light theme" : "Dark theme"}</button>
        </div>
        <span className={`netbadge${s.error ? " down" : ""}`} title={s.error ? `Can't reach ${CHAIN.name}` : `Reading live from ${CHAIN.name}`}><span className="dot" />{CHAIN.name}</span>
        <button className={`iconbtn${privacy ? " on" : ""}`} onClick={() => setPrivacy(!privacy)} aria-pressed={privacy}
          title={privacy ? "Privacy mode is on: amounts and addresses are hidden on screen" : "Privacy mode: hide amounts and addresses on screen"}>
          {privacy ? (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.1 6.1C4.2 7.4 2.8 9.4 2 12c1 2.5 5 7 10 7 1.8 0 3.4-.5 4.8-1.3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          )}
        </button>
        <button className="iconbtn themebtn" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Light theme" : "Dark theme"}>
          {dark ? (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 019.5 3.5a8.5 8.5 0 1011 11z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
          )}
        </button>
        <WalletButton />
        <button className="iconbtn menubtn" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>
    </nav>
  );
}
