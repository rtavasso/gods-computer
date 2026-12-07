// Avian, the bird-photo social app on the in-game phone. Everything is drawn
// on one canvas (it becomes the texture of the phone's screen): status bar,
// header, the five tabs, sheets, banners and toasts. The game feeds it an
// AvianModel each frame and collects the AvianActions its taps produce.
//
// Cheap per frame: it redraws only when something changed (the model's rev,
// scrolling, an animation, input), and text measurement is cached.

import { buildDeals } from './deals.ts';
import { avatar, badge, dot, fillRR, rrectPath, text, wordmark, type G } from './draw.ts';
import { PLAYER_AVATAR } from './content.ts';
import { loadAvianFonts } from './fonts.ts';
import { clock12, money } from './format.ts';
import { buildActivity, buildHome, buildSinglePost, noteIcon, readyToPost } from './home.ts';
import { icon, type Ctx, type IconName } from './icons.ts';
import type { AvianAction, AvianModel, ImageSource, NoteView } from './model.ts';
import { buildCompose, buildRoll } from './post.ts';
import { buildProfile } from './profile.ts';
import { Scroller, TAP_SLOP } from './scroll.ts';
import { buildSheet, type SheetLayout } from './sheets.ts';
import { buildShop } from './shop.ts';
import { TextKit, type Measurer } from './text.ts';
import { C, CONTENT_BOTTOM, CONTENT_TOP, H, HEADER_H, STATUS_H, TABBAR_H, W, df, tf } from './theme.ts';
import { Anim, TABS, newUiState, type Env, type Hit, type Node, type Screen, type Sub, type Tab } from './ui.ts';

export interface AvianAppOptions {
  images: ImageSource;
  /** Pixels per logical px (default 2). */
  scale?: number;
  /** A canvas to draw into; by default a new one is made. */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  /** Millisecond clock for touch velocity and double taps (default performance.now). */
  clock?: () => number;
}

