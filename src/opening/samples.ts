// Named states of the opening for screenshots and tests, each built by
// playing: a seeded field, a scripted hand and real purchases, stepped with
// the game's own rules. ?sample=<id>&freeze=1 shows one.
import { advance, createGarden, order, plant, type Garden } from './garden.ts';
import * as N from './numbers.ts';
import type { Stage } from './save.ts';
import {
  buy,
  canAfford,
  catchUp,
  createSim,
  press,
  release,
  step,
  upgrade,
  universe,
  type Machine,
  type MachineKind,
  type Sim,
} from './sim.ts';

export interface Built {
  sim: Sim;
  garden: Garden | null;
  stage: Stage;
  mode: 'field' | 'inside';
  menu: number | null;
  placing: MachineKind | null;
  /** Where the drawn cursor sits, in world cells (field) or garden cells (inside). */
  cursor: { x: number; y: number; down: boolean } | null;
  /** Seconds with nothing done, for the first hint. */
  idle: number;
}

export interface Sample {
  id: string;
  label: string;
  build(): Built;
}

const SEED = 20261202;
const CX = N.WORLD_W / 2;
const CY = N.WORLD_H / 2;
/** Where the samples put things: near the middle, so a phone's narrow view still shows them. */
const AT = {
  gen: { x: CX - 36, y: CY + 14 },
  cond: { x: CX - 18, y: CY + 14 },
  gen2: { x: CX, y: CY + 14 },
  cond2: { x: CX + 30, y: CY + 52 },
  gen3: { x: CX + 48, y: CY + 52 },
  universe: { x: CX, y: CY - 52 },
};
/** The same spots, for the watched opening's player (demo.ts). */
export const SAMPLE_SPOTS: Readonly<typeof AT> = AT;
/** Garden seeds: three spots a player might pick. */
export const GARDEN_SEEDS: readonly [number, number][] = [
  [22, 30],
  [40, 24],
  [34, 42],
];

function run(sim: Sim, seconds: number, each?: (t: number) => void): void {
  const n = Math.round(seconds / N.DT);
  for (let k = 0; k < n; k++) {
    each?.(k * N.DT);
    step(sim);
  }
}

/** Hold the button down while moving in a slow circle, as a player stirs up a blob. */
function stir(sim: Sim, cx: number, cy: number, r: number, seconds: number): void {
  press(sim, cx + r, cy);
  run(sim, seconds, (t) => {
    sim.hand.x = cx + Math.cos(t * 0.6) * r;
    sim.hand.y = cy + Math.sin(t * 0.6) * r;
  });
  release(sim);
}

function growTo(sim: Sim, n: number, cx = CX, cy = CY): void {
  press(sim, cx, cy);
  for (let k = 0; k < 2400 && sim.free < n; k++) {
    sim.hand.x = cx + Math.cos(k * 0.03) * 2;
    sim.hand.y = cy + Math.sin(k * 0.03) * 2;
    step(sim);
  }
  release(sim);
}

/** Wait (time away, resolved) until a purchase is affordable. */
function saveUp(sim: Sim, kind: MachineKind): void {
  for (let k = 0; k < 40 && !canAfford(sim, kind); k++) catchUp(sim, 60);
}

function must<T>(x: T | null | undefined, what: string): T {
  if (x === null || x === undefined) throw new Error(`sample: could not ${what}`);
  return x;
}

function field(sim: Sim, extra: Partial<Built> = {}): Built {
  return { sim, garden: null, stage: 'field', mode: 'field', menu: null, placing: null, cursor: null, idle: 0, ...extra };
}

function withGenerator(): { sim: Sim; gen: Machine } {
  const sim = createSim(SEED);
  growTo(sim, 340);
  const gen = must(buy(sim, 'gen', AT.gen.x, AT.gen.y), 'buy the generator');
  run(sim, 3.5);
  return { sim, gen };
}

function withCondenser(): { sim: Sim; cond: Machine } {
  const { sim } = withGenerator();
  growTo(sim, 170, CX + 10, CY - 10);
  const cond = must(buy(sim, 'cond', AT.cond.x, AT.cond.y), 'buy the condenser');
  run(sim, 4);
  // the player holds the button inside its reach: that structure holds
  stir(sim, cond.x + 4, cond.y + 2, 3, 3);
  run(sim, 14);
  return { sim, cond };
}

