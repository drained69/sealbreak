import { defineChain } from "viem";

/** Arc's USDC ERC-20 interface (6 decimals). Native gas is also USDC (18 decimals). */
export const ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000" as const;

export const arcTestnet = (rpcUrl = "https://rpc.testnet.arc.network", explorer = "https://testnet.arcscan.app") =>
  defineChain({
    id: 5042002,
    name: "Arc Testnet",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    blockExplorers: { default: { name: "Arcscan", url: explorer } },
    testnet: true,
  });

export const localChain = (rpcUrl = "http://127.0.0.1:8545") =>
  defineChain({
    id: 31337,
    name: "Local (Hardhat)",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    testnet: true,
  });

export const USDC_DECIMALS = 6;
