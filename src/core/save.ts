// Versioned save format. Plain JSON so it can go to localStorage today and a
// cloud store, Steam Cloud or a native wrapper later. `schema` versions the
// game-level shape; each universe also stores its own stateVersion, because
// universes change shape across Refactor versions.
import { Decimal, fromSaved, toSaved } from './bignum.ts';
import { SHARED_CONSTANTS } from './build.ts';
import { RECOMPILE_SECONDS } from './computer.ts';
import { clampShared } from './constants.ts';
import { newGame } from './engine.ts';
import { META_CONSTANTS } from './meta.ts';
import { PARTS } from './parts.ts';
import { UNIVERSES } from './registry.ts';
import type { RngState } from './rng.ts';
import { LOG_CAP, type GameState, type LogEntry, type Pipe } from './state.ts';
import type { Json } from './universe.ts';

export const SAVE_FORMAT = 'gods-computer-save';
export const SAVE_SCHEMA = 4;
const EXPORT_PREFIX = 'GC1:';

export interface SaveFile {
  format: typeof SAVE_FORMAT;
  schema: number;
  /** Wall-clock ms when saved; used for offline progress. */
  savedAt: number;
  game: Json;
}

export class SaveError extends Error {}

/**
 * Migrations from schema N to N+1, applied in order to the raw `game` JSON.
 * Add one whenever the shape of GameState changes; never edit an old one.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const MIGRATIONS: Record<number, (game: any) => any> = {
  // 1 → 2 (2026-11-30): memory, Refactor, the build, pipes, Reflection. A
  // universe that ran in the background before keeps running (resident).
  1: (game) => {
    const g = isObj(game) ? { ...game } : {};
    const universes = isObj(g.universes) ? { ...g.universes } : {};
    for (const [id, u] of Object.entries(universes)) {
      if (!isObj(u)) continue;
      universes[id] = { ...u, resident: u.background === true, refactors: 0, peak: 0, corrupted: 0 };
    }
    return { ...g, universes, recompile: 0, presets: [], pipes: [], proficiencies: [], meta: {} };
  },
  // 2 → 3 (2026-11-30): the idle layer (D-032). RAM moves from the computer's
  // upgrades to the parts, keeping its level; pipes gain a port, chosen when
  // the game loads (the target's first constant); nothing is binned yet.
  2: (game) => {
    const g = isObj(game) ? { ...game } : {};
    const computer = isObj(g.computer) ? { ...g.computer } : {};
    const upgrades = isObj(computer.upgrades) ? { ...computer.upgrades } : {};
    const ram = upgrades.ram;
    delete upgrades.ram;
    return { ...g, computer: { ...computer, upgrades }, parts: typeof ram === 'number' ? { ram } : {}, materials: {}, bins: [] };
  },
  // 3 → 4 (2026-11-30): earned progression (D-033). What used to come free
  // with the second and third universe is now an install; a save keeps what
  // it had: /bin, the workbench and god.conf with two universes written,
  // each fader a written universe read when it opened, and every constant
  // of a written universe exposed.
  3: (game) => {
    const g = isObj(game) ? { ...game } : {};
    const computer = isObj(g.computer) ? { ...g.computer } : {};
    const upgrades: Record<string, unknown> = isObj(computer.upgrades) ? { ...computer.upgrades } : {};
    const universes = isObj(g.universes) ? { ...g.universes } : {};
    const written = UNIVERSES.filter((sim) => isObj(universes[sim.id]) && (universes[sim.id] as Record<string, unknown>).unlocked === true);
    if (written.length >= 2) {
      upgrades.bin = 1;
      upgrades.workbench = 1;
      upgrades.godconf = 1;
      for (const [id, opensAt] of [['TIME', 2], ['ENTROPY', 2], ['GRAVITY', 3]] as const) {
        if (written.length >= opensAt && written.some((sim) => sim.sharedEffects?.[id])) upgrades[`fader:${id}`] = 1;
      }
    }
    for (const sim of written) universes[sim.id] = { ...(universes[sim.id] as Record<string, unknown>), exposed: sim.constants.length };
    const meta = isObj(g.meta) ? { ...g.meta, known: [] } : { known: [] };
    return { ...g, computer: { ...computer, upgrades }, universes, meta };
  },
};

export function toSaveFile(state: GameState, savedAt: number): SaveFile {
  const universes: Record<string, Json> = {};
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot) continue;
    universes[sim.id] = {
      unlocked: slot.unlocked,
      version: slot.version,
      exposed: slot.exposed,
      ran: slot.ran,
      constants: Object.fromEntries(
        Object.entries(slot.constants).map(([k, c]) => [k, { level: c.level, setting: c.setting }]),
      ),
      background: slot.background,
      resident: slot.resident,
      refactors: slot.refactors,
      peak: slot.peak,
      corrupted: slot.corrupted,
      rng: rngJson(slot.rng),
      stateVersion: sim.stateVersion,
      state: sim.save(slot.state),
      totalOutput: toSaved(slot.totalOutput),
      lag: slot.lag,
    };
  }
  return {
    format: SAVE_FORMAT,
    schema: SAVE_SCHEMA,
    savedAt,
    game: {
      seed: state.seed,
      time: state.time,
      computer: {
        compute: toSaved(state.computer.compute),
        totalCompute: toSaved(state.computer.totalCompute),
        upgrades: { ...state.computer.upgrades },
      },
      universes,
      shared: { ...state.shared },
      recompile: state.recompile,
      presets: state.presets.map((p) => (p ? { ...p } : null)),
      pipes: state.pipes.map((p) => ({ from: p.from, to: p.to, port: p.port, grant: p.grant })),
      bins: [...state.bins],
      // Canonical order (the ladder's, the parts list's), so a save and its hash don't depend on what was built first.
      materials: Object.fromEntries(UNIVERSES.flatMap((u) => (state.materials[u.id]?.gt(0) ? [[u.id, toSaved(state.materials[u.id]!)]] : []))),
      parts: Object.fromEntries(PARTS.flatMap((p) => ((state.parts[p.id] ?? 0) > 0 ? [[p.id, state.parts[p.id]!]] : []))),
      proficiencies: [...state.proficiencies],
      focus: state.focus,
      rng: rngJson(state.rng),
      log: state.log.map((e) => ({ t: e.t, kind: e.kind, text: e.text })),
      commits: state.commits,
      counters: { refactors: { ...state.counters.refactors }, reflections: state.counters.reflections },
      meta: {
        insight: state.meta.insight,
        insightTotal: state.meta.insightTotal,
        levels: { ...state.meta.levels },
        bestComplexity: state.meta.bestComplexity,
        known: [...state.meta.known],
      },
    },
  };
}

export function fromSaveFile(raw: unknown): { state: GameState; savedAt: number } {
  if (!isObj(raw) || raw.format !== SAVE_FORMAT) throw new SaveError('Not a God’s Computer save.');
  const schema = raw.schema;
  if (typeof schema !== 'number' || !Number.isInteger(schema) || schema < 1) throw new SaveError('Save has no valid schema version.');
  if (schema > SAVE_SCHEMA) throw new SaveError(`Save is from a newer version of the game (schema ${schema}).`);
  let game: unknown = raw.game;
  for (let v = schema; v < SAVE_SCHEMA; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) throw new SaveError(`No migration from schema ${v}.`);
    game = migrate(game);
  }
  if (!isObj(game)) throw new SaveError('Save has no game data.');
  const savedAt = typeof raw.savedAt === 'number' && Number.isFinite(raw.savedAt) ? raw.savedAt : 0;
  return { state: loadGame(game), savedAt };
}

function loadGame(g: Record<string, unknown>): GameState {
  const seed = typeof g.seed === 'number' && Number.isFinite(g.seed) ? g.seed >>> 0 : 1;
  const state = newGame(seed);
  state.time = finite(g.time, 0);
  const computer = isObj(g.computer) ? g.computer : {};
  state.computer.compute = nonNeg(fromSaved(computer.compute));
  state.computer.totalCompute = nonNeg(fromSaved(computer.totalCompute));
  if (isObj(computer.upgrades)) {
    for (const [k, v] of Object.entries(computer.upgrades)) state.computer.upgrades[k] = level(v);
  }
  const universes = isObj(g.universes) ? g.universes : {};
  for (const sim of UNIVERSES) {
    const saved = universes[sim.id];
    const slot = state.universes[sim.id];
    if (!isObj(saved) || !slot) continue;
    slot.unlocked = saved.unlocked === true;
    slot.version = Math.max(1, Math.min(sim.versions.length, level(saved.version) || 1));
    slot.exposed = Math.max(1, Math.min(sim.constants.length, level(saved.exposed) || 1));
    slot.ran = nonNegNum(saved.ran);
    if (isObj(saved.constants)) {
      for (const def of sim.constants) {
        const c = saved.constants[def.id];
        if (!isObj(c)) continue;
        const lvl = Math.min(def.maxLevel, level(c.level));
        slot.constants[def.id] = { level: lvl, setting: Math.min(lvl, level(c.setting)) };
      }
    }
    slot.background = saved.background === true;
    slot.resident = slot.background && saved.resident === true;
    slot.refactors = level(saved.refactors);
    slot.peak = nonNegNum(saved.peak);
    slot.corrupted = Math.min(3600, nonNegNum(saved.corrupted));
    slot.rng = rngFrom(saved.rng, slot.rng);
    const fromVersion = typeof saved.stateVersion === 'number' ? saved.stateVersion : 1;
    slot.state = sim.load((saved.state ?? null) as Json, fromVersion);
    slot.totalOutput = nonNeg(fromSaved(saved.totalOutput));
    slot.lag = Math.min(1, nonNegNum(saved.lag));
  }
  if (isObj(g.shared)) {
    for (const def of SHARED_CONSTANTS) {
      const v = g.shared[def.id];
      if (typeof v === 'number' && Number.isFinite(v)) state.shared[def.id] = clampShared(def, v);
    }
  }
  state.recompile = Math.min(RECOMPILE_SECONDS, nonNegNum(g.recompile));
  if (Array.isArray(g.presets)) {
    for (let i = 0; i < state.presets.length; i++) {
      const p = g.presets[i];
      if (!isObj(p)) continue;
      const preset: Record<string, number> = {};
      for (const def of SHARED_CONSTANTS) {
        const v = p[def.id];
        preset[def.id] = typeof v === 'number' && Number.isFinite(v) ? clampShared(def, v) : def.default;
      }
      state.presets[i] = preset;
    }
  }
  // Saves from before D-025 may hold `drift` (Reflection moving response
  // curves); there are no curves now, so it is dropped.
  if (Array.isArray(g.pipes)) {
    for (const p of g.pipes) {
      if (!isObj(p) || typeof p.from !== 'string' || typeof p.to !== 'string') continue;
      // Re-validate each pipe against the ones already loaded: no loops, one stdin each.
      const ok =
        state.universes[p.from]?.unlocked &&
        state.universes[p.to]?.unlocked &&
        p.from !== p.to &&
        !state.pipes.some((q) => q.from === p.from || q.to === p.to) &&
        !reaches(state.pipes, p.to as string, p.from as string);
      if (!ok) continue;
      // The port must be one of the target's constants; else its first.
      const target = UNIVERSES.find((u) => u.id === p.to)!;
      const port = target.constants.find((c) => c.id === p.port)?.id ?? target.constants[0]?.id;
      if (!port) continue;
      state.pipes.push({ from: p.from, to: p.to, port, grant: Math.min(64, level(p.grant)) });
    }
  }
  if (Array.isArray(g.bins)) {
    for (const id of g.bins) {
      if (typeof id === 'string' && state.universes[id]?.unlocked && !state.bins.includes(id) && !state.pipes.some((p) => p.from === id)) state.bins.push(id);
    }
  }
  if (isObj(g.materials)) {
    for (const sim of UNIVERSES) {
      const m = nonNeg(fromSaved(g.materials[sim.id]));
      if (m.gt(0)) state.materials[sim.id] = m;
    }
  }
  if (isObj(g.parts)) {
    for (const def of PARTS) {
      const l = Math.min(def.maxLevel, level(g.parts[def.id]));
      if (l > 0) state.parts[def.id] = l;
    }
  }
  if (Array.isArray(g.proficiencies)) {
    state.proficiencies = g.proficiencies.filter((x): x is string => typeof x === 'string' && x.length < 64).slice(0, 64);
  }
  const meta = isObj(g.meta) ? g.meta : {};
  state.meta.insight = nonNegNum(meta.insight);
  state.meta.insightTotal = Math.max(state.meta.insight, nonNegNum(meta.insightTotal));
  state.meta.bestComplexity = nonNegNum(meta.bestComplexity);
  if (Array.isArray(meta.known)) {
    state.meta.known = [...new Set(meta.known.filter((x): x is string => typeof x === 'string' && x.length < 96))].sort().slice(0, 256);
  }
  if (isObj(meta.levels)) {
    for (const def of META_CONSTANTS) {
      const l = Math.min(def.maxLevel, level(meta.levels[def.id]));
      if (l > 0) state.meta.levels[def.id] = l;
    }
  }
  state.focus = typeof g.focus === 'string' && state.universes[g.focus]?.unlocked ? g.focus : null;
  state.rng = rngFrom(g.rng, state.rng);
  if (Array.isArray(g.log)) {
    state.log = g.log
      .filter(isObj)
      .map((e): LogEntry => ({
        t: finite(e.t, 0),
        kind: e.kind === 'commit' || e.kind === 'bug' || e.kind === 'universe' ? e.kind : 'system',
        text: typeof e.text === 'string' ? e.text.slice(0, 300) : '',
      }))
      .slice(-LOG_CAP);
  }
  state.commits = level(g.commits);
  const counters = isObj(g.counters) ? g.counters : {};
  state.counters.reflections = level(counters.reflections);
  if (isObj(counters.refactors)) {
    for (const [k, v] of Object.entries(counters.refactors)) state.counters.refactors[k] = level(v);
  }
  return state;
}

// ---------------------------------------------------------------- text form

/** Export string for copy/paste: prefix + base64 of the JSON. */
export function encodeSave(file: SaveFile): string {
  const bytes = new TextEncoder().encode(JSON.stringify(file));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return EXPORT_PREFIX + btoa(bin);
}

