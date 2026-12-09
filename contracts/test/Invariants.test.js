const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const DOMAIN = ethers.keccak256(ethers.toUtf8Bytes("SEALED_ARENA_V1"));
const commit = (o, k, h) => ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint8", "bytes32", "bytes32"], [DOMAIN, o, k, h]));

/** Deterministic PRNG so failures are reproducible. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("SealedArena invariants (randomised)", () => {
  it("never pays out more than it holds, across many concurrent rounds and endings", async function () {
    this.timeout(120000);
    const signers = await ethers.getSigners();
    const [owner, house, ...bettors] = signers.slice(0, 12);
    const usdc = await ethers.deployContract("MockUSDC");
    const arena = await ethers.deployContract("SealedArena", [await usdc.getAddress(), 1, 0]);
    const A = await arena.getAddress();
    await arena.setHouse(house.address, true);
    for (const s of [house, ...bettors]) {
      await usdc.mint(s.address, ethers.parseUnits("1000000", 6));
      await usdc.connect(s).approve(A, ethers.MaxUint256);
    }
    const r = rng(42);
    const rounds = [];
    for (let i = 0; i < 12; i++) {
      const n = 2 + Math.floor(r() * 4);
      const ending = ["win", "win", "void", "nobodyWon", "cancel"][i % 5];
      const key = ethers.hexlify(ethers.randomBytes(32));
      const h = ethers.hexlify(ethers.randomBytes(32));
      const now = await time.latest();
      const bond = BigInt(Math.floor(r() * 5e6));
      await arena.connect(house).createRound(commit(0, key, h), n, now + 1000, now + 2000, Math.floor(r() * 1001), bond, "c", "s");
      rounds.push({ id: await arena.roundCount(), n, ending, key, h, bond, backed: new Set() });
    }
    for (const rd of rounds) {
      for (let b = 0; b < 25; b++) {
        const who = bettors[Math.floor(r() * bettors.length)];
        let o = Math.floor(r() * rd.n);
        if (rd.ending === "nobodyWon" && o === 0) o = 1;
        const amt = BigInt(1 + Math.floor(r() * 50_000_000));
        await arena.connect(who).bet(rd.id, o, amt);
        rd.backed.add(who.address);
      }
    }
    await time.increase(1001);
    for (const rd of rounds) {
      if (rd.ending === "cancel") continue;
      if (rd.ending === "void") {
        // A VOID reveal needs a VOID commitment; this round committed to 0, so it must fail…
        await expect(arena.reveal(rd.id, 255, rd.key, rd.h)).to.be.revertedWithCustomError(arena, "BadCommitment");
      }
      await arena.reveal(rd.id, 0, rd.key, rd.h);
    }
    await time.increase(1001);
    for (const rd of rounds) if (rd.ending === "cancel") await arena.cancel(rd.id);

    let paid = 0n;
    for (const rd of rounds) {
      for (const who of bettors) {
        const c = await arena.claimable(rd.id, who.address);
        if (c > 0n) {
          await arena.connect(who).claim(rd.id);
          paid += c;
          expect(await arena.claimable(rd.id, who.address)).to.equal(0n);
        }
      }
    }
    const left = await usdc.balanceOf(A);
    // Only rounding dust (< 1 micro-USDC per bettor per round) may remain.
    expect(left).to.be.lessThan(BigInt(rounds.length * bettors.length));
    expect(paid).to.be.greaterThan(0n);
  });

  it("a VOID commitment reveals and refunds everyone exactly", async () => {
    const [owner, house, a, b] = await ethers.getSigners();
    const usdc = await ethers.deployContract("MockUSDC");
    const arena = await ethers.deployContract("SealedArena", [await usdc.getAddress(), 1, 0]);
    const A = await arena.getAddress();
    await arena.setHouse(house.address, true);
    for (const s of [house, a, b]) { await usdc.mint(s.address, 10n ** 12n); await usdc.connect(s).approve(A, ethers.MaxUint256); }
    const key = ethers.hexlify(ethers.randomBytes(32)), h = ethers.hexlify(ethers.randomBytes(32));
    const now = await time.latest();
    await arena.connect(house).createRound(commit(255, key, h), 3, now + 100, now + 1000, 1000, 0, "c", "s");
    await arena.connect(a).bet(1, 0, 123_456n);
    await arena.connect(b).bet(1, 2, 7n);
    await time.increase(101);
    await arena.reveal(1, 255, key, h);
    await arena.connect(a).claim(1);
    await arena.connect(b).claim(1);
    expect(await usdc.balanceOf(A)).to.equal(0n);
  });
});
