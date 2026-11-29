// The headless, deterministic simulation core. No DOM, no clock, no
// Math.random. The UI calls `advance` with real elapsed time and `dispatch`
// with player actions; tests and balance scripts call the same functions.
import { Decimal, clampNonNegative } from './bignum.ts';
import {
  BACKGROUND_COST,
  COMPUTER_UPGRADES,
  WRITE_COST,
  compileYield,
  cpuRate,
} from './computer.ts';
import { clampShared, isStable } from './constants.ts';
import { SHARED_CONSTANTS, UNIVERSES, universeById } from './registry.ts';
import { createRng, deriveSeed, nextU32 } from './rng.ts';
import { LOG_CAP, type GameState, type UniverseSlot } from './state.ts';
import type { ActResult, LogKind, UniverseContext, UniverseSim, UniverseStatus } from './universe.ts';

/** Fixed timestep for real-time play, in seconds. */
export const TICK = 0.1;

export function newGame(seed = 1): GameState {
  const universes: Record<string, UniverseSlot> = {};
  for (const u of UNIVERSES) {
    const uSeed = deriveSeed(seed, u.id);
    const constants: UniverseSlot['constants'] = {};
    for (const c of u.constants) constants[c.id] = { level: 0, setting: 0 };
    universes[u.id] = {
      id: u.id,
      unlocked: false,
      version: 1,
      constants,
      background: false,
      rng: createRng(uSeed),
      state: u.create(uSeed, 1),
      totalOutput: new Decimal(0),
    };
  }
  const shared: Record<string, number> = {};
  for (const s of SHARED_CONSTANTS) shared[s.id] = s.default;
  return {
    seed,
    time: 0,
    computer: { compute: new Decimal(0), totalCompute: new Decimal(0), upgrades: { cpu: 0, compiler: 0 } },
    universes,
    shared,
    focus: null,
    rng: createRng(deriveSeed(seed, 'computer')),
    log: [{ t: 0, kind: 'system', text: 'God’s Computer booted. Nothing is running yet.' }],
    commits: 0,
    counters: { refactors: {}, reflections: 0 },
  };
}

// ---------------------------------------------------------------- helpers

export function upgradeLevel(state: GameState, id: string): number {
  return state.computer.upgrades[id] ?? 0;
}

export function cyclesPerSecFromCpu(state: GameState): number {
  return cpuRate(upgradeLevel(state, 'cpu'));
}

export function cyclesPerOutput(state: GameState): number {
  return compileYield(upgradeLevel(state, 'compiler'));
}

/** Resolved local-constant values for a universe, from each constant's setting. */
export function constantValues(state: GameState, universeId: string): Record<string, number> {
  const sim = universeById(universeId);
  const slot = state.universes[universeId];
  const out: Record<string, number> = {};
  if (!sim || !slot) return out;
  for (const c of sim.constants) out[c.id] = c.value(slot.constants[c.id]?.setting ?? 0);
  return out;
}

export function log(state: GameState, text: string, kind: LogKind = 'system'): void {
  state.log.push({ t: state.time, kind, text });
  if (state.log.length > LOG_CAP) state.log.splice(0, state.log.length - LOG_CAP);
}

function commit(state: GameState, message: string): void {
  state.commits += 1;
  const hash = nextU32(state.rng).toString(16).padStart(8, '0').slice(0, 7);
  log(state, `[${hash}] ${message}`, 'commit');
}

export function contextFor(state: GameState, slot: UniverseSlot): UniverseContext {
  return {
    constants: constantValues(state, slot.id),
    shared: state.shared,
    focused: state.focus === slot.id,
    rng: slot.rng,
    log: (text, kind = 'universe') => log(state, text, kind),
  };
}

/** A universe runs when it is open, or in the background once that is earned. */
export function isRunning(state: GameState, slot: UniverseSlot): boolean {
  return slot.unlocked && (state.focus === slot.id || slot.background);
}