/** A visible tap target, in logical screen px (for tests and tools). */
export interface HitTarget {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AvianApp {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Feed the latest model; returns true if it redrew. */
  update(model: AvianModel, dt: number): boolean;
  pointerDown(x: number, y: number): void;
  pointerMove(x: number, y: number): void;
  pointerUp(x: number, y: number): void;
  wheel(dy: number): void;
  /** What the player's taps asked for since the last call. */
  takeActions(): AvianAction[];
  /** False while the phone is raised as a camera: no input, no drawing. */
  setActive(active: boolean): void;
  /** Open a tab (or 'lifelist', 'activity', 'compose'), e.g. from a dev URL. */
  open(where: Tab | 'lifelist' | 'activity' | 'compose'): void;
  readonly tab: Tab;
  /** Tap targets currently on screen. */
  hitTargets(): HitTarget[];
}

const TAB_LABEL: Record<Tab, string> = { home: 'Home', shop: 'Shop', post: 'Post', deals: 'Deals', profile: 'Profile' };
const TAB_ICON: Partial<Record<Tab, IconName>> = { home: 'home', shop: 'shop', deals: 'deals' };
const BANNER_H = 68;
const BANNER_SHOW = 3.4;
const TRANSITION = 0.32;

interface Pointer {
  x: number;
  y: number;
  sx: number;
  sy: number;
  region: 'content' | 'fixed' | 'header' | 'tabbar' | 'sheet' | 'scrim' | 'banner' | 'status';
  hit: Hit | null;
  rect: { x: number; y: number; w: number; h: number } | null;
  dragging: boolean;
  caught: boolean;
  tabIndex: number;
}

interface Banner {
  note: NoteView;
  t0: number;
  /** Seconds it has been fully shown (paused while inactive). */
  shown: number;
}

function ease(u: number): number {
  const v = Math.max(0, Math.min(1, u));
  return 1 - (1 - v) ** 3;
}

export function createAvianApp(opts: AvianAppOptions): AvianApp {
  const scale = opts.scale ?? 2;
  const clock = opts.clock ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const canvas = opts.canvas ?? (document.createElement('canvas') as HTMLCanvasElement);
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d') as unknown as Ctx;
  const textKit = new TextKit(ctx as unknown as Measurer);
  const anim = new Anim();
  const ui = newUiState();
  const scrollers = new Map<string, Scroller>();
  const actions: AvianAction[] = [];

  let model: AvianModel | null = null;
  let lastRev = -1;
  let fontsReady = false;
  let fontWait = 0;
  let active = true;
  let dirty = true;
  let layoutDirty = true;
  let screen: Screen | null = null;
  let sheet: SheetLayout | null = null;
  let sheetAnim = 0;
  let closingSheet: SheetLayout | null = null;
  let pointer: Pointer | null = null;
  let lastTap: { id: string; at: number } | null = null;
  let missingAt = -1;
  /** When drawings first went missing; redraws back off if they stay missing. */
  let missingSince = -1;
  let wantTick = false;
  let lastMinute = -1;
  let lastActivitySeen = -Infinity;
  const marked: Record<'home' | 'deals' | 'profile', number> = { home: 0, deals: 0, profile: 0 };
  const seenNotes = new Set<string>();
  let firstModel = true;
  const bannerQueue: NoteView[] = [];
  let banner: Banner | null = null;
  let transition: { from: Screen; fromPos: number; dir: 1 | -1; t0: number } | null = null;
  let pendingOpen: Tab | 'lifelist' | 'activity' | 'compose' | null = null;

  void loadAvianFonts().then((ok) => {
    fontsReady = true;
    if (ok) textKit.clear();
    layoutDirty = true;
    dirty = true;
  });

  // ---------------------------------------------------------------- navigation

  function stackOf(tab: Tab): Sub[] {
    let s = ui.stack[tab];
    if (!s) {
      s = [];
      ui.stack[tab] = s;
    }
    return s;
  }

  function topSub(): Sub | undefined {
    const s = stackOf(ui.tab);
    return s[s.length - 1];
  }

  function beginTransition(dir: 1 | -1): void {
    if (screen) transition = { from: screen, fromPos: scrollerFor(screen.key).pos, dir, t0: anim.t };
  }

  function go(tab: Tab): void {
    if (ui.tab === tab) return;
    if (ui.tab === 'post' && model) for (const p of model.roll) ui.rollSeen.add(p.id);
    ui.tab = tab;
    ui.confirm = null;
    transition = null;
    invalidate();
  }

  function push(sub: Sub): void {
    beginTransition(1);
    stackOf(ui.tab).push(sub);
    if (sub.kind === 'activity' && model) lastActivitySeen = model.now;
    const key = subKey(sub);
    scrollerFor(key).scrollTo(0, false);
    invalidate();
  }

  function back(): void {
    const s = stackOf(ui.tab);
    if (s.length === 0) return;
    beginTransition(-1);
    s.pop();
    invalidate();
  }

  function invalidate(): void {
    layoutDirty = true;
    dirty = true;
  }

  function toast(t: string): void {
    ui.toast = { text: t, at: anim.t };
    dirty = true;
  }

  function subKey(sub: Sub | undefined): string {
    if (!sub) return ui.tab;
    if (sub.kind === 'compose') return `compose:${sub.photoId}`;
    if (sub.kind === 'post') return `post:${sub.postId}`;
    return 'activity';
  }

  function scrollerFor(key: string): Scroller {
    let s = scrollers.get(key);
    if (!s) {
      s = new Scroller();
      scrollers.set(key, s);
    }
    return s;
  }

  const env: Env = {
    get model() {
      return model as AvianModel;
    },
    ui,
    text: textKit,
    anim,
    width: W,
    viewportH: CONTENT_BOTTOM - CONTENT_TOP,
    emit: (a) => actions.push(a),
    go,
    push,
    back,
    invalidate,
    toast,
  };

  function build(): Screen {
    const sub = topSub();
    if (sub?.kind === 'compose') return buildCompose(env, sub.photoId);
    if (sub?.kind === 'activity') return buildActivity(env);
    if (sub?.kind === 'post') return buildSinglePost(env, sub.postId);
    switch (ui.tab) {
      case 'home': return buildHome(env);
      case 'shop': return buildShop(env);
      case 'post': return buildRoll(env);
      case 'deals': return buildDeals(env);
      case 'profile': return buildProfile(env);
    }
  }

  function relayout(): void {
    if (!model) return;
    screen = build();
    const sc = scrollerFor(screen.key);
    sc.setBounds(screen.height, env.viewportH);
    if (ui.sheet) sheet = buildSheet(env, ui.sheet);
    else if (sheet) {
      closingSheet = sheet;
      sheet = null;
    }
    layoutDirty = false;
  }

  // ---------------------------------------------------------------- notes

  function takeNotes(m: AvianModel): void {
    for (const n of m.notes) {
      if (seenNotes.has(n.id)) continue;
      seenNotes.add(n.id);
      if (firstModel) {
        // Old news isn't a banner, except a fresh "while you were away".
        if (n.kind === 'away' && m.now - n.at < 30) bannerQueue.push(n);
        continue;
      }
      bannerQueue.push(n);
    }
    while (bannerQueue.length > 3) bannerQueue.shift();
  }

  function bannerTarget(n: NoteView): Tab {
    return n.kind === 'deal' || n.kind === 'paid' ? 'deals' : 'home';
  }

  // ---------------------------------------------------------------- update

  function update(m: AvianModel, dt: number): boolean {
    const step = Math.max(0, Math.min(dt, 0.25));
    if (m !== model || m.rev !== lastRev) {
      model = m;
      lastRev = m.rev;
      takeNotes(m);
      if (firstModel) {
        for (const p of m.roll) ui.rollSeen.add(p.id);
        firstModel = false;
        if (pendingOpen) {
          const where = pendingOpen;
          pendingOpen = null;
          open(where);
        }
      }
      layoutDirty = true;
      dirty = true;
    }
    if (!fontsReady) {
      fontWait += step;
      if (fontWait < 4) return false;
      fontsReady = true;
    }
    if (!active) return false;
    // Unread counts clear when the player is looking at that tab.
    for (const t of ['home', 'deals', 'profile'] as const) {
      const n = m.unread[t];
      if (n === 0) marked[t] = 0;
      else if (ui.tab === t && marked[t] !== n) {
        marked[t] = n;
        actions.push({ kind: 'markRead', tab: t });
      }
    }
    if (anim.step(step)) dirty = true;
    if (layoutDirty) relayout();
    if (screen && scrollerFor(screen.key).step(step)) dirty = true;
    if (transition) {
      dirty = true;
      if (anim.t - transition.t0 > TRANSITION) transition = null;
    }
    // Sheets slide.
    const sheetTarget = sheet ? 1 : 0;
    if (sheetAnim !== sheetTarget) {
      sheetAnim = sheetTarget > sheetAnim ? Math.min(1, sheetAnim + step / 0.28) : Math.max(0, sheetAnim - step / 0.22);
      if (sheetAnim === 0) closingSheet = null;
      dirty = true;
    }
    // Banners.
    if (!banner && bannerQueue.length > 0) {
      const n = bannerQueue.shift() as NoteView;
      banner = { note: n, t0: anim.t, shown: 0 };
    }
    if (banner) {
      banner.shown += step;
      dirty = true;
      if (banner.shown > BANNER_SHOW + 0.5) banner = null;
    }
    if (ui.toast) {
      dirty = true;
      if (anim.t - ui.toast.at > 2.4) ui.toast = null;
    }
    if (ui.confirm && anim.t - ui.confirm.at > 3.5) {
      ui.confirm = null;
      invalidate();
    }
    const minute = Math.floor(timeOfDay(m) / 60);
    if (minute !== lastMinute) {
      lastMinute = minute;
      dirty = true;
    }
    if (wantTick) dirty = true;
    if (missingAt >= 0 && anim.t - missingAt > (anim.t - missingSince > 6 ? 0.5 : 0.12)) dirty = true;
    if (!dirty) return false;
    draw();
    dirty = false;
    if (missingAt < 0) missingSince = -1;
    else if (missingSince < 0) missingSince = anim.t;
    return true;
  }

  function timeOfDay(m: AvianModel): number {
    return m.timeOfDay ?? 27000 + m.now;
  }

  // ---------------------------------------------------------------- drawing

  function makeG(): G {
    return {
      ctx,
      text: textKit,
      images: opts.images,
      t: anim.t,
      missing: () => {
        missingAt = anim.t;
      },
      tick: () => {
        wantTick = true;
      },
    };
  }

  function drawNode(g: G, n: Node, pressedId: string | null): void {
    if (!n.draw) return;
    const pressed = !!n.hit && n.hit.id === pressedId && !n.hit.disabled;
    if (pressed && n.hit?.press === 'scale') {
      ctx.save();
      ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
      ctx.scale(0.965, 0.965);
      ctx.translate(-(n.x + n.w / 2), -(n.y + n.h / 2));
      n.draw(g, true);
      ctx.restore();
    } else n.draw(g, pressed);
    if (pressed && n.hit?.press === 'fade') {
      ctx.beginPath();
      rrectPath(ctx, n.x, n.y, n.w, n.h, n.hit.r ?? 12);
      ctx.fillStyle = 'rgba(40,30,10,0.06)';
      ctx.fill();
    }
  }

  function drawScreenContent(g: G, s: Screen, pos: number, dx: number, pressedId: string | null): void {
    const top = CONTENT_TOP;
    const vh = CONTENT_BOTTOM - CONTENT_TOP;
    ctx.save();
    ctx.translate(dx, top - pos);
    for (const n of s.nodes) {
      if (n.y + n.h < pos - 20 || n.y > pos + vh + 20) continue;
      drawNode(g, n, pressedId);
    }
    ctx.restore();
    if (s.fixed) {
      ctx.save();
      ctx.translate(dx, top);
      for (const n of s.fixed) drawNode(g, n, pressedId);
      ctx.restore();
    }
  }

  function draw(): void {
    if (!model) return;
    wantTick = false;
    missingAt = -1;
    const g = makeG();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    const pressedId = pointer && !pointer.dragging && pointer.hit ? pointer.hit.id : null;
    const s = screen;
    if (s) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
      ctx.clip();
      const pos = scrollerFor(s.key).pos;
      if (transition) {
        const e = ease((anim.t - transition.t0) / TRANSITION);
        const from = transition.from;
        if (transition.dir === 1) {
          drawScreenContent(g, from, transition.fromPos, -W * 0.28 * e, null);
          ctx.fillStyle = `rgba(30,30,20,${0.08 * e})`;
          ctx.fillRect(0, CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
          ctx.save();
          ctx.shadowColor = 'rgba(30,30,20,0.18)';
          ctx.shadowBlur = 20;
          ctx.fillStyle = C.bg;
          ctx.fillRect(W * (1 - e), CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
          ctx.restore();
          drawScreenContent(g, s, pos, W * (1 - e), pressedId);
        } else {
          drawScreenContent(g, s, pos, -W * 0.28 * (1 - e), pressedId);
          ctx.fillStyle = `rgba(30,30,20,${0.08 * (1 - e)})`;
          ctx.fillRect(0, CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
          ctx.save();
          ctx.shadowColor = 'rgba(30,30,20,0.18)';
          ctx.shadowBlur = 20;
          ctx.fillStyle = C.bg;
          ctx.fillRect(W * e, CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
          ctx.restore();
          drawScreenContent(g, from, transition.fromPos, W * e, null);
        }
      } else drawScreenContent(g, s, pos, 0, pressedId);
      ctx.restore();
      drawHeader(g, s, pos, pressedId);
    }
    drawStatusBar(g);
    drawTabBar(g, pressedId);
    drawToast(g);
    drawSheet(g, pressedId);
    drawBanner(g);
  }

  function drawHeader(g: G, s: Screen, pos: number, pressedId: string | null): void {
    const y0 = STATUS_H;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, CONTENT_TOP);
    if (pos > 2) {
      ctx.fillStyle = `rgba(110, 90, 50, ${Math.min(0.16, pos / 200)})`;
      ctx.fillRect(0, CONTENT_TOP - 1, W, 1);
      const grad = ctx.createLinearGradient(0, CONTENT_TOP, 0, CONTENT_TOP + 8);
      grad.addColorStop(0, `rgba(110, 90, 50, ${Math.min(0.06, pos / 500)})`);
      grad.addColorStop(1, 'rgba(110, 90, 50, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, CONTENT_TOP, W, 8);
    }
    const m = model as AvianModel;
    if (s.back) {
      const pressed = pressedId === 'header:back';
      ctx.save();
      if (pressed) ctx.globalAlpha = 0.5;
      icon(ctx, 'back', 10, y0 + 13, 28, C.ink, { weight: 2.3 });
      ctx.restore();
      text(ctx, s.title ?? '', W / 2, y0 + 34, df(700, 18), C.ink, 'center');
    } else if (s.title === null) {
      wordmark(g, 18, y0 + 39, 34, C.ink, C.ember);
      // Activity.
      const unseen = m.notes.some((n) => n.at > lastActivitySeen);
      const pressed = pressedId === 'header:activity';
      ctx.save();
      if (pressed) ctx.globalAlpha = 0.5;
      icon(ctx, 'heart', W - 46, y0 + 14, 27, C.ink, { weight: 2 });
      ctx.restore();
      if (unseen && m.notes.length > 0) dot(ctx, W - 20, y0 + 16, 4.5, C.ember);
    } else {
      text(ctx, s.title ?? '', 18, y0 + 38, df(700, 27), C.ink);
      if (s.key === 'shop' || s.key === 'deals') {
        const label = money(Math.round(anim.num('money', m.money)));
        const font = tf(800, 14);
        const w = textKit.width(label, font) + 42;
        fillRR(ctx, W - 16 - w, y0 + 13, w, 32, 16, C.mossSoft);
        icon(ctx, 'coin', W - 16 - w + 10, y0 + 20, 18, C.moss, { weight: 2.2 });
        text(ctx, label, W - 16 - 12, y0 + 34, font, C.mossDeep, 'right');
      }
    }
    if (s.header) {
      ctx.save();
      ctx.translate(0, y0);
      for (const n of s.header) drawNode(g, n, pressedId);
      ctx.restore();
    }
  }

  function drawStatusBar(g: G): void {
    const m = model as AvianModel;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, STATUS_H);
    text(ctx, clock12(timeOfDay(m)), 34, 30, tf(700, 16), C.ink, 'left');
    // Signal bars.
    const sx = W - 104;
    for (let i = 0; i < 4; i++) {
      const bh = 4 + i * 2.6;
      fillRR(ctx, sx + i * 5, 26 - bh, 3.4, bh, 1, i < 3 ? C.ink : 'rgba(30,42,35,0.3)');
    }
    // Wifi.
    ctx.save();
    ctx.strokeStyle = C.ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(W - 70, 27, 3 + i * 3.8, -Math.PI * 0.75, -Math.PI * 0.25);
      ctx.stroke();
    }
    dot(ctx, W - 70, 26.2, 1.6, C.ink);
    ctx.restore();
    // Battery: in a game of days it charges overnight and runs down through the
    // day (full at six, low by bedtime); otherwise it drains slowly over a session.
    const tod = timeOfDay(m);
    const level =
      m.day !== undefined
        ? Math.max(0.16, Math.min(0.98, 0.98 - (Math.max(0, tod - 21600) / 61200) * 0.78))
        : Math.max(0.18, 0.94 - (m.now % 36000) / 40000);
    const bx = W - 52;
    ctx.save();
    ctx.beginPath();
    rrectPath(ctx, bx + 0.5, 16.5, 25, 12, 3.6);
    ctx.strokeStyle = 'rgba(30,42,35,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    fillRR(ctx, bx + 2.5, 18.5, 21 * level, 8, 2, level < 0.25 ? C.ember : C.ink);
    fillRR(ctx, bx + 27, 20.5, 2, 4, 1, 'rgba(30,42,35,0.45)');
    ctx.restore();
    void g;
  }

  function tabBadge(t: Tab): number {
    const m = model as AvianModel;
    if (t === 'home') return ui.tab === 'home' ? 0 : m.unread.home;
    if (t === 'deals') return ui.tab === 'deals' ? 0 : m.unread.deals;
    if (t === 'profile') return ui.tab === 'profile' ? 0 : m.unread.profile;
    if (t === 'post') return ui.tab === 'post' ? 0 : m.roll.filter((p) => !p.posted && !ui.rollSeen.has(p.id)).length;
    return 0;
  }

  function drawTabBar(g: G, pressedId: string | null): void {
    const y0 = CONTENT_BOTTOM;
    ctx.save();
    ctx.shadowColor = 'rgba(60,45,20,0.08)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = -2;
    ctx.fillStyle = C.card;
    ctx.fillRect(0, y0, W, TABBAR_H);
    ctx.restore();
    ctx.fillStyle = 'rgba(110,90,50,0.12)';
    ctx.fillRect(0, y0, W, 1);
    const slot = W / 5;
    TABS.forEach((t, i) => {
      const cx = slot * i + slot / 2;
      const on = ui.tab === t;
      const pressed = pressedId === `tab:${t}`;
      const col = on ? C.moss : C.ink3;
      ctx.save();
      if (pressed) {
        ctx.translate(cx, y0 + 26);
        ctx.scale(0.9, 0.9);
        ctx.translate(-cx, -(y0 + 26));
      }
      if (t === 'post') {
        // The egg-shaped post button.
        const ey = y0 + 24;
        ctx.save();
        ctx.shadowColor = 'rgba(190, 80, 40, 0.35)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        ctx.moveTo(cx, ey - 22);
        ctx.bezierCurveTo(cx + 16, ey - 22, cx + 23, ey - 2, cx + 23, ey + 6);
        ctx.bezierCurveTo(cx + 23, ey + 19, cx + 12, ey + 23, cx, ey + 23);
        ctx.bezierCurveTo(cx - 12, ey + 23, cx - 23, ey + 19, cx - 23, ey + 6);
        ctx.bezierCurveTo(cx - 23, ey - 2, cx - 16, ey - 22, cx, ey - 22);
        ctx.closePath();
        ctx.fillStyle = on ? C.emberDeep : C.ember;
        ctx.fill();
        ctx.restore();
        const sheen = ctx.createLinearGradient(0, ey - 22, 0, ey + 10);
        sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
        sheen.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sheen;
        ctx.fill();
        icon(ctx, 'plus', cx - 12, ey - 9, 24, '#fff', { weight: 3 });
      } else if (t === 'profile') {
        avatar(ctx, PLAYER_AVATAR, cx - 13, y0 + 11, 26, on ? C.moss : undefined);
      } else {
        icon(ctx, TAB_ICON[t] as IconName, cx - 13, y0 + 11, 26, col, { fill: on, knock: C.card, weight: 1.9 });
      }
      ctx.restore();
      if (t !== 'post') text(ctx, TAB_LABEL[t], cx, y0 + 54, tf(on ? 800 : 600, 10.5), col, 'center');
      const n = tabBadge(t);
      if (n > 0) badge(g, n, cx + (t === 'post' ? 20 : 14), y0 + (t === 'post' ? 6 : 12));
    });
    // Home indicator.
    fillRR(ctx, W / 2 - 67, H - 9, 134, 5, 2.5, 'rgba(30,42,35,0.82)');
  }

  function drawToast(g: G): void {
    if (!ui.toast) return;
    const u = anim.t - ui.toast.at;
    const a = Math.min(1, u / 0.18) * Math.min(1, Math.max(0, (2.4 - u) / 0.3));
    const font = tf(700, 14);
    const w = Math.min(W - 40, textKit.width(ui.toast.text, font) + 36);
    const y = CONTENT_BOTTOM - 64 + (1 - ease(u / 0.25)) * 14;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.shadowColor = 'rgba(0,0,0,0.2)';
    ctx.shadowBlur = 14;
    fillRR(ctx, (W - w) / 2, y, w, 42, 21, 'rgba(30,38,32,0.94)');
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = a;
    text(ctx, textKit.ellipsize(ui.toast.text, font, w - 30), W / 2, y + 26, font, '#fff', 'center');
    ctx.restore();
    void g;
  }

  function drawSheet(g: G, pressedId: string | null): void {
    const layout = sheet ?? closingSheet;
    if (!layout || sheetAnim <= 0) return;
    const e = ease(sheetAnim);
    ctx.fillStyle = `rgba(24,30,24,${0.42 * e})`;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(0, (H - layout.top) * (1 - e));
    for (const n of layout.nodes) drawNode(g, n, pressedId);
    ctx.restore();
  }

  function bannerY(): number {
    if (!banner) return -200;
    const inU = ease(banner.shown / 0.35);
    const out = banner.shown > BANNER_SHOW ? ease((banner.shown - BANNER_SHOW) / 0.4) : 0;
    return STATUS_H + 2 - (1 - inU) * (BANNER_H + 60) - out * (BANNER_H + 60);
  }

  function drawBanner(g: G): void {
    if (!banner) return;
    const y = bannerY();
    const x = 10;
    const w = W - 20;
    const n = banner.note;
    const ic = noteIcon(n.kind);
    ctx.save();
    ctx.shadowColor = 'rgba(30,25,10,0.22)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    fillRR(ctx, x, y, w, BANNER_H, 20, 'rgba(255,252,246,0.98)');
    ctx.restore();
    dot(ctx, x + 34, y + BANNER_H / 2, 20, ic.bg);
    icon(ctx, ic.icon, x + 22, y + BANNER_H / 2 - 12, 24, ic.fg, { fill: ic.fill, knock: ic.bg });
    wordmark(g, x + 64, y + 24, 15, C.ink2, C.ember);
    text(ctx, 'now', x + w - 14, y + 23, tf(600, 11.5), C.ink3, 'right');
    const lines = textKit.wrap(n.text, tf(700, 13.5), w - 82, 2);
    lines.forEach((l, i) => text(ctx, l, x + 64, y + 43 + i * 17, tf(700, 13.5), C.ink));
  }

  // ---------------------------------------------------------------- input

  function contentPos(): number {
    return screen ? scrollerFor(screen.key).pos : 0;
  }

  function findHit(nodes: readonly Node[], x: number, y: number): Node | null {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i] as Node;
      if (n.hit && x >= n.x && x < n.x + n.w && y >= n.y && y < n.y + n.h) return n;
    }
    return null;
  }

