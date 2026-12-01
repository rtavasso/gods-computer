// Time: one step, and advancing by many.
// Part of the engine (src/core/engine.ts re-exports every module).
import { Decimal } from '../bignum.ts';
import { UNIVERSES, universeById } from '../registry.ts';
import type { GameState } from '../state.ts';
import { TICK, simulateUniverse } from '../stepping.ts';
import type { UniverseContext, UniverseSim } from '../universe.ts';
import { tickEffects } from '../economy/kernel.ts';
import { updatePeaks } from './complexity.ts';
import { flopsRunning, minedOver, miningRate, throttle } from './compute.ts';
import { stepTiers, tierCounts, tierRates } from './machine.ts';
import { updateGrants } from './pipes.ts';
import { runSystems, timeToNextSystem } from './systems.ts';
import { isRunning, log, materialOf, pipeFrom, routeOf } from './read.ts';
import { cyclesPerOutput } from './stats.ts';
import { CORRUPTION_SECONDS, baseContext, contextFor, outputMult, outputRate } from './universes.ts';
export { TICK };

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
export function deliver(state: GameState, sim: UniverseSim, output: Decimal, played: boolean): void {
  if (output.lte(0)) return;
  const route = routeOf(state, sim.id);
  if (route === 'bin') state.materials[sim.id] = materialOf(state, sim.id).add(output);
  else if (route === 'compiler' || played) compile(state, sim, output);
}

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
  // The FLOPS no running universe holds mine cycles (D-042), integrated while
  // the threads grow; the tiers run on the computer itself, so a recompile
  // doesn't pause them. Rates are read at the start of the step.
  const mined = minedOver(state, dt, flopsRunning(state), tierRates(state), tierCounts(state));
  if (mined > 0) {
    state.computer.compute = state.computer.compute.add(mined);
    state.computer.totalCompute = state.computer.totalCompute.add(mined);
  }
  const share = throttle(state);
  stepTiers(state, dt);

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
      return [{ sim, slot, mult: outputMult(state, slot) * share, ctx: contextFor(state, slot), health }];
    });
    for (const { sim, slot, mult, ctx } of plan) {
      slot.ran += runDt;
      const output = runGame(sim, slot, runDt, ctx).mul(mult);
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
  tickEffects(state, dt);
  updatePeaks(state);
  state.time += dt;
  runSystems(state);
}

/**
 * Run one game for `dt` seconds. Open, it always simulates. Unopened, a game
 * that declares the `rate` idle model isn't stepped at all: it makes its
 * declared rate, and its save stays as it was until it's opened (D-036).
 */
function runGame(sim: UniverseSim, slot: { state: unknown; lag: number }, dt: number, ctx: UniverseContext): Decimal {
  if (sim.idle?.model === 'rate' && !ctx.focused) {
    slot.lag = 0;
    const perSec = sim.idle.perSec(slot.state, ctx);
    return perSec.gt(0) ? perSec.mul(dt) : new Decimal(0);
  }
  return simulateUniverse(sim, slot, dt, ctx);
}

/**
 * Advance `seconds`, in steps no larger than `maxStep`. Steps also end exactly
 * when a recompile, corruption or effect ends, a prayer arrives or the
 * computer ticks, so big steps match small ones.
 */
export function advance(state: GameState, seconds: number, maxStep = TICK): void {
  if (!(seconds > 0)) return;
  let left = seconds;
  while (left > 1e-12) {
    const dt = Math.min(maxStep, left, Math.max(1e-6, Math.min(timeToNextEvent(state), timeToNextSystem(state))));
    step(state, dt);
    left -= dt;
  }
}

/** Cycles per second at current rates, not counting manual play: mined, and compiled. */
export function cyclesPerSec(state: GameState): Decimal {
  let total = new Decimal(miningRate(state));
  if (state.recompile > 0) return total;
  for (const sim of UNIVERSES) {
    const slot = state.universes[sim.id];
    if (!slot || !isRunning(state, slot) || routeOf(state, sim.id) !== 'compiler') continue;
    total = total.add(outputRate(state, slot).mul(cyclesPerOutput(state, sim)).mul(throttle(state)));
  }
  return total;
}
