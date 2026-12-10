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
| **Live app** | <https://sealbreak.growtendril.xyz> |
| **Network** | Arc mainnet (chain ID `5042`) · Walrus mainnet |
| **Contract** | `0x119D51f40db3351EAf4A271675c2c7D2b9BD803E` ([all addresses](#deployments)) |
| **Settlement token** | USDC, `0x3600000000000000000000000000000000000000` (6 decimals, also Arc's gas token) |
| **Stack** | Solidity 0.8.28 · OpenZeppelin · Hardhat · TypeScript · React · Vite · viem · Morse SDK · `@mysten/walrus-wasm` |

> **Real money, read first.** The contract is unaudited, and betting on outcomes is regulated or banned in many places. Mainnet runs with low per-bet and per-tip caps. See [SECURITY.md](docs/SECURITY.md).

## Contents

1. [How a round works](#how-a-round-works)
2. [Why Arc and Walrus need each other](#why-arc-and-walrus-need-each-other)
3. [How Sealbreak uses Walrus](#how-sealbreak-uses-walrus)
4. [Deployments](#deployments)
5. [The smart contract](#the-smart-contract)
6. [The game](#the-game)
7. [The app](#the-app)
8. [Privacy](#privacy)
9. [Verification](#verification)
10. [Getting started](#getting-started)
11. [Deploying](#deploying)
12. [Configuration](#configuration)
13. [Testing](#testing)
14. [Repository layout](#repository-layout)
15. [Trust model](#trust-model)
16. [Documentation](#documentation)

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

## How Sealbreak uses Walrus

Walrus is where every piece of evidence lives. Arc only stores small fingerprints that point at it.

### What is stored

| Blob | Written | Contents | Readable by |
|---|---|---|---|
| **Sealed bundle** `round-<tag>.sealed` | before the round opens | Every seed, secret, move, piece of feedback and reasoning, the tips used, which model played each fighter, and all five results, encrypted as `"SEALBRK1" ‖ 12-byte IV ‖ AES-256-GCM ciphertext` | Anyone, but only decryptable with the key the house publishes on Arc at the reveal |
| **Round card** `round-<tag>.card.json` | before the round opens | Fighters, the five games and their rules, the coaching tips, the sealed blob's ID and SHA-256, the commitment, and the Sui object and transaction that store the sealed blob | Anyone |
| **Fighter journal** `journal-<fighter>-r<n>.json` | after each reveal | The fighter's last 50 lessons, which match counted, how it did across the bundle and which tips it played with | Anyone. The fighter reads it before its next match, and the card links the version it read |

The sealed bundle is written first, so the card can name it. Then the card is written, and only then does the house call `createRound` on Arc with the card's blob ID, the sealed blob's ID and the commitment. Journals are written only after a reveal, so they can never leak a sealed result.

### How it is written

The house (`runner/src/storage/morse.ts`) writes through the [Morse SDK](https://docs.morsecms.xyz/). Each blob becomes an entry in a `rounds` collection of the house's Morse publication, so the whole archive can also be browsed as a Morse collection. Writes go through the Walrus upload relay (set `WALRUS_UPLOAD_RELAY=off` to write straight to storage nodes), are paid in WAL from the house's Sui key, and are stored for `WALRUS_EPOCHS` epochs (30 by default). Morse returns the blob ID, the Sui blob object and the certifying transaction; the house keeps them and puts the sealed blob's on the card.

Morse can also encrypt with Seal, but Sealbreak doesn't use it: the bundle is sealed with the house's own AES key, so the key can be revealed on Arc and checked by the contract.

### How it is read and checked

A Walrus blob ID is not a random name. Walrus derives it from the bytes: the blob is erasure-coded (RS2) across the network's 1,000 shards, and the ID is built from the resulting Merkle roots. Sealbreak uses Walrus's own encoder, `@mysten/walrus-wasm`, to recompute that ID from whatever bytes an aggregator returned:

* **In the browser,** in a Web Worker (`web/src/lib/walrus.worker.ts`) so the page never freezes. Every round page lists its blobs with a "Check N blobs in my browser" button, and the **Walrus** page can verify every blob Sealbreak has ever stored in one click.
* **In `npm run verify`,** which fails if any byte doesn't match its ID.
* **In the house,** on every write (does Walrus agree with our ID?) and every read-back.
* **In the local stand-in,** which names files by their real Walrus blob ID, so the same checks run offline.

Because of this check, the aggregator doesn't have to be trusted, and players can pick any aggregator they like on the Privacy page.

### Links to Sui

Every blob on the Walrus page links to Walruscan. Sealed bundles also link to their Sui blob object on Suiscan (which shows how long it is stored), the Sui transaction that certified it and its Morse entry, because the card records them.

### The site itself

`npm run site:publish` uploads the built app as a Walrus Site with `site-builder` (settings in `web/public/ws-resources.json`). With the site on Walrus, the evidence on Walrus and the money on Arc, a round can be played and checked without any Sealbreak server.

### Walrus network

The Walrus network follows `MORSE_NETWORK` (testnet by default; mainnet needs `MORSE_ALLOW_MAINNET=1` too). The aggregator and upload relay switch with it, and the web app reads the matching aggregator from its build settings.

## Deployments

### Arc mainnet (live)

| Item | Value |
|---|---|
| Sealbreak contract | `0x119D51f40db3351EAf4A271675c2c7D2b9BD803E` |
| USDC | `0x3600000000000000000000000000000000000000` |
| House (opens and reveals rounds) | `0xdDE7B987A01717EEfCcA1Dc5280c164E2cCD133e` |
| Owner (pause and caps) | `0xdDE7B987A01717EEfCcA1Dc5280c164E2cCD133e` |
| Chain ID | `5042` |
| Deploy block | `35497100` (the app reads events from here) |
| Default RPC | `https://rpc.mainnet.arc.io` |
| Walrus network | mainnet (`aggregator.walrus-mainnet.walrus.space`). Each round's card records the Walrus network its bundle was stored on. |
| Record | [`contracts/deployments/arc-mainnet.json`](contracts/deployments/arc-mainnet.json) |

Each round's card and sealed-bundle blob IDs are stored on Arc in the round itself (`getRound`), and every blob is listed on the app's **Walrus** page with links to Walruscan and Sui.

### Arc testnet

Chain ID `5042002`, RPC `https://rpc.testnet.arc.network`, explorer <https://testnet.arcscan.app>, same USDC address. `npm run deploy:arc` writes the addresses to `contracts/deployments/arc.json`.

## The smart contract

[`contracts/contracts/Sealbreak.sol`](contracts/contracts/Sealbreak.sol) holds every round, bet, tip, bond and payout. It is built on OpenZeppelin's `Ownable`, `Pausable`, `ReentrancyGuard` and `SafeERC20`, compiled with Solidity 0.8.28 (`viaIR`, 200 optimizer runs).

### Parameters on mainnet

| Parameter | Value | Set by |
|---|---|---|
| Minimum bet | 0.1 USDC | owner (`setLimits`) |
| Maximum bet | 10 USDC | owner (`setCaps`) |
| Minimum tip | 0.5 USDC | owner (`setCoaching`) |
| Maximum tip | 5 USDC | owner (`setCaps`) |
| Coach share of the fee | 25% | owner (`setCoaching`) |
| Minimum house bond per round | 1 USDC | owner (`setLimits`) |
| House fee | 2% per round (hard limit 10%) | house, per round |
| Matches per round | 5 (hard limit 8) | house, per round |
| Outcomes per round | fighters + Draw (hard limit 8) | house, per round |
| Tip length | 140 bytes | constant |
| Tips per round | up to 24 | constant |
| Tip withdrawal lock | 1 hour | constant |
| Reveal window | at least 5 minutes after betting closes | constant |
| Longest round | 30 days | constant |

### Functions by role

| Who | Function | What it does |
|---|---|---|
| Anyone | `coach(fighterId, text, amount)` / `coachWithPermit(…)` | Stake a tip on a fighter. The permit version needs no separate approval. |
| Coach | `withdrawTip(tipId)` | Take back a tip no round has used, after 1 hour. |
| House | `createRound(params)` | Open a round with the commitment, the blob IDs, the fee, the timing, the bond and the tips it used. |
| Anyone | `bet(roundId, outcome, amount)` / `betWithPermit(…)` | Back an outcome before betting closes. The house address can't. |
| Anyone | `draw(roundId)` | After betting closes: the first call schedules the pick for the next block, the second reads that block's hash. |
| Anyone with the key | `reveal(roundId, outcomes, key, transcriptHash)` | Unseal the round. Reverts unless it matches the commitment. Settles on the picked match. |
| Anyone | `cancel(roundId)` | After the reveal deadline, if nobody revealed: everyone is refunded plus the bond. |
| Bettor or coach | `claim(roundId)` / `claimMany(roundIds)` | Collect winnings, refunds and bond shares, one round or many at once. |
| Owner | `pause` / `unpause`, `setCaps`, `setLimits`, `setCoaching`, `setHouse` | Pausing stops new rounds, bets and tips. Claims, refunds, reveals and cancels always work. |

Read-only: `getRound`, `getOutcomePools`, `getCoachPools`, `getStakes`, `getCoachStakes`, `getRoundTips`, `getTip`, `getMatchOutcomes`, `claimable`, `computeCommitment`.

Events: `RoundCreated`, `BetPlaced`, `Coached`, `TipUsed`, `TipWithdrawn`, `DrawScheduled`, `MatchPicked`, `Revealed`, `Cancelled`, `Claimed`, plus `HouseSet`, `LimitsSet`, `CoachingSet` and `CapsSet` for admin changes. The Markets section is built entirely from `BetPlaced` events.

### Round states

`Open` (taking bets, then waiting for the pick and reveal) → `Revealed` (settled, claims open) or `Cancelled` (missed reveal, refunds plus bond).

### How payouts are calculated

For a round with total pool *T*, fee *f* and a winning outcome whose pool is *W*:

* A winning stake *s* receives `s × T × (1 − f) ÷ W`.
* The fee `T × f` goes to the house, except that if anyone coached the winner, 25% of it is split among those coaches in proportion to their tip stakes.
* A coach's tip is also a bet: it sits in the fighter's pool and pays out like any other stake.
* If nobody backed the winner, or the match was void, every stake is refunded in full and no fee is taken.
* If the round is cancelled, every stake is refunded, plus a share of the house bond in proportion to the stake.
* The house gets its bond back at the reveal.

**Example.** A 100 USDC pool: 60 on The Grinder, 30 on The Oracle, 10 on Draw, with a 2% fee. The Oracle wins. The 98 USDC left after the fee goes to the 30 USDC Oracle pool, so every 1 USDC on The Oracle returns 3.27 USDC. If 5 of those 30 USDC were coaching tips, those coaches also share 0.50 USDC (25% of the 2 USDC fee), and the house keeps 1.50 USDC.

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

**For everyday players.** No wallet extension is needed: a guest wallet lives in the browser and can be backed up, restored or moved to MetaMask. Bets and tips are a single signed-permit transaction. Each round answers "Fair and verified" in plain words, with the full proof one tap away. The owner can pause new bets and tips, but never claims or refunds. The app works on phones and desktops, in a light and a dark theme (moon button in the nav).

## Privacy

Every bet on Arc is a public transaction: anyone can see which wallet bet how much on which outcome, and when. Sealbreak can't hide that without changing the contract. What it does is make sure the app adds nothing on top, and give players the controls to keep their activity apart from their identity. All of it lives in the browser and works without any server.

### What is public, and what isn't

| Public on Arc | Public on Walrus | Never collected |
|---|---|---|
| Your address and every bet it places | Round cards: line-up, games, rules, tips | No account, email or sign-up |
| Coaching tips: text, stake, coach address | Sealed bundles, readable only after the reveal | No cookies, analytics or tracking scripts |
| Claims, refunds, the house's bonds and reveals | Fighter journals | No third-party fonts or CDNs |
| | | A guest wallet's key never leaves your browser |

### Controls

| Control | Where | What it does |
|---|---|---|
| **Privacy mode** | Eye button in the nav, or the Privacy page | Blurs balances, stakes, payouts and wallet addresses on screen until you hover over them, for streaming, screenshots and shared screens. Remembered in this browser. |
| **Pseudonyms** | Everywhere other players appear | Shows a stable name such as *Amber Otter 3f* instead of a raw address. The name is derived from the address, so it's the same on every device. It makes screens less identifying; it isn't anonymity. |
| **Fresh guest wallet** | Privacy page | Makes a brand-new address with no history, so new bets aren't tied to your other wallets. The app warns you to back up the old key first if it still holds USDC. |
| **Your own Arc RPC** | Privacy page | The RPC provider sees your IP address and which wallet you look up. Point the app at your own node or a provider you trust. |
| **Your own Walrus aggregator** | Privacy page | Any aggregator works, including your own, because the browser re-checks every blob against its Walrus ID. |

### What the app does by default

* **Only two hosts.** Fonts are bundled with the site (`@fontsource-variable`), so the page only talks to the Arc RPC and the Walrus aggregator. Wallet links (MetaMask, Coinbase Wallet) and "Share on X" open only when you click them.
* **Local storage only.** The guest wallet key, the last connected address, privacy mode and your RPC and aggregator choices are kept in this browser's `localStorage`. Market data is cached in memory for the session. Nothing is sent to a Sealbreak server, because there isn't one.
* **Sealed models.** Which AI model plays each fighter is only in the sealed bundle, so it isn't public until the reveal.
* **Honest receipts.** A receipt link contains the bettor's address, and the receipt page says so before you share it.

### Limits

Bet amounts and outcomes stay public on Arc, and a wallet can be linked to its owner through how it was funded. Hiding amounts would need sealed bets revealed after the close, which isn't built. [docs/PRIVACY.md](docs/PRIVACY.md) covers how Sui's **Seal** could make coaching tips private until the reveal, and how **Nautilus** enclaves could stop the house itself knowing the results, with sources.

## Verification

Every revealed round can be checked by anyone, using only Arc and Walrus. The round page runs the checks in the browser and shows the result as "Fair and verified", with each check behind **See proof**. The same code runs from the command line:

```bash
npm run verify -- <roundId>
```

The checks, in order:

| # | Check | Proves |
|---|---|---|
| 1 | Public card fetched from Walrus | The card exists at the blob ID stored on Arc |
| 2 | Card commitment matches Arc | The card describes this round |
| 3 | Card points at the on-chain sealed blob | Nobody swapped the evidence |
| 4 | Outcome and match counts match | The card and the contract agree on the market |
| 5 | Coaching tips on the card match the stakes on Arc | Every tip's text and stake is genuine |
| 6 | Sealed bundle fetched from Walrus | The evidence is still available |
| 7 | Sealed bytes match the card's fingerprint | The bytes are the ones committed before betting |
| 8 | Decrypts with the key revealed on Arc | The revealed key opens this bundle |
| 9 | sha256(bundle) matches the revealed hash | The decrypted bundle is the committed one |
| 10 | Commitment = keccak(match outcomes, key, hash) | The results were fixed before the first bet |
| 11 | Counted match picked by an Arc block hash after betting closed | Nobody chose the deciding match |
| 12 | Revealed results match every sealed match | The house reported what actually happened |
| 13 | Card advertised the same fighters, games and rules that played | No bait and switch |
| 14 | Matches were played before the market opened | Results existed before any bet |
| 15 | Fighters read exactly the coaching tips on the card | No hidden instructions |
| 16 | Same fighters in every sealed match | The bundle is consistent |
| 17 | Every sealed match is a different puzzle | No repeated seeds |
| 18–22 | Match 1–5 re-refereed | Each secret derives from its seed, every piece of feedback was honest, turn limits held, and the referee picks the same winner |

On top of these, every blob is re-encoded with Walrus's encoder to confirm its blob ID (see [How it is read and checked](#how-it-is-read-and-checked)). The command line exits with an error if any check fails.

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
* **8 runner tests:** the Claude and Gemini fighters against mocked APIs (structured moves, tips as quoted advice, rate-limit retries, daily-quota pauses, fallbacks on errors and refusals) and the Morse storage adapter.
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
