// What the scene draws over the picture, on one 2D canvas the size of the
// window: the phone's camera app while it is raised (crisp phone chrome laid
// exactly over the 3D phone's screen), the paper tag beside a bird on your
// hand, and the touch keys, drawn as pencil marks on the page.
//
// The camera app is laid out in the phone's own logical pixels (390 × 844,
// the same as Avian), and mapped onto the projected screen by an affine
// transform from three of its corners, so it sits on the phone wherever the
// hand holds it.
import { C, H as SCREEN_H, W as SCREEN_W, df, mf, tf } from '../avian/theme.ts';
import { SEED_TINT, icon, seedPile, type IconName } from '../avian/icons.ts';
import { seedById } from '../seeds.ts';
import type { SeedId } from '../species.ts';
import type { Bond } from '../contract.ts';
import type { TouchKey } from '../input.ts';
import { GRAPHITE, handFont, pencilEllipse, pencilLine, prng } from './pencil.ts';

export { SCREEN_H, SCREEN_W };

/** The photo's 4:5 frame on the phone's screen, logical px: full width, centred a little above the middle. */
export const FRAME = { x: 0, y: 150, w: SCREEN_W, h: SCREEN_W / 0.8 } as const;

/**
 * The viewfinder render's vertical field of view (degrees) that puts the
 * photo's own field (`photoFov`, vertical, at 4:5) exactly in FRAME, for a
 * render covering the whole screen. The render's centre is the screen's, so
 * the frame's centre is offset: returns the fov and the vertical lens shift
 * (fraction of the render's height) to apply with setViewOffset.
 */
export function viewfinderLens(photoFov: number): { fov: number; shiftY: number } {
  const t = Math.tan((photoFov * Math.PI) / 360);
  const total = t * (SCREEN_H / FRAME.h);
  const fov = (2 * Math.atan(total) * 180) / Math.PI;
  const frameMid = FRAME.y + FRAME.h / 2;
  return { fov, shiftY: (frameMid - SCREEN_H / 2) / SCREEN_H };
}

export interface Pt {
  x: number;
  y: number;
}

/** The canvas transform that maps the screen's logical px onto three projected corners (top-left, top-right, bottom-left). */
export function screenTransform(tl: Pt, tr: Pt, bl: Pt): [number, number, number, number, number, number] {
  const a = (tr.x - tl.x) / SCREEN_W;
  const b = (tr.y - tl.y) / SCREEN_W;
  const c = (bl.x - tl.x) / SCREEN_H;
  const d = (bl.y - tl.y) / SCREEN_H;
  return [a, b, c, d, tl.x, tl.y];
}

/** Map a logical screen point through a transform from screenTransform. */
export function mapPoint(m: readonly number[], x: number, y: number): Pt {
  return { x: m[0]! * x + m[2]! * y + m[4]!, y: m[1]! * x + m[3]! * y + m[5]! };
}

// ------------------------------------------------------------ the camera app

export interface ShotNote {
  stars: number;
  title: string;
  tags: string[];
  /** Seconds since the shot. */
  age: number;
}

export interface CameraInfo {
  /** 0 … 1: how far up the phone is (the app fades in at the top of the raise). */
  raise: number;
  zoom: number;
  zoomMax: number;
  burst: boolean;
  /** The raise's shake, 0 … 1. */
  shake: number;
  /** How blurred a shot would come out now (0 sharp, 1 and up smeared), for the steadiness gauge. */
  blur: number;
  /** The seed in your other hand. */
  seed?: SeedId;
  /** Seconds since the last shot (999 before the first). */
  sinceShot: number;
  shot: ShotNote | null;
  /** Your latest photo, for the thumbnail. */
  thumb: CanvasImageSource | null;
  /** The mandated filter's name, when a deal puts one on. */
  filter: string | null;
  /** A product that must be in frame, when a deal asks it. */
  product: string | null;
  /** …and whether it is in the frame now. */
  productIn: boolean;
  /** Seconds the app has been up (for the focus box's settle). */
  time: number;
  /** Focus point in the frame (0 … 1), or null for the centre. */
  focus: Pt | null;
  touch: boolean;
}

