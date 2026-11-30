// Draws Strata's world: sky, distant hills, tiles (cached in chunks), cave
// walls, the player, crawlers and bags, then smooth tile lighting on top.
// It reads state and never changes it. Pure canvas: the screenshot script
// runs it in Node too.
import { PAL, TILE, VARIANTS, wallKind, type Art, type Ctx, type Surface } from './art.ts';
import { BODY_H, daylightAt } from './entities.sim.ts';
import { furnaceLit } from './rules.sim.ts';
import type { StrataState } from './state.sim.ts';
import { H, T, W, tileDef } from './tiles.sim.ts';
import type { World } from './world.sim.ts';

/** Tiles per chunk side; a chunk is cached as one 256 px canvas. */
const CH = 16;
const CHUNK_CAP = 72;

export interface Camera {
  /** World position at the centre of the screen, in tiles. */
  x: number;
  y: number;
  /** CSS px per tile. */
  ts: number;
  /** Screen size in CSS px. */
  w: number;
  h: number;
}

interface Chunk {
  surf: Surface;
  copy: Uint8Array;
}

export interface Renderer {
  art: Art;
  chunks: Map<number, Chunk>;
  light: Surface | null;
  lightImg: ImageData | null;
  /** Seed and ENTROPY the cached chunks belong to. */
  worldKey: string;
  /** Scratch for the light picture, reused every frame. */
  lightBuf?: Float32Array;
  solidBuf?: Uint8Array;
  openBuf?: Uint8Array;
}

export function makeRenderer(art: Art): Renderer {
  return { art, chunks: new Map(), light: null, lightImg: null, worldKey: '' };
}

function variant(x: number, y: number): number {
  let h = (x * 73856093) ^ (y * 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % VARIANTS;
}

/** Tiles that are drawn see-through, with a cave wall or the sky behind them. */
function seeThrough(t: number): boolean {
  return t === T.AIR || !tileDef(t).solid || t === T.GLASS;
}

function drawChunk(r: Renderer, w: World, cx: number, cy: number, c: Chunk): void {
  const g = c.surf.getContext('2d')!;
  g.clearRect(0, 0, CH * TILE, CH * TILE);
  const tiles = r.art.tiles as unknown as CanvasImageSource;
  const walls = r.art.walls as unknown as CanvasImageSource;
  const surface = w.base.terrain.surface;
  for (let ly = 0; ly < CH; ly++) {
    const y = cy * CH + ly;
    if (y >= H) break;
    for (let lx = 0; lx < CH; lx++) {
      const x = cx * CH + lx;
      if (x >= W) break;
      const t = w.tiles[y * W + x]!;
      const v = variant(x, y);
      if (seeThrough(t) && y > surface[x]!) g.drawImage(walls, v * TILE, wallKind(y, surface[x]!) * TILE, TILE, TILE, lx * TILE, ly * TILE, TILE, TILE);
      // A trunk inside the crown has leaves behind it, so the crown is whole.
      if (t === T.TRUNK && (w.tiles[y * W + x - 1] === T.LEAVES || w.tiles[y * W + x + 1] === T.LEAVES)) {
        g.drawImage(tiles, v * TILE, T.LEAVES * TILE, TILE, TILE, lx * TILE, ly * TILE, TILE, TILE);
        trimLeaves(g, w, x, y, lx * TILE, ly * TILE);
      }
      if (t !== T.AIR) g.drawImage(tiles, v * TILE, t * TILE, TILE, TILE, lx * TILE, ly * TILE, TILE, TILE);
      if (t === T.LEAVES) trimLeaves(g, w, x, y, lx * TILE, ly * TILE);
    }
  }
}

/** Ragged edges and rounded corners where a canopy meets open air. */
function trimLeaves(g: Ctx, w: World, x: number, y: number, px: number, py: number): void {
  const leafy = (t: number | undefined) => t === T.LEAVES || t === T.TRUNK;
  const i = y * W + x;
  const up = y > 0 && leafy(w.tiles[i - W]);
  const down = y < H - 1 && leafy(w.tiles[i + W]);
  const left = x > 0 && leafy(w.tiles[i - 1]);
  const right = x < W - 1 && leafy(w.tiles[i + 1]);
  const bite = (k: number, side: number) => {
    const h = hash1(x * 977 + y * 131 + k * 17 + side * 7919);
    return h < 0.35 ? 2 : h < 0.75 ? 1 : 0;
  };
  for (let k = 0; k < TILE; k++) {
    if (!up) g.clearRect(px + k, py, 1, bite(k, 0));
    if (!down) {
      const b = bite(k, 1);
      g.clearRect(px + k, py + TILE - b, 1, b);
    }
    if (!left) g.clearRect(px, py + k, bite(k, 2), 1);
    if (!right) {
      const b = bite(k, 3);
      g.clearRect(px + TILE - b, py + k, b, 1);
    }
  }
  const corner = (cx: number, cy: number, sx: number, sy: number) => {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4 - a; b++) g.clearRect(cx + sx * a - (sx < 0 ? 1 : 0), cy + sy * b - (sy < 0 ? 1 : 0), 1, 1);
  };
  if (!up && !left) corner(px, py, 1, 1);
  if (!up && !right) corner(px + TILE, py, -1, 1);
  if (!down && !left) corner(px, py + TILE, 1, -1);
  if (!down && !right) corner(px + TILE, py + TILE, -1, -1);
}

