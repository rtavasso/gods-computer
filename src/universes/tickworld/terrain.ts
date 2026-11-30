// The Isle of Cadence's ground, painted once into one big picture: every
// tile a 32 × 16 diamond, raised 4 pixels a step of height, with the cliff,
// bank and wall faces below it, shoreline foam and dithered edges between
// grass, sand and path. The world view draws the part on screen in a single
// call, then stands trees, rocks and people on top.
import { N, OBJECTS, ROWS, height, inBounds } from './world.sim.ts';
import { Pix, bayer, c32, hash2, sprite, type AnyCanvas, type PalKey, type Sprite } from './px.ts';

export const TW = 32;
export const TH = 16;
/** Pixels per step of height. */
export const HS = 4;
/** Walls stand this many steps above the floor. */
const WALL_UP = 3;
/** Sea painted round the island, in tiles. */
export const MARGIN = 5;

/** Terrain code ('~' off the map). */
export function code(x: number, y: number): string {
  return inBounds(x, y) ? ROWS[y]![x]! : '~';
}
/** Height the ground is drawn at (walls stand higher than their floor). */
export function drawHeight(x: number, y: number): number {
  if (!inBounds(x, y)) return 0;
  return height(x, y) + (code(x, y) === 'W' ? WALL_UP : 0);
}
/** World pixel of a tile's centre on the ground, at height h. */
export function ground(x: number, y: number, h: number): [number, number] {
  return [(x - y) * (TW / 2), (x + y) * (TH / 2) + TH / 2 - h * HS];
}

// ---------------------------------------------------------------- textures

/** Smooth value noise in [0, 1). */
function vnoise(x: number, y: number, k: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, k);
  const b = hash2(x0 + 1, y0, k);
  const c = hash2(x0, y0 + 1, k);
  const d = hash2(x0 + 1, y0 + 1, k);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

type Tex = (px: number, py: number, u: number, v: number, tx: number, ty: number) => PalKey;

/** Little grass tufts: a light tip over two dark roots, scattered. */
function tuft(px: number, py: number, k: number, chance: number): 0 | 1 | 2 {
  const cx = Math.floor(px / 5);
  const cy = Math.floor(py / 4);
  if (hash2(cx, cy, k) > chance) return 0;
  const ox = Math.floor(hash2(cx, cy, k + 1) * 2);
  const lx = px - cx * 5 - ox;
  const ly = py - cy * 4;
  if (ly === 0 && lx === 1) return 1;
  if (ly === 1 && (lx === 0 || lx === 2)) return 2;
  return 0;
}

