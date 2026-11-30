// Strata's tiles at runtime: the base world (generated once per seed and
// ENTROPY, memoized), edits on top, falling sand and light. Numbers in
// docs/universes/strata.md ("Falling", "Light").
import { hashFloat } from '../../core/rng.ts';
import { generate, type Terrain } from './gen.sim.ts';
import { H, T, TILE_COUNT, TILES, W, tileDef } from './tiles.sim.ts';

export const N = W * H;

// ---------------------------------------------------------------- tile tables

const DECAY = new Uint8Array(TILE_COUNT);
const EMIT = new Uint8Array(TILE_COUNT);
/** Solid and dark: takes light, passes none on. */
const OPAQUE = new Uint8Array(TILE_COUNT);
/** Sky light passes straight down through it. */
const CLEAR = new Uint8Array(TILE_COUNT);
const SOLID = new Uint8Array(TILE_COUNT);
for (const t of TILES) {
  DECAY[t.id] = t.decay;
  EMIT[t.id] = t.light;
  OPAQUE[t.id] = t.solid && t.decay >= 4 ? 1 : 0;
  CLEAR[t.id] = t.decay === 1 ? 1 : 0;
  SOLID[t.id] = t.solid ? 1 : 0;
}
export function isSolid(t: number): boolean {
  return SOLID[t] === 1;
}

/** 0 holds, 1 falls straight, 2 falls and slides, 3 falls straight when nothing is beside it either. */
export function fallMode(t: number, gravity: number): number {
  const f = tileDef(t).fall;
  if (f === 'none' || gravity < 0.5) return 0;
  if (f === 'sand') return 2;
  if (f === 'gravel') return gravity > 1.2 ? 2 : 1;
  return gravity > 1.5 ? 3 : 0;
}

/** A heavy tile hangs on while a solid tile is beside it. */
function heldSideways(tiles: Uint8Array, i: number): boolean {
  const x = i % W;
  return (x > 0 && SOLID[tiles[i - 1]!] === 1) || (x < W - 1 && SOLID[tiles[i + 1]!] === 1);
}

/** Which falling rules apply: changes trigger a scan of the whole world. */
export function gravityRegime(gravity: number): number {
  return gravity < 0.5 ? 0 : gravity <= 1.2 ? 1 : gravity <= 1.5 ? 2 : 3;
}

// ---------------------------------------------------------------- base worlds

export interface Base {
  seed: number;
  ekey: number;
  terrain: Terrain;
  tiles: Uint8Array;
  sky: Uint8Array;
  blk: Uint8Array;
  skyTop: Int16Array;
}

const MEMO: Base[] = [];
const MEMO_CAP = 24;

/** The generated world for a seed and ENTROPY step, sand settled and lit. Memoized. */
export function baseWorld(seed: number, ekey: number): Base {
  const hit = MEMO.findIndex((b) => b.seed === seed && b.ekey === ekey);
  if (hit >= 0) {
    const b = MEMO[hit]!;
    if (hit > 0) {
      MEMO.splice(hit, 1);
      MEMO.unshift(b);
    }
    return b;
  }
  const terrain = generate(seed, ekey);
  const tiles = terrain.tiles;
  settleAll(tiles);
  const skyTop = new Int16Array(W);
  for (let x = 0; x < W; x++) skyTop[x] = columnTop(tiles, x);
  const sky = new Uint8Array(N);
  const blk = new Uint8Array(N);
  fullLight(tiles, skyTop, sky, blk);
  const b: Base = { seed, ekey, terrain, tiles, sky, blk, skyTop };
  MEMO.unshift(b);
  if (MEMO.length > MEMO_CAP) MEMO.pop();
  return b;
}

/** Let every loose tile fall until nothing moves (generation only, GRAVITY 1). */
function settleAll(tiles: Uint8Array): void {
  let active = new Set<number>();
  for (let i = 0; i < N - W; i++) if (fallMode(tiles[i]!, 1)) active.add(i);
  for (let tick = 0; tick < 400 && active.size; tick++) {
    const next = new Set<number>();
    stepFalling(tiles, active, 1, tick, (from, to) => {
      next.add(to);
      wakeAround(tiles, from, 1, next);
    });
    active = next;
  }
}

// ---------------------------------------------------------------- falling

/**
 * One tick of falling: every tile in `active` moves at most one cell, the
 * lowest first. `moved` hears each move. Returns the number of moves.
 */