/** Zoom stops shown as pills (what the lens allows). */
export function zoomStops(max: number): number[] {
  return [1, 2, 3, 5].filter((z) => z <= max + 1e-6);
}

/** Where the camera app's tap targets are, in logical screen px. */
export const CAMERA_KEYS = {
  shutter: { x: SCREEN_W / 2, y: 764, r: 37 },
  done: { x: 34, y: 76, r: 22 },
  zoomY: FRAME.y + FRAME.h - 38,
  zoomGap: 58,
} as const;

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function seedName(id: SeedId): string {
  const n = seedById(id)?.name ?? id;
  return n.length > 11 ? n.split(' ')[0]! : n;
}

function star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
}

/** How the live picture would come out if you shot now, in words and colour, from the estimate 0 sharp … 1+ smeared. */
export function steadiness(blur: number): { word: string; color: string; f: number } {
  const f = Math.max(0, Math.min(1, blur));
  if (f < 0.22) return { word: 'Steady', color: C.moss, f };
  if (f < 0.5) return { word: 'A little shaky', color: C.gold, f };
  return { word: 'Blurry', color: C.ember, f };
}

function chipWidth(g: CanvasRenderingContext2D, label: string): number {
  g.font = tf(700, 16);
  return g.measureText(label).width + 50;
}

function chipAt(g: CanvasRenderingContext2D, right: number, y: number, label: string, ic: IconName, bg: string, fg: string): number {
  g.font = tf(700, 16);
  const w = chipWidth(g, label);
  roundRect(g, right - w, y, w, 36, 18);
  g.fillStyle = bg;
  g.fill();
  icon(g, ic, right - w + 11, y + 8, 20, fg);
  g.fillStyle = fg;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(label, right - w + 37, y + 18.5);
  return w;
}

/**
 * Draw Avian's camera in logical screen px (the caller sets the transform).
 * The live picture is the 3D screen underneath; this lays Avian's own chrome
 * over it, in the app's cream, moss and ember: the top bar (lower, the
 * wordmark, a mandated filter or product), a steadiness gauge that reads the
 * blur the shot would have now, the frame's corners and focus marks, zoom
 * stops, the shutter (an ember seed in a moss ring), your last photo, and the
 * seed in your other hand.
 */
