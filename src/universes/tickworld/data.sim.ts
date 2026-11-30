// Tickworld's rules as data: skills, the XP curve, items, resources, recipes,
// monsters, the quest and the shop. Every number here is written up in
// docs/universes/tickworld.md; the provisional ones are marked there.

// ---------------------------------------------------------------- ticks

/** One game tick at TIME 0, in real seconds. Every action resolves on a tick. */
export const BASE_TICK = 0.6;
/** Below this tick length some actions slip (TIME pushback). */
export const SLIP_BELOW = 0.2;

// ---------------------------------------------------------------- skills

export const SKILLS = ['attack', 'strength', 'defence', 'hitpoints', 'woodcutting', 'fishing', 'mining', 'firemaking', 'cooking', 'smithing'] as const;
export type SkillId = (typeof SKILLS)[number];
export const SKILL_INDEX: Record<SkillId, number> = Object.fromEntries(SKILLS.map((s, i) => [s, i])) as Record<SkillId, number>;
export const SKILL_NAMES: Record<SkillId, string> = {
  attack: 'Attack',
  strength: 'Strength',
  defence: 'Defence',
  hitpoints: 'Hitpoints',
  woodcutting: 'Woodcutting',
  fishing: 'Fishing',
  mining: 'Mining',
  firemaking: 'Firemaking',
  cooking: 'Cooking',
  smithing: 'Smithing',
};
export const GATHERING: readonly SkillId[] = ['woodcutting', 'fishing', 'mining'];

/** Levels stop here in each version (v1 Island: 30). */
export const LEVEL_CAP = [30, 60, 99] as const;

/**
 * XP to go from level L to L+1 is XP_BASE × XP_GROWTH^(L−1), rounded: about
 * 16% more each level (the spec says "about 10%", but with better trees and
 * tools coming in at 12 and 22, 10% and 13% both put level 30 under 90 minutes
 * of chopping; 16% lands it near 2.5 hours). Our own curve.
 */
export const XP_BASE = 100;
export const XP_GROWTH = 1.16;
/** XP_AT[L] is the total XP needed to reach level L (XP_AT[1] = 0). */
export const XP_AT: readonly number[] = (() => {
  const t = [0, 0];
  for (let l = 1; l < 99; l++) t.push(t[l]! + Math.round(XP_BASE * XP_GROWTH ** (l - 1)));
  return t;
})();

