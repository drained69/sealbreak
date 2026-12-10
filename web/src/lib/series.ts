/**
 * Chart colours for a market's outcomes. They follow the outcome (its slot on Arc), never its rank,
 * and come from a palette checked for colour-blind separation. A market has at most three fighters
 * plus "dead heat", so the first three slots (validated against each other in light and dark mode)
 * carry the fighters; dead heat is a neutral grey and is always labelled.
 */
export const seriesVar = (outcome: number, numFighters: number) =>
  outcome >= numFighters ? "var(--series-draw)" : `var(--series-${(outcome % 4) + 1})`;
