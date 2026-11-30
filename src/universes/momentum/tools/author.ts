// Track authoring: a small turtle-style builder that writes TrackData.
// Authoring may use trigonometry; the result is rounded and saved as JSON, so
// the game itself never computes geometry with functions that can differ
// between machines. Run tools/build-tracks.ts to regenerate tracks/*.json.
import type { TrackData } from '../track.sim.ts';

type Pt = [number, number];

const round = (v: number): number => Math.round(v * 1e4) / 1e4;
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** A floor drawn left to right by heading, like a turtle. */
export class Ground {
  pts: Pt[] = [];
  x: number;
  y: number;
  heading = 0;

  readonly abyss: number;

  constructor(x: number, y: number, abyss: number, wallBehind = true) {
    this.abyss = abyss;
    this.x = x;
    this.y = y;
    if (wallBehind) this.pts.push([x, abyss]);
    this.pts.push([x, y]);
  }

  private push(): void {
    this.pts.push([this.x, this.y]);
  }

  /** Straight on at the current heading. */
  line(len: number): this {
    this.x += Math.cos(this.heading) * len;
    this.y += Math.sin(this.heading) * len;
    this.push();
    return this;
  }

  /** Turn smoothly to a heading (degrees, + is uphill) along an arc of this radius. */
  curve(toDeg: number, radius: number): this {
    const target = rad(toDeg);
    const total = target - this.heading;
    const steps = Math.max(1, Math.ceil(Math.abs(total) / rad(5)));
    const d = total / steps;
    for (let i = 0; i < steps; i++) {
      const chord = 2 * radius * Math.sin(Math.abs(d) / 2);
      const mid = this.heading + d / 2;
      this.x += Math.cos(mid) * chord;
      this.y += Math.sin(mid) * chord;
      this.heading += d;
      this.push();
    }
    this.heading = target;
    return this;
  }

  /** A slope at an angle for a horizontal run, entered and left with curves of `r`. */
  slope(deg: number, run: number, r = 6): this {
    this.curve(deg, r);
    const len = run / Math.cos(rad(deg));
    this.line(len);
    return this;
  }

  /** Straight to a point (sharp corner). */
  to(x: number, y: number): this {
    this.heading = Math.atan2(y - this.y, x - this.x);
    this.x = x;
    this.y = y;
    this.push();
    return this;
  }

  /** End this floor: a cliff face straight down to the abyss. */
  end(): Pt[] {
    this.pts.push([this.x, this.abyss]);
    return this.pts.map(([x, y]) => [round(x), round(y)]);
  }

  /** End without a cliff (the floor meets a wall drawn separately). */
  endOpen(): Pt[] {
    return this.pts.map(([x, y]) => [round(x), round(y)]);
  }
}

/** A solid rectangle (clockwise). */
export function rect(x0: number, y0: number, x1: number, y1: number): TrackData['chains'][number] {
  return {
    kind: 'block',
    closed: true,
    points: [
      [round(x0), round(y1)],
      [round(x1), round(y1)],
      [round(x1), round(y0)],
      [round(x0), round(y0)],
    ],
  };
}

/** A solid polygon from points listed clockwise (top surface left to right). */
export function poly(points: Pt[]): TrackData['chains'][number] {
  return { kind: 'block', closed: true, points: points.map(([x, y]) => [round(x), round(y)]) };
}

/** A one-way platform: solid from above, passable from below. */
export function platform(x0: number, x1: number, y: number): TrackData['chains'][number] {
  return {
    kind: 'platform',
    points: [
      [round(x0), round(y)],
      [round(x1), round(y)],
    ],
  };
}

export function ground(points: Pt[]): TrackData['chains'][number] {
  return { kind: 'ground', points };
}

export function gate(x: number, y0: number, y1: number): TrackData['gates'][number] {
  return { x: round(x), y0: round(y0), y1: round(y1) };
}

export function pt(x: number, y: number): Pt {
  return [round(x), round(y)];
}