export function drawCameraApp(g: CanvasRenderingContext2D, info: CameraInfo): void {
  const a = Math.max(0, Math.min(1, (info.raise - 0.82) / 0.18));
  if (a <= 0) return;
  g.save();
  g.globalAlpha = a;
  const W = SCREEN_W;
  const Hh = SCREEN_H;
  const F = FRAME;

  // the app's paper above and below the photo's frame
  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, F.y);
  g.fillRect(0, F.y + F.h, W, Hh - F.y - F.h);
  g.fillStyle = C.line;
  g.fillRect(0, F.y - 1, W, 1);
  g.fillRect(0, F.y + F.h, W, 1);

  // lower: a chevron in a soft disc
  const dn = CAMERA_KEYS.done;
  g.beginPath();
  g.arc(dn.x, dn.y, dn.r - 3, 0, Math.PI * 2);
  g.fillStyle = C.card;
  g.fill();
  g.strokeStyle = C.line;
  g.lineWidth = 1;
  g.stroke();
  g.strokeStyle = C.ink;
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(dn.x - 7, dn.y - 3);
  g.lineTo(dn.x, dn.y + 4);
  g.lineTo(dn.x + 7, dn.y - 3);
  g.stroke();

  // the wordmark and what this screen is
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = mf(32);
  const mw = g.measureText('avian').width;
  g.font = tf(600, 17);
  const cw0 = g.measureText('camera').width;
  const mx = W / 2 - (mw + 8 + cw0) / 2;
  g.font = mf(32);
  g.fillStyle = C.ink;
  g.fillText('avian', mx, 86);
  g.save();
  g.translate(mx + mw * 0.47, 86 - 32 * 0.66);
  g.rotate(0.55);
  g.fillStyle = C.ember;
  g.beginPath();
  g.ellipse(0, 0, 3.2, 4.4, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.font = tf(600, 17);
  g.fillStyle = C.ink3;
  g.fillText('camera', mx + mw + 8, 85);

  // a deal's demands, in the band under the frame: the filter it mandates, the product it wants in frame
  const chips: Array<[string, IconName, string, string]> = [];
  if (info.filter) chips.push([info.filter, 'filter', C.goldSoft, '#8a5f05']);
  if (info.product) chips.push([info.productIn ? `${info.product} in frame` : `${info.product} not in shot`, 'can', info.productIn ? C.mossSoft : C.emberSoft, info.productIn ? C.mossDeep : C.emberDeep]);
  if (chips.length) {
    const ws = chips.map(([l]) => chipWidth(g, l));
    const total = ws.reduce((x, y) => x + y, 0) + 8 * (chips.length - 1);
    const k = Math.min(1, (W - 24) / total);
    g.save();
    g.translate(W / 2, F.y + F.h + 30);
    g.scale(k, k);
    let right = -total / 2;
    chips.forEach(([l, ic, bg, fg], i) => {
      right += ws[i]!;
      chipAt(g, right, -18, l, ic, bg, fg);
      right += 8;
    });
    g.restore();
  }

  // the steadiness gauge: where the blur of a shot now would land
  const st = steadiness(info.blur);
  const gy = 127;
  const tw = 128;
  g.font = tf(700, 17);
  const lw = g.measureText('A little shaky').width;
  const tx = W / 2 - (lw + 14 + tw) / 2 + lw + 14;
  g.fillStyle = st.color;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.fillText(st.word, tx - 14, gy);
  const grad = g.createLinearGradient(tx, 0, tx + tw, 0);
  grad.addColorStop(0, C.moss);
  grad.addColorStop(0.32, C.moss);
  grad.addColorStop(0.5, C.gold);
  grad.addColorStop(1, C.ember);
  roundRect(g, tx, gy - 4, tw, 8, 4);
  g.globalAlpha = a * 0.28;
  g.fillStyle = grad;
  g.fill();
  g.globalAlpha = a;
  roundRect(g, tx, gy - 4, Math.max(8, tw * st.f), 8, 4);
  g.fillStyle = grad;
  g.fill();
  const kx = tx + tw * st.f;
  g.beginPath();
  g.arc(kx, gy, 10, 0, Math.PI * 2);
  g.fillStyle = C.card;
  g.fill();
  g.lineWidth = 3.5;
  g.strokeStyle = st.color;
  g.stroke();

  // the frame: thirds very faint, corner marks, the focus marks settling in
  g.strokeStyle = 'rgba(255,252,246,0.22)';
  g.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    g.beginPath();
    g.moveTo(F.x + (F.w * i) / 3, F.y);
    g.lineTo(F.x + (F.w * i) / 3, F.y + F.h);
    g.moveTo(F.x, F.y + (F.h * i) / 3);
    g.lineTo(F.x + F.w, F.y + (F.h * i) / 3);
    g.stroke();
  }
  g.strokeStyle = 'rgba(255,252,246,0.9)';
  g.lineWidth = 2.5;
  const arm = 22;
  const inset = 12;
  for (const [x, y, sx, sy] of [[F.x + inset, F.y + inset, 1, 1], [F.x + F.w - inset, F.y + inset, -1, 1], [F.x + F.w - inset, F.y + F.h - inset, -1, -1], [F.x + inset, F.y + F.h - inset, 1, -1]] as const) {
    g.beginPath();
    g.moveTo(x, y + sy * arm);
    g.lineTo(x, y);
    g.lineTo(x + sx * arm, y);
    g.stroke();
  }
  const fp = info.focus ?? { x: 0.5, y: 0.5 };
  const settle = Math.min(1, info.time / 0.45);
  const size = 78 * (1.35 - 0.35 * settle);
  const jx = info.shake * 6 * Math.sin(info.time * 31);
  const jy = info.shake * 6 * Math.cos(info.time * 27);
  const fx = F.x + F.w * fp.x + jx;
  const fy = F.y + F.h * fp.y + jy;
  const s2 = size / 2;
  const t = 12;
  g.strokeStyle = st.f < 0.22 ? C.gold : 'rgba(255,252,246,0.85)';
  g.lineWidth = 2;
  for (const [x, y, sx, sy] of [[fx - s2, fy - s2, 1, 1], [fx + s2, fy - s2, -1, 1], [fx + s2, fy + s2, -1, -1], [fx - s2, fy + s2, 1, -1]] as const) {
    g.beginPath();
    g.moveTo(x, y + sy * t);
    g.lineTo(x, y);
    g.lineTo(x + sx * t, y);
    g.stroke();
  }

  // zoom stops, in a cream capsule at the frame's foot
  const stops = zoomStops(info.zoomMax);
  const zw = stops.length * CAMERA_KEYS.zoomGap;
  const zx = W / 2 - zw / 2;
  const zy = CAMERA_KEYS.zoomY;
  roundRect(g, zx - 6, zy - 24, zw + 12, 48, 24);
  g.fillStyle = 'rgba(255,252,246,0.86)';
  g.fill();
  let near = stops[0] ?? 1;
  for (const z of stops) if (Math.abs(z - info.zoom) < Math.abs(near - info.zoom)) near = z;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  stops.forEach((z, i) => {
    const px = zx + CAMERA_KEYS.zoomGap * (i + 0.5);
    const on = z === near;
    if (on) {
      g.beginPath();
      g.arc(px, zy, 20, 0, Math.PI * 2);
      g.fillStyle = C.moss;
      g.fill();
    }
    g.fillStyle = on ? C.card : C.ink2;
    g.font = tf(700, on ? 18 : 16);
    const label = on ? `${info.zoom < 9.95 ? info.zoom.toFixed(1).replace(/\.0$/, '') : Math.round(info.zoom)}×` : `${z}×`;
    g.fillText(label, px, zy + 0.5);
  });

  // the shutter: an ember seed in a moss ring
  const sh = CAMERA_KEYS.shutter;
  const press = info.sinceShot < 0.18 ? 1 - info.sinceShot / 0.18 : 0;
  g.beginPath();
  g.arc(sh.x, sh.y + 3, sh.r, 0, Math.PI * 2);
  g.fillStyle = C.shadow;
  g.fill();
  g.beginPath();
  g.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2);
  g.fillStyle = C.card;
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = C.moss;
  g.stroke();
  g.save();
  g.translate(sh.x, sh.y);
  g.rotate(0.5);
  const sk = 1 - press * 0.14;
  g.scale(sk, sk);
  g.beginPath();
  g.moveTo(0, -21);
  g.bezierCurveTo(15, -12, 14, 11, 0, 18);
  g.bezierCurveTo(-14, 11, -15, -12, 0, -21);
  g.fillStyle = press > 0 ? C.emberDeep : C.ember;
  g.fill();
  g.beginPath();
  g.ellipse(-4, -6, 3, 6, 0.2, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.fill();
  g.restore();
  if (info.burst) {
    g.font = tf(700, 13);
    g.fillStyle = C.mossDeep;
    g.textAlign = 'center';
    g.fillText('BURST', sh.x, sh.y + sh.r + 18);
  }

  // your last photo, popping in after a shot
  const tx2 = 58;
  const ty = sh.y;
  const pop = info.sinceShot < 0.45 ? 1 + 0.25 * Math.sin((info.sinceShot / 0.45) * Math.PI) : 1;
  const tw2 = 60 * pop;
  roundRect(g, tx2 - tw2 / 2, ty - tw2 / 2 + 2, tw2, tw2, 12);
  g.fillStyle = C.shadow;
  g.fill();
  roundRect(g, tx2 - tw2 / 2, ty - tw2 / 2, tw2, tw2, 12);
  g.save();
  g.clip();
  if (info.thumb) {
    const im = info.thumb as HTMLCanvasElement;
    const iw = im.width || 4;
    const ih = im.height || 5;
    const k = Math.max(tw2 / iw, tw2 / ih);
    g.drawImage(info.thumb, tx2 - (iw * k) / 2, ty - (ih * k) / 2, iw * k, ih * k);
  } else {
    g.fillStyle = C.bgDeep;
    g.fillRect(tx2 - tw2 / 2, ty - tw2 / 2, tw2, tw2);
    icon(g, 'photo', tx2 - 14, ty - 14, 28, C.ink3);
  }
  g.restore();
  roundRect(g, tx2 - tw2 / 2, ty - tw2 / 2, tw2, tw2, 12);
  g.strokeStyle = C.card;
  g.lineWidth = 2.5;
  g.stroke();

  // the seed in your other hand
  if (info.seed) {
    const rx = W - 58;
    g.beginPath();
    g.arc(rx, ty, 30, 0, Math.PI * 2);
    g.fillStyle = SEED_TINT[info.seed].bg;
    g.fill();
    g.strokeStyle = C.line;
    g.lineWidth = 1;
    g.stroke();
    seedPile(g, info.seed, rx - 21, ty - 23, 42);
    g.font = tf(700, 14);
    g.fillStyle = C.ink2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(seedName(info.seed), rx, ty + 46);
  }

  // the shot's verdict: a cream card dropping into the top of the frame
  if (info.shot && info.shot.age < 2.6) {
    const ta = info.shot.age;
    const k = Math.min(1, ta / 0.22) * Math.min(1, (2.6 - ta) / 0.4);
    const y = F.y + 14 + (1 - Math.min(1, ta / 0.22)) * -16;
    g.globalAlpha = a * k;
    const title = info.shot.title;
    const tagText = info.shot.tags.slice(0, 3).join(' · ');
    g.font = df(700, 22);
    const w1 = g.measureText(title).width;
    g.font = tf(600, 15);
    const w2 = g.measureText(tagText).width;
    const cw = Math.max(190, Math.min(W - 32, Math.max(w1, w2, 5 * 24) + 40));
    const chh = tagText ? 98 : 74;
    roundRect(g, W / 2 - cw / 2, y + 3, cw, chh, 16);
    g.fillStyle = C.shadowDeep;
    g.fill();
    roundRect(g, W / 2 - cw / 2, y, cw, chh, 16);
    g.fillStyle = C.card;
    g.fill();
    for (let i = 0; i < 5; i++) {
      star(g, W / 2 - 48 + i * 24, y + 23, 9.5);
      g.fillStyle = i < info.shot.stars ? C.gold : C.line;
      g.fill();
    }
    g.fillStyle = C.ink;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = df(700, 22);
    g.fillText(title, W / 2, y + 57);
    if (tagText) {
      g.fillStyle = C.moss;
      g.font = tf(600, 15);
      g.fillText(tagText, W / 2, y + 82);
    }
    g.globalAlpha = a;
  }

  // the shutter's flash: the screen goes to paper for a blink
  if (info.sinceShot < 0.16) {
    g.globalAlpha = a * (1 - info.sinceShot / 0.16) * 0.85;
    g.fillStyle = C.card;
    g.fillRect(0, 0, W, Hh);
  }
  g.restore();
}

