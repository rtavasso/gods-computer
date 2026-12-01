// Base reality's rule shop (D-044): what the computer sells that no
// universe's own screen does, paid with insight and other universes' yield
// (brief: "The rules themselves ... Cycles, insights and other universes'
// yield").
//
//  * Range. A universe's constants open only part of their levels to the
//    computer at first. Widening a universe's range is research bought with
//    insight, kept through Reflection ("insights ... spent on research and
//    wider constant ranges").
//  * Pairs. A constant's top levels also cost another universe's yield, as
//    much of it as the cycle price is worth: "the pull from universe A into
//    universe B is that A's best base-reality upgrades need B's output".
//  * Generator boosts paid with yield are the parts (parts.ts): stepwise, and
//    capped by how far their universe has grown.
//
// Every number here is PROVISIONAL.

/** Share of a constant's levels open before any widening. */
export const RANGE_OPEN = 0.75;

/** Share each widening adds. */
export const RANGE_STEP = 0.125;

/** Widenings per universe: two take every constant to its full range. */
export const WIDEN_MAX = 2;

/** Insight a universe's next widening costs: more for later tiers, more for each one bought. */
export function widenCost(tier: number, widened: number): number {
  return 3 * (tier + 1) * (widened + 1);
}

/** Levels of a constant the computer can buy with a universe's range widened `widened` times. */
export function openLevels(maxLevel: number, widened: number): number {
  const share = Math.min(1, RANGE_OPEN + RANGE_STEP * Math.max(0, widened));
  return Math.min(maxLevel, Math.ceil(maxLevel * share));
}

/**
 * Whose yield a universe's best constant levels also cost. Pairs go both
 * ways, so each universe's yield has a use of its own (brief: "yield needs
 * per-universe identity").
 */
export const RULE_PAIRS: Readonly<Record<string, string>> = {
  'hello-world': 'number-line',
  'number-line': 'hello-world',
  momentum: 'strata',
  strata: 'momentum',
  cooldown: 'tickworld',
  tickworld: 'cooldown',
};

/** From this share of a constant's levels on, each level also costs its pair's yield. */
export const PAIRED_FROM = 0.5;

/** The paired yield is worth this share of the level's cycle price. */
export const PAIRED_WORTH = 1;

/** The first level that costs paired yield. */
export function pairedFrom(maxLevel: number): number {
  return Math.ceil(maxLevel * PAIRED_FROM);
}
