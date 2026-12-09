const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture, mine } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const USDC = (n) => ethers.parseUnits(String(n), 6);
const VOID = 255;
const DOMAIN = ethers.keccak256(ethers.toUtf8Bytes("SEALED_ARENA_V2"));
const fid = (s) => ethers.encodeBytes32String(s);

function commit(outcomes, key, transcriptHash) {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint8[]", "bytes32", "bytes32"], [DOMAIN, outcomes, key, transcriptHash]),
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

const FIGHTERS = [fid("grinder"), fid("oracle")];

async function params(o = {}) {
  const now = await time.latest();
  const bettingEndsAt = o.bettingEndsAt ?? now + 3600;
  return {
    commitment: o.commitment ?? ethers.id("x"),
    numOutcomes: o.numOutcomes ?? 3,
    numMatches: o.numMatches ?? 1,
    bettingEndsAt,
    revealDeadline: o.revealDeadline ?? bettingEndsAt + 3600,
    feeBps: o.feeBps ?? 200,
    bond: o.bond ?? USDC(10),
    cardBlobId: o.cardBlobId ?? "card-blob",
    sealedBlobId: o.sealedBlobId ?? "sealed-blob",
    fighterIds: o.fighterIds ?? FIGHTERS,
    tipIds: o.tipIds ?? [],
  };
}

/** Open a round sealing `outcomes` (one per match). */
async function openRound(ctx, o = {}) {
  const outcomes = o.outcomes ?? [1];
  const key = ethers.hexlify(ethers.randomBytes(32));
  const transcriptHash = ethers.hexlify(ethers.randomBytes(32));
  const p = await params({ ...o, numMatches: outcomes.length, commitment: commit(outcomes, key, transcriptHash) });
  await ctx.arena.connect(ctx.house).createRound(p);
  const id = await ctx.arena.roundCount();
  return { id, key, transcriptHash, outcomes, ...p };
}

describe("SealedArena", () => {
  it("matches the commitment scheme used off-chain", async () => {
    const { arena } = await loadFixture(deploy);
    const key = ethers.hexlify(ethers.randomBytes(32));
    const h = ethers.hexlify(ethers.randomBytes(32));
    expect(await arena.computeCommitment([2, 0, 1], key, h)).to.equal(commit([2, 0, 1], key, h));
    expect(await arena.DOMAIN()).to.equal(DOMAIN);
  });

  describe("createRound", () => {
    it("only lets houses create rounds", async () => {
      const ctx = await loadFixture(deploy);
      await expect(ctx.arena.connect(ctx.alice).createRound(await params())).to.be.revertedWithCustomError(ctx.arena, "NotHouse");
    });

    it("validates parameters", async () => {
      const ctx = await loadFixture(deploy);
      const now = await time.latest();
      const h = ctx.arena.connect(ctx.house);
      const bad = [
        { commitment: ethers.ZeroHash },
        { numOutcomes: 1 },
        { numOutcomes: 9 },
        { numMatches: 0 },
        { numMatches: 9 },
        { bettingEndsAt: now - 1 },
        { bettingEndsAt: now + 100, revealDeadline: now + 200 }, // reveal window < 5 min
        { feeBps: 1001 },
        { bond: USDC(4) },
        { cardBlobId: "" },
        { sealedBlobId: "" },
        { numOutcomes: 2, fighterIds: [fid("a"), fid("b"), fid("c")] },
      ];
      for (const o of bad) await expect(h.createRound(await params(o))).to.be.revertedWithCustomError(ctx.arena, "BadParams");
    });

    it("escrows the bond and stores blob ids", async () => {
      const ctx = await loadFixture(deploy);
      const before = await ctx.usdc.balanceOf(ctx.house.address);
      const r = await openRound(ctx, { outcomes: [1, 0, 2] });
      expect(await ctx.usdc.balanceOf(ctx.house.address)).to.equal(before - r.bond);
      const round = await ctx.arena.getRound(r.id);
      expect(round.cardBlobId).to.equal("card-blob");
      expect(round.sealedBlobId).to.equal("sealed-blob");
      expect(round.numMatches).to.equal(3);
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

  describe("reveal (single match)", () => {
    it("cannot reveal while betting is open, or with a wrong key/outcome", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx);
      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BettingStillOpen");
      await time.increaseTo(r.bettingEndsAt);
      await expect(ctx.arena.reveal(r.id, [0], r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadCommitment");
      await expect(ctx.arena.reveal(r.id, r.outcomes, ethers.ZeroHash, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadCommitment");
      await expect(ctx.arena.reveal(r.id, [7], r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadOutcome");
      await expect(ctx.arena.reveal(r.id, [1, 1], r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadOutcome");
    });

    it("pays winners pro-rata after the house fee, and returns bond+fee to the house", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcomes: [1], feeBps: 200 });
      await ctx.arena.connect(ctx.alice).bet(r.id, 1, USDC(30));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(10));
      await ctx.arena.connect(ctx.carol).bet(r.id, 0, USDC(60));
      await time.increaseTo(r.bettingEndsAt);

      const houseBefore = await ctx.usdc.balanceOf(ctx.house.address);
      // Anyone holding the key can reveal (here: a stranger). A single match needs no draw.
      await expect(ctx.arena.connect(ctx.stranger).reveal(r.id, r.outcomes, r.key, r.transcriptHash))
        .to.emit(ctx.arena, "Revealed")
        .withArgs(r.id, 1, [1], r.key, r.transcriptHash, USDC(2), 0);
      expect(await ctx.usdc.balanceOf(ctx.house.address)).to.equal(houseBefore + r.bond + USDC(2));

      // pool 100, fee 2, distributable 98; alice has 3/4 of winning side
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(73.5));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(24.5));
      expect(await ctx.arena.claimable(r.id, ctx.carol.address)).to.equal(0);

      await expect(ctx.arena.connect(ctx.alice).claim(r.id)).to.changeTokenBalance(ctx.usdc, ctx.alice, USDC(73.5));
      await expect(ctx.arena.connect(ctx.alice).claim(r.id)).to.be.revertedWithCustomError(ctx.arena, "NothingToClaim");
      await expect(ctx.arena.connect(ctx.carol).claim(r.id)).to.be.revertedWithCustomError(ctx.arena, "NothingToClaim");
      await ctx.arena.connect(ctx.bob).claim(r.id);
      expect(await ctx.usdc.balanceOf(await ctx.arena.getAddress())).to.equal(0);
      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "BadStatus");
    });

    it("refunds everyone on a VOID result and takes no fee", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcomes: [VOID] });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
      await ctx.arena.connect(ctx.bob).bet(r.id, 2, USDC(15));
      await time.increaseTo(r.bettingEndsAt);
      await expect(ctx.arena.reveal(r.id, [VOID], r.key, r.transcriptHash))
        .to.emit(ctx.arena, "Revealed")
        .withArgs(r.id, VOID, [VOID], r.key, r.transcriptHash, 0, 0);
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(10));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(15));
    });

    it("refunds everyone when nobody backed the winner", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcomes: [2] });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(15));
      await time.increaseTo(r.bettingEndsAt);
      await ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash);
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(10));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(USDC(15));
    });
  });

  describe("random pick (match bundles)", () => {
    it("needs a scheduled draw, picks from a future block hash, and settles on the picked match", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcomes: [0, 1, 2, 1, 0] });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
      await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(10));
      await ctx.arena.connect(ctx.carol).bet(r.id, 2, USDC(10));
      await expect(ctx.arena.draw(r.id)).to.be.revertedWithCustomError(ctx.arena, "BettingStillOpen");
      await time.increaseTo(r.bettingEndsAt);

      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "DrawNotScheduled");
      // Anyone can schedule the draw.
      const tx = await ctx.arena.connect(ctx.stranger).draw(r.id);
      const drawBlock = (await tx.wait()).blockNumber + 1;
      await expect(tx).to.emit(ctx.arena, "DrawScheduled").withArgs(r.id, drawBlock);

      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "DrawPending");
      // Once the draw block is mined, reveal finalises the pick with its hash.
      const rc = await (await ctx.arena.connect(ctx.stranger).reveal(r.id, r.outcomes, r.key, r.transcriptHash)).wait();
      const hash = (await ethers.provider.getBlock(drawBlock)).hash;
      const pick = Number(BigInt(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint256"], [hash, r.id]))) % 5n);
      const round = await ctx.arena.getRound(r.id);
      expect(round.picked).to.equal(true);
      expect(round.pick).to.equal(pick);
      expect(round.outcome).to.equal(r.outcomes[pick]);
      expect(await ctx.arena.getMatchOutcomes(r.id)).to.deep.equal(r.outcomes.map(BigInt));
      const winner = [ctx.alice, ctx.bob, ctx.carol][r.outcomes[pick]];
      expect(await ctx.arena.claimable(r.id, winner.address)).to.equal(USDC(30 * 0.98));
    });

    it("draw is idempotent once picked and cannot be finalised in the scheduling block", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcomes: [0, 1] });
      await time.increaseTo(r.bettingEndsAt);
      await ctx.arena.draw(r.id);
      await expect(ctx.arena.draw(r.id)).to.be.revertedWithCustomError(ctx.arena, "DrawPending"); // this tx IS the draw block
      await ctx.arena.draw(r.id); // the draw block is now history: finalises
      const { pick } = await ctx.arena.getRound(r.id);
      await mine(3);
      await ctx.arena.draw(r.id); // no-op
      expect((await ctx.arena.getRound(r.id)).pick).to.equal(pick);
      await ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash);
      expect((await ctx.arena.getRound(r.id)).outcome).to.equal(r.outcomes[Number(pick)]);
    });

    it("never re-rolls: a pick left too long expires and the round can only be cancelled", async () => {
      const ctx = await loadFixture(deploy);
      const r = await openRound(ctx, { outcomes: [0, 1, 2] });
      await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
      await time.increaseTo(r.bettingEndsAt);
      await ctx.arena.draw(r.id);
      await mine(300);
      await expect(ctx.arena.draw(r.id)).to.be.revertedWithCustomError(ctx.arena, "DrawExpired");
      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "DrawExpired");
      await time.increaseTo(r.revealDeadline + 1);
      await ctx.arena.cancel(r.id);
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(20)); // stake + whole bond
    });
  });

  describe("coaching", () => {
    it("validates tips and lets coaches withdraw unused ones after the lock", async () => {
      const ctx = await loadFixture(deploy);
      const c = ctx.arena.connect(ctx.alice);
      await expect(c.coach(ethers.ZeroHash, "go", USDC(1))).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await expect(c.coach(fid("oracle"), "", USDC(1))).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await expect(c.coach(fid("oracle"), "x".repeat(141), USDC(1))).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await expect(c.coach(fid("oracle"), "go", USDC(0.5))).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await expect(ctx.arena.connect(ctx.house).coach(fid("oracle"), "go", USDC(1))).to.be.revertedWithCustomError(ctx.arena, "HouseCannotBet");

      await expect(c.coach(fid("oracle"), "Probe the centre first.", USDC(3)))
        .to.emit(ctx.arena, "Coached")
        .withArgs(1, fid("oracle"), ctx.alice.address, USDC(3), "Probe the centre first.");
      const tip = await ctx.arena.getTip(1);
      expect(tip.text).to.equal("Probe the centre first.");
      expect(tip.fighterId).to.equal(fid("oracle"));
      await expect(c.withdrawTip(1)).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await expect(ctx.arena.connect(ctx.bob).withdrawTip(1)).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await time.increase(3600);
      await expect(c.withdrawTip(1)).to.changeTokenBalance(ctx.usdc, ctx.alice, USDC(3));
      await expect(c.withdrawTip(1)).to.be.revertedWithCustomError(ctx.arena, "BadTip");
    });

    it("used tips become bets on their fighter; winning coaches split a share of the fee", async () => {
      const ctx = await loadFixture(deploy);
      await ctx.arena.connect(ctx.alice).coach(fid("oracle"), "Split the board.", USDC(10)); // tip 1 → outcome 1
      await ctx.arena.connect(ctx.carol).coach(fid("oracle"), "Trust the heat.", USDC(30)); // tip 2 → outcome 1
      await ctx.arena.connect(ctx.bob).coach(fid("grinder"), "Be patient.", USDC(20)); // tip 3 → outcome 0
      await ctx.arena.connect(ctx.bob).coach(fid("chaos"), "Unused.", USDC(5)); // tip 4, not in this round

      await expect(openRound(ctx, { outcomes: [1], tipIds: [4] })).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      await expect(openRound(ctx, { outcomes: [1], tipIds: [1, 1] })).to.be.revertedWithCustomError(ctx.arena, "BadTip");
      const r = await openRound(ctx, { outcomes: [1], tipIds: [1, 2, 3], feeBps: 1000 });
      expect(await ctx.arena.getRoundTips(r.id)).to.deep.equal([1n, 2n, 3n]);
      expect((await ctx.arena.getTip(1)).roundId).to.equal(r.id);
      expect((await ctx.arena.getTip(3)).outcome).to.equal(0);
      expect((await ctx.arena.getOutcomePools(r.id))[1]).to.equal(USDC(40));
      expect((await ctx.arena.getCoachPools(r.id))[0]).to.equal(USDC(20));
      await expect(openRound(ctx, { outcomes: [1], tipIds: [1] })).to.be.revertedWithCustomError(ctx.arena, "BadTip"); // already used
      await expect(ctx.arena.connect(ctx.alice).withdrawTip(1)).to.be.revertedWithCustomError(ctx.arena, "BadTip"); // used

      await ctx.arena.connect(ctx.stranger).bet(r.id, 1, USDC(40)); // plain bettor on the same side
      await time.increaseTo(r.bettingEndsAt);
      const houseBefore = await ctx.usdc.balanceOf(ctx.house.address);
      // pool 100, fee 10, coaches get 25% of fee = 2.5, house 7.5
      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash))
        .to.emit(ctx.arena, "Revealed")
        .withArgs(r.id, 1, [1], r.key, r.transcriptHash, USDC(7.5), USDC(2.5));
      expect(await ctx.usdc.balanceOf(ctx.house.address)).to.equal(houseBefore + r.bond + USDC(7.5));
      // winning pool 80, distributable 90
      expect(await ctx.arena.claimable(r.id, ctx.stranger.address)).to.equal(USDC(45));
      expect(await ctx.arena.claimable(r.id, ctx.alice.address)).to.equal(USDC(11.25 + 0.625));
      expect(await ctx.arena.claimable(r.id, ctx.carol.address)).to.equal(USDC(33.75 + 1.875));
      expect(await ctx.arena.claimable(r.id, ctx.bob.address)).to.equal(0);
      for (const s of [ctx.stranger, ctx.alice, ctx.carol]) await ctx.arena.connect(s).claim(r.id);
      // Only tip 4 (5 USDC) remains in the contract.
      expect(await ctx.usdc.balanceOf(await ctx.arena.getAddress())).to.equal(USDC(5));
    });

    it("refunds coaches like bettors when the round is cancelled", async () => {
      const ctx = await loadFixture(deploy);
      await ctx.arena.connect(ctx.alice).coach(fid("oracle"), "Go.", USDC(10));
      const r = await openRound(ctx, { outcomes: [0], tipIds: [1], bond: USDC(10) });
      await time.increaseTo(r.revealDeadline + 1);
      await ctx.arena.cancel(r.id);
      await expect(ctx.arena.connect(ctx.alice).claim(r.id)).to.changeTokenBalance(ctx.usdc, ctx.alice, USDC(20));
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
      await expect(ctx.arena.reveal(r.id, r.outcomes, r.key, r.transcriptHash)).to.be.revertedWithCustomError(ctx.arena, "RevealWindowOver");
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

  it("owner can manage houses, limits and coaching; others cannot", async () => {
    const ctx = await loadFixture(deploy);
    await expect(ctx.arena.connect(ctx.alice).setHouse(ctx.alice.address, true)).to.be.revertedWithCustomError(ctx.arena, "OwnableUnauthorizedAccount");
    await expect(ctx.arena.connect(ctx.alice).setCoaching(1, 1)).to.be.revertedWithCustomError(ctx.arena, "OwnableUnauthorizedAccount");
    await expect(ctx.arena.setCoaching(1, 10_001)).to.be.revertedWithCustomError(ctx.arena, "BadParams");
    await ctx.arena.setCoaching(USDC(2), 5000);
    expect(await ctx.arena.minTip()).to.equal(USDC(2));
    await ctx.arena.setLimits(USDC(2), USDC(0));
    expect(await ctx.arena.minBet()).to.equal(USDC(2));
    await ctx.arena.setHouse(ctx.house.address, false);
    await expect(ctx.arena.connect(ctx.house).createRound(await params({ bond: 0 }))).to.be.revertedWithCustomError(ctx.arena, "NotHouse");
  });
});
