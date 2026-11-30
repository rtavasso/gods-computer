// Strata's bots. They play only through `act`, the way a person would with
// keys and a mouse, and read the whole state to decide (a bot is a tool, not
// a fair player). The progression bot chops a tree, makes a bench and wooden
// tools, digs a staircase down for stone, iron and coal, smelts, makes iron
// tools and then a crystal pickaxe, and seals itself into a pocket of rock
// every night. Checks 3, 4 and 7 in docs/universes/strata.md use them.
//
// A bot keeps working notes (its current move, target, furniture to take
// back) in a WeakMap keyed by the state object, so each run starts clean and
// a run is reproducible from its seed. Every random choice uses the bot's own
// rng.
import type { BotInput, UniverseBot } from '../../core/bot.ts';
import { nextInt, type RngState } from '../../core/rng.ts';
import type { UniverseContext } from '../../core/universe.ts';
import type { StrataAction } from './actions.sim.ts';
import { BODY_H, MAX_HP } from './entities.sim.ts';
import { bestPick, benchNear, craftable, reachOf } from './rules.sim.ts';
import { countItem, type Furnace, type StrataState } from './state.sim.ts';
import { H, ITEMS, T, W, recipeById, tileDef } from './tiles.sim.ts';
import { isSolid, type World } from './world.sim.ts';

type Out = BotInput<StrataAction>[];

/** One step between standing places: clear `clear`, make `floor` solid, walk to (tx, ty). */
interface Move {
  fx: number;
  fy: number;
  tx: number;
  /** Ground row to stand on (p.y). */
  ty: number;
  clear: number[];
  /** Tile that must be solid to walk onto, or -1 (a short drop is fine). */
  floor: number;
  frames: number;
  /** Frames allowed before giving up. */
  budget: number;
  /** Rough seconds of digging and building, for choosing between moves. */
  cost: number;
}

interface Mem {
  move: Move | null;
  /** Tile sought (index) and what kind of goal it serves. */
  target: number;
  goal: string;
  goalFrames: number;
  banned: Set<number>;
  zig: number;
  /** Our furniture to take back before moving on. */
  pickup: number[];
  furnaceAt: number;
  healing: boolean;
  /** Frames since the bot last made progress on its goal. */
  idle: number;
  /** Planned stand cells toward `routeFor`, and how far along. */
  route: number[] | null;
  routeFor: number;
  routeAt: number;
  replans: number;
}

const notes = new WeakMap<StrataState, Mem>();

function memFor(s: StrataState, rng: RngState): Mem {
  let m = notes.get(s);
  if (!m) {
    m = { move: null, target: -1, goal: '', goalFrames: 0, banned: new Set(), zig: nextInt(rng, 2) ? 1 : -1, pickup: [], furnaceAt: -1, healing: false, idle: 0, route: null, routeFor: -1, routeAt: 0, replans: 0 };
    notes.set(s, m);
  }
  return m;
}

// ---------------------------------------------------------------- reading the world

const at = (x: number, y: number) => y * W + x;
function tileAt(w: World, x: number, y: number): number {
  if (x < 0 || x >= W || y >= H) return T.BEDROCK;
  if (y < 0) return T.AIR;
  return w.tiles[at(x, y)]!;
}
const solidAt = (w: World, x: number, y: number) => isSolid(tileAt(w, x, y));
const sealing = (t: number) => isSolid(t) || t === T.DOOR || t === T.DOOR_TOP;

/**
 * What the bot carries that planning needs, read once per decision: the best
 * pickaxe and whether it has blocks to build with. (Planning runs thousands
 * of moves; reading the pack for each would be slow.)
 */
const kit = { tier: 0, speed: 1, block: false };
function readKit(s: StrataState): void {
  const p = bestPick(s.inv);
  kit.tier = p.tier;
  kit.speed = p.speed;
  kit.block = blockToPlace(s) !== null;
}

/** Can the bot dig this tile out now (or is it already open)? */
function diggable(_s: StrataState, w: World, x: number, y: number): boolean {
  if (x < 1 || x >= W - 1 || y < 1 || y >= H - 1) return false;
  const t = w.tiles[y * W + x]!;
  if (!isSolid(t)) return true;
  const d = tileDef(t);
  return d.tier <= kit.tier && Number.isFinite(d.hardness);
}

/** Blocks the bot is willing to build with, best first. Stone is kept for tools and the furnace. */
function blockToPlace(s: StrataState): string | null {
  for (const id of ['dirt', 'slate', 'basalt', 'bricks']) if (countItem(s.inv, id) > 0) return id;
  if (countItem(s.inv, 'stone') > 16) return 'stone';
  if (countItem(s.inv, 'planks') > 12) return 'planks';
  if (countItem(s.inv, 'stone') > 0 && countItem(s.inv, 'furnace') + s.furnaces.length > 0) return 'stone';
  return null;
}

function surfaceY(w: World, x: number): number {
  return w.base.terrain.surface[Math.max(0, Math.min(W - 1, Math.floor(x)))]!;
}

function standCell(s: StrataState): [number, number] {
  return [Math.floor(s.player.x), Math.round(s.player.y)];
}

function distToTile(s: StrataState, i: number): number {
  const x = i % W;
  const y = (i - x) / W;
  return Math.hypot(x + 0.5 - s.player.x, y + 0.5 - (s.player.y - BODY_H / 2));
}

