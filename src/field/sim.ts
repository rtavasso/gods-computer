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
// - A universe is a region held against entropy (D-047): founding one binds
//   the structure inside it (a floor, never faded, never spent) for a premium
//   paid from around it. It radiates structure and hosts a game.
// - A universe's reservoir shelters loose structure from entropy, up to a
//   capacity set by what it holds (D-048): what it radiates fills it first,
//   and loose structure that drifts into its region is taken in. Sheltered
//   structure is spendable, nearby and from the whole field.
import type { BurnIn } from '../burnin/run.ts';
import { GAMES, type GameId, GLOW, HALF_LIFE, LARGE, LOOM, type MilestoneEffect, PAY_RADIUS, RAISE, REACH, SEED, SIZE, SPREAD, UNIVERSE, UPGRADES, WEAVER, type UpgradeId } from './numbers.ts';

export type GenKind = 'seed' | 'weaver' | 'loom';

export interface Gen {
  kind: GenKind;
  x: number;
  y: number;
  /** How many automata stand here: a seed's strength, grown by weavers; a weaver's, grown by looms. */
  n: number;
}

export interface Universe {
  x: number;
  y: number;
  /** The region's radius in cells. */
  r: number;
  /** The structure it holds: bound, never faded, never spent. */
  value: number;
  /** The part of `value` it grew running on its own (D-051). */
  glow: number;
  /** Loose structure sheltered in its reservoir: spendable, never faded. */
  stored: number;
  game: GameId;
  /** Milestones its game has reached here (each pays once). */
  milestones: string[];
  /** The game's own save (Burn-In's run), opaque to the field. */
  play: BurnIn | null;
}

export interface Field {
  /** Seconds simulated. */
  t: number;
  /** Loose structure in each cell, row by row. */
  cells: Float64Array;
  gens: Gen[];
  universes: Universe[];
  up: Record<UpgradeId, number>;
  /** How many of each generator have been bought (prices grow with it). */
  bought: Record<GenKind, number>;
  /** Totals kept for the screen and the tests. */
  stats: { clicks: number; raised: number; made: number; faded: number; spent: number; founded: number };
}

