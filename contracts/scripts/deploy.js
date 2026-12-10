// Deploys Sealbreak (and MockUSDC on the local chain), registers the house,
// and writes deployments/<network>.json + the web env file.
//
//   local        npm run dev:local
//   Arc testnet  npm run deploy:arc
//   Arc mainnet  CONFIRM_MAINNET=1 npm run deploy:arc-mainnet   (real USDC: read docs/MAINNET.md first)
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { ethers, network } = hre;

const ARC_USDC = "0x3600000000000000000000000000000000000000";
const USDC = (n) => ethers.parseUnits(String(n), 6);
const env = (k, d) => (process.env[k] === undefined || process.env[k] === "" ? d : process.env[k]);

const NAMES = { localhost: "local", hardhat: "local", arcTestnet: "arc", arcMainnet: "arc-mainnet" };

async function main() {
  const name = NAMES[network.name];
  if (!name) throw new Error(`Unknown network ${network.name}`);
  const isLocal = name === "local";
  const isMainnet = name === "arc-mainnet";
  const signers = await ethers.getSigners();
  if (!signers.length) throw new Error("No deployer key: set DEPLOYER_PRIVATE_KEY in .env");
  const deployer = signers[0];
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  console.log(`Deploying to ${network.name} (chain ${chainId}) as ${deployer.address}`);

  if (isMainnet) {
    if (env("CONFIRM_MAINNET") !== "1" && env("DRY_RUN") !== "1") throw new Error("Arc mainnet moves real USDC. Read docs/MAINNET.md, then rerun with CONFIRM_MAINNET=1.");
    if (chainId !== network.config.chainId) throw new Error(`RPC reports chain ${chainId}, expected ${network.config.chainId}`);
    if (chainId === 5042002) throw new Error("That RPC is Arc testnet, not mainnet");
  }

  let usdcAddress = env("USDC_ADDRESS", ARC_USDC);
  if (isLocal) {
    const usdc = await ethers.deployContract("MockUSDC");
    await usdc.waitForDeployment();
    usdcAddress = await usdc.getAddress();
    for (const s of signers.slice(0, 10)) await (await usdc.mint(s.address, USDC(100_000))).wait();
    console.log(`MockUSDC ${usdcAddress} (minted 100k to the first 10 dev accounts)`);
  } else {
    // Check we are pointing at real USDC before anyone can send money to the arena.
    const token = await ethers.getContractAt(["function decimals() view returns (uint8)", "function symbol() view returns (string)", "function balanceOf(address) view returns (uint256)"], usdcAddress);
    const [decimals, symbol, bal] = await Promise.all([token.decimals(), token.symbol(), token.balanceOf(deployer.address)]).catch(() => {
      throw new Error(`${usdcAddress} is not an ERC-20 token on this chain. Check USDC_ADDRESS against docs.arc.io.`);
    });
    if (Number(decimals) !== 6 || symbol !== "USDC") throw new Error(`${usdcAddress} is ${symbol} with ${decimals} decimals, expected USDC with 6`);
    console.log(`USDC ${usdcAddress} ok (deployer holds ${ethers.formatUnits(bal, 6)})`);
  }

  const minBet = USDC(env("MIN_BET_USDC", "0.1"));
  const minBond = USDC(env("MIN_BOND_USDC", "1"));

  // Pre-flight: what will this cost, and can the deployer pay for all of it?
  // (On Arc the native gas token is USDC with 18 decimals.)
  if (!isLocal) {
    const factory = await ethers.getContractFactory("Sealbreak");
    const deployGas = await ethers.provider.estimateGas({ ...(await factory.getDeployTransaction(usdcAddress, minBet, minBond)), from: deployer.address });
    const totalGas = deployGas + 200_000n; // + setHouse, setCoaching, setCaps
    const fee = await ethers.provider.getFeeData();
    const price = fee.maxFeePerGas ?? fee.gasPrice;
    const worstCase = totalGas * price;
    const likely = totalGas * (fee.gasPrice ?? price);
    const native = await ethers.provider.getBalance(deployer.address);
    const fmt = (v) => Number(ethers.formatUnits(v, 18)).toFixed(4);
    console.log(`Gas: ~${totalGas} at ${ethers.formatUnits(fee.gasPrice ?? price, "gwei")} gwei → about ${fmt(likely)} USDC (budget up to ${fmt(worstCase)}); deployer has ${fmt(native)}`);
    if (env("DRY_RUN") === "1") { console.log("DRY_RUN=1: nothing was sent."); return; }
    if (native < worstCase) throw new Error(`Not enough USDC for gas: need up to ${fmt(worstCase)}, deployer has ${fmt(native)}. Top up the deployer, then rerun.`);
  }

  const arena = await ethers.deployContract("Sealbreak", [usdcAddress, minBet, minBond]);
  const tx = arena.deploymentTransaction();
  await arena.waitForDeployment();
  const receipt = await tx.wait();
  const arenaAddress = await arena.getAddress();
  console.log(`Sealbreak ${arenaAddress} (block ${receipt.blockNumber})`);

  const house = isLocal
    ? signers[1].address
    : env("HOUSE_ADDRESS") || (env("HOUSE_PRIVATE_KEY") ? new ethers.Wallet(process.env.HOUSE_PRIVATE_KEY).address : deployer.address);
  if (isMainnet && house.toLowerCase() === deployer.address.toLowerCase()) {
    console.warn("! The house is the owner key. Use a separate hot key for the house so the owner (pause/caps) key can stay offline.");
  }
  await (await arena.setHouse(house, true)).wait();
  const minTip = USDC(env("MIN_TIP_USDC", "0.5"));
  const coachShareBps = Number(env("COACH_SHARE_BPS", 2500));
  await (await arena.setCoaching(minTip, coachShareBps)).wait();
  console.log(`House ${house} registered`);
  console.log(`Coaching: min tip ${ethers.formatUnits(minTip, 6)} USDC, winning coaches share ${coachShareBps / 100}% of the house fee`);

  // Safety caps: on by default on mainnet (10 USDC per bet, 5 per tip), off elsewhere unless set.
  const maxBet = USDC(env("MAX_BET_USDC", isMainnet ? "10" : "0"));
  const maxTip = USDC(env("MAX_TIP_USDC", isMainnet ? "5" : "0"));
  if (maxBet > 0n || maxTip > 0n) {
    await (await arena.setCaps(maxBet, maxTip)).wait();
    console.log(`Caps: ${maxBet ? ethers.formatUnits(maxBet, 6) : "no"} USDC max per bet, ${maxTip ? ethers.formatUnits(maxTip, 6) : "no"} max per tip`);
  }

  const out = { network: name, chainId, arena: arenaAddress, usdc: usdcAddress, deployBlock: receipt.blockNumber, house, owner: deployer.address };
  fs.mkdirSync(path.join(__dirname, "..", "deployments"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "deployments", `${name}.json`), JSON.stringify(out, null, 2) + "\n");

  const rpc = isLocal ? "http://127.0.0.1:8545" : network.config.url;
  const explorer = isLocal ? "" : isMainnet ? env("ARC_MAINNET_EXPLORER_URL", "https://explorer.arc.io") : env("ARC_EXPLORER_URL", "https://testnet.arcscan.app");
  const walrusNetwork = env("MORSE_NETWORK") === "mainnet" ? "mainnet" : "testnet";
  if (isMainnet && walrusNetwork !== "mainnet") console.warn("! Arc mainnet with Walrus testnet: set MORSE_NETWORK=mainnet for the full mainnet setup.");
  const blobs = isLocal
    ? `http://localhost:${env("BLOB_SERVER_PORT", 8787)}/v1/blobs/{id}`
    : `${env("WALRUS_AGGREGATOR_URL", `https://aggregator.walrus-${walrusNetwork}.walrus.space`).replace(/\/$/, "")}/v1/blobs/{id}`;
  const webEnv = [
    `VITE_NETWORK=${name}`,
    `VITE_CHAIN_ID=${chainId}`,
    `VITE_RPC_URL=${rpc}`,
    `VITE_ARENA_ADDRESS=${arenaAddress}`,
    `VITE_USDC_ADDRESS=${usdcAddress}`,
    `VITE_DEPLOY_BLOCK=${receipt.blockNumber}`,
    `VITE_BLOB_URL_TEMPLATE=${blobs}`,
    `VITE_WALRUS_NETWORK=${walrusNetwork}`,
    `VITE_EXPLORER_URL=${explorer}`,
    "",
  ].join("\n");
  const webFile = isLocal ? ".env.local" : isMainnet ? ".env.mainnet.local" : ".env.production.local";
  fs.writeFileSync(path.join(__dirname, "..", "..", "web", webFile), webEnv);
  console.log(`Wrote deployments/${name}.json and web/${webFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
