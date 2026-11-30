// Tickworld's view: three stacked canvases. The world (and the minimap's
// contents) is drawn every frame; the islanders' interface is repainted
// only when something on it changes; the top layer carries what moves over
// the interface (XP drops, the level banner, the label under the pointer,
// tips, a dragged item). Input becomes actions here and nowhere else: a
// click does what the label says, a right-click or a long press opens the
// menu of everything you could do.
import type { UniverseView, ViewApi } from '../view.ts';
import { rulesFor, type TwAction } from './sim.ts';
import type { Rules, TwState } from './rules.sim.ts';
import { Scene, type Camera, type Pick } from './scene.ts';
import { Hud, newUi, type HudCtx, type Region, type Ui } from './hud.ts';
import { worldOptions, type Opt } from './options.ts';
import { MINI_TW, TH, TW, minimapPicture } from './terrain.ts';
import { stats } from './font.ts';
import { NPCS, N, OBJECTS } from './world.sim.ts';
import { PAL } from './px.ts';
import { Sound } from './sound.ts';
import { createRng } from '../../core/rng.ts';

const LONG_PRESS = 0.45;
const DRAG_START = 4;

/** What is under the pointer and what a click would do there. */
interface Aim {
  region: Region | null;
  pick: Pick | null;
  opts: Opt[];
}

