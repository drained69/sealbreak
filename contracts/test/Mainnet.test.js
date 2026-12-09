const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture, mine } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const USDC = (n) => ethers.parseUnits(String(n), 6);
const DOMAIN = ethers.keccak256(ethers.toUtf8Bytes("SEALED_ARENA_V2"));
const fid = (s) => ethers.encodeBytes32String(s);
const commit = (o, k, h) => ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint8[]", "bytes32", "bytes32"], [DOMAIN, o, k, h]));

async function deploy() {
  const [owner, house, alice, bob] = await ethers.getSigners();
  const usdc = await ethers.deployContract("MockUSDC");
  const arena = await ethers.deployContract("SealedArena", [await usdc.getAddress(), USDC(1), 0]);
  await arena.setHouse(house.address, true);
  for (const s of [house, alice, bob]) await usdc.mint(s.address, USDC(1000));
  await usdc.connect(house).approve(await arena.getAddress(), ethers.MaxUint256);
  return { owner, house, alice, bob, usdc, arena };
}

async function open(ctx, outcomes = [0]) {
  const key = ethers.hexlify(ethers.randomBytes(32)), h = ethers.hexlify(ethers.randomBytes(32));
  const now = await time.latest();
  await ctx.arena.connect(ctx.house).createRound({
    commitment: commit(outcomes, key, h), numOutcomes: 3, numMatches: outcomes.length, bettingEndsAt: now + 600, revealDeadline: now + 1200,
    feeBps: 0, bond: 0, cardBlobId: "c", sealedBlobId: "s", fighterIds: [fid("a"), fid("b")], tipIds: [],
  });
  return { id: await ctx.arena.roundCount(), key, h, outcomes, end: now + 600 };
}

async function sign(ctx, who, amount, deadline) {
  const token = ctx.usdc;
  const domain = { name: await token.name(), version: "2", chainId: (await ethers.provider.getNetwork()).chainId, verifyingContract: await token.getAddress() };
  const types = { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] };
  const sig = await who.signTypedData(domain, types, { owner: who.address, spender: await ctx.arena.getAddress(), value: amount, nonce: await token.nonces(who.address), deadline });
  return ethers.Signature.from(sig);
}

