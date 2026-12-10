import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { coachedStyle, createRng, type Brain } from "@sealbreak/shared";
import { historyPrompt, systemPrompt } from "./prompts.ts";

const MoveSchema = z.object({
  thought: z.string().describe("One short in-character sentence explaining the move (max ~25 words)."),
  move: z.string().describe("The move, in exactly the required format."),
});

/**
 * Claude-driven fighter. Each turn is one stateless request carrying the full
 * history, so the fighter never sees the secret: only rules + its own feedback.
 * Any failure (network, refusal, unparseable output) falls back to the fighter's
 * heuristic brain for that turn, so a match always completes.
 */
// A bad key fails every turn the same way. After the first such failure, stop calling and say so once.
let dead: string | undefined;

/**
 * The fighters' Anthropic client. It uses ANTHROPIC_API_KEY only, against the real Anthropic API:
 * shell-wide ANTHROPIC_AUTH_TOKEN / ANTHROPIC_BASE_URL (often set for other tools or proxies)
 * are deliberately ignored, so they can't hijack fighters or receive the key.
 */
export function anthropicClient(): Anthropic {
  return new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, authToken: null, baseURL: "https://api.anthropic.com" });
}

export function claudeBrain(opts: { model: string; seed: string; log?: (msg: string) => void; client?: Anthropic }): Brain {
  let client: Anthropic | undefined = opts.client;
  const rngs = new Map<string, ReturnType<typeof createRng>>();

  return async (ctx) => {
    try {
      if (dead) throw new Error(dead);
      client ??= anthropicClient();
      const res = await client.messages.parse({
        model: opts.model,
        max_tokens: 16000,
        output_config: { effort: "low", format: zodOutputFormat(MoveSchema) },
        system: systemPrompt(ctx),
        messages: [{ role: "user", content: historyPrompt(ctx) }],
      });
      if (res.stop_reason === "refusal") throw new Error(`refusal (${res.stop_details?.category ?? "unknown"})`);
      const out = res.parsed_output;
      if (!out) throw new Error(`unparseable output (stop_reason=${res.stop_reason})`);
      return { move: out.move.trim(), thought: out.thought.trim(), brain: "llm" };
    } catch (err) {
      const why =
        err instanceof Anthropic.AuthenticationError ? "auth failed"
        : err instanceof Anthropic.RateLimitError ? "rate limited"
        : err instanceof Anthropic.APIError ? `API ${err.status}`
        : err instanceof Error ? err.message : String(err);
      if (!dead && !opts.client && (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)) {
        dead = why;
        opts.log?.(`⚠ Claude turned off for this run: ${why}. Check ANTHROPIC_API_KEY in .env; Claude fighters use the built-in brain until the house restarts.`);
      } else if (err instanceof Error && err.message === dead) {
        // already reported once
      } else opts.log?.(`  ⚠ ${ctx.fighter.name}: Claude unavailable (${why}); heuristic brain plays this turn`);
      let rng = rngs.get(ctx.fighter.id);
      if (!rng) rngs.set(ctx.fighter.id, (rng = createRng(`${opts.seed}:${ctx.fighter.id}:fallback`)));
      const m = ctx.game.heuristicMove(ctx.publicInfo, ctx.turns, coachedStyle(ctx.coaching, ctx.fighter.style), rng);
      return { ...m, brain: "heuristic" };
    }
  };
}

/** True when the Anthropic SDK is likely to find credentials (env vars or an `ant auth login` profile). */
export function claudeAvailable(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}
