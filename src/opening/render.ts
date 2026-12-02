// Drawing the field and the garden into a low-resolution pixel buffer: dim
// grain over slow dark clouds, then structure in its four textures (Grain,
// Liquid, Rings, Blocks), then machines and motes. Every texture is drawn
// here in our own pixels. Pure (no DOM): the app copies the buffer into the
// canvas with putImageData and the browser scales it up crisp.
import { bayer, createBuf, hash2, type PixBuf } from '../room/pixbuf.ts';
import type { Garden } from './garden.ts';
import * as N from './numbers.ts';
import { FREE, GRAIN, HELD, LIQUID, isBuilt, machineR, reach, type Machine, type Mote, type Sim } from './sim.ts';

type Rgb = readonly [number, number, number];

/** A window onto the world: the buffer is the view, one pixel per cell. */
export interface View {
  cssW: number;
  cssH: number;
  /** CSS pixels per buffer pixel. */
  scale: number;
  bw: number;
  bh: number;
  /** World cell under buffer pixel (0, 0). */
  ox: number;
  oy: number;
}

export function createView(cssW: number, cssH: number): View {
  const w = Math.max(1, Math.round(cssW));
  const h = Math.max(1, Math.round(cssH));
  const phone = w < N.PHONE_MAX_W;
  const base = phone ? N.PX_PHONE : N.PX_DESKTOP;
  const across = Math.round(w / (phone ? N.VIEW_CELLS_PHONE : N.VIEW_CELLS_DESKTOP));
  const scale = Math.max(base, across, Math.ceil(w / N.WORLD_W), Math.ceil(h / N.WORLD_H));
  const bw = Math.min(N.WORLD_W, Math.ceil(w / scale));
  const bh = Math.min(N.WORLD_H, Math.ceil(h / scale));
  return { cssW: w, cssH: h, scale, bw, bh, ox: Math.floor((N.WORLD_W - bw) / 2), oy: Math.floor((N.WORLD_H - bh) / 2) };
}

export interface Painter {
  view: View;
  buf: PixBuf;
  bg: Uint8ClampedArray;
  bgKey: number;
  seed: number;
}

export function createPainter(view: View, seed = 3): Painter {
  const buf = createBuf(view.bw, view.bh);
  return { view, buf, bg: new Uint8ClampedArray(buf.data.length), bgKey: -1, seed };
}

// ---- colours ----------------------------------------------------------------

export const INK = {
  white: [236, 232, 244] as Rgb,
  loose: [138, 147, 184] as Rgb,
  yellow: [242, 208, 74] as Rgb,
  dim: [88, 92, 118] as Rgb,
  dark: [6, 7, 12] as Rgb,
  pink: [255, 127, 181] as Rgb,
  gold: [242, 193, 74] as Rgb,
  ringBlue: [143, 184, 222] as Rgb,
  ringOrange: [232, 163, 60] as Rgb,
  ringCrimson: [184, 50, 79] as Rgb,
  ringPale: [223, 232, 242] as Rgb,
  reach: [190, 214, 240] as Rgb,
};

/** The universe's Blocks: violet, lime, orange, blue, magenta. */
export const BLOCKS: readonly Rgb[] = [
  [122, 60, 255],
  [168, 228, 60],
  [255, 138, 30],
  [47, 107, 255],
  [255, 60, 168],
];

const CHROME: readonly Rgb[] = [
  [96, 114, 150],
  [150, 172, 204],
  [206, 222, 240],
  [250, 252, 255],
  [176, 226, 240],
  [124, 146, 186],
];

function put(buf: PixBuf, x: number, y: number, c: Rgb, k = 1): void {
  if (x < 0 || y < 0 || x >= buf.w || y >= buf.h) return;
  const i = (y * buf.w + x) * 4;
  const d = buf.data;
  d[i] = c[0] * k;
  d[i + 1] = c[1] * k;
  d[i + 2] = c[2] * k;
  d[i + 3] = 255;
}

function blend(buf: PixBuf, x: number, y: number, c: Rgb, a: number): void {
  if (x < 0 || y < 0 || x >= buf.w || y >= buf.h) return;
  const i = (y * buf.w + x) * 4;
  const d = buf.data;
  d[i] = (d[i] ?? 0) + (c[0] - (d[i] ?? 0)) * a;
  d[i + 1] = (d[i + 1] ?? 0) + (c[1] - (d[i + 1] ?? 0)) * a;
  d[i + 2] = (d[i + 2] ?? 0) + (c[2] - (d[i + 2] ?? 0)) * a;
  d[i + 3] = 255;
}

