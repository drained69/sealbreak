import Anthropic from "@anthropic-ai/sdk";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { formatUnits } from "viem";
import { getGame, ROSTER, USDC_DECIMALS, type Bundle, type Journal, type JournalEntry, type Transcript } from "@sealbreak/shared";
import { config } from "./config.ts";
import { anthropicClient, claudeAvailable } from "./brains/claude.ts";
import { geminiAvailable, geminiGenerate } from "./brains/gemini.ts";
import type { BlobStore } from "./storage/index.ts";

/**
 * Fighter journals: after every unsealed match each fighter writes one lesson.
 * The whole journal is re-published to Walrus (via Morse) so bettors can read a
 * fighter's memory before backing it, and the fighter reads it before its next match.
 * Lessons are only written after the reveal, so they never leak a sealed result.
 * A lesson is about the match that counted; the entry also records how the
 * fighter did across the whole sealed bundle and which coaching tips it played with.
 */
interface JournalIndex { [fighterId: string]: { blobId?: string; journal: Journal } }

const indexFile = () => path.join(config.stateDir, `${config.network}-journals.json`);

export async function loadJournals(): Promise<JournalIndex> {
  try { return JSON.parse(await readFile(indexFile(), "utf8")); } catch { return {}; }
}

async function saveJournals(idx: JournalIndex) {
  await mkdir(config.stateDir, { recursive: true });
  await writeFile(indexFile(), JSON.stringify(idx, null, 2));
}

/** Most relevant lessons for a fighter about to play `gameId`: recent ones for this game first. */
export function memoryFor(idx: JournalIndex, fighterId: string, gameId: string, max = 5): string[] {
  const entries = idx[fighterId]?.journal.entries ?? [];
  const same = entries.filter((e) => e.gameId === gameId).slice(-3);
  const other = entries.filter((e) => e.gameId !== gameId).slice(-(max - same.length));
  return [...same, ...other].slice(-max).map((e) => {
    const bundle = e.counted && e.counted.of > 1 ? `, won ${e.counted.winsInBundle}/${e.counted.of} sealed` : "";
    return `[${e.gameName}, ${e.won ? "won" : `placed ${e.place}/${e.of}`}${bundle}] ${e.lesson}`;
  });
}

function templateLesson(t: Transcript, fighterId: string, place: number): string {
  const s = t.result.scores[fighterId]!;
  const game = getGame(t.game.id);
  if (s.solved && place === 1) return `Solved ${game.name} in ${s.turnsUsed}. That approach works; repeat it.`;
  const best = t.result.scores[t.result.ranking[0]!]!;
  if (s.solved && best.turnsUsed === s.turnsUsed) return `Solved ${game.name} in ${s.turnsUsed}, same as the winner, but lost the tiebreak by homing in later. Get close sooner.`;
  if (s.solved) return `Solved ${game.name} in ${s.turnsUsed}, but the winner needed only ${best.turnsUsed}. Take a bigger swing earlier.`;
  if (s.invalidMoves) return `Wasted ${s.invalidMoves} turn(s) on invalid moves in ${game.name}. Double-check the move format.`;
  return `Didn't crack ${game.name}; best guess was ${Math.min(99, Math.floor(s.progress * 100))}% of the way. Narrow the possibilities faster.`;
}

type Writer = { kind: "claude"; client: Anthropic } | { kind: "gemini" };

