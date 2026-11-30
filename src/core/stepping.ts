// How one universe advances. Shared by the computer (engine.ts) and by a
// universe playing alone (solo.ts), so a game behaves the same in both.
import { Decimal } from './bignum.ts';
import type { UniverseContext, UniverseSim } from './universe.ts';

/** The computer's step: 0.1 s. */
export const TICK = 0.1;

/** Real seconds per step for a universe while it is open. */
export function stepSizeFor(sim: Pick<UniverseSim, 'realtime'>): number {
  const hz = sim.realtime?.hz;
  return hz && Number.isFinite(hz) && hz > 0 ? 1 / hz : TICK;
}

/**
 * Run a universe for `dt` seconds. A realtime universe that is open only ever
 * sees dt = 1/hz: the remainder carries over in `slot.lag`. Anything else
 * (and a realtime universe in the background) gets `dt` as one step.
 */
export function simulateUniverse(sim: UniverseSim, slot: { state: unknown; lag: number }, dt: number, ctx: UniverseContext): Decimal {
  if (!(dt > 0)) return new Decimal(0);
  if (!sim.realtime || !ctx.focused) {
    slot.lag = 0;
    return sim.simulate(slot.state, dt, ctx).output;
  }
  const h = stepSizeFor(sim);
  let lag = slot.lag + dt;
  const n = Math.floor(lag / h + 1e-9);
  let out = new Decimal(0);
  for (let i = 0; i < n; i++) out = out.add(sim.simulate(slot.state, h, ctx).output);
  lag -= n * h;
  slot.lag = lag > 1e-12 ? lag : 0;
  return out;
}

/** Real seconds since a universe last stepped, for an input `at` seconds after the computer's last step. */
export function sinceStepFor(sim: UniverseSim, slot: { lag: number }, focused: boolean, at: number): number {
  const step = focused ? stepSizeFor(sim) : TICK;
  const a = Number.isFinite(at) ? Math.min(step, Math.max(0, at)) : 0;
  return (sim.realtime && focused ? slot.lag : 0) + a;
}
