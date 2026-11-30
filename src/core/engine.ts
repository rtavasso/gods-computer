// The headless, deterministic simulation core. No DOM, no clock, no
// Math.random. The UI calls `advance` with real elapsed time and `dispatch`
// with player actions; tests and balance scripts call the same functions.
//
// What the computer does each step:
//  1. The CPU earns cycles.
//  2. A recompile in progress (after the build changed) pauses universes.
//  3. Every running universe simulates; its output is multiplied by how well
//     it suits the build, its knowledge, any stdin piped in, and corruption.
//  4. Output compiles into cycles, unless the universe's stdout is piped into
//     another universe, which takes it as a buff instead.
//  5. A crash leaks corruption downstream (interference).
//  6. Each universe's best complexity is recorded: God's complexity (D-013).
import { Decimal, clampNonNegative, format } from './bignum.ts';
import { SHARED_CONSTANTS } from './build.ts';
import { COMPUTER_UPGRADES, RECOMPILE_SECONDS, RESPEC_MIN_PER_STEP, RESPEC_SECONDS_PER_STEP, compileMult, cpuRate, memoryFrom, type ComputerUpgradeDef } from './computer.ts';
import { clampShared, isStable, pastEdge, type SharedEffect } from './constants.ts';
import { KNOWLEDGE_MULT, META_CONSTANTS, REFLECT_AT, insightFor, refactorMult, thinkingMult } from './meta.ts';
import { UNIVERSES, universeById } from './registry.ts';
import { createRng, deriveSeed, nextFloat, nextU32 } from './rng.ts';
import { LOG_CAP, PRESET_SLOTS, type GameState, type UniverseSlot } from './state.ts';
import type { ActResult, LogKind, UniverseContext, UniverseSim, UniverseStatus } from './universe.ts';

import { TICK, simulateUniverse, sinceStepFor, stepSizeFor } from './stepping.ts';

/** Fixed timestep for real-time play, in seconds (realtime universes step finer while open). */
export { TICK };
/**
 * God's complexity from a fully grown universe of each tier (tier 0 is the
 * tutorial). A universe's own complexity, in its own unit, is scaled by its
 * last version's cap, so builders choose units and the computer stays fair.
 * PROVISIONAL (D-022).
 */
export const COMPLEXITY_POINTS = [100, 150, 250, 400] as const;
/** Seconds a crash's corruption lasts downstream. */
export const CORRUPTION_SECONDS = 30;
/** Output multiplier while corrupted. */
export const CORRUPTION_MULT = 0.5;
/** Strength of a pipe: stdin buff = 1 + PIPE_K · log10(1 + cycles/s piped in). */
export const PIPE_K = 0.5;

function freshSlot(sim: UniverseSim, seed: number, label: string): UniverseSlot {
  const uSeed = deriveSeed(seed, label);
  const constants: UniverseSlot['constants'] = {};
  for (const c of sim.constants) constants[c.id] = { level: 0, setting: 0 };
  return {
    id: sim.id,
    unlocked: false,
    version: 1,
    constants,
    background: false,
    resident: false,
    refactors: 0,
    peak: 0,
    corrupted: 0,
    rng: createRng(uSeed),
    state: sim.create(uSeed, 1),
    totalOutput: new Decimal(0),
    lag: 0,
  };
}

/** God's original physics: every shared constant at its default. */
export function defaultShared(): Record<string, number> {
  const shared: Record<string, number> = {};
  for (const s of SHARED_CONSTANTS) shared[s.id] = s.default;
  return shared;
}

function freshUpgrades(): Record<string, number> {
  return Object.fromEntries(COMPUTER_UPGRADES.map((u) => [u.id, 0]));
}

export function newGame(seed = 1): GameState {
  const universes: Record<string, UniverseSlot> = {};
  for (const u of UNIVERSES) universes[u.id] = freshSlot(u, seed, u.id);
  return {
    seed,
    time: 0,
    computer: { compute: new Decimal(0), totalCompute: new Decimal(0), upgrades: freshUpgrades() },
    universes,
    shared: defaultShared(),
    recompile: 0,
    presets: Array.from({ length: PRESET_SLOTS }, () => null),
    pipes: [],
    proficiencies: [],
    focus: null,
    paused: false,
    rng: createRng(deriveSeed(seed, 'computer')),
    log: [{ t: 0, kind: 'system', text: 'God’s Computer booted. Nothing is running yet.' }],
    commits: 0,
    counters: { refactors: {}, reflections: 0 },
    meta: { insight: 0, insightTotal: 0, levels: {}, bestComplexity: 0 },
  };
}

