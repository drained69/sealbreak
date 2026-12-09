// Owner controls for a deployed arena. Examples:
//   ACTION=status                       npm run arena:admin -- --network arcMainnet
//   ACTION=pause                        npm run arena:admin -- --network arcMainnet
//   ACTION=unpause                      npm run arena:admin -- --network arcMainnet
//   ACTION=caps MAX_BET_USDC=25 MAX_TIP_USDC=5  npm run arena:admin -- --network arcMainnet
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const NAMES = { localhost: "local", hardhat: "local", arcTestnet: "arc", arcMainnet: "arc-mainnet" };
const USDC = (n) => ethers.parseUnits(String(n), 6);
const fmt = (v) => (v === 0n ? "none" : `${ethers.formatUnits(v, 6)} USDC`);

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${NAMES[network.name]}.json`);
  const address = process.env.ARENA_ADDRESS || JSON.parse(fs.readFileSync(file, "utf8")).arena;
  const arena = await ethers.getContractAt("SealedArena", address);
  const action = process.env.ACTION || "status";
  if (action === "pause") await (await arena.pause()).wait();
  else if (action === "unpause") await (await arena.unpause()).wait();
  else if (action === "caps") await (await arena.setCaps(USDC(process.env.MAX_BET_USDC || "0"), USDC(process.env.MAX_TIP_USDC || "0"))).wait();
  else if (action !== "status") throw new Error(`ACTION must be status, pause, unpause or caps`);
  const usdc = await ethers.getContractAt(["function balanceOf(address) view returns (uint256)"], await arena.usdc());
  console.log(`Arena ${address} on ${network.name}`);
  console.log(`  paused: ${await arena.paused()}`);
  console.log(`  max bet: ${fmt(await arena.maxBet())}, max tip: ${fmt(await arena.maxTip())}`);
  console.log(`  rounds: ${await arena.roundCount()}, USDC held: ${ethers.formatUnits(await usdc.balanceOf(address), 6)}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
