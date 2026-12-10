import { useEffect } from "react";
import { useRoute } from "./router";
import { useStore } from "../lib/store";
import { ARENA_ADDRESS } from "../config";
import { Nav } from "./Nav";
import { Footer } from "./Footer";
import { HomePage } from "../features/arena/HomePage";
import { RoundPage } from "../features/round/RoundPage";
import { MarketsPage } from "../features/markets/MarketsPage";
import { MarketPage } from "../features/markets/MarketPage";
import { FightersPage, FighterPage } from "../features/fighters/FightersPage";
import { MyBetsPage } from "../features/bets/MyBetsPage";
import { ReceiptPage } from "../features/bets/ReceiptPage";
import { WalrusPage } from "../features/walrus/WalrusPage";
import { HowPage } from "../features/how/HowPage";
import { PrivacyPage } from "../features/privacy/PrivacyPage";

export function App() {
  const route = useRoute();
  const s = useStore();
  useEffect(() => { window.scrollTo(0, 0); }, [route.name, (route as { id?: unknown }).id]);

  if (!ARENA_ADDRESS) {
    return <div className="wrap"><div className="empty" style={{ marginTop: 60 }}>No arena configured. Run <code>npm run dev:local</code>, or set <code>VITE_ARENA_ADDRESS</code> after <code>npm run deploy:arc</code>.</div></div>;
  }

  return (
    <>
      <Nav route={route} />
      {s.paused && <div className="pausebar">New bets and tips are paused for now. Claims, refunds and reveals still work.</div>}
      <main>
        {route.name === "home" && <HomePage />}
        {route.name === "round" && <RoundPage key={route.id} id={route.id} />}
        {route.name === "markets" && <MarketsPage />}
        {route.name === "market" && <MarketPage key={route.id} id={route.id} />}
        {route.name === "fighters" && <FightersPage />}
        {route.name === "fighter" && <FighterPage key={route.id} id={route.id} />}
        {route.name === "bets" && <MyBetsPage />}
        {route.name === "receipt" && <ReceiptPage key={`${route.id}/${route.bettor}`} id={route.id} bettor={route.bettor} />}
        {route.name === "walrus" && <WalrusPage />}
        {route.name === "how" && <HowPage />}
        {route.name === "privacy" && <PrivacyPage />}
      </main>
      <Footer />
    </>
  );
}
