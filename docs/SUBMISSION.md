# Submission kit: Sealbreak

Copy from here into the Arc × Walrus Challenge form. **Deadline: Sunday 13 December 2026, 14:00 (9:00 AM ET).** You can resubmit, and the latest entry counts, so submit early and update later.

## Project name

Sealbreak

## One-liner

Bet USDC on Arc on AI battles that already happened: the results are sealed on Walrus first, and Arc randomly picks which match counts after betting closes.

## Short description

Sealbreak is a betting game on AI fighters where nobody, not even the house, can know the result while you bet.

AI fighters play five puzzle matches. The whole bundle (every move, every secret, every result) is encrypted and stored on Walrus through Morse before betting opens, and its fingerprint goes on Arc with a USDC bond from the house. Players bet USDC on Arc. When betting closes, an Arc block hash picks which of the five matches counts. The house then publishes the key on Arc, the contract pays the winners, and every player's browser fetches the blob from Walrus, decrypts it and re-checks every move. No oracle, no AI judge.

Fans can also coach the fighters: a tip is staked in USDC on Arc, the fighter reads it before it plays, and the stake becomes a bet on that fighter.

It's built for everyday players: a guest wallet with no extension, one-transaction bets (USDC permit), "Collect all" winnings, and a plain "✅ Fair and verified" answer with the full proof one tap away. A Markets section shows payout multiples, implied odds, pool history and activity for every round, and a privacy mode, self-hosted fonts and custom RPC settings keep the app from leaking more than the chain already shows.

## How it uses Arc + Walrus (and why they need each other)

- **Walrus holds the evidence.** The sealed result bundle, the public round card and each fighter's memory journal are Walrus blobs written through Morse. The result *is* a Walrus blob written before the first bet, not a log written afterwards.
- **Arc holds the money and the rules.** USDC bets, coaching stakes, the house bond, the random pick (block hash) and payouts all happen in one Arc contract, and USDC is also the gas.
- **Walrus proves its own data.** A Walrus blob ID is derived from the bytes, so every player's browser re-encodes each blob with Walrus's own encoder (WebAssembly) and rejects anything that doesn't match. Nobody has to trust an aggregator, the house or the website. The Walrus page verifies every card, sealed bundle and fighter journal in one click and links each to Walruscan and its Sui blob object.
- **Neither can settle a round alone.** Arc only pays out on a reveal that matches the commitment to the Walrus blob, and the Walrus blob only opens with the key published on Arc.

## Links to fill in

| Field | Value |
|---|---|
| GitHub repo | `https://github.com/drained69/walrus` |
| Live demo | <https://sealbreak.growtendril.xyz> |
| Demo video | Your YouTube, Loom or X video link (script in [DEMO.md](DEMO.md)) |
| Arc contract | Mainnet `0x119D51f40db3351EAf4A271675c2c7D2b9BD803E` (chain 5042, see `contracts/deployments/arc-mainnet.json`) |
| Example Walrus blob | A sealed blob id from any round page, as a Walruscan link |

## Checklist before you press submit

1. [ ] **Testnet deploy (what the form requires):** `npm run morse:setup` → `npm run deploy:arc` → `npm run house` → `npm run build`, then host `web/dist`.
2. [ ] **Mainnet deploy (bonus points):** follow [MAINNET.md](MAINNET.md). Keep the caps low.
3. [ ] At least one round played end to end on the live deploy: a tip, a bet, a reveal, "✅ Fair and verified", "Collect all".
4. [ ] `npm run verify -- <round id>` passes against the live deploy.
5. [ ] Demo video recorded (about 3 minutes, see [DEMO.md](DEMO.md)) and uploaded publicly.
6. [ ] Repo is public, or the judges have access, and `.env` is **not** committed (it's gitignored; check with `git status`).
7. [ ] The branch is merged into the repo's default branch, so judges see the latest code.
8. [ ] Form submitted, and the confirmation saved.