// ---- background -------------------------------------------------------------

const GRAIN_HZ = 4;

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

/**
 * Dim grain over slow dark clouds, in world coordinates so it holds still
 * when the window changes. Recomputed only when the grain ticks (4 a second).
 * `dim` darkens it, for the monitor before the field begins and the garden.
 */
function background(p: Painter, t: number, dim: number, tint: Rgb = [0, 0, 0]): void {
  const key = Math.floor(t * GRAIN_HZ) * 8 + Math.round(dim * 7);
  if (key === p.bgKey) {
    p.buf.data.set(p.bg);
    return;
  }
  p.bgKey = key;
  const { bw, bh, ox, oy } = p.view;
  const frame = Math.floor(t * GRAIN_HZ);
  const drift = (frame / GRAIN_HZ) * 0.02;
  const bg = p.bg;
  const k = 1 - dim;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const u = (x + ox) / 70;
      const v = (y + oy) / 70;
      const n = 0.65 * valueNoise(u + drift, v - drift * 0.6, p.seed) + 0.35 * valueNoise(u * 2.3 - drift * 1.7, v * 2.3 + drift, p.seed + 7);
      const cloud = Math.max(0, Math.min(1, (n - 0.28) * 1.7));
      const g = (hash2(x + ox, y + oy, frame * 31 + p.seed) - 0.5) * 16;
      const i = (y * bw + x) * 4;
      bg[i] = (12 + cloud * 18 + g) * k + tint[0];
      bg[i + 1] = (13 + cloud * 20 + g) * k + tint[1];
      bg[i + 2] = (22 + cloud * 32 + g * 1.2) * k + tint[2];
      bg[i + 3] = 255;
    }
  }
  p.buf.data.set(bg);
}

/** The field before the game begins, on God's monitor: only the dim grain. */
export function paintNoise(p: Painter, t: number): void {
  background(p, t, 0.2);
}

// ---- structure --------------------------------------------------------------

/** Hand-grown loose structure: grey tiles in film grain, some with a half disc. */
function grainInk(wx: number, wy: number, frame: number): number {
  const tx = wx >> 2;
  const ty = wy >> 2;
  let v = 118 + hash2(tx, ty, 11) * 70;
  if (hash2(tx, ty, 12) < 0.32) {
    const lx = (wx & 3) - 1.5;
    const ly = (wy & 3) - 1.5;
    const flip = hash2(tx, ty, 13) < 0.5 ? 1 : -1;
    if (lx * flip >= 0 && lx * lx + ly * ly < 3) v -= 58;
  }
  return v + (hash2(wx, wy, frame * 17 + 5) - 0.5) * 44;
}

/** Held tier 2 (a pressed condenser's core) and old generator specks: warped chrome panes that slide. */
function liquidInk(wx: number, wy: number, t: number): Rgb {
  const v = wx * 0.42 + Math.sin(wy * 0.37 + t * 1.4) * 2.4 + wy * 0.15 - t * 2.2;
  const seam = (wx + wy * 2) % 7 === 0 ? 1 : 0;
  const k = (((Math.floor(v) % CHROME.length) + CHROME.length) % CHROME.length) - seam;
  return CHROME[Math.max(0, k)] ?? CHROME[0] ?? INK.white;
}

/** Held structure: halftone rings around the condenser that holds it, drifting outward. */
function ringsInk(wx: number, wy: number, m: Machine | undefined, t: number): Rgb {
  if (!m) return INK.ringBlue;
  const d = Math.hypot(wx - m.x, wy - m.y);
  const band = (d - t * 2.2) / 2.6;
  const idx = ((Math.floor(band) % 4) + 4) % 4;
  const frac = band - Math.floor(band);
  const ring = idx === 1 ? INK.ringOrange : idx === 3 ? INK.ringCrimson : null;
  const edge = reach(m) - d < 1.6;
  if (edge) return bayer(wx, wy) < 0.6 ? INK.ringPale : INK.ringBlue;
  if (!ring) return bayer(wx, wy) < 0.08 ? INK.ringPale : INK.ringBlue;
  return bayer(wx, wy) < 0.25 + Math.sin(frac * Math.PI) * 0.65 ? ring : INK.ringBlue;
}

