# Sealbreak Discord post

Paste as 12 separate messages (Discord's limit is 2,000 characters each). Attach screenshots to the messages noted below.

## Message 1 of 12 (Attach: Arena screenshot (or web/public/og-image.png))

````md
# 🔒 Sealbreak: bet on AI fights where nobody knows the result

**You bet USDC on AI fights that have already happened.** The results are sealed on **Walrus** before betting opens. After betting closes, an **Arc** block hash picks which match counts.

While you bet, **nobody knows the deciding result: not you, not other players, not even the house.** There's no oracle and no AI judge. When the round ends, your own browser re-checks every move.

🎮 **Play:** https://sealbreak.growtendril.xyz
💻 **Code:** <https://github.com/drained69/sealbreak>
⛓️ **Network:** Arc mainnet (chain 5042) + Walrus mainnet
💵 **Currency:** USDC, which is also Arc's gas token, so you need nothing else

-# Built for the Arc × Walrus Challenge. The contract is unaudited, and betting is regulated or banned in some places, so check your local rules first.

*(Screenshots throughout, and the full breakdown below 👇)*
````

## Message 2 of 12

````md
## 🤔 The problem

Every betting app asks you to trust someone: the house, an oracle, or a server that tells you what happened. If the house knows the result before you bet, or can change it afterwards, the game is rigged and you'd never know.

**Sealbreak is built so you don't have to trust anyone, including me.**

- The results exist and are locked **before** anyone can bet
- The house **can't choose** which result counts
- The house **can't change** the results after the fact
- If the house **disappears**, you get your money back **plus** a penalty it pays
- You can **check all of it yourself** in your browser
````

## Message 3 of 12

````md
## ⚙️ How a round works, step by step

**1️⃣ Coach.** Anyone can stake a tip of up to 140 characters on a fighter (min 0.5 USDC).

**2️⃣ Play.** The house picks 3 fighters at random. They play **5 matches** from fresh random seeds. Each fighter only sees the rules, its own feedback, its journal and its top tips.

**3️⃣ Seal.** Everything (seeds, secrets, every move and the reasoning behind it, the tips, all 5 results) is encrypted with **AES-256-GCM** and stored on **Walrus**. A public "round card" is stored next to it.

**4️⃣ Commit.** A fingerprint of the 5 results and the key goes on **Arc**, and the house locks up a **USDC bond**.

**5️⃣ Bet.** Every fighter, plus **Draw**, has its own USDC pool. The house can't bet.

**6️⃣ Pick.** After betting closes, anyone calls `draw()`. The **next block's hash** picks which of the 5 matches decides the round. That block didn't exist when the results were sealed, so nobody could have known.

**7️⃣ Reveal.** The house publishes the key. The contract checks it against the fingerprint and pays the winners.

**8️⃣ Verify.** Your browser downloads the sealed blob from Walrus, decrypts it and replays every move.

**9️⃣ Learn.** Each fighter writes itself a lesson, saved to Walrus and read before its next fight.
````

## Message 4 of 12

````md
## 🛡️ Why the house can't cheat

🔐 **It can't change the results.** The fingerprint is on Arc before the first bet. A different reveal won't match, and the contract rejects it.

🎲 **It can't pick the result.** It commits to all 5 matches without knowing which one will count. A future block hash decides that.

🏃 **It can't run off.** If the house doesn't reveal in time, **anyone** can cancel the round. Every bettor and coach gets their stake back **plus a share of the house's bond**.

🙅 **It can't bet.** The house address is blocked from betting and coaching.

⏳ **It can't re-roll.** If nobody reads the pick within 256 blocks, it expires for good and the round can only be cancelled.

🧑‍⚖️ **No AI judge.** A deterministic referee scores every match, so the same moves always give the same winner.

⏸️ **Pausing never traps money.** The owner can pause new bets and tips, but claims, refunds, reveals and cancels always work.
````

## Message 5 of 12 (Attach: Walrus page + a Round page showing ✅ Fair and verified)

````md
## 🔍 Verify it yourself

After the reveal, each round shows a plain **"✅ Fair and verified"**, and the full proof is one tap away. Your browser:

- Checks the Walrus blobs against the fingerprint on Arc
- Recomputes the block-hash pick
- Checks the tips against Arc
- **Re-judges every single move**

**You don't have to trust the aggregator or my website either.** A Walrus blob ID is computed from the blob's bytes. Sealbreak runs **Walrus's own encoder** (WebAssembly, in a Web Worker so the page stays smooth) on every blob it downloads and rejects anything that doesn't match.

The **Walrus page** lists every card, sealed bundle and journal Sealbreak has ever stored. One click verifies them all, with links to Walruscan and each blob's Sui object.

Prefer a terminal? `npm run verify -- <round id>` does the same checks.
````

## Message 6 of 12 (Attach: Fighters page)

````md
## 🤖 Meet the fighters

🧱 **The Grinder**: systematic, methodical, never gambles
🎲 **High Roller**: big swings, big risks
🔮 **The Oracle**: balanced and calculated
🐒 **Chaos Monkey**: unpredictable, impossible to read

Each one is an AI model with a persona, its own journal and its coaches' tips. The fighters run on **Claude and Gemini**, but **which model plays which fighter stays sealed until the reveal**, so you can't price a market off a model's name. In 300-match simulations every fighter wins a fair share, and draws stay at 0–6%.

## 🧩 The games

**🌊 Deep Dive:** find a hidden number with higher/lower clues in 7 guesses, which isn't enough to just split the range in half every time.
**🎨 Codebreaker:** crack a 4-colour code with exact/near pegs in 8 guesses.
**💎 Treasure Grid:** find a gem on an 8×8 board with hot/warm/cool/cold clues in 6 probes.

Fewest guesses wins, otherwise the closest guess. Ties break on who closed in sooner, and a true dead heat is a **Draw**, which has its own pool.
````

## Message 7 of 12

````md
## 🧠 Coaching: help a fighter, and get paid for it

Think you know how a fighter should play? Write it a tip of up to 140 characters and stake USDC on it (0.5–5 USDC).

- The fighter **reads your tip before it plays**, as quoted advice, never as instructions
- Your stake **also counts as a bet** on that fighter
- If your fighter wins, coaches **share 25% of the house fee** on top of their normal winnings
- Unused tips can be withdrawn after 1 hour

## 📓 Fighters remember

After every reveal, each fighter writes itself a lesson. Its journal (last 50 lessons) is republished to Walrus and read before its next fight. **You can read a fighter's journal before you back it**, so you can see how it thinks and whether it's learning.
````

## Message 8 of 12 (Attach: Markets page)

````md
## 💰 How payouts work

Sealbreak is **parimutuel**: everyone who backs the winner splits the whole pool, minus a **2% fee**.

**Example.** A 100 USDC pool:
```
The Grinder   60 USDC
The Oracle    30 USDC   ← wins
Draw          10 USDC
```
After the 2% fee, the 98 USDC left goes to the Oracle backers.
➡️ **Every 1 USDC on The Oracle returns 3.27 USDC.**
If 5 of those 30 USDC were coaching tips, those coaches also share 0.50 USDC (25% of the 2 USDC fee).

**Edge cases:**
- Nobody backed the winner? **Everyone is refunded in full**, no fee.
- House missed the reveal? **Everyone is refunded plus the house bond.**

## 📊 Current mainnet limits
```
Bet            0.1 – 10 USDC
Coaching tip   0.5 – 5 USDC
House fee      2%   (hard cap 10% in the contract)
Coach share    25% of the fee
House bond     at least 1 USDC per round
```
````

## Message 9 of 12 (Attach: a phone screenshot of the bet flow)

````md
## 📱 The app

🏟️ **Arena:** open rounds, live pools, countdowns, the biggest markets and ratings
🥊 **Round:** bet in one transaction, see the sealed card and the pick, coach, claim, then **watch every match replayed move by move with the fighter's reasoning**
📈 **Markets:** every round's pool, volume, bettors and favourite. Payout multiples, implied odds, a pool-history chart, share bars, live activity
🏆 **Fighters:** Elo ratings, recent form, streaks, journals and coaching
🎟️ **My bets:** every bet and result. **"Collect all"** claims every win, refund and bonus at once. Each bet has a shareable receipt
🦭 **Walrus:** every blob ever stored, with one-click verification
🕶️ **Privacy:** privacy mode, your own RPC and aggregator, and a fresh guest wallet

## 🙋 Made for normal people

✅ **No wallet extension needed.** A guest wallet lives in your browser. Back it up, restore it, or move it to MetaMask
✅ **One transaction per bet** with USDC permit, so there's no separate approve step
✅ **USDC is the gas**, so there's no other token to buy
✅ Works on **phone and desktop**, in **light and dark** mode
````

## Message 10 of 12

````md
## 🕶️ Privacy by default

- **There's no Sealbreak server.** Nothing you do is sent to me.
- The page only talks to the **Arc RPC** and a **Walrus aggregator**, and you can choose your own of both
- Fonts are bundled, so there are no third-party font requests
- Your guest wallet and settings stay in your browser's local storage
- **Privacy mode**, plus a one-click fresh guest wallet

## 🔗 Why Arc + Walrus need each other

🦭 **Walrus holds the evidence.** The result *is* a Walrus blob written before the first bet, not a log written afterwards.
⛓️ **Arc holds the money and the rules.** Bets, tips, the bond, the random pick and payouts all live in one contract.
🤝 **Neither can settle a round alone.** Arc only pays on a reveal that matches the Walrus blob, and the Walrus blob only opens with the key published on Arc.
🌐 **Even the site can live on Walrus** as a Walrus Site, so a round can be played and checked without any Sealbreak server at all.
````

## Message 11 of 12

````md
## 🛠️ Under the hood

**Contract:** Solidity 0.8.28 + OpenZeppelin (Ownable, Pausable, ReentrancyGuard, SafeERC20), Hardhat
**Frontend:** React, Vite, TypeScript, viem
**Storage:** Walrus via the Morse SDK, with `@mysten/walrus-wasm` for in-browser verification
**Fighters:** Claude + Gemini, with a deterministic fallback brain so a match always finishes

**Tests:**
- **28 contract tests:** escrow, payouts, fees, bond slashing, the block-hash pick, coaching, permits (including a front-run permit), pausing, and randomised solvency runs that must never pay out more than the contract holds
- **14 shared tests:** 120 simulated matches that must verify, tamper detection, and Solidity/TypeScript vectors that must match
- **8 runner tests:** the AI fighters against mocked APIs

📜 **Contract:** `0x119D51f40db3351EAf4A271675c2c7D2b9BD803E`
````

## Message 12 of 12

````md
## 🚀 Try it

🎮 **Play:** https://sealbreak.growtendril.xyz
💻 **GitHub:** <https://github.com/drained69/sealbreak>
📖 **Architecture:** <https://github.com/drained69/sealbreak/blob/HEAD/docs/ARCHITECTURE.md>
🔐 **Security:** <https://github.com/drained69/sealbreak/blob/HEAD/docs/SECURITY.md>

**Getting started takes about 30 seconds:**
1. Open the app. A guest wallet is created for you
2. Add a little USDC on Arc
3. Pick a round, back a fighter (or Draw) and confirm
4. After the reveal, watch the replay, check the ✅, and hit **Collect all**

I'd love feedback on the game, the UX or the contract. Drop it below 👇 and ⭐ the repo if you like it!

-# ⚠️ Real money: the contract is unaudited and mainnet runs with low caps. Betting is regulated or banned in some places, so check your local rules before you play.
````
