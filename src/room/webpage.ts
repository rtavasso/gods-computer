// The web page in the opening shot: a parody gallery of divine beings,
// "HALO OR NOT?", where the heavenly host is rated like a cheesy profile
// site. Nothing human and nothing explicit: wheels of eyes, wings and light,
// with silly captions. Drawn pixel by pixel; the cursor clicks and scrolls
// on its own little script, a pure function of time, so the same moment
// draws the same frame at any size (the full-screen shot and the 4:3 monitor).
import { C } from './palette.ts';
import { measure, text, textShadow, wrap } from './font.ts';
import {
  checker,
  clear,
  disc,
  ditherRect,
  ditherV,
  frame,
  hash2,
  line,
  px,
  rect,
  ring,
  type Ink,
  type PixBuf,
} from './pixbuf.ts';

type Kind = 'ophan' | 'seraph' | 'cherub' | 'throne' | 'glory' | 'puff';

interface Profile {
  readonly name: string;
  readonly age: string;
  readonly caption: string;
  readonly kind: Kind;
  readonly bg: readonly [Ink, Ink];
}

export const PROFILES: readonly Profile[] = [
  { name: 'OPHANIEL', age: '6000', caption: 'likes: spinning, beholding', kind: 'ophan', bg: [C.violet, C.dusk] },
  { name: 'SERA_6W', age: '5781', caption: '6 wings. 2 to fly, 4 for drama', kind: 'seraph', bg: [C.wine, C.crimson] },
  { name: 'CHERUBIM', age: '9000', caption: 'four faces, all my good side', kind: 'cherub', bg: [C.navy, C.deep] },
  { name: 'THRONE_1', age: '∞', caption: 'wheel within a wheel. into wheels', kind: 'throne', bg: [C.moss, C.leaf] },
  { name: 'GLORIA', age: '7777', caption: 'BE NOT AFRAID :)', kind: 'glory', bg: [C.ochre, C.gold] },
  { name: 'LIL_NIMBUS', age: '300', caption: 'small. fluffy. sees all', kind: 'puff', bg: [C.deep, C.sea] },
];

const CHROME_H = 22;
const URL = 'www.haloornot.heaven/hot';
const TAB = 'HALO OR NOT? - rate the h…';

interface Layout {
  cols: number;
  cardW: number;
  cardH: number;
  gap: number;
  x0: number;
  headerH: number;
  /** y of the first card row, in page space (before scrolling). */
  gridY: number;
  maxScroll: number;
}

export function pageLayout(w: number, h: number): Layout {
  const gap = 6;
  const cols = Math.max(1, Math.min(3, Math.floor((w - 12) / 96)));
  const cardW = Math.min(118, Math.floor((w - 12 - gap * (cols - 1)) / cols));
  const cardH = 118;
  const x0 = Math.floor((w - (cols * cardW + gap * (cols - 1))) / 2);
  const headerH = 44;
  const gridY = CHROME_H + headerH + 12;
  const rows = Math.ceil(PROFILES.length / cols);
  const contentH = gridY + rows * (cardH + gap) + 24;
  return { cols, cardW, cardH, gap, x0, headerH, gridY, maxScroll: Math.max(0, contentH - h) };
}

function cardPos(L: Layout, i: number): { x: number; y: number } {
  return { x: L.x0 + (i % L.cols) * (L.cardW + L.gap), y: L.gridY + Math.floor(i / L.cols) * (L.cardH + L.gap) };
}

/** Where the HALO button of card i sits, in page space. */
function haloButton(L: Layout, i: number): { x: number; y: number } {
  const c = cardPos(L, i);
  return { x: c.x + 6 + 14, y: c.y + L.cardH - 13 };
}

// ------------------------------------------------------------------ the cursor's little script

interface CursorState {
  x: number;
  y: number;
  scroll: number;
  /** Seconds since the last click, or -1. */
  sinceClick: number;
  clicked: number;
  /** Card the last vote went to, or -1. */
  voted: number[];
}

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

