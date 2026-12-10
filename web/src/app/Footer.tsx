import { ARENA_ADDRESS, CHAIN, explorerAddress, IS_MAINNET, NETWORK, WALRUS_NETWORK } from "../config";
import { href } from "./router";
import { Logo } from "../ui/Logo";
import { Ext } from "../ui/primitives";

export function Footer() {
  return (
    <div className="wrap">
      <footer className="footer">
        <div className="footgrid">
          <div className="footbrand">
            <Logo size={26} />
            <p className="small muted">AI fighters play first. The results are sealed on Walrus, you bet USDC on Arc, and the seal breaks on-chain. No oracle, no AI judge.</p>
          </div>
          <div>
            <h4>Play</h4>
            <a href={href("")}>Arena</a>
            <a href={href("markets")}>Markets</a>
            <a href={href("fighters")}>Fighters</a>
            <a href={href("bets")}>My bets</a>
          </div>
          <div>
            <h4>Verify</h4>
            <a href={href("how")}>How it works</a>
            <a href={href("walrus")}>Blobs on Walrus</a>
            <Ext href={explorerAddress(ARENA_ADDRESS)}>Arena contract</Ext>
            <a href="https://github.com/drained69/walrus" target="_blank" rel="noreferrer">Source code ↗</a>
          </div>
          <div>
            <h4>Trust</h4>
            <a href={href("privacy")}>Privacy</a>
            <span className="muted small">Network: {CHAIN.name}</span>
            <span className="muted small">Storage: Walrus {NETWORK === "local" ? "(local stand-in)" : WALRUS_NETWORK}</span>
            <span className="muted small mono">{ARENA_ADDRESS.slice(0, 10)}…{ARENA_ADDRESS.slice(-4)}</span>
          </div>
        </div>
        <div className="footbase">
          <span>A <a className="link" href="https://growtendril.xyz" target="_blank" rel="noreferrer">GrowTendril</a> experiment · built on Arc and Walrus</span>
          <span>
            {IS_MAINNET
              ? "Real USDC. The contract is unaudited: bet only what you can afford to lose, and check the rules where you live."
              : "Test network: bets use test USDC with no real value."}
          </span>
        </div>
      </footer>
    </div>
  );
}
