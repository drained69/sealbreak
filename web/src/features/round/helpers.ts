import type { RoundCard } from "@sealbreak/shared";

export const coachTotal = (card: RoundCard, outcome: number) =>
  card.coaching.filter((c) => card.fighters[outcome]?.id === c.fighterId).reduce((a, c) => a + BigInt(c.amount), 0n);
