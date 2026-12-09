const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const USDC = (n) => ethers.parseUnits(String(n), 6);
const VOID = 255;
const DOMAIN = ethers.keccak256(ethers.toUtf8Bytes("SEALED_ARENA_V1"));

function commit(outcome, key, transcriptHash) {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "uint8", "bytes32", "bytes32"],
      [DOMAIN, outcome, key, transcriptHash],
    ),
  );
}

async function deploy() {
  const [owner, house, alice, bob, carol, stranger] = await ethers.getSigners();
  const usdc = await ethers.deployContract("MockUSDC");
  const arena = await ethers.deployContract("SealedArena", [await usdc.getAddress(), USDC(1), USDC(5)]);
  await arena.setHouse(house.address, true);
  for (const s of [house, alice, bob, carol, stranger]) {
    await usdc.mint(s.address, USDC(10_000));
    await usdc.connect(s).approve(await arena.getAddress(), ethers.MaxUint256);
  }
  return { owner, house, alice, bob, carol, stranger, usdc, arena };
}

async function openRound(ctx, { outcome = 1, numOutcomes = 3, feeBps = 200, bond = USDC(10) } = {}) {
  const key = ethers.hexlify(ethers.randomBytes(32));
  const transcriptHash = ethers.hexlify(ethers.randomBytes(32));
  const now = await time.latest();
  const bettingEndsAt = now + 3600;
  const revealDeadline = bettingEndsAt + 3600;
  await ctx.arena
    .connect(ctx.house)
    .createRound(commit(outcome, key, transcriptHash), numOutcomes, bettingEndsAt, revealDeadline, feeBps, bond, "card-blob", "sealed-blob");
  const id = await ctx.arena.roundCount();
  return { id, key, transcriptHash, outcome, bettingEndsAt, revealDeadline, bond, feeBps };
}

