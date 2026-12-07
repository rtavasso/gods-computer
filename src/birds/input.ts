// The bird game's controls (docs/universes/birds.md "Controls"): keys, mouse
// and touch become one StepInput per sim step, plus pointer events for the
// Avian app on the lowered phone.
//
// InputMapper is plain logic (no DOM): events go in as numbers, so tests can
// drive it. bindInput() is the thin DOM layer: it listens on an element,
// normalizes events, and handles pointer lock and the context menu.
//
// Desktop: Space holds the seed hand out or rests it; WASD/arrows steady it;
// 1-5 change seed; hold the right mouse button (or toggle E) to raise the
// phone; the mouse aims, the wheel zooms, left click is the shutter; with the
// phone lowered the mouse uses Avian (wheel scrolls, click taps). Esc opens
// the menu (and lowers the phone).
//
// Touch: hold anywhere on the left half to hold the seed hand out, and move
// that thumb against the drift; drag the phone's screen to use Avian; the
// scene's keys raise and lower the phone, zoom and fire; drag on the right
// half to aim while raised.
import { SEED_IDS, type SeedId } from './species.ts';
import { emptyInput, type StepInput } from './sim/controls.ts';

/** A pointer event for the Avian app, in its logical px (390 × 844). */
export type AvianPointer =
  | { type: 'down' | 'move' | 'up'; x: number; y: number }
  | { type: 'wheel'; dy: number };

export type TouchKeyAction = 'raise' | 'lower' | 'shutter' | 'zoom';

/** An on-screen key the scene draws for touch (on the phone's edge or the viewfinder), in viewport px. */
export interface TouchKey {
  action: TouchKeyAction;
  /** For 'zoom': the zoom it sets. */
  zoom?: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What the scene tells the controls about the screen. */
export interface InputLayout {
  /** Viewport size, CSS px. */
  readonly width: number;
  readonly height: number;
  /** A viewport point on the lowered phone's screen, in Avian's logical px; null when it isn't on the screen. */
  toApp(x: number, y: number): { x: number; y: number } | null;
  /** The touch keys showing now (the phone raised or not). */
  touchKeys(raised: boolean): readonly TouchKey[];
}

export interface InputSettings {
  /** Aim per px of mouse movement at 1× zoom, radians. */
  mouseAim: number;
  /** Aim per px of touch drag at 1× zoom, radians. */
  touchAim: number;
  /** Zoom per px of wheel (× e^(−dy·k)). */
  wheelZoom: number;
  invertY: boolean;
}

export const DEFAULT_SETTINGS: InputSettings = { mouseAim: 0.0022, touchAim: 0.0045, wheelZoom: 0.0018, invertY: false };

const STEER: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

function seedKey(code: string): SeedId | null {
  const m = /^(?:Digit|Numpad)([1-5])$/.exec(code);
  return m ? (SEED_IDS[Number(m[1]) - 1] ?? null) : null;
}

type TouchRole = 'seed' | 'aim' | 'avian' | 'key' | 'none';

interface TouchTrack {
  role: TouchRole;
  key: TouchKey | null;
  x: number;
  y: number;
}

function inRect(k: TouchKey, x: number, y: number): boolean {
  return x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h;
}

/** Keys, mouse and touch in; StepInput and Avian pointer events out. */
export class InputMapper {
  layout: InputLayout;
  settings: InputSettings;

  // what's held
  private keys = new Set<string>();
  private handToggled = false;
  private raiseToggled = false;
  private rmb = false;
  private lmbShutter = false;
  /** The left button pressed on Avian (its last app position). */
  private avianPress: { x: number; y: number } | null = null;
  private touches = new Map<number, TouchTrack>();

  // accumulated until the next step
  private aimX = 0;
  private aimY = 0;
  private thumbX = 0;
  private thumbY = 0;
  private zoomMul = 1;
  private zoomTo = 0;
  private seed: SeedId | null = null;
  /** A shutter press since the last step (so a click shorter than a step still fires). */
  private tapShutter = false;
  private avian: AvianPointer[] = [];
  private menu = false;

