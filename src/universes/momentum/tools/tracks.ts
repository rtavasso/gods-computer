// The six v1 tracks, authored in code. Run tools/build-tracks.ts to write
// them (with their bot routes) to tracks/*.json, which is what the game
// loads. Units are metres, y up, the start at x = 0 on a floor at y = 0.
//
// Every track has a slow line that needs no grapple (the novice bot's) and a
// fast line that uses slopes, slides, flings and wall-jumps (the expert's).
import type { TrackData } from '../track.sim.ts';
import { Ground, gate, platform, pt, rect } from './author.ts';

type Pt = [number, number];
const ABYSS = -140;
/** How far below a pit's lower lip a fall counts. */
const PIT_DEPTH = 5;

/** A turtle over the floor that also records gates, anchors and the guide line. */
class Builder {
  chains: TrackData['chains'] = [];
  anchors: Pt[] = [];
  pits: [number, number, number][] = [];
  gates: TrackData['gates'] = [];
  guide: Pt[] = [];
  g: Ground;
  lowest = 0;
  secret: TrackData['secret'];

  constructor() {
    this.g = new Ground(-6, 0, ABYSS);
    this.g.line(6);
    this.mark();
  }

  get x(): number {
    return this.g.x;
  }
  get y(): number {
    return this.g.y;
  }

  private mark(dy = 1): void {
    this.guide.push([this.g.x, this.g.y + dy]);
    this.lowest = Math.min(this.lowest, this.g.y);
  }

  run(len: number): this {
    this.g.line(len);
    this.mark();
    return this;
  }

  /** A slope at `deg` (+ up) over a horizontal run, entered with a curve of radius r. */
  slope(deg: number, run: number, r = 6): this {
    const before = this.g.pts.length;
    this.g.slope(deg, run, r);
    for (let i = before; i < this.g.pts.length; i++) {
      const [x, y] = this.g.pts[i]!;
      this.guide.push([x, y + 1]);
      this.lowest = Math.min(this.lowest, y);
    }
    return this;
  }

  level(r = 6): this {
    const before = this.g.pts.length;
    this.g.curve(0, r);
    for (let i = before; i < this.g.pts.length; i++) {
      const [x, y] = this.g.pts[i]!;
      this.guide.push([x, y + 1]);
    }
    return this;
  }

  /** A valley: down at `deg` for `run`, back up the same, smooth curves. */
  valley(deg: number, run: number, r = 8): this {
    return this.slope(-deg, run, r).slope(deg, run, r).level(r);
  }

  /** A flat-bottomed dip: down at `deg` over `side`, `floor` flat, back up. */
  dip(deg: number, side: number, floor: number, r = 3): this {
    return this.slope(-deg, side, r).level(r).run(floor).slope(deg, side, r).level(r);
  }

  /** A hill: up then down. */
  hill(deg: number, run: number, r = 8): this {
    return this.slope(deg, run, r).slope(-deg, run, r).level(r);
  }

  /** A pit to the abyss `w` wide; the far side is `dy` higher. Guide arcs over it. */
  gap(w: number, dy = 0, arc = 2): this {
    const x0 = this.x;
    const y0 = this.y;
    this.chains.push({ kind: 'ground', points: this.g.end() });
    this.pits.push([x0, x0 + w, Math.min(y0, y0 + dy) - PIT_DEPTH]);
    this.guide.push([x0 + w / 2, Math.max(y0, y0 + dy) + 1 + arc]);
    this.g = new Ground(x0 + w, y0 + dy, ABYSS);
    this.mark();
    return this;
  }

  /** A sheer step down. */
  drop(h: number): this {
    this.g.to(this.x, this.y - h);
    this.g.heading = 0;
    this.mark();
    return this;
  }

  /** A wall face straight up, then the floor continues on top. */
  wallUp(h: number): this {
    this.guide.push([this.x - 1.3, this.y + h * 0.5]);
    this.g.to(this.x, this.y + h);
    this.g.heading = 0;
    this.mark();
    return this;
  }

  /** A block sitting on the floor ahead, w wide and h tall (the floor runs on under it). */
  hurdle(w: number, h: number, at = 0): this {
    const x0 = this.x + at;
    this.chains.push(rect(x0, this.y - 0.5, x0 + w, this.y + h));
    this.run(at);
    this.guide.push([x0 + w / 2, this.y + h + 1.2]);
    this.run(w);
    return this;
  }

