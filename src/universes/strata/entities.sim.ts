// The player's body and the crawlers: movement, collision, damage and
// pathfinding. Numbers in docs/universes/strata.md ("Player", "Crawlers").
import { nextFloat, nextInt, type RngState } from '../../core/rng.ts';
import type { Crawler, Input, Player } from './state.sim.ts';
import { H, T, W, tileDef } from './tiles.sim.ts';
import { isSolid, type World } from './world.sim.ts';

export const BODY_HW = 0.35;
export const BODY_H = 1.75;
export const WALK = 5.5;
export const ACCEL_GROUND = 50;
export const ACCEL_AIR = 25;
export const BASE_GRAVITY = 48;
export const JUMP_V = 15;
export const MAX_FALL = 40;
export const CLIMB = 5;
export const COYOTE = 0.1;
export const JUMP_BUFFER = 0.1;
export const MAX_HP = 20;
export const REGEN_AFTER = 5;
export const REGEN_EVERY = 2.5;
export const SAFE_FALL = 8;

export const CRAWLER_HP = 8;
export const CRAWLER_SPEED = 3.2;
export const CRAWLER_BITE = 2;
export const CRAWLER_BITE_RANGE = 0.8;
export const CRAWLER_BITE_EVERY = 1;
export const CRAWLER_CAP = 6;
export const CRAWLER_BURN_LIGHT = 6;
export const CRAWLER_BURN = 2;
export const CRAWLER_DESPAWN = 40;
export const SPAWN_DARK = 3;
export const SPAWN_NIGHT = 0.5;
export const SPAWN_UNDERGROUND = 0.15;
export const PATH_NODES = 600;
export const REPATH = 0.5;
/** A crawler with no way toward the player for this long goes back into the dark. */
export const CRAWLER_GIVE_UP = 15;

function solidCell(tiles: Uint8Array, tx: number, ty: number): boolean {
  if (tx < 0 || tx >= W || ty >= H) return true;
  if (ty < 0) return false;
  return isSolid(tiles[ty * W + tx]!);
}

/** Does the body at (x, feet y) overlap a solid tile? */
export function bodyHits(tiles: Uint8Array, x: number, y: number): boolean {
  const x0 = Math.floor(x - BODY_HW + 1e-6);
  const x1 = Math.floor(x + BODY_HW - 1e-6);
  const y0 = Math.floor(y - BODY_H + 1e-6);
  const y1 = Math.floor(y - 1e-6);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solidCell(tiles, tx, ty)) return true;
  return false;
}

export function onLadder(tiles: Uint8Array, p: Player): boolean {
  const tx = Math.floor(p.x);
  for (const yy of [p.y - 0.2, p.y - 0.9, p.y - 1.5]) {
    const ty = Math.floor(yy);
    if (ty >= 0 && ty < H && tileDef(tiles[ty * W + tx]!).climb) return true;
  }
  return false;
}

export interface BodyResult {
  /** Damage from landing. */
  fall: number;
}

