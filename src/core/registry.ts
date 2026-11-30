// Every universe the computer can run, simplest first. Simulation halves
// only: this file must stay importable from Node (tests, balance scripts).
import type { UniverseSim } from './universe.ts';
import { helloWorld } from '../universes/hello-world/sim.ts';
import { numberLine } from '../universes/number-line/sim.ts';

export { SHARED_CONSTANTS, sharedById } from './build.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const UNIVERSES: readonly UniverseSim<any, any>[] = [helloWorld, numberLine];

export function universeById(id: string): UniverseSim<unknown, unknown> | undefined {
  return UNIVERSES.find((u) => u.id === id);
}