/** The tile is under the body's feet (mining it would drop us). */
function underFeet(s: StrataState, i: number): boolean {
  const x = i % W;
  const y = (i - x) / W;
  const p = s.player;
  return y === Math.round(p.y) && x >= Math.floor(p.x - 0.35) && x <= Math.floor(p.x + 0.35);
}

function bodyCells(s: StrataState): number[] {
  const p = s.player;
  const out: number[] = [];
  const x0 = Math.floor(p.x - 0.35 + 1e-6);
  const x1 = Math.floor(p.x + 0.35 - 1e-6);
  const y0 = Math.floor(p.y - BODY_H + 1e-6);
  const y1 = Math.floor(p.y - 1e-6);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && x < W && y >= 0 && y < H) out.push(at(x, y));
  return out;
}

// ---------------------------------------------------------------- actions

function setInput(s: StrataState, out: Out, dir: number): void {
  const left = dir < 0;
  const right = dir > 0;
  const c = s.input;
  if (c.left !== left || c.right !== right || c.jump || c.down) out.push({ action: { type: 'input', left, right, jump: false, down: false } });
}

function aimAt(s: StrataState, out: Out, i: number): void {
  const x = i % W;
  const y = (i - x) / W;
  if (!s.aim || s.aim.x !== x || s.aim.y !== y || !s.aim.mining) out.push({ action: { type: 'aim', x, y, mining: true } });
}

function aimOff(s: StrataState, out: Out): void {
  if (s.aim) out.push({ action: { type: 'aim', x: null, y: null, mining: false } });
}

/** Stand still and dig tile i. */
function dig(s: StrataState, out: Out, i: number): void {
  setInput(s, out, 0);
  aimAt(s, out, i);
}

/** Put the item in hand (a hotbar slot). Returns false if it isn't carried. */
function hold(s: StrataState, out: Out, id: string): boolean {
  let k = s.inv.findIndex((st) => st?.id === id);
  if (k < 0) return false;
  if (k >= 10) {
    out.push({ action: { type: 'swap', a: k, b: 9 } });
    k = 9;
  }
  if (s.sel !== k) out.push({ action: { type: 'select', slot: k } });
  return true;
}

function placeItem(s: StrataState, out: Out, id: string, i: number): boolean {
  if (!hold(s, out, id)) return false;
  setInput(s, out, 0);
  aimOff(s, out);
  out.push({ action: { type: 'place', x: i % W, y: Math.floor(i / W) } });
  return true;
}

/** Walk to x (a tile middle), easing in so the body ends up inside one column. Returns true when there. */
function walkTo(s: StrataState, out: Out, x: number): boolean {
  const p = s.player;
  const dx = x - p.x;
  if (Math.abs(dx) < 0.08 && Math.abs(p.vx) < 0.6) {
    setInput(s, out, 0);
    return true;
  }
  const dir = Math.sign(dx);
  const want = Math.min(5.5, Math.sqrt(2 * 35 * Math.abs(dx)));
  setInput(s, out, p.vx * dir < want - 0.25 ? dir : 0);
  return false;
}

/** Does a tile have something next to it to build onto? */
function buildable(w: World, i: number): boolean {
  const x = i % W;
  return [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1].some((n) => n >= 0 && n < W * H && w.tiles[n] !== T.AIR);
}

/** First solid row below (x, y), or -1 if none within `max` rows. */
function groundBelow(w: World, x: number, y: number, max: number): number {
  for (let k = 1; k <= max; k++) if (solidAt(w, x, y + k)) return y + k;
  return -1;
}

// ---------------------------------------------------------------- moving

/** Candidate move from (c, Y) one column in direction d, rising (v −1), level (0) or falling (+1). */
function makeMove(s: StrataState, w: World, c: number, Y: number, d: number, v: number): Move | null {
  const x = c + d;
  if (x < 2 || x >= W - 2) return null;
  let clear: [number, number][];
  let floorY: number;
  if (v === 0) {
    clear = [[x, Y - 2], [x, Y - 1]];
    floorY = Y;
  } else if (v < 0) {
    if (Y - 3 < 1) return null;
    clear = [[c, Y - 3], [x, Y - 3], [x, Y - 2]];
    floorY = Y - 1;
  } else {
    if (Y + 1 >= H - 2) return null;
    clear = [[x, Y - 2], [x, Y - 1], [x, Y]];
    floorY = Y + 1;
  }
  for (const [cx, cy] of clear) if (!diggable(s, w, cx, cy)) return null;
  let cost = 0;
  for (const [cx, cy] of clear) cost += digSeconds(s, w, cx, cy);
  const ft = tileAt(w, x, floorY);
  let floor = at(x, floorY);
  let ty = floorY;
  if (!isSolid(ft)) {
    // Fill the gap with a block, or drop onto ground a few tiles down.
    const open = new Set(clear.map(([a, b]) => at(a, b)));
    const onto = [floor - W, floor + W, floor - 1, floor + 1].some((n) => !open.has(n) && w.tiles[n] !== T.AIR);
    const canFill = kit.block && onto && (ft === T.AIR || diggable(s, w, x, floorY));
    const land = ft === T.AIR ? groundBelow(w, x, floorY, 5) : -1;
    if (land >= 0 && (!canFill || land - floorY <= 2)) {
      floor = -1;
      ty = land;
      cost += 0.2 + 0.1 * (land - floorY);
    } else if (canFill) cost += 0.8 + digSeconds(s, w, x, floorY);
    else return null;
  }
  const budget = Math.round((cost * 1.6 + 3) * 60);
  return { fx: c, fy: Y, tx: x, ty, clear: clear.map(([a, b]) => at(a, b)), floor, frames: 0, budget, cost };
}

