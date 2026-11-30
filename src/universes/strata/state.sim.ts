// Strata's state shape, inventory helpers, and saving. The live tiles (a
// World) are rebuilt from the seed and saved edits; everything else here is
// plain data.
import { HOTBAR_SLOTS, INVENTORY_SLOTS, ITEMS, W } from './tiles.sim.ts';
import type { World } from './world.sim.ts';

export interface Stack {
  id: string;
  n: number;
}
export type Inv = (Stack | null)[];

export interface Player {
  /** Middle of the body, in tiles. */
  x: number;
  /** Feet, in tiles (y grows downward). */
  y: number;
  vx: number;
  vy: number;
  ground: boolean;
  hp: number;
  face: number;
  coyote: number;
  jumpBuf: number;
  /** The rise was already cut short this jump. */
  cut: boolean;
  /** Highest point (smallest y) since last standing, for fall damage. */
  peak: number;
  /** Seconds since last damage. */
  hurtT: number;
  regenT: number;
  buriedT: number;
  attackCd: number;
}

export interface Input {
  left: boolean;
  right: boolean;
  jump: boolean;
  down: boolean;
}

export interface Aim {
  x: number;
  y: number;
  mining: boolean;
}

export interface Furnace {
  at: number;
  input: Stack | null;
  fuel: Stack | null;
  out: Stack | null;
  /** Seconds into the item being smelted (at TIME 0). */
  p: number;
  /** Items the burning fuel can still smelt. */
  credits: number;
  /** An item is in the fire (its fuel already paid). */
  cooking: boolean;
}

export interface Chest {
  at: number;
  items: Inv;
}

export interface Crawler {
  id: number;
  x: number;
  y: number;
  hp: number;
  cd: number;
  path: number[];
  repath: number;
  /** Seconds without a way toward the player. */
  stuck: number;
}

export interface Bag {
  id: number;
  x: number;
  y: number;
  items: Stack[];
}

export interface Counts {
  mined: number;
  placed: number;
  smelted: number;
  deaths: number;
  kills: number;
}

export type Panel = 'craft' | 'furnace' | 'chest' | 'inventory';

export interface StrataEvent {
  frame: number;
  text: string;
}

export interface StrataState {
  seed: number;
  version: number;
  /** ENTROPY step the world was generated with; null until first opened. */
  ekey: number | null;
  /** Where the player wakes. Null until the world exists. */
  spawn: { x: number; y: number } | null;
  /** Days since creation (fraction is the time of day); starts at 0.04. */
  clock: number;
  /** Fine frames run while open. */
  frames: number;
  facc: number;
  /** World ticks (falling) run, and the fraction toward the next. */
  wtick: number;
  wacc: number;
  /** The live world, or null until it is needed. Not saved as is. */
  world: World | null;
  /** Saved edits and falling set, waiting for the world to be rebuilt. */
  pendingEdits: string;
  pendingActive: string;
  pendingRegime: number;
  player: Player;
  input: Input;
  aim: Aim | null;
  /** Tile being mined and how far along (0–1). */
  mine: { i: number; p: number } | null;
  inv: Inv;
  sel: number;
  furnaces: Furnace[];
  chests: Chest[];
  crawlers: Crawler[];
  bags: Bag[];
  nextId: number;
  /** Distinct items crafted or smelted, in the order first made. */
  crafted: string[];
  rooms: number;
  counts: Counts;
  /** Blocks moved per second while open (smoothed). */
  rate: number;
  spawnT: number;
  // Not saved: what the screen shows.
  ui: { panel: Panel | null; at: number };
  events: StrataEvent[];
}

export function newPlayer(x: number, y: number): Player {
  return { x, y, vx: 0, vy: 0, ground: false, hp: 20, face: 1, coyote: 0, jumpBuf: 0, cut: false, peak: y, hurtT: 99, regenT: 0, buriedT: 0, attackCd: 0 };
}

export function emptyInv(n = INVENTORY_SLOTS): Inv {
  return Array.from({ length: n }, () => null);
}

// ---------------------------------------------------------------- inventory

export function stackLimit(id: string): number {
  return ITEMS[id]?.stack ?? 99;
}

export function countItem(inv: Inv, id: string): number {
  let n = 0;
  for (const s of inv) if (s && s.id === id) n += s.n;
  return n;
}

/** Room for `n` more of `id`? */
export function roomFor(inv: Inv, id: string): number {
  const lim = stackLimit(id);
  let room = 0;
  for (const s of inv) {
    if (!s) room += lim;
    else if (s.id === id) room += lim - s.n;
  }
  return room;
}

/** Add items, filling stacks then the first empty slots (hotbar first). Returns what didn't fit. */
export function addItem(inv: Inv, id: string, n: number): number {
  if (!ITEMS[id] || n <= 0) return 0;
  const lim = stackLimit(id);
  let left = n;
  for (const s of inv) {
    if (left <= 0) break;
    if (s && s.id === id && s.n < lim) {
      const k = Math.min(lim - s.n, left);
      s.n += k;
      left -= k;
    }
  }
  for (let i = 0; i < inv.length && left > 0; i++) {
    if (inv[i]) continue;
    const k = Math.min(lim, left);
    inv[i] = { id, n: k };
    left -= k;
  }
  return left;
}

/** Take up to `n` of `id`, from the last slots first so the hotbar keeps its stacks. Returns how many were taken. */
export function takeItem(inv: Inv, id: string, n: number): number {
  let left = n;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
    const s = inv[i];
    if (!s || s.id !== id) continue;
    const k = Math.min(s.n, left);
    s.n -= k;
    left -= k;
    if (s.n === 0) inv[i] = null;
  }
  return n - left;
}

// ---------------------------------------------------------------- reading saves

type Obj = Record<string, unknown>;

export function obj(v: unknown): Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : {};
}
export function num(v: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}
export function int(v: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  return Math.floor(num(v, fallback, min, max));
}
export function bool(v: unknown): boolean {
  return v === true;
}
export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export function readStack(v: unknown): Stack | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const id = v[0];
  if (typeof id !== 'string' || !ITEMS[id]) return null;
  const n = int(v[1], 0, 0, stackLimit(id));
  return n > 0 ? { id, n } : null;
}
export function writeStack(s: Stack | null): [string, number] | 0 {
  return s ? [s.id, s.n] : 0;
}

export function readInv(v: unknown, size: number): Inv {
  const inv = emptyInv(size);
  if (Array.isArray(v)) for (let i = 0; i < Math.min(size, v.length); i++) inv[i] = readStack(v[i]);
  return inv;
}

export const SLOTS = { inventory: INVENTORY_SLOTS, hotbar: HOTBAR_SLOTS, chest: 20 } as const;

export function tileXY(i: number): [number, number] {
  const x = i % W;
  return [x, (i - x) / W];
}
