// The phone in the hand: a home screen with its apps (Avian always,
// Perchance once it has installed itself), drawn on one canvas that is the
// phone screen's texture (contract.ts PhoneOs). It opens on Avian, so play
// that never leaves Avian is unchanged.
//
// Each app draws into its own canvas; the phone composes them: an app
// zooms out of its icon when opened and shrinks back into it when you swipe
// up from the bottom edge (the card follows your finger) or tap the home
// bar. Bets that settle while you're elsewhere arrive as banners. Cheap per
// frame: nothing is composed unless an app redrew, the home screen changed
// or something is moving.

import type { G } from '../avian/draw.ts';
import { fillRR, rrectPath } from '../avian/draw.ts';
import { createAvianApp, type AvianApp, type HitTarget } from '../avian/app.ts';
import { loadAvianFonts } from '../avian/fonts.ts';
import type { Ctx } from '../avian/icons.ts';
import type { AvianAction, AvianModel } from '../avian/model.ts';
import { TextKit, type Measurer } from '../avian/text.ts';
import { tf } from '../avian/theme.ts';
import type { PerchanceAction, PerchanceModel, PhoneAppId, PhoneOs, PhoneOsOptions } from '../contract.ts';
import { createPerchanceApp, type PerchanceApp } from '../perchance/app.ts';
import { fit } from '../perchance/draw.ts';
import { loadPerchanceFonts } from '../perchance/fonts.ts';
import {
  BAR_HALF, GESTURE_H, H, ICON_R, W, appIcon, drawHome, homeKey, homeLayout, iconHit, iconRect, paintWallpaper, type HomeTile, type HomeView, type Rect,
} from './home.ts';

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type AppId = 'avian' | 'perchance';

export interface PhoneOsMoreOptions extends PhoneOsOptions {
  /** Makes each canvas the phone draws into (tests pass stubs); by default a new <canvas>. */
  makeCanvas?: () => AnyCanvas;
}

/** The phone, with what the dev page and tests reach for beyond the contract. */
export interface PhoneOsFull extends PhoneOs {
  /** The Perchance app inside (dev tools and tests drive it directly). */
  readonly perchance: PerchanceApp;
  /** Something is moving (an app opening or closing, a swipe, a banner): keep the frames coming. */
  readonly busy: boolean;
  /** The banner showing, if any (tests). */
  readonly banner: { head: string; sub: string } | null;
}

const OPEN_S = 0.36;
const CLOSE_S = 0.34;
const SWAP_S = 0.3;
const BANNER_S = 4.2;
const BANNER_H = 78;
const POP_S = 0.7;
const SLOP = 8;
/** How far up (px) a swipe from the bottom edge has to come to go home. */
const SWIPE_HOME = 56;
/** Corner radius of an app card while it's smaller than the screen. */
const CARD_R = 42;
/** How much the home screen is zoomed behind an open app. */
const HOME_ZOOM = 0.12;

interface Banner {
  head: string;
  sub: string;
  at: number;
}

type Trans =
  | { kind: 'in'; app: AppId; t0: number }
  | { kind: 'out'; app: AppId; t0: number; from: Rect; fromR: number; fromZoom: number }
  | { kind: 'back'; app: AppId; t0: number; from: Rect; fromR: number; fromZoom: number }
  | { kind: 'swap'; app: AppId; prev: AppId; t0: number };

interface Pointer {
  region: 'home' | 'app' | 'gesture' | 'banner' | 'none';
  sx: number;
  sy: number;
  tile: HomeTile | null;
  moved: boolean;
}

interface Drag {
  sx: number;
  sy: number;
  x: number;
  y: number;
  /** Recent velocity, px per ms (negative is up). */
  vy: number;
  lastY: number;
  lastT: number;
}

function ease(u: number): number {
  const v = Math.max(0, Math.min(1, u));
  return 1 - (1 - v) ** 3;
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function lerpRect(a: Rect, b: Rect, u: number): Rect {
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), w: lerp(a.w, b.w, u), h: lerp(a.h, b.h, u) };
}

const FULL: Rect = { x: 0, y: 0, w: W, h: H };

