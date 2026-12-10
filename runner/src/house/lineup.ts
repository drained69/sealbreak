import { randomInt } from "node:crypto";
import { heuristicBrain, type Brain } from "@sealbreak/shared";
import { config, type BrainMode } from "../config.ts";
import { claudeAvailable, claudeBrain } from "../brains/claude.ts";
import { geminiAvailable, geminiBrain } from "../brains/gemini.ts";
import { log, shuffle } from "./util.ts";

export type Provider = "claude" | "gemini" | "heuristic";

/**
 * Which model plays each fighter this round. "mixed" (and "auto" with both keys) splits the line-up
 * between Claude and Gemini as evenly as possible and then shuffles who gets which, so neither a
 * fighter's identity nor its position in the line-up says which model is playing it. The choice is
 * fixed for the whole round, so each fighter keeps one brain across its matches. The public card
 * never names the model.
 */
export function assignProviders(mode: BrainMode, n: number): Provider[] {
  const claude = claudeAvailable(), gemini = geminiAvailable();
  const resolved: BrainMode = mode !== "auto" ? mode
    : claude && gemini ? "mixed" : claude ? "claude" : gemini ? "gemini" : "heuristic";
  if (resolved === "mixed") {
    const first: Provider = randomInt(2) ? "claude" : "gemini";
    const second: Provider = first === "claude" ? "gemini" : "claude";
    return shuffle(Array.from({ length: n }, (_, i) => (i % 2 === 0 ? first : second)));
  }
  return Array.from({ length: n }, () => resolved as Provider);
}

export function brainFor(p: Provider, seed: string): { brain: Brain; model: string } {
  return p === "claude" ? { brain: claudeBrain({ model: config.fighterModel, seed, log }), model: config.fighterModel }
    : p === "gemini" ? { brain: geminiBrain({ model: config.geminiModel, seed, log }), model: config.geminiModel }
    : { brain: heuristicBrain(seed), model: "heuristic" };
}
