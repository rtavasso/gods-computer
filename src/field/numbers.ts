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

/** Opened by Burn-In's chip of chips: an automaton that makes weavers. */
export const LOOM = {
  name: 'Loom',
  about: 'An automaton that makes weavers: it grows every weaver within reach.',
  price: 2000,
  growth: 1.3,
  /** Weavers a second it adds to each weaver within reach. */
  rate: 0.02,
  reach: 6,
} as const;

/** Upgrades, paid from the whole field's loose structure. */
export const UPGRADES = {
  power: { name: 'Stronger hand', about: 'Each click raises twice as much.', price: 30, growth: 4, max: 12 },
  reach: { name: 'Wider hand', about: 'Each click reaches one cell further.', price: 60, growth: 6, max: 4 },
  halfLife: { name: 'Slower entropy', about: 'Loose structure lasts half again as long before it halves.', price: 120, growth: 5, max: 8 },
} as const;
export type UpgradeId = keyof typeof UPGRADES;

/**
 * A universe: a region of the field held against entropy (D-047). Its
 * structure becomes a floor that never fades and is never spent, it radiates
 * structure around it, and it hosts a game picked by its size.
 */
export const UNIVERSE = {
  name: 'Universe',
  about: 'A region held against entropy. What it holds never fades and is never spent, and a game lives inside it.',
  /** The region's radius in cells. The smallest universe hosts Burn-In. */
  radius: 3,
  /** Loose structure the region needs inside it for a pocket to form. */
  least: 60,
  /** Holding a region costs this much again as it holds (the brief's "have 200, pay 100"). */
  premium: 1,
  /** The premium is paid from the ring this many cells beyond the region's edge. */
  ring: 4,
  /** Structure a universe radiates around itself each second, per unit it holds. */
  radiance: 0.02,
  /** How far beyond its edge a universe radiates, in cells. */
  glowReach: 2,
  /** Founding opens once this many seeds stand on the field. */
  opensAt: 3,
  /**
   * Its reservoir shelters loose structure from entropy, up to this many times
   * what it holds (D-048). What it radiates fills the reservoir first and
   * spills onto the field once it is full.
   */
  shelter: 2,
} as const;

/** A larger universe, opened by Burn-In's final forecast (D-050). */
export const LARGE = {
  radius: 4,
  /** Loose structure the larger region needs inside it. */
  least: 120,
} as const;

/**
 * What a milestone does on the field: grow its universe (`growth`, a share of
 * what it holds), widen its reservoir (`shelter`, a factor), slow entropy
 * everywhere (`halfLife`, a factor), or open something (`opens`).
 */
export interface MilestoneEffect {
  name: string;
  goal: string;
  reward: string;
  growth?: number;
  shelter?: number;
  halfLife?: number;
  opens?: 'loom' | 'large';
}

/**
 * A universe runs on its own once its game has been played to a milestone
 * (D-051): what it holds grows slowly, up to a ceiling set by how far its game
 * has got. Playing deeper raises the ceiling; waiting never does.
 */
export const GLOW = {
  /** It grows by this share of what it held before running on its own, an hour. */
  perHour: 0.25,
  /** Its ceiling: this share of that again, for each round held in its game's best run. */
  perRound: 0.125,
} as const;

export interface GameSpec {
  name: string;
  about: string;
  enter: boolean;
  milestones: Readonly<Record<string, MilestoneEffect>>;
  /** The milestone after which a universe of this game runs on its own, and that goal in words. */
  auto?: { after: string; goal: string };
}

/** The games a universe can host, by size. */
export const GAMES: Readonly<Record<'burn-in' | 'unwritten', GameSpec>> = {
  'burn-in': {
    name: 'Burn-In',
    about: 'Wire boards through eight forecasts. Every board that holds is sealed into a chip for the next.',
    enter: true,
    /** Milestones: each pays once, in the universe that reaches it. */
    milestones: {
      held: { name: 'Held the surge', goal: 'Hold a round', reward: 'the universe grows by half again', growth: 0.5 },
      chip: { name: 'Built on a chip', goal: 'Hold a round with a chip on the board', reward: 'its reservoir shelters twice as much', shelter: 2 },
      round5: { name: 'Round five', goal: 'Hold the fifth round of a run', reward: 'the universe grows by half again', growth: 0.5 },
      nested: { name: 'Chip of chips', goal: 'Seal a chip with a chip inside it', reward: 'looms open on the field: automata that make weavers', opens: 'loom' },
      clean: { name: 'A clean run', goal: 'Hold all eight rounds without losing a fuse', reward: 'entropy slows everywhere: loose structure lasts a quarter longer', halfLife: 1.25 },
      final: { name: 'The final forecast', goal: 'Hold the eighth round', reward: 'a larger region can be held as a universe', opens: 'large' },
    },
    auto: { after: 'held', goal: 'once it has held a round' },
  },
  unwritten: {
    name: 'Unwritten',
    about: 'A larger pocket. It holds, shelters and radiates like any universe.',
    enter: false,
    milestones: {},
  },
};
export type GameId = keyof typeof GAMES;
