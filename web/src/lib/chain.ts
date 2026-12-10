import { createPublicClient, createWalletClient, custom, http, parseAbi, parseSignature, type Address, type EIP1193Provider, type Hash } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { sealbreakAbi, usdcAbi } from "@sealbreak/shared";
import { ARENA_ADDRESS, CHAIN, RPC_URL, USDC_ADDRESS } from "../config";

// Calls made in the same moment go out as one JSON-RPC batch: on a slow RPC, one round-trip instead of many.
export const publicClient = createPublicClient({ chain: CHAIN, transport: http(RPC_URL, { batch: { batchSize: 50, wait: 10 } }), batch: { multicall: false } });
export const arena = { address: ARENA_ADDRESS, abi: sealbreakAbi } as const;
export const usdc = { address: USDC_ADDRESS, abi: usdcAbi } as const;

declare global {
  interface Window { ethereum?: EIP1193Provider }
}

// Browser wallets: the classic window.ethereum, plus EIP-6963 announcements (Rabby, Phantom,
// Coinbase and others announce themselves this way, and some don't set window.ethereum at all).
const announced: EIP1193Provider[] = [];
if (typeof window !== "undefined") {
  window.addEventListener("eip6963:announceProvider", (e) => {
    const p = (e as CustomEvent<{ provider: EIP1193Provider }>).detail?.provider;
    if (p && !announced.includes(p)) announced.push(p);
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
}
export const getProvider = (): EIP1193Provider | undefined =>
  typeof window === "undefined" ? undefined : window.ethereum ?? announced[0];
export const hasInjectedWallet = () => !!getProvider();

// ───────────── Guest wallet ─────────────
// A key kept in this browser's localStorage, so people can play without installing a wallet.
// Anyone with access to this browser profile can spend it: meant for small amounts.
const GUEST_KEY = "sa:guestKey";
let guestCache: PrivateKeyAccount | undefined;

export function guestAccount(): PrivateKeyAccount | undefined {
  if (guestCache) return guestCache;
  const k = localStorage.getItem(GUEST_KEY) as `0x${string}` | null;
  return k ? (guestCache = privateKeyToAccount(k)) : undefined;
}
export function createGuest(): Address {
  if (!localStorage.getItem(GUEST_KEY)) localStorage.setItem(GUEST_KEY, generatePrivateKey());
  return guestAccount()!.address;
}
/** Replace the guest wallet with a brand-new key: a fresh address with no on-chain history. */
export function createGuestFresh(): Address {
  localStorage.setItem(GUEST_KEY, generatePrivateKey());
  guestCache = undefined;
  return guestAccount()!.address;
}
export const guestPrivateKey = () => localStorage.getItem(GUEST_KEY) ?? undefined;
export function importGuest(key: string): Address {
  const k = (key.trim().startsWith("0x") ? key.trim() : `0x${key.trim()}`) as `0x${string}`;
  const acct = privateKeyToAccount(k); // throws on a bad key
  localStorage.setItem(GUEST_KEY, k);
  guestCache = acct;
  return acct.address;
}
export function forgetGuest() {
  localStorage.removeItem(GUEST_KEY);
  guestCache = undefined;
}
export const isGuest = (a?: Address) => !!a && guestAccount()?.address.toLowerCase() === a.toLowerCase();

export async function connectWallet(): Promise<Address> {
  const eth = getProvider();
  if (!eth) throw new Error("No browser wallet found. Install MetaMask or Rabby.");
  const [account] = (await eth.request({ method: "eth_requestAccounts" })) as Address[];
  if (!account) throw new Error("Wallet returned no account");
  await ensureChain();
  return account;
}

export async function ensureChain() {
  const eth = getProvider();
  if (!eth) throw new Error("No browser wallet found");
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
  const g = guestAccount();
  if (g && g.address.toLowerCase() === account.toLowerCase()) return createWalletClient({ chain: CHAIN, account: g, transport: http(RPC_URL) });
  const eth = getProvider();
  if (!eth) throw new Error("No browser wallet");
  return createWalletClient({ chain: CHAIN, account, transport: custom(eth) });
}

type Call = { address: Address; abi: readonly unknown[]; functionName: string; args: readonly unknown[] };

/** Simulate first (to surface revert reasons), then send and wait. */
export async function write(account: Address, req: Call): Promise<Hash> {
  const guest = isGuest(account);
  if (!guest) await ensureChain();
  const { request } = await publicClient.simulateContract({ ...req, account: guest ? guestAccount()! : account } as never);
  const hash = await walletClient(account).writeContract(request as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Transaction reverted");
  return hash;
}

// ───────────── One-tap payments (EIP-2612 permit) ─────────────
const permitAbi = parseAbi([
  "function name() view returns (string)",
  "function version() view returns (string)",
  "function nonces(address) view returns (uint256)",
]);
let tokenDomain: Promise<{ name: string; version: string }> | undefined;
const getTokenDomain = () =>
  (tokenDomain ??= Promise.all([
    publicClient.readContract({ address: USDC_ADDRESS, abi: permitAbi, functionName: "name" }),
    // Circle's USDC uses version "2"; fall back to that if the token has no version().
    publicClient.readContract({ address: USDC_ADDRESS, abi: permitAbi, functionName: "version" }).catch(() => "2"),
  ]).then(([name, version]) => ({ name, version })));

async function signPermit(account: Address, value: bigint) {
  const [{ name, version }, nonce] = await Promise.all([
    getTokenDomain(),
    publicClient.readContract({ address: USDC_ADDRESS, abi: permitAbi, functionName: "nonces", args: [account] }),
  ]);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
  const typed = {
    domain: { name, version, chainId: CHAIN.id, verifyingContract: USDC_ADDRESS },
    types: { Permit: [
      { name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" },
      { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" },
    ] },
    primaryType: "Permit" as const,
    message: { owner: account, spender: ARENA_ADDRESS, value, nonce, deadline },
  };
  const g = isGuest(account) ? guestAccount()! : undefined;
  const sig = g ? await g.signTypedData(typed) : await walletClient(account).signTypedData({ account, ...typed });
  const { v, r, s } = parseSignature(sig);
  return [deadline, Number(v ?? 27n), r, s] as const;
}

/**
 * Pay `amount` USDC into the arena and call `fn` in one transaction when possible:
 * enough allowance → plain call; otherwise a signed permit + `${fn}WithPermit`;
 * if the token or wallet can't do that, approve once and call.
 */
export async function payAndCall(account: Address, amount: bigint, fn: "bet" | "coach", args: readonly unknown[], allowance?: bigint): Promise<Hash> {
  if (allowance !== undefined && allowance >= amount) return write(account, { ...arena, functionName: fn, args });
  try {
    const permit = await signPermit(account, amount);
    return await write(account, { ...arena, functionName: `${fn}WithPermit`, args: [...args, ...permit] });
  } catch (e) {
    if ((e as { code?: number }).code === 4001) throw e; // the user said no
    // A Sealbreak rule said no (betting closed, paused, over the cap...): approving wouldn't help.
    if ((e as { cause?: { data?: { errorName?: string } } }).cause?.data?.errorName) throw e;
    console.info("Permit path unavailable, falling back to approve + call:", (e as Error).message?.split("\n")[0]);
  }
  await write(account, { ...usdc, functionName: "approve", args: [arena.address, amount] });
  return write(account, { ...arena, functionName: fn, args });
}

/** Turn viem / wallet errors into one readable line. */
export function errorMessage(e: unknown): string {
  const err = e as { shortMessage?: string; message?: string; cause?: { data?: { errorName?: string } }; code?: number };
  if (err?.code === 4001) return "You rejected the request in your wallet.";
  const name = err?.cause?.data?.errorName;
  const friendly: Record<string, string> = {
    BettingClosed: "Betting on this round has closed.",
    BadOutcome: "That outcome doesn't exist for this round.",
    BadParams: "Amount is below the minimum or above the per-bet limit.",
    EnforcedPause: "The arena is paused for new bets and tips. Claims and refunds still work.",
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
  const msg = err?.shortMessage ?? err?.message ?? "";
  if (/insufficient funds|exceeds balance/i.test(msg)) return "Not enough USDC in this wallet (USDC also pays the network fee).";
  return (err?.shortMessage ?? err?.message ?? String(e)).split("\n")[0]!;
}