async function llmLesson(w: Writer, t: Transcript, fighterId: string, place: number, tips: string[]): Promise<string | null> {
  const f = t.fighters.find((x) => x.id === fighterId)!;
  const persona = ROSTER.find((x) => x.id === fighterId)?.persona ?? `You are ${f.name}.`;
  const attempt = t.attempts.find((a) => a.fighterId === fighterId)!;
  const moves = attempt.turns.map((x, i) => `${i + 1}. ${x.move} → ${x.feedbackText}  (you thought: "${x.thought}")`).join("\n");
  const system = `${persona}\nYou are writing in your private fight journal after a Sealbreak match. Write ONE lesson (max 30 words) that would help you win the next match. Plain text only, first person, no preamble.`;
  const user = `Game: ${t.game.name}\nRules: ${getGame(t.game.id).rules(t.publicInfo)}\nThe secret was: ${JSON.stringify(t.secret)}\nYour moves:\n${moves}\n\nResult: ${t.result.summary} You placed ${place} of ${t.fighters.length}.${tips.length ? `\nYour coaches had told you: ${tips.map((x) => JSON.stringify(x)).join("; ")}. Say whether their advice helped.` : ""}`;
  try {
    let text: string;
    if (w.kind === "gemini") text = await geminiGenerate({ model: config.geminiModel, system, user, maxTokens: 8192 });
    else {
      const res = await w.client.messages.create({
        model: config.fighterModel,
        max_tokens: 2000,
        output_config: { effort: "low" },
        system,
        messages: [{ role: "user", content: user }],
      });
      if (res.stop_reason === "refusal") return null;
      text = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join(" ").trim();
    }
    return text ? text.replace(/\s+/g, " ").slice(0, 240) : null;
  } catch {
    return null;
  }
}

/** Append a lesson for every fighter in a revealed round and republish their journals. */
export async function writeJournals(bundle: Bundle, pick: number, roundId: number, store: BlobStore, log: (m: string) => void) {
  const idx = await loadJournals();
  // Each fighter writes its lesson with its own model (Gemini fighters with Gemini, Claude fighters
  // with Claude), falling back to whichever model is available, else a template.
  let anthropic: Anthropic | undefined;
  const writerFor = (model: string): Writer | null => {
    if (config.brain === "heuristic") return null;
    const claude = (): Writer => ({ kind: "claude", client: (anthropic ??= anthropicClient()) });
    const prefersGemini = model.startsWith("gemini") || (model === "heuristic" && config.brain === "gemini");
    if (prefersGemini && geminiAvailable()) return { kind: "gemini" };
    if (claudeAvailable()) return claude();
    return geminiAvailable() ? { kind: "gemini" } : null;
  };
  const t = bundle.matches[pick]!;
  for (const f of t.fighters) {
    const fi = t.fighters.findIndex((x) => x.id === f.id);
    const place = t.result.ranking.indexOf(f.id) + 1;
    const won = t.result.outcome === fi;
    const tips = bundle.coaching
      .filter((c) => c.fighterId === f.id)
      .map((c) => ({ coach: c.coach, amount: formatUnits(BigInt(c.amount), USDC_DECIMALS), text: c.text }));
    const writer = writerFor(f.model ?? "heuristic");
    const llm = writer ? await llmLesson(writer, t, f.id, place, tips.map((x) => x.text)) : null;
    const entry: JournalEntry = {
      roundId,
      gameId: t.game.id,
      gameName: t.game.name,
      place,
      of: t.fighters.length,
      won,
      lesson: llm ?? templateLesson(t, f.id, place),
      author: llm ? "llm" : "template",
      at: new Date().toISOString(),
      counted: { match: pick + 1, of: bundle.matches.length, winsInBundle: bundle.matches.filter((m) => m.result.outcome === fi).length },
      ...(tips.length ? { tips } : {}),
    };
    const cur = idx[f.id] ?? { journal: { v: 1, kind: "sealbreak/journal", fighterId: f.id, name: f.name, entries: [] } as Journal };
    if (cur.journal.entries.some((e) => e.roundId === roundId)) continue;
    cur.journal.entries = [...cur.journal.entries, entry].slice(-50);
    const blob = await store.put(new TextEncoder().encode(JSON.stringify(cur.journal, null, 2)), {
      name: `journal-${f.id}-r${roundId}.json`,
      contentType: "application/json",
    });
    cur.blobId = blob.blobId;
    idx[f.id] = cur;
    log(`📓 ${f.emoji} ${f.name} journal → ${blob.blobId}: "${entry.lesson}"`);
  }
  await saveJournals(idx);
}
