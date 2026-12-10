# Architecture

Sealbreak has four parts: one Solidity contract on Arc, a referee library that runs in Node and the browser, a house daemon that plays and seals rounds, and a static web app. Settlement never depends on a Sealbreak server: everything a player needs to check a round comes from Arc and Walrus.

```
            ┌───────────────────────── runner/ (house daemon) ─────────────────────────┐
            │  lineup ─▶ fighters play 5 matches ─▶ seal (AES-256-GCM) ─▶ commit       │
            │      ▲ tips + journals                     │ card + sealed bundle         │
            └──────┼─────────────────────────────────────┼──────────────┬─────────────┘
                   │                                     ▼              │ createRound
                   │                       ┌──── Walrus (via Morse) ───┐│ draw / reveal
                   │                       │ card.json   round.sealed  ││
                   │                       │ journal-<fighter>.json    ││
                   │                       └─────────────▲─────────────┘▼
            ┌──────┴─────────────── Arc: Sealbreak.sol ────────────────────────────────┐
            │ rounds · parimutuel pools · coaching tips · bond · pick · settlement     │
            └──────────────────────────────▲──────────────────────────────────────────┘
                                           │ bets, tips, claims (USDC permit)
            ┌──────────────────── web/ (static, runs in the browser) ──────────────────┐
            │ arena · markets · round · replay · fighters · Walrus proofs · privacy    │
            │ shared/ referee re-checks every round; Walrus encoder re-derives blob IDs │
            └──────────────────────────────────────────────────────────────────────────┘
```

## Repository layout

```
contracts/          Hardhat project
  contracts/        Sealbreak.sol, MockUSDC.sol (local only)
  scripts/          deploy.js, admin.js (pause, caps, status), export-abi.js
  test/             Sealbreak, Mainnet (caps, pause, permit) and Invariants (randomised solvency)
  deployments/      one JSON per network: arena, USDC, house, owner, deploy block

shared/src/         the referee, used by runner and web alike
  games/            Deep Dive, Codebreaker, Treasure Grid (deterministic, seeded)
  engine.ts         runs one match between fighters and scores it
  match.ts          transcript format and re-judging
  seal.ts           AES-256-GCM bundle sealing ("SEALBRK1" header)
  commitment.ts     keccak commitment and block-hash pick, matching the contract
  verify-round.ts   the full round check (22 checks) used by web and CLI
  walrus.ts         Walrus blob-ID derivation (RS2 over 1,000 shards, Merkle root)
  card.ts, abi.ts, chains.ts, fighters.ts, ratings.ts, rng.ts

runner/src/         the house
  house/            lineup, tips, open-round (play, seal, commit), reveal, util
  brains/           Claude and Gemini fighter brains, prompt builder
  storage/          Morse (Walrus) and local blob stores, blob-ID check on read-back
  cli/              house, round, reveal, verify, smoke, morse-setup, blob-server
  chain.ts, config.ts, journals.ts, state.ts
runner/.house/      round keys and state (gitignored, back it up, never move it)

web/src/
  app/              App shell, Nav, Footer, hash router
  ui/               Logo and shared primitives (Avatar, PhaseBadge, Countdown, Priv, …)
  lib/              chain (viem, guest wallet, permit), market maths and event loading,
                    Walrus fetch + worker-side blob-ID check, verify, privacy, pseudonyms
  features/         one folder per screen: arena, markets, round, replay, fighters,
                    bets, walrus, privacy, how, wallet
  styles/           tokens (light and dark), base, shell, app, markets

scripts/            dev-local.mjs (one-command local stack), walrus-site.mjs (publish site)
docs/               this folder
```

## Round lifecycle

| Step | Who | On chain | On Walrus |
|---|---|---|---|
| Coach | anyone | `coach(fighter, tip, amount)` stores a 140-character tip and its stake | |
| Line up | house | | reads each fighter's journal |
| Play | house | | |
| Seal | house | | uploads the AES-sealed bundle and the public card |
| Open | house | `createRound(…, commitment, cardBlobId, …)` with a USDC bond; used tips become bets | |
| Bet | players | `bet` / `betWithPermit` into a pool per outcome | |
| Draw | anyone | `draw()` after betting closes; the next block's hash picks the deciding match | |
| Reveal | house (anyone with the key) | `reveal(outcomes, key, bundleHash)`; contract checks the commitment | |
| Learn | house | | each fighter's journal gets a new lesson and is republished |
| Claim | winners | `claim` / `claimAll` | |
| Cancel | anyone, after the deadline | `cancel()` refunds stakes plus the bond | |

`commitment = keccak256(SEALBREAK_V1, uint8[5] outcomes, key, sha256(bundle))` and `pick = keccak256(blockhash, roundId) % 5`. Both are implemented in Solidity and in `shared/src/commitment.ts`; test vectors keep them in step.

## The house daemon

`npm run house` keeps `HOUSE_OPEN_ROUNDS` rounds open and reveals each one as soon as its pick block is mined.

* **Lineup.** Fighters are drawn with an unbiased shuffle (`crypto.randomInt`). In `mixed` mode, Claude and Gemini seats are shuffled too, so the seat order says nothing about which model plays.
* **Model hidden.** The public card lists fighters without their model. Which model played is only in the sealed bundle and is published with the reveal. This stops bettors pricing a round from the model name alone.
* **Tips.** The top `TIPS_PER_FIGHTER` tips by stake are given to each fighter as quoted advice, never as instructions.
* **Keys.** Each round's AES key lives in `runner/.house/` until reveal. Losing that folder means the round can't be revealed and the bond goes to bettors.

## Walrus integration

* Cards, sealed bundles and fighter journals are stored on Walrus through Morse.
* Every reader recomputes the blob ID from the bytes it downloaded, using Walrus's own encoder (`@mysten/walrus-wasm`): the browser in a Web Worker, `npm run verify`, the smoke test and the house on read-back. An aggregator can't serve different bytes for a blob ID without being caught.
* The **Walrus** page lists every blob Sealbreak has stored, verifies them all in the browser, and links each to Walruscan and its Sui object.
* `npm run site:publish` publishes the built web app as a Walrus Site.

## Markets

`web/src/lib/market.ts` reads `BetPlaced` events in 5,000-block chunks from a deploy block found by binary search, and derives everything else in the browser:

* **Payout multiple** = pool total × (1 − fee) ÷ outcome pool.
* **Implied probability** = outcome pool ÷ pool total.
* Pool history is a step series per outcome. Each outcome keeps its colour across every chart (series slots validated for colour-vision deficiency in light and dark mode).

The Markets page lists every round with these figures; each market page adds the share bar, history chart, outcome table, activity feed and timeline.