/** The camera app's tap targets in logical screen px (for touch). */
export function cameraTargets(zoomMax: number): Array<{ action: 'shutter' | 'lower' | 'zoom'; zoom?: number; x: number; y: number; w: number; h: number }> {
  const out: Array<{ action: 'shutter' | 'lower' | 'zoom'; zoom?: number; x: number; y: number; w: number; h: number }> = [];
  const sh = CAMERA_KEYS.shutter;
  out.push({ action: 'shutter', x: sh.x - sh.r - 10, y: sh.y - sh.r - 10, w: (sh.r + 10) * 2, h: (sh.r + 10) * 2 });
  const dn = CAMERA_KEYS.done;
  out.push({ action: 'lower', x: dn.x - dn.r - 8, y: dn.y - dn.r - 8, w: (dn.r + 8) * 2, h: (dn.r + 8) * 2 });
  const stops = zoomStops(zoomMax);
  const zw = stops.length * CAMERA_KEYS.zoomGap;
  const zx = SCREEN_W / 2 - zw / 2;
  stops.forEach((z, i) => out.push({ action: 'zoom', zoom: z, x: zx + CAMERA_KEYS.zoomGap * i, y: CAMERA_KEYS.zoomY - 26, w: CAMERA_KEYS.zoomGap, h: 52 }));
  return out;
}

