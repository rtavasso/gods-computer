// The noise field: the idle layer of God's Computer (docs/brief.md, "Current
// design: structure against entropy"; D-046). Pure and deterministic: no
// screen, clock or randomness of its own. The noise the player sees is drawn,
// not simulated; what is simulated is structure.
//
// - Structure is the one currency. A click raises it around the cursor;
//   entropy makes loose structure fade (a half-life) and spread to its
//   neighbours.
// - Generators are structures that make structure. They are placed on the
//   field, are bound (they never fade) and pay from the structure around them.
// - Upgrades pay from the whole field's loose structure.
import { HALF_LIFE, PAY_RADIUS, RAISE, REACH, SEED, SIZE, SPREAD, UPGRADES, WEAVER, type UpgradeId } from './numbers.ts';

export type GenKind = 'seed' | 'weaver';

export interface Gen {
  kind: GenKind;
  x: number;
  y: number;
  /** How many automata stand here: a seed's strength, grown by weavers. A weaver's is 1. */
  n: number;
}

export interface Field {
  /** Seconds simulated. */
  t: number;
  /** Loose structure in each cell, row by row. */
  cells: Float64Array;
  gens: Gen[];
  up: Record<UpgradeId, number>;
  /** How many of each generator have been bought (prices grow with it). */
  bought: Record<GenKind, number>;
  /** Totals kept for the screen and the tests. */
  stats: { clicks: number; raised: number; made: number; faded: number; spent: number };
}

export function createField(): Field {
  return {
    t: 0,
    cells: new Float64Array(SIZE * SIZE),
    gens: [],
    up: { power: 0, reach: 0, halfLife: 0 },
    bought: { seed: 0, weaver: 0 },
    stats: { clicks: 0, raised: 0, made: 0, faded: 0, spent: 0 },
  };
}

export const inField = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
export const index = (x: number, y: number) => y * SIZE + x;

// ---- Kernels: how something spreads over the cells around it ----

export interface Tap {
  dx: number;
  dy: number;
  w: number;
}

const kernels = new Map<number, Tap[]>();

/** A disc of radius r, weighted to fall off linearly from the centre, summing to 1. */
export function kernel(r: number): Tap[] {
  const hit = kernels.get(r);
  if (hit) return hit;
  const taps: Tap[] = [];
  let sum = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d > r + 0.5) continue;
      const w = 1 + r - d;
      taps.push({ dx, dy, w });
      sum += w;
    }
  }
  for (const t of taps) t.w /= sum;
  kernels.set(r, taps);
  return taps;
}

/** Adds amount around (x, y) by a kernel; what falls off the field's edge is lost. Returns what landed. */
function deposit(f: Field, x: number, y: number, amount: number, taps: Tap[]): number {
  let landed = 0;
  for (const t of taps) {
    const cx = x + t.dx;
    const cy = y + t.dy;
    if (!inField(cx, cy)) continue;
    const a = amount * t.w;
    f.cells[index(cx, cy)]! += a;
    landed += a;
  }
  return landed;
}

// ---- What the upgrades make of the hand and of entropy ----

export const raiseAmount = (f: Field) => RAISE * 2 ** f.up.power;
export const reach = (f: Field) => REACH + f.up.reach;
export const halfLife = (f: Field) => HALF_LIFE * 1.5 ** f.up.halfLife;

// ---- Reading the field ----

/** All the loose structure on the field: what can be spent. */
export function total(f: Field): number {
  let s = 0;
  for (let i = 0; i < f.cells.length; i++) s += f.cells[i]!;
  return s;
}

/** Loose structure within r cells of (x, y). */
export function localSum(f: Field, x: number, y: number, r = PAY_RADIUS): number {
  let s = 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r || !inField(x + dx, y + dy)) continue;
      s += f.cells[index(x + dx, y + dy)]!;
    }
  }
  return s;
}

/** Structure the generators make each second, before entropy. */
export function makingPerSec(f: Field): number {
  let s = 0;
  for (const g of f.gens) if (g.kind === 'seed') s += g.n * SEED.rate;
  return s;
}

/** Structure entropy takes each second, at the field's present state. */
export function fadingPerSec(f: Field): number {
  return total(f) * (Math.LN2 / halfLife(f));
}

// ---- Paying ----

/** Takes amount from the cells within r of (x, y), each in proportion to what it holds. */
function payLocal(f: Field, x: number, y: number, r: number, amount: number): void {
  const have = localSum(f, x, y, r);
  const keep = have > 0 ? Math.max(0, 1 - amount / have) : 0;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r || !inField(x + dx, y + dy)) continue;
      f.cells[index(x + dx, y + dy)]! *= keep;
    }
  }
  f.stats.spent += amount;
}

/** Takes amount from the whole field, each cell in proportion to what it holds. */
function payAll(f: Field, amount: number): void {
  const have = total(f);
  const keep = have > 0 ? Math.max(0, 1 - amount / have) : 0;
  for (let i = 0; i < f.cells.length; i++) f.cells[i]! *= keep;
  f.stats.spent += amount;
}

// ---- Acts ----

export interface Result {
  ok: boolean;
  /** Why not, in a sentence the screen can show. */
  reason?: string;
}

