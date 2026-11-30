// Strata's matter: every tile, every item, every recipe, as data. The rules
// that read these tables live in world.sim.ts (sand, light, rooms) and
// sim.ts (mining, placing, crafting, smelting). Numbers are in
// docs/universes/strata.md; change them here and there together.

export const W = 400;
export const H = 200;

/** Tile ids. Stored one byte per cell. */
export const T = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  SAND: 3,
  GRAVEL: 4,
  STONE: 5,
  SLATE: 6,
  BASALT: 7,
  BEDROCK: 8,
  COAL: 9,
  IRON: 10,
  CRYSTAL: 11,
  TRUNK: 12,
  LEAVES: 13,
  PLANKS: 14,
  TORCH: 15,
  BENCH: 16,
  FURNACE: 17,
  DOOR: 18,
  DOOR_TOP: 19,
  LADDER: 20,
  GLASS: 21,
  BRICKS: 22,
  CHEST: 23,
  LAMP: 24,
} as const;
export const TILE_COUNT = 25;

/** How a tile behaves when nothing holds it up. */
export type Fall = 'none' | 'sand' | 'gravel' | 'heavy';
/** What a tile needs next to it to stay put. */
export type Support = 'none' | 'below' | 'side';

export interface TileDef {
  id: number;
  name: string;
  /** Seconds to mine by hand at the surface. Infinity: unbreakable. */
  hardness: number;
  /** Pickaxe tier needed: 0 hand, 1 wood, 2 stone, 3 iron. */
  tier: number;
  /** Blocks the player and crawlers. */
  solid: boolean;
  /** Light lost passing into this tile (1 open air, 4 rock). */
  decay: number;
  /** Light it gives off, 0 to 15. */
  light: number;
  fall: Fall;
  support: Support;
  /** Item it drops when mined, if any. */
  drop: string | null;
  /** Crawlers can't pass it (doors). */
  blocksCrawlers?: boolean;
  climb?: boolean;
  /** Opens a panel when used. */
  station?: 'craft' | 'furnace' | 'chest';
}

function def(d: Omit<TileDef, 'decay' | 'light' | 'fall' | 'support'> & Partial<TileDef>): TileDef {
  return { decay: d.solid ? 4 : 1, light: 0, fall: 'none', support: 'none', ...d };
}

export const TILES: readonly TileDef[] = [
  def({ id: T.AIR, name: 'air', hardness: 0, tier: 0, solid: false, drop: null }),
  def({ id: T.GRASS, name: 'grass', hardness: 0.6, tier: 0, solid: true, drop: 'dirt', fall: 'heavy' }),
  def({ id: T.DIRT, name: 'dirt', hardness: 0.6, tier: 0, solid: true, drop: 'dirt', fall: 'heavy' }),
  def({ id: T.SAND, name: 'sand', hardness: 0.5, tier: 0, solid: true, drop: 'sand', fall: 'sand' }),
  def({ id: T.GRAVEL, name: 'gravel', hardness: 0.7, tier: 0, solid: true, drop: 'gravel', fall: 'gravel' }),
  def({ id: T.STONE, name: 'stone', hardness: 1.5, tier: 1, solid: true, drop: 'stone', fall: 'heavy' }),
  def({ id: T.SLATE, name: 'slate', hardness: 2.5, tier: 2, solid: true, drop: 'slate', fall: 'heavy' }),
  def({ id: T.BASALT, name: 'basalt', hardness: 3.5, tier: 3, solid: true, drop: 'basalt' }),
  def({ id: T.BEDROCK, name: 'bedrock', hardness: Infinity, tier: 9, solid: true, drop: null }),
  def({ id: T.COAL, name: 'coal ore', hardness: 1.8, tier: 1, solid: true, drop: 'coal', fall: 'heavy' }),
  def({ id: T.IRON, name: 'iron ore', hardness: 2.5, tier: 2, solid: true, drop: 'iron_ore', fall: 'heavy' }),
  def({ id: T.CRYSTAL, name: 'crystal', hardness: 4, tier: 3, solid: true, drop: 'crystal', light: 3 }),
  def({ id: T.TRUNK, name: 'tree', hardness: 1.2, tier: 0, solid: false, drop: 'log' }),
  def({ id: T.LEAVES, name: 'leaves', hardness: 0.15, tier: 0, solid: false, drop: null, decay: 2 }),
  def({ id: T.PLANKS, name: 'planks', hardness: 0.8, tier: 0, solid: true, drop: 'planks', fall: 'heavy' }),
  def({ id: T.TORCH, name: 'torch', hardness: 0, tier: 0, solid: false, drop: 'torch', light: 8, support: 'side' }),
  def({ id: T.BENCH, name: 'workbench', hardness: 0.8, tier: 0, solid: false, drop: 'workbench', support: 'below', station: 'craft' }),
  def({ id: T.FURNACE, name: 'furnace', hardness: 2, tier: 1, solid: false, drop: 'furnace', support: 'below', station: 'furnace', light: 4 }),
  def({ id: T.DOOR, name: 'door', hardness: 0.8, tier: 0, solid: false, drop: 'door', support: 'below', blocksCrawlers: true }),
  def({ id: T.DOOR_TOP, name: 'door', hardness: 0.8, tier: 0, solid: false, drop: null, blocksCrawlers: true }),
  def({ id: T.LADDER, name: 'ladder', hardness: 0.4, tier: 0, solid: false, drop: 'ladder', climb: true }),
  def({ id: T.GLASS, name: 'glass', hardness: 0.4, tier: 0, solid: true, drop: 'glass', decay: 1, fall: 'heavy' }),
  def({ id: T.BRICKS, name: 'stone bricks', hardness: 2, tier: 1, solid: true, drop: 'bricks', fall: 'heavy' }),
  def({ id: T.CHEST, name: 'chest', hardness: 0.8, tier: 0, solid: false, drop: 'chest', support: 'below', station: 'chest' }),
  def({ id: T.LAMP, name: 'lamp', hardness: 0.5, tier: 0, solid: false, drop: 'lamp', light: 12, support: 'side' }),
];