  function headerHits(): Node[] {
    const s = screen;
    if (!s) return [];
    const out: Node[] = [];
    if (s.back) out.push({ x: 0, y: STATUS_H, w: 64, h: HEADER_H, hit: { id: 'header:back', press: 'none', run: back } });
    if (s.title === null) {
      out.push({
        x: W - 60, y: STATUS_H, w: 56, h: HEADER_H,
        hit: { id: 'header:activity', press: 'none', run: () => push({ kind: 'activity' }) },
      });
    }
    for (const n of s.header ?? []) out.push({ ...n, y: n.y + STATUS_H });
    return out;
  }

  function tabHits(): Node[] {
    const slot = W / 5;
    return TABS.map((t, i) => ({ x: slot * i, y: CONTENT_BOTTOM, w: slot, h: TABBAR_H, hit: { id: `tab:${t}`, press: 'none' as const, run: () => tapTab(t) } }));
  }

  function tapTab(t: Tab): void {
    if (ui.tab === t) {
      const st = stackOf(t);
      if (st.length > 0) {
        st.length = 0;
        if (t === 'post') ui.compose = null;
        transition = null;
        invalidate();
      } else if (screen) scrollerFor(screen.key).scrollTo(0, true);
      dirty = true;
      return;
    }
    go(t);
  }

