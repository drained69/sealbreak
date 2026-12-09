import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GAMES, ROSTER, playMatch, heuristicBrain, verifyTranscript, seal, unseal, sha256Hex, computeCommitment,
  scoreCode, bandFor, compareScores, createRng, getGame, pickIndex, coachedStyle, verifyBundle, isBundle, bundleOutcomes, type Bundle, type Transcript,
} from "../src/index.ts";
import { keccak256, toBytes } from "viem";

const fighters = ROSTER.map((profile) => ({ profile, model: "heuristic", brain: heuristicBrain("t") }));

test("rng is deterministic", () => {
  const a = createRng("x"), b = createRng("x");
  for (let i = 0; i < 100; i++) assert.equal(a.next(), b.next());
});

test("codebreaker scoring", () => {
  assert.deepEqual(scoreCode("RGBY", "RGBY"), { exact: 4, near: 0 });
  assert.deepEqual(scoreCode("RRGB", "GRRP"), { exact: 1, near: 2 });
  assert.deepEqual(scoreCode("RRRR", "ROOO"), { exact: 1, near: 0 });
  assert.deepEqual(scoreCode("OOOO", "RGBY"), { exact: 0, near: 0 });
});

test("treasure bands", () => {
  assert.equal(bandFor(0), "found");
  assert.equal(bandFor(2), "hot");
  assert.equal(bandFor(4), "warm");
  assert.equal(bandFor(7), "cool");
  assert.equal(bandFor(8), "cold");
});

test("invalid moves are judged invalid and never crash", () => {
  for (const g of Object.values(GAMES)) {
    const { secret, publicInfo } = g.generate(createRng("s"));
    for (const m of ["", "hello", "999999", "Z9", "RRRRR", "-1", "A0"]) {
      const j = g.judge(secret, publicInfo, m);
      assert.equal(typeof j.valid, "boolean");
    }
  }
});

for (const gameId of Object.keys(GAMES)) {
  test(`${gameId}: 40 heuristic matches play out and verify`, async () => {
    let solvedSomewhere = 0;
    for (let i = 0; i < 40; i++) {
      const t = await playMatch({ gameId, seed: `${gameId}-${i}`, nonce: String(i), fighters: ROSTER.map((profile) => ({ profile, model: "heuristic", brain: heuristicBrain(`b${i}`) })) });
      const v = verifyTranscript(t);
      assert.ok(v.ok, JSON.stringify(v.checks));
      assert.ok(t.result.outcome >= 0 && t.result.outcome <= ROSTER.length);
      for (const a of t.attempts) assert.ok(a.turns.length <= getGame(gameId).maxTurns);
      if (Object.values(t.result.scores).some((s) => s.solved)) solvedSomewhere++;
    }
    assert.ok(solvedSomewhere > 0, "the heuristics should solve at least some puzzles");
  });
}

test("verification catches a lying referee and a forged winner", async () => {
  const t = await playMatch({ gameId: "deep-dive", seed: "tamper", nonce: "n", fighters });
  const lie: Transcript = structuredClone(t);
  const turn = lie.attempts[0]!.turns.find((x) => x.valid && !x.solved)!;
  (turn.feedback as { dir: string }).dir = (turn.feedback as { dir: string }).dir === "higher" ? "lower" : "higher";
  assert.equal(verifyTranscript(lie).ok, false);

  const forged: Transcript = structuredClone(t);
  forged.result.outcome = (t.result.outcome + 1) % ROSTER.length;
  assert.equal(verifyTranscript(forged).ok, false);

  const swapped: Transcript = structuredClone(t);
  swapped.secret = { target: ((t.secret as { target: number }).target % 400) + 1 };
  assert.equal(verifyTranscript(swapped).checks[0]!.ok, false);
});

test("exact ties are draws; tempo breaks near-ties", () => {
  const s = { solved: true, turnsUsed: 3, invalidMoves: 0, progress: 1, tempo: 0.5 };
  assert.ok(compareScores(s, { ...s, tempo: 0.4 }) < 0);
  assert.equal(compareScores(s, { ...s }), 0);
  assert.ok(compareScores(s, { ...s, turnsUsed: 4 }) < 0);
  assert.ok(compareScores({ ...s, solved: false, progress: 0.9 }, { ...s, solved: false, progress: 0.5 }) < 0);
});

