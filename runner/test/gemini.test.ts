import { test } from "node:test";
import assert from "node:assert/strict";
import { playMatch, ROSTER } from "@sealbreak/shared";
import { geminiBrain, resetGeminiState } from "../src/brains/gemini.ts";

process.env.GEMINI_RETRY_BASE_MS = "1"; // no real backoff waits in tests
const realFetch = globalThis.fetch;
function mockGemini(reply: (body: any) => { status?: number; json: unknown }) {
  const calls: { url: string; body: any; key: string | null }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body, key: new Headers(init.headers).get("x-goog-api-key") });
    const r = reply(body);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return calls;
}
const ok = (move: string) => ({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ thought: "Halve it.", move }) }] }, finishReason: "STOP" }] } });
const play = (brain: ReturnType<typeof geminiBrain>) =>
  playMatch({ gameId: "deep-dive", seed: "s1", nonce: "n1", fighters: [{ profile: ROSTER[0]!, model: "gemini-3.8-flash", brain }] });

test("gemini brain sends a structured request and plays its moves", async (t) => {
  t.after(() => { globalThis.fetch = realFetch; delete process.env.GEMINI_API_KEY; });
  process.env.GEMINI_API_KEY = "test-key";
  const calls = mockGemini(() => ok("50"));
  const tr = await play(geminiBrain({ model: "gemini-3.8-flash", seed: "s1" }));
  const turns = tr.attempts[0]!.turns;
  assert.ok(turns.length > 0);
  assert.ok(turns.every((x) => x.brain === "llm" && x.move === "50"));
  assert.match(calls[0]!.url, /models\/gemini-3\.8-flash:generateContent$/);
  assert.equal(calls[0]!.key, "test-key");
  assert.equal(calls[0]!.body.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(calls[0]!.body.generationConfig.responseSchema.required, ["thought", "move"]);
  assert.ok(!JSON.stringify(calls[0]!.body).includes(JSON.stringify(tr.secret)), "secret must never reach the model");
});

test("gemini brain falls back to heuristics on API errors and with no key", async (t) => {
  t.after(() => { globalThis.fetch = realFetch; delete process.env.GEMINI_API_KEY; });
  process.env.GEMINI_API_KEY = "test-key";
  const logs: string[] = [];
  mockGemini(() => ({ status: 429, json: { error: { code: 429, status: "RESOURCE_EXHAUSTED" } } }));
  const tr = await play(geminiBrain({ model: "gemini-3.8-flash", seed: "s1", log: (m) => logs.push(m) }));
  assert.ok(tr.attempts[0]!.turns.every((x) => x.brain === "heuristic"));
  assert.match(logs[0]!, /API 429 RESOURCE_EXHAUSTED/);

  delete process.env.GEMINI_API_KEY;
  const tr2 = await play(geminiBrain({ model: "gemini-3.8-flash", seed: "s1" }));
  assert.ok(tr2.attempts[0]!.turns.every((x) => x.brain === "heuristic"));
});

test("gemini brain retries rate limits and then plays the real move", async (t) => {
  t.after(() => { globalThis.fetch = realFetch; delete process.env.GEMINI_API_KEY; });
  process.env.GEMINI_API_KEY = "test-key";
  let n = 0;
  const calls = mockGemini(() => (++n % 3 === 0 ? ok("500") : { status: 429, json: { error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [{ retryDelay: "0.001s" }] } } }));
  const tr = await play(geminiBrain({ model: "gemini-3.8-flash", seed: "s1" }));
  const turns = tr.attempts[0]!.turns;
  assert.ok(turns.every((x) => x.brain === "llm"), "every turn should end up played by Gemini");
  assert.equal(calls.length, turns.length * 3);
});

test("an invalid Gemini key is reported once and not retried", async (t) => {
  t.after(() => { globalThis.fetch = realFetch; delete process.env.GEMINI_API_KEY; });
  process.env.GEMINI_API_KEY = "bad-key";
  const calls = mockGemini(() => ({ status: 400, json: { error: { code: 400, status: "INVALID_ARGUMENT", message: "API key not valid.", details: [{ reason: "API_KEY_INVALID" }] } } }));
  const logs: string[] = [];
  const brain = geminiBrain({ model: "gemini-3.8-flash", seed: "s2", log: (m) => logs.push(m) });
  const tr = await play(brain);
  await Promise.all([play(brain), play(brain)]); // concurrent matches must not repeat the warning
  assert.ok(tr.attempts[0]!.turns.every((x) => x.brain === "heuristic"));
  assert.equal(calls.length, 1, "a bad key should stop further calls");
  assert.ok(tr);
  assert.equal(logs.length, 1);
  assert.match(logs[0]!, /turned off.*API_KEY_INVALID.*GEMINI_API_KEY/);
});

test("a used-up daily quota pauses Gemini without retries, then it switches back on", async (t) => {
  const realNow = Date.now;
  t.after(() => { globalThis.fetch = realFetch; Date.now = realNow; delete process.env.GEMINI_API_KEY; resetGeminiState(); });
  resetGeminiState();
  process.env.GEMINI_API_KEY = "test-key";
  let quota = true;
  const calls = mockGemini(() => (quota ? { status: 429, json: { error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [{ retryDelay: "54728s" }] } } } : ok("50")));
  const logs: string[] = [];
  const brain = geminiBrain({ model: "gemini-3.8-flash", seed: "s3", log: (m) => logs.push(m) });
  const tr = await play(brain);
  await Promise.all([play(brain), play(brain)]);
  assert.ok(tr.attempts[0]!.turns.every((x) => x.brain === "heuristic"));
  assert.equal(calls.length, 1, "a daily quota should stop further calls, not retry");
  assert.equal(logs.length, 1);
  assert.match(logs[0]!, /paused.*quota used up until/);

  quota = false;
  Date.now = () => realNow() + 54_729_000; // the quota has reset
  const after = await play(brain);
  assert.ok(after.attempts[0]!.turns.every((x) => x.brain === "llm"));
});
