// Everything that stands on the Isle of Cadence, drawn in code with the
// pixel kit: trees and stumps, ore rocks, the village's furniture, the
// islanders, their gear, and the monsters. Each picture is painted once and
// cached; its anchor is the pixel that stands on the tile's centre.
import { ITEMS } from './data.sim.ts';
import { PAL, Pix, c32, hash2, highlight, sprite, type PalKey, type Sprite } from './px.ts';

const k = (key: PalKey): number => c32(key);
const INK = (): number => k('ink');

/** An iso box on the ground at (gx, gy): footprint a × b tiles, from z0 to z0 + h pixels up. */
function box(
  p: Pix,
  gx: number,
  gy: number,
  a: number,
  b: number,
  z0: number,
  h: number,
  top: number | ((x: number, y: number) => number),
  left: number | ((x: number, y: number) => number),
  right: number | ((x: number, y: number) => number),
): void {
  const P = (dx: number, dy: number, z: number): [number, number] => [gx + (dx - dy) * 16, gy + (dx + dy) * 8 - z];
  const z1 = z0 + h;
  if (h > 0) {
    p.poly([P(-a / 2, b / 2, z1), P(a / 2, b / 2, z1), P(a / 2, b / 2, z0), P(-a / 2, b / 2, z0)], left);
    p.poly([P(a / 2, b / 2, z1), P(a / 2, -b / 2, z1), P(a / 2, -b / 2, z0), P(a / 2, b / 2, z0)], right);
  }
  p.poly([P(-a / 2, -b / 2, z1), P(a / 2, -b / 2, z1), P(a / 2, b / 2, z1), P(-a / 2, b / 2, z1)], top);
}

/** A soft shadow on the ground under something. */
function shadow(p: Pix, gx: number, gy: number, rx: number, ry: number): void {
  p.ellipse(gx, gy, rx, ry, (x, y) => (hash2(x, y, 7) < 0.85 ? c32('#000000', 70) : 0));
}

const cache = new Map<string, Sprite>();
const hcache = new Map<string, Sprite>();
const pixCache = new Map<string, { p: Pix; ax: number; ay: number }>();
function make(key: string, draw: () => { p: Pix; ax: number; ay: number }): Sprite {
  let s = cache.get(key);
  if (!s) {
    const d = draw();
    pixCache.set(key, d);
    s = sprite(d.p, d.ax, d.ay);
    cache.set(key, s);
  }
  return s;
}
/** A sprite's pixels (for the art preview script). */
export function spritePix(key: string): { p: Pix; ax: number; ay: number } | undefined {
  return pixCache.get(key);
}
/** The pointer-over outline of a sprite made with `make`. */
export function hover(key: string): Sprite | null {
  let s = hcache.get(key);
  if (s) return s;
  const d = pixCache.get(key);
  if (!d) return null;
  s = highlight(d.p, d.ax, d.ay, k('gold0'));
  hcache.set(key, s);
  return s;
}

// ---------------------------------------------------------------- trees

function trunk(p: Pix, cx: number, base: number, top: number, w: number, c0: PalKey, c1: PalKey, c2: PalKey): void {
  for (let y = top; y <= base; y++) {
    for (let x = 0; x < w; x++) {
      const px = cx - Math.floor(w / 2) + x;
      p.set(px, y, k(x === 0 ? c0 : x === w - 1 ? c2 : hash2(px, y, 3) < 0.2 ? c2 : c1));
    }
  }
  // Roots.
  p.set(cx - Math.floor(w / 2) - 1, base, k(c1));
  p.set(cx + Math.ceil(w / 2), base, k(c2));
}

