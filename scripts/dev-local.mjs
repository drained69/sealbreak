#!/usr/bin/env node
// One command for the full local stack: chain, contracts, Walrus stand-in, house daemon, web app.
import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const procs = [];
const colors = { chain: 90, house: 33, blobs: 36, web: 35 };

function run(name, cmd, args, cwd, env = {}, filter = () => true) {
  const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env, FORCE_COLOR: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  const tag = `\x1b[${colors[name] ?? 37}m${name.padEnd(5)}\x1b[0m │ `;
  const out = (d) => d.toString().split("\n").filter(Boolean).filter(filter).forEach((l) => console.log(tag + l));
  p.stdout.on("data", out);
  p.stderr.on("data", out);
  p.on("exit", (code) => { if (!shuttingDown) { console.log(`${tag}exited (${code}); stopping everything`); shutdown(1); } });
  procs.push(p);
  return p;
}

let shuttingDown = false;
function shutdown(code = 0) {
  shuttingDown = true;
  for (const p of procs) p.kill("SIGINT");
  setTimeout(() => process.exit(code), 500);
}
process.on("SIGINT", () => shutdown(0));

async function waitForRpc(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' });
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`chain at ${url} did not come up`);
}

// A fresh Hardhat chain reuses the same contract addresses, so stale local state would confuse the house.
for (const f of ["runner/.house/local-rounds.json", "runner/.house/local-journals.json"]) rmSync(path.join(root, f), { force: true });

// Hardhat logs every RPC call; keep only startup and errors.
run("chain", "npx", ["hardhat", "node"], path.join(root, "contracts"), {}, (l) => /Started HTTP|Error|error/.test(l));
await waitForRpc("http://127.0.0.1:8545");
const deploy = spawnSync("npx", ["hardhat", "run", "scripts/deploy.js", "--network", "localhost"], { cwd: path.join(root, "contracts"), stdio: "inherit" });
if (deploy.status !== 0) { console.error("deploy failed"); shutdown(1); }

const env = { NETWORK: "local", STORAGE: "local" };
run("blobs", "npx", ["tsx", "src/cli/blob-server.ts"], path.join(root, "runner"), env);
run("house", "npx", ["tsx", "src/cli/house.ts", "--open", process.env.HOUSE_OPEN_ROUNDS ?? "3", "--minutes", process.env.BETTING_MINUTES ?? "3"], path.join(root, "runner"), env);
run("web", "npx", ["vite", "--port", "5173", "--strictPort"], path.join(root, "web"));

console.log(`
  🏟️  Sealed Arena (local) is starting…
     web        http://localhost:5173
     chain      http://127.0.0.1:8545  (chain id 31337)
     blobs      http://localhost:8787/v1/blobs/<id>

  Wallet: add network "Localhost 8545" (chain id 31337) and import a Hardhat dev key, e.g. account #3:
     0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
  Then use "+1000 test USDC" in the header. Never use these keys anywhere real.
`);
