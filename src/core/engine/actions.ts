// Player actions: validate, apply, and the Reflection reset.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal, clampNonNegative, format } from '../bignum.ts';
import { SHARED_CONSTANTS } from '../build.ts';
import { COMPUTER_UPGRADES, RESPEC_MIN_PER_STEP, RESPEC_SECONDS_PER_STEP, isInstall } from '../computer.ts';
import { clampShared, isStable } from '../constants.ts';
import { META_CONSTANTS, insightFor } from '../meta.ts';
import { PARTS, coolingMult, partById } from '../parts.ts';
import { knownConstant, knownInstall } from '../progression.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import { deriveSeed } from '../rng.ts';
import { BACKGROUND_GATE, BIN_GATE, BUILD_GATE, CONSTANT, CYCLES, INSIGHT, MATERIAL, META_BUYS, PART_BUYS, REFLECTION_MILESTONES, REFLECTION_RESET, REFLECT_GATE, REQUIREMENT, TIER_BUYS, UPGRADES, amountOf, holdsFlops, notEnough } from '../economy/defs.ts';
import { evaluate, firstMissing, keepsOf, quote, type Purchasable } from '../economy/kernel.ts';
import { bootCheck, flops, flopsHeldNow, requirement } from './compute.ts';
import { type GameState, PRESET_SLOTS, type Pipe, type Route } from '../state.ts';
import { sinceStepFor } from '../stepping.ts';
import type { ActResult, UniverseSim } from '../universe.ts';
import { godComplexity, updatePeaks } from './complexity.ts';
import { clockCycles, tierById } from './machine.ts';
import { grantValue, pipeFlow, pipeProblem, setGrant, unpipe } from './pipes.ts';
import { exposeCheck, exposedConstants, isExposed, refactorProblem, writeCheck } from './progress.ts';
import { commit, focusedId, log, materialOf, memoryUsed, metaLevel, partLevel, pipeFrom, pipeInto, routeOf, upgradeLevel } from './read.ts';
import { defaultShared, freshSlot, freshUpgrades } from './setup.ts';
import { memoryTotal, recompileSeconds } from './stats.ts';
import { answer, checkTests, setAutomator } from './systems.ts';
import { cyclesPerSec, deliver } from './time.ts';
import { constantValues, contextFor, effectiveLevel, outputMult } from './universes.ts';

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
    if (raw === undefined || !Number.isFinite(raw) || firstMissing(BUILD_GATE.requires, state, { id: def.id }) !== null) continue;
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

export type Action =
  | { type: 'write'; universe: string }
  | { type: 'focus'; universe: string | null }
  | { type: 'buyUpgrade'; id: string }
  | { type: 'buyConstant'; universe: string; constant: string }
  /** Expose the next constant hidden in a universe's source (D-033). */
  | { type: 'expose'; universe: string }
  | { type: 'setConstant'; universe: string; constant: string; setting: number }
  /** Switch a game's background running on or off (D-037): free once memory is installed, as far as memory goes. */
  | { type: 'setBackground'; universe: string; on: boolean }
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
  /** Answer a prayer or bug report waiting on the computer, by its number. */
  | { type: 'answer'; n: number }
  /** Switch an automator the Reflection milestones opened on or off. */
  | { type: 'setAutomator'; id: string; on: boolean }
  /** Press the CLOCK key: tick cycles by hand. */
  | { type: 'clock' }
  /** Buy one more of a generator tier (threads, processes, cores). */
  | { type: 'buyTier'; id: string }
  /** `at`: real seconds since the computer's last step when the input happened (the shell stamps it). */
  | { type: 'universe'; universe: string; action: unknown; at?: number };

function spend(state: GameState, cost: Decimal): boolean {
  if (state.computer.compute.lt(cost)) return false;
  state.computer.compute = clampNonNegative(state.computer.compute.sub(cost));
  return true;
}

/** Pay for a purchasable if it can be bought now (the kernel decides), or say why not. */
function buy<A>(state: GameState, p: Purchasable<A>, a: A): { ok: true; level: number } | { ok: false; reason: string } {
  const q = quote(p, state, a, (c) => amountOf(state, c), notEnough);
  if (!q.ok) return q;
  for (const { currency, amount } of q.paid) pay(state, currency, amount);
  return { ok: true, level: q.level };
}

