// Every universe the computer can run, simplest first. Simulation halves
// only: this file must stay importable from Node (tests, balance scripts).
//
// Each universe's builder owns the two lines marked with its id, one import
// and one list entry, and nothing else here. The blank lines between them
// keep two builders' edits from touching the same lines, so their branches
// merge without conflicts. Uncomment your two lines; leave the rest alone.
import type { UniverseSim } from './universe.ts';

import { helloWorld } from '../universes/hello-world/sim.ts';

import { numberLine } from '../universes/number-line/sim.ts';

// momentum: import { momentum } from '../universes/momentum/sim.ts';

// strata: import { strata } from '../universes/strata/sim.ts';

// cooldown: import { cooldown } from '../universes/cooldown/sim.ts';

// tickworld: import { tickworld } from '../universes/tickworld/sim.ts';

export { SHARED_CONSTANTS, sharedById } from './build.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const UNIVERSES: readonly UniverseSim<any, any>[] = [
  helloWorld,

  numberLine,

  // momentum: momentum,

  // strata: strata,

  // cooldown: cooldown,

  // tickworld: tickworld,
];

export function universeById(id: string): UniverseSim<unknown, unknown> | undefined {
  return UNIVERSES.find((u) => u.id === id);
}
