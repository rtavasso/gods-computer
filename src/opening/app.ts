// The opening's 2D game on one canvas, which is also God's monitor: the dim
// noise during scene 1, the field (scenes 2 to 4), and inside the first
// universe (scenes 5 and 7); then the loop after it (D-053): more small
// universes, each a garden of its own, and large ones that play Burn-In
// (large.ts, over the canvas). Owns the clock, input, sound and saving; the
// room's scenes are handed in as a hook (main.ts).
import { createBuf, type PixBuf } from '../room/pixbuf.ts';
import type { NewSize } from '../room/script.ts';
import { measure, text, wrap } from '../room/font.ts';
import { createFieldAudio } from './audio.ts';
import { createDemo, type Demo, type DemoHost } from './demo.ts';
import { advance, createGarden, inside, order, plant, stepGarden, type Garden } from './garden.ts';
import type { Large } from './large.ts';
import * as N from './numbers.ts';
import {
  createPainter,
  createView,
  dissolve,
  gardenLayout,
  paintField,
  paintGarden,
  paintNoise,
  type Painter,
  type View,
} from './render.ts';
import { GARDEN_SEEDS, type Built } from './samples.ts';
import { awaySeconds, decodeGardens, decodePlays, decodeSim, encode, exportSave, importSave, writeSave, type Save, type Stage } from './save.ts';
import {
  buy,
  buyPress,
  catchUp,
  createSim,
  isBuilt,
  isUniverse,
  machineAt,
  machineR,
  paySeed,
  press,
  release,
  seedCost,
  seedReach,
  step,
  total,
  universe,
  upgrade,
  type Machine,
  type MachineKind,
  type News,
  type Sim,
} from './sim.ts';
import { NAMES, backKey, drawCursor, drawHud, gardenHud, hitAt, panel, tooltip, type Action, type Hit, type Tip, type UiState } from './ui.ts';

export type Mode = 'noise' | 'field' | 'inside';

export interface OpeningOptions {
  host: HTMLElement;
  /** Draw one deterministic frame and stop (screenshots). */
  freeze: boolean;
  /** Read and write the browser save. */
  persist: boolean;
  seed: number;
  /** Start from a named sample (built by playing). */
  built: Built | null;
  /** Start from a save. */
  save: Save | null;
  /** Start showing only the dim noise (scene 1 is on top). */
  noise: boolean;
  /** The room's house walk (scene 6). Resolves when God is back at the desk. */
  house(): Promise<void>;
  /** The room again, the first time a universe of a new size is made (D-053). Resolves when the field fills the window again. */
  newSize?(size: NewSize): Promise<void>;
  /** Play itself (demo.ts) until the player presses something. */
  watch?: boolean;
}

export interface Opening {
  readonly canvas: HTMLCanvasElement;
  stage(): Stage;
  mode(): Mode;
  /** Start the loop (or, frozen, draw the one frame). */
  start(): void;
  /** Scene 1 is over: the field fills the window. */
  beginField(): void;
  /** Hold the canvas at its size while a 3D scene samples it as a texture. */
  lockSize(on: boolean): void;
  /** Without a house scene: God's line, then the screen left alone for a while. */
  fallbackAway(): Promise<void>;
  exportSave(): string;
  importSave(text: string): boolean;
  dispose(): void;
}

/** The fallback's line, used only when the room has no house scene to play. */
export const AWAY_LINE = "I gotta get some food. I'll just leave this open.";
/** The frozen frame's clock, so screenshots repeat. */
const FREEZE_T = 2.25;

