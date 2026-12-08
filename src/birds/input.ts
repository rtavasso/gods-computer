// The bird game's controls (docs/universes/birds.md "Controls"; Riley's doc:
// the hands are the skill). Keys, mouse and touch become one StepInput per
// sim step, plus pointer events for the Avian app on the phone.
//
// InputMapper is plain logic (no DOM): events go in as numbers, so tests can
// drive it. bindInput() is the thin DOM layer: it listens on an element,
// normalizes events, and handles pointer lock and the context menu.
//
// Desktop: Space holds the seed hand out or rests it. The mouse is your
// correction of the hand: move it gently against the drift (the pointer is
// locked while the hand is out). Hold W (or the right button) to raise the
// phone, slowly; hold S to lower it. A/D and the arrows nudge the framing
// away from the palm; the wheel zooms; left click is the shutter; hold Shift
// to hold your breath. Tab brings the phone close to read Avian (the mouse
// then works the app and the hand goes uncorrected); Tab again, or a click
// off the phone, puts it back. Clicking the phone's screen while your hand
// rests brings it close too. 1-5 change seed. Esc opens the menu.
//
// Touch: hold anywhere on the left half to hold the seed hand out, and move
// that thumb against the drift. Hold the scene's raise key to raise the
// phone; once it's up, drag on the right half to frame, and use the
// viewfinder's keys (shutter, zoom stops, lower). Touch the phone's screen to
// read Avian (the phone comes close while you touch it, and a moment after).
import { SEED_IDS, type SeedId } from './species.ts';
import { DT, HAND, PHONE } from './numbers.ts';
import { emptyInput, type StepInput } from './sim/controls.ts';

/** A pointer event for the Avian app, in its logical px (390 × 844). */
export type AvianPointer =
  | { type: 'down' | 'move' | 'up'; x: number; y: number }
  | { type: 'wheel'; dy: number };

/**
 * raise: held, raises the phone. lower: lowers it all the way. shutter, zoom
 * (to `zoom`): the viewfinder's keys. Optional extras a scene may draw:
 * breath (held), look (toggles reading Avian), hand (toggles the seed hand).
 */
export type TouchKeyAction = 'raise' | 'lower' | 'shutter' | 'zoom' | 'breath' | 'look' | 'hand';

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
  /** A viewport point on the phone's screen while it shows Avian, in Avian's logical px; null when it isn't on the screen. */
  toApp(x: number, y: number): { x: number; y: number } | null;
  /** The touch keys showing now: `raised` true once the phone is fully up (the viewfinder's keys), false before (the raise key). */
  touchKeys(raised: boolean): readonly TouchKey[];
}

export interface InputSettings {
  /** The seed hand's correction per px of mouse movement, cm. */
  mouseSteer: number;
  /** The same per px of touch thumb, cm. */
  thumbSteer: number;
  /** Framing per px of touch drag at 1× zoom, radians. */
  touchFrame: number;
  /** Zoom per px of wheel (× e^(−dy·k)). */
  wheelZoom: number;
  invertY: boolean;
}

export const DEFAULT_SETTINGS: InputSettings = { mouseSteer: 0.018, thumbSteer: HAND.thumbGain, touchFrame: 0.004, wheelZoom: 0.0018, invertY: false };

/** Steps the phone stays close after a touch on its screen ends (about a second). */
export const LOOK_LINGER_STEPS = Math.round(1 / DT);

const FRAME: Record<string, [number, number]> = {
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
  ArrowUp: [0, 1], ArrowDown: [0, -1],
};
const RAISE_KEYS = new Set(['KeyW']);
const LOWER_KEYS = new Set(['KeyS']);
const BREATH_KEYS = new Set(['ShiftLeft', 'ShiftRight']);

function seedKey(code: string): SeedId | null {
  const m = /^(?:Digit|Numpad)([1-5])$/.exec(code);
  return m ? (SEED_IDS[Number(m[1]) - 1] ?? null) : null;
}

type TouchRole = 'hand' | 'frame' | 'avian' | 'key' | 'none';

interface TouchTrack {
  role: TouchRole;
  key: TouchKey | null;
  x: number;
  y: number;
}

function inRect(k: TouchKey, x: number, y: number): boolean {
  return x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h;
}

/** What step() is told about the phone (the sim's state), or just its zoom. */
export interface PhoneNow {
  zoom?: number;
  raise?: number;
  look?: number;
}

/** Keys, mouse and touch in; StepInput and Avian pointer events out. */
export class InputMapper {
  layout: InputLayout;
  settings: InputSettings;