export function createField(): Field {
  return {
    t: 0,
    cells: new Float64Array(SIZE * SIZE),
    gens: [],
    universes: [],
    up: { power: 0, reach: 0, halfLife: 0 },
    bought: { seed: 0, weaver: 0, loom: 0 },
    stats: { clicks: 0, raised: 0, made: 0, faded: 0, spent: 0, founded: 0 },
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
/** What a universe's milestones do, one effect at a time. */
function effects(u: Universe): MilestoneEffect[] {
  const all = GAMES[u.game].milestones;
  return u.milestones.map((id) => all[id]).filter((m): m is MilestoneEffect => !!m);
}

/** Whether a milestone somewhere on the field has opened this. */
export const opened = (f: Field, what: 'loom' | 'large') => f.universes.some((u) => effects(u).some((m) => m.opens === what));

/** How much milestones slow entropy: each universe's that reached one counts. */
export function slowedBy(f: Field): number {
  let k = 1;
  for (const u of f.universes) for (const m of effects(u)) if (m.halfLife) k *= m.halfLife;
  return k;
}

export const halfLife = (f: Field) => HALF_LIFE * 1.5 ** f.up.halfLife * slowedBy(f);

// ---- Universes running on their own (D-051) ----

/** How far its game has got: for Burn-In, the most rounds held in one run. */
export const depthOf = (u: Universe): number => (u.game === 'burn-in' ? (u.play?.best ?? 0) : 0);

/**
 * Whether a universe runs on its own: its game has been played far enough, and
 * the run it keeps has got somewhere (a universe from before Burn-In keeps the
 * milestone but starts its game afresh).
 */
export function runsOnItsOwn(u: Universe): boolean {
  const auto = GAMES[u.game].auto;
  return !!auto && u.milestones.includes(auto.after) && depthOf(u) > 0;
}

/** What it held before it ran on its own: founding and milestones. */
export const baseOf = (u: Universe): number => u.value - u.glow;

/** The most it can grow on its own, all told, at the depth its game has reached. */
export const glowCap = (u: Universe): number => (runsOnItsOwn(u) ? baseOf(u) * GLOW.perRound * depthOf(u) : 0);

/** What it grows on its own each second, while under its ceiling. */
export const glowRate = (u: Universe): number => (runsOnItsOwn(u) && u.glow < glowCap(u) ? (baseOf(u) * GLOW.perHour) / 3600 : 0);

// ---- Reading the field ----

/** All the loose structure on the field, out in the open, where entropy reaches it. */
export function total(f: Field): number {
  let s = 0;
  for (let i = 0; i < f.cells.length; i++) s += f.cells[i]!;
  return s;
}

/** What a universe's reservoir can shelter. */
export function capacity(u: Universe): number {
  let k = UNIVERSE.shelter;
  for (const m of effects(u)) if (m.shelter) k *= m.shelter;
  return u.value * k;
}

/** Structure sheltered in all the reservoirs. */
export function storedTotal(f: Field): number {
  let s = 0;
  for (const u of f.universes) s += u.stored;
  return s;
}

/** Everything that can be spent: loose on the field and sheltered in reservoirs. */
export function spendable(f: Field): number {
  return total(f) + storedTotal(f);
}

/** Universes whose centre is within r of (x, y): their reservoirs pay for things there. */
const near = (f: Field, x: number, y: number, r: number) => f.universes.filter((u) => (u.x - x) ** 2 + (u.y - y) ** 2 <= r * r);

/** What can pay for something at (x, y): loose structure within reach, and the reservoirs of universes within reach. */
export function nearSum(f: Field, x: number, y: number, r = PAY_RADIUS): number {
  let s = localSum(f, x, y, r);
  for (const u of near(f, x, y, r)) s += u.stored;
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
  for (const u of f.universes) s += u.value * UNIVERSE.radiance;
  return s;
}

/** Structure held in universes: the floor that can't be lost. */
export function heldTotal(f: Field): number {
  let s = 0;
  for (const u of f.universes) s += u.value;
  return s;
}

/** Structure entropy takes each second, at the field's present state. */
export function fadingPerSec(f: Field): number {
  return total(f) * (Math.LN2 / halfLife(f));
}

// ---- Paying ----

/** Takes amount from the cells and reservoirs within r of (x, y), each in proportion to what it holds. */
function payLocal(f: Field, x: number, y: number, r: number, amount: number): void {
  const have = nearSum(f, x, y, r);
  const keep = have > 0 ? Math.max(0, 1 - amount / have) : 0;
  for (const u of near(f, x, y, r)) u.stored *= keep;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r || !inField(x + dx, y + dy)) continue;
      f.cells[index(x + dx, y + dy)]! *= keep;
    }
  }
  f.stats.spent += amount;
}

