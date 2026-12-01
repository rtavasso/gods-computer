// Versioned save format. Plain JSON so it can go to localStorage today and a
// cloud store, Steam Cloud or a native wrapper later. `schema` versions the
// computer's shape. Each game's own save lives under its own key in `games`
// (D-036): its stateVersion, state, random stream, version and refactors. The
// computer never reads inside it, and a Reflection keeps it.
import { Decimal, fromSaved, toSaved } from './bignum.ts';
import { SHARED_CONSTANTS } from './build.ts';
import { COMPUTER_UPGRADES, RECOMPILE_SECONDS } from './computer.ts';
import { EFFECTS, EVENTS, ladderOf, rungKey } from './economy/defs.ts';
import { clampShared } from './constants.ts';
import { AUTOMATORS, AUTOMATOR_TICK, newGame } from './engine.ts';
import { TIERS } from './machine.ts';
import { META_CONSTANTS } from './meta.ts';
import { PARTS } from './parts.ts';
import { WIDEN_MAX } from './rules.ts';
import { UNIVERSES } from './registry.ts';
import type { RngState } from './rng.ts';
import { LOG_CAP, type GameState, type LogEntry, type Pipe } from './state.ts';
import type { Json } from './universe.ts';

export const SAVE_FORMAT = 'gods-computer-save';
export const SAVE_SCHEMA = 5;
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
  // 4 → 5 (2026-11-30): games as black boxes with their own saves (D-036).
  // Each game's state, stateVersion, random stream, version and refactors
  // move to `games`; the computer's systems start empty, with the tick
  // caught up to the clock so a loaded save doesn't run a burst of ticks.
  // A save that bought any game into the background gets memory (D-037).
  4: (game) => {
    const g = isObj(game) ? { ...game } : {};
    const universes = isObj(g.universes) ? { ...g.universes } : {};
    const games: Record<string, unknown> = isObj(g.games) ? { ...g.games } : {};
    let backgrounded = false;
    for (const [id, u] of Object.entries(universes)) {
      if (!isObj(u)) continue;
      // D-037: background running is a switch once memory is installed. A game
      // bought into the background keeps running if it was; one switched off stays off.
      const on = u.background === true && u.resident === true;
      backgrounded ||= u.background === true;
      universes[id] = { ...u, background: on, resident: on };
      if (!('state' in u)) continue;
      const { state, stateVersion, rng, version, refactors, ...rest } = universes[id] as Record<string, unknown>;
      games[id] = { state, stateVersion, rng, version, refactors };
      universes[id] = rest;
    }
    const computer = isObj(g.computer) ? { ...g.computer } : {};
    const upgrades = isObj(computer.upgrades) ? { ...computer.upgrades } : {};
    if (backgrounded) upgrades.memory = 1;
    const time = typeof g.time === 'number' && Number.isFinite(g.time) ? g.time : 0;
    const meta = isObj(g.meta) ? { ...g.meta, tests: [] } : { tests: [] };
    return { ...g, computer: { ...computer, upgrades }, universes, games, runStarted: 0, ticks: Math.floor(time / AUTOMATOR_TICK), effects: [], inbox: null, automatorsOff: [], meta };
  },
};