// ------------------------------------------------------------ the nameplate

/**
 * The paper tag beside a bird on your hand: a little luggage tag cut from
 * the sketchbook, tied to nothing, written by hand. `at` is the bird's head
 * on screen (CSS px); the tag hangs off to its right on a short pencil line.
 */
/** Leg-band colours by the words a band is described in ('green over white'). */
const BAND_WORDS: Record<string, string> = {
  red: '#c8423a', blue: '#2f6db5', green: '#3f8f4e', yellow: '#e0b53a', white: '#f1efe8', orange: '#e07b2e',
  black: '#2a2826', purple: '#6c4a9a', pink: '#d77fa1', silver: '#b9bcc2', aluminum: '#b9bcc2', aluminium: '#b9bcc2',
};

/** A band as the tag writes it: its number, and its colours top to bottom when the text names them ('Band 2851-03417, green over white'). */
export function bandParts(band: string): { code: string; colours: string[] } {
  const code = /(\d[\d-]{3,})/.exec(band)?.[1] ?? band.replace(/^band\s*/i, '').trim();
  const over = /([a-z]+)\s+over\s+([a-z]+)/i.exec(band);
  const colours = over ? [over[1]!, over[2]!].map((w) => BAND_WORDS[w.toLowerCase()]).filter((c): c is string => !!c) : [];
  return { code, colours: colours.length === 2 ? colours : [] };
}