  function pointerDown(x: number, y: number): void {
    if (!active || !model) return;
    const now = clock();
    const p: Pointer = { x, y, sx: x, sy: y, region: 'content', hit: null, rect: null, dragging: false, caught: false, tabIndex: -1 };
    const layout = sheet;
    if (layout) {
      if (y >= layout.top) {
        p.region = 'sheet';
        const n = findHit(layout.nodes, x, y);
        if (n) {
          p.hit = n.hit ?? null;
          p.rect = n;
        }
      } else p.region = 'scrim';
    } else if (banner && y >= bannerY() && y < bannerY() + BANNER_H && banner.shown < BANNER_SHOW) {
      p.region = 'banner';
    } else if (y < STATUS_H) {
      p.region = 'status';
    } else if (y >= CONTENT_BOTTOM) {
      p.region = 'tabbar';
      const n = findHit(tabHits(), x, y);
      if (n) {
        p.hit = n.hit ?? null;
        p.rect = n;
      }
    } else if (y < CONTENT_TOP) {
      p.region = 'header';
      const n = findHit(headerHits(), x, y);
      if (n) {
        p.hit = n.hit ?? null;
        p.rect = n;
      }
    } else if (screen) {
      const vy = y - CONTENT_TOP;
      const fixedHit = screen.fixed ? findHit(screen.fixed, x, vy) : null;
      const inFixedArea = screen.bottomInset ? vy >= env.viewportH - screen.bottomInset : false;
      if (fixedHit || inFixedArea) {
        p.region = 'fixed';
        if (fixedHit) {
          p.hit = fixedHit.hit ?? null;
          p.rect = { x: fixedHit.x, y: fixedHit.y + CONTENT_TOP, w: fixedHit.w, h: fixedHit.h };
        }
      } else {
        p.region = 'content';
        const sc = scrollerFor(screen.key);
        p.caught = sc.touchStart(y, now);
        if (!p.caught && !transition) {
          const cy = vy + sc.pos;
          const n = findHit(screen.nodes, x, cy);
          if (n) {
            p.hit = n.hit ?? null;
            p.rect = { x: n.x, y: n.y - sc.pos + CONTENT_TOP, w: n.w, h: n.h };
          }
        }
      }
    }
    pointer = p;
    dirty = true;
  }