const TEX: Record<string, Tex> = {
  ',': (px, py) => {
    const t = tuft(px, py, 11, 0.16);
    if (t === 1) return 'grass0';
    if (t === 2) return 'grass2';
    const n = vnoise(px / 22, py / 13, 3);
    const r = hash2(px, py, 4);
    if (n > 0.62 && r < 0.5 + (n - 0.62) * 2) return 'grass2';
    if (r < 0.06) return 'grass0';
    if (r > 0.95) return 'grass2';
    return 'grass1';
  },
  ';': (px, py) => {
    const t = tuft(px, py, 21, 0.12);
    if (t === 1) return 'wood0';
    if (t === 2) return 'wood3';
    const r = hash2(px, py, 22);
    if (r < 0.025) return 'bark0';
    const n = vnoise(px / 18, py / 10, 23);
    if (n < 0.35 && r < 0.6) return 'wood1';
    if (r > 0.93) return 'wood3';
    return 'wood2';
  },
  '.': (px, py) => {
    const r = hash2(px, py, 31);
    if (r < 0.004) return 'rock1';
    const n = vnoise(px / 26, py / 14, 32);
    if (r < 0.07) return 'sand0';
    if (r > 0.94 || (n > 0.7 && bayer(px, py) < (n - 0.7) * 2.5)) return 'sand2';
    return 'sand1';
  },
  ':': (px, py, u, v) => {
    const r = hash2(px, py, 41);
    const cx = Math.floor(px / 4);
    const cy = Math.floor(py / 3);
    if (hash2(cx, cy, 42) < 0.07 && (px & 3) < 2 && py % 3 === 0) return 'rock0';
    if (hash2(cx, cy, 42) < 0.07 && (px & 3) < 2 && py % 3 === 1) return 'rock2';
    // A worn middle, rougher at the edges.
    const edge = Math.min(u, 1 - u, v, 1 - v);
    if (edge < 0.1 && r < 0.35) return 'path2';
    if (r < 0.08) return 'path0';
    if (r > 0.92) return 'path2';
    return 'path1';
  },
  '=': (px, py, u, v, tx, ty) => {
    // Planks run along x; a gap between each, nails at the ends.
    const f = (v * 4) % 1;
    if (f < 0.14) return 'board3';
    const plank = Math.floor(v * 4);
    const r = hash2(px, py, 51);
    if ((u < 0.08 || u > 0.92) && f > 0.4 && f < 0.6) return 'rock0';
    const tone = hash2(tx * 4 + plank, ty, 52);
    if (r < 0.05) return 'board2';
    if (f > 0.8) return 'board2';
    return tone < 0.3 ? 'board0' : 'board1';
  },
  '^': (px, py) => {
    const r = hash2(px, py, 61);
    const n = vnoise(px / 14, py / 8, 62);
    const cx = Math.floor(px / 4);
    const cy = Math.floor(py / 3);
    if (hash2(cx, cy, 63) < 0.08) {
      const lx = px & 3;
      const ly = py % 3;
      if (ly === 0 && lx < 2) return 'rock0';
      if (ly === 1 && lx < 3) return 'rock3';
    }
    if (n > 0.6 && r < 0.6) return 'path2';
    if (r < 0.06) return 'rock0';
    if (r > 0.9) return 'rock2';
    return 'rock1';
  },
  '#': (px, py) => {
    const r = hash2(px, py, 71);
    const n = vnoise(px / 10, py / 6, 72);
    if (n > 0.72 && r < 0.7) return 'grass3';
    if (n > 0.66 && r < 0.4) return 'grass2';
    if (r < 0.07) return 'rock0';
    if (r > 0.88) return 'rock3';
    return n < 0.3 ? 'rock2' : 'rock1';
  },
  W: (px, py, u, v) => {
    // Cap stones.
    const bu = Math.floor(u * 3);
    const bv = Math.floor(v * 3);
    const fu = (u * 3) % 1;
    const fv = (v * 3) % 1;
    if (fu < 0.1 || fv < 0.1) return 'rock3';
    const r = hash2(px, py, 81);
    const tone = hash2(bu, bv, 82 + px);
    if (r < 0.06) return 'rock0';
    return tone < 0.5 ? 'rock1' : 'rock0';
  },
  '~': (px, py) => {
    const n = vnoise(px / 40, py / 22, 91);
    const cx = Math.floor((px + (py >> 2) * 3) / 7);
    const r = hash2(cx, py, 92);
    if (r < 0.06 && (px + py * 3) % 7 < 4) return 'sea2';
    if (n < 0.32 && bayer(px, py) < (0.32 - n) * 2.4) return 'sea0';
    if (n > 0.7 && bayer(px, py) < (n - 0.7) * 2) return 'sea2';
    return 'sea1';
  },
  '-': (px, py) => {
    const n = vnoise(px / 30, py / 16, 101);
    const cx = Math.floor((px + (py >> 2) * 3) / 6);
    const r = hash2(cx, py, 102);
    if (r < 0.07 && (px + py * 3) % 6 < 3) return 'shal2';
    if (n < 0.35 && bayer(px, py) < (0.35 - n) * 2) return 'sea3';
    if (n > 0.66 && bayer(px, py) < (n - 0.66) * 2) return 'shal1';
    return 'shal0';
  },
};
const isWater = (c: string): boolean => c === '~' || c === '-';
/** Which ground spills over which at an edge (higher wins). */
const PRIO: Record<string, number> = { '~': 0, '-': 1, '.': 2, '=': 0, '^': 3, ',': 4, ':': 5, ';': 6, '#': 1, W: 0 };

function topColor(cd: string, px: number, py: number, u: number, v: number, x: number, y: number, h: number): PalKey {
  let key = (TEX[cd] ?? TEX[',']!)(px, py, u, v, x, y);
  // Foam where water meets land.
  if (isWater(cd)) {
    const near: [number, number, number][] = [
      [-1, 0, u],
      [1, 0, 1 - u],
      [0, -1, v],
      [0, 1, 1 - v],
    ];
    for (const [dx, dy, d] of near) {
      const nc = code(x + dx, y + dy);
      if (isWater(nc)) {
        if (cd === '~' && nc === '-' && d < 0.3 && bayer(px, py) < (0.3 - d) * 2.5) key = TEX['-']!(px, py, u, v, x, y);
        continue;
      }
      if (nc === '=' && drawHeight(x + dx, y + dy) <= h + 1) continue;
      if (d < 0.07) return 'foam';
      if (d < 0.16 && bayer(px + 1, py) < 0.55) return 'foam2';
      if (d < 0.24 && bayer(px, py) < 0.25) return 'shal2';
    }
    return key;
  }
  // Dithered spill from a neighbouring ground with a higher priority, at the same height.
  if (cd === 'W' || cd === '=') return key;
  const p = PRIO[cd] ?? 0;
  const edges: [number, number, number][] = [
    [-1, 0, u],
    [1, 0, 1 - u],
    [0, -1, v],
    [0, 1, 1 - v],
  ];
  for (const [dx, dy, d] of edges) {
    const nc = code(x + dx, y + dy);
    if (nc === cd || isWater(nc) || nc === 'W' || nc === '=' || (PRIO[nc] ?? 0) <= p) continue;
    if (drawHeight(x + dx, y + dy) !== h) continue;
    if (d < 0.26 && bayer(px, py) < ((0.26 - d) / 0.26) * 0.9) return (TEX[nc] ?? TEX[',']!)(px, py, u, v, x, y);
  }
  return key;
}

