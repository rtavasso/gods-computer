// The islanders' UI furniture, painted in code: driftwood planks for panels,
// sea-glass tiles for slots, torn paper for words, rope round the map. Every
// piece is painted at its exact size once and cached, so a panel costs one
// draw call however much grain it has.
import { Pix, bayer, c32, hash2, makeCanvas, type AnyCanvas, type Ctx2D, type PalKey } from './px.ts';

const k = (key: PalKey, a = 255): number => c32(key, a);
const cache = new Map<string, AnyCanvas>();
function cached(key: string, paint: () => Pix): AnyCanvas {
  let cv = cache.get(key);
  if (!cv) {
    cv = paint().canvas();
    if (cache.size > 400) cache.clear();
    cache.set(key, cv);
  }
  return cv;
}

/** Wood grain on boards running across, with seams every `plank` pixels. */
function grain(p: Pix, x0: number, y0: number, w: number, h: number, seed: number, tone: 0 | 1, plank = 11): void {
  const base: PalKey[] = tone ? ['drift0', 'drift1', 'drift2'] : ['drift1', 'drift2', 'drift3'];
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / plank);
    const inRow = y % plank;
    const seam = inRow === plank - 1;
    for (let x = 0; x < w; x++) {
      const px = x0 + x;
      const py = y0 + y;
      if (seam) {
        p.set(px, py, k(tone ? 'drift2' : 'drift3'));
        continue;
      }
      // Grain: long wavy streaks.
      const wv = Math.sin((x + seed * 13 + row * 37) * 0.11 + Math.sin(x * 0.031 + row) * 2) * 0.5 + 0.5;
      const streak = hash2(Math.floor((x + row * 50) / 7), y + row * 3, seed + 3);
      let c = base[1]!;
      if (streak < 0.18 && wv > 0.35) c = base[2]!;
      else if (streak > 0.9) c = base[0]!;
      if (inRow === 0) c = base[0]!;
      // Knots, here and there.
      const kx = Math.floor(hash2(row, seed, 9) * w);
      const dk = Math.abs(x - kx) / 3 + Math.abs(inRow - plank / 2) / 2;
      if (hash2(row, seed, 11) < 0.5 && dk < 1) c = base[2]!;
      if (hash2(px, py, seed + 5) < 0.015) c = base[0]!;
      p.set(px, py, k(c));
    }
  }
}

/** Chip the corners off a rectangle (two pixels), so nothing reads as a rounded card. */
function chip(p: Pix, x: number, y: number, w: number, h: number, n = 2): void {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n - i; j++) {
      p.set(x + i, y + j, 0);
      p.set(x + w - 1 - i, y + j, 0);
      p.set(x + i, y + h - 1 - j, 0);
      p.set(x + w - 1 - i, y + h - 1 - j, 0);
    }
  }
}

/** A nail head. */
function nail(p: Pix, x: number, y: number): void {
  p.set(x, y, k('rock3'));
  p.set(x + 1, y, k('rock2'));
  p.set(x, y + 1, k('rock4'));
  p.set(x + 1, y + 1, k('rock3'));
  p.set(x, y, k('rock1'));
}

/** A driftwood panel: planks, nails at the ends, an ink outline and a lit top edge. */
export function plank(w: number, h: number, seed = 1, tone: 0 | 1 = 0, nails = true): AnyCanvas {
  return cached(`plank:${w}:${h}:${seed}:${tone}:${nails ? 1 : 0}`, () => {
    const p = new Pix(w, h);
    grain(p, 1, 1, w - 2, h - 2, seed, tone);
    p.hline(1, w - 2, 1, k(tone ? 'paper1' : 'drift0'));
    p.hline(1, w - 2, h - 2, k('drift3'));
    p.vline(w - 2, 1, h - 2, k('drift3'));
    // Ink outline with chipped corners.
    p.hline(2, w - 3, 0, k('ink'));
    p.hline(2, w - 3, h - 1, k('ink'));
    p.vline(0, 2, h - 3, k('ink'));
    p.vline(w - 1, 2, h - 3, k('ink'));
    p.set(1, 1, k('ink'));
    p.set(w - 2, 1, k('ink'));
    p.set(1, h - 2, k('ink'));
    p.set(w - 2, h - 2, k('ink'));
    if (nails && w > 14 && h > 10) {
      for (let y = 4; y < h - 4; y += 11) {
        nail(p, 3, y);
        nail(p, w - 5, y);
      }
    }
    return p;
  });
}

