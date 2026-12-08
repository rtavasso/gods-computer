// Clues that a bird is coming (Riley's doc: the wait is filled with clues),
// drawn in pencil over the picture like marks in a sketchbook's margin: a
// call written out drifting up from the hedge, rustle marks around a branch,
// a hatched shadow sweeping the grass, a flutter of speed lines.
import type { Clue } from '../contract.ts';
import { GRAPHITE, handFont, pencilLine, prng } from './pencil.ts';

export interface Projected {
  x: number;
  y: number;
  /** In front of the camera. */
  front: boolean;
}

export type Project = (p: readonly [number, number, number]) => Projected;

interface Live {
  clue: Clue;
  at: readonly [number, number, number];
  age: number;
  life: number;
  seed: number;
}

const LIFE: Record<Clue['kind'], number> = { call: 3.4, rustle: 1.6, shadow: 1.1, flutter: 0.8 };

export class ClueLayer {
  private live: Live[] = [];
  private n = 1;

  /** `ageFrac` starts the clue part way through its life (a still picture shows it mid-way). */
  add(clue: Clue, at: readonly [number, number, number], ageFrac = 0): void {
    const life = LIFE[clue.kind] ?? 2;
    this.live.push({ clue, at, age: life * ageFrac, life, seed: this.n++ * 7919 });
    if (this.live.length > 12) this.live.shift();
  }

  get count(): number {
    return this.live.length;
  }

  /** Drop every clue (a test showing another sample in place). */
  clear(): void {
    this.live.length = 0;
  }

  /** Draw and age every clue. `scale` is CSS px per design px (1 at 900 px tall). */
  draw(g: CanvasRenderingContext2D, project: Project, w: number, h: number, dt: number, scale: number): void {
    for (const c of this.live) c.age += dt;
    this.live = this.live.filter((c) => c.age < c.life);
    for (const c of this.live) {
      const f = c.age / c.life;
      const fade = Math.min(1, c.age / 0.25) * Math.min(1, (c.life - c.age) / (c.life * 0.45));
      const p = project(c.at);
      let x = p.x;
      let y = p.y;
      let edge = 0;
      // off screen (or behind): pin to the nearest edge, as a call heard from that side
      if (!p.front || x < 0 || x > w || y < 0 || y > h) {
        const cx = w / 2;
        const cy = h / 2;
        let dx = p.front ? x - cx : cx - x;
        let dy = p.front ? y - cy : cy - y;
        const k = Math.min(Math.abs((w * 0.42) / (dx || 1e-6)), Math.abs((h * 0.4) / (dy || 1e-6)));
        dx *= k;
        dy *= k;
        x = cx + dx;
        y = cy + dy;
        edge = 1;
      }
      g.save();
      g.globalAlpha = fade;
      switch (c.clue.kind) {
        case 'call':
          this.call(g, c, x, y, f, scale, edge, w);
          break;
        case 'rustle':
          if (!edge) this.rustle(g, c, x, y, f, scale);
          break;
        case 'shadow':
          this.shadow(g, c, project, f, scale);
          break;
        case 'flutter':
          this.flutter(g, c, x, y, f, scale);
          break;
      }
      g.restore();
    }
  }