type Face = 'earth' | 'sand' | 'rock' | 'wall' | 'wood' | 'fall';
function faceOf(cd: string): Face {
  if (cd === '.') return 'sand';
  if (cd === '^' || cd === '#') return 'rock';
  if (cd === 'W') return 'wall';
  if (cd === '=') return 'wood';
  if (isWater(cd)) return 'fall';
  return 'earth';
}
/** A side face's colour: `r` is the pixel row down from the top edge, `side` 0 left (lit) or 1 right. */
function faceColor(f: Face, cd: string, px: number, py: number, r: number, side: 0 | 1, depth: number): PalKey {
  const hr = hash2(px, py, 120);
  switch (f) {
    case 'earth': {
      if (r === 0) return cd === ';' ? 'wood3' : cd === ':' ? 'path2' : 'grass3';
      if (r === 1 && hr < 0.5) return cd === ';' ? 'wood3' : 'grass3';
      if (r === depth - 1) return 'earth2';
      if ((py + (px >> 3)) % 5 === 0 && hr < 0.7) return 'earth2';
      if (hr < 0.04) return 'rock1';
      return side ? 'earth1' : 'earth0';
    }
    case 'sand':
      if (r === depth - 1) return 'sand3';
      if (hr < 0.08) return 'sand3';
      return side ? 'sand3' : 'sand2';
    case 'rock': {
      if (r === 0 && cd === '#' && hr < 0.4) return 'grass3';
      const crack = hash2(px >> 2, Math.floor(py / 7), 121) < 0.25 && (px & 3) === 0;
      if (crack) return 'rock4';
      if ((py + (px >> 2)) % 6 === 0) return side ? 'rock4' : 'rock3';
      if (hr < 0.05) return 'rock1';
      return side ? 'rock3' : 'rock2';
    }
    case 'wall': {
      const row = Math.floor(r / 3);
      const off = row % 2 ? 3 : 0;
      if (r % 3 === 2) return 'rock4';
      if ((px + off) % 6 === 0) return 'rock4';
      if (hr < 0.06) return 'rock0';
      return side ? 'rock2' : 'rock1';
    }
    case 'wood':
      if (r === 0) return 'board1';
      if (px % 8 === 0) return 'board3';
      return side ? 'board3' : 'board2';
    case 'fall': {
      // Water spilling down a step: bright streaks.
      const streak = hash2(px, 0, 130) < 0.35;
      if (r === depth - 1) return 'foam';
      if (streak && hash2(px, py, 131) < 0.8) return 'foam2';
      return side ? 'shal0' : 'shal1';
    }
  }
}

// ---------------------------------------------------------------- the picture

export interface Ground {
  cv: AnyCanvas;
  /** World pixel (0, 0) sits at (ox, oy) in the picture. */
  ox: number;
  oy: number;
  w: number;
  h: number;
}

let built: Ground | null = null;
/** The ground picture, painted on first use and kept. */
export function groundPicture(): Ground {
  if (built) return built;
  const g = groundPixels();
  built = { cv: g.p.canvas(), ox: g.ox, oy: g.oy, w: g.p.w, h: g.p.h };
  return built;
}

/** The ground's pixels (also used by the art preview script). */
const ORIGIN = { ox: (N + 2 * MARGIN) * (TW / 2), oy: 2 * MARGIN * (TH / 2) + 14 * HS };

