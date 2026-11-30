// The computer's drawn parts, ported from the approved round 6 art
// (design/computer-looks/art-src/px2_scene.py and px_scene.py on branch
// claude/project-thread-ok0jrp): cartridges and their label art, lamps, the
// maker's mark, 7-segment readouts, odometers, the resume button, floppies,
// the mug, unlock icons and pins, and the sky and desk behind the machine.
import { BODY, HEAD, P, Px, gameColor, hash2, mix, pxCanvas, shade, textWidth } from './kit.ts';

// ------------------------------------------------------------------ label art

/** Label art is drawn once per game and size, then reused. */
const LABELS = new Map<string, HTMLCanvasElement | null>();

function labelCanvas(key: string, w: number, h: number, draw: (a: Px) => void): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const k = `${key}:${w}x${h}`;
  if (LABELS.has(k)) return LABELS.get(k)!;
  const c = document.createElement('canvas');
  const a = pxCanvas(c, w, h);
  if (a) draw(a);
  LABELS.set(k, a ? c : null);
  return a ? c : null;
}

function artHello(a: Px): void {
  const { w, h } = a;
  a.rect(0, 0, w, h, '#f6faf4');
  for (let y = 0; y < h; y += 11) a.rect(0, y, w, 5, '#d6ead1');
  for (let y = 3; y < h; y += 6) {
    a.px(1, y, '#a9bfa5');
    a.px(w - 2, y, '#a9bfa5');
  }
  const rows = Math.max(1, Math.floor((h - 2) / 11));
  for (let i = 0; i < rows; i++) a.text(5, 2 + i * 11, i < rows - 1 ? 'Hello, world!' : 'Hello, wo', '#2d4a2d');
  a.rect(6 + textWidth('Hello, wo'), 2 + (rows - 1) * 11, 4, 7, '#2d4a2d');
}

function artNumberLine(a: Px): void {
  const { w, h } = a;
  a.rect(0, 0, w, h, '#f2efe6');
  const small = h < 40;
  const cy = h - (small ? 5 : 8);
  a.hline(small ? 2 : 3, cy, w - (small ? 4 : 6), '#111111');
  const u = (w - (small ? 10 : 12)) / 6;
  for (let b = 0; b < 7; b++) {
    const x = (small ? 5 : 7) + Math.floor(b * u);
    a.vline(x, cy - (b === 0 ? (small ? 3 : 4) : 2), b === 0 ? (small ? 7 : 9) : 5, b === 0 ? '#e0241b' : '#111111');
  }
  if (small) {
    a.frame(1, cy - 13, 9, 11, '#e0241b');
    a.frame(2, cy - 12, 7, 9, '#e0241b');
    a.text(5 + Math.floor(2 * u) - 2, cy - 12, '3', '#111111');
    a.text(5 + Math.floor(5 * u) - 2, cy - 12, '4', '#111111');
    a.text(2, 2, '37', '#111111');
    a.text(w - 2 - textWidth('★5'), 2, '★5', '#e0241b');
    return;
  }
  a.frame(2, cy - 15, 10, 12, '#e0241b');
  a.frame(3, cy - 14, 8, 10, '#e0241b');
  for (const [b, n] of [
    [1, '1'],
    [2.6, '3'],
    [4.4, '4'],
  ] as const) {
    a.text(7 + Math.floor(b * u) - 2, cy - 13, n, '#111111', HEAD);
  }
  a.text(3, 3, '37', '#111111', HEAD);
  a.text(w - 3 - textWidth('★5'), 3, '★5', '#e0241b');
}