export function tileDef(id: number): TileDef {
  return TILES[id] ?? TILES[0]!;
}

// ---------------------------------------------------------------- items

export interface ItemDef {
  id: string;
  name: string;
  /** Most in one inventory slot. */
  stack: number;
  /** Tile it places, if it's a block or furniture. */
  place?: number;
  /** A pickaxe: tier it can mine and its speed multiplier. */
  pick?: { tier: number; speed: number };
  /** A sword: damage per hit. */
  sword?: { damage: number };
  /** Smelts this many items when burned in a furnace. */
  fuel?: number;
  /** What the furnace turns it into. */
  smelt?: string;
}

const items: ItemDef[] = [
  { id: 'dirt', name: 'Dirt', stack: 99, place: T.DIRT },
  { id: 'sand', name: 'Sand', stack: 99, place: T.SAND, smelt: 'glass' },
  { id: 'gravel', name: 'Gravel', stack: 99, place: T.GRAVEL },
  { id: 'stone', name: 'Stone', stack: 99, place: T.STONE },
  { id: 'slate', name: 'Slate', stack: 99, place: T.SLATE },
  { id: 'basalt', name: 'Basalt', stack: 99, place: T.BASALT },
  { id: 'coal', name: 'Coal', stack: 99, fuel: 8 },
  { id: 'iron_ore', name: 'Iron ore', stack: 99, smelt: 'iron_bar' },
  { id: 'crystal', name: 'Crystal', stack: 99 },
  { id: 'log', name: 'Log', stack: 99, fuel: 3, smelt: 'coal' },
  { id: 'planks', name: 'Planks', stack: 99, place: T.PLANKS, fuel: 1 },
  { id: 'stick', name: 'Stick', stack: 99 },
  { id: 'torch', name: 'Torch', stack: 99, place: T.TORCH },
  { id: 'workbench', name: 'Workbench', stack: 99, place: T.BENCH },
  { id: 'furnace', name: 'Furnace', stack: 99, place: T.FURNACE },
  { id: 'door', name: 'Door', stack: 99, place: T.DOOR },
  { id: 'ladder', name: 'Ladder', stack: 99, place: T.LADDER },
  { id: 'glass', name: 'Glass', stack: 99, place: T.GLASS },
  { id: 'bricks', name: 'Stone bricks', stack: 99, place: T.BRICKS },
  { id: 'chest', name: 'Chest', stack: 99, place: T.CHEST },
  { id: 'lamp', name: 'Lamp', stack: 99, place: T.LAMP },
  { id: 'glow_dust', name: 'Glow dust', stack: 99 },
  { id: 'iron_bar', name: 'Iron bar', stack: 99 },
  { id: 'wood_pick', name: 'Wooden pickaxe', stack: 1, pick: { tier: 1, speed: 2 } },
  { id: 'stone_pick', name: 'Stone pickaxe', stack: 1, pick: { tier: 2, speed: 3 } },
  { id: 'iron_pick', name: 'Iron pickaxe', stack: 1, pick: { tier: 3, speed: 4.5 } },
  { id: 'crystal_pick', name: 'Crystal pickaxe', stack: 1, pick: { tier: 4, speed: 7 } },
  { id: 'wood_sword', name: 'Wooden sword', stack: 1, sword: { damage: 3 } },
  { id: 'stone_sword', name: 'Stone sword', stack: 1, sword: { damage: 4 } },
  { id: 'iron_sword', name: 'Iron sword', stack: 1, sword: { damage: 6 } },
];