function receiveOutput(state: GameState, slot: UniverseSlot, output: Decimal): void {
  if (output.lte(0)) return;
  slot.totalOutput = slot.totalOutput.add(output);
  const cycles = output.mul(cyclesPerOutput(state));
  state.computer.compute = state.computer.compute.add(cycles);
  state.computer.totalCompute = state.computer.totalCompute.add(cycles);
}

// ---------------------------------------------------------------- time

/** Advance exactly `dt` seconds as one step. */
export function step(state: GameState, dt: number): void {
  if (!(dt > 0)) return;
  const cpu = new Decimal(cyclesPerSecFromCpu(state) * dt);
  state.computer.compute = state.computer.compute.add(cpu);
  state.computer.totalCompute = state.computer.totalCompute.add(cpu);
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot || !isRunning(state, slot)) continue;
    const result = sim.simulate(slot.state, dt, contextFor(state, slot));
    receiveOutput(state, slot, result.output);
  }
  state.time += dt;
}

/** Advance `seconds`, in steps no larger than `maxStep`. */
export function advance(state: GameState, seconds: number, maxStep = TICK): void {
  if (!(seconds > 0)) return;
  let left = seconds;
  while (left > 1e-12) {
    const dt = Math.min(maxStep, left);
    step(state, dt);
    left -= dt;
  }
}

/** Cycles per second at current rates, not counting typing. */
export function cyclesPerSec(state: GameState): Decimal {
  let total = new Decimal(cyclesPerSecFromCpu(state));
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot || !isRunning(state, slot)) continue;
    total = total.add(sim.status(slot.state, contextFor(state, slot)).outputPerSec.mul(cyclesPerOutput(state)));
  }
  return total;
}

export function universeStatus(state: GameState, id: string): UniverseStatus | null {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return null;
  return sim.status(slot.state, contextFor(state, slot));
}

// ---------------------------------------------------------------- actions

export type Action =
  | { type: 'write'; universe: string }
  | { type: 'focus'; universe: string | null }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyConstant'; universe: string; constant: string }
  | { type: 'setConstant'; universe: string; constant: string; setting: number }
  | { type: 'buyBackground'; universe: string }
  | { type: 'setShared'; id: string; value: number }
  | { type: 'universe'; universe: string; action: unknown };

function spend(state: GameState, cost: Decimal): boolean {
  if (state.computer.compute.lt(cost)) return false;
  state.computer.compute = clampNonNegative(state.computer.compute.sub(cost));
  return true;
}

