const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, mine } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const DOMAIN = ethers.keccak256(ethers.toUtf8Bytes("SEALED_ARENA_V2"));
const commit = (outcomes, k, h) =>
  ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint8[]", "bytes32", "bytes32"], [DOMAIN, outcomes, k, h]));
const fid = (s) => ethers.encodeBytes32String(s);

/** Deterministic PRNG so failures are reproducible. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

async function setup() {
  const signers = await ethers.getSigners();
  const [, house, ...people] = signers.slice(0, 12);
  const usdc = await ethers.deployContract("MockUSDC");
  const arena = await ethers.deployContract("SealedArena", [await usdc.getAddress(), 1, 0]);
  const A = await arena.getAddress();
  await arena.setHouse(house.address, true);
  await arena.setCoaching(1, 2500);
  for (const s of [house, ...people]) {
    await usdc.mint(s.address, ethers.parseUnits("1000000", 6));
    await usdc.connect(s).approve(A, ethers.MaxUint256);
  }
  return { house, people, usdc, arena, A };
}

describe("SealedArena invariants (randomised)", () => {
  for (const seed of [42, 7, 2026]) {
    it(`never pays out more than it holds: bundles, picks, coaches, every ending (seed ${seed})`, async function () {
      this.timeout(180000);
      const { house, people, usdc, arena, A } = await setup();
      const r = rng(seed);
      const pickOne = (a) => a[Math.floor(r() * a.length)];
      const FIGHTERS = ["a", "b", "c", "d", "e"].map(fid);

      // Coaches tip fighters up front; some tips will be used, some withdrawn, some left waiting.
      const tips = [];
      for (let i = 0; i < 30; i++) {
        const who = pickOne(people);
        const f = Math.floor(r() * FIGHTERS.length);
        await arena.connect(who).coach(FIGHTERS[f], `tip ${i}`, BigInt(1 + Math.floor(r() * 20_000_000)));
        tips.push({ id: BigInt(i + 1), f, used: false });
      }

      const rounds = [];
      for (let i = 0; i < 10; i++) {
        const fighters = 2 + Math.floor(r() * 3); // 2-4 fighters, +1 draw outcome
        const n = fighters + 1;
        const numMatches = 1 + Math.floor(r() * 5);
        const ending = ["reveal", "reveal", "reveal", "cancel", "expire"][i % 5];
        const outcomes = Array.from({ length: numMatches }, () => (r() < 0.1 ? 255 : Math.floor(r() * n)));
        const key = ethers.hexlify(ethers.randomBytes(32));
        const h = ethers.hexlify(ethers.randomBytes(32));
        const ids = FIGHTERS.slice(0, fighters);
        const tipIds = tips.filter((t) => !t.used && t.f < fighters && r() < 0.4).slice(0, 6);
        tipIds.forEach((t) => (t.used = true));
        const now = await time.latest();
        await arena.connect(house).createRound({
          commitment: commit(outcomes, key, h), numOutcomes: n, numMatches, bettingEndsAt: now + 1000, revealDeadline: now + 2000,
          feeBps: Math.floor(r() * 1001), bond: BigInt(Math.floor(r() * 5e6)), cardBlobId: "c", sealedBlobId: "s",
          fighterIds: ids, tipIds: tipIds.map((t) => t.id),
        });
        rounds.push({ id: await arena.roundCount(), n, numMatches, outcomes, ending, key, h });
      }
      for (const rd of rounds) {
        for (let b = 0; b < 20; b++) await arena.connect(pickOne(people)).bet(rd.id, Math.floor(r() * rd.n), BigInt(1 + Math.floor(r() * 50_000_000)));
      }
      await time.increase(1001);
      for (const rd of rounds) if (rd.ending !== "cancel") await arena.draw(rd.id);
      await mine(1);
      for (const rd of rounds) if (rd.ending === "reveal") await arena.connect(pickOne(people)).reveal(rd.id, rd.outcomes, rd.key, rd.h);
      await mine(300); // any unread draw is now expired
      for (const rd of rounds) {
        if (rd.ending === "expire" && rd.numMatches > 1) {
          await expect(arena.reveal(rd.id, rd.outcomes, rd.key, rd.h)).to.be.revertedWithCustomError(arena, "DrawExpired");
        } else if (rd.ending === "expire") {
          await arena.reveal(rd.id, rd.outcomes, rd.key, rd.h); // single match: no draw needed
          rd.ending = "reveal";
        }
      }
      await time.increase(1001);
      for (const rd of rounds) if (rd.ending !== "reveal") await arena.cancel(rd.id);
      for (const rd of rounds) {
        const round = await arena.getRound(rd.id);
        if (rd.ending === "reveal") expect(round.outcome).to.equal(rd.outcomes[Number(round.pick)]);
      }

      // Withdraw every unused tip, claim everything.
      await time.increase(3600);
      for (const t of tips) {
        const tip = await arena.getTip(t.id);
        if (tip.roundId === 0n) await arena.connect(people.find((p) => p.address === tip.coach)).withdrawTip(t.id);
      }
      for (const rd of rounds) {
        for (const who of people) {
          const c = await arena.claimable(rd.id, who.address);
          if (c > 0n) {
            await arena.connect(who).claim(rd.id);
            expect(await arena.claimable(rd.id, who.address)).to.equal(0n);
          }
        }
      }
      // Only rounding dust (< 2 micro-USDC per person per round) may remain.
      expect(await usdc.balanceOf(A)).to.be.lessThan(BigInt(rounds.length * people.length * 2));
    });
  }
});