/** A click: raises structure around (x, y). */
export function raise(f: Field, x: number, y: number): Result {
  if (!inField(x, y)) return { ok: false, reason: 'Outside the field.' };
  const landed = deposit(f, x, y, raiseAmount(f), kernel(reach(f)));
  f.stats.clicks += 1;
  f.stats.raised += landed;
  return { ok: true };
}

export const GENS = { seed: SEED, weaver: WEAVER } as const;

export function genPrice(f: Field, kind: GenKind): number {
  const g = GENS[kind];
  return g.price * g.growth ** f.bought[kind];
}

export function seedCount(f: Field): number {
  return f.gens.filter((g) => g.kind === 'seed').length;
}

/** Whether this kind of generator can be placed at all yet. */
export function genOpen(f: Field, kind: GenKind): boolean {
  return kind === 'seed' || seedCount(f) >= WEAVER.opensAt;
}

export const genAt = (f: Field, x: number, y: number) => f.gens.find((g) => g.x === x && g.y === y);

export interface Quote extends Result {
  price: number;
  /** Loose structure within reach of the spot, which pays for it. */
  have: number;
}

export function quotePlace(f: Field, kind: GenKind, x: number, y: number): Quote {
  const price = genPrice(f, kind);
  const have = inField(x, y) ? localSum(f, x, y) : 0;
  const no = (reason: string): Quote => ({ ok: false, reason, price, have });
  if (!inField(x, y)) return no('Outside the field.');
  if (!genOpen(f, kind)) return no(`Opens once ${WEAVER.opensAt} seeds stand on the field.`);
  if (genAt(f, x, y)) return no('Something already stands here.');
  if (have < price) return no('Not enough structure here.');
  return { ok: true, price, have };
}

/** Places a generator at (x, y), paid from the structure around it. */
export function place(f: Field, kind: GenKind, x: number, y: number): Quote {
  const q = quotePlace(f, kind, x, y);
  if (!q.ok) return q;
  payLocal(f, x, y, PAY_RADIUS, q.price);
  f.gens.push({ kind, x, y, n: 1 });
  f.bought[kind] += 1;
  return q;
}

export function upgradePrice(f: Field, id: UpgradeId): number {
  const u = UPGRADES[id];
  return u.price * u.growth ** f.up[id];
}

export function quoteUpgrade(f: Field, id: UpgradeId): Quote {
  const price = upgradePrice(f, id);
  const have = total(f);
  if (f.up[id] >= UPGRADES[id].max) return { ok: false, reason: 'As far as it goes.', price, have };
  if (have < price) return { ok: false, reason: 'Not enough structure on the field.', price, have };
  return { ok: true, price, have };
}

/** Buys one level of an upgrade, paid from the whole field. */
export function upgrade(f: Field, id: UpgradeId): Quote {
  const q = quoteUpgrade(f, id);
  if (!q.ok) return q;
  payAll(f, q.price);
  f.up[id] += 1;
  return q;
}

// ---- Time ----

const scratch = { buf: new Float64Array(SIZE * SIZE) };

/** Moves the field on by dt seconds: generators make, entropy fades and spreads. */
export function step(f: Field, dt: number): void {
  if (!(dt > 0)) return;
  const cells = f.cells;

  // Weavers grow the seeds within their reach.
  for (const w of f.gens) {
    if (w.kind !== 'weaver') continue;
    for (const s of f.gens) {
      if (s.kind !== 'seed') continue;
      const dx = s.x - w.x;
      const dy = s.y - w.y;
      if (dx * dx + dy * dy <= WEAVER.reach * WEAVER.reach) s.n += w.n * WEAVER.rate * dt;
    }
  }

  // Seeds raise structure around themselves.
  const taps = kernel(SEED.radius);
  for (const g of f.gens) {
    if (g.kind !== 'seed') continue;
    f.stats.made += deposit(f, g.x, g.y, g.n * SEED.rate * dt, taps);
  }

  // Entropy: loose structure fades...
  const keep = Math.exp((-Math.LN2 / halfLife(f)) * dt);
  let faded = 0;
  for (let i = 0; i < cells.length; i++) {
    const was = cells[i]!;
    const now = was * keep;
    cells[i] = now;
    faded += was - now;
  }
  f.stats.faded += faded;

  // ...and spreads: each cell moves toward the mean of its four neighbours
  // (a convex mix, so it never goes negative; edges reflect, so nothing leaks).
  const k = Math.min(0.5, SPREAD * dt);
  const buf = scratch.buf;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const c = cells[i]!;
      const n = y > 0 ? cells[i - SIZE]! : c;
      const s = y < SIZE - 1 ? cells[i + SIZE]! : c;
      const w = x > 0 ? cells[i - 1]! : c;
      const e = x < SIZE - 1 ? cells[i + 1]! : c;
      buf[i] = c + k * ((n + s + w + e) / 4 - c);
    }
  }
  cells.set(buf);
  f.t += dt;
}

/** Moves the field on by many seconds in steps of at most maxStep: catching up time away. */
export function advance(f: Field, seconds: number, maxStep: number): void {
  let left = seconds;
  while (left > 1e-9) {
    const dt = Math.min(maxStep, left);
    step(f, dt);
    left -= dt;
  }
}

/** A copy that shares nothing with the original. */
export function cloneField(f: Field): Field {
  return {
    t: f.t,
    cells: new Float64Array(f.cells),
    gens: f.gens.map((g) => ({ ...g })),
    up: { ...f.up },
    bought: { ...f.bought },
    stats: { ...f.stats },
  };
}
