// Owner controls for a deployed arena. Examples:
//   ACTION=status                       npm run arena:admin -- --network arcMainnet
//   ACTION=pause                        npm run arena:admin -- --network arcMainnet
//   ACTION=unpause                      npm run arena:admin -- --network arcMainnet
//   ACTION=caps MAX_BET_USDC=25 MAX_TIP_USDC=5  npm run arena:admin -- --network arcMainnet
//   ACTION=limits MIN_BET_USDC=0.1 MIN_BOND_USDC=0.1  npm run arena:admin -- --network arcMainnet
//   ACTION=house HOUSE_ADDRESS=0x... ALLOW=1    npm run arena:admin -- --network arcMainnet   (ALLOW=0 removes)
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const NAMES = { localhost: "local", hardhat: "local", arcTestnet: "arc", arcMainnet: "arc-mainnet" };
const USDC = (n) => ethers.parseUnits(String(n), 6);
const fmt = (v) => (v === 0n ? "none" : `${ethers.formatUnits(v, 6)} USDC`);

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${NAMES[network.name]}.json`);
  const address = process.env.ARENA_ADDRESS || JSON.parse(fs.readFileSync(file, "utf8")).arena;
  const arena = await ethers.getContractAt("Sealbreak", address);
  const action = process.env.ACTION || "status";
  if (action === "pause") await (await arena.pause()).wait();
  else if (action === "unpause") await (await arena.unpause()).wait();
  else if (action === "caps") await (await arena.setCaps(USDC(process.env.MAX_BET_USDC || "0"), USDC(process.env.MAX_TIP_USDC || "0"))).wait();
  else if (action === "limits") await (await arena.setLimits(USDC(process.env.MIN_BET_USDC || "0.1"), USDC(process.env.MIN_BOND_USDC || "0.1"))).wait();
  else if (action === "house") {
    if (!process.env.HOUSE_ADDRESS) throw new Error("Set HOUSE_ADDRESS");
    await (await arena.setHouse(process.env.HOUSE_ADDRESS, process.env.ALLOW !== "0")).wait();
  } else if (action !== "status") throw new Error(`ACTION must be status, pause, unpause, caps, limits or house`);
  const usdc = await ethers.getContractAt(["function balanceOf(address) view returns (uint256)"], await arena.usdc());
  console.log(`Arena ${address} on ${network.name}`);
  console.log(`  paused: ${await arena.paused()}`);
  console.log(`  min bet: ${fmt(await arena.minBet())}, min bond: ${fmt(await arena.minBond())}, min tip: ${fmt(await arena.minTip())}`);
  console.log(`  max bet: ${fmt(await arena.maxBet())}, max tip: ${fmt(await arena.maxTip())}`);
  if (process.env.HOUSE_ADDRESS) console.log(`  ${process.env.HOUSE_ADDRESS} is house: ${await arena.isHouse(process.env.HOUSE_ADDRESS)}`);
  console.log(`  rounds: ${await arena.roundCount()}, USDC held: ${ethers.formatUnits(await usdc.balanceOf(address), 6)}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