/** Rough seconds to dig a tile out (0 if open). */
function digSeconds(_s: StrataState, w: World, x: number, y: number): number {
  const t = tileAt(w, x, y);
  if (!isSolid(t)) return t === T.AIR ? 0 : 0.2;
  return (tileDef(t).hardness * DEPTH[y]!) / kit.speed;
}

/** Hardness multiplier by row. */
const DEPTH = Float64Array.from({ length: H }, (_, y) => 3 ** (Math.max(0, y - 60) / 50));

/**
 * Pick the next move toward ground cell (gx, gy): the cheapest to dig and
 * build, weighed by how far it takes us the wrong way. Far across, the bot
 * follows the lie of the land; far down, it digs a staircase.
 */
function planMove(s: StrataState, w: World, m: Mem, gx: number, gy: number): Move | null {
  const [c, Y] = standCell(s);
  const dx = gx - c;
  const dy = gy - Y;
  const d0 = dx > 0 ? 1 : dx < 0 ? -1 : m.zig;
  const vy = Math.sign(dy);
  const steep = Math.abs(dy) >= Math.abs(dx) - 1;
  const wv = steep ? 4 : 0.7;
  let best: Move | null = null;
  let bestScore = Infinity;
  for (const d of [d0, -d0]) {
    for (const v of [-1, 0, 1]) {
      const mv = makeMove(s, w, c, Y, d, v);
      if (!mv) continue;
      let score = mv.cost;
      if (d !== d0) score += dx === 0 ? 1.5 : 12;
      if (vy === 0) score += v === 0 ? 0 : 0.4;
      else score += v === vy ? 0 : v === 0 ? wv : 2 * wv;
      if (score < bestScore) {
        bestScore = score;
        best = mv;
      }
    }
  }
  if (best && dx === 0) m.zig = -m.zig;
  return best;
}

// A* over standing places, each step one of the moves above, costed in
// seconds of digging, building and walking. Scratch arrays are shared (the
// search resets them by stamp), so a search allocates almost nothing.
/** How the searches went, for tuning (never read by the bot itself). */
export const ROUTES = { calls: 0, nodes: 0, found: 0, partial: 0, none: 0 };
const G = new Float64Array(W * H);
const FROM = new Int32Array(W * H);
/** The rise (−1, 0, +1) of the move that reached each cell. */
const VIA = new Int8Array(W * H);
const STAMP = new Int32Array(W * H);
const CLOSED = new Int32Array(W * H);
let stamp = 0;

/**
 * Stand cells (index y·W + x, y the ground row) from here to the first cell
 * where `done` holds, or toward the closest one found if the search runs
 * out. Null if no move is possible at all.
 */
function route(s: StrataState, w: World, done: (x: number, y: number) => boolean, h: (x: number, y: number) => number, nodes = 2500): number[] | null {
  ROUTES.calls++;
  const [c0, Y0] = standCell(s);
  const start = at(c0, Y0);
  stamp++;
  G[start] = 0;
  FROM[start] = -1;
  STAMP[start] = stamp;
  const heap: number[] = [start];
  const fs: number[] = [h(c0, Y0)];
  let best = start;
  let bestH = fs[0]!;
  let end = -1;
  let expanded = 0;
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
  while (heap.length && expanded < nodes) {
    const n = pop();
    if (CLOSED[n] === stamp) continue;
    CLOSED[n] = stamp;
    expanded++;
    ROUTES.nodes++;
    const x = n % W;
    const y = (n - x) / W;
    if (done(x, y)) {
      end = n;
      break;
    }
    const hn = h(x, y);
    if (hn < bestH) {
      bestH = hn;
      best = n;
    }
    for (const d of [-1, 1]) {
      for (const v of [-1, 0, 1]) {
        const mv = makeMove(s, w, x, y, d, v);
        if (!mv) continue;
        const k = at(mv.tx, mv.ty);
        const g = G[n]! + mv.cost + 0.25 + (v < 0 ? 0.1 : 0);
        if (STAMP[k] === stamp && G[k]! <= g) continue;
        STAMP[k] = stamp;
        G[k] = g;
        FROM[k] = n;
        VIA[k] = v;
        push(g + h(mv.tx, mv.ty), k);
      }
    }
  }
  if (end >= 0) ROUTES.found++;
  else if (best !== start) ROUTES.partial++;
  else ROUTES.none++;
  const last = end >= 0 ? end : best;
  if (last === start) return end >= 0 ? [] : null;
  // Each step is the cell times 4 plus the move's rise + 1.
  const path: number[] = [];
  for (let k = last; k !== start && k >= 0; k = FROM[k]!) path.push(k * 4 + VIA[k]! + 1);
  return path.reverse();
}