describe("SealedArena mainnet features", () => {
  it("betWithPermit: one transaction, no prior approve", async () => {
    const ctx = await loadFixture(deploy);
    const r = await open(ctx);
    const deadline = (await time.latest()) + 3600;
    const sig = await sign(ctx, ctx.alice, USDC(5), deadline);
    expect(await ctx.usdc.allowance(ctx.alice.address, await ctx.arena.getAddress())).to.equal(0);
    await expect(ctx.arena.connect(ctx.alice).betWithPermit(r.id, 1, USDC(5), deadline, sig.v, sig.r, sig.s))
      .to.emit(ctx.arena, "BetPlaced").withArgs(r.id, ctx.alice.address, 1, USDC(5));
    expect((await ctx.arena.getStakes(r.id, ctx.alice.address))[1]).to.equal(USDC(5));
  });

  it("a front-run permit doesn't block the bet; a bad permit without allowance reverts", async () => {
    const ctx = await loadFixture(deploy);
    const r = await open(ctx);
    const deadline = (await time.latest()) + 3600;
    const sig = await sign(ctx, ctx.alice, USDC(5), deadline);
    // Someone copies the signature from the mempool and submits the permit first.
    await ctx.usdc.connect(ctx.bob).permit(ctx.alice.address, await ctx.arena.getAddress(), USDC(5), deadline, sig.v, sig.r, sig.s);
    await ctx.arena.connect(ctx.alice).betWithPermit(r.id, 0, USDC(5), deadline, sig.v, sig.r, sig.s);
    expect((await ctx.arena.getStakes(r.id, ctx.alice.address))[0]).to.equal(USDC(5));
    // Bob signs for less than he bets: the permit fails silently and transferFrom has no allowance.
    const bad = await sign(ctx, ctx.bob, USDC(1), deadline);
    await expect(ctx.arena.connect(ctx.bob).betWithPermit(r.id, 0, USDC(5), deadline, bad.v, bad.r, bad.s)).to.be.reverted;
  });

  it("coachWithPermit stakes a tip without approve", async () => {
    const ctx = await loadFixture(deploy);
    const deadline = (await time.latest()) + 3600;
    const sig = await sign(ctx, ctx.alice, USDC(2), deadline);
    await expect(ctx.arena.connect(ctx.alice).coachWithPermit(fid("a"), "Split it.", USDC(2), deadline, sig.v, sig.r, sig.s))
      .to.emit(ctx.arena, "Coached").withArgs(1, fid("a"), ctx.alice.address, USDC(2), "Split it.");
  });

  it("caps bets and tips when set", async () => {
    const ctx = await loadFixture(deploy);
    await expect(ctx.arena.connect(ctx.alice).setCaps(1, 1)).to.be.revertedWithCustomError(ctx.arena, "OwnableUnauthorizedAccount");
    await ctx.arena.setCaps(USDC(10), USDC(5));
    const r = await open(ctx);
    await ctx.usdc.connect(ctx.alice).approve(await ctx.arena.getAddress(), ethers.MaxUint256);
    await expect(ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(11))).to.be.revertedWithCustomError(ctx.arena, "BadParams");
    await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
    await expect(ctx.arena.connect(ctx.alice).coach(fid("a"), "x", USDC(6))).to.be.revertedWithCustomError(ctx.arena, "BadTip");
    await ctx.arena.connect(ctx.alice).coach(fid("a"), "x", USDC(5));
    await ctx.arena.setCaps(0, 0);
    await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(100));
  });

  it("pause stops new money in, never money out", async () => {
    const ctx = await loadFixture(deploy);
    const r = await open(ctx, [0, 1]);
    await ctx.usdc.connect(ctx.alice).approve(await ctx.arena.getAddress(), ethers.MaxUint256);
    await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
    await ctx.arena.connect(ctx.alice).bet(r.id, 1, USDC(10));
    await ctx.arena.connect(ctx.alice).coach(fid("a"), "tip", USDC(1));
    await expect(ctx.arena.connect(ctx.alice).pause()).to.be.revertedWithCustomError(ctx.arena, "OwnableUnauthorizedAccount");
    await ctx.arena.pause();
    await expect(ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(1))).to.be.revertedWithCustomError(ctx.arena, "EnforcedPause");
    await expect(ctx.arena.connect(ctx.alice).coach(fid("a"), "x", USDC(1))).to.be.revertedWithCustomError(ctx.arena, "EnforcedPause");
    await expect(open(ctx)).to.be.revertedWithCustomError(ctx.arena, "EnforcedPause");
    // Picks, reveals, claims and tip withdrawals still work while paused.
    await time.increaseTo(r.end);
    await ctx.arena.draw(r.id);
    await mine(1);
    await ctx.arena.reveal(r.id, r.outcomes, r.key, r.h);
    await ctx.arena.connect(ctx.alice).claim(r.id);
    await time.increase(3600);
    await ctx.arena.connect(ctx.alice).withdrawTip(1);
    await ctx.arena.unpause();
    await open(ctx);
  });

  it("claimMany collects several rounds in one transfer and skips empty ones", async () => {
    const ctx = await loadFixture(deploy);
    const a = await open(ctx, [0]), b = await open(ctx, [1]), c = await open(ctx, [2]);
    await ctx.usdc.connect(ctx.alice).approve(await ctx.arena.getAddress(), ethers.MaxUint256);
    await ctx.usdc.connect(ctx.bob).approve(await ctx.arena.getAddress(), ethers.MaxUint256);
    for (const r of [a, b, c]) await ctx.arena.connect(ctx.alice).bet(r.id, 0, USDC(10));
    for (const r of [a, b, c]) await ctx.arena.connect(ctx.bob).bet(r.id, 1, USDC(10));
    await time.increaseTo(c.end);
    for (const r of [a, b, c]) await ctx.arena.reveal(r.id, r.outcomes, r.key, r.h);
    // Alice: wins a (20), loses b, refund c (nobody backed 2: 10). Bob: wins b (20), refund c (10).
    await expect(ctx.arena.connect(ctx.alice).claimMany([a.id, b.id, c.id])).to.changeTokenBalance(ctx.usdc, ctx.alice, USDC(30));
    await expect(ctx.arena.connect(ctx.alice).claimMany([a.id, b.id, c.id])).to.be.revertedWithCustomError(ctx.arena, "NothingToClaim");
    await expect(ctx.arena.connect(ctx.bob).claimMany([a.id, b.id, c.id, b.id])).to.changeTokenBalance(ctx.usdc, ctx.bob, USDC(30));
    expect(await ctx.usdc.balanceOf(await ctx.arena.getAddress())).to.equal(0);
  });
});