function paintCells(p: Painter, sim: Sim, t: number): void {
  const { bw, bh, ox, oy } = p.view;
  const buf = p.buf;
  const { state, tex, owner, w } = sim;
  const b = sim.box;
  if (b.minX > b.maxX) return;
  const frame = Math.floor(t * GRAIN_HZ);
  const flick = Math.floor(t * 10);
  const owners = new Map<number, Machine>();
  for (const m of sim.machines) owners.set(m.id, m);
  const y0 = Math.max(0, b.minY - oy);
  const y1 = Math.min(bh - 1, b.maxY - oy);
  const x0 = Math.max(0, b.minX - ox);
  const x1 = Math.min(bw - 1, b.maxX - ox);
  for (let y = y0; y <= y1; y++) {
    const wy = y + oy;
    for (let x = x0; x <= x1; x++) {
      const wx = x + ox;
      const i = wy * w + wx;
      const s = state[i];
      if (s === FREE) {
        // loose structure flickers, its open edges most
        const open = !state[i - 1] || !state[i + 1] || !state[i - w] || !state[i + w];
        const h = hash2(wx, wy, flick * 7 + 3);
        const k = h < (open ? 0.22 : 0.05) ? 0.45 : 1;
        if (tex[i] === LIQUID) put(buf, x, y, liquidInk(wx, wy, t), k);
        else {
          const v = grainInk(wx, wy, frame) * k;
          put(buf, x, y, [v * 0.97, v * 0.98, v * 1.04]);
        }
      } else if (s === HELD) {
        if (tex[i] === LIQUID) put(buf, x, y, liquidInk(wx, wy, t));
        else put(buf, x, y, ringsInk(wx, wy, owners.get(owner[i] ?? -1), t));
      }
    }
  }
}

// ---- machines and motes -----------------------------------------------------

function ease(u: number): number {
  return u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
}

/** Where a mote is now, in world coordinates. */
export function motePos(m: Mote, sim: Sim): [number, number] {
  const u = Math.max(0, Math.min(1, m.t / m.dur));
  if (m.t < 0) return [m.x0, m.y0];
  if (m.kind === 'emit') {
    const e = ease(u);
    const x = m.x0 + (m.x1 - m.x0) * e;
    const y = m.y0 + (m.y1 - m.y0) * e;
    // an arc: thrown up and out
    return [x, y - Math.sin(u * Math.PI) * Math.hypot(m.x1 - m.x0, m.y1 - m.y0) * 0.3];
  }
  const target = sim.machines.find((q) => q.id === m.target);
  const cx = target ? target.x : m.x1;
  const cy = target ? target.y : m.y1;
  if (m.kind === 'swirl' || m.spin > 0) {
    // a spiral about the machine: in from the start, round, and down to the end
    const r0 = Math.hypot(m.x0 - cx, m.y0 - cy);
    const r1 = Math.hypot(m.x1 - cx, m.y1 - cy);
    const a0 = Math.atan2(m.y0 - cy, m.x0 - cx);
    let a1 = Math.atan2(m.y1 - cy, m.x1 - cx);
    while (a1 < a0) a1 += Math.PI * 2;
    a1 += Math.PI * 2 * m.spin;
    if (m.kind === 'pay') {
      // the funnel: drawn in on a tightening spiral
      const r = r0 * (1 - u) ** 1.3 + r1 * u;
      const a = a0 + m.spin * Math.PI * 2 * u;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }
    const e = ease(u);
    const r = r0 + (r1 - r0) * e;
    const a = a0 + (a1 - a0) * u;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }
  const e = u * u;
  return [m.x0 + (m.x1 - m.x0) * e, m.y0 + (m.y1 - m.y0) * e];
}

function moteInk(m: Mote): Rgb {
  if (m.kind === 'emit') return INK.white;
  if (m.tex === LIQUID) return CHROME[3] ?? INK.white;
  if (m.tex === GRAIN) return [170, 172, 184];
  return INK.ringBlue;
}