function artMomentum(a: Px): void {
  const { w, h } = a;
  a.rect(0, 0, w, h, '#f4e1ca');
  for (let x = 0; x < w; x++) a.vline(x, Math.floor(h * 0.4 + 4 * Math.sin(x * 0.25) + 2 * Math.sin(x * 0.7)), h, '#e8c2a1');
  for (let x = 0; x < w; x++) a.vline(x, Math.floor(h * 0.58 + 3 * Math.sin(x * 0.33 + 1) + 2 * Math.sin(x * 1.1)), h, '#c98b66');
  a.dither(0, Math.floor(h * 0.35), w, 6, '#e8c2a1', 6);
  const g = '#2c1b16';
  a.rect(0, h - 11, Math.floor(w * 0.36), 11, g);
  a.rect(Math.floor(w * 0.66), h - 15, w, 15, g);
  for (let i = 0; i < 34; i++) {
    const t = i / 33;
    const x = Math.floor(w * 0.3 + t * w * 0.42);
    const y = Math.floor(h - 14 - 24 * 4 * t * (1 - t) * Math.min(1, h / 52));
    if (i % 3 !== 2) {
      a.px(x, y, '#d9541f');
      a.px(x, y + 1, '#d9541f');
    }
  }
  const rx = Math.floor(w * 0.74);
  const ry = h - 15;
  a.sprite(rx - 3, ry - 12, ['..##..', '..##..', '.####.', '#.##.#', '..##..', '..##..', '.#..#.', '.#..#.', '#....#', '#....#', '#.....', '......'], { '#': '#140c0a' });
  a.rect(w - 19, h - 27, 16, 7, '#d9541f');
  a.hline(w - 18, h - 25, 14, '#ff9a62');
  a.vline(w - 11, h - 20, 5, g);
}

function artStrata(a: Px): void {
  const { w, h } = a;
  a.rect(0, 0, w, h, '#2a3550');
  a.rect(0, 0, w, 7, '#3a3f63');
  a.rect(0, 7, w, 5, '#8a5a5a');
  for (let i = 0; i < 12; i++) a.px((i * 29 + 3) % w, (i * 5) % 6, '#c9d2ff');
  const T = h < 40 ? 3 : 4;
  const cols = Math.floor(w / T) + 1;
  const rows = Math.floor(h / T) + 1;
  const caveC = (cols - 1) / 2;
  for (let c = 0; c < cols; c++) {
    const top = 3 + (hash2(c, 1) > 0.7 ? 1 : 0);
    for (let r = top; r < rows; r++) {
      const d = r - top;
      const cave = r >= 5 && r <= 8 && Math.abs(c - caveC) <= 4.5;
      let col: string;
      if (d === 0) col = '#5c9e3a';
      else if (d < 2) col = hash2(c, r) > 0.2 ? '#7a5332' : '#6a4729';
      else col = hash2(c, r) > 0.3 ? '#5a5a60' : '#4b4b52';
      if (cave) {
        const dd = Math.hypot(c - caveC, (r - 6.5) * 1.6);
        col = ['#6a5430', '#54421f', '#3d3019', '#2a2216', '#1b1813'][Math.min(4, Math.floor(dd / 1.3))]!;
      } else if (d >= 2 && hash2(c * 3, r * 7) > 0.9) col = '#d8b48a';
      if (!cave && r > 9 && hash2(c * 5, r * 11) > 0.93) col = '#6ee0e8';
      a.rect(c * T, r * T, T, T, col);
      if (!cave) a.hline(c * T, r * T, T, shade(col, -0.15));
    }
  }
  const tx = Math.round(caveC + 1) * T;
  a.rect(tx + 1, 7 * T - 3, 2, 6, '#8a6a3a');
  a.rect(tx, 7 * T - 6, 4, 3, '#ffcf5a');
  a.px(tx + 1, 7 * T - 7, '#fff3b0');
  const px = Math.round(caveC - 2) * T;
  a.rect(px + 1, 7 * T - 4, 3, 3, '#e8c9a0');
  a.rect(px, 7 * T - 1, 5, 5, '#2f6fb0');
  a.rect(px + 1, 7 * T + 4, 3, 3, '#3a3a50');
}