function cursorAt(L: Layout, w: number, h: number, t: number): CursorState {
  // waypoints in page space; scroll is applied separately
  const b0 = haloButton(L, 0);
  const b1 = haloButton(L, Math.min(1, PROFILES.length - 1));
  const late = Math.min(PROFILES.length - 1, L.cols >= 3 ? 4 : 4);
  const b4 = haloButton(L, late);
  const scrollTarget = Math.min(L.maxScroll, Math.max(0, cardPos(L, late).y - Math.floor(h * 0.35)));
  const keys: { t: number; x: number; y: number }[] = [
    { t: 0, x: w * 0.55, y: h * 0.5 },
    { t: 1.6, x: b0.x, y: b0.y },
    { t: 2.4, x: b0.x + 30, y: b0.y - 40 },
    { t: 3.4, x: b1.x, y: b1.y },
    { t: 5.0, x: b1.x + 10, y: b1.y - 10 },
    { t: 7.4, x: b4.x + 6, y: b4.y - 30 },
    { t: 8.0, x: b4.x, y: b4.y },
    { t: 10, x: b4.x + 40, y: b4.y - 20 },
  ];
  let x = keys[0]?.x ?? 0;
  let y = keys[0]?.y ?? 0;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const k = keys[i];
    if (!a || !k) continue;
    if (t >= k.t) {
      x = k.x;
      y = k.y;
      continue;
    }
    const u = smooth((t - a.t) / (k.t - a.t));
    x = a.x + (k.x - a.x) * u;
    y = a.y + (k.y - a.y) * u;
    break;
  }
  const scroll = scrollTarget * smooth((t - 5.0) / 2.2);
  const clicks = [1.8, 3.5, 8.1];
  let sinceClick = -1;
  let clicked = 0;
  for (const c of clicks) if (t >= c) {
    sinceClick = t - c;
    clicked++;
  }
  const voted = [0, 1, late].slice(0, clicked);
  // cursor y is in page space; on screen it is y - scroll (it rides the page while scrolling)
  return { x, y: y - (t >= 5.0 ? scroll : 0), scroll, sinceClick, clicked, voted };
}

// ------------------------------------------------------------------ drawing

/**
 * Draw the page at time t. `close` (0..1) moves the cursor up to the tab's
 * close box and clicks it.
 */
export function drawPage(buf: PixBuf, t: number, close = 0): void {
  const { w, h } = buf;
  const L = pageLayout(w, h);
  const cur = cursorAt(L, w, h, t);
  clear(buf, C.plum);
  drawBackdrop(buf, t);
  const off = -Math.round(cur.scroll);
  drawHeader(buf, off, t);
  for (let i = 0; i < PROFILES.length; i++) {
    const p = cardPos(L, i);
    const y = p.y + off;
    if (y > h || y + L.cardH < CHROME_H) continue;
    drawCard(buf, L, i, p.x, y, t, cur);
  }
  drawSidebarAd(buf, L, off, t);
  drawChrome(buf, close);
  // cursor: on its way to the close box when closing
  let cx = cur.x;
  let cy = cur.y;
  if (close > 0) {
    const tx = Math.min(w - 8, 8 + measure(TAB) + 14);
    const ty = 7;
    const u = smooth(close / 0.85);
    cx = cx + (tx - cx) * u;
    cy = cy + (ty - cy) * u;
  }
  const pressed = (cur.sinceClick >= 0 && cur.sinceClick < 0.12) || close > 0.88;
  drawCursor(buf, Math.round(cx), Math.round(cy), pressed);
}

function drawBackdrop(buf: PixBuf, t: number): void {
  // a 90s tiled background: little halos and sparkles on dithered purple
  ditherV(buf, 0, CHROME_H, buf.w, buf.h - CHROME_H, C.plum, C.violet);
  for (let y = CHROME_H + 4; y < buf.h; y += 18)
    for (let x = ((y / 18) % 2) * 9; x < buf.w; x += 18) {
      if (hash2(x, y, 5) < 0.5) ring(buf, x + 4, y + 2, 3, 1.2, C.dusk);
      else if (Math.floor(t * 2 + hash2(x, y, 9) * 4) % 4 === 0) px(buf, x + 4, y + 2, C.lilac);
    }
}

