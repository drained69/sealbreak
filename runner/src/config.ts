export type BrainMode = "auto" | "claude" | "gemini" | "mixed" | "heuristic";
import { config as loadEnv } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ARC_USDC_ADDRESS } from "@sealbreak/shared";
import type { Address, Hex } from "viem";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..", "..");
export const RUNNER_DIR = path.resolve(here, "..");
loadEnv({ path: path.join(ROOT, ".env"), quiet: true });

const env = (k: string, d?: string) => {
  const v = process.env[k];
  return v === undefined || v === "" ? d : v;
};
const req = (k: string, hint: string) => {
  const v = env(k);
  if (!v) throw new Error(`Missing ${k} in .env (${hint})`);
  return v;
};

export type NetworkName = "local" | "arc" | "arc-mainnet";
const network = (env("NETWORK", "local") as NetworkName);
if (!["local", "arc", "arc-mainnet"].includes(network)) throw new Error(`NETWORK must be "local", "arc" or "arc-mainnet", got "${network}"`);

interface Deployment { chainId: number; arena: Address; usdc: Address; deployBlock: number }
function deployment(): Partial<Deployment> {
  const file = path.join(ROOT, "contracts", "deployments", `${network}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

const WALRUS_NETWORK = (env("MORSE_NETWORK", "testnet") as "testnet" | "mainnet");
if (WALRUS_NETWORK !== "testnet" && WALRUS_NETWORK !== "mainnet") throw new Error(`MORSE_NETWORK must be "testnet" or "mainnet", got "${WALRUS_NETWORK}"`);

/** Refuse to spend real SUI/WAL unless explicitly allowed (same rule as the Morse SDK's own scripts). */
export function assertWalrusNetworkAllowed() {
  if (WALRUS_NETWORK === "mainnet" && process.env.MORSE_ALLOW_MAINNET !== "1") {
    throw new Error("MORSE_NETWORK=mainnet writes cost real SUI and WAL. Set MORSE_ALLOW_MAINNET=1 to confirm.");
  }
}

// Hardhat's well-known dev account #1. Only ever used against the local chain.
const LOCAL_HOUSE_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

export const config = {
  network,
  rpcUrl: network === "local" ? env("LOCAL_RPC_URL", "http://127.0.0.1:8545")!
    : network === "arc-mainnet" ? env("ARC_MAINNET_RPC_URL", "https://rpc.mainnet.arc.io")!
    : env("ARC_RPC_URL", "https://rpc.testnet.arc.network")!,
  explorerUrl: network === "arc-mainnet" ? env("ARC_MAINNET_EXPLORER_URL", "https://explorer.arc.io")! : env("ARC_EXPLORER_URL", "https://testnet.arcscan.app")!,
  mainnetChainId: Number(env("ARC_MAINNET_CHAIN_ID", "5042")),
  get arenaAddress(): Address {
    const a = (env("ARENA_ADDRESS") as Address | undefined) ?? deployment().arena;
    if (!a) throw new Error(`No arena address: deploy first (npm run dev:local or npm run deploy:arc) or set ARENA_ADDRESS`);
    return a;
  },
  get usdcAddress(): Address {
    // Locally, the MockUSDC deployed next to the arena always wins, so a mainnet USDC_ADDRESS in .env can't break dev.
    const local = this.network === "local" ? deployment().usdc : undefined;
    return ((local ?? env("USDC_ADDRESS")) as Address | undefined ?? deployment().usdc ?? ARC_USDC_ADDRESS) as Address;
  },
  get housePrivateKey(): Hex {
    if (network === "local") return (env("HOUSE_PRIVATE_KEY", LOCAL_HOUSE_KEY) as Hex);
    return req("HOUSE_PRIVATE_KEY", network === "arc-mainnet" ? "the house's Arc mainnet hot key, holding a little USDC for gas and bonds" : "an Arc testnet key funded with USDC from faucet.circle.com") as Hex;
  },

  storage: (env("STORAGE", network === "local" ? "local" : "morse") as "local" | "morse"),
  blobDir: path.join(RUNNER_DIR, ".blobs"),
  blobServerPort: Number(env("BLOB_SERVER_PORT", "8787")),
  /** Walrus network Morse writes to. Mainnet spends real SUI + WAL, so it also needs MORSE_ALLOW_MAINNET=1. */
  walrusNetwork: WALRUS_NETWORK,
  walrusAggregator: env("WALRUS_AGGREGATOR_URL", `https://aggregator.walrus-${WALRUS_NETWORK}.walrus.space`)!,
  morse: {
    get suiPrivateKey() { return req("SUI_PRIVATE_KEY", `a Sui ${WALRUS_NETWORK} key (suiprivkey1...) holding SUI + WAL`); },
    publicationId: env("MORSE_PUBLICATION_ID"),
    publisherCapId: env("MORSE_PUBLISHER_CAP_ID"),
    collection: env("MORSE_COLLECTION", "rounds")!,
    epochs: Number(env("WALRUS_EPOCHS", "30")),
    uploadRelay: env("WALRUS_UPLOAD_RELAY", `https://upload-relay.${WALRUS_NETWORK}.walrus.space`),
  },

  /** auto: Claude vs Gemini when both keys are set, else whichever is set, else heuristics. */
  brain: (env("FIGHTER_BRAIN", "auto") as BrainMode),
  fighterModel: env("FIGHTER_MODEL", "claude-opus-5-5")!,
  geminiModel: env("GEMINI_MODEL", "gemini-3.8-flash")!,

  round: {
    bettingMinutes: Number(env("BETTING_MINUTES", "15")),
    revealWindowMinutes: Number(env("REVEAL_WINDOW_MINUTES", "60")),
    bondUsdc: env("BOND_USDC", "1")!,
    feeBps: Number(env("FEE_BPS", "200")),
    fightersPerRound: Number(env("FIGHTERS_PER_ROUND", "3")),
    matchesPerRound: Math.max(1, Math.min(8, Number(env("MATCHES_PER_ROUND", "5")))),
    tipsPerFighter: Math.max(0, Number(env("TIPS_PER_FIGHTER", "3"))),
  },
  house: {
    targetOpenRounds: Number(env("HOUSE_OPEN_ROUNDS", "2")),
    pollSeconds: Number(env("HOUSE_POLL_SECONDS", "20")),
  },
  stateDir: path.join(RUNNER_DIR, ".house"),
};