/** Cooldown: one lane seen from above, two towers and two heroes trading blows. */
function artCooldown(a: Px): void {
  const { w, h } = a;
  a.rect(0, 0, w, h, '#24331f');
  for (let i = 0; i < (w * h) / 9; i++) a.px(Math.floor(hash2(i, 1) * w), Math.floor(hash2(i, 2) * h), hash2(i, 3) > 0.5 ? '#2e4228' : '#1c2918');
  // the lane, corner to corner
  for (let t = 0; t <= 1; t += 1 / (w * 2)) {
    const x = Math.floor(4 + t * (w - 8));
    const y = Math.floor(h - 6 - t * (h - 12));
    a.rect(x - 3, y - 3, 7, 7, '#8a7a5a');
  }
  for (let t = 0; t <= 1; t += 1 / (w * 2)) {
    const x = Math.floor(4 + t * (w - 8));
    const y = Math.floor(h - 6 - t * (h - 12));
    a.rect(x - 2, y - 2, 5, 5, '#b9a679');
  }
  const tower = (x: number, y: number, c: string) => {
    a.rect(x - 3, y - 6, 7, 9, '#1a1410');
    a.rect(x - 2, y - 5, 5, 7, c);
    a.rect(x - 2, y - 5, 5, 2, mix(c, '#ffffff', 0.4));
  };
  tower(10, h - 12, '#5fa0e8');
  tower(w - 11, 12, '#e8605a');
  const hero = (x: number, y: number, c: string) => {
    a.disc(x, y, 3, '#140c0a');
    a.disc(x, y, 2, c);
    a.px(x - 1, y - 1, mix(c, '#ffffff', 0.6));
  };
  const mx = Math.floor(w / 2);
  const my = Math.floor(h / 2);
  hero(mx - 6, my + 4, '#7fc4ff');
  hero(mx + 6, my - 4, '#ff8a7a');
  // a spell in flight between them
  for (let i = 0; i < 5; i++) a.px(mx - 2 + i * 2, my + 2 - i * 2, '#ffe28a');
  // creeps on the lane
  for (const [dx, dy, c] of [
    [-14, 10, '#7fc4ff'],
    [-10, 7, '#7fc4ff'],
    [12, -8, '#ff8a7a'],
    [16, -11, '#ff8a7a'],
  ] as const) {
    a.rect(mx + dx, my + dy, 2, 2, c);
  }
}

/** Tickworld: an isometric island, a tree, a fire and a figure on the tick. */
function artTickworld(a: Px): void {
  const { w, h } = a;
  a.rect(0, 0, w, h, '#2f6fae');
  for (let y = 0; y < h; y += 3) for (let x = (y * 7) % 9; x < w; x += 9) a.hline(x, y, 3, '#3f86c4');
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2) + 3;
  const rw = Math.floor(w * 0.42);
  const rh = Math.floor(rw / 2);
  // cliff then grass, as stacked diamonds
  for (let d = 0; d < 5; d++) a.poly([[cx, cy - rh + d], [cx + rw, cy + d], [cx, cy + rh + d], [cx - rw, cy + d]], d < 4 ? '#7a5a3a' : '#5a3f28');
  a.poly([[cx, cy - rh], [cx + rw, cy], [cx, cy + rh], [cx - rw, cy]], '#5fbf6a');
  a.poly([[cx, cy - rh + 2], [cx + rw - 4, cy], [cx, cy + rh - 2], [cx - rw + 4, cy]], '#6fcf72');
  for (let i = 0; i < 14; i++) a.px(cx - rw / 2 + Math.floor(hash2(i, 7) * rw), cy - rh / 2 + Math.floor(hash2(i, 8) * rh), '#4fa858');
  // sand edge
  a.line(cx - rw, cy, cx, cy + rh, '#e8d49a');
  a.line(cx, cy + rh, cx + rw, cy, '#e8d49a');
  // a tree
  const tx = cx - Math.floor(rw / 2.5);
  const ty = cy - 4;
  a.rect(tx, ty - 2, 2, 6, '#6a4325');
  a.disc(tx + 1, ty - 6, 5, '#2f7a3a');
  a.disc(tx, ty - 7, 3, '#3f9a48');
  // a fire
  const fx = cx + Math.floor(rw / 3);
  a.rect(fx - 2, cy + 1, 5, 2, '#5a3a20');
  a.rect(fx - 1, cy - 3, 3, 4, '#ff8a2a');
  a.px(fx, cy - 4, '#ffe28a');
  // the figure
  a.rect(cx - 1, cy - 8, 3, 3, '#e8c9a0');
  a.rect(cx - 2, cy - 5, 5, 5, '#c0392b');
  a.rect(cx - 1, cy, 1, 3, '#3a3a50');
  a.rect(cx + 1, cy, 1, 3, '#3a3a50');
}