/** Follow the planned route one move at a time. */
function follow(s: StrataState, w: World, out: Out, m: Mem, plan: () => number[] | null, key: number): Step {
  if (!m.move) {
    if (!s.player.ground) {
      setInput(s, out, 0);
      return 'working';
    }
    const [c, Y] = standCell(s);
    if (!walkTo(s, out, c + 0.5)) return 'working';
    if (m.routeFor !== key) {
      m.route = null;
      m.routeFor = key;
      m.replans = 0;
    }
    if (!m.route || m.routeAt >= m.route.length) {
      if (++m.replans > 12) return 'failed';
      m.route = plan();
      m.routeAt = 0;
      if (!m.route) return 'failed';
      if (!m.route.length) return 'done';
    }
    const step = m.route[m.routeAt++]!;
    const cell = step >> 2;
    const nx = cell % W;
    const ny = (cell - nx) / W;
    let mv: Move | null = null;
    if (Math.abs(nx - c) === 1) {
      // The planned move, or another that lands in the same place now that the ground has changed.
      for (const v of [(step & 3) - 1, -1, 0, 1]) {
        const k = makeMove(s, w, c, Y, nx - c, v);
        if (k && k.tx === nx && k.ty === ny) {
          mv = k;
          break;
        }
      }
    }
    if (!mv) {
      m.route = null;
      return 'working';
    }
    m.move = mv;
  }
  const r = runMove(s, w, out, m.move);
  if (r !== 'working') m.move = null;
  if (r === 'failed') m.route = null;
  return 'working';
}

type Step = 'working' | 'done' | 'failed';

function runMove(s: StrataState, w: World, out: Out, mv: Move): Step {
  const p = s.player;
  mv.frames++;
  if (mv.frames > mv.budget) return 'failed';
  const c = Math.floor(p.x);
  const inFrom = c === mv.fx && Math.abs(Math.round(p.y) - mv.fy) === 0;
  for (const i of mv.clear) {
    if (isSolid(w.tiles[i]!)) {
      if (!inFrom || !p.ground) return 'failed';
      dig(s, out, i);
      return 'working';
    }
  }
  if (mv.floor >= 0 && !isSolid(w.tiles[mv.floor]!)) {
    if (!inFrom || !p.ground) return 'failed';
    if (w.tiles[mv.floor] !== T.AIR) {
      dig(s, out, mv.floor);
      return 'working';
    }
    const b = blockToPlace(s);
    if (!b || s.crawlers.some((k) => Math.floor(k.x) === mv.floor % W && Math.floor(k.y) === Math.floor(mv.floor / W))) return 'failed';
    placeItem(s, out, b, mv.floor);
    return 'working';
  }
  aimOff(s, out);
  if (!p.ground) {
    setInput(s, out, 0);
    return 'working';
  }
  const there = walkTo(s, out, mv.tx + 0.5);
  if (there && c === mv.tx) return 'done';
  return 'working';
}

/**
 * Head for ground cell (gx, gy), one move at a time. Returns 'done' when
 * standing there.
 */
function travel(s: StrataState, w: World, out: Out, m: Mem, gx: number, gy: number): Step {
  const [c, Y] = standCell(s);
  if (!m.move && c === gx && Y === gy && s.player.ground) return walkTo(s, out, gx + 0.5) ? 'done' : 'working';
  if (!m.move) {
    if (!s.player.ground) {
      setInput(s, out, 0);
      return 'working';
    }
    if (!walkTo(s, out, c + 0.5)) return 'working';
    m.move = planMove(s, w, m, gx, gy);
    if (!m.move) return 'failed';
  }
  const r = runMove(s, w, out, m.move);
  if (r !== 'working') m.move = null;
  if (r === 'failed') return 'failed';
  return 'working';
}

// ---------------------------------------------------------------- fighting and safety

function fight(s: StrataState, ctx: UniverseContext, out: Out): void {
  if (s.player.attackCd > 0) return;
  const reach = reachOf(ctx);
  const mx = s.player.x;
  const my = s.player.y - BODY_H / 2;
  let best = -1;
  let bd = Infinity;
  for (const c of s.crawlers) {
    const d = Math.hypot(c.x - mx, c.y - my);
    if (d <= reach + 0.4 && d < bd) {
      bd = d;
      best = c.id;
    }
  }
  if (best >= 0) out.push({ action: { type: 'attack', id: best } });
}

function nightFalling(s: StrataState): boolean {
  const f = s.clock - Math.floor(s.clock);
  return f >= 0.6 && f < 0.97;
}

/**
 * Seal a pocket of rock around the body (both rows walled, a roof, a floor).
 * Returns true once sealed.
 */