  private call(g: CanvasRenderingContext2D, c: Live, x: number, y: number, f: number, s: number, edge: number, w: number): void {
    const r = prng(c.seed);
    const text = c.clue.text || '…';
    const rise = f * 46 * s;
    const sway = Math.sin(f * 5 + c.seed) * 6 * s;
    const size = Math.round((edge ? 19 : 21) * s);
    g.font = handFont(size);
    g.textAlign = 'center';
    const tw = g.measureText(text).width;
    let tx = x + sway + (r() - 0.5) * 20 * s;
    // a call heard from off to one side stays whole on the page, notes and all
    if (edge) tx = Math.max(tw / 2 + 14 * s, Math.min(w - tw / 2 - 44 * s, tx));
    g.translate(tx, y - 28 * s - rise);
    g.rotate((r() - 0.5) * 0.16);
    // a faint paper wash behind the words so they read on foliage
    g.fillStyle = 'rgba(243,236,223,0.55)';
    g.beginPath();
    g.ellipse(0, -size * 0.32, tw * 0.62 + 10 * s, size * 0.75, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = GRAPHITE;
    g.globalAlpha *= 0.92;
    g.fillText(text, 0, 0);
    // two little notes (pencil) beside it
    g.globalAlpha *= 0.7;
    const nx = tw / 2 + 12 * s;
    for (let i = 0; i < 2; i++) {
      const ox = nx + i * 11 * s;
      const oy = -size * (0.5 + i * 0.35);
      g.beginPath();
      g.ellipse(ox, oy, 3.2 * s, 2.3 * s, -0.4, 0, Math.PI * 2);
      g.fill();
      pencilLine(g, ox + 3 * s, oy, ox + 3 * s, oy - 12 * s, c.seed + i, { width: 1.1, wobble: 0.4, passes: 1 });
    }
  }

  private rustle(g: CanvasRenderingContext2D, c: Live, x: number, y: number, f: number, s: number): void {
    const r = prng(c.seed);
    const wig = Math.sin(f * 28) * 3 * s;
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55 + (r() - 0.5) * 0.3;
      const rr = (26 + r() * 12) * s;
      const x0 = x + Math.cos(a) * rr + wig * (i % 2 ? 1 : -1);
      const y0 = y + Math.sin(a) * rr * 0.8;
      const len = (8 + r() * 6) * s;
      pencilLine(g, x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, c.seed + i * 31, { width: 1.3, wobble: 0.6 });
    }
    // two leaves falling
    for (let i = 0; i < 2; i++) {
      const lx = x + (r() - 0.5) * 40 * s + Math.sin(f * 9 + i) * 8 * s;
      const ly = y + f * (50 + i * 24) * s;
      g.save();
      g.translate(lx, ly);
      g.rotate(f * 6 + i);
      g.strokeStyle = 'rgba(70,96,58,0.85)';
      g.lineWidth = 1.1;
      g.beginPath();
      g.ellipse(0, 0, 5 * s, 2.4 * s, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }

  private shadow(g: CanvasRenderingContext2D, c: Live, project: Project, f: number, s: number): void {
    const r = prng(c.seed);
    const z = -2.2 - r() * 1.4;
    const dir = r() < 0.5 ? -1 : 1;
    const xw = dir * (-3 + 6 * f);
    const p = project([xw, 0.02, z]);
    if (!p.front) return;
    const rx = 34 * s;
    const ry = 9 * s;
    g.translate(p.x, p.y);
    g.rotate(dir * 0.08);
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.save();
    g.clip();
    g.strokeStyle = '#3a3f5a';
    g.globalAlpha *= 0.42;
    g.lineWidth = 1;
    for (let d = -rx * 2; d < rx * 2; d += 3.2 * s) {
      g.beginPath();
      g.moveTo(d - ry, ry);
      g.lineTo(d + ry, -ry);
      g.stroke();
    }
    g.restore();
  }

  private flutter(g: CanvasRenderingContext2D, c: Live, x: number, y: number, f: number, s: number): void {
    const r = prng(c.seed);
    const dir = r() < 0.5 ? -1 : 1;
    const bx = x + dir * (f - 0.5) * 120 * s;
    const by = y - Math.sin(f * Math.PI) * 26 * s;
    for (let i = 0; i < 3; i++) {
      const yy = by + (i - 1) * 6 * s;
      pencilLine(g, bx - dir * (18 + i * 8) * s, yy, bx - dir * 6 * s, yy, c.seed + i, { width: 1, wobble: 0.5, passes: 1, color: 'rgba(59,56,52,0.6)' });
    }
    // a small bird in two strokes, wings up
    const w = 7 * s;
    const flap = Math.sin(f * 40) * 0.6;
    pencilLine(g, bx - w, by - w * (0.4 + flap), bx, by, c.seed + 9, { width: 1.6, wobble: 0.3, passes: 1 });
    pencilLine(g, bx, by, bx + w, by - w * (0.4 + flap), c.seed + 10, { width: 1.6, wobble: 0.3, passes: 1 });
  }
}
