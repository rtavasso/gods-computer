// How the field looks: cosmic background noise, structure glowing out of it,
// and the generators as small bright automata. Drawn in code, pixel by pixel,
// at a fixed resolution and scaled up without smoothing. A placeholder look
// until Riley picks the field's identity.
import { PAY_RADIUS, SEED, SIZE, WEAVER } from './numbers.ts';
import { type Field, type GenKind, index } from './sim.ts';

/** Pixels per cell in the offscreen picture (the noise is finer than the cells). */
const SUB = 2;
const PX = SIZE * SUB;

export const COLORS = {
  space: '#05060f',
  text: '#d9dcff',
  dim: '#8b90c8',
  gold: '#ffd27a',
  cyan: '#7fe8ff',
  bad: '#ff8a7a',
} as const;

/** A cheap deterministic hash in [0, 1) for the noise: same frame, same picture. */
function hash(x: number, y: number, frame: number): number {
  let h = (x * 374761393 + y * 668265263 + frame * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** How bright a cell of this much structure glows, 0 to 1. */
export const glow = (v: number) => 1 - Math.exp(-v / 3);

let image: ImageData | null = null;
let offscreen: HTMLCanvasElement | null = null;

/** Paints the noise and the structure into an offscreen picture, PX by PX. */
function paintField(f: Field, frame: number): HTMLCanvasElement {
  if (!offscreen) {
    offscreen = document.createElement('canvas');
    offscreen.width = PX;
    offscreen.height = PX;
  }
  const ctx = offscreen.getContext('2d')!;
  image ??= ctx.createImageData(PX, PX);
  const d = image.data;
  for (let py = 0; py < PX; py++) {
    for (let px = 0; px < PX; px++) {
      const g = glow(f.cells[index((px / SUB) | 0, (py / SUB) | 0)]!);
      const n = hash(px, py, frame);
      // Noise: faint violet static that structure overwrites as it grows.
      const noise = n < 0.12 ? 26 + n * 300 : 8;
      const quiet = 1 - g;
      // Structure: violet at the faint edge, cyan through the middle, warm white at the core.
      const r = noise * 0.55 * quiet + g * (90 + 165 * g * g);
      const gg = noise * 0.5 * quiet + g * (60 + 190 * g);
      const b = noise * quiet + 18 + g * (180 + 60 * g);
      const o = (py * PX + px) * 4;
      d[o] = r;
      d[o + 1] = gg;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return offscreen;
}

let sky: { canvas: HTMLCanvasElement; key: string } | null = null;

/** Noise beyond the field's edge, dimmer: the field is a patch of a larger sky. Kept until the size or frame changes. */
function paintSky(w: number, h: number, frame: number): HTMLCanvasElement {
  const key = `${w}x${h}@${frame}`;
  if (sky?.key === key) return sky.canvas;
  const canvas = sky?.canvas ?? document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = COLORS.space;
  ctx.fillRect(0, 0, w, h);
  const tile = 3;
  for (let y = 0; y < h; y += tile) {
    for (let x = 0; x < w; x += tile) {
      const n = hash(x, y, frame + 7);
      if (n > 0.06) continue;
      ctx.fillStyle = n < 0.01 ? '#3b3f78' : '#1a1c3c';
      ctx.fillRect(x, y, tile, tile);
    }
  }
  sky = { canvas, key };
  return canvas;
}

/** Glyphs for the automata, one string per row: '#' lit, '.' dark. */
const GLYPHS: Record<GenKind, string[]> = {
  seed: ['.#.', '..#', '###'],
  weaver: ['.###.', '#...#', '#.#.#', '#...#', '.###.'],
};
const GLYPH_COLOR: Record<GenKind, string> = { seed: COLORS.gold, weaver: COLORS.cyan };

export interface View {
  /** Canvas size in CSS pixels. */
  w: number;
  h: number;
  /** Where the field's top-left corner sits, and how big a cell is, in CSS pixels. */
  ox: number;
  oy: number;
  cell: number;
}

/** Fits the square field into the space left between the readout and the tray. */
export function fitView(w: number, h: number, top: number, bottom: number): View {
  const room = Math.max(SIZE, Math.min(w - 16, h - top - bottom));
  const cell = Math.max(1, Math.floor(room / SIZE));
  const side = cell * SIZE;
  return { w, h, cell, ox: Math.floor((w - side) / 2), oy: Math.floor(top + (h - top - bottom - side) / 2) };
}

export function cellAt(v: View, x: number, y: number): { x: number; y: number } | null {
  const cx = Math.floor((x - v.ox) / v.cell);
  const cy = Math.floor((y - v.oy) / v.cell);
  return cx >= 0 && cy >= 0 && cx < SIZE && cy < SIZE ? { x: cx, y: cy } : null;
}

export interface Cursor {
  x: number;
  y: number;
  /** The ring to draw around it, in cells: the hand's reach or what pays for a placement. */
  radius: number;
  ok: boolean;
}

/** Draws one frame: space, the noise beyond the field, the field, the automata and the cursor. */
export function drawField(ctx: CanvasRenderingContext2D, v: View, f: Field, frame: number, cursor: Cursor | null): void {
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = COLORS.space;
  ctx.fillRect(0, 0, v.w, v.h);

  ctx.drawImage(paintSky(v.w, v.h, frame), 0, 0, v.w, v.h);

  const side = v.cell * SIZE;
  ctx.drawImage(paintField(f, frame), v.ox, v.oy, side, side);

  // The automata.
  for (const g of f.gens) {
    const rows = GLYPHS[g.kind];
    const n = rows.length;
    const px = Math.max(1, Math.floor((v.cell * (g.kind === 'seed' ? 1.5 : 2.5)) / n));
    const gx = v.ox + g.x * v.cell + v.cell / 2 - (px * n) / 2;
    const gy = v.oy + g.y * v.cell + v.cell / 2 - (px * n) / 2;
    ctx.fillStyle = COLORS.space;
    ctx.fillRect(Math.round(gx - 1), Math.round(gy - 1), px * n + 2, px * n + 2);
    ctx.fillStyle = GLYPH_COLOR[g.kind];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (rows[r]![c] === '#') ctx.fillRect(Math.round(gx + c * px), Math.round(gy + r * px), px, px);
  }

  if (cursor) {
    const cx = v.ox + (cursor.x + 0.5) * v.cell;
    const cy = v.oy + (cursor.y + 0.5) * v.cell;
    ctx.strokeStyle = cursor.ok ? COLORS.text : COLORS.bad;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, (cursor.radius + 0.5) * v.cell, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeRect(v.ox + cursor.x * v.cell + 0.5, v.oy + cursor.y * v.cell + 0.5, v.cell - 1, v.cell - 1);
  }
}

/** The ring a tool shows around the cursor. */
export function toolRadius(tool: 'raise' | GenKind, reach: number): number {
  return tool === 'raise' ? reach : PAY_RADIUS;
}

export { SEED, WEAVER };