  constructor(layout: InputLayout, settings: InputSettings = DEFAULT_SETTINGS) {
    this.layout = layout;
    this.settings = { ...settings };
  }

  // ------------------------------------------------------------ state

  /** The seed hand is wanted out. */
  get handOut(): boolean {
    return this.handToggled || this.seedTouch() !== null;
  }

  /** The phone is wanted raised. */
  get phoneRaised(): boolean {
    return this.raiseToggled || this.rmb;
  }

  private seedTouch(): TouchTrack | null {
    for (const t of this.touches.values()) if (t.role === 'seed') return t;
    return null;
  }

  private setRaised(toggled: boolean): void {
    const was = this.phoneRaised;
    this.raiseToggled = toggled;
    this.raisedChanged(was);
  }

  private raisedChanged(was: boolean): void {
    const now = this.phoneRaised;
    if (now === was) return;
    if (now) {
      // Avian goes inactive (the app drops its own press); our press goes too
      this.avianPress = null;
      for (const t of this.touches.values()) if (t.role === 'avian') t.role = 'none';
    } else {
      this.lmbShutter = false;
      for (const t of this.touches.values()) if (t.role === 'aim' || (t.role === 'key' && t.key?.action === 'shutter')) t.role = 'none';
    }
  }

  // ------------------------------------------------------------ keyboard

  /** A key went down (KeyboardEvent.code). Returns true when the game used it. */
  keyDown(code: string, repeat = false): boolean {
    if (code === 'Space') {
      if (!repeat) this.handToggled = !this.handToggled;
      return true;
    }
    if (STEER[code]) {
      this.keys.add(code);
      return true;
    }
    const seed = seedKey(code);
    if (seed) {
      if (!repeat) this.seed = seed;
      return true;
    }
    if (code === 'KeyE') {
      if (!repeat) this.setRaised(!this.raiseToggled);
      return true;
    }
    if (code === 'Escape') {
      if (!repeat) {
        this.menu = true;
        const was = this.phoneRaised;
        this.raiseToggled = false;
        this.rmb = false;
        this.raisedChanged(was);
      }
      return true;
    }
    return false;
  }

  keyUp(code: string): void {
    this.keys.delete(code);
  }

  // ------------------------------------------------------------ mouse (viewport px; button 0 left, 2 right)

  mouseDown(button: number, x: number, y: number): void {
    if (button === 2) {
      const was = this.phoneRaised;
      this.rmb = true;
      this.raisedChanged(was);
      return;
    }
    if (button !== 0) return;
    if (this.phoneRaised) {
      this.lmbShutter = true;
      this.tapShutter = true;
      return;
    }
    const p = this.layout.toApp(x, y);
    if (p) {
      this.avianPress = p;
      this.avian.push({ type: 'down', x: p.x, y: p.y });
    }
  }

  mouseUp(button: number, x: number, y: number): void {
    if (button === 2) {
      const was = this.phoneRaised;
      this.rmb = false;
      this.raisedChanged(was);
      return;
    }
    if (button !== 0) return;
    this.lmbShutter = false;
    if (this.avianPress) {
      const p = this.layout.toApp(x, y) ?? this.avianPress;
      this.avian.push({ type: 'up', x: p.x, y: p.y });
      this.avianPress = null;
    }
  }

  /** The mouse moved: position (viewport px) and movement since the last event (px; valid under pointer lock). */
  mouseMove(x: number, y: number, dx: number, dy: number): void {
    if (this.phoneRaised) {
      this.aimX += dx * this.settings.mouseAim;
      this.aimY += dy * this.settings.mouseAim;
      return;
    }
    const p = this.layout.toApp(x, y);
    if (p) {
      if (this.avianPress) this.avianPress = p;
      this.avian.push({ type: 'move', x: p.x, y: p.y });
    }
  }

  /** Wheel, in px (down positive). */
  wheel(dy: number): void {
    if (this.phoneRaised) this.zoomMul *= Math.exp(-dy * this.settings.wheelZoom);
    else this.avian.push({ type: 'wheel', dy });
  }

