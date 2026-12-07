// Stand-in drawings for the dev page and tests of the layout: sketchy
// colored-pencil birds in each species' UI colours, drawn in code, until the
// game's real camera drawings exist. Same inputs, same picture.

import { SPECIES } from '../species.ts';
import { hashString, rng } from './content.ts';
import type { ImageSource } from './model.ts';

type C2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface Look {
  body: string;
  belly: string;
  head: string;
  wing: string;
  beak: string;
  cap?: string;
  cheek?: string;
  bib?: string;
  crest?: boolean;
  mask?: string;
  streak?: string;
  bar?: string;
  /** Beak length factor. */
  bill?: number;
  /** Body length factor. */
  len?: number;
  // Field marks added by Avian for the habitats' birds (step 6).
  /** A dark moustache stripe from the bill down the throat's side (song sparrow, downy woodpecker). */
  malar?: string;
  /** A pale stripe over the eye. */
  brow?: string;
  /** A dark line through the eye, back from it. */
  eyeLine?: string;
  /** A patch on the back of the head (the downy's red spot; the Canada jay's dark hood), and its size factor. */
  nape?: string;
  napeSize?: number;
  /** A shoulder patch on the folded wing and the band along its lower edge (red-winged blackbird). */
  epaulet?: string;
  epauletEdge?: string;
  /** Rows of pale spots on the folded wing (downy woodpecker). */
  wingSpots?: string;
  /** A pale stripe down the middle of the back (downy woodpecker). */
  backStripe?: string;
  /** A dark band from the bill through the eye to the ear, and the pale edge above it (common yellowthroat). */
  faceMask?: string;
  maskEdge?: string;
  /** A dark spot where the breast streaks meet (song sparrow). */
  breastSpot?: string;
  /** How many breast streaks (default 7). */
  streakN?: number;
  /** Short dark streaks on the folded wing and back. */
  wingStreak?: string;
  /** Pale lower belly under a coloured breast. */
  vent?: string;
  /** Tail length factor. */
  tailLen?: number;
}

