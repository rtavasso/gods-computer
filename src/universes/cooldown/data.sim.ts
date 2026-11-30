// Cooldown's numbers: the map, units, heroes, abilities, items and bot tiers.
// Pure data, no logic. Every value here is a starting value to tune; the
// reasons behind them are in docs/universes/cooldown.md.
//
// Coordinates: the lane runs along +x from Blue's fountain (x 250) to
// Orange's (x 9750); y is across the lane. The view tilts this 45° so Blue
// sits bottom-left. Distances are world units ("u"), times are seconds.

export const HZ = 30;
export const DT = 1 / HZ;

export type Team = 0 | 1;
export const BLUE: Team = 0;
export const ORANGE: Team = 1;

// ---------------------------------------------------------------- map

export const MAP = {
  length: 10_000,
  /** Half the lane's width. */
  laneHalf: 470,
  /** Each base is a round room around its core. */
  baseRadius: 1050,
  fountain: [250, 9750] as const,
  /** Own heroes heal here and may shop; the fountain burns enemy heroes. */
  fountainRadius: 520,
  core: [900, 9100] as const,
  inner: [2050, 7950] as const,
  outer: [3450, 6550] as const,
};

// ---------------------------------------------------------------- minions

export type MinionKind = 'melee' | 'caster' | 'siege';

export interface MinionDef {
  hp: number;
  /** Added per minute of match time. */
  hpPerMin: number;
  dmg: number;
  dmgPerMin: number;
  range: number;
  /** Attacks per second. */
  as: number;
  /** 0 = melee (instant after windup). */
  projSpeed: number;
  ms: number;
  r: number;
  armor: number;
  gold: number;
  xp: number;
  /** Share of max HP a tower shot takes. */
  towerShot: number;
  /** Damage multiplier against structures. */
  vsStructure: number;
}

export const MINIONS: Record<MinionKind, MinionDef> = {
  melee: { hp: 420, hpPerMin: 16, dmg: 13, dmgPerMin: 0.6, range: 110, as: 0.8, projSpeed: 0, ms: 325, r: 34, armor: 0, gold: 21, xp: 60, towerShot: 0.3, vsStructure: 1.0 },
  caster: { hp: 280, hpPerMin: 10, dmg: 22, dmgPerMin: 1, range: 500, as: 0.66, projSpeed: 650, ms: 325, r: 30, armor: 0, gold: 14, xp: 30, towerShot: 0.5, vsStructure: 1.0 },
  siege: { hp: 880, hpPerMin: 30, dmg: 40, dmgPerMin: 2, range: 450, as: 0.5, projSpeed: 850, ms: 325, r: 44, armor: 20, gold: 55, xp: 90, towerShot: 0.14, vsStructure: 1.5 },
};

export const WAVE = {
  first: 15,
  every: 30,
  /** From this wave on, every third wave brings a siege minion. */
  siegeFrom: 9,
  /** A minion keeps a hero it was called against for this long. */
  aggroSeconds: 2.5,
  /** Minions within this distance of a hero hit by an enemy hero answer the call. */
  callRadius: 650,
  acquire: 700,
};

// ---------------------------------------------------------------- structures

export const TOWER = {
  r: 95,
  range: 775,
  period: 1.0,
  projSpeed: 1400,
  armor: 30,
  dmg: 150,
  dmgPerMin: 10,
  /** Each consecutive shot on the same hero deals this much more, up to the cap. */
  ramp: 0.4,
  rampCap: 1.2,
  hp: { outer: 1300, inner: 1700 },
  /** Towers and cores take this share of damage when no enemy minion is near (no backdoors). */
  backdoor: 0.35,
  backdoorRadius: 900,
  /** A tower keeps a hero who attacked an allied hero under it for this long. */
  aggroSeconds: 3,
  /** Gold to the hero whose team destroys it. */
  gold: 250,
};

export const CORE = { r: 150, hp: 2200, armor: 30 };

/** Matches that drag on get pushed to an end. */
export const OVERTIME = {
  /** From this minute, minions deal more to structures each minute. */
  from: 7,
  perMinute: 0.3,
  /** From this minute, the front structure on each side decays this share of max HP per second. */
  decayFrom: 13,
  decay: 0.04,
};

// ---------------------------------------------------------------- heroes

