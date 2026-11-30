// The Isle of Cadence: the static map (from island.json) and A* pathing.
// Nothing here changes while you play; what does change (depleted trees,
// monsters, fires) lives in the state.
import island from './island.json' with { type: 'json' };

export const N = 64;
export const SIZE = N * N;

export interface MapObj {
  /** Index in OBJECTS. */
  i: number;
  id: string;
  type: string;
  x: number;
  y: number;
}
export interface MapNpc {
  i: number;
  id: string;
  /** Role: banker, shopkeeper, keeper, smith, cook, fisher, woodsman. */
  type: string;
  name: string;
  x: number;
  y: number;
}
export interface SpawnDef {
  type: string;
  x: number;
  y: number;
  n: number;
  r: number;
}

interface IslandJson {
  name: string;
  size: number;
  legend: Record<string, string>;
  spawn: { x: number; y: number };
  rows: string[];
  heights: string[];
  objects: { id: string; type: string; x: number; y: number }[];
  npcs: { id: string; type: string; name: string; x: number; y: number }[];
  spawns: SpawnDef[];
}
const data = island as IslandJson;

export const ISLAND_NAME = data.name;
export const SPAWN = { x: data.spawn.x, y: data.spawn.y };
export const ROWS: readonly string[] = data.rows;
export const OBJECTS: readonly MapObj[] = data.objects.map((o, i) => ({ i, ...o }));
export const NPCS: readonly MapNpc[] = data.npcs.map((n, i) => ({ i, ...n }));
export const SPAWNS: readonly SpawnDef[] = data.spawns;

export const idx = (x: number, y: number): number => y * N + x;
export const inBounds = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < N && y < N;

const HEIGHT = new Uint8Array(SIZE);
const TERRAIN = new Uint8Array(SIZE);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    HEIGHT[idx(x, y)] = Number(data.heights[y]?.[x] ?? 0) || 0;
    TERRAIN[idx(x, y)] = (data.rows[y]?.charCodeAt(x) ?? 126) & 0xff;
  }
}

export function terrain(x: number, y: number): string {
  return inBounds(x, y) ? String.fromCharCode(TERRAIN[idx(x, y)]!) : '~';
}
export function height(x: number, y: number): number {
  return inBounds(x, y) ? HEIGHT[idx(x, y)]! : 0;
}

const WALKABLE_TERRAIN = new Set([',', ';', '.', ':', '=', '^']);
/** Objects you can walk over (or that stand in water anyway). */
const PASSABLE_OBJECTS = new Set(['flowers', 'driftwood', 'spot-net', 'spot-rod', 'spot-spear', 'fog']);

/** Object index at each tile, or -1. */
export const OBJ_AT = new Int16Array(SIZE).fill(-1);
for (const o of OBJECTS) if (inBounds(o.x, o.y)) OBJ_AT[idx(o.x, o.y)] = o.i;

const STATIC_BLOCK = new Uint8Array(SIZE);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const i = idx(x, y);
    const walk = WALKABLE_TERRAIN.has(String.fromCharCode(TERRAIN[i]!));
    const o = OBJ_AT[i]!;
    const objBlocks = o >= 0 && !PASSABLE_OBJECTS.has(OBJECTS[o]!.type);
    STATIC_BLOCK[i] = walk && !objBlocks ? 0 : 1;
  }
}
/** The fog bank at the tide cove's mouth: blocks until the beacon is lit. */
export const FOG = OBJECTS.find((o) => o.type === 'fog') ?? null;
const FOG_TILE = FOG ? idx(FOG.x, FOG.y) : -1;

/** True where nothing can stand: water, cliffs, walls, trees, rocks, furniture. */
export function blocked(x: number, y: number, fogLifted: boolean): boolean {
  if (!inBounds(x, y)) return true;
  const i = idx(x, y);
  if (i === FOG_TILE) return !fogLifted;
  return STATIC_BLOCK[i] === 1;
}

const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;
const DIRS8 = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.001],
  [1, -1, 1.001],
  [-1, 1, 1.001],
  [-1, -1, 1.001],
] as const;

/** Tiles inside the tide cove, behind the fog (the wyrm's arena). */
export const COVE = (() => {
  const inside = new Set<number>();
  if (!FOG) return inside;
  // Flood from the fog's east side without passing the fog itself.
  const start = idx(FOG.x + 1, FOG.y);
  if (STATIC_BLOCK[start]) return inside;
  const q = [start];
  inside.add(start);
  while (q.length) {
    const c = q.pop()!;
    const cx = c % N;
    const cy = (c / N) | 0;
    for (const [dx, dy] of DIRS4) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const n = idx(nx, ny);
      if (n === FOG_TILE || STATIC_BLOCK[n] || inside.has(n)) continue;
      inside.add(n);
      q.push(n);
    }
  }
  return inside;
})();