function paintMotes(p: Painter, sim: Sim): void {
  const { ox, oy } = p.view;
  for (const m of sim.motes) {
    const [x, y] = motePos(m, sim);
    const bx = Math.round(x) - ox;
    const by = Math.round(y) - oy;
    const c = moteInk(m);
    put(p.buf, bx, by, c);
    if (m.kind === 'emit' && m.t > 0) {
      // a white mote with a soft glow and a short tail
      const [px0, py0] = motePos({ ...m, t: Math.max(0, m.t - 0.07) }, sim);
      blend(p.buf, Math.round(px0) - ox, Math.round(py0) - oy, c, 0.5);
      blend(p.buf, bx + 1, by, c, 0.55);
      blend(p.buf, bx - 1, by, c, 0.55);
      blend(p.buf, bx, by + 1, c, 0.55);
      blend(p.buf, bx, by - 1, c, 0.55);
    }
  }
}

/** A small pink and gold ring with a white sparkle, built a dot at a time. */
export function drawGenerator(buf: PixBuf, x: number, y: number, built: number, t: number, ghost = false): void {
  const n = 16;
  const shown = Math.floor(built * n + 1e-6);
  const rot = t * 1.6;
  const dot = (px: number, py: number, c: Rgb): void => {
    if (ghost) blend(buf, px, py, c, 0.5);
    else put(buf, px, py, c);
  };
  for (let k = 0; k < n; k++) {
    if (k >= shown && !ghost) continue;
    const a = rot + (k / n) * Math.PI * 2;
    dot(Math.round(x + Math.cos(a) * 4.4), Math.round(y + Math.sin(a) * 4.4), k % 2 ? INK.gold : INK.pink);
    if (k % 2 === 0) dot(Math.round(x + Math.cos(-a * 1.3) * 2.6), Math.round(y + Math.sin(-a * 1.3) * 2.6), INK.gold);
  }
  if (built >= 1 || ghost) {
    const s = Math.floor(t * 8) % 3;
    const c = ghost ? INK.dim : INK.white;
    put(buf, x, y, c);
    if (s !== 2) {
      put(buf, x - 1, y, c, 0.8);
      put(buf, x + 1, y, c, 0.8);
      put(buf, x, y - 1, c, 0.8);
      put(buf, x, y + 1, c, 0.8);
    }
    if (s === 0 && !ghost) {
      blend(buf, x - 1, y - 1, INK.pink, 0.6);
      blend(buf, x + 1, y + 1, INK.pink, 0.6);
      blend(buf, x + 1, y - 1, INK.gold, 0.6);
      blend(buf, x - 1, y + 1, INK.gold, 0.6);
    }
  }
}

/** A spiral, and once built a dotted circle at its reach. */
export function drawCondenser(buf: PixBuf, x: number, y: number, built: number, r: number, t: number, ghost = false): void {
  const steps = 26;
  const shown = Math.floor(built * steps + 1e-6);
  const rot = -t * 0.9;
  for (let k = 0; k < steps; k++) {
    if (k >= shown && !ghost) continue;
    const u = k / steps;
    const a = rot + u * Math.PI * 4;
    const rr = 0.6 + u * 4.2;
    const c: Rgb = u < 0.45 ? INK.ringCrimson : u < 0.8 ? INK.ringOrange : INK.ringPale;
    const px = Math.round(x + Math.cos(a) * rr);
    const py = Math.round(y + Math.sin(a) * rr);
    if (ghost) blend(buf, px, py, c, 0.5);
    else put(buf, px, py, c);
  }
  if (ghost || built >= 1) put(buf, x, y, ghost ? INK.dim : INK.white);
  if (built >= 1 || ghost) dottedCircle(buf, x, y, r, t * 0.05, ghost ? INK.dim : INK.reach);
}

export function dottedCircle(buf: PixBuf, x: number, y: number, r: number, phase: number, c: Rgb, gap = 4): void {
  const n = Math.max(8, Math.round((Math.PI * 2 * r) / gap));
  for (let k = 0; k < n; k++) {
    const a = phase * Math.PI * 2 + (k / n) * Math.PI * 2;
    put(buf, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), c);
  }
}

/**
 * The universe on the field, in Blocks: thin bands of saturated colour sliding
 * past each other, printed rough, in a dark disc. While the game inside is
 * young the bands are thin and uneven, broken into short blocks and rushing
 * both ways; as it grows (`order` 0 to 1) they settle into even bands of long
 * blocks drifting one way.
 */