  /** A ceiling beam with anchors hanging under it, n evenly from x0 to x1. */
  beam(x0: number, x1: number, y: number, n: number): this {
    this.chains.push(rect(x0 - 1, y, x1 + 1, y + 1.2));
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1);
      this.anchors.push(pt(x, y - 0.25));
    }
    return this;
  }

  anchor(x: number, y: number): this {
    this.anchors.push(pt(x, y));
    return this;
  }

  /** A block hanging in the air (a chimney's far wall, a low roof). */
  block(x0: number, y0: number, x1: number, y1: number): this {
    this.chains.push(rect(x0, y0, x1, y1));
    return this;
  }

  /** A one-way platform. */
  ledge(x0: number, x1: number, y: number): this {
    this.chains.push(platform(x0, x1, y));
    return this;
  }

  /**
   * A chimney climb: the floor runs into a wall `h` high; a hanging block
   * leaves a shaft `w` wide in front of it, so wall-jumps go up.
   */
  chimney(h: number, w = 2.6, under = 2.4, thick = 5): this {
    const xw = this.x;
    const y = this.y;
    this.block(xw - w - thick, y + under, xw - w, y + h + 2.5);
    this.guide.push([xw - w / 2, y + 1]);
    this.guide.push([xw - w / 2, y + h * 0.5]);
    this.guide.push([xw - w / 2, y + h + 1]);
    this.g.to(xw, y + h);
    this.g.heading = 0;
    this.run(0.01);
    return this;
  }

  checkpoint(): this {
    this.gates.push(gate(this.x, this.y, this.y + 30));
    return this;
  }

  finish(tail = 14): TrackData['gates'][number][] {
    this.checkpoint();
    this.run(tail);
    this.chains.push({ kind: 'ground', points: this.g.end() });
    return this.gates;
  }

  data(id: string, name: string, blurb: string, cup: number): TrackData {
    // Walls at both ends so nobody runs off into nothing, back past the start or on after the line.
    const last = this.gates[this.gates.length - 1]!;
    this.chains.push(rect(last.x + 14, last.y0 - 0.5, last.x + 18, last.y0 + 30));
    this.chains.push(rect(-4, -0.5, 0, 30));
    return {
      id,
      name,
      blurb,
      cup,
      chains: this.chains,
      anchors: this.anchors,
      start: pt(1.5, 0.401),
      gates: this.gates,
      killY: Math.round(this.lowest - 14),
      pits: this.pits.map(([a, b, c]) => [Math.round(a * 1e4) / 1e4, Math.round(b * 1e4) / 1e4, Math.round(c * 1e4) / 1e4] as [number, number, number]),
      guide: simplify(this.guide),
      ...(this.secret ? { secret: this.secret } : {}),
    };
  }
}

/** Drop guide points closer than 1.2 m to the last one kept, and round. */
function simplify(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const q = out[out.length - 1];
    if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.2) continue;
    out.push(pt(p[0], p[1]));
  }
  return out;
}

function warmBoot(): TrackData {
  const b = new Builder();
  b.run(24).hurdle(2, 1.1).run(12).gap(4).run(10).checkpoint();
  b.slope(-18, 30, 12).level(12).run(30).hurdle(1.5, 1.2).run(16).checkpoint();
  b.slope(-24, 24, 10).level(10).run(12).gap(7, -2).run(14).checkpoint();
  b.valley(20, 10).run(10).hurdle(2, 1.0).run(8).slope(-28, 20, 10).level(10).run(20).checkpoint();
  b.slope(10, 10).level(6).run(2).gap(8, -3).run(10).valley(22, 10).run(14).hurdle(2, 1.1).run(16).checkpoint();
  b.slope(-30, 18, 10).level(10).run(30).hurdle(2, 1.0).run(20);
  b.finish();
  return b.data('warm-boot', 'Warm Boot', 'Run, jump and slide: a slope gives speed, a slide keeps it.', 1);
}

function techDemo(): TrackData {
  const b = new Builder();
  b.run(18).checkpoint();
  // The slope boost: a long drop, then a flat that a slide carries you along.
  b.slope(-26, 26, 12).level(14).run(50).hurdle(2, 1.2).run(14).checkpoint();
  // The grapple fling: swing over the dip, or run down through it.
  {
    const x = b.x;
    const y = b.y;
    b.beam(x + 6, x + 22, y + 7, 3);
    b.dip(40, 5, 16).run(10);
  }
  b.run(8).checkpoint();
  // The wall-jump chain: a 7 m chimney.
  b.run(8).chimney(7).run(18).checkpoint();
  // All three at speed: down, over a pit, out through a valley.
  b.slope(-30, 24, 10).level(10).run(16);
  {
    const x = b.x;
    const y = b.y;
    b.beam(x - 2, x + 14, y + 7.5, 3);
    b.gap(12, -1);
  }
  b.run(14).checkpoint();
  b.valley(24, 12).slope(-20, 16, 8).level(8).run(24).hurdle(2, 1.2).run(20);
  b.finish();
  return b.data('tech-demo', 'Tech Demo', 'Three techniques: the slope boost, the grapple fling and the wall-jump chain.', 1);
}

