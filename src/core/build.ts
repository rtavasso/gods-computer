// The build: shared constants, God's global config that every program on his
// computer reads (brief: "Shared constants"). Changing it is a recompile:
// running universes pause for a few seconds, so a build is a commitment.
//
// Each universe declares a ResponseSpec per shared constant it reads; the
// product of its responses multiplies its output. Universes may also read the
// raw settings for rule effects (TIME shrinks the rhythm game's window).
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
    unlockAt: 2,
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
    unlockAt: 2,
  },
  {
    id: 'GRAVITY',
    name: 'GRAVITY',
    description: 'How strongly things pull together. 1 is as God first wrote it.',
    min: 0,
    max: 2,
    default: 1,
    step: 0.1,
    unlockAt: 3,
  },
];

export function sharedById(id: string): SharedConstantDef | undefined {
  return SHARED_CONSTANTS.find((s) => s.id === id);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
