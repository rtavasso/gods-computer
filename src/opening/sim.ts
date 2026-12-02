// The field's rules, scenes 2 to 4 of the script: structure grown by hand
// erodes from its edges, generators throw loose specks, condensers pull loose
// structure into a held patch, and the first universe takes everything.
// After the opening (D-053): condensers press Rings into Liquid, gardens'
// milestones pay the field, and universes come in sizes.
// Pure data and a fixed step, no DOM, so tests and samples run it headless.
import * as N from './numbers.ts';

export const EMPTY = 0;
export const FREE = 1;
export const HELD = 2;
/** A held slot a swirling cell is on its way to. Blocks growth, counts as nothing. */
export const RESERVED = 3;

/** Cell textures: loose (Grain), held tier 1 (Rings), held tier 2 (Liquid). The universe has its own. */
export const GRAIN = 0;
export const LIQUID = 1;
export const RINGS = 2;

/** A small universe plays a garden; a large one plays Burn-In. */
export type MachineKind = 'gen' | 'cond' | 'universe' | 'large';
export type UniverseKind = 'universe' | 'large';

export function isUniverse(kind: MachineKind): kind is UniverseKind {
  return kind === 'universe' || kind === 'large';
}

export interface Machine {
  id: number;
  kind: MachineKind;
  x: number;
  y: number;
  level: number;
  /** Cells it costs to build, and cells that have arrived. Built when got >= need. */
  need: number;
  got: number;
  /** Fractional emit or pull carried between steps. */
  acc: number;
  /** Condenser: offsets before this one are known to be full. */
  fill: number;
  /** Condenser: swirling cells on their way in. */
  inflight: number;
  /** Universe: how ordered it looks, 0 to 1, from the game inside. */
  order: number;
  /** Condenser: PRESS bought, and the fractional fold carried between steps. */
  press: boolean;
  pressAcc: number;
  /** Universe: its garden is a quarter grown, so generators near it throw faster. */
  glow: boolean;
}

export type MoteKind = 'emit' | 'swirl' | 'pay' | 'fold';

export interface Mote {
  kind: MoteKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Seconds since it set off; below zero it waits at its start. */
  t: number;
  dur: number;
  /** Texture of the cell it carries. */
  tex: number;
  /** Machine it is headed for, or -1. */
  target: number;
  /** Swirl: the cell index it settles in. */
  slot: number;
  /** Swirl and funnel: turns about the target. */
  spin: number;
  /** Pay: the structure it carries (a Liquid cell carries more than one). */
  worth?: number;
}

export interface Seen {
  loose: boolean;
  recipes: boolean;
  condenser: boolean;
  held: boolean;
  prompt: boolean;
  /** The first universe's game has been played: more universes are offered. */
  more: boolean;
}

/** What gardens' milestones have opened, once each. */
export interface Unlocked {
  tier2: boolean;
  reach96: boolean;
  large: boolean;
}

/** A milestone just reached, for the interface to tell. */
export type News = { kind: 'glow'; id: number } | { kind: 'tier2' } | { kind: 'reach' } | { kind: 'large' };

export interface Funnel {
  /** Cell indices still to be drawn in, nearest first. */
  queue: number[];
  next: number;
  acc: number;
  rate: number;
}

export interface Fx {
  settle: number;
  built: number;
  landed: number;
  pressed: number;
}

export interface Bought {
  gen: number;
  cond: number;
  universe: number;
  large: number;
  press: number;
  /** Seeds paid for, after the guided segment. */
  seeds: number;
}

export interface Sim {
  readonly w: number;
  readonly h: number;
  state: Uint8Array;
  tex: Uint8Array;
  /** Held cells: the condenser that holds them. `held` counts structure, so a Liquid cell counts for several. */
  owner: Int16Array;
  /** Cells nothing may grow on (under the universe). */
  wall: Uint8Array;
  free: number;
  held: number;
  machines: Machine[];
  motes: Mote[];
  nextId: number;
  rng: number;
  t: number;
  hand: { x: number; y: number; down: boolean; acc: number };
  seen: Seen;
  bought: Bought;
  unlocked: Unlocked;
  news: News[];
  funnel: Funnel | null;
  /** Bounding box of every non-empty cell (inclusive), or minX > maxX when empty. */
  box: { minX: number; minY: number; maxX: number; maxY: number };
  fx: Fx;
}

/** Offsets within MAX_REACH sorted by distance: the order a held patch fills in. */
export const SLOTS: readonly { dx: number; dy: number; d: number }[] = (() => {
  const out: { dx: number; dy: number; d: number }[] = [];
  const r = N.MAX_REACH_2;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= r && d >= N.CORE_R) out.push({ dx, dy, d });
    }
  // ties broken by angle, so a patch grows evenly round
  out.sort((a, b) => a.d - b.d || Math.atan2(a.dy, a.dx) - Math.atan2(b.dy, b.dx));
  return out;
})();

export function createSim(seed = 1, w = N.WORLD_W, h = N.WORLD_H): Sim {
  return {
    w,
    h,
    state: new Uint8Array(w * h),
    tex: new Uint8Array(w * h),
    owner: new Int16Array(w * h).fill(-1),
    wall: new Uint8Array(w * h),
    free: 0,
    held: 0,
    machines: [],
    motes: [],
    nextId: 1,
    rng: (seed >>> 0) || 1,
    t: 0,
    hand: { x: w >> 1, y: h >> 1, down: false, acc: 0 },
    seen: { loose: false, recipes: false, condenser: false, held: false, prompt: false, more: false },
    bought: { gen: 0, cond: 0, universe: 0, large: 0, press: 0, seeds: 0 },
    unlocked: { tier2: false, reach96: false, large: false },
    news: [],
    funnel: null,
    box: { minX: w, minY: h, maxX: -1, maxY: -1 },
    fx: { settle: 0, built: 0, landed: 0, pressed: 0 },
  };
}