/** One fine step of the player's body. */
export function stepBody(w: World, p: Player, input: Input, dt: number, gravity: number): BodyResult {
  const tiles = w.tiles;
  const g = BASE_GRAVITY * Math.max(0.15, gravity);
  const want = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * WALK;
  if (want !== 0) p.face = want > 0 ? 1 : -1;
  const accel = (p.ground ? ACCEL_GROUND : ACCEL_AIR) * dt;
  p.vx = p.vx < want ? Math.min(want, p.vx + accel) : Math.max(want, p.vx - accel);

  const ladder = onLadder(tiles, p);
  p.coyote = p.ground ? COYOTE : Math.max(0, p.coyote - dt);
  p.jumpBuf = Math.max(0, p.jumpBuf - dt);
  if (ladder && (input.jump || input.down || !p.ground)) {
    p.vy = input.jump ? -CLIMB : input.down ? CLIMB : 0;
    p.peak = p.y;
    p.jumpBuf = 0;
  } else {
    if (p.jumpBuf > 0 && p.coyote > 0) {
      p.vy = -JUMP_V;
      p.jumpBuf = 0;
      p.coyote = 0;
      p.cut = false;
      p.ground = false;
    }
    if (!input.jump && p.vy < 0 && !p.cut) {
      p.vy *= 0.5;
      p.cut = true;
    }
    p.vy = Math.min(MAX_FALL, p.vy + g * dt);
  }

  // Move in sub-steps so no step crosses more than half a tile.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(p.vx), Math.abs(p.vy)) * dt / 0.45));
  const h = dt / steps;
  let landed = false;
  for (let k = 0; k < steps; k++) {
    const dx = p.vx * h;
    if (dx !== 0) {
      const nx = p.x + dx;
      if (!bodyHits(tiles, nx, p.y)) p.x = nx;
      else if (p.ground && !bodyHits(tiles, nx, p.y - 1) && !bodyHits(tiles, p.x, p.y - 1)) {
        // Step up one tile.
        p.y -= 1;
        p.x = nx;
        p.peak = Math.min(p.peak, p.y);
      } else {
        if (dx > 0) p.x = Math.floor(nx + BODY_HW - 1e-6) - BODY_HW - 1e-5;
        else p.x = Math.floor(nx - BODY_HW + 1e-6) + 1 + BODY_HW + 1e-5;
        if (bodyHits(tiles, p.x, p.y)) p.x -= dx; // fallback: stay put
        p.vx = 0;
      }
    }
    const dy = p.vy * h;
    if (dy !== 0) {
      const ny = p.y + dy;
      if (!bodyHits(tiles, p.x, ny)) p.y = ny;
      else if (dy > 0) {
        p.y = Math.floor(ny - 1e-6);
        if (bodyHits(tiles, p.x, p.y)) p.y = ny - dy;
        p.vy = 0;
        landed = true;
      } else {
        p.y = Math.floor(ny - BODY_H + 1e-6) + 1 + BODY_H;
        if (bodyHits(tiles, p.x, p.y)) p.y = ny - dy;
        p.vy = 0;
      }
    }
  }
  p.x = Math.max(BODY_HW, Math.min(W - BODY_HW, p.x));
  p.y = Math.max(BODY_H, Math.min(H - 1, p.y));
  const wasGround = p.ground;
  p.ground = bodyHits(tiles, p.x, p.y + 0.02);
  let fall = 0;
  if (p.ground || ladder) {
    if (p.ground && (landed || !wasGround)) fall = Math.max(0, Math.floor((p.y - p.peak - SAFE_FALL) * gravity));
    p.peak = p.y;
  } else p.peak = Math.min(p.peak, p.y);
  return { fall };
}

/** The head is inside a solid tile. */
export function buried(tiles: Uint8Array, p: Player): boolean {
  return solidCell(tiles, Math.floor(p.x), Math.floor(p.y - BODY_H + 0.25)) && solidCell(tiles, Math.floor(p.x), Math.floor(p.y - 0.75));
}

// ---------------------------------------------------------------- crawlers

/** What a crawler sees: block light, or sky light dimmed by the time of day. */
export function lightAt(w: World, i: number, daylight: number): number {
  return Math.max(w.blk[i]!, Math.floor(w.sky[i]! * daylight));
}

/**
 * Can a crawler stand in this cell? Open, not a door, and touching a solid
 * tile, corners included, so it can wrap round the edge of a ledge.
 */
export function crawlable(tiles: Uint8Array, i: number): boolean {
  if (i < 0 || i >= W * H) return false;
  const d = tileDef(tiles[i]!);
  if (d.solid || d.blocksCrawlers) return false;
  const x = i % W;
  const y = (i - x) / W;
  for (let dy = -1; dy <= 1; dy++) {
    const yy = y + dy;
    if (yy < 0 || yy >= H) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx;
      if ((dx || dy) && xx >= 0 && xx < W && isSolid(tiles[yy * W + xx]!)) return true;
    }
  }
  return false;
}

/**
 * A* over crawlable cells, avoiding light. Returns the cells to walk after
 * `from`, ending at a cell next to `goal` or, if none is found within the
 * node budget, at the closest cell reached.
 */