const LOOKS: Record<string, Look> = {
  'house-sparrow': { body: '#8a6a4a', belly: '#cfc3ad', head: '#8d8a84', wing: '#6e4c30', beak: '#2b2722', cap: '#8a8780', cheek: '#e2ddd2', bib: '#2a2622', bar: '#efe9dc' },
  junco: { body: '#5d6066', belly: '#eeeae2', head: '#55585e', wing: '#4b4e54', beak: '#e7b8b2' },
  'house-finch': { body: '#8e7660', belly: '#dccdb8', head: '#bf3f38', wing: '#6f5a46', beak: '#9e8f80', bib: '#c9473e', streak: '#7a6550' },
  chickadee: { body: '#8f918d', belly: '#efe8d8', head: '#232220', wing: '#6e706c', beak: '#2a2826', cap: '#232220', cheek: '#f6f2e8', bib: '#232220', bar: '#e8e6e0' },
  titmouse: { body: '#8d929a', belly: '#ece7dd', head: '#8d929a', wing: '#7b8088', beak: '#2e2c2a', crest: true, cheek: '#e9e5dc', mask: undefined },
  nuthatch: { body: '#5f7894', belly: '#f2efe8', head: '#f2efe8', wing: '#4e6680', beak: '#3b3834', cap: '#25262a', bill: 1.6 },
  goldfinch: { body: '#e8c21e', belly: '#f0d64a', head: '#e8c21e', wing: '#22201c', beak: '#e7a35a', cap: '#22201c', bar: '#f3efe2', len: 0.9 },
  cardinal: { body: '#c4261e', belly: '#d23a2e', head: '#c4261e', wing: '#a81f19', beak: '#e0703a', crest: true, mask: '#231816', len: 1.15 },
  bluebird: { body: '#3f6fb8', belly: '#c4733c', head: '#3f6fb8', wing: '#3460a6', beak: '#2b2a28', cheek: undefined, len: 1.05 },
  'yellow-warbler': { body: '#d9bd2a', belly: '#f0cf2a', head: '#efd23c', wing: '#a8962a', beak: '#3a3328', streak: '#b8582c', len: 0.9 },
  'painted-bunting': { body: '#5f9a3c', belly: '#d8342c', head: '#3a5fc8', wing: '#4f8a34', beak: '#6a6660', bib: '#d8342c' },
  'great-tit': { body: '#6f8a5a', belly: '#d9c23a', head: '#1f1e1c', wing: '#5e7a8c', beak: '#22211f', cap: '#1f1e1c', cheek: '#f4f1e8', streak: '#1f1e1c', bar: '#ecebe2' },
  // The habitats' birds (step 6). Field marks from field-guide plates and photos: the song sparrow's heavy
  // streaks meeting in a central spot, rusty crown, grey brow and dark malar; the male indigo bunting all
  // indigo with a silver conical bill; the red-winged blackbird's red epaulet edged in yellow; the
  // yellowthroat's black mask with its pale upper edge over a yellow throat; the downy's white back
  // stripe, spotted black wings, black-and-white face and red nape spot; the Canada jay's white face,
  // dark grey hood at the back of the head, short black bill and long tail.
  'song-sparrow': { body: '#8a6446', belly: '#ece5d6', head: '#8c7058', cap: '#7c4c2e', wing: '#7b5538', beak: '#8c7966', streak: '#5a3822', streakN: 15, breastSpot: '#4c2f1c', brow: '#b8b3a7', eyeLine: '#6c4a30', malar: '#553520', wingStreak: '#3b281a', tailLen: 1.15 },
  'indigo-bunting': { body: '#2b4aa9', belly: '#3a5cbd', head: '#22409e', wing: '#1f2f68', beak: '#aab2bb', bill: 0.85, wingStreak: '#3d66cf', len: 0.92 },
  'red-winged-blackbird': { body: '#1b1b1d', belly: '#202023', head: '#18181a', wing: '#131315', beak: '#1d1d1f', epaulet: '#d92b1c', epauletEdge: '#ebc74c', bill: 1.3, len: 1.15, tailLen: 1.1 },
  'common-yellowthroat': { body: '#7d7b3e', belly: '#f1d43c', head: '#7a7840', wing: '#6a6935', beak: '#2b2a26', bib: '#f4d834', faceMask: '#161512', maskEdge: '#dcdacb', vent: '#efe8cf', len: 0.88 },
  'downy-woodpecker': { body: '#1d1c1b', belly: '#f2efe7', head: '#f2efe7', cap: '#1d1c1b', wing: '#1d1c1b', beak: '#3b3734', eyeLine: '#1d1c1b', malar: '#1d1c1b', nape: '#cc2629', napeSize: 0.45, wingSpots: '#f5f3ed', backStripe: '#f5f3ed', bill: 1.15 },
  'canada-jay': { body: '#7e8286', belly: '#d8d6d0', head: '#edece7', wing: '#707478', beak: '#1b1b1c', nape: '#3b3e42', napeSize: 1.15, bill: 0.8, len: 1.25, tailLen: 1.35 },
};

/** The drawing's look for a species (null for one it doesn't know). */
export function lookOf(speciesId: string): Look | null {
  return LOOKS[speciesId] ?? null;
}

/** Ids of every species these drawings know (the yard's twelve and the habitats' six). */
export const LOOK_IDS: readonly string[] = Object.keys(LOOKS);

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Hatch inside the current clip with parallel pencil strokes. */
export function hatch(c: C2, r: () => number, x: number, y: number, w: number, h: number, color: string, angle: number, gap: number, alpha: number, width = 1.4): void {
  c.save();
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.globalAlpha = alpha;
  c.lineWidth = width;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const R = Math.hypot(w, h) / 2 + 4;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  c.beginPath();
  for (let d = -R; d < R; d += gap * (0.7 + r() * 0.6)) {
    const jx = (r() - 0.5) * 2;
    const ax = cx + ca * -R - sa * d + jx;
    const ay = cy + sa * -R + ca * d;
    const bx = cx + ca * R - sa * d;
    const by = cy + sa * R + ca * d + jx;
    c.moveTo(ax, ay);
    c.lineTo(bx, by);
  }
  c.stroke();
  c.restore();
}