function chunkFor(r: Renderer, w: World, cx: number, cy: number): Chunk {
  const key = cy * 1000 + cx;
  let c = r.chunks.get(key);
  const x0 = cx * CH;
  const y0 = cy * CH;
  if (!c) {
    c = { surf: r.art.make(CH * TILE, CH * TILE), copy: new Uint8Array(CH * CH) };
    c.copy.fill(255);
    if (r.chunks.size >= CHUNK_CAP) r.chunks.delete(r.chunks.keys().next().value!);
    r.chunks.set(key, c);
  } else {
    // Most recently used last.
    r.chunks.delete(key);
    r.chunks.set(key, c);
  }
  let changed = false;
  for (let ly = 0; ly < CH && y0 + ly < H; ly++) {
    const row = (y0 + ly) * W + x0;
    for (let lx = 0; lx < CH && x0 + lx < W; lx++) {
      const t = w.tiles[row + lx]!;
      if (c.copy[ly * CH + lx] !== t) {
        c.copy[ly * CH + lx] = t;
        changed = true;
      }
    }
  }
  if (changed) drawChunk(r, w, cx, cy, c);
  return c;
}

// ---------------------------------------------------------------- sky

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;

/** Camera height at which the hills sit where the world's own rows would put them. */
const HILL_REF = 54;

const DAY_TOP: RGB = [86, 160, 222];
const DAY_LOW: RGB = [196, 228, 240];
const NIGHT_TOP: RGB = [6, 8, 22];
const NIGHT_LOW: RGB = [22, 28, 58];
const DUSK_TOP: RGB = [70, 72, 140];
const DUSK_LOW: RGB = [240, 150, 96];

function skyAt(clock: number): { top: RGB; low: RGB; day: number; dusk: number } {
  const d = daylightAt(clock);
  const day = Math.max(0, Math.min(1, (d - 0.12) / 0.88));
  const dusk = Math.max(0, 1 - Math.abs(day * 2 - 1)) * (day < 1 && day > 0 ? 1 : 0);
  let top = mix(NIGHT_TOP, DAY_TOP, day);
  let low = mix(NIGHT_LOW, DAY_LOW, day);
  top = mix(top, DUSK_TOP, dusk * 0.7);
  low = mix(low, DUSK_LOW, dusk * 0.8);
  return { top, low, day, dusk };
}