// ---------------------------------------------------------------- helpers

export function upgradeLevel(state: GameState, id: string): number {
  return state.computer.upgrades[id] ?? 0;
}

export function metaLevel(state: GameState, id: string): number {
  return state.meta.levels[id] ?? 0;
}

/** Universes written so far this run. */
export function writtenCount(state: GameState): number {
  return Object.values(state.universes).filter((s) => s.unlocked).length;
}

/** Computer upgrades the player can see now (some wait until a second universe exists). */
export function visibleUpgrades(state: GameState): readonly ComputerUpgradeDef[] {
  const view = { written: writtenCount(state) };
  return COMPUTER_UPGRADES.filter((u) => u.visible?.(view) ?? true);
}

export function cyclesPerSecFromCpu(state: GameState): number {
  return cpuRate(upgradeLevel(state, 'cpu')) * thinkingMult(metaLevel(state, 'THINKING_SPEED'));
}

/** Cycles compiled from one unit of a universe's output. */
export function cyclesPerOutput(state: GameState, sim: UniverseSim): number {
  return sim.cyclesPerOutput * compileMult(upgradeLevel(state, 'compiler')) * thinkingMult(metaLevel(state, 'THINKING_SPEED'));
}

export function memoryTotal(state: GameState): number {
  return memoryFrom(upgradeLevel(state, 'ram')) + metaLevel(state, 'PARALLELISM');
}

export function memoryUsed(state: GameState): number {
  let used = 0;
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (slot?.unlocked && slot.background && slot.resident) used += sim.memory;
  }
  return used;
}