  function pointerMove(x: number, y: number): void {
    const p = pointer;
    if (!p || !active) return;
    p.x = x;
    p.y = y;
    if (!p.dragging && Math.hypot(x - p.sx, y - p.sy) > TAP_SLOP) {
      p.dragging = true;
      dirty = true;
    }
    if (p.region === 'content' && screen) {
      const sc = scrollerFor(screen.key);
      sc.touchMove(y, clock());
      dirty = true;
    }
  }

  function pointerUp(x: number, y: number): void {
    const p = pointer;
    pointer = null;
    if (!p || !active) return;
    const now = clock();
    if (p.region === 'content' && screen) scrollerFor(screen.key).touchEnd(now);
    dirty = true;
    if (p.dragging) {
      // A swipe up on a banner dismisses it.
      if (p.region === 'banner' && banner && y < p.sy - 10) banner.shown = Math.max(banner.shown, BANNER_SHOW);
      return;
    }
    if (p.region === 'scrim') {
      ui.sheet = null;
      invalidate();
      return;
    }
    if (p.region === 'status') {
      if (screen) scrollerFor(screen.key).scrollTo(0, true);
      return;
    }
    if (p.region === 'banner' && banner) {
      const target = bannerTarget(banner.note);
      banner.shown = Math.max(banner.shown, BANNER_SHOW);
      stackOf(target).length = 0;
      go(target);
      invalidate();
      return;
    }
    if (!p.hit || !p.rect) return;
    const r = p.rect;
    if (x < r.x - TAP_SLOP || x > r.x + r.w + TAP_SLOP || y < r.y - TAP_SLOP || y > r.y + r.h + TAP_SLOP) return;
    activate(p.hit, now);
  }