function hash1(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function ridge(x: number, seed: number, scale: number): number {
  const i = Math.floor(x / scale);
  const f = x / scale - i;
  const s = f * f * (3 - 2 * f);
  return hash1(i * 31 + seed) * (1 - s) + hash1((i + 1) * 31 + seed) * s;
}

function drawSky(g: Ctx, s: StrataState, cam: Camera, bottom: number, time: number): void {
  const sky = skyAt(s.clock);
  const horizon = (62 - cam.y) * cam.ts + cam.h / 2;
  const grad = g.createLinearGradient(0, Math.min(0, horizon - cam.h), 0, horizon);
  grad.addColorStop(0, css(sky.top));
  grad.addColorStop(1, css(sky.low));
  g.fillStyle = grad;
  g.fillRect(0, 0, cam.w, bottom);
  const u = Math.max(2, Math.round(cam.ts / 8));
  // Stars, fixed to the sky.
  if (sky.day < 0.6) {
    const a = (1 - sky.day / 0.6) * 0.9;
    for (let k = 0; k < 90; k++) {
      const x = hash1(k * 3) * cam.w;
      const y = hash1(k * 3 + 1) * Math.max(40, horizon - 30);
      const tw = 0.6 + 0.4 * Math.sin(time * 1.7 + k);
      g.fillStyle = `rgba(236,232,214,${(a * tw * (0.4 + hash1(k * 3 + 2) * 0.6)).toFixed(3)})`;
      const big = hash1(k * 7) < 0.12;
      g.fillRect(Math.round(x), Math.round(y), big ? u : u / 2, big ? u : u / 2);
    }
  }
  // Sun by day, moon by night, on an arc over the screen.
  const f = s.clock - Math.floor(s.clock);
  const sun = f < 0.66 ? f / 0.66 : -1;
  const moon = f >= 0.6 ? (f - 0.6) / 0.4 : -1;
  const lift = cam.w < 600 ? 0.16 : 0.32;
  const arc = (t: number): [number, number] => [cam.w * (0.1 + t * 0.8), Math.min(horizon - 20, cam.h * 0.42) - Math.sin(t * Math.PI) * Math.min(cam.h * lift, Math.max(0, horizon - 60))];
  if (sun >= 0) {
    const [x, y] = arc(sun);
    const r = u * 5;
    g.fillStyle = 'rgba(255,236,170,0.18)';
    g.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
    g.fillStyle = '#ffe9a0';
    g.fillRect(x - r, y - r + u, r * 2, r * 2 - 2 * u);
    g.fillRect(x - r + u, y - r, r * 2 - 2 * u, r * 2);
    g.fillStyle = '#fff8dc';
    g.fillRect(x - r + u * 2, y - r + u * 2, u * 2, u * 2);
  }
  if (moon >= 0) {
    const [x, y] = arc(moon);
    const r = u * 4;
    g.fillStyle = '#e6e1d2';
    g.fillRect(x - r, y - r + u, r * 2, r * 2 - 2 * u);
    g.fillRect(x - r + u, y - r, r * 2 - 2 * u, r * 2);
    g.fillStyle = '#bdb7a6';
    g.fillRect(x - u * 2, y - u, u * 2, u * 2);
    g.fillRect(x + u, y + u * 2, u, u);
  }
  // Mountains far off and green hills nearer, both sliding slower than the
  // ground, and anchored to the horizon so they never stand in front of it.
  const ranges = [
    { par: 0.12, seed: 7, scale: 30, hgt: 8, base: 62, sharp: true, col: mix(sky.low, [70, 84, 112], 0.5 + 0.25 * (1 - sky.day)), rim: mix(mix(sky.low, [70, 84, 112], 0.5 + 0.25 * (1 - sky.day)), [255, 255, 255], 0.12 * sky.day) },
    { par: 0.3, seed: 13, scale: 16, hgt: 6, base: 59, sharp: false, col: mix(sky.low, [46, 78, 62], 0.72 + 0.2 * (1 - sky.day)), rim: mix(mix(sky.low, [46, 78, 62], 0.72 + 0.2 * (1 - sky.day)), [180, 220, 140], 0.25 * sky.day) },
  ];
  const step = u * 2;
  for (const rg of ranges) {
    // Vertical parallax: the hills move a little with the camera, not a lot.
    const vy = (y: number) => (y - (cam.y * rg.par + HILL_REF * (1 - rg.par))) * cam.ts + cam.h / 2;
    // One path per colour: the hill, its lit rim, and snow on the high peaks.
    const body = new Path2D();
    const rim = new Path2D();
    const snow = new Path2D();
    for (let px = 0; px < cam.w + step; px += step) {
      const wx = (px - cam.w / 2) / cam.ts + cam.x * rg.par;
      const r1 = ridge(wx, rg.seed, rg.scale);
      const peak = rg.sharp ? Math.pow(r1, 1.6) : r1;
      const top = rg.base - peak * rg.hgt - ridge(wx, rg.seed + 1, rg.scale / 3) * (rg.sharp ? 2.5 : 1.2);
      const y = Math.round(vy(top) / step) * step;
      if (y >= bottom) continue;
      body.rect(px, y, step, bottom - y);
      if (rg.sharp && peak > 0.62 && sky.day > 0.3) snow.rect(px, y, step, step * 2);
      else rim.rect(px, y, step, rg.sharp && peak > 0.62 ? step * 2 : step);
    }
    g.fillStyle = css(rg.col);
    g.fill(body);
    g.fillStyle = css(rg.rim);
    g.fill(rim);
    g.fillStyle = 'rgb(228,232,238)';
    g.fill(snow);
  }
}

// ---------------------------------------------------------------- the player and others

export interface Look {
  /** The player's drawn position (predicted between steps). */
  px: number;
  py: number;
  time: number;
  /** Aimed tile and whether it's in reach, for the outline. */
  aim: { x: number; y: number; ok: boolean } | null;
  /** Item drawn in the hand. */
  held: string | null;
  swinging: boolean;
}

function rect(g: Ctx, x: number, y: number, w: number, h: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h));
}

