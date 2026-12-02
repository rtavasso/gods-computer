// A small universe's game, "the garden" (scenes 5 and 7, and every small
// universe after, D-053): a small cellular automaton in a disc. The player
// plants seeds; each makes the ground near it fertile, and the maze grows only
// on fertile ground, on its own and while they are away. Deterministic given
// its seed and where the seeds went.
import * as N from './numbers.ts';

/** A life-like rule as bit masks over the neighbour count: bit k set means k neighbours. */
export interface Rule {
  name: string;
  birth: number;
  survive: number;
}

function bits(...ns: number[]): number {
  return ns.reduce((m, n) => m | (1 << n), 0);
}

/**
 * Mazectric (B3/S1234), the garden's rule (gap 18): from three small seeds it
 * spreads into corridors that fill the disc in about a hundred generations,
 * and a few cells go on flickering after. Tried against Maze, Coral, Life,
 * Amoeba and Day & Night: Life and the rest die out from seeds this small.
 */
export const MAZECTRIC: Rule = { name: 'B3/S1234', birth: bits(3), survive: bits(1, 2, 3, 4) };
export const RULES: Record<string, Rule> = {
  mazectric: MAZECTRIC,
  maze: { name: 'B3/S12345', birth: bits(3), survive: bits(1, 2, 3, 4, 5) },
  life: { name: 'B3/S23', birth: bits(3), survive: bits(2, 3) },
};

export interface Garden {
  readonly n: number;
  /** Age of each live cell in generations (capped at 255); 0 is dead. */
  cells: Uint8Array;
  /** 1 inside the disc. */
  readonly mask: Uint8Array;
  /** 1 where a seed has made the ground fertile: the only ground anything is born on. */
  fertile: Uint8Array;
  readonly area: number;
  gen: number;
  seed: number;
  plants: number;
  rule: Rule;
}

/** A new garden. `open` makes the whole disc fertile (a version 1 save's garden). */
export function createGarden(seed = 1, rule: Rule = MAZECTRIC, n = N.GARDEN_N, open = false): Garden {
  const mask = new Uint8Array(n * n);
  const r = n / 2 - 0.5;
  let area = 0;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if ((x - r) ** 2 + (y - r) ** 2 <= (r - 0.5) ** 2) {
        mask[y * n + x] = 1;
        area++;
      }
    }
  return { n, cells: new Uint8Array(n * n), mask, fertile: open ? mask.slice() : new Uint8Array(n * n), area, gen: 0, seed: seed >>> 0, plants: 0, rule };
}

function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

export function inside(g: Garden, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < g.n && y < g.n && g.mask[y * g.n + x] === 1;
}

/**
 * Plant a seed: the ground within `reach` turns fertile, and a 5 by 5 cluster
 * goes in whose pattern comes from the garden's seed and how many have gone
 * before, so a replay grows the same.
 */
export function plant(g: Garden, x: number, y: number, reach: number = N.SEED_REACH): number {
  const k = g.plants++;
  const r = Math.ceil(reach);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= reach * reach && inside(g, x + dx, y + dy)) g.fertile[(y + dy) * g.n + x + dx] = 1;
  let n = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const qx = x + dx;
      const qy = y + dy;
      if (!inside(g, qx, qy)) continue;
      const centre = dx === 0 && dy === 0;
      if (centre || hash(g.seed, k * 25 + (dy + 2) * 5 + dx + 2, 7) < 0.5) {
        g.cells[qy * g.n + qx] = 1;
        n++;
      }
    }
  return n;
}

export function stepGarden(g: Garden): void {
  const { n, cells, fertile } = g;
  const next = new Uint8Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (!fertile[i]) continue;
      let c = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= n) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx;
          if (xx >= 0 && xx < n && cells[yy * n + xx]) c++;
        }
      }
      const age = cells[i] ?? 0;
      if (age) next[i] = g.rule.survive & (1 << c) ? Math.min(255, age + 1) : 0;
      else if (g.rule.birth & (1 << c)) next[i] = 1;
    }
  g.cells = next;
  g.gen++;
}

export function advance(g: Garden, gens: number): void {
  for (let k = 0; k < gens; k++) stepGarden(g);
}

export function population(g: Garden): number {
  let p = 0;
  for (const a of g.cells) if (a) p++;
  return p;
}

/** How much of the disc the garden has grown: its living share against a full maze's density, 0 to 1. */
export function coverage(g: Garden): number {
  return Math.min(1, population(g) / (N.MAZE_DENSITY * g.area));
}

/** How ordered the universe looks from outside, and what its milestones go by: its coverage. */
export function order(g: Garden): number {
  return coverage(g);
}

/** The share of the disc a seed has made fertile. */
export function fertileShare(g: Garden): number {
  let f = 0;
  for (const v of g.fertile) if (v) f++;
  return f / g.area;
}