  function activate(hit: Hit, now: number): void {
    if (hit.disabled) return;
    if (hit.double) {
      if (lastTap && lastTap.id === hit.id && now - lastTap.at < 340) {
        lastTap = null;
        hit.double();
      } else lastTap = { id: hit.id, at: now };
      if (!hit.action && !hit.run) return;
    }
    if (hit.action) actions.push(hit.action);
    if (hit.run) hit.run();
    dirty = true;
  }

  function wheel(dy: number): void {
    if (!active || !screen || sheet) return;
    scrollerFor(screen.key).wheel(dy);
    dirty = true;
  }

  function setActive(a: boolean): void {
    if (a === active) return;
    active = a;
    if (!a) {
      if (pointer?.region === 'content' && screen) scrollerFor(screen.key).cancel();
      pointer = null;
    }
    dirty = true;
  }

  function open(where: Tab | 'lifelist' | 'activity' | 'compose'): void {
    if (!model) {
      pendingOpen = where;
      return;
    }
    if (where === 'lifelist') {
      go('profile');
      ui.profileSeg = 'lifelist';
    } else if (where === 'activity') {
      go('home');
      push({ kind: 'activity' });
      transition = null;
    } else if (where === 'compose') {
      go('post');
      const first = model ? readyToPost(env)[0] ?? model.roll[0] : undefined;
      if (first) {
        push({ kind: 'compose', photoId: first.id });
        transition = null;
      }
    } else go(where);
    invalidate();
  }