/** Fill a path the way a coloured pencil would: a base wash and two hatch layers, then a graphite edge. */
export function pencilShape(c: C2, r: () => number, path: () => void, color: string, opts: { edge?: number; angle?: number; base?: number } = {}): void {
  c.save();
  c.beginPath();
  path();
  c.globalAlpha = opts.base ?? 0.55;
  c.fillStyle = color;
  c.fill();
  c.globalAlpha = 1;
  c.clip();
  const a = opts.angle ?? -0.6;
  hatch(c, r, 0, 0, c.canvas.width, c.canvas.height, color, a, 3.2, 0.55, 1.6);
  hatch(c, r, 0, 0, c.canvas.width, c.canvas.height, color, a + 0.9, 4.4, 0.35, 1.2);
  c.restore();
  if ((opts.edge ?? 1) > 0) {
    c.save();
    c.beginPath();
    path();
    c.strokeStyle = 'rgba(48, 42, 34, 0.75)';
    c.lineWidth = 2 * (opts.edge ?? 1);
    c.lineJoin = 'round';
    c.stroke();
    c.restore();
  }
}

export function paper(c: C2, r: () => number, w: number, h: number, warm: number): void {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, warm > 0.5 ? '#f3ead6' : '#eef0e6');
  g.addColorStop(1, warm > 0.5 ? '#e9dcc2' : '#e1e6d8');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // Tooth.
  c.save();
  c.globalAlpha = 0.07;
  c.fillStyle = '#6b5a3a';
  for (let i = 0; i < (w * h) / 260; i++) c.fillRect(r() * w, r() * h, 1.2, 1.2);
  c.restore();
}

export function foliage(c: C2, r: () => number, w: number, h: number, density: number): void {
  const greens = ['#7d9a5a', '#a6b98a', '#5f7d48', '#c2c98f', '#8ea86c'];
  for (let i = 0; i < 9 * density; i++) {
    const x = r() * w;
    const y = r() * h * 0.85;
    const rad = 40 + r() * 90;
    c.save();
    c.beginPath();
    c.ellipse(x, y, rad, rad * (0.6 + r() * 0.5), r() * 3, 0, Math.PI * 2);
    c.clip();
    hatch(c, r, x - rad, y - rad, rad * 2, rad * 2, greens[i % greens.length] as string, -0.9 + r() * 0.4, 5, 0.22 + r() * 0.12, 1.5);
    c.restore();
  }
  // A few loose leaves.
  for (let i = 0; i < 14 * density; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 10 + r() * 16;
    const a = r() * Math.PI * 2;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    c.globalAlpha = 0.35 + r() * 0.3;
    c.fillStyle = greens[(i + 2) % greens.length] as string;
    c.beginPath();
    c.moveTo(0, -s);
    c.quadraticCurveTo(s * 0.6, 0, 0, s);
    c.quadraticCurveTo(-s * 0.6, 0, 0, -s);
    c.fill();
    c.restore();
  }
}

function branch(c: C2, r: () => number, w: number, h: number, y: number, tilt: number): void {
  c.save();
  c.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    c.strokeStyle = k === 0 ? 'rgba(92, 66, 42, 0.85)' : 'rgba(130, 98, 62, 0.5)';
    c.lineWidth = k === 0 ? 14 : 4;
    c.beginPath();
    c.moveTo(-20, y + tilt * 40 + k * 3);
    c.bezierCurveTo(w * 0.3, y + tilt * 10 + (r() - 0.5) * 8, w * 0.6, y - tilt * 10, w + 20, y - tilt * 40 + k * 2);
    c.stroke();
  }
  c.restore();
}