export function drawUniverse(buf: PixBuf, x: number, y: number, built: number, order: number, t: number, R: number = N.UNIVERSE_R): void {
  const outer = R + 2;
  const grow = Math.max(0.15, built);
  const r = R * grow;
  const o = Math.max(0, Math.min(1, order));
  const frame = Math.floor(t * 9);
  const churn = Math.floor(t * 2.5);

  // which band each row belongs to; a band settles once the order passes its own threshold
  const rows: number[] = [];
  const settled = (b: number): boolean => hash2(b, 3, 71) < o;
  let band = 0;
  let left = 0;
  for (let k = 0; k <= outer * 2; k++) {
    if (left <= 0) {
      band++;
      left = settled(band) ? 3 + Math.floor(hash2(band, 6, 72) * 2) : 2 + Math.floor(hash2(band, churn, 72) * 3);
    }
    rows.push(band);
    left--;
  }

  const blockAt = (b: number, dx: number): { idx: number; edge: boolean; prev: number } => {
    const calm = settled(b);
    const speed = calm ? 3.5 : (hash2(b, 1, 73) - 0.5) * 2 * (10 + hash2(b, churn, 74) * 14);
    const len = calm ? 10 + Math.floor(hash2(b, 2, 75) * 12) : 3 + Math.floor(hash2(b, churn, 76) * 7);
    const u = dx + 200 + t * speed + hash2(b, 4, 77) * 60;
    const seg = Math.floor(u / len);
    const pick = (s: number): number => Math.floor(hash2(b * 7 + s, 5, calm ? 78 : 79 + churn) * BLOCKS.length);
    return { idx: pick(seg), edge: u - seg * len < 1, prev: pick(seg - 1) };
  };

  for (let dy = -outer; dy <= outer; dy++) {
    const b = rows[dy + outer] ?? 0;
    const above = rows[dy + outer - 1] ?? b;
    for (let dx = -outer; dx <= outer; dx++) {
      const d = Math.hypot(dx, dy);
      const bx = x + dx;
      const by = y + dy;
      if (d > outer + 0.3) continue;
      if (d > r + 0.3) {
        // the dark disc, dithered at its rim
        if (d <= outer - 1 || bayer(bx, by) < 0.5) put(buf, bx, by, INK.dark);
        continue;
      }
      const blk = blockAt(b, dx);
      let idx = blk.idx;
      // printed rough: block ends and band tops bleed into their neighbours
      if (blk.edge && bayer(bx, by) < 0.5) idx = blk.prev;
      else if (above !== b && bayer(bx, by) < 0.3) idx = blockAt(above, dx).idx;
      const c = BLOCKS[idx] ?? BLOCKS[0] ?? INK.white;
      let shade = d > r - 1.2 ? 0.6 : 1;
      if (hash2(bx, by, frame * 13 + 1) < 0.03 + (1 - o) * 0.04) shade *= 0.62;
      put(buf, bx, by, c, shade);
    }
  }
  if (built < 1) dottedCircle(buf, x, y, outer + 2, t * 0.3, INK.dim, 3);
}

function paintMachines(p: Painter, sim: Sim, t: number, selected: number | null): void {
  const { ox, oy } = p.view;
  for (const m of sim.machines) {
    const x = m.x - ox;
    const y = m.y - oy;
    const built = Math.min(1, m.got / Math.max(1, m.need));
    if (m.kind === 'gen') drawGenerator(p.buf, x, y, built, t + m.id);
    else if (m.kind === 'cond') drawCondenser(p.buf, x, y, built, reach(m), t + m.id);
    else {
      // a garden a quarter grown: a faint rim where generators throw faster
      if (m.glow) dottedCircle(p.buf, x, y, N.GLOW_R, t * 0.05, [92, 84, 40], 5);
      drawUniverse(p.buf, x, y, built, m.order, t, machineR(m.kind));
    }
    if (m.id === selected && isBuilt(m)) {
      const r = m.kind === 'gen' ? N.GEN_R + 1 : m.kind === 'cond' ? N.COND_R : machineR(m.kind) + 4;
      dottedCircle(p.buf, x, y, r, t * 0.4, INK.white, 3);
    }
  }
}

export interface FieldPaint {
  t: number;
  selected: number | null;
}

/** The whole field: grain, structure, machines, motes. The UI goes on top (ui.ts). */
export function paintField(p: Painter, sim: Sim, opts: FieldPaint): void {
  background(p, opts.t, 0);
  paintCells(p, sim, opts.t);
  paintMachines(p, sim, opts.t, opts.selected);
  paintMotes(p, sim);
}