/** A recess cut into the wood (for lists and text): dark, shadowed at the top, lit along the bottom. */
export function recess(w: number, h: number): AnyCanvas {
  return cached(`recess:${w}:${h}`, () => {
    const p = new Pix(w, h);
    p.rect(0, 0, w, h, k('slate1'));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (hash2(x, y, 41) < 0.05) p.set(x, y, k('slate0'));
    p.hline(0, w - 1, 0, k('ink'));
    p.vline(0, 0, h - 1, k('ink'));
    p.hline(1, w - 1, 1, k('slate2'));
    p.hline(0, w - 1, h - 1, k('drift0'));
    p.vline(w - 1, 0, h - 1, k('drift0'));
    return p;
  });
}

export type GlassState = 'idle' | 'hover' | 'chosen' | 'dim';
/** A sea-glass tile: a frosted, worn-edged pebble of glass the item sits on. */
/** A whole grid of idle sea-glass slots as one picture (one draw instead of one per slot). */
export function glassGrid(cols: number, rows: number, pitch: number, size: number): AnyCanvas {
  const key = `grid:${cols}:${rows}:${pitch}:${size}`;
  let cv = cache.get(key);
  if (!cv) {
    cv = makeCanvas(cols * pitch, rows * pitch);
    const g = cv.getContext('2d') as Ctx2D;
    for (let i = 0; i < cols * rows; i++) {
      const x = (i % cols) * pitch;
      const y = Math.floor(i / cols) * pitch;
      g.drawImage(glass(size, size, 'idle', (x * 7 + y * 3) & 7) as CanvasImageSource, x, y);
    }
    cache.set(key, cv);
  }
  return cv;
}

export function glass(w: number, h: number, st: GlassState = 'idle', seed = 0): AnyCanvas {
  return cached(`glass:${w}:${h}:${st}:${seed}`, () => {
    const p = new Pix(w, h);
    const body: PalKey = st === 'dim' ? 'slate0' : st === 'hover' ? 'glass2' : 'glass3';
    const a = st === 'dim' ? 150 : 205;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let c = k(body, a);
        if (bayer(x, y) < 0.12 && hash2(x + seed, y, 17) < 0.6) c = k(st === 'dim' ? 'slate1' : 'glass2', a);
        p.set(x, y, c);
      }
    }
    // Worn, frosted edge: lighter along the top and left, darker below.
    const lite: PalKey = st === 'chosen' ? 'gold0' : st === 'dim' ? 'slate0' : 'glass1';
    const dark: PalKey = st === 'chosen' ? 'gold1' : 'ink2';
    p.hline(2, w - 3, 0, k(lite));
    p.vline(0, 2, h - 3, k(lite));
    p.set(1, 1, k(lite));
    p.hline(2, w - 3, h - 1, k(dark));
    p.vline(w - 1, 2, h - 3, k(dark));
    p.set(w - 2, h - 2, k(dark));
    p.set(w - 2, 1, k(dark, 160));
    p.set(1, h - 2, k(dark, 160));
    if (st === 'chosen') {
      p.hline(2, w - 3, 1, k('gold0'));
      p.vline(1, 2, h - 3, k('gold0'));
    }
    // A glint.
    p.set(3, 2, k('glass0'));
    p.set(4, 2, k('glass0', 170));
    p.set(2, 3, k('glass0', 170));
    chip(p, 0, 0, w, h, 1);
    return p;
  });
}

