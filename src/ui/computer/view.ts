// What the computer's console shows, worked out from the state with no DOM:
// each written universe's verdict on the build on the faders, the faders
// themselves, the recompile and the saved builds. The universes grid, each
// universe's screen and the computer's board are in board.ts. The
// components only draw these.
import { Decimal, format } from '../../core/bignum.ts';
import { SHARED_CONSTANTS } from '../../core/build.ts';
import { clampShared, pastEdge } from '../../core/constants.ts';
import {
  buildFit,
  constantCost,
  exposedConstants,
  godConfWritten,
  sharedRead,
  cyclesPerSec,
  pipeFrom,
  profilerInstalled,
  respecPlan,
  routeOf,
  sharedEffectsOf,
  sharedUnlocked,
  universeStatus,
} from '../../core/engine.ts';
import { UNIVERSES, universeById } from '../../core/registry.ts';
import { PRESET_SLOTS, type GameState } from '../../core/state.ts';
import { FIT_DEADBAND, fmtFit } from './idle-view.ts';

export { FIT_DEADBAND, fmtFit };

export type Lamp = 'green' | 'amber' | 'red' | 'off';

/** The build on the faders: the draft if there is one, else the current build. */
export function pendingBuild(state: GameState, draft: Readonly<Record<string, number>> | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const def of SHARED_CONSTANTS) {
    const now = state.shared[def.id] ?? def.default;
    const want = draft?.[def.id];
    out[def.id] = want === undefined || !sharedUnlocked(state, def.id) ? now : clampShared(def, want);
  }
  return out;
}

/** A shared constant's value as the faders print it: +0.5, −1, 0.7. */
export function fmtShared(id: string, v: number): string {
  const n = Math.round(v * 100) / 100;
  const s = String(Math.abs(n));
  if (id === 'TIME') return n === 0 ? '0' : `${n > 0 ? '+' : '−'}${s}`;
  return n < 0 ? `−${s}` : s;
}

// ---------------------------------------------------------------- the bay

export interface Cartridge {
  id: string;
  name: string;
  file: string;
  version: number;
  open: boolean;
  health: 'ok' | 'fragile' | 'crashed';
  detail: string;
  lamp: Lamp;
  verdict: string;
  /** One short line under the verdict. */
  note: string;
  /**
   * Unattended output under the build on the faders against God's original
   * physics (1.4 is 40% more), once the profiler measures it; null before
   * that, or when the game makes nothing idle to measure.
   */
  fit: number | null;
  /** What this game says each constant it reads does, for the inspector. */
  reads: { id: string; effect: string; stable: string | null; past: boolean }[];
  /** Something to buy in its config.h. */
  ready: boolean;
  /** Where its cable goes, short (CC, BIN, |tick) and in words. */
  jack: string;
  jackLabel: string;
}

/**
 * Each written universe's verdict on the build on the faders (D-025, D-032
 * §4). From what it declares it reads: past a stable edge breaks it in its
 * own way (PAST EDGE, or MIXED when only some are), and a game that reads no
 * unlocked constant is UNTOUCHED. Inside every range, once the profiler is
 * installed, the computer asks the game what it would make unattended under
 * the build and under God's original physics: HELPS, HURTS, or UNTOUCHED
 * within 5%. Without the profiler it can only say STABLE.
 */
