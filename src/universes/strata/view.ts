// Strata's view: draws the world and its interface on one canvas, turns
// keys, mouse and touch into actions, and plays sounds made in code. It
// reads state and sends actions; it never changes state itself.
import type { UniverseView, ViewApi } from '../view.ts';
import { PAL, makeArt, type Art, type Surface } from './art.ts';
import { cameraTarget, isNightFrac, paintFrame, tileSize } from './frame.ts';
import {
  hitButton,
  hitPanel,
  hitPause,
  hitSlot,
  layout,
  makeHud,
  type ButtonId,
  type Layout,
  type PanelHit,
} from './hud.ts';
import { makeRenderer, toWorld, type Camera, type Renderer } from './render.ts';
import { benchNear, inReach, reachOf, surfaceAt } from './rules.sim.ts';
import type { StrataState } from './state.sim.ts';
import { H, HOTBAR_SLOTS, ITEMS, T, W, tileDef } from './tiles.sim.ts';
import type { StrataAction } from './actions.sim.ts';
import type { World } from './world.sim.ts';
import { Ambient, Sfx } from './sound.ts';

/** A touch held this long digs; shorter is a tap. */
const HOLD_MS = 250;
const TAP_SLOP = 12;

let artCache: Art | null = null;
function art(): Art {
  if (!artCache) {
    artCache = makeArt((w, h) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c as unknown as Surface;
    });
  }
  return artCache;
}

type Gesture =
  | { kind: 'button'; id: ButtonId }
  | { kind: 'world'; x0: number; y0: number; t0: number; digging: boolean; touch: boolean; button: number }
  | { kind: 'list'; x0: number; y0: number; last: number; moved: boolean; hit: PanelHit | null }
  | { kind: 'none' };

/** The game's own pointer: a pixel cross in the interface's amber, outlined in ink. */
let cursorUrl: string | null = null;
function pixelCursor(): string {
  if (cursorUrl !== null) return cursorUrl;
  cursorUrl = '';
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 22;
    const g = c.getContext('2d');
    if (!g) return cursorUrl;
    const arms: [number, number, number, number][] = [
      [10, 0, 2, 8],
      [10, 14, 2, 8],
      [0, 10, 8, 2],
      [14, 10, 8, 2],
    ];
    g.fillStyle = PAL.ink;
    for (const [x, y, w, h] of arms) g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillRect(9, 9, 4, 4);
    g.fillStyle = PAL.amber;
    for (const [x, y, w, h] of arms) g.fillRect(x, y, w, h);
    g.fillStyle = PAL.text;
    g.fillRect(10, 10, 2, 2);
    cursorUrl = `url(${c.toDataURL('image/png')}) 11 11, `;
  } catch {
    cursorUrl = '';
  }
  return cursorUrl;
}