  // ------------------------------------------------------------ touch (viewport px)

  touchStart(id: number, x: number, y: number): void {
    const raised = this.phoneRaised;
    const key = this.layout.touchKeys(raised).find((k) => inRect(k, x, y)) ?? null;
    let role: TouchRole = 'none';
    if (key) {
      role = 'key';
      if (key.action === 'raise') this.setRaised(true);
      else if (key.action === 'lower') {
        const was = this.phoneRaised;
        this.raiseToggled = false;
        this.rmb = false;
        this.raisedChanged(was);
      } else if (key.action === 'zoom' && key.zoom) this.zoomTo = key.zoom;
      else if (key.action === 'shutter') this.tapShutter = true;
    } else if (!raised && this.layout.toApp(x, y)) {
      role = 'avian';
      const p = this.layout.toApp(x, y)!;
      this.avian.push({ type: 'down', x: p.x, y: p.y });
    } else if (x < this.layout.width / 2 && !this.seedTouch()) {
      role = 'seed';
    } else if (x >= this.layout.width / 2 && raised && ![...this.touches.values()].some((t) => t.role === 'aim')) {
      role = 'aim';
    }
    this.touches.set(id, { role, key, x, y });
  }

  touchMove(id: number, x: number, y: number): void {
    const t = this.touches.get(id);
    if (!t) return;
    const dx = x - t.x;
    const dy = y - t.y;
    if (dx === 0 && dy === 0) return;
    t.x = x;
    t.y = y;
    if (t.role === 'seed') {
      this.thumbX += dx;
      this.thumbY -= dy; // the sim's y is up
    } else if (t.role === 'aim') {
      this.aimX += dx * this.settings.touchAim;
      this.aimY += dy * this.settings.touchAim;
    } else if (t.role === 'avian') {
      const p = this.layout.toApp(x, y);
      if (p) this.avian.push({ type: 'move', x: p.x, y: p.y });
    }
  }

  touchEnd(id: number, x: number, y: number): void {
    const t = this.touches.get(id);
    if (!t) return;
    this.touchMove(id, x, y);
    if (t.role === 'avian') {
      const p = this.layout.toApp(x, y);
      if (p) this.avian.push({ type: 'up', x: p.x, y: p.y });
      else this.avian.push({ type: 'up', x: -1, y: -1 });
    }
    this.touches.delete(id);
  }

  // ------------------------------------------------------------ focus

  /** The window lost focus or the pointer lock went: let go of everything held (toggles stay, except a raise by the right button). */
  releaseAll(): void {
    const was = this.phoneRaised;
    this.keys.clear();
    this.rmb = false;
    this.lmbShutter = false;
    if (this.avianPress) this.avian.push({ type: 'up', x: -1, y: -1 });
    this.avianPress = null;
    for (const [id, t] of this.touches) {
      if (t.role === 'avian') this.avian.push({ type: 'up', x: -1, y: -1 });
      this.touches.delete(id);
    }
    this.raisedChanged(was);
  }

  /** Back from away: the hand rests and the phone is lowered, as the sim left them. */
  reset(): void {
    this.releaseAll();
    this.handToggled = false;
    this.raiseToggled = false;
    this.aimX = this.aimY = this.thumbX = this.thumbY = 0;
    this.zoomMul = 1;
    this.zoomTo = 0;
    this.seed = null;
    this.tapShutter = false;
  }

  // ------------------------------------------------------------ out

