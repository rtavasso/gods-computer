// Drawing by hand on a 2D canvas, for the scene's own chrome (the loading
// page, the nameplate tag, call notes, the touch keys): warm paper with the
// renderer's own tooth, graphite strokes that wobble and double up, and
// lettering in the game's faces. Nothing here looks like a web page.
import { paperTooth } from '../render/textures.ts';
import { FONT_DISPLAY, FONT_MARK, FONT_TEXT } from '../avian/theme.ts';
import { loadAvianFonts } from '../avian/fonts.ts';

export type Ctx = CanvasRenderingContext2D;

export const PAPER = '#f3ecdf';
export const GRAPHITE = '#3b3834';
export const GRAPHITE_SOFT = 'rgba(59,56,52,0.55)';

/** A small deterministic random source (mulberry32). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let paperCanvas: HTMLCanvasElement | null = null;

/** A tileable 256 px paper swatch: warm white with tooth and fibres. */
export function paperSwatch(): HTMLCanvasElement {
  if (paperCanvas) return paperCanvas;
  const size = 256;
  const tooth = paperTooth(size);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const img = g.createImageData(size, size);
  // paper #f3ecdf, pits a touch darker and cooler
  for (let i = 0; i < size * size; i++) {
    const t = tooth[i]! / 255;
    const k = 0.955 + 0.045 * t;
    img.data[i * 4] = Math.round(243 * k);
    img.data[i * 4 + 1] = Math.round(236 * k);
    img.data[i * 4 + 2] = Math.round(223 * (k * 0.98 + 0.02));
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  paperCanvas = c;
  return c;
}

/** Fill a rect (or the whole canvas) with paper. */
export function fillPaper(g: Ctx, x: number, y: number, w: number, h: number): void {
  const pat = g.createPattern(paperSwatch(), 'repeat');
  g.save();
  g.fillStyle = pat ?? PAPER;
  g.fillRect(x, y, w, h);
  g.restore();
}

/** One wobbly graphite line, drawn twice with a little drift (as a hand does). */
export function pencilLine(g: Ctx, x0: number, y0: number, x1: number, y1: number, seed: number, opts: { width?: number; color?: string; passes?: number; wobble?: number } = {}): void {
  const r = prng(seed);
  const passes = opts.passes ?? 2;
  const wob = opts.wobble ?? 1.2;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const nx = -(y1 - y0) / (len || 1);
  const ny = (x1 - x0) / (len || 1);
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = opts.color ?? GRAPHITE;
  for (let p = 0; p < passes; p++) {
    g.lineWidth = (opts.width ?? 1.4) * (p === 0 ? 1 : 0.6);
    g.globalAlpha = p === 0 ? 0.85 : 0.45;
    const off = (r() - 0.5) * wob;
    const bow = (r() - 0.5) * wob * 2.2;
    const steps = Math.max(2, Math.round(len / 18));
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const b = Math.sin(f * Math.PI) * bow + (r() - 0.5) * wob * 0.5 + off;
      const x = x0 + (x1 - x0) * f + nx * b;
      const y = y0 + (y1 - y0) * f + ny * b;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
}

/** A loose hand-drawn ellipse: an open loop that overshoots its start. */
export function pencilEllipse(g: Ctx, cx: number, cy: number, rx: number, ry: number, seed: number, opts: { width?: number; color?: string; fill?: string } = {}): void {
  const r = prng(seed);
  g.save();
  if (opts.fill) {
    g.fillStyle = opts.fill;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.lineCap = 'round';
  g.strokeStyle = opts.color ?? GRAPHITE;
  for (let p = 0; p < 2; p++) {
    g.lineWidth = (opts.width ?? 1.5) * (p === 0 ? 1 : 0.55);
    g.globalAlpha = p === 0 ? 0.85 : 0.4;
    const a0 = r() * Math.PI * 2;
    const sweep = Math.PI * 2 * (1.04 + r() * 0.08);
    const steps = 40;
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (sweep * i) / steps;
      const k = 1 + (r() - 0.5) * 0.03 + 0.02 * Math.sin(a * 3 + p);
      const x = cx + Math.cos(a) * rx * k;
      const y = cy + Math.sin(a) * ry * k;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
}

/** Loose diagonal hatching inside a rect (a shadow, a fill). */
export function hatch(g: Ctx, x: number, y: number, w: number, h: number, seed: number, opts: { gap?: number; color?: string; alpha?: number } = {}): void {
  const r = prng(seed);
  const gap = opts.gap ?? 5;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = opts.color ?? GRAPHITE;
  g.globalAlpha = opts.alpha ?? 0.35;
  g.lineWidth = 0.8;
  for (let d = -h; d < w; d += gap) {
    const j = (r() - 0.5) * gap * 0.4;
    g.beginPath();
    g.moveTo(x + d + j, y + h);
    g.lineTo(x + d + h + j + (r() - 0.5) * 2, y);
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------ type

/** Family for handwriting: the paper pages' hand if one is vendored, else the italic display face. */
let handFamily = FONT_MARK;
let handItalic = true;
let fontsReady: Promise<void> | null = null;

const handFonts = import.meta.glob<string>('../ui/fonts/*.woff2', { query: '?url', import: 'default' });

/** Load the faces the scene letters with (Avian's, plus a handwriting face from the paper pages when present). */
export function loadSceneFonts(): Promise<void> {
  if (fontsReady) return fontsReady;
  fontsReady = (async () => {
    await loadAvianFonts();
    // a handwriting face vendored by the paper pages (any .woff2 there that isn't a text face)
    const entries = Object.entries(handFonts);
    const handish = entries.filter(([p]) => /hand|caveat|kalam|patrick|gochi|script|homemade|reenie|shadows|nanum|pen|marker/i.test(p));
    // the basic Latin subset, not an extension-only one
    const pick = handish.find(([p]) => !/ext|cyrillic|greek|vietnam/i.test(p)) ?? handish[0] ?? null;
    if (pick && typeof FontFace === 'function') {
      try {
        const url = await pick[1]();
        const face = new FontFace('Birds Hand', `url(${url}) format('woff2')`);
        await face.load();
        document.fonts.add(face);
        handFamily = 'Birds Hand';
        handItalic = false;
      } catch {
        // keep the italic
      }
    }
  })();
  return fontsReady;
}

/** Canvas font string for handwriting. */
export function handFont(size: number, weight = 400): string {
  return handItalic ? `italic 700 ${size}px "${handFamily}", serif` : `${weight} ${size}px "${handFamily}", cursive`;
}

/** Canvas font string for printed text in the scene's chrome. */
export function textFont(size: number, weight = 600): string {
  return `${weight} ${size}px "${FONT_TEXT}", sans-serif`;
}

/** Canvas font string for the display face. */
export function displayFont(size: number, weight = 600): string {
  return `${weight} ${size}px "${FONT_DISPLAY}", serif`;
}

/** Handwritten text: graphite, with a faint second pass a hair off. */
export function handText(g: Ctx, text: string, x: number, y: number, size: number, opts: { color?: string; align?: CanvasTextAlign; alpha?: number } = {}): void {
  g.save();
  g.font = handFont(size);
  g.textAlign = opts.align ?? 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = opts.color ?? GRAPHITE;
  g.globalAlpha = opts.alpha ?? 0.9;
  g.fillText(text, x, y);
  g.globalAlpha = (opts.alpha ?? 0.9) * 0.25;
  g.fillText(text, x + 0.6, y - 0.3);
  g.restore();
}