// ---------------------------------------------------------------- pathing

/** Can you step from (x, y) by (dx, dy)? Diagonals can't cut corners. */
export function canStep(x: number, y: number, dx: number, dy: number, fogLifted: boolean): boolean {
  if (blocked(x + dx, y + dy, fogLifted)) return false;
  if (dx !== 0 && dy !== 0) return !blocked(x + dx, y, fogLifted) && !blocked(x, y + dy, fogLifted);
  return true;
}

/** For each tile, a bit per DIRS8 direction you can step in: [fog down, fog lifted]. */
const STEPS = [new Uint8Array(SIZE), new Uint8Array(SIZE)] as const;
for (const lifted of [0, 1] as const) {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let m = 0;
      DIRS8.forEach(([dx, dy], k) => {
        if (canStep(x, y, dx, dy, lifted === 1)) m |= 1 << k;
      });
      STEPS[lifted][idx(x, y)] = m;
    }
  }
}

/** Connected areas of open ground, numbered from 1 (0: blocked): [fog down, fog lifted]. */
const COMP = [new Int32Array(SIZE), new Int32Array(SIZE)] as const;
for (const lifted of [0, 1] as const) {
  const comp = COMP[lifted];
  let next = 0;
  for (let s0 = 0; s0 < SIZE; s0++) {
    if (comp[s0] || blocked(s0 % N, (s0 / N) | 0, lifted === 1)) continue;
    next++;
    comp[s0] = next;
    const q = [s0];
    while (q.length) {
      const c = q.pop()!;
      const m = STEPS[lifted][c]!;
      for (let k = 0; k < 8; k++) {
        if (!(m & (1 << k))) continue;
        const n = c + DIRS8[k]![0] + DIRS8[k]![1] * N;
        if (comp[n]) continue;
        comp[n] = next;
        q.push(n);
      }
    }
  }
}

/** The open tile in (sx, sy)'s area closest to (x, y), meeting `reach` if it can. */
function nearestInArea(sx: number, sy: number, x: number, y: number, fogLifted: boolean): PathGoal {
  const comp = COMP[fogLifted ? 1 : 0];
  const area = comp[idx(sx, sy)]!;
  if (!area) return { x, y, reach: 0 };
  let best: PathGoal = { x: sx, y: sy, reach: 0 };
  let bestD = Infinity;
  for (let r = 0; r < N && bestD === Infinity; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = x + dx;
        const ty = y + dy;
        if (!inBounds(tx, ty) || comp[idx(tx, ty)] !== area) continue;
        // Among the ring, prefer the one nearest the walker.
        const d = cheb(tx, ty, sx, sy);
        if (d < bestD) {
          bestD = d;
          best = { x: tx, y: ty, reach: 0 };
        }
      }
    }
  }
  return best;
}

/** Whether a walker at (sx, sy) can reach the goal at all. */
function goalInArea(sx: number, sy: number, goal: PathGoal, fogLifted: boolean): boolean {
  const comp = COMP[fogLifted ? 1 : 0];
  const area = comp[idx(sx, sy)]!;
  if (!area) return false;
  if (goal.reach === 0) return inBounds(goal.x, goal.y) && comp[idx(goal.x, goal.y)] === area;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && inBounds(goal.x + dx, goal.y + dy) && comp[idx(goal.x + dx, goal.y + dy)] === area) return true;
    }
  }
  return false;
}

export const cheb = (ax: number, ay: number, bx: number, by: number): number => Math.max(Math.abs(ax - bx), Math.abs(ay - by));

// Scratch buffers shared by every search (the sim is single-threaded).
const G = new Float64Array(SIZE);
const FROM = new Int32Array(SIZE);
const SEEN = new Uint32Array(SIZE);
const SHUT = new Uint32Array(SIZE);
let stamp = 0;
// A binary heap of tile indices by f-score, in fixed typed arrays.
const HEAP_CAP = SIZE * 8;
const heapI = new Int32Array(HEAP_CAP);
const heapF = new Float64Array(HEAP_CAP);
let heapN = 0;

function push(i: number, f: number): void {
  let k = heapN++;
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (heapF[p]! <= f) break;
    heapI[k] = heapI[p]!;
    heapF[k] = heapF[p]!;
    k = p;
  }
  heapI[k] = i;
  heapF[k] = f;
}
function pop(): number {
  const top = heapI[0]!;
  const n = --heapN;
  if (n > 0) {
    const li = heapI[n]!;
    const lf = heapF[n]!;
    let k = 0;
    for (;;) {
      const l = 2 * k + 1;
      if (l >= n) break;
      const r = l + 1;
      const c = r < n && heapF[r]! < heapF[l]! ? r : l;
      if (heapF[c]! >= lf) break;
      heapI[k] = heapI[c]!;
      heapF[k] = heapF[c]!;
      k = c;
    }
    heapI[k] = li;
    heapF[k] = lf;
  }
  return top;
}