export function levelFor(xp: number, cap: number): number {
  let lo = 1;
  let hi = Math.min(cap, 99);
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (XP_AT[mid]! <= xp) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Hitpoints start at level 10, so a new player can take a few hits. */
export const START_HITPOINTS = 10;

// ---------------------------------------------------------------- items

export type Slot = 'weapon' | 'head' | 'body' | 'shield';
export const SLOTS: readonly Slot[] = ['weapon', 'head', 'body', 'shield'];

export interface ItemDef {
  id: string;
  name: string;
  /** Shop value in coins. */
  value: number;
  stack?: boolean;
  /** Kept in the pack when you deposit all (tools). */
  tool?: 'axe' | 'pick' | 'net' | 'rod' | 'spear' | 'tinderbox' | 'hammer';
  /** For axes and picks: added to the chance of success. */
  toolBonus?: number;
  /** Skill level needed to use a tool, or to wear an item. */
  req?: { skill: SkillId; level: number };
  equip?: { slot: Slot; att?: number; str?: number; def?: number; weight: number };
  heals?: number;
  examine: string;
}

const METALS = [
  { id: 'bronze', name: 'Bronze', level: 1, bonus: 0, gear: 1, xp: 15, value: 1 },
  { id: 'iron', name: 'Iron', level: 12, bonus: 0.07, gear: 10, xp: 28, value: 4 },
  { id: 'steel', name: 'Steel', level: 22, bonus: 0.14, gear: 20, xp: 40, value: 12 },
] as const;
export type MetalId = (typeof METALS)[number]['id'];
export { METALS };

const items: ItemDef[] = [
  { id: 'coins', name: 'Coins', value: 1, stack: true, examine: 'Island money, stamped with a lighthouse.' },
  { id: 'net', name: 'Small net', value: 8, tool: 'net', examine: 'For scooping silverfin from the shallows.' },
  { id: 'rod', name: 'Fishing rod', value: 24, tool: 'rod', examine: 'Good for river char.' },
  { id: 'spear', name: 'Harpoon', value: 90, tool: 'spear', req: { skill: 'fishing', level: 20 }, examine: 'For spinefish off the south-east point.' },
  { id: 'tinderbox', name: 'Tinderbox', value: 2, tool: 'tinderbox', examine: 'Flint, steel and a little dry moss.' },
  { id: 'hammer', name: 'Hammer', value: 4, tool: 'hammer', examine: 'For the anvil.' },
  { id: 'pine_log', name: 'Pine logs', value: 4, examine: 'Resinous. They burn bright.' },
  { id: 'oak_log', name: 'Oak logs', value: 12, examine: 'Dense and slow-burning.' },
  { id: 'ash_log', name: 'Ash logs', value: 30, examine: 'Pale, springy wood from the northern slopes.' },
  { id: 'raw_silverfin', name: 'Raw silverfin', value: 3, examine: 'A flicker of a fish.' },
  { id: 'raw_char', name: 'Raw char', value: 10, examine: 'Speckled, cold from the river.' },
  { id: 'raw_spinefish', name: 'Raw spinefish', value: 28, examine: 'Mind the spines.' },
  { id: 'silverfin', name: 'Silverfin', value: 5, heals: 3, examine: 'Crisp. Heals 3.' },
  { id: 'char', name: 'Char', value: 16, heals: 7, examine: 'Flaky and filling. Heals 7.' },
  { id: 'spinefish', name: 'Spinefish', value: 40, heals: 12, examine: 'Rich, once the spines are out. Heals 12.' },
  { id: 'burnt_fish', name: 'Burnt fish', value: 0, examine: 'Charcoal with a tail.' },
  { id: 'copper_ore', name: 'Copper ore', value: 4, examine: 'Green-veined.' },
  { id: 'tin_ore', name: 'Tin ore', value: 4, examine: 'Dull and heavy.' },
  { id: 'iron_ore', name: 'Iron ore', value: 14, examine: 'Rust-red rock.' },
  { id: 'coal', name: 'Coal', value: 24, examine: 'Black, from the moss golems’ plateau.' },
  { id: 'thornback_hide', name: 'Thornback hide', value: 22, examine: 'Bristly. The store buys these.' },
  { id: 'moss_heart', name: 'Moss heart', value: 260, examine: 'Still faintly warm and green.' },
  { id: 'wyrm_scale', name: 'Wyrm scale', value: 400, examine: 'A blue-black scale the size of a plate.' },
  { id: 'brine_pearl', name: 'Brine pearl', value: 2500, examine: 'It holds a little light inside, like the beacon.' },
  { id: 'bronze_bracket', name: 'Bronze bracket', value: 20, examine: 'A collar for the beacon’s brazier.' },
];

const GEAR = [
  { kind: 'axe', name: 'axe', bars: 1, lvl: 0 },
  { kind: 'pick', name: 'pickaxe', bars: 1, lvl: 1 },
  { kind: 'sword', name: 'sword', bars: 2, lvl: 3 },
  { kind: 'helm', name: 'helm', bars: 2, lvl: 4 },
  { kind: 'shield', name: 'shield', bars: 3, lvl: 6 },
  { kind: 'body', name: 'platebody', bars: 4, lvl: 8 },
] as const;
export { GEAR };

for (const m of METALS) {
  const t = METALS.indexOf(m);
  items.push({ id: `${m.id}_bar`, name: `${m.name} bar`, value: 6 * m.value + 4, examine: `A bar of ${m.id}.` });
  items.push({ id: `${m.id}_axe`, name: `${m.name} axe`, value: 16 * m.value, tool: 'axe', toolBonus: m.bonus, req: { skill: 'woodcutting', level: [1, 6, 16][t]! }, examine: `Chops trees. ${t ? `Better than ${METALS[t - 1]!.id}.` : 'It will do.'}` });
  items.push({ id: `${m.id}_pick`, name: `${m.name} pickaxe`, value: 16 * m.value, tool: 'pick', toolBonus: m.bonus, req: { skill: 'mining', level: [1, 6, 16][t]! }, examine: `Breaks rock. ${t ? `Better than ${METALS[t - 1]!.id}.` : 'It will do.'}` });
  const req = (skill: SkillId) => ({ skill, level: m.gear });
  items.push({ id: `${m.id}_sword`, name: `${m.name} sword`, value: 30 * m.value, req: req('attack'), equip: { slot: 'weapon', att: [4, 8, 13][t]!, str: [3, 6, 10][t]!, weight: 1 }, examine: 'Sharp on both edges.' });
  items.push({ id: `${m.id}_helm`, name: `${m.name} helm`, value: 25 * m.value, req: req('defence'), equip: { slot: 'head', def: [2, 4, 6][t]!, weight: 1 }, examine: 'Keeps your head on.' });
  items.push({ id: `${m.id}_shield`, name: `${m.name} shield`, value: 40 * m.value, req: req('defence'), equip: { slot: 'shield', def: [3, 6, 9][t]!, weight: 2 }, examine: 'Round and dented.' });
  items.push({ id: `${m.id}_body`, name: `${m.name} platebody`, value: 60 * m.value, req: req('defence'), equip: { slot: 'body', def: [5, 9, 14][t]!, weight: 4 }, examine: 'Heavy, but worth it.' });
}

export const ITEMS: Readonly<Record<string, ItemDef>> = Object.fromEntries(items.map((i) => [i.id, i]));
export const ITEM_IDS: readonly string[] = items.map((i) => i.id);

// ---------------------------------------------------------------- resources

export interface ResourceDef {
  /** Object type on the map. */
  type: string;
  name: string;
  skill: SkillId;
  verb: 'Chop' | 'Mine' | 'Net' | 'Fish' | 'Harpoon';
  level: number;
  xp: number;
  item: string;
  tool: NonNullable<ItemDef['tool']>;
  /** Chance a swing succeeds at the resource's own level, before tools. */
  base: number;
  /** Added per level above the resource's level. */
  slope: number;
  /** Chance the resource is used up after each success (1: every time). */
  deplete: number;
  /** Ticks to grow back, before RESPAWN. */
  respawn: number;
}

/** Ticks per swing when you just keep at it. */
export const SWING_TICKS = 4;
/** A strike landed on the third tick of a swing rolls early, at this bonus. */
export const STRIKE_TICK = 3;
export const STRIKE_BONUS = 1.25;
export const P_CAP = 0.9;
export const P_CAP_STRIKE = 0.97;

export const RESOURCES: Readonly<Record<string, ResourceDef>> = Object.fromEntries(
  (
    [
      { type: 'pine', name: 'Pine', skill: 'woodcutting', verb: 'Chop', level: 1, xp: 20, item: 'pine_log', tool: 'axe', base: 0.32, slope: 0.012, deplete: 1, respawn: 14 },
      { type: 'oak', name: 'Oak', skill: 'woodcutting', verb: 'Chop', level: 12, xp: 42, item: 'oak_log', tool: 'axe', base: 0.3, slope: 0.012, deplete: 1 / 6, respawn: 24 },
      { type: 'ash', name: 'Ash', skill: 'woodcutting', verb: 'Chop', level: 22, xp: 66, item: 'ash_log', tool: 'axe', base: 0.26, slope: 0.012, deplete: 1 / 9, respawn: 40 },
      { type: 'copper', name: 'Copper rocks', skill: 'mining', verb: 'Mine', level: 1, xp: 18, item: 'copper_ore', tool: 'pick', base: 0.36, slope: 0.013, deplete: 1, respawn: 8 },
      { type: 'tin', name: 'Tin rocks', skill: 'mining', verb: 'Mine', level: 1, xp: 18, item: 'tin_ore', tool: 'pick', base: 0.36, slope: 0.013, deplete: 1, respawn: 8 },
      { type: 'iron', name: 'Iron rocks', skill: 'mining', verb: 'Mine', level: 12, xp: 36, item: 'iron_ore', tool: 'pick', base: 0.32, slope: 0.013, deplete: 1, respawn: 14 },
      { type: 'coal', name: 'Coal rocks', skill: 'mining', verb: 'Mine', level: 22, xp: 52, item: 'coal', tool: 'pick', base: 0.27, slope: 0.012, deplete: 1, respawn: 30 },
      { type: 'spot-net', name: 'Shallows', skill: 'fishing', verb: 'Net', level: 1, xp: 15, item: 'raw_silverfin', tool: 'net', base: 0.46, slope: 0.012, deplete: 0, respawn: 0 },
      { type: 'spot-rod', name: 'River pool', skill: 'fishing', verb: 'Fish', level: 10, xp: 32, item: 'raw_char', tool: 'rod', base: 0.38, slope: 0.012, deplete: 0, respawn: 0 },
      { type: 'spot-spear', name: 'Spinefish run', skill: 'fishing', verb: 'Harpoon', level: 20, xp: 55, item: 'raw_spinefish', tool: 'spear', base: 0.3, slope: 0.012, deplete: 0, respawn: 0 },
    ] satisfies ResourceDef[]
  ).map((r) => [r.type, r]),
);

/** Chance a swing succeeds, before the strike bonus. */
export function gatherChance(res: ResourceDef, level: number, toolBonus: number): number {
  return Math.min(P_CAP, Math.max(0.02, res.base + res.slope * (level - res.level) + toolBonus));
}

// ---------------------------------------------------------------- processing

export interface CookDef {
  raw: string;
  cooked: string;
  level: number;
  xp: number;
  /** Chance to burn at the fish's own level; falls by BURN_SLOPE per level. */
  burn: number;
}
export const COOK_TICKS = 4;
export const BURN_SLOPE = 0.035;
/** A range burns less than a fire. */
export const RANGE_BURN_BONUS = 0.06;
export const COOKING: readonly CookDef[] = [
  { raw: 'raw_silverfin', cooked: 'silverfin', level: 1, xp: 22, burn: 0.42 },
  { raw: 'raw_char', cooked: 'char', level: 10, xp: 48, burn: 0.46 },
  { raw: 'raw_spinefish', cooked: 'spinefish', level: 20, xp: 74, burn: 0.5 },
];
export function burnChance(c: CookDef, level: number, range: boolean): number {
  return Math.min(0.9, Math.max(0, c.burn - BURN_SLOPE * (level - c.level) - (range ? RANGE_BURN_BONUS : 0)));
}

export interface LogFireDef {
  log: string;
  level: number;
  xp: number;
}
/** Ticks per attempt to light a fire. */
export const LIGHT_TICKS = 3;
/** Ticks a fire burns. */
export const FIRE_TICKS = 90;
export const FIREMAKING: readonly LogFireDef[] = [
  { log: 'pine_log', level: 1, xp: 40 },
  { log: 'oak_log', level: 12, xp: 62 },
  { log: 'ash_log', level: 22, xp: 95 },
];
export function lightChance(f: LogFireDef, level: number): number {
  return Math.min(0.95, Math.max(0.2, 0.5 + 0.03 * (level - f.level)));
}

export interface SmeltDef {
  bar: string;
  inputs: readonly [string, number][];
  level: number;
  xp: number;
  /** Chance the bar comes out right (iron is fussy). */
  chance: (level: number) => number;
}
export const SMELT_TICKS = 4;
export const SMELTING: readonly SmeltDef[] = [
  { bar: 'bronze_bar', inputs: [['copper_ore', 1], ['tin_ore', 1]], level: 1, xp: 8, chance: () => 1 },
  { bar: 'iron_bar', inputs: [['iron_ore', 1]], level: 12, xp: 14, chance: (l) => Math.min(1, 0.7 + 0.03 * (l - 12)) },
  { bar: 'steel_bar', inputs: [['iron_ore', 1], ['coal', 2]], level: 22, xp: 20, chance: () => 1 },
];

export interface SmithDef {
  id: string;
  product: string;
  bar: string;
  bars: number;
  level: number;
  xp: number;
}
export const SMITH_TICKS = 4;
export const SMITHING: readonly SmithDef[] = [
  ...METALS.flatMap((m) =>
    GEAR.map((g) => ({ id: `${m.id}_${g.kind}`, product: `${m.id}_${g.kind}`, bar: `${m.id}_bar`, bars: g.bars, level: Math.max(1, m.level + g.lvl), xp: m.xp * g.bars })),
  ),
  { id: 'bronze_bracket', product: 'bronze_bracket', bar: 'bronze_bar', bars: 2, level: 5, xp: 30 },
];

// ---------------------------------------------------------------- combat

export type Style = 'accurate' | 'aggressive' | 'defensive';
export const STYLES: readonly Style[] = ['accurate', 'aggressive', 'defensive'];
export const STYLE_SKILL: Record<Style, SkillId> = { accurate: 'attack', aggressive: 'strength', defensive: 'defence' };
export const ATTACK_TICKS = 4;
/** Eating holds your next swing back this many ticks. */
export const EAT_DELAY = 2;
/** XP per point of damage: to the style's skill, and to hitpoints. */
export const XP_PER_DAMAGE = 6;
export const HP_XP_PER_DAMAGE = 2;

export function hitChance(att: number, def: number): number {
  return Math.min(0.95, Math.max(0.08, 0.5 + 0.03 * (att - def)));
}
export function maxHit(str: number): number {
  return 1 + Math.floor(str / 5);
}

export interface Drop {
  item: string;
  min: number;
  max: number;
  chance: number;
}
export interface MonsterDef {
  type: string;
  name: string;
  level: number;
  hp: number;
  att: number;
  str: number;
  def: number;
  /** Ticks between its attacks. */
  speed: number;
  /** Ticks to come back after dying, before RESPAWN. */
  respawn: number;
  aggressive: boolean;
  drops: readonly Drop[];
  examine: string;
}
export const MONSTERS: Readonly<Record<string, MonsterDef>> = {
  skitter: {
    type: 'skitter',
    name: 'Skitter',
    level: 3,
    hp: 5,
    att: 1,
    str: 0,
    def: 1,
    speed: 5,
    respawn: 20,
    aggressive: false,
    drops: [
      { item: 'coins', min: 2, max: 8, chance: 0.5 },
      { item: 'raw_silverfin', min: 1, max: 1, chance: 0.2 },
      { item: 'copper_ore', min: 1, max: 1, chance: 0.06 },
      { item: 'tin_ore', min: 1, max: 1, chance: 0.06 },
    ],
    examine: 'All legs and opinions.',
  },
  boar: {
    type: 'boar',
    name: 'Thornback boar',
    level: 10,
    hp: 14,
    att: 9,
    str: 8,
    def: 8,
    speed: 4,
    respawn: 30,
    aggressive: false,
    drops: [
      { item: 'coins', min: 8, max: 24, chance: 0.7 },
      { item: 'thornback_hide', min: 1, max: 1, chance: 0.4 },
      { item: 'iron_ore', min: 1, max: 1, chance: 0.08 },
    ],
    examine: 'It has been eating the oak acorns again.',
  },
  golem: {
    type: 'golem',
    name: 'Moss golem',
    level: 20,
    hp: 26,
    att: 17,
    str: 16,
    def: 19,
    speed: 5,
    respawn: 40,
    aggressive: false,
    drops: [
      { item: 'coins', min: 20, max: 60, chance: 0.6 },
      { item: 'coal', min: 1, max: 2, chance: 0.4 },
      { item: 'iron_ore', min: 1, max: 2, chance: 0.25 },
      { item: 'moss_heart', min: 1, max: 1, chance: 0.02 },
    ],
    examine: 'A boulder that decided to stand up.',
  },
  wyrm: {
    type: 'wyrm',
    name: 'Brinewyrm',
    level: 38,
    hp: 110,
    att: 22,
    str: 22,
    def: 20,
    speed: 5,
    respawn: 120,
    aggressive: true,
    drops: [
      { item: 'coins', min: 300, max: 600, chance: 1 },
      { item: 'wyrm_scale', min: 1, max: 1, chance: 1 },
      { item: 'brine_pearl', min: 1, max: 1, chance: 0.1 },
    ],
    examine: 'It keeps the tide cove for itself.',
  },
};
/** The wyrm's Tidal slam: every SLAM_EVERY ticks it marks your tile and the four around it; SLAM_WARN ticks later the wave lands. */
export const SLAM_EVERY = 11;
export const SLAM_WARN = 2;
export const SLAM_MIN = 12;
export const SLAM_MAX = 20;
/** A slam that misses leaves the wyrm dazed for this many ticks. */
export const DAZE_TICKS = 4;
/** Monsters give up the chase this far from home. */
export const LEASH = 7;

// ---------------------------------------------------------------- run energy

export const RUN_MAX = 100;
/** Energy per tile run, plus RUN_WEIGHT per kilo of gear, times GRAVITY. */
export const RUN_COST = 0.55;
export const RUN_WEIGHT = 0.06;
/** Energy back per tick when not running. */
export const RUN_REGEN = 0.45;

// ---------------------------------------------------------------- the store

export interface StockDef {
  item: string;
  /** How many the store keeps; it restocks one every RESTOCK_TICKS. */
  stock: number;
}
export const STORE: readonly StockDef[] = [
  { item: 'bronze_axe', stock: 5 },
  { item: 'bronze_pick', stock: 5 },
  { item: 'net', stock: 5 },
  { item: 'rod', stock: 3 },
  { item: 'spear', stock: 2 },
  { item: 'tinderbox', stock: 5 },
  { item: 'hammer', stock: 5 },
  { item: 'silverfin', stock: 10 },
];
export const RESTOCK_TICKS = 50;
/** The store pays this share of an item's value for the first one... */
export const SELL_SHARE = 0.45;
/** ...and 3% less for each it already holds, down to a fifth (prices follow supply). */
export const SELL_GLUT = 0.03;
export function sellPrice(item: string, held: number): number {
  const def = ITEMS[item];
  if (!def || def.value <= 0) return 0;
  return Math.max(0, Math.floor(def.value * SELL_SHARE * Math.max(0.2, 1 - SELL_GLUT * held)));
}
export function buyPrice(item: string): number {
  return Math.max(1, Math.ceil(ITEMS[item]?.value ?? 1));
}

// ---------------------------------------------------------------- quest

export const QUEST = {
  id: 'light-on-the-water',
  name: 'Light on the Water',
  /** Quest points it gives. */
  points: 2,
  logs: 'oak_log',
  logCount: 5,
  /** Firemaking level to light the beacon. */
  lightLevel: 10,
  rewardXp: { firemaking: 650, smithing: 400 } as Partial<Record<SkillId, number>>,
  rewardCoins: 250,
  steps: ['Bring Keeper Ilse 5 oak logs.', 'Smith a bronze bracket and bring it to her.', 'Light the beacon.'],
} as const;
/** Each quest point adds this much to complexity. */
export const QP_COMPLEXITY = 5;

// ---------------------------------------------------------------- start

export const START_ITEMS: readonly [string, number][] = [
  ['bronze_axe', 1],
  ['bronze_pick', 1],
  ['net', 1],
  ['tinderbox', 1],
  ['hammer', 1],
  ['coins', 30],
];