/** Paper with torn edges, for what islanders say and write. */
export function paper(w: number, h: number, seed = 3): AnyCanvas {
  return cached(`paper:${w}:${h}:${seed}`, () => {
    const p = new Pix(w, h);
    const tear = (i: number, side: number): number => Math.floor(hash2(i >> 1, side, seed) * 2.4);
    for (let y = 0; y < h; y++) {
      const l = tear(y, 1);
      const r = w - 1 - tear(y, 2);
      for (let x = l; x <= r; x++) {
        const t = tear(x, 3);
        const b = h - 1 - tear(x, 4);
        if (y < t || y > b) continue;
        const m = hash2(x >> 2, y >> 2, seed + 7) * 0.6 + hash2(x, y, seed + 8) * 0.4;
        let c: PalKey = m < 0.18 ? 'paper1' : 'paper0';
        if (y === t || y === b || x === l || x === r) c = 'paper2';
        p.set(x, y, k(c));
      }
    }
    // Foxing near the edges.
    for (let i = 0; i < (w * h) / 90; i++) {
      const x = Math.floor(hash2(i, 1, seed + 9) * w);
      const y = Math.floor(hash2(i, 2, seed + 9) * h);
      if (x < 6 || y < 5 || x > w - 7 || y > h - 6) p.over(x, y, k('paper2'));
    }
    p.outline(k('ink2'));
    return p;
  });
}

export type ButtonState = 'idle' | 'hover' | 'down' | 'off' | 'on';
/** A carved board you press. */
export function button(w: number, h: number, st: ButtonState = 'idle'): AnyCanvas {
  return cached(`button:${w}:${h}:${st}`, () => {
    const p = new Pix(w, h);
    const fill: PalKey = st === 'off' ? 'drift3' : st === 'on' ? 'board0' : st === 'hover' ? 'board0' : 'board1';
    const top: PalKey = st === 'down' ? 'board3' : st === 'off' ? 'drift2' : st === 'on' ? 'gold0' : 'board0';
    const bot: PalKey = st === 'down' ? 'board1' : 'board3';
    p.rect(1, 1, w - 2, h - 2, k(fill));
    for (let x = 1; x < w - 1; x++) for (let y = 2; y < h - 2; y++) if (hash2(x >> 2, y, 23) < 0.12) p.set(x, y, k(st === 'off' ? 'drift2' : 'board2'));
    p.hline(1, w - 2, 1, k(top));
    p.hline(1, w - 2, h - 2, k(bot));
    p.vline(w - 2, 2, h - 2, k(bot));
    p.hline(2, w - 3, 0, k('ink'));
    p.hline(2, w - 3, h - 1, k('ink'));
    p.vline(0, 2, h - 3, k('ink'));
    p.vline(w - 1, 2, h - 3, k('ink'));
    p.set(1, 1, k('ink'));
    p.set(w - 2, 1, k('ink'));
    p.set(1, h - 2, k('ink'));
    p.set(w - 2, h - 2, k('ink'));
    if (st === 'on') {
      p.hline(2, w - 3, h - 3, k('gold1'));
    }
    return p;
  });
}

/** A tab: a short plank on top of a panel; the open one is lighter and joins the panel. */
export function tab(w: number, h: number, on: boolean): AnyCanvas {
  return cached(`tab:${w}:${h}:${on ? 1 : 0}`, () => {
    const p = new Pix(w, h);
    grain(p, 1, 1, w - 2, h - 1, 77, on ? 1 : 0, 99);
    p.hline(2, w - 3, 0, k('ink'));
    p.vline(0, 2, h - 1, k('ink'));
    p.vline(w - 1, 2, h - 1, k('ink'));
    p.set(1, 1, k('ink'));
    p.set(w - 2, 1, k('ink'));
    p.hline(2, w - 3, 1, k(on ? 'paper1' : 'drift0'));
    if (!on) p.hline(0, w - 1, h - 1, k('ink'));
    return p;
  });
}