export default function strataView(): UniverseView {
  let api: ViewApi | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let raf = 0;
  const off: (() => void)[] = [];
  let renderer: Renderer | null = null;
  const hud = makeHud();
  const cam: Camera = { x: 0, y: 0, ts: 32, w: 0, h: 0 };
  let camReady = false;
  let lastT = 0;
  let touchSeen = false;
  const keys = new Set<string>();
  const gestures = new Map<number, Gesture>();
  /** Mouse position over the canvas, or null when it isn't there. */
  let mouse: { x: number; y: number } | null = null;
  let mouseDown = -1;
  let attackT = 0;
  let sentInput = '';
  let sentAim = '';
  let sfx: Sfx | null = null;
  let ambient: Ambient | null = null;
  let prev: { mined: number; placed: number; kills: number; deaths: number; hp: number; smelted: number } | null = null;
  let digT = 0;

  const st = () => api!.slot().state as StrataState;
  const rules = () => ({ constants: api!.constants(), shared: api!.shared() });
  const world = (): World | null => st().world;

  function send(a: StrataAction) {
    return api!.dispatch(a);
  }

  function note(text: string): void {
    hud.note = { text, t: performance.now() / 1000 };
  }

  function isTouch(): boolean {
    return touchSeen || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || cam.w < 600;
  }

  function currentLayout(): Layout {
    return layout(cam.w, cam.h, isTouch());
  }

  // ---------------------------------------------------------------- input to actions

  function syncInput(): void {
    if (!api) return;
    const k = (...names: string[]) => names.some((n) => keys.has(n));
    const live = api.visible() && !hud.pauseOpen;
    const input = {
      left: live && (k('KeyA', 'ArrowLeft') || hud.held.has('left')),
      right: live && (k('KeyD', 'ArrowRight') || hud.held.has('right')),
      jump: live && (k('KeyW', 'Space', 'ArrowUp') || hud.held.has('jump')),
      down: live && (k('KeyS', 'ArrowDown') || hud.held.has('down')),
    };
    const key = `${+input.left}${+input.right}${+input.jump}${+input.down}`;
    if (key === sentInput) return;
    sentInput = key;
    send({ type: 'input', ...input });
  }

  function aimAt(tile: { x: number; y: number } | null, mining: boolean): void {
    if (!api) return;
    const key = tile ? `${tile.x},${tile.y},${+mining}` : 'none';
    if (key === sentAim) return;
    sentAim = key;
    send(tile ? { type: 'aim', x: tile.x, y: tile.y, mining } : { type: 'aim', x: null, y: null, mining: false });
  }

  function tileAt(x: number, y: number): { x: number; y: number } | null {
    const [wx, wy] = toWorld(cam, x, y);
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    if (tx < 0 || tx >= W || ty < 0 || ty >= H) return null;
    return { x: tx, y: ty };
  }

  function crawlerAt(x: number, y: number): number | null {
    const [wx, wy] = toWorld(cam, x, y);
    let best: number | null = null;
    let bd = 1.1;
    for (const c of st().crawlers) {
      const d = Math.hypot(c.x - wx, c.y - wy);
      if (d < bd) {
        bd = d;
        best = c.id;
      }
    }
    return best;
  }

  function attack(id: number): void {
    const r = send({ type: 'attack', id });
    if (!r.ok && r.reason === 'too far') note('TOO FAR TO HIT');
  }

  /** A tap or a right click on the world: use a station, or place what's in hand. */
  function use(x: number, y: number, touch: boolean): void {
    const s = st();
    const w = world();
    const t = tileAt(x, y);
    if (!w || !t) return;
    const i = t.y * W + t.x;
    const tile = w.tiles[i]!;
    if (tile === T.BENCH) {
      if (!inReach(s, t.x, t.y, reachOf(rules()) + 1)) return note('TOO FAR');
      send({ type: 'open', panel: 'craft' });
      return;
    }
    if (tile === T.FURNACE || tile === T.CHEST) {
      const r = send({ type: 'open', panel: tile === T.FURNACE ? 'furnace' : 'chest', at: i });
      if (!r.ok) note(r.reason === 'too far' ? 'TOO FAR' : (r.reason ?? '').toUpperCase());
      return;
    }
    if (tile !== T.AIR) {
      if (touch && tileDef(tile).hardness > 0) note('HOLD TO DIG');
      return;
    }
    const held = s.inv[s.sel];
    if (!held || ITEMS[held.id]?.place === undefined) {
      if (touch) note(held ? `${ITEMS[held.id]?.name ?? held.id} CAN’T BE PLACED` : 'NOTHING IN HAND');
      return;
    }
    const r = send({ type: 'place', x: t.x, y: t.y });
    if (!r.ok && r.reason) note(r.reason.toUpperCase());
  }

  function select(slot: number): void {
    if (slot < 0 || slot >= HOTBAR_SLOTS) return;
    send({ type: 'select', slot });
    hud.selT = performance.now() / 1000;
  }

  function openPause(on: boolean): void {
    if (!api) return;
    hud.pauseOpen = on;
    api.setPaused(on);
    if (on) releaseAll();
  }

  function toggleBag(): void {
    const s = st();
    hud.picked = -1;
    if (s.ui.panel) send({ type: 'close' });
    else send({ type: 'open', panel: 'inventory' });
  }

  function panelAct(hit: PanelHit): void {
    const s = st();
    switch (hit.kind) {
      case 'close':
      case 'outside':
        hud.picked = -1;
        send({ type: 'close' });
        return;
      case 'inv': {
        const stack = s.inv[hit.i];
        if (s.ui.panel === 'chest') {
          if (!stack) return;
          const r = send({ type: 'chest', at: s.ui.at, op: 'put', slot: hit.i });
          if (!r.ok && r.reason) note(r.reason.toUpperCase());
          return;
        }
        if (s.ui.panel === 'furnace') {
          if (!stack) return;
          const f = s.furnaces.find((k) => k.at === s.ui.at);
          const def = ITEMS[stack.id];
          const canIn = !!def?.smelt && (!f?.input || f.input.id === stack.id);
          const op = canIn ? 'in' : def?.fuel ? 'fuel' : def?.smelt ? 'in' : null;
          if (!op) return note(`${def?.name ?? stack.id} WON’T GO IN A FURNACE`);
          const r = send({ type: 'furnace', at: s.ui.at, op, slot: hit.i });
          if (!r.ok && r.reason) note(r.reason.toUpperCase());
          return;
        }
        if (hud.picked < 0) {
          if (stack) hud.picked = hit.i;
          return;
        }
        if (hud.picked !== hit.i) send({ type: 'swap', a: hud.picked, b: hit.i });
        hud.picked = -1;
        return;
      }
      case 'chest': {
        const r = send({ type: 'chest', at: s.ui.at, op: 'take', slot: hit.i });
        if (!r.ok && r.reason && r.reason !== 'nothing in that slot') note(r.reason.toUpperCase());
        return;
      }
      case 'furnace':
        send({ type: 'furnace', at: s.ui.at, op: 'take', what: hit.what });
        return;
      case 'make': {
        const r = send({ type: 'craft', recipe: hit.recipe, n: hit.n });
        if (r.ok) sfx?.craft();
        else if (r.reason) note(r.reason.toUpperCase());
        return;
      }
      default:
        return;
    }
  }

  function releaseAll(): void {
    keys.clear();
    hud.held.clear();
    for (const [id, g] of gestures) if (g.kind !== 'none') gestures.set(id, { kind: 'none' });
    mouseDown = -1;
    syncInput();
    aimAt(null, false);
  }

  // ---------------------------------------------------------------- pointer handling

  function local(e: PointerEvent | WheelEvent): { x: number; y: number } {
    const r = canvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onPointerDown(e: PointerEvent): void {
    if (!api || !canvas) return;
    e.preventDefault();
    if (e.pointerType === 'touch' || e.pointerType === 'pen') touchSeen = true;
    canvas.setPointerCapture?.(e.pointerId);
    const p = local(e);
    const s = st();
    const L = currentLayout();
    if (hud.pauseOpen) {
      const hit = hitPause(L, p.x, p.y);
      if (hit === 'resume') openPause(false);
      else if (hit === 'computer') {
        openPause(false);
        api.toComputer();
      }
      gestures.set(e.pointerId, { kind: 'none' });
      return;
    }
    const btn = hitButton(L, p.x, p.y);
    if (btn === 'pause') {
      openPause(true);
      gestures.set(e.pointerId, { kind: 'none' });
      return;
    }
    if (btn === 'bag') {
      toggleBag();
      gestures.set(e.pointerId, { kind: 'none' });
      return;
    }
    if (s.ui.panel) {
      const w = world();
      const hit = hitPanel(s, L, hud, !!w && benchNear(s, w), p.x, p.y);
      if (hit && (hit.kind === 'list' || hit.kind === 'make')) {
        gestures.set(e.pointerId, { kind: 'list', x0: p.x, y0: p.y, last: p.y, moved: false, hit });
        return;
      }
      if (hit) panelAct(hit);
      gestures.set(e.pointerId, { kind: 'none' });
      return;
    }
    if (btn) {
      hud.held.add(btn);
      gestures.set(e.pointerId, { kind: 'button', id: btn });
      syncInput();
      return;
    }
    const slot = hitSlot(L, p.x, p.y);
    if (slot >= 0) {
      select(slot);
      gestures.set(e.pointerId, { kind: 'none' });
      return;
    }
    // The world.
    const touch = e.pointerType !== 'mouse';
    if (!touch) {
      mouseDown = e.button;
      if (e.button === 2) {
        use(p.x, p.y, false);
        gestures.set(e.pointerId, { kind: 'none' });
        return;
      }
      if (e.button !== 0) return;
      const c = crawlerAt(p.x, p.y);
      if (c !== null) {
        attack(c);
        attackT = performance.now();
      }
      gestures.set(e.pointerId, { kind: 'world', x0: p.x, y0: p.y, t0: performance.now(), digging: c === null, touch: false, button: 0 });
      if (c === null) aimAt(tileAt(p.x, p.y), true);
      return;
    }
    gestures.set(e.pointerId, { kind: 'world', x0: p.x, y0: p.y, t0: performance.now(), digging: false, touch: true, button: 0 });
  }

  function onPointerMove(e: PointerEvent): void {
    if (!api || !canvas) return;
    const p = local(e);
    if (e.pointerType === 'mouse') {
      mouse = p;
      hud.hover = p;
    }
    const g = gestures.get(e.pointerId);
    if (!g || g.kind === 'none') {
      if (e.pointerType === 'mouse' && !st().ui.panel && !hud.pauseOpen) aimAt(tileAt(p.x, p.y), false);
      return;
    }
    if (g.kind === 'list') {
      const dy = p.y - g.last;
      g.last = p.y;
      if (Math.abs(p.y - g.y0) > 8) g.moved = true;
      if (g.moved) hud.scroll -= dy;
      return;
    }
    if (g.kind === 'button') {
      // Sliding a thumb from one button to the next moves with it.
      const L = currentLayout();
      const btn = hitButton(L, p.x, p.y);
      if (btn && btn !== g.id && btn !== 'bag' && btn !== 'pause') {
        hud.held.delete(g.id);
        hud.held.add(btn);
        g.id = btn;
        syncInput();
      }
      return;
    }
    if (g.kind === 'world') {
      if (g.touch && !g.digging && Math.hypot(p.x - g.x0, p.y - g.y0) > TAP_SLOP) {
        // A drag that isn't a hold: nothing to do.
        gestures.set(e.pointerId, { kind: 'none' });
        return;
      }
      if (g.digging) aimAt(tileAt(p.x, p.y), true);
    }
  }

  function onPointerUp(e: PointerEvent): void {
    if (!api) return;
    const p = local(e);
    const g = gestures.get(e.pointerId);
    gestures.delete(e.pointerId);
    if (e.pointerType === 'mouse') mouseDown = -1;
    if (!g) return;
    if (g.kind === 'button') {
      hud.held.delete(g.id);
      syncInput();
      return;
    }
    if (g.kind === 'list') {
      if (!g.moved && g.hit?.kind === 'make' && e.type === 'pointerup') panelAct(g.hit);
      return;
    }
    if (g.kind === 'world') {
      if (g.touch) {
        if (!g.digging && e.type === 'pointerup' && performance.now() - g.t0 < HOLD_MS && Math.hypot(p.x - g.x0, p.y - g.y0) <= TAP_SLOP) {
          const c = crawlerAt(p.x, p.y);
          if (c !== null) attack(c);
          else use(p.x, p.y, true);
        }
        aimAt(null, false);
      } else {
        aimAt(mouse && e.type === 'pointerup' ? tileAt(mouse.x, mouse.y) : null, false);
      }
    }
  }

  function onWheel(e: WheelEvent): void {
    if (!api) return;
    e.preventDefault();
    const s = st();
    if (s.ui.panel) {
      hud.scroll += e.deltaY;
      return;
    }
    if (hud.pauseOpen) return;
    const dir = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
    if (dir) select((s.sel + dir + HOTBAR_SLOTS) % HOTBAR_SLOTS);
  }

  const MOVE_KEYS = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

  function onKeyDown(e: KeyboardEvent): void {
    if (!api || !api.visible() || e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code || e.key;
    if (code === 'Escape') {
      e.preventDefault();
      if (hud.pauseOpen) openPause(false);
      else if (st().ui.panel) {
        hud.picked = -1;
        send({ type: 'close' });
      } else openPause(true);
      return;
    }
    if (hud.pauseOpen) {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        openPause(false);
      }
      return;
    }
    if (MOVE_KEYS.has(code)) {
      e.preventDefault();
      keys.add(code);
      syncInput();
      return;
    }
    if (e.repeat) return;
    if (code === 'KeyE' || code === 'Tab' || code === 'KeyI') {
      e.preventDefault();
      toggleBag();
      return;
    }
    const m = /^Digit(\d)$/.exec(code);
    if (m) {
      const d = Number(m[1]);
      select(d === 0 ? 9 : d - 1);
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    const code = e.code || e.key;
    if (keys.delete(code)) syncInput();
  }

  // ---------------------------------------------------------------- drawing

  function sounds(s: StrataState, w: World | null, dt: number): void {
    const audio = api!.audio();
    if (!audio) return;
    if (!sfx || sfx.ctx !== audio.ctx) {
      sfx?.dispose();
      ambient?.dispose();
      sfx = new Sfx(audio.ctx, audio.out);
      ambient = new Ambient(audio.ctx, audio.out);
    }
    const now = { mined: s.counts.mined, placed: s.counts.placed, kills: s.counts.kills, deaths: s.counts.deaths, hp: s.player.hp, smelted: s.counts.smelted };
    if (audio.unlocked && prev) {
      const tile = s.mine && w ? w.tiles[s.mine.i]! : T.DIRT;
      if (now.deaths > prev.deaths) sfx.death();
      else if (now.hp < prev.hp) sfx.hurt();
      if (now.mined > prev.mined) sfx.dig(tile, true);
      if (now.placed > prev.placed) sfx.place();
      if (now.kills > prev.kills) sfx.kill();
      if (s.mine && api!.sinceTick() > 0) {
        digT -= dt;
        if (digT <= 0) {
          sfx.dig(tile, false);
          digT = 0.17;
        }
      }
      const running = api!.paused() === null;
      const depth = w ? Math.floor(s.player.y) - surfaceAt(w, s.player.x) : 0;
      ambient!.tick(running && api!.visible(), { night: isNightFrac(s.clock), depth });
    }
    prev = now;
  }

  function frame(): void {
    if (!api || !canvas) return;
    if (!api.frozen) raf = requestAnimationFrame(frame);
    const nowT = performance.now() / 1000;
    const dt = lastT ? Math.min(0.1, nowT - lastT) : 0;
    lastT = nowT;
    if (!api.visible() && !api.frozen) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    // Pixel art needs no more than 2 device pixels per CSS pixel; past that
    // (phones at 2.6 or 3) it only costs fill time.
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const cw = canvas.clientWidth || 360;
    const ch = canvas.clientHeight || 640;
    if (canvas.width !== Math.round(cw * dpr)) canvas.width = Math.round(cw * dpr);
    if (canvas.height !== Math.round(ch * dpr)) canvas.height = Math.round(ch * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = st();
    const w = world();
    cam.w = cw;
    cam.h = ch;
    cam.ts = tileSize(cw);
    const time = api.frozen ? s.frames / 60 : nowT;

    // The player, a little ahead of the last step; the camera eases after.
    const lead = Math.min(api.sinceTick(), 1 / 20);
    const target = cameraTarget(s, cam, lead);
    if (!camReady || Math.hypot(target.x - cam.x, target.y - cam.y) > 24 || api.frozen) {
      cam.x = target.x;
      cam.y = target.y;
      camReady = true;
    } else {
      const k = 1 - Math.exp(-dt * 9);
      cam.x += (target.x - cam.x) * k;
      cam.y += (target.y - cam.y) * k;
    }
    // Snap to the screen's pixels so tiles don't shimmer.
    const px1 = 1 / (cam.ts * dpr);
    cam.x = Math.round(cam.x / px1) * px1;
    cam.y = Math.round(cam.y / px1) * px1;

    // Keep attacking while the button is held over a crawler.
    if (mouseDown === 0 && mouse && performance.now() - attackT > 420) {
      const c = crawlerAt(mouse.x, mouse.y);
      if (c !== null) {
        attack(c);
        attackT = performance.now();
      }
    }
    // A touch held long enough starts digging.
    for (const gst of gestures.values()) {
      if (gst.kind === 'world' && gst.touch && !gst.digging && performance.now() - gst.t0 >= HOLD_MS) {
        gst.digging = true;
        aimAt(tileAt(gst.x0, gst.y0), true);
      }
    }

    if (!renderer) renderer = makeRenderer(art());
    paintFrame(g, renderer, s, {
      cam,
      hud,
      rules: rules(),
      time,
      px: target.px,
      py: target.py,
      touch: isTouch(),
      host: api.host,
      paused: api.paused(),
    });
    if (!api.frozen) sounds(s, w, dt);
  }

  return {
    ownsPause: true,
    mount(host, a) {
      api = a;
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block;image-rendering:pixelated';
      canvas.style.cursor = `${pixelCursor()}crosshair`;
      canvas.setAttribute('aria-label', 'Strata: dig, build and light a world of falling sand');
      canvas.tabIndex = 0;
      // For end-to-end tests: where a tile's middle is on the canvas, in CSS px.
      (canvas as HTMLCanvasElement & { strataTileAt?: (x: number, y: number) => [number, number] }).strataTileAt = (x, y) => [
        (x + 0.5 - cam.x) * cam.ts + cam.w / 2,
        (y + 0.5 - cam.y) * cam.ts + cam.h / 2,
      ];
      host.appendChild(canvas);
      const ctxMenu = (e: Event) => e.preventDefault();
      const blur = () => releaseAll();
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') {
          mouse = null;
          hud.hover = null;
          if (mouseDown < 0) aimAt(null, false);
        }
      });
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('contextmenu', ctxMenu);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', blur);
      off.push(
        () => canvas?.removeEventListener('wheel', onWheel),
        () => canvas?.removeEventListener('contextmenu', ctxMenu),
        () => window.removeEventListener('keydown', onKeyDown),
        () => window.removeEventListener('keyup', onKeyUp),
        () => window.removeEventListener('blur', blur),
      );
      frame();
    },
    unmount() {
      cancelAnimationFrame(raf);
      raf = 0;
      if (api && !api.frozen) {
        try {
          if (hud.pauseOpen) api.setPaused(false);
          releaseAll();
        } catch {
          // The state may already be gone; nothing to release then.
        }
      }
      for (const f of off.splice(0)) f();
      sfx?.dispose();
      ambient?.dispose();
      sfx = null;
      ambient = null;
      renderer = null;
      canvas?.remove();
      canvas = null;
      api = null;
    },
  };
}
