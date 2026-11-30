// The build: shared constants, God's global config that every program on his
// computer reads (brief: "Shared constants"). Changing it is a recompile:
// running universes pause for a few seconds, so a build is a commitment.
//
// A shared constant is physics, not a bonus (D-025): each universe reads the
// setting in its own rules (TIME runs its clock, ENTROPY is its noise), so a
// setting helps or hurts a universe only through what it does to its play
// and stability. Each declares what a constant does there in `sharedEffects`.
import type { SharedConstantDef } from './constants.ts';

export const SHARED_CONSTANTS: readonly SharedConstantDef[] = [
  {
    id: 'TIME',
    name: 'TIME',
    description: 'How fast time runs. Written as a power of two: 1 is twice as fast, −1 half as fast.',
    min: -2,
    max: 2,
    default: 0,
    step: 0.25,
    cost: 6_000,
    display: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v)}  /* ×${round3(2 ** v)} */`,
  },
  {
    id: 'ENTROPY',
    name: 'ENTROPY',
    description: 'How much disorder creeps in. Some universes need noise to make anything new; some fall apart.',
    min: 0,
    max: 1,
    default: 0.3,
    step: 0.05,
    cost: 20_000,
  },
  {
    id: 'GRAVITY',
    name: 'GRAVITY',
    description: 'How strongly things pull together. 1 is as God first wrote it.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.1,
    cost: 50_000,
  },
];

export function sharedById(id: string): SharedConstantDef | undefined {
  return SHARED_CONSTANTS.find((s) => s.id === id);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
