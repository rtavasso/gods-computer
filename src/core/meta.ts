// Reflection: God steps back from everything he has made and starts over,
// wiser. It resets the computer and every universe, and pays insight for the
// complexity he reached (D-013). Insight buys meta-constants: constants of
// God himself, which survive every Reflection.
//
// Numbers are provisional, like everything in balance.

export interface MetaConstantDef {
  id: string;
  name: string;
  description: string;
  maxLevel: number;
  /** Insight to go from `level` to `level + 1`. */
  cost(level: number): number;
  effect(level: number): string;
}

/** God's complexity needed before he can reflect. */
export const REFLECT_AT = 400;

/** Insight paid for reflecting at a given complexity. */
export function insightFor(complexity: number): number {
  if (!(complexity >= REFLECT_AT)) return 0;
  return Math.floor(3 * Math.sqrt(complexity / REFLECT_AT));
}

export const META_CONSTANTS: readonly MetaConstantDef[] = [
  {
    id: 'THINKING_SPEED',
    name: 'THINKING_SPEED',
    description: 'Every cycle the computer earns is multiplied.',
    maxLevel: 20,
    cost: (l) => 1 + l,
    effect: (l) => `×${thinkingMult(l)} cycles`,
  },
  {
    id: 'PARALLELISM',
    name: 'PARALLELISM',
    description: 'More universes can run in the background at once.',
    maxLevel: 6,
    cost: (l) => 2 * (l + 1),
    effect: (l) => `+${l} memory`,
  },
  {
    id: 'FORESIGHT',
    name: 'FORESIGHT',
    description: 'Start every run with the profiler installed.',
    maxLevel: 1,
    cost: () => 3,
    effect: (l) => (l > 0 ? 'profiler from the start' : 'no profiler'),
  },
  {
    id: 'HABIT',
    name: 'HABIT',
    description: 'Each universe can be refactored at lower complexity.',
    maxLevel: 5,
    cost: (l) => 2 + 2 * l,
    effect: (l) => `refactor at ×${refactorMult(l)}`,
  },
  {
    id: 'BLUEPRINTS',
    name: 'BLUEPRINTS',
    description: 'God remembers how he built the computer: each universe’s part is built to this level the moment it is written.',
    maxLevel: 3,
    cost: (l) => 3 + 3 * l,
    effect: (l) => (l > 0 ? `parts start at lv ${l}` : 'parts start at lv 0'),
  },
  {
    id: 'INTUITION',
    name: 'INTUITION',
    description: 'Every universe starts each run with knowledge already in it.',
    maxLevel: 5,
    cost: (l) => 3 + 3 * l,
    effect: (l) => `+${l} knowledge`,
  },
];

export function thinkingMult(level: number): number {
  return 1 + 0.5 * level;
}

export function refactorMult(level: number): number {
  return Math.round(0.85 ** level * 100) / 100;
}

/** Each point of knowledge in a universe multiplies its output. */
export const KNOWLEDGE_MULT = 1.25;