/**
 * The paper tag beside the bird on your hand: its name (or what tells it
 * apart), how well it knows you, and its leg band once the banding station
 * has banded it (step 6: a banded bird is known anywhere, named or not).
 */
export function drawNameplate(g: CanvasRenderingContext2D, at: Pt, label: string, bond: Bond | null, alpha: number, scale: number, seed: number, band?: string | null): void {
  if (alpha <= 0.01) return;
  const r = prng(seed);
  g.save();
  g.globalAlpha = alpha;
  const named = bond === 'named';
  const size = (named ? 25 : 19) * scale;
  g.font = handFont(size);
  const tw = g.measureText(label).width;
  const pad = 14 * scale;
  const bp = band ? bandParts(band) : null;
  const chip = 6 * scale;
  g.font = handFont(11.5 * scale);
  const bandW = bp ? g.measureText(bp.code).width + (bp.colours.length ? chip * 2 + 6 * scale : 0) : 0;
  g.font = handFont(size);
  const w = Math.max(tw, bandW) + pad * 2 + 10 * scale;
  const sub = bp ? 14 * scale : bond && bond !== 'named' ? 13 * scale : 0;
  const h = size * 1.55 + sub;
  const ax = at.x + 46 * scale;
  const ay = at.y - 34 * scale;
  const tilt = (r() - 0.5) * 0.08 - 0.03;

  // the line from the bird to the tag
  pencilLine(g, at.x + 10 * scale, at.y - 4 * scale, ax + 3 * scale, ay + h * 0.5, seed + 3, { width: 1.1 * scale, color: 'rgba(59,56,52,0.55)', passes: 1, wobble: 1.2 * scale });

  g.translate(ax, ay);
  g.rotate(tilt);
  // the tag: a pointed end with a punched hole, cream card, a soft drop shadow
  const tip = 12 * scale;
  g.beginPath();
  g.moveTo(0, h / 2);
  g.lineTo(tip, 0);
  g.lineTo(w, 0);
  g.lineTo(w, h);
  g.lineTo(tip, h);
  g.closePath();
  g.shadowColor = 'rgba(40,30,20,0.28)';
  g.shadowBlur = 8 * scale;
  g.shadowOffsetY = 3 * scale;
  g.fillStyle = '#f6efdf';
  g.fill();
  g.shadowColor = 'transparent';
  // a faint paper tooth
  g.globalAlpha = alpha * 0.06;
  for (let i = 0; i < 40; i++) {
    g.fillStyle = r() < 0.5 ? '#000' : '#7a5c3a';
    g.fillRect(tip + r() * (w - tip), r() * h, 1.2 * scale, 1.2 * scale);
  }
  g.globalAlpha = alpha;
  // pencil edges, slightly overshooting
  const edge = { width: 1.1 * scale, color: 'rgba(59,56,52,0.8)', passes: 1, wobble: 0.6 * scale };
  pencilLine(g, tip, -1, w + 2 * scale, 0, seed + 5, edge);
  pencilLine(g, w, -2 * scale, w - 1, h + 2 * scale, seed + 6, edge);
  pencilLine(g, w + 1, h, tip - 1, h + 1, seed + 7, edge);
  pencilLine(g, tip, h + 1, -1, h / 2, seed + 8, edge);
  pencilLine(g, 0, h / 2 + 1, tip + 1, -1, seed + 9, edge);
  // the hole
  pencilEllipse(g, tip * 0.95, h / 2, 3 * scale, 3 * scale, seed + 11, { width: 1 * scale, color: 'rgba(59,56,52,0.7)', fill: 'rgba(120,100,80,0.18)' });
  // the words
  g.fillStyle = GRAPHITE;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = handFont(size);
  const ty = bp ? size * 1.55 * 0.56 : bond && bond !== 'named' ? h * 0.42 : h * 0.54;
  g.fillText(label, tip + pad * 0.6, ty);
  if (named) {
    // a little underline flourish under a name
    pencilLine(g, tip + pad * 0.6, ty + size * 0.48, tip + pad * 0.6 + tw * 0.9, ty + size * 0.44, seed + 13, { width: 1.2 * scale, color: 'rgba(168,68,47,0.75)', passes: 1, wobble: 0.8 * scale });
  }
  if (bp) {
    // the band: its two colours as little rings, then its number
    let x = tip + pad * 0.6;
    const y = h - 10 * scale;
    for (const c of bp.colours) {
      g.fillStyle = c;
      g.fillRect(x, y - chip * 0.55, chip, chip * 1.1);
      g.strokeStyle = 'rgba(59,56,52,0.7)';
      g.lineWidth = 0.8 * scale;
      g.strokeRect(x, y - chip * 0.55, chip, chip * 1.1);
      x += chip + 1.5 * scale;
    }
    if (bp.colours.length) x += 3 * scale;
    g.font = handFont(11.5 * scale);
    g.fillStyle = 'rgba(59,56,52,0.72)';
    g.fillText(bp.code, x, y);
  } else if (bond && !named) {
    g.font = handFont(11.5 * scale);
    g.fillStyle = 'rgba(59,56,52,0.6)';
    g.fillText(bond === 'familiar' ? 'back again' : 'a stranger', tip + pad * 0.6, h - 10 * scale);
  }
  g.restore();
}