/** Knowledge: refactors this run plus INTUITION. Each point multiplies output. */
export function knowledge(state: GameState, slot: UniverseSlot): number {
  return slot.refactors + metaLevel(state, 'INTUITION');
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

export function sharedUnlocked(state: GameState, id: string): boolean {
  const def = SHARED_CONSTANTS.find((s) => s.id === id);
  return !!def && writtenCount(state) >= def.unlockAt;
}

export function profilerInstalled(state: GameState): boolean {
  return upgradeLevel(state, 'profiler') > 0;
}

export function pipesEnabled(state: GameState): boolean {
  return upgradeLevel(state, 'shell') > 0;
}

/**
 * What a new build would be from `values` (only unlocked constants change),
 * the changes in god.conf's words, and what the respec costs (D-027).
 */
export function respecPlan(state: GameState, values: Readonly<Record<string, number>>): { next: Record<string, number>; changes: string[]; steps: number; cost: Decimal } {
  const changes: string[] = [];
  const next = { ...state.shared };
  let steps = 0;
  for (const def of SHARED_CONSTANTS) {
    const raw = values[def.id];
    if (raw === undefined || !Number.isFinite(raw) || !sharedUnlocked(state, def.id)) continue;
    const value = clampShared(def, raw);
    const was = next[def.id] ?? def.default;
    if (value !== was) {
      steps += Math.round(Math.abs(value - was) / def.step);
      next[def.id] = value;
      changes.push(`${def.name}=${value}`);
    }
  }
  const perStep = Decimal.max(new Decimal(RESPEC_MIN_PER_STEP), cyclesPerSec(state).mul(RESPEC_SECONDS_PER_STEP));
  return { next, changes, steps, cost: perStep.mul(steps).ceil() };
}

/** The shared constants a universe reads, with what each does there (D-025). */
export function sharedEffectsOf(sim: UniverseSim): Readonly<Record<string, SharedEffect>> {
  return sim.sharedEffects ?? {};
}

/**
 * Universes the build (default: the current one) pushes past their stable
 * range, with how far, for god.conf and the profiler. What breaks is up to
 * each universe's own rules.
 */
export function pastStableEdge(state: GameState, shared: Record<string, number> = state.shared): { universe: string; constant: string; by: number }[] {
  const out: { universe: string; constant: string; by: number }[] = [];
  for (const sim of UNIVERSES) {
    if (!state.universes[sim.id]?.unlocked) continue;
    for (const [id, effect] of Object.entries(sharedEffectsOf(sim))) {
      const by = pastEdge(effect, shared[id] ?? 0);
      if (by > 0) out.push({ universe: sim.id, constant: id, by });
    }
  }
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

/** The universe the player is looking at: open, and the window has focus. */
export function focusedId(state: GameState): string | null {
  return state.paused ? null : state.focus;
}

/** A universe runs when it is open and watched, or in the background once earned and in memory. */
export function isRunning(state: GameState, slot: UniverseSlot): boolean {
  return slot.unlocked && (focusedId(state) === slot.id || (slot.background && slot.resident));
}

/** Fast games (fine steps, or a focus hook) pause when the window loses focus. */
export function pausesOnBlur(sim: Pick<UniverseSim, 'realtime' | 'onFocusChange'>): boolean {
  return !!(sim.realtime || sim.onFocusChange);
}

/** Real seconds per step right now: the open universe's own (finer for a realtime one, while watched), or 0.1 s. */
export function stepSize(state: GameState): number {
  const id = focusedId(state);
  const sim = id ? universeById(id) : undefined;
  return sim ? stepSizeFor(sim) : TICK;
}

export function pipeFrom(state: GameState, id: string) {
  return state.pipes.find((p) => p.from === id);
}

export function pipeInto(state: GameState, id: string) {
  return state.pipes.find((p) => p.to === id);
}

export function contextFor(state: GameState, slot: UniverseSlot): UniverseContext {
  const pipe = pipeInto(state, slot.id);
  let stdin: UniverseContext['stdin'] = null;
  if (pipe) {
    const src = state.universes[pipe.from];
    stdin = { from: pipe.from, perSec: src ? outputRate(state, src, 1).toNumber() : 0 };
  }
  return baseContext(state, slot, stdin);
}

function baseContext(state: GameState, slot: UniverseSlot, stdin: UniverseContext['stdin'], sinceStep = 0): UniverseContext {
  return {
    constants: constantValues(state, slot.id),
    shared: state.shared,
    focused: focusedId(state) === slot.id,
    version: slot.version,
    proficiencies: state.proficiencies,
    stdin,
    sinceStep,
    rng: slot.rng,
    log: (text, kind = 'universe') => log(state, text, kind),
  };
}

/** Multiplier a universe gets from the stdin piped into it (1 if none). */
export function pipeBuff(state: GameState, slot: UniverseSlot, depth = 0): number {
  const pipe = pipeInto(state, slot.id);
  if (!pipe || depth >= 8 || state.recompile > 0) return 1;
  const src = state.universes[pipe.from];
  const srcSim = universeById(pipe.from);
  if (!src || !srcSim || !isRunning(state, src)) return 1;
  const cycles = outputRate(state, src, depth + 1).toNumber() * cyclesPerOutput(state, srcSim);
  return 1 + PIPE_K * Math.log10(1 + Math.max(0, cycles));
}

/**
 * Output multiplier for a universe from everything outside it: knowledge,
 * stdin piped in and corruption. Not the build: shared constants act through
 * each universe's own rules (D-025). `depth` guards against loops in a
 * hostile save (valid pipes never loop).
 */
export function outputMult(state: GameState, slot: UniverseSlot, depth = 0): number {
  const sim = universeById(slot.id);
  if (!sim) return 0;
  let m = KNOWLEDGE_MULT ** knowledge(state, slot);
  if (slot.corrupted > 0) m *= CORRUPTION_MULT;
  return m * pipeBuff(state, slot, depth);
}

/** A universe's output per second, after every multiplier, while running. */
export function outputRate(state: GameState, slot: UniverseSlot, depth = 0): Decimal {
  const sim = universeById(slot.id);
  if (!sim || !isRunning(state, slot)) return new Decimal(0);
  const raw = sim.status(slot.state, baseContext(state, slot, null)).outputPerSec;
  return raw.mul(outputMult(state, slot, depth));
}

/**
 * What a universe makes unattended under a build of shared constants, from
 * its own status, before anything from outside it (knowledge, stdin and
 * corruption multiply every build alike, so they drop out of a comparison).
 * Changes nothing: the game is asked as if it were idling, not focused.
 */
export function idleRateUnder(state: GameState, id: string, shared: Readonly<Record<string, number>>): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return 0;
  const ctx: UniverseContext = { ...baseContext(state, slot, null), shared: { ...shared }, focused: false, log: () => {} };
  const r = sim.status(slot.state, ctx).outputPerSec.toNumber();
  return Number.isFinite(r) && r > 0 ? r : 0;
}

/**
 * How a build changes a universe's unattended output against God's original
 * physics (D-032 §4): 1.4 makes 40% more, 0.6 makes 40% less. Null when it
 * makes nothing either way; Infinity when only the build makes it run.
 */
export function buildFit(state: GameState, id: string, build: Readonly<Record<string, number>>): number | null {
  const base = idleRateUnder(state, id, defaultShared());
  const under = idleRateUnder(state, id, build);
  if (base <= 0) return under > 0 ? Infinity : null;
  return under / base;
}

function compile(state: GameState, sim: UniverseSim, output: Decimal): void {
  if (output.lte(0)) return;
  const cycles = output.mul(cyclesPerOutput(state, sim));
  state.computer.compute = state.computer.compute.add(cycles);
  state.computer.totalCompute = state.computer.totalCompute.add(cycles);
}

// ---------------------------------------------------------------- complexity

/** A universe's complexity in its own unit, within its version's cap. */
export function rawComplexity(state: GameState, id: string): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot || !slot.unlocked) return 0;
  const c = sim.complexity(slot.state, baseContext(state, slot, null));
  const cap = sim.versions[Math.min(sim.versions.length, slot.version) - 1]?.cap ?? 0;
  return Number.isFinite(c) && c > 0 ? Math.min(c, cap) : 0;
}