export function groundPixels(): { p: Pix; ox: number; oy: number } {
  const M = MARGIN;
  const span = N + 2 * M;
  const { ox, oy } = ORIGIN;
  const w = span * TW + TW;
  const h = span * TH + 14 * HS + TH * 2;
  const p = new Pix(w, h);
  const put = (px: number, py: number, k: PalKey): void => {
    if (px >= 0 && py >= 0 && px < w && py < h) p.d[py * w + px] = c32(k);
  };
  // Back to front: by x + y.
  for (let sum = -2 * M; sum <= 2 * (N - 1 + M); sum++) {
    for (let x = -M; x < N + M; x++) {
      const y = sum - x;
      if (y < -M || y >= N + M) continue;
      paintTile(put, x, y, ox, oy);
    }
  }
  // Flat things that lie on the ground: flowers and driftwood.
  for (const o of OBJECTS) {
    if (o.type !== 'flowers' && o.type !== 'driftwood') continue;
    const [gx, gy] = ground(o.x, o.y, height(o.x, o.y));
    const X = gx + ox;
    const Y = gy + oy;
    if (o.type === 'flowers') {
      const petals: PalKey[] = (['red0', 'yellow0', 'white0', 'plum0', 'blue0'] as PalKey[]).filter((_, i) => hash2(o.x, o.y, 140 + i) < 0.5);
      if (!petals.length) petals.push('yellow0');
      for (let k = 0; k < 6; k++) {
        const fx = X + Math.round((hash2(o.x, o.y, 150 + k) - 0.5) * 18);
        const fy = Y + Math.round((hash2(o.x, o.y, 160 + k) - 0.5) * 8);
        const pc = petals[k % petals.length]!;
        put(fx, fy + 1, 'grass3');
        put(fx, fy, pc);
        put(fx - 1, fy, pc);
        put(fx + 1, fy, pc);
        put(fx, fy - 1, pc);
        put(fx, fy, 'yellow0');
        if (pc === 'yellow0') put(fx, fy, 'white0');
      }
    } else {
      for (let i = -7; i <= 7; i++) {
        const yy = Y + Math.round(i / 2.5);
        put(X + i, yy - 1, 'drift0');
        put(X + i, yy, 'drift1');
        put(X + i, yy + 1, 'drift2');
        put(X + i, yy + 2, 'ink');
      }
      put(X - 8, Y - 3, 'ink');
      put(X + 8, Y + 3, 'ink');
      put(X - 2, Y - 2, 'drift2');
      put(X + 3, Y, 'drift3');
    }
  }
  return { p, ox, oy };
}


type Put = (px: number, py: number, k: PalKey) => void;
/** Paint one tile: its top, the lit lips at its back edges and the faces down to the tiles in front. */
function paintTile(put: Put, x: number, y: number, ox: number, oy: number): void {
  const cd = code(x, y);
  const hh = drawHeight(x, y);
  const X = (x - y) * (TW / 2) + ox;
  const Y = (x + y) * (TH / 2) - hh * HS + oy;
  // Top face.
  for (let k = 1; k < TH; k++) {
    const hw = k <= 8 ? 2 * k : 2 * (TH - k);
    const py = Y + k;
    for (let px = X - hw; px < X + hw; px++) {
      const dx = px - X + 0.5;
      const dy = k + 0.5;
      const u = Math.min(0.999, Math.max(0, (dx / 16 + dy / 8) / 2));
      const v = Math.min(0.999, Math.max(0, (dy / 8 - dx / 16) / 2));
      let key = topColor(cd, px, py, u, v, x, y, hh);
      // Shade at the foot of anything taller behind; a lit lip where it drops away.
      const back = Math.max(drawHeight(x - 1, y) - hh, 0);
      const back2 = Math.max(drawHeight(x, y - 1) - hh, 0);
      if (!isWater(cd) && ((back > 0 && u < 0.16) || (back2 > 0 && v < 0.16)) && bayer(px, py) < 0.6) key = shade(key);
      put(px, py, key);
    }
  }
  // Lit edge on the top's back edges where the ground behind is lower.
  if (!isWater(cd)) {
    const litL = drawHeight(x - 1, y) < hh;
    const litR = drawHeight(x, y - 1) < hh;
    for (let k = 1; k <= 8; k++) {
      if (litL) put(X - 2 * k, Y + k, light(cd));
      if (litR) put(X + 2 * k - 1, Y + k, light(cd));
    }
  }
  // Side faces down to the neighbours in front.
  const dropL = hh - drawHeight(x, y + 1);
  const dropR = hh - drawHeight(x + 1, y);
  const f = faceOf(cd);
  if (dropL > 0) {
    const depth = dropL * HS;
    for (let c = -16; c < 0; c++) {
      const last = 8 + Math.floor((c + 16) / 2);
      for (let r = 0; r < depth; r++) put(X + c, Y + last + 1 + r, faceColor(f, cd, X + c, Y + last + 1 + r, r, 0, depth));
    }
  }
  if (dropR > 0) {
    const depth = dropR * HS;
    for (let c = 0; c < 16; c++) {
      const last = 8 + Math.floor((15 - c) / 2);
      for (let r = 0; r < depth; r++) put(X + c, Y + last + 1 + r, faceColor(f, cd, X + c, Y + last + 1 + r, r, 1, depth));
    }
  }
}