export interface PathGoal {
  /** Centre of what you're heading for. */
  x: number;
  y: number;
  /** 0: stand on (x, y). 1: stand next to it (any of the 8 tiles around). */
  reach: 0 | 1;
}

/**
 * Shortest walk from (sx, sy) to the goal, as the tiles to step on in order
 * (empty when already there). If the goal can't be reached, walks to the
 * reachable tile closest to it, like clicking on water. Null only when the
 * start itself is boxed in and nowhere is closer.
 */
export function findPath(sx: number, sy: number, target: PathGoal, fogLifted: boolean): [number, number][] | null {
  if (!inBounds(sx, sy)) return null;
  const goal = goalInArea(sx, sy, target, fogLifted) ? target : nearestInArea(sx, sy, target.x, target.y, fogLifted);
  const isGoal = (x: number, y: number) => (goal.reach === 0 ? x === goal.x && y === goal.y : cheb(x, y, goal.x, goal.y) === 1);
  const h = (x: number, y: number) => Math.max(0, cheb(x, y, goal.x, goal.y) - goal.reach);
  if (isGoal(sx, sy)) return [];
  const steps = STEPS[fogLifted ? 1 : 0];
  stamp = (stamp + 1) >>> 0;
  if (stamp === 0) {
    SEEN.fill(0);
    SHUT.fill(0);
    stamp = 1;
  }
  heapN = 0;
  const s = idx(sx, sy);
  G[s] = 0;
  FROM[s] = -1;
  SEEN[s] = stamp;
  push(s, h(sx, sy));
  let best = s;
  let bestH = h(sx, sy);
  let bestG = 0;
  let found = -1;
  while (heapN > 0) {
    const c = pop();
    if (SHUT[c] === stamp) continue;
    SHUT[c] = stamp;
    const cx = c % N;
    const cy = (c / N) | 0;
    if (isGoal(cx, cy)) {
      found = c;
      break;
    }
    const hc = h(cx, cy);
    if (hc < bestH || (hc === bestH && G[c]! < bestG)) {
      best = c;
      bestH = hc;
      bestG = G[c]!;
    }
    const mask = steps[c]!;
    for (let k = 0; k < 8; k++) {
      if (!(mask & (1 << k))) continue;
      const [dx, dy, cost] = DIRS8[k]!;
      const nx = cx + dx;
      const ny = cy + dy;
      const n = idx(nx, ny);
      if (SHUT[n] === stamp) continue;
      const g = G[c]! + cost;
      if (SEEN[n] === stamp && g >= G[n]!) continue;
      SEEN[n] = stamp;
      G[n] = g;
      FROM[n] = c;
      push(n, g + h(nx, ny) * 1.001);
    }
  }
  const end = found >= 0 ? found : best;
  if (end === s) return found >= 0 ? [] : null;
  const out: [number, number][] = [];
  for (let c = end; c !== s; c = FROM[c]!) out.push([c % N, (c / N) | 0]);
  out.reverse();
  return out;
}

/** Every open tile reachable from (sx, sy), walking. */
export function reachable(sx: number, sy: number, fogLifted: boolean): Uint8Array {
  const seen = new Uint8Array(SIZE);
  if (blocked(sx, sy, fogLifted)) return seen;
  const q = [idx(sx, sy)];
  seen[q[0]!] = 1;
  while (q.length) {
    const c = q.pop()!;
    const cx = c % N;
    const cy = (c / N) | 0;
    for (const [dx, dy] of DIRS8) {
      if (!canStep(cx, cy, dx, dy, fogLifted)) continue;
      const n = idx(cx + dx, cy + dy);
      if (seen[n]) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  return seen;
}

/** Steps on the shortest walk between two places (∞ if none). Cached. */
const distCache = new Map<string, number>();
export function walkDistance(a: PathGoal & { reach: 0 }, b: PathGoal, fogLifted = false): number {
  const k = `${a.x},${a.y}>${b.x},${b.y},${b.reach},${fogLifted ? 1 : 0}`;
  const hit = distCache.get(k);
  if (hit !== undefined) return hit;
  const p = findPath(a.x, a.y, b, fogLifted);
  const end: readonly [number, number] = p && p.length ? p[p.length - 1]! : [a.x, a.y];
  const ok = p !== null && (b.reach === 0 ? end[0] === b.x && end[1] === b.y : cheb(end[0], end[1], b.x, b.y) <= 1);
  const d = ok ? p!.length : Infinity;
  distCache.set(k, d);
  return d;
}

export function objectsOfType(type: string): MapObj[] {
  return OBJECTS.filter((o) => o.type === type);
}
export function npcOfType(type: string): MapNpc | undefined {
  return NPCS.find((n) => n.type === type);
}