describe("SealedArena", () => {
  it("matches the commitment scheme used off-chain", async () => {
    const { arena } = await loadFixture(deploy);
    const key = ethers.hexlify(ethers.randomBytes(32));
    const h = ethers.hexlify(ethers.randomBytes(32));
    expect(await arena.computeCommitment(2, key, h)).to.equal(commit(2, key, h));
    expect(await arena.DOMAIN()).to.equal(DOMAIN);
  });

  describe("createRound", () => {
    it("only lets houses create rounds", async () => {
      const ctx = await loadFixture(deploy);
      const now = await time.latest();
      await expect(
        ctx.arena.connect(ctx.alice).createRound(ethers.id("x"), 2, now + 100, now + 1000, 0, USDC(5), "a", "b"),
      ).to.be.revertedWithCustomError(ctx.arena, "NotHouse");
    });

    it("validates parameters", async () => {
      const ctx = await loadFixture(deploy);
      const now = await time.latest();
      const h = ctx.arena.connect(ctx.house);
      const c = ethers.id("x");
      const bad = [
        [ethers.ZeroHash, 2, now + 100, now + 1000, 0, USDC(5), "a", "b"],
        [c, 1, now + 100, now + 1000, 0, USDC(5), "a", "b"],
        [c, 9, now + 100, now + 1000, 0, USDC(5), "a", "b"],
        [c, 2, now - 1, now + 1000, 0, USDC(5), "a", "b"],
        [c, 2, now + 100, now + 200, 0, USDC(5), "a", "b"], // reveal window < 5 min
        [c, 2, now + 100, now + 1000, 1001, USDC(5), "a", "b"],
        [c, 2, now + 100, now + 1000, 0, USDC(4), "a", "b"],
        [c, 2, now + 100, now + 1000, 0, USDC(5), "", "b"],
        [c, 2, now + 100, now + 1000, 0, USDC(5), "a", ""],
      ];
      for (const args of bad) await expect(h.createRound(...args)).to.be.revertedWithCustomError(ctx.arena, "BadParams");
    });

    it("escrows the bond and stores blob ids", async () => {
      const ctx = await loadFixture(deploy);
      const before = await ctx.usdc.balanceOf(ctx.house.address);
      const r = await openRound(ctx);
      expect(await ctx.usdc.balanceOf(ctx.house.address)).to.equal(before - r.bond);
      const round = await ctx.arena.getRound(r.id);
      expect(round.cardBlobId).to.equal("card-blob");
      expect(round.sealedBlobId).to.equal("sealed-blob");
      expect(round.status).to.equal(1);
    });
  });

  describe("betting", () => {
    it("accepts bets until the deadline and tracks pools", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx);
      await expect(ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10)))
        .to.emit(ctx.arena, "BetPlaced")
        .withArgs(r.id, ctx.alice.address, 0, USDC(10));
      await ctx.arena.connect(ctx.alice).bet(r.id, 1, USDC(5));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(20));
      const pools = await ctx.arena.getOutcomePools(r.id);
      expect(pools[0]).to.equal(USDC(10));
      expect(pools[1]).to.equal(USDC(25));
      expect((await ctx.arena.getRound(r.id)).totalPool).to.equal(USDC(35));
      expect((await ctx.arena.getStakes(r.id, ctx.alice.address))[1]).to.equal(USDC(5));

      await time.increaseTo(r.bettingEndsAt);
      await expect(ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(5))).to.be.revertedWithCustomError(ctx.arena, "BettingClosed");
    });

    it("rejects bad outcomes, tiny bets and the house itself", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx);
      await expect(ctx.arena.connect(ctx.alice).bet(r.id, 3, USDC(5))).to.be.revertedWithCustomError(ctx.arena, "BadOutcome");
      await expect(ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(0.5))).to.be.revertedWithCustomError(ctx.arena, "BadParams");
      await expect(ctx.arena.connect(ctx.house).bet(r.id, 0, USDC(5))).to.be.revertedWithCustomError(ctx.arena, "HouseCannotBet");
      await expect(ctx.arena.connect(ctx.alice).bet(999, 0, USDC(5))).to.be.revertedWithCustomError(ctx.arena, "BadStatus");
    });
  });

  describe("reveal", () => {
    it("cannot reveal while betting is open, or with a wrong key/outcome", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx);
      await expect(ctx.arena.reveal(r.id, r.outcome, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BettingStillOpen");
      await time.increaseTo(r.bettingEndsAt);
      await expect(ctx.arena.reveal(r.id, 0, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadCommitment");
      await expect(ctx.arena.reveal(r.id, r.outcome, ethers.ZeroHash, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadCommitment");
      await expect(ctx.arena.reveal(r.id, 7, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadOutcome");
    });

    it("pays winners pro-rata after the house fee, and returns bond+fee to the house", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcome: 1, feeBps: 200 });
      await ctx.arena.connect(ctx.alice).bet(r.id, 1, USDC(30));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(10));
      await ctx.arena.connect(ctx.carol).bet(r.id, 0, USDC(60));
      await time.increaseTo(r.bettingEndsAt);

      const houseBefore = await ctx.usdc.balanceOf(ctx.house.address);
      // Anyone holding the key can reveal (here: a stranger).
      await expect(ctx.arena.connect(ctx.stranger).reveal(r.id, r.outcome, r.key, r.transcriptHash))
        .to.emit(ctx.arena, "Revealed")
        .withArgs(r.id, 1, r.key, r.transcriptHash, USDC(2));
      expect(await ctx.usdc.balanceOf(ctx.house.address)).to.equal(houseBefore + r.bond + USDC(2));

      // pool 100, fee 2, distributable 98; alice has 3/4 of winning side
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(73.5));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(24.5));
      expect(await ctx.arena.claimable(r.id, ctx.carol.address)).to.equal(0);

      await expect(ctx.arena.connect(ctx.alice).claim(r.id)).to.changeTokenBalance(ctx.usdc, ctx.alice, USDC(73.5));
      await expect(ctx.arena.connect(ctx.alice).claim(r.id)).to.be.revertedWithCustomError(ctx.arena, "NothingToClaim");
      await expect(ctx.arena.connect(ctx.carol).claim(r.id)).to.be.revertedWithCustomError(ctx.arena, "NothingToClaim");
      await ctx.arena.connect(ctx.bob).claim(r.id);
      // contract is left holding nothing for this round
      expect(await ctx.usdc.balanceOf(await ctx.arena.getAddress())).to.equal(0);
      await expect(ctx.arena.reveal(r.id, r.outcome, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadStatus");
    });

    it("refunds everyone on a draw (VOID) and takes no fee", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcome: VOID });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
      await ctx.arena.connect(ctx.bob).bet(r.id, 2, USDC(15));
      await time.increaseTo(r.bettingEndsAt);
      await expect(ctx.arena.reveal(r.id, VOID, r.key, r.transcriptHash)).to.emit(ctx.arena, "Revealed").withArgs(r.id, VOID, r.key, r.transcriptHash, 0);
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(10));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(15));
    });

    it("refunds everyone when nobody backed the winner", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcome: 2 });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(15));
      await time.increaseTo(r.bettingEndsAt);
      await ctx.arena.reveal(r.id, r.outcome, r.key, r.transcriptHash);
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(10));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(15));
    });
  });

  describe("cancel", () => {
    it("slashes the bond to bettors if the house never reveals", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { bond: USDC(20) });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(30));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(10));
      await time.increaseTo(r.bettingEndsAt);
      await expect(ctx.arena.cancel(r.id)).to.be.revertedWithCustomError(ctx.arena, "RevealWindowOpen");
      await time.increaseTo(r.revealDeadline + 1);
      await expect(ctx.arena.reveal(r.id, r.outcome, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "RevealWindowOver");
      await expect(ctx.arena.connect(ctx.stranger).cancel(r.id)).to.emit(ctx.arena, "Cancelled");
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(45));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(15));
      await ctx.arena.connect(ctx.alice).claim(r.id);
      await ctx.arena.connect(ctx.bob).claim(r.id);
      expect(await ctx.usdc.balanceOf(await ctx.arena.getAddress())).to.equal(0);
    });

    it("returns the bond to the house when nobody bet", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { bond: USDC(20) });
      const before = await ctx.usdc.balanceOf(ctx.house.address);
      await time.increaseTo(r.revealDeadline + 1);
      await ctx.arena.cancel(r.id);
      expect(await ctx.usdc.balanceOf(ctx.house.address)).to.equal(before + USDC(20));
    });
  });

  it("owner can manage houses and limits; others cannot", async () => {
    const ctx = await loadFixture(deploy);
    await expect(ctx.arena.connect(ctx.alice).setHouse(ctx.alice.address, true)).to.be.revertedWithCustomError(ctx.arena, "OwnableUnauthorizedAccount");
    await ctx.arena.setLimits(USDC(2), USDC(0));
    expect(await ctx.arena.minBet()).to.equal(USDC(2));
    await ctx.arena.setHouse(ctx.house.address, false);
    const now = await time.latest();
    await expect(
      ctx.arena.connect(ctx.house).createRound(ethers.id("x"), 2, now + 100, now + 1000, 0, 0, "a", "b"),
    ).to.be.revertedWithCustomError(ctx.arena, "NotHouse");
  });
});
