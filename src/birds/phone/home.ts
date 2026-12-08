// The phone's home screen: a wallpaper that follows the in-game day (a wire
// with birds on it under a dawn, noon, dusk or night sky), the clock, a
// widget per app, the app icons with their unread badges, and the home bar.
// Drawn into its own canvas and only redrawn when something on it changes
// (the minute, a badge, a countdown second, a pressed icon); the wallpaper is
// cached per ten in-game minutes.

import type { G } from '../avian/draw.ts';
import { fillRR, rrectPath } from '../avian/draw.ts';
import { clock12, compact, money } from '../avian/format.ts';
import type { Ctx } from '../avian/icons.ts';
import type { AvianModel } from '../avian/model.ts';
import { C, df, mf, tf } from '../avian/theme.ts';
import type { PerchanceModel } from '../contract.ts';
import { fit, liveDot, perchedBird, wordmark } from '../perchance/draw.ts';
import { P, pd, pi } from '../perchance/theme.ts';
import { clockLeft } from '../perchance/words.ts';
import { drawStatusBar } from './status.ts';

export const W = 390;
export const H = 844;
/** The strip at the bottom the phone keeps for its home bar (tap it, or swipe up from it). */
export const GESTURE_H = 22;
/** How close to the middle a tap in that strip counts as a tap on the bar. */
export const BAR_HALF = 84;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HomeTile {
  id: string;
  rect: Rect;
  /** The app it opens. */
  app: 'avian' | 'perchance';
}

export const ICON = 62;
export const ICON_R = 15;
const MARGIN = 20;
const WIDGET_Y = 236;
const WIDGET_H = 158;
const ICONS_Y = 426;

/** Where the home screen's tappable things are, given whether Perchance is installed. */
export function homeLayout(installed: boolean): HomeTile[] {
  const tiles: HomeTile[] = [];
  const half = (W - MARGIN * 2 - 18) / 2;
  if (installed) {
    tiles.push({ id: 'widget:avian', app: 'avian', rect: { x: MARGIN, y: WIDGET_Y, w: half, h: WIDGET_H } });
    tiles.push({ id: 'widget:perchance', app: 'perchance', rect: { x: W - MARGIN - half, y: WIDGET_Y, w: half, h: WIDGET_H } });
  } else {
    tiles.push({ id: 'widget:avian', app: 'avian', rect: { x: MARGIN, y: WIDGET_Y, w: W - MARGIN * 2, h: WIDGET_H } });
  }
  tiles.push({ id: 'avian', app: 'avian', rect: iconRect(0) });
  if (installed) tiles.push({ id: 'perchance', app: 'perchance', rect: iconRect(1) });
  return tiles;
}

/** The icon in grid column i (its tile, without the label). */
export function iconRect(i: number): Rect {
  const cell = (W - MARGIN * 2) / 4;
  const cx = MARGIN + cell * i + cell / 2;
  return { x: cx - ICON / 2, y: ICONS_Y, w: ICON, h: ICON };
}

/** The tap area of an icon (tile and label). */
export function iconHit(r: Rect): Rect {
  return { x: r.x - 10, y: r.y - 6, w: r.w + 20, h: r.h + 30 };
}

// ---------------------------------------------------------------- what's on it

export interface HomeView {
  timeOfDay: number;
  day: number;
  installed: boolean;
  avian: AvianModel;
  perchance: PerchanceModel;
  /** The pressed tile's id, if any. */
  pressed: string | null;
  /** 0 … 1: how far the Perchance icon has popped in (1 once it's settled). */
  pop: number;
  /** Perchance installed and not opened yet (a dot before its name). */
  fresh: boolean;
}

export function avianUnread(m: AvianModel): number {
  return m.unread.home + m.unread.deals + m.unread.profile;
}

/** The soonest-closing open market on a cam you can bet on: yard seconds left and its title. */
export function nextClose(m: PerchanceModel): { left: number; title: string; cams: number } | null {
  let best: { left: number; title: string } | null = null;
  let cams = 0;
  for (const c of m.cams) {
    if (c.mine) continue;
    let any = false;
    for (const mk of c.markets) {
      if (mk.state !== 'open') continue;
      any = true;
      if (!best || mk.closesIn < best.left) best = { left: mk.closesIn, title: mk.kind === 'first' ? 'First visitor' : mk.title };
    }
    if (any) cams++;
  }
  return best ? { ...best, cams } : null;
}