/** A rope ring round the map, with a little compass knot at north. */
export function ropeRing(d: number): AnyCanvas {
  return cached(`rope:${d}`, () => {
    const p = new Pix(d, d);
    const c = d / 2;
    const r1 = d / 2;
    const r0 = r1 - 4;
    for (let y = 0; y < d; y++) {
      for (let x = 0; x < d; x++) {
        const dx = x + 0.5 - c;
        const dy = y + 0.5 - c;
        const r = Math.sqrt(dx * dx + dy * dy);
        if (r > r1 || r < r0) continue;
        const a = Math.atan2(dy, dx);
        // A twist every few pixels round the ring.
        const tw = ((a / (Math.PI * 2)) * d * 1.4 + (r - r0) * 1.2) % 4;
        const edge = r > r1 - 1 || r < r0 + 1;
        p.set(x, y, k(edge ? 'drift3' : tw < 1.4 ? 'drift0' : tw < 2.8 ? 'drift1' : 'drift2'));
      }
    }
    p.outline(k('ink'));
    // The north knot.
    const nx = Math.floor(c) - 3;
    p.rect(nx, 0, 6, 6, k('board1'));
    p.hline(nx, nx + 5, 0, k('board0'));
    p.set(nx + 2, 2, k('paper0'));
    p.set(nx + 3, 2, k('paper0'));
    p.set(nx + 2, 3, k('paper0'));
    p.set(nx + 3, 3, k('paper0'));
    p.outline(k('ink'));
    return p;
  });
}

/** A round bottle for a stat (health, run): a glass orb filled to `frac` with `liquid`. */
export function orb(d: number, frac: number, liquid: PalKey, liquid2: PalKey, on = true): AnyCanvas {
  const lvl = Math.round(Math.max(0, Math.min(1, frac)) * (d - 4));
  return cached(`orb:${d}:${lvl}:${liquid}:${on ? 1 : 0}`, () => {
    const p = new Pix(d, d);
    const c = d / 2;
    const r = d / 2 - 1;
    for (let y = 0; y < d; y++) {
      for (let x = 0; x < d; x++) {
        const dx = x + 0.5 - c;
        const dy = y + 0.5 - c;
        const rr = Math.sqrt(dx * dx + dy * dy);
        if (rr > r) continue;
        const filled = y >= d - 2 - lvl;
        let col: PalKey = filled ? (dx + dy > r * 0.6 ? liquid2 : liquid) : 'slate1';
        if (filled && y === d - 2 - lvl) col = 'white1';
        if (!filled && bayer(x, y) < 0.1) col = 'slate0';
        if (rr > r - 1.2) col = on ? 'drift1' : 'drift3';
        p.set(x, y, k(col));
      }
    }
    p.set(Math.floor(c - r / 2), Math.floor(c - r / 2), k('white0'));
    p.set(Math.floor(c - r / 2) + 1, Math.floor(c - r / 2), k('white0', 160));
    p.outline(k('ink'));
    return p;
  });
}

/** A ribbon banner (level-ups). */
export function ribbon(w: number, h: number): AnyCanvas {
  return cached(`ribbon:${w}:${h}`, () => {
    const p = new Pix(w, h);
    const tail = 8;
    p.poly(
      [
        [0, 3],
        [tail + 2, 3],
        [tail + 2, h - 1],
        [0, h - 1],
        [4, (h + 2) / 2],
      ],
      k('blood1'),
    );
    p.poly(
      [
        [w, 3],
        [w - tail - 2, 3],
        [w - tail - 2, h - 1],
        [w, h - 1],
        [w - 4, (h + 2) / 2],
      ],
      k('blood1'),
    );
    p.rect(tail, 0, w - 2 * tail, h - 3, k('red0'));
    p.hline(tail, w - tail - 1, 0, k('blood0'));
    p.hline(tail, w - tail - 1, h - 4, k('blood1'));
    for (let x = tail + 2; x < w - tail - 2; x += 3) p.set(x, 2, k('gold1'));
    for (let x = tail + 2; x < w - tail - 2; x += 3) p.set(x, h - 6, k('gold1'));
    p.outline(k('ink'));
    return p;
  });
}