export type HeroId = 'aster' | 'rook';
export const HERO_IDS: readonly HeroId[] = ['aster', 'rook'];
export type Slot = 0 | 1 | 2 | 3;
export const SLOT_KEYS = ['Q', 'W', 'E', 'R'] as const;

export interface Stat {
  base: number;
  /** Added per level after 1. */
  per: number;
}

export interface HeroDef {
  id: HeroId;
  name: string;
  role: string;
  blurb: string;
  hp: Stat;
  hpRegen: Stat;
  mana: Stat;
  manaRegen: Stat;
  ad: Stat;
  /** Attacks per second at level 1; grows by `asPer` (a share) per level. */
  as: number;
  asPer: number;
  range: number;
  armor: Stat;
  mr: Stat;
  ms: number;
  r: number;
  /** 0 for melee. */
  projSpeed: number;
  passive: { name: string; text: string };
  abilities: readonly [AbilityDef, AbilityDef, AbilityDef, AbilityDef];
  /** Bot skill order: the slot to rank at each level (R whenever it can). */
  skillOrder: readonly Slot[];
  /** Bot shopping list, in order. */
  build: readonly ItemId[];
}

export interface AbilityDef {
  name: string;
  text: string;
  /** Per rank. */
  cd: readonly number[];
  mana: readonly number[];
  /** Base damage or shield per rank. */
  base: readonly number[];
  /** Ratio of AP (magic) or AD (physical). */
  ratio: number;
  /** Seconds rooted before the effect. */
  windup: number;
  range: number;
  /** What the aim shows: a line, a circle at a point, a cone, or self. */
  aim: 'line' | 'circle' | 'cone' | 'self' | 'dash';
  /** Width (half) for lines, radius for circles, length for cones. */
  size: number;
  /**
   * The shortest this cooldown gets, however low COOLDOWN and haste take it.
   * Stuns, shields, blinks and ultimates have one, so a fast build makes more
   * fights, never a stun-lock or a hero who can't be caught.
   */
  floor?: number;
}

export const MAX_LEVEL = 9;
/** Basic abilities have 3 ranks; rank n needs level 2n−1. The ultimate has 2, at levels 4 and 7. */
export const MAX_RANK = [3, 3, 3, 2] as const;
export const ULT_LEVELS = [4, 7] as const;
/** XP to go from level n to n+1 is 220 + 80·(n−1). */
export function xpToNext(level: number): number {
  return 220 + 80 * (level - 1);
}
/** Seconds dead: 10 + 3 per level (13 s at 1, 37 s at 9). */
export function respawnSeconds(level: number): number {
  return 10 + 3 * level;
}
/** Once a side's inner tower falls, the other side's waves bring a siege minion every time and hit structures this much harder. */
export const BREACH_STRUCTURE_MULT = 1.5;
/** Heroes hit structures harder than their auto attack says, so a won fight turns into a tower. */
export const HERO_VS_STRUCTURE = 1.5;
/** A hero's basic attack on a structure adds this share of its ability power, before the multiplier above. */
export const STRUCTURE_AP_RATIO = 0.5;
export const RECALL_SECONDS = 6;
export const START_GOLD = 500;
export const PASSIVE_GOLD = 2.2;
export const KILL_GOLD = 300;
export function killXp(victimLevel: number): number {
  return 100 + 40 * victimLevel;
}
export const XP_RADIUS = 1400;
/** A hero kill is credited to the enemy hero if it hit the victim this recently. */
export const ASSIST_SECONDS = 10;
export const FOUNTAIN_HEAL = 0.12;
export const FOUNTAIN_BURN = 800;
export const CRIT_MULT = 1.6;