export function cartridges(state: GameState, build: Record<string, number>): Cartridge[] {
  const out: Cartridge[] = [];
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const status = universeStatus(state, sim.id);
    const effects = sharedEffectsOf(sim);
    const reads = Object.entries(effects)
      .filter(([id]) => SHARED_CONSTANTS.some((d) => d.id === id))
      .map(([id, e]) => ({
        id,
        effect: e.effect,
        stable: e.stable ? `${fmtShared(id, e.stable.min)} to ${fmtShared(id, e.stable.max)}` : null,
        past: pastEdge(e, build[id] ?? 0) > 0,
      }));
    const live = reads.filter((r) => sharedUnlocked(state, r.id));
    const past = live.filter((r) => r.past);
    const changed = live.filter((r) => (build[r.id] ?? 0) !== (state.shared[r.id] ?? 0));
    const fit = live.length && profilerInstalled(state) ? buildFit(state, sim.id, build) : null;
    const was = fit !== null && changed.length ? buildFit(state, sim.id, state.shared) : null;
    const now = was !== null && Math.abs(was - 1) > FIT_DEADBAND && fmtFit(was) !== fmtFit(fit ?? 1) ? ` (now ${was === Infinity ? 'starts it' : fmtFit(was).replace('idle ', '')})` : '';
    const measured = fit === null ? '' : fmtFit(fit) + now;
    let lamp: Lamp;
    let verdict: string;
    let note: string;
    if (live.length === 0) {
      lamp = 'off';
      verdict = 'UNTOUCHED';
      note = reads.length ? `Reads ${reads.map((r) => r.id).join(', ')} once unlocked` : 'Reads no shared constant';
    } else if (past.length) {
      lamp = past.length === live.length ? 'red' : 'amber';
      verdict = past.length === live.length ? 'PAST EDGE' : 'MIXED';
      note = past.map((r) => `${r.id} past ${r.stable}`).join('; ');
      if (fit !== null && fit > 1 + FIT_DEADBAND) note += `; ${fmtFit(fit)} until it breaks`;
    } else if (fit !== null && fit > 1 + FIT_DEADBAND) {
      lamp = 'green';
      verdict = 'HELPS';
      note = measured;
    } else if (fit !== null && fit < 1 - FIT_DEADBAND) {
      lamp = 'red';
      verdict = 'HURTS';
      note = measured;
    } else if (fit !== null) {
      lamp = 'off';
      verdict = 'UNTOUCHED';
      note = `Idles as God first wrote it${now}`;
    } else {
      lamp = 'green';
      verdict = 'STABLE';
      note = profilerInstalled(state)
        ? 'Nothing idling to measure yet'
        : changed.length
          ? `Feels the new ${changed.map((r) => r.id).join(', ')}`
          : `Reads ${live.map((r) => r.id).join(', ')}`;
    }
    const ready = exposedConstants(state, sim.id).some((c) => {
      const cs = slot.constants[c.id]!;
      return cs.level < c.maxLevel && state.computer.compute.gte(constantCost(state, c, cs.level));
    });
    out.push({
      id: sim.id,
      name: sim.name,
      file: sim.file,
      version: slot.version,
      open: state.focus === sim.id,
      health: status?.health ?? 'ok',
      detail: status?.detail ?? '',
      lamp,
      verdict,
      note,
      fit,
      reads,
      ready,
      ...jackOf(state, sim.id),
    });
  }
  return out;
}

function jackOf(state: GameState, id: string): { jack: string; jackLabel: string } {
  const route = routeOf(state, id);
  if (route === 'compiler') return { jack: 'CC', jackLabel: 'the compiler, as cycles' };
  if (route === 'bin') return { jack: 'BIN', jackLabel: 'the bin, kept as material' };
  const to = universeById(pipeFrom(state, id)?.to ?? '');
  return { jack: `|${to ? to.file.replace(/\.\w+$/, '') : '?'}`, jackLabel: `a pipe into ${to?.name ?? '?'}` };
}

// ---------------------------------------------------------------- the faders

export interface Band {
  id: string;
  name: string;
  /** Inside the constant's range, 0..1 from the bottom. */
  lo: number;
  hi: number;
  /** No stable range: it reads the constant everywhere. */
  open: boolean;
}

export interface Fader {
  id: string;
  name: string;
  description: string;
  min: number;
  max: number;
  step: number;
  value: number;
  was: number;
  shown: string;
  ticks: { at: number; label: string }[];
  locked: boolean;
  /** Why a locked fader is sealed, in a few words. */
  sealed: string;
  bands: Band[];
}

