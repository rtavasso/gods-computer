// Everything the player (or a bot) can do in Strata, and the check that an
// untrusted payload is one of them.
import { HOTBAR_SLOTS, INVENTORY_SLOTS, H, W, recipeById } from './tiles.sim.ts';
import type { Panel } from './state.sim.ts';

export type StrataAction =
  | { type: 'input'; left: boolean; right: boolean; jump: boolean; down: boolean }
  | { type: 'aim'; x: number | null; y: number | null; mining: boolean }
  | { type: 'place'; x: number; y: number }
  | { type: 'attack'; id: number }
  | { type: 'select'; slot: number }
  | { type: 'swap'; a: number; b: number }
  | { type: 'craft'; recipe: string; n: number }
  | { type: 'open'; panel: Panel; at?: number }
  | { type: 'close' }
  | { type: 'furnace'; at: number; op: 'in' | 'fuel' | 'take'; slot?: number; n?: number; what?: 'out' | 'input' | 'fuel' }
  | { type: 'chest'; at: number; op: 'put' | 'take'; slot: number };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const PANELS: readonly Panel[] = ['craft', 'furnace', 'chest', 'inventory'];

export function parseStrataAction(raw: unknown): StrataAction | null {
  if (!isObj(raw)) return null;
  switch (raw.type) {
    case 'input':
      return isBool(raw.left) && isBool(raw.right) && isBool(raw.jump) && isBool(raw.down)
        ? { type: 'input', left: raw.left, right: raw.right, jump: raw.jump, down: raw.down }
        : null;
    case 'aim': {
      if (raw.x === null || raw.y === null) return { type: 'aim', x: null, y: null, mining: false };
      return isInt(raw.x, 0, W - 1) && isInt(raw.y, 0, H - 1) && isBool(raw.mining) ? { type: 'aim', x: raw.x, y: raw.y, mining: raw.mining } : null;
    }
    case 'place':
      return isInt(raw.x, 0, W - 1) && isInt(raw.y, 0, H - 1) ? { type: 'place', x: raw.x, y: raw.y } : null;
    case 'attack':
      return isInt(raw.id, 0, 2 ** 31) ? { type: 'attack', id: raw.id } : null;
    case 'select':
      return isInt(raw.slot, 0, HOTBAR_SLOTS - 1) ? { type: 'select', slot: raw.slot } : null;
    case 'swap':
      return isInt(raw.a, 0, INVENTORY_SLOTS - 1) && isInt(raw.b, 0, INVENTORY_SLOTS - 1) ? { type: 'swap', a: raw.a, b: raw.b } : null;
    case 'craft':
      return typeof raw.recipe === 'string' && recipeById(raw.recipe) && isInt(raw.n, 1, 99) ? { type: 'craft', recipe: raw.recipe, n: raw.n } : null;
    case 'open': {
      if (typeof raw.panel !== 'string' || !PANELS.includes(raw.panel as Panel)) return null;
      const panel = raw.panel as Panel;
      if (raw.at === undefined) return { type: 'open', panel };
      return isInt(raw.at, 0, W * H - 1) ? { type: 'open', panel, at: raw.at } : null;
    }
    case 'close':
      return { type: 'close' };
    case 'furnace': {
      if (!isInt(raw.at, 0, W * H - 1)) return null;
      if (raw.op !== 'in' && raw.op !== 'fuel' && raw.op !== 'take') return null;
      const a: StrataAction = { type: 'furnace', at: raw.at, op: raw.op };
      if (raw.slot !== undefined) {
        if (!isInt(raw.slot, 0, INVENTORY_SLOTS - 1)) return null;
        a.slot = raw.slot;
      }
      if (raw.n !== undefined) {
        if (!isInt(raw.n, 1, 99)) return null;
        a.n = raw.n;
      }
      if (raw.what !== undefined) {
        if (raw.what !== 'out' && raw.what !== 'input' && raw.what !== 'fuel') return null;
        a.what = raw.what;
      }
      if (a.op !== 'take' && a.slot === undefined) return null;
      return a;
    }
    case 'chest':
      return isInt(raw.at, 0, W * H - 1) && (raw.op === 'put' || raw.op === 'take') && isInt(raw.slot, 0, INVENTORY_SLOTS - 1)
        ? { type: 'chest', at: raw.at, op: raw.op, slot: raw.slot }
        : null;
    default:
      return null;
  }
}
