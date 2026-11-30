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
import { COMPUTER_UPGRADES, OFFLINE_CAP_SECONDS, faderId, isInstall, RECOMPILE_SECONDS, RESPEC_MIN_PER_STEP, RESPEC_SECONDS_PER_STEP, compileMult, cpuRate, type ComputerUpgradeDef } from './computer.ts';
import { PARTS, awayHours, backgroundMult, busMult, clockMult, coolingMult, memoryFrom, partById, pipeSlots, toolchainMult, type PartDef } from './parts.ts';
import { clampShared, isStable, pastEdge, type LocalConstantDef, type SharedEffect } from './constants.ts';
import { KNOWLEDGE_MULT, META_CONSTANTS, REFLECT_AT, insightFor, refactorMult, thinkingMult } from './meta.ts';
import { REMEMBERED, WRITE_MATERIAL, exposeAfter, exposeAt, exposeBaseCost, knownConstant, knownInstall } from './progression.ts';
import { UNIVERSES, universeById } from './registry.ts';
import { createRng, deriveSeed, nextFloat, nextU32 } from './rng.ts';
import { LOG_CAP, PRESET_SLOTS, type GameState, type Pipe, type Route, type UniverseSlot } from './state.ts';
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
/**
 * Strength of a pipe (D-032 §3): it tunes its port by
 * floor(GRANT_K · Bus · log10(1 + cycles/s piped in)) levels.
 */
export const GRANT_K = 0.5;

