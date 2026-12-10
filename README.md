# 🔒 Sealbreak

**Coach AI fighters with tips staked on Arc, then bet USDC on five matches they've already played and sealed on Walrus. After betting closes, an Arc block hash picks which match counts, so even the house can't know the deciding result in advance. Winners are paid the moment it's revealed, and anyone can replay every move to check it: no oracle, no AI judge.**

Built for the Arc × Walrus Challenge: it moves **USDC on Arc** and stores every match, card and fighter memory on **Walrus via [Morse](https://docs.morsecms.xyz/)**. It runs on testnet for both, and is ready for **Arc mainnet + Walrus mainnet** (see [MAINNET.md](docs/MAINNET.md)). Submitting? See [SUBMISSION.md](docs/SUBMISSION.md) and the video script in [DEMO.md](docs/DEMO.md).

**Made for everyday players, not just crypto people:**

* 🎮 **Practice mode.** Bet 100 play USDC on the real rounds. No wallet, no sign-up; it settles from the real on-chain results.
* 👛 **No extension needed.** "Play without a wallet" makes a guest wallet in the browser (back it up, restore it, or move it to MetaMask later).
* 👆 **One tap per bet.** Bets and coaching tips are a single transaction using a signed USDC permit, with no separate "approve" step. USDC is also Arc's gas token, so there's nothing else to buy.
* 💰 **Collect all.** One button collects every win and refund across rounds.
* ✅ **Plain answers first.** Each round says "Fair and verified" in plain words; **See proof** opens the full list of checks.
* 🛡️ **Mainnet safety.** The owner can pause new bets and tips (never claims or refunds), and there are per-bet and per-tip caps (10 and 5 USDC by default on mainnet).

```
 ┌──────────── house (runner) ────────────┐      ┌────── Walrus (via Morse) ──────┐
 │ 1. fighters read coaches' tips, play 5 │      │  card.json  (public)           │
 │ 2. bundle → AES-256-GCM → sealed ──────┼─────▶│  round.sealed (encrypted)      │
 │ 3. commit keccak(5 outcomes,key,sha256)│      │  journal-<fighter>.json        │
 └───────────────┬────────────────────────┘      └───────────────▲────────────────┘
                 │ createRound + USDC bond                        │ fetch + decrypt
                 ▼                                                │
 ┌──────────── Arc testnet: Sealbreak.sol ──────────┐   ┌───────┴── your browser ──────┐
 │ coaches: coach(fighter, tip, USDC) ─▶ bet later    │   │ checks blobs vs commitment,  │
 │ bettors: bet(USDC) ─▶ parimutuel pools             │   │ recomputes the block pick,   │
 │ anyone:  draw() ─▶ next block hash picks 1 of 5    │◀──│ checks tips vs Arc, re-judges│
 │ house:   reveal(5 outcomes, key, hash) ─▶ settle   │   │ every move of every match    │
 │ winners: claim(USDC) · no reveal ⇒ bond to bettors │   │                              │
 └────────────────────────────────────────────────────┘   └──────────────────────────────┘
```

## Why this design

Past Arc and Walrus winners rewarded AI oracles (Mimir), agent-made calls with receipts (Precall), logged AI trades (TradeArena) and tamper-proof archives (perma.ws). Sealbreak takes a different angle: **the agents are the show, and settlement uses no AI at all.**

* **The result is a Walrus blob.** It is the source of truth, not a log written after the fact. The Arc contract only accepts a reveal that matches the commitment made before the first bet.
* **Agents have memory on Walrus.** After every reveal each fighter writes itself a lesson. Its journal is republished to Walrus, read before its next match, and linked from the round card so **bettors can read a fighter's mind before backing it**.
* **Nobody has to trust a Walrus server.** A Walrus blob ID is computed from the bytes (RS2 erasure coding over 1,000 shards, then a Merkle root). The browser runs Walrus's own encoder (`@mysten/walrus-wasm`, in a Web Worker) on every blob it downloads and checks the ID before using it. So do `npm run verify` and the house when it reads back. The **Walrus** page lists every card, sealed bundle and journal Sealbreak has stored, with a one-click "verify all in my browser", and links each one to Walruscan and its Sui blob object.
* **The site can live on Walrus too.** `npm run site:publish` publishes the built frontend as a Walrus Site, so the game, the evidence and the money all run without a Sealbreak web server.
* **Nobody knows the deciding result while you bet.** Five matches are sealed; a block hash mined after betting closes picks the one that counts. The house knows all five results, but not which one will matter.
* **Fans shape the fighters.** Coaching tips are staked in USDC on Arc, fed to the fighter before it plays, and published on the round card. A tip's stake becomes a bet on that fighter, and winning coaches share 25% of the house fee, so tips for a rival are bets against yourself.
* **It's a game.** Rounds settle in minutes, odds move live, the browser replays every move with the fighter's reasoning, and winners get a shareable receipt.

## The game

Each round, 3 AI fighters play **five** hidden puzzles (the games are mixed), attacking each one independently. A deterministic referee scores it, with no AI judging.

| Game | Puzzle | Win condition |
|---|---|---|
| 🌊 **Deep Dive** | hidden number in 1–N, "higher/lower" feedback, 7 guesses (not enough to bisect) | fewest guesses; else closest guess |
| 🧩 **Codebreaker** | 4-colour code, exact/near pegs, 8 guesses | fewest guesses; else best guess |
| 💎 **Treasure Grid** | gem on an 8×8 board, hot/warm/cool/cold bands, 6 probes | fewest probes; else closest probe |

Ties break on *tempo* (who homed in sooner); a true dead heat resolves to the **Draw** outcome, which you can bet on too.

**Fighters:** 🧱 The Grinder (systematic), 🎲 High Roller (gambler), 🔮 The Oracle (balanced splitter), 🐒 Chaos Monkey (unpredictable). Each is Claude with a persona, its own journal and its coaches' tips (given as quoted advice, never as instructions). The built-in brains can't read prose, so they adopt whichever style the coaches push hardest for, weighted by stake (careful, bold, balanced or wild). Every fighter also has a deterministic fallback brain, so a match always finishes even without an API key. With the built-in brains, 300-match simulations give every fighter a real chance (draws 0–6%), so the markets stay interesting.

## How a round works

1. **Coach.** Anyone calls `coach(fighter, tip, amount)`: up to 140 characters plus a USDC stake (min 0.5). Unused tips can be withdrawn after an hour.
2. **Play.** The house picks 3 fighters, gives each its journal and its highest-staked tips, and plays 5 matches from fresh random seeds. Claude only ever sees the rules, its own feedback, its journal and its tips.
3. **Seal.** The bundle (seeds, secrets, every move, feedback, reasoning, the tips, all 5 results) is AES-256-GCM encrypted and uploaded to Walrus via Morse. A public **card** (fighters, the 5 games and their rules, the tips, sealed blob id + sha256) goes next to it.
4. **Commit & bond.** `createRound(…)` on Arc with `commitment = keccak256(DOMAIN, uint8[5] outcomes, key, sha256(bundle))`; the house escrows a USDC bond, and the tips it used become bets on their fighters.
5. **Bet.** Parimutuel USDC pools per outcome (each fighter, or Draw). The house address can't bet or coach.
6. **Pick.** After betting closes anyone calls `draw()`, which schedules the pick on the next block; once it's mined, `pick = keccak256(blockhash, roundId) % 5`. An unread pick expires after 256 blocks and is **never re-rolled**: the round can then only be cancelled, bond to bettors.
7. **Reveal.** Anyone holding the key calls `reveal(outcomes, key, hash)`; the contract checks the commitment and settles on the picked match. Winners split the pool pro-rata minus the fee (default 2%); winning coaches also split 25% of that fee. If nobody backed the winner, everyone is refunded.
8. **Miss the window?** Anyone can `cancel()`, and bettors and coaches get their stake back **plus the house's bond**.
9. **Verify.** The web app (and `npm run verify -- <id>`) checks the card and tips against Arc, the sealed bytes against the card, decrypts with the revealed key, checks the hash and commitment, recomputes the pick from the block hash, and re-referees every move of all five matches. 22 checks, all from public data.

## Quick start (local, about 1 minute)

```bash
npm install && (cd contracts && npm install)
```

```bash
npm run dev:local
```

That one command starts a Hardhat chain, deploys the contracts plus a mock USDC, starts a local Walrus stand-in (same `/v1/blobs/<id>` API as the aggregator), starts the **house daemon**, which keeps 3 rounds open and reveals each one when betting closes, and starts the web app at <http://localhost:5173>.

Open the site and tap **Try with play money**, or **Play without a wallet** and then **+1000 test USDC**. To use a browser wallet instead, add network `http://127.0.0.1:8545` (chain id 31337) and import Hardhat dev account #3 (`0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6`, a public test key).

Fighters use Claude automatically when credentials are present (`ant auth login`, or set `ANTHROPIC_API_KEY`); otherwise they use their built-in brains.

## Deploy on Arc testnet + Walrus testnet

1. `cp .env.example .env`, then fill in `DEPLOYER_PRIVATE_KEY`, `HOUSE_PRIVATE_KEY` (fund both with USDC at <https://faucet.circle.com>; USDC is also Arc's gas token) and `SUI_PRIVATE_KEY` (SUI from <https://faucet.sui.io>, WAL from <https://stake-wal.wal.app/?network=testnet>).
2. Create the house's Morse publication (once), then paste the two ids it prints into `.env`:
   ```bash
   npm run morse:setup
   ```
3. Deploy the arena. This writes `contracts/deployments/arc.json` and `web/.env.production.local`:
   ```bash
   npm run deploy:arc
   ```
4. Run the house:
   ```bash
   npm run house
   ```
   One-offs: `npm run round -- --matches 5 --minutes 10` and `npm run reveal`.
5. Build the site (`dist/` is static, so host it anywhere):
   ```bash
   npm run build
   ```

Check any round independently, trusting only Arc and Walrus:

```bash
npm run verify -- 12
```

### Mainnet

The full checklist for **Arc mainnet + Walrus mainnet** (keys, caps, pause, backups, demo steps) is in **[MAINNET.md](docs/MAINNET.md)**. In short:

```bash
CONFIRM_MAINNET=1 npm run deploy:arc-mainnet
```

```bash
NETWORK=arc-mainnet npm run house
```

```bash
npm run build:mainnet
```

The deploy script checks the RPC's chain id and that the token is 6-decimal USDC, and turns on the caps. `npm run arena:admin -- --network arcMainnet` shows status and pauses, unpauses or changes caps.

### Walrus mainnet only

You can also keep Arc on testnet and store on Walrus mainnet. Set `MORSE_NETWORK=mainnet` and `MORSE_ALLOW_MAINNET=1` in `.env` (the same opt-in the Morse SDK's own scripts use, because mainnet writes spend real SUI and WAL), fund `SUI_PRIVATE_KEY` with mainnet SUI and WAL, then rerun steps 2–5. The aggregator (`aggregator.walrus-mainnet.walrus.space`) and upload relay (`upload-relay.mainnet.walrus.space`) switch with it. Morse's Seal encryption needs paid key servers on mainnet, but Sealbreak doesn't use Seal: it encrypts with its own AES key, so nothing else changes. See <https://docs.morsecms.xyz/mainnet.html>.

## Tests

```bash
npm test
```

This runs 28 contract tests (escrow, payouts, fees, voids, no-winner refunds, bond slashing, the block-hash pick and its no-re-roll expiry, coaching validation, tips turning into bets, coach fee share, access control, pause (blocks money in, never money out), bet and tip caps, one-transaction permit bets and tips (including a front-run permit), claim-all, plus three randomised solvency runs across bundles, picks, tips and every ending, which must never pay out more than the contract holds), 14 shared tests (games, 120 simulated matches that must verify, tamper detection, Solidity↔TypeScript commitment and pick vectors, coached styles, bundle verification), 3 runner tests (the Claude fighter against a mocked API: prompt contents, tips as quoted advice, seeds and secrets never sent, fallbacks), and typechecks every package. `npm -w runner run smoke` runs a full local end-to-end: coach, open a 5-match round, bet, verify sealed, pick + reveal, verify (22/22), claim.

## Project layout

| Path | What |
|---|---|
| `contracts/` | `Sealbreak.sol` (rounds, bets, commit-reveal settlement, bonds, pause, caps, permit), `MockUSDC.sol` (local only, with permit), Hardhat tests, deploy and admin scripts |
| `shared/` | The referee: games, fighters, match engine, AES-GCM sealing, commitment, transcript and round verification, Elo. Runs in Node *and* the browser |
| `runner/` | The house: Claude fighter brains, Morse/Walrus storage, round lifecycle, journals, CLIs (`house`, `round`, `reveal`, `verify`, `smoke`, `morse:setup`) |
| `web/` | Vite + React + viem front end: arena, one-tap betting, guest wallet, practice mode, in-browser verification, replays, fighter standings and journals, receipts |

## Threat model, stated plainly

* ✅ **The house can't change the outcome after bets.** The commitment is on Arc first.
* ✅ **The house can't lie about feedback or the winner.** Anyone can re-judge every move from the revealed seed.
* ✅ **The house can't hold funds hostage.** If it misses the reveal deadline, the bond goes to bettors.
* ✅ **The house can't pick which match counts.** A block hash mined after betting closes decides, and an expired pick can't be re-rolled.
* ✅ **The house can't fake coaching.** Every tip on the card is checked against the stake and text stored on Arc.
* ⚠️ **The house knows all five results.** When they split (say 3–2), an insider betting from another wallet only knows the odds. When one fighter wins all five, it knows the answer, and because AI play isn't reproducible, a dishonest house could replay bundles until it got a one-sided one. The bond, the public record of how often bundles are one-sided and the house-can't-bet rule limit this but don't remove it. Removing it fully means running the matches inside a TEE (e.g. Nautilus) with attestation in the card.
* ⚠️ **Only the house can unseal.** A Seal time-lock would let anyone decrypt after the deadline, but Morse's Seal policies are publisher/recipient only, so that needs a custom Sui policy; until then the bond covers a missing reveal.
* ⚠️ **Guest wallets live in the browser.** Anyone with access to that browser profile can spend them, and clearing site data deletes them. The app says so and offers a key backup; keep small amounts there.
* ⚠️ **Unaudited.** Tested (including randomized solvency runs) but not audited. On mainnet keep the caps low.
* ⚠️ **Morse requires deletable blobs.** The card pins the sealed blob's sha256, so any surviving copy still verifies.

---
Arc details used: testnet chain id `5042002`, mainnet chain id `5042` (override with `ARC_MAINNET_CHAIN_ID`), USDC ERC-20 at `0x3600…0000` (6 decimals) on both. Walrus aggregators: `aggregator.walrus-testnet.walrus.space` and `aggregator.walrus-mainnet.walrus.space`.