/** A raised tile painted on its own, to stand in front of whoever is behind it (walls, cliff edges). */
export interface Occluder {
  s: Sprite;
  /** World pixel of the picture's top-left corner. */
  wx: number;
  wy: number;
}
const occluders = new Map<number, Occluder | null>();
export function occluder(x: number, y: number): Occluder | null {
  const key = (y + 64) * 256 + (x + 64);
  let o = occluders.get(key);
  if (o !== undefined) return o;
  const hh = drawHeight(x, y);
  const drop = Math.max(0, hh - drawHeight(x, y + 1), hh - drawHeight(x + 1, y));
  if (hh <= 0 || isWater(code(x, y))) o = null;
  else {
    const { ox, oy } = ORIGIN;
    const X = (x - y) * (TW / 2) + ox;
    const Y = (x + y) * (TH / 2) - hh * HS + oy;
    const w = TW;
    const h = TH + 1 + drop * HS;
    const p = new Pix(w, h);
    paintTile((px, py, k) => p.set(px - (X - 16), py - Y, c32(k)), x, y, ox, oy);
    o = { s: sprite(p, 0, 0), wx: X - 16 - ox, wy: Y - oy };
  }
  occluders.set(key, o);
  return o;
}

const SHADE: Partial<Record<PalKey, PalKey>> = {
  grass0: 'grass1', grass1: 'grass2', grass2: 'grass3', grass3: 'wood3',
  wood0: 'wood1', wood1: 'wood2', wood2: 'wood3', wood3: 'ink2',
  sand0: 'sand1', sand1: 'sand2', sand2: 'sand3', sand3: 'earth1',
  path0: 'path1', path1: 'path2', path2: 'earth1',
  rock0: 'rock1', rock1: 'rock2', rock2: 'rock3', rock3: 'rock4',
  board0: 'board1', board1: 'board2', board2: 'board3',
};
const shade = (k: PalKey): PalKey => SHADE[k] ?? k;
function light(cd: string): PalKey {
  switch (cd) {
    case '.':
      return 'sand0';
    case ';':
      return 'wood0';
    case ':':
      return 'path0';
    case '^':
    case '#':
    case 'W':
      return 'rock0';
    case '=':
      return 'board0';
    default:
      return 'grass0';
  }
}

// ---------------------------------------------------------------- the minimap

/** A flat, diamond-tiled map of the island at 4 × 2 pixels a tile, for the minimap. */
let mini: { cv: AnyCanvas; ox: number; oy: number } | null = null;
export const MINI_TW = 4;
export function minimapPicture(): { cv: AnyCanvas; ox: number; oy: number } {
  if (mini) return mini;
  const M = 10;
  const span = N + 2 * M;
  const w = span * MINI_TW + MINI_TW;
  const h = span * (MINI_TW / 2) + MINI_TW;
  const ox = span * (MINI_TW / 2);
  const oy = M * MINI_TW;
  const p = new Pix(w, h);
  const COL: Record<string, PalKey> = { '~': 'sea1', '-': 'shal0', '.': 'sand1', ',': 'grass1', ';': 'wood1', ':': 'path0', '=': 'board1', '^': 'rock1', '#': 'rock2', W: 'rock0' };
  for (let y = -M; y < N + M; y++) {
    for (let x = -M; x < N + M; x++) {
      const cd = code(x, y);
      let k = COL[cd] ?? 'grass1';
      if (!isWater(cd) && cd !== 'W' && height(x, y) >= 6) k = cd === ',' ? 'grass2' : shade(k);
      const X = (x - y) * (MINI_TW / 2) + ox;
      const Y = (x + y) * (MINI_TW / 4) + oy;
      // A 4×2 diamond: two pixels on the top row, four below.
      p.set(X - 1, Y, c32(k));
      p.set(X, Y, c32(k));
      p.set(X - 2, Y + 1, c32(k));
      p.set(X - 1, Y + 1, c32(k));
      p.set(X, Y + 1, c32(k));
      p.set(X + 1, Y + 1, c32(k));
    }
  }
  mini = { cv: p.canvas(), ox, oy };
  return mini;
}
/** Minimap pixel of a tile centre. */
export function miniAt(x: number, y: number): [number, number] {
  const m = minimapPicture();
  return [(x - y) * (MINI_TW / 2) + m.ox, (x + y) * (MINI_TW / 4) + m.oy + 1];
}