export function dispatch(state: GameState, action: Action): ActResult {
  switch (action.type) {
    case 'write': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (slot.unlocked) return { ok: false, reason: 'already written' };
      if (!spend(state, new Decimal(WRITE_COST[sim.id] ?? 0))) return { ok: false, reason: 'not enough cycles' };
      slot.unlocked = true;
      state.focus = sim.id;
      commit(state, `add ${sim.file}: ${sim.tagline.toLowerCase()}`);
      return { ok: true };
    }
    case 'focus': {
      if (action.universe === null) {
        state.focus = null;
        return { ok: true };
      }
      const slot = state.universes[action.universe];
      if (!slot || !slot.unlocked) return { ok: false, reason: 'not written yet' };
      state.focus = slot.id;
      return { ok: true };
    }
    case 'buyUpgrade': {
      const def = COMPUTER_UPGRADES.find((u) => u.id === action.id);
      if (!def) return { ok: false, reason: 'unknown upgrade' };
      const level = upgradeLevel(state, def.id);
      if (level >= def.maxLevel) return { ok: false, reason: 'max level' };
      if (!spend(state, def.cost(level))) return { ok: false, reason: 'not enough cycles' };
      state.computer.upgrades[def.id] = level + 1;
      commit(state, `${def.name.toLowerCase()}: level ${level + 1}`);
      return { ok: true };
    }
    case 'buyConstant': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      const def = sim?.constants.find((c) => c.id === action.constant);
      const cslot = slot?.constants[action.constant];
      if (!sim || !slot || !def || !cslot) return { ok: false, reason: 'unknown constant' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      if (cslot.level >= def.maxLevel) return { ok: false, reason: 'max level' };
      if (!spend(state, def.cost(cslot.level))) return { ok: false, reason: 'not enough cycles' };
      const before = def.value(cslot.setting);
      cslot.level += 1;
      cslot.setting = cslot.level;
      const after = def.value(cslot.setting);
      commit(state, `${sim.file}: ${def.name} ${fmtConst(before)} → ${fmtConst(after)}`);
      sim.onConstantChange?.(slot.state, def.id, after, contextFor(state, slot));
      return { ok: true };
    }
    case 'setConstant': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      const def = sim?.constants.find((c) => c.id === action.constant);
      const cslot = slot?.constants[action.constant];
      if (!sim || !slot || !def || !cslot) return { ok: false, reason: 'unknown constant' };
      const setting = Math.floor(action.setting);
      if (!(setting >= 0 && setting <= cslot.level)) return { ok: false, reason: 'not owned' };
      if (setting === cslot.setting) return { ok: false, reason: 'unchanged' };
      const before = def.value(cslot.setting);
      cslot.setting = setting;
      const after = def.value(setting);
      const note = isStable(def, after) ? '' : ' (past the stable range)';
      commit(state, `${sim.file}: set ${def.name} ${fmtConst(before)} → ${fmtConst(after)}${note}`);
      sim.onConstantChange?.(slot.state, def.id, after, contextFor(state, slot));
      return { ok: true };
    }
    case 'buyBackground': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      if (slot.background) return { ok: false, reason: 'already running in background' };
      if (!spend(state, new Decimal(BACKGROUND_COST[sim.id] ?? Infinity))) return { ok: false, reason: 'not enough cycles' };
      slot.background = true;
      commit(state, `nohup ./${sim.file.replace(/\.\w+$/, '')} &  (${sim.name} now runs in the background)`);
      return { ok: true };
    }
    case 'setShared': {
      const def = SHARED_CONSTANTS.find((s) => s.id === action.id);
      if (!def) return { ok: false, reason: 'unknown shared constant' };
      const value = clampShared(def, action.value);
      if (value === state.shared[def.id]) return { ok: false, reason: 'unchanged' };
      state.shared[def.id] = value;
      commit(state, `recompile: ${def.name} = ${value}`);
      return { ok: true };
    }
    case 'universe': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      const parsed = sim.parseAction(action.action);
      if (parsed === null) return { ok: false, reason: 'bad action' };
      const result = sim.act(slot.state, parsed, contextFor(state, slot));
      if (result.output) receiveOutput(state, slot, result.output);
      return result;
    }
  }
}

function fmtConst(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000);
}

/** Validate an untrusted action (from a replay file or the UI). */
export function parseAction(raw: unknown): Action | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const a = raw as Record<string, unknown>;
  const str = (v: unknown): v is string => typeof v === 'string' && v.length < 64;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  switch (a.type) {
    case 'write':
      return str(a.universe) ? { type: 'write', universe: a.universe } : null;
    case 'focus':
      return a.universe === null || str(a.universe) ? { type: 'focus', universe: a.universe } : null;
    case 'buyUpgrade':
      return str(a.id) ? { type: 'buyUpgrade', id: a.id } : null;
    case 'buyConstant':
      return str(a.universe) && str(a.constant) ? { type: 'buyConstant', universe: a.universe, constant: a.constant } : null;
    case 'setConstant':
      return str(a.universe) && str(a.constant) && num(a.setting)
        ? { type: 'setConstant', universe: a.universe, constant: a.constant, setting: a.setting }
        : null;
    case 'buyBackground':
      return str(a.universe) ? { type: 'buyBackground', universe: a.universe } : null;
    case 'setShared':
      return str(a.id) && num(a.value) ? { type: 'setShared', id: a.id, value: a.value } : null;
    case 'universe':
      return str(a.universe) ? { type: 'universe', universe: a.universe, action: a.action } : null;
    default:
      return null;
  }
}

export type { UniverseSim };