/** Accepts an export string or raw JSON. */
export function decodeSave(text: string): SaveFile {
  const trimmed = text.trim();
  let json: string;
  if (trimmed.startsWith(EXPORT_PREFIX)) {
    try {
      const bin = atob(trimmed.slice(EXPORT_PREFIX.length));
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      json = new TextDecoder().decode(bytes);
    } catch {
      throw new SaveError('That save text is damaged.');
    }
  } else {
    json = trimmed;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new SaveError('That save text is damaged.');
  }
  if (!isObj(parsed) || parsed.format !== SAVE_FORMAT) throw new SaveError('Not a God’s Computer save.');
  return parsed as unknown as SaveFile;
}

/** Stable fingerprint of a state, for determinism tests and replays. */
export function stateHash(state: GameState): string {
  const text = JSON.stringify(toSaveFile(state, 0).game);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------- utils

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function finite(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function level(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}
function nonNegNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}
/** Does following stdout from `start` reach `target`? */
function reaches(pipes: Pipe[], start: string, target: string): boolean {
  let cur: string | undefined = start;
  for (let i = 0; cur && i < 16; i++) {
    if (cur === target) return true;
    cur = pipes.find((p) => p.from === cur)?.to;
  }
  return false;
}
function nonNeg(d: Decimal): Decimal {
  return d.lt(0) ? new Decimal(0) : d;
}
function rngJson(r: RngState): Json {
  return [r.a, r.b, r.c, r.d];
}
function rngFrom(v: unknown, fallback: RngState): RngState {
  if (Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === 'number' && Number.isInteger(n))) {
    const [a, b, c, d] = v as number[];
    return { a: a! >>> 0, b: b! >>> 0, c: c! >>> 0, d: d! >>> 0 };
  }
  return fallback;
}