function pine(v: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(30, 50);
  const cx = 15;
  const base = 46;
  shadow(p, cx, base, 10, 4);
  trunk(p, cx, base, 36, 4, 'bark0', 'bark1', 'bark2');
  const tiers = 4;
  for (let i = 0; i < tiers; i++) {
    const top = 2 + i * 8 + (v & 1);
    const hgt = 12;
    const wide = 5 + i * 2.6 + (v > 1 ? 1 : 0);
    for (let r = 0; r < hgt; r++) {
      const hw = Math.round(1 + (wide - 1) * (r / (hgt - 1)));
      const y = top + r;
      for (let x = cx - hw; x <= cx + hw; x++) {
        const t = (x - cx) / (hw + 0.5);
        let c: PalKey = t < -0.35 ? 'pine0' : t < 0.3 ? 'pine1' : 'pine2';
        if (r === hgt - 1 && (x + i) % 2 === 0) continue; // ragged hem
        if (r >= hgt - 2) c = t < -0.2 ? 'pine1' : 'pine3';
        if (hash2(x, y, 11 + v) < 0.08) c = c === 'pine0' ? 'pine1' : 'pine0';
        p.set(x, y, k(c));
      }
    }
  }
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function oak(v: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(42, 46);
  const cx = 21;
  const base = 42;
  shadow(p, cx, base, 14, 5);
  trunk(p, cx, base, 26, 6, 'bark0', 'bark1', 'bark2');
  p.line(cx - 2, 30, cx - 8, 22, k('bark1'));
  p.line(cx + 2, 29, cx + 7, 23, k('bark2'));
  const blobs: [number, number, number, number][] = [
    [cx - 9, 22, 8, 7],
    [cx + 9, 22, 8, 7],
    [cx, 14, 11, 9],
    [cx - 6, 11, 7, 6],
    [cx + 6, 10, 7, 6],
    [cx, 22, 10, 6],
  ];
  for (const [bx, by, rx, ry] of blobs) {
    const ox = (hash2(bx, by, v) - 0.5) * 3;
    p.ellipse(bx + ox, by, rx, ry, (x, y, u, w) => {
      const l = u * 0.8 + w;
      const n = hash2(x, y, 21 + v);
      if (l < -0.75) return k(n < 0.7 ? 'oak0' : 'oak1');
      if (l < 0.35) return k(n < 0.1 ? 'oak0' : n > 0.9 ? 'oak2' : 'oak1');
      if (l < 0.9) return k(n < 0.2 ? 'oak1' : 'oak2');
      return k('oak3');
    });
  }
  // Leaf clusters: a few light flecks.
  for (let i = 0; i < 14; i++) {
    const x = Math.round(cx - 14 + hash2(i, v, 30) * 28);
    const y = Math.round(6 + hash2(i, v, 31) * 18);
    if (p.get(x, y) && p.get(x + 1, y)) {
      p.set(x, y, k('oak0'));
      p.set(x + 1, y, k('oak0'));
      p.set(x, y + 1, k('oak2'));
    }
  }
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function ash(v: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(30, 56);
  const cx = 15;
  const base = 52;
  shadow(p, cx, base, 9, 4);
  trunk(p, cx, base, 22, 3, 'ashbark0', 'ashbark0', 'ashbark1');
  for (let y = 26; y < base; y += 5) p.set(cx, y, k('rock2'));
  p.line(cx, 26, cx - 6, 18, k('ashbark1'));
  p.line(cx, 24, cx + 5, 15, k('ashbark1'));
  const blobs: [number, number, number, number][] = [
    [cx, 12, 9, 10],
    [cx - 6, 20, 6, 6],
    [cx + 6, 19, 6, 6],
    [cx, 4 + (v & 1), 5, 4],
  ];
  for (const [bx, by, rx, ry] of blobs) {
    p.ellipse(bx, by, rx, ry, (x, y, u, w) => {
      const n = hash2(x, y, 41 + v);
      if (n < 0.12) return 0; // airy gaps
      const l = u * 0.8 + w;
      if (l < -0.7) return k('ash0');
      if (l < 0.3) return k(n < 0.2 ? 'ash0' : 'ash1');
      if (l < 0.85) return k('ash2');
      return k('ash3');
    });
  }
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function stump(kind: string): { p: Pix; ax: number; ay: number } {
  const p = new Pix(16, 12);
  const cx = 8;
  const base = 9;
  const [c0, c1, c2] = (kind === 'ash' ? ['ashbark0', 'ashbark0', 'ashbark1'] : ['bark0', 'bark1', 'bark2']) as [PalKey, PalKey, PalKey];
  shadow(p, cx, base, 6, 2);
  p.rect(cx - 3, base - 5, 7, 5, k(c1));
  p.vline(cx - 3, base - 5, base, k(c0!));
  p.vline(cx + 3, base - 5, base, k(c2!));
  p.ellipse(cx + 0.5, base - 5, 3.5, 1.6, k('drift0'));
  p.set(cx, base - 5, k('drift2'));
  p.set(cx + 1, base - 5, k('drift2'));
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

// ---------------------------------------------------------------- rocks

const ORE: Record<string, [PalKey, PalKey]> = {
  copper: ['cu0', 'cuv'],
  tin: ['tin0', 'tin1'],
  iron: ['fe0', 'fe1'],
  coal: ['coal1', 'coal0'],
};

function rock(kind: string, gone: boolean, v: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(30, 24);
  const cx = 15;
  const base = 19;
  shadow(p, cx, base, 11, 4);
  const big = !gone;
  const pts: [number, number][] = big
    ? [
        [cx - 11, base - 2],
        [cx - 10, base - 9],
        [cx - 5, base - 15 - (v & 1)],
        [cx + 3, base - 16],
        [cx + 10, base - 10],
        [cx + 11, base - 3],
        [cx + 4, base + 2],
        [cx - 6, base + 2],
      ]
    : [
        [cx - 9, base],
        [cx - 6, base - 5],
        [cx + 2, base - 6],
        [cx + 8, base - 2],
        [cx + 4, base + 2],
        [cx - 4, base + 2],
      ];
  const coal = kind === 'coal';
  p.poly(pts, (x, y) => {
    const n = hash2(x, y, 51);
    const lx = x - cx;
    const ly = y - base + 8;
    const l = lx * 0.08 + ly * 0.12;
    const tones: PalKey[] = coal ? ['rock1', 'rock2', 'rock3', 'rock4'] : ['rock0', 'rock1', 'rock2', 'rock3'];
    const t = l < -0.9 ? 0 : l < 0.1 ? 1 : l < 0.9 ? 2 : 3;
    return k(tones[Math.min(3, t + (n < 0.08 ? 1 : 0))]!);
  });
  // Facet lines.
  p.line(cx - 5, base - 14, cx - 2, base - 4, k(coal ? 'rock3' : 'rock2'));
  p.line(cx - 2, base - 4, cx + 9, base - 6, k(coal ? 'rock3' : 'rock2'));
  if (!gone && ORE[kind]) {
    const [o0, o1] = ORE[kind]!;
    const spots: [number, number][] = [
      [cx - 6, base - 9],
      [cx + 3, base - 11],
      [cx + 5, base - 4],
      [cx - 3, base - 2],
    ];
    for (const [sx, sy] of spots) {
      p.set(sx, sy, k(o0));
      p.set(sx + 1, sy, k(o0));
      p.set(sx, sy + 1, k(o1));
      p.set(sx + 1, sy + 1, k(o0));
      p.set(sx + 2, sy + 1, k(o1));
      if (kind === 'coal') p.set(sx, sy, k('rock1'));
    }
  }
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function boulder(v: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(34, 28);
  const cx = 17;
  const base = 22;
  shadow(p, cx, base, 13, 5);
  p.ellipse(cx, base - 8, 13, 10, (x, y, u, w) => {
    const l = u * 0.7 + w;
    const n = hash2(x, y, 61 + v);
    if (w < -0.5 && n < 0.5 && u < 0.3) return k(n < 0.25 ? 'grass2' : 'grass3');
    if (l < -0.6) return k('rock0');
    if (l < 0.3) return k(n < 0.1 ? 'rock2' : 'rock1');
    if (l < 0.85) return k('rock2');
    return k('rock3');
  });
  p.line(cx - 4, base - 14, cx + 1, base - 6, k('rock3'));
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function bush(v: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(24, 18);
  const cx = 12;
  const base = 14;
  shadow(p, cx, base, 9, 3);
  for (const [bx, by, r] of [
    [cx - 4, base - 5, 5],
    [cx + 4, base - 5, 5],
    [cx, base - 8, 6],
  ] as const) {
    p.ellipse(bx, by, r, r * 0.8, (x, y, u, w) => {
      const l = u * 0.7 + w;
      const n = hash2(x, y, 71 + v);
      if (l < -0.6) return k('grass1');
      if (l < 0.4) return k(n < 0.15 ? 'grass1' : 'grass2');
      return k('grass3');
    });
  }
  if (v & 1) for (const [x, y] of [
    [cx - 5, base - 7],
    [cx + 3, base - 9],
    [cx + 5, base - 4],
  ]) p.set(x!, y!, k('red0'));
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

// ---------------------------------------------------------------- the village's furniture

const stone = (x: number, y: number, a: PalKey, b: PalKey): number => {
  const row = Math.floor(y / 3);
  const off = row % 2 ? 2 : 0;
  if (y % 3 === 2 || (x + off) % 5 === 0) return k('rock4');
  return k(hash2(x, y, 81) < 0.1 ? 'rock0' : hash2(Math.floor((x + off) / 5), row, 82) < 0.5 ? a : b);
};
const plank = (x: number, y: number, c: PalKey, d: PalKey): number => k(x % 4 === 0 ? d : hash2(x, y, 83) < 0.1 ? d : c);

function booth(): { p: Pix; ax: number; ay: number } {
  const p = new Pix(36, 40);
  const gx = 18;
  const gy = 30;
  shadow(p, gx, gy, 14, 6);
  box(p, gx, gy, 0.8, 0.55, 0, 11, k('board0'), (x, y) => plank(x, y, 'board1', 'board3'), (x, y) => plank(x, y, 'board2', 'board3'));
  // Posts and a striped awning.
  p.vline(gx - 11, gy - 26, gy - 6, k('board2'));
  p.vline(gx + 11, gy - 26, gy - 6, k('board3'));
  box(p, gx, gy, 0.95, 0.75, 22, 3, (x) => k(Math.floor(x / 3) % 2 ? 'teal0' : 'white0'), (x) => k(Math.floor(x / 3) % 2 ? 'teal1' : 'white1'), (x) => k(Math.floor(x / 3) % 2 ? 'teal1' : 'white1'));
  // A little gold scale on the counter.
  p.set(gx, gy - 13, k('gold1'));
  p.set(gx - 1, gy - 14, k('gold0'));
  p.set(gx + 1, gy - 14, k('gold0'));
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function counter(): { p: Pix; ax: number; ay: number } {
  const p = new Pix(40, 42);
  const gx = 20;
  const gy = 32;
  shadow(p, gx, gy, 15, 6);
  box(p, gx, gy, 0.85, 0.6, 0, 11, k('board0'), (x, y) => plank(x, y, 'board1', 'board3'), (x, y) => plank(x, y, 'board2', 'board3'));
  p.vline(gx - 12, gy - 28, gy - 6, k('board2'));
  p.vline(gx + 12, gy - 28, gy - 6, k('board3'));
  box(p, gx, gy, 1, 0.8, 24, 3, (x) => k(Math.floor(x / 3) % 2 ? 'plum0' : 'paper0'), (x) => k(Math.floor(x / 3) % 2 ? 'plum1' : 'paper1'), (x) => k(Math.floor(x / 3) % 2 ? 'plum1' : 'paper1'));
  // Goods: a fish, a coil of rope, a jar.
  p.ellipse(gx - 5, gy - 13, 3, 1.5, k('tin0'));
  p.ellipse(gx + 2, gy - 14, 2.5, 2, k('drift1'));
  p.rect(gx + 6, gy - 17, 3, 4, k('glass1'));
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function range(lit: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(36, 40);
  const gx = 18;
  const gy = 30;
  shadow(p, gx, gy, 13, 5);
  box(p, gx, gy, 0.75, 0.7, 0, 13, k('rock3'), (x, y) => stone(x, y, 'rock1', 'rock2'), (x, y) => stone(x, y, 'rock2', 'rock3'));
  // The oven's mouth on the left face, glowing.
  p.rect(gx - 9, gy - 8, 5, 4, k('ink'));
  for (let x = gx - 8; x < gx - 5; x++) p.set(x, gy - 6, k(lit ? 'fire1' : 'fire2'));
  p.set(gx - 7, gy - 7, k('fire0'));
  // Iron top plate and chimney.
  p.ellipse(gx + 2, gy - 22, 3, 1.3, k('iron2'));
  box(p, gx + 5, gy - 2, 0.18, 0.18, 13, 14, k('rock2'), k('rock1'), k('rock3'));
  p.outline(INK());
  if (lit) {
    p.set(gx + 7, gy - 34 - lit, k('mist1'));
    p.set(gx + 8, gy - 35 - lit, k('mist0'));
  }
  return { p, ax: gx, ay: gy };
}

function furnace(lit: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(40, 50);
  const gx = 20;
  const gy = 40;
  shadow(p, gx, gy, 15, 6);
  box(p, gx, gy, 0.85, 0.85, 0, 20, k('rock2'), (x, y) => stone(x, y, 'rock1', 'rock2'), (x, y) => stone(x, y, 'rock2', 'rock3'));
  box(p, gx + 1, gy - 1, 0.35, 0.35, 20, 12, k('rock3'), (x, y) => stone(x, y, 'rock1', 'rock2'), (x, y) => stone(x, y, 'rock2', 'rock3'));
  // The mouth: an arch of fire.
  p.ellipse(gx - 7, gy - 7, 4, 5, k('ink'));
  p.ellipse(gx - 7, gy - 6, 3, 3.5, (x, y) => k(y > gy - 6 ? 'fire2' : hash2(x, y, lit) < 0.5 ? 'fire1' : 'fire0'));
  p.outline(INK());
  p.set(gx + 1, gy - 42 - lit, k('mist1'));
  p.set(gx + 2, gy - 44 - lit, k('mist1'));
  return { p, ax: gx, ay: gy };
}

function anvil(): { p: Pix; ax: number; ay: number } {
  const p = new Pix(30, 26);
  const gx = 15;
  const gy = 20;
  shadow(p, gx, gy, 10, 4);
  box(p, gx, gy, 0.35, 0.35, 0, 7, k('drift0'), k('bark0'), k('bark1'));
  // The anvil: a horned block.
  box(p, gx, gy, 0.55, 0.22, 7, 4, k('iron0'), k('iron1'), k('iron2'));
  p.poly(
    [
      [gx - 10, gy - 12],
      [gx - 14, gy - 13],
      [gx - 9, gy - 15],
    ],
    k('iron1'),
  );
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function well(): { p: Pix; ax: number; ay: number } {
  const p = new Pix(34, 44);
  const gx = 17;
  const gy = 34;
  shadow(p, gx, gy, 13, 5);
  // A round stone wall.
  for (let y = 0; y < 9; y++) {
    p.ellipse(gx, gy - 4 - y, 11, 5.5, (x, yy) => stone(x, yy + y, y < 2 ? 'rock2' : 'rock1', 'rock2'));
  }
  p.ellipse(gx, gy - 13, 11, 5.5, k('rock0'));
  p.ellipse(gx, gy - 13, 8, 3.8, k('sea0'));
  p.ellipse(gx + 1, gy - 12, 5, 2, k('sea2'));
  // Posts and a little roof.
  p.vline(gx - 9, gy - 32, gy - 13, k('board2'));
  p.vline(gx + 9, gy - 32, gy - 13, k('board3'));
  p.hline(gx - 9, gx + 9, gy - 26, k('board3'));
  p.poly(
    [
      [gx - 14, gy - 30],
      [gx, gy - 40],
      [gx + 14, gy - 30],
      [gx + 12, gy - 28],
      [gx - 12, gy - 28],
    ],
    (x, y) => k((y + (x >> 1)) % 3 === 0 ? 'red1' : 'red0'),
  );
  p.vline(gx, gy - 26, gy - 18, k('drift2'));
  p.rect(gx - 1, gy - 18, 3, 3, k('board1'));
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function beacon(lit: boolean, f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(36, 72);
  const gx = 18;
  const gy = 62;
  shadow(p, gx, gy, 13, 5);
  box(p, gx, gy, 0.7, 0.7, 0, 30, k('rock1'), (x, y) => stone(x, y, 'rock0', 'rock1'), (x, y) => stone(x, y, 'rock2', 'rock3'));
  // The brazier: an iron bowl on the top, with the bronze bracket once it's fitted.
  p.ellipse(gx, gy - 42, 9, 4, k('iron2'));
  p.ellipse(gx, gy - 43, 8, 3, k('ink2'));
  p.hline(gx - 9, gx + 9, gy - 40, k('bronze1'));
  if (lit) {
    for (let i = 0; i < 26; i++) {
      const h = 6 + Math.floor(hash2(i, f, 91) * 12);
      const x = gx - 6 + (i % 13);
      for (let y = 0; y < h; y++) {
        const t = y / h;
        p.set(x, gy - 44 - y, k(t < 0.3 ? 'fire3' : t < 0.6 ? 'fire2' : t < 0.85 ? 'fire1' : 'fire0'));
      }
    }
  } else {
    // Cold logs.
    p.hline(gx - 5, gx + 4, gy - 44, k('bark1'));
    p.hline(gx - 4, gx + 5, gy - 45, k('bark0'));
  }
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function lighthouse(f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(36, 92);
  const gx = 18;
  const gy = 84;
  shadow(p, gx, gy, 13, 5);
  for (let y = 0; y < 56; y++) {
    const r = 9 - y * 0.06;
    const band = Math.floor(y / 9) % 2;
    for (let x = Math.round(gx - r); x <= Math.round(gx + r); x++) {
      const t = (x - gx) / r;
      const c: PalKey = band ? (t < -0.3 ? 'red0' : t < 0.4 ? 'red0' : 'red1') : t < -0.3 ? 'white0' : t < 0.4 ? 'white0' : 'white1';
      p.set(x, gy - 4 - y, k(c));
    }
  }
  p.ellipse(gx, gy - 4, 9, 4, k('rock1'));
  // The lantern room.
  p.rect(gx - 7, gy - 70, 15, 10, k(f % 2 ? 'fire0' : 'fire1'));
  for (let x = gx - 7; x <= gx + 7; x += 4) p.vline(x, gy - 70, gy - 61, k('ink2'));
  p.hline(gx - 9, gx + 9, gy - 60, k('ink2'));
  p.poly(
    [
      [gx - 8, gy - 70],
      [gx, gy - 78],
      [gx + 8, gy - 70],
    ],
    k('red1'),
  );
  p.vline(gx, gy - 82, gy - 78, k('iron1'));
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function signpost(): { p: Pix; ax: number; ay: number } {
  const p = new Pix(26, 30);
  const gx = 13;
  const gy = 26;
  shadow(p, gx, gy, 5, 2);
  p.rect(gx - 1, gy - 22, 2, 22, k('board1'));
  p.vline(gx, gy - 22, gy, k('board2'));
  p.poly(
    [
      [gx - 10, gy - 21],
      [gx + 7, gy - 21],
      [gx + 10, gy - 18],
      [gx + 7, gy - 15],
      [gx - 10, gy - 15],
    ],
    k('board0'),
  );
  p.poly(
    [
      [gx - 7, gy - 13],
      [gx + 9, gy - 13],
      [gx + 9, gy - 8],
      [gx - 7, gy - 8],
      [gx - 10, gy - 10],
    ],
    k('board1'),
  );
  p.hline(gx - 7, gx + 5, gy - 18, k('board3'));
  p.hline(gx - 5, gx + 6, gy - 11, k('board3'));
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

function boat(): { p: Pix; ax: number; ay: number } {
  const p = new Pix(40, 24);
  const gx = 20;
  const gy = 16;
  p.poly(
    [
      [gx - 17, gy - 6],
      [gx + 15, gy + 4],
      [gx + 9, gy + 7],
      [gx - 13, gy],
    ],
    (x, y) => k(y > gy + 2 - (x - gx) * 0.3 ? 'board2' : 'board1'),
  );
  p.poly(
    [
      [gx - 14, gy - 6],
      [gx + 13, gy + 2],
      [gx + 10, gy + 3],
      [gx - 12, gy - 4],
    ],
    k('board3'),
  );
  p.line(gx - 2, gy - 3, gx + 3, gy + 0, k('board0'));
  p.outline(INK());
  return { p, ax: gx, ay: gy };
}

/** Ripples where fish are: three frames, and the harpoon spot shows a fin. */
function fishSpot(kind: string, f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(28, 16);
  const gx = 14;
  const gy = 9;
  const rings = [
    [gx - 5, gy - 1],
    [gx + 5, gy + 1],
    [gx, gy + 3],
  ] as const;
  rings.forEach(([x, y], i) => {
    const r = 1 + ((f + i) % 3) * 1.6;
    for (let a = 0; a < 32; a++) {
      const t = (a / 32) * Math.PI * 2;
      const px = Math.round(x + Math.cos(t) * r * 1.8);
      const py = Math.round(y + Math.sin(t) * r * 0.8);
      p.set(px, py, k((f + i) % 3 === 2 ? 'foam2' : 'foam'));
    }
  });
  if (kind === 'spot-spear') {
    const x = gx - 3 + (f % 3) * 2;
    p.poly(
      [
        [x, gy - 1],
        [x + 3, gy - 6],
        [x + 5, gy - 1],
      ],
      k('ink3'),
    );
  } else if (kind === 'spot-rod') {
    p.set(gx + 2 - f, gy - 2, k('foam'));
    p.set(gx + 3 - f, gy - 3, k('white0'));
  } else {
    p.set(gx - 2 + f * 2, gy, k('tin0'));
    p.set(gx - 1 + f * 2, gy, k('tin1'));
  }
  return { p, ax: gx, ay: gy };
}

/** The fog bank over the cove's mouth: drifting clouds of mist. */
function fog(f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(64, 56);
  const gx = 32;
  const gy = 44;
  for (let i = 0; i < 9; i++) {
    const x = gx - 22 + ((i * 7 + f * (i % 2 ? 1 : -1)) % 44 + 44) % 44;
    const y = gy - 6 - (i % 4) * 9 - Math.floor(hash2(i, 0, 5) * 6);
    const r = 7 + (i % 3) * 3;
    p.ellipse(x, y, r, r * 0.7, (xx, yy, u, w) => {
      if (p.get(xx, yy) && w > 0) return p.get(xx, yy);
      const l = u * 0.5 + w;
      if (bayerSoft(xx, yy, l)) return 0;
      return c32(l < 0 ? '#dfe6ea' : '#b7c3ca', 225);
    });
  }
  return { p, ax: gx, ay: gy };
}
function bayerSoft(x: number, y: number, l: number): boolean {
  return l > 0.75 && ((x + y) & 1) === 0;
}

/** A campfire: logs and three frames of flame. */
function fire(f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(20, 24);
  const gx = 10;
  const gy = 18;
  p.line(gx - 6, gy + 1, gx + 5, gy - 2, k('bark1'));
  p.line(gx - 5, gy - 2, gx + 6, gy + 1, k('bark0'));
  for (let i = 0; i < 9; i++) {
    const h = 4 + Math.floor(hash2(i, f, 97) * 9) - Math.abs(i - 4);
    const x = gx - 4 + i;
    for (let y = 0; y < h; y++) {
      const t = y / Math.max(1, h);
      p.set(x, gy - 1 - y, k(t < 0.3 ? 'fire3' : t < 0.6 ? 'fire2' : t < 0.85 ? 'fire1' : 'fire0'));
    }
  }
  return { p, ax: gx, ay: gy };
}

/** The sprite for a map object; `alive` false for a used-up resource; `f` the animation frame. */
export function objectSprite(type: string, i: number, alive: boolean, f: number, lit = false): { s: Sprite; key: string } {
  const v = Math.floor(hash2(i, 0, 1) * 4);
  let key: string;
  let draw: () => { p: Pix; ax: number; ay: number };
  switch (type) {
    case 'pine':
    case 'oak':
    case 'ash':
      if (!alive) {
        key = `stump:${type}`;
        draw = () => stump(type);
      } else {
        key = `${type}:${v}`;
        draw = () => (type === 'pine' ? pine(v) : type === 'oak' ? oak(v) : ash(v));
      }
      break;
    case 'copper':
    case 'tin':
    case 'iron':
    case 'coal':
      key = `rock:${type}:${alive ? 1 : 0}:${v & 1}`;
      draw = () => rock(type, !alive, v & 1);
      break;
    case 'boulder':
      key = `boulder:${v & 1}`;
      draw = () => boulder(v & 1);
      break;
    case 'bush':
      key = `bush:${v & 1}`;
      draw = () => bush(v & 1);
      break;
    case 'booth':
      key = 'booth';
      draw = booth;
      break;
    case 'counter':
      key = 'counter';
      draw = counter;
      break;
    case 'range':
      key = `range:${f % 2}`;
      draw = () => range(f % 2);
      break;
    case 'furnace':
      key = `furnace:${f % 2}`;
      draw = () => furnace(f % 2);
      break;
    case 'anvil':
      key = 'anvil';
      draw = anvil;
      break;
    case 'well':
      key = 'well';
      draw = well;
      break;
    case 'beacon':
      key = `beacon:${lit ? f % 3 : 'cold'}`;
      draw = () => beacon(lit, f % 3);
      break;
    case 'lighthouse':
      key = `lighthouse:${f % 2}`;
      draw = () => lighthouse(f % 2);
      break;
    case 'signpost':
      key = 'signpost';
      draw = signpost;
      break;
    case 'boat':
      key = 'boat';
      draw = boat;
      break;
    case 'spot-net':
    case 'spot-rod':
    case 'spot-spear':
      key = `${type}:${f % 3}`;
      draw = () => fishSpot(type, f % 3);
      break;
    case 'fog':
      key = `fog:${f % 8}`;
      draw = () => fog(f % 8);
      break;
    default:
      key = 'none';
      draw = () => ({ p: new Pix(1, 1), ax: 0, ay: 0 });
  }
  return { s: make(key, draw), key };
}
export function fireSprite(f: number): Sprite {
  return make(`fire:${f % 3}`, () => fire(f % 3));
}

// ---------------------------------------------------------------- people

export interface Look {
  skin: PalKey;
  hair: PalKey;
  shirt: PalKey;
  shirt2: PalKey;
  legs: PalKey;
  hat?: 'hood' | 'cap' | 'sou' | 'chef' | 'keeper';
  hatC?: PalKey;
  beard?: boolean;
  apron?: PalKey;
}
export const LOOKS: Record<string, Look> = {
  you: { skin: 'skin0', hair: 'hair0', shirt: 'teal0', shirt2: 'teal1', legs: 'brown1' },
  banker: { skin: 'skin1', hair: 'hair2', shirt: 'blue0', shirt2: 'blue1', legs: 'ink3', hat: 'cap', hatC: 'blue1' },
  banker2: { skin: 'skin0', hair: 'hair1', shirt: 'blue0', shirt2: 'blue1', legs: 'ink3', beard: true },
  shopkeeper: { skin: 'skin0', hair: 'hair3', shirt: 'plum0', shirt2: 'plum1', legs: 'brown1', apron: 'paper1' },
  keeper: { skin: 'skin2', hair: 'hair3', shirt: 'ink3', shirt2: 'ink2', legs: 'ink2', hat: 'keeper', hatC: 'ink2' },
  smith: { skin: 'skin1', hair: 'hair2', shirt: 'red1', shirt2: 'brown1', legs: 'ink3', beard: true, apron: 'brown0' },
  cook: { skin: 'skin0', hair: 'hair0', shirt: 'white0', shirt2: 'white1', legs: 'blue1', hat: 'chef', hatC: 'white0' },
  fisher: { skin: 'skin1', hair: 'hair3', shirt: 'yellow0', shirt2: 'yellow1', legs: 'blue1', hat: 'sou', hatC: 'yellow0', beard: true },
  woodsman: { skin: 'skin2', hair: 'hair0', shirt: 'green0', shirt2: 'green1', legs: 'brown1', hat: 'hood', hatC: 'green1' },
};

export type Pose = 'idle' | 'walk1' | 'walk2' | 'raise' | 'strike' | 'hold' | 'kneel';
/** What the hands hold: a tool or weapon item id, or nothing. */
export interface Gear {
  head?: string | null;
  body?: string | null;
  shield?: string | null;
  hand?: string | null;
}

function metalOf(id: string | null | undefined): [PalKey, PalKey, PalKey] {
  if (!id) return ['iron0', 'iron1', 'iron2'];
  if (id.startsWith('bronze')) return ['bronze0', 'bronze1', 'bronze2'];
  if (id.startsWith('steel')) return ['steel0', 'steel1', 'steel2'];
  return ['iron0', 'iron1', 'iron2'];
}

/** Draw a held thing with its grip at (hx, hy), pointing at `ang` (0 up, 1 forward). */
function held(p: Pix, id: string, hx: number, hy: number, pose: Pose): void {
  const def = ITEMS[id];
  const [m0, m1, m2] = metalOf(id);
  const up = pose === 'raise';
  const fwd = pose === 'strike';
  const kind = def?.tool ?? (def?.equip?.slot === 'weapon' ? 'sword' : '');
  if (kind === 'rod' || kind === 'net' || kind === 'spear') {
    const tx = hx + 9;
    const ty = hy - 8;
    p.line(hx, hy, tx, ty, k(kind === 'spear' ? 'iron2' : 'bark0'));
    if (kind === 'net') p.ellipse(tx + 1, ty + 1, 2.5, 2, (x, y) => k((x + y) % 2 ? 'drift0' : 'drift2'));
    if (kind === 'spear') {
      p.set(tx + 1, ty - 1, k('iron0'));
      p.set(tx, ty - 1, k('iron0'));
    }
    if (kind === 'rod') {
      for (let y = ty + 1; y < hy + 6; y++) if (y % 2 === 0) p.set(tx + 1, y, k('white1'));
    }
    return;
  }
  // Hafted things: axe, pick, hammer, sword.
  const len = kind === 'sword' ? 9 : 8;
  const [dx, dy] = up ? [-0.3, -1] : fwd ? [1, 0.25] : [0.45, -0.9];
  const ex = Math.round(hx + dx * len);
  const ey = Math.round(hy + dy * len);
  if (kind === 'sword') {
    p.line(hx, hy, ex, ey, k(m0));
    p.line(hx + (fwd ? 0 : 1), hy + (fwd ? 1 : 0), ex + (fwd ? 0 : 1), ey + (fwd ? 1 : 0), k(m1));
    p.set(hx - 1, hy, k('bronze2'));
    p.set(hx + 1, hy, k('bronze2'));
    return;
  }
  p.line(hx, hy, ex, ey, k('bark0'));
  if (kind === 'axe') {
    p.rect(ex - 1, ey - 1, 3, 3, k(m0));
    p.set(ex + (fwd ? 0 : 2), ey + (fwd ? 2 : 0), k(m1));
  } else if (kind === 'pick') {
    p.line(ex - 3, ey + (fwd ? -3 : 1), ex + 3, ey + (fwd ? 3 : -1), k(m0));
    p.set(ex, ey, k(m2));
  } else if (kind === 'hammer') {
    p.rect(ex - 1, ey - 1, 3, 2, k('iron1'));
  } else if (kind === 'tinderbox') {
    p.rect(hx, hy - 1, 2, 2, k('drift1'));
  }
}

/**
 * An islander, 18 × 28, facing the viewer's right (flip for left). `back`
 * turns them away. Gear shows on them: helm, platebody, shield, what's in hand.
 */
function person(look: Look, pose: Pose, back: boolean, gear: Gear): { p: Pix; ax: number; ay: number } {
  const p = new Pix(30, 32);
  const cx = 14;
  const base = 28;
  shadow(p, cx, base, 6, 2);
  const kneel = pose === 'kneel';
  const yo = kneel ? 3 : 0;
  // Legs.
  const legC = k(look.legs);
  const shoe = k('ink2');
  const stride = pose === 'walk1' ? 1 : pose === 'walk2' ? -1 : 0;
  if (kneel) {
    p.rect(cx - 3, base - 4, 3, 3, legC);
    p.rect(cx + 1, base - 3, 3, 2, legC);
    p.hline(cx - 4, cx - 1, base - 1, shoe);
    p.hline(cx + 1, cx + 4, base - 1, shoe);
  } else {
    p.rect(cx - 3 + stride, base - 7, 2, 6, legC);
    p.rect(cx + 1 - stride, base - 7, 2, 6, legC);
    p.hline(cx - 3 + stride, cx - 1 + stride, base - 1, shoe);
    p.hline(cx + 1 - stride, cx + 3 - stride, base - 1, shoe);
  }
  // Body.
  const top = base - 15 + yo;
  const [b0, b1] = gear.body ? metalOf(gear.body) : [look.shirt, look.shirt2];
  for (let y = 0; y < 8; y++) {
    for (let x = -3; x <= 3; x++) {
      const c = x <= -2 ? (gear.body ? metalOf(gear.body)[0] : look.shirt) : x >= 2 ? b1 : b0;
      p.set(cx + x, top + y, k(c as PalKey));
    }
  }
  if (look.apron && !gear.body && !back) p.rect(cx - 2, top + 3, 5, 5, k(look.apron));
  if (gear.body) {
    p.hline(cx - 3, cx + 3, top + 4, k(metalOf(gear.body)[2]));
    p.set(cx, top + 1, k(metalOf(gear.body)[0]));
  }
  p.hline(cx - 3, cx + 3, top + 7, k('board3')); // belt
  // Arms: the back arm, then the front arm with the hand that holds things.
  const armC = k(gear.body ? metalOf(gear.body)[1] : look.shirt2);
  const skin = k(look.skin);
  p.rect(cx - 5, top + 1, 2, 5, armC);
  p.set(cx - 5, top + 6, skin);
  let hx = cx + 5;
  let hy = top + 5;
  if (pose === 'raise') {
    p.rect(cx + 3, top - 3, 2, 4, armC);
    hx = cx + 4;
    hy = top - 4;
  } else if (pose === 'strike' || pose === 'hold') {
    p.rect(cx + 3, top + 2, 4, 2, armC);
    hx = cx + 7;
    hy = top + 3;
  } else {
    p.rect(cx + 3, top + 1, 2, 5, armC);
    hx = cx + 4;
    hy = top + 6;
  }
  p.set(hx, hy, skin);
  // Head.
  const ht = top - 7;
  p.rect(cx - 3, ht, 7, 7, skin);
  p.set(cx + 3, ht + 6, k(look.skin === 'skin2' ? 'skin2' : 'skin1'));
  const hair = k(look.hair);
  if (back) {
    p.rect(cx - 3, ht, 7, 6, hair);
  } else {
    p.hline(cx - 3, cx + 3, ht, hair);
    p.rect(cx - 3, ht + 1, 2, 3, hair);
    p.set(cx + 1, ht + 3, k('ink'));
    p.set(cx + 3, ht + 3, k('ink'));
    if (look.beard) {
      p.rect(cx - 1, ht + 5, 5, 2, hair);
      p.set(cx + 2, ht + 5, skin);
    }
  }
  // Hats and helms.
  if (gear.head) {
    const [m0, m1, m2] = metalOf(gear.head);
    p.rect(cx - 4, ht - 1, 9, 4, k(m1));
    p.hline(cx - 3, cx + 3, ht - 2, k(m0));
    p.hline(cx - 4, cx + 4, ht + 2, k(m2));
    if (!back) p.vline(cx + 2, ht + 3, ht + 4, k(m1));
  } else if (look.hat === 'hood') {
    p.rect(cx - 4, ht - 1, 9, 4, k(look.hatC!));
    p.rect(cx - 4, ht + 2, 2, 5, k(look.hatC!));
  } else if (look.hat === 'cap') {
    p.rect(cx - 3, ht - 1, 7, 2, k(look.hatC!));
    if (!back) p.hline(cx + 1, cx + 5, ht + 1, k(look.hatC!));
  } else if (look.hat === 'sou') {
    p.rect(cx - 3, ht - 2, 7, 3, k(look.hatC!));
    p.hline(cx - 5, cx + 5, ht + 1, k('yellow1'));
  } else if (look.hat === 'chef') {
    p.ellipse(cx + 0.5, ht - 2, 4, 3, k('white0'));
    p.hline(cx - 3, cx + 3, ht, k('white1'));
  } else if (look.hat === 'keeper') {
    p.rect(cx - 3, ht - 2, 7, 3, k('ink2'));
    p.hline(cx - 5, cx + 5, ht + 1, k('ink2'));
    p.set(cx - 5, top + 5, k('fire1'));
    p.set(cx - 5, top + 6, k('gold1'));
  }
  // Shield on the back arm.
  if (gear.shield) {
    const [m0, m1, m2] = metalOf(gear.shield);
    p.ellipse(cx - 5, top + 4, 3, 4, (x, y, u) => k(u < -0.3 ? m0 : u < 0.4 ? m1 : m2));
    p.set(cx - 5, top + 4, k(m0));
  }
  if (gear.hand) held(p, gear.hand, hx, hy, pose);
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

/** An islander's sprite (cached by look, pose, facing and gear). */
export function personSprite(lookId: string, pose: Pose, back: boolean, flip: boolean, gear: Gear = {}): { s: Sprite; key: string } {
  const key = `p:${lookId}:${pose}:${back ? 1 : 0}:${flip ? 1 : 0}:${gear.head ?? ''}:${gear.body ?? ''}:${gear.shield ?? ''}:${gear.hand ?? ''}`;
  const s = make(key, () => {
    const d = person(LOOKS[lookId] ?? LOOKS.you!, pose, back, gear);
    if (!flip) return d;
    const q = new Pix(d.p.w, d.p.h);
    q.blit(d.p, 0, 0, true);
    return { p: q, ax: d.p.w - 1 - d.ax, ay: d.ay };
  });
  return { s, key };
}

// ---------------------------------------------------------------- monsters

export type MobPose = 'idle' | 'walk' | 'attack' | 'hurt';

function skitter(pose: MobPose, f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(24, 18);
  const cx = 12;
  const base = 14;
  shadow(p, cx, base, 8, 2);
  const lift = pose === 'attack' ? 2 : 0;
  // Legs.
  for (let i = 0; i < 3; i++) {
    const o = (f + i) % 2;
    p.line(cx - 4 + i * 2, base - 4, cx - 8 + i * 2, base - o, k('red1'));
    p.line(cx + 2 + i * 2, base - 4, cx + 5 + i * 2, base - 1 + o, k('red1'));
  }
  p.ellipse(cx, base - 6, 7, 4, (x, y, u, w) => k(u * 0.6 + w < -0.4 ? 'cu0' : u * 0.6 + w < 0.5 ? 'red0' : 'red1'));
  // Claws.
  p.ellipse(cx + 8, base - 8 - lift, 2, 2, k('red0'));
  p.ellipse(cx - 8, base - 8 - lift, 2, 2, k('red0'));
  // Eyes on stalks.
  p.vline(cx - 2, base - 12, base - 10, k('red1'));
  p.vline(cx + 2, base - 12, base - 10, k('red1'));
  p.set(cx - 2, base - 13, k('white0'));
  p.set(cx + 2, base - 13, k('white0'));
  p.outline(INK());
  p.set(cx - 2, base - 13, k('ink'));
  return { p, ax: cx, ay: base };
}

function boar(pose: MobPose, f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(32, 24);
  const cx = 15;
  const base = 20;
  shadow(p, cx, base, 11, 3);
  const lunge = pose === 'attack' ? 2 : 0;
  // Legs.
  for (const [x, o] of [
    [cx - 7, f % 2],
    [cx - 3, 1 - (f % 2)],
    [cx + 3, f % 2],
    [cx + 7, 1 - (f % 2)],
  ] as const) p.rect(x, base - 5 + o, 2, 5 - o, k('brown1'));
  p.ellipse(cx, base - 9, 10, 6, (x, y, u, w) => k(w < -0.3 ? 'brown0' : w < 0.5 ? 'brown1' : 'bark2'));
  // Head and snout.
  p.ellipse(cx + 9 + lunge, base - 9, 4.5, 4, k('brown0'));
  p.rect(cx + 12 + lunge, base - 9, 3, 3, k('skin2'));
  p.set(cx + 11 + lunge, base - 11, k('ink'));
  p.set(cx + 12 + lunge, base - 6, k('white0'));
  p.set(cx + 13 + lunge, base - 7, k('white0'));
  // The thornback's spines.
  for (let x = cx - 8; x <= cx + 5; x += 2) p.vline(x, base - 17 + (x % 4 === 0 ? 0 : 1), base - 14, k('drift0'));
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function golem(pose: MobPose, f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(32, 40);
  const cx = 16;
  const base = 35;
  shadow(p, cx, base, 10, 3);
  const st = f % 2;
  p.rect(cx - 6, base - 9 + st, 5, 9 - st, k('rock2'));
  p.rect(cx + 2, base - 9 + (1 - st), 5, 9 - (1 - st), k('rock3'));
  box(p, cx, base - 12, 0.6, 0.45, 0, 14, k('rock1'), (x, y) => k(hash2(x, y, 3) < 0.1 ? 'rock0' : 'rock1'), (x, y) => k(hash2(x, y, 4) < 0.1 ? 'rock1' : 'rock2'));
  // Arms: heavy stones, raised to smash.
  const up = pose === 'attack' ? -6 : 0;
  p.rect(cx - 12, base - 22 + up, 4, 9, k('rock2'));
  p.rect(cx + 9, base - 22 + up, 4, 9, k('rock3'));
  // Head and its green eyes.
  p.rect(cx - 3, base - 33, 7, 6, k('rock1'));
  p.set(cx - 1, base - 31, k('glass0'));
  p.set(cx + 2, base - 31, k('glass0'));
  // Moss.
  for (let i = 0; i < 18; i++) {
    const x = cx - 10 + Math.floor(hash2(i, 0, 9) * 20);
    const y = base - 28 + Math.floor(hash2(i, 1, 9) * 4) + up * (Math.abs(x - cx) > 8 ? 1 : 0);
    if (p.get(x, y)) p.set(x, y, k(i % 3 ? 'grass2' : 'grass1'));
  }
  p.outline(INK());
  return { p, ax: cx, ay: base };
}

function wyrm(pose: MobPose, f: number): { p: Pix; ax: number; ay: number } {
  const p = new Pix(72, 68);
  const cx = 36;
  const base = 60;
  const bob = f % 2;
  const body = (x: number, y: number, u: number, w: number): number => {
    const l = u * 0.6 + w;
    if (w > 0.45) return k('foam2');
    if (l < -0.5) return k('glass2');
    if (l < 0.3) return k(hash2(x >> 1, y >> 1, 5) < 0.2 ? 'glass3' : 'sea3');
    return k('sea1');
  };
  // Coils out of the water behind, then the neck.
  p.ellipse(cx - 18, base - 8 + bob, 9, 7, body);
  p.ellipse(cx + 18, base - 6 - bob, 8, 7, body);
  const rise = pose === 'attack' ? -8 : pose === 'hurt' ? 4 : 0;
  for (let t = 0; t <= 1; t += 0.02) {
    const x = cx - 6 + t * 10 + Math.sin(t * 3) * 6;
    const y = base - 4 - t * (38 - rise) + bob;
    p.ellipse(x, y, 6.5 - t * 1.5, 5.5 - t, body);
  }
  // Head: a long jaw, a crest of fins, a pale eye.
  const hx = cx + 6;
  const hy = base - 44 + rise + bob;
  p.ellipse(hx, hy, 9, 6, body);
  p.poly(
    [
      [hx + 4, hy - 3],
      [hx + 17, hy + (pose === 'attack' ? -1 : 1)],
      [hx + 15, hy + 4],
      [hx + 3, hy + 4],
    ],
    (x, y) => k(y > hy + 2 ? 'foam2' : 'sea2'),
  );
  if (pose === 'attack') p.hline(hx + 6, hx + 15, hy + 2, k('blood1'));
  for (let i = 0; i < 4; i++) p.line(hx - 6 + i * 3, hy - 5, hx - 9 + i * 3, hy - 12 + (i % 2) * 2, k('glass1'));
  p.set(hx + 3, hy - 1, k('gold0'));
  p.set(hx + 4, hy - 1, k('gold0'));
  // Water around its base.
  p.outline(INK());
  for (let x = cx - 30; x <= cx + 30; x++) if ((x + f) % 5 < 3) p.set(x, base + 1 - (Math.abs(x - cx) < 20 ? 0 : 1), k('foam'));
  return { p, ax: cx, ay: base };
}

export function mobSprite(type: string, pose: MobPose, f: number, flip: boolean): { s: Sprite; key: string } {
  const ff = f % 2;
  const key = `m:${type}:${pose}:${ff}:${flip ? 1 : 0}`;
  const s = make(key, () => {
    const d = type === 'skitter' ? skitter(pose, ff) : type === 'boar' ? boar(pose, ff) : type === 'golem' ? golem(pose, ff) : wyrm(pose, ff);
    if (!flip) return d;
    const q = new Pix(d.p.w, d.p.h);
    q.blit(d.p, 0, 0, true);
    return { p: q, ax: d.p.w - 1 - d.ax, ay: d.ay };
  });
  return { s, key };
}

// ---------------------------------------------------------------- marks on the ground

/** A tile outline (the click marker, the slam warning). */
export function tileMark(color: PalKey, solid: boolean): Sprite {
  return make(`mark:${color}:${solid ? 1 : 0}`, () => {
    const p = new Pix(34, 18);
    for (let kk = 1; kk < 16; kk++) {
      const hw = kk <= 8 ? 2 * kk : 2 * (16 - kk);
      if (solid) for (let x = 17 - hw; x < 17 + hw; x++) if ((x + kk) % 2 === 0) p.set(x, kk, c32(PAL[color], 150));
      p.set(17 - hw, kk, k(color));
      p.set(17 + hw - 1, kk, k(color));
    }
    return { p, ax: 17, ay: 8 };
  });
}

export { PAL };