function atPrompt(): Sim {
  const { sim, cond } = withCondenser();
  saveUp(sim, 'gen');
  must(buy(sim, 'gen', AT.gen2.x, AT.gen2.y), 'buy a second generator');
  run(sim, 2);
  catchUp(sim, 120);
  must(upgrade(sim, cond.id) ? true : null, 'upgrade the condenser');
  saveUp(sim, 'cond');
  must(buy(sim, 'cond', AT.cond2.x, AT.cond2.y), 'buy a second condenser');
  run(sim, 2);
  saveUp(sim, 'gen');
  must(buy(sim, 'gen', AT.gen3.x, AT.gen3.y), 'buy a third generator');
  run(sim, 2);
  for (let k = 0; k < 30 && !sim.seen.prompt; k++) {
    catchUp(sim, 120);
    const c2 = sim.machines.find((m) => m.kind === 'cond' && m.id !== cond.id);
    if (c2 && c2.level === 0) upgrade(sim, c2.id);
  }
  run(sim, 1.5);
  if (!sim.seen.prompt) throw new Error('sample: never reached the universe');
  return sim;
}

function withUniverse(seconds = 4.5): Sim {
  const sim = atPrompt();
  must(buy(sim, 'universe', AT.universe.x, AT.universe.y), 'place the universe');
  run(sim, seconds);
  return sim;
}

function grownGarden(): Garden {
  const g = createGarden(SEED);
  for (const [x, y] of GARDEN_SEEDS) plant(g, x, y);
  advance(g, N.GARDEN_RETURN_MIN + 40);
  return g;
}

export const OPENING_SAMPLES: readonly Sample[] = [
  {
    id: 'fresh',
    label: 'the field, fresh: dim grain and the first hint',
    build: () => field(createSim(SEED), { cursor: { x: CX + 18, y: CY + 10, down: false }, idle: 8 }),
  },
  {
    id: 'blob',
    label: 'a blob let go, eroding from its edges',
    build: () => {
      const sim = createSim(SEED);
      stir(sim, CX, CY, 3, 12);
      run(sim, 2.5);
      return field(sim, { cursor: { x: CX + 30, y: CY + 24, down: false } });
    },
  },
  {
    id: 'generator',
    label: 'the first generator throwing motes',
    build: () => {
      const { sim } = withGenerator();
      return field(sim, { cursor: { x: CX + 34, y: CY + 30, down: false } });
    },
  },
  {
    id: 'recipes',
    label: 'the recipes panel with the condenser shown',
    build: () => {
      const { sim } = withGenerator();
      growTo(sim, 175, CX + 10, CY - 10);
      return field(sim, { cursor: { x: CX + 10, y: CY - 10, down: true } });
    },
  },
  {
    id: 'condenser',
    label: 'a condenser holding a patch, its menu open',
    build: () => {
      const { sim, cond } = withCondenser();
      return field(sim, { menu: cond.id, cursor: { x: cond.x + 2, y: cond.y + 2, down: false } });
    },
  },
  {
    id: 'prompt',
    label: 'enough for a universe: the prompt and its recipe',
    build: () => field(atPrompt(), { cursor: { x: CX + 40, y: CY - 30, down: false } }),
  },
  {
    id: 'funnel',
    label: 'the universe drawing everything in',
    build: () => field(withUniverse(1.1), { cursor: { x: AT.universe.x + 20, y: AT.universe.y + 16, down: false } }),
  },
  {
    id: 'universe',
    label: 'the first universe on the field',
    build: () => field(withUniverse(), { cursor: { x: AT.universe.x + 22, y: AT.universe.y + 18, down: false } }),
  },
  {
    id: 'universe-menu',
    label: "the universe's menu: ENTER",
    build: () => {
      const sim = withUniverse();
      const u = must(universe(sim), 'find the universe');
      return field(sim, { menu: u.id, cursor: { x: u.x + 3, y: u.y + 3, down: false } });
    },
  },
  {
    id: 'empty-universe',
    label: 'inside the universe: empty, waiting for something',
    build: () => ({
      ...field(withUniverse()),
      garden: createGarden(SEED),
      stage: 'universe',
      mode: 'inside',
      cursor: { x: 30, y: 36, down: false },
    }),
  },
  {
    id: 'garden',
    label: 'the garden, grown while God was away',
    build: () => ({ ...field(withUniverse()), garden: grownGarden(), stage: 'garden', mode: 'inside', cursor: { x: 46, y: 50, down: false } }),
  },
  {
    id: 'ordered',
    label: 'back on the field: the universe looks more ordered',
    build: () => {
      const sim = withUniverse();
      const garden = grownGarden();
      const u = must(universe(sim), 'find the universe');
      u.order = order(garden);
      run(sim, 3);
      return field(sim, { garden, stage: 'free', cursor: { x: u.x + 24, y: u.y + 20, down: false } });
    },
  },
];

export function findSample(id: string | null): Sample | null {
  return OPENING_SAMPLES.find((s) => s.id === id) ?? null;
}