export default function createTickworldView(): UniverseView {
  let api: ViewApi | null = null;
  let root: HTMLDivElement | null = null;
  let cvWorld: HTMLCanvasElement | null = null;
  let cvMini: HTMLCanvasElement | null = null;
  /** Device pixels per art pixel this frame. */
  let zNow = 1;
  let cvHud: HTMLCanvasElement | null = null;
  let cvTop: HTMLCanvasElement | null = null;
  let raf = 0;
  const off: (() => void)[] = [];
  const scene = new Scene();
  const hud = new Hud();
  const ui: Ui = newUi();
  const sound = new Sound();
  let hudSig = '';
  let rules: Rules | null = null;
  let rulesKey = '';
  let marker: { x: number; y: number; at: number; act: boolean } | null = null;
  /** The camera's offset from the player, eased when a panel opens. */
  let camOff: [number, number] | null = null;
  // Pointer state (device pixels).
  let mouse: { x: number; y: number } | null = null;
  let press: { id: number; x: number; y: number; at: number; touch: boolean; slot: number | null; moved: boolean; long: boolean } | null = null;
  let drag: { slot: number; id: string } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; zoom: number } | null = null;
  let lastFrame = 0;
  let peakCalls = 0;
  let drawMs = 0;
  let topDrew = true;
  let topSig = '';

  const st = (): TwState => api!.slot().state as TwState;
  const now = (): number => performance.now() / 1000;
  const dpr = (): number => Math.max(1, Math.min(3, window.devicePixelRatio || 1));

  function rulesNow(): Rules {
    const c = api!.constants();
    const sh = api!.shared();
    const v = api!.slot().version;
    const key = `${JSON.stringify(c)}|${JSON.stringify(sh)}|${v}`;
    if (!rules || key !== rulesKey) {
      // The view never rolls dice: a placeholder rng keeps the type happy.
      rules = rulesFor({ constants: c, shared: sh, rng: createRng(1) }, v);
      rulesKey = key;
    }
    return rules;
  }

  function zoomSetting(): number {
    const z = api!.settings().zoom;
    return typeof z === 'number' && Number.isFinite(z) ? Math.max(-2, Math.min(3, Math.round(z))) : 0;
  }

  /** World zoom: device pixels per art pixel. */
  function worldZoom(cssW: number): number {
    const base = hud.tall ? Math.max(1, Math.round((dpr() * cssW) / 240)) : hud.ph;
    return Math.max(1, base + zoomSetting());
  }

  function send(a: TwAction): void {
    if (!api) return;
    api.dispatch(a);
  }

  function say(text: string): void {
    if (!text) return;
    ui.log.push({ tick: st().tick, text });
    if (ui.log.length > 20) ui.log.shift();
  }

  function run(o: Opt): void {
    if (o.local) {
      const l = o.local;
      if (l.k === 'use') ui.use = l.slot;
      else if (l.k === 'say') say(l.text);
      else if (l.k === 'cancel') ui.use = null;
      else if (l.k === 'amount') ui.amount = l.n;
      return;
    }
    if (o.a) {
      send(o.a);
      if (o.a.t === 'use' || o.a.t === 'usefire' || o.a.t === 'light') ui.use = null;
    }
  }

  function striking(s: TwState): boolean {
    return s.p.task?.k === 'gather';
  }

  function ctx(s: TwState): HudCtx {
    return {
      ui,
      rules: rulesNow(),
      tickLen: rulesNow().tickLen,
      run,
      send,
      striking: striking(s),
      host: api!.host,
      mapClick,
    };
  }

  /** A click on the minimap walks you to that spot. */
  function mapClick(ux: number, uy: number): void {
    const s = st();
    const m = hud.mini;
    const dx = ux + 0.5 - (m.x + m.d / 2);
    const dy = uy + 0.5 - (m.y + m.d / 2);
    // Minimap pixels: (x - y) * MINI_TW / 2 across, (x + y) * MINI_TW / 4 down.
    const a = dx / (MINI_TW / 2);
    const b = dy / (MINI_TW / 4);
    const x = Math.round(s.p.x + (a + b) / 2);
    const y = Math.round(s.p.y + (b - a) / 2);
    const tx = Math.max(0, Math.min(N - 1, x));
    const ty = Math.max(0, Math.min(N - 1, y));
    send({ t: 'walk', x: tx, y: ty });
    marker = { x: tx, y: ty, at: now(), act: false };
  }

  // ---------------------------------------------------------------- sizes

  function fit(): { W: number; H: number; cssW: number; cssH: number } | null {
    if (!root || !cvWorld || !cvHud || !cvTop) return null;
    const cssW = Math.max(1, root.clientWidth);
    const cssH = Math.max(1, root.clientHeight);
    const W = Math.round(cssW * dpr());
    const H = Math.round(cssH * dpr());
    for (const cv of [cvHud, cvTop]) {
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
        hudSig = '';
      }
    }
    hud.size(W, H, dpr(), cssW, cssH);
    return { W, H, cssW, cssH };
  }

  /**
   * The world is painted at one canvas pixel per art pixel and scaled up by
   * the browser (nearest neighbour) to exactly z device pixels each: a
   * fraction of the pixels to paint, and every art pixel stays square.
   */
  function fitWorld(W: number, H: number, z: number): { aw: number; ah: number } {
    const aw = Math.ceil(W / z);
    const ah = Math.ceil(H / z);
    const cv = cvWorld!;
    if (cv.width !== aw || cv.height !== ah) {
      cv.width = aw;
      cv.height = ah;
    }
    const cw = `${(aw * z) / dpr()}px`;
    const ch = `${(ah * z) / dpr()}px`;
    if (cv.style.width !== cw) cv.style.width = cw;
    if (cv.style.height !== ch) cv.style.height = ch;
    return { aw, ah };
  }

  /** The minimap's own small canvas sits under the HUD's rope ring. */
  function fitMini(): CanvasRenderingContext2D | null {
    const cv = cvMini;
    if (!cv) return null;
    const m = hud.mini;
    const side = m.d * hud.ph;
    if (cv.width !== side || cv.height !== side) {
      cv.width = side;
      cv.height = side;
    }
    const css = `left:${(m.x * hud.ph) / dpr()}px;top:${(m.y * hud.ph) / dpr()}px;width:${side / dpr()}px;height:${side / dpr()}px`;
    if (cv.dataset.place !== css) {
      cv.dataset.place = css;
      cv.style.cssText = `position:absolute;display:block;image-rendering:pixelated;pointer-events:none;${css}`;
    }
    return cv.getContext('2d');
  }

  // ---------------------------------------------------------------- what's under the pointer

  function aimAt(px: number, py: number, touch: boolean): Aim {
    const s = st();
    const ux = Math.floor(px / hud.ph);
    const uy = Math.floor(py / hud.ph);
    if (ui.menu) {
      const r = hud.hit(ux, uy);
      return { region: r, pick: null, opts: [] };
    }
    const r = hud.hit(ux, uy);
    if (r) return { region: r, pick: null, opts: r.opts ? r.opts() : [] };
    const pick = scene.pickAt(px / zNow, py / zNow, touch ? 4 : 0);
    return { region: null, pick, opts: pick ? worldOptions(s, pick, ui.use) : [] };
  }

  function markFor(p: Pick, s: TwState, act: boolean): void {
    let at: [number, number] | null = null;
    if (p.k === 'tile' || p.k === 'pile' || p.k === 'fire') at = [p.x, p.y];
    else if (p.k === 'obj') at = [OBJECTS[p.o]!.x, OBJECTS[p.o]!.y];
    else if (p.k === 'npc') at = [NPCS[p.n]!.x, NPCS[p.n]!.y];
    else if (p.k === 'mob') {
      const m = s.mobs[p.m];
      if (m) at = [m.x, m.y];
    }
    if (at) marker = { x: at[0], y: at[1], at: now(), act };
  }

  function click(px: number, py: number, touch: boolean): void {
    const s = st();
    const ux = Math.floor(px / hud.ph);
    const uy = Math.floor(py / hud.ph);
    if (ui.menu) {
      const r = hud.hit(ux, uy);
      if (r && r.id.startsWith('menu:') && r.tap) r.tap();
      else ui.menu = null;
      return;
    }
    const aim = aimAt(px, py, touch);
    if (aim.region) {
      const r = aim.region;
      if (r.point) r.point(ux, uy);
      else if (r.tap) r.tap();
      else if (aim.opts.length) run(aim.opts[0]!);
      return;
    }
    if (!aim.pick || !aim.opts.length) return;
    const o = aim.opts[0]!;
    run(o);
    if (o.a) markFor(aim.pick, s, o.act !== false && aim.pick.k !== 'tile');
  }

  function openMenu(px: number, py: number, touch: boolean): void {
    const aim = aimAt(px, py, touch);
    if (!aim.opts.length) return;
    const title = aim.opts[0]!.target || 'Choose';
    const opts = [...aim.opts, { verb: 'Cancel', target: '', local: { k: 'cancel' as const } }];
    ui.menu = { x: Math.floor(px / hud.ph), y: Math.floor(py / hud.ph), title, opts };
  }

  // ---------------------------------------------------------------- the frame

  function frame(): void {
    raf = 0;
    if (!api || !cvWorld || !cvHud || !cvTop) return;
    const t = now();
    const visible = api.visible();
    if (visible || api.frozen) {
      const t0 = performance.now();
      draw(t);
      // How long a frame's drawing takes, smoothed (read by the speed check).
      drawMs = drawMs * 0.9 + (performance.now() - t0) * 0.1;
      if (cvTop) cvTop.dataset.ms = drawMs.toFixed(2);
    }
    sound.muted = ui.muted;
    if (ui.muted !== (api.settings().muted === true)) api.setSettings({ muted: ui.muted });
    sound.update(st(), api.running() && !api.paused() && visible && !api.frozen);
    lastFrame = t;
    if (!api.frozen) raf = requestAnimationFrame(frame);
  }

  function draw(t: number): void {
    const size = fit();
    if (!size || !api) return;
    const { W, H, cssW } = size;
    const s = st();
    const r = rulesNow();
    stats.calls = 0;
    const frac = api.frozen ? 0.5 : Math.max(0, Math.min(1, (s.acc + api.sinceTick()) / r.tickLen));
    const hc = ctx(s);

    // The interface first (only when it changed), so the camera knows what it covers.
    const sig = hud.signature(s, hc);
    const gh = cvHud!.getContext('2d')!;
    if (sig !== hudSig) {
      hud.render(gh, s, hc);
      hudSig = sig;
    }

    // The world.
    const z = worldZoom(cssW);
    const [yx, yy] = scene.follow(s, frac);
    const open = hud.open;
    // Centre the player in the part of the screen the panels leave open.
    const want: [number, number] = [((open.x + open.w / 2) * hud.ph - W / 2) / z, ((open.y + open.h / 2) * hud.ph - H / 2) / z];
    if (!camOff || api.frozen) camOff = want;
    else {
      const k = Math.min(1, (t - lastFrame) * 8);
      camOff = [camOff[0] + (want[0] - camOff[0]) * k, camOff[1] + (want[1] - camOff[1]) * k];
    }
    const { aw, ah } = fitWorld(W, H, z);
    zNow = z;
    const cam: Camera = { W: aw, H: ah, z: 1, cx: yx - camOff[0], cy: yy - 12 - camOff[1] };
    const gw = cvWorld!.getContext('2d')!;
    gw.setTransform(1, 0, 0, 1, 0, 0);
    const hoverPick = mouse && !press && !ui.menu && !hud.hit(Math.floor(mouse.x / hud.ph), Math.floor(mouse.y / hud.ph)) ? scene.pickAt(mouse.x / z, mouse.y / z) : null;
    scene.draw(gw, s, cam, {
      tickLen: r.tickLen,
      frac,
      now: t,
      hover: hoverPick && hoverPick.k !== 'tile' ? hoverPick : null,
      marker: marker && t - marker.at < 0.8 ? marker : null,
      cap: r.cap,
      ring: striking(s),
    });
    const gm = fitMini();
    if (gm) drawMinimap(gm, s);

    // The top layer.
    const gt = cvTop!.getContext('2d')!;
    gt.setTransform(1, 0, 0, 1, 0, 0);
    // An empty top layer is left alone: clearing it would make the browser repaint it.
    if (topDrew || hudSig !== topSig) gt.clearRect(0, 0, W, H);
    topSig = hudSig;
    let label: Opt[] | null = null;
    let hoverId: string | null = null;
    if (mouse && !press) {
      const aim = aimAt(mouse.x, mouse.y, false);
      hoverId = aim.region?.id ?? null;
      label = aim.region ? (aim.opts.length ? aim.opts : null) : aim.opts.length && hoverPick && hoverPick.k !== 'tile' ? aim.opts : ui.use !== null && aim.opts.length ? aim.opts : null;
    }
    if (hoverId !== ui.hover) {
      ui.hover = hoverId;
      // The hover glow is on the interface: repaint it now rather than next frame.
      const sig2 = hud.signature(s, hc);
      if (sig2 !== hudSig) {
        hud.render(gh, s, hc);
        hudSig = sig2;
      }
    }
    const pointer = mouse ? { x: Math.floor(mouse.x / hud.ph), y: Math.floor(mouse.y / hud.ph), label, drag: drag?.id ?? null } : drag && press ? { x: Math.floor(press.x / hud.ph), y: Math.floor(press.y / hud.ph), label: null, drag: drag.id } : null;
    topDrew = hud.overlay(gt, s, hc, frac, pointer);
    peakCalls = Math.max(peakCalls, stats.calls);
    cvTop!.dataset.calls = String(stats.calls);
    cvTop!.dataset.peak = String(peakCalls);
  }

  /** The minimap's contents, under the HUD's rope ring: the island around you, and dots. */
  function drawMinimap(g: CanvasRenderingContext2D, s: TwState): void {
    const m = hud.mini;
    const ph = hud.ph;
    const cx = (m.d / 2) * ph;
    const cy = (m.d / 2) * ph;
    const rad = (m.d / 2) * ph;
    const pic = minimapPicture();
    // Where you are on the map picture, from where you're drawn now.
    const k = MINI_TW / TW;
    const [wx, wy] = scene.you;
    const mx = wx * k + pic.ox;
    const my = (wy - TH / 2) * k + pic.oy + 1;
    g.save();
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = PAL.sea1;
    g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    g.imageSmoothingEnabled = false;
    g.drawImage(pic.cv as CanvasImageSource, Math.round(cx - mx * ph), Math.round(cy - my * ph), pic.cv.width * ph, pic.cv.height * ph);
    const dot = (x: number, y: number, c: string, sz = 2): void => {
      const dx = ((x - y) * (MINI_TW / 2) + pic.ox - mx) * ph + cx;
      const dy = ((x + y) * (MINI_TW / 4) + pic.oy + 1 - my) * ph + cy;
      if ((dx - cx) ** 2 + (dy - cy) ** 2 > rad * rad) return;
      g.fillStyle = PAL.ink;
      g.fillRect(Math.round(dx - ph), Math.round(dy - ph), (sz + 1) * ph, (sz + 1) * ph);
      g.fillStyle = c;
      g.fillRect(Math.round(dx - ph), Math.round(dy - ph), sz * ph, sz * ph);
      stats.calls += 2;
    };
    for (const f of s.fires) dot(f.x, f.y, PAL.fire2);
    for (const mb of s.mobs) if (mb.dead <= 0 && (mb.type !== 'wyrm' || s.quest >= 4)) dot(mb.x, mb.y, PAL.blood0);
    for (const n of NPCS) dot(n.x, n.y, PAL.gold0);
    if (marker && now() - marker.at < 3) dot(marker.x, marker.y, PAL.red0, 1);
    g.fillStyle = PAL.ink;
    g.fillRect(Math.round(cx - 2 * ph), Math.round(cy - 2 * ph), 4 * ph, 4 * ph);
    g.fillStyle = PAL.white0;
    g.fillRect(Math.round(cx - ph), Math.round(cy - ph), 2 * ph, 2 * ph);
    stats.calls += 4;
    g.restore();
  }

  function kick(): void {
    if (api && !api.frozen && !raf) raf = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- input

  function devXY(e: PointerEvent | WheelEvent | MouseEvent): { x: number; y: number } {
    const r = cvTop!.getBoundingClientRect();
    return { x: (e.clientX - r.left) * dpr(), y: (e.clientY - r.top) * dpr() };
  }

  function onDown(e: PointerEvent): void {
    if (!api || api.frozen) return;
    e.preventDefault();
    sound.attach(api.audio());
    const p = devXY(e);
    const touch = e.pointerType !== 'mouse';
    if (touch) {
      touches.set(e.pointerId, p);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: zoomSetting() };
        press = null;
        drag = null;
        return;
      }
    } else mouse = p;
    if (e.button === 2) {
      openMenu(p.x, p.y, false);
      press = null;
      return;
    }
    if (e.button !== 0 && !touch) return;
    const r = ui.menu ? null : hud.hit(Math.floor(p.x / hud.ph), Math.floor(p.y / hud.ph));
    ui.press = r?.id ?? null;
    press = { id: e.pointerId, x: p.x, y: p.y, at: now(), touch, slot: r?.slot ?? null, moved: false, long: false };
    try {
      cvTop!.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events in tests can't be captured.
    }
  }

  function onMove(e: PointerEvent): void {
    if (!api || api.frozen) return;
    const p = devXY(e);
    if (e.pointerType === 'mouse') mouse = p;
    if (touches.has(e.pointerId)) touches.set(e.pointerId, p);
    if (pinch && touches.size === 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const step = Math.round(Math.log(d / Math.max(1, pinch.d)) / Math.log(1.35));
      const z = Math.max(-2, Math.min(3, pinch.zoom + step));
      if (z !== zoomSetting()) api.setSettings({ zoom: z });
      return;
    }
    if (!press || press.id !== e.pointerId) return;
    const moved = Math.hypot(p.x - press.x, p.y - press.y) / hud.ph;
    if (moved > DRAG_START && !press.moved) {
      press.moved = true;
      ui.press = null;
      if (press.slot !== null) {
        const it = st().inv[press.slot];
        if (it) drag = { slot: press.slot, id: it.id };
      }
    }
    if (drag) press.x = p.x;
    if (drag) press.y = p.y;
  }

  function onUp(e: PointerEvent): void {
    if (!api || api.frozen) return;
    const p = devXY(e);
    if (touches.has(e.pointerId)) {
      touches.delete(e.pointerId);
      if (pinch) {
        if (touches.size < 2) pinch = null;
        press = null;
        return;
      }
    }
    const pr = press;
    press = null;
    ui.press = null;
    if (!pr || pr.id !== e.pointerId) return;
    if (drag) {
      const r = hud.hit(Math.floor(p.x / hud.ph), Math.floor(p.y / hud.ph));
      if (r?.slot !== undefined && r.slot !== drag.slot) send({ t: 'swap', a: drag.slot, b: r.slot });
      drag = null;
      return;
    }
    if (pr.long || pr.moved) return;
    click(p.x, p.y, pr.touch);
  }

  function onCancel(e: PointerEvent): void {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (press?.id === e.pointerId) press = null;
    drag = null;
    ui.press = null;
  }

  function onLeave(e: PointerEvent): void {
    if (e.pointerType === 'mouse') mouse = null;
  }

  /** Long presses open the menu (phones have no right button). */
  function checkLong(): void {
    if (press && !press.moved && !press.long && now() - press.at >= LONG_PRESS && press.touch) {
      press.long = true;
      ui.press = null;
      openMenu(press.x, press.y, true);
    }
  }

  function onWheel(e: WheelEvent): void {
    if (!api || api.frozen) return;
    e.preventDefault();
    const z = Math.max(-2, Math.min(3, zoomSetting() + (e.deltaY < 0 ? 1 : -1)));
    if (z !== zoomSetting()) api.setSettings({ zoom: z });
  }

  function onKey(e: KeyboardEvent): void {
    if (!api || api.frozen || !api.visible() || e.ctrlKey || e.metaKey || e.altKey) return;
    const s = st();
    const k = e.key;
    if (k === 'Escape') {
      // Close what's open; with nothing open, Escape is the host's.
      if (ui.menu) ui.menu = null;
      else if (ui.use !== null) ui.use = null;
      else if (s.report) send({ t: 'dismiss' });
      else if (s.ui || s.dialog) send({ t: 'close' });
      else return;
      e.preventDefault();
      return;
    }
    if (e.repeat && k !== ' ') return;
    if (k === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (s.dialog) {
        send({ t: 'choose', i: 0 });
        return;
      }
      if (s.report) {
        send({ t: 'dismiss' });
        return;
      }
      send({ t: 'strike' });
      return;
    }
    if (/^[1-9]$/.test(k)) {
      const n = Number(k) - 1;
      if (s.dialog) send({ t: 'choose', i: n });
      else if (ui.menu) {
        const o = ui.menu.opts[n];
        ui.menu = null;
        if (o) run(o);
      } else if (n < 5) {
        const tabs = ['pack', 'skills', 'gear', 'quest', 'afk'] as const;
        const tb = tabs[n]!;
        send({ t: 'tab', tab: s.tab === tb && hud.tall ? null : tb });
      }
      e.preventDefault();
      return;
    }
    if (k === 'r' || k === 'R') {
      send({ t: 'run', on: !s.p.run });
      e.preventDefault();
    }
  }

  return {
    mount(host, a) {
      api = a;
      ui.muted = a.settings().muted === true;
      root = document.createElement('div');
      root.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:' + PAL.sea0;
      root.setAttribute('data-universe', 'tickworld');
      const mk = (label?: string): HTMLCanvasElement => {
        const cv = document.createElement('canvas');
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;image-rendering:pixelated;touch-action:none';
        if (label) cv.setAttribute('aria-label', label);
        else cv.setAttribute('aria-hidden', 'true');
        root!.appendChild(cv);
        return cv;
      };
      cvWorld = mk();
      cvWorld.style.width = cvWorld.style.height = '';
      cvWorld.style.inset = '0 auto auto 0';
      cvMini = document.createElement('canvas');
      cvMini.setAttribute('aria-hidden', 'true');
      root.appendChild(cvMini);
      cvHud = mk();
      cvTop = mk('Tickworld: click to walk, gather and talk; right-click or hold for more');
      cvTop.style.cursor = 'default';
      host.appendChild(root);
      const ctxMenu = (e: Event) => e.preventDefault();
      const tick = window.setInterval(checkLong, 50);
      cvTop.addEventListener('pointerdown', onDown);
      cvTop.addEventListener('pointermove', onMove);
      cvTop.addEventListener('pointerup', onUp);
      cvTop.addEventListener('pointercancel', onCancel);
      cvTop.addEventListener('pointerleave', onLeave);
      cvTop.addEventListener('wheel', onWheel, { passive: false });
      cvTop.addEventListener('contextmenu', ctxMenu);
      window.addEventListener('keydown', onKey);
      off.push(
        () => window.clearInterval(tick),
        () => cvTop?.removeEventListener('pointerdown', onDown),
        () => cvTop?.removeEventListener('pointermove', onMove),
        () => cvTop?.removeEventListener('pointerup', onUp),
        () => cvTop?.removeEventListener('pointercancel', onCancel),
        () => cvTop?.removeEventListener('pointerleave', onLeave),
        () => cvTop?.removeEventListener('wheel', onWheel),
        () => cvTop?.removeEventListener('contextmenu', ctxMenu),
        () => window.removeEventListener('keydown', onKey),
      );
      const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => (api?.frozen ? frame() : kick()));
      ro?.observe(root);
      off.push(() => ro?.disconnect());
      lastFrame = now();
      frame();
    },
    unmount() {
      cancelAnimationFrame(raf);
      raf = 0;
      for (const f of off.splice(0)) f();
      sound.detach();
      scene.reset();
      root?.remove();
      root = cvWorld = cvMini = cvHud = cvTop = null;
      api = null;
    },
  };
}