/** How much of God's complexity one unit of a universe's own complexity is worth. */
export function complexityScale(sim: UniverseSim): number {
  const tier = Math.max(0, Math.min(COMPLEXITY_POINTS.length - 1, Math.floor(sim.tier) || 0));
  const finalCap = sim.versions[sim.versions.length - 1]?.cap ?? 0;
  return finalCap > 0 ? COMPLEXITY_POINTS[tier]! / finalCap : 0;
}

/** A universe's complexity now, scaled to God's (D-022). */
export function universeComplexity(state: GameState, id: string): number {
  const sim = universeById(id);
  return sim ? rawComplexity(state, id) * complexityScale(sim) : 0;
}

/** God's complexity: the best each universe has reached since the last Reflection. */
export function godComplexity(state: GameState): number {
  let total = 0;
  for (const slot of Object.values(state.universes)) total += slot.peak;
  return total;
}

function updatePeaks(state: GameState): void {
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot?.unlocked) continue;
    const c = universeComplexity(state, sim.id);
    if (c > slot.peak) slot.peak = c;
  }
  const god = godComplexity(state);
  if (god > state.meta.bestComplexity) state.meta.bestComplexity = god;
}

// ---------------------------------------------------------------- time

/** Seconds until something changes rates by itself (a recompile or corruption ends). */
function timeToNextEvent(state: GameState): number {
  let t = Infinity;
  if (state.recompile > 0) t = state.recompile;
  for (const slot of Object.values(state.universes)) if (slot.corrupted > 0) t = Math.min(t, slot.corrupted);
  return t;
}

