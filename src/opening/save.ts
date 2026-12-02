// The opening's save: one versioned format in localStorage, with export and
// import as a plain string (Steam rules: a static site, the browser keeps the
// save, the player can carry it). Saving lands everything in flight on a copy
// of the field, so a reload never loses cells that were mid-air.
import { MAZECTRIC, RULES, createGarden, type Garden } from './garden.ts';
import * as N from './numbers.ts';
import { cloneSim, createSim, markWall, recount, settleAll, type MachineKind, type Seen, type Sim } from './sim.ts';

export const SAVE_KEY = 'gods-computer.opening';
export const SAVE_VERSION = 1;

/** Where the player is in the opening. */
export type Stage = 'room' | 'field' | 'universe' | 'away' | 'garden' | 'free';
export const STAGES: readonly Stage[] = ['room', 'field', 'universe', 'away', 'garden', 'free'];

export interface SaveV1 {
  v: 1;
  /** Wall-clock time of the save (ms), for time away. */
  at: number;
  stage: Stage;
  field: {
    w: number;
    h: number;
    rng: number;
    t: number;
    nextId: number;
    /** Run-length pairs [count, code]; code = state | tex << 2 | (owner + 1) << 4. */
    cells: number[];
    machines: { id: number; kind: MachineKind; x: number; y: number; level: number; need: number; got: number; order: number }[];
    seen: Seen;
    bought: { gen: number; cond: number };
  };
  garden: { seed: number; rule: string; gen: number; plants: number; cells: number[] } | null;
}

function rle(values: ArrayLike<number>): number[] {
  const out: number[] = [];
  let run = 0;
  let cur = -1;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] ?? 0;
    if (v === cur) run++;
    else {
      if (run) out.push(run, cur);
      cur = v;
      run = 1;
    }
  }
  if (run) out.push(run, cur);
  return out;
}

function unrle(pairs: readonly number[], n: number): number[] {
  const out = new Array<number>(n).fill(0);
  let i = 0;
  for (let k = 0; k + 1 < pairs.length && i < n; k += 2) {
    const run = pairs[k] ?? 0;
    const v = pairs[k + 1] ?? 0;
    for (let j = 0; j < run && i < n; j++) out[i++] = v;
  }
  return out;
}

export function encode(stage: Stage, live: Sim, garden: Garden | null, at = Date.now()): SaveV1 {
  const sim = cloneSim(live);
  settleAll(sim);
  const codes = new Array<number>(sim.state.length);
  for (let i = 0; i < codes.length; i++) {
    const s = sim.state[i] ?? 0;
    codes[i] = s === 0 || s > 2 ? 0 : s | ((sim.tex[i] ?? 0) << 2) | (((sim.owner[i] ?? -1) + 1) << 4);
  }
  return {
    v: 1,
    at,
    stage,
    field: {
      w: sim.w,
      h: sim.h,
      rng: sim.rng,
      t: sim.t,
      nextId: sim.nextId,
      cells: rle(codes),
      machines: sim.machines.map((m) => ({ id: m.id, kind: m.kind, x: m.x, y: m.y, level: m.level, need: m.need, got: m.got, order: m.order })),
      seen: { ...sim.seen },
      bought: { ...sim.bought },
    },
    garden: garden ? { seed: garden.seed, rule: garden.rule.name, gen: garden.gen, plants: garden.plants, cells: rle(garden.cells) } : null,
  };
}

export function decodeSim(save: SaveV1): Sim {
  const f = save.field;
  const sim = createSim(1, f.w, f.h);
  sim.rng = f.rng >>> 0 || 1;
  sim.t = f.t;
  sim.nextId = f.nextId;
  const codes = unrle(f.cells, f.w * f.h);
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i] ?? 0;
    sim.state[i] = c & 3;
    sim.tex[i] = (c >> 2) & 3;
    sim.owner[i] = (c >> 4) - 1;
  }
  sim.machines = f.machines.map((m) => ({ ...m, acc: 0, fill: 0, inflight: 0 }));
  for (const m of sim.machines) if (m.kind === 'universe') markWall(sim, m);
  sim.seen = { ...sim.seen, ...f.seen };
  sim.bought = { ...f.bought };
  recount(sim);
  return sim;
}

export function decodeGarden(save: SaveV1): Garden | null {
  const g = save.garden;
  if (!g) return null;
  const rule = Object.values(RULES).find((r) => r.name === g.rule) ?? MAZECTRIC;
  const garden = createGarden(g.seed, rule, N.GARDEN_N);
  garden.gen = g.gen;
  garden.plants = g.plants;
  garden.cells = Uint8Array.from(unrle(g.cells, garden.n * garden.n));
  return garden;
}

/** Check a parsed object is a save this build can read. */
export function validate(x: unknown): SaveV1 | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Partial<SaveV1>;
  if (s.v !== SAVE_VERSION || typeof s.at !== 'number' || !s.stage || !STAGES.includes(s.stage)) return null;
  const f = s.field;
  if (!f || f.w !== N.WORLD_W || f.h !== N.WORLD_H || !Array.isArray(f.cells) || !Array.isArray(f.machines)) return null;
  return s as SaveV1;
}

/** The save as a string the player can keep: base64 of its JSON. */
export function exportSave(save: SaveV1): string {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function importSave(text: string): SaveV1 | null {
  try {
    const bin = atob(text.trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return validate(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

export function readSave(storage: Storage | null = safeStorage()): SaveV1 | null {
  try {
    const raw = storage?.getItem(SAVE_KEY);
    return raw ? validate(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeSave(save: SaveV1, storage: Storage | null = safeStorage()): boolean {
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(save));
    return !!storage;
  } catch {
    return false;
  }
}

export function clearSave(storage: Storage | null = safeStorage()): void {
  try {
    storage?.removeItem(SAVE_KEY);
  } catch {
    // private mode: nothing to clear
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Seconds since the save, never negative (a clock set back counts as no time). */
export function awaySeconds(save: SaveV1, now = Date.now()): number {
  return Math.max(0, (now - save.at) / 1000);
}
