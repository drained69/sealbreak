import { createPublicClient, createWalletClient, custom, http, type Address, type EIP1193Provider, type Hash } from "viem";
import { sealedArenaAbi, usdcAbi } from "@sealed-arena/shared";
import { ARENA_ADDRESS, CHAIN, RPC_URL, USDC_ADDRESS } from "../config";

export const publicClient = createPublicClient({ chain: CHAIN, transport: http(RPC_URL), batch: { multicall: false } });
export const arena = { address: ARENA_ADDRESS, abi: sealedArenaAbi } as const;
export const usdc = { address: USDC_ADDRESS, abi: usdcAbi } as const;

declare global {
  interface Window { ethereum?: EIP1193Provider }
}

export const hasInjectedWallet = () => typeof window !== "undefined" && !!window.ethereum;

export async function connectWallet(): Promise<Address> {
  if (!window.ethereum) throw new Error("No browser wallet found. Install MetaMask or Rabby.");
  const [account] = (await window.ethereum.request({ method: "eth_requestAccounts" })) as Address[];
  if (!account) throw new Error("Wallet returned no account");
  await ensureChain();
  return account;
}

export async function ensureChain() {
  const eth = window.ethereum!;
  const hexId = `0x${CHAIN.id.toString(16)}`;
  const current = (await eth.request({ method: "eth_chainId" })) as string;
  if (current?.toLowerCase() === hexId) return;
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
  } catch (err) {
    if ((err as { code?: number }).code !== 4902) throw err;
    await eth.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: hexId,
        chainName: CHAIN.name,
        nativeCurrency: CHAIN.nativeCurrency,
        rpcUrls: CHAIN.rpcUrls.default.http,
        blockExplorerUrls: CHAIN.blockExplorers ? [CHAIN.blockExplorers.default.url] : undefined,
      }],
    });
  }
}

export function walletClient(account: Address) {
  if (!window.ethereum) throw new Error("No browser wallet");
  return createWalletClient({ chain: CHAIN, account, transport: custom(window.ethereum) });
}

/** Simulate first (to surface revert reasons), then send and wait. */
export async function write(account: Address, req: { address: Address; abi: readonly unknown[]; functionName: string; args: readonly unknown[] }): Promise<Hash> {
  await ensureChain();
  const { request } = await publicClient.simulateContract({ ...req, account } as never);
  const hash = await walletClient(account).writeContract(request as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Transaction reverted");
  return hash;
}

/** Turn viem / wallet errors into one readable line. */
export function errorMessage(e: unknown): string {
  const err = e as { shortMessage?: string; message?: string; cause?: { data?: { errorName?: string } }; code?: number };
  if (err?.code === 4001) return "You rejected the request in your wallet.";
  const name = err?.cause?.data?.errorName;
  const friendly: Record<string, string> = {
    BettingClosed: "Betting on this round has closed.",
    BadOutcome: "That outcome doesn't exist for this round.",
    BadParams: "Amount is below the minimum bet.",
    HouseCannotBet: "The house can't bet on its own rounds.",
    NothingToClaim: "Nothing to claim for this wallet.",
    BadStatus: "This round isn't in the right state for that.",
    BadTip: "Tips need 1-140 characters and at least the minimum stake (or this tip can't be withdrawn yet).",
    DrawPending: "The pick block hasn't been mined yet. Try again in a few seconds.",
    DrawExpired: "The pick expired before anyone read it. This round can only be cancelled after its deadline.",
    DrawNotScheduled: "Schedule the pick first.",
    BettingStillOpen: "Betting is still open.",
  };
  if (name && friendly[name]) return friendly[name]!;
  return (err?.shortMessage ?? err?.message ?? String(e)).split("\n")[0]!;
}
