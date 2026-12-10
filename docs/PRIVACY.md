# Privacy

Sealbreak settles in public on Arc, so it can't hide that a bet happened. What it can do is avoid leaking anything beyond that, and make it easy for players to keep their identity apart from their activity. This page lists what is public, what the app does about it today, and what Sui and Walrus offer for later.

## What is public

| Data | Where | Who can see it |
|---|---|---|
| Your address, each bet's outcome and amount, claims | Arc | anyone |
| Coaching tip text and stake | Arc, and the round card on Walrus | anyone |
| Round card, sealed bundle, fighter journals | Walrus | anyone (the bundle is encrypted until reveal) |
| Which model played a fighter | sealed bundle | only after the reveal |

The web app itself keeps no server-side data: it is static files. Your guest wallet key, last connected address and settings stay in this browser's `localStorage`; market data is cached in memory for the session. A receipt link contains the bettor's address, and the receipt page says so.

## What the app does today

These work without any contract change.

* **No third-party requests.** Fonts are bundled with the site (no Google Fonts), and the only hosts the app talks to are the Arc RPC and the Walrus aggregator.
* **Your own endpoints.** The Privacy page lets you set your own Arc RPC and Walrus aggregator (for example a node you run, or one behind a VPN). They are stored only in this browser.
* **Privacy mode.** The eye button in the nav blurs balances, stakes, payouts and addresses until you hover them. Useful for screen sharing and streaming.
* **Pseudonyms.** Other players are shown as a stable name (for example *Amber Otter 3f*) instead of a raw address. It is derived from the address, so it is a display convenience, not anonymity.
* **Fresh guest wallets.** One click makes a new guest wallet so a session doesn't link to an earlier one. Withdraw or back up the old one first.
* **Hidden models.** Fighter models stay sealed until the reveal (see [ARCHITECTURE.md](ARCHITECTURE.md)).

None of this makes Arc activity anonymous. An address that was funded from an exchange account can still be linked to its owner.

## What Sui and Walrus offer

Researched December 2026. Status changes quickly; check the sources.

### Seal (mainnet)

Seal is Mysten Labs' threshold encryption service. Data is encrypted to an identity; key servers release decryption shares only if an access policy, written in Move on Sui, approves the request (they check it with a Sui dry run). Encrypted data is usually stored on Walrus. Seal is on mainnet with independent key servers; a decentralised key server is on testnet.

**Fit for Sealbreak: private coaching tips.** Today a tip's text is public the moment it is staked, so rival coaches can read it and bet against it. With Seal:

1. The coach encrypts the tip with a policy that allows the house now and anyone after the round's reveal.
2. The ciphertext goes to Walrus; the tip on Arc becomes `seal:<blobId>` with the same stake.
3. The house decrypts it to brief the fighter; after the reveal anyone can decrypt and check it.

The bets, the stake and the commitment scheme stay as they are. What it needs: a small Move policy on Sui, a Sui key for each coach (or a sponsored transaction), and paid mainnet key servers.

**Fit for Sealbreak: time-locked bundles.** A time-lock policy would let anyone decrypt a sealed bundle after the reveal deadline, so a missing house couldn't keep a round sealed. The bond already covers that case, so this is lower priority.

### Nautilus (testnet)

Nautilus runs off-chain code in a trusted execution environment (AWS Nitro Enclaves) and lets Sui contracts check the enclave's attestation. If the house played the matches inside an enclave and the card carried the attestation, the house itself would no longer know the five results. That removes the main remaining trust assumption (see [SECURITY.md](SECURITY.md)). It is the most valuable item on this list and the largest change.

### zkLogin (mainnet)

zkLogin gives a Sui address from an OAuth login without linking the two on chain. It is Sui-only, so it can't sign Arc bets; it would matter if coaching moved to Seal and coaches needed a Sui identity.

### Confidential transactions (announced)

Sui has announced confidential transfers for 2026. They would hide amounts on Sui, not on Arc, so they don't change Sealbreak's bets.

### Sources

* Seal mainnet launch: <https://www.mystenlabs.com/blog/seal-mainnet-launch-privacy-access-control>
* Seal docs: <https://seal.mystenlabs.com/> and <https://docs.sui.io/sui-stack/seal/sui-stack-seal>
* Decentralised Seal key server (testnet): <https://www.sui.io/blog/introducing-decentralized-seal-key-server-testnet>
* Seal with Walrus: <https://www.walrus.xyz/blog/seal-decentralized-storage-encryption>
* zkLogin: <https://docs.sui.io/sui-stack/zklogin-integration/>
* Nautilus: <https://suiscan.xyz/mainnet/news/944>
* Sui confidential transactions: <https://coinscreamer.com/sui-network-confidential-transactions-2026/>