function shelter(s: StrataState, w: World, out: Out, m: Mem): boolean {
  const p = s.player;
  if (!p.ground) {
    setInput(s, out, 0);
    return false;
  }
  const [c, Y] = standCell(s);
  if (!walkTo(s, out, c + 0.5)) return false;
  for (const i of bodyCells(s)) {
    if (isSolid(w.tiles[i]!)) {
      dig(s, out, i);
      return false;
    }
  }
  if (!solidAt(w, c, Y)) return false;
  const walls = [at(c - 1, Y - 1), at(c + 1, Y - 1), at(c - 1, Y - 2), at(c + 1, Y - 2), at(c, Y - 3)];
  for (const i of walls) {
    const t = w.tiles[i]!;
    if (sealing(t)) continue;
    if (t !== T.AIR) {
      if (!diggable(s, w, i % W, Math.floor(i / W))) continue;
      dig(s, out, i);
      return false;
    }
    if (s.crawlers.some((k) => Math.floor(k.x) === i % W && Math.floor(k.y) === Math.floor(i / W))) return false;
    const b = blockToPlace(s) ?? (countItem(s.inv, 'stone') > 0 ? 'stone' : countItem(s.inv, 'planks') > 0 ? 'planks' : null);
    if (!b) {
      // Nothing to build with: dig some out of the ground nearby (never under the walls).
      const keep = new Set([at(c, Y), at(c - 1, Y), at(c + 1, Y), ...walls]);
      for (const [dx, dy] of [[-2, 0], [2, 0], [-2, 1], [2, 1], [0, 1], [-1, 1], [1, 1], [-3, 0], [3, 0], [-2, -1], [2, -1]] as const) {
        const x = c + dx;
        const y = Y + dy;
        const k = at(x, y);
        if (keep.has(k) || !isSolid(tileAt(w, x, y)) || !diggable(s, w, x, y)) continue;
        if (dx === 0 && dy === 1) continue; // under the floor
        dig(s, out, k);
        return false;
      }
      return false;
    }
    if (buildable(w, i)) {
      placeItem(s, out, b, i);
      return false;
    }
    // Nothing to build onto: put a block beside it first.
    const x = i % W;
    const y = (i - x) / W;
    for (const [hx, hy] of [[x + 1, y], [x - 1, y], [x, y - 1]] as const) {
      const h = at(hx, hy);
      if (hx === c && (hy === Y - 1 || hy === Y - 2)) continue;
      if (tileAt(w, hx, hy) === T.AIR && buildable(w, h)) {
        placeItem(s, out, b, h);
        return false;
      }
    }
    return false;
  }
  void m;
  setInput(s, out, 0);
  return true;
}

// ---------------------------------------------------------------- what to do

const TOOLS = ['wood_pick', 'wood_sword', 'stone_pick', 'stone_sword', 'iron_pick', 'iron_sword', 'crystal_pick'] as const;
const has = (s: StrataState, id: string) => countItem(s.inv, id) > 0;

function barsWanted(s: StrataState): number {
  return (has(s, 'iron_pick') ? 0 : 3) + (has(s, 'iron_sword') ? 0 : 2) + (has(s, 'crystal_pick') ? 0 : 2);
}

/** Sticks still to make for the tools not yet made. */
function sticksWanted(s: StrataState): number {
  let n = 0;
  for (const t of TOOLS) {
    if (has(s, t)) continue;
    const r = recipeById(t)!;
    for (const [id, k] of r.needs) if (id === 'stick') n += k;
  }
  return n;
}

/** Planks a recipe takes, counting the planks its missing sticks are made from. */
function planksFor(s: StrataState, id: string): number {
  const r = recipeById(id);
  if (!r) return 0;
  let n = 0;
  for (const [need, k] of r.needs) {
    if (need === 'planks') n += k;
    if (need === 'stick') n += 2 * Math.ceil(Math.max(0, k - countItem(s.inv, 'stick')) / 4);
  }
  return n;
}

/** Could this be made now, turning logs into planks and planks into sticks if need be? */
function canMake(s: StrataState, id: string): boolean {
  const r = recipeById(id);
  if (!r) return false;
  for (const [need, k] of r.needs) if (need !== 'stick' && need !== 'planks' && countItem(s.inv, need) < k) return false;
  return planksFor(s, id) <= countItem(s.inv, 'planks') + 4 * countItem(s.inv, 'log');
}

/** The next thing to make at a bench, or null. */
function benchWant(s: StrataState): string | null {
  for (const t of TOOLS) if (!has(s, t) && canMake(s, t)) return t;
  if (needFurnaceItem(s) && countItem(s.inv, 'stone') >= 10) return 'furnace';
  return null;
}

function needFurnaceItem(s: StrataState): boolean {
  return countItem(s.inv, 'iron_ore') > 0 && countItem(s.inv, 'iron_bar') < barsWanted(s) && !has(s, 'furnace') && !furnaceNear(s);
}

/** A furnace within reach (one left behind after a fall doesn't count). */
function furnaceNear(s: StrataState): Furnace | undefined {
  return s.furnaces.find((f) => distToTile(s, f.at) <= 3.5);
}

/** Fuel carried, in items it can smelt (planks past what tools need count too). */
function fuelCarried(s: StrataState): number {
  return countItem(s.inv, 'coal') * 8 + countItem(s.inv, 'log') * 3;
}

/** Wood still to gather, in planks. */
function woodShort(s: StrataState): number {
  const planks = countItem(s.inv, 'log') * 4 + countItem(s.inv, 'planks') + countItem(s.inv, 'stick') / 2;
  let need = 0;
  if (!has(s, 'workbench') && !has(s, 'wood_pick')) need += 6;
  if (!has(s, 'wood_pick')) need += 3;
  if (!has(s, 'wood_sword')) need += 2;
  need += Math.ceil(Math.max(0, sticksWanted(s) - countItem(s.inv, 'stick')) / 4) * 2;
  if (!has(s, 'coal')) need += 12; // three logs to burn
  return Math.max(0, need - planks);
}