// ---- the garden -------------------------------------------------------------

export interface GardenLayout {
  /** Top-left of the garden grid in buffer pixels, and pixels per garden cell. */
  x: number;
  y: number;
  cell: number;
  size: number;
}

export function gardenLayout(view: View, n: number): GardenLayout {
  const room = Math.min(view.bw - 8, view.bh - 40);
  const cell = Math.max(1, Math.floor(room / n));
  const size = cell * n;
  return { x: Math.floor((view.bw - size) / 2), y: Math.floor((view.bh - size) / 2) + 6, cell, size };
}

export interface GardenPaint {
  t: number;
  /** Seconds since each recent seed was planted, by grid cell, for the pulse. */
  pulses: { x: number; y: number; age: number }[];
  /** True while seeding: live cells pulse instead of the garden running. */
  seeding: boolean;
}

/** Inside the universe: dark grain, the rim of the disc, and the garden in Blocks. */
export function paintGarden(p: Painter, g: Garden, opts: GardenPaint): GardenLayout {
  background(p, opts.t, 0.45, [2, 0, 6]);
  const L = gardenLayout(p.view, g.n);
  const buf = p.buf;
  const cxp = L.x + L.size / 2;
  const cyp = L.y + L.size / 2;
  dottedCircle(buf, Math.round(cxp), Math.round(cyp), L.size / 2 + 2, opts.t * 0.02, [44, 40, 70], 3);
  const slide = Math.floor(opts.t * 1.5);
  const pulse = 0.55 + 0.45 * Math.sin(opts.t * 5);
  for (let gy = 0; gy < g.n; gy++)
    for (let gx = 0; gx < g.n; gx++) {
      const age = g.cells[gy * g.n + gx] ?? 0;
      if (!age) {
        // fertile ground: a faint dither, so the player sees where life can spread
        if (g.fertile[gy * g.n + gx])
          for (let sy = 0; sy < L.cell; sy++)
            for (let sx = 0; sx < L.cell; sx++) {
              const px = L.x + gx * L.cell + sx;
              const py = L.y + gy * L.cell + sy;
              if (bayer(px, py) < 0.5) blend(buf, px, py, [58, 46, 92], 0.55);
            }
        continue;
      }
      // sliding saturated bands; newborn cells flash pale
      const idx = (Math.floor((gx + gy * 2) / 6) + slide + Math.floor(age / 24)) % BLOCKS.length;
      let c: Rgb = BLOCKS[idx] ?? INK.white;
      let k = 1;
      if (age < 3 && !opts.seeding) c = INK.ringPale;
      if (opts.seeding) k = pulse;
      for (let sy = 0; sy < L.cell; sy++)
        for (let sx = 0; sx < L.cell; sx++) {
          const shade = L.cell > 1 && (sx === L.cell - 1 || sy === L.cell - 1) ? 0.72 : 1;
          put(buf, L.x + gx * L.cell + sx, L.y + gy * L.cell + sy, c, k * shade);
        }
    }
  for (const s of opts.pulses) {
    if (s.age > 1.2) continue;
    const r = (2.5 + s.age * 6) * L.cell;
    dottedCircle(buf, Math.round(L.x + (s.x + 0.5) * L.cell), Math.round(L.y + (s.y + 0.5) * L.cell), r, s.age, INK.ringPale, 3);
  }
  return L;
}

// ---- transitions ------------------------------------------------------------

/**
 * Zoom into a point of one frame while an ordered dither hands over to
 * another: u runs 0 to 1. Both frames are the painter's size.
 */
export function dissolve(out: PixBuf, from: Uint8ClampedArray, to: Uint8ClampedArray, cx: number, cy: number, u: number): void {
  const z = 1 + u * u * 7;
  const { w, h, data } = out;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let src: Uint8ClampedArray;
      let j: number;
      if (bayer(x, y) < u * 1.1 - 0.05) {
        src = to;
        j = i;
      } else {
        const sx = Math.max(0, Math.min(w - 1, Math.round(cx + (x - cx) / z)));
        const sy = Math.max(0, Math.min(h - 1, Math.round(cy + (y - cy) / z)));
        src = from;
        j = (sy * w + sx) * 4;
      }
      data[i] = src[j] ?? 0;
      data[i + 1] = src[j + 1] ?? 0;
      data[i + 2] = src[j + 2] ?? 0;
      data[i + 3] = 255;
    }
}