/** Take an amount of a currency. */
function pay(state: GameState, currency: string, amount: Decimal): void {
  if (currency === CYCLES) spend(state, amount);
  else if (currency === INSIGHT) state.meta.insight -= amount.toNumber();
  else if (currency.startsWith(`${MATERIAL}:`)) {
    const id = currency.slice(MATERIAL.length + 1);
    state.materials[id] = clampNonNegative(materialOf(state, id).sub(amount));
  }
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
  if (result.ok) {
    updatePeaks(state);
    checkTests(state);
  }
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
      if (check.material) state.materials[check.material.from] = clampNonNegative(materialOf(state, check.material.from).sub(check.material.amount));
      slot.unlocked = true;
      // BLUEPRINTS: the universe's part comes already built to that level.
      const blueprints = metaLevel(state, 'BLUEPRINTS');
      for (const def of PARTS) {
        if (def.universe === sim.id && partLevel(state, def.id) < blueprints) state.parts[def.id] = Math.min(def.maxLevel, blueprints);
      }
      // Writing goes straight into it, if there is room for it among what else runs (D-042).
      const boot = bootCheck(state, sim.id);
      if (boot.ok) setFocus(state, sim.id);
      else log(state, `${sim.name} is written, but ${boot.missing}.`, 'system');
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
      if (state.focus !== slot.id) {
        const boot = bootCheck(state, slot.id);
        if (!boot.ok) return { ok: false, reason: boot.missing ?? 'cannot boot' };
      }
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
      const q = buy(state, UPGRADES.get(def.id)!, undefined);
      if (!q.ok) return q;
      const level = q.level;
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
      const q = buy(state, CONSTANT, { sim, slot, def });
      if (!q.ok) return q;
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
      if (setting > cslot.setting && holdsFlops(state, slot)) {
        // Turning a constant up while it runs needs the FLOPS for it (D-042).
        const raised = { ...slot, constants: { ...slot.constants, [def.id]: { ...cslot, setting } } };
        const more = evaluate(REQUIREMENT, state, { sim, slot: raised }) - requirement(state, sim.id);
        const free = flops(state) - flopsHeldNow(state);
        if (free < more - 1e-9) return { ok: false, reason: `needs ${format(more)} more FLOPS free while it runs` };
      }
      const before = def.value(effectiveLevel(state, sim.id, def));
      cslot.setting = setting;
      const after = def.value(effectiveLevel(state, sim.id, def));
      const note = isStable(def, after) ? '' : ' (past the stable range)';
      commit(state, `${sim.file}: set ${def.name} ${fmtConst(before)} → ${fmtConst(after)}${note}`);
      sim.onConstantChange?.(slot.state, def.id, after, contextFor(state, slot));
      return { ok: true };
    }
    case 'setBackground': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      const why = firstMissing(BACKGROUND_GATE.requires, state, { sim, slot });
      if (why !== null) return { ok: false, reason: why };
      const on = slot.background && slot.resident;
      if (on === action.on) return { ok: false, reason: 'unchanged' };
      if (action.on && memoryUsed(state) + sim.memory > memoryTotal(state)) return { ok: false, reason: 'out of memory' };
      // A game that isn't open starts running when it goes to the background: it needs its FLOPS free (D-042).
      if (action.on && state.focus !== slot.id) {
        const need = requirement(state, sim.id);
        const free = flops(state) - flopsHeldNow(state);
        if (free < need - 1e-9) return { ok: false, reason: `needs ${format(need)} FLOPS free to run in the background (${format(Math.max(0, free))} free)` };
      }
      slot.background = action.on;
      slot.resident = action.on;
      log(state, action.on ? `$ nohup ./${bin(sim)} &  (${sim.name} keeps running when it isn’t open)` : `$ kill %${bin(sim)}  (${sim.name} stops when it isn’t open)`, 'system');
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
      const closed = firstMissing(BIN_GATE.requires, state, undefined);
      if (closed) return { ok: false, reason: closed };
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
      const sim = universeById(def.universe)!;
      const q = buy(state, PART_BUYS.get(def.id)!, undefined);
      if (!q.ok) return q;
      const level = q.level;
      state.parts[def.id] = level + 1;
      commit(state, `install ${def.name.toLowerCase()}: level ${level + 1}, built from ${sim.name}'s ${sim.outputUnit}`);
      return { ok: true };
    }
    case 'refactor': {
      const sim = universeById(action.universe);
      const slot = state.universes[action.universe];
      if (!sim || !slot) return { ok: false, reason: 'unknown universe' };
      const problem = refactorProblem(state, sim.id);
      if (problem) return { ok: false, reason: problem };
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
      const problem = firstMissing(REFLECT_GATE.requires, state, { god: godComplexity(state) });
      if (problem) return { ok: false, reason: problem };
      reflect(state);
      return { ok: true };
    }
    case 'buyMeta': {
      const def = META_CONSTANTS.find((m) => m.id === action.id);
      if (!def) return { ok: false, reason: 'unknown meta-constant' };
      const q = buy(state, META_BUYS.get(def.id)!, undefined);
      if (!q.ok) return q;
      const level = q.level;
      state.meta.levels[def.id] = level + 1;
      if (def.id === 'FORESIGHT') state.computer.upgrades.profiler = Math.max(1, upgradeLevel(state, 'profiler'));
      log(state, `~/.god/self: ${def.name} → ${level + 1}`, 'system');
      return { ok: true };
    }
    case 'answer':
      return answer(state, action.n);
    case 'setAutomator':
      return setAutomator(state, action.id, action.on);
    case 'clock': {
      const cycles = new Decimal(clockCycles(state));
      state.computer.compute = state.computer.compute.add(cycles);
      state.computer.totalCompute = state.computer.totalCompute.add(cycles);
      state.counters.clocks += 1;
      return { ok: true };
    }
    case 'buyTier': {
      const def = tierById(action.id);
      if (!def) return { ok: false, reason: 'unknown tier' };
      const q = buy(state, TIER_BUYS.get(def.id)!, undefined);
      if (!q.ok) return q;
      const tier = (state.computer.tiers[def.id] ??= { bought: 0, amount: 0 });
      tier.bought = q.level + 1;
      tier.amount += 1;
      if (q.level === 0) commit(state, `spawn the first ${def.unit}: ${def.about.toLowerCase().replace(/\.$/, '')}`);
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

/**
 * Reflection (D-036): pay insight for the complexity reached and reset the
 * computer. Every game keeps its own save (state, version, random stream and
 * refactors); the computer forgets what it did to them (written, constants,
 * background, this run's output). What else survives is REFLECTION_RESET's
 * keep list, which grows with the Reflection milestones.
 */
function reflect(state: GameState): void {
  const complexity = godComplexity(state);
  const gained = insightFor(complexity);
  // Milestones reached before this Reflection decide what it keeps.
  const keeps = keepsOf(REFLECTION_RESET, state, REFLECTION_MILESTONES);
  const reachedBefore = new Set(REFLECTION_MILESTONES.filter((m) => m.reached(state, undefined)).map((m) => m.id));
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

  const before = new Map(UNIVERSES.map((sim) => [sim.id, constantValues(state, sim.id)]));
  for (const sim of UNIVERSES) {
    const old = state.universes[sim.id];
    const slot = freshSlot(sim, state.seed, `${sim.id}#${n}`);
    if (old && keeps.has('games')) {
      slot.state = old.state;
      slot.version = old.version;
      slot.rng = old.rng;
      slot.refactors = old.refactors;
    }
    state.universes[sim.id] = slot;
  }

  const upgrades = freshUpgrades();
  for (const def of COMPUTER_UPGRADES) {
    if (keeps.has(`upgrade:${def.id}`) || (keeps.has('installs') && isInstall(def))) upgrades[def.id] = upgradeLevel(state, def.id);
  }
  state.computer = { compute: new Decimal(0), totalCompute: new Decimal(0), upgrades, tiers: {} };
  if (metaLevel(state, 'FORESIGHT') > 0) state.computer.upgrades.profiler = Math.max(1, upgradeLevel(state, 'profiler'));
  state.shared = defaultShared();
  state.recompile = 0;
  state.pipes = [];
  state.bins = [];
  state.materials = {};
  state.parts = {};
  state.effects = [];
  state.focus = null;
  state.runStarted = state.time;

  // A kept game whose constants just went back to level 0 is told, as if they were set.
  if (keeps.has('games')) {
    for (const sim of UNIVERSES) {
      const slot = state.universes[sim.id]!;
      const was = before.get(sim.id) ?? {};
      const now = constantValues(state, sim.id);
      for (const c of sim.constants) if (was[c.id] !== now[c.id]) sim.onConstantChange?.(slot.state, c.id, now[c.id]!, contextFor(state, slot));
    }
  }
  log(state, `Reflection ${n}: God looked at everything he had made (complexity ${Math.floor(complexity)}) and began again. +${gained} insight. Every world remembers where it was.`, 'system');
  for (const m of REFLECTION_MILESTONES) if (!reachedBefore.has(m.id) && m.reached(state, undefined) && m.line) log(state, m.line, 'system');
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
    case 'setBackground':
      return str(a.universe) && typeof a.on === 'boolean' ? { type: 'setBackground', universe: a.universe, on: a.on } : null;
    // Before D-037 background running was bought per game, then switched: both are the switch now.
    case 'buyBackground':
      return str(a.universe) ? { type: 'setBackground', universe: a.universe, on: true } : null;
    case 'setResident':
      return str(a.universe) && typeof a.on === 'boolean' ? { type: 'setBackground', universe: a.universe, on: a.on } : null;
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
    case 'answer':
      return num(a.n) ? { type: 'answer', n: Math.floor(a.n) } : null;
    case 'setAutomator':
      return str(a.id) && typeof a.on === 'boolean' ? { type: 'setAutomator', id: a.id, on: a.on } : null;
    case 'clock':
      return { type: 'clock' };
    case 'buyTier':
      return str(a.id) ? { type: 'buyTier', id: a.id } : null;
    case 'universe':
      if (!str(a.universe)) return null;
      return num(a.at) ? { type: 'universe', universe: a.universe, action: a.action, at: a.at } : { type: 'universe', universe: a.universe, action: a.action };
    default:
      return null;
  }
}