/** Craft one thing by hand or at the bench. Returns false if there is nothing to do. */
function craftNext(s: StrataState, w: World, out: Out, m: Mem): boolean {
  const logs = countItem(s.inv, 'log');
  const planks = countItem(s.inv, 'planks');
  // Spare logs to planks, keeping three to burn.
  if (logs > 3 && planks < 24) {
    out.push({ action: { type: 'craft', recipe: 'planks', n: logs - 3 } });
    return true;
  }
  const sticks = countItem(s.inv, 'stick');
  // Sticks for every tool to come, made while the wood is at hand.
  const spare = planks - (has(s, 'wood_pick') ? 0 : 3 + (has(s, 'workbench') || benchNear(s, w) ? 0 : 6));
  if (sticks < sticksWanted(s) && spare >= 2) {
    out.push({ action: { type: 'craft', recipe: 'stick', n: Math.min(Math.floor(spare / 2), Math.ceil((sticksWanted(s) - sticks) / 4)) } });
    return true;
  }
  if (countItem(s.inv, 'coal') > 1 && sticks > sticksWanted(s) && countItem(s.inv, 'torch') < 16) {
    out.push({ action: { type: 'craft', recipe: 'torch', n: 1 } });
    return true;
  }
  const want = benchWant(s);
  if (!want) return false;
  const benchHere = benchNear(s, w);
  // Planks for the bench (if we must make one) and the recipe.
  const needPlanks = planksFor(s, want) + (benchHere || has(s, 'workbench') ? 0 : 6);
  if (planks < needPlanks && logs > 0) {
    out.push({ action: { type: 'craft', recipe: 'planks', n: Math.min(logs, Math.ceil((needPlanks - planks) / 4)) } });
    return true;
  }
  if (!benchHere) {
    if (!has(s, 'workbench')) {
      if (planks >= 6) {
        out.push({ action: { type: 'craft', recipe: 'workbench', n: 1 } });
        return true;
      }
      return false;
    }
    return placeFurniture(s, w, out, m, 'workbench');
  }
  const r = recipeById(want)!;
  const stickNeed = r.needs.find(([id]) => id === 'stick')?.[1] ?? 0;
  if (sticks < stickNeed) {
    out.push({ action: { type: 'craft', recipe: 'stick', n: Math.ceil((stickNeed - sticks) / 4) } });
    return true;
  }
  if (craftable(s, want) > 0) {
    out.push({ action: { type: 'craft', recipe: want, n: 1 } });
    return true;
  }
  return false;
}

/** Put furniture down by the feet (or beside them) and note it to take back. */
function placeFurniture(s: StrataState, w: World, out: Out, m: Mem, id: string): boolean {
  const p = s.player;
  if (!p.ground) return true;
  const [c, Y] = standCell(s);
  if (!walkTo(s, out, c + 0.5)) return true;
  for (const x of [c, c - 1, c + 1]) {
    const i = at(x, Y - 1);
    if (w.tiles[i] === T.AIR && solidAt(w, x, Y)) {
      placeItem(s, out, id, i);
      if (!m.pickup.includes(i)) m.pickup.push(i);
      if (id === 'furnace') m.furnaceAt = i;
      return true;
    }
  }
  // No room: open the feet cell beside us.
  for (const x of [c - 1, c + 1]) {
    const i = at(x, Y - 1);
    if (isSolid(w.tiles[i]!) && solidAt(w, x, Y) && diggable(s, w, x, Y - 1)) {
      dig(s, out, i);
      return true;
    }
  }
  return false;
}

/** Take back furniture we put down (all but `keep`). Returns true while busy. */
function pickUp(s: StrataState, w: World, out: Out, m: Mem, keep: number): boolean {
  for (let k = 0; k < m.pickup.length; ) {
    const i = m.pickup[k]!;
    const t = w.tiles[i]!;
    if ((t !== T.BENCH && t !== T.FURNACE) || (i !== keep && distToTile(s, i) > 3.5)) {
      m.pickup.splice(k, 1);
      continue;
    }
    if (i === keep) {
      k++;
      continue;
    }
    const f = t === T.FURNACE ? s.furnaces.find((q) => q.at === i) : undefined;
    if (f && (f.out || f.input || f.fuel)) out.push({ action: { type: 'furnace', at: i, op: 'take' } });
    dig(s, out, i);
    return true;
  }
  return false;
}

const FUELS = ['coal', 'log', 'planks'] as const;

function hasFuel(s: StrataState): boolean {
  return FUELS.some((id) => has(s, id));
}

/** This furnace still has work the bot can see through: a fire, fuel to feed it, or bars to take. */
function furnaceBusy(s: StrataState, f: Furnace): boolean {
  if (f.out && !f.input) return true;
  if (!f.input) return false;
  return f.cooking || f.credits > 0 || !!f.fuel || hasFuel(s);
}

