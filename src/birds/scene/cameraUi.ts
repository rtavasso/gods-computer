// What the scene draws over the picture, on one 2D canvas the size of the
// window: the phone's camera app while it is raised (crisp phone chrome laid
// exactly over the 3D phone's screen), the paper tag beside a bird on your
// hand, and the touch keys, drawn as pencil marks on the page.
//
// The camera app is laid out in the phone's own logical pixels (390 × 844,
// the same as Avian), and mapped onto the projected screen by an affine
// transform from three of its corners, so it sits on the phone wherever the
// hand holds it.
import { C, H as SCREEN_H, W as SCREEN_W, tf } from '../avian/theme.ts';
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
  zoomY: FRAME.y + FRAME.h - 30,
  zoomGap: 46,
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

function star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
}

/**
 * Draw the camera app in logical screen px (the caller sets the transform).
 * The live picture itself is the 3D screen underneath; this lays the chrome
 * over it: dimmed bands outside the photo's frame, the top bar, the frame's
 * corner marks and focus box, zoom pills, the shutter and the thumbnail.
 */
export function drawCameraApp(g: CanvasRenderingContext2D, info: CameraInfo): void {
  const a = Math.max(0, Math.min(1, (info.raise - 0.82) / 0.18));
  if (a <= 0) return;
  g.save();
  g.globalAlpha = a;
  const W = SCREEN_W;
  const Hh = SCREEN_H;
  const F = FRAME;

  // outside the frame: the app's black bands (the top one a little see-through, like a real one)
  g.fillStyle = 'rgba(8,8,10,0.86)';
  g.fillRect(0, 0, W, F.y);
  g.fillStyle = 'rgba(8,8,10,0.95)';
  g.fillRect(0, F.y + F.h, W, Hh - F.y - F.h);

  // status-bar time and the top controls
  g.fillStyle = '#f5f3ee';
  g.font = tf(600, 15);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  // done (lower), as a chevron in a circle
  const dn = CAMERA_KEYS.done;
  g.strokeStyle = 'rgba(245,243,238,0.9)';
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.arc(dn.x, dn.y, dn.r - 4, 0, Math.PI * 2);
  g.globalAlpha = a * 0.35;
  g.fillStyle = '#000';
  g.fill();
  g.globalAlpha = a;
  g.beginPath();
  g.moveTo(dn.x - 7, dn.y - 3);
  g.lineTo(dn.x, dn.y + 4);
  g.lineTo(dn.x + 7, dn.y - 3);
  g.stroke();
  // mode label
  g.fillStyle = '#f5d46a';
  g.font = tf(700, 13);
  g.textAlign = 'center';
  g.fillText('PHOTO', W / 2, F.y + F.h + 30);
  g.fillStyle = 'rgba(245,243,238,0.55)';
  g.font = tf(600, 13);
  g.fillText(info.burst ? 'BURST' : 'PORTRAIT', W / 2 + 86, F.y + F.h + 30);
  g.fillText('VIDEO', W / 2 - 80, F.y + F.h + 30);
  // filter and product badges, top right
  let bx = W - 16;
  g.textAlign = 'right';
  const badge = (text: string, color: string): void => {
    g.font = tf(700, 12);
    const tw = g.measureText(text).width + 18;
    roundRect(g, bx - tw, 62, tw, 26, 13);
    g.fillStyle = color;
    g.fill();
    g.fillStyle = '#1a1916';
    g.textAlign = 'center';
    g.fillText(text, bx - tw / 2, 75.5);
    bx -= tw + 8;
  };
  if (info.filter) badge(info.filter, '#f5d46a');
  if (info.product) badge(info.productIn ? `${info.product} in frame` : `${info.product} not in shot`, info.productIn ? '#9fdc8c' : '#ffb38a');
  if (!info.filter && !info.product) {
    // a quiet flash-off glyph
    g.strokeStyle = 'rgba(245,243,238,0.85)';
    g.lineWidth = 2;
    const fx = W - 36;
    const fy = 76;
    g.beginPath();
    g.moveTo(fx + 3, fy - 10);
    g.lineTo(fx - 5, fy + 1);
    g.lineTo(fx + 1, fy + 1);
    g.lineTo(fx - 3, fy + 11);
    g.lineTo(fx + 6, fy - 2);
    g.lineTo(fx, fy - 2);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.moveTo(fx - 10, fy - 10);
    g.lineTo(fx + 10, fy + 10);
    g.stroke();
  }

  // the frame's corner marks (thin) and the rule-of-thirds grid (very faint)
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 1;
  for (let i = 1; i < 3; i++) {
    g.beginPath();
    g.moveTo(F.x + (F.w * i) / 3, F.y);
    g.lineTo(F.x + (F.w * i) / 3, F.y + F.h);
    g.moveTo(F.x, F.y + (F.h * i) / 3);
    g.lineTo(F.x + F.w, F.y + (F.h * i) / 3);
    g.stroke();
  }

  // focus box: settles in after the raise; jitters with the shake
  const fp = info.focus ?? { x: 0.5, y: 0.5 };
  const settle = Math.min(1, info.time / 0.45);
  const size = 84 * (1.35 - 0.35 * settle);
  const jx = info.shake * 6 * Math.sin(info.time * 31);
  const jy = info.shake * 6 * Math.cos(info.time * 27);
  const cx = F.x + F.w * fp.x + jx;
  const cy = F.y + F.h * fp.y + jy;
  g.strokeStyle = info.shake > 0.12 ? 'rgba(255,255,255,0.75)' : '#f5d46a';
  g.lineWidth = 1.6;
  const s2 = size / 2;
  const tick = 8;
  g.beginPath();
  g.rect(cx - s2, cy - s2, size, size);
  g.moveTo(cx, cy - s2);
  g.lineTo(cx, cy - s2 + tick);
  g.moveTo(cx, cy + s2);
  g.lineTo(cx, cy + s2 - tick);
  g.moveTo(cx - s2, cy);
  g.lineTo(cx - s2 + tick, cy);
  g.moveTo(cx + s2, cy);
  g.lineTo(cx + s2 - tick, cy);
  g.stroke();

  // steadying hint, in the frame's top edge
  if (info.shake > 0.12) {
    g.globalAlpha = a * Math.min(1, info.shake * 2);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(g, W / 2 - 54, F.y + 14, 108, 26, 13);
    g.fill();
    g.fillStyle = '#fff';
    g.font = tf(600, 13);
    g.textAlign = 'center';
    g.fillText('steadying…', W / 2, F.y + 27.5);
    g.globalAlpha = a;
  }

  // zoom pills, in a dark capsule at the frame's foot
  const stops = zoomStops(info.zoomMax);
  const zw = stops.length * CAMERA_KEYS.zoomGap;
  const zx = W / 2 - zw / 2;
  const zy = CAMERA_KEYS.zoomY;
  roundRect(g, zx - 4, zy - 20, zw + 8, 40, 20);
  g.fillStyle = 'rgba(0,0,0,0.38)';
  g.fill();
  let near = stops[0] ?? 1;
  for (const z of stops) if (Math.abs(z - info.zoom) < Math.abs(near - info.zoom)) near = z;
  stops.forEach((z, i) => {
    const px = zx + CAMERA_KEYS.zoomGap * (i + 0.5);
    const on = z === near;
    g.beginPath();
    g.arc(px, zy, on ? 17 : 13, 0, Math.PI * 2);
    g.fillStyle = on ? 'rgba(20,20,20,0.85)' : 'rgba(30,30,30,0.6)';
    g.fill();
    g.fillStyle = on ? '#f5d46a' : '#f5f3ee';
    g.font = tf(700, on ? 13 : 11);
    g.textAlign = 'center';
    const label = on ? `${info.zoom < 9.95 ? info.zoom.toFixed(1).replace(/\.0$/, '') : Math.round(info.zoom)}×` : `${z}`;
    g.fillText(label, px, zy + 0.5);
  });

  // the shutter
  const sh = CAMERA_KEYS.shutter;
  const press = info.sinceShot < 0.18 ? 1 - info.sinceShot / 0.18 : 0;
  g.beginPath();
  g.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2);
  g.strokeStyle = '#f5f3ee';
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.arc(sh.x, sh.y, sh.r - 7 - press * 4, 0, Math.PI * 2);
  g.fillStyle = '#f5f3ee';
  g.fill();

  // the thumbnail: your last photo, popping in after a shot
  const tx = 52;
  const ty = sh.y;
  const pop = info.sinceShot < 0.45 ? 1 + 0.25 * Math.sin((info.sinceShot / 0.45) * Math.PI) : 1;
  const tw = 46 * pop;
  const th = 46 * pop;
  roundRect(g, tx - tw / 2, ty - th / 2, tw, th, 9);
  g.save();
  g.clip();
  if (info.thumb) {
    const im = info.thumb as HTMLCanvasElement;
    const iw = im.width || 4;
    const ih = im.height || 5;
    const k = Math.max(tw / iw, th / ih);
    g.drawImage(info.thumb, tx - (iw * k) / 2, ty - (ih * k) / 2, iw * k, ih * k);
  } else {
    g.fillStyle = '#2b2a27';
    g.fillRect(tx - tw / 2, ty - th / 2, tw, th);
  }
  g.restore();
  roundRect(g, tx - tw / 2, ty - th / 2, tw, th, 9);
  g.strokeStyle = 'rgba(245,243,238,0.85)';
  g.lineWidth = 1.5;
  g.stroke();
  // flip-camera glyph, right
  const rx = W - 52;
  g.beginPath();
  g.arc(rx, ty, 22, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  g.fill();
  g.strokeStyle = '#f5f3ee';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(rx, ty, 9, 0.4, Math.PI * 1.6);
  g.stroke();
  g.beginPath();
  g.moveTo(rx + 5, ty - 10);
  g.lineTo(rx + 9, ty - 6);
  g.lineTo(rx + 4, ty - 3);
  g.stroke();

  // the shot's verdict: a card dropping into the top of the frame
  if (info.shot && info.shot.age < 2.6) {
    const t = info.shot.age;
    const k = Math.min(1, t / 0.22) * Math.min(1, (2.6 - t) / 0.4);
    const y = F.y + 12 + (1 - Math.min(1, t / 0.22)) * -16;
    g.globalAlpha = a * k;
    g.font = tf(700, 15);
    const title = info.shot.title;
    const tagText = info.shot.tags.slice(0, 3).join(' · ');
    g.font = tf(700, 15);
    const w1 = g.measureText(title).width;
    g.font = tf(500, 12);
    const w2 = g.measureText(tagText).width;
    const cw = Math.max(150, Math.min(W - 40, Math.max(w1, w2, 5 * 18) + 32));
    const chh = tagText ? 74 : 56;
    roundRect(g, W / 2 - cw / 2, y, cw, chh, 14);
    g.fillStyle = 'rgba(16,16,18,0.78)';
    g.fill();
    for (let i = 0; i < 5; i++) {
      star(g, W / 2 - 36 + i * 18, y + 18, 7);
      g.fillStyle = i < info.shot.stars ? C.gold : 'rgba(255,255,255,0.25)';
      g.fill();
    }
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = tf(700, 15);
    g.fillText(title, W / 2, y + 40);
    if (tagText) {
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.font = tf(500, 12);
      g.fillText(tagText, W / 2, y + 59);
    }
    g.globalAlpha = a;
  }

  // the shutter's blink across the whole screen
  if (info.sinceShot < 0.16) {
    g.globalAlpha = a * (1 - info.sinceShot / 0.16) * 0.9;
    g.fillStyle = '#000';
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
  stops.forEach((z, i) => out.push({ action: 'zoom', zoom: z, x: zx + CAMERA_KEYS.zoomGap * i, y: CAMERA_KEYS.zoomY - 22, w: CAMERA_KEYS.zoomGap, h: 44 }));
  return out;
}

// ------------------------------------------------------------ the nameplate

/**
 * The paper tag beside a bird on your hand: a little luggage tag cut from
 * the sketchbook, tied to nothing, written by hand. `at` is the bird's head
 * on screen (CSS px); the tag hangs off to its right on a short pencil line.
 */
export function drawNameplate(g: CanvasRenderingContext2D, at: Pt, label: string, bond: Bond | null, alpha: number, scale: number, seed: number): void {
  if (alpha <= 0.01) return;
  const r = prng(seed);
  g.save();
  g.globalAlpha = alpha;
  const named = bond === 'named';
  const size = (named ? 25 : 19) * scale;
  g.font = handFont(size);
  const tw = g.measureText(label).width;
  const pad = 14 * scale;
  const w = tw + pad * 2 + 10 * scale;
  const h = size * 1.55 + (bond && bond !== 'named' ? 13 * scale : 0);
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
  const ty = bond && bond !== 'named' ? h * 0.42 : h * 0.54;
  g.fillText(label, tip + pad * 0.6, ty);
  if (named) {
    // a little underline flourish under a name
    pencilLine(g, tip + pad * 0.6, ty + size * 0.48, tip + pad * 0.6 + tw * 0.9, ty + size * 0.44, seed + 13, { width: 1.2 * scale, color: 'rgba(168,68,47,0.75)', passes: 1, wobble: 0.8 * scale });
  } else if (bond) {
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