// ------------------------------------------------------------ touch keys

/** A touch key drawn in pencil on the page: a loose circle with a glyph. */
export function drawTouchKey(g: CanvasRenderingContext2D, k: TouchKey, seed: number, scale: number, pressed = false): void {
  const cx = k.x + k.w / 2;
  const cy = k.y + k.h / 2;
  const r = Math.min(k.w, k.h) / 2 - 2;
  g.save();
  pencilEllipse(g, cx, cy, r, r * 0.97, seed, { width: 1.6 * scale, color: 'rgba(59,56,52,0.85)', fill: pressed ? 'rgba(59,56,52,0.18)' : 'rgba(246,239,223,0.72)' });
  g.strokeStyle = GRAPHITE;
  g.fillStyle = GRAPHITE;
  g.lineWidth = 1.8 * scale;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const u = r / 22;
  if (k.action === 'raise') {
    // a little camera
    g.strokeRect(cx - 11 * u, cy - 6 * u, 22 * u, 15 * u);
    g.beginPath();
    g.arc(cx, cy + 1.5 * u, 4.6 * u, 0, Math.PI * 2);
    g.moveTo(cx - 5 * u, cy - 6 * u);
    g.lineTo(cx - 3 * u, cy - 10 * u);
    g.lineTo(cx + 3 * u, cy - 10 * u);
    g.lineTo(cx + 5 * u, cy - 6 * u);
    g.stroke();
  } else if (k.action === 'lower') {
    g.beginPath();
    g.moveTo(cx - 8 * u, cy - 3 * u);
    g.lineTo(cx, cy + 5 * u);
    g.lineTo(cx + 8 * u, cy - 3 * u);
    g.stroke();
  } else if (k.action === 'shutter') {
    g.beginPath();
    g.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    g.fill();
  } else {
    g.font = handFont(15 * u);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(`${k.zoom ?? 1}×`, cx, cy + 1);
  }
  g.restore();
}
