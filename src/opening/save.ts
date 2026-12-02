// The opening's save: one versioned format in localStorage, with export and
// import as a plain string (Steam rules: a static site, the browser keeps the
// save, the player can carry it). Saving lands everything in flight on a copy
// of the field, so a reload never loses cells that were mid-air.
import { MAZECTRIC, RULES, createGarden, type Garden } from './garden.ts';
import * as N from './numbers.ts';
import { cloneSim, createSim, isUniverse, markWall, recount, settleAll, type Bought, type MachineKind, type Seen, type Sim, type Unlocked } from './sim.ts';

export const SAVE_KEY = 'gods-computer.opening';
/** Version 2 (D-053): each universe keeps its own game, and the field keeps its tiers and unlocks. */
export const SAVE_VERSION = 2;

/** Where the player is in the opening. */
export type Stage = 'room' | 'field' | 'universe' | 'away' | 'garden' | 'free';
export const STAGES: readonly Stage[] = ['room', 'field', 'universe', 'away', 'garden', 'free'];

/** A small universe's garden. `fertile` null: the whole disc (a version 1 garden). */
export interface GardenSave {
  id: number;
  seed: number;
  rule: string;
  gen: number;
  plants: number;
  cells: number[];
  fertile: number[] | null;
}

export interface SaveV2 {
  v: 2;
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
    machines: { id: number; kind: MachineKind; x: number; y: number; level: number; need: number; got: number; order: number; press: boolean; glow: boolean }[];
    seen: Seen;
    bought: Bought;
    unlocked: Unlocked;
  };
  gardens: GardenSave[];
  /** Each large universe's Burn-In, as Burn-In saves it; read back by its own loader. */
  plays: { id: number; state: unknown }[];
}

/** The save as this build reads and writes it. */
export type Save = SaveV2;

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

/** A version 1 save as version 2: its one garden belongs to its universe and is fertile throughout. */
export function migrate(s: SaveV1): SaveV2 {
  const f = s.field;
  const first = f.machines.find((m) => m.kind === 'universe');
  return {
    v: 2,
    at: s.at,
    stage: s.stage,
    field: {
      ...f,
      machines: f.machines.map((m) => ({ ...m, press: false, glow: false })),
      seen: { ...f.seen, more: false },
      bought: { gen: f.bought.gen, cond: f.bought.cond, universe: first ? 1 : 0, large: 0, press: 0, seeds: 0 },
      unlocked: { tier2: false, reach96: false, large: false },
    },
    gardens: s.garden && first ? [{ ...s.garden, id: first.id, fertile: null }] : [],
    plays: [],
  };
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

export function encode(stage: Stage, live: Sim, gardens: ReadonlyMap<number, Garden>, at = Date.now(), plays: ReadonlyMap<number, unknown> = new Map()): SaveV2 {
  const sim = cloneSim(live);
  settleAll(sim);
  const codes = new Array<number>(sim.state.length);
  for (let i = 0; i < codes.length; i++) {
    const s = sim.state[i] ?? 0;
    codes[i] = s === 0 || s > 2 ? 0 : s | ((sim.tex[i] ?? 0) << 2) | (((sim.owner[i] ?? -1) + 1) << 4);
  }
  return {
    v: 2,
    at,
    stage,
    field: {
      w: sim.w,
      h: sim.h,
      rng: sim.rng,
      t: sim.t,
      nextId: sim.nextId,
      cells: rle(codes),
      machines: sim.machines.map((m) => ({ id: m.id, kind: m.kind, x: m.x, y: m.y, level: m.level, need: m.need, got: m.got, order: m.order, press: m.press, glow: m.glow })),
      seen: { ...sim.seen },
      bought: { ...sim.bought },
      unlocked: { ...sim.unlocked },
    },
    gardens: [...gardens].map(([id, g]) => ({ id, seed: g.seed, rule: g.rule.name, gen: g.gen, plants: g.plants, cells: rle(g.cells), fertile: rle(g.fertile) })),
    plays: [...plays].map(([id, state]) => ({ id, state })),
  };
}

export function decodeSim(save: Save): Sim {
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
  sim.machines = f.machines.map((m) => ({ ...m, press: !!m.press, glow: !!m.glow, acc: 0, pressAcc: 0, fill: 0, inflight: 0 }));
  for (const m of sim.machines) if (isUniverse(m.kind)) markWall(sim, m);
  sim.seen = { ...sim.seen, ...f.seen };
  sim.bought = { ...sim.bought, ...f.bought };
  sim.unlocked = { ...sim.unlocked, ...f.unlocked };
  recount(sim);
  return sim;
}

/** Each small universe's garden, by the universe's id. */
export function decodeGardens(save: Save): Map<number, Garden> {
  const out = new Map<number, Garden>();
  for (const g of save.gardens) {
    const rule = Object.values(RULES).find((r) => r.name === g.rule) ?? MAZECTRIC;
    const garden = createGarden(g.seed, rule, N.GARDEN_N, g.fertile === null);
    garden.gen = g.gen;
    garden.plants = g.plants;
    garden.cells = Uint8Array.from(unrle(g.cells, garden.n * garden.n));
    if (g.fertile) garden.fertile = Uint8Array.from(unrle(g.fertile, garden.n * garden.n));
    out.set(g.id, garden);
  }
  return out;
}

/** Each large universe's Burn-In as saved (Burn-In's own loader checks it). */
export function decodePlays(save: Save): Map<number, unknown> {
  return new Map(save.plays.map((p) => [p.id, p.state]));
}

/** Check a parsed object is a save this build can read, bringing a version 1 save up to date. */
export function validate(x: unknown): Save | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Partial<SaveV2> | Partial<SaveV1>;
  if ((s.v !== 1 && s.v !== SAVE_VERSION) || typeof s.at !== 'number' || !s.stage || !STAGES.includes(s.stage)) return null;
  const f = s.field;
  if (!f || f.w !== N.WORLD_W || f.h !== N.WORLD_H || !Array.isArray(f.cells) || !Array.isArray(f.machines)) return null;
  if (s.v === 1) return migrate(s as SaveV1);
  const v2 = s as SaveV2;
  if (!Array.isArray(v2.gardens) || !Array.isArray(v2.plays)) return null;
  return v2;
}

/** The save as a string the player can keep: base64 of its JSON. */
export function exportSave(save: Save): string {
  const json = JSON.stringify(save);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function importSave(text: string): Save | null {
  try {
    const bin = atob(text.trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return validate(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

export function readSave(storage: Storage | null = safeStorage()): Save | null {
  try {
    const raw = storage?.getItem(SAVE_KEY);
    return raw ? validate(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeSave(save: Save, storage: Storage | null = safeStorage()): boolean {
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
export function awaySeconds(save: Save, now = Date.now()): number {
  return Math.max(0, (now - save.at) / 1000);
}