/** Advance exactly `dt` seconds as one step. */
export function step(state: GameState, dt: number): void {
  if (!(dt > 0)) return;
  const cpu = new Decimal(cyclesPerSecFromCpu(state) * dt);
  state.computer.compute = state.computer.compute.add(cpu);
  state.computer.totalCompute = state.computer.totalCompute.add(cpu);

  let runDt = dt;
  if (state.recompile > 0) {
    const paused = Math.min(dt, state.recompile);
    runDt = dt - paused;
    state.recompile = state.recompile - dt <= 1e-9 ? 0 : state.recompile - dt;
    if (state.recompile === 0) log(state, 'Recompiled. Every universe now runs on the new build.', 'system');
  }

  if (runDt > 1e-12) {
    // Rates are read at the start of the step, before anything changes.
    const plan = UNIVERSES.flatMap((sim) => {
      const slot = state.universes[sim.id];
      if (!slot || !isRunning(state, slot)) return [];
      const health = sim.status(slot.state, baseContext(state, slot, null)).health;
      return [{ sim, slot, mult: outputMult(state, slot), ctx: contextFor(state, slot), health }];
    });
    for (const { sim, slot, mult, ctx } of plan) {
      const output = simulateUniverse(sim, slot, runDt, ctx).mul(mult);
      if (output.gt(0)) slot.totalOutput = slot.totalOutput.add(output);
      if (!pipeFrom(state, sim.id)) compile(state, sim, output);
    }
    // Interference: a crash leaks corruption into whatever it was piped into.
    for (const { sim, slot, health } of plan) {
      const pipe = pipeFrom(state, sim.id);
      if (!pipe || health === 'crashed') continue;
      if (sim.status(slot.state, baseContext(state, slot, null)).health !== 'crashed') continue;
      const target = state.universes[pipe.to];
      const targetSim = universeById(pipe.to);
      if (!target || !targetSim) continue;
      target.corrupted = CORRUPTION_SECONDS;
      log(state, `${sim.file} crashed while piped into ${targetSim.file}. Garbage leaked through: ${targetSim.name} runs at half output for ${CORRUPTION_SECONDS} s.`, 'bug');
    }
  }
  for (const slot of Object.values(state.universes)) {
    if (slot.corrupted > 0) slot.corrupted = slot.corrupted - dt <= 1e-9 ? 0 : slot.corrupted - dt;
  }
  updatePeaks(state);
  state.time += dt;
}

/**
 * Advance `seconds`, in steps no larger than `maxStep`. Steps also end exactly
 * when a recompile or corruption ends, so big steps match small ones.
 */
export function advance(state: GameState, seconds: number, maxStep = TICK): void {
  if (!(seconds > 0)) return;
  let left = seconds;
  while (left > 1e-12) {
    const dt = Math.min(maxStep, left, Math.max(1e-6, timeToNextEvent(state)));
    step(state, dt);
    left -= dt;
  }
}

/** Cycles per second at current rates, not counting manual play. */
export function cyclesPerSec(state: GameState): Decimal {
  let total = new Decimal(cyclesPerSecFromCpu(state));
  if (state.recompile > 0) return total;
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot || !isRunning(state, slot) || pipeFrom(state, sim.id)) continue;
    total = total.add(outputRate(state, slot).mul(cyclesPerOutput(state, sim)));
  }
  return total;
}

export function universeStatus(state: GameState, id: string): UniverseStatus | null {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return null;
  return sim.status(slot.state, contextFor(state, slot));
}

// ---------------------------------------------------------------- what's possible

export interface WriteCheck {
  ok: boolean;
  cycles: Decimal;
  complexity: number;
  /** What's missing, in words, if anything. */
  missing: string | null;
}

export function writeCheck(state: GameState, id: string): WriteCheck {
  const sim = universeById(id);
  const cycles = new Decimal(sim?.unlock.cycles ?? Infinity);
  const complexity = sim?.unlock.complexity ?? Infinity;
  let missing: string | null = null;
  if (!sim) missing = 'unknown universe';
  else if (state.universes[id]?.unlocked) missing = 'already written';
  else if (godComplexity(state) < complexity) missing = `needs complexity ${complexity}`;
  else if (state.computer.compute.lt(cycles)) missing = 'not enough cycles';
  return { ok: missing === null, cycles, complexity, missing };
}

/** Complexity a universe must reach before God can refactor it again. */
export function refactorThreshold(state: GameState, id: string): number {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot) return Infinity;
  const latest = sim.versions.length;
  const v = sim.versions[Math.min(slot.version, latest) - 1]!;
  const patches = Math.max(0, slot.refactors - (latest - 1));
  const patchFactor = slot.version >= latest ? 1.25 ** patches : 1;
  return Math.ceil(v.refactorAt * patchFactor * refactorMult(metaLevel(state, 'HABIT')));
}

export function canRefactor(state: GameState, id: string): boolean {
  const slot = state.universes[id];
  return !!slot?.unlocked && rawComplexity(state, id) >= refactorThreshold(state, id);
}

export function canReflect(state: GameState): boolean {
  return godComplexity(state) >= REFLECT_AT;
}

