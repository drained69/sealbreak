import { createRng } from "./rng.ts";
import { getGame, type Attempt, type GameDef, type Turn } from "./games/index.ts";
import type { FighterEntry, FighterProfile } from "./fighters.ts";
import { decideResult, type Transcript } from "./match.ts";

export interface BrainContext {
  game: GameDef<any, any>;
  publicInfo: unknown;
  rules: string;
  moveFormat: string;
  turns: Turn[];
  turnNumber: number;
  fighter: FighterProfile;
  /** Lessons from the fighter's journal (its memory across matches). */
  memory: string[];
}

export interface BrainMove {
  move: string;
  thought: string;
  brain: "llm" | "heuristic";
}

/** Chooses a move. Must never see the secret. */
export type Brain = (ctx: BrainContext) => Promise<BrainMove>;

/** Built-in brain: the fighter's heuristic style, seeded per fighter so matches are reproducible. */
export function heuristicBrain(seed: string): Brain {
  const rngs = new Map<string, ReturnType<typeof createRng>>();
  return async (ctx) => {
    let rng = rngs.get(ctx.fighter.id);
    if (!rng) rngs.set(ctx.fighter.id, (rng = createRng(`${seed}:${ctx.fighter.id}`)));
    const m = ctx.game.heuristicMove(ctx.publicInfo, ctx.turns, ctx.fighter.style, rng);
    return { ...m, brain: "heuristic" };
  };
}

export interface PlayOptions {
  gameId: string;
  seed: string;
  nonce: string;
  fighters: { profile: FighterProfile; model: string; brain: Brain; memory?: string[]; journalBlobId?: string }[];
  onTurn?: (fighter: FighterProfile, turn: Turn, index: number) => void;
}

/** Play one sealed match: every fighter attacks the same secret independently. */
export async function playMatch(opts: PlayOptions): Promise<Transcript> {
  const game = getGame(opts.gameId);
  const { secret, publicInfo } = game.generate(createRng(opts.seed));
  const rules = game.rules(publicInfo);
  const moveFormat = game.moveFormat(publicInfo);
  // Fighters attack the same secret independently, so they can play concurrently.
  const attempts: Attempt[] = await Promise.all(
    opts.fighters.map(async (f) => {
      const turns: Turn[] = [];
      for (let i = 0; i < game.maxTurns; i++) {
        const t0 = Date.now();
        const choice = await f.brain({ game, publicInfo, rules, moveFormat, turns: [...turns], turnNumber: i + 1, fighter: f.profile, memory: f.memory ?? [] });
        const move = choice.move.slice(0, 64);
        const j = game.judge(secret, publicInfo, move);
        const turn: Turn = {
          move,
          feedback: j.feedback,
          feedbackText: j.feedbackText,
          valid: j.valid,
          solved: j.solved,
          thought: choice.thought.slice(0, 280),
          brain: choice.brain,
          ms: Date.now() - t0,
        };
        turns.push(turn);
        opts.onTurn?.(f.profile, turn, i);
        if (turn.solved) break;
      }
      return { fighterId: f.profile.id, turns };
    }),
  );

  const fighters: FighterEntry[] = opts.fighters.map((f) => ({
    id: f.profile.id,
    name: f.profile.name,
    emoji: f.profile.emoji,
    color: f.profile.color,
    model: f.model,
    ...(f.journalBlobId ? { journalBlobId: f.journalBlobId } : {}),
  }));

  return {
    v: 1,
    kind: "sealed-arena/transcript",
    nonce: opts.nonce,
    game: { id: game.id, name: game.name },
    seed: opts.seed,
    publicInfo,
    secret,
    fighters,
    attempts,
    result: decideResult(game, secret, publicInfo, fighters, attempts),
    playedAt: new Date().toISOString(),
  };
}