function artGeneric(a: Px, id: string, name: string): void {
  const col = gameColor(id);
  a.rect(0, 0, a.w, a.h, shade(col, 0.55));
  a.dither(0, 0, a.w, a.h, shade(col, 0.4), 6);
  a.ctext(Math.floor(a.w / 2), Math.floor((a.h - 9) / 2), name.slice(0, 1).toUpperCase(), mix(col, '#ffffff', 0.5), HEAD);
}

const ART: Record<string, (a: Px) => void> = {
  'hello-world': artHello,
  'number-line': artNumberLine,
  momentum: artMomentum,
  strata: artStrata,
  cooldown: artCooldown,
  tickworld: artTickworld,
};

// ------------------------------------------------------------------ machine parts

export interface CartridgeOpts {
  w?: number;
  h?: number;
  labelH?: number;
  /** Print the name under the label. */
  name?: boolean;
  /** Pushed into the slot: no grip showing. */
  inserted?: boolean;
  /** Not written yet: a grey blank. */
  blank?: boolean;
}

export function cartridge(p: Px, x: number, y: number, id: string, name: string, o: CartridgeOpts = {}): void {
  const w = o.w ?? 86;
  const h = o.h ?? 96;
  const labelH = o.labelH ?? 52;
  const col = o.blank ? '#9a948a' : gameColor(id);
  const edge = shade(col, 0.72);
  const lo = shade(col, 0.32);
  const hi = shade(col, -0.35);
  p.rrect(x, y, w, h, edge);
  p.rect(x + 1, y + 1, w - 2, h - 2, col);
  p.rect(x + 1, y + 1, 2, h - 2, hi);
  p.rect(x + w - 4, y + 1, 3, h - 2, lo);
  p.hline(x + 1, y + 1, w - 2, hi);
  for (let i = 0; i < 3; i++) p.hline(x + 6, y + 3 + i * 2, w - 12, lo);
  const lx = x + 5;
  const ly = y + 11;
  const lw = w - 10;
  p.rect(lx, ly, lw, labelH, edge);
  if (o.blank) {
    p.rect(lx + 1, ly + 1, lw - 2, labelH - 2, P['paper_lock']);
    p.ctext(lx + Math.floor(lw / 2), ly + Math.floor((labelH - 9) / 2), '?', P['cream_dk'], HEAD);
  } else {
    const art = labelCanvas(id, lw - 2, labelH - 2, (a) => (ART[id] ? ART[id](a) : artGeneric(a, id, name)));
    if (art) p.g.drawImage(art, lx + 1, ly + 1);
  }
  p.hline(lx, ly + labelH, lw, hi);
  if (o.name !== false) {
    const t = name.toUpperCase().replace(/,/g, '');
    p.ctext(x + Math.floor(w / 2), ly + labelH + 4, t, edge);
  }
  if (!o.inserted) {
    p.rect(x + 4, y + h - 9, w - 8, 7, lo);
    for (let i = x + 7; i < x + w - 7; i += 4) p.rect(i, y + h - 8, 2, 5, shade(col, 0.55));
  }
}

/** A round lamp, 7 pixels across. */
export function bigLed(p: Px, x: number, y: number, c: string): void {
  p.disc(x + 3, y + 3, 4, shade(c, 0.6));
  p.disc(x + 3, y + 3, 3, c);
  p.rect(x + 1, y + 1, 2, 2, mix(c, '#ffffff', 0.7));
}

