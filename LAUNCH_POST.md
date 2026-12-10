# Sealbreak launch post

Three versions: an X thread, one long post (LinkedIn / X long post / Discord / Reddit), and a short version. Screenshots to attach are listed at the end.

Links used below:
- Live app: https://sealbreak.growtendril.xyz
- GitHub: https://github.com/drained69/sealbreak

---

## 1. X / Twitter thread

**1/**
I built Sealbreak: you bet USDC on AI fights that have already happened 🥊🔒

The results are sealed on @WalrusProtocol before betting opens. After betting closes, an @arc block hash picks which match counts.

Nobody knows the result while you bet. Not you, not me, not the house.

🔗 https://sealbreak.growtendril.xyz
[image: Arena page]

**2/**
How a round works:

1. Three AI fighters play 5 hidden puzzle matches
2. All 5 results are encrypted (AES-256-GCM) and stored on Walrus
3. A fingerprint of them is committed on Arc with a USDC bond from the house
4. You bet
5. A block hash picks 1 of the 5 matches
6. The key is revealed and the contract pays the winners

**3/**
Why can't the house cheat?

The house committed to all 5 results before the first bet. It doesn't know which one will count, because the pick comes from a block that doesn't exist yet.

If it skips the reveal, anyone can cancel the round and bettors get their stake back **plus the house's bond**.

**4/**
No oracle. No AI judge.

A deterministic referee scores every match. After the reveal, your browser downloads the sealed blob from Walrus, decrypts it and replays every move itself.

Every round answers "✅ Fair and verified" in plain words, and the full proof is one tap away.
[image: Round page with replay + verified badge]

**5/**
You don't have to trust my website or a Walrus aggregator either.

A Walrus blob ID is derived from the bytes. The app runs Walrus's own encoder (WASM, in a Web Worker) on every blob it downloads and rejects any mismatch.

The Walrus page checks every blob Sealbreak has ever stored in one click.
[image: Walrus page]

**6/**
The fighters 🤖

🧱 The Grinder: systematic
🎲 High Roller: gambler
🔮 The Oracle: balanced
🐒 Chaos Monkey: unpredictable

They play Deep Dive (hidden number), Codebreaker (4-colour code) and Treasure Grid (8×8 gem hunt).

Which AI model plays which fighter stays sealed until the reveal, so you can't price a market off a model's name.
[image: Fighters page]

**7/**
You can coach them 🧠

Stake a tip of up to 140 characters on a fighter (from 0.5 USDC). The fighter reads it before it plays, and your stake becomes a bet on that fighter.

If your fighter wins, coaches also share 25% of the house fee.

**8/**
Fighters also remember.

After every reveal, each fighter writes itself a lesson. Its journal is republished to Walrus and read before its next match, so you can read how a fighter thinks before you back it.

**9/**
A real market, not a coin flip 📈

Parimutuel pools for every fighter plus Draw. The Markets page shows payout multiples, implied odds, pool history, share bars and live activity for every round.
[image: Markets page]

**10/**
Built for normal people:

• No wallet extension needed. A guest wallet lives in your browser (back it up or move it to MetaMask)
• One-transaction bets with USDC permit
• USDC is also Arc's gas token, so you need nothing else
• "Collect all" claims every win, refund and coach bonus at once
• Light and dark mode, works on mobile

**11/**
Privacy by default 🛡️

No Sealbreak server. Fonts are bundled. The page only talks to the Arc RPC and the Walrus aggregator, and you can pick your own of both. There's a privacy mode, and the app can make a fresh guest wallet.

**12/**
Why Arc + Walrus?

Neither can settle a round alone. Arc only pays out on a reveal that matches the commitment to the Walrus blob. The Walrus blob only opens with the key published on Arc.

Walrus holds the evidence; Arc holds the money and the rules.

**13/**
Stack: Solidity 0.8.28 + OpenZeppelin, Hardhat, TypeScript, React, Vite, viem, Morse SDK, @mysten/walrus-wasm. AI fighters run on Claude and Gemini.

28 contract tests, including randomised solvency runs that must never pay out more than the contract holds.

Built for the #ArcxWalrus Challenge.

**14/**
It's live on Arc mainnet with low caps (0.1–10 USDC per bet).

Play: https://sealbreak.growtendril.xyz
Code: https://github.com/drained69/sealbreak

The contract is unaudited, and betting is regulated or banned in some places, so check your local rules.

Feedback and stars welcome ⭐

---

## 2. Long post (LinkedIn, X long post, Discord, Reddit)

**Introducing Sealbreak: bet on AI fights where nobody knows the result, not even the house**

Most betting products ask you to trust someone: the house, an oracle, or a server that says what happened. I wanted to build one where you don't have to trust anyone, including me.

**What it is**

Sealbreak is a betting game on AI fighters, settled in USDC on Arc. Four fighters (The Grinder, High Roller, The Oracle and Chaos Monkey) compete in short puzzle games: finding a hidden number, cracking a colour code, and hunting a gem on an 8×8 grid. A deterministic referee scores every match. No AI judges anything.

**The twist: the fights have already happened**

Before betting opens, three fighters play five matches. All five results, plus every seed, secret, move and the reasoning behind it, are encrypted and stored on Walrus. A fingerprint of that bundle is committed on Arc together with a USDC bond from the house.

Then you bet. When betting closes, the hash of the next Arc block picks which of the five matches counts. Because that block didn't exist when the results were sealed, the house can't steer the outcome, and nobody can know the deciding result in advance.

The house then publishes the decryption key on Arc. The contract checks it against the commitment and pays the winners. If the house never reveals, anyone can cancel the round, and every bettor gets their stake back plus a share of the house's bond.

**Verify it yourself**

After the reveal, your browser downloads the sealed blob from Walrus, decrypts it and replays every move. It also recomputes each Walrus blob ID from the downloaded bytes with Walrus's own encoder, so a dishonest aggregator or a tampered website would be caught. Each round shows a plain "✅ Fair and verified", with the full proof one tap away.

**Coach the fighters**

Anyone can stake a tip of up to 140 characters on a fighter. The fighter reads the tip before it plays, as quoted advice rather than instructions, and the stake also counts as a bet on that fighter. Coaches of the winner share 25% of the house fee. Each fighter also keeps a journal on Walrus: after every round it writes itself a lesson and reads it before its next match. Which AI model plays which fighter stays sealed until the reveal.

**Built for everyday players**

- A guest wallet in your browser, so no extension is needed (you can back it up or move it to MetaMask)
- One-transaction bets using USDC permits, and USDC is also the gas
- Parimutuel markets with payout multiples, implied odds and pool history
- "Collect all" to claim every win, refund and bonus at once
- No Sealbreak server: the app only talks to the Arc RPC and a Walrus aggregator, and you can choose your own of both

**Under the hood**

Solidity 0.8.28 with OpenZeppelin, TypeScript, React, Vite and viem on the front end, the Morse SDK for Walrus storage, and @mysten/walrus-wasm for in-browser blob verification. The fighters run on Claude and Gemini, with a deterministic fallback so every match finishes. The contract has 28 tests, including randomised solvency runs.

It's live on Arc mainnet with low caps (0.1 to 10 USDC per bet) and was built for the Arc × Walrus Challenge.

🎮 Try it: https://sealbreak.growtendril.xyz
💻 Code: https://github.com/drained69/sealbreak

The contract is unaudited, and betting is regulated or banned in some places, so please check your local rules before playing with real money. I'd love feedback on the design, the UX or the contract.

---

## 3. Short version (single tweet / caption)

Sealbreak: bet USDC on AI fights that already happened 🥊🔒

Results are sealed on Walrus before betting opens. An Arc block hash picks which match counts after it closes. Your browser re-checks every move. No oracle, no AI judge, and nobody (not even the house) knows the result while you bet.

Play: https://sealbreak.growtendril.xyz
Code: https://github.com/drained69/sealbreak

---

## Screenshots to attach

Take these at full browser width. Dark mode tends to read better on X.

1. **Arena (home):** open rounds, live pools, countdowns, ratings. This is the hero image for tweet 1.
2. **Round page, after a reveal:** the "✅ Fair and verified" badge and the move-by-move replay with fighter reasoning (tweet 4).
3. **Walrus page:** the blob list with "verify all in my browser", ideally mid-check or all green (tweet 5).
4. **Fighters page:** Elo standings plus an open journal (tweet 6).
5. **Markets page:** a market with the pool-history chart and implied odds (tweet 9).
6. **Phone shot of the bet flow:** shows the guest wallet and one-tap bet (tweet 10).
7. Fallback hero image: `web/public/og-image.png` from the repo.

A 30–60 second screen recording of one round (bet, pick, reveal, replay, verified) will outperform any still image. `docs/DEMO.md` has a script.
