import { coachedStyle, createRng, type Brain } from "@sealbreak/shared";
import { historyPrompt, systemPrompt } from "./prompts.ts";

// Gemini via the REST API (no extra SDK). Key from GEMINI_API_KEY (or GOOGLE_API_KEY).
const API = "https://generativelanguage.googleapis.com/v1beta/models";

export const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
export const geminiAvailable = () => Boolean(geminiKey());

// A bad key fails every call the same way, and a used-up daily quota fails every call for hours.
// After the first such failure stop calling (until the quota resets) and say so once.
let dead: { msg: string; until: number } | undefined;
let reported = false;
const LONG_WAIT_MS = 5 * 60_000; // a 429 asking us to wait longer than this is a daily quota, not a burst
/** For tests: forget a previous key or quota failure. */
export const resetGeminiState = () => { dead = undefined; reported = false; };
const isDead = () => {
  if (dead && Date.now() >= dead.until) { dead = undefined; reported = false; }
  return dead;
};
const FATAL = /API_KEY_INVALID|API_KEY_.*|PERMISSION_DENIED|UNAUTHENTICATED|NOT_FOUND|SERVICE_DISABLED/;

interface GenerateResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

// Rounds play every match at once, which can burst past a key's requests-per-minute limit.
// Cap concurrent calls and retry rate limits / overloads with backoff, so fighters really are
// Gemini instead of quietly falling back to heuristics.
const MAX_CONCURRENT = Math.max(1, Number(process.env.GEMINI_CONCURRENCY || 4));
let active = 0;
const queue: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((r) => queue.push(r));
  active++;
  try { return await fn(); } finally { active--; queue.shift()?.(); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRYABLE = new Set([429, 500, 502, 503, 504]);

/** generateContent with a concurrency cap and up to 5 attempts on rate limits and transient errors. */
export async function geminiGenerate(opts: Parameters<typeof geminiOnce>[0]): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await slot(() => geminiOnce(opts));
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (attempt >= 5 || !status || !RETRYABLE.has(status)) throw e;
      const hinted = (e as { retryAfterMs?: number }).retryAfterMs;
      await sleep(Math.min(60_000, hinted ?? Number(process.env.GEMINI_RETRY_BASE_MS || 2000) * 2 ** (attempt - 1)) + (process.env.GEMINI_RETRY_BASE_MS ? 0 : Math.random() * 500));
    }
  }
}

class GeminiError extends Error {
  constructor(message: string, readonly status?: number, readonly retryAfterMs?: number, readonly fatal = false) { super(message); }
}

/** One generateContent call. Returns the text of the first candidate, or throws with a short reason. */
async function geminiOnce(opts: { model: string; system: string; user: string; json?: boolean; maxTokens?: number }): Promise<string> {
  const d = isDead();
  if (d) throw new GeminiError(d.msg, undefined, undefined, true);
  const key = geminiKey();
  if (!key) throw new Error("no GEMINI_API_KEY");
  const res = await fetch(`${API}/${encodeURIComponent(opts.model)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: [{ text: opts.user }] }],
      generationConfig: {
        maxOutputTokens: opts.maxTokens ?? 8192,
        ...(opts.json && {
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              thought: { type: "STRING", description: "One short in-character sentence explaining the move (max ~25 words)." },
              move: { type: "STRING", description: "The move, in exactly the required format." },
            },
            required: ["thought", "move"],
            propertyOrdering: ["thought", "move"],
          },
        }),
      },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as GenerateResponse;
  if (!res.ok) {
    // RetryInfo, e.g. {"@type": ".../google.rpc.RetryInfo", "retryDelay": "12s"}
    const delay = (body.error as { details?: { retryDelay?: string }[] } | undefined)?.details?.find((d) => d.retryDelay)?.retryDelay;
    const retryAfterMs = delay ? Math.ceil(parseFloat(delay) * 1000) : undefined;
    const reason = (body.error as { details?: { reason?: string }[] } | undefined)?.details?.find((d) => d.reason)?.reason;
    const msg = `API ${res.status} ${reason ?? body.error?.status ?? ""}`.trim();
    if (FATAL.test(msg) || res.status === 401 || res.status === 403 || res.status === 404) {
      dead = { msg, until: Infinity };
      throw new GeminiError(msg, res.status, undefined, true);
    }
    if (res.status === 429 && retryAfterMs !== undefined && retryAfterMs > LONG_WAIT_MS) {
      const at = new Date(Date.now() + retryAfterMs);
      dead = { msg: `${msg} (quota used up until ${at.toISOString().slice(11, 16)} UTC)`, until: at.getTime() };
      throw new GeminiError(dead.msg, res.status, undefined, true);
    }
    throw new GeminiError(msg, res.status, retryAfterMs);
  }
  if (body.promptFeedback?.blockReason) throw new Error(`blocked (${body.promptFeedback.blockReason})`);
  const cand = body.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error(`empty output (finishReason=${cand?.finishReason ?? "none"})`);
  return text;
}

/**
 * Gemini-driven fighter. Same contract as the Claude brain: one stateless request per turn
 * with the full history (never the secret), and any failure falls back to the heuristic
 * brain for that turn so a match always completes.
 */
export function geminiBrain(opts: { model: string; seed: string; log?: (msg: string) => void }): Brain {
  const rngs = new Map<string, ReturnType<typeof createRng>>();
  return async (ctx) => {
    try {
      const text = await geminiGenerate({ model: opts.model, system: systemPrompt(ctx), user: historyPrompt(ctx), json: true });
      const out = JSON.parse(text) as { thought?: unknown; move?: unknown };
      if (typeof out.move !== "string" || !out.move.trim()) throw new Error("no move in output");
      return { move: out.move.trim(), thought: String(out.thought ?? "").trim(), brain: "llm" };
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      if (err instanceof GeminiError && err.fatal) {
        if (!reported) {
          if (/quota used up/.test(why)) {
            opts.log?.(`⚠ Gemini paused: ${why}; raise the key's quota or enable billing. Gemini fighters use the built-in brain until then, and switch back on by themselves.`);
          } else {
            const hint = /API_KEY/.test(why) ? "check GEMINI_API_KEY in .env" : /NOT_FOUND|404/.test(why) ? `check GEMINI_MODEL (${opts.model})` : "check the key's access";
            opts.log?.(`⚠ Gemini turned off for this run: ${why}; ${hint}. Gemini fighters use the built-in brain until the house restarts.`);
          }
        }
        reported = true;
      } else {
        opts.log?.(`  ⚠ ${ctx.fighter.name}: Gemini unavailable (${why}); heuristic brain plays this turn`);
      }
      let rng = rngs.get(ctx.fighter.id);
      if (!rng) rngs.set(ctx.fighter.id, (rng = createRng(`${opts.seed}:${ctx.fighter.id}:fallback`)));
      const m = ctx.game.heuristicMove(ctx.publicInfo, ctx.turns, coachedStyle(ctx.coaching, ctx.fighter.style), rng);
      return { ...m, brain: "heuristic" };
    }
  };
}