/** A little monitor wearing a halo: the machine's maker's mark (20x24). */
export function haloLogo(p: Px, x: number, y: number): void {
  p.sprite(x + 2, y, ['...##########...', '.##..........##.', '#..............#', '.##..........##.', '...##########...'], { '#': P['gold'] });
  p.rrect(x, y + 7, 20, 14, P['gold']);
  p.rect(x + 2, y + 9, 16, 10, P['ink']);
  p.hline(x + 4, y + 11, 6, P['vfd_on']);
  p.hline(x + 4, y + 13, 9, P['vfd_on']);
  p.hline(x + 4, y + 15, 3, P['vfd_on']);
  p.rect(x + 7, y + 21, 6, 2, P['gold_lo']);
  p.hline(x + 4, y + 23, 12, P['gold_lo']);
}

const SEG: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', '−': 'g', ' ': '' };

/** Width of a 7-segment readout's window for text t. */
export function sevenWidth(t: string, w = 7): number {
  let n = 0;
  for (const c of t) n += c === '.' ? 4 : c === '+' ? 8 : w + 2;
  return n - 2 + 10;
}

/** A chunky 7-segment readout in a dark window (19 high). */
export function seven(p: Px, x: number, y: number, t: string, w = 7, h = 13): number {
  const rw = sevenWidth(t, w);
  p.rect(x, y, rw, h + 6, P['ink']);
  p.rect(x + 1, y + 1, rw - 2, h + 4, P['vfd_bg']);
  let cx = x + 5;
  const cy = y + 3;
  const m = Math.floor((h - 2) / 2);
  for (const ch of t) {
    if (ch === '.') {
      p.rect(cx, cy + h - 2, 2, 2, P['vfd_on']);
      cx += 4;
      continue;
    }
    if (ch === '+') {
      p.rect(cx, cy + m, 6, 2, P['vfd_on']);
      p.rect(cx + 2, cy + m - 2, 2, 6, P['vfd_on']);
      cx += 8;
      continue;
    }
    const segs: Record<string, [number, number, number, number]> = {
      a: [cx + 1, cy, w - 2, 2],
      g: [cx + 1, cy + m, w - 2, 2],
      d: [cx + 1, cy + h - 2, w - 2, 2],
      f: [cx, cy + 1, 2, m],
      b: [cx + w - 2, cy + 1, 2, m],
      e: [cx, cy + m + 1, 2, h - m - 2],
      c: [cx + w - 2, cy + m + 1, 2, h - m - 2],
    };
    const lit = SEG[ch] ?? '';
    for (const [k, r] of Object.entries(segs)) if (!lit.includes(k)) p.rect(...r, P['vfd_off']);
    for (const [k, r] of Object.entries(segs)) if (lit.includes(k)) p.rect(...r, P['vfd_on']);
    cx += w + 2;
  }
  return rw;
}

/** Width of an odometer for these digits. */
export function odometerWidth(digits: string, each = 9): number {
  let n = 3;
  for (const c of digits) n += c === ',' || c === '.' ? 4 : each;
  return n;
}

/** Rolling number wheels in a dark window (17 high). */
export function odometer(p: Px, x: number, y: number, digits: string, each = 9, h = 17): number {
  const W = odometerWidth(digits, each);
  p.rect(x, y, W, h, P['pit_lo']);
  p.rect(x + 1, y + 1, W - 2, h - 2, '#141210');
  let dx = x + 2;
  for (const ch of digits) {
    if (ch === ',' || ch === '.') {
      p.px(dx + 1, y + h - 5, P['cream_md']);
      p.px(dx + 1, y + h - 4, P['cream_md']);
      if (ch === ',') p.px(dx, y + h - 3, P['cream_md']);
      dx += 4;
      continue;
    }
    p.rect(dx, y + 1, each - 1, h - 2, '#26211d');
    p.hline(dx, y + 1, each - 1, '#3b342c');
    p.hline(dx, y + 2, each - 1, '#312b25');
    p.hline(dx, y + h - 3, each - 1, '#151210');
    p.hline(dx, y + h - 2, each - 1, '#0d0b0a');
    p.text(dx + Math.floor((each - 1 - textWidth(ch)) / 2), y + Math.floor((h - 7) / 2), ch, P['cream_hi']);
    dx += each;
  }
  return W;
}

