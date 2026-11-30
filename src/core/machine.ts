// The machine's own subsystems (Riley: "The idle game should have its own
// susbsytems and screen beyond just a game selector"): a CLOCK key that
// ticks cycles by hand, and three tiers of generators, each making the one
// below it. Threads make cycles; processes make threads; cores make
// processes. Each tier opens at a level of God's complexity, from every
// world together (D-036: the games' progress gates the computer's).
//
// Pure declarations: the economy kernel (defs.ts) prices them and the
// engine (engine/machine.ts) runs them. PROVISIONAL numbers, not tuned.

export type TierId = 'threads' | 'processes' | 'cores';

export interface TierDef {
  id: TierId;
  name: string;
  /** One of it, in words. */
  unit: string;
  about: string;
  /** What one makes each second: cycles (threads), or the tier below. */
  makes: 'cycles' | TierId;
  /** How many of what it makes, per one of it, per second (before multipliers). */
  rate: number;
  /** God's complexity, from every world together, that opens it. */
  opensAt: number;
  /** Cycles for the first one, and how much dearer each next one is. */
  cost: { base: number; growth: number };
}

export const TIERS: readonly TierDef[] = [
  {
    id: 'threads',
    name: 'Threads',
    unit: 'thread',
    about: 'Each thread computes cycles on its own, every second.',
    makes: 'cycles',
    rate: 2,
    opensAt: 10,
    cost: { base: 500, growth: 1.12 },
  },
  {
    id: 'processes',
    name: 'Processes',
    unit: 'process',
    about: 'Each process spawns threads, every second.',
    makes: 'threads',
    rate: 0.1,
    opensAt: 60,
    cost: { base: 100_000, growth: 1.18 },
  },
  {
    id: 'cores',
    name: 'Cores',
    unit: 'core',
    about: 'Each core forks processes, every second.',
    makes: 'processes',
    rate: 0.05,
    opensAt: 200,
    cost: { base: 2e8, growth: 1.25 },
  },
];

export function tierById(id: string): TierDef | undefined {
  return TIERS.find((t) => t.id === id);
}

/** Cycles for the next one, with `bought` bought already. */
export function tierCost(def: TierDef, bought: number): number {
  return Math.ceil(def.cost.base * def.cost.growth ** bought);
}

/**
 * What `dt` seconds of the tiers make, in closed form, with the rates fixed
 * for the step (they change only between steps), so one big step makes the
 * same as many small ones. `r1` cycles per thread, `r2` threads per process,
 * `r3` processes per core; `t0`, `p0` and `c` how many there are at the start.
 */
export function integrateTiers(dt: number, r: { r1: number; r2: number; r3: number }, at: { t0: number; p0: number; c: number }): { cycles: number; threads: number; processes: number } {
  const { r1, r2, r3 } = r;
  const { t0, p0, c } = at;
  const processes = r3 * c * dt;
  const threads = r2 * (p0 * dt + (r3 * c * dt * dt) / 2);
  const cycles = r1 * (t0 * dt + r2 * ((p0 * dt * dt) / 2 + (r3 * c * dt * dt * dt) / 6));
  return { cycles, threads, processes };
}
