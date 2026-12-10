import { useEffect } from "react";
import { useRoute, href, type Route } from "./router";
import { useStore } from "../lib/store";
import { WalletButton } from "../features/wallet/WalletButton";
import { HomePage } from "../features/arena/HomePage";
import { RoundPage } from "../features/round/RoundPage";
import { MarketsPage } from "../features/markets/MarketsPage";
import { MarketPage } from "../features/markets/MarketPage";
import { WalrusPage } from "../features/walrus/WalrusPage";
import { FightersPage, FighterPage } from "../features/fighters/FightersPage";
import { MyBetsPage } from "../features/bets/MyBetsPage";
import { ReceiptPage } from "../features/bets/ReceiptPage";
import { HowPage } from "../features/how/HowPage";
import { ARENA_ADDRESS, CHAIN, explorerAddress, NETWORK } from "../config";
import { Ext } from "../ui/primitives";
import { Logo } from "../ui/Logo";

export function App() {
  const route = useRoute();
  const s = useStore();
  useEffect(() => { window.scrollTo(0, 0); }, [route.name, (route as { id?: unknown }).id]);
  const active = (n: Route["name"][]) => (n.includes(route.name) ? "active" : "");

  if (!ARENA_ADDRESS) {
    return <div className="wrap"><div className="empty" style={{ marginTop: 60 }}>No arena configured. Run <code>npm run dev:local</code>, or set <code>VITE_ARENA_ADDRESS</code> after <code>npm run deploy:arc</code>.</div></div>;
  }

  return (
    <>
      <nav className="nav">
        <div className="wrap">
          <a href={href("")} aria-label="Sealbreak home"><Logo by /></a>
          <div className="navlinks">
            <a className={active(["home", "round"])} href={href("")}>Arena</a>
            <a className={active(["markets", "market"])} href={href("markets")}>Markets</a>
            <a className={active(["fighters", "fighter"])} href={href("fighters")}>Fighters</a>
            <a className={active(["bets", "receipt"])} href={href("bets")}>My bets</a>
            <a className={active(["walrus"])} href={href("walrus")}>Walrus</a>
            <a className={active(["how"])} href={href("how")}>How it works</a>
          </div>
          <span className={`netbadge${s.error ? " down" : ""}`} title={s.error ? `Can't reach ${CHAIN.name}` : `Reading live from ${CHAIN.name}`}><span className="dot" />{CHAIN.name}</span>
          <WalletButton />
        </div>
      </nav>
      {s.paused && <div className="pausebar">New bets and tips are paused for now. Claims, refunds and reveals still work.</div>}
      <main>
        {route.name === "home" && <HomePage />}
        {route.name === "round" && <RoundPage key={route.id} id={route.id} />}
        {route.name === "fighters" && <FightersPage />}
        {route.name === "fighter" && <FighterPage key={route.id} id={route.id} />}
        {route.name === "bets" && <MyBetsPage />}
        {route.name === "receipt" && <ReceiptPage key={`${route.id}/${route.bettor}`} id={route.id} bettor={route.bettor} />}
        {route.name === "how" && <HowPage />}
        {route.name === "walrus" && <WalrusPage />}
        {route.name === "markets" && <MarketsPage />}
        {route.name === "market" && <MarketPage key={route.id} id={route.id} />}
      </main>
      <div className="wrap">
        <footer className="footer">
          <span className="row wrapflex" style={{ gap: 12 }}><Logo /><span>USDC on Arc · storage on Walrus via Morse{NETWORK === "local" ? " · local dev mode" : NETWORK === "arc" ? " · testnet" : ""}</span></span>
          <span>A <a className="link" href="https://growtendril.xyz" target="_blank" rel="noreferrer">GrowTendril</a> experiment · arena <Ext href={explorerAddress(ARENA_ADDRESS)}><code>{ARENA_ADDRESS.slice(0, 10)}…</code></Ext></span>
        </footer>
      </div>
    </>
  );
}