/** The big red button (about 2r+4 across). */
export function resumeButton(p: Px, cx: number, cy: number, r = 14, pressed = false): void {
  const d = pressed ? 2 : 0;
  p.disc(cx, cy + 3, r + 2, P['ink']);
  p.disc(cx, cy + 2, r + 1, P['red_lo']);
  p.disc(cx, cy + d, r + 1, P['ink']);
  p.disc(cx, cy + d, r, P['red']);
  p.disc(cx - 3, cy - 4 + d, Math.floor(r / 2), P['red_hi']);
  p.rect(cx - Math.floor(r / 2) - 1, cy - Math.floor(r / 2) - 3 + d, 3, 2, '#ffd9cc');
}

export const FLOPPY_COLORS = ['#3a5f8f', '#5a5f69', '#7a4a8a', '#3f7a5a', '#8a5a3a'];

export function floppy(p: Px, x: number, y: number, lines: string[], tag: string, tagColor: string, col: string, active: boolean, w = 50, h = 48): void {
  if (active) {
    p.frame(x - 2, y - 2, w + 4, h + 4, P['gold_lo']);
    p.frame(x - 1, y - 1, w + 2, h + 2, P['gold']);
  }
  p.rrect(x, y, w, h, P['ink']);
  p.rect(x + 1, y + 1, w - 2, h - 2, col);
  p.vline(x + 1, y + 1, h - 2, shade(col, -0.3));
  p.rect(x + 12, y + 1, 24, 12, '#c9ccd2');
  p.rect(x + 26, y + 3, 6, 8, '#5d636b');
  p.rect(x + 4, y + 16, w - 8, h - 19, P['paper']);
  p.hline(x + 4, y + 16, w - 8, P['red']);
  const rows = Math.max(1, Math.floor((h - 30) / 9));
  lines.slice(0, rows).forEach((t, i) => p.ctext(x + Math.floor(w / 2), y + 18 + i * 9, t, P['ink']));
  p.ctext(x + Math.floor(w / 2), y + h - 11, tag, tagColor);
}

export function mug(p: Px, x: number, y: number): void {
  p.rect(x, y, 20, 23, P['ink']);
  p.rect(x + 1, y + 1, 18, 21, '#f4f1ea');
  p.rect(x + 14, y + 1, 5, 21, '#d8d2c4');
  p.rect(x + 20, y + 5, 6, 12, P['ink']);
  p.rect(x + 20, y + 8, 3, 6, P['wood']);
  p.hline(x + 1, y + 1, 18, '#5a3a24');
  p.hline(x + 1, y + 2, 18, '#6d4a30');
  p.ring(x + 9, y + 11, 4, P['gold']);
  for (const [dx, dy] of [
    [5, -4],
    [6, -6],
    [5, -8],
    [6, -10],
    [11, -5],
    [12, -7],
    [11, -9],
  ] as const)
    p.px(x + dx, y + dy, '#ffffff');
}

// ------------------------------------------------------------------ unlock icons and pins

