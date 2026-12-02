// The dialogue box and the title, drawn into the cutscene's top layer at the
// same low resolution as the 3D view, in the field's manner: the bitmap font,
// a screen of dark dots as backing, and a broken grain border. It rises along
// the bottom of the screen.
import { measure, text, textShadow, wrap, LINE_H } from './font.ts';
import { C } from './palette.ts';
import { bayer, checker, clear, hash2, px, rect, type PixBuf } from './pixbuf.ts';
import { TITLE, type Line } from './script.ts';

const NAME_INK = { MOM: C.yellow, GOD: C.ice } as const;

export interface BoxState {
  /** 0 = below the screen, 1 = fully up. */
  rise: number;
  line: Line | null;
  /** Characters of the line shown so far. */
  chars: number;
  /** The line is complete and waits for a click (blinks the arrow). */
  waiting: boolean;
  /** Seconds, for the blink. */
  time: number;
}

/** The box's layout for a buffer of this size (wider screens get wider margins). A big line is set at double size. */
export function boxLayout(w: number, h: number, line: Line) {
  const margin = w >= 300 ? 8 : 4;
  const boxW = Math.min(w - margin * 2, 420);
  const pad = 6;
  const scale = line.big ? 2 : 1;
  const lines = wrap(line.text, Math.floor((boxW - pad * 2) / scale));
  const boxH = pad * 2 + lines.length * LINE_H * scale - 2 * scale;
  const x = Math.floor((w - boxW) / 2);
  const y = h - margin - boxH;
  return { x, y, boxW, boxH, pad, lines, margin, scale };
}

/** A small line of help at the bottom of the screen (the walking controls), dissolving in with `alpha`. */
export interface Hint {
  text: string;
  alpha: number;
}

/** Draw the UI layer (transparent where nothing is). */
export function drawUi(buf: PixBuf, box: BoxState, title: number, hint: Hint | null = null): void {
  clear(buf, null);
  if (box.line !== null && box.rise > 0) drawBox(buf, box);
  if (title > 0) drawTitle(buf, title);
  if (hint && hint.alpha > 0) drawHint(buf, hint);
}

function drawBox(buf: PixBuf, box: BoxState): void {
  const line = box.line;
  if (!line) return;
  const L = boxLayout(buf.w, buf.h, line);
  const tabH = 11;
  const drop = Math.round((1 - box.rise) * (L.boxH + L.margin + tabH + 2));
  const x = L.x;
  const y = L.y + drop;
  // name tab
  const name = line.speaker;
  const nameW = measure(name) + 8;
  const asideW = line.aside ? measure(line.aside) + 6 : 0;
  rect(buf, x, y - tabH, nameW + asideW, tabH + 1, C.black);
  grainBorder(buf, x, y - tabH, nameW + asideW, tabH + 1, 11, false);
  text(buf, x + 4, y - tabH + 2, name, NAME_INK[line.speaker]);
  if (line.aside) text(buf, x + nameW + 1, y - tabH + 2, line.aside, C.haze);
  // backing: dark dots
  checker(buf, x, y, L.boxW, L.boxH, C.black, C.night);
  grainBorder(buf, x, y, L.boxW, L.boxH, 3, true);
  // text, typed out (a big line in gold, centred, shaking a little)
  let left = box.chars;
  L.lines.forEach((ln, k) => {
    if (left <= 0) return;
    const n = [...ln].length;
    if (line.big) {
      const jx = Math.round(Math.sin(box.time * 37 + k) * 0.7);
      const jy = Math.round(Math.sin(box.time * 29 + k * 2) * 0.7);
      const lx = x + Math.floor((L.boxW - measure(ln) * L.scale) / 2);
      textShadow(buf, lx + jx, y + L.pad + k * LINE_H * L.scale + jy, ln, C.yellow, C.wine, L.scale, left);
    } else textShadow(buf, x + L.pad, y + L.pad + k * LINE_H, ln, C.white, C.violet, 1, left);
    left -= n + 1;
  });
  // the waiting arrow
  if (box.waiting && Math.floor(box.time * 2.5) % 2 === 0) {
    const ax = x + L.boxW - 10;
    const ay = y + L.boxH - 7;
    for (let r = 0; r < 3; r++) rect(buf, ax + r, ay + r, 5 - r * 2, 1, C.yellow);
  }
}