function drawHeader(buf: PixBuf, off: number, t: number): void {
  const w = buf.w;
  const y = CHROME_H + 4 + off;
  const title = 'HALO OR NOT?';
  const scale = measure(title) * 2 + 8 <= w ? 2 : 1;
  const tw = measure(title) * scale;
  const tx = Math.floor((w - tw) / 2);
  // a gold banner with a dark edge
  rect(buf, 0, y, w, 30, C.black);
  ditherV(buf, 0, y + 1, w, 28, C.crimson, C.wine);
  textShadow(buf, tx, y + 4, title, C.yellow, C.black, scale);
  // little halos either side of the title, bobbing
  const bob = Math.round(Math.sin(t * 3) * 1);
  for (const sx of [tx - 14, tx + tw + 5]) {
    if (sx < 2 || sx > w - 10) continue;
    ring(buf, sx + 4, y + 9 + bob, 4, 1.6, C.yellow);
  }
  const sub = 'rate the heavenly host';
  text(buf, Math.floor((w - measure(sub)) / 2), y + 4 + 7 * scale + 3, sub, C.pink);
  // marquee strip
  const my = y + 32;
  rect(buf, 0, my, w, 11, C.black);
  const msg = '* 7 SERAPHIM ARE ONLINE IN YOUR HEAVEN *   * NEW: 1000-EYED SINGLES *   ';
  const mw = measure(msg) + 4;
  const sx = -Math.floor((t * 24) % mw);
  for (let k = 0; k < 4; k++) text(buf, sx + k * mw, my + 2, msg, C.lime);
}

function drawSidebarAd(buf: PixBuf, L: Layout, off: number, t: number): void {
  // a blinking banner under the grid
  const rows = Math.ceil(PROFILES.length / L.cols);
  const y = L.gridY + rows * (L.cardH + L.gap) + off;
  if (y > buf.h || y + 16 < CHROME_H) return;
  const msg = Math.floor(t * 2) % 2 === 0 ? 'CLICK HERE TO ASCEND' : 'CLICK HERE TO ASCEND !!';
  const w = measure(msg) + 10;
  const x = Math.floor((buf.w - w) / 2);
  rect(buf, x, y, w, 14, C.yellow);
  frame(buf, x, y, w, 14, C.ochre);
  text(buf, x + 5, y + 3, msg, C.crimson);
}

function drawCard(buf: PixBuf, L: Layout, i: number, x: number, y: number, t: number, cur: CursorState): void {
  const p = PROFILES[i];
  if (!p) return;
  const w = L.cardW;
  const h = L.cardH;
  const hover = cur.x >= x && cur.x < x + w && cur.y >= y && cur.y < y + h;
  rect(buf, x + 2, y + 2, w, h, C.black); // drop shadow
  rect(buf, x, y, w, h, hover ? C.mist : C.white);
  frame(buf, x, y, w, h, hover ? C.yellow : C.haze);
  // portrait
  const ph = 56;
  ditherV(buf, x + 4, y + 4, w - 8, ph, p.bg[0], p.bg[1]);
  frame(buf, x + 4, y + 4, w - 8, ph, C.black);
  drawBeing(buf, p.kind, x + Math.floor(w / 2), y + 4 + Math.floor(ph / 2), t + i * 0.7);
  // "online" dot
  if (i % 2 === 0) {
    disc(buf, x + w - 10, y + 10, 2.5, C.lime);
    px(buf, x + w - 11, y + 9, C.white);
  }
  // name, age
  const ny = y + ph + 8;
  const nx = text(buf, x + 5, ny, p.name, C.crimson);
  text(buf, nx + 3, ny, p.age, C.lilac);
  // caption, two lines at most
  const lines = wrap(p.caption, w - 10).slice(0, 2);
  lines.forEach((ln, k) => text(buf, x + 5, ny + 11 + k * 10, ln, C.violet));
  // vote buttons
  const by = y + h - 18;
  const voted = cur.voted.includes(i);
  const flash = voted && cur.sinceClick >= 0 && cur.sinceClick < 0.6 && cur.voted[cur.voted.length - 1] === i;
  button(buf, x + 6, by, 34, 12, voted ? 'HALO!' : 'HALO', voted ? C.yellow : C.gold, voted ? C.crimson : C.black);
  button(buf, x + 44, by, 26, 12, 'NOT', C.haze, C.black);
  // the halo rating, seven little rings
  const stars = 4 + ((i * 3) % 3) + (voted ? 1 : 0);
  for (let k = 0; k < 7; k++) {
    const rx = x + 75 + k * 6;
    if (rx + 4 > x + w - 2) break;
    ring(buf, rx + 2, by + 6, 2.5, 2.5, k < stars ? C.gold : C.mist);
  }
  if (flash) {
    const rise = Math.floor(cur.sinceClick * 30);
    textShadow(buf, x + 20, by - 8 - rise, '+1 HALO', C.yellow, C.black);
  }
}