/** mulberry32 on the sim's own state, so a seeded run replays exactly. */
export function rand(sim: Sim): number {
  let a = (sim.rng = (sim.rng + 0x6d2b79f5) >>> 0);
  a = Math.imul(a ^ (a >>> 15), a | 1);
  a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}

// ---- machines ---------------------------------------------------------------

export function isBuilt(m: Machine): boolean {
  return m.got >= m.need;
}

export function reach(m: Machine): number {
  return Math.min(N.MAX_REACH_2, N.REACH_BASE + N.REACH_UP * m.level);
}

/** How far a condenser may be upgraded to reach: further once a garden is three quarters grown. */
export function reachCap(sim: Sim): number {
  return sim.unlocked.reach96 ? N.MAX_REACH_2 : N.MAX_REACH;
}

export function genRate(m: Machine): number {
  return N.GEN_RATE * N.GEN_RATE_UP ** m.level;
}

/** A generator near a universe whose garden is a quarter grown throws faster. */
export function genBoost(sim: Sim, g: Machine): number {
  for (const u of sim.machines)
    if (u.kind === 'universe' && u.glow && Math.hypot(u.x - g.x, u.y - g.y) <= N.GLOW_R) return N.GLOW_GEN;
  return 1;
}

export function machineR(kind: MachineKind): number {
  return kind === 'gen' ? N.GEN_R : kind === 'cond' ? N.COND_R : kind === 'large' ? N.LARGE_R : N.UNIVERSE_R;
}

/** The first universe of all takes everything (the opening); every later one has a price. */
function firstUniverse(sim: Sim): boolean {
  return !sim.machines.some((m) => isUniverse(m.kind));
}

export function cost(sim: Sim, kind: MachineKind): number {
  if (kind === 'gen') return Math.round(N.GEN_COST * N.COST_GROWTH ** sim.bought.gen);
  if (kind === 'cond') return Math.round(N.COND_COST * N.COST_GROWTH ** sim.bought.cond);
  if (kind === 'large') return Math.round(N.LARGE_COST * N.UNIVERSE_GROWTH ** sim.bought.large);
  if (firstUniverse(sim)) return Math.max(1, sim.free + sim.held);
  return Math.round(N.SMALL_COST * N.UNIVERSE_GROWTH ** Math.max(0, sim.bought.universe - 1));
}

/** A recipe's price as the panel shows it. */
export function priceLabel(sim: Sim, kind: MachineKind): string {
  return kind === 'universe' && firstUniverse(sim) ? 'ALL' : String(cost(sim, kind));
}

export function upgradeCost(m: Machine): number {
  if (m.kind === 'universe') return Math.round(N.SEEDS_UP_COST * N.SEEDS_UP_GROWTH ** m.level);
  return Math.round(N.UPGRADE_COST * N.UPGRADE_GROWTH ** m.level);
}

/** Whether a machine has an upgrade left: RATE+, REACH+ up to the cap, or a small universe's SEEDS+. */
export function canUpgrade(m: Machine, sim: Sim): boolean {
  if (!isBuilt(m) || m.kind === 'large') return false;
  if (m.kind === 'cond') return reach(m) + N.REACH_UP <= reachCap(sim);
  if (m.kind === 'universe') return m.level < N.SEEDS_UP_MAX;
  return true;
}

/** How far a seed planted in this universe makes the ground fertile. */
export function seedReach(u: Machine): number {
  return N.SEED_REACH + N.SEED_REACH_UP * u.level;
}

export function pressCost(sim: Sim): number {
  return Math.round(N.PRESS_COST * N.PRESS_GROWTH ** sim.bought.press);
}

/** Whether PRESS is on offer for this condenser: tier 2 is open and it doesn't press yet. */
export function canPress(sim: Sim, m: Machine): boolean {
  return m.kind === 'cond' && isBuilt(m) && sim.unlocked.tier2 && !m.press;
}

/** The first small universe (the opening's). */
export function universe(sim: Sim): Machine | null {
  return sim.machines.find((m) => m.kind === 'universe') ?? null;
}

export function universes(sim: Sim): Machine[] {
  return sim.machines.filter((m) => isUniverse(m.kind));
}

/** Recipes the player has been shown: generator, then condenser, then the universe, then the large one. */
export function recipes(sim: Sim): MachineKind[] {
  const out: MachineKind[] = [];
  if (sim.seen.recipes) out.push('gen');
  if (sim.seen.condenser) out.push('cond');
  if (firstUniverse(sim) ? sim.seen.prompt : sim.seen.more) out.push('universe');
  if (sim.unlocked.large) out.push('large');
  return out;
}

export function canAfford(sim: Sim, kind: MachineKind): boolean {
  if (kind === 'universe' && firstUniverse(sim)) return sim.seen.prompt && sim.free + sim.held > 0;
  return sim.free + sim.held >= cost(sim, kind);
}

/** What a held or loose cell is worth: a Liquid cell held is worth several. */
export function worthAt(sim: Sim, i: number): number {
  return sim.state[i] === HELD && sim.tex[i] === LIQUID ? N.LIQUID_WORTH : 1;
}

export function machineAt(sim: Sim, x: number, y: number, slack = 1): Machine | null {
  let best: Machine | null = null;
  let bd = Infinity;
  for (const m of sim.machines) {
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= machineR(m.kind) + slack && d < bd) {
      best = m;
      bd = d;
    }
  }
  return best;
}

