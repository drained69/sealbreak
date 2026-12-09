// Deploys SealedArena (and MockUSDC on the local chain), registers the house,
// and writes deployments/<network>.json + web/.env.local.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { ethers, network } = hre;

const ARC_USDC = "0x3600000000000000000000000000000000000000";
const USDC = (n) => ethers.parseUnits(String(n), 6);

async function main() {
  const isLocal = network.name === "localhost" || network.name === "hardhat";
  const name = isLocal ? "local" : "arc";
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  console.log(`Deploying to ${network.name} as ${deployer.address}`);

  let usdcAddress = process.env.USDC_ADDRESS || ARC_USDC;
  if (isLocal) {
    const usdc = await ethers.deployContract("MockUSDC");
    await usdc.waitForDeployment();
    usdcAddress = await usdc.getAddress();
    for (const s of signers.slice(0, 10)) await (await usdc.mint(s.address, USDC(100_000))).wait();
    console.log(`MockUSDC ${usdcAddress} (minted 100k to the first 10 dev accounts)`);
  }

  const minBet = USDC(process.env.MIN_BET_USDC || "0.1");
  const minBond = USDC(process.env.MIN_BOND_USDC || "1");
  const arena = await ethers.deployContract("SealedArena", [usdcAddress, minBet, minBond]);
  const tx = arena.deploymentTransaction();
  await arena.waitForDeployment();
  const receipt = await tx.wait();
  const arenaAddress = await arena.getAddress();
  console.log(`SealedArena ${arenaAddress} (block ${receipt.blockNumber})`);

  const house = isLocal
    ? signers[1].address
    : process.env.HOUSE_ADDRESS || (process.env.HOUSE_PRIVATE_KEY ? new ethers.Wallet(process.env.HOUSE_PRIVATE_KEY).address : deployer.address);
  await (await arena.setHouse(house, true)).wait();
  const minTip = USDC(process.env.MIN_TIP_USDC || "0.5");
  const coachShareBps = Number(process.env.COACH_SHARE_BPS || 2500);
  await (await arena.setCoaching(minTip, coachShareBps)).wait();
  console.log(`Coaching: min tip ${ethers.formatUnits(minTip, 6)} USDC, winning coaches share ${coachShareBps / 100}% of the house fee`);
  console.log(`House ${house} registered`);

  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const out = { network: name, chainId, arena: arenaAddress, usdc: usdcAddress, deployBlock: receipt.blockNumber, house };
  fs.mkdirSync(path.join(__dirname, "..", "deployments"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "deployments", `${name}.json`), JSON.stringify(out, null, 2) + "\n");

  const rpc = isLocal ? "http://127.0.0.1:8545" : process.env.ARC_RPC_URL || "https://rpc.testnet.arc.network";
  const walrusNetwork = process.env.MORSE_NETWORK === "mainnet" ? "mainnet" : "testnet";
  const blobs = isLocal
    ? `http://localhost:${process.env.BLOB_SERVER_PORT || 8787}/v1/blobs/{id}`
    : `${(process.env.WALRUS_AGGREGATOR_URL || `https://aggregator.walrus-${walrusNetwork}.walrus.space`).replace(/\/$/, "")}/v1/blobs/{id}`;
  const webEnv = [
    `VITE_NETWORK=${name}`,
    `VITE_CHAIN_ID=${chainId}`,
    `VITE_RPC_URL=${rpc}`,
    `VITE_ARENA_ADDRESS=${arenaAddress}`,
    `VITE_USDC_ADDRESS=${usdcAddress}`,
    `VITE_DEPLOY_BLOCK=${receipt.blockNumber}`,
    `VITE_BLOB_URL_TEMPLATE=${blobs}`,
    `VITE_WALRUS_NETWORK=${walrusNetwork}`,
    `VITE_EXPLORER_URL=${isLocal ? "" : process.env.ARC_EXPLORER_URL || "https://testnet.arcscan.app"}`,
    "",
  ].join("\n");
  fs.writeFileSync(path.join(__dirname, "..", "..", "web", `.env.${name === "local" ? "local" : "production.local"}`), webEnv);
  console.log(`Wrote deployments/${name}.json and web env`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