/** Smelt the iron ore carried. Returns true while busy. */
function smelt(s: StrataState, w: World, out: Out, m: Mem): boolean {
  const f = s.furnaces.find((k) => k.at === m.furnaceAt && distToTile(s, k.at) <= 3.5) ?? furnaceNear(s);
  if (f) m.furnaceAt = f.at;
  else {
    if (!has(s, 'furnace')) return false;
    return placeFurniture(s, w, out, m, 'furnace');
  }
  const ore = countItem(s.inv, 'iron_ore');
  if (ore > 0 && (!f.input || f.input.id === 'iron_ore')) {
    const k = s.inv.findIndex((st) => st?.id === 'iron_ore');
    out.push({ action: { type: 'furnace', at: f.at, op: 'in', slot: k, n: ore } });
    return true;
  }
  if (!furnaceBusy(s, f)) return false;
  const toCook = (f.input?.n ?? 0) - f.credits + (f.cooking ? -1 : 0);
  const fuelIn = (f.fuel ? (ITEMS[f.fuel.id]?.fuel ?? 0) * f.fuel.n : 0);
  if (toCook > fuelIn) {
    for (const id of FUELS) {
      const k = s.inv.findIndex((st) => st?.id === id);
      if (k < 0 || (f.fuel && f.fuel.id !== id)) continue;
      const per = ITEMS[id]!.fuel!;
      const n = Math.min(s.inv[k]!.n, Math.ceil((toCook - fuelIn) / per));
      out.push({ action: { type: 'furnace', at: f.at, op: 'fuel', slot: k, n } });
      return true;
    }
  }
  if (f.out && (!f.input || f.out.n >= 12)) {
    out.push({ action: { type: 'furnace', at: f.at, op: 'take', what: 'out' } });
    return true;
  }
  if (f.input) {
    // Waiting on the fire: dig any ore within reach meanwhile.
    setInput(s, out, 0);
    if (!oreNearby(s, w, out, [])) aimOff(s, out);
    return true;
  }
  return false;
}

const ORES = new Set<number>([T.COAL, T.IRON, T.CRYSTAL]);

/** Dig an ore tile within reach (not under the feet, not one of `keep`). */
function oreNearby(s: StrataState, w: World, out: Out, keep: readonly number[], reach = 3.6): boolean {
  const [c, Y] = standCell(s);
  let best = -1;
  let bd = Infinity;
  for (let y = Y - 6; y <= Y + 4; y++) {
    for (let x = c - 4; x <= c + 4; x++) {
      if (x < 1 || x >= W - 1 || y < 1 || y >= H - 1) continue;
      const i = at(x, y);
      if (!ORES.has(w.tiles[i]!) || !diggable(s, w, x, y) || underFeet(s, i) || keep.includes(i)) continue;
      const d = distToTile(s, i);
      if (d <= reach && d < bd) {
        bd = d;
        best = i;
      }
    }
  }
  if (best < 0) return false;
  dig(s, out, best);
  return true;
}

