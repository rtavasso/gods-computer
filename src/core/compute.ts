// Compute (D-039, D-042): base reality makes FLOPS, live capacity, and
// universes spend it. A running universe holds its FLOPS requirement; every
// FLOP nothing holds mines cycles, the stored currency. Universes never make
// compute (Riley, 30 November).
//
// A universe's requirement is its tier's base times what is installed on it:
// each level of a local constant in use adds a share of the base, so turning
// a constant down (its dial, D-037) lowers it, and a written universe always
// boots at minimum settings (every constant at level 0 needs only the base).
//
// Pure declarations: the economy kernel (economy/defs.ts) works the numbers
// out and the engine (engine/compute.ts) runs them. PROVISIONAL numbers,
// not tuned (Riley asked for no tuning yet).

/** FLOPS a universe of each tier needs at minimum settings, tier 0 first. */
export const TIER_FLOPS: readonly number[] = [200, 1_500, 12_000, 150_000];

/** Beyond the last listed tier, each tier needs this many times the one before. */
export const TIER_FLOPS_GROWTH = 12;

/** Each level of a local constant in use adds this share of the base requirement. */
export const REQUIREMENT_PER_LEVEL = 0.1;

/** Cycles one spare FLOP mines each second, before the cycle multiplier. */
export const MINE_RATE = 1;

export function tierFlops(tier: number): number {
  const t = Math.max(0, Math.floor(tier));
  const last = TIER_FLOPS.length - 1;
  return t <= last ? TIER_FLOPS[t]! : TIER_FLOPS[last]! * TIER_FLOPS_GROWTH ** (t - last);
}

/** How much a set of constant settings multiplies the base requirement. */
export function installedMult(settings: readonly number[]): number {
  return settings.reduce((m, level) => m * (1 + REQUIREMENT_PER_LEVEL * Math.max(0, level)), 1);
}