/** Whether a machine of this kind fits here: inside the world, clear of the others. */
export function canPlace(sim: Sim, kind: MachineKind, x: number, y: number): boolean {
  const r = machineR(kind);
  if (x < r + 2 || y < r + 2 || x >= sim.w - r - 2 || y >= sim.h - r - 2) return false;
  for (const m of sim.machines) if (Math.hypot(m.x - x, m.y - y) < r + machineR(m.kind) + 2) return false;
  return true;
}

// ---- cells ------------------------------------------------------------------

function grow(sim: Sim, x: number, y: number): void {
  const b = sim.box;
  if (x < b.minX) b.minX = x;
  if (x > b.maxX) b.maxX = x;
  if (y < b.minY) b.minY = y;
  if (y > b.maxY) b.maxY = y;
}

/** The built condenser whose reach covers this cell, nearest first, or null. */
export function holderAt(sim: Sim, x: number, y: number): Machine | null {
  let best: Machine | null = null;
  let bd = Infinity;
  for (const m of sim.machines) {
    if (m.kind !== 'cond' || !isBuilt(m)) continue;
    const d = Math.hypot(m.x - x, m.y - y);
    if (d <= reach(m) && d < bd) {
      best = m;
      bd = d;
    }
  }
  return best;
}

function setHeld(sim: Sim, i: number, owner: number): void {
  if (sim.state[i] === FREE) sim.free--;
  if (sim.state[i] === HELD) sim.held -= worthAt(sim, i);
  sim.held++;
  sim.state[i] = HELD;
  sim.tex[i] = RINGS;
  sim.owner[i] = owner;
  grow(sim, i % sim.w, (i / sim.w) | 0);
}

/**
 * Add one cell. Inside a condenser's reach it holds (hand-grown structure
 * only); anywhere else it is free and will erode.
 */
export function addCell(sim: Sim, x: number, y: number, tex: number, mayHold = true): boolean {
  if (x < 0 || y < 0 || x >= sim.w || y >= sim.h) return false;
  const i = y * sim.w + x;
  if (sim.state[i] !== EMPTY || sim.wall[i]) return false;
  const holder = mayHold ? holderAt(sim, x, y) : null;
  // the condenser's own core stays clear
  if (holder && Math.hypot(x - holder.x, y - holder.y) < N.CORE_R) return false;
  if (holder) {
    setHeld(sim, i, holder.id);
    holder.fill = 0;
    sim.fx.settle++;
    return true;
  }
  sim.state[i] = FREE;
  sim.tex[i] = tex;
  sim.owner[i] = -1;
  sim.free++;
  grow(sim, x, y);
  return true;
}

function removeCell(sim: Sim, i: number): void {
  const s = sim.state[i];
  if (s === FREE) sim.free--;
  else if (s === HELD) {
    sim.held -= worthAt(sim, i);
    const o = sim.machines.find((m) => m.id === sim.owner[i]);
    if (o) o.fill = 0;
  }
  sim.state[i] = EMPTY;
  sim.owner[i] = -1;
}

function occupied(sim: Sim, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < sim.w && y < sim.h && sim.state[y * sim.w + x] !== EMPTY;
}

function hasNeighbour(sim: Sim, x: number, y: number): boolean {
  return occupied(sim, x - 1, y) || occupied(sim, x + 1, y) || occupied(sim, x, y - 1) || occupied(sim, x, y + 1);
}

function neighbours(sim: Sim, x: number, y: number): number {
  return (
    (occupied(sim, x - 1, y) ? 1 : 0) + (occupied(sim, x + 1, y) ? 1 : 0) + (occupied(sim, x, y - 1) ? 1 : 0) + (occupied(sim, x, y + 1) ? 1 : 0)
  );
}

/** Grow into the snuggest gap at or around (x, y), so hand-grown blobs stay round rather than spiky. */
function nestle(sim: Sim, x: number, y: number, tex: number): boolean {
  let bx = -1;
  let by = -1;
  let best = 0;
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const qx = x + dx;
      const qy = y + dy;
      if (qx < 0 || qy < 0 || qx >= sim.w || qy >= sim.h) continue;
      const i = qy * sim.w + qx;
      if (sim.state[i] !== EMPTY || sim.wall[i]) continue;
      const n = neighbours(sim, qx, qy) + rand(sim) * 0.9;
      if (n > best) {
        best = n;
        bx = qx;
        by = qy;
      }
    }
  return best >= 1 && addCell(sim, bx, by, tex);
}

/**
 * Grow n cells by hand around (cx, cy). Each picks a point in the hand's
 * radius: on structure it walks outward to the first gap; in empty space next
 * to structure it fills there; in open space it walks in toward the cursor
 * and fills just outside whatever it meets. With nothing near, it plants a
 * speck under the cursor.
 */