function bubbleSort(): TrackData {
  const b = new Builder();
  b.run(18).checkpoint();
  // Bubbles: each one down steep and up gentle, so every crest is lower and faster.
  for (let k = 0; k < 4; k++) b.slope(-24, 14, 10).slope(12, 10, 10).level(8).run(4);
  b.checkpoint();
  {
    const x = b.x;
    const y = b.y;
    b.beam(x + 5, x + 19, y + 7, 2);
    b.dip(36, 6, 12, 4).run(6);
  }
  b.run(6).checkpoint();
  // Crests over pits: jump off the lip, or let the speed throw you.
  for (let k = 0; k < 3; k++) b.slope(-26, 12, 10).slope(16, 8, 8).level(6).gap(8 + k, -3).run(8);
  b.checkpoint();
  b.slope(-30, 18, 10).level(10).run(10);
  {
    const x = b.x;
    const y = b.y;
    b.beam(x - 2, x + 15, y + 7.5, 3);
    b.gap(12, -1.5);
  }
  b.run(12).checkpoint();
  for (let k = 0; k < 3; k++) b.slope(-22, 12, 10).slope(14, 8, 8).level(8).run(3);
  b.run(12).hurdle(2, 1.1).run(16);
  b.finish();
  return b.data('bubble-sort', 'Bubble Sort', 'Rolling hills, each lower than the last: slide the dips, fly the crests.', 1);
}

function pendulum(): TrackData {
  const b = new Builder();
  b.run(18).checkpoint().slope(-24, 16, 10).level(10).run(10);
  // Four dips under beams; the grapple goes over, the slow way goes through.
  for (let k = 0; k < 4; k++) {
    const x = b.x;
    const y = b.y;
    const w = 16 + k * 3;
    b.beam(x + 3, x + w - 3, y + 7, k >= 2 ? 3 : 2);
    b.dip(38, 6, w - 12).run(6);
    if (k % 2 === 1) b.checkpoint();
    b.slope(-14, 10, 8).level(8).run(4);
  }
  b.checkpoint().slope(-30, 16, 8).level(8).run(10);
  // A run of pits under one long beam: swing, let go, swing again.
  {
    const x = b.x;
    const y = b.y;
    b.beam(x - 1, x + 44, y + 7.5, 5);
    b.gap(10, -1).run(8).gap(10, -1).run(8).gap(9, 0);
  }
  b.run(10).checkpoint().run(7).chimney(6).run(8).slope(-34, 22, 10).level(10).run(20).hurdle(2, 1.2).run(14);
  b.finish();
  return b.data('pendulum', 'Pendulum', 'Swing low, let go at the bottom: every dip is faster over than through.', 2);
}

function callStack(): TrackData {
  const b = new Builder();
  b.run(16).checkpoint().run(8).chimney(6).run(10).hurdle(1.5, 1.1).run(8).chimney(7).run(8).checkpoint();
  b.slope(14, 10).level(6).run(8).chimney(6, 2.8).run(14).checkpoint();
  // The descent: the stack unwinds all at once.
  b.slope(-34, 30, 12).level(14).run(20).gap(8, -2).run(10).checkpoint();
  {
    const x = b.x;
    const y = b.y;
    b.dip(38, 6, 12).run(4);
    b.beam(x + 4, x + 18, y + 6.5, 2);
  }
  b.run(6).checkpoint();
  for (let k = 0; k < 3; k++) b.slope(-26, 14, 10).slope(14, 8, 8).level(8).run(4);
  b.gap(9, -2).run(10).hurdle(2, 1.2).run(14);
  b.finish();
  return b.data('call-stack', 'Call Stack', 'Climb three chimneys, then let the whole stack unwind downhill.', 2);
}

function skylight(): TrackData {
  const b = new Builder();
  b.run(16).checkpoint().slope(-22, 14, 10).level(10).run(12).checkpoint();
  // The flat under the skylight: 3.4 m up is a one-way ledge. A jump rises
  // 2.2 m, so only low gravity (0.7 or less) reaches it.
  const fx = b.x;
  const fy = b.y;
  b.run(26);
  // The main line: a deep valley and a chimney back up.
  b.slope(-36, 14, 6).level(6).run(16).checkpoint().run(6).chimney(7.5).run(4);
  // The skyway: one long ledge over the valley, down past the chimney.
  const ledgeY = fy + 3.4;
  b.ledge(fx + 6, b.x + 8, ledgeY);
  b.secret = { name: 'Skylight', x: fx + 12, y: ledgeY, needs: 'GRAVITY 0.7 or less', gravity: 0.5 };
  b.run(18).checkpoint();
  b.slope(-30, 18, 8).level(8).run(12);
  {
    const x = b.x;
    const y = b.y;
    b.beam(x - 2, x + 12, y + 7, 3);
    b.gap(10, -1);
  }
  b.run(10).checkpoint();
  for (let k = 0; k < 2; k++) b.slope(-26, 12, 10).slope(14, 8, 8).level(6).gap(8, -2).run(6);
  b.valley(24, 10).run(10).hurdle(2, 1.2).run(14);
  b.finish();
  return b.data('skylight', 'Skylight', 'Somewhere up there is a way across, if God ever lightens the world.', 2);
}

export function allTracks(): TrackData[] {
  return [warmBoot(), techDemo(), bubbleSort(), pendulum(), callStack(), skylight()];
}