export const HEROES: Record<HeroId, HeroDef> = {
  aster: {
    id: 'aster',
    name: 'Aster',
    role: 'Mage',
    blurb: 'Pokes from range, zones with a slowing well, blinks out, and ends fights with a beam you can see coming.',
    hp: { base: 570, per: 84 },
    hpRegen: { base: 1.2, per: 0.12 },
    mana: { base: 400, per: 40 },
    manaRegen: { base: 5, per: 0.4 },
    ad: { base: 54, per: 3 },
    as: 0.66,
    asPer: 0.02,
    range: 525,
    armor: { base: 18, per: 3.5 },
    mr: { base: 30, per: 1.2 },
    ms: 335,
    r: 52,
    projSpeed: 2200,
    passive: { name: 'Afterglow', text: 'Abilities mark enemy heroes for 4 s. Her next basic attack on a marked hero deals 20 + 6 per level (+25% AP) extra magic damage.' },
    abilities: [
      { name: 'Starbolt', text: 'A bolt that stops at the first enemy it hits.', cd: [5, 4.5, 4], mana: [55, 60, 65], base: [90, 135, 180], ratio: 0.65, windup: 0.2, range: 1050, aim: 'line', size: 75 },
      { name: 'Gravity Well', text: 'A well opens at a point and bursts after 0.65 s, slowing by 35% for 1.5 s.', cd: [9, 8, 7], mana: [70, 75, 80], base: [90, 140, 190], ratio: 0.5, windup: 0.15, range: 850, aim: 'circle', size: 210 },
      { name: 'Phase Step', text: 'Blink a short distance toward the cursor.', cd: [16, 14, 12], mana: [60, 60, 60], base: [0, 0, 0], ratio: 0, windup: 0, range: 420, aim: 'dash', size: 52, floor: 4 },
      { name: 'Supernova', text: 'Rooted for 0.7 s, then a beam burns everything in a long line.', cd: [60, 45], mana: [100, 100], base: [230, 360], ratio: 0.9, windup: 0.7, range: 1400, aim: 'line', size: 120, floor: 20 },
    ],
    skillOrder: [0, 1, 0, 3, 0, 1, 3, 1, 2],
    build: ['focus', 'boots', 'prism', 'charm', 'buckler', 'bulwark'],
  },
  rook: {
    id: 'rook',
    name: 'Rook',
    role: 'Bruiser',
    blurb: 'Charges through the wave, cleaves to heal, shields up, and slams down from the sky to finish.',
    hp: { base: 640, per: 100 },
    hpRegen: { base: 2, per: 0.2 },
    mana: { base: 280, per: 35 },
    manaRegen: { base: 4, per: 0.3 },
    ad: { base: 58, per: 3.4 },
    as: 0.7,
    asPer: 0.025,
    range: 165,
    armor: { base: 32, per: 4 },
    mr: { base: 32, per: 1.5 },
    ms: 345,
    r: 58,
    projSpeed: 0,
    passive: { name: 'Grit', text: 'Below 40% health, gains 25 armor and 25 magic resist.' },
    abilities: [
      { name: 'Cleave', text: 'Swing in an arc in front. Heals for 30% of damage dealt to heroes (10% to minions).', cd: [6, 5.5, 5], mana: [30, 30, 30], base: [60, 95, 130], ratio: 0.7, windup: 0.25, range: 320, aim: 'cone', size: 320 },
      { name: 'Brace', text: 'A shield of 10% max health plus a flat amount for 3 s, and 25% move speed for 2 s.', cd: [15, 13, 11], mana: [50, 50, 50], base: [90, 140, 190], ratio: 0.1, windup: 0, range: 0, aim: 'self', size: 0, floor: 6 },
      { name: 'Charge', text: 'Dash forward; stop at the first enemy hit. A hero hit is stunned for 0.75 s.', cd: [13, 12, 11], mana: [45, 45, 45], base: [50, 85, 120], ratio: 0.5, windup: 0, range: 480, aim: 'dash', size: 60, floor: 4 },
      { name: 'Shatter', text: 'Leap to a point. Landing deals damage in a circle and stuns for 1 s.', cd: [65, 50], mana: [100, 100], base: [160, 260], ratio: 0.8, windup: 0.15, range: 650, aim: 'circle', size: 300, floor: 20 },
    ],
    skillOrder: [0, 2, 1, 3, 0, 0, 3, 2, 2],
    build: ['whetstone', 'boots', 'cleaver', 'buckler', 'charm', 'bulwark'],
  },
};

// Ability tuning that isn't per rank.
export const ASTER = {
  boltSpeed: 1700,
  wellDelay: 0.65,
  wellSlow: 0.35,
  wellSlowSeconds: 1.5,
  markSeconds: 4,
  markBase: 20,
  markPerLevel: 6,
  markRatio: 0.25,
};
export const ROOK = {
  coneHalfAngle: Math.PI / 3,
  healHero: 0.3,
  healMinion: 0.1,
  shieldSeconds: 3,
  braceSpeed: 0.25,
  braceSpeedSeconds: 2,
  chargeSpeed: 1300,
  chargeStun: 0.75,
  leapSeconds: 0.45,
  leapStun: 1.0,
  gritBelow: 0.4,
  gritArmor: 25,
};