export function growAt(sim: Sim, cx: number, cy: number, n: number): number {
  let added = 0;
  for (let k = 0; k < n; k++) {
    let done = false;
    for (let attempt = 0; attempt < 6 && !done; attempt++) {
      const a = rand(sim) * Math.PI * 2;
      const r = Math.sqrt(rand(sim)) * N.HAND_R;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const px = Math.round(cx + ux * r);
      const py = Math.round(cy + uy * r);
      if (occupied(sim, px, py)) {
        for (let s = 1; s < 40; s++) {
          const qx = Math.round(px + ux * s);
          const qy = Math.round(py + uy * s);
          if (qx < 0 || qy < 0 || qx >= sim.w || qy >= sim.h) break;
          if (!occupied(sim, qx, qy)) {
            done = nestle(sim, qx, qy, GRAIN);
            break;
          }
        }
      } else if (hasNeighbour(sim, px, py)) {
        done = nestle(sim, px, py, GRAIN);
      } else {
        let lx = px;
        let ly = py;
        for (let s = r - 1; s >= 0; s--) {
          const qx = Math.round(cx + ux * s);
          const qy = Math.round(cy + uy * s);
          if (occupied(sim, qx, qy)) {
            done = nestle(sim, lx, ly, GRAIN);
            break;
          }
          lx = qx;
          ly = qy;
        }
      }
    }
    if (!done) {
      // nothing near: a speck under the cursor
      const x = Math.round(cx);
      const y = Math.round(cy);
      if (addCell(sim, x, y, GRAIN)) {
        done = true;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
        for (let j = 0; j < 2; j++) {
          const d = dirs[Math.floor(rand(sim) * 4)] ?? dirs[0];
          addCell(sim, x + d[0], y + d[1], GRAIN);
        }
      }
    }
    if (done) added++;
  }
  return added;
}

/** Press: a burst of cells at once. Holding goes on growing in step(). */
export function press(sim: Sim, x: number, y: number): void {
  sim.hand.x = x;
  sim.hand.y = y;
  sim.hand.down = true;
  growAt(sim, x, y, N.CLICK_BURST);
}

export function release(sim: Sim): void {
  sim.hand.down = false;
  sim.hand.acc = 0;
}

// ---- the step ---------------------------------------------------------------

/** Free cells with an empty side (or the world's edge) wear away. */
function erode(sim: Sim, dt: number): void {
  // a cell with more open sides goes sooner: specks vanish, blobs wear down
  const p = [0, 1, 2, 3, 4].map((k) => 1 - Math.exp(-N.ERODE_RATE * k ** N.ERODE_EXPOSURE * dt));
  const { w, h, state } = sim;
  const b = sim.box;
  if (b.minX > b.maxX) return;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  const doomed: number[] = [];
  for (let y = b.minY; y <= b.maxY; y++) {
    const row = y * w;
    for (let x = b.minX; x <= b.maxX; x++) {
      const i = row + x;
      const s = state[i];
      if (!s) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (s !== FREE) continue;
      const open =
        (x === 0 || !state[i - 1] ? 1 : 0) +
        (x === w - 1 || !state[i + 1] ? 1 : 0) +
        (y === 0 || !state[i - w] ? 1 : 0) +
        (y === h - 1 || !state[i + w] ? 1 : 0);
      if (open && rand(sim) < (p[open] ?? 1)) doomed.push(i);
    }
  }
  for (const i of doomed) removeCell(sim, i);
  b.minX = minX;
  b.minY = minY;
  b.maxX = maxX;
  b.maxY = maxY;
}

/** The next empty slot in a condenser's reach, or -1 when its patch is full. */
export function nextSlot(sim: Sim, c: Machine): number {
  const r = reach(c);
  for (let k = c.fill; k < SLOTS.length; k++) {
    const s = SLOTS[k];
    if (!s || s.d > r) break;
    const x = c.x + s.dx;
    const y = c.y + s.dy;
    if (x < 0 || y < 0 || x >= sim.w || y >= sim.h) continue;
    const i = y * sim.w + x;
    if (sim.state[i] === EMPTY && !sim.wall[i]) {
      c.fill = k;
      return i;
    }
  }
  return -1;
}

/** How many more cells a condenser's patch can take. */
export function room(sim: Sim, c: Machine): number {
  const r = reach(c);
  let n = 0;
  for (let k = c.fill; k < SLOTS.length; k++) {
    const s = SLOTS[k];
    if (!s || s.d > r) break;
    const x = c.x + s.dx;
    const y = c.y + s.dy;
    if (x < 0 || y < 0 || x >= sim.w || y >= sim.h) continue;
    const i = y * sim.w + x;
    if (sim.state[i] === EMPTY && !sim.wall[i]) n++;
  }
  return n;
}

/** A condenser draws loose cells near it into a swirl that settles as held structure. */
function pull(sim: Sim, c: Machine, dt: number): void {
  let left = room(sim, c);
  if (left <= 0 && c.press) {
    // full: fold Rings into Liquid to make room, about PRESS_HZ times a second
    c.pressAcc += N.PRESS_HZ * dt;
    while (c.pressAcc >= 1) {
      c.pressAcc -= 1;
      if (!fold(sim, c, true)) {
        c.pressAcc = 0;
        break;
      }
    }
    left = room(sim, c);
  } else c.pressAcc = 0;
  if (left <= 0) {
    c.acc = 0;
    return;
  }
  const P = reach(c) + N.PULL_EXTRA;
  const x0 = Math.max(0, c.x - P);
  const x1 = Math.min(sim.w - 1, c.x + P);
  const y0 = Math.max(0, c.y - P);
  const y1 = Math.min(sim.h - 1, c.y + P);
  const near: number[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * sim.w + x;
      if (sim.state[i] === FREE && (x - c.x) ** 2 + (y - c.y) ** 2 <= P * P) near.push(i);
    }
  if (near.length === 0) {
    c.acc = 0;
    return;
  }
  c.acc += Math.min(near.length * N.PULL_RATE, N.PULL_CAP) * dt;
  let k = Math.min(Math.floor(c.acc), near.length, left);
  c.acc -= Math.floor(c.acc);
  while (k-- > 0) {
    const j = Math.floor(rand(sim) * near.length);
    const i = near[j];
    near[j] = near[near.length - 1] ?? 0;
    near.pop();
    if (i === undefined) break;
    const slot = nextSlot(sim, c);
    if (slot < 0) break;
    const tex = sim.tex[i] ?? GRAIN;
    removeCell(sim, i);
    sim.state[slot] = RESERVED;
    c.inflight++;
    left--;
    const cx = i % sim.w;
    const cy = (i / sim.w) | 0;
    const r0 = Math.hypot(cx - c.x, cy - c.y);
    sim.motes.push({
      kind: 'swirl',
      x0: cx,
      y0: cy,
      x1: slot % sim.w,
      y1: (slot / sim.w) | 0,
      t: 0,
      dur: 0.7 + r0 / 30 + rand(sim) * 0.3,
      tex,
      target: c.id,
      slot,
      spin: 1,
    });
  }
}

