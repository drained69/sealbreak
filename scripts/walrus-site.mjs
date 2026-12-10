#!/usr/bin/env node
// Publish (or update) the mainnet website as a Walrus Site, so the frontend lives on Walrus too.
// Needs the `site-builder` CLI, a Sui wallet with SUI for gas and WAL for storage. Run `npm run build:mainnet` first.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const context = process.env.WALRUS_CONTEXT ?? "mainnet";
const epochs = process.env.SITE_EPOCHS ?? "5";
if (!existsSync("web/dist/index.html")) { console.error("No web/dist yet. Run `npm run build:mainnet` first."); process.exit(1); }
if (spawnSync("site-builder", ["--version"], { stdio: "ignore" }).status !== 0) {
  console.error("site-builder not found. Install it: https://docs.wal.app/docs/walrus-sites/tutorial-install");
  process.exit(1);
}
const args = ["--context", context, "deploy", "web/dist", "--epochs", epochs];
console.log(`$ site-builder ${args.join(" ")}`);
const r = spawnSync("site-builder", args, { stdio: "inherit" });
if (r.status === 0) console.log("\nDone. site-builder saved the site object ID into web/dist/ws-resources.json: copy it to web/public/ws-resources.json so the next publish updates the same site.");
process.exit(r.status ?? 1);
