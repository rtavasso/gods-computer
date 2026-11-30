// Tickworld's pixel kit: the island's palette and a tiny painter that draws
// pixel-exact sprites into canvases. Every picture in the game (ground,
// trees, people, icons, panel frames, letters) is made with it, in code, so
// the whole look shares one palette and one pixel size.

/** The Cadence palette. Warm sand and driftwood against a cold sea; ink outlines. */
export const PAL = {
  ink: '#1c1824',
  ink2: '#2d2838',
  ink3: '#433b4f',
  // sea
  sea0: '#14304f',
  sea1: '#1a3d61',
  sea2: '#224d74',
  sea3: '#2c6288',
  shal0: '#357f9e',
  shal1: '#4596af',
  shal2: '#5dadbd',
  foam: '#d7ece4',
  foam2: '#a6d3cf',
  // sand and paths
  sand0: '#efd9a2',
  sand1: '#ddc189',
  sand2: '#c2a26b',
  sand3: '#9e7f4f',
  path0: '#d2b078',
  path1: '#bb9762',
  path2: '#9b7a4d',
  // grass
  grass0: '#9cc65c',
  grass1: '#7fb04a',
  grass2: '#64953e',
  grass3: '#4a7634',
  wood0: '#5b8a3d',
  wood1: '#477532',
  wood2: '#355c29',
  wood3: '#264421',
  // rock
  rock0: '#b5ada2',
  rock1: '#968f86',
  rock2: '#77716b',
  rock3: '#5a5552',
  rock4: '#403c3d',
  // earth (cliff sides)
  earth0: '#8a6440',
  earth1: '#6c4b30',
  earth2: '#4f3522',
  // boards and bark
  board0: '#b98953',
  board1: '#99693d',
  board2: '#744d2c',
  board3: '#53361f',
  bark0: '#7a5634',
  bark1: '#5a3d24',
  bark2: '#3e2918',
  // leaves
  pine0: '#3f8a5e',
  pine1: '#2d6e4b',
  pine2: '#21573b',
  pine3: '#173f2c',
  oak0: '#86b24c',
  oak1: '#679539',
  oak2: '#4c772b',
  oak3: '#355620',
  ash0: '#c7d697',
  ash1: '#a7bd76',
  ash2: '#869c58',
  ash3: '#617241',
  ashbark0: '#d4c7ad',
  ashbark1: '#a99a80',
  // ore
  cu0: '#e3934b',
  cu1: '#b4652f',
  cuv: '#93d6a0',
  tin0: '#dfe5ea',
  tin1: '#a9b3bd',
  fe0: '#c9654a',
  fe1: '#8c3a29',
  coal0: '#4b4652',
  coal1: '#2b2730',
  // fire
  fire0: '#fff1a8',
  fire1: '#ffcf55',
  fire2: '#ff913a',
  fire3: '#dd4f2c',
  fire4: '#8f2a2a',
  // people
  skin0: '#f3c9a0',
  skin1: '#d99f75',
  skin2: '#a66e4c',
  hair0: '#5a3a26',
  hair1: '#c9a25a',
  hair2: '#2c2430',
  hair3: '#d9d2c7',
  red0: '#c9473c',
  red1: '#8f2f2b',
  blue0: '#4a6fa8',
  blue1: '#334f7c',
  teal0: '#3f8f8a',
  teal1: '#2c6662',
  green0: '#5d8a40',
  green1: '#41652d',
  yellow0: '#e8bb40',
  yellow1: '#b98a26',
  white0: '#f1ecdf',
  white1: '#c9c2b2',
  brown0: '#8a6040',
  brown1: '#634229',
  plum0: '#7d5492',
  plum1: '#583a69',
  // metals
  bronze0: '#d79a57',
  bronze1: '#a86d38',
  bronze2: '#744822',
  iron0: '#b9bdc2',
  iron1: '#8a8e95',
  iron2: '#5d6068',
  steel0: '#e4eaf0',
  steel1: '#adb7c3',
  steel2: '#75808d',
  // the islanders' UI: driftwood, sea glass and paper
  drift0: '#c8b796',
  drift1: '#a29174',
  drift2: '#7c6d56',
  drift3: '#55493a',
  glass0: '#a6e4d2',
  glass1: '#6cc2ae',
  glass2: '#3f9486',
  glass3: '#28635c',
  slate0: '#2c3d43',
  slate1: '#22323a',
  slate2: '#192730',
  paper0: '#f2e6c6',
  paper1: '#dccba1',
  paper2: '#b8a479',
  gold0: '#ffd968',
  gold1: '#d8a43b',
  blood0: '#e0473a',
  blood1: '#9c2a26',
  mist0: '#dfe6ea',
  mist1: '#b7c3ca',
} as const;
export type PalKey = keyof typeof PAL;