  function hitTargets(): HitTarget[] {
    if (!model) return [];
    if (layoutDirty) relayout();
    const out: HitTarget[] = [];
    const add = (n: Node, dy = 0): void => {
      if (n.hit) out.push({ id: n.hit.id, x: n.x, y: n.y + dy, w: n.w, h: n.h });
    };
    if (sheet) {
      for (const n of sheet.nodes) add(n);
      return out;
    }
    if (screen) {
      const pos = contentPos();
      // Content targets are clipped to the part of the list that shows,
      // so a target's centre is always somewhere a finger can reach it.
      const top = CONTENT_TOP;
      const bottom = CONTENT_TOP + env.viewportH - (screen.bottomInset ?? 0);
      for (const n of screen.nodes) {
        if (!n.hit) continue;
        const y0 = Math.max(top, n.y - pos + CONTENT_TOP);
        const y1 = Math.min(bottom, n.y - pos + CONTENT_TOP + n.h);
        if (y1 - y0 < 4) continue;
        out.push({ id: n.hit.id, x: n.x, y: y0, w: n.w, h: y1 - y0 });
      }
      for (const n of screen.fixed ?? []) add(n, CONTENT_TOP);
    }
    for (const n of headerHits()) add(n);
    for (const n of tabHits()) add(n);
    return out;
  }

  return {
    canvas,
    update,
    pointerDown,
    pointerMove,
    pointerUp,
    wheel,
    takeActions: () => actions.splice(0, actions.length),
    setActive,
    open,
    get tab() {
      return ui.tab;
    },
    hitTargets,
  };
}