export function stepFalling(
  tiles: Uint8Array,
  active: Set<number>,
  gravity: number,
  tick: number,
  moved: (from: number, to: number) => void,
): number {
  if (active.size === 0) return 0;
  const list = Int32Array.from(active).sort();
  active.clear();
  let moves = 0;
  for (let k = list.length - 1; k >= 0; k--) {
    const i = list[k]!;
    const t = tiles[i]!;
    const mode = fallMode(t, gravity);
    if (!mode || i >= N - W) continue;
    const b = i + W;
    let to = -1;
    if (tiles[b] === T.AIR) {
      if (mode !== 3 || !heldSideways(tiles, i)) to = b;
    } else if (mode === 2) {
      const x = i % W;
      const first = hashFloat(i, tick) < 0.5 ? -1 : 1;
      for (const d of [first, -first]) {
        const nx = x + d;
        if (nx < 0 || nx >= W) continue;
        if (tiles[i + d] === T.AIR && tiles[b + d] === T.AIR) {
          to = b + d;
          break;
        }
      }
    }
    if (to < 0) continue;
    tiles[to] = t;
    tiles[i] = T.AIR;
    moves++;
    moved(i, to);
  }
  return moves;
}

/** Add the loose tiles that could move now that `i` changed. */
export function wakeAround(tiles: Uint8Array, i: number, gravity: number, into: Set<number>): void {
  const x = i % W;
  const cand = [i, i - W, x > 0 ? i - W - 1 : -1, x < W - 1 ? i - W + 1 : -1, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1];
  for (const c of cand) if (c >= 0 && c < N - W && fallMode(tiles[c]!, gravity)) into.add(c);
}

/** Could this loose tile move right now? */
export function canFall(tiles: Uint8Array, i: number, gravity: number): boolean {
  const mode = fallMode(tiles[i]!, gravity);
  if (!mode || i >= N - W) return false;
  if (tiles[i + W] === T.AIR) return mode !== 3 || !heldSideways(tiles, i);
  if (mode !== 2) return false;
  const x = i % W;
  return (x > 0 && tiles[i - 1] === T.AIR && tiles[i + W - 1] === T.AIR) || (x < W - 1 && tiles[i + 1] === T.AIR && tiles[i + W + 1] === T.AIR);
}

// ---------------------------------------------------------------- light