function palm(c: C2, r: () => number, w: number, h: number, y: number): void {
  const path = (): void => {
    c.moveTo(w * 0.05, h + 10);
    c.bezierCurveTo(w * 0.1, y + 30, w * 0.3, y - 10, w * 0.55, y - 4);
    c.bezierCurveTo(w * 0.75, y, w * 0.95, y + 10, w * 1.05, y + 24);
    c.lineTo(w * 1.05, h + 10);
    c.closePath();
  };
  pencilShape(c, r, path, '#e9b896', { angle: -0.3, base: 0.7 });
  // Finger creases and seed.
  c.save();
  c.strokeStyle = 'rgba(150, 95, 70, 0.4)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(w * 0.3, y + 40);
  c.quadraticCurveTo(w * 0.5, y + 30, w * 0.75, y + 46);
  c.stroke();
  for (let i = 0; i < 26; i++) {
    c.fillStyle = i % 3 === 0 ? '#b5653a' : '#e8d7a8';
    c.beginPath();
    c.arc(w * 0.28 + r() * w * 0.46, y + 6 + r() * 26, 3.4, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

/** Draw a bird centred at (x, y) facing right, `s` px per unit (body about 3 units long). */
function bird(c: C2, r: () => number, look: Look, x: number, y: number, s: number, wingsOpen: boolean, flip: boolean): void {
  c.save();
  c.translate(x, y);
  if (flip) c.scale(-1, 1);
  c.scale(s, s);
  const L = look.len ?? 1;
  c.lineWidth = 1 / s;
  // Tail.
  const T = look.tailLen ?? 1;
  pencilShape(c, r, () => {
    c.moveTo(-0.9 * L, 0.15);
    c.lineTo(-0.9 * L - 1.4 * L * T, 0.15 + 0.6 * T);
    c.lineTo(-0.9 * L - 1.3 * L * T, 0.15 + 0.9 * T);
    c.lineTo(-0.7 * L, 0.55);
    c.closePath();
  }, look.wing, { edge: 0.5 / s });
  // Legs.
  c.save();
  c.strokeStyle = 'rgba(70, 55, 45, 0.9)';
  c.lineWidth = 0.09;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-0.1, 0.8);
  c.lineTo(-0.2, 1.45);
  c.moveTo(0.3, 0.8);
  c.lineTo(0.3, 1.45);
  c.stroke();
  c.restore();
  if (wingsOpen) {
    for (const side of [1, -1]) {
      pencilShape(c, r, () => {
        c.moveTo(-0.2, -0.2);
        c.bezierCurveTo(-0.6, -1.6 * side + (side < 0 ? 0 : 0), -1.6, -2.2, -2.4, -2.0);
        c.bezierCurveTo(-1.9, -1.4, -1.6, -0.6, -0.8, 0.2);
        c.closePath();
      }, look.wing, { edge: 0.5 / s, angle: -1.2 });
    }
  }
  // Body.
  pencilShape(c, r, () => c.ellipse(-0.1, 0.25, 1.25 * L, 0.78, -0.25, 0, Math.PI * 2), look.body, { edge: 0.6 / s });
  // Belly.
  c.save();
  c.beginPath();
  c.ellipse(-0.1, 0.25, 1.25 * L, 0.78, -0.25, 0, Math.PI * 2);
  c.clip();
  pencilShape(c, r, () => c.ellipse(0.25, 0.7, 1.05 * L, 0.55, -0.2, 0, Math.PI * 2), look.belly, { edge: 0 });
  if (look.vent) pencilShape(c, r, () => c.ellipse(-0.35, 0.95, 0.8 * L, 0.35, -0.15, 0, Math.PI * 2), look.vent, { edge: 0, base: 0.8 });
  if (look.streak) {
    c.strokeStyle = look.streak;
    c.globalAlpha = 0.6;
    c.lineWidth = look.streakN ? 0.075 : 0.06;
    c.lineCap = 'round';
    for (let i = 0; i < (look.streakN ?? 7); i++) {
      const sx = -0.35 + r() * 1.25;
      const sy = 0.35 + r() * 0.55;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx - 0.08, sy + 0.22);
      c.stroke();
    }
    c.globalAlpha = 1;
  }
  if (look.breastSpot) pencilShape(c, r, () => c.ellipse(0.62, 0.42, 0.15, 0.12, 0.2, 0, Math.PI * 2), look.breastSpot, { edge: 0, base: 0.85 });
  if (look.backStripe) pencilShape(c, r, () => c.ellipse(0.0, -0.36, 0.62 * L, 0.11, -0.22, 0, Math.PI * 2), look.backStripe, { edge: 0, base: 0.95 });
  c.restore();
  // Folded wing.
  if (!wingsOpen) {
    pencilShape(c, r, () => {
      c.moveTo(0.35, -0.05);
      c.bezierCurveTo(-0.2, -0.25, -1.1 * L, -0.05, -1.35 * L, 0.45);
      c.bezierCurveTo(-0.8 * L, 0.65, 0, 0.55, 0.35, -0.05);
      c.closePath();
    }, look.wing, { edge: 0.5 / s, angle: -0.2 });
    if (look.bar) {
      c.strokeStyle = look.bar;
      c.lineWidth = 0.07;
      c.beginPath();
      c.moveTo(0.05, 0.08);
      c.lineTo(-0.7 * L, 0.32);
      c.stroke();
    }
    if (look.wingStreak) {
      c.save();
      c.strokeStyle = look.wingStreak;
      c.globalAlpha = 0.7;
      c.lineWidth = 0.06;
      c.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const u = (i + 0.5) / 6;
        const sx = 0.2 - u * 1.3 * L;
        const sy = 0.02 + u * 0.38 + (r() - 0.5) * 0.08;
        c.beginPath();
        c.moveTo(sx, sy);
        c.lineTo(sx - 0.22, sy + 0.1);
        c.stroke();
      }
      c.restore();
    }
    if (look.wingSpots) {
      c.save();
      c.fillStyle = look.wingSpots;
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 4; i++) {
          const sx = 0.05 - i * 0.3 * L - row * 0.12;
          const sy = 0.06 + row * 0.13 + i * 0.07;
          c.beginPath();
          c.arc(sx, sy, 0.045, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.restore();
    }
    if (look.epaulet) {
      pencilShape(c, r, () => c.ellipse(0.02, 0.04, 0.34, 0.15, -0.22, 0, Math.PI * 2), look.epaulet, { edge: 0, base: 0.95 });
      if (look.epauletEdge) {
        c.save();
        c.strokeStyle = look.epauletEdge;
        c.lineWidth = 0.07;
        c.lineCap = 'round';
        c.beginPath();
        c.ellipse(0.02, 0.06, 0.34, 0.15, -0.22, Math.PI * 0.15, Math.PI * 0.85);
        c.stroke();
        c.restore();
      }
    }
  }
  // Head.
  const hx = 0.95 * L;
  const hy = -0.45;
  if (look.crest) {
    pencilShape(c, r, () => {
      c.moveTo(hx - 0.35, hy - 0.35);
      c.lineTo(hx - 0.25, hy - 1.05);
      c.lineTo(hx + 0.25, hy - 0.4);
      c.closePath();
    }, look.head, { edge: 0.5 / s });
  }
  pencilShape(c, r, () => c.arc(hx, hy, 0.55, 0, Math.PI * 2), look.head, { edge: 0.6 / s });
  if (look.cap) pencilShape(c, r, () => c.arc(hx, hy - 0.1, 0.5, Math.PI * 1.05, Math.PI * 1.95), look.cap, { edge: 0 });
  // Marks on the head stay inside it.
  c.save();
  c.beginPath();
  c.arc(hx, hy, 0.55, 0, Math.PI * 2);
  c.clip();
  if (look.nape) {
    const k = look.napeSize ?? 1;
    pencilShape(c, r, () => c.ellipse(hx - 0.42 + 0.1 * (1 - k), hy - 0.18, 0.42 * k, 0.5 * k, 0.4, 0, Math.PI * 2), look.nape, { edge: 0, base: 0.9 });
  }
  c.restore();
  if (look.cheek) pencilShape(c, r, () => c.ellipse(hx + 0.05, hy + 0.12, 0.33, 0.2, -0.2, 0, Math.PI * 2), look.cheek, { edge: 0, base: 0.9 });
  if (look.bib) pencilShape(c, r, () => c.ellipse(hx + 0.05, hy + 0.55, 0.3, 0.25, 0.3, 0, Math.PI * 2), look.bib, { edge: 0 });
  if (look.mask) pencilShape(c, r, () => c.ellipse(hx + 0.32, hy + 0.06, 0.26, 0.2, 0, 0, Math.PI * 2), look.mask, { edge: 0, base: 0.9 });
  c.save();
  c.lineCap = 'round';
  if (look.faceMask) {
    pencilShape(c, r, () => {
      c.moveTo(hx + 0.5, hy - 0.12);
      c.quadraticCurveTo(hx + 0.15, hy - 0.26, hx - 0.38, hy - 0.08);
      c.quadraticCurveTo(hx - 0.42, hy + 0.2, hx - 0.2, hy + 0.32);
      c.quadraticCurveTo(hx + 0.2, hy + 0.3, hx + 0.5, hy + 0.16);
      c.closePath();
    }, look.faceMask, { edge: 0, base: 0.95 });
    if (look.maskEdge) {
      c.strokeStyle = look.maskEdge;
      c.lineWidth = 0.08;
      c.beginPath();
      c.moveTo(hx + 0.4, hy - 0.2);
      c.quadraticCurveTo(hx + 0.1, hy - 0.34, hx - 0.4, hy - 0.16);
      c.stroke();
    }
  }
  if (look.brow) {
    c.strokeStyle = look.brow;
    c.lineWidth = 0.09;
    c.beginPath();
    c.moveTo(hx + 0.42, hy - 0.2);
    c.quadraticCurveTo(hx + 0.1, hy - 0.32, hx - 0.38, hy - 0.16);
    c.stroke();
  }
  if (look.eyeLine) {
    c.strokeStyle = look.eyeLine;
    c.lineWidth = 0.08;
    c.beginPath();
    c.moveTo(hx + 0.2, hy - 0.04);
    c.lineTo(hx - 0.42, hy + 0.0);
    c.stroke();
  }
  if (look.malar) {
    c.strokeStyle = look.malar;
    c.lineWidth = 0.08;
    c.beginPath();
    c.moveTo(hx + 0.4, hy + 0.2);
    c.quadraticCurveTo(hx + 0.15, hy + 0.34, hx - 0.05, hy + 0.46);
    c.stroke();
  }
  c.restore();
  // Beak.
  const bl = 0.38 * (look.bill ?? 1);
  pencilShape(c, r, () => {
    c.moveTo(hx + 0.45, hy - 0.08);
    c.lineTo(hx + 0.45 + bl, hy + 0.06);
    c.lineTo(hx + 0.45, hy + 0.2);
    c.closePath();
  }, look.beak, { edge: 0.5 / s, base: 0.9 });
  // Eye with a paper highlight.
  c.fillStyle = '#16140f';
  c.beginPath();
  c.arc(hx + 0.2, hy - 0.05, 0.09, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fffaf0';
  c.beginPath();
  c.arc(hx + 0.23, hy - 0.08, 0.03, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/**
 * Draw a species' bird centred at (x, y), facing right unless flipped, `s` px per unit (the body is about
 * three units long; the feet are about 1.45 units below y). Same seed, same strokes. For other drawings
 * of birds in the phone (Perchance's cam views).
 */
export function drawBird(c: C2, speciesId: string, x: number, y: number, s: number, opts: { seed?: number; wingsOpen?: boolean; flip?: boolean } = {}): void {
  const look = LOOKS[speciesId] ?? (LOOKS['house-sparrow'] as Look);
  bird(c, rng(opts.seed ?? hashString(speciesId)), look, x, y, s, !!opts.wingsOpen, !!opts.flip);
}

interface Scene {
  speciesId: string | null;
  stars: number;
  tags: readonly string[];
  seed: number;
}

function drawScene(sc: Scene, size: number): HTMLCanvasElement | OffscreenCanvas {
  const cv = makeCanvas(size, size);
  const c = cv.getContext('2d') as C2;
  const r = rng(sc.seed);
  paper(c, r, size, size, r());
  foliage(c, r, size, size, 1);
  const hand = sc.tags.includes('HAND-FED');
  const perchY = size * (0.62 + r() * 0.1);
  if (hand) palm(c, r, size, size, perchY);
  else branch(c, r, size, size, perchY, r() - 0.5);
  if (sc.speciesId) {
    const look = LOOKS[sc.speciesId] ?? LOOKS['house-sparrow'] as Look;
    const s = size * (0.085 + r() * 0.02);
    const bx = size * (0.42 + r() * 0.16);
    const by = perchY - s * 1.45;
    const flip = r() < 0.4;
    const wings = sc.tags.includes('WINGS OPEN') || sc.tags.includes('IN FLIGHT');
    if (sc.stars <= 2) {
      // A soft, shaken photo: ghost copies.
      c.save();
      c.globalAlpha = 0.35;
      bird(c, rng(sc.seed + 1), look, bx - s * 0.25, by + s * 0.05, s, wings, flip);
      c.restore();
    }
    bird(c, rng(sc.seed + 2), look, bx, by, s, wings, flip);
    if (sc.tags.includes('DUO')) bird(c, rng(sc.seed + 3), look, bx - s * 3.4, by + s * 0.2, s * 0.9, false, !flip);
  }
  // Vignette into blank paper.
  const v = c.createRadialGradient(size / 2, size / 2, size * 0.3, size / 2, size / 2, size * 0.75);
  v.addColorStop(0, 'rgba(244,236,218,0)');
  v.addColorStop(1, 'rgba(244,236,218,0.55)');
  c.fillStyle = v;
  c.fillRect(0, 0, size, size);
  if (sc.tags.includes('MOTION CAM')) {
    c.fillStyle = 'rgba(30,30,30,0.6)';
    c.font = `700 ${size * 0.035}px "Avian Text", sans-serif`;
    c.fillText('CAM 1  REC', size * 0.05, size * 0.07);
  }
  return cv;
}

function drawSpecies(speciesId: string): HTMLCanvasElement | OffscreenCanvas {
  const w = 360;
  const h = 280;
  const cv = makeCanvas(w, h);
  const c = cv.getContext('2d') as C2;
  const look = LOOKS[speciesId] ?? (LOOKS['house-sparrow'] as Look);
  const r = rng(hashString(speciesId));
  // A short perch stroke under the bird.
  c.save();
  c.strokeStyle = 'rgba(92, 66, 42, 0.8)';
  c.lineWidth = 9;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(40, 232);
  c.quadraticCurveTo(180, 222, 320, 236);
  c.stroke();
  c.restore();
  bird(c, r, look, 190, 150, 52, false, false);
  return cv;
}

export interface PhotoInfo {
  speciesId: string | null;
  stars: number;
  tags: readonly string[];
}

/** A fake ImageSource. `lookup` tells it what each of the player's photos shows. */
export function createFakeImages(lookup: (photoId: string) => PhotoInfo | undefined, opts: { size?: number; delayFrames?: number } = {}): ImageSource {
  const size = opts.size ?? 480;
  const photos = new Map<string, CanvasImageSource>();
  const gens = new Map<string, CanvasImageSource>();
  const species = new Map<string, CanvasImageSource>();
  let budget = 0;
  // Draw a few per frame so the first frames show placeholders, like real decoding.
  const delay = opts.delayFrames ?? 0;
  let frame = 0;
  const allow = (): boolean => {
    frame++;
    if (frame < delay) return false;
    budget++;
    return true;
  };
  void budget;
  return {
    photo(id) {
      const hit = photos.get(id);
      if (hit) return hit;
      if (!allow()) return null;
      const info = lookup(id) ?? { speciesId: null, stars: 1, tags: [] };
      const img = drawScene({ ...info, seed: hashString(id) }, size);
      photos.set(id, img);
      return img;
    },
    generated(seed, speciesId) {
      const key = `${seed}:${speciesId ?? ''}`;
      const hit = gens.get(key);
      if (hit) return hit;
      if (!allow()) return null;
      const r = rng(seed);
      const tags = r() < 0.25 ? ['HAND-FED'] : r() < 0.15 ? ['WINGS OPEN'] : [];
      const img = drawScene({ speciesId, stars: 4, tags, seed }, size);
      gens.set(key, img);
      return img;
    },
    species(id) {
      const hit = species.get(id);
      if (hit) return hit;
      if (!SPECIES.some((s) => s.id === id) && !LOOKS[id]) return null;
      const img = drawSpecies(id);
      species.set(id, img);
      return img;
    },
  };
}