export function faders(state: GameState, build: Record<string, number>): Fader[] {
  return SHARED_CONSTANTS.map((def) => {
    const span = def.max - def.min;
    const at = (v: number) => (v - def.min) / span;
    const bands: Band[] = [];
    for (const sim of UNIVERSES) {
      if (!state.universes[sim.id]?.unlocked) continue;
      const e = sharedEffectsOf(sim)[def.id];
      if (!e) continue;
      const lo = e.stable ? at(Math.max(def.min, e.stable.min)) : 0;
      const hi = e.stable ? at(Math.min(def.max, e.stable.max)) : 1;
      bands.push({ id: sim.id, name: sim.name, lo, hi, open: !e.stable });
    }
    const mid = def.id === 'TIME' ? 0 : (def.min + def.max) / 2;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      min: def.min,
      max: def.max,
      step: def.step,
      value: build[def.id] ?? def.default,
      was: state.shared[def.id] ?? def.default,
      shown: fmtShared(def.id, build[def.id] ?? def.default),
      ticks: [def.max, mid, def.min].map((v) => ({ at: at(v), label: fmtShared(def.id, v) })),
      locked: !sharedUnlocked(state, def.id),
      sealed: !godConfWritten(state) ? 'Needs god.conf' : !sharedRead(state, def.id) ? 'Nothing reads it yet' : 'Install it',
      bands,
    };
  });
}

// ---------------------------------------------------------------- recompile

export interface Recompile {
  changes: string[];
  cost: string;
  costDigits: string;
  have: string;
  can: boolean;
  /** Seconds of the last recompile still running. */
  running: number;
}

export function recompile(state: GameState, build: Record<string, number>): Recompile {
  const plan = respecPlan(state, build);
  const changes = SHARED_CONSTANTS.filter((d) => plan.next[d.id] !== (state.shared[d.id] ?? d.default)).map(
    (d) => `${d.name} ${fmtShared(d.id, state.shared[d.id] ?? d.default)} → ${fmtShared(d.id, plan.next[d.id]!)}`,
  );
  return {
    changes,
    cost: format(plan.cost),
    costDigits: digits(plan.cost),
    have: format(state.computer.compute),
    can: state.computer.compute.gte(plan.cost),
    running: state.recompile,
  };
}

/** A number for the wheels: 6,000 or 1.84e45 (never more than a dozen wheels). */
export function digits(n: Decimal | number): string {
  const d = n instanceof Decimal ? n : new Decimal(n);
  if (d.lt(1e7)) return Math.floor(d.toNumber()).toLocaleString('en-US');
  return format(d);
}

// ---------------------------------------------------------------- saved builds

export interface Floppy {
  slot: number;
  empty: boolean;
  lines: string[];
  inUse: boolean;
  onFaders: boolean;
  cost: string;
  can: boolean;
}

export function floppies(state: GameState, build: Record<string, number>): Floppy[] {
  const out: Floppy[] = [];
  for (let slot = 0; slot < PRESET_SLOTS; slot++) {
    const p = state.presets[slot] ?? null;
    if (!p) {
      out.push({ slot, empty: true, lines: [], inUse: false, onFaders: false, cost: '', can: false });
      continue;
    }
    const plan = respecPlan(state, p);
    const same = (a: Record<string, number>) => SHARED_CONSTANTS.every((d) => (a[d.id] ?? d.default) === (p[d.id] ?? d.default));
    out.push({
      slot,
      empty: false,
      lines: SHARED_CONSTANTS.filter((d) => sharedUnlocked(state, d.id)).map((d) => `${d.name[0]} ${fmtShared(d.id, p[d.id] ?? d.default)}`),
      inUse: same(state.shared),
      onFaders: same(build),
      cost: plan.steps === 0 ? '' : format(plan.cost),
      can: state.computer.compute.gte(plan.cost),
    });
  }
  return out;
}

/** Cycles a second, for the readout under the cycles wheels. */
export function rate(state: GameState): string {
  return format(cyclesPerSec(state), { fraction: true });
}