export function findPath(w: World, from: number, goal: number, daylight: number): number[] {
  const tiles = w.tiles;
  const gx = goal % W;
  const gy = (goal - gx) / W;
  const hcost = (i: number) => {
    const x = i % W;
    return Math.abs(x - gx) + Math.abs((i - x) / W - gy);
  };
  const g = new Map<number, number>([[from, 0]]);
  const came = new Map<number, number>();
  // Binary heap of [f, node].
  const heap: number[] = [];
  const fs: number[] = [];
  const push = (f: number, n: number) => {
    heap.push(n);
    fs.push(f);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (fs[p]! < fs[k]! || (fs[p] === fs[k] && heap[p]! <= heap[k]!)) break;
      [heap[p], heap[k]] = [heap[k]!, heap[p]!];
      [fs[p], fs[k]] = [fs[k]!, fs[p]!];
      k = p;
    }
  };
  const pop = (): number => {
    const top = heap[0]!;
    const ln = heap.pop()!;
    const lf = fs.pop()!;
    if (heap.length) {
      heap[0] = ln;
      fs[0] = lf;
      let k = 0;
      for (;;) {
        const a = 2 * k + 1;
        const b = a + 1;
        let m = k;
        if (a < heap.length && (fs[a]! < fs[m]! || (fs[a] === fs[m] && heap[a]! < heap[m]!))) m = a;
        if (b < heap.length && (fs[b]! < fs[m]! || (fs[b] === fs[m] && heap[b]! < heap[m]!))) m = b;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k]!, heap[m]!];
        [fs[m], fs[k]] = [fs[k]!, fs[m]!];
        k = m;
      }
    }
    return top;
  };
  push(hcost(from), from);
  let best = from;
  let bestH = hcost(from);
  let expanded = 0;
  let end = -1;
  while (heap.length && expanded < PATH_NODES) {
    const c = pop();
    expanded++;
    const hc = hcost(c);
    if (hc <= 1) {
      end = c;
      break;
    }
    if (hc < bestH) {
      bestH = hc;
      best = c;
    }
    const cx = c % W;
    const gc = g.get(c)!;
    for (const n of [c - W, c + W, cx > 0 ? c - 1 : -1, cx < W - 1 ? c + 1 : -1]) {
      if (n < 0 || n >= W * H) continue;
      if (!crawlable(tiles, n) || lightAt(w, n, daylight) >= CRAWLER_BURN_LIGHT) continue;
      const ng = gc + 1;
      if (ng >= (g.get(n) ?? Infinity)) continue;
      g.set(n, ng);
      came.set(n, c);
      push(ng + hcost(n), n);
    }
  }
  let at = end >= 0 ? end : best;
  const path: number[] = [];
  while (at !== from && came.has(at)) {
    path.push(at);
    at = came.get(at)!;
  }
  return path.reverse();
}

export function cellOf(x: number, y: number): number {
  const tx = Math.max(0, Math.min(W - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(H - 1, Math.floor(y)));
  return ty * W + tx;
}

/** The open cell on top of the ground in column x (searching from row `from`). */
export function groundTop(tiles: Uint8Array, x: number, from: number): number {
  let y = Math.max(1, from);
  while (y < H - 1 && !isSolid(tiles[y * W + x]!)) y++;
  return y - 1;
}

/**
 * Try to spawn one crawler near the player. `above` is the row to search down
 * from for open ground (at night above ground they come over the land), or
 * null to pick any dark cell (caves).
 */
export function trySpawn(w: World, rng: RngState, px: number, py: number, daylight: number, nextId: number, above: ((x: number) => number) | null = null): Crawler | null {
  for (let k = 0; k < 8; k++) {
    const dx = (12 + nextInt(rng, 19)) * (nextFloat(rng) < 0.5 ? -1 : 1);
    const dy = nextInt(rng, 21) - 10;
    const tx = Math.floor(px) + dx;
    if (tx < 1 || tx >= W - 1) continue;
    const ty = above ? groundTop(w.tiles, tx, above(tx)) : Math.floor(py) + dy;
    if (ty < 1 || ty >= H - 1) continue;
    const i = ty * W + tx;
    if (!crawlable(w.tiles, i)) continue;
    if (lightAt(w, i, daylight) > SPAWN_DARK) continue;
    return { id: nextId, x: tx + 0.5, y: ty + 0.5, hp: CRAWLER_HP, cd: 0, path: [], repath: 0, stuck: 0 };
  }
  return null;
}

/** Move a crawler one fine step along its path. */
export function stepCrawler(w: World, c: Crawler, dt: number): void {
  let budget = CRAWLER_SPEED * dt;
  while (budget > 0 && c.path.length) {
    const next = c.path[0]!;
    if (tileDef(w.tiles[next]!).solid || tileDef(w.tiles[next]!).blocksCrawlers) {
      c.path.length = 0;
      c.repath = 0;
      break;
    }
    const nx = (next % W) + 0.5;
    const ny = Math.floor(next / W) + 0.5;
    const dx = nx - c.x;
    const dy = ny - c.y;
    const d = Math.hypot(dx, dy);
    if (d <= budget) {
      c.x = nx;
      c.y = ny;
      budget -= d;
      c.path.shift();
    } else {
      c.x += (dx / d) * budget;
      c.y += (dy / d) * budget;
      budget = 0;
    }
  }
  // Buried by a falling tile or a placed block: crushed.
  if (tileDef(w.tiles[cellOf(c.x, c.y)]!).solid) c.hp = 0;
}

export function daylightAt(clock: number): number {
  const f = clock - Math.floor(clock);
  if (f < 0.58) return 1;
  if (f < 0.66) return 1 - ((f - 0.58) / 0.08) * 0.88;
  if (f < 0.94) return 0.12;
  return 0.12 + ((f - 0.94) / 0.06) * 0.88;
}

export function isNight(clock: number): boolean {
  return daylightAt(clock) < 0.5;
}

export { T };