const ICONS: Record<string, string[]> = {
  tag: ['................', '.......oooooooo.', '......o#######o.', '.....o########o.', '....o####oo###o.', '...o#####oo###o.', '..o###########o.', '.o###########o..', 'o##o#o#o#o##o...', 'o###########o...', '.o#########o....', '..o#######o.....', '...o#####o......', '....ooooo.......', '................', '................'],
  coin: ['................', '.....oooooo.....', '...oo######oo...', '..o##########o..', '..o###o##o###o..', '.o####o##o####o.', '.o##oooooooo##o.', '.o####o##o####o.', '.o##oooooooo##o.', '.o####o##o####o.', '..o###o##o###o..', '..o##########o..', '...oo######oo...', '.....oooooo.....', '................', '................'],
  clock: ['................', '.....oooooo.....', '...oo######oo...', '..o#####o####o..', '..o#####o####o..', '.o######o#####o.', '.o######o#####o.', '.o######oooo##o.', '.o############o.', '.o############o.', '..o##########o..', '..o##########o..', '...oo######oo...', '.....oooooo.....', '................', '................'],
  sign: ['................', '..oooooooooooo..', '..o##########o..', '..o#o##o#o#o#o..', '..o#oo#o#o#o#o..', '..o#o##o#o#o#o..', '..o##########o..', '..oooooooooooo..', '.......oo.......', '.......oo.......', '.......oo.......', '.......oo.......', '.......oo.......', '.....oooooo.....', '................', '................'],
  sword: ['..............oo', '.............o#o', '............o#o.', '...........o#o..', '..........o#o...', '.........o#o....', '..o.....o#o.....', '...o...o#o......', '....o.o#o.......', '.....o#o........', '....o.oo........', '...o...o........', '..ooo...........', '.ooo............', '.oo.............', '................'],
  chip: ['................', '..o.o.o.o.o.o...', '..o.o.o.o.o.o...', 'oooooooooooooo..', '.o##########o...', 'oo#cccccccc#oo..', '.o#c######c#o...', 'oo#c#cccc#c#oo..', '.o#c######c#o...', 'oo#cccccccc#oo..', '.o##########o...', 'oooooooooooooo..', '..o.o.o.o.o.o...', '..o.o.o.o.o.o...', '................', '................'],
  disk: ['................', '.oooooooooooo...', '.o#ooooooo##oo..', '.o#occcco###o...', '.o#occcco###o...', '.o#ooooooo##o...', '.o##########o...', '.o#oooooooo#o...', '.o#occcccco#o...', '.o#occcccco#o...', '.o#occcccco#o...', '.oooooooooooo...', '................', '................', '................', '................'],
  quill: ['.............oo.', '...........oo#o.', '.........oo##o..', '.......oo###o...', '......o####o....', '.....o###oo.....', '....o##oo.......', '...o#oo.........', '..oo............', '.oo.............', 'oo..............', 'o...............', '................', '................', '................', '................'],
  loop: ['................', '....oooooo......', '..oo######oo....', '.o##oooooo##o...', 'o##o......o##o..', 'o#o........o#o..', 'o#o.......ooooo.', 'o#o........o#o..', '.o##o.......o...', '..oo##o.........', '....oo..........', '................', '................', '................', '................', '................'],
  mirror: ['................', '.....oooooo.....', '....o######o....', '...o#cc#####o...', '...o#c######o...', '...o########o...', '...o########o...', '...o########o...', '...o########o...', '....o######o....', '.....oooooo.....', '.......oo.......', '.......oo.......', '.....oooooo.....', '....oooooooo....', '................'],
  gear: ['................', '.......oo.......', '...oo.o##o.oo...', '...o#oo##oo#o...', '....o######o....', '..oo##oooo##oo..', '.o###o....o###o.', '.o##o......o##o.', '.o##o......o##o.', '.o###o....o###o.', '..oo##oooo##oo..', '....o######o....', '...o#oo##oo#o...', '...oo.o##o.oo...', '.......oo.......', '................'],
  cable: ['................', '..........oo....', '.........o##o...', '........o##o....', '.......o##o.....', '......occo......', '.....occco......', '....o###o.......', '...o###o........', '..o###o.........', '..o##o..........', '..ooo...........', '.o..............', 'o...............', '................', '................'],
  sheet: ['................', '..oooooooooooo..', '..o##########o..', '..o#c#c#c#c##o..', '..o##########o..', '..o#cccccccc#o..', '..o##########o..', '..o#ccccc####o..', '..o##########o..', '..o#cccccccc#o..', '..o##########o..', '..o#ccc######o..', '..o##########o..', '..oooooooooooo..', '................', '................'],
  lock: ['................', '.....oooooo.....', '....o######o....', '...o##oooo##o...', '...o#o....o#o...', '...o#o....o#o...', '.oooooooooooooo.', '.o############o.', '.o#####oo#####o.', '.o#####oo#####o.', '.o######o#####o.', '.o############o.', '.oooooooooooooo.', '................', '................', '................'],
};

export type IconName = keyof typeof ICONS;