/** A colour packed for a Uint32Array over ImageData (little-endian RGBA). */
export function pack(hex: string, a = 255): number {
  const v = parseInt(hex.slice(1), 16);
  const r = (v >> 16) & 255;
  const g = (v >> 8) & 255;
  const b = v & 255;
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
const PACKED = new Map<string, number>();
/** A palette colour (or any #rrggbb) as packed RGBA, optionally see-through (alpha 0..255). */
export function c32(k: PalKey | string, a = 255): number {
  const id = a === 255 ? k : `${k}/${a}`;
  let v = PACKED.get(id);
  if (v === undefined) {
    v = pack(k.startsWith('#') ? k : PAL[k as PalKey], a);
    PACKED.set(id, v);
  }
  return v;
}

/** A 4×4 ordered-dither threshold in [0, 1). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number): number => (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16;
/** A fixed hash in [0, 1) for texture noise. */
export function hash2(x: number, y: number, k = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(k | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * A pixel buffer you paint in palette colours, then turn into a canvas. All
 * coordinates are whole pixels; nothing is anti-aliased.
 */
export class Pix {
  readonly w: number;
  readonly h: number;
  readonly d: Uint32Array;
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.d = new Uint32Array(w * h);
  }
  set(x: number, y: number, c: number): void {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[y * this.w + x] = c;
  }
  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.d[y * this.w + x]!;
  }
  /** Only where something is already painted. */
  over(x: number, y: number, c: number): void {
    if (this.get(x, y)) this.set(x, y, c);
  }
  rect(x: number, y: number, w: number, h: number, c: number): void {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  hline(x0: number, x1: number, y: number, c: number): void {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, c);
  }
  vline(x: number, y0: number, y1: number, c: number): void {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) this.set(x, y, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: number): void {
    x0 |= 0;
    y0 |= 0;
    x1 |= 0;
    y1 |= 0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) {
        e += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        e += dx;
        y0 += sy;
      }
    }
  }
  /** A filled ellipse centred on (cx, cy), radii rx, ry (whole or half pixels). */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: number | ((x: number, y: number, u: number, v: number) => number)): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x + 0.5 - cx) / rx;
        const v = (y + 0.5 - cy) / ry;
        if (u * u + v * v <= 1) this.set(x, y, typeof c === 'number' ? c : c(x, y, u, v));
      }
    }
  }
  /** A filled polygon (even-odd scanline fill through pixel centres). */
  poly(pts: readonly (readonly [number, number])[], c: number | ((x: number, y: number) => number)): void {
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [, y] of pts) {
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const yc = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i]!;
        const [bx, by] = pts[(i + 1) % pts.length]!;
        if (ay <= yc !== by <= yc) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.round(xs[k]!); x < Math.round(xs[k + 1]!); x++) this.set(x, y, typeof c === 'number' ? c : c(x, y));
      }
    }
  }
  /** Draw another buffer onto this one (transparent pixels skipped). */
  blit(src: Pix, dx: number, dy: number, flip = false): void {
    for (let y = 0; y < src.h; y++) {
      for (let x = 0; x < src.w; x++) {
        const v = src.d[y * src.w + (flip ? src.w - 1 - x : x)]!;
        if (v) this.set(dx + x, dy + y, v);
      }
    }
  }
  /** A one-pixel outline round everything painted (the ink line of the island's sprites). */
  outline(c: number, diagonal = false): void {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.d[y * this.w + x]) continue;
        const n = this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1);
        const dg = diagonal && (this.get(x - 1, y - 1) || this.get(x + 1, y - 1) || this.get(x - 1, y + 1) || this.get(x + 1, y + 1));
        if (n || dg) add.push(y * this.w + x);
      }
    }
    for (const i of add) this.d[i] = c;
  }
  /** Replace one colour with another. */
  swap(from: number, to: number): void {
    for (let i = 0; i < this.d.length; i++) if (this.d[i] === from) this.d[i] = to;
  }
  canvas(): AnyCanvas {
    const cv = makeCanvas(this.w, this.h);
    const g = cv.getContext('2d') as Ctx2D | null;
    if (g && this.w > 0 && this.h > 0) {
      const img = g.createImageData(this.w, this.h);
      new Uint32Array(img.data.buffer).set(this.d);
      g.putImageData(img, 0, 0);
    }
    return cv;
  }
}

/** A finished picture: its canvas, where it stands, and which pixels are solid (for clicks). */
export interface Sprite {
  cv: AnyCanvas;
  w: number;
  h: number;
  /** The pixel that stands on the ground point. */
  ax: number;
  ay: number;
  mask: Uint8Array;
}
export function sprite(p: Pix, ax: number, ay: number): Sprite {
  const mask = new Uint8Array(p.w * p.h);
  for (let i = 0; i < p.d.length; i++) mask[i] = p.d[i] ? 1 : 0;
  return { cv: p.canvas(), w: p.w, h: p.h, ax, ay, mask };
}
/** The same sprite with a light outline, for what the pointer is over. */
export function highlight(p: Pix, ax: number, ay: number, c: number): Sprite {
  const q = new Pix(p.w + 2, p.h + 2);
  q.blit(p, 1, 1);
  const inner = new Uint8Array(q.d.length);
  for (let i = 0; i < q.d.length; i++) inner[i] = q.d[i] ? 1 : 0;
  q.outline(c);
  for (let i = 0; i < q.d.length; i++) if (inner[i]) q.d[i] = 0;
  return sprite(q, ax + 1, ay + 1);
}
