import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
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
export function claudeBrain(opts: { model: string; seed: string; log?: (msg: string) => void; client?: Anthropic }): Brain {
  let client: Anthropic | undefined = opts.client;
  const rngs = new Map<string, ReturnType<typeof createRng>>();

  return async (ctx) => {
    try {
      client ??= new Anthropic();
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
      opts.log?.(`  ⚠ ${ctx.fighter.name}: Claude unavailable (${why}); heuristic brain plays this turn`);
      let rng = rngs.get(ctx.fighter.id);
      if (!rng) rngs.set(ctx.fighter.id, (rng = createRng(`${opts.seed}:${ctx.fighter.id}:fallback`)));
      const m = ctx.game.heuristicMove(ctx.publicInfo, ctx.turns, coachedStyle(ctx.coaching, ctx.fighter.style), rng);
      return { ...m, brain: "heuristic" };
    }
  };
}

/** True when the Anthropic SDK is likely to find credentials (env vars or an `ant auth login` profile). */
export function claudeAvailable(): boolean {
  return Boolean(
    process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE ||
      existsSync(path.join(homedir(), ".config", "anthropic")),
  );
}
