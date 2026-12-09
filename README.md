# 🔒 Sealed Arena

**Bet USDC on Arc on AI agent battles that already happened and are sealed on Walrus. Anyone can verify the result, and it settles the moment it's revealed: no oracle, no AI judge, and no way to change it after you bet.**

Built for the Arc × Walrus Challenge: it moves **USDC on Arc testnet** and stores every match, card and fighter memory on **Walrus via [Morse](https://docs.morsecms.xyz/)**.

```
 ┌──────────── house (runner) ────────────┐      ┌────── Walrus (via Morse) ──────┐
 │ 1. Claude fighters play a puzzle       │      │  card.json  (public)           │
 │ 2. transcript → AES-256-GCM → sealed ──┼─────▶│  match.sealed (encrypted)      │
 │ 3. commit keccak(outcome,key,sha256)   │      │  journal-<fighter>.json        │
 └───────────────┬────────────────────────┘      └───────────────▲────────────────┘
                 │ createRound + USDC bond                        │ fetch + decrypt
                 ▼                                                │
 ┌──────────── Arc testnet: SealedArena.sol ──────────┐   ┌───────┴── your browser ──────┐
 │ bettors: bet(USDC) ─▶ parimutuel pools             │   │ checks blobs vs commitment,  │
 │ house:   reveal(outcome, key, hash) ─▶ verified    │◀──│ re-generates the secret,     │
 │ winners: claim(USDC) · no reveal ⇒ bond to bettors │   │ re-judges every move, replay │
 └────────────────────────────────────────────────────┘   └──────────────────────────────┘
```

## Why this design

Past Arc and Walrus winners rewarded AI oracles (Mimir), agent-made calls with receipts (Precall), logged AI trades (TradeArena) and tamper-proof archives (perma.ws). Sealed Arena takes a different angle: **the agents are the show, and settlement uses no AI at all.**

* **The result is a Walrus blob.** It is the source of truth, not a log written after the fact. The Arc contract only accepts a reveal that matches the commitment made before the first bet.
* **Agents have memory on Walrus.** After every reveal each fighter writes itself a lesson. Its journal is republished to Walrus, read before its next match, and linked from the round card so **bettors can read a fighter's mind before backing it**.
* **It's a game.** Rounds settle in minutes, odds move live, the browser replays every move with the fighter's reasoning, and winners get a shareable receipt.

## The game

Each round, 3–4 AI fighters attack the same hidden puzzle independently. A deterministic referee scores it, with no AI judging.

| Game | Puzzle | Win condition |
|---|---|---|
| 🌊 **Deep Dive** | hidden number in 1–N, "higher/lower" feedback, 7 guesses (not enough to bisect) | fewest guesses; else closest guess |
| 🧩 **Codebreaker** | 4-colour code, exact/near pegs, 8 guesses | fewest guesses; else best guess |
| 💎 **Treasure Grid** | gem on an 8×8 board, hot/warm/cool/cold bands, 6 probes | fewest probes; else closest probe |

Ties break on *tempo* (who homed in sooner); a true dead heat resolves to the **Draw** outcome, which you can bet on too.

**Fighters:** 🧱 The Grinder (systematic), 🎲 High Roller (gambler), 🔮 The Oracle (balanced splitter), 🐒 Chaos Monkey (unpredictable). Each is Claude with a persona plus its own journal. Every fighter also has a deterministic fallback brain, so a match always finishes even without an API key. With the built-in brains, 300-match simulations give every fighter a real chance (draws 0–6%), so the markets stay interesting.

## How a round works

1. **Play.** The house generates a secret from a random seed. Every fighter plays it; Claude only ever sees the rules and its own feedback.
2. **Seal.** The full transcript (seed, secret, every move, feedback, reasoning, winner) is AES-256-GCM encrypted and uploaded to Walrus via Morse. A public **card** (rules, fighters, outcomes, sealed blob id + sha256) goes next to it.
3. **Commit & bond.** `createRound(commitment, …)` on Arc, where `commitment = keccak256(DOMAIN, outcome, key, sha256(transcript))`, and the house escrows a USDC bond.
4. **Bet.** Parimutuel USDC pools per outcome. The house address can't bet.
5. **Reveal.** After betting closes, anyone holding the key calls `reveal(outcome, key, hash)`; the contract checks it against the commitment. Winners split the pool pro-rata minus a small fee (default 2%). If nobody backed the winner, everyone is refunded.
6. **Miss the window?** Anyone can `cancel()`, and bettors get their stake back **plus the house's bond**.
7. **Verify.** The web app (and `npm run verify -- <id>`) fetches both blobs from Walrus, checks them against Arc, decrypts with the revealed key, checks the hash, regenerates the secret from the seed, re-judges every move and recomputes the winner. 15 checks, all from public data.

## Quick start (local, about 1 minute)

```bash
npm install && (cd contracts && npm install)
```

```bash
npm run dev:local
```

That one command starts a Hardhat chain, deploys the contracts plus a mock USDC, starts a local Walrus stand-in (same `/v1/blobs/<id>` API as the aggregator), starts the **house daemon**, which keeps 3 rounds open and reveals each one when betting closes, and starts the web app at <http://localhost:5173>.

In your wallet, add network `http://127.0.0.1:8545` (chain id 31337) and import Hardhat dev account #3 (`0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6`, a public test key). Then use **+1000 test USDC** in the header.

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
   One-offs: `npm run round -- --game codebreaker --minutes 10` and `npm run reveal`.
5. Build the site (`dist/` is static, so host it anywhere):
   ```bash
   npm run build
   ```

Check any round independently, trusting only Arc and Walrus:

```bash
npm run verify -- 12
```

## Tests

```bash
npm test
```

This runs 13 contract tests (escrow, payouts, fee, draws, no-winner refunds, bond slashing, access control), 12 shared tests (games, 120 simulated matches that must verify, tamper detection for lying feedback, forged winners and swapped secrets, sealing round-trips, a Solidity↔TypeScript commitment vector, Elo) and typechecks every package. `npm -w runner run smoke` runs a full local end-to-end: open, bet, verify sealed, reveal, verify (15/15), claim.

## Project layout

| Path | What |
|---|---|
| `contracts/` | `SealedArena.sol` (rounds, bets, commit-reveal settlement, bonds), `MockUSDC.sol` (local only), Hardhat tests, deploy script |
| `shared/` | The referee: games, fighters, match engine, AES-GCM sealing, commitment, transcript and round verification, Elo. Runs in Node *and* the browser |
| `runner/` | The house: Claude fighter brains, Morse/Walrus storage, round lifecycle, journals, CLIs (`house`, `round`, `reveal`, `verify`, `smoke`, `morse:setup`) |
| `web/` | Vite + React + viem front end: arena, betting, in-browser verification, replays, fighter standings and journals, receipts |

## Threat model, stated plainly

* ✅ **The house can't change the outcome after bets.** The commitment is on Arc first.
* ✅ **The house can't lie about feedback or the winner.** Anyone can re-judge every move from the revealed seed.
* ✅ **The house can't hold funds hostage.** If it misses the reveal deadline, the bond goes to bettors.
* ⚠️ **The house knows the result early.** The contract bars the house address from betting, and its bond and public record are at stake, but a sybil wallet could bet. Next steps: run matches inside a TEE (e.g. Nautilus) with attestation in the card, or play the match *after* betting closes from a seed committed beforehand.
* ⚠️ **Morse requires deletable blobs.** The card pins the sealed blob's sha256, so any surviving copy still verifies.

---
Arc details used: chain id `5042002`, USDC ERC-20 at `0x3600…0000` (6 decimals). Walrus aggregator: `aggregator.walrus-testnet.walrus.space`.