export function toSaveFile(state: GameState, savedAt: number): SaveFile {
  const universes: Record<string, Json> = {};
  const games: Record<string, Json> = {};
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot) continue;
    games[sim.id] = {
      stateVersion: sim.stateVersion,
      state: sim.save(slot.state),
      rng: rngJson(slot.rng),
      version: slot.version,
      refactors: slot.refactors,
    };
    universes[sim.id] = {
      unlocked: slot.unlocked,
      exposed: slot.exposed,
      ran: slot.ran,
      constants: Object.fromEntries(
        Object.entries(slot.constants).map(([k, c]) => [k, { level: c.level, setting: c.setting }]),
      ),
      background: slot.background,
      resident: slot.resident,
      peak: slot.peak,
      milestones: slot.milestones,
      corrupted: slot.corrupted,
      totalOutput: toSaved(slot.totalOutput),
      versionOutput: toSaved(slot.versionOutput),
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
      runStarted: state.runStarted,
      ticks: state.ticks,
      effects: state.effects.map((x) => ({ id: x.id, left: x.left })),
      inbox: {
        items: state.inbox.items.map((x) => ({ n: x.n, event: x.event, from: x.from, reward: x.reward })),
        next: Object.fromEntries(EVENTS.flatMap((e) => (state.inbox.next[e.id] !== undefined ? [[e.id, state.inbox.next[e.id]!]] : []))),
        serial: state.inbox.serial,
      },
      automatorsOff: [...state.automatorsOff],
      computer: {
        compute: toSaved(state.computer.compute),
        totalCompute: toSaved(state.computer.totalCompute),
        upgrades: { ...state.computer.upgrades },
        // The machine's tiers, in the tiers' own order, only those with any.
        tiers: Object.fromEntries(TIERS.flatMap((t) => {
          const tier = state.computer.tiers[t.id];
          return tier && (tier.bought > 0 || tier.amount > 0) ? [[t.id, { bought: tier.bought, amount: tier.amount }]] : [];
        })),
      },
      universes,
      games,
      shared: { ...state.shared },
      recompile: state.recompile,
      presets: state.presets.map((p) => (p ? { ...p } : null)),
      pipes: state.pipes.map((p) => ({ from: p.from, to: p.to, port: p.port, grant: p.grant })),
      // Canonical order (the ladder's, the parts list's), so a save and its hash don't depend on what was built first.
      materials: Object.fromEntries(UNIVERSES.flatMap((u) => (state.materials[u.id]?.gt(0) ? [[u.id, toSaved(state.materials[u.id]!)]] : []))),
      parts: Object.fromEntries(PARTS.flatMap((p) => ((state.parts[p.id] ?? 0) > 0 ? [[p.id, state.parts[p.id]!]] : []))),
      proficiencies: [...state.proficiencies],
      focus: state.focus,
      rng: rngJson(state.rng),
      log: state.log.map((e) => ({ t: e.t, kind: e.kind, text: e.text })),
      commits: state.commits,
      counters: { refactors: { ...state.counters.refactors }, reflections: state.counters.reflections, answered: state.counters.answered, clocks: state.counters.clocks },
      meta: {
        insight: state.meta.insight,
        insightTotal: state.meta.insightTotal,
        rungs: { ...state.meta.rungs },
        levels: { ...state.meta.levels },
        widened: { ...state.meta.widened },
        bestComplexity: state.meta.bestComplexity,
        known: [...state.meta.known],
        tests: [...state.meta.tests],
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
  // Only upgrades the computer still has: the compiler and /bin went with D-043.
  if (isObj(computer.upgrades)) {
    for (const def of COMPUTER_UPGRADES) {
      const v = computer.upgrades[def.id];
      if (v !== undefined) state.computer.upgrades[def.id] = Math.min(def.maxLevel, level(v));
    }
  }
  // Tiers came in after schema 4 without a migration: a save without them has none.
  if (isObj(computer.tiers)) {
    for (const t of TIERS) {
      const v = computer.tiers[t.id];
      if (!isObj(v)) continue;
      const bought = level(v.bought);
      state.computer.tiers[t.id] = { bought, amount: Math.max(bought, nonNegNum(v.amount)) };
    }
  }
  const universes = isObj(g.universes) ? g.universes : {};
  const games = isObj(g.games) ? g.games : {};
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    const own = games[sim.id];
    if (slot && isObj(own)) {
      // The game's own save: only it reads what's inside.
      slot.version = Math.max(1, Math.min(sim.versions.length, level(own.version) || 1));
      slot.refactors = level(own.refactors);
      slot.rng = rngFrom(own.rng, slot.rng);
      const fromVersion = typeof own.stateVersion === 'number' ? own.stateVersion : 1;
      slot.state = sim.load((own.state ?? null) as Json, fromVersion);
    }
    const saved = universes[sim.id];
    if (!isObj(saved) || !slot) continue;
    slot.unlocked = saved.unlocked === true;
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
    slot.peak = nonNegNum(saved.peak);
    slot.milestones = level(saved.milestones);
    slot.corrupted = Math.min(3600, nonNegNum(saved.corrupted));
    slot.totalOutput = nonNeg(fromSaved(saved.totalOutput));
    // Saves from before D-043 have no version output: this run's output stands in.
    slot.versionOutput = saved.versionOutput === undefined ? slot.totalOutput : Decimal.min(slot.totalOutput, nonNeg(fromSaved(saved.versionOutput)));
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
  // Saves from before D-043 may hold `bins`: every output is yield now, so it is dropped.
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
  if (isObj(meta.rungs)) {
    for (const sim of UNIVERSES) {
      for (let v = 1; v <= sim.versions.length; v++) {
        const n = Math.min(ladderOf(sim).length, level(meta.rungs[rungKey(sim.id, v)]));
        if (n > 0) state.meta.rungs[rungKey(sim.id, v)] = n;
      }
    }
  }
  if (Array.isArray(meta.tests)) {
    state.meta.tests = [...new Set(meta.tests.filter((x): x is string => typeof x === 'string' && x.length < 96))].sort().slice(0, 1024);
  }
  if (Array.isArray(meta.known)) {
    state.meta.known = [...new Set(meta.known.filter((x): x is string => typeof x === 'string' && x.length < 96))].sort().slice(0, 256);
  }
  if (isObj(meta.widened)) {
    for (const sim of UNIVERSES) {
      const n = Math.min(WIDEN_MAX, level(meta.widened[sim.id]));
      if (n > 0) state.meta.widened[sim.id] = n;
    }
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
  state.counters.answered = level(counters.answered);
  state.counters.clocks = level(counters.clocks);
  loadSystems(state, g);
  if (isObj(counters.refactors)) {
    for (const [k, v] of Object.entries(counters.refactors)) state.counters.refactors[k] = level(v);
  }
  return state;
}

/** The computer's systems: the run's start, the tick, effects, waiting prayers, automators switched off. */
function loadSystems(state: GameState, g: Record<string, unknown>): void {
  state.runStarted = Math.min(state.time, nonNegNum(g.runStarted));
  state.ticks = level(g.ticks);
  if (Array.isArray(g.effects)) {
    for (const x of g.effects) {
      const def = isObj(x) ? EFFECTS.find((e) => e.id === x.id) : undefined;
      if (!def || !isObj(x) || state.effects.some((y) => y.id === def.id)) continue;
      const left = Math.min(def.lasts, nonNegNum(x.left));
      if (left > 0) state.effects.push({ id: def.id, left });
    }
  }
  const inbox = isObj(g.inbox) ? g.inbox : {};
  if (isObj(inbox.next)) {
    for (const e of EVENTS) {
      const at = inbox.next[e.id];
      if (typeof at === 'number' && Number.isFinite(at)) state.inbox.next[e.id] = Math.max(0, Math.min(at, state.time + e.every[1]));
    }
  }
  if (Array.isArray(inbox.items)) {
    for (const x of inbox.items) {
      if (!isObj(x)) continue;
      const ev = EVENTS.find((e) => e.id === x.event);
      const from = UNIVERSES.find((u) => u.id === x.from);
      const n = level(x.n);
      const reward = typeof x.reward === 'number' && Number.isInteger(x.reward) ? x.reward : -1;
      if (!ev || !from || n < 1 || !(reward >= 0 && reward < ev.rewards.length)) continue;
      if (state.inbox.items.some((y) => y.n === n) || state.inbox.items.filter((y) => y.event === ev.id).length >= ev.waits) continue;
      state.inbox.items.push({ n, event: ev.id, from: from.id, reward });
    }
  }
  state.inbox.serial = Math.max(1, level(inbox.serial), ...state.inbox.items.map((x) => x.n + 1));
  if (Array.isArray(g.automatorsOff)) {
    state.automatorsOff = [...new Set(g.automatorsOff.filter((x): x is string => typeof x === 'string' && AUTOMATORS.some((a) => a.id === x)))].sort();
  }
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
