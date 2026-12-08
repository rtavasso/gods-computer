// Perchance, the betting app on the in-game phone: bets on which birds come
// to public feeder cams. Drawn on one canvas like Avian (the phone's home
// screen composes it into the phone screen's texture). The game feeds it a
// PerchanceModel each frame and collects the PerchanceActions its taps make.
//
// Cheap per frame: it redraws only when something changed (the model's rev,
// scrolling, a slide, a toast, input), and live dots breathe at eight frames
// a second at most.

import type { G } from '../avian/draw.ts';
import { fillRR, rrectPath } from '../avian/draw.ts';
import { money } from '../avian/format.ts';
import { icon, type Ctx } from '../avian/icons.ts';
import type { ImageSource } from '../avian/model.ts';
import type { HitTarget } from '../avian/app.ts';
import { Scroller, TAP_SLOP } from '../avian/scroll.ts';
import { TextKit, type Measurer } from '../avian/text.ts';
import { Anim } from '../avian/ui.ts';
import type { BetView, PerchanceAction, PerchanceModel } from '../contract.ts';
import { drawStatusBar } from '../phone/status.ts';
import { camIcon, fit, liveDot, pill, tickDisc, ticketIcon, wordmark } from './draw.ts';
import { loadPerchanceFonts } from './fonts.ts';
import { buildBets, buildCam, buildCams, buildSlip, defaultStake, findMarket, type SlipLayout } from './screens.ts';
import { H, P, P_HEADER_H, P_TABBAR_H, STATUS_H, W, pd, pi, pt } from './theme.ts';
import { P_TABS, newPUi, type PEnv, type PHit, type PNode, type PScreen, type PSub, type PTab } from './ui.ts';
import { oddsText, settledToast } from './words.ts';

export interface PerchanceAppOptions {
  images: ImageSource;
  /** Pixels per logical px (default 2). */
  scale?: number;
  /** A canvas to draw into; by default a new one is made. */
  canvas?: HTMLCanvasElement | OffscreenCanvas;
  /** Millisecond clock for touch velocity (default performance.now). */
  clock?: () => number;
}

/** A bet that settled while the app wasn't on screen (the phone shows it as a notification). */
export interface PerchanceNotice {
  betId: string;
  head: string;
  sub: string;
  won: boolean;
}

export type PerchanceWhere = PTab | `cam:${string}` | `slip:${string}:${string}`;

export interface PerchanceApp {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** Feed the latest model; returns true if it redrew. */
  update(model: PerchanceModel, dt: number): boolean;
  pointerDown(x: number, y: number): void;
  pointerMove(x: number, y: number): void;
  pointerUp(x: number, y: number): void;
  wheel(dy: number): void;
  takeActions(): PerchanceAction[];
  /** False while it's off screen or the phone is raised: no input, no drawing (the model is still read). */
  setActive(active: boolean): void;
  /** Open a tab, a cam's page ('cam:<id>') or the slip for a pick ('slip:<marketId>:<outcomeId>'). */
  open(where: PerchanceWhere): void;
  readonly tab: PTab;
  /** What's on screen: 'cams', 'bets', 'cam:<id>', plus '+slip' while the slip is up. */
  readonly screen: string;
  hitTargets(): HitTarget[];
  /** Bets that settled while the app was off screen, since the last call. */
  takeNotices(): PerchanceNotice[];
}

export const CONTENT_TOP = STATUS_H + P_HEADER_H;
export const CONTENT_BOTTOM = H - P_TABBAR_H;
/** The bottom strip the phone keeps for its home bar: tabs stop above it. */
const HOME_STRIP = 22;
const TRANSITION = 0.3;
const TOAST_SHOW = 3.4;

interface Pointer {
  sx: number;
  sy: number;
  region: 'content' | 'header' | 'tabbar' | 'sheet' | 'scrim' | 'toast' | 'status' | 'none';
  hit: PHit | null;
  rect: { x: number; y: number; w: number; h: number } | null;
  dragging: boolean;
}