/** Why piping `from` into `to` isn't allowed, or null if it is. */
export function pipeProblem(state: GameState, from: string, to: string): string | null {
  if (!pipesEnabled(state)) return 'install /bin/sh first';
  if (from === to) return 'a universe can’t be piped into itself';
  if (!state.universes[from]?.unlocked || !state.universes[to]?.unlocked) return 'both universes must be written';
  const into = pipeInto(state, to);
  if (into && into.from !== from) return `${universeById(to)?.name ?? to} already has a stdin`;
  // No loops: following stdout from `to` must never reach `from`.
  let cur: string | undefined = to;
  for (let i = 0; cur && i < 16; i++) {
    if (cur === from) return 'that would make a loop';
    cur = pipeFrom(state, cur)?.to;
  }
  return null;
}

// ---------------------------------------------------------------- actions

export type Action =
  | { type: 'write'; universe: string }
  | { type: 'focus'; universe: string | null }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyConstant'; universe: string; constant: string }
  | { type: 'setConstant'; universe: string; constant: string; setting: number }
  | { type: 'buyBackground'; universe: string }
  | { type: 'setResident'; universe: string; on: boolean }
  | { type: 'setBuild'; values: Record<string, number> }
  | { type: 'savePreset'; slot: number }
  | { type: 'loadPreset'; slot: number }
  | { type: 'pipe'; from: string; to: string }
  | { type: 'unpipe'; from: string }
  | { type: 'refactor'; universe: string }
  | { type: 'reflect' }
  | { type: 'buyMeta'; id: string }
  | { type: 'pause'; on: boolean }
  /** `at`: real seconds since the computer's last step when the input happened (the shell stamps it). */
  | { type: 'universe'; universe: string; action: unknown; at?: number };

function spend(state: GameState, cost: Decimal): boolean {
  if (state.computer.compute.lt(cost)) return false;
  state.computer.compute = clampNonNegative(state.computer.compute.sub(cost));
  return true;
}

/** Open a universe (or none), telling the universes whose focus changed. */
function setFocus(state: GameState, id: string | null): void {
  const before = focusedId(state);
  state.focus = id;
  notifyFocus(state, before);
}

/** The window gained or lost focus (or the player went away and came back). */
export function setPaused(state: GameState, paused: boolean): void {
  const before = focusedId(state);
  state.paused = paused;
  notifyFocus(state, before);
}

function notifyFocus(state: GameState, before: string | null): void {
  const after = focusedId(state);
  if (before === after) return;
  for (const [id, on] of [[before, false], [after, true]] as const) {
    if (!id) continue;
    const sim = universeById(id);
    const slot = state.universes[id];
    if (!sim?.onFocusChange || !slot?.unlocked) continue;
    sim.onFocusChange(slot.state, on, contextFor(state, slot));
  }
}

function bin(sim: UniverseSim): string {
  return sim.file.replace(/\.\w+$/, '');
}

export function dispatch(state: GameState, action: Action): ActResult {
  const result = apply(state, action);
  if (result.ok) updatePeaks(state);
  return result;
}

