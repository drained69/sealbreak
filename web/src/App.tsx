import { useEffect } from "react";
import { useRoute, href, type Route } from "./lib/router";
import { useStore } from "./lib/store";
import { WalletButton } from "./components/WalletButton";
import { setPractice, usePractice } from "./lib/practice";
import { fmtUsdc } from "./lib/format";
import { Home } from "./pages/Home";
import { RoundPage } from "./pages/RoundPage";
import { WalrusPage } from "./pages/WalrusPage";
import { FightersPage, FighterPage } from "./pages/Fighters";
import { MyBets } from "./pages/MyBets";
import { Receipt } from "./pages/Receipt";
import { How } from "./pages/How";
import { ARENA_ADDRESS, CHAIN, explorerAddress, NETWORK } from "./config";
import { Ext } from "./components/bits";

export function App() {
  const route = useRoute();
  const s = useStore();
  const practice = usePractice();
  useEffect(() => { window.scrollTo(0, 0); }, [route.name, (route as { id?: unknown }).id]);
  const active = (n: Route["name"][]) => (n.includes(route.name) ? "active" : "");

  if (!ARENA_ADDRESS) {
    return <div className="wrap"><div className="empty" style={{ marginTop: 60 }}>No arena configured. Run <code>npm run dev:local</code>, or set <code>VITE_ARENA_ADDRESS</code> after <code>npm run deploy:arc</code>.</div></div>;
  }

  return (
    <>
      <nav className="nav">
        <div className="wrap">
          <a className="logo" href={href("")}><span className="mark">🔒</span>Sealbreak</a>
          <div className="navlinks">
            <a className={active(["home", "round"])} href={href("")}>Arena</a>
            <a className={active(["fighters", "fighter"])} href={href("fighters")}>Fighters</a>
            <a className={active(["bets", "receipt"])} href={href("bets")}>My bets</a>
            <a className={active(["walrus"])} href={href("walrus")}>Walrus</a>
            <a className={active(["how"])} href={href("how")}>How it works</a>
          </div>
          <span className="netbadge"><span className="dot" />{CHAIN.name}</span>
          <PracticeToggle />
          {!practice.on && <WalletButton />}
        </div>
      </nav>
      {s.paused && <div className="pausebar">⏸ New bets and tips are paused for now. Claims, refunds and reveals still work.</div>}
      <main>
        {route.name === "home" && <Home />}
        {route.name === "round" && <RoundPage id={route.id} />}
        {route.name === "fighters" && <FightersPage />}
        {route.name === "fighter" && <FighterPage id={route.id} />}
        {route.name === "bets" && <MyBets />}
        {route.name === "receipt" && <Receipt id={route.id} bettor={route.bettor} />}
        {route.name === "how" && <How />}
        {route.name === "walrus" && <WalrusPage />}
      </main>
      <div className="wrap">
        <footer className="footer">
          <span>Sealbreak · USDC on Arc · storage on Walrus via Morse{NETWORK === "local" ? " (local dev mode)" : NETWORK === "arc" ? " (testnet)" : " (mainnet)"}</span>
          <span>Arena contract <Ext href={explorerAddress(ARENA_ADDRESS)}><code>{ARENA_ADDRESS.slice(0, 10)}…</code></Ext></span>
        </footer>
      </div>
    </>
  );
}

function PracticeToggle() {
  const p = usePractice();
  return p.on ? (
    <button className="practicepill on" onClick={() => setPractice(false)} title="Switch to real USDC">
      🎮 <b>{fmtUsdc(p.balance)}</b> <span className="wide">play USDC</span> <span className="faint">· exit</span>
    </button>
  ) : (
    <button className="practicepill" onClick={() => setPractice(true)} title="Bet play money on real rounds. No wallet needed.">🎮 Practice</button>
  );
}
