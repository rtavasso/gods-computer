// Number Line: a rhythm game on a one-dimensional universe. STAND-IN (D-017):
// small enough to build the wrapper against, not one of Riley's chosen games.
//
// Core play: notes travel along a line toward the hit point; press on the
// beat. Hits pay beats (the universe's currency) and output to the computer,
// more with a longer combo and more for a perfect. A miss breaks the combo.
//
// Unattended (in the background, or offline) nobody presses anything: a drum
// machine plays instead, at an accuracy bought with beats. That's the idle
// rate model (D-015): simpler, and linear in time.
//
// TIME (shared) is a rule here, not only a multiplier: the universe's clock
// runs at 2^TIME, so notes come faster and the window feels tighter.
//
// Versions: v1 one lane; v2 "polyrhythm" adds a lane at three against two;
// v3 "loop" adds a third lane, and a miss halves the combo instead of ending it.
import { Decimal, fromSaved, toSaved } from '../../core/bignum.ts';
import { geometricCost, type LocalConstantDef } from '../../core/constants.ts';
import { hashFloat } from '../../core/rng.ts';
import type { ActResult, Json, UniverseContext, UniverseSim, UniverseStatus } from '../../core/universe.ts';

/** Lane periods in beats, by version. */
export const LANES: readonly (readonly number[])[] = [[1], [1, 2 / 3], [1, 2 / 3, 1 / 2]];
/** Share of beat slots that hold a note, per lane. */
export const DENSITY = [0.7, 0.45, 0.35];
/** A hit within this share of the window is perfect. */
export const PERFECT_SHARE = 0.35;
/** Slots scanned ahead for the next note. */
const SCAN = 64;

export interface LaneState {
  /** Index of the next slot to judge. */
  cursor: number;
}

export interface NoteState {
  version: number;
  seed: number;
  /** Universe seconds (runs at 2^TIME). */
  clock: number;
  lanes: LaneState[];
  combo: number;
  bestCombo: number;
  hits: number;
  perfects: number;
  misses: number;
  /** Spendable in-universe currency. */
  beats: Decimal;
  totalBeats: Decimal;
  metronome: number;
  headphones: number;
  /** Last judgement, for the view. */
  last: { kind: 'perfect' | 'good' | 'miss'; lane: number; at: number } | null;
}

export type NoteAction =
  | { type: 'hit'; lane: number; t: number }
  | { type: 'buy'; upgrade: NoteUpgradeId };

export type NoteUpgradeId = 'metronome' | 'headphones';

export const UPGRADES: Record<NoteUpgradeId, { id: NoteUpgradeId; name: string; description: string; cost: (l: number) => Decimal; maxLevel: number }> = {
  metronome: {
    id: 'metronome',
    name: 'Drum machine',
    description: 'Plays when nobody is watching: +accuracy in the background',
    cost: geometricCost(20, 2.2),
    maxLevel: 12,
  },
  headphones: {
    id: 'headphones',
    name: 'Better headphones',
    description: '+12 ms timing window',
    cost: geometricCost(15, 2.6),
    maxLevel: 6,
  },
};

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'BPM',
    name: 'BPM',
    description: 'Beats per minute. More notes, more output, and harder to hit. Stable up to 160.',
    value: (level) => 90 + 10 * level,
    cost: geometricCost(300, 3),
    maxLevel: 12,
    stable: { min: 60, max: 160 },
  },
  {
    id: 'WINDOW',
    name: 'WINDOW',
    description: 'Timing window in milliseconds either side of the beat. Wider is easier.',
    value: (level) => 90 + 15 * level,
    cost: geometricCost(500, 3.5),
    maxLevel: 8,
    display: (v) => `${v}  /* ms */`,
  },
  {
    id: 'NOTE_VALUE',
    name: 'NOTE_VALUE',
    description: 'Output for every note hit.',
    value: (level) => 2 ** level,
    cost: geometricCost(2000, 10),
    maxLevel: 30,
  },
];