function newCanvas(): AnyCanvas {
  return document.createElement('canvas');
}

export function createPhoneOs(opts: PhoneOsMoreOptions): PhoneOsFull {
  const scale = opts.scale ?? 2;
  const clock = opts.clock ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const make = opts.makeCanvas ?? newCanvas;
  const sized = (c: AnyCanvas): AnyCanvas => {
    c.width = Math.round(W * scale);
    c.height = Math.round(H * scale);
    return c;
  };
  const canvas = sized(make());
  const ctx = canvas.getContext('2d') as unknown as Ctx;
  const homeCanvas = sized(make());
  const hctx = homeCanvas.getContext('2d') as unknown as Ctx;
  // The wallpaper is cached at half the pixels (it's soft anyway).
  const wallCanvas = make();
  wallCanvas.width = Math.round(W * Math.max(1, scale / 2));
  wallCanvas.height = Math.round(H * Math.max(1, scale / 2));
  const wctx = wallCanvas.getContext('2d') as unknown as Ctx;
  const text = new TextKit(hctx as unknown as Measurer);

  const avian: AvianApp = createAvianApp({ images: opts.images, scale, canvas: sized(make()), clock });
  const perchance: PerchanceApp = createPerchanceApp({ images: opts.images, scale, canvas: sized(make()), clock });
  const appCanvas = (a: AppId): AnyCanvas => (a === 'avian' ? avian.canvas : perchance.canvas);

  let t = 0;
  let app: PhoneAppId = 'avian';
  let active = true;
  let trans: Trans | null = null;
  let drag: Drag | null = null;
  let pointer: Pointer | null = null;
  let pressed: string | null = null;
  let banner: Banner | null = null;
  const queue: { head: string; sub: string }[] = [];
  let models: { avian: AvianModel; perchance: PerchanceModel } | null = null;
  let installedSeen: boolean | null = null;
  let popAt = -1;
  let fresh = false;
  let lastHomeKey = '';
  let wallKey = -1;
  let dirty = true;
  let fontsReady = false;

  void Promise.all([loadAvianFonts(), loadPerchanceFonts()]).then(() => {
    fontsReady = true;
    text.clear();
    lastHomeKey = '';
    dirty = true;
  });

  // ---------------------------------------------------------------- which app shows

  function installed(): boolean {
    return !!models?.perchance.installed;
  }

  function iconOf(a: AppId): Rect {
    return iconRect(a === 'avian' ? 0 : 1);
  }

  /** The app in front (opening, open, or being swiped), or null on the home screen. */
  function front(): AppId | null {
    if (drag && app !== 'home') return app;
    if (trans) return trans.app;
    return app === 'home' ? null : app;
  }

  function syncActive(): void {
    const target = active && !(trans && trans.kind === 'out') ? (app === 'home' ? null : app) : null;
    avian.setActive(target === 'avian');
    perchance.setActive(target === 'perchance');
  }

  function openApp(a: AppId, how: 'zoom' | 'swap' | 'now' = 'zoom', force = false): void {
    if (a === 'perchance' && models && !installed() && !force) return;
    if (a === 'perchance') fresh = false;
    drag = null;
    if (app === a && !trans) return;
    const prev = app;
    app = a;
    if (how === 'now' || !active) trans = null;
    else if (how === 'swap' && prev !== 'home') trans = { kind: 'swap', app: a, prev: prev as AppId, t0: t };
    else trans = { kind: 'in', app: a, t0: t };
    syncActive();
    dirty = true;
  }

  function goHome(how: 'zoom' | 'now' = 'zoom', from?: { rect: Rect; r: number; zoom: number }): void {
    const a = front();
    pointer = null;
    pressed = null;
    drag = null;
    if (app === 'home' && !trans) return;
    app = 'home';
    if (a && how === 'zoom' && active) {
      const cur = trans && trans.kind === 'in' ? ease((t - trans.t0) / OPEN_S) : 1;
      trans = {
        kind: 'out',
        app: a,
        t0: t,
        from: from?.rect ?? lerpRect(iconOf(a), FULL, cur),
        fromR: from?.r ?? lerp(ICON_R, 0, cur),
        fromZoom: from?.zoom ?? HOME_ZOOM * cur,
      };
    } else trans = null;
    syncActive();
    dirty = true;
  }

  // ---------------------------------------------------------------- update

  function takeInstall(m: PerchanceModel): void {
    if (installedSeen === null) {
      installedSeen = m.installed;
      return;
    }
    if (m.installed && !installedSeen) {
      popAt = t;
      fresh = true;
      queue.push({ head: 'Perchance is on your phone', sub: 'Know your birds? The crowd doesn’t.' });
    }
    installedSeen = m.installed;
  }

  function homeView(): HomeView | null {
    if (!models) return null;
    const pop = !installed() ? 0 : popAt < 0 ? 1 : Math.min(1, (t - popAt) / POP_S);
    return {
      timeOfDay: models.avian.timeOfDay ?? models.perchance.timeOfDay,
      day: models.avian.day ?? models.perchance.day,
      installed: installed(),
      avian: models.avian,
      perchance: models.perchance,
      pressed,
      pop,
      fresh,
    };
  }

  function homeShowing(): boolean {
    return app === 'home' || !!trans && trans.kind !== 'swap' || !!drag;
  }

  function g(c: Ctx): G {
    return { ctx: c, text, images: opts.images, t, missing: () => {}, tick: () => {} };
  }

  function refreshHome(): boolean {
    const v = homeView();
    if (!v) return false;
    const wk = Math.floor(v.timeOfDay / 600);
    let changed = false;
    if (wk !== wallKey) {
      wallKey = wk;
      const k = wallCanvas.width / W;
      wctx.setTransform(k, 0, 0, k, 0, 0);
      paintWallpaper(wctx, (wk * 600 + 300) / 3600);
      changed = true;
    }
    const key = homeKey(v) + (fontsReady ? '' : '~');
    if (key !== lastHomeKey || changed) {
      lastHomeKey = key;
      hctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawHome(g(hctx), wallCanvas as unknown as CanvasImageSource, v);
      return true;
    }
    return false;
  }

  function update(m: { avian: AvianModel; perchance: PerchanceModel }, dt: number): boolean {
    const step = Math.max(0, Math.min(dt, 0.25));
    models = m;
    takeInstall(m.perchance);
    if (app === 'perchance' && !m.perchance.installed) goHome('now');
    if (trans && trans.app === 'perchance' && !m.perchance.installed) trans = null;
    syncActive();
    const avDrew = avian.update(m.avian, step);
    const pDrew = perchance.update(m.perchance, step);
    for (const n of perchance.takeNotices()) queue.push({ head: n.head, sub: n.sub });
    if (!active) return false;
    t += step;
    // Moving things.
    if (trans) {
      dirty = true;
      const dur = trans.kind === 'in' ? OPEN_S : trans.kind === 'swap' ? SWAP_S : CLOSE_S;
      if (t - trans.t0 >= dur) {
        trans = null;
        syncActive();
      }
    }
    if (drag) dirty = true;
    if (popAt >= 0 && t - popAt <= POP_S + 0.1) dirty = true;
    if (!banner && queue.length > 0 && !trans && !drag) {
      const next = queue.shift() as { head: string; sub: string };
      // Perchance in front shows its own toasts.
      if (app !== 'perchance') banner = { ...next, at: t };
    }
    if (banner) {
      dirty = true;
      if (t - banner.at > BANNER_S + 0.4) banner = null;
    }
    // What's drawn under it all.
    const f = front();
    if (f === 'avian' && avDrew) dirty = true;
    if (f === 'perchance' && pDrew) dirty = true;
    if (trans?.kind === 'swap' && (trans.prev === 'avian' ? avDrew : pDrew)) dirty = true;
    if (homeShowing() && refreshHome()) dirty = true;
    if (!dirty) return false;
    compose();
    dirty = false;
    return true;
  }

  // ---------------------------------------------------------------- composing

  function drawHomeLayer(zoom: number, dark: number, about: Rect): void {
    const cx = about.x + about.w / 2;
    const cy = about.y + about.h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 + zoom, 1 + zoom);
    ctx.translate(-cx, -cy);
    ctx.drawImage(homeCanvas as unknown as CanvasImageSource, 0, 0, W, H);
    ctx.restore();
    if (dark > 0) {
      ctx.fillStyle = `rgba(0,0,0,${dark})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawCard(a: AppId, r: Rect, radius: number, iconAlpha: number, alpha = 1): void {
    if (r.w < 1 || r.h < 1) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (radius > 0.5) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 10;
      fillRR(ctx, r.x, r.y, r.w, r.h, radius, 'rgba(0,0,0,0.5)');
      ctx.restore();
      ctx.beginPath();
      rrectPath(ctx, r.x, r.y, r.w, r.h, radius);
      ctx.clip();
    }
    ctx.drawImage(appCanvas(a) as unknown as CanvasImageSource, r.x, r.y, r.w, r.h);
    if (iconAlpha > 0) {
      ctx.globalAlpha = alpha * Math.min(1, iconAlpha);
      const s = Math.max(r.w, r.h);
      appIcon(g(ctx), a, r.x + (r.w - s) / 2, r.y + (r.h - s) / 2, s);
    }
    ctx.restore();
  }

  function dragRect(d: Drag): { rect: Rect; r: number; zoom: number; p: number } {
    const up = Math.max(0, d.sy - d.y);
    const p = Math.min(1, up / (H * 0.55));
    const s = 1 - 0.5 * p;
    const cx = W / 2 + (d.x - d.sx) * 0.4;
    const cy = H / 2 - up * 0.42 + (H * (1 - s)) / 2 - (H * (1 - s)) * 0.08;
    return { rect: { x: cx - (W * s) / 2, y: cy - (H * s) / 2, w: W * s, h: H * s }, r: Math.min(CARD_R, p * 160), zoom: HOME_ZOOM * (1 - p), p };
  }

  function compose(): void {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    if (drag && app !== 'home') {
      const a = app;
      const d = dragRect(drag);
      drawHomeLayer(d.zoom, 0.4 * (1 - d.p), iconOf(a));
      drawCard(a, d.rect, d.r, 0);
    } else if (trans) {
      const tr = trans;
      if (tr.kind === 'in') {
        const e = ease((t - tr.t0) / OPEN_S);
        drawHomeLayer(HOME_ZOOM * e, 0.4 * e, iconOf(tr.app));
        drawCard(tr.app, lerpRect(iconOf(tr.app), FULL, e), lerp(ICON_R, 0, e) + Math.sin(e * Math.PI) * 18, 1 - e * 3);
      } else if (tr.kind === 'out') {
        const e = ease((t - tr.t0) / CLOSE_S);
        drawHomeLayer(lerp(tr.fromZoom, 0, e), 0.4 * (1 - e) * (tr.fromZoom / HOME_ZOOM), iconOf(tr.app));
        drawCard(tr.app, lerpRect(tr.from, iconOf(tr.app), e), lerp(Math.max(tr.fromR, 1), ICON_R, e), (e - 0.5) / 0.4);
      } else if (tr.kind === 'back') {
        const e = ease((t - tr.t0) / CLOSE_S);
        drawHomeLayer(lerp(tr.fromZoom, HOME_ZOOM, e), 0.4, iconOf(tr.app));
        drawCard(tr.app, lerpRect(tr.from, FULL, e), lerp(tr.fromR, 0, e), 0);
      } else {
        const e = ease((t - tr.t0) / SWAP_S);
        ctx.drawImage(appCanvas(tr.prev) as unknown as CanvasImageSource, 0, 0, W, H);
        ctx.fillStyle = `rgba(0,0,0,${0.35 * e})`;
        ctx.fillRect(0, 0, W, H);
        const s = lerp(0.9, 1, e);
        drawCard(tr.app, { x: (W * (1 - s)) / 2, y: (H * (1 - s)) / 2, w: W * s, h: H * s }, lerp(CARD_R, 0, e), 0, Math.min(1, e * 1.6));
      }
    } else if (app === 'home') {
      ctx.drawImage(homeCanvas as unknown as CanvasImageSource, 0, 0, W, H);
    } else {
      ctx.drawImage(appCanvas(app) as unknown as CanvasImageSource, 0, 0, W, H);
    }
    drawBanner();
  }

  function bannerY(): number {
    if (!banner) return -200;
    const u = t - banner.at;
    const inU = ease(u / 0.34);
    const out = u > BANNER_S ? ease((u - BANNER_S) / 0.36) : 0;
    return 8 - (1 - inU) * (BANNER_H + 20) - out * (BANNER_H + 20);
  }

  function drawBanner(): void {
    if (!banner) return;
    const y = bannerY();
    const r: Rect = { x: 8, y, w: W - 16, h: BANNER_H };
    const gg = g(ctx);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 8;
    fillRR(ctx, r.x, r.y, r.w, r.h, 22, 'rgba(28,34,31,0.985)');
    ctx.restore();
    ctx.beginPath();
    rrectPath(ctx, r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, 22);
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();
    appIcon(gg, 'perchance', r.x + 14, r.y + 15, 40);
    const tx = r.x + 66;
    const tw = r.w - 66 - 14;
    fit(gg, 'PERCHANCE', tx, r.y + 24, tw - 50, tf(700, 11.5), 'rgba(238,243,236,0.55)');
    fit(gg, 'now', r.x + r.w - 14, r.y + 24, 46, tf(600, 11.5), 'rgba(238,243,236,0.55)', 'right');
    fit(gg, banner.head, tx, r.y + 45, tw, tf(700, 15.5), '#eef3ec');
    fit(gg, banner.sub, tx, r.y + 65, tw, tf(500, 13.5), 'rgba(238,243,236,0.78)');
  }

  function bannerRect(): Rect | null {
    if (!banner || t - banner.at > BANNER_S) return null;
    return { x: 8, y: bannerY(), w: W - 16, h: BANNER_H };
  }

  // ---------------------------------------------------------------- input

  function inRect(r: Rect, x: number, y: number): boolean {
    return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
  }

  function tileAt(x: number, y: number): HomeTile | null {
    for (const tl of homeLayout(installed())) {
      const r = tl.id.startsWith('widget:') ? tl.rect : iconHit(tl.rect);
      if (inRect(r, x, y)) return tl;
    }
    return null;
  }

  function busy(): boolean {
    return !!trans;
  }

  function pointerDown(x: number, y: number): void {
    if (!active || !models || busy()) return;
    const p: Pointer = { region: 'none', sx: x, sy: y, tile: null, moved: false };
    const b = bannerRect();
    if (b && inRect(b, x, y)) {
      p.region = 'banner';
    } else if (app === 'home') {
      p.region = 'home';
      p.tile = tileAt(x, y);
      pressed = p.tile ? p.tile.id : null;
      dirty = true;
    } else if (y >= H - GESTURE_H) {
      p.region = 'gesture';
    } else {
      p.region = 'app';
      (app === 'avian' ? avian : perchance).pointerDown(x, y);
    }
    pointer = p;
  }

  function pointerMove(x: number, y: number): void {
    const p = pointer;
    if (!p || !active) return;
    if (!p.moved && Math.hypot(x - p.sx, y - p.sy) > SLOP) p.moved = true;
    if (p.region === 'app' && app !== 'home') (app === 'avian' ? avian : perchance).pointerMove(x, y);
    else if (p.region === 'home' && p.moved && pressed) {
      pressed = null;
      dirty = true;
    } else if (p.region === 'gesture' && p.moved && app !== 'home') {
      const now = clock();
      if (!drag) drag = { sx: p.sx, sy: p.sy, x, y, vy: 0, lastY: p.sy, lastT: now };
      const dtMs = Math.max(1, now - drag.lastT);
      drag.vy = drag.vy * 0.4 + ((y - drag.lastY) / dtMs) * 0.6;
      drag.lastY = y;
      drag.lastT = now;
      drag.x = x;
      drag.y = y;
      dirty = true;
    }
  }

  function pointerUp(x: number, y: number): void {
    const p = pointer;
    pointer = null;
    if (!p || !active) return;
    if (p.region === 'app') {
      if (app !== 'home') (app === 'avian' ? avian : perchance).pointerUp(x, y);
      return;
    }
    if (p.region === 'banner') {
      if (banner) {
        if (p.moved && y < p.sy - 10) banner.at = Math.min(banner.at, t - BANNER_S);
        else if (!p.moved) {
          banner.at = Math.min(banner.at, t - BANNER_S);
          perchance.open('bets');
          openApp('perchance', app === 'home' ? 'zoom' : 'swap');
        }
      }
      dirty = true;
      return;
    }
    if (p.region === 'home') {
      const tl = p.tile;
      pressed = null;
      dirty = true;
      if (tl && !p.moved && tileAt(x, y)?.id === tl.id) openApp(tl.app);
      return;
    }
    if (p.region === 'gesture') {
      const d = drag;
      if (d && app !== 'home') {
        const geo = dragRect(d);
        drag = null;
        if (d.sy - d.y > SWIPE_HOME || d.vy < -0.6) goHome('zoom', { rect: geo.rect, r: geo.r, zoom: geo.zoom });
        else {
          trans = { kind: 'back', app: app as AppId, t0: t, from: geo.rect, fromR: geo.r, fromZoom: geo.zoom };
          syncActive();
        }
        dirty = true;
        return;
      }
      if (!p.moved && app !== 'home') {
        if (Math.abs(x - W / 2) <= BAR_HALF) goHome('zoom');
        else {
          // Not the bar: the app's own tap (its tab bar reaches this low).
          const a = app === 'avian' ? avian : perchance;
          a.pointerDown(p.sx, p.sy);
          a.pointerUp(x, y);
        }
      }
    }
  }

  function wheel(dy: number): void {
    if (!active || busy() || drag || app === 'home') return;
    (app === 'avian' ? avian : perchance).wheel(dy);
  }

  function setActive(a: boolean): void {
    if (a === active) return;
    active = a;
    if (!a) {
      // Raised as a camera: finish whatever was moving.
      if (drag && app !== 'home') goHome('now');
      trans = null;
      drag = null;
      pointer = null;
      pressed = null;
    }
    syncActive();
    dirty = true;
  }

  function open(target: PhoneAppId): void {
    if (target === 'home') goHome('now');
    else openApp(target, 'now');
  }

  /** Samples: this screen now, as if the phone had always been so (no install pop or banner from the jump). */
  function show(target: PhoneAppId): void {
    queue.length = 0;
    banner = null;
    installedSeen = null;
    popAt = -1;
    if (target === 'home') goHome('now');
    else openApp(target, 'now', true);
  }

  function hitTargets(): HitTarget[] {
    if (!active || !models || trans || drag) return [];
    const out: HitTarget[] = [];
    if (app === 'home') {
      for (const tl of homeLayout(installed())) {
        const r = tl.id.startsWith('widget:') ? tl.rect : iconHit(tl.rect);
        out.push({ id: `home:${tl.id}`, ...r });
      }
    } else {
      const inner = app === 'avian' ? avian.hitTargets() : perchance.hitTargets();
      for (const h of inner) {
        const bottom = Math.min(h.y + h.h, H - GESTURE_H);
        if (bottom - h.y < 4) continue;
        out.push({ ...h, id: `${app}:${h.id}`, h: bottom - h.y });
      }
      out.push({ id: 'home:bar', x: W / 2 - BAR_HALF, y: H - GESTURE_H, w: BAR_HALF * 2, h: GESTURE_H });
    }
    const b = bannerRect();
    if (b) out.push({ id: 'home:banner', ...b });
    return out;
  }

  syncActive();

  return {
    canvas,
    avian,
    perchance,
    update,
    pointerDown,
    pointerMove,
    pointerUp,
    wheel,
    takeActions: (): { avian: AvianAction[]; perchance: PerchanceAction[] } => ({ avian: avian.takeActions(), perchance: perchance.takeActions() }),
    setActive,
    open,
    show,
    get app() {
      return app;
    },
    get busy() {
      return !!trans || !!drag || !!banner || queue.length > 0 || (popAt >= 0 && t - popAt <= POP_S);
    },
    get banner() {
      return banner && t - banner.at <= BANNER_S ? { head: banner.head, sub: banner.sub } : null;
    },
    hitTargets,
  };
}