/** Index past the last slot within distance r. */
function slotEnd(r: number): number {
  let lo = 0;
  let hi = SLOTS.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((SLOTS[mid]?.d ?? Infinity) <= r) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function slotCell(sim: Sim, c: Machine, k: number): number {
  const s = SLOTS[k];
  if (!s) return -1;
  const x = c.x + s.dx;
  const y = c.y + s.dy;
  if (x < 0 || y < 0 || x >= sim.w || y >= sim.h) return -1;
  return y * sim.w + x;
}

function ringOf(sim: Sim, c: Machine, i: number): boolean {
  return i >= 0 && sim.state[i] === HELD && sim.owner[i] === c.id && sim.tex[i] === RINGS;
}

/**
 * Press: the five outermost Rings of a condenser's patch fold into the
 * innermost Ring, which turns to Liquid worth six. Nothing is lost; the rim
 * has room again. False when there aren't six Rings to fold.
 */
export function fold(sim: Sim, c: Machine, visual: boolean): boolean {
  const end = slotEnd(reach(c));
  let inner = -1;
  for (let k = 0; k < end && inner < 0; k++) {
    const i = slotCell(sim, c, k);
    if (ringOf(sim, c, i)) inner = i;
  }
  if (inner < 0) return false;
  const outer: number[] = [];
  for (let k = end - 1; k >= 0 && outer.length < N.LIQUID_WORTH - 1; k--) {
    const i = slotCell(sim, c, k);
    if (i !== inner && ringOf(sim, c, i)) outer.push(i);
  }
  if (outer.length < N.LIQUID_WORTH - 1) return false;
  sim.tex[inner] = LIQUID;
  sim.held += N.LIQUID_WORTH - 1;
  const ix = inner % sim.w;
  const iy = (inner / sim.w) | 0;
  for (const i of outer) {
    removeCell(sim, i);
    if (!visual) continue;
    const x = i % sim.w;
    const y = (i / sim.w) | 0;
    sim.motes.push({ kind: 'fold', x0: x, y0: y, x1: ix, y1: iy, t: 0, dur: 0.35 + Math.hypot(x - ix, y - iy) / 160, tex: RINGS, target: c.id, slot: -1, spin: 0 });
  }
  c.fill = 0;
  if (visual) sim.fx.pressed++;
  return true;
}

/**
 * Lay a condenser's patch out afresh holding `worth`: Liquid from the core
 * out, Rings beyond, as pressing leaves it. For time away, where folding one
 * pane at a time would take too long.
 */
function repack(sim: Sim, c: Machine, worth: number): void {
  const end = slotEnd(reach(c));
  for (let k = 0; k < end; k++) {
    const i = slotCell(sim, c, k);
    if (i >= 0 && sim.state[i] === HELD && sim.owner[i] === c.id) removeCell(sim, i);
  }
  const open: number[] = [];
  for (let k = 0; k < end; k++) {
    const i = slotCell(sim, c, k);
    if (i >= 0 && sim.state[i] === EMPTY && !sim.wall[i]) open.push(i);
  }
  const S = open.length;
  const W = Math.min(worth, S * N.LIQUID_WORTH);
  const liquid = W <= S ? 0 : Math.min(S, Math.floor((W - S) / (N.LIQUID_WORTH - 1)));
  const rings = W <= S ? W : S - liquid;
  for (let k = 0; k < liquid + rings; k++) {
    const i = open[k];
    if (i === undefined) break;
    setHeld(sim, i, c.id);
    if (k < liquid) {
      sim.tex[i] = LIQUID;
      sim.held += N.LIQUID_WORTH - 1;
    }
  }
  c.fill = 0;
}

/** A generator throws white motes that land as loose specks. */
function emit(sim: Sim, g: Machine, dt: number): void {
  g.acc += genRate(g) * genBoost(sim, g) * dt;
  while (g.acc >= 1) {
    g.acc -= 1;
    const a = rand(sim) * Math.PI * 2;
    const d = N.THROW_MIN + rand(sim) * (N.THROW_MAX - N.THROW_MIN);
    const x1 = Math.round(g.x + Math.cos(a) * d);
    const y1 = Math.round(g.y + Math.sin(a) * d);
    sim.motes.push({ kind: 'emit', x0: g.x, y0: g.y, x1, y1, t: 0, dur: 0.45 + d / 40, tex: GRAIN, target: g.id, slot: -1, spin: rand(sim) < 0.5 ? -1 : 1 });
  }
}

function land(sim: Sim, m: Mote): void {
  const x = Math.round(m.x1);
  const y = Math.round(m.y1);
  let n = 0;
  if (addCell(sim, x, y, GRAIN, false)) n++;
  for (let k = 0; k < 10 && n < N.MOTE_SPECK; k++) {
    const dx = Math.round((rand(sim) - 0.5) * 3);
    const dy = Math.round((rand(sim) - 0.5) * 3);
    if (hasNeighbour(sim, x + dx, y + dy) && addCell(sim, x + dx, y + dy, GRAIN, false)) n++;
  }
  if (n) sim.fx.landed++;
}

function settle(sim: Sim, m: Mote): void {
  const c = sim.machines.find((q) => q.id === m.target);
  if (c) c.inflight = Math.max(0, c.inflight - 1);
  let slot = m.slot;
  if (slot >= 0 && sim.state[slot] === RESERVED) sim.state[slot] = EMPTY;
  else slot = -1;
  if (!c) return;
  if (slot < 0 || sim.state[slot] !== EMPTY) slot = nextSlot(sim, c);
  if (slot < 0) return;
  setHeld(sim, slot, c.id);
  sim.fx.settle++;
}

function arrive(sim: Sim, m: Mote): void {
  if (m.kind === 'emit') land(sim, m);
  else if (m.kind === 'swirl') settle(sim, m);
  else if (m.kind === 'pay') {
    const target = sim.machines.find((q) => q.id === m.target);
    if (target && target.got < target.need) {
      target.got = Math.min(target.need, target.got + (m.worth ?? 1));
      if (target.got >= target.need) {
        sim.fx.built++;
        if (target.kind === 'gen') sim.seen.condenser = true;
      }
    }
  }
}

function moveMotes(sim: Sim, dt: number): void {
  const motes = sim.motes;
  sim.motes = [];
  const keep: Mote[] = [];
  for (const m of motes) {
    m.t += dt;
    if (m.t >= m.dur) arrive(sim, m);
    else keep.push(m);
  }
  sim.motes = keep.concat(sim.motes);
}

function runFunnel(sim: Sim, dt: number): void {
  const f = sim.funnel;
  const u = universe(sim);
  if (!f || !u) return;
  f.acc += f.rate * dt;
  while (f.acc >= 1 && f.next < f.queue.length) {
    f.acc -= 1;
    const i = f.queue[f.next++];
    if (i === undefined) break;
    const s = sim.state[i];
    if (s !== FREE && s !== HELD) {
      // gone before its turn (worn away): the universe asks one fewer
      u.need = Math.max(u.got, u.need - 1);
      continue;
    }
    const tex = sim.tex[i] ?? GRAIN;
    const worth = worthAt(sim, i);
    removeCell(sim, i);
    const x = i % sim.w;
    const y = (i / sim.w) | 0;
    const r0 = Math.hypot(x - u.x, y - u.y);
    sim.motes.push({ kind: 'pay', x0: x, y0: y, x1: u.x, y1: u.y, t: 0, dur: 0.5 + r0 / 90, tex, target: u.id, slot: -1, spin: 0.75, worth });
  }
  if (f.next >= f.queue.length) {
    sim.funnel = null;
    if (u.got >= u.need) u.got = u.need;
  }
}

function reveal(sim: Sim): void {
  const s = sim.seen;
  if (!s.loose && sim.free >= N.REVEAL_LOOSE) s.loose = true;
  if (!s.recipes && sim.free >= N.REVEAL_RECIPES) s.recipes = s.loose = true;
  if (!s.condenser && sim.bought.gen > 0 && sim.machines.some((m) => m.kind === 'gen' && isBuilt(m))) s.condenser = true;
  if (!s.held && sim.held > 0) s.held = true;
  if (!s.prompt && sim.free + sim.held >= N.UNIVERSE_AT && !universe(sim)) s.prompt = true;
}

/** One fixed step of the field. */
export function step(sim: Sim, dt = N.DT): void {
  sim.t += dt;
  if (sim.hand.down) {
    sim.hand.acc += N.HAND_RATE * dt;
    const n = Math.floor(sim.hand.acc);
    sim.hand.acc -= n;
    if (n > 0) growAt(sim, sim.hand.x, sim.hand.y, n);
  }
  for (const m of sim.machines) {
    if (!isBuilt(m)) continue;
    if (m.kind === 'gen') emit(sim, m, dt);
    else if (m.kind === 'cond') pull(sim, m, dt);
  }
  runFunnel(sim, dt);
  moveMotes(sim, dt);
  erode(sim, dt);
  reveal(sim);
  milestones(sim);
}

/**
 * A garden's milestones, on how much of its disc is grown (its universe's
 * order): a quarter makes it glow, so generators near it throw faster; a half
 * opens tier 2, three quarters a longer reach, full the large universe. The
 * glow is each universe's own; the rest happen once.
 */
export function milestones(sim: Sim): void {
  for (const u of sim.machines) {
    if (u.kind !== 'universe' || !isBuilt(u)) continue;
    if (!u.glow && u.order >= N.MILESTONE_GLOW) {
      u.glow = true;
      sim.news.push({ kind: 'glow', id: u.id });
    }
    const k = sim.unlocked;
    if (!k.tier2 && u.order >= N.MILESTONE_TIER2) {
      k.tier2 = true;
      sim.news.push({ kind: 'tier2' });
    }
    if (!k.reach96 && u.order >= N.MILESTONE_REACH) {
      k.reach96 = true;
      sim.news.push({ kind: 'reach' });
    }
    if (!k.large && u.order >= N.MILESTONE_LARGE) {
      k.large = true;
      sim.news.push({ kind: 'large' });
    }
  }
}

// ---- buying -----------------------------------------------------------------

/**
 * Spend structure toward (tx, ty): loose cells nearest the spot first, then
 * held cells from the outside of each patch in. Each flies to the target as a
 * mote; a machine is built as they arrive.
 */
export function spend(sim: Sim, amount: number, tx: number, ty: number, target: number): boolean {
  if (amount <= 0) return true;
  if (sim.free + sim.held < amount) return false;
  const b = sim.box;
  const free: { i: number; d: number }[] = [];
  const held: { i: number; d: number }[] = [];
  const owners = new Map<number, Machine>();
  for (const m of sim.machines) owners.set(m.id, m);
  // Rings before Liquid, each from the outside of its patch in
  const FAR = (sim.w + sim.h) ** 2;
  for (let y = b.minY; y <= b.maxY; y++)
    for (let x = b.minX; x <= b.maxX; x++) {
      const i = y * sim.w + x;
      const s = sim.state[i];
      if (s === FREE) free.push({ i, d: (x - tx) ** 2 + (y - ty) ** 2 });
      else if (s === HELD) {
        const o = owners.get(sim.owner[i] ?? -1);
        const out = o ? (x - o.x) ** 2 + (y - o.y) ** 2 : 0;
        held.push({ i, d: (sim.tex[i] === LIQUID ? FAR : 0) - out });
      }
    }
  free.sort((p, q) => p.d - q.d);
  held.sort((p, q) => p.d - q.d);
  const take: { i: number; worth: number }[] = [];
  let got = 0;
  for (const { i } of free) {
    if (got >= amount) break;
    take.push({ i, worth: 1 });
    got++;
  }
  for (const { i } of held) {
    if (got >= amount) break;
    const worth = worthAt(sim, i);
    take.push({ i, worth });
    got += worth;
  }
  // a Liquid cell spent for less than its worth leaves the change as Rings
  let change = got - amount;
  const last = take[take.length - 1];
  const changeTo = last && change > 0 ? owners.get(sim.owner[last.i] ?? -1) : undefined;
  take.forEach(({ i, worth }, k) => {
    const tex = sim.tex[i] ?? GRAIN;
    removeCell(sim, i);
    const x = i % sim.w;
    const y = (i / sim.w) | 0;
    const d = Math.hypot(x - tx, y - ty);
    sim.motes.push({
      kind: 'pay',
      x0: x,
      y0: y,
      x1: tx,
      y1: ty,
      t: -(k / Math.max(1, take.length)) * 0.6,
      dur: 0.35 + d / 120,
      tex,
      target,
      slot: -1,
      spin: 0,
      worth,
    });
  });
  if (change > 0) {
    if (changeTo) change -= fillHeld(sim, changeTo, change);
    for (const c of sim.machines) {
      if (change <= 0) break;
      if (c.kind === 'cond' && isBuilt(c)) change -= fillHeld(sim, c, change);
    }
  }
  return true;
}

function newMachine(sim: Sim, kind: MachineKind, x: number, y: number, need: number): Machine {
  const m: Machine = { id: sim.nextId++, kind, x, y, level: 0, need, got: 0, acc: 0, fill: 0, inflight: 0, order: 0, press: false, pressAcc: 0, glow: false };
  sim.machines.push(m);
  return m;
}

/** Buy and place a machine. The first universe of all takes every cell there is. */
export function buy(sim: Sim, kind: MachineKind, x: number, y: number): Machine | null {
  x = Math.round(x);
  y = Math.round(y);
  if (!recipes(sim).includes(kind) || !canAfford(sim, kind) || !canPlace(sim, kind, x, y)) return null;
  if (kind === 'universe' && firstUniverse(sim)) return placeFirst(sim, x, y);
  const c = cost(sim, kind);
  const m = newMachine(sim, kind, x, y, c);
  if (!spend(sim, c, x, y, m.id)) {
    sim.machines.pop();
    return null;
  }
  sim.bought[kind]++;
  if (isUniverse(kind)) markWall(sim, m);
  return m;
}

function placeFirst(sim: Sim, x: number, y: number): Machine {
  const b = sim.box;
  const cells: { i: number; d: number }[] = [];
  for (let yy = b.minY; yy <= b.maxY; yy++)
    for (let xx = b.minX; xx <= b.maxX; xx++) {
      const i = yy * sim.w + xx;
      const s = sim.state[i];
      if (s === FREE || s === HELD) cells.push({ i, d: (xx - x) ** 2 + (yy - y) ** 2 });
    }
  cells.sort((p, q) => p.d - q.d);
  let need = 0;
  for (const c of cells) need += worthAt(sim, c.i);
  const u = newMachine(sim, 'universe', x, y, need);
  sim.bought.universe++;
  sim.funnel = { queue: cells.map((c) => c.i), next: 0, acc: 0, rate: Math.max(60, cells.length / N.FUNNEL_SECONDS) };
  markWall(sim, u);
  return u;
}

/** Nothing grows under a universe. */
export function markWall(sim: Sim, u: Machine): void {
  const r = machineR(u.kind) + 1;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const xx = u.x + dx;
      const yy = u.y + dy;
      if (dx * dx + dy * dy > r * r || xx < 0 || yy < 0 || xx >= sim.w || yy >= sim.h) continue;
      sim.wall[yy * sim.w + xx] = 1;
    }
}

