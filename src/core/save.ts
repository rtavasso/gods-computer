// Versioned save format. Plain JSON so it can go to localStorage today and a
// cloud store, Steam Cloud or a native wrapper later. `schema` versions the
// game-level shape; each universe also stores its own stateVersion, because
// universes change shape across Refactor versions.
import { Decimal, fromSaved, toSaved } from './bignum.ts';
import { newGame } from './engine.ts';
import { UNIVERSES } from './registry.ts';
import type { RngState } from './rng.ts';
import { LOG_CAP, type GameState, type LogEntry } from './state.ts';
import type { Json } from './universe.ts';

export const SAVE_FORMAT = 'gods-computer-save';
export const SAVE_SCHEMA = 1;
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
export const MIGRATIONS: Record<number, (game: any) => any> = {};

export function toSaveFile(state: GameState, savedAt: number): SaveFile {
  const universes: Record<string, Json> = {};
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot) continue;
    universes[sim.id] = {
      unlocked: slot.unlocked,
      version: slot.version,
      constants: Object.fromEntries(
        Object.entries(slot.constants).map(([k, c]) => [k, { level: c.level, setting: c.setting }]),
      ),
      background: slot.background,
      rng: rngJson(slot.rng),
      stateVersion: sim.stateVersion,
      state: sim.save(slot.state),
      totalOutput: toSaved(slot.totalOutput),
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
      focus: state.focus,
      rng: rngJson(state.rng),
      log: state.log.map((e) => ({ t: e.t, kind: e.kind, text: e.text })),
      commits: state.commits,
      counters: { refactors: { ...state.counters.refactors }, reflections: state.counters.reflections },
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
    slot.version = Math.max(1, Math.min(sim.latestVersion, level(saved.version) || 1));
    if (isObj(saved.constants)) {
      for (const def of sim.constants) {
        const c = saved.constants[def.id];
        if (!isObj(c)) continue;
        const lvl = Math.min(def.maxLevel, level(c.level));
        slot.constants[def.id] = { level: lvl, setting: Math.min(lvl, level(c.setting)) };
      }
    }
    slot.background = saved.background === true;
    slot.rng = rngFrom(saved.rng, slot.rng);
    const fromVersion = typeof saved.stateVersion === 'number' ? saved.stateVersion : 1;
    slot.state = sim.load((saved.state ?? null) as Json, fromVersion);
    slot.totalOutput = nonNeg(fromSaved(saved.totalOutput));
  }
  if (isObj(g.shared)) {
    for (const k of Object.keys(state.shared)) {
      const v = g.shared[k];
      if (typeof v === 'number' && Number.isFinite(v)) state.shared[k] = v;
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