function drawPlayer(g: Ctx, art: Art, s: StrataState, look: Look, sx: (x: number) => number, sy: (y: number) => number, ts: number): void {
  const u = ts / 16;
  const p = s.player;
  const face = p.face >= 0 ? 1 : -1;
  const left = sx(look.px) - 5 * u;
  const top = sy(look.py) - 28 * u;
  const hurt = p.hurtT < 0.25;
  const moving = Math.abs(p.vx) > 0.4 && p.ground;
  const phase = moving ? Math.sin(look.time * 14) : 0;
  const air = !p.ground;
  // Columns are given facing right; mirror for left.
  const X = (cx: number, w = 1) => (face > 0 ? left + cx * u : left + (10 - cx - w) * u);
  const px = (cx: number, cy: number, w: number, h: number, c: string) => rect(g, X(cx, w), top + cy * u, w * u, h * u, c);
  const skin = hurt ? '#f08070' : '#e2b48c';
  const shirt = hurt ? '#e0503a' : '#c8643a';
  const shirtLo = hurt ? '#b03a2a' : '#9c4826';
  // Legs.
  const l1 = air ? -1 : Math.round(phase * 2);
  px(2 + Math.max(0, l1), 19, 3, 7, '#34507a');
  px(5 + Math.min(0, -l1), 19, 3, 7, '#2a4064');
  px(2 + Math.max(0, l1), 26, 3, 2, '#3b2a20');
  px(5 + Math.min(0, -l1), 26, 3, 2, '#2e2119');
  // Body.
  px(2, 10, 6, 9, shirt);
  px(2, 17, 6, 2, '#5a3a22');
  px(7, 10, 1, 7, shirtLo);
  // Head.
  px(2, 2, 6, 8, skin);
  px(1, 0, 8, 3, '#3a2418');
  px(1, 3, 2, 3, '#3a2418');
  px(6, 5, 1, 1, PAL.ink);
  px(7, 8, 1, 1, '#b8866a');
  // Back arm, then the front arm with what it holds.
  const swing = look.swinging ? Math.sin(look.time * 18) : moving ? -phase : 0;
  px(1, 11, 2, 6, shirtLo);
  const handX = X(7, 2) + (face > 0 ? 1 : 0) * u;
  const handY = top + (15 + swing * 2) * u;
  if (look.held) {
    g.save();
    g.translate(handX + u, handY + u);
    g.rotate((face > 0 ? 1 : -1) * (look.swinging ? -0.9 + swing * 0.9 : -0.3));
    if (face < 0) g.scale(-1, 1);
    const size = 10 * u;
    g.imageSmoothingEnabled = false;
    const k = art.iconAt[look.held];
    if (k !== undefined) g.drawImage(art.icons as unknown as CanvasImageSource, k * TILE, 0, TILE, TILE, -size * 0.2, -size * 0.85, size, size);
    g.restore();
  }
  rect(g, X(7, 2), top + (11 + swing) * u, 2 * u, 6 * u, shirt);
  rect(g, X(7, 2), top + (16 + swing) * u, 2 * u, 2 * u, skin);
}

function drawCrawlerBody(g: Ctx, s: StrataState, c: StrataState['crawlers'][number], cx: number, cy: number, ts: number, time: number): void {
  const u = ts / 16;
  const x = cx - 6 * u;
  const y = cy - 3 * u;
  const step = Math.sin(time * 16 + c.id) > 0 ? 1 : 0;
  g.fillStyle = '#1a1220';
  for (let k = 0; k < 3; k++) {
    const lx = x + (1 + k * 4) * u;
    const off = (k + step) % 2;
    g.fillRect(Math.round(lx - u), Math.round(y + (6 + off) * u), Math.ceil(u), Math.ceil(2 * u));
    g.fillRect(Math.round(lx + u * 2), Math.round(y + (6 + 1 - off) * u), Math.ceil(u), Math.ceil(2 * u));
  }
  rect(g, x + u, y + u, 10 * u, 5 * u, '#2a1d33');
  rect(g, x, y + 2 * u, 12 * u, 3 * u, '#2a1d33');
  rect(g, x + 2 * u, y + u, 7 * u, u, '#4a3360');
  void s;
}