/** A deep copy, so a save can land everything in flight without touching the live field. */
export function cloneSim(s: Sim): Sim {
  return {
    ...s,
    state: s.state.slice(),
    tex: s.tex.slice(),
    owner: s.owner.slice(),
    wall: s.wall.slice(),
    machines: s.machines.map((m) => ({ ...m })),
    motes: s.motes.map((m) => ({ ...m })),
    hand: { ...s.hand },
    seen: { ...s.seen },
    bought: { ...s.bought },
    unlocked: { ...s.unlocked },
    news: s.news.slice(),
    funnel: s.funnel ? { ...s.funnel, queue: s.funnel.queue.slice() } : null,
    box: { ...s.box },
    fx: { ...s.fx },
  };
}

/** Recount free and held cells and the bounding box from the grid. */
export function recount(sim: Sim): void {
  let free = 0;
  let held = 0;
  const b = { minX: sim.w, minY: sim.h, maxX: -1, maxY: -1 };
  for (let i = 0; i < sim.state.length; i++) {
    const s = sim.state[i];
    if (!s) continue;
    if (s === FREE) free++;
    else if (s === HELD) held += worthAt(sim, i);
    const x = i % sim.w;
    const y = (i / sim.w) | 0;
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
  }
  sim.free = free;
  sim.held = held;
  sim.box = b;
}

