# Going live: Arc mainnet + Walrus mainnet

This is the checklist for running Sealbreak with real USDC on Arc mainnet and real storage on Walrus mainnet. Read it all once before you start. It takes about 30 minutes.

> **Real money.** The contract is unaudited, and betting on outcomes with real money is regulated or banned in many places. Before you open it to the public, check the rules where you and your players are. Keep the default caps low and keep practice mode front and center. For a hackathon demo, a small private test with your own wallets is enough to show it live on mainnet.

## 0. What you need

| Item | Why | Where |
|---|---|---|
| **Owner key** (`DEPLOYER_PRIVATE_KEY`) | Deploys the arena and later pauses it or changes caps. Can stay offline after deploy. | Any EVM wallet. Hold ~2 USDC on Arc mainnet for gas. |
| **House key** (`HOUSE_PRIVATE_KEY`) | Opens, draws and reveals rounds and posts the 1 USDC bond per round. Runs on a server, so it is a hot key. | A **separate** new wallet. Hold ~10–20 USDC on Arc mainnet. |
| **Sui key** (`SUI_PRIVATE_KEY`) | Pays Morse/Walrus storage for every card and sealed bundle. | Sui mainnet wallet with a little SUI (gas) and WAL (storage). |
| A machine that stays on | Runs `npm run house`. If it is off when a round needs revealing, that round's bond goes to the bettors. | Any small VPS. |

USDC is Arc's gas token, so there is nothing else to buy for Arc.

## 1. Check the Arc mainnet details

The defaults are chain id **5042**, RPC `https://rpc.mainnet.arc.io`, explorer `https://explorer.arc.io` and USDC at `0x3600000000000000000000000000000000000000`. **Confirm them on <https://docs.arc.io> before deploying**, and override any that differ in `.env`:

```bash
ARC_MAINNET_RPC_URL=https://rpc.mainnet.arc.io
ARC_MAINNET_CHAIN_ID=5042
ARC_MAINNET_EXPLORER_URL=https://explorer.arc.io
USDC_ADDRESS=0x3600000000000000000000000000000000000000
```

The deploy script refuses to continue if the RPC reports a different chain id, or if the token isn't a 6-decimal token called `USDC`.

## 2. Fill in `.env`

```bash
NETWORK=arc-mainnet
DEPLOYER_PRIVATE_KEY=0x...        # owner
HOUSE_PRIVATE_KEY=0x...           # house (different key)
CONFIRM_MAINNET=1

# Safety caps (USDC). Mainnet defaults: 10 per bet, 5 per tip. Raise later with arena:admin.
MAX_BET_USDC=10
MAX_TIP_USDC=5

# Walrus mainnet via Morse
STORAGE=morse
MORSE_NETWORK=mainnet
MORSE_ALLOW_MAINNET=1
SUI_PRIVATE_KEY=suiprivkey1...
```

`.env` is gitignored. Never commit it, and never paste keys into chat or issues.

## 3. Create the Morse publication on Walrus mainnet (once)

```bash
npm run morse:setup
```

Paste the printed `MORSE_PUBLICATION_ID` and `MORSE_PUBLISHER_CAP_ID` into `.env`. Testnet ids do not work on mainnet.

## 4. Deploy the arena

You can deploy on Arc before setting up Sui and Walrus: the deploy only touches Arc. First see what it will cost at today's gas price. This sends nothing:

```bash
DRY_RUN=1 npm run deploy:arc-mainnet
```

It prints the estimated cost and the deployer's balance. The real deploy also refuses to start if the deployer can't pay for all of it, so a deploy never stops halfway for lack of gas.

```bash
npm run deploy:arc-mainnet
```

It deploys `Sealbreak`, registers the house, sets the coaching rules, turns on the caps and writes:

- `contracts/deployments/arc-mainnet.json`: the addresses, deploy block, house and owner. Commit this file so others can verify rounds.
- `web/.env.mainnet.local`: the settings for the mainnet website build.

Check the result:

```bash
npm run arena:admin -- --network arcMainnet
```

## 5. Run the house

```bash
npm run house
```

Leave it running. It keeps rounds open, schedules the random pick when betting closes and reveals each round.

**Back up `runner/.house/` regularly.** It holds the secret key for each sealed round. If you lose it before a reveal, that round can't be revealed: everyone gets a refund and the house loses its bond.

## 6. Build and host the website

```bash
npm run build:mainnet
```

Upload `web/dist/` to any static host (Vercel, Netlify, Cloudflare Pages), or publish it on Walrus itself:

```bash
npm run site:publish
```

That runs the Walrus `site-builder` CLI (`site-builder --context mainnet deploy web/dist --epochs 5`; set `SITE_EPOCHS` to change it). It needs `site-builder` installed and configured with a Sui wallet holding SUI for gas and WAL for storage; it prints the site's object ID and a `wal.app` link. Copy the object ID it writes into `web/dist/ws-resources.json` over to `web/public/ws-resources.json` so the next publish updates the same site. A custom domain like `sealbreak.growtendril.xyz` can still point at a normal static host; the Walrus Site is a second, fully decentralized copy.

Players can then:

- try it with play money (practice mode, no wallet needed),
- play with a guest wallet kept in their browser (they fund it by sending USDC on Arc to its address),
- or connect MetaMask or Rabby.

Bets and tips are a single transaction (permit) when the wallet supports it, and fall back to approve + bet otherwise.

## 7. Prove it works (for the demo)

1. Open a round, place a small bet from a second wallet, and add a coaching tip.
2. Wait for betting to close and the house to reveal.
3. Show the round page: "✅ Fair and verified", then **See proof** for the full list of checks.
4. Collect your winnings from **My bets → Collect all**.
5. Verify from the command line, trusting only Arc and Walrus:
   ```bash
   NETWORK=arc-mainnet npm run verify -- 1
   ```
6. Show the transactions on the Arc explorer and the blobs on Walruscan (`https://walruscan.com/mainnet/blob/<id>`).
7. Open the **Walrus** page and click **Verify all**: your browser re-encodes every stored blob and checks its Walrus blob ID. `npm run verify` prints the same proof ("✅ WALRUS: every byte read matches its Walrus blob ID").
8. Check the house log once: if Morse ever returned a blob ID that differs from the one Sealbreak computes locally, the house prints a `⚠ Walrus returned blob ID … but these bytes encode to …` warning. You should never see it.

## Emergency controls

All of these need the owner key:

```bash
ACTION=pause   npm run arena:admin -- --network arcMainnet
```

```bash
ACTION=unpause npm run arena:admin -- --network arcMainnet
```

```bash
ACTION=caps MAX_BET_USDC=25 MAX_TIP_USDC=5 npm run arena:admin -- --network arcMainnet
```

Pausing stops new bets, tips and rounds. It never blocks money going out: picks, reveals, claims, refunds, cancels and tip withdrawals keep working, so a pause can't trap anyone's funds.

If the house key leaks, pause, then register a new house with `setHouse(new, true)` and revoke the old one with `setHouse(old, false)`. Rounds the old house already opened still reveal or refund normally.

## Known limits

- **The house sees all five results before betting opens.** The random pick means it can't know which one counts, but a dishonest house could replay matches until it gets a lopsided bundle. The fighters' public history makes that visible over time; it isn't prevented on-chain.
- **Unaudited contract.** It has unit tests and a randomized solvency test (28 contract tests), but no audit. Keep caps low.
- **Pick timing.** If nobody finalizes the pick within 256 blocks of scheduling it, the round can only be cancelled (full refunds). The house does this automatically; anyone can call `draw` too.
