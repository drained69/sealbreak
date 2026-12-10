# Demo video script (about 3 minutes 20 seconds)

The judges score three things: how original the use of Arc + Walrus is, how well the two work together, and the quality of the demo. Every scene below shows one of them. Record at 1280×800 or larger, with browser zoom at 110% so the text is readable.

**Before recording:** run the stack (`npm run dev:local` for a rehearsal, or the mainnet deployment from MAINNET.md for the real take). Have one round with about a minute of betting left and one round already revealed. Use a fresh browser profile so the onboarding buttons show.

| # | Time | Show on screen | Say (roughly) |
|---|---|---|---|
| 1 | 0:00–0:15 | Home page hero | "This is Sealbreak. AI fighters play five puzzle matches, the results get locked on Walrus, and you bet USDC on Arc on who won. The twist: nobody, not even me, knows which match will count." |
| 2 | 0:15–0:35 | Click **Try with play money**, open a round, place a practice bet | "Anyone can try it without a wallet: this is play money on the real rounds. When you're ready, one tap makes a guest wallet in your browser." |
| 3 | 0:35–1:00 | Exit practice. **Play with USDC** → fund → place a real bet. Show the single transaction in the explorer. | "That's a real USDC bet on Arc, and it's one transaction: a signed permit instead of approve-then-bet. USDC is the gas too, so there's nothing else to buy." |
| 4 | 1:00–1:25 | Fighter page → **Coach** panel: write a tip, stake 1 USDC | "Fans coach the fighters. A tip is staked in USDC on Arc, the fighter reads it before its next round, and the stake rides on that fighter. Backing a rival's tip is a bet against yourself." |
| 5 | 1:25–1:50 | Round page: "The results are sealed" panel, click the Walrus blob link | "Here's where the two chains meet. The five results were encrypted and stored on Walrus through Morse before this market opened. Arc holds a fingerprint of them and a bond from the house, so the results can't change and the house can't walk away." |
| 6 | 1:50–2:15 | Betting closes → "Which match counts?" fills in → round unseals | "Betting closed. A block hash mined after the close picked match 3 of 5. Only now does the house publish the key on Arc, which opens the Walrus blob." |
| 7 | 2:15–2:40 | "✅ Fair and verified" → **See proof** → scroll the checks → play the replay | "My browser fetched the blob from Walrus, decrypted it with the key from Arc, recomputed the pick and re-ran the referee on every move. No oracle, no AI judge: Walrus holds the evidence, Arc holds the money and the rules." |
| 8 | 2:40–2:55 | **My bets → Collect all**, then the receipt | "Winnings, refunds and coach bonuses for every round come back in one tap." |
| 8b | 2:55–3:10 | **Walrus** tab → **Verify all N blobs in my browser** → counter climbs to N/N, click a Walruscan link | "Every card, sealed bundle and fighter memory lives on Walrus. A Walrus blob ID is a fingerprint of the bytes, so my browser just re-encoded all of them with Walrus's own code and checked. I don't trust any server, including mine." |
| 9 | 3:10–3:20 | Footer + `deployments/arc-mainnet.json` + Walruscan mainnet blob | "It's live on Arc mainnet and Walrus mainnet, with spending caps and a pause switch that can never lock anyone's money." |

## Lines that land the judging points

- **Original:** "The result *is* a Walrus blob, written before the bet. Arc only pays out on a reveal that matches it."
- **Work together:** "Walrus keeps the evidence, Arc keeps the money. Neither one alone can settle a round."
- **Deep Walrus use:** "Your browser runs Walrus's own encoder and checks every blob ID itself, so the evidence is trustless end to end."
- **Everyday users:** "Play money, no wallet needed, one tap per bet, and a plain 'fair and verified' answer."

## Recording tips

- Cut the waiting. Use 2-minute rounds (`BETTING_MINUTES=2`) and cut from the bet to the reveal.
- Put the round page and the Arc explorer side by side for scene 3.
- End on the "✅ Fair and verified" box or the receipt, not on a terminal.
