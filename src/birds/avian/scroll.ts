// Touch-style scrolling: drag, momentum with friction, rubber-band overscroll
// and a spring back, plus smoothed wheel scrolling. Pure maths, no DOM, so it
// is tested directly. Positions are logical px; `pos` 0 is the top.

/** Friction: velocity falls by e^(-FRICTION·t) (iOS's 0.998 per ms is about 2.0). */
export const FRICTION = 2.1;
/** Spring back from overscroll: critically damped, ω per second. */
export const SPRING = 15;
/** Fastest fling, px/s. */
export const MAX_FLING = 7000;
/** A release slower than this doesn't fling. */
export const MIN_FLING = 60;
/** A touch on content moving faster than this stops it instead of tapping. */
export const CATCH_SPEED = 90;
/** How far the pointer must move before a press becomes a drag (logical px). */
export const TAP_SLOP = 8;

/** iOS's rubber-band curve: how far content moves when dragged x past the edge of a view d tall. */
export function rubber(x: number, d: number): number {
  if (x <= 0) return 0;
  return (1 - 1 / ((x * 0.55) / d + 1)) * d;
}

/** Inverse of rubber(): the drag distance that gives an offset y. */
export function unrubber(y: number, d: number): number {
  if (y <= 0) return 0;
  const f = Math.min(y / d, 0.999);
  return ((1 / (1 - f) - 1) * d) / 0.55;
}

interface Sample {
  t: number;
  y: number;
}

export class Scroller {
  pos = 0;
  vel = 0;
  max = 0;
  viewport = 1;
  dragging = false;
  private dragStartY = 0;
  private dragStartRaw = 0;
  private samples: Sample[] = [];
  private wheelTarget: number | null = null;

  /** Content height and the visible height; keeps pos in range. */
  setBounds(contentHeight: number, viewportHeight: number): void {
    this.viewport = Math.max(1, viewportHeight);
    this.max = Math.max(0, contentHeight - viewportHeight);
    if (!this.dragging && this.wheelTarget !== null) this.wheelTarget = clamp(this.wheelTarget, 0, this.max);
  }

  get overscroll(): number {
    if (this.pos < 0) return this.pos;
    if (this.pos > this.max) return this.pos - this.max;
    return 0;
  }

  /** Is anything still moving? */
  get moving(): boolean {
    return this.dragging || Math.abs(this.vel) > 0.5 || this.overscroll !== 0 || this.wheelTarget !== null;
  }

  /** Raw (un-rubber-banded) position for the current pos. */
  private rawOf(pos: number): number {
    if (pos < 0) return -unrubber(-pos, this.viewport);
    if (pos > this.max) return this.max + unrubber(pos - this.max, this.viewport);
    return pos;
  }

  private posOf(raw: number): number {
    if (raw < 0) return -rubber(-raw, this.viewport);
    if (raw > this.max) return this.max + rubber(raw - this.max, this.viewport);
    return raw;
  }

  /** A finger goes down. Returns true if it caught moving content (so it isn't a tap). */
  touchStart(y: number, t: number): boolean {
    const caught = Math.abs(this.vel) > CATCH_SPEED;
    this.dragging = true;
    this.vel = 0;
    this.wheelTarget = null;
    this.dragStartY = y;
    this.dragStartRaw = this.rawOf(this.pos);
    this.samples = [{ t, y }];
    return caught;
  }

  touchMove(y: number, t: number): void {
    if (!this.dragging) return;
    this.pos = this.posOf(this.dragStartRaw - (y - this.dragStartY));
    this.samples.push({ t, y });
    while (this.samples.length > 2 && (this.samples[0] as Sample).t < t - 120) this.samples.shift();
  }

  /** The finger lifts: fling with the recent velocity. */
  touchEnd(t: number): void {
    if (!this.dragging) return;
    this.dragging = false;
    const recent = this.samples.filter((s) => s.t >= t - 100);
    const first = recent[0];
    const last = recent[recent.length - 1];
    let v = 0;
    if (first && last && last.t - first.t > 8) v = -((last.y - first.y) / (last.t - first.t)) * 1000;
    // A finger that stopped before lifting doesn't fling.
    if (last && t - last.t > 60) v = 0;
    if (Math.abs(v) < MIN_FLING) v = 0;
    this.vel = clamp(v, -MAX_FLING, MAX_FLING);
    this.samples = [];
  }

  /** Cancel a drag without a fling (e.g. the app was put away). */
  cancel(): void {
    this.dragging = false;
    this.samples = [];
  }

  /** Wheel or trackpad delta (px, positive scrolls down). */
  wheel(dy: number): void {
    if (this.dragging) return;
    this.vel = 0;
    const base = this.wheelTarget ?? clamp(this.pos, 0, this.max);
    this.wheelTarget = clamp(base + dy, 0, this.max);
  }

  /** Jump or glide to a position. */
  scrollTo(pos: number, animate = true): void {
    this.vel = 0;
    if (animate) this.wheelTarget = clamp(pos, 0, this.max);
    else {
      this.wheelTarget = null;
      this.pos = clamp(pos, 0, this.max);
    }
  }

  /** Advance by dt seconds. Returns true if the position changed. */
  step(dt: number): boolean {
    if (this.dragging || dt <= 0) return false;
    const before = this.pos;
    // Integrate in small steps so the spring is stable at low frame rates.
    let left = Math.min(dt, 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      this.substep(h);
    }
    return Math.abs(this.pos - before) > 1e-4;
  }

  private substep(h: number): void {
    if (this.wheelTarget !== null) {
      const k = 1 - Math.exp(-18 * h);
      this.pos += (this.wheelTarget - this.pos) * k;
      if (Math.abs(this.wheelTarget - this.pos) < 0.2) {
        this.pos = this.wheelTarget;
        this.wheelTarget = null;
      }
      return;
    }
    const target = this.pos < 0 ? 0 : this.pos > this.max ? this.max : null;
    if (target !== null) {
      // Out of bounds: critically damped spring toward the edge.
      const x = this.pos - target;
      const a = -SPRING * SPRING * x - 2 * SPRING * this.vel;
      this.vel += a * h;
      this.pos += this.vel * h;
      const nx = this.pos - target;
      if (Math.abs(nx) < 0.3 && Math.abs(this.vel) < 20) {
        this.pos = target;
        this.vel = 0;
      } else if (Math.sign(nx) !== Math.sign(x) && x !== 0) {
        // Crossed back inside: settle on the edge.
        this.pos = target;
        this.vel = 0;
      }
      return;
    }
    if (this.vel === 0) return;
    const next = this.pos + this.vel * h;
    this.vel *= Math.exp(-FRICTION * h);
    if (next < 0 || next > this.max) {
      // Hitting the edge: keep some speed into the overscroll, capped.
      this.vel = clamp(this.vel, -2600, 2600);
    }
    this.pos = next;
    if (Math.abs(this.vel) < 6) this.vel = 0;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
