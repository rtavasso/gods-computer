// The field's save: one JSON blob under its own key, with a version number.
// Anything missing or malformed falls back to a fresh value for that part.
import { SIZE, UPGRADES } from './numbers.ts';
import { createField, type Field, type GenKind, inField } from './sim.ts';

export const FIELD_KEY = 'gods-computer.field';
export const FIELD_VERSION = 1;

export interface FieldSave {
  v: number;
  /** When it was saved, in ms since 1970 (the caller's clock). */
  at: number;
  t: number;
  cells: number[];
  gens: [GenKind, number, number, number][];
  up: Record<string, number>;
  bought: Record<string, number>;
  stats: Field['stats'];
}

const round = (n: number) => (n === 0 ? 0 : Number(n.toPrecision(7)));

export function saveField(f: Field, at: number): FieldSave {
  return {
    v: FIELD_VERSION,
    at,
    t: round(f.t),
    cells: Array.from(f.cells, round),
    gens: f.gens.map((g) => [g.kind, g.x, g.y, round(g.n)]),
    up: { ...f.up },
    bought: { ...f.bought },
    stats: { ...f.stats },
  };
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const int = (v: unknown, max: number) => Math.min(max, Math.floor(num(v)));

/** Reads a save back; returns the field and when it was saved (0 if unknown). */
export function loadField(raw: unknown): { field: Field; at: number } {
  const f = createField();
  if (!raw || typeof raw !== 'object') return { field: f, at: 0 };
  const s = raw as Partial<FieldSave>;
  if (s.v !== FIELD_VERSION) return { field: f, at: 0 };
  f.t = num(s.t);
  if (Array.isArray(s.cells) && s.cells.length === SIZE * SIZE) s.cells.forEach((c, i) => (f.cells[i] = num(c)));
  if (Array.isArray(s.gens)) {
    for (const g of s.gens) {
      if (!Array.isArray(g)) continue;
      const [kind, x, y, n] = g;
      if ((kind !== 'seed' && kind !== 'weaver') || !Number.isInteger(x) || !Number.isInteger(y) || !inField(x, y)) continue;
      if (f.gens.some((o) => o.x === x && o.y === y)) continue;
      f.gens.push({ kind, x, y, n: Math.max(1, num(n, 1)) });
    }
  }
  for (const id of Object.keys(UPGRADES) as (keyof typeof UPGRADES)[]) f.up[id] = int(s.up?.[id], UPGRADES[id].max);
  for (const k of ['seed', 'weaver'] as const) f.bought[k] = int(s.bought?.[k], 1e6);
  for (const k of Object.keys(f.stats) as (keyof Field['stats'])[]) f.stats[k] = num(s.stats?.[k]);
  return { field: f, at: num(s.at) };
}
