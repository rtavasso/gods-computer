// Every universe the computer can run, in unlock order. Simulation halves
// only: this file must stay importable from Node (tests, balance scripts).
import type { SharedConstantDef } from './constants.ts';
import type { UniverseSim } from './universe.ts';
import { helloWorld } from '../universes/hello-world/sim.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const UNIVERSES: readonly UniverseSim<any, any>[] = [helloWorld];

export function universeById(id: string): UniverseSim<unknown, unknown> | undefined {
  return UNIVERSES.find((u) => u.id === id);
}

/**
 * Shared constants: God's global config, read by several universes. Empty
 * until a second universe exists (Milestone 3: the first one is TIME).
 */
export const SHARED_CONSTANTS: readonly SharedConstantDef[] = [];