export function icon(p: Px, x: number, y: number, name: IconName, col: string): void {
  p.sprite(x, y, ICONS[name] ?? ICONS['chip']!, { o: P['ink'], '#': col, c: shade(col, 0.4) });
}

export function pin(p: Px, x: number, y: number, col: string): void {
  p.disc(x, y, 2, shade(col, 0.45));
  p.rect(x - 1, y - 1, 2, 2, col);
  p.px(x - 1, y - 1, mix(col, '#ffffff', 0.6));
}

// ------------------------------------------------------------------ sky, clouds, desk, cork

export function cloud(p: Px, x: number, y: number, w: number, seed = 0): void {
  const n = Math.max(3, Math.floor(w / 10));
  const bumps: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const bx = x + Math.floor(((i + 0.5) * w) / n);
    const r = 5 + ((i * 7 + seed * 3) % 5) + (i > 0 && i < n - 1 ? 3 : 0);
    bumps.push([bx, y - Math.floor(r / 2), r]);
  }
  for (const [bx, by, r] of bumps) p.disc(bx, by + 2, r, P['cloud_lo']);
  for (const [bx, by, r] of bumps) p.disc(bx, by + 1, r, P['cloud_md']);
  for (const [bx, by, r] of bumps) p.disc(bx, by, r - 1, P['cloud']);
  p.rect(x, y, w, 4, P['cloud_md']);
  p.rect(x, y + 4, w, 2, P['cloud_lo']);
}

/** Sky above the clouds, a sea of cloud low down, and the desk at `deskTop` (if any). */
export function scenery(p: Px, deskTop: number | null): void {
  const skyH = deskTop ?? p.h;
  p.vgrad(0, 0, p.w, skyH, P['sky']);
  for (let i = 0; i < Math.floor(p.w / 10); i++) p.px((i * 97 + 13) % p.w, (i * 53 + 7) % Math.max(1, Math.floor(skyH * 0.35)), i % 3 ? '#c9d2ff' : '#ffffff');
  cloud(p, Math.floor(p.w * 0.42), Math.floor(skyH * 0.15), 90, 3);
  cloud(p, Math.floor(p.w * 0.08), Math.floor(skyH * 0.45), 60, 5);
  if (deskTop === null) return;
  cloud(p, -14, deskTop + 6, Math.floor(p.w * 0.3), 2);
  cloud(p, Math.floor(p.w * 0.62), deskTop + 4, Math.floor(p.w * 0.38), 1);
  const front = Math.min(p.h - 2, deskTop + 44);
  p.rect(0, deskTop, p.w, front - deskTop, P['wood']);
  for (let y = deskTop; y < front; y++) if ((y - deskTop) % 6 === 0) p.hline(0, y, p.w, P['wood_lo']);
  for (let i = 0; i < Math.floor(p.w / 18); i++) p.hline((i * 61 + 5) % p.w, deskTop + 2 + ((i * 7) % Math.max(1, front - deskTop - 3)), 6 + (i % 9), P['wood_hi']);
  p.hline(0, deskTop, p.w, P['wood_hi']);
  p.rect(0, front, p.w, p.h - front, P['wood_lo']);
  p.hline(0, front, p.w, P['wood_dk']);
  p.hline(0, front + 1, p.w, P['wood_hi']);
}

/** A tile of cork, to repeat behind the unlock cards. */
export function cork(p: Px): void {
  p.rect(0, 0, p.w, p.h, P['cork']);
  for (let i = 0; i < (p.w * p.h) / 8; i++) {
    const x = Math.floor(hash2(i, 11) * p.w);
    const y = Math.floor(hash2(i, 13) * p.h);
    p.px(x, y, i % 3 ? P['cork_lo'] : P['cork_hi']);
  }
}

/** A tile of wood grain, for the desk strip under the saved builds. */
export function woodStrip(p: Px): void {
  p.rect(0, 0, p.w, p.h, '#5b3a26');
  for (let i = 0; i < p.w / 6; i++) p.hline(Math.floor(hash2(i, 3) * p.w), Math.floor(hash2(i, 5) * p.h), 4 + (i % 6), '#6a4430');
}

export { BODY, HEAD };