function drawCrawlerEyes(g: Ctx, c: StrataState['crawlers'][number], cx: number, cy: number, ts: number, facing: number, time: number): void {
  const u = ts / 16;
  const blink = Math.sin(time * 0.9 + c.id * 2.1) > 0.97;
  const ex = cx + facing * 3 * u;
  const ey = cy - u;
  g.globalCompositeOperation = 'lighter';
  const glow = g.createRadialGradient(ex, ey, 0, ex, ey, ts * 0.6);
  glow.addColorStop(0, 'rgba(255,80,50,0.35)');
  glow.addColorStop(1, 'rgba(255,80,50,0)');
  g.fillStyle = glow;
  g.fillRect(ex - ts, ey - ts, ts * 2, ts * 2);
  g.globalCompositeOperation = 'source-over';
  if (blink) return;
  rect(g, ex - 2.5 * u, ey, 2 * u, 2 * u, '#ff6a3c');
  rect(g, ex + 0.5 * u, ey, 2 * u, 2 * u, '#ff6a3c');
  rect(g, ex - 2.5 * u, ey, u, u, '#ffd0a0');
  rect(g, ex + 0.5 * u, ey, u, u, '#ffd0a0');
}

function drawBag(g: Ctx, x: number, y: number, ts: number, time: number): void {
  const u = ts / 16;
  const bob = Math.round(Math.sin(time * 3) * 0.6) * u;
  const l = x - 4 * u;
  const t = y - 8 * u + bob;
  rect(g, l + u, t + 2 * u, 6 * u, 6 * u, '#8a6a3c');
  rect(g, l, t + 3 * u, 8 * u, 4 * u, '#8a6a3c');
  rect(g, l + 2 * u, t, 4 * u, 2 * u, '#a7844e');
  rect(g, l + 2 * u, t + 2 * u, 4 * u, u, '#4e3a1e');
  rect(g, l + 2 * u, t + 3 * u, 2 * u, 2 * u, '#b8955c');
}

// ---------------------------------------------------------------- the whole frame

/** Where a screen point falls in the world, in tiles. */
export function toWorld(cam: Camera, x: number, y: number): [number, number] {
  return [cam.x + (x - cam.w / 2) / cam.ts, cam.y + (y - cam.h / 2) / cam.ts];
}

