// Every number the field runs on, in one place. All PROVISIONAL: calibrated so
// the first minutes move, never tuned (docs/decisions.md, D-046).

/** The field is a square world of cells; the screen fits it, phone or desktop. */
export const SIZE = 64;

/** One real-time step, in seconds. Offline catch-up takes bigger ones. */
export const STEP = 0.1;
/** The largest step offline catch-up takes, in seconds. */
export const BIG_STEP = 5;
/** Time away is caught up to this many seconds at most. */
export const OFFLINE_CAP = 12 * 3600;

/** Entropy: loose structure halves every this many seconds, before upgrades. */
export const HALF_LIFE = 20;
/** Entropy: how fast loose structure spreads to its neighbours (share per second). */
export const SPREAD = 0.6;

/** A click: how much structure it raises, and over what radius in cells. */
export const RAISE = 5;
export const REACH = 2;

/** Anything placed pays from the loose structure within this many cells of it. */
export const PAY_RADIUS = 6;

/** Generators: structures that make structure (brief, "Structure as currency"). */
export const SEED = {
  name: 'Seed',
  about: 'A small automaton. It raises structure around itself, and never fades.',
  price: 10,
  growth: 1.15,
  /** Structure a second, per seed. */
  rate: 1,
  radius: 2,
} as const;

export const WEAVER = {
  name: 'Weaver',
  about: 'An automaton that makes automata: it grows every seed within reach.',
  price: 250,
  growth: 1.25,
  /** Seeds a second it adds to each seed within reach. */
  rate: 0.05,
  reach: 5,
  /** Weavers can be placed once this many seeds stand on the field. */
  opensAt: 5,
} as const;

/** Upgrades, paid from the whole field's loose structure. */
export const UPGRADES = {
  power: { name: 'Stronger hand', about: 'Each click raises twice as much.', price: 30, growth: 4, max: 12 },
  reach: { name: 'Wider hand', about: 'Each click reaches one cell further.', price: 60, growth: 6, max: 4 },
  halfLife: { name: 'Slower entropy', about: 'Loose structure lasts half again as long before it halves.', price: 120, growth: 5, max: 8 },
} as const;
export type UpgradeId = keyof typeof UPGRADES;