export function createOpening(opts: OpeningOptions): Opening {
  const { host } = opts;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', "God's computer: the field. Press and hold to grow structure.");
  canvas.tabIndex = 0;
  canvas.style.cssText =
    'position:absolute;left:0;top:0;display:block;image-rendering:pixelated;image-rendering:crisp-edges;cursor:none;touch-action:none;outline:none;user-select:none;-webkit-user-select:none';
  host.appendChild(canvas);
  const live = document.createElement('div');
  live.setAttribute('aria-live', 'polite');
  live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
  host.appendChild(live);
  const ctx = canvas.getContext('2d');
  const audio = createFieldAudio();

  // ---- state ----
  let sim: Sim = createSim(opts.seed);
  /** Each small universe's garden, by its id; `garden` is the one the player is in, or was last. */
  let gardens = new Map<number, Garden>();
  let garden: Garden | null = null;
  let here: number | null = null;
  /** Each large universe's Burn-In as last saved, by its id. */
  const plays = new Map<number, unknown>();
  let large: Large | null = null;
  /** A large universe is being opened (its code loads first): the page isn't ready until it is up. */
  let opening = false;
  let stage: Stage = opts.noise ? 'room' : 'field';
  let mode: Mode = opts.noise ? 'noise' : 'field';
  const ui: UiState = { placing: null, menu: null, cursor: { x: 0, y: 0, visible: false, down: false }, tips: [] };
  let hits: Hit[] = [];
  let idle = 0;
  let pressed = false;
  let coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  if (opts.save) {
    sim = decodeSim(opts.save);
    gardens = decodeGardens(opts.save);
    for (const [id, st] of decodePlays(opts.save)) plays.set(id, st);
    stage = opts.save.stage === 'room' ? 'field' : opts.save.stage;
    const away = awaySeconds(opts.save);
    catchUp(sim, away);
    if (stage === 'garden' || stage === 'free')
      for (const g of gardens.values()) advance(g, Math.min(N.GARDEN_AWAY_MAX, Math.floor(away * N.GARDEN_AWAY_HZ)));
    mode = stage === 'universe' || stage === 'garden' || stage === 'away' ? 'inside' : 'field';
  }
  if (opts.built) {
    const b = opts.built;
    sim = b.sim;
    const first = universe(sim);
    gardens = b.gardens ?? new Map(b.garden && first ? [[first.id, b.garden]] : []);
    if (b.here !== undefined) here = b.here;
    stage = b.stage;
    mode = b.mode;
    ui.menu = b.menu;
    ui.placing = b.placing;
    idle = b.idle;
  }
  here ??= universe(sim)?.id ?? null;
  garden = here === null ? null : (gardens.get(here) ?? null);
  if (stage === 'free') sim.seen.more = true;

  let view: View = createView(window.innerWidth, window.innerHeight);
  let pf: Painter = createPainter(view);
  let pg: Painter = createPainter(view, 5);
  let out: PixBuf = createBuf(view.bw, view.bh);
  let image: ImageData | null = null;
  let locked = false;
  let dirty = false;

  if (opts.built?.cursor) {
    const c = opts.built.cursor;
    if (mode === 'field') ui.cursor = { x: c.x - view.ox, y: c.y - view.oy, visible: true, down: c.down };
    else if (garden) {
      const L = gardenLayout(view, garden.n);
      ui.cursor = { x: L.x + c.x * L.cell, y: L.y + c.y * L.cell, visible: true, down: false };
    }
    if (c.down && mode === 'field') {
      sim.hand.x = c.x;
      sim.hand.y = c.y;
    }
  }

  let clock = opts.freeze ? FREEZE_T : 0;
  let acc = 0;
  let gardenAcc = 0;
  let seedingSince = 0;
  let handingOff = false;
  let plantsAtReturn = garden?.plants ?? 0;
  /** Milestones told as tips, one at a time, each for a few seconds. */
  const flashes: { text: string; id: number | null; key: string; since: number | null }[] = [];
  let pulses: { x: number; y: number; born: number }[] = [];
  let transition: { kind: 'enter' | 'back'; start: number; from: Uint8ClampedArray; cx: number; cy: number } | null = null;
  /** God's room is up over the field (a new size's scene): the field takes no input. */
  let inRoom = false;
  let curtain: { start: number; text: string; hold: number } | null = null;
  let pointer: { id: number; does: 'grow' | 'ui' | 'plant' | 'none' } | null = null;
  let raf = 0;
  let last = 0;
  let lastSave = 0;
  let drawn = false;
  let disposed = false;
  const told = new Set<string>();

  function size(): void {
    const v = createView(window.innerWidth, window.innerHeight);
    if (v.bw !== view.bw || v.bh !== view.bh || v.scale !== view.scale || !image) {
      const dx = v.ox - view.ox;
      const dy = v.oy - view.oy;
      view = v;
      pf = createPainter(view);
      pg = createPainter(view, 5);
      out = createBuf(view.bw, view.bh);
      canvas.width = view.bw;
      canvas.height = view.bh;
      image = ctx ? ctx.createImageData(view.bw, view.bh) : null;
      ui.cursor.x -= dx;
      ui.cursor.y -= dy;
      transition = null;
    }
    canvas.style.width = `${view.bw * view.scale}px`;
    canvas.style.height = `${view.bh * view.scale}px`;
  }
  size();

  function onResize(): void {
    if (locked) dirty = true;
    else size();
  }
  window.addEventListener('resize', onResize);

  // ---- saving ----
  function save(force = false): void {
    if (!opts.persist || stage === 'room') return;
    const now = performance.now();
    if (!force && now - lastSave < 5000) return;
    lastSave = now;
    keepLarge();
    writeSave(encode(stage, sim, gardens, Date.now(), plays));
  }

  function setStage(s: Stage): void {
    stage = s;
    if (s === 'free') sim.seen.more = true;
    document.body.dataset.stage = s;
    save(true);
  }

  function say(key: string, msg: string): void {
    if (told.has(key)) return;
    told.add(key);
    live.textContent = msg;
  }

  // ---- tips ----
  function word(): string {
    return coarse ? 'TAP' : 'CLICK';
  }

  function tips(): Tip[] {
    const out: Tip[] = [];
    if (mode === 'field') {
      const u = universe(sim);
      if (ui.placing) out.push({ text: `PLACE THE ${NAMES[ui.placing]}.`, at: null, place: 'bottom' });
      else if (stage === 'field' && !pressed && sim.free + sim.held === 0 && sim.machines.length === 0 && idle > 5)
        out.push({ text: 'PRESS AND HOLD.', at: null, place: 'bottom' });
      else if (sim.seen.prompt && !u) out.push({ text: 'THERE IS ENOUGH HERE FOR A UNIVERSE.', at: null, place: 'bottom' });
      else if (u && isBuilt(u) && stage === 'field' && ui.menu !== u.id)
        out.push({ text: `${word()} IT.`, at: { x: u.x - view.ox, y: u.y - view.oy + N.UNIVERSE_R }, place: 'bottom' });
    } else if (mode === 'inside' && garden) {
      if (stage === 'universe' && garden.plants === 0) out.push({ text: 'PUT SOMETHING IN.', at: null, place: 'top' });
      if (stage === 'garden' && garden.plants === plantsAtReturn) {
        out.push({ text: 'IT GREW WHILE YOU WERE GONE.', at: null, place: 'top' });
        out.push({ text: `THIS IS A GAME YOU CAN PLAY. ${word()} TO ADD LIFE.`, at: null, place: 'bottom' });
      }
    }
    if (!out.length && !transition && (stage === 'garden' || stage === 'free')) {
      const f = flashes[0];
      if (f) {
        f.since ??= clock;
        if (clock - f.since > N.NEWS_SECONDS) flashes.shift();
        else {
          const u = f.id === null ? null : byId(f.id);
          const at = mode === 'field' && u ? { x: u.x - view.ox, y: u.y - view.oy + machineR(u.kind) } : null;
          out.push({ text: f.text, at, place: 'bottom' });
        }
      }
    }
    return out;
  }

  function byId(id: number): Machine | null {
    return sim.machines.find((m) => m.id === id) ?? null;
  }

  /** A milestone reached: told once, as a tip and to a screen reader. */
  function tell(n: News): void {
    const text =
      n.kind === 'glow'
        ? 'THIS UNIVERSE IS A QUARTER GROWN. GENERATORS NEAR IT THROW TWICE AS FAST.'
        : n.kind === 'tier2'
          ? 'HALF GROWN. A CONDENSER CAN PRESS NOW: WHEN IT IS FULL, ITS RINGS FOLD INTO LIQUID.'
          : n.kind === 'reach'
            ? 'THREE QUARTERS GROWN. CONDENSERS CAN REACH FURTHER.'
            : 'FULLY GROWN. A LARGER UNIVERSE CAN BE MADE.';
    const key = n.kind === 'glow' ? `glow${n.id}` : n.kind;
    flashes.push({ text, id: n.kind === 'glow' ? n.id : null, key, since: null });
    say(key, text.charAt(0) + text.slice(1).toLowerCase());
  }

  // ---- the hand-off to the house (scene 6) and back (scene 7) ----
  async function handOff(): Promise<void> {
    if (!garden || handingOff) return;
    handingOff = true;
    // nothing planted in time: the garden gets a start of its own
    let k = 0;
    while (garden.plants < 1 && k < GARDEN_SEEDS.length) {
      const s = GARDEN_SEEDS[k++];
      if (s) plant(garden, s[0], s[1]);
    }
    const startGen = garden.gen;
    const t0 = performance.now();
    ui.cursor.visible = false;
    release(sim);
    pointer = null;
    setStage('away');
    try {
      await opts.house();
    } catch (e) {
      console.warn('[opening] the house scene failed; carrying on', e);
    }
    if (disposed) return;
    const secs = (performance.now() - t0) / 1000;
    const want = Math.min(N.GARDEN_AWAY_MAX, Math.max(N.GARDEN_RETURN_MIN, Math.round(secs * N.GARDEN_HZ)));
    const done = garden.gen - startGen;
    if (done < want) advance(garden, want - done);
    plantsAtReturn = garden.plants;
    mode = 'inside';
    handingOff = false;
    setStage('garden');
    say('garden', 'It grew while you were gone. This is a game you can play: tap to add life.');
  }

  /**
   * The room comes back the first time a universe of a new size is made
   * (D-053): God at his desk, a few lines, and back in through the monitor.
   * The first small universe is the opening's own, so only the first large
   * one does this. The field keeps running underneath, on God's monitor.
   */
  async function newSize(kind: MachineKind): Promise<void> {
    if (kind !== 'large' || sim.bought.large !== 1 || !opts.newSize || opts.freeze || inRoom) return;
    inRoom = true;
    ui.menu = null;
    ui.placing = null;
    ui.cursor.visible = false;
    release(sim);
    pointer = null;
    document.body.dataset.room = 'large';
    say('room', "God's room. He sees the large universe.");
    try {
      await opts.newSize('large');
    } catch (e) {
      console.warn('[opening] the room could not play; carrying on', e);
    }
    inRoom = false;
    delete document.body.dataset.room;
  }

  /** Go into a universe: a small one's garden on this canvas, a large one's Burn-In over it. */
  function enterUniverse(id?: number): void {
    const u = id === undefined ? universe(sim) : byId(id);
    if (!u || !isUniverse(u.kind) || !isBuilt(u) || mode !== 'field' || large) return;
    ui.menu = null;
    ui.placing = null;
    release(sim);
    if (u.kind === 'large') {
      void openLarge(u);
      return;
    }
    const first = u.id === universe(sim)?.id;
    here = u.id;
    garden = gardens.get(u.id) ?? null;
    if (!garden) {
      garden = createGarden(first ? opts.seed : (opts.seed + u.id * 7919) >>> 0);
      gardens.set(u.id, garden);
    }
    transition = { kind: 'enter', start: clock, from: fieldFrame(), cx: u.x - view.ox, cy: u.y - view.oy };
    mode = 'inside';
    audio.enter();
    if (stage === 'field') {
      seedingSince = clock;
      setStage('universe');
      say('enter', 'Inside the universe. It is empty. Put something in.');
    }
    canvas.setAttribute('aria-label', first ? 'Inside the first universe. Tap to plant.' : 'Inside a universe. Tap to plant; each seed costs structure from the field.');
  }

  /** A large universe: Burn-In, mounted over the canvas while the field runs on beneath. */
  async function openLarge(u: Machine): Promise<void> {
    if (opening) return;
    opening = true;
    const { mountLarge } = await import('./large.ts').finally(() => {
      opening = false;
    });
    if (disposed || large) return;
    large = mountLarge(host, {
      id: u.id,
      saved: plays.get(u.id),
      seed: (opts.seed ^ Math.imul(u.id, 0x9e3779b1)) >>> 0,
      onchange(state, order) {
        plays.set(u.id, state);
        u.order = order;
        save();
      },
      onback: closeLarge,
    });
    ui.cursor.visible = false;
    document.body.dataset.inside = 'large';
    say(`large${u.id}`, 'Inside a large universe: Burn-In.');
    if (!drawn) render();
  }

  function keepLarge(): void {
    if (large) plays.set(large.id(), large.state());
  }

  function closeLarge(): void {
    if (!large) return;
    keepLarge();
    large.dispose();
    large = null;
    delete document.body.dataset.inside;
    canvas.focus({ preventScroll: true });
    save(true);
  }

  function goBack(): void {
    if (mode !== 'inside' || (stage !== 'garden' && stage !== 'free')) return;
    const u = here === null ? universe(sim) : byId(here);
    paintInside();
    transition = { kind: 'back', start: clock, from: pg.buf.data.slice(), cx: u ? u.x - view.ox : view.bw >> 1, cy: u ? u.y - view.oy : view.bh >> 1 };
    mode = 'field';
    if (stage === 'garden') setStage('free');
    canvas.setAttribute('aria-label', "God's computer: the field. Press and hold to grow structure.");
  }

  // ---- input ----
  function toBuf(e: PointerEvent): { x: number; y: number } {
    const r = canvas.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / view.scale), y: Math.floor((e.clientY - r.top) / view.scale) };
  }

  function act(a: Action): void {
    if (a.type === 'recipe') {
      ui.placing = ui.placing === a.kind ? null : a.kind;
      ui.menu = null;
    } else if (a.type === 'upgrade') {
      if (upgrade(sim, a.id)) audio.built();
    } else if (a.type === 'press') {
      if (buyPress(sim, a.id)) audio.built();
    } else if (a.type === 'enter') enterUniverse(a.id);
    else if (a.type === 'back') goBack();
  }

  function onDown(e: PointerEvent): void {
    if (opts.freeze || mode === 'noise' || stage === 'away' || transition || large || inRoom) return;
    stopWatching();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    audio.unlock();
    coarse = e.pointerType !== 'mouse';
    const p = toBuf(e);
    ui.cursor = { x: p.x, y: p.y, visible: true, down: true };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // the pointer may already be gone
    }
    const h = hitAt(hits, p.x, p.y);
    if (h) {
      pointer = { id: e.pointerId, does: 'ui' };
      act(h.action);
      return;
    }
    if (mode === 'inside') {
      pointer = { id: e.pointerId, does: 'plant' };
      plantAt(p.x, p.y);
      return;
    }
    const wx = p.x + view.ox;
    const wy = p.y + view.oy;
    if (ui.placing) {
      const kind = ui.placing;
      const m = buy(sim, kind, wx, wy);
      pointer = { id: e.pointerId, does: 'none' };
      if (m) {
        ui.placing = null;
        if (kind === 'universe' && sim.funnel) {
          audio.funnel();
          say('universe', 'The universe draws everything in.');
        }
        void newSize(kind);
      }
      return;
    }
    const m = machineAt(sim, wx, wy, 2);
    if (m && isBuilt(m)) {
      ui.menu = ui.menu === m.id ? null : m.id;
      pointer = { id: e.pointerId, does: 'none' };
      return;
    }
    if (ui.menu !== null) {
      ui.menu = null;
      pointer = { id: e.pointerId, does: 'none' };
      return;
    }
    pressed = true;
    idle = 0;
    pointer = { id: e.pointerId, does: 'grow' };
    press(sim, wx, wy);
  }

  function onMove(e: PointerEvent): void {
    if (opts.freeze || demo) return;
    const p = toBuf(e);
    ui.cursor.x = p.x;
    ui.cursor.y = p.y;
    ui.cursor.visible = mode !== 'noise' && (e.pointerType === 'mouse' || pointer !== null || ui.placing !== null);
    if (pointer?.id === e.pointerId && pointer.does === 'grow') {
      sim.hand.x = p.x + view.ox;
      sim.hand.y = p.y + view.oy;
    }
  }

  function onUp(e: PointerEvent): void {
    if (pointer?.id !== e.pointerId) return;
    if (pointer.does === 'grow') release(sim);
    pointer = null;
    ui.cursor.down = false;
    if (e.pointerType !== 'mouse' && !ui.placing) ui.cursor.visible = false;
  }

  function onLeave(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && !pointer) ui.cursor.visible = false;
  }

  function onKey(e: KeyboardEvent): void {
    if (opts.freeze || large || inRoom) return;
    if (mode !== 'noise' && stage !== 'away') stopWatching();
    audio.unlock();
    if (e.key !== 'Escape') return;
    if (ui.placing) ui.placing = null;
    else if (ui.menu !== null) ui.menu = null;
    else if (mode === 'inside') goBack();
  }

  function onContext(e: Event): void {
    e.preventDefault();
    ui.placing = null;
  }

  function plantAt(bx: number, by: number): void {
    if (!garden || (stage !== 'universe' && stage !== 'garden' && stage !== 'free')) return;
    const L = gardenLayout(view, garden.n);
    const gx = Math.floor((bx - L.x) / L.cell);
    const gy = Math.floor((by - L.y) / L.cell);
    if (!inside(garden, gx, gy)) return;
    const u = here === null ? null : byId(here);
    // the opening's seeds are free; from scene 7 on, each costs structure from the field
    if (stage !== 'universe') {
      if (!u || !paySeed(sim, u)) {
        const key = 'short';
        if (!flashes.some((f) => f.key === key)) flashes.unshift({ text: `A SEED COSTS ${seedCost(sim)}. THE FIELD HAS ${total(sim)}.`, id: null, key, since: null });
        say(`short${seedCost(sim)}`, `Not enough structure: a seed costs ${seedCost(sim)}.`);
        return;
      }
    }
    plant(garden, gx, gy, u ? seedReach(u) : N.SEED_REACH);
    pulses.push({ x: gx, y: gy, born: clock });
    audio.click();
    if (stage === 'universe') say(`seed${garden.plants}`, `Seed ${garden.plants} planted.`);
  }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('contextmenu', onContext);
  window.addEventListener('keydown', onKey);

  // ---- watching (?watch=1): the opening plays itself ----
  let demo: Demo | null = opts.watch && !opts.freeze ? createDemo(demoHost()) : null;

  function demoHost(): DemoHost {
    return {
      sim,
      mode: () => mode,
      stage: () => stage,
      plants: () => garden?.plants ?? 0,
      cursor(x, y, down) {
        if (mode === 'field') {
          ui.cursor = { x: Math.round(x) - view.ox, y: Math.round(y) - view.oy, visible: true, down };
          if (down && !sim.hand.down) {
            pressed = true;
            idle = 0;
            press(sim, Math.round(x), Math.round(y));
          }
          if (down) {
            sim.hand.x = Math.round(x);
            sim.hand.y = Math.round(y);
          } else if (sim.hand.down) release(sim);
        } else if (mode === 'inside' && garden) {
          const L = gardenLayout(view, garden.n);
          ui.cursor = { x: Math.round(L.x + (x + 0.5) * L.cell), y: Math.round(L.y + (y + 0.5) * L.cell), visible: true, down: false };
        }
      },
      hideCursor() {
        ui.cursor.visible = false;
      },
      recipe(kind) {
        ui.placing = kind;
        ui.menu = null;
      },
      place(kind, wx, wy) {
        const m = buy(sim, kind, wx, wy);
        if (m) {
          ui.placing = null;
          if (kind === 'universe' && sim.funnel) {
            audio.funnel();
            say('universe', 'The universe draws everything in.');
          }
          void newSize(kind);
        }
        return m;
      },
      menu(id) {
        ui.menu = id;
      },
      upgrade(id) {
        const ok = upgrade(sim, id);
        if (ok) audio.built();
        return ok;
      },
      enter: () => enterUniverse(),
      plant(gx, gy) {
        if (!garden) return;
        const L = gardenLayout(view, garden.n);
        plantAt(L.x + gx * L.cell + (L.cell >> 1), L.y + gy * L.cell + (L.cell >> 1));
      },
      back: goBack,
    };
  }

  /** Any press or key of the player's own ends the watching; they play on from there. */
  function stopWatching(): void {
    if (!demo) return;
    demo = null;
    release(sim);
    ui.placing = null;
  }

  // ---- drawing ----
  function fieldFrame(): Uint8ClampedArray {
    paintField(pf, sim, { t: clock, selected: null });
    return pf.buf.data.slice();
  }

  function paintInside(): void {
    if (!garden) return;
    paintGarden(pg, garden, {
      t: clock,
      pulses: pulses.map((p) => ({ x: p.x, y: p.y, age: clock - p.born })),
      seeding: stage === 'universe',
    });
    hudBox = stage === 'garden' || stage === 'free' ? gardenHud(pg.buf, view, sim.held, seedCost(sim), order(garden)) : null;
  }
  let hudBox: ReturnType<typeof gardenHud> | null = null;

  function drawCurtain(buf: PixBuf): void {
    if (!curtain) return;
    const t = clock - curtain.start;
    const fadeIn = 3.2;
    if (t > fadeIn + 0.8 + curtain.hold + 0.8) {
      curtain = null;
      return;
    }
    const dark = t < fadeIn ? 0 : t < fadeIn + 0.8 ? (t - fadeIn) / 0.8 : t < fadeIn + 0.8 + curtain.hold ? 1 : Math.max(0, 1 - (t - fadeIn - 0.8 - curtain.hold) / 0.8);
    if (t < fadeIn + 0.4) {
      const lines = wrap(curtain.text, Math.min(220, buf.w - 24));
      const w = Math.max(...lines.map((l) => measure(l))) + 14;
      const h = lines.length * 10 + 9;
      const x = Math.round((buf.w - w) / 2);
      const y = buf.h - h - 10;
      panel(buf, x, y, w, h, 13);
      const chars = Math.floor(t * 30);
      let used = 0;
      lines.forEach((l, k) => {
        text(buf, x + 7, y + 5 + k * 10, l, [236, 232, 244], 1, Math.max(0, chars - used));
        used += [...l].length + 1;
      });
    }
    if (dark > 0) {
      const d = buf.data;
      for (let y = 0; y < buf.h; y++)
        for (let x = 0; x < buf.w; x++) {
          if (((x * 7 + y * 13) % 16) / 16 >= dark) continue;
          const i = (y * buf.w + x) * 4;
          d[i] = 4;
          d[i + 1] = 4;
          d[i + 2] = 8;
        }
    }
  }

  function render(): void {
    ui.tips = tips();
    hits = [];
    if (mode === 'noise') {
      paintNoise(pf, clock);
      out.data.set(pf.buf.data);
    } else if (transition) {
      const u = Math.min(1, (clock - transition.start) / (transition.kind === 'enter' ? 0.9 : 0.7));
      let to: Uint8ClampedArray;
      if (transition.kind === 'enter') {
        paintInside();
        to = pg.buf.data;
      } else {
        paintField(pf, sim, { t: clock, selected: null });
        to = pf.buf.data;
      }
      dissolve(out, transition.from, to, transition.cx, transition.cy, u);
      if (u >= 1) transition = null;
    } else if (mode === 'field') {
      paintField(pf, sim, { t: clock, selected: ui.menu });
      hits = drawHud(pf.buf, sim, view, ui, clock);
      drawCursor(pf.buf, ui, clock, pointer?.does === 'grow' || (opts.freeze && ui.cursor.down));
      out.data.set(pf.buf.data);
    } else {
      paintInside();
      if (stage === 'garden' || stage === 'free') backKey(pg.buf, hits);
      for (const tip of ui.tips) tooltip(pg.buf, view, tip, null, hudBox);
      drawCurtain(pg.buf);
      if (stage !== 'away') drawCursor(pg.buf, ui, clock, false);
      out.data.set(pg.buf.data);
    }
    if (ctx && image) {
      image.data.set(out.data);
      ctx.putImageData(image, 0, 0);
    }
    if (!drawn && !opening) {
      drawn = true;
      document.body.dataset.ready = '1';
    }
    reveals();
  }

  function reveals(): void {
    const s = sim.seen;
    const list = Object.entries(s)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (universe(sim)) list.push('universe');
    const r = list.join(' ');
    if (document.body.dataset.reveal !== r) document.body.dataset.reveal = r;
    const k = Object.entries(sim.unlocked)
      .filter(([, v]) => v)
      .map(([key]) => key)
      .join(' ');
    if (document.body.dataset.unlocked !== k) document.body.dataset.unlocked = k;
    const n = String(sim.machines.filter((m) => isUniverse(m.kind)).length);
    if (document.body.dataset.universes !== n) document.body.dataset.universes = n;
    const seeds = String(sim.bought.seeds);
    if (document.body.dataset.seeds !== seeds) document.body.dataset.seeds = seeds;
    document.body.dataset.mode = mode;
    document.body.dataset.stage = stage;
    // where the drawn cursor is, in CSS pixels on the canvas, so a test can press where a sample points
    const at = ui.cursor.visible ? `${Math.round((ui.cursor.x + 0.5) * view.scale)},${Math.round((ui.cursor.y + 0.5) * view.scale)}` : '';
    if (canvas.dataset.cursor !== at) canvas.dataset.cursor = at;
    if (s.loose) say('loose', `Loose structure: ${sim.free}. It wears away.`);
    if (s.recipes) say('recipes', 'A recipe: generator, 120.');
    if (s.condenser) say('condenser', 'A recipe: condenser, 160.');
    if (s.held) say('held', 'Held structure stays.');
    if (s.prompt) say('prompt', 'There is enough here for a universe.');
  }

  // ---- the loop ----
  function tick(now: number): void {
    if (disposed) return;
    const dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
    last = now;
    clock += dt;
    if (mode !== 'noise') {
      const speed = demo ? demo.tick(dt) : 1;
      if (demo?.done) demo = null;
      const most = Math.max(6, Math.ceil(speed * 3));
      acc += dt * speed;
      let n = 0;
      while (acc >= N.DT && n++ < most) {
        step(sim);
        acc -= N.DT;
      }
      if (n >= most) acc = 0;
      if (mode === 'field' && !pointer) idle += dt;
    }
    if (gardens.size && (stage === 'away' || stage === 'garden' || stage === 'free')) {
      gardenAcc += dt * N.GARDEN_HZ;
      while (gardenAcc >= 1) {
        for (const g of gardens.values()) stepGarden(g);
        gardenAcc -= 1;
      }
    }
    for (const [id, g] of gardens) {
      const u = byId(id);
      if (u) u.order = order(g);
    }
    for (const n of sim.news.splice(0)) tell(n);
    if (stage === 'universe' && garden && !handingOff && !transition) {
      if (garden.plants >= N.SEEDS_TO_HANDOFF || clock - seedingSince >= N.HANDOFF_SECONDS) {
        // let the last seed pulse a moment before God gets up
        const lastPlant = pulses.length ? (pulses[pulses.length - 1]?.born ?? 0) : 0;
        if (clock - lastPlant > 1.2) void handOff();
      }
    }
    pulses = pulses.filter((p) => clock - p.born < 2);
    const fx = sim.fx;
    if (fx.settle > 0) for (let k = 0; k < Math.min(3, fx.settle); k++) audio.click();
    if (fx.built > 0) audio.built();
    if (fx.pressed > 0) audio.press();
    fx.pressed = 0;
    fx.settle = 0;
    fx.built = 0;
    fx.landed = 0;
    render();
    if (mode !== 'noise') save();
    raf = requestAnimationFrame(tick);
  }

  function onHide(): void {
    if (document.visibilityState === 'hidden') save(true);
  }
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);

  return {
    canvas,
    stage: () => stage,
    mode: () => mode,
    start() {
      for (const n of sim.news.splice(0)) tell(n);
      const L = opts.built?.large === undefined ? null : byId(opts.built.large);
      if (L) void openLarge(L);
      if (opts.freeze) {
        render();
        return;
      }
      raf = requestAnimationFrame(tick);
      // a reload while God was away: the house plays again, then the garden
      if (stage === 'away') void handOff();
      else if (stage === 'universe') seedingSince = clock;
    },
    beginField() {
      mode = 'field';
      setStage('field');
      idle = 0;
      say('field', 'The field. Press and hold to grow structure; it wears away unless something holds it.');
    },
    lockSize(on: boolean) {
      locked = on;
      if (!on && dirty) {
        dirty = false;
        size();
      }
    },
    fallbackAway() {
      const hold = N.HOUSE_FALLBACK_SECONDS;
      curtain = { start: clock, text: AWAY_LINE, hold };
      // resolves while the screen is still dark, so the garden's catch-up happens unseen; the dark then lifts
      return new Promise<void>((resolve) => {
        setTimeout(resolve, (3.2 + 0.8 + hold) * 1000);
      });
    },
    exportSave() {
      keepLarge();
      return exportSave(encode(stage, sim, gardens, Date.now(), plays));
    },
    importSave(textIn: string) {
      const s = importSave(textIn);
      if (!s) return false;
      writeSave(s);
      return true;
    },
    dispose() {
      disposed = true;
      large?.dispose();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      audio.dispose();
      canvas.remove();
      live.remove();
    },
  };
}