function freshSlot(sim: UniverseSim, seed: number, label: string): UniverseSlot {
  const uSeed = deriveSeed(seed, label);
  const constants: UniverseSlot['constants'] = {};
  for (const c of sim.constants) constants[c.id] = { level: 0, setting: 0 };
  return {
    id: sim.id,
    unlocked: false,
    version: 1,
    constants,
    exposed: 1,
    ran: 0,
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
    bins: [],
    materials: {},
    parts: {},
    proficiencies: [],
    focus: null,
    paused: false,
    rng: createRng(deriveSeed(seed, 'computer')),
    log: [{ t: 0, kind: 'system', text: 'God’s Computer booted. Nothing is running yet.' }],
    commits: 0,
    counters: { refactors: {}, reflections: 0 },
    meta: { insight: 0, insightTotal: 0, levels: {}, bestComplexity: 0, known: [] },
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

/** Does a written universe read this shared constant? */
export function sharedRead(state: GameState, id: string): boolean {
  return UNIVERSES.some((sim) => state.universes[sim.id]?.unlocked && sharedEffectsOf(sim)[id] !== undefined);
}

/** Computer upgrades and installs the player can see now: each shows once the step before it is done (D-033). */
export function visibleUpgrades(state: GameState): readonly ComputerUpgradeDef[] {
  const view = { written: writtenCount(state), level: (id: string) => upgradeLevel(state, id), reads: (id: string) => sharedRead(state, id) };
  return COMPUTER_UPGRADES.filter((u) => upgradeLevel(state, u.id) > 0 || (u.visible?.(view) ?? true));
}

/** What an upgrade's next level costs: an install God bought in an earlier run comes back cheaper. */
export function upgradeCost(state: GameState, def: ComputerUpgradeDef, level: number = upgradeLevel(state, def.id)): Decimal {
  const base = def.cost(level);
  return isInstall(def) && state.meta.known.includes(knownInstall(def.id)) ? base.mul(REMEMBERED).ceil() : base;
}

export function partLevel(state: GameState, id: string): number {
  return state.parts[id] ?? 0;
}

/** Multiplier on every cycle the computer earns: THINKING_SPEED and the Clock. */
export function cycleMult(state: GameState): number {
  return thinkingMult(metaLevel(state, 'THINKING_SPEED')) * clockMult(partLevel(state, 'clock'));
}

export function cyclesPerSecFromCpu(state: GameState): number {
  return cpuRate(upgradeLevel(state, 'cpu')) * cycleMult(state);
}

/** Cycles compiled from one unit of a universe's output. */
export function cyclesPerOutput(state: GameState, sim: UniverseSim): number {
  return sim.cyclesPerOutput * compileMult(upgradeLevel(state, 'compiler')) * cycleMult(state);
}

export function memoryTotal(state: GameState): number {
  return memoryFrom(partLevel(state, 'ram')) + metaLevel(state, 'PARALLELISM');
}

/** What a local constant's next level costs in cycles, after the Toolchain. */
export function constantCost(state: GameState, def: LocalConstantDef, level: number): Decimal {
  return def.cost(level).mul(toolchainMult(partLevel(state, 'toolchain'))).floor();
}

/** How much time away counts (the Scheduler raises it). */
export function offlineCap(state: GameState): number {
  return Math.max(OFFLINE_CAP_SECONDS, awayHours(partLevel(state, 'scheduler')) * 3600);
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

/**
 * The level a local constant runs at: its setting, plus whatever a pipe into
 * this universe tunes it by (D-032 §3), up to its maximum.
 */
export function effectiveLevel(state: GameState, universeId: string, def: LocalConstantDef): number {
  const setting = state.universes[universeId]?.constants[def.id]?.setting ?? 0;
  const pipe = pipeInto(state, universeId);
  const grant = pipe && pipe.port === def.id ? pipe.grant : 0;
  return Math.min(def.maxLevel, setting + grant);
}

/** Resolved local-constant values for a universe, from each constant's setting and any pipe tuning it. */
export function constantValues(state: GameState, universeId: string): Record<string, number> {
  const sim = universeById(universeId);
  const slot = state.universes[universeId];
  const out: Record<string, number> = {};
  if (!sim || !slot) return out;
  for (const c of sim.constants) out[c.id] = c.value(effectiveLevel(state, universeId, c));
  return out;
}

/** Is god.conf written, so the build can be set at all? */
export function godConfWritten(state: GameState): boolean {
  return upgradeLevel(state, 'godconf') > 0;
}

/** Is a shared constant's fader installed in god.conf (D-033)? */
export function sharedUnlocked(state: GameState, id: string): boolean {
  return godConfWritten(state) && upgradeLevel(state, faderId(id)) > 0;
}

export function profilerInstalled(state: GameState): boolean {
  return upgradeLevel(state, 'profiler') > 0;
}

export function pipesEnabled(state: GameState): boolean {
  return upgradeLevel(state, 'shell') > 0;
}

/** How many pipes can run at once: one, and one more per Bus level. */
export function pipeLimit(state: GameState): number {
  return pipeSlots(partLevel(state, 'bus'));
}

/** The patch bay opens with /bin, an install (D-032 §1, D-033). */
export function patchBayOpen(state: GameState): boolean {
  return upgradeLevel(state, 'bin') > 0;
}

/** Parts can be built once the case is open, an install (D-033). */
export function workbenchOpen(state: GameState): boolean {
  return upgradeLevel(state, 'workbench') > 0;
}

/** Where a universe's stdout goes: a pipe, the bin, or the compiler. */
export function routeOf(state: GameState, id: string): Route | 'pipe' {
  if (pipeFrom(state, id)) return 'pipe';
  return state.bins.includes(id) ? 'bin' : 'compiler';
}

/** Material kept in the bin for a universe. */
export function materialOf(state: GameState, id: string): Decimal {
  return state.materials[id] ?? new Decimal(0);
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
  return { next, changes, steps, cost: perStep.mul(steps).mul(coolingMult(partLevel(state, 'cooling'))).ceil() };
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
    stdin = { from: pipe.from, perSec: src ? outputRate(state, src).toNumber() : 0 };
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

/**
 * Output multiplier for a universe from everything outside it: knowledge,
 * corruption, and the Scheduler while it runs unopened. Not the build:
 * shared constants act through each universe's own rules (D-025). Not stdin
 * either: a pipe tunes one of its constants, so it acts through its rules
 * too (D-032 §3).
 */
export function outputMult(state: GameState, slot: UniverseSlot): number {
  const sim = universeById(slot.id);
  if (!sim) return 0;
  let m = KNOWLEDGE_MULT ** knowledge(state, slot);
  if (slot.corrupted > 0) m *= CORRUPTION_MULT;
  if (focusedId(state) !== slot.id) m *= backgroundMult(partLevel(state, 'scheduler'));
  return m;
}

/** A universe's output per second, after every multiplier, while running. */
export function outputRate(state: GameState, slot: UniverseSlot): Decimal {
  const sim = universeById(slot.id);
  if (!sim || !isRunning(state, slot)) return new Decimal(0);
  const raw = sim.status(slot.state, baseContext(state, slot, null)).outputPerSec;
  return raw.mul(outputMult(state, slot));
}

/** A pipe's flow: the cycles its source would have compiled each second. */
export function pipeFlow(state: GameState, pipe: Pick<Pipe, 'from'>): number {
  const src = state.universes[pipe.from];
  const sim = universeById(pipe.from);
  if (!src || !sim) return 0;
  const f = outputRate(state, src).toNumber() * cyclesPerOutput(state, sim);
  return Number.isFinite(f) && f > 0 ? f : 0;
}

/** Levels a flow tunes its port by, before the port's own maximum: floor of {@link grantValue}. */
export function grantValue(state: GameState, flow: number): number {
  return GRANT_K * busMult(partLevel(state, 'bus')) * Math.log10(1 + Math.max(0, flow));
}

/**
 * Bring each pipe's tuning up to date with its flow. A grant rises as soon
 * as the flow reaches the next level, and falls only once it is clearly
 * below (a tenth of a level), so a flow sitting on a boundary doesn't flap.
 * The target hears about the change like any edit to its constants.
 */
function updateGrants(state: GameState): void {
  // A recompile pauses the universes, not the tuning already compiled in.
  if (state.recompile > 0) return;
  for (const pipe of state.pipes) {
    const v = grantValue(state, pipeFlow(state, pipe));
    const up = Math.floor(v);
    const next = up > pipe.grant ? up : v < pipe.grant - 0.1 ? Math.floor(v + 0.1) : pipe.grant;
    if (next !== pipe.grant) setGrant(state, pipe, next);
  }
}

function setGrant(state: GameState, pipe: Pipe, grant: number): void {
  const sim = universeById(pipe.to);
  const slot = state.universes[pipe.to];
  const def = sim?.constants.find((c) => c.id === pipe.port);
  const before = def ? effectiveLevel(state, pipe.to, def) : 0;
  pipe.grant = Math.max(0, grant);
  if (!sim || !slot || !def) return;
  const after = effectiveLevel(state, pipe.to, def);
  if (after !== before) sim.onConstantChange?.(slot.state, def.id, def.value(after), contextFor(state, slot));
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

/**
 * What tuning one of a universe's constants by `grant` levels (past its
 * setting, as a pipe would) does to its unattended output: 1.3 makes 30%
 * more. Null when it makes nothing idle either way, or the constant is
 * unknown. Changes nothing.
 */
export function tuneFit(state: GameState, id: string, port: string, grant: number): number | null {
  const sim = universeById(id);
  const slot = state.universes[id];
  const def = sim?.constants.find((c) => c.id === port);
  if (!sim || !slot || !def) return null;
  const setting = slot.constants[def.id]?.setting ?? 0;
  const ctx = { ...baseContext(state, slot, null), focused: false, log: () => {} };
  const rate = (level: number) => {
    const r = sim.status(slot.state, { ...ctx, constants: { ...ctx.constants, [def.id]: def.value(Math.min(def.maxLevel, level)) } }).outputPerSec.toNumber();
    return Number.isFinite(r) && r > 0 ? r : 0;
  };
  const base = rate(setting);
  const tuned = rate(setting + Math.max(0, grant));
  if (base <= 0) return tuned > 0 ? Infinity : null;
  return tuned / base;
}

function compile(state: GameState, sim: UniverseSim, output: Decimal): void {
  if (output.lte(0)) return;
  const cycles = output.mul(cyclesPerOutput(state, sim));
  state.computer.compute = state.computer.compute.add(cycles);
  state.computer.totalCompute = state.computer.totalCompute.add(cycles);
}

/**
 * Send a universe's output down its cable (D-032 §1): into the bin as its
 * material, down a pipe (where it is spent tuning the target, so nothing
 * comes out here), or into the compiler. Output from playing a piped game
 * still compiles, so playing is never wasted.
 */
function deliver(state: GameState, sim: UniverseSim, output: Decimal, played: boolean): void {
  if (output.lte(0)) return;
  const route = routeOf(state, sim.id);
  if (route === 'bin') state.materials[sim.id] = materialOf(state, sim.id).add(output);
  else if (route === 'compiler' || played) compile(state, sim, output);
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

/** Complexity each built part level adds to God's (D-032 §5: the computer is part of what he made). */
export const PART_COMPLEXITY = 8;
/** Complexity each pipe adds, and again for each constant level it tunes: connections are complexity. */
export const PIPE_COMPLEXITY = 15;

/** The universes' part of God's complexity: the best each has reached since the last Reflection. */
export function universesComplexity(state: GameState): number {
  let total = 0;
  for (const slot of Object.values(state.universes)) total += slot.peak;
  return total;
}

/** The computer's own part: its built parts and its pipes, as they stand now. */
export function wiringComplexity(state: GameState): { parts: number; pipes: number } {
  let parts = 0;
  for (const def of PARTS) parts += partLevel(state, def.id) * PART_COMPLEXITY;
  let pipes = 0;
  for (const p of state.pipes) pipes += PIPE_COMPLEXITY * (1 + Math.max(0, p.grant));
  return { parts, pipes };
}

/** God's complexity: what his universes have reached, and what he has wired them into. */
export function godComplexity(state: GameState): number {
  const w = wiringComplexity(state);
  return universesComplexity(state) + w.parts + w.pipes;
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

  updateGrants(state);
  if (runDt > 1e-12) {
    // Rates are read at the start of the step, before anything changes.
    const plan = UNIVERSES.flatMap((sim) => {
      const slot = state.universes[sim.id];
      if (!slot || !isRunning(state, slot)) return [];
      const health = sim.status(slot.state, baseContext(state, slot, null)).health;
      return [{ sim, slot, mult: outputMult(state, slot), ctx: contextFor(state, slot), health }];
    });
    for (const { sim, slot, mult, ctx } of plan) {
      slot.ran += runDt;
      const output = simulateUniverse(sim, slot, runDt, ctx).mul(mult);
      if (output.gt(0)) slot.totalOutput = slot.totalOutput.add(output);
      deliver(state, sim, output, false);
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
    if (!slot || !isRunning(state, slot) || routeOf(state, sim.id) !== 'compiler') continue;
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
  /** Material it takes from an older universe's bin, if any (D-033). */
  material: { from: string; amount: Decimal; have: Decimal } | null;
  /** What's missing, in words, if anything. */
  missing: string | null;
}

export function writeCheck(state: GameState, id: string): WriteCheck {
  const sim = universeById(id);
  const cycles = new Decimal(sim?.unlock.cycles ?? Infinity);
  const complexity = sim?.unlock.complexity ?? Infinity;
  const need = WRITE_MATERIAL[id];
  const material = need ? { from: need.from, amount: new Decimal(need.amount), have: materialOf(state, need.from) } : null;
  const fromSim = need ? universeById(need.from) : undefined;
  let missing: string | null = null;
  if (!sim) missing = 'unknown universe';
  else if (state.universes[id]?.unlocked) missing = 'already written';
  else if (godComplexity(state) < complexity) missing = `needs complexity ${complexity}`;
  else if (material && !state.universes[material.from]?.unlocked) missing = `needs ${fromSim?.name ?? material.from} written first`;
  else if (material && material.have.lt(material.amount)) missing = `needs ${format(material.amount)} ${fromSim?.outputUnit ?? ''} from ${fromSim?.name ?? material.from}'s bin`.replace('  ', ' ');
  else if (state.computer.compute.lt(cycles)) missing = 'not enough cycles';
  return { ok: missing === null, cycles, complexity, material, missing };
}

// ---------------------------------------------------------------- constants, exposed as a universe grows (D-033)

/** A universe's local constants God can reach now (the rest are hidden in its source). */
export function exposedConstants(state: GameState, id: string): readonly LocalConstantDef[] {
  const sim = universeById(id);
  const slot = state.universes[id];
  if (!sim || !slot?.unlocked) return [];
  return sim.constants.slice(0, Math.max(1, slot.exposed));
}

export function isExposed(state: GameState, id: string, constant: string): boolean {
  return exposedConstants(state, id).some((c) => c.id === constant);
}

export interface ExposeCheck {
  ok: boolean;
  /** The next hidden constant, or null when all are exposed. */
  def: LocalConstantDef | null;
  /** Has it surfaced: run long enough, or grown enough? */
  surfaced: boolean;
  /** Seconds of running it surfaces after, and seconds run so far. */
  after: number;
  ran: number;
  /** Or the universe's complexity it surfaces at, and its complexity now. */
  at: number;
  have: number;
  cost: Decimal;
  missing: string | null;
}

/** The next constant hidden in a universe's source, and whether it can be exposed now. */
export function exposeCheck(state: GameState, id: string): ExposeCheck {
  const sim = universeById(id);
  const slot = state.universes[id];
  const none: ExposeCheck = { ok: false, def: null, surfaced: false, after: 0, ran: 0, at: 0, have: 0, cost: new Decimal(0), missing: 'nothing to expose' };
  if (!sim || !slot?.unlocked) return { ...none, missing: 'not written yet' };
  const index = Math.max(1, slot.exposed);
  const def = sim.constants[index] ?? null;
  if (!def) return none;
  const at = exposeAt(tierPoints(sim), index, sim.constants.length);
  const after = exposeAfter(sim.tier, index);
  const have = slot.peak;
  const surfaced = slot.ran >= after || have >= at;
  const base = exposeBaseCost(def);
  const cost = state.meta.known.includes(knownConstant(sim.id, def.id)) ? base.mul(REMEMBERED).ceil() : base;
  let missing: string | null = null;
  if (!surfaced) missing = `${sim.name} must run longer, or reach complexity ${at}`;
  else if (state.computer.compute.lt(cost)) missing = 'not enough cycles';
  return { ok: missing === null, def, surfaced, after, ran: slot.ran, at, have, cost, missing };
}

/** God's complexity from a fully grown universe of this one's tier. */
export function tierPoints(sim: UniverseSim): number {
  const tier = Math.max(0, Math.min(COMPLEXITY_POINTS.length - 1, Math.floor(sim.tier) || 0));
  return COMPLEXITY_POINTS[tier]!;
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
  if (!pipeFrom(state, from) && state.pipes.length >= pipeLimit(state)) {
    return state.pipes.length === 1 ? 'the Bus carries one pipe: build it up for more' : `the Bus carries ${state.pipes.length} pipes: build it up for more`;
  }
  return null;
}

/** Take a universe's pipe out, if any; its target's constant drops back to the setting. */
function unpipe(state: GameState, from: string): void {
  const pipe = pipeFrom(state, from);
  if (!pipe) return;
  setGrant(state, pipe, 0);
  state.pipes = state.pipes.filter((p) => p !== pipe);
}

/** How many levels a part can have now: one once its universe is written, up to all of them as it grows (D-032 §2). */
export function partCap(state: GameState, def: PartDef): number {
  const sim = universeById(def.universe);
  const slot = state.universes[def.universe];
  if (!sim || !slot?.unlocked) return 0;
  const share = Math.min(1, slot.peak / tierPoints(sim));
  return Math.min(def.maxLevel, 1 + Math.floor((def.maxLevel - 1) * share + 1e-9));
}

/** What a part's next level costs: cycles, and its universe's material worth as many cycles. */
export function partCost(state: GameState, def: PartDef, level: number): { cycles: Decimal; material: Decimal } {
  return { cycles: def.cost(level), material: def.material(level) };
}

/** The parts the player can see: once the case is open, those whose universe is written. */
export function visibleParts(state: GameState): readonly PartDef[] {
  if (!workbenchOpen(state)) return [];
  return PARTS.filter((p) => state.universes[p.universe]?.unlocked);
}

/** Seconds a recompile takes now (Cooling shortens it). */
export function recompileSeconds(state: GameState): number {
  return RECOMPILE_SECONDS * coolingMult(partLevel(state, 'cooling'));
}

// ---------------------------------------------------------------- actions

export type Action =
  | { type: 'write'; universe: string }
  | { type: 'focus'; universe: string | null }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyConstant'; universe: string; constant: string }
  /** Expose the next constant hidden in a universe's source (D-033). */
  | { type: 'expose'; universe: string }
  | { type: 'setConstant'; universe: string; constant: string; setting: number }
  | { type: 'buyBackground'; universe: string }
  | { type: 'setResident'; universe: string; on: boolean }
  | { type: 'setBuild'; values: Record<string, number> }
  | { type: 'savePreset'; slot: number }
  | { type: 'loadPreset'; slot: number }
  /** `port`: the target's constant to tune; kept from the old pipe into `to`, else its first. */
  | { type: 'pipe'; from: string; to: string; port?: string }
  | { type: 'unpipe'; from: string }
  | { type: 'route'; universe: string; to: Route }
  | { type: 'buyPart'; id: string }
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
      if (check.material) state.materials[check.material.from] = clampNonNegative(materialOf(state, check.material.from).sub(check.material.amount));
      slot.unlocked = true;
      // BLUEPRINTS: the universe's part comes already built to that level.
      const blueprints = metaLevel(state, 'BLUEPRINTS');
      for (const def of PARTS) {
        if (def.universe === sim.id && partLevel(state, def.id) < blueprints) state.parts[def.id] = Math.min(def.maxLevel, blueprints);
      }
      setFocus(state, sim.id);
      commit(state, `add ${sim.file}: ${sim.tagline.toLowerCase()}${check.material ? `  (built from ${format(check.material.amount)} of ${universeById(check.material.from)?.name ?? check.material.from}'s ${universeById(check.material.from)?.outputUnit ?? 'material'})` : ''}`);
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
      if (!spend(state, upgradeCost(state, def, level))) return { ok: false, reason: 'not enough cycles' };
      state.computer.upgrades[def.id] = level + 1;
      commit(state, isInstall(def) ? `${def.name}  (${def.effect(1)})` : `${def.name.toLowerCase()}: level ${level + 1}`);
      return { ok: true };
    }
    case 'buyConstant': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      const def = sim?.constants.find((c) => c.id === action.constant);
      const cslot = slot?.constants[action.constant];
      if (!sim || !slot || !def || !cslot) return { ok: false, reason: 'unknown constant' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      if (!isExposed(state, sim.id, def.id)) return { ok: false, reason: 'still hidden in its source' };
      if (cslot.level >= def.maxLevel) return { ok: false, reason: 'max level' };
      if (!spend(state, constantCost(state, def, cslot.level))) return { ok: false, reason: 'not enough cycles' };
      const before = def.value(effectiveLevel(state, sim.id, def));
      cslot.level += 1;
      cslot.setting = cslot.level;
      const after = def.value(effectiveLevel(state, sim.id, def));
      commit(state, `${sim.file}: ${def.name} ${fmtConst(before)} → ${fmtConst(after)}`);
      sim.onConstantChange?.(slot.state, def.id, after, contextFor(state, slot));
      return { ok: true };
    }
    case 'expose': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      const check = exposeCheck(state, sim.id);
      if (!check.ok || !check.def) return { ok: false, reason: check.missing ?? 'cannot expose' };
      spend(state, check.cost);
      slot.exposed = Math.max(1, slot.exposed) + 1;
      commit(state, `${sim.file}: expose ${check.def.name} in the config  (${check.def.description.replace(/\.$/, '').toLowerCase()})`);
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
      const before = def.value(effectiveLevel(state, sim.id, def));
      cslot.setting = setting;
      const after = def.value(effectiveLevel(state, sim.id, def));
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
      state.recompile = recompileSeconds(state);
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
      const b = universeById(action.to)!;
      const port = action.port ?? pipeInto(state, action.to)?.port ?? b.constants[0]?.id;
      const def = b.constants.find((c) => c.id === port);
      if (!def) return { ok: false, reason: `${b.name} has no constant ${port ?? ''}`.trim() };
      if (!isExposed(state, b.id, def.id)) return { ok: false, reason: `${def.name} is still hidden in ${b.file}` };
      const old = pipeFrom(state, action.from);
      if (old?.to === action.to && old.port === def.id) return { ok: false, reason: 'unchanged' };
      unpipe(state, action.from);
      const pipe: Pipe = { from: action.from, to: action.to, port: def.id, grant: 0 };
      state.pipes.push(pipe);
      state.bins = state.bins.filter((id) => id !== action.from);
      const a = universeById(action.from)!;
      setGrant(state, pipe, Math.floor(grantValue(state, pipeFlow(state, pipe))));
      commit(state, `./${bin(a)} | ./${bin(b)} --tune ${def.name}  (${a.name}'s stdout tunes ${b.name}: ${def.name} +${pipe.grant})`);
      return { ok: true };
    }
    case 'unpipe': {
      if (!pipeFrom(state, action.from)) return { ok: false, reason: 'not piped' };
      unpipe(state, action.from);
      log(state, `Unpiped ${universeById(action.from)?.file ?? action.from}; its stdout compiles into cycles again.`, 'system');
      return { ok: true };
    }
    case 'route': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      if (!slot.unlocked) return { ok: false, reason: 'not written yet' };
      if (!patchBayOpen(state)) return { ok: false, reason: 'install mkdir /bin first' };
      if (routeOf(state, sim.id) === action.to) return { ok: false, reason: 'unchanged' };
      unpipe(state, sim.id);
      state.bins = state.bins.filter((id) => id !== sim.id);
      if (action.to === 'bin') state.bins.push(sim.id);
      log(
        state,
        action.to === 'bin'
          ? `$ ./${bin(sim)} > /bin/${sim.outputUnit}  (${sim.name}'s ${sim.outputUnit} are kept, not compiled)`
          : `$ ./${bin(sim)} | cc  (${sim.name}'s stdout compiles into cycles again)`,
        'system',
      );
      return { ok: true };
    }
    case 'buyPart': {
      const def = partById(action.id);
      if (!def) return { ok: false, reason: 'unknown part' };
      const sim = universeById(def.universe);
      if (!workbenchOpen(state)) return { ok: false, reason: 'open the case first' };
      if (!sim || !state.universes[def.universe]?.unlocked) return { ok: false, reason: `write ${sim?.file ?? def.universe} first` };
      const level = partLevel(state, def.id);
      if (level >= def.maxLevel) return { ok: false, reason: 'max level' };
      if (level >= partCap(state, def)) return { ok: false, reason: `${sim.name} must grow more first` };
      const { cycles, material } = partCost(state, def, level);
      if (state.computer.compute.lt(cycles)) return { ok: false, reason: 'not enough cycles' };
      if (materialOf(state, def.universe).lt(material)) return { ok: false, reason: `not enough ${sim.outputUnit}` };
      spend(state, cycles);
      state.materials[def.universe] = clampNonNegative(materialOf(state, def.universe).sub(material));
      state.parts[def.id] = level + 1;
      commit(state, `install ${def.name.toLowerCase()}: level ${level + 1}, built from ${sim.name}'s ${sim.outputUnit}`);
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
        // Played output follows the cable, except down a pipe: then it pays God directly.
        const output = result.output.mul(mult);
        slot.totalOutput = slot.totalOutput.add(output);
        deliver(state, sim, output, true);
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
  // God remembers what he built: installs and exposed constants come back cheaper (D-033).
  const known = new Set(state.meta.known);
  for (const def of COMPUTER_UPGRADES) if (isInstall(def) && upgradeLevel(state, def.id) > 0) known.add(knownInstall(def.id));
  for (const sim of UNIVERSES) for (const def of exposedConstants(state, sim.id).slice(1)) known.add(knownConstant(sim.id, def.id));
  state.meta.known = [...known].sort();
  for (const sim of UNIVERSES) state.universes[sim.id] = freshSlot(sim, state.seed, `${sim.id}#${n}`);
  state.computer = { compute: new Decimal(0), totalCompute: new Decimal(0), upgrades: freshUpgrades() };
  if (metaLevel(state, 'FORESIGHT') > 0) state.computer.upgrades.profiler = 1;
  state.shared = defaultShared();
  state.recompile = 0;
  state.pipes = [];
  state.bins = [];
  state.materials = {};
  state.parts = {};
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
    case 'expose':
      return str(a.universe) ? { type: 'expose', universe: a.universe } : null;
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
      if (!str(a.from) || !str(a.to)) return null;
      if (a.port === undefined) return { type: 'pipe', from: a.from, to: a.to };
      return str(a.port) ? { type: 'pipe', from: a.from, to: a.to, port: a.port } : null;
    case 'unpipe':
      return str(a.from) ? { type: 'unpipe', from: a.from } : null;
    case 'route':
      return str(a.universe) && (a.to === 'compiler' || a.to === 'bin') ? { type: 'route', universe: a.universe, to: a.to } : null;
    case 'buyPart':
      return str(a.id) ? { type: 'buyPart', id: a.id } : null;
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