export function drawWorld(g: Ctx, r: Renderer, s: StrataState, w: World, cam: Camera, look: Look): void {
  const key = `${s.seed}:${s.ekey}`;
  if (key !== r.worldKey) {
    r.chunks.clear();
    r.worldKey = key;
  }
  const ts = cam.ts;
  const sx = (x: number) => (x - cam.x) * ts + cam.w / 2;
  const sy = (y: number) => (y - cam.y) * ts + cam.h / 2;
  const tx0 = Math.floor(cam.x - cam.w / 2 / ts) - 1;
  const ty0 = Math.floor(cam.y - cam.h / 2 / ts) - 1;
  const tx1 = Math.ceil(cam.x + cam.w / 2 / ts) + 1;
  const ty1 = Math.ceil(cam.y + cam.h / 2 / ts) + 1;

  // The sky shows only above the ground: find how low the ground goes on
  // screen, so the sky and hills stop there (and aren't drawn at all deep down).
  const surface = w.base.terrain.surface;
  let lowest = -1;
  for (let x = Math.max(0, tx0); x <= Math.min(W - 1, tx1); x++) lowest = Math.max(lowest, surface[x]!);
  const skyBottom = Math.min(cam.h, Math.ceil(sy(lowest + 1)));
  if (skyBottom > 0) drawSky(g, s, cam, skyBottom, look.time);

  // Tiles, chunk by chunk, scaled up without smoothing.
  g.imageSmoothingEnabled = false;
  for (let cy = Math.max(0, Math.floor(ty0 / CH)); cy <= Math.min(Math.floor((H - 1) / CH), Math.floor(ty1 / CH)); cy++) {
    for (let cx = Math.max(0, Math.floor(tx0 / CH)); cx <= Math.min(Math.floor((W - 1) / CH), Math.floor(tx1 / CH)); cx++) {
      const c = chunkFor(r, w, cx, cy);
      g.drawImage(c.surf as unknown as CanvasImageSource, Math.round(sx(cx * CH)), Math.round(sy(cy * CH)), Math.round(CH * ts), Math.round(CH * ts));
    }
  }
  // Outside the world: rock to the sides, bedrock below.
  g.fillStyle = PAL.ink;
  if (sx(0) > 0) g.fillRect(0, 0, Math.ceil(sx(0)), cam.h);
  if (sx(W) < cam.w) g.fillRect(Math.floor(sx(W)), 0, cam.w, cam.h);
  if (sy(H) < cam.h) g.fillRect(0, Math.floor(sy(H)), cam.w, cam.h);

  // Mining cracks on the tile being dug.
  if (s.mine) {
    const mx = s.mine.i % W;
    const my = (s.mine.i - mx) / W;
    const st = Math.max(0, Math.min(4, Math.floor(s.mine.p * 5)));
    g.drawImage(r.art.cracks as unknown as CanvasImageSource, st * TILE, 0, TILE, TILE, Math.round(sx(mx)), Math.round(sy(my)), Math.round(ts), Math.round(ts));
  }

  for (const b of s.bags) drawBag(g, sx(b.x), sy(b.y + 0.5), ts, look.time);
  const mid = look.py - BODY_H / 2;
  for (const c of s.crawlers) drawCrawlerBody(g, s, c, sx(c.x), sy(c.y), ts, look.time);
  drawPlayer(g, r.art, s, look, sx, sy, ts);

  drawLight(g, r, s, w, cam, tx0, ty0, tx1, ty1, look, sx, sy);

  // What glows: torch flames, lit furnaces, lamps, crystal glints; then eyes.
  drawGlows(g, s, w, tx0, ty0, tx1, ty1, sx, sy, ts, look.time);
  for (const c of s.crawlers) drawCrawlerEyes(g, c, sx(c.x), sy(c.y), ts, look.px >= c.x ? 1 : -1, look.time);
  void mid;

  // The aimed tile.
  if (look.aim) {
    const u = Math.max(1, Math.round(ts / 16));
    const x = Math.round(sx(look.aim.x));
    const y = Math.round(sy(look.aim.y));
    const n = Math.round(ts);
    g.fillStyle = look.aim.ok ? 'rgba(255,240,200,0.85)' : 'rgba(216,72,58,0.8)';
    g.fillRect(x, y, n, u);
    g.fillRect(x, y + n - u, n, u);
    g.fillRect(x, y, u, n);
    g.fillRect(x + n - u, y, u, n);
  }
}