function button(buf: PixBuf, x: number, y: number, w: number, h: number, label: string, fill: Ink, ink: Ink): void {
  rect(buf, x, y, w, h, fill);
  frame(buf, x, y, w, h, C.black);
  rect(buf, x + 1, y + 1, w - 2, 1, C.light);
  text(buf, x + Math.floor((w - measure(label)) / 2), y + 3, label, ink);
}

function drawChrome(buf: PixBuf, close: number): void {
  const w = buf.w;
  // title bar with one tab
  rect(buf, 0, 0, w, CHROME_H, C.dusk);
  rect(buf, 0, 0, w, 11, C.violet);
  const tabW = Math.min(w - 30, measure(TAB) + 24);
  const closed = close >= 0.95;
  if (!closed) {
    rect(buf, 3, 1, tabW, 10, C.lilac);
    rect(buf, 4, 1, tabW - 2, 1, C.haze);
    text(buf, 8, 2, TAB, C.white, 1);
    // close box
    const cx = 8 + measure(TAB) + 6;
    const hot = close > 0.6;
    rect(buf, cx - 2, 2, 9, 8, hot ? C.red : C.lilac);
    text(buf, cx, 2, '×', C.white);
  }
  // window buttons
  for (let k = 0; k < 3; k++) rect(buf, w - 9 - k * 8, 3, 6, 5, k === 0 ? C.red : C.haze);
  // address bar
  rect(buf, 0, 11, w, 11, C.dusk);
  text(buf, 3, 13, '<', C.mist);
  text(buf, 9, 13, '>', C.mist);
  rect(buf, 16, 12, w - 20, 9, closed ? C.mist : C.white);
  if (!closed) {
    text(buf, 19, 13, URL, C.violet);
    disc(buf, w - 10, 16, 2.5, C.lime);
  }
  rect(buf, 0, CHROME_H - 1, w, 1, C.black);
}

const ARROW = [
  'X...........',
  'XX..........',
  'XOX.........',
  'XOOX........',
  'XOOOX.......',
  'XOOOOX......',
  'XOOOOOX.....',
  'XOOOOOOX....',
  'XOOOOOOOX...',
  'XOOOOOXXXX..',
  'XOOXOOX.....',
  'XOX.XOOX....',
  'XX..XOOX....',
  'X....XOOX...',
  '.....XXXX...',
];

function drawCursor(buf: PixBuf, x: number, y: number, pressed: boolean): void {
  ARROW.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === 'X') px(buf, x + c, y + r, C.black);
      else if (ch === 'O') px(buf, x + c, y + r, pressed ? C.yellow : C.white);
    }
  });
}

// ------------------------------------------------------------------ the beings (original pixel sketches)

function eye(buf: PixBuf, x: number, y: number, r: number, look: number): void {
  disc(buf, x, y, r * 1.5, C.light, r);
  disc(buf, x + Math.cos(look) * r * 0.4, y, r * 0.65, C.sea);
  px(buf, x + Math.cos(look) * r * 0.4, y, C.black);
}

