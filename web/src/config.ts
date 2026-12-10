import { arcMainnet, arcTestnet, localChain, ARC_USDC_ADDRESS } from "@sealbreak/shared";
import type { Address } from "viem";

const e = import.meta.env;

export const NETWORK = (e.VITE_NETWORK ?? "arc") as "local" | "arc" | "arc-mainnet";
export const IS_MAINNET = NETWORK === "arc-mainnet";
/** True on any real Arc network (testnet or mainnet), false on the local dev chain. */
export const IS_ARC = NETWORK !== "local";
const DEFAULT_RPC = { local: "http://127.0.0.1:8545", arc: "https://rpc.testnet.arc.network", "arc-mainnet": "https://rpc.mainnet.arc.io" };
const DEFAULT_EXPLORER = { local: "", arc: "https://testnet.arcscan.app", "arc-mainnet": "https://explorer.arc.io" };
/** Read a user override saved on the Privacy page (kept in this browser only). */
const saved = (k: string) => { try { return localStorage.getItem(`sealbreak.${k}`) || undefined; } catch { return undefined; } };
export const DEFAULT_RPC_URL: string = e.VITE_RPC_URL ?? DEFAULT_RPC[NETWORK];
export const RPC_URL: string = saved("rpc") ?? DEFAULT_RPC_URL;
export const EXPLORER_URL: string = e.VITE_EXPLORER_URL ?? DEFAULT_EXPLORER[NETWORK];
export const CHAIN =
  NETWORK === "local" ? localChain(RPC_URL)
  : IS_MAINNET ? arcMainnet(RPC_URL, EXPLORER_URL, Number(e.VITE_CHAIN_ID ?? 5042))
  : arcTestnet(RPC_URL, EXPLORER_URL);
/** "Arc testnet USDC" or "USDC on Arc", for copy. */
export const USDC_LABEL = IS_MAINNET ? "USDC on Arc" : "Arc testnet USDC";
export const ARENA_ADDRESS = (e.VITE_ARENA_ADDRESS ?? "") as Address;
export const USDC_ADDRESS = (e.VITE_USDC_ADDRESS ?? ARC_USDC_ADDRESS) as Address;
export const DEFAULT_BLOB_URL_TEMPLATE: string = e.VITE_BLOB_URL_TEMPLATE ?? "https://aggregator.walrus-testnet.walrus.space/v1/blobs/{id}";
/** Any Walrus aggregator works: every blob is re-verified against its ID in the browser. */
export const BLOB_URL_TEMPLATE: string = saved("aggregator") ?? DEFAULT_BLOB_URL_TEMPLATE;
export const WALRUS_NETWORK: string = e.VITE_WALRUS_NETWORK === "mainnet" ? "mainnet" : "testnet";
export const WALRUSCAN_URL = `https://walruscan.com/${WALRUS_NETWORK}/blob/{id}`;
export const FAUCET_URL = "https://faucet.circle.com";

export const blobUrl = (id: string) => BLOB_URL_TEMPLATE.replace("{id}", id);
export const explorerTx = (hash: string) => (EXPLORER_URL ? `${EXPLORER_URL}/tx/${hash}` : undefined);
export const explorerAddress = (a: string) => (EXPLORER_URL ? `${EXPLORER_URL}/address/${a}` : undefined);