// ---------------------------------------------------------------- items

export type ItemId = 'whetstone' | 'focus' | 'charm' | 'buckler' | 'boots' | 'prism' | 'cleaver' | 'bulwark';
export const ITEM_IDS: readonly ItemId[] = ['whetstone', 'focus', 'charm', 'buckler', 'boots', 'prism', 'cleaver', 'bulwark'];
export const INVENTORY = 6;

export interface ItemStats {
  ad?: number;
  ap?: number;
  hp?: number;
  mana?: number;
  armor?: number;
  mr?: number;
  ms?: number;
  haste?: number;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  /** Total cost, including any parts. */
  cost: number;
  stats: ItemStats;
  /** Parts used up when this is bought. */
  from: readonly ItemId[];
  unique?: boolean;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  whetstone: { id: 'whetstone', name: 'Whetstone', cost: 350, stats: { ad: 12 }, from: [] },
  focus: { id: 'focus', name: 'Focus Crystal', cost: 400, stats: { ap: 22 }, from: [] },
  charm: { id: 'charm', name: 'Vital Charm', cost: 400, stats: { hp: 160 }, from: [] },
  buckler: { id: 'buckler', name: 'Buckler', cost: 450, stats: { armor: 18, mr: 18 }, from: [] },
  boots: { id: 'boots', name: 'Swift Boots', cost: 300, stats: { ms: 45 }, from: [], unique: true },
  prism: { id: 'prism', name: 'Prism Staff', cost: 1100, stats: { ap: 65, mana: 300, haste: 15 }, from: ['focus'] },
  cleaver: { id: 'cleaver', name: 'Warcleaver', cost: 1150, stats: { ad: 28, hp: 260, haste: 15 }, from: ['whetstone', 'charm'] },
  bulwark: { id: 'bulwark', name: 'Bulwark', cost: 1250, stats: { armor: 38, mr: 38, hp: 220 }, from: ['buckler', 'charm'] },
};

export const TONIC = { cost: 50, max: 3, heal: 140, seconds: 10 };
export const SELL_SHARE = 0.6;

// ---------------------------------------------------------------- the ladder

export interface TierDef {
  tier: number;
  name: string;
  /** Seconds between decisions. */
  think: number;
  /** Seconds before the bot notices a new skillshot or telegraph. */
  reaction: number;
  /** Chance it tries to dodge a threat it noticed. */
  dodge: number;
  /** Share of the target's movement it leads its skillshots by. */
  lead: number;
  /** Random aim error, radians either side. */
  aimError: number;
  /** How well it predicts a minion's health for last hits: 0 none, 1 perfect. */
  lastHit: number;
  /** Willingness to trade and go in: a kill is attempted at enemy HP below (combo × aggression). */
  aggression: number;
  /** Health share at which it backs off. */
  retreat: number;
  /** Tracks the enemy's cooldowns and tower range when it trades. */
  smart: boolean;
}

export const TIERS: readonly TierDef[] = [
  { tier: 1, name: 'Intern', think: 0.4, reaction: 0.6, dodge: 0.2, lead: 0, aimError: 0.22, lastHit: 0, aggression: 0.7, retreat: 0.22, smart: false },
  { tier: 2, name: 'Junior', think: 0.23, reaction: 0.36, dodge: 0.55, lead: 0.6, aimError: 0.1, lastHit: 0.6, aggression: 0.95, retreat: 0.28, smart: false },
  { tier: 3, name: 'Senior', think: 0.13, reaction: 0.22, dodge: 0.85, lead: 1, aimError: 0.04, lastHit: 1, aggression: 1.1, retreat: 0.3, smart: true },
  { tier: 4, name: 'Staff', think: 0.1, reaction: 0.18, dodge: 0.92, lead: 1, aimError: 0.03, lastHit: 1, aggression: 1.15, retreat: 0.3, smart: true },
  { tier: 5, name: 'Principal', think: 0.067, reaction: 0.15, dodge: 0.97, lead: 1, aimError: 0.02, lastHit: 1, aggression: 1.2, retreat: 0.3, smart: true },
];
/** v1 plays the first three tiers. */
export const V1_TIERS = 3;

export function tierDef(tier: number): TierDef {
  return TIERS[Math.min(TIERS.length, Math.max(1, Math.floor(tier))) - 1]!;
}