function apply(state: GameState, action: Action): ActResult {
  switch (action.type) {
    case 'write': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      const check = writeCheck(state, sim.id);
      if (!check.ok) return { ok: false, reason: check.missing ?? 'cannot write' };
      spend(state, check.cycles);
      slot.unlocked = true;
      setFocus(state, sim.id);
      commit(state, `add ${sim.file}: ${sim.tagline.toLowerCase()}`);
      for (const def of SHARED_CONSTANTS) {
        if (writtenCount(state) === def.unlockAt) log(state, `/etc/god.conf: ${def.name} is now yours to set. Every universe reads it.`, 'system');
      }
      return { ok: true };
    }
    case 'focus': {
      if (action.universe === null) {
        setFocus(state, null);
        return { ok: true };
      }
      const slot = state.universes[action.universe];
      if (!slot || !slot.unlocked) return { ok: false, reason: 'not written yet' };
      setFocus(state, slot.id);
      return { ok: true };
    }
    case 'pause': {
      if (state.paused === action.on) return { ok: false, reason: 'unchanged' };
      setPaused(state, action.on);
      return { ok: true };
    }
    case 'buyUpgrade': {
      const def = COMPUTER_UPGRADES.find((u) => u.id === action.id);
      if (!def) return { ok: false, reason: 'unknown upgrade' };
      if (!visibleUpgrades(state).includes(def)) return { ok: false, reason: 'not available yet' };
      const level = upgradeLevel(state, def.id);
      if (level >= def.maxLevel) return { ok: false, reason: 'max level' };
      if (!spend(state, def.cost(level))) return { ok: false, reason: 'not enough cycles' };
      state.computer.upgrades[def.id] = level + 1;
      commit(state, `${def.name.toLowerCase()}${def.maxLevel > 1 ? `: level ${level + 1}` : ''}`);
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
      if (!spend(state, new Decimal(sim.backgroundCost))) return { ok: false, reason: 'not enough cycles' };
      slot.background = true;
      slot.resident = memoryUsed(state) + sim.memory <= memoryTotal(state);
      commit(state, `nohup ./${bin(sim)} &  (${sim.name} can run in the background)`);
      if (!slot.resident) log(state, `Out of memory: free some, or install RAM, and ${sim.name} can run in the background.`, 'system');
      return { ok: true };
    }
    case 'setResident': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (!slot.unlocked || !slot.background) return { ok: false, reason: 'not a background program' };
      if (slot.resident === action.on) return { ok: false, reason: 'unchanged' };
      if (action.on && memoryUsed(state) + sim.memory > memoryTotal(state)) return { ok: false, reason: 'out of memory' };
      slot.resident = action.on;
      log(state, action.on ? `$ ./${bin(sim)} &` : `$ kill %${bin(sim)}  (${sim.name} stops when it isn't open)`, 'system');
      return { ok: true };
    }
    case 'setBuild': {
      const { next, changes, cost } = respecPlan(state, action.values);
      if (changes.length === 0) return { ok: false, reason: 'unchanged' };
      if (state.computer.compute.lt(cost)) return { ok: false, reason: 'not enough cycles' };
      state.computer.compute = state.computer.compute.sub(cost);
      state.shared = next;
      state.recompile = RECOMPILE_SECONDS;
      commit(state, `recompile /etc/god.conf: ${changes.join(', ')}  (${format(cost)} cycles)`);
      return { ok: true };
    }
    case 'savePreset': {
      const i = Math.floor(action.slot);
      if (!(i >= 0 && i < PRESET_SLOTS)) return { ok: false, reason: 'no such preset' };
      state.presets[i] = { ...state.shared };
      log(state, `Saved the build as preset ${i + 1}.`, 'system');
      return { ok: true };
    }
    case 'loadPreset': {
      const preset = state.presets[Math.floor(action.slot)];
      if (!preset) return { ok: false, reason: 'empty preset' };
      return apply(state, { type: 'setBuild', values: preset });
    }
    case 'pipe': {
      const problem = pipeProblem(state, action.from, action.to);
      if (problem) return { ok: false, reason: problem };
      if (pipeFrom(state, action.from)?.to === action.to) return { ok: false, reason: 'unchanged' };
      state.pipes = state.pipes.filter((p) => p.from !== action.from);
      state.pipes.push({ from: action.from, to: action.to });
      const a = universeById(action.from)!;
      const b = universeById(action.to)!;
      commit(state, `./${bin(a)} | ./${bin(b)}  (${a.name}'s stdout feeds ${b.name})`);
      return { ok: true };
    }
    case 'unpipe': {
      if (!pipeFrom(state, action.from)) return { ok: false, reason: 'not piped' };
      state.pipes = state.pipes.filter((p) => p.from !== action.from);
      log(state, `Unpiped ${universeById(action.from)?.file ?? action.from}; its stdout compiles into cycles again.`, 'system');
      return { ok: true };
    }
    case 'refactor': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      if (!canRefactor(state, sim.id)) return { ok: false, reason: `needs complexity ${refactorThreshold(state, sim.id)}` };
      const latest = sim.versions.length;
      const from = slot.version;
      const to = Math.min(latest, from + 1);
      slot.refactors += 1;
      slot.version = to;
      slot.state = sim.create(deriveSeed(state.seed, `${sim.id}:${state.counters.reflections}:${slot.refactors}`), to);
      for (const c of sim.constants) slot.constants[c.id] = { level: 0, setting: 0 };
      state.counters.refactors[sim.id] = (state.counters.refactors[sim.id] ?? 0) + 1;
      if (to > from) {
        const v = sim.versions[to - 1]!;
        commit(state, `refactor ${sim.file}: v${from} → v${to} "${v.name}"`);
        log(state, `${sim.name} v${to}: ${v.summary}`, 'universe');
      } else {
        commit(state, `refactor ${sim.file}: patch ${latest}.${slot.refactors - (latest - 1)} (start over, knowing more)`);
      }
      return { ok: true };
    }
    case 'reflect': {
      if (!canReflect(state)) return { ok: false, reason: `needs complexity ${REFLECT_AT}` };
      reflect(state);
      return { ok: true };
    }
    case 'buyMeta': {
      const def = META_CONSTANTS.find((m) => m.id === action.id);
      if (!def) return { ok: false, reason: 'unknown meta-constant' };
      const level = metaLevel(state, def.id);
      if (level >= def.maxLevel) return { ok: false, reason: 'max level' };
      const cost = def.cost(level);
      if (state.meta.insight < cost) return { ok: false, reason: 'not enough insight' };
      state.meta.insight -= cost;
      state.meta.levels[def.id] = level + 1;
      if (def.id === 'FORESIGHT') state.computer.upgrades.profiler = Math.max(1, upgradeLevel(state, 'profiler'));
      log(state, `~/.god/self: ${def.name} → ${level + 1}`, 'system');
      return { ok: true };
    }
    case 'universe': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      const parsed = sim.parseAction(action.action);
      if (parsed === null) return { ok: false, reason: 'bad action' };
      const focused = focusedId(state) === slot.id;
      const ctx = { ...contextFor(state, slot), sinceStep: sinceStepFor(sim, slot, focused, action.at ?? 0) };
      const mult = outputMult(state, slot);
      const result = sim.act(slot.state, parsed, ctx);
      if (result.output && result.output.gt(0)) {
        // Manual play always pays God directly, even when stdout is piped.
        const output = result.output.mul(mult);
        slot.totalOutput = slot.totalOutput.add(output);
        compile(state, sim, output);
        return { ...result, output };
      }
      return result;
    }
  }
}

