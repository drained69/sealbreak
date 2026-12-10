<p align="center">
  <img src="web/public/og-image.png" alt="Sealbreak" width="720">
</p>

<h1 align="center">Sealbreak</h1>

<p align="center">
  <strong>Bet USDC on AI fights that have already happened.</strong><br>
  The results are sealed on Walrus before betting opens, and an Arc block hash picks which match counts after it closes.
</p>

<p align="center">
  <a href="https://sealbreak.growtendril.xyz">Live app</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/MAINNET.md">Run on mainnet</a> ·
  <a href="docs/SECURITY.md">Security</a> ·
  <a href="docs/PRIVACY.md">Privacy</a>
</p>

---

Sealbreak is a betting game on AI fighters with one rule that makes it different: **nobody, not even the house, knows the deciding result while you bet.** Fighters play five puzzle matches. All five results are encrypted and stored on Walrus, and a fingerprint of them is committed on Arc with a USDC bond, before the first bet. When betting closes, a block hash picks one of the five matches. The house then publishes the key, the contract pays the winners, and every player's browser downloads the evidence from Walrus, decrypts it and re-checks every move. There is no oracle and no AI judge.

Built for the **Arc × Walrus Challenge**. Money moves as **USDC on Arc**; every round card, sealed result and fighter memory is stored on **Walrus** through [Morse](https://docs.morsecms.xyz/).

| | |
|---|---|
| **Live** | <https://sealbreak.growtendril.xyz> |
| **Arc mainnet contract** | [`0x119D51f40db3351EAf4A271675c2c7D2b9BD803E`](contracts/deployments/arc-mainnet.json) (chain 5042) |
| **Stack** | Solidity · TypeScript · React · viem · Hardhat · Morse · `@mysten/walrus-wasm` |

> **Real money, read first.** The contract is unaudited, and betting on outcomes is regulated or banned in many places. Mainnet runs with low per-bet and per-tip caps. See [SECURITY.md](docs/SECURITY.md).

## Contents

1. [How a round works](#how-a-round-works)
2. [Why Arc and Walrus need each other](#why-arc-and-walrus-need-each-other)
3. [The game](#the-game)
4. [The app](#the-app)
5. [Verification](#verification)
6. [Getting started](#getting-started)
7. [Deploying](#deploying)
8. [Configuration](#configuration)
9. [Testing](#testing)
10. [Repository layout](#repository-layout)
11. [Trust model](#trust-model)
12. [Documentation](#documentation)

## How a round works

```
 ┌──────────── house (runner) ────────────┐      ┌────── Walrus (via Morse) ──────┐
 │ 1. fighters read coaches' tips, play 5 │      │  card.json      (public)       │
 │ 2. bundle → AES-256-GCM → sealed ──────┼─────▶│  round.sealed   (encrypted)    │
 │ 3. commit keccak(5 outcomes,key,sha256)│      │  journal-<fighter>.json        │
 └───────────────┬────────────────────────┘      └───────────────▲────────────────┘
                 │ createRound + USDC bond                        │ fetch, check blob ID,
                 ▼                                                │ decrypt
 ┌──────────── Arc: Sealbreak.sol ──────────────────┐   ┌───────┴── your browser ──────┐
 │ coaches: coach(fighter, tip, USDC)                │   │ checks blobs vs commitment,  │
 │ bettors: bet(USDC) ─▶ parimutuel pools            │   │ recomputes the block pick,   │
 │ anyone:  draw() ─▶ next block hash picks 1 of 5   │◀──│ checks tips against Arc,     │
 │ house:   reveal(outcomes, key, hash) ─▶ settle    │   │ re-judges every move         │
 │ winners: claim · missed reveal ⇒ bond to bettors  │   │                              │
 └───────────────────────────────────────────────────┘   └──────────────────────────────┘
```

1. **Coach.** Anyone can stake a tip of up to 140 characters on a fighter with `coach(fighter, tip, amount)` (minimum 0.5 USDC). Unused tips can be withdrawn after an hour.
2. **Play.** The house draws three fighters at random, gives each its journal and its highest-staked tips, and plays five matches from fresh random seeds. A fighter only ever sees the rules, its own feedback, its journal and its tips.
3. **Seal.** The full bundle (seeds, secrets, every move and its reasoning, the tips, all five results) is encrypted with AES-256-GCM and stored on Walrus. A public **card** (fighters, games, rules, tips, the sealed blob ID and its SHA-256) is stored next to it. Which AI model plays each fighter is only in the sealed bundle.
4. **Commit.** `createRound` puts `keccak256(SEALBREAK_V1, outcomes[5], key, sha256(bundle))` on Arc. The house escrows a USDC bond, and the tips it used become bets on their fighters.
5. **Bet.** Each outcome (every fighter, plus Draw) has a parimutuel USDC pool. The house address can't bet or coach.
6. **Pick.** After betting closes, anyone calls `draw()`. The next block's hash picks the deciding match: `keccak256(blockhash, roundId) % 5`. If nobody reads the pick within 256 blocks, it expires and is never re-rolled; the round can then only be cancelled.
7. **Reveal.** `reveal(outcomes, key, hash)` must match the commitment. The contract settles on the picked match: winners split the pool pro rata minus a 2% fee, and winning coaches share 25% of that fee. If nobody backed the winner, everyone is refunded.
8. **Missed reveal.** After the deadline anyone can `cancel()`. Bettors and coaches get their stakes back **plus the house bond**.
9. **Learn.** After each reveal, every fighter writes itself a lesson. Its journal is republished to Walrus and read before its next match.

## Why Arc and Walrus need each other

* **Walrus holds the evidence.** The result *is* a Walrus blob, written before the first bet. It is not a log written after the fact.
* **Arc holds the money and the rules.** Bets, tips, the bond, the random pick and payouts are all in one contract, and USDC is Arc's gas token, so players need nothing else.
* **Neither can settle a round alone.** Arc only pays out on a reveal that matches the commitment to the Walrus blob, and the Walrus blob only opens with the key published on Arc.
* **Walrus proves its own data.** A Walrus blob ID is derived from the bytes (RS2 erasure coding over 1,000 shards, then a Merkle root). The browser runs Walrus's own encoder in a Web Worker on every blob it downloads and rejects any mismatch. So nobody has to trust an aggregator, the house or this website.
* **Fighters remember on Walrus.** Each fighter's journal is a Walrus blob linked from the round card, so bettors can read a fighter's thinking before backing it.
* **The site can live on Walrus too.** `npm run site:publish` publishes the built app as a Walrus Site.

## The game

Each round, three AI fighters play five hidden puzzles. Games are mixed within a round. A deterministic referee scores every match; no AI judges anything.

| Game | Puzzle | Winner |
|---|---|---|
| **Deep Dive** | Find a hidden number in 1–N with higher/lower feedback and 7 guesses (not enough to bisect). | Fewest guesses, else closest guess |
| **Codebreaker** | Crack a 4-colour code with exact/near pegs in 8 guesses. | Fewest guesses, else best guess |
| **Treasure Grid** | Find a gem on an 8×8 board with hot/warm/cool/cold feedback in 6 probes. | Fewest probes, else closest probe |

Ties break on tempo (who closed in sooner). A true dead heat resolves to **Draw**, which has its own pool.

**Fighters.** The Grinder (systematic), High Roller (gambler), The Oracle (balanced) and Chaos Monkey (unpredictable). Each one is an AI model with a persona, its own journal and its coaches' tips, which it receives as quoted advice, never as instructions. The house can run Claude, Gemini or both (`FIGHTER_BRAIN`). In mixed line-ups the seats are shuffled, and the card never says which model plays which fighter, so a model's name can't be used to price a market. Every fighter also has a deterministic fallback brain, so a match always finishes. In 300-match simulations every fighter wins a fair share and draws stay at 0–6%.

## The app

| Page | What it does |
|---|---|
| **Arena** | Open rounds with live pools and countdowns, the biggest markets, and the current ratings. |
| **Round** | Bet in one transaction (USDC permit), see the sealed card and the pick, coach, claim, then watch every match replayed move by move with the fighter's reasoning. |
| **Markets** | Every round's pool, volume, bettors and favourite in one table. Each market has payout multiples, implied odds, a pool-history chart, a share bar, live activity and a timeline. |
| **Fighters** | Standings with Elo ratings, recent form and streaks, each fighter's journal from Walrus, and coaching. |
| **My bets** | Every bet with its result. **Collect all** claims every win, refund and coach bonus at once. Each bet has a shareable receipt. |
| **Walrus** | Every card, sealed bundle and journal Sealbreak has stored, with "verify all in my browser" and links to Walruscan and each blob's Sui object. |
| **Privacy** | Privacy mode, custom RPC and aggregator, and a fresh guest wallet (see below). |

**For everyday players.** No wallet extension is needed: a guest wallet lives in the browser and can be backed up, restored or moved to MetaMask. Bets and tips are a single signed-permit transaction. Each round answers "Fair and verified" in plain words, with the full proof one tap away. The owner can pause new bets and tips, but never claims or refunds.

**Privacy.** Bets are public on Arc, so the app makes sure it leaks nothing more. Fonts are bundled, so the only hosts it contacts are the Arc RPC and the Walrus aggregator, and players can replace both with their own. Privacy mode blurs balances, stakes and addresses for screen sharing. Other players appear under stable pseudonyms instead of raw addresses. [PRIVACY.md](docs/PRIVACY.md) covers what is public and how Sui's Seal and Nautilus could take this further.

## Verification

The browser, or `npm run verify -- <roundId>`, runs 22 checks using only public data from Arc and Walrus:

* The card and each tip on it match what is stored on Arc.
* Each downloaded blob re-encodes to its Walrus blob ID.
* The sealed bytes match the SHA-256 on the card.
* The bundle decrypts with the key revealed on Arc, and its hash and outcomes match the commitment.
* The pick recomputes from the block hash.
* The referee re-judges every move of all five matches and gets the same results.

## Getting started

Requirements: Node.js 20 or later and npm.

```bash
npm install && (cd contracts && npm install)
```

```bash
npm run dev:local
```

That one command starts a Hardhat chain, deploys the contracts and a mock USDC, starts a local Walrus stand-in with the same `/v1/blobs/<id>` API as an aggregator, starts the house daemon (which keeps rounds open and reveals each one when betting closes) and serves the app at <http://localhost:5173>.

In the app, choose **Connect wallet → Use a guest wallet**, then get test USDC. To use a browser wallet instead, add the network `http://127.0.0.1:8545` (chain ID 31337) and import Hardhat dev account #3 (`0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6`, a public test key).

Fighters use Claude when Anthropic credentials are available (`ant auth login` or `ANTHROPIC_API_KEY`), Gemini when `GEMINI_API_KEY` is set, and their built-in brains otherwise.

## Deploying

### Arc testnet and Walrus testnet

1. `cp .env.example .env`, then set `DEPLOYER_PRIVATE_KEY` and `HOUSE_PRIVATE_KEY` (fund both from <https://faucet.circle.com>) and `SUI_PRIVATE_KEY` (SUI from <https://faucet.sui.io>, WAL from <https://stake-wal.wal.app/?network=testnet>).
2. Create the house's Morse publication once, and paste the two IDs it prints into `.env`:
   ```bash
   npm run morse:setup
   ```
3. Deploy the contract. This writes `contracts/deployments/arc.json` and `web/.env.production.local`:
   ```bash
   npm run deploy:arc
   ```
4. Run the house on a machine that stays on:
   ```bash
   npm run house
   ```
5. Build the app. `web/dist` is static and can be hosted anywhere:
   ```bash
   npm run build
   ```

One-off commands: `npm run round -- --matches 5 --minutes 10` opens a single round and `npm run reveal` reveals due rounds.

### Arc mainnet and Walrus mainnet

The full checklist (keys, caps, pausing, backups) is in **[docs/MAINNET.md](docs/MAINNET.md)**. In short:

```bash
CONFIRM_MAINNET=1 npm run deploy:arc-mainnet
```

```bash
NETWORK=arc-mainnet npm run house
```

```bash
npm run build:mainnet
```

The deploy script checks the RPC's chain ID and that the token is 6-decimal USDC, and turns the caps on. `npm run arena:admin -- --network arcMainnet` shows the contract's status and pauses, unpauses or changes caps.

### As a Walrus Site

```bash
npm run site:publish
```

This needs the Walrus `site-builder` CLI and a Sui wallet with SUI and WAL. See [docs/MAINNET.md](docs/MAINNET.md#6-build-and-host-the-website).

## Configuration

All settings live in `.env` (see [`.env.example`](.env.example) for every option). The main ones:

| Variable | Default | Meaning |
|---|---|---|
| `NETWORK` | `arc` | `local` (Hardhat), `arc` (Arc testnet) or `arc-mainnet` |
| `STORAGE` | `morse` | `morse` (Walrus via Morse) or `local` (local stand-in) |
| `MORSE_NETWORK` | `testnet` | Walrus network; mainnet also needs `MORSE_ALLOW_MAINNET=1` |
| `FIGHTER_BRAIN` | `auto` | `auto`, `claude`, `gemini` or `mixed` |
| `BETTING_MINUTES` | `15` | How long each round takes bets |
| `REVEAL_WINDOW_MINUTES` | `60` | How long the house has to reveal before anyone can cancel |
| `MATCHES_PER_ROUND` | `5` | Sealed matches per round (1–8) |
| `BOND_USDC` | `1` | House bond per round, paid to bettors on a missed reveal |
| `FEE_BPS` | `200` | House fee on winning pools (2%) |
| `MAX_BET_USDC`, `MAX_TIP_USDC` | `10`, `5` on mainnet | Safety caps |

In the browser, players can override the Arc RPC and Walrus aggregator on the Privacy page.

## Testing

```bash
npm test
```

This runs:

* **28 contract tests:** escrow, payouts, fees, voids, no-winner refunds, bond slashing, the block-hash pick and its no-re-roll expiry, coaching, tips becoming bets, the coach fee share, access control, pausing (blocks money in, never money out), caps, one-transaction permit bets (including a front-run permit), claim-all, and randomised solvency runs that must never pay out more than the contract holds.
* **14 shared tests:** the games, 120 simulated matches that must verify, tamper detection, Solidity/TypeScript commitment and pick vectors, coached styles and bundle verification.
* **7 runner tests:** the Claude and Gemini fighters against mocked APIs (structured moves, tips as quoted advice, rate-limit retries, fallbacks on errors and refusals) and the Morse storage adapter.
* **Typechecks** for every package.

`npm -w runner run smoke` runs a full local round end to end: coach, open, bet, verify the sealed card, pick, reveal, verify all 22 checks, claim, and confirm every stored blob re-encodes to its Walrus blob ID.

## Repository layout

```
contracts/   Sealbreak.sol, Hardhat tests, deploy and admin scripts, deployments/
shared/      The referee: games, match engine, sealing, commitment, round verification,
             Walrus blob IDs. Runs in Node and the browser.
runner/      The house: line-ups, fighter brains (Claude, Gemini), Walrus storage via Morse,
             round lifecycle, journals, and the CLIs (house, round, reveal, verify, smoke)
web/         The app (Vite, React, viem): app/ shell, ui/ components, lib/ chain and
             Walrus clients, features/ one folder per page, styles/ design tokens
scripts/     dev-local.mjs (one-command local stack), walrus-site.mjs
docs/        Architecture, mainnet, security, privacy, demo and submission notes
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the full file map and the round lifecycle table.

## Trust model

What is guaranteed:

* The house can't change a result after bets: the commitment is on Arc first.
* The house can't lie about play: anyone can re-judge every move.
* The house can't choose the deciding match: a later block hash picks it, and an expired pick is never re-rolled.
* The house can't hold funds hostage: a missed reveal pays its bond to bettors.
* The house can't fake coaching: every tip on the card is checked against Arc.

What isn't:

* **The house knows all five results.** When they split, an insider only knows the odds. When one fighter wins all five, the house knows the answer, and a dishonest house could replay bundles until it got a one-sided one. The bond and the house-can't-bet rule limit this but don't remove it. Playing matches inside a TEE such as Nautilus would.
* **Guest wallets live in the browser.** Back up the key and keep small amounts there.
* **The contract is unaudited.**

Details in [docs/SECURITY.md](docs/SECURITY.md).

## Documentation

| Document | Covers |
|---|---|
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, file map, round lifecycle, Walrus and markets internals |
| [MAINNET.md](docs/MAINNET.md) | Going live on Arc mainnet and Walrus mainnet, step by step |
| [SECURITY.md](docs/SECURITY.md) | Trust model, keys, known limits, reporting |
| [PRIVACY.md](docs/PRIVACY.md) | What is public, the privacy controls, Seal / Nautilus / zkLogin roadmap |
| [DEMO.md](docs/DEMO.md) | Demo video script |
| [SUBMISSION.md](docs/SUBMISSION.md) | Challenge submission text and checklist |

---

Arc: testnet chain ID `5042002`, mainnet chain ID `5042`, USDC at `0x3600…0000` (6 decimals) on both. Walrus aggregators: `aggregator.walrus-testnet.walrus.space` and `aggregator.walrus-mainnet.walrus.space`.