  /**
   * The input for one sim step. `zoom` is the phone's current zoom (aim is
   * finer when zoomed in). Movement since the last step goes into this one.
   */
  step(zoom = 1): StepInput {
    const inp = emptyInput();
    inp.handOut = this.handOut;
    let sx = 0;
    let sy = 0;
    for (const k of this.keys) {
      const d = STEER[k];
      if (d) {
        sx += d[0];
        sy += d[1];
      }
    }
    inp.steerX = Math.max(-1, Math.min(1, sx));
    inp.steerY = Math.max(-1, Math.min(1, sy));
    const st = this.seedTouch();
    inp.thumb = st ? { dx: this.thumbX, dy: this.thumbY } : null;
    inp.seed = this.seed;
    inp.phoneRaised = this.phoneRaised;
    const z = Math.max(1, zoom);
    // yaw + turns left: moving right turns right
    inp.aimYaw = (0 - this.aimX) / z;
    inp.aimPitch = (this.settings.invertY ? this.aimY : 0 - this.aimY) / z;
    inp.zoomBy = this.zoomMul;
    inp.zoomTo = this.zoomTo;
    let keyShutter = false;
    for (const t of this.touches.values()) if (t.role === 'key' && t.key?.action === 'shutter') keyShutter = true;
    inp.shutter = this.phoneRaised && (this.lmbShutter || keyShutter || this.tapShutter);

    this.aimX = this.aimY = 0;
    this.thumbX = this.thumbY = 0;
    this.zoomMul = 1;
    this.zoomTo = 0;
    this.seed = null;
    // a click or tap shorter than a step has fired once now
    this.tapShutter = false;
    return inp;
  }

  /** Avian pointer events since the last call. */
  takeAvian(): AvianPointer[] {
    const out = this.avian;
    this.avian = [];
    return out;
  }

  /** Esc was pressed since the last call. */
  takeMenu(): boolean {
    const m = this.menu;
    this.menu = false;
    return m;
  }
}

// ------------------------------------------------------------ DOM

export interface BindOptions {
  /** Lock the pointer while the phone is raised by mouse (default true). */
  pointerLock?: boolean;
}

/** Listen on `el` (the game's surface) and feed the mapper. Returns a function that removes every listener. */
export function bindInput(el: HTMLElement, mapper: InputMapper, opts: BindOptions = {}): () => void {
  const lock = opts.pointerLock ?? true;
  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const locked = (): boolean => document.pointerLockElement === el;
  const syncLock = (): void => {
    if (!lock) return;
    const want = mapper.phoneRaised;
    if (want && !locked()) {
      try {
        const p = el.requestPointerLock() as unknown;
        if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => {});
      } catch {
        // not allowed here; aiming still works without it
      }
    } else if (!want && locked()) {
      document.exitPointerLock();
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (mapper.keyDown(e.code, e.repeat)) {
      e.preventDefault();
      syncLock();
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => mapper.keyUp(e.code);

  const onDown = (e: PointerEvent): void => {
    const [x, y] = local(e);
    if (e.pointerType === 'mouse') {
      mapper.mouseDown(e.button, x, y);
      syncLock();
    } else {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      mapper.touchStart(e.pointerId, x, y);
    }
    e.preventDefault();
  };
  const onMove = (e: PointerEvent): void => {
    const [x, y] = local(e);
    if (e.pointerType === 'mouse') mapper.mouseMove(x, y, e.movementX, e.movementY);
    else mapper.touchMove(e.pointerId, x, y);
  };
  const onUp = (e: PointerEvent): void => {
    const [x, y] = local(e);
    if (e.pointerType === 'mouse') {
      mapper.mouseUp(e.button, x, y);
      syncLock();
    } else mapper.touchEnd(e.pointerId, x, y);
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? el.clientHeight : 1;
    mapper.wheel(e.deltaY * k);
  };
  const onMenu = (e: Event): void => e.preventDefault();
  const onBlur = (): void => {
    mapper.releaseAll();
    syncLock();
  };
  const onLockChange = (): void => {
    // Esc under pointer lock reaches no key handler: losing the lock lowers the phone
    if (!locked() && mapper.phoneRaised) {
      mapper.keyDown('Escape');
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  el.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('contextmenu', onMenu);
  document.addEventListener('pointerlockchange', onLockChange);
  el.style.touchAction = 'none';

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    el.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('contextmenu', onMenu);
    document.removeEventListener('pointerlockchange', onLockChange);
    if (locked()) document.exitPointerLock();
  };
}
