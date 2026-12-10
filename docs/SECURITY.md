# Security

## Status

* **The contract is unaudited.** It has 28 tests, including randomised solvency runs that must never pay out more than the contract holds, but nobody independent has reviewed it.
* **Real money is regulated.** Betting on outcomes with real money is regulated or banned in many places. Check the rules where you and your players are before opening it to the public.
* **Keep the caps low.** Mainnet defaults are 10 USDC per bet and 5 USDC per tip. Change them with `npm run arena:admin`.

## Trust model

What the contract and the public record guarantee:

* **The house can't change a result after bets.** The commitment to all five results is on Arc before the first bet.
* **The house can't lie about play.** Anyone can re-judge every move from the revealed seeds.
* **The house can't choose the deciding match.** A block hash mined after betting closes picks it, and an expired pick is never re-rolled.
* **The house can't hold funds.** If it misses the reveal deadline, anyone can cancel and bettors get their stakes back plus the house bond.
* **The house can't fake coaching.** Every tip on the card is checked against the text and stake stored on Arc.
* **The house address can't bet or coach.**
* **Pausing stops money going in, never coming out.** Claims and refunds always work.

What it doesn't guarantee:

* **The house knows all five results.** When they split (say 3–2), an insider only knows the odds. When one fighter wins all five, the house knows the answer, and since AI play can't be reproduced, a dishonest house could replay bundles until it got a one-sided one. The bond, the public rate of one-sided bundles and the no-betting rule limit this but don't remove it. Running matches in a TEE (see [PRIVACY.md](PRIVACY.md), Nautilus) would.
* **Only the house can unseal before the deadline.** If it disappears, the bond goes to bettors, but the round's matches are never shown.
* **Guest wallets live in the browser.** Anyone with access to that browser profile can spend them, and clearing site data deletes them. Back up the key and keep small amounts there.
* **Morse blobs are deletable.** The card pins each sealed bundle's sha256, so any surviving copy still verifies.

## Keys

| Key | Holds | Advice |
|---|---|---|
| Owner (`DEPLOYER_PRIVATE_KEY`) | pause, caps | keep offline after deploy; ideally a different key from the house |
| House (`HOUSE_PRIVATE_KEY`) | opens and reveals rounds, posts bonds | a hot key on the server; fund only what bonds need |
| Sui (`SUI_PRIVATE_KEY`) | pays Walrus storage | a little SUI and WAL |
| Round keys (`runner/.house/`) | unseal rounds | back up; losing them forfeits each open round's bond |

`.env` and `.env.*.local` are gitignored. Never commit them or paste keys into issues or chat.

## Reporting a problem

Please report vulnerabilities privately through GitHub's security advisory form on this repository rather than in a public issue.
