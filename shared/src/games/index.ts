import type { GameDef } from "./types.ts";
import { deepDive } from "./deep-dive.ts";
import { codebreaker } from "./codebreaker.ts";
import { treasureGrid } from "./treasure-grid.ts";

export * from "./types.ts";
export { deepDive, deepDiveInterval } from "./deep-dive.ts";
export { codebreaker, scoreCode, consistentCodes, CODE_SYMBOLS, SYMBOL_NAMES } from "./codebreaker.ts";
export { treasureGrid, parseCell, cellName, bandFor, consistentCells, COLS, GRID } from "./treasure-grid.ts";

export const GAMES: Record<string, GameDef<any, any>> = {
  [deepDive.id]: deepDive,
  [codebreaker.id]: codebreaker,
  [treasureGrid.id]: treasureGrid,
};

export function getGame(id: string): GameDef<any, any> {
  const g = GAMES[id];
  if (!g) throw new Error(`Unknown game "${id}"`);
  return g;
}