/** Raise a machine one level: a generator throws faster, a condenser reaches further, a universe's seeds reach wider. */
export function upgrade(sim: Sim, id: number): boolean {
  const m = sim.machines.find((q) => q.id === id);
  if (!m || !canUpgrade(m, sim)) return false;
  const c = upgradeCost(m);
  if (!spend(sim, c, m.x, m.y, -1)) return false;
  m.level++;
  m.fill = 0;
  return true;
}

/** Buy PRESS for a condenser: once full, it folds Rings into Liquid. */
export function buyPress(sim: Sim, id: number): boolean {
  const m = sim.machines.find((q) => q.id === id);
  if (!m || !canPress(sim, m)) return false;
  if (!spend(sim, pressCost(sim), m.x, m.y, -1)) return false;
  m.press = true;
  sim.bought.press++;
  return true;
}

/** What the next seed planted after the opening costs. */
export function seedCost(sim: Sim): number {
  return Math.round(N.SEED_COST * N.SEED_GROWTH ** sim.bought.seeds);
}

/** Pay for a seed in universe u: structure flies off the field toward it. */
export function paySeed(sim: Sim, u: Machine): boolean {
  if (!spend(sim, seedCost(sim), u.x, u.y, -1)) return false;
  sim.bought.seeds++;
  return true;
}