/** Takes amount from the whole field, reservoirs included, each in proportion to what it holds. */
function payAll(f: Field, amount: number): void {
  const have = spendable(f);
  const keep = have > 0 ? Math.max(0, 1 - amount / have) : 0;
  for (let i = 0; i < f.cells.length; i++) f.cells[i]! *= keep;
  for (const u of f.universes) u.stored *= keep;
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

export const GENS = { seed: SEED, weaver: WEAVER, loom: LOOM } as const;

export function genPrice(f: Field, kind: GenKind): number {
  const g = GENS[kind];
  return g.price * g.growth ** f.bought[kind];
}

export function seedCount(f: Field): number {
  return f.gens.filter((g) => g.kind === 'seed').length;
}

/** Whether this kind of generator can be placed at all yet. */
export function genOpen(f: Field, kind: GenKind): boolean {
  if (kind === 'loom') return opened(f, 'loom');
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
  const have = inField(x, y) ? nearSum(f, x, y) : 0;
  const no = (reason: string): Quote => ({ ok: false, reason, price, have });
  if (!inField(x, y)) return no('Outside the field.');
  if (!genOpen(f, kind)) return no(kind === 'loom' ? 'Opens once a chip of chips is sealed in Burn-In.' : `Opens once ${WEAVER.opensAt} seeds stand on the field.`);
  if (genAt(f, x, y)) return no('Something already stands here.');
  if (universeAt(f, x, y)) return no('A universe stands here.');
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
  const have = spendable(f);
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

// ---- Universes ----

const inDisc = (dx: number, dy: number, r: number) => dx * dx + dy * dy <= r * r;

/** The universe whose region covers (x, y), if any. */
export const universeAt = (f: Field, x: number, y: number) => f.universes.find((u) => inDisc(x - u.x, y - u.y, u.r));

/** Whether founding is open yet. */
export function foundOpen(f: Field): boolean {
  return f.universes.length > 0 || seedCount(f) >= UNIVERSE.opensAt;
}

/** The game a region of this radius hosts: size picks the game. */
export function gameFor(r: number): GameId | null {
  if (r === UNIVERSE.radius) return 'burn-in';
  if (r === LARGE.radius) return 'unwritten';
  return null;
}

/** Loose structure a region of this radius needs inside it. */
export const leastFor = (r: number): number => (r === LARGE.radius ? LARGE.least : UNIVERSE.least);

export interface FoundQuote extends Result {
  r: number;
  /** Loose structure inside the region: what the universe would hold. */
  value: number;
  least: number;
  /** What holding it costs, paid from the ring around it. */
  premium: number;
  /** Loose structure in that ring. */
  have: number;
}

function ringSum(f: Field, x: number, y: number, r: number): number {
  const out = r + UNIVERSE.ring;
  let s = 0;
  for (let dy = -out; dy <= out; dy++) {
    for (let dx = -out; dx <= out; dx++) {
      if (inDisc(dx, dy, r) || !inDisc(dx, dy, out) || !inField(x + dx, y + dy)) continue;
      s += f.cells[index(x + dx, y + dy)]!;
    }
  }
  return s;
}

export function quoteFound(f: Field, x: number, y: number, r: number = UNIVERSE.radius): FoundQuote {
  const inside = x - r >= 0 && y - r >= 0 && x + r < SIZE && y + r < SIZE;
  const value = inside ? localSum(f, x, y, r) : 0;
  const premium = value * UNIVERSE.premium;
  const have = inside ? ringSum(f, x, y, r) : 0;
  const base = { r, value, least: leastFor(r), premium, have };
  const no = (reason: string): FoundQuote => ({ ok: false, reason, ...base });
  if (!inField(x, y)) return no('Outside the field.');
  if (!foundOpen(f)) return no(`Opens once ${UNIVERSE.opensAt} seeds stand on the field.`);
  if (!inside) return no('Too near the edge of the field.');
  if (f.universes.some((u) => inDisc(x - u.x, y - u.y, r + u.r + 1))) return no('Too near another universe.');
  if (f.gens.some((g) => inDisc(g.x - x, g.y - y, r))) return no('Automata stand where it would go.');
  if (gameFor(r) === null) return no('Nothing can live in a pocket this size yet.');
  if (r === LARGE.radius && !opened(f, 'large')) return no('A pocket this size opens with Burn-In\'s final forecast.');
  if (value < leastFor(r)) return no('Not enough structure here for a pocket to form.');
  if (have < premium) return no('Not enough structure around it to hold it.');
  return { ok: true, ...base };
}

/** Founds a universe at (x, y): binds the structure inside, pays the premium from around it. */
export function found(f: Field, x: number, y: number, r: number = UNIVERSE.radius): FoundQuote {
  const q = quoteFound(f, x, y, r);
  if (!q.ok) return q;
  // The premium, from the ring, each cell in proportion to what it holds.
  const keep = Math.max(0, 1 - q.premium / q.have);
  const out = r + UNIVERSE.ring;
  for (let dy = -out; dy <= out; dy++) {
    for (let dx = -out; dx <= out; dx++) {
      if (inDisc(dx, dy, r) || !inDisc(dx, dy, out) || !inField(x + dx, y + dy)) continue;
      f.cells[index(x + dx, y + dy)]! *= keep;
    }
  }
  f.stats.spent += q.premium;
  // What was loose inside is bound now.
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inDisc(dx, dy, r)) f.cells[index(x + dx, y + dy)] = 0;
  f.universes.push({ x, y, r, value: q.value, glow: 0, stored: 0, game: gameFor(r)!, milestones: [], play: null });
  f.stats.founded += 1;
  return q;
}

/**
 * A milestone reached in a universe's game. Pays once per universe; returns
 * whether it was new.
 */
export function reachMilestone(f: Field, u: Universe, id: string): boolean {
  const m = GAMES[u.game].milestones[id];
  if (!m || u.milestones.includes(id) || !f.universes.includes(u)) return false;
  u.milestones.push(id);
  if (m.growth) {
    // Growth scales all it holds, so what it grew on its own keeps its share.
    u.value *= 1 + m.growth;
    u.glow *= 1 + m.growth;
  }
  return true;
}

// ---- Time ----

const scratch = { buf: new Float64Array(SIZE * SIZE) };

/** Moves the field on by dt seconds: generators make, entropy fades and spreads. */
export function step(f: Field, dt: number): void {
  if (!(dt > 0)) return;
  const cells = f.cells;

  // Looms grow the weavers within their reach...
  for (const l of f.gens) {
    if (l.kind !== 'loom') continue;
    for (const w of f.gens) {
      if (w.kind !== 'weaver') continue;
      const dx = w.x - l.x;
      const dy = w.y - l.y;
      if (dx * dx + dy * dy <= LOOM.reach * LOOM.reach) w.n += l.n * LOOM.rate * dt;
    }
  }

  // ...and weavers grow the seeds within theirs.
  for (const w of f.gens) {
    if (w.kind !== 'weaver') continue;
    for (const s of f.gens) {
      if (s.kind !== 'seed') continue;
      const dx = s.x - w.x;
      const dy = s.y - w.y;
      if (dx * dx + dy * dy <= WEAVER.reach * WEAVER.reach) s.n += w.n * WEAVER.rate * dt;
    }
  }

  // Entropy: loose structure fades...
  const lambda = Math.LN2 / halfLife(f);
  const keep = Math.exp(-lambda * dt);
  let faded = 0;
  for (let i = 0; i < cells.length; i++) {
    const was = cells[i]!;
    const now = was * keep;
    cells[i] = now;
    faded += was - now;
  }
  f.stats.faded += faded;

  // What sources raise during the step, less what fades of it before the
  // step ends: (1 - keep) / (lambda dt) of it. Exact for any dt, so a long
  // step (catching up time away) settles where many short ones do.
  const net = (1 - keep) / (lambda * dt);

  // Seeds raise structure around themselves.
  const taps = kernel(SEED.radius);
  for (const g of f.gens) {
    if (g.kind !== 'seed') continue;
    f.stats.made += deposit(f, g.x, g.y, g.n * SEED.rate * dt * net, taps);
  }

  // Universes that run on their own grow, up to the ceiling their game has reached
  // (linear to a cap: exact for any step)...
  for (const u of f.universes) {
    const grow = Math.min(glowRate(u) * dt, Math.max(0, glowCap(u) - u.glow));
    u.glow += grow;
    u.value += grow;
  }

  // ...and radiate: into their reservoirs first, then, once full, onto the field around them...
  for (const u of f.universes) {
    const make = u.value * UNIVERSE.radiance * dt;
    const into = Math.min(make, Math.max(0, capacity(u) - u.stored));
    u.stored += into;
    f.stats.made += into + (make > into ? deposit(f, u.x, u.y, (make - into) * net, kernel(u.r + UNIVERSE.glowReach)) : 0);
    // ...and take in loose structure that drifts into their region, while there is room.
    const room = capacity(u) - u.stored;
    if (room <= 0) continue;
    let inside = 0;
    for (let dy = -u.r; dy <= u.r; dy++) for (let dx = -u.r; dx <= u.r; dx++) if (inDisc(dx, dy, u.r)) inside += cells[index(u.x + dx, u.y + dy)]!;
    if (inside <= 0) continue;
    const take = Math.min(1, room / inside);
    for (let dy = -u.r; dy <= u.r; dy++) for (let dx = -u.r; dx <= u.r; dx++) if (inDisc(dx, dy, u.r)) cells[index(u.x + dx, u.y + dy)]! *= 1 - take;
    u.stored += inside * take;
  }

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
    universes: f.universes.map((u) => ({ ...u, milestones: [...u.milestones], play: u.play ? structuredClone(u.play) : null })),
    up: { ...f.up },
    bought: { ...f.bought },
    stats: { ...f.stats },
  };
}
