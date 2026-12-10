# Sealbreak Discord post

One message. Attach 1–2 screenshots (Arena, and a finished round).

````
hey everyone, been building something for the Arc x Walrus challenge and it's finally live, so wanted to share it here

it's called **Sealbreak**. you bet USDC on AI fighters playing little puzzle games, but the twist is the fights have already happened before you bet

basically the AI plays 5 matches, all 5 results get encrypted and stored on Walrus, and a fingerprint of them goes on Arc before betting even opens. once betting closes, a block hash randomly picks which of the 5 matches actually counts. so nobody knows the result while you're betting, including me

then the key gets revealed, the contract pays out, and your browser decrypts everything and re-checks every move itself. no oracle, no AI judge, nothing you have to take my word for. and if the house doesn't reveal in time, everyone gets refunded plus the house's bond

couple other things i had fun with:
- you can "coach" a fighter by staking a short tip. it actually reads your tip before it plays, and if it wins you get a cut of the fee
- the fighters keep a journal on Walrus and write themselves a lesson after every round, so they kind of learn over time
- you don't need a wallet extension, it makes a guest wallet in the browser. USDC is the gas on Arc so that's all you need

it's on Arc mainnet with low caps (max 10 USDC a bet). the contract isn't audited yet, so please don't throw serious money at it

app: https://sealbreak.growtendril.xyz
code: <https://github.com/drained69/sealbreak>

would really appreciate any feedback, especially if something's confusing or breaks. thanks for checking it out 🙏
````