// ---- time away --------------------------------------------------------------

/** Land everything in flight at once: motes arrive, the funnel finishes. */
export function settleAll(sim: Sim): void {
  const f = sim.funnel;
  if (f) {
    f.acc = Infinity;
    runFunnel(sim, 0);
  }
  for (let guard = 0; guard < 4 && sim.motes.length; guard++) {
    const motes = sim.motes;
    sim.motes = [];
    for (const m of motes) arrive(sim, m);
  }
  sim.motes = [];
  for (const m of sim.machines) m.inflight = 0;
  for (let i = 0; i < sim.state.length; i++) if (sim.state[i] === RESERVED) sim.state[i] = EMPTY;
}

/** Fill a condenser's patch with up to n held cells. */
function fillHeld(sim: Sim, c: Machine, n: number): number {
  let k = 0;
  while (k < n) {
    const i = nextSlot(sim, c);
    if (i < 0) break;
    setHeld(sim, i, c.id);
    k++;
  }
  return k;
}

/**
 * Bring the field up to date after time away. Short absences are stepped
 * live; long ones are resolved: loose structure has worn away, and each
 * condenser has kept its share of what the generators threw near it, up to
 * what its reach can hold.
 */
export function catchUp(sim: Sim, seconds: number): void {
  if (!(seconds > 0)) return;
  release(sim);
  if (seconds <= N.CATCHUP_LIVE) {
    const n = Math.ceil(seconds / N.DT);
    for (let k = 0; k < n; k++) step(sim, N.DT);
    return;
  }
  settleAll(sim);
  for (let i = 0; i < sim.state.length; i++) if (sim.state[i] === FREE) removeCell(sim, i);
  const gens = sim.machines.filter((m) => m.kind === 'gen' && isBuilt(m));
  const conds = sim.machines.filter((m) => m.kind === 'cond' && isBuilt(m));
  const income = new Map<number, number>();
  const SAMPLES = 256;
  for (const g of gens) {
    for (let k = 0; k < SAMPLES; k++) {
      const a = rand(sim) * Math.PI * 2;
      const d = N.THROW_MIN + rand(sim) * (N.THROW_MAX - N.THROW_MIN);
      const x = g.x + Math.cos(a) * d;
      const y = g.y + Math.sin(a) * d;
      let best: Machine | null = null;
      let bd = Infinity;
      for (const c of conds) {
        const dd = Math.hypot(c.x - x, c.y - y);
        if (dd <= reach(c) + N.PULL_EXTRA && dd < bd) {
          best = c;
          bd = dd;
        }
      }
      if (best) income.set(best.id, (income.get(best.id) ?? 0) + (genRate(g) * genBoost(sim, g) * N.MOTE_SPECK) / SAMPLES);
    }
  }
  for (const c of conds) {
    const perSec = income.get(c.id) ?? 0;
    const n = Math.floor(perSec * seconds * N.AWAY_KEEP);
    const left = n - fillHeld(sim, c, n);
    if (left > 0 && c.press) repack(sim, c, patchWorth(sim, c) + left);
  }
  sim.t += seconds;
  reveal(sim);
}

/** The structure a condenser's patch holds. */
export function patchWorth(sim: Sim, c: Machine): number {
  const end = slotEnd(reach(c));
  let n = 0;
  for (let k = 0; k < end; k++) {
    const i = slotCell(sim, c, k);
    if (i >= 0 && sim.state[i] === HELD && sim.owner[i] === c.id) n += worthAt(sim, i);
  }
  return n;
}

export function total(sim: Sim): number {
  return sim.free + sim.held;
}