export const ITEMS: Readonly<Record<string, ItemDef>> = Object.fromEntries(items.map((i) => [i.id, i]));
export const ITEM_IDS: readonly string[] = items.map((i) => i.id);

/** Bare hands, when no pickaxe or sword is carried. */
export const HAND = { tier: 0, speed: 1, damage: 1 };

// ---------------------------------------------------------------- recipes

export interface Recipe {
  id: string;
  out: string;
  n: number;
  needs: readonly (readonly [string, number])[];
  /** 'hand': anywhere. 'bench': within reach of a workbench. */
  station: 'hand' | 'bench';
}

export const RECIPES: readonly Recipe[] = [
  { id: 'planks', out: 'planks', n: 4, needs: [['log', 1]], station: 'hand' },
  { id: 'stick', out: 'stick', n: 4, needs: [['planks', 2]], station: 'hand' },
  { id: 'workbench', out: 'workbench', n: 1, needs: [['planks', 6]], station: 'hand' },
  { id: 'torch', out: 'torch', n: 4, needs: [['stick', 1], ['coal', 1]], station: 'hand' },
  { id: 'wood_pick', out: 'wood_pick', n: 1, needs: [['planks', 3], ['stick', 2]], station: 'bench' },
  { id: 'wood_sword', out: 'wood_sword', n: 1, needs: [['planks', 2], ['stick', 1]], station: 'bench' },
  { id: 'stone_pick', out: 'stone_pick', n: 1, needs: [['stone', 3], ['stick', 2]], station: 'bench' },
  { id: 'stone_sword', out: 'stone_sword', n: 1, needs: [['stone', 2], ['stick', 1]], station: 'bench' },
  { id: 'furnace', out: 'furnace', n: 1, needs: [['stone', 10]], station: 'bench' },
  { id: 'door', out: 'door', n: 1, needs: [['planks', 6]], station: 'bench' },
  { id: 'ladder', out: 'ladder', n: 4, needs: [['stick', 4]], station: 'bench' },
  { id: 'chest', out: 'chest', n: 1, needs: [['planks', 8]], station: 'bench' },
  { id: 'bricks', out: 'bricks', n: 4, needs: [['stone', 4]], station: 'bench' },
  { id: 'iron_pick', out: 'iron_pick', n: 1, needs: [['iron_bar', 3], ['stick', 2]], station: 'bench' },
  { id: 'iron_sword', out: 'iron_sword', n: 1, needs: [['iron_bar', 2], ['stick', 1]], station: 'bench' },
  { id: 'lamp', out: 'lamp', n: 1, needs: [['glow_dust', 2], ['glass', 1], ['iron_bar', 1]], station: 'bench' },
  { id: 'crystal_pick', out: 'crystal_pick', n: 1, needs: [['crystal', 5], ['iron_bar', 2], ['stick', 2]], station: 'bench' },
];

export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((r) => r.id === id);
}

/** Every item that can come out of crafting or smelting: the ceiling of "distinct items crafted". */
export const CRAFTABLE: readonly string[] = [...new Set([...RECIPES.map((r) => r.out), ...items.filter((i) => i.smelt).map((i) => i.smelt!)])];

// ---------------------------------------------------------------- the world's numbers

/** Fixed frames per second inside simulate (player, crawlers, mining). */
export const FPS = 60;
/** Sand and light update every this many frames (20 per second). */
export const WORLD_EVERY = 3;
/** A focused call longer than this many frames is a stall, not play: it runs unattended. */
export const MAX_DETAIL_FRAMES = 30;
/** Rough surface height; depth for hardness is measured from here. */
export const SURFACE_Y = 60;
/** Hardness triples every this many tiles below SURFACE_Y. */
export const HARDNESS_TRIPLES_EVERY = 50;
/** Seconds to smelt one item at TIME 0. */
export const SMELT_SECONDS = 4;
export const INVENTORY_SLOTS = 30;
export const HOTBAR_SLOTS = 10;
/** Crafting at a bench needs one within this many tiles. */
export const BENCH_RANGE = 4.5;