/** Nearest tile of a kind, weighing depth more than distance across. */
function findNearest(s: StrataState, w: World, m: Mem, kinds: ReadonlySet<number>, minY: number, maxY: number, r: number): number {
  const [c, Y] = standCell(s);
  let best = -1;
  let bd = Infinity;
  const y0 = Math.max(minY, Y - r);
  const y1 = Math.min(maxY, Y + r);
  for (let y = y0; y <= y1; y++) {
    const dy = Math.abs(y - Y) * 1.5;
    if (dy >= bd) continue;
    for (let x = Math.max(2, c - r); x <= Math.min(W - 3, c + r); x++) {
      const i = at(x, y);
      if (!kinds.has(w.tiles[i]!) || m.banned.has(i) || !diggable(s, w, x, y)) continue;
      const d = Math.abs(x - c) + dy;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  }
  return best;
}

/** Bottom tile of the nearest tree. */
function findTree(s: StrataState, w: World, m: Mem): number {
  const [c] = standCell(s);
  let best = -1;
  let bd = Infinity;
  for (let x = Math.max(2, c - 80); x <= Math.min(W - 3, c + 80); x++) {
    const top = w.base.terrain.surface[x]!;
    for (let y = Math.max(1, top - 12); y <= Math.min(H - 2, top + 4); y++) {
      const i = at(x, y);
      if (w.tiles[i] !== T.TRUNK || w.tiles[i + W] === T.TRUNK || m.banned.has(i)) continue;
      const d = Math.abs(x - c) + Math.abs(y - s.player.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
  }
  return best;
}

/** Go within reach of tile i and dig it. Returns false if it can't be reached. */
function getTile(s: StrataState, w: World, out: Out, m: Mem, i: number, ctx: UniverseContext): boolean {
  const reach = reachOf(ctx) - 0.35;
  const x = i % W;
  const y = (i - x) / W;
  if (!m.move && distToTile(s, i) <= reach && s.player.ground && !underFeet(s, i)) {
    m.replans = 0;
    dig(s, out, i);
    return true;
  }
  // From a standing place at (cx, gy) the body's middle is at (cx + 0.5, gy − 0.875).
  const near = (cx: number, gy: number) =>
    Math.hypot(x - cx, y + 0.5 - (gy - BODY_H / 2)) <= reach && !(gy === y && cx === x);
  const h = (cx: number, gy: number) => Math.max(0, Math.hypot(x - cx, y + 0.5 - (gy - BODY_H / 2)) - reach) * 0.9;
  return follow(s, w, out, m, () => route(s, w, near, h), i) !== 'failed';
}

// ---------------------------------------------------------------- the progression bot

interface Options {
  /** Only ever seal a shelter and wait in it (check 4). */
  shelterOnly?: boolean;
}

function decide(s: StrataState, ctx: UniverseContext, rng: RngState, opts: Options): Out {
  const w = s.world;
  const out: Out = [];
  if (!w) return out;
  const m = memFor(s, rng);
  const p = s.player;
  readKit(s);
  fight(s, ctx, out);

  // Dead and back at spawn: start over (the old plans are void).
  if (p.hp === MAX_HP && s.counts.deaths > 0 && m.goal === 'dead') m.goal = '';

  // Anything solid inside the body (fallen sand): dig it out first.
  if (p.ground) {
    for (const i of bodyCells(s)) {
      if (isSolid(w.tiles[i]!) && diggable(s, w, i % W, Math.floor(i / W))) {
        m.move = null;
        dig(s, out, i);
        return out;
      }
    }
  }

  if (p.hp <= 8) m.healing = true;
  if (p.hp >= 18) m.healing = false;
  if (opts.shelterOnly || nightFalling(s) || m.healing) {
    m.move = null;
    if (shelter(s, w, out, m)) {
      // Safe: smelt if a furnace is at hand, else dig ore within reach (never a wall).
      const [c, Y] = standCell(s);
      const walls = [at(c - 1, Y - 1), at(c + 1, Y - 1), at(c - 1, Y - 2), at(c + 1, Y - 2), at(c, Y - 3), at(c, Y)];
      const fire = s.furnaces.some((f) => f.at === m.furnaceAt && furnaceBusy(s, f)) || (has(s, 'iron_ore') && hasFuel(s) && countItem(s.inv, 'iron_bar') < barsWanted(s));
      if (opts.shelterOnly || !fire || !smelt(s, w, out, m)) if (opts.shelterOnly || !oreNearby(s, w, out, walls)) aimOff(s, out);
    }
    return out;
  }

  // Make what can be made, smelt what can be smelted, then take the furniture
  // back before moving on (a furnace stays while it works).
  const cooking = s.furnaces.some((f) => f.at === m.furnaceAt && furnaceBusy(s, f));
  if (!m.move && p.ground) {
    if (craftNext(s, w, out, m)) return out;
    const smeltable = has(s, 'iron_ore') && hasFuel(s) && countItem(s.inv, 'iron_bar') < barsWanted(s) && (has(s, 'furnace') || !!furnaceNear(s));
    if ((cooking || smeltable) && smelt(s, w, out, m)) return out;
    if (pickUp(s, w, out, m, cooking ? m.furnaceAt : -1)) return out;
  }

  // Where to dig next.
  const tier = bestPick(s.inv).tier;
  let goal: string;
  if (tier < 1) goal = woodShort(s) > 0 ? 'wood' : 'stuck';
  else if (tier < 2) goal = woodShort(s) > 0 && p.y < surfaceY(w, p.x) + 8 ? 'wood' : 'stone';
  else if (countItem(s.inv, 'iron_ore') + countItem(s.inv, 'iron_bar') < barsWanted(s)) goal = 'iron';
  else if (!has(s, 'furnace') && !furnaceNear(s) && barsWanted(s) > countItem(s.inv, 'iron_bar') && countItem(s.inv, 'stone') < 10) goal = 'stone';
  else if (fuelCarried(s) < countItem(s.inv, 'iron_ore')) goal = 'coal';
  else if (tier >= 3 && !has(s, 'crystal_pick') && countItem(s.inv, 'crystal') < 5) goal = 'crystal';
  else goal = 'explore';

  if (goal !== m.goal) {
    m.goal = goal;
    m.target = -1;
    m.goalFrames = 0;
  }
  m.goalFrames++;

  if (m.target >= 0) {
    const t = w.tiles[m.target]!;
    const ok = goal === 'wood' ? t === T.TRUNK : goal === 'stone' ? t === T.STONE : ORES.has(t);
    if (!ok) m.target = -1;
  }
  if (m.target < 0 && !m.move) {
    m.goalFrames = 0;
    if (goal === 'wood') m.target = findTree(s, w, m);
    else if (goal === 'stone') m.target = findNearest(s, w, m, new Set([T.STONE]), 1, 150, 40);
    else if (goal === 'iron') m.target = findNearest(s, w, m, new Set([T.IRON]), 1, 158, 90);
    else if (goal === 'coal') m.target = findNearest(s, w, m, new Set([T.COAL]), 1, 158, 90);
    else if (goal === 'crystal') m.target = findNearest(s, w, m, new Set([T.CRYSTAL]), 1, 196, 120);
    else if (goal === 'explore') m.target = findNearest(s, w, m, ORES, 1, 196, 120);
  }
  if (m.target < 0) {
    if (!m.move) {
      // Nothing in sight: dig on downward, zig-zagging.
      const [c, Y] = standCell(s);
      travel(s, w, out, m, c + m.zig * 3, Y + 3);
    } else travel(s, w, out, m, m.move.tx, m.move.ty);
    return out;
  }
  // Ore within reach on the way is worth a swing.
  if (!m.move && goal !== 'wood' && oreNearby(s, w, out, [])) return out;
  if (!getTile(s, w, out, m, m.target, ctx) || m.goalFrames > 60 * 90) {
    m.banned.add(m.target);
    m.target = -1;
    m.move = null;
  }
  return out;
}

function bot(id: string, label: string, opts: Options = {}): UniverseBot<StrataState, StrataAction> {
  return { id, label, decide: (s, ctx, rng) => decide(s, ctx, rng, opts) };
}

export const STRATA_BOTS: readonly UniverseBot<StrataState, StrataAction>[] = [
  bot('progress', 'Progression bot: tools from wood to crystal, sheltering every night'),
  bot('shelter', 'Shelter bot: seals itself in at once and waits'),
];

/** The bot's working notes for a state (tests and debugging). */
export function botNotes(s: StrataState): Readonly<Mem> | undefined {
  return notes.get(s);
}