export function columnTop(tiles: Uint8Array, x: number): number {
  for (let y = 0; y < H; y++) if (!CLEAR[tiles[y * W + x]!]) return y;
  return H;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// Bucket queue shared by every light pass (levels 1–15).
const BUCKETS: number[][] = Array.from({ length: 16 }, () => []);

function propagate(tiles: Uint8Array, level: Uint8Array, sky: boolean, box: Box | null): void {
  for (let l = 15; l >= 1; l--) {
    const bucket = BUCKETS[l]!;
    while (bucket.length) {
      const c = bucket.pop()!;
      const t = tiles[c]!;
      const lv = level[c]!;
      // A stale entry (raised since), or a ring cell outside the box carrying
      // its own value: either way propagate what the cell holds now.
      if (lv !== l) continue;
      const out = OPAQUE[t] ? (sky ? 0 : EMIT[t]!) : lv;
      if (out <= 1) continue;
      const cx = c % W;
      for (let k = 0; k < 4; k++) {
        const n = k === 0 ? c - W : k === 1 ? c + W : k === 2 ? (cx > 0 ? c - 1 : -1) : cx < W - 1 ? c + 1 : -1;
        if (n < 0 || n >= N) continue;
        if (box) {
          const nx = n % W;
          const ny = (n - nx) / W;
          if (nx < box.x0 || nx > box.x1 || ny < box.y0 || ny > box.y1) continue;
        }
        const nv = out - DECAY[tiles[n]!]!;
        if (nv > level[n]!) {
          level[n] = nv;
          BUCKETS[nv]!.push(n);
        }
      }
    }
  }
}

export function fullLight(tiles: Uint8Array, skyTop: Int16Array, sky: Uint8Array, blk: Uint8Array): void {
  sky.fill(0);
  blk.fill(0);
  for (let x = 0; x < W; x++) {
    const top = skyTop[x]!;
    for (let y = 0; y < top; y++) sky[y * W + x] = 15;
    // Only the deepest sky cell and its sides can light anything below.
    if (top > 0) BUCKETS[15]!.push((top - 1) * W + x);
    for (let y = 0; y < top; y++) {
      const i = y * W + x;
      if ((x > 0 && skyTop[x - 1]! <= y) || (x < W - 1 && skyTop[x + 1]! <= y)) BUCKETS[15]!.push(i);
    }
  }
  propagate(tiles, sky, true, null);
  for (let i = 0; i < N; i++) {
    const e = EMIT[tiles[i]!]!;
    if (e > 0) {
      blk[i] = e;
      BUCKETS[e]!.push(i);
    }
  }
  propagate(tiles, blk, false, null);
}

/** Recompute light inside `box` exactly, taking what flows in from its edge. */
export function boxLight(tiles: Uint8Array, skyTop: Int16Array, sky: Uint8Array, blk: Uint8Array, box: Box): void {
  for (const [level, isSky] of [
    [sky, true],
    [blk, false],
  ] as const) {
    for (let y = box.y0; y <= box.y1; y++) {
      for (let x = box.x0; x <= box.x1; x++) {
        const i = y * W + x;
        const v = isSky ? (y < skyTop[x]! ? 15 : 0) : EMIT[tiles[i]!]!;
        level[i] = v;
        if (v > 0) BUCKETS[v]!.push(i);
      }
    }
    // Inflow from the ring just outside.
    const ring = (x: number, y: number) => {
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      const i = y * W + x;
      const v = level[i]!;
      if (v > 1) BUCKETS[v]!.push(i);
    };
    for (let x = box.x0 - 1; x <= box.x1 + 1; x++) {
      ring(x, box.y0 - 1);
      ring(x, box.y1 + 1);
    }
    for (let y = box.y0; y <= box.y1; y++) {
      ring(box.x0 - 1, y);
      ring(box.x1 + 1, y);
    }
    propagate(tiles, level, isSky, box);
  }
}

// ---------------------------------------------------------------- the live world

/** A tile that broke because its support went (a torch, a bench). */
export interface Broken {
  i: number;
  tile: number;
}

export interface World {
  base: Base;
  tiles: Uint8Array;
  sky: Uint8Array;
  blk: Uint8Array;
  skyTop: Int16Array;
  /** Loose tiles that may fall on the next tick. */
  active: Set<number>;
  /** Light boxes waiting to be recomputed. */
  dirty: Box[];
  /** Rooms need counting again. */
  roomsDirty: boolean;
  /** Tiles changed since the renderer last looked (capped; `overflow` means redraw all). */
  recent: number[];
  overflow: boolean;
  /** Falling regime the active set was built for. */
  regime: number;
  /** Furniture whose support went, for the game to drop as items. */
  broken: Broken[];
}

export function makeWorld(base: Base): World {
  return {
    base,
    tiles: base.tiles.slice(),
    sky: base.sky.slice(),
    blk: base.blk.slice(),
    skyTop: base.skyTop.slice(),
    active: new Set(),
    dirty: [],
    roomsDirty: true,
    recent: [],
    overflow: true,
    regime: 1,
    broken: [],
  };
}

const LIGHT_PAD = 16;
const RECENT_CAP = 4096;
const DIRTY_CAP = 24;

function addDirty(w: World, box: Box): void {
  let b = { ...box };
  if (w.dirty.length >= DIRTY_CAP) {
    // Too many separate changes: one box around them all.
    for (const d of w.dirty) b = { x0: Math.min(b.x0, d.x0), y0: Math.min(b.y0, d.y0), x1: Math.max(b.x1, d.x1), y1: Math.max(b.y1, d.y1) };
    w.dirty.length = 0;
    w.dirty.push(b);
    return;
  }
  for (;;) {
    const k = w.dirty.findIndex((d) => d.x0 <= b.x1 + 1 && d.x1 >= b.x0 - 1 && d.y0 <= b.y1 + 1 && d.y1 >= b.y0 - 1);
    if (k < 0) break;
    const d = w.dirty[k]!;
    w.dirty.splice(k, 1);
    b = { x0: Math.min(b.x0, d.x0), y0: Math.min(b.y0, d.y0), x1: Math.max(b.x1, d.x1), y1: Math.max(b.y1, d.y1) };
  }
  w.dirty.push(b);
}

/** Bookkeeping after tile `i` changed: light, sky, rooms, the renderer, supports. */
export function touched(w: World, i: number, gravity: number): void {
  const x = i % W;
  const y = (i - x) / W;
  const oldTop = w.skyTop[x]!;
  const clear = CLEAR[w.tiles[i]!] === 1;
  const newTop = y < oldTop ? (clear ? oldTop : y) : y === oldTop && clear ? columnTop(w.tiles, x) : oldTop;
  w.skyTop[x] = newTop;
  const lo = Math.min(y, oldTop, newTop);
  const hi = oldTop === newTop ? y : Math.max(y, oldTop, newTop);
  addDirty(w, {
    x0: Math.max(0, x - LIGHT_PAD),
    x1: Math.min(W - 1, x + LIGHT_PAD),
    y0: Math.max(0, lo - LIGHT_PAD),
    y1: Math.min(H - 1, hi + LIGHT_PAD),
  });
  w.roomsDirty = true;
  if (w.recent.length < RECENT_CAP) w.recent.push(i);
  else w.overflow = true;
  wakeAround(w.tiles, i, gravity, w.active);
  // Neighbours that needed this tile.
  for (const n of [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) {
    if (n < 0 || n >= N) continue;
    const t = w.tiles[n]!;
    if (t === T.AIR || supported(w.tiles, n)) continue;
    breakTile(w, n, gravity);
  }
}

/** Does the tile at `i` still have what holds it? */
export function supported(tiles: Uint8Array, i: number): boolean {
  const t = tiles[i]!;
  const d = tileDef(t);
  const x = i % W;
  const below = i + W < N ? tiles[i + W]! : T.BEDROCK;
  if (t === T.DOOR_TOP) return below === T.DOOR;
  if (t === T.DOOR) return isSolid(below) && i - W >= 0 && tiles[i - W] === T.DOOR_TOP;
  if (d.support === 'below') return isSolid(below);
  if (d.support === 'side') {
    return isSolid(below) || (x > 0 && isSolid(tiles[i - 1]!)) || (x < W - 1 && isSolid(tiles[i + 1]!)) || (i - W >= 0 && isSolid(tiles[i - W]!));
  }
  return true;
}

/** Remove a tile that lost its support, noting it so the game can drop it. */
function breakTile(w: World, i: number, gravity: number): void {
  const t = w.tiles[i]!;
  w.broken.push({ i, tile: t });
  w.tiles[i] = T.AIR;
  touched(w, i, gravity);
}

/** Set a tile and do the bookkeeping. */
export function setTile(w: World, i: number, t: number, gravity: number): void {
  if (w.tiles[i] === t) return;
  w.tiles[i] = t;
  touched(w, i, gravity);
}

/** Bring light up to date. */
export function flushLight(w: World): void {
  if (!w.dirty.length) return;
  let area = 0;
  for (const b of w.dirty) area += (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
  if (area > N / 3) fullLight(w.tiles, w.skyTop, w.sky, w.blk);
  else for (const b of w.dirty) boxLight(w.tiles, w.skyTop, w.sky, w.blk, b);
  w.dirty.length = 0;
}

/** Wake every loose tile in a window (or the whole world). */
export function wakeScan(w: World, gravity: number, box?: Box): void {
  const x0 = box?.x0 ?? 0;
  const x1 = box?.x1 ?? W - 1;
  const y0 = box?.y0 ?? 0;
  const y1 = Math.min(H - 2, box?.y1 ?? H - 2);
  for (let y = Math.max(0, y0); y <= y1; y++) {
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
      const i = y * W + x;
      if (canFall(w.tiles, i, gravity)) w.active.add(i);
    }
  }
}

/** One world tick of falling. Returns the number of moves. */
export function tickWorld(w: World, gravity: number, tick: number): number {
  const regime = gravityRegime(gravity);
  if (regime !== w.regime) {
    w.regime = regime;
    wakeScan(w, gravity);
  }
  if (!w.active.size) return 0;
  const moved: [number, number][] = [];
  const n = stepFalling(w.tiles, w.active, gravity, tick, (from, to) => moved.push([from, to]));
  for (const [from, to] of moved) {
    w.active.add(to);
    touched(w, from, gravity);
    touched(w, to, gravity);
  }
  return n;
}

// ---------------------------------------------------------------- rooms

/**
 * Rooms: from each torch or lamp, the open cells it can reach without
 * passing a solid tile or a door. 6–160 cells, closed in, with a door in its
 * wall. Distinct rooms only.
 */
export function countRooms(tiles: Uint8Array): number {
  const seen = new Set<number>();
  let rooms = 0;
  const stack: number[] = [];
  const region = new Set<number>();
  for (let i = 0; i < N; i++) {
    const t = tiles[i]!;
    if ((t !== T.TORCH && t !== T.LAMP) || seen.has(i)) continue;
    region.clear();
    stack.length = 0;
    stack.push(i);
    region.add(i);
    let door = false;
    let open = false;
    while (stack.length && !open) {
      const c = stack.pop()!;
      const cx = c % W;
      const cy = (c - cx) / W;
      if (cx === 0 || cx === W - 1 || cy === 0 || cy === H - 1) {
        open = true;
        break;
      }
      for (const n of [c - W, c + W, c - 1, c + 1]) {
        if (region.has(n)) continue;
        const nt = tiles[n]!;
        if (nt === T.DOOR || nt === T.DOOR_TOP) {
          door = true;
          continue;
        }
        if (isSolid(nt)) continue;
        region.add(n);
        if (region.size > 160) {
          open = true;
          break;
        }
        stack.push(n);
      }
    }
    for (const c of region) seen.add(c);
    if (!open && door && region.size >= 6) rooms++;
  }
  return rooms;
}

// ---------------------------------------------------------------- saving edits

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Int16Array(128).fill(-1);
for (let k = 0; k < 64; k++) B64_INDEX[B64.charCodeAt(k)] = k;

export function toBase64(bytes: readonly number[] | Uint8Array): string {
  let out = '';
  let k = 0;
  for (; k + 2 < bytes.length; k += 3) {
    const v = (bytes[k]! << 16) | (bytes[k + 1]! << 8) | bytes[k + 2]!;
    out += B64[v >> 18]! + B64[(v >> 12) & 63]! + B64[(v >> 6) & 63]! + B64[v & 63]!;
  }
  const rest = bytes.length - k;
  if (rest === 1) {
    const v = bytes[k]! << 16;
    out += B64[v >> 18]! + B64[(v >> 12) & 63]! + '==';
  } else if (rest === 2) {
    const v = (bytes[k]! << 16) | (bytes[k + 1]! << 8);
    out += B64[v >> 18]! + B64[(v >> 12) & 63]! + B64[(v >> 6) & 63]! + '=';
  }
  return out;
}

export function fromBase64(s: string): number[] {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    const v = c < 128 ? B64_INDEX[c]! : -1;
    if (v < 0) continue;
    buf = ((buf << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 255);
    }
  }
  return out;
}

function pushVarint(out: number[], v: number): void {
  while (v >= 128) {
    out.push((v & 127) | 128);
    v = Math.floor(v / 128);
  }
  out.push(v);
}

/** Pairs of (index, tile), sorted by index, as delta varints in base64. */
export function encodeEdits(pairs: readonly (readonly [number, number])[]): string {
  const out: number[] = [];
  let last = -1;
  for (const [i, t] of pairs) {
    pushVarint(out, i - last - 1);
    out.push(t);
    last = i;
  }
  return toBase64(out);
}

export function decodeEdits(s: string): [number, number][] {
  const bytes = fromBase64(s);
  const pairs: [number, number][] = [];
  let k = 0;
  let last = -1;
  while (k < bytes.length) {
    let v = 0;
    let mul = 1;
    let b = 0;
    do {
      b = bytes[k++] ?? 0;
      v += (b & 127) * mul;
      mul *= 128;
    } while (b & 128 && k < bytes.length && mul < 2 ** 28);
    if (k >= bytes.length) break;
    const t = bytes[k++]!;
    const i = last + 1 + v;
    if (i >= N) break;
    if (t < TILE_COUNT) pairs.push([i, t]);
    last = i;
  }
  return pairs;
}

/** Sorted indices (the falling set) as delta varints in base64. */
export function encodeIndices(list: Iterable<number>): string {
  const sorted = Int32Array.from(list).sort();
  const out: number[] = [];
  let last = -1;
  for (const i of sorted) {
    pushVarint(out, i - last - 1);
    last = i;
  }
  return toBase64(out);
}

export function decodeIndices(s: string): number[] {
  const bytes = fromBase64(s);
  const list: number[] = [];
  let k = 0;
  let last = -1;
  while (k < bytes.length) {
    let v = 0;
    let mul = 1;
    let b = 0;
    do {
      b = bytes[k++] ?? 0;
      v += (b & 127) * mul;
      mul *= 128;
    } while (b & 128 && k < bytes.length && mul < 2 ** 28);
    const i = last + 1 + v;
    if (i >= N) break;
    list.push(i);
    last = i;
  }
  return list;
}

/** Tiles that differ from the base world, in index order. */
export function diffEdits(w: World): [number, number][] {
  const pairs: [number, number][] = [];
  const a = w.tiles;
  const b = w.base.tiles;
  for (let i = 0; i < N; i++) if (a[i] !== b[i]) pairs.push([i, a[i]!]);
  return pairs;
}

/** FNV hash of the tiles, for tests. */
export function tileHash(tiles: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < tiles.length; i++) h = Math.imul(h ^ tiles[i]!, 0x01000193);
  return (h >>> 0).toString(16);
}
