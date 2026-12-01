// The field's save: one JSON blob under its own key, with a version number.
// Anything missing or malformed falls back to a fresh value for that part.
import type { BurnIn } from '../burnin/run.ts';
import { loadBurnIn } from '../burnin/save.ts';
import { GAMES, type GameId, SIZE, UPGRADES } from './numbers.ts';
import { capacity, createField, type Field, type GenKind, inField, reachMilestone } from './sim.ts';

export const FIELD_KEY = 'gods-computer.field';
/**
 * 2 added universes; a version 1 save loads with none. 3 made a universe's
 * play Burn-In's run (D-050); a version 2 save keeps its universes and starts
 * their games afresh.
 */
export const FIELD_VERSION = 3;

export interface FieldSave {
  v: number;
  /** When it was saved, in ms since 1970 (the caller's clock). */
  at: number;
  t: number;
  cells: number[];
  gens: [GenKind, number, number, number][];
  universes?: { x: number; y: number; r: number; value: number; glow?: number; stored?: number; game: string; milestones: string[]; play: BurnIn | string[] | null }[];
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
    universes: f.universes.map((u) => ({ ...u, value: round(u.value), glow: round(u.glow), stored: round(u.stored), milestones: [...u.milestones], play: u.play ? structuredClone(u.play) : null })),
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
  if (s.v !== 1 && s.v !== 2 && s.v !== FIELD_VERSION) return { field: f, at: 0 };
  f.t = num(s.t);
  if (Array.isArray(s.cells) && s.cells.length === SIZE * SIZE) s.cells.forEach((c, i) => (f.cells[i] = num(c)));
  if (Array.isArray(s.gens)) {
    for (const g of s.gens) {
      if (!Array.isArray(g)) continue;
      const [kind, x, y, n] = g;
      if ((kind !== 'seed' && kind !== 'weaver' && kind !== 'loom') || !Number.isInteger(x) || !Number.isInteger(y) || !inField(x, y)) continue;
      if (f.gens.some((o) => o.x === x && o.y === y)) continue;
      f.gens.push({ kind, x, y, n: Math.max(1, num(n, 1)) });
    }
  }
  if (Array.isArray(s.universes)) {
    for (const u of s.universes) {
      if (!u || typeof u !== 'object') continue;
      const { x, y, r, game } = u;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(r) || r < 1 || !inField(x - r, y - r) || !inField(x + r, y + r)) continue;
      if (typeof game !== 'string' || !(game in GAMES)) continue;
      if (f.universes.some((o) => (o.x - x) ** 2 + (o.y - y) ** 2 <= (o.r + r) ** 2)) continue;
      const known = Object.keys(GAMES[game as GameId].milestones);
      const milestones = Array.isArray(u.milestones) ? [...new Set(u.milestones.filter((m) => known.includes(m)))] : [];
      const play = game === 'burn-in' && s.v === FIELD_VERSION ? loadBurnIn(u.play) : null;
      const value = num(u.value);
      const universe = { x, y, r, value, glow: Math.min(num(u.glow), value), stored: 0, game: game as GameId, milestones, play };
      f.universes.push(universe);
      // A milestone the game earned that the field never heard of (the page closed first) pays now.
      for (const id of play?.earned ?? []) reachMilestone(f, universe, id);
      universe.stored = Math.min(num(u.stored), capacity(universe));
    }
  }
  for (const id of Object.keys(UPGRADES) as (keyof typeof UPGRADES)[]) f.up[id] = int(s.up?.[id], UPGRADES[id].max);
  for (const k of ['seed', 'weaver', 'loom'] as const) f.bought[k] = int(s.bought?.[k], 1e6);
  for (const k of Object.keys(f.stats) as (keyof Field['stats'])[]) f.stats[k] = num(s.stats?.[k]);
  return { field: f, at: num(s.at) };
}