function lanesFor(version: number): readonly number[] {
  return LANES[Math.min(LANES.length, Math.max(1, version)) - 1]!;
}
/** What the rate helpers read: the view passes the same values it shows. */
type Rules = Pick<UniverseContext, 'constants' | 'shared'>;

/** Universe seconds per real second. */
export function clockSpeed(ctx: Rules): number {
  return 2 ** (ctx.shared.TIME ?? 0);
}
/** Universe seconds per beat. */
export function beatLength(ctx: Rules): number {
  return 60 / (ctx.constants.BPM ?? 90);
}
/** Timing window either side of a note, in universe seconds. */
export function windowSeconds(state: NoteState, ctx: Rules): number {
  return ((ctx.constants.WINDOW ?? 90) + 12 * state.headphones) / 1000;
}
export function lanePeriods(version: number): readonly number[] {
  return lanesFor(version);
}
function noteValue(ctx: Rules): number {
  return ctx.constants.NOTE_VALUE ?? 1;
}
export function hasNote(state: NoteState, lane: number, slot: number): boolean {
  return slot >= 1 && hashFloat(state.seed, lane, slot) < (DENSITY[lane] ?? 0.4);
}
export function noteTime(lane: number, slot: number, version: number, ctx: Rules): number {
  return slot * lanesFor(version)[lane]! * beatLength(ctx);
}
/** Background accuracy from the drum machine. */
export function autoAccuracy(state: NoteState): number {
  return 1 - 0.8 ** state.metronome;
}
/** Notes per real second across every lane. */
export function notesPerSec(state: NoteState, ctx: Rules): number {
  const beat = beatLength(ctx);
  return lanesFor(state.version).reduce((sum, period, lane) => sum + (DENSITY[lane] ?? 0.4) / (period * beat), 0) * clockSpeed(ctx);
}
/** Payout multiplier for a hit at this combo. */
export function comboMult(combo: number): number {
  return 1 + Math.min(combo, 100) / 20;
}

/**
 * The slot at universe time `t`. The nudge keeps a clock that lands on a slot
 * exactly (one big step) and one a hair short of it (many small steps) on the
 * same slot, so offline catch-up matches play.
 */
function slotAt(t: number, spacing: number): number {
  return Math.floor(t / spacing + 1e-7);
}

/** Judge every note on a lane whose window has closed by `t`: each is a miss. */
function sweep(state: NoteState, lane: number, t: number, ctx: Rules): void {
  const ls = state.lanes[lane]!;
  const period = lanesFor(state.version)[lane]! * beatLength(ctx);
  const win = windowSeconds(state, ctx);
  // Last slot whose window has closed.
  const closed = slotAt(t - win, period);
  if (closed < ls.cursor) return;
  if (closed - ls.cursor > SCAN) {
    // Long gap (nobody was pressing): count it as one broken combo.
    miss(state, lane, t);
    ls.cursor = closed + 1;
    return;
  }
  for (let slot = ls.cursor; slot <= closed; slot++) if (hasNote(state, lane, slot)) miss(state, lane, t);
  ls.cursor = closed + 1;
}

function miss(state: NoteState, lane: number, at: number): void {
  state.misses += 1;
  state.combo = state.version >= 3 ? Math.floor(state.combo / 2) : 0;
  state.last = { kind: 'miss', lane, at };
}

