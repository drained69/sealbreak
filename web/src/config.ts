import { arcTestnet, localChain, ARC_USDC_ADDRESS } from "@sealed-arena/shared";
import type { Address } from "viem";

const e = import.meta.env;

export const NETWORK = (e.VITE_NETWORK ?? "arc") as "local" | "arc";
export const RPC_URL: string = e.VITE_RPC_URL ?? (NETWORK === "local" ? "http://127.0.0.1:8545" : "https://rpc.testnet.arc.network");
export const EXPLORER_URL: string = e.VITE_EXPLORER_URL ?? (NETWORK === "arc" ? "https://testnet.arcscan.app" : "");
export const CHAIN = NETWORK === "local" ? localChain(RPC_URL) : arcTestnet(RPC_URL, EXPLORER_URL);
export const ARENA_ADDRESS = (e.VITE_ARENA_ADDRESS ?? "") as Address;
export const USDC_ADDRESS = (e.VITE_USDC_ADDRESS ?? ARC_USDC_ADDRESS) as Address;
export const BLOB_URL_TEMPLATE: string = e.VITE_BLOB_URL_TEMPLATE ?? "https://aggregator.walrus-testnet.walrus.space/v1/blobs/{id}";
export const WALRUS_NETWORK: string = e.VITE_WALRUS_NETWORK === "mainnet" ? "mainnet" : "testnet";
export const WALRUSCAN_URL = `https://walruscan.com/${WALRUS_NETWORK}/blob/{id}`;
export const FAUCET_URL = "https://faucet.circle.com";

export const blobUrl = (id: string) => BLOB_URL_TEMPLATE.replace("{id}", id);
export const explorerTx = (hash: string) => (EXPLORER_URL ? `${EXPLORER_URL}/tx/${hash}` : undefined);
export const explorerAddress = (a: string) => (EXPLORER_URL ? `${EXPLORER_URL}/address/${a}` : undefined);