/** A one-pixel border with gaps, like grain eating at the edge. */
function grainBorder(buf: PixBuf, x: number, y: number, w: number, h: number, seed: number, corners: boolean): void {
  for (let i = 0; i < w; i++) {
    if (hash2(i, 0, seed) > 0.12) px(buf, x + i, y, C.mist);
    if (hash2(i, 1, seed) > 0.12) px(buf, x + i, y + h - 1, C.haze);
  }
  for (let j = 0; j < h; j++) {
    if (hash2(0, j, seed + 1) > 0.12) px(buf, x, y + j, C.mist);
    if (hash2(1, j, seed + 1) > 0.12) px(buf, x + w - 1, y + j, C.haze);
  }
  if (corners) {
    for (const [cx, cy] of [
      [x - 1, y - 1],
      [x + w - 2, y - 1],
      [x - 1, y + h - 2],
      [x + w - 2, y + h - 2],
    ] as const) rect(buf, cx, cy, 3, 3, C.yellow);
  }
}

/** The game's title, dissolving in and out with the ordered dither. */
function drawTitle(buf: PixBuf, alpha: number): void {
  const scale = buf.w >= 300 ? 3 : 2;
  const tw = measure(TITLE) * scale;
  const x = Math.floor((buf.w - tw) / 2);
  const y = Math.floor(buf.h * 0.38);
  const tmp: PixBuf = { w: buf.w, h: buf.h, data: new Uint8ClampedArray(buf.w * buf.h * 4) };
  textShadow(tmp, x, y, TITLE, C.yellow, C.black, scale);
  // a gold underline that grows with the title
  const ulw = Math.round(tw * Math.min(1, alpha * 1.4));
  rect(tmp, Math.floor((buf.w - ulw) / 2), y + 8 * scale + 2, ulw, 1, C.gold);
  for (let yy = 0; yy < buf.h; yy++)
    for (let xx = 0; xx < buf.w; xx++) {
      const i = (yy * buf.w + xx) * 4;
      if ((tmp.data[i + 3] ?? 0) === 0) continue;
      if (bayer(xx, yy) >= alpha) continue;
      buf.data[i] = tmp.data[i] ?? 0;
      buf.data[i + 1] = tmp.data[i + 1] ?? 0;
      buf.data[i + 2] = tmp.data[i + 2] ?? 0;
      buf.data[i + 3] = 255;
    }
}

/** The hint: small text with a shadow, centred near the bottom, dissolving with the ordered dither. */
function drawHint(buf: PixBuf, hint: Hint): void {
  const w = measure(hint.text);
  const x = Math.floor((buf.w - w) / 2);
  const y = buf.h - (buf.w >= 300 ? 18 : 16);
  const tmp: PixBuf = { w: buf.w, h: buf.h, data: new Uint8ClampedArray(buf.w * buf.h * 4) };
  checker(tmp, x - 4, y - 3, w + 8, LINE_H + 3, C.black, C.night);
  textShadow(tmp, x, y, hint.text, C.mist, C.black);
  for (let yy = Math.max(0, y - 3); yy < Math.min(buf.h, y + LINE_H); yy++)
    for (let xx = Math.max(0, x - 4); xx < Math.min(buf.w, x + w + 4); xx++) {
      const i = (yy * buf.w + xx) * 4;
      if ((tmp.data[i + 3] ?? 0) === 0 || bayer(xx, yy) >= hint.alpha) continue;
      buf.data[i] = tmp.data[i] ?? 0;
      buf.data[i + 1] = tmp.data[i + 1] ?? 0;
      buf.data[i + 2] = tmp.data[i + 2] ?? 0;
      buf.data[i + 3] = 255;
    }
}