function drawLight(
  g: Ctx,
  r: Renderer,
  s: StrataState,
  w: World,
  cam: Camera,
  tx0: number,
  ty0: number,
  tx1: number,
  ty1: number,
  look: Look,
  sx: (x: number) => number,
  sy: (y: number) => number,
): void {
  const cols = tx1 - tx0 + 1;
  const rows = ty1 - ty0 + 1;
  if (!r.light || r.light.width < cols || r.light.height < rows) {
    r.light = r.art.make(Math.max(cols, r.light?.width ?? 0), Math.max(rows, r.light?.height ?? 0));
    r.lightImg = null;
  }
  const lg = r.light.getContext('2d')!;
  if (!r.lightImg || r.lightImg.width !== r.light.width || r.lightImg.height !== r.light.height) r.lightImg = lg.createImageData(r.light.width, r.light.height);
  const img = r.lightImg;
  const d = img.data;
  const day = daylightAt(s.clock);
  const surface = w.base.terrain.surface;
  const mx = look.px;
  const my = look.py - BODY_H / 2;
  // Light as the eye sees it. The rules stop light at the first solid tile;
  // for the picture it fades on into rock for a few tiles more, so the
  // ground near a lit space shows its texture instead of a hard black edge.
  const n0 = cols * rows;
  if (!r.lightBuf || r.lightBuf.length < n0) {
    r.lightBuf = new Float32Array(n0);
    r.solidBuf = new Uint8Array(n0);
    r.openBuf = new Uint8Array(n0);
  }
  const Lb = r.lightBuf;
  const solid = r.solidBuf!;
  const openB = r.openBuf!;
  for (let j = 0; j < rows; j++) {
    const y = ty0 + j;
    for (let i = 0; i < cols; i++) {
      const x = tx0 + i;
      const c = j * cols + i;
      let blk = 0;
      let sky = 15;
      let open = 1;
      let sol = 0;
      if (x >= 0 && x < W && y >= 0 && y < H) {
        const n = y * W + x;
        const t = w.tiles[n]!;
        blk = w.blk[n]!;
        sky = w.sky[n]!;
        sol = tileDef(t).solid ? 1 : 0;
        open = t === T.AIR && y < surface[x]! ? 1 : 0;
      } else if (y >= 0) {
        sky = 0;
        open = 0;
        sol = 1;
      }
      let L = Math.max(blk, sky * day);
      // A faint glow of your own, so you can see where you are in the dark.
      const pd = Math.hypot(x + 0.5 - mx, y + 0.5 - my);
      if (pd < 3.5) L = Math.max(L, 4 * (1 - pd / 3.5));
      Lb[c] = L;
      solid[c] = sol;
      openB[c] = open;
      // Warmth: block light stronger than the sky's.
      d[(j * img.width + i) * 4] = blk > sky * day ? 1 : 0;
    }
  }
  // Round the light's spread: the rules flood it tile by tile in four
  // directions, which draws diamonds. Two sweeps with diagonal steps
  // (cost 1.41) turn them into near circles, without passing through rock.
  const D = Math.SQRT2;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const c = j * cols + i;
      if (solid[c]) continue;
      let m = Lb[c]!;
      if (i > 0 && !solid[c - 1]) m = Math.max(m, Lb[c - 1]! - 1);
      if (j > 0) {
        if (!solid[c - cols]) m = Math.max(m, Lb[c - cols]! - 1);
        if (i > 0 && !solid[c - cols - 1] && (!solid[c - 1] || !solid[c - cols])) m = Math.max(m, Lb[c - cols - 1]! - D);
        if (i < cols - 1 && !solid[c - cols + 1] && (!solid[c + 1] || !solid[c - cols])) m = Math.max(m, Lb[c - cols + 1]! - D);
      }
      Lb[c] = m;
    }
  }
  for (let j = rows - 1; j >= 0; j--) {
    for (let i = cols - 1; i >= 0; i--) {
      const c = j * cols + i;
      if (solid[c]) continue;
      let m = Lb[c]!;
      if (i < cols - 1 && !solid[c + 1]) m = Math.max(m, Lb[c + 1]! - 1);
      if (j < rows - 1) {
        if (!solid[c + cols]) m = Math.max(m, Lb[c + cols]! - 1);
        if (i < cols - 1 && !solid[c + cols + 1] && (!solid[c + 1] || !solid[c + cols])) m = Math.max(m, Lb[c + cols + 1]! - D);
        if (i > 0 && !solid[c + cols - 1] && (!solid[c - 1] || !solid[c + cols])) m = Math.max(m, Lb[c + cols - 1]! - D);
      }
      Lb[c] = m;
    }
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const c = j * cols + i;
        if (!solid[c]) continue;
        let m = Lb[c]!;
        if (i > 0) m = Math.max(m, Lb[c - 1]! - 3);
        if (i < cols - 1) m = Math.max(m, Lb[c + 1]! - 3);
        if (j > 0) m = Math.max(m, Lb[c - cols]! - 3);
        if (j < rows - 1) m = Math.max(m, Lb[c + cols]! - 3);
        Lb[c] = m;
      }
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const c = j * cols + i;
      const k = (j * img.width + i) * 4;
      const L = Lb[c]!;
      let a = Math.pow(Math.max(0, 1 - L / 15), 1.35) * 0.97;
      if (openB[c]) a *= 0.35;
      const warm = d[k] === 1;
      d[k] = warm ? 26 : 4;
      d[k + 1] = warm ? 12 : 6;
      d[k + 2] = warm ? 4 : 20;
      d[k + 3] = Math.round(a * 255);
    }
  }
  // Only the rows with any shade are drawn (by day the sky has none), with
  // a clear row either side so the smoothing at the edge stays the same.
  let r0 = rows;
  let r1 = -1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (d[(j * img.width + i) * 4 + 3]! > 1) {
        if (j < r0) r0 = j;
        r1 = j;
        break;
      }
    }
  }
  if (r1 < 0) return;
  r0 = Math.max(0, r0 - 1);
  r1 = Math.min(rows - 1, r1 + 1);
  lg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(r.light as unknown as CanvasImageSource, 0, r0, cols, r1 - r0 + 1, sx(tx0), sy(ty0 + r0), cols * cam.ts, (r1 - r0 + 1) * cam.ts);
  g.imageSmoothingEnabled = false;
}