test("seal / unseal round-trip, wrong key fails", async () => {
  const pt = new TextEncoder().encode(JSON.stringify({ hello: "walrus" }));
  const { key, sealed } = await seal(pt);
  assert.deepEqual(await unseal(sealed, key), pt);
  const wrong = ("0x" + "11".repeat(32)) as `0x${string}`;
  await assert.rejects(unseal(sealed, wrong));
  assert.match(await sha256Hex(pt), /^0x[0-9a-f]{64}$/);
});

test("commitment matches the Solidity implementation (vector from the hardhat test)", () => {
  // Same formula as SealedArena.computeCommitment; cross-checked on-chain by contracts/test.
  const key = ("0x" + "ab".repeat(32)) as `0x${string}`;
  const h = ("0x" + "cd".repeat(32)) as `0x${string}`;
  const c = computeCommitment([1, 0, 2, 255, 1], key, h);
  assert.match(c, /^0x[0-9a-f]{64}$/);
  assert.notEqual(c, computeCommitment([1, 0, 2, 255, 0], key, h));
  assert.notEqual(c, computeCommitment([1, 0, 2, 255], key, h));
  assert.equal(c, COMMITMENT_VECTOR);
  // Pick: keccak256(abi.encode(blockHash, roundId)) % numMatches, same vector as the contract.
  assert.equal(pickIndex(("0x" + "ef".repeat(32)) as `0x${string}`, 7n, 5), 0);
  const picks = new Set(Array.from({ length: 40 }, (_, i) => pickIndex(keccak256(toBytes(`b${i}`)), 1n, 5)));
  assert.equal(picks.size, 5);
});

// From SealedArena.computeCommitment([1, 0, 2, 255, 1], 0xab.., 0xcd..) on hardhat.
const COMMITMENT_VECTOR = "0x016316590c7af51bfe8fede9dcef3466b9e310f9a30faddaff93c78a007225e6";

test("coached style: stake-weighted keywords steer the built-in brains", () => {
  assert.equal(coachedStyle([], "chaotic"), "chaotic");
  assert.equal(coachedStyle([{ text: "Be patient and careful.", amount: 1 }], "bold"), "methodical");
  assert.equal(
    coachedStyle([{ text: "Be careful.", amount: 2 }, { text: "Go for it early!", amount: 5 }, { text: "nonsense", amount: 100 }], "intuitive"),
    "bold",
  );
});

test("bundle verification: every sealed match is re-refereed, tampering is caught", async () => {
  const fighters = ROSTER.slice(0, 3).map((profile) => ({ profile, model: "heuristic", brain: heuristicBrain("s") }));
  const matches = await Promise.all(
    ["deep-dive", "codebreaker", "treasure-grid"].map((gameId, i) => playMatch({ gameId, seed: `seed-${i}`, nonce: `n${i}`, fighters })),
  );
  const bundle: Bundle = { v: 2, kind: "sealed-arena/bundle", nonce: "x", fighters: matches[0]!.fighters, coaching: [], matches, playedAt: new Date().toISOString() };
  assert.ok(isBundle(bundle));
  assert.equal(verifyBundle(bundle).ok, true);
  assert.deepEqual(bundleOutcomes(bundle), matches.map((m) => m.result.outcome));
  const tampered = structuredClone(bundle);
  tampered.matches[1]!.result.outcome = (tampered.matches[1]!.result.outcome + 1) % 4;
  const v = verifyBundle(tampered);
  assert.equal(v.ok, false);
  assert.equal(v.checks.find((c) => c.label.startsWith("Match 2"))!.ok, false);
  const dup = structuredClone(bundle);
  dup.matches[2] = structuredClone(dup.matches[0]!);
  assert.equal(verifyBundle(dup).checks.find((c) => c.label.includes("different puzzle"))!.ok, false);
});

test("ratings: winners climb, ratings are zero-sum", async () => {
  const { computeRatings } = await import("../src/ratings.ts");
  const f = ROSTER.slice(0, 3).map((p) => ({ id: p.id, name: p.name, emoji: p.emoji, color: p.color, model: "h" }));
  const r = computeRatings([
    { roundId: 1, fighters: f, outcome: 0 },
    { roundId: 2, fighters: f, outcome: 0 },
    { roundId: 3, fighters: f, outcome: 3 },
  ]);
  assert.equal(r[0]!.id, f[0]!.id);
  assert.equal(r[0]!.wins, 2);
  assert.equal(r[0]!.draws, 1);
  assert.ok(Math.abs(r.reduce((s, x) => s + x.rating, 0) - 3600) < 1e-6);
});