/** Everything the home screen shows, as a string: it redraws only when this changes. */
export function homeKey(v: HomeView): string {
  const nc = nextClose(v.perchance);
  const open = v.perchance.bets.filter((b) => b.state === 'open').length;
  const reach = v.avian.reach ? Math.round((v.avian.followers / Math.max(1, v.avian.reach.tam)) * 200) : -1;
  return [
    Math.floor(v.timeOfDay / 60),
    v.day,
    v.installed ? 1 : 0,
    v.pressed ?? '',
    v.pop.toFixed(3),
    v.fresh ? 1 : 0,
    compact(v.avian.followers),
    avianUnread(v.avian),
    reach,
    v.avian.overnight && v.avian.overnight.day === v.day ? v.avian.overnight.followers : -1,
    v.perchance.unread,
    v.perchance.live ? 1 : 0,
    nc ? `${Math.ceil(nc.left)}|${nc.title}|${nc.cams}` : '-',
    open,
    Math.round(v.perchance.money),
  ].join(',');
}

// ---------------------------------------------------------------- the wallpaper

interface Sky {
  top: [number, number, number];
  mid: [number, number, number];
  low: [number, number, number];
  far: [number, number, number];
  near: [number, number, number];
  wire: [number, number, number];
  glow: number;
}

function hex(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const NIGHT: Sky = { top: hex('#0a1322'), mid: hex('#17243b'), low: hex('#2d3a58'), far: hex('#1a2233'), near: hex('#0f141d'), wire: hex('#070a0f'), glow: 0.18 };
const DAWN: Sky = { top: hex('#27406c'), mid: hex('#b9787a'), low: hex('#f3b783'), far: hex('#5e5466'), near: hex('#35303e'), wire: hex('#221d27'), glow: 0.9 };
const MORNING: Sky = { top: hex('#4f8cc2'), mid: hex('#a9c9dc'), low: hex('#f2e2c4'), far: hex('#8ea08f'), near: hex('#5f7a66'), wire: hex('#2c3830'), glow: 0.6 };
const NOON: Sky = { top: hex('#4a8fcb'), mid: hex('#94c3e0'), low: hex('#dfeee6'), far: hex('#86a492'), near: hex('#577563'), wire: hex('#27352d'), glow: 0.4 };
const DUSK: Sky = { top: hex('#262a56'), mid: hex('#a05470'), low: hex('#f2955a'), far: hex('#4a3a52'), near: hex('#2a2234'), wire: hex('#17121d'), glow: 1 };

const KEYS: [number, Sky][] = [
  [0, NIGHT],
  [5, NIGHT],
  [6.5, DAWN],
  [9, MORNING],
  [13, NOON],
  [17, NOON],
  [19, DUSK],
  [20.6, NIGHT],
  [24, NIGHT],
];

function mix3(a: [number, number, number], b: [number, number, number], u: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

function rgb(c: [number, number, number], a = 1): string {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
}

/** The sky at an hour (0 … 24), blended between the keyframes. */
export function skyAt(hour: number): Sky {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [h0, a] = KEYS[i] as [number, Sky];
    const [h1, b] = KEYS[i + 1] as [number, Sky];
    if (h >= h0 && h <= h1) {
      const u = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
      const s = u * u * (3 - 2 * u);
      return {
        top: mix3(a.top, b.top, s),
        mid: mix3(a.mid, b.mid, s),
        low: mix3(a.low, b.low, s),
        far: mix3(a.far, b.far, s),
        near: mix3(a.near, b.near, s),
        wire: mix3(a.wire, b.wire, s),
        glow: a.glow + (b.glow - a.glow) * s,
      };
    }
  }
  return NIGHT;
}

/** A small deterministic noise source for the wallpaper's grain and stars. */
function lcg(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Paint the wallpaper for an hour into ctx (logical px). */
export function paintWallpaper(ctx: Ctx, hour: number): void {
  const sky = skyAt(hour);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgb(sky.top));
  g.addColorStop(0.5, rgb(sky.mid));
  g.addColorStop(0.74, rgb(sky.low));
  g.addColorStop(1, rgb(sky.low));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const rand = lcg(97);
  const night = hour < 5.6 || hour > 20.2;
  // Stars at night, faint.
  if (night) {
    for (let i = 0; i < 90; i++) {
      const x = rand() * W;
      const y = rand() * H * 0.62;
      const r = rand() < 0.1 ? 1.2 : 0.7;
      ctx.fillStyle = `rgba(255,250,235,${0.25 + rand() * 0.5})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // The sun (or the moon) and its glow, low and to the right.
  const dayU = Math.max(0, Math.min(1, (hour - 6) / 13.5));
  // It keeps low, near the hills, clear of the clock and the widgets.
  const sx = night ? W * 0.8 : W * (0.86 - dayU * 0.66);
  const sy = night ? H * 0.635 : H * (0.69 - Math.sin(dayU * Math.PI) * 0.07);
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 230);
  glow.addColorStop(0, `rgba(255,236,200,${0.55 * sky.glow})`);
  glow.addColorStop(1, 'rgba(255,236,200,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.beginPath();
  ctx.arc(sx, sy, night ? 15 : 22, 0, Math.PI * 2);
  ctx.fillStyle = night ? 'rgba(246,240,222,0.92)' : `rgba(255,244,222,${0.6 + sky.glow * 0.35})`;
  ctx.fill();
  if (night) {
    ctx.beginPath();
    ctx.arc(sx + 6, sy - 4, 13.5, 0, Math.PI * 2);
    ctx.fillStyle = rgb(sky.top);
    ctx.fill();
  }
  // Far hills and a near hedge line.
  hills(ctx, H * 0.69, 34, 5, rgb(sky.far), 11);
  hills(ctx, H * 0.77, 26, 9, rgb(sky.near), 23);
  ctx.fillStyle = rgb(sky.near);
  ctx.fillRect(0, H * 0.8, W, H * 0.2);
  // A grain of pencil strokes so it never reads as a flat gradient.
  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = night ? '#ffffff' : '#2a1d10';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 260; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const l = 6 + rand() * 12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + l * 0.86, y - l * 0.5);
    ctx.stroke();
  }
  ctx.restore();
  // The wire, sagging, with its birds.
  const wire = rgb(sky.wire);
  const y0 = H * 0.645;
  const sag = 26;
  const wy = (x: number): number => y0 + sag * (1 - ((2 * x) / W - 1) ** 2) - x * 0.03;
  ctx.strokeStyle = wire;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = -4; x <= W + 4; x += 6) {
    if (x === -4) ctx.moveTo(x, wy(x));
    else ctx.lineTo(x, wy(x));
  }
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  for (let x = -4; x <= W + 4; x += 6) {
    const y = wy(x) + 22 + Math.sin(x / 70) * 2;
    if (x === -4) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (const [bx, s, flip] of [
    [118, 15, false],
    [146, 13, true],
    [262, 16, false],
    [338, 12, false],
  ] as [number, number, boolean][]) {
    ctx.save();
    ctx.translate(bx, wy(bx) + 0.5);
    if (flip) ctx.scale(-1, 1);
    perchedBird(ctx, 0, 0, s, wire);
    ctx.restore();
  }
  // A soft dark band at the top so the status bar and clock always read.
  const shade = ctx.createLinearGradient(0, 0, 0, 220);
  shade.addColorStop(0, 'rgba(0,0,0,0.22)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, 220);
}

function hills(ctx: Ctx, base: number, amp: number, bumps: number, color: string, seed: number): void {
  const rand = lcg(seed);
  const ph = rand() * 6.28;
  const ph2 = rand() * 6.28;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) {
    const y = base - amp * (0.5 + 0.35 * Math.sin((x / W) * bumps + ph) + 0.15 * Math.sin((x / W) * bumps * 2.7 + ph2));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------- icons

/** Avian's app icon: cream paper, a moss italic a, an ember seed. */
export function avianIcon(g: G, x: number, y: number, s: number): void {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath();
  rrectPath(ctx, x, y, s, s, s * 0.24);
  ctx.clip();
  const gr = ctx.createLinearGradient(x, y, x, y + s);
  gr.addColorStop(0, '#fbf6ea');
  gr.addColorStop(1, C.bgDeep);
  ctx.fillStyle = gr;
  ctx.fillRect(x, y, s, s);
  const font = mf(s * 0.78);
  fit(g, 'a', x + s * 0.47, y + s * 0.72, s * 0.8, font, C.mossDeep, 'center');
  // The seed, where Avian's wordmark puts it.
  ctx.translate(x + s * 0.7, y + s * 0.26);
  ctx.rotate(0.55);
  ctx.fillStyle = C.ember;
  const k = s * 0.62;
  ctx.beginPath();
  ctx.moveTo(0, -k * 0.16);
  ctx.bezierCurveTo(k * 0.11, -k * 0.09, k * 0.1, k * 0.08, 0, k * 0.13);
  ctx.bezierCurveTo(-k * 0.1, k * 0.08, -k * 0.11, -k * 0.09, 0, -k * 0.16);
  ctx.fill();
  ctx.restore();
}

/** Perchance's app icon: near black, a lime italic P with a bird perched on it. */
export function perchanceIcon(g: G, x: number, y: number, s: number): void {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath();
  rrectPath(ctx, x, y, s, s, s * 0.24);
  ctx.clip();
  const gr = ctx.createLinearGradient(x, y, x + s, y + s);
  gr.addColorStop(0, '#1b2420');
  gr.addColorStop(1, P.bgDeep);
  ctx.fillStyle = gr;
  ctx.fillRect(x, y, s, s);
  // A lime glow under the P.
  const glow = ctx.createRadialGradient(x + s * 0.5, y + s * 0.62, 2, x + s * 0.5, y + s * 0.62, s * 0.6);
  glow.addColorStop(0, 'rgba(201,242,63,0.22)');
  glow.addColorStop(1, 'rgba(201,242,63,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, s, s);
  fit(g, 'P', x + s * 0.47, y + s * 0.83, s * 0.8, pi(s * 0.78), P.lime, 'center');
  perchedBird(ctx, x + s * 0.47, y + s * 0.27, s * 0.34, P.lime);
  ctx.restore();
}

export function appIcon(g: G, app: 'avian' | 'perchance', x: number, y: number, s: number): void {
  if (app === 'avian') avianIcon(g, x, y, s);
  else perchanceIcon(g, x, y, s);
}

/** A red count badge at an icon's top right corner. */
export function iconBadge(g: G, n: number, cx: number, cy: number): void {
  if (n <= 0) return;
  const { ctx } = g;
  const label = n > 99 ? '99+' : String(n);
  const font = tf(700, 13);
  const w = Math.max(22, g.text.width(label, font) + 12);
  fillRR(ctx, cx - w / 2, cy - 11, w, 22, 11, '#f0402e');
  fit(g, label, cx, cy + 4.6, w - 6, font, '#ffffff', 'center');
}

// ---------------------------------------------------------------- drawing

function partOfDay(t: number): string {
  const h = t / 3600;
  if (h < 5) return 'Night';
  if (h < 8) return 'Dawn';
  if (h < 12) return 'Morning';
  if (h < 17) return 'Afternoon';
  if (h < 20.5) return 'Evening';
  return 'Night';
}

function glass(ctx: Ctx, r: Rect, radius: number, tint = 'rgba(14,20,18,0.34)'): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  fillRR(ctx, r.x, r.y, r.w, r.h, radius, tint);
  ctx.restore();
  ctx.beginPath();
  rrectPath(ctx, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function pressedScale(ctx: Ctx, r: Rect, on: boolean): void {
  if (!on) return;
  ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
  ctx.scale(0.95, 0.95);
  ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
}

function avianWidget(g: G, r: Rect, v: HomeView, wide: boolean): void {
  const { ctx } = g;
  const m = v.avian;
  glass(ctx, r, 24, 'rgba(250,244,230,0.96)');
  const x = r.x + 16;
  avianIcon(g, x, r.y + 14, 22);
  fit(g, 'Avian', x + 30, r.y + 30, r.w - 60, tf(700, 14), C.ink2);
  const inner = r.w - 32;
  fit(g, compact(m.followers), x, r.y + 84, wide ? inner * 0.55 : inner, df(650, 40), C.ink);
  fit(g, m.followers === 1 ? 'follower' : 'followers', x, r.y + 104, wide ? inner * 0.55 : inner, tf(600, 13), C.ink2);
  const over = m.overnight && m.overnight.day === v.day && m.overnight.followers > 0 ? m.overnight : null;
  const unread = avianUnread(m);
  const line = over ? `+${compact(over.followers)} overnight` : unread > 0 ? `${unread} new` : '';
  if (line) fit(g, line, x, r.y + 132, wide ? inner * 0.55 : inner, tf(700, 13), C.moss);
  if (m.reach && m.reach.tam > 0) {
    const u = Math.max(0, Math.min(1, m.followers / m.reach.tam));
    const bx = wide ? r.x + r.w * 0.6 : x;
    const bw = wide ? r.w * 0.4 - 16 : inner;
    const by = wide ? r.y + 96 : r.y + 140;
    if (wide) {
      fit(g, 'Reach', bx, by - 34, bw, tf(700, 12.5), C.ink2);
      fit(g, `${compact(m.followers)} of ${compact(m.reach.tam)}`, bx, by - 14, bw, tf(600, 13), C.ink);
    }
    fillRR(ctx, bx, by, bw, 5, 2.5, C.lineSoft);
    fillRR(ctx, bx, by, Math.max(5, bw * u), 5, 2.5, u >= 0.8 ? C.gold : C.moss);
    if (!wide && !line) fit(g, `Reach ${Math.round(u * 100)}%`, x, r.y + 132, inner, tf(700, 13), C.ink2);
  }
}

function perchanceWidget(g: G, r: Rect, v: HomeView): void {
  const { ctx } = g;
  const m = v.perchance;
  glass(ctx, r, 24, 'rgba(13,17,16,0.97)');
  const x = r.x + 16;
  const inner = r.w - 32;
  wordmark(g, x, r.y + 32, 17);
  if (m.live) {
    liveDot(ctx, r.x + r.w - 46, r.y + 25, 3.5, 0.35);
    fit(g, 'LIVE', r.x + r.w - 16, r.y + 30.5, 34, pd(800, 13), P.live, 'right');
  }
  const nc = m.live ? nextClose(m) : null;
  if (nc) {
    fit(g, clockLeft(nc.left), x, r.y + 86, inner, pd(800, 44), P.lime);
    fit(g, `${nc.title} closes`, x, r.y + 106, inner, pd(600, 15), P.ink2);
  } else {
    fit(g, m.live ? 'Riding' : 'Closed', x, r.y + 86, inner, pd(800, 40), P.ink);
    fit(g, m.live ? 'Waiting on the birds' : 'Back at dawn', x, r.y + 106, inner, pd(600, 15), P.ink2);
  }
  const open = m.bets.filter((b) => b.state === 'open').length;
  const foot = open > 0 ? `${open} bet${open === 1 ? '' : 's'} riding · ${money(m.money)}` : money(m.money);
  ctx.fillStyle = P.line;
  ctx.fillRect(x, r.y + 120, inner, 1);
  fit(g, foot, x, r.y + 143, inner, pd(800, 15), open > 0 ? P.ink : P.ink2);
}

/** Draw the home screen into ctx (logical px; the caller sets the scale). */
export function drawHome(g: G, wallpaper: CanvasImageSource | null, v: HomeView): void {
  const { ctx } = g;
  if (wallpaper) ctx.drawImage(wallpaper, 0, 0, W, H);
  else paintWallpaper(ctx, v.timeOfDay / 3600);
  drawStatusBar(g, v.timeOfDay, '#ffffff', 'rgba(255,255,255,0.45)', '#ff6a58');
  // The clock.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 14;
  fit(g, `Day ${v.day} · ${partOfDay(v.timeOfDay)}`, W / 2, 96, W - 80, tf(650, 17), 'rgba(255,255,255,0.9)', 'center');
  fit(g, clock12(v.timeOfDay), W / 2, 196, W - 60, df(600, 96), '#ffffff', 'center');
  ctx.restore();
  // Widgets and icons.
  for (const t of homeLayout(v.installed)) {
    const pressed = v.pressed === t.id;
    ctx.save();
    if (t.id === 'widget:avian') {
      pressedScale(ctx, t.rect, pressed);
      avianWidget(g, t.rect, v, !v.installed);
    } else if (t.id === 'widget:perchance') {
      pressedScale(ctx, t.rect, pressed);
      ctx.globalAlpha = Math.min(1, v.pop * 1.4);
      perchanceWidget(g, t.rect, v);
    } else {
      const r = t.rect;
      const k = t.app === 'perchance' ? popScale(v.pop) : 1;
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.scale(k, k);
      ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      fillRR(ctx, r.x, r.y, r.w, r.h, ICON_R, 'rgba(0,0,0,0.2)');
      ctx.restore();
      appIcon(g, t.app, r.x, r.y, r.w);
      if (pressed) fillRR(ctx, r.x, r.y, r.w, r.h, ICON_R, 'rgba(0,0,0,0.28)');
      const n = t.app === 'avian' ? avianUnread(v.avian) : v.perchance.unread;
      iconBadge(g, n, r.x + r.w - 4, r.y + 4);
      const label = t.app === 'avian' ? 'Avian' : 'Perchance';
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 6;
      const fresh = t.app === 'perchance' && v.fresh;
      const lw = fit(g, label, r.x + r.w / 2 + (fresh ? 5 : 0), r.y + r.h + 18, r.w + 22 - (fresh ? 10 : 0), tf(600, 12.5), '#ffffff', 'center');
      ctx.restore();
      if (fresh) {
        ctx.beginPath();
        ctx.arc(r.x + r.w / 2 + 5 - lw / 2 - 7, r.y + r.h + 13.6, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = '#5fb0ff';
        ctx.fill();
      }
    }
    ctx.restore();
  }
  fillRR(ctx, W / 2 - 67, H - 9, 134, 5, 2.5, 'rgba(255,255,255,0.86)');
}

/** The Perchance icon's pop-in: from nothing, a little past full, then settled. */
export function popScale(u: number): number {
  if (u >= 1) return 1;
  if (u <= 0) return 0;
  const c = 1.9;
  const t = u - 1;
  return 1 + (c + 1) * t * t * t + c * t * t;
}
