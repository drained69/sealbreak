import { createPublicClient, createWalletClient, http, type Address, type Chain } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arcMainnet, arcTestnet, localChain, sealedArenaAbi, usdcAbi } from "@sealed-arena/shared";
import { config } from "./config.ts";

export function chain(): Chain {
  if (config.network === "local") return localChain(config.rpcUrl);
  if (config.network === "arc-mainnet") return arcMainnet(config.rpcUrl, config.explorerUrl, config.mainnetChainId);
  return arcTestnet(config.rpcUrl, config.explorerUrl);
}

export function clients() {
  const c = chain();
  const account = privateKeyToAccount(config.housePrivateKey);
  const publicClient = createPublicClient({ chain: c, transport: http(config.rpcUrl) });
  const walletClient = createWalletClient({ chain: c, account, transport: http(config.rpcUrl) });
  const arena = { address: config.arenaAddress, abi: sealedArenaAbi } as const;
  const usdc = { address: config.usdcAddress, abi: usdcAbi } as const;
  return { chain: c, account, publicClient, walletClient, arena, usdc };
}

export type Clients = ReturnType<typeof clients>;

export async function sendAndWait(cl: Clients, req: Parameters<Clients["walletClient"]["writeContract"]>[0]) {
  const { request } = await cl.publicClient.simulateContract({ ...(req as object), account: cl.account } as never);
  const hash = await cl.walletClient.writeContract(request as never);
  const receipt = await cl.publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`tx ${hash} reverted`);
  return receipt;
}

export const explorerTx = (hash: string) =>
  config.network === "arc" ? `${config.explorerUrl}/tx/${hash}` : hash;

export type { Address };
