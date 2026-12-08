// The cams' live views: a public feeder in its setting, drawn in the game's
// colored pencil like every picture on the phone (the camera "draws" what it
// sees), with the bird that's on the feeder now. The feeder shows what it's
// stocked with today, so a player who looks can read the edge in the picture
// itself. The video treatment (time stamp, REC, LIVE) is drawn by the app
// over the picture, in its own type.
//
// Cached: the setting and feeder once per cam, the bird composed on top
// whenever the bird on the feeder changes.

import type { SeedId } from '../species.ts';
import { hashString, rng } from '../avian/content.ts';
import { drawBird, foliage, hatch, paper, pencilShape } from '../avian/fakeImages.ts';
import type { CamView } from '../contract.ts';

type C2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** The picture's own size (16:9); the app crops it to fit its boxes. */
export const CAM_W = 640;
export const CAM_H = 360;

export type Setting = 'library' | 'harbor' | 'diner' | 'trail' | 'yard';
export type FeederKind = 'tube' | 'platform' | 'hopper' | 'dish';

function makeCanvas(w: number, h: number): Canvas | null {
  const g = globalThis as unknown as { OffscreenCanvas?: typeof OffscreenCanvas; document?: Document };
  if (typeof g.OffscreenCanvas === 'function') return new g.OffscreenCanvas(w, h);
  if (g.document && typeof g.document.createElement === 'function') {
    const c = g.document.createElement('canvas');
    if (typeof c.getContext !== 'function') return null;
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

/** Which setting a cam shows (from its name and feeder line; your yard for your own cam). */
export function settingOf(cam: Pick<CamView, 'id' | 'name' | 'feeder' | 'mine'>): Setting {
  if (cam.mine) return 'yard';
  const s = `${cam.id} ${cam.name} ${cam.feeder}`.toLowerCase();
  if (/librar|reading/.test(s)) return 'library';
  if (/harbor|harbour|water|pier|park/.test(s)) return 'harbor';
  if (/diner|kitchen|cafe|street/.test(s)) return 'diner';
  if (/ridge|trail|woods|forest/.test(s)) return 'trail';
  const all: Setting[] = ['library', 'harbor', 'diner', 'trail'];
  return all[hashString(cam.id) % all.length] as Setting;
}

/** What kind of feeder it is (from its feeder line). */
export function feederOf(cam: Pick<CamView, 'feeder' | 'mine'>): FeederKind {
  const s = cam.feeder.toLowerCase();
  if (/platform|tray|table/.test(s)) return 'platform';
  if (/hopper|house/.test(s)) return 'hopper';
  if (/dish|bowl|cup/.test(s)) return 'dish';
  return 'tube';
}

const SEED_COLORS: Record<SeedId, [string, string]> = {
  millet: ['#e8d6a2', '#b9915a'],
  sunflower: ['#cfc6b4', '#5e554a'],
  nyjer: ['#2c2925', '#5a5048'],
  mealworm: ['#d9a865', '#8f5e2a'],
  golden: ['#ecc04a', '#b07a10'],
};

interface Spot {
  /** Where a bird stands (its feet), and which way it faces. */
  x: number;
  y: number;
  flip: boolean;
}

// ---------------------------------------------------------------- settings

function library(c: C2, r: () => number): void {
  // Brick wall, a tall window with warm light and the spines of books.
  pencilShape(c, r, () => c.rect(0, 0, CAM_W, CAM_H), '#b9785a', { edge: 0, base: 0.35, angle: -0.2 });
  c.save();
  c.strokeStyle = 'rgba(120, 70, 50, 0.45)';
  c.lineWidth = 1.4;
  for (let y = 8; y < CAM_H; y += 22) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(CAM_W, y + (r() - 0.5) * 3);
    c.stroke();
    const off = (Math.floor(y / 22) % 2) * 26;
    for (let x = off; x < CAM_W; x += 52) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (r() - 0.5) * 2, y + 22);
      c.stroke();
    }
  }
  c.restore();
  const wx = 330;
  const wy = 28;
  const ww = 250;
  const wh = 270;
  pencilShape(c, r, () => c.rect(wx - 12, wy - 12, ww + 24, wh + 30), '#e8dfcc', { edge: 0.8 });
  pencilShape(c, r, () => c.rect(wx, wy, ww, wh), '#f2c77a', { edge: 0.6, base: 0.7 });
  // Shelves of books behind the glass.
  const spines = ['#8e3b2c', '#3d5d7a', '#6f7a3a', '#a7783a', '#4a3a5e', '#2f4f44'];
  for (let shelf = 0; shelf < 4; shelf++) {
    const sy = wy + 40 + shelf * 62;
    let x = wx + 8;
    while (x < wx + ww - 14) {
      const bw = 8 + r() * 10;
      const bh = 34 + r() * 16;
      c.fillStyle = spines[Math.floor(r() * spines.length)] as string;
      c.globalAlpha = 0.55;
      c.fillRect(x, sy + 46 - bh, bw, bh);
      c.globalAlpha = 1;
      x += bw + 1.5;
    }
    c.fillStyle = 'rgba(90, 60, 30, 0.55)';
    c.fillRect(wx, sy + 46, ww, 5);
  }
  // Mullions and a reflection.
  c.save();
  c.strokeStyle = 'rgba(70, 55, 40, 0.85)';
  c.lineWidth = 7;
  c.strokeRect(wx, wy, ww, wh);
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(wx + ww / 2, wy);
  c.lineTo(wx + ww / 2, wy + wh);
  c.moveTo(wx, wy + wh / 2);
  c.lineTo(wx + ww, wy + wh / 2);
  c.stroke();
  c.globalAlpha = 0.18;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.moveTo(wx + 20, wy + wh);
  c.lineTo(wx + 110, wy);
  c.lineTo(wx + 150, wy);
  c.lineTo(wx + 60, wy + wh);
  c.fill();
  c.restore();
  // Sill and a bit of ivy.
  pencilShape(c, r, () => c.rect(wx - 20, wy + wh + 10, ww + 40, 16), '#d9d0bc', { edge: 0.8 });
  c.save();
  c.globalAlpha = 0.7;
  for (let i = 0; i < 26; i++) {
    const x = 20 + r() * 260;
    const y = 220 + r() * 140;
    c.fillStyle = i % 2 ? '#5f7d48' : '#7d9a5a';
    c.beginPath();
    c.ellipse(x, y, 9 + r() * 6, 6 + r() * 4, r() * 3, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function harbor(c: C2, r: () => number): void {
  // Sky, water, a far shore with pilings, a rail in front.
  const sky = c.createLinearGradient(0, 0, 0, 170);
  sky.addColorStop(0, '#cfdbe0');
  sky.addColorStop(1, '#eef0e6');
  c.fillStyle = sky;
  c.fillRect(0, 0, CAM_W, 170);
  c.save();
  c.beginPath();
  c.rect(0, 0, CAM_W, 170);
  c.clip();
  hatch(c, r, 0, 0, CAM_W, 170, '#a9bcc6', -0.08, 9, 0.25, 1.2);
  c.restore();
  pencilShape(c, r, () => {
    c.moveTo(0, 150);
    c.bezierCurveTo(140, 128, 260, 140, 380, 132);
    c.bezierCurveTo(470, 126, 560, 140, CAM_W, 136);
    c.lineTo(CAM_W, 172);
    c.lineTo(0, 172);
    c.closePath();
  }, '#7f9475', { edge: 0.5, base: 0.4 });
  pencilShape(c, r, () => c.rect(0, 168, CAM_W, CAM_H - 168), '#7097a8', { edge: 0, base: 0.45, angle: -0.03 });
  c.save();
  c.strokeStyle = 'rgba(240, 246, 248, 0.6)';
  c.lineWidth = 1.6;
  for (let i = 0; i < 40; i++) {
    const x = r() * CAM_W;
    const y = 180 + r() * 170;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 18 + r() * 30, y);
    c.stroke();
  }
  c.strokeStyle = 'rgba(70, 55, 40, 0.8)';
  c.lineWidth = 5;
  for (let i = 0; i < 7; i++) {
    const x = 40 + i * 34 + r() * 8;
    c.beginPath();
    c.moveTo(x, 150);
    c.lineTo(x, 190);
    c.stroke();
  }
  c.restore();
  // A boat far out.
  pencilShape(c, r, () => {
    c.moveTo(450, 160);
    c.lineTo(520, 160);
    c.lineTo(510, 172);
    c.lineTo(458, 172);
    c.closePath();
  }, '#f1ede4', { edge: 0.6 });
  // The rail.
  c.save();
  c.strokeStyle = 'rgba(60, 64, 62, 0.85)';
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(0, 268);
  c.lineTo(CAM_W, 256);
  c.stroke();
  c.lineWidth = 4;
  for (let x = 30; x < CAM_W; x += 90) {
    c.beginPath();
    c.moveTo(x, 266 - x * 0.019);
    c.lineTo(x, CAM_H);
    c.stroke();
  }
  c.restore();
}

function diner(c: C2, r: () => number): void {
  // Painted siding behind the kitchen, a back door with a round window, a vent, a bin.
  pencilShape(c, r, () => c.rect(0, 0, CAM_W, CAM_H), '#9fbca8', { edge: 0, base: 0.45, angle: -1.5 });
  c.save();
  c.strokeStyle = 'rgba(60, 90, 72, 0.45)';
  c.lineWidth = 1.6;
  for (let y = 12; y < CAM_H; y += 18) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(CAM_W, y + (r() - 0.5) * 2);
    c.stroke();
  }
  c.restore();
  pencilShape(c, r, () => c.rect(400, 40, 150, 300), '#c45a3c', { edge: 1, base: 0.6 });
  pencilShape(c, r, () => c.arc(475, 110, 28, 0, Math.PI * 2), '#f3d79b', { edge: 1, base: 0.85 });
  c.fillStyle = 'rgba(40, 30, 20, 0.85)';
  c.fillRect(528, 190, 10, 24);
  // A vent with a little steam.
  pencilShape(c, r, () => c.rect(90, 40, 120, 70), '#c9cdcb', { edge: 0.8 });
  c.save();
  c.strokeStyle = 'rgba(80, 84, 82, 0.6)';
  c.lineWidth = 2;
  for (let y = 52; y < 104; y += 9) {
    c.beginPath();
    c.moveTo(98, y);
    c.lineTo(202, y);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  c.lineWidth = 6;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(150, 36);
  c.bezierCurveTo(130, 20, 175, 8, 152, -10);
  c.stroke();
  c.restore();
  // The bin, and the ground.
  pencilShape(c, r, () => c.rect(0, 300, CAM_W, 60), '#8a8378', { edge: 0, base: 0.5 });
  pencilShape(c, r, () => {
    c.moveTo(20, 330);
    c.lineTo(36, 230);
    c.lineTo(150, 230);
    c.lineTo(166, 330);
    c.closePath();
  }, '#5d6a62', { edge: 1 });
  pencilShape(c, r, () => c.rect(28, 218, 130, 16), '#4b5650', { edge: 0.8 });
}

function trail(c: C2, r: () => number): void {
  // Pines on a slope, a trailhead post, rocks along a path.
  const sky = c.createLinearGradient(0, 0, 0, 200);
  sky.addColorStop(0, '#dfe5da');
  sky.addColorStop(1, '#f1ede0');
  c.fillStyle = sky;
  c.fillRect(0, 0, CAM_W, CAM_H);
  for (let i = 0; i < 11; i++) {
    const x = (i / 10) * CAM_W + (r() - 0.5) * 40;
    const base = 230 + r() * 40;
    const h = 150 + r() * 120;
    const w = 46 + r() * 30;
    pencilShape(c, r, () => {
      c.moveTo(x, base - h);
      c.lineTo(x + w, base);
      c.lineTo(x - w, base);
      c.closePath();
    }, i % 2 ? '#3f5f45' : '#557553', { edge: 0.5, base: 0.5, angle: -1.1 });
  }
  pencilShape(c, r, () => {
    c.moveTo(0, 250);
    c.bezierCurveTo(200, 236, 420, 262, CAM_W, 244);
    c.lineTo(CAM_W, CAM_H);
    c.lineTo(0, CAM_H);
    c.closePath();
  }, '#9c8f68', { edge: 0.6, base: 0.5 });
  pencilShape(c, r, () => {
    c.moveTo(250, CAM_H);
    c.bezierCurveTo(300, 300, 360, 270, 420, 252);
    c.lineTo(450, 252);
    c.bezierCurveTo(420, 280, 400, 320, 420, CAM_H);
    c.closePath();
  }, '#d9cba3', { edge: 0, base: 0.6 });
  for (let i = 0; i < 6; i++) {
    const x = 60 + r() * 520;
    const y = 280 + r() * 60;
    pencilShape(c, r, () => c.ellipse(x, y, 16 + r() * 18, 9 + r() * 8, 0, 0, Math.PI * 2), '#9a968c', { edge: 0.7 });
  }
  // Trailhead sign.
  pencilShape(c, r, () => c.rect(520, 150, 10, 120), '#6e5238', { edge: 0.8 });
  pencilShape(c, r, () => c.rect(482, 150, 88, 40), '#8a6a45', { edge: 0.9 });
  c.fillStyle = 'rgba(245, 236, 210, 0.85)';
  c.fillRect(492, 164, 54, 3);
  c.fillRect(492, 174, 38, 3);
}

function yard(c: C2, r: () => number): void {
  // Your own yard: hedge, the picket fence, grass.
  foliage(c, r, CAM_W, 220, 1);
  pencilShape(c, r, () => c.rect(0, 190, CAM_W, CAM_H - 190), '#93a86a', { edge: 0, base: 0.5, angle: -1.3 });
  for (let x = -10; x < CAM_W + 20; x += 44) {
    pencilShape(c, r, () => {
      c.moveTo(x, 260);
      c.lineTo(x, 130);
      c.lineTo(x + 15, 116);
      c.lineTo(x + 30, 130);
      c.lineTo(x + 30, 260);
      c.closePath();
    }, '#efe8d8', { edge: 0.8, base: 0.8 });
  }
  pencilShape(c, r, () => c.rect(0, 156, CAM_W, 10), '#e2d9c6', { edge: 0.6 });
  pencilShape(c, r, () => c.rect(0, 224, CAM_W, 10), '#e2d9c6', { edge: 0.6 });
}

// ---------------------------------------------------------------- feeders

function seedFill(c: C2, r: () => number, seed: SeedId, x: number, y: number, w: number, h: number, size = 3): void {
  const [a, b] = SEED_COLORS[seed] ?? SEED_COLORS.millet;
  for (let i = 0; i < (w * h) / (size * size * 1.6); i++) {
    c.fillStyle = r() < 0.6 ? a : b;
    c.beginPath();
    if (seed === 'mealworm') c.ellipse(x + r() * w, y + r() * h, size * 1.6, size * 0.7, r() * 3, 0, Math.PI * 2);
    else if (seed === 'sunflower') c.ellipse(x + r() * w, y + r() * h, size * 1.1, size * 0.7, r() * 3, 0, Math.PI * 2);
    else c.arc(x + r() * w, y + r() * h, size * (seed === 'nyjer' ? 0.55 : 0.8), 0, Math.PI * 2);
    c.fill();
  }
}

function tube(c: C2, r: () => number, seed: SeedId, x: number): Spot {
  // A clear tube on a hook with a domed cap, ports with little perches.
  c.save();
  c.strokeStyle = 'rgba(60, 55, 50, 0.85)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x, 0);
  c.lineTo(x, 50);
  c.stroke();
  c.restore();
  const top = 62;
  const bot = 268;
  pencilShape(c, r, () => c.ellipse(x, top - 4, 40, 16, 0, Math.PI, Math.PI * 2), '#e0b52c', { edge: 0.9, base: 0.8 });
  pencilShape(c, r, () => c.rect(x - 30, top, 60, bot - top), '#e6eef0', { edge: 0.9, base: 0.35 });
  c.save();
  c.beginPath();
  c.rect(x - 28, top + 30, 56, bot - top - 32);
  c.clip();
  seedFill(c, r, seed, x - 28, top + 30, 56, bot - top - 32, 3.2);
  c.restore();
  c.save();
  c.globalAlpha = 0.35;
  c.fillStyle = '#ffffff';
  c.fillRect(x - 22, top + 4, 8, bot - top - 8);
  c.restore();
  pencilShape(c, r, () => c.ellipse(x, bot + 2, 38, 12, 0, 0, Math.PI * 2), '#e0b52c', { edge: 0.9, base: 0.8 });
  // Ports and perches.
  c.save();
  c.strokeStyle = 'rgba(70, 60, 45, 0.9)';
  c.lineWidth = 3.5;
  c.lineCap = 'round';
  for (const py of [150, 236]) {
    c.fillStyle = '#d8b02e';
    c.beginPath();
    c.arc(x - 30, py, 6, 0, Math.PI * 2);
    c.arc(x + 30, py, 6, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(x - 66, py + 8);
    c.lineTo(x + 66, py + 8);
    c.stroke();
  }
  c.restore();
  return { x: x + 56, y: 244, flip: true };
}

function platform(c: C2, r: () => number, seed: SeedId, x: number): Spot {
  // A tray on a post with a raised edge, heaped with seed.
  pencilShape(c, r, () => c.rect(x - 7, 236, 14, CAM_H - 236), '#7a5a3c', { edge: 0.8 });
  pencilShape(c, r, () => {
    c.moveTo(x - 120, 220);
    c.lineTo(x + 120, 220);
    c.lineTo(x + 108, 244);
    c.lineTo(x - 108, 244);
    c.closePath();
  }, '#a07a52', { edge: 1, base: 0.75 });
  c.save();
  c.beginPath();
  c.ellipse(x, 220, 108, 12, 0, Math.PI, Math.PI * 2);
  c.clip();
  seedFill(c, r, seed, x - 108, 204, 216, 18, 3.4);
  c.restore();
  pencilShape(c, r, () => c.rect(x - 122, 214, 244, 8), '#8a6440', { edge: 0.8 });
  return { x: x + 40, y: 212, flip: true };
}

function hopper(c: C2, r: () => number, seed: SeedId, x: number): Spot {
  // A little house with glass sides full of seed and a tray at its foot.
  pencilShape(c, r, () => c.rect(x - 6, 250, 12, CAM_H - 250), '#6a6a66', { edge: 0.8 });
  pencilShape(c, r, () => {
    c.moveTo(x - 96, 110);
    c.lineTo(x, 54);
    c.lineTo(x + 96, 110);
    c.closePath();
  }, '#8a3f2e', { edge: 1, base: 0.8 });
  pencilShape(c, r, () => c.rect(x - 70, 110, 140, 116), '#dfe9ea', { edge: 0.9, base: 0.4 });
  c.save();
  c.beginPath();
  c.rect(x - 66, 140, 132, 84);
  c.clip();
  seedFill(c, r, seed, x - 66, 140, 132, 84, 3.4);
  c.restore();
  pencilShape(c, r, () => c.rect(x - 92, 226, 184, 20), '#b5895a', { edge: 1 });
  c.save();
  c.beginPath();
  c.rect(x - 88, 222, 176, 6);
  c.clip();
  seedFill(c, r, seed, x - 88, 220, 176, 8, 3);
  c.restore();
  return { x: x + 52, y: 226, flip: true };
}

function dish(c: C2, r: () => number, seed: SeedId, x: number): Spot {
  // A shallow dish on a cut stump.
  pencilShape(c, r, () => c.rect(x - 34, 250, 68, CAM_H - 250), '#7d5a3a', { edge: 0.9, angle: -1.5 });
  pencilShape(c, r, () => c.ellipse(x, 250, 34, 9, 0, 0, Math.PI * 2), '#c9a77a', { edge: 0.8 });
  pencilShape(c, r, () => {
    c.moveTo(x - 76, 222);
    c.quadraticCurveTo(x, 270, x + 76, 222);
    c.closePath();
  }, '#6a8aa0', { edge: 1, base: 0.8 });
  c.save();
  c.beginPath();
  c.ellipse(x, 222, 72, 10, 0, 0, Math.PI * 2);
  c.clip();
  seedFill(c, r, seed, x - 72, 212, 144, 20, 3.6);
  c.restore();
  pencilShape(c, r, () => c.ellipse(x, 222, 76, 11, 0, 0, Math.PI * 2), 'rgba(0,0,0,0)', { edge: 0.9, base: 0 });
  return { x: x + 58, y: 222, flip: true };
}

// ---------------------------------------------------------------- composition

interface Base {
  canvas: Canvas;
  spot: Spot;
}

const bases = new Map<string, Base>();
const views = new Map<string, Canvas>();

function baseKey(cam: CamView): string {
  return `${cam.id}|${cam.imageSeed}|${cam.seed}|${cam.weather}|${cam.feeder}|${cam.mine ? 1 : 0}`;
}

function weatherOver(c: C2, r: () => number, weather: string): void {
  const w = weather.toLowerCase();
  if (/rain|drizzle|shower|storm/.test(w)) {
    c.save();
    c.fillStyle = 'rgba(70, 85, 95, 0.16)';
    c.fillRect(0, 0, CAM_W, CAM_H);
    c.strokeStyle = 'rgba(225, 235, 240, 0.5)';
    c.lineWidth = 1.3;
    for (let i = 0; i < 160; i++) {
      const x = r() * CAM_W;
      const y = r() * CAM_H;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 5, y + 16);
      c.stroke();
    }
    c.restore();
  } else if (/snow|flurr/.test(w)) {
    c.save();
    c.fillStyle = 'rgba(235, 240, 245, 0.18)';
    c.fillRect(0, 0, CAM_W, CAM_H);
    c.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 140; i++) {
      c.beginPath();
      c.arc(r() * CAM_W, r() * CAM_H, 1 + r() * 2.2, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  } else if (/fog|mist|haz/.test(w)) {
    const g = c.createLinearGradient(0, 0, 0, CAM_H);
    g.addColorStop(0, 'rgba(240, 240, 236, 0.55)');
    g.addColorStop(1, 'rgba(240, 240, 236, 0.15)');
    c.fillStyle = g;
    c.fillRect(0, 0, CAM_W, CAM_H);
  } else if (/cloud|overcast|grey|gray|dull/.test(w)) {
    c.fillStyle = 'rgba(110, 120, 125, 0.14)';
    c.fillRect(0, 0, CAM_W, CAM_H);
  } else if (/sun|clear|bright|warm/.test(w)) {
    const g = c.createRadialGradient(CAM_W * 0.85, 0, 10, CAM_W * 0.85, 0, CAM_W * 0.8);
    g.addColorStop(0, 'rgba(255, 236, 180, 0.35)');
    g.addColorStop(1, 'rgba(255, 236, 180, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, CAM_W, CAM_H);
  }
  if (/cold|frost|cool/.test(w)) {
    c.fillStyle = 'rgba(150, 180, 210, 0.08)';
    c.fillRect(0, 0, CAM_W, CAM_H);
  }
}

function makeBase(cam: CamView): Base | null {
  const cv = makeCanvas(CAM_W, CAM_H);
  if (!cv) return null;
  const c = cv.getContext('2d') as C2 | null;
  if (!c) return null;
  const r = rng(cam.imageSeed ^ hashString(cam.id));
  paper(c, r, CAM_W, CAM_H, 0.8);
  const setting = settingOf(cam);
  if (setting === 'library') library(c, r);
  else if (setting === 'harbor') harbor(c, r);
  else if (setting === 'diner') diner(c, r);
  else if (setting === 'trail') trail(c, r);
  else yard(c, r);
  const fx = setting === 'library' ? 250 : setting === 'diner' ? 290 : 330;
  const kind = feederOf(cam);
  const spot =
    kind === 'platform' ? platform(c, r, cam.seed, fx)
      : kind === 'hopper' ? hopper(c, r, cam.seed, fx)
        : kind === 'dish' ? dish(c, r, cam.seed, fx)
          : tube(c, r, cam.seed, fx);
  weatherOver(c, r, cam.weather);
  return { canvas: cv, spot };
}

/**
 * The cam's live view (CAM_W × CAM_H), with the bird on the feeder now. Null where there's no canvas
 * to draw into (tests): the app shows a soft placeholder.
 */
export function camPicture(cam: CamView): CanvasImageSource | null {
  const bk = baseKey(cam);
  let base = bases.get(bk);
  if (!base) {
    const made = makeBase(cam);
    if (!made) return null;
    base = made;
    if (bases.size > 12) bases.clear();
    bases.set(bk, base);
  }
  const key = `${bk}|${cam.now ?? ''}`;
  const hit = views.get(key);
  if (hit) return hit;
  const cv = makeCanvas(CAM_W, CAM_H);
  if (!cv) return null;
  const c = cv.getContext('2d') as C2 | null;
  if (!c) return null;
  c.drawImage(base.canvas, 0, 0);
  if (cam.now) {
    const s = 17;
    const { x, y, flip } = base.spot;
    // A soft contact shadow, then the bird.
    c.save();
    c.fillStyle = 'rgba(40, 30, 20, 0.18)';
    c.beginPath();
    c.ellipse(x, y + 2, 26, 5, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    drawBird(c, cam.now, x, y - s * 1.45, s, { seed: hashString(cam.id + cam.now), flip });
  }
  // The lens: a cool cast, a vignette, faint scan lines.
  c.fillStyle = 'rgba(40, 60, 55, 0.06)';
  c.fillRect(0, 0, CAM_W, CAM_H);
  const v = c.createRadialGradient(CAM_W / 2, CAM_H / 2, CAM_H * 0.35, CAM_W / 2, CAM_H / 2, CAM_W * 0.62);
  v.addColorStop(0, 'rgba(10, 14, 12, 0)');
  v.addColorStop(1, 'rgba(10, 14, 12, 0.42)');
  c.fillStyle = v;
  c.fillRect(0, 0, CAM_W, CAM_H);
  c.fillStyle = 'rgba(10, 14, 12, 0.05)';
  for (let y = 0; y < CAM_H; y += 3) c.fillRect(0, y, CAM_W, 1);
  if (views.size > 24) views.clear();
  views.set(key, cv);
  return cv;
}