function drawGlows(g: Ctx, s: StrataState, w: World, tx0: number, ty0: number, tx1: number, ty1: number, sx: (x: number) => number, sy: (y: number) => number, ts: number, time: number): void {
  const u = ts / 16;
  for (let y = Math.max(0, ty0); y <= Math.min(H - 1, ty1); y++) {
    for (let x = Math.max(0, tx0); x <= Math.min(W - 1, tx1); x++) {
      const t = w.tiles[y * W + x]!;
      if (t !== T.TORCH && t !== T.LAMP && t !== T.FURNACE && t !== T.CRYSTAL) continue;
      const X = sx(x);
      const Y = sy(y);
      if (t === T.TORCH) {
        const fl = Math.sin(time * 11 + x * 3.1 + y) * 0.5 + 0.5;
        g.globalCompositeOperation = 'lighter';
        const r = ts * (1.3 + fl * 0.2);
        const gr = g.createRadialGradient(X + 8 * u, Y + 3 * u, 0, X + 8 * u, Y + 3 * u, r);
        gr.addColorStop(0, 'rgba(255,170,60,0.32)');
        gr.addColorStop(1, 'rgba(255,170,60,0)');
        g.fillStyle = gr;
        g.fillRect(X + 8 * u - r, Y + 3 * u - r, r * 2, r * 2);
        g.globalCompositeOperation = 'source-over';
        rect(g, X + 6 * u, Y + (1 + (fl > 0.5 ? 0 : 1)) * u, 4 * u, 4 * u, '#ff8a2a');
        rect(g, X + 7 * u, Y + 2 * u, 2 * u, 3 * u, '#ffd35a');
        rect(g, X + 7 * u, Y + 4 * u, 2 * u, u, '#fff2b0');
      } else if (t === T.LAMP) {
        g.globalCompositeOperation = 'lighter';
        const r = ts * 1.8;
        const gr = g.createRadialGradient(X + 8 * u, Y + 8 * u, 0, X + 8 * u, Y + 8 * u, r);
        gr.addColorStop(0, 'rgba(255,230,150,0.3)');
        gr.addColorStop(1, 'rgba(255,230,150,0)');
        g.fillStyle = gr;
        g.fillRect(X + 8 * u - r, Y + 8 * u - r, r * 2, r * 2);
        g.globalCompositeOperation = 'source-over';
        rect(g, X + 5 * u, Y + 5 * u, 6 * u, 7 * u, '#ffe58a');
        rect(g, X + 5 * u, Y + 5 * u, 2 * u, 3 * u, '#fffbe0');
      } else if (t === T.FURNACE) {
        const f = s.furnaces.find((k) => k.at === y * W + x);
        if (!f || !furnaceLit(f)) continue;
        const fl = Math.sin(time * 9 + x) * 0.5 + 0.5;
        rect(g, X + 5 * u, Y + 10 * u, 6 * u, 3 * u, fl > 0.5 ? '#ff8a2a' : '#ffb04a');
        rect(g, X + 6 * u, Y + 11 * u, 4 * u, 2 * u, '#ffd35a');
        g.globalCompositeOperation = 'lighter';
        const gr = g.createRadialGradient(X + 8 * u, Y + 11 * u, 0, X + 8 * u, Y + 11 * u, ts);
        gr.addColorStop(0, 'rgba(255,140,50,0.3)');
        gr.addColorStop(1, 'rgba(255,140,50,0)');
        g.fillStyle = gr;
        g.fillRect(X - ts / 2, Y, ts * 2, ts * 2);
        g.globalCompositeOperation = 'source-over';
      } else {
        // Crystal catches what light there is, now and then.
        const ph = Math.sin(time * 2.3 + x * 1.7 + y * 2.9);
        if (ph < 0.92) continue;
        rect(g, X + 5 * u, Y + 6 * u, u, u, '#e2fffb');
        rect(g, X + 4 * u, Y + 7 * u, 3 * u, u, 'rgba(226,255,251,0.6)');
        rect(g, X + 5 * u, Y + 5 * u, u, 3 * u, 'rgba(226,255,251,0.6)');
      }
    }
  }
}