/** What the clocks on screen read: the minute, live or not, and every open market's seconds left. */
function clockKey(m: PerchanceModel): string {
  let k = `${Math.floor(m.timeOfDay / 60)}|${m.live ? 1 : 0}`;
  for (const c of m.cams) for (const mk of c.markets) if (mk.state === 'open') k += `|${Math.ceil(mk.closesIn)}`;
  return k;
}

function ease(u: number): number {
  const v = Math.max(0, Math.min(1, u));
  return 1 - (1 - v) ** 3;
}

export function createPerchanceApp(opts: PerchanceAppOptions): PerchanceApp {
  const scale = opts.scale ?? 2;
  const clock = opts.clock ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  const canvas = opts.canvas ?? (document.createElement('canvas') as HTMLCanvasElement);
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d') as unknown as Ctx;
  const textKit = new TextKit(ctx as unknown as Measurer);
  const anim = new Anim();
  const ui = newPUi();
  const scrollers = new Map<string, Scroller>();
  const actions: PerchanceAction[] = [];
  const notices: PerchanceNotice[] = [];
  const betStates = new Map<string, BetView['state']>();

  let model: PerchanceModel | null = null;
  let lastRev = -1;
  let firstModel = true;
  let fontsReady = false;
  let fontWait = 0;
  let active = true;
  let dirty = true;
  let layoutDirty = true;
  let screen: PScreen | null = null;
  let sheet: SlipLayout | null = null;
  let closingSheet: SlipLayout | null = null;
  let sheetAnim = 0;
  let pointer: Pointer | null = null;
  let transition: { from: PScreen; fromPos: number; dir: 1 | -1; t0: number } | null = null;
  let pendingOpen: PerchanceWhere | null = null;
  let markedUnread = 0;
  let missingAt = -1;
  let wantPulse = false;
  let pulseStep = -1;
  let lastClock = '';

  void loadPerchanceFonts().then((ok) => {
    fontsReady = true;
    if (ok) textKit.clear();
    invalidate();
  });

  // ---------------------------------------------------------------- navigation

  function topSub(): PSub | undefined {
    const s = ui.stack[ui.tab];
    return s[s.length - 1];
  }

  function subKey(): string {
    const sub = topSub();
    return sub ? `cam:${sub.camId}` : ui.tab;
  }

  function scrollerFor(key: string): Scroller {
    let s = scrollers.get(key);
    if (!s) {
      s = new Scroller();
      scrollers.set(key, s);
    }
    return s;
  }

  function invalidate(): void {
    layoutDirty = true;
    dirty = true;
  }

  function go(tab: PTab): void {
    if (ui.tab === tab) return;
    ui.tab = tab;
    transition = null;
    invalidate();
  }

  function push(sub: PSub): void {
    if (screen) transition = { from: screen, fromPos: scrollerFor(screen.key).pos, dir: 1, t0: anim.t };
    ui.stack[ui.tab].push(sub);
    scrollerFor(`cam:${sub.camId}`).scrollTo(0, false);
    invalidate();
  }

  function back(): void {
    const s = ui.stack[ui.tab];
    if (s.length === 0) return;
    if (screen) transition = { from: screen, fromPos: scrollerFor(screen.key).pos, dir: -1, t0: anim.t };
    s.pop();
    invalidate();
  }

  function toast(head: string, sub: string, tone: 'won' | 'lost' | 'info', target?: PTab): void {
    ui.toast = { head, sub, tone, at: anim.t, ...(target ? { target } : {}) };
    dirty = true;
  }

  function openSlip(marketId: string, outcomeId: string): void {
    if (!model) return;
    ui.sheet = { marketId, outcomeId, stake: defaultStake(model.stakes.filter((v) => v > 0 && v <= model!.money), ui.lastStake) };
    invalidate();
  }

  function closeSlip(): void {
    ui.sheet = null;
    invalidate();
  }

  const env: PEnv = {
    get model() {
      return model as PerchanceModel;
    },
    ui,
    text: textKit,
    anim,
    images: opts.images,
    width: W,
    viewportH: CONTENT_BOTTOM - CONTENT_TOP,
    emit: (a) => actions.push(a),
    push,
    back,
    go,
    invalidate,
    toast,
    openSlip,
  };

  function build(): PScreen {
    const sub = topSub();
    if (sub) return buildCam(env, sub.camId);
    return ui.tab === 'bets' ? buildBets(env) : buildCams(env);
  }

  function placeBet(): void {
    const m = model;
    const s = ui.sheet;
    if (!m || !s || s.stake === null) return;
    const hit = findMarket(m, s.marketId);
    const o = hit?.market.outcomes.find((x) => x.id === s.outcomeId);
    ui.lastStake = s.stake;
    ui.sheet = null;
    invalidate();
    if (o) toast('Bet placed', `${money(s.stake)} on ${o.label} at ${oddsText(o.odds)}`, 'info', 'bets');
  }

  function chooseStake(v: number): void {
    if (!ui.sheet || !model) return;
    if (!model.stakes.includes(v) || v > model.money) return;
    ui.sheet.stake = v;
    invalidate();
  }

  function relayout(): void {
    if (!model) return;
    // A slip's stake that's no longer on offer (money changed) falls back to one that is.
    if (ui.sheet && ui.sheet.stake !== null && !(model.stakes.includes(ui.sheet.stake) && ui.sheet.stake <= model.money)) {
      ui.sheet.stake = defaultStake(model.stakes.filter((v) => v > 0 && v <= model!.money), null);
    }
    screen = build();
    scrollerFor(screen.key).setBounds(screen.height, env.viewportH);
    if (ui.sheet) sheet = buildSlip(env, ui.sheet, placeBet, closeSlip, chooseStake);
    else if (sheet) {
      closingSheet = sheet;
      sheet = null;
    }
    layoutDirty = false;
  }

  // ---------------------------------------------------------------- update

  function takeBets(m: PerchanceModel): void {
    for (const b of m.bets) {
      const prev = betStates.get(b.id);
      betStates.set(b.id, b.state);
      if (firstModel || prev === undefined || prev !== 'open' || b.state === 'open') continue;
      const t = settledToast(b);
      if (active) toast(t.head, t.sub, t.won ? 'won' : 'lost', 'bets');
      else notices.push({ betId: b.id, head: t.head, sub: t.sub, won: t.won });
    }
  }

  function update(m: PerchanceModel, dt: number): boolean {
    const step = Math.max(0, Math.min(dt, 0.25));
    if (m !== model || m.rev !== lastRev) {
      model = m;
      lastRev = m.rev;
      takeBets(m);
      if (firstModel) {
        firstModel = false;
        if (pendingOpen) {
          const where = pendingOpen;
          pendingOpen = null;
          open(where);
        }
      }
      invalidate();
    }
    if (!fontsReady) {
      fontWait += step;
      if (fontWait < 4) return false;
      fontsReady = true;
    }
    if (!active) return false;
    // Settled bets are read once you look at My bets.
    if (m.unread === 0) markedUnread = 0;
    else if (ui.tab === 'bets' && !topSub() && markedUnread !== m.unread) {
      markedUnread = m.unread;
      actions.push({ kind: 'markRead' });
    }
    if (anim.step(step)) dirty = true;
    if (layoutDirty) relayout();
    if (screen && scrollerFor(screen.key).step(step)) dirty = true;
    if (transition) {
      dirty = true;
      if (anim.t - transition.t0 > TRANSITION) transition = null;
    }
    const target = sheet ? 1 : 0;
    if (sheetAnim !== target) {
      sheetAnim = target > sheetAnim ? Math.min(1, sheetAnim + step / 0.26) : Math.max(0, sheetAnim - step / 0.2);
      if (sheetAnim === 0) closingSheet = null;
      dirty = true;
    }
    if (ui.toast) {
      dirty = true;
      if (anim.t - ui.toast.at > TOAST_SHOW + 0.5) ui.toast = null;
    }
    // The sim moves the clocks in place without a new rev: rebuild when a countdown's second, the
    // minute or the live flag turns.
    const ck = clockKey(m);
    if (ck !== lastClock) {
      lastClock = ck;
      invalidate();
    }
    if (layoutDirty) relayout();
    if (wantPulse && Math.floor(anim.t * 8) !== pulseStep) dirty = true;
    if (missingAt >= 0 && anim.t - missingAt > 0.25) dirty = true;
    if (!dirty) return false;
    draw();
    dirty = false;
    return true;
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
        wantPulse = true;
      },
    };
  }

  function drawNode(g: G, n: PNode, pressedId: string | null): void {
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
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fill();
    }
  }

  function drawContent(g: G, s: PScreen, pos: number, dx: number, pressedId: string | null): void {
    const vh = CONTENT_BOTTOM - CONTENT_TOP;
    ctx.save();
    ctx.translate(dx, CONTENT_TOP - pos);
    for (const n of s.nodes) {
      if (n.y + n.h < pos - 20 || n.y > pos + vh + 20) continue;
      drawNode(g, n, pressedId);
    }
    ctx.restore();
  }

  function draw(): void {
    if (!model) return;
    wantPulse = false;
    missingAt = -1;
    pulseStep = Math.floor(anim.t * 8);
    const g = makeG();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = P.bg;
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
        const fwd = transition.dir === 1;
        const under = fwd ? transition.from : s;
        const over = fwd ? s : transition.from;
        const underPos = fwd ? transition.fromPos : pos;
        const overPos = fwd ? pos : transition.fromPos;
        const k = fwd ? e : 1 - e;
        drawContent(g, under, underPos, -W * 0.28 * k, fwd ? null : pressedId);
        ctx.fillStyle = `rgba(0,0,0,${0.3 * k})`;
        ctx.fillRect(0, CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 24;
        ctx.fillStyle = P.bg;
        ctx.fillRect(W * (1 - k), CONTENT_TOP, W, CONTENT_BOTTOM - CONTENT_TOP);
        ctx.restore();
        drawContent(g, over, overPos, W * (1 - k), fwd ? pressedId : null);
      } else drawContent(g, s, pos, 0, pressedId);
      ctx.restore();
      drawHeader(g, s, pos, pressedId);
    }
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, STATUS_H);
    drawStatusBar(g, model.timeOfDay, P.ink, 'rgba(238,243,236,0.35)', P.live);
    drawTabBar(g, pressedId);
    drawSheet(g, pressedId);
    drawToast(g);
  }

  function balancePill(g: G, right: number, y: number): void {
    const m = model as PerchanceModel;
    const label = money(Math.round(anim.num('money', m.money)));
    const f = pd(800, 18);
    const w = Math.min(150, textKit.width(label, f) + 34);
    pill(ctx, right - w, y, w, 34, P.card2);
    ctx.beginPath();
    ctx.arc(right - w + 15, y + 17, 4, 0, Math.PI * 2);
    ctx.fillStyle = P.lime;
    ctx.fill();
    fit(g, label, right - 12, y + 24, w - 34, f, P.lime, 'right');
  }

  function drawHeader(g: G, s: PScreen, pos: number, pressedId: string | null): void {
    const y0 = STATUS_H;
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, y0, W, P_HEADER_H);
    if (pos > 2) {
      ctx.fillStyle = `rgba(214, 240, 220, ${Math.min(0.1, pos / 300)})`;
      ctx.fillRect(0, CONTENT_TOP - 1, W, 1);
    }
    balancePill(g, W - 16, y0 + 10);
    if (s.back) {
      ctx.save();
      if (pressedId === 'header:back') ctx.globalAlpha = 0.5;
      icon(ctx, 'back', 10, y0 + 14, 28, P.ink, { weight: 2.3 });
      ctx.restore();
      fit(g, s.title ?? '', 46, y0 + 36, W - 46 - 170, pd(800, 21), P.ink);
    } else if (s.title === null) {
      wordmark(g, 18, y0 + 40, 30);
    } else {
      fit(g, s.title, 18, y0 + 40, W - 200, pi(30), P.ink);
    }
  }

  function tabBadge(t: PTab): number {
    const m = model as PerchanceModel;
    return t === 'bets' && ui.tab !== 'bets' ? m.unread : 0;
  }

  function drawTabBar(g: G, pressedId: string | null): void {
    const y0 = CONTENT_BOTTOM;
    ctx.fillStyle = P.bar;
    ctx.fillRect(0, y0, W, P_TABBAR_H);
    ctx.fillStyle = P.line;
    ctx.fillRect(0, y0, W, 1);
    const slot = W / P_TABS.length;
    P_TABS.forEach((t, i) => {
      const cx = slot * i + slot / 2;
      const on = ui.tab === t;
      const col = on ? P.lime : P.ink3;
      ctx.save();
      if (pressedId === `tab:${t}`) {
        ctx.translate(cx, y0 + 24);
        ctx.scale(0.9, 0.9);
        ctx.translate(-cx, -(y0 + 24));
      }
      if (t === 'cams') camIcon(ctx, cx - 13, y0 + 11, 26, col, on);
      else ticketIcon(ctx, cx - 13, y0 + 11, 26, col, on);
      ctx.restore();
      fit(g, t === 'cams' ? 'Cams' : 'My bets', cx, y0 + 52, slot - 20, pd(on ? 800 : 600, 13.5), col, 'center');
      const n = tabBadge(t);
      if (n > 0) {
        const label = n > 9 ? '9+' : String(n);
        const bx = cx + 15;
        const by = y0 + 13;
        ctx.beginPath();
        ctx.arc(bx, by, 10, 0, Math.PI * 2);
        ctx.fillStyle = P.bar;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = P.live;
        ctx.fill();
        fit(g, label, bx, by + 4, 14, pd(800, 11.5), '#ffffff', 'center');
      }
    });
    fillRR(ctx, W / 2 - 67, H - 9, 134, 5, 2.5, 'rgba(238,243,236,0.78)');
  }

  function drawSheet(g: G, pressedId: string | null): void {
    const layout = sheet ?? closingSheet;
    if (!layout || sheetAnim <= 0) return;
    const e = ease(sheetAnim);
    ctx.fillStyle = `rgba(3,5,4,${0.62 * e})`;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(0, (H - layout.top) * (1 - e));
    for (const n of layout.nodes) drawNode(g, n, pressedId);
    ctx.restore();
  }

  function toastY(): number {
    if (!ui.toast) return -200;
    const u = anim.t - ui.toast.at;
    const inU = ease(u / 0.32);
    const out = u > TOAST_SHOW ? ease((u - TOAST_SHOW) / 0.4) : 0;
    return STATUS_H + 4 - (1 - inU) * 110 - out * 110;
  }

  const TOAST_H = 70;

  function drawToast(g: G): void {
    const t = ui.toast;
    if (!t) return;
    const y = toastY();
    const x = 10;
    const w = W - 20;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    fillRR(ctx, x, y, w, TOAST_H, 20, P.card3);
    ctx.restore();
    const col = t.tone === 'won' ? P.win : t.tone === 'lost' ? P.lose : P.lime;
    fillRR(ctx, x, y, 6, TOAST_H, [20, 0, 0, 20], col);
    const cx = x + 36;
    const cy = y + TOAST_H / 2;
    if (t.tone === 'won') tickDisc(ctx, cx, cy, 15, P.win, P.limeInk);
    else if (t.tone === 'lost') {
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, Math.PI * 2);
      ctx.fillStyle = P.lose;
      ctx.fill();
      ctx.fillStyle = P.limeInk;
      ctx.fillRect(cx - 7, cy - 1.6, 14, 3.2);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, 15, 0, Math.PI * 2);
      ctx.fillStyle = P.lime;
      ctx.fill();
      ticketIcon(ctx, cx - 10, cy - 10, 20, P.limeInk, false);
    }
    fit(g, t.head, x + 62, y + 30, w - 76, pi(21), col);
    fit(g, t.sub, x + 62, y + 52, w - 76, pt(500, 13), P.ink2);
    if (t.tone !== 'info' && model?.live) liveDot(ctx, x + w - 18, y + 16, 3, 0, col);
  }

  // ---------------------------------------------------------------- input

  function findHit(nodes: readonly PNode[], x: number, y: number): PNode | null {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i] as PNode;
      if (n.hit && x >= n.x && x < n.x + n.w && y >= n.y && y < n.y + n.h) return n;
    }
    return null;
  }

  function headerHits(): PNode[] {
    const out: PNode[] = [];
    if (screen?.back) out.push({ x: 0, y: STATUS_H, w: 72, h: P_HEADER_H, hit: { id: 'header:back', press: 'none', run: back } });
    return out;
  }

  function tabHits(): PNode[] {
    const slot = W / P_TABS.length;
    return P_TABS.map((t, i) => ({
      x: slot * i, y: CONTENT_BOTTOM, w: slot, h: P_TABBAR_H - HOME_STRIP,
      hit: { id: `tab:${t}`, press: 'none' as const, run: () => tapTab(t) },
    }));
  }

  function tapTab(t: PTab): void {
    if (ui.tab === t) {
      const st = ui.stack[t];
      if (st.length > 0) {
        st.length = 0;
        transition = null;
        invalidate();
      } else if (screen) scrollerFor(screen.key).scrollTo(0, true);
      dirty = true;
      return;
    }
    go(t);
  }

  function toastHit(x: number, y: number): boolean {
    if (!ui.toast) return false;
    const ty = toastY();
    return y >= ty && y < ty + TOAST_H && x >= 10 && x < W - 10 && anim.t - ui.toast.at < TOAST_SHOW;
  }

  function pointerDown(x: number, y: number): void {
    if (!active || !model) return;
    const now = clock();
    const p: Pointer = { sx: x, sy: y, region: 'none', hit: null, rect: null, dragging: false };
    const take = (n: PNode | null, dy = 0): void => {
      if (!n) return;
      p.hit = n.hit ?? null;
      p.rect = { x: n.x, y: n.y + dy, w: n.w, h: n.h };
    };
    if (sheet) {
      if (y >= sheet.top) {
        p.region = 'sheet';
        take(findHit(sheet.nodes, x, y));
      } else p.region = 'scrim';
    } else if (toastHit(x, y)) {
      p.region = 'toast';
    } else if (y < STATUS_H) {
      p.region = 'status';
    } else if (y >= CONTENT_BOTTOM) {
      p.region = 'tabbar';
      take(findHit(tabHits(), x, y));
    } else if (y < CONTENT_TOP) {
      p.region = 'header';
      take(findHit(headerHits(), x, y));
    } else if (screen) {
      p.region = 'content';
      const sc = scrollerFor(screen.key);
      const caught = sc.touchStart(y, now);
      if (!caught && !transition) {
        const n = findHit(screen.nodes, x, y - CONTENT_TOP + sc.pos);
        take(n, CONTENT_TOP - sc.pos);
      }
    }
    pointer = p;
    dirty = true;
  }

  function pointerMove(x: number, y: number): void {
    const p = pointer;
    if (!p || !active) return;
    if (!p.dragging && Math.hypot(x - p.sx, y - p.sy) > TAP_SLOP) {
      p.dragging = true;
      dirty = true;
    }
    if (p.region === 'content' && screen) {
      scrollerFor(screen.key).touchMove(y, clock());
      dirty = true;
    }
  }

  function pointerUp(x: number, y: number): void {
    const p = pointer;
    pointer = null;
    if (!p || !active) return;
    if (p.region === 'content' && screen) scrollerFor(screen.key).touchEnd(clock());
    dirty = true;
    if (p.dragging) {
      if (p.region === 'toast' && ui.toast && y < p.sy - 10) ui.toast.at = Math.min(ui.toast.at, anim.t - TOAST_SHOW);
      return;
    }
    if (p.region === 'scrim') {
      closeSlip();
      return;
    }
    if (p.region === 'status') {
      if (screen) scrollerFor(screen.key).scrollTo(0, true);
      return;
    }
    if (p.region === 'toast' && ui.toast) {
      const target = ui.toast.target;
      ui.toast.at = Math.min(ui.toast.at, anim.t - TOAST_SHOW);
      if (target) {
        ui.stack[target].length = 0;
        go(target);
        invalidate();
      }
      return;
    }
    if (!p.hit || !p.rect) return;
    const r = p.rect;
    if (x < r.x - TAP_SLOP || x > r.x + r.w + TAP_SLOP || y < r.y - TAP_SLOP || y > r.y + r.h + TAP_SLOP) return;
    if (p.hit.disabled) return;
    if (p.hit.action) actions.push(p.hit.action);
    if (p.hit.run) p.hit.run();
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

  function open(where: PerchanceWhere): void {
    if (!model) {
      pendingOpen = where;
      return;
    }
    transition = null;
    if (where === 'cams' || where === 'bets') {
      ui.stack[where].length = 0;
      ui.sheet = null;
      go(where);
    } else if (where.startsWith('cam:')) {
      ui.tab = 'cams';
      ui.stack.cams = [{ kind: 'cam', camId: where.slice(4) }];
      ui.sheet = null;
    } else if (where.startsWith('slip:')) {
      const [, marketId, outcomeId] = where.split(':') as [string, string, string];
      const hit = findMarket(model, marketId);
      if (hit) {
        ui.tab = 'cams';
        ui.stack.cams = [{ kind: 'cam', camId: hit.cam.id }];
        openSlip(marketId, outcomeId);
        sheetAnim = 1;
      }
    }
    invalidate();
  }

  function hitTargets(): HitTarget[] {
    if (!model) return [];
    if (layoutDirty) relayout();
    const out: HitTarget[] = [];
    const add = (n: PNode, dy = 0): void => {
      if (n.hit && !n.hit.disabled) out.push({ id: n.hit.id, x: n.x, y: n.y + dy, w: n.w, h: n.h });
    };
    if (sheet) {
      for (const n of sheet.nodes) add(n);
      return out;
    }
    if (screen) {
      const pos = scrollerFor(screen.key).pos;
      for (const n of screen.nodes) {
        if (!n.hit || n.hit.disabled) continue;
        const y0 = Math.max(CONTENT_TOP, n.y - pos + CONTENT_TOP);
        const y1 = Math.min(CONTENT_BOTTOM, n.y - pos + CONTENT_TOP + n.h);
        if (y1 - y0 < 4) continue;
        out.push({ id: n.hit.id, x: n.x, y: y0, w: n.w, h: y1 - y0 });
      }
    }
    for (const n of headerHits()) add(n);
    for (const n of tabHits()) add(n);
    if (ui.toast && anim.t - ui.toast.at < TOAST_SHOW) out.push({ id: 'toast', x: 10, y: toastY(), w: W - 20, h: TOAST_H });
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
    get screen() {
      return subKey() + (ui.sheet ? '+slip' : '');
    },
    hitTargets,
    takeNotices: () => notices.splice(0, notices.length),
  };
}