/** Reflection: reset the run and pay insight for the complexity reached. */
function reflect(state: GameState): void {
  const complexity = godComplexity(state);
  const gained = insightFor(complexity);
  state.meta.insight += gained;
  state.meta.insightTotal += gained;
  state.meta.bestComplexity = Math.max(state.meta.bestComplexity, complexity);
  state.counters.reflections += 1;
  const n = state.counters.reflections;
  for (const sim of UNIVERSES) state.universes[sim.id] = freshSlot(sim, state.seed, `${sim.id}#${n}`);
  state.computer = { compute: new Decimal(0), totalCompute: new Decimal(0), upgrades: freshUpgrades() };
  if (metaLevel(state, 'FORESIGHT') > 0) state.computer.upgrades.profiler = 1;
  state.shared = defaultShared();
  state.recompile = 0;
  state.pipes = [];
  state.focus = null;
  log(state, `Reflection ${n}: God looked at everything he had made (complexity ${Math.floor(complexity)}) and began again. +${gained} insight.`, 'system');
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
    case 'setResident':
      return str(a.universe) && typeof a.on === 'boolean' ? { type: 'setResident', universe: a.universe, on: a.on } : null;
    case 'setBuild': {
      if (typeof a.values !== 'object' || a.values === null || Array.isArray(a.values)) return null;
      const values: Record<string, number> = {};
      for (const [k, v] of Object.entries(a.values as Record<string, unknown>)) if (str(k) && num(v)) values[k] = v;
      return { type: 'setBuild', values };
    }
    case 'savePreset':
    case 'loadPreset':
      return num(a.slot) ? { type: a.type, slot: a.slot } : null;
    case 'pipe':
      return str(a.from) && str(a.to) ? { type: 'pipe', from: a.from, to: a.to } : null;
    case 'unpipe':
      return str(a.from) ? { type: 'unpipe', from: a.from } : null;
    case 'refactor':
      return str(a.universe) ? { type: 'refactor', universe: a.universe } : null;
    case 'reflect':
      return { type: 'reflect' };
    case 'buyMeta':
      return str(a.id) ? { type: 'buyMeta', id: a.id } : null;
    case 'pause':
      return typeof a.on === 'boolean' ? { type: 'pause', on: a.on } : null;
    case 'universe':
      if (!str(a.universe)) return null;
      return num(a.at) ? { type: 'universe', universe: a.universe, action: a.action, at: a.at } : { type: 'universe', universe: a.universe, action: a.action };
    default:
      return null;
  }
}

export type { UniverseSim };