  // what's held or toggled
  private keys = new Set<string>();
  private handToggled = false;
  private lookToggled = false;
  private rmb = false;
  private lmbShutter = false;
  /** Lower all the way (a touch's lower key): until the phone is down or raised again. */
  private lowerLatch = false;
  /** The left button pressed on Avian (its last app position). */
  private avianPress: { x: number; y: number } | null = null;
  private touches = new Map<number, TouchTrack>();
  /** Steps left of the phone staying close after a touch on its screen. */
  private linger = 0;
  /** The phone's raise as last told (for which touch keys show). */
  private raiseNow = 0;

  // accumulated until the next step
  private steerX = 0;
  private steerY = 0;
  private frameDX = 0;
  private frameDY = 0;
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
    return this.handToggled || this.touchRole('hand') !== null;
  }

  /** The phone is wanted close (reading Avian): the mouse works the app, the hand goes uncorrected. */
  get looking(): boolean {
    return this.lookToggled || this.touchRole('avian') !== null || this.linger > 0;
  }

  /** The raise is wanted now: +1 raise, −1 lower, 0 neither. */
  get raising(): number {
    if (this.looking) return 0;
    const up = this.rmb || [...this.keys].some((k) => RAISE_KEYS.has(k)) || this.touchKeyHeld('raise');
    const down = this.lowerLatch || [...this.keys].some((k) => LOWER_KEYS.has(k)) || this.touchKeyHeld('lower');
    return up === down ? 0 : up ? 1 : -1;
  }

  private touchRole(role: TouchRole): TouchTrack | null {
    for (const t of this.touches.values()) if (t.role === role) return t;
    return null;
  }

  private touchKeyHeld(action: TouchKeyAction): boolean {
    for (const t of this.touches.values()) if (t.role === 'key' && t.key?.action === action) return true;
    return false;
  }

  private setLook(on: boolean): void {
    const was = this.looking;
    this.lookToggled = on;
    if (!on) this.linger = 0;
    this.lookChanged(was);
  }

  private lookChanged(was: boolean): void {
    const now = this.looking;
    if (now === was) return;
    if (now) {
      // eyes on the phone: the shutter and the framing let go
      this.lmbShutter = false;
      this.tapShutter = false;
      this.lowerLatch = false;
      for (const t of this.touches.values()) if (t.role === 'frame') t.role = 'none';
    } else if (this.avianPress) {
      this.avian.push({ type: 'up', x: this.avianPress.x, y: this.avianPress.y });
      this.avianPress = null;
    }
  }

  // ------------------------------------------------------------ keyboard

  /** A key went down (KeyboardEvent.code). Returns true when the game used it. */
  keyDown(code: string, repeat = false): boolean {
    if (code === 'Space') {
      if (!repeat) this.handToggled = !this.handToggled;
      return true;
    }
    if (code === 'Tab') {
      if (!repeat) this.setLook(!this.lookToggled && !this.looking);
      return true;
    }
    if (RAISE_KEYS.has(code) || LOWER_KEYS.has(code) || FRAME[code] || BREATH_KEYS.has(code)) {
      this.keys.add(code);
      if (RAISE_KEYS.has(code)) this.lowerLatch = false;
      return true;
    }
    const seed = seedKey(code);
    if (seed) {
      if (!repeat) this.seed = seed;
      return true;
    }
    if (code === 'Escape') {
      if (!repeat) {
        this.menu = true;
        this.releaseAll();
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
      if (!this.looking) {
        this.rmb = true;
        this.lowerLatch = false;
      }
      return;
    }
    if (button !== 0) return;
    if (this.looking) {
      const p = this.layout.toApp(x, y);
      if (p) {
        this.avianPress = p;
        this.avian.push({ type: 'down', x: p.x, y: p.y });
      } else if (this.lookToggled) {
        // a click off the phone puts it back
        this.setLook(false);
      }
      return;
    }
    // the hand at rest and the cursor on the phone's screen: bring it close
    if (!this.handOut && this.raiseNow < 0.05 && this.layout.toApp(x, y)) {
      this.setLook(true);
      return;
    }
    this.lmbShutter = true;
    this.tapShutter = true;
  }

  mouseUp(button: number, x: number, y: number): void {
    if (button === 2) {
      this.rmb = false;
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
    if (this.looking) {
      const p = this.layout.toApp(x, y);
      if (p) {
        if (this.avianPress) this.avianPress = p;
        this.avian.push({ type: 'move', x: p.x, y: p.y });
      }
      return;
    }
    if (!this.handOut) return;
    const k = this.settings.mouseSteer;
    this.steerX += dx * k;
    // the sim's y is up; the mouse's is down
    this.steerY += (this.settings.invertY ? dy : -dy) * k;
  }

  /** Wheel, in px (down positive). */
  wheel(dy: number): void {
    if (this.looking) this.avian.push({ type: 'wheel', dy });
    else this.zoomMul *= Math.exp(-dy * this.settings.wheelZoom);
  }

  // ------------------------------------------------------------ touch (viewport px)

  touchStart(id: number, x: number, y: number): void {
    const raised = this.raiseNow >= 0.98;
    const key = this.layout.touchKeys(raised).find((k) => inRect(k, x, y)) ?? null;
    let role: TouchRole = 'none';
    const was = this.looking;
    if (key) {
      role = 'key';
      switch (key.action) {
        case 'raise':
          this.lowerLatch = false;
          break;
        case 'lower':
          this.lowerLatch = true;
          break;
        case 'zoom':
          if (key.zoom) this.zoomTo = key.zoom;
          break;
        case 'shutter':
          this.tapShutter = true;
          break;
        case 'look':
          this.lookToggled = !this.lookToggled;
          if (!this.lookToggled) this.linger = 0;
          break;
        case 'hand':
          this.handToggled = !this.handToggled;
          break;
        case 'breath':
          break;
      }
    } else if (this.raiseNow < 0.5 && this.layout.toApp(x, y)) {
      role = 'avian';
      const p = this.layout.toApp(x, y)!;
      this.avian.push({ type: 'down', x: p.x, y: p.y });
    } else if (x < this.layout.width / 2 && !this.touchRole('hand')) {
      role = 'hand';
    } else if (x >= this.layout.width / 2 && this.raiseNow > 0.5 && !this.touchRole('frame')) {
      role = 'frame';
    }
    this.touches.set(id, { role, key, x, y });
    this.lookChanged(was);
  }

  touchMove(id: number, x: number, y: number): void {
    const t = this.touches.get(id);
    if (!t) return;
    const dx = x - t.x;
    const dy = y - t.y;
    if (dx === 0 && dy === 0) return;
    t.x = x;
    t.y = y;
    if (t.role === 'hand') {
      this.steerX += dx * this.settings.thumbSteer;
      this.steerY -= dy * this.settings.thumbSteer;
    } else if (t.role === 'frame') {
      this.frameDX += dx;
      this.frameDY -= dy;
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
      this.avian.push(p ? { type: 'up', x: p.x, y: p.y } : { type: 'up', x: -1, y: -1 });
      // the phone stays close a moment, for the next tap
      this.linger = LOOK_LINGER_STEPS;
    }
    this.touches.delete(id);
  }

  // ------------------------------------------------------------ focus

  /** The window lost focus, a page covered the yard, or Esc: let go of everything held (the hand and look toggles stay). */
  releaseAll(): void {
    this.keys.clear();
    this.rmb = false;
    this.lmbShutter = false;
    this.tapShutter = false;
    this.lowerLatch = false;
    if (this.avianPress) this.avian.push({ type: 'up', x: -1, y: -1 });
    this.avianPress = null;
    for (const [id, t] of this.touches) {
      if (t.role === 'avian') this.avian.push({ type: 'up', x: -1, y: -1 });
      this.touches.delete(id);
    }
    this.linger = 0;
    this.steerX = this.steerY = 0;
    this.frameDX = this.frameDY = 0;
  }

  /** Back from away, or a new day: the hand rests and the phone is down, as the sim left them. */
  reset(): void {
    this.releaseAll();
    this.handToggled = false;
    this.lookToggled = false;
    this.zoomMul = 1;
    this.zoomTo = 0;
    this.seed = null;
    this.raiseNow = 0;
  }

  // ------------------------------------------------------------ out

  /**
   * The input for one sim step. `phone` is the phone as the sim has it (or
   * just its zoom): touch framing is finer when zoomed in (the sim divides),
   * and which touch keys show follows its raise. Movement since the last
   * step goes into this one.
   */
  step(phone?: PhoneNow | number): StepInput {
    const ph: PhoneNow = typeof phone === 'number' ? { zoom: phone } : (phone ?? {});
    if (ph.raise !== undefined) {
      this.raiseNow = ph.raise;
      if (ph.raise <= 0) this.lowerLatch = false;
    }
    const inp = emptyInput();
    const looking = this.looking;
    inp.handOut = this.handOut;
    inp.look = looking;
    if (!looking) {
      inp.steerX = this.steerX;
      inp.steerY = this.steerY;
    }
    inp.seed = this.seed;
    inp.raise = this.raising;

    let fx = 0;
    let fy = 0;
    if (!looking) {
      for (const k of this.keys) {
        const d = FRAME[k];
        if (d) {
          fx += d[0];
          fy += d[1];
        }
      }
    }
    fx = Math.max(-1, Math.min(1, fx));
    fy = Math.max(-1, Math.min(1, fy));
    // a touch drag: px this step → a framing rate the sim integrates over DT
    const k = this.settings.touchFrame / (PHONE.frameRate * DT);
    fx += this.frameDX * k;
    fy += (this.settings.invertY ? -this.frameDY : this.frameDY) * k;
    inp.frameX = fx;
    inp.frameY = fy;

    inp.zoomBy = this.zoomMul;
    inp.zoomTo = this.zoomTo;
    inp.shutter = !looking && (this.lmbShutter || this.touchKeyHeld('shutter') || this.tapShutter);
    inp.breath = !looking && ([...this.keys].some((c) => BREATH_KEYS.has(c)) || this.touchKeyHeld('breath'));

    this.steerX = this.steerY = 0;
    this.frameDX = this.frameDY = 0;
    this.zoomMul = 1;
    this.zoomTo = 0;
    this.seed = null;
    // a click or tap shorter than a step has fired once now
    this.tapShutter = false;
    if (this.linger > 0 && !this.touchRole('avian')) {
      const was = this.looking;
      this.linger--;
      this.lookChanged(was);
    }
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
  /** Lock the pointer while the seed hand is out and you aren't reading the phone (default true). */
  pointerLock?: boolean;
  /** Whether the yard takes input now (false while a page covers it, or before the day starts): the lock is let go meanwhile. */
  active?: () => boolean;
}

/** Listen on `el` (the game's surface) and feed the mapper. Returns a function that removes every listener. */
export function bindInput(el: HTMLElement, mapper: InputMapper, opts: BindOptions = {}): () => void {
  const lock = opts.pointerLock ?? true;
  const active = opts.active ?? (() => true);
  const local = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const locked = (): boolean => document.pointerLockElement === el;
  const wantLock = (): boolean => lock && active() && mapper.handOut && !mapper.looking && document.hasFocus();
  /** We let the lock go ourselves (so losing it isn't the browser's Esc). */
  let selfExit = false;
  let lockPending = false;

  /** Call from a user gesture: take the lock if it's wanted. */
  const takeLock = (): void => {
    if (!wantLock() || locked() || lockPending) return;
    try {
      lockPending = true;
      const p = el.requestPointerLock() as unknown;
      if (p && typeof (p as Promise<void>).then === 'function') {
        (p as Promise<void>).then(
          () => (lockPending = false),
          () => (lockPending = false),
        );
      } else lockPending = false;
    } catch {
      // not allowed here; steering still works from the mouse's movement
      lockPending = false;
    }
  };
  const dropLock = (): void => {
    if (locked() && !wantLock()) {
      selfExit = true;
      document.exitPointerLock();
    }
  };

  // let go of the lock as soon as it isn't wanted (a page opened, the hand rests, Tab)
  let raf = 0;
  const poll = (): void => {
    dropLock();
    raf = requestAnimationFrame(poll);
  };
  raf = requestAnimationFrame(poll);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!active() && e.code !== 'Escape') return;
    if (mapper.keyDown(e.code, e.repeat)) {
      e.preventDefault();
      takeLock();
      dropLock();
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => mapper.keyUp(e.code);

  const onDown = (e: PointerEvent): void => {
    const [x, y] = local(e);
    if (e.pointerType === 'mouse') {
      mapper.mouseDown(e.button, x, y);
      takeLock();
      dropLock();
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
    if (e.pointerType === 'mouse') {
      if (!active()) return;
      mapper.mouseMove(x, y, e.movementX, e.movementY);
    } else mapper.touchMove(e.pointerId, x, y);
  };
  const onUp = (e: PointerEvent): void => {
    const [x, y] = local(e);
    if (e.pointerType === 'mouse') mapper.mouseUp(e.button, x, y);
    else mapper.touchEnd(e.pointerId, x, y);
  };
  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? el.clientHeight : 1;
    mapper.wheel(e.deltaY * k);
  };
  const onMenu = (e: Event): void => e.preventDefault();
  const onBlur = (): void => {
    mapper.releaseAll();
    if (locked()) {
      selfExit = true;
      document.exitPointerLock();
    }
  };
  const onLockChange = (): void => {
    if (locked()) return;
    // Esc under pointer lock reaches no key handler: a lock the browser took away is the menu
    if (!selfExit && document.hasFocus()) mapper.keyDown('Escape');
    selfExit = false;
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
    cancelAnimationFrame(raf);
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
    if (locked()) {
      selfExit = true;
      document.exitPointerLock();
    }
  };
}