export const numberLine: UniverseSim<NoteState, NoteAction> = {
  id: 'number-line',
  name: 'Number Line',
  file: 'line.c',
  tagline: 'A one-dimensional universe with a beat.',
  draft: true,
  tier: 1,
  unlock: { cycles: 3000, complexity: 10 },
  backgroundCost: 60000,
  memory: 1,
  outputUnit: 'beats',
  cyclesPerOutput: 6,
  versions: [
    { version: 1, name: 'one lane', summary: 'Notes on a single line.', refactorAt: 20, cap: 24 },
    { version: 2, name: 'polyrhythm', summary: 'A second lane, three against two.', refactorAt: 34, cap: 40 },
    { version: 3, name: 'loop', summary: 'A third lane; a miss halves the combo instead of ending it.', refactorAt: 54, cap: 60 },
  ],
  stateVersion: 1,
  constants: CONSTANTS,
  sharedResponses: {
    // Prefers time a little slow; unplayable past ×2.8.
    TIME: { ideal: -0.5, width: 1, peak: 1.4, floor: 0.6, cliff: { at: 1.5, side: 'above', mult: 0.4 } },
    // Needs a little swing.
    ENTROPY: { ideal: 0.45, width: 0.3, peak: 1.4, floor: 0.7 },
  },

  create(seed, version): NoteState {
    const v = Math.max(1, Math.min(LANES.length, Math.floor(version) || 1));
    return {
      version: v,
      seed: seed >>> 0,
      clock: 0,
      lanes: lanesFor(v).map(() => ({ cursor: 1 })),
      combo: 0,
      bestCombo: 0,
      hits: 0,
      perfects: 0,
      misses: 0,
      beats: new Decimal(0),
      totalBeats: new Decimal(0),
      metronome: 0,
      headphones: 0,
      last: null,
    };
  },

  simulate(state, dt, ctx) {
    if (dt <= 0) return { output: new Decimal(0) };
    const uDt = dt * clockSpeed(ctx);
    state.clock += uDt;
    if (ctx.focused) {
      for (let lane = 0; lane < state.lanes.length; lane++) sweep(state, lane, state.clock, ctx);
      return { output: new Decimal(0) };
    }
    // Unattended: the drum machine plays. Cursors follow the clock.
    const beat = beatLength(ctx);
    lanesFor(state.version).forEach((period, lane) => {
      state.lanes[lane]!.cursor = Math.max(state.lanes[lane]!.cursor, slotAt(state.clock, period * beat) + 1);
    });
    const notes = notesPerSec(state, ctx) * dt * autoAccuracy(state);
    if (notes <= 0) return { output: new Decimal(0) };
    const output = new Decimal(notes * noteValue(ctx));
    state.beats = state.beats.add(notes);
    state.totalBeats = state.totalBeats.add(notes);
    return { output };
  },

  act(state, action, ctx): ActResult {
    switch (action.type) {
      case 'hit': {
        const lane = Math.floor(action.lane);
        if (!(lane >= 0 && lane < state.lanes.length)) return { ok: false, reason: 'no such lane' };
        // The view sends when the press happened, between ticks; keep it near the clock.
        const speed = clockSpeed(ctx);
        const t = Math.min(state.clock + 0.2 * speed, Math.max(state.clock - 0.25 * speed, action.t));
        sweep(state, lane, t, ctx);
        const ls = state.lanes[lane]!;
        let slot = ls.cursor;
        while (slot < ls.cursor + SCAN && !hasNote(state, lane, slot)) slot++;
        const at = noteTime(lane, slot, state.version, ctx);
        const win = windowSeconds(state, ctx);
        if (Math.abs(t - at) > win) {
          miss(state, lane, t);
          return { ok: true, reason: 'miss' };
        }
        const perfect = Math.abs(t - at) <= win * PERFECT_SHARE;
        ls.cursor = slot + 1;
        state.combo += 1;
        state.bestCombo = Math.max(state.bestCombo, state.combo);
        state.hits += 1;
        if (perfect) state.perfects += 1;
        state.last = { kind: perfect ? 'perfect' : 'good', lane, at: t };
        const earned = comboMult(state.combo) * (perfect ? 1.5 : 1);
        state.beats = state.beats.add(earned);
        state.totalBeats = state.totalBeats.add(earned);
        return { ok: true, output: new Decimal(earned * noteValue(ctx)) };
      }
      case 'buy': {
        const def = UPGRADES[action.upgrade];
        const level = state[action.upgrade];
        if (level >= def.maxLevel) return { ok: false, reason: 'max level' };
        const cost = def.cost(level);
        if (state.beats.lt(cost)) return { ok: false, reason: 'not enough beats' };
        state.beats = state.beats.sub(cost);
        state[action.upgrade] = level + 1;
        return { ok: true };
      }
    }
  },

  onConstantChange(state, id, value, ctx) {
    if (id === 'BPM') {
      // Slots are counted in beats, so a new tempo renumbers them: carry on
      // from now rather than judging (or skipping) a run of notes at once.
      const win = windowSeconds(state, ctx);
      lanesFor(state.version).forEach((period, lane) => {
        state.lanes[lane]!.cursor = Math.max(1, slotAt(state.clock - win, period * beatLength(ctx)) + 1);
      });
      if (value > 160) ctx.log(`line.c: the line hums at ${value} BPM. The inhabitants can barely keep up.`, 'universe');
    }
  },

  complexity(state): number {
    const cap = numberLine.versions[Math.min(numberLine.versions.length, state.version) - 1]!.cap;
    return Math.min(cap, 4 * Math.log2(1 + state.bestCombo) + Math.log10(1 + state.totalBeats.toNumber()));
  },

  status(state, ctx): UniverseStatus {
    if (ctx.focused) {
      return { outputPerSec: new Decimal(0), health: 'ok', detail: state.combo > 0 ? `combo ${state.combo}` : 'waiting for you to play' };
    }
    const outputPerSec = new Decimal(notesPerSec(state, ctx) * autoAccuracy(state) * noteValue(ctx));
    const detail = state.metronome > 0 ? `drum machine ${Math.round(autoAccuracy(state) * 100)}%` : 'silent: nobody is playing';
    return { outputPerSec, health: 'ok', detail };
  },

  parseAction(raw): NoteAction | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const a = raw as Record<string, unknown>;
    if (a.type === 'hit' && typeof a.lane === 'number' && Number.isFinite(a.lane) && typeof a.t === 'number' && Number.isFinite(a.t)) {
      return { type: 'hit', lane: a.lane, t: a.t };
    }
    if (a.type === 'buy' && (a.upgrade === 'metronome' || a.upgrade === 'headphones')) return { type: 'buy', upgrade: a.upgrade };
    return null;
  },

  save(state): Json {
    return {
      version: state.version,
      seed: state.seed,
      clock: state.clock,
      lanes: state.lanes.map((l) => l.cursor),
      combo: state.combo,
      bestCombo: state.bestCombo,
      hits: state.hits,
      perfects: state.perfects,
      misses: state.misses,
      beats: toSaved(state.beats),
      totalBeats: toSaved(state.totalBeats),
      metronome: state.metronome,
      headphones: state.headphones,
    };
  },

  load(data): NoteState {
    const d = (typeof data === 'object' && data !== null && !Array.isArray(data) ? data : {}) as Record<string, Json>;
    const num = (v: Json | undefined, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
    const int = (v: Json | undefined, max = Number.MAX_SAFE_INTEGER) => Math.min(max, Math.max(0, Math.floor(num(v))));
    const version = Math.max(1, Math.min(LANES.length, int(d.version) || 1));
    const saved = Array.isArray(d.lanes) ? d.lanes : [];
    return {
      version,
      seed: int(d.seed) >>> 0,
      clock: Math.max(0, num(d.clock)),
      lanes: lanesFor(version).map((_, i) => ({ cursor: Math.max(1, int(saved[i] as Json)) })),
      combo: int(d.combo),
      bestCombo: int(d.bestCombo),
      hits: int(d.hits),
      perfects: int(d.perfects),
      misses: int(d.misses),
      beats: nonNeg(fromSaved(d.beats)),
      totalBeats: nonNeg(fromSaved(d.totalBeats)),
      metronome: int(d.metronome, UPGRADES.metronome.maxLevel),
      headphones: int(d.headphones, UPGRADES.headphones.maxLevel),
      last: null,
    };
  },
};

function nonNeg(d: Decimal): Decimal {
  return d.lt(0) || Number.isNaN(d.mag) ? new Decimal(0) : d;
}
