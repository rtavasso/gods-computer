// The machine's own subsystems (Riley: "The idle game should have its own
// susbsytems and screen beyond just a game selector"): a CLOCK key that
// ticks cycles by hand, and three tiers of generators, each making the one
// below it. Threads add FLOPS (D-042); processes make threads; cores make
// processes. Threads and processes are base reality's opening (D-039: a new
// player starts here and writes the first universe within 5 to 10 minutes);
// cores wait for God's complexity, from every world together (D-036: the
// games' progress opens the computer's).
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
  /** What one adds: FLOPS of capacity (threads), or more of the tier below each second. */
  makes: 'flops' | TierId;
  /** FLOPS per thread, or how many of the tier below one makes each second (before multipliers). */
  rate: number;
  /** What opens it: nothing (open from the start), some of the tier below bought, or God's complexity. */
  opens: { after: TierId; bought: number } | { complexity: number } | null;
  /** Cycles for the first one, and how much dearer each next one is. */
  cost: { base: number; growth: number };
}

export const TIERS: readonly TierDef[] = [
  {
    id: 'threads',
    name: 'Threads',
    unit: 'thread',
    about: 'Each thread adds FLOPS to the machine.',
    makes: 'flops',
    rate: 2,
    opens: null,
    cost: { base: 25, growth: 1.25 },
  },
  {
    id: 'processes',
    name: 'Processes',
    unit: 'process',
    about: 'Each process spawns threads, every second.',
    makes: 'threads',
    rate: 0.1,
    opens: { after: 'threads', bought: 10 },
    cost: { base: 1000, growth: 1.6 },
  },
  {
    id: 'cores',
    name: 'Cores',
    unit: 'core',
    about: 'Each core forks processes, every second.',
    makes: 'processes',
    rate: 0.05,
    opens: { complexity: 60 },
    cost: { base: 1e6, growth: 1.25 },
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
 * same as many small ones. `r2` threads per process, `r3` processes per
 * core; `t0`, `p0` and `c` how many there are at the start. `threadSeconds`
 * is the integral of the threads running over the step, which is what their
 * FLOPS mine (engine/compute.ts).
 */
export function integrateTiers(dt: number, r: { r2: number; r3: number }, at: { t0: number; p0: number; c: number }): { threadSeconds: number; threads: number; processes: number } {
  const { r2, r3 } = r;
  const { t0, p0, c } = at;
  const processes = r3 * c * dt;
  const threads = threadsAfter(dt, r, at) - t0;
  const threadSeconds = t0 * dt + r2 * ((p0 * dt * dt) / 2 + (r3 * c * dt * dt * dt) / 6);
  return { threadSeconds, threads, processes };
}

/** Threads running `t` seconds into a step. */
export function threadsAfter(t: number, r: { r2: number; r3: number }, at: { t0: number; p0: number; c: number }): number {
  return at.t0 + r.r2 * (at.p0 * t + (r.r3 * at.c * t * t) / 2);
}
