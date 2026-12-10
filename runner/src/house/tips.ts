import { type Hex } from "viem";
import { fighterKey, type CoachTip, type FighterProfile } from "@sealbreak/shared";
import { config } from "../config.ts";
import { type Clients } from "../chain.ts";

interface TipRow { id: bigint; coach: Hex; roundId: bigint; fighterId: Hex; amount: bigint; text: string }

export async function readTip(cl: Clients, id: bigint): Promise<TipRow> {
  const t = (await cl.publicClient.readContract({ ...cl.arena, functionName: "getTip", args: [id] })) as Omit<TipRow, "id">;
  return { ...t, id };
}

/** Unused coaching tips for these fighters, biggest stakes first, up to TIPS_PER_FIGHTER each. */
export async function openTips(cl: Clients, roster: FighterProfile[], scan = 500): Promise<CoachTip[]> {
  const perFighter = config.round.tipsPerFighter;
  if (perFighter === 0) return [];
  const count = (await cl.publicClient.readContract({ ...cl.arena, functionName: "tipCount" })) as bigint;
  const keys = new Map(roster.map((f) => [fighterKey(f.id).toLowerCase(), f.id]));
  const rows: TipRow[] = [];
  for (let id = count; id >= 1n && id > count - BigInt(scan); id--) {
    const t = await readTip(cl, id);
    if (t.roundId === 0n && keys.has(t.fighterId.toLowerCase()) && t.coach.toLowerCase() !== cl.account.address.toLowerCase()) rows.push(t);
  }
  const out: CoachTip[] = [];
  for (const f of roster) {
    rows
      .filter((t) => keys.get(t.fighterId.toLowerCase()) === f.id)
      .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : Number(a.id - b.id)))
      .slice(0, perFighter)
      .forEach((t) => out.push({ tipId: Number(t.id), fighterId: f.id, coach: t.coach, amount: String(t.amount), text: t.text }));
  }
  return out.slice(0, 24); // MAX_TIPS_PER_ROUND
}