function drawBeing(buf: PixBuf, kind: Kind, cx: number, cy: number, t: number): void {
  switch (kind) {
    case 'ophan': {
      // a wheel of eyes, turning
      ring(buf, cx, cy, 20, 20, C.gold, 3);
      ring(buf, cx, cy, 13, 13, C.ochre, 2);
      for (let k = 0; k < 8; k++) {
        const a = t * 0.8 + (k * Math.PI * 2) / 8;
        eye(buf, cx + Math.cos(a) * 18.5, cy + Math.sin(a) * 18.5, 2.2, a);
      }
      eye(buf, cx, cy, 4, t);
      break;
    }
    case 'seraph': {
      // six wings around a blaze
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k - 2.5) * 0.62 + (k < 3 ? -0.2 : 0.2);
        const flap = Math.sin(t * 4 + k) * 0.08;
        for (let f = 0; f < 5; f++) {
          const aa = a + flap + (f - 2) * 0.09;
          const len = 18 + f * 2;
          line(buf, cx, cy, cx + Math.cos(aa) * len, cy + Math.sin(aa) * len, f % 2 ? C.cream : C.white);
        }
      }
      disc(buf, cx, cy, 6, C.yellow);
      disc(buf, cx, cy, 3, C.light);
      break;
    }
    case 'cherub': {
      // a block with an eye on every face, turning, wings beneath
      for (const s of [-1, 1]) {
        for (let f = 0; f < 5; f++) line(buf, cx, cy + 6, cx + s * (16 + f * 2), cy + 14 - f * 4, f % 2 ? C.ice : C.white);
      }
      const turn = Math.floor(t * 1.5) % 4;
      const faces = [C.gold, C.tan, C.yellow, C.cream];
      rect(buf, cx - 10, cy - 12, 20, 20, C.bark);
      rect(buf, cx - 9, cy - 11, 12, 18, faces[turn] ?? C.gold);
      rect(buf, cx + 3, cy - 11, 6, 18, faces[(turn + 1) % 4] ?? C.tan);
      eye(buf, cx - 3, cy - 2, 3, t);
      eye(buf, cx + 6, cy - 2, 1.6, t);
      break;
    }
    case 'throne': {
      // a wheel within a wheel, at right angles, both turning
      const a = t * 1.2;
      ring(buf, cx, cy, 20, Math.max(2, Math.abs(Math.cos(a)) * 20), C.lime, 2);
      ring(buf, cx, cy, Math.max(2, Math.abs(Math.sin(a)) * 18), 18, C.light, 2);
      for (let k = 0; k < 6; k++) {
        const b = a + (k * Math.PI) / 3;
        eye(buf, cx + Math.cos(b) * 20, cy + Math.sin(b) * Math.abs(Math.cos(a)) * 20, 1.8, b);
      }
      break;
    }
    case 'glory': {
      // a burst of hard rays round one calm eye
      for (let k = 0; k < 16; k++) {
        const a = (k * Math.PI * 2) / 16 + t * 0.3;
        const len = k % 2 ? 16 : 26;
        line(buf, cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len * 0.9, k % 2 ? C.yellow : C.light);
      }
      disc(buf, cx, cy, 9, C.light);
      eye(buf, cx, cy, 4, 0);
      break;
    }
    case 'puff': {
      // a small cloud with two wings and too many eyes
      for (const s of [-1, 1]) for (let f = 0; f < 4; f++) line(buf, cx + s * 10, cy, cx + s * (22 + f), cy - 10 + f * 4, C.white);
      disc(buf, cx - 7, cy + 2, 9, C.white);
      disc(buf, cx + 7, cy + 2, 9, C.white);
      disc(buf, cx, cy - 4, 10, C.white);
      ditherRect(buf, cx - 14, cy + 6, 28, 5, C.white, C.mist, 0.5);
      for (let k = 0; k < 5; k++) eye(buf, cx - 8 + k * 4, cy - 1 + (k % 2) * 4, 1.6, t + k);
      break;
    }
  }
}

/** Shapes for a closed browser: just the empty window, used for a frame or two. */
export function drawClosedBrowser(buf: PixBuf): void {
  checker(buf, 0, 0, buf.w, buf.h, C.night, C.black);
}
