// Step 6's pencil drawings for the paper pages: a small glyph for each place
// you can spend a day (the yard, the habitats, the office), a plan of the lot
// next door in pencil (the sanctuary's map until the scene's drawing is
// ready, or in tests), a placeholder sketch of each building in its state, a
// leg band, and the build's days as little boxes. Every stroke is seeded by a
// key, so a page drawn again looks the same.
import type { BuildingId, BuildingKind, BuildingView, SanctuaryPage } from '../contract.ts';
import { rng, signed } from './rand.ts';
import { smooth, svg } from './strokes.ts';

type Pt = [number, number];
type State = BuildingView['state'];

const LEAD = '52,46,40';

/** A drawing kit seeded by a key: wobbly lines, pencil strokes and washes. */
function kit(key: string) {
  const r = rng(`sk:${key}`);
  const j = (n: number, a: number): number => n + signed(r) * a;
  /** A polyline through these points, each nudged a little, drawn smooth. */
  const line = (pts: Pt[], a = 0.6): string => smooth(pts.map(([x, y]) => [j(x, a), j(y, a)] as Pt));
  /** A straight-ish segment, subdivided so it wobbles like a ruled pencil line. */
  const seg = (x0: number, y0: number, x1: number, y1: number, a = 0.5): string => {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 18));
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
    return line(pts, a);
  };
  const rect = (x: number, y: number, w: number, h: number, a = 0.5): string =>
    [seg(x, y, x + w, y, a), seg(x + w, y, x + w, y + h, a), seg(x + w, y + h, x, y + h, a), seg(x, y + h, x, y, a)].join(' ');
  const pencil = (d: string, w = 1.3, alpha = 0.85, dash?: string): SVGElement => {
    const p = svg('path', { d, fill: 'none', stroke: `rgba(${LEAD},${alpha})`, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#bp-pencil)' });
    if (dash) p.setAttribute('stroke-dasharray', dash);
    return p;
  };
  const washed = (d: string, fill: string): SVGElement => svg('path', { d, fill, filter: 'url(#bp-wash-fine)' });
  /** A closed blob through points round a centre (for a pond, a meadow, a crown of leaves). */
  const blobAt = (cx: number, cy: number, rx: number, ry: number, n = 10, wob = 0.12): string => {
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + signed(r) * wob;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    return smooth(pts, true);
  };
  return { r, j, line, seg, rect, pencil, washed, blobAt };
}

type Kit = ReturnType<typeof kit>;

/** How strong a stroke is in each state: a plan is a faint dashed outline, a locked one fainter still. */
function look(state: State): { alpha: number; dash?: string; wash: boolean } {
  switch (state) {
    case 'open':
      return { alpha: 0.85, wash: true };
    case 'building':
      return { alpha: 0.6, wash: false };
    case 'plan':
      return { alpha: 0.5, dash: '5 4', wash: false };
    default:
      return { alpha: 0.28, dash: '2 5', wash: false };
  }
}

export const KIND_WASH: Record<BuildingKind, string> = {
  habitat: 'rgba(132, 166, 116, 0.45)',
  exhibit: 'rgba(212, 164, 84, 0.42)',
  education: 'rgba(204, 120, 104, 0.34)',
};

const WATER = 'rgba(110, 146, 186, 0.42)';

// ------------------------------------------------------------------ places

/** A small glyph for a place to spend the day, about 52 × 40. */
export function placeGlyph(where: string, key: string): SVGElement {
  const s = svg('svg', { viewBox: '0 0 52 40', 'aria-hidden': 'true', class: 'bp-glyph' });
  const k = kit(`place:${where}:${key}`);
  const add = (e: SVGElement): void => {
    s.appendChild(e);
  };
  if (where === 'yard') {
    // a fence and the tube feeder on its pole
    add(k.washed('M30 9 L36 9 L36 22 L30 22 Z', 'rgba(206,164,92,0.5)'));
    for (const x of [4, 12, 20]) add(k.pencil(k.seg(x, 18, x, 36), 1.2));
    add(k.pencil(k.seg(1, 23, 24, 22) + ' ' + k.seg(1, 31, 24, 30), 1.1, 0.7));
    add(k.pencil(k.seg(33, 6, 33, 37), 1.3));
    add(k.pencil(k.rect(30, 9, 6, 13), 1.1));
    add(k.pencil(k.seg(26, 37, 48, 37), 1, 0.6));
  } else if (where === 'meadow') {
    add(k.washed('M2 30 C14 26 34 27 50 29 L50 37 L2 37 Z', 'rgba(132,166,116,0.45)'));
    for (const x of [6, 14, 24, 33, 43]) add(k.pencil(k.line([[x - 3, 36], [x - 1, 27], [x, 20 + (x % 3) * 2]]) + ' ' + k.line([[x + 1, 36], [x + 3, 26]]), 1, 0.75));
    for (const [x, y, c] of [[16, 18, '#c2645a'], [36, 16, '#d8a63c'], [27, 22, '#8a6fb0']] as Array<[number, number, string]>) {
      s.appendChild(svg('circle', { cx: k.j(x, 0.5), cy: k.j(y, 0.5), r: 2.4, fill: c, opacity: 0.75, filter: 'url(#bp-wash-fine)' }));
    }
  } else if (where === 'pond') {
    const water = k.blobAt(27, 29, 22, 7, 9, 0.08);
    add(k.washed(water, WATER));
    add(k.pencil(water, 1.2, 0.75));
    add(k.pencil(k.seg(16, 29, 25, 29) + ' ' + k.seg(30, 32, 40, 32), 0.9, 0.5));
    for (const x of [8, 11, 44]) add(k.pencil(k.line([[x, 30], [x + 1, 18], [x + 2, 8 + (x % 4)]]), 1.1));
    add(k.washed('M10 6 C12 6 13 9 12 13 C10 13 9 9 10 6 Z', 'rgba(120,86,50,0.55)'));
  } else if (where === 'woods') {
    for (const [x, h] of [[12, 30], [27, 34], [41, 26]] as Array<[number, number]>) {
      const top = 37 - h;
      const crown = `M${x} ${top} L${x - 8} ${top + h * 0.72} L${x + 8} ${top + h * 0.72} Z`;
      add(k.washed(crown, 'rgba(96,128,90,0.42)'));
      add(k.pencil(k.line([[x, top], [x - 4, top + h * 0.36], [x - 8, top + h * 0.72], [x + 8, top + h * 0.72], [x + 4, top + h * 0.36], [x, top]]), 1.1));
      add(k.pencil(k.seg(x, top + h * 0.72, x, 37), 1.2));
    }
    add(k.pencil(k.seg(1, 37, 51, 37), 1, 0.6));
  } else {
    // the office: a clipboard of plans and a pencil
    add(k.washed('M10 6 L38 5 L39 37 L11 38 Z', 'rgba(236,228,206,0.9)'));
    add(k.pencil(k.line([[10, 6], [38, 5], [39, 37], [11, 38], [10, 6]], 0.4), 1.3));
    add(k.pencil(k.rect(19, 2, 11, 6, 0.3), 1.2));
    add(k.pencil(k.seg(15, 15, 33, 15) + ' ' + k.seg(15, 21, 33, 21) + ' ' + k.seg(15, 27, 28, 27), 0.9, 0.55));
    add(k.pencil(k.seg(36, 34, 50, 14), 2.2, 0.75));
    add(k.washed('M36 34 L39 33 L50 14 L48 13 Z', 'rgba(222,186,90,0.6)'));
  }
  return s;
}

// ------------------------------------------------------------------ the lot, in pencil

/** Where each building goes on the pencil plan (a 440 × 250 lot). */
const PLOTS: Record<BuildingId, { x: number; y: number; w: number; h: number; label: string }> = {
  cam: { x: 86, y: 200, w: 22, h: 22, label: 'cam' },
  meadow: { x: 22, y: 22, w: 140, h: 110, label: 'meadow' },
  hall: { x: 182, y: 24, w: 98, h: 58, label: 'hall' },
  shop: { x: 292, y: 32, w: 54, h: 44, label: 'shop' },
  pond: { x: 192, y: 130, w: 124, h: 70, label: 'pond' },
  woods: { x: 360, y: 20, w: 64, h: 132, label: 'woods' },
  center: { x: 124, y: 152, w: 56, h: 50, label: 'centre' },
  banding: { x: 338, y: 176, w: 78, h: 50, label: 'banding' },
};

function plotShape(k: Kit, id: BuildingId): string {
  const p = PLOTS[id];
  const cx = p.x + p.w / 2;
  const cy = p.y + p.h / 2;
  if (id === 'meadow' || id === 'woods') return k.blobAt(cx, cy, p.w / 2, p.h / 2, 12, 0.08);
  if (id === 'pond') return k.blobAt(cx, cy, p.w / 2, p.h / 2, 11, 0.1);
  if (id === 'cam') return k.blobAt(cx, cy, p.w / 2, p.h / 2, 7, 0.06);
  return k.rect(p.x, p.y, p.w, p.h, 0.6);
}

/** The lot next door as a pencil plan: what's open drawn and washed, what's going up hatched, plans dashed. */
export function lotPlan(page: SanctuaryPage, key = 'lot'): SVGElement {
  const s = svg('svg', { viewBox: '0 0 440 250', 'aria-hidden': 'true', class: 'bp-lot' });
  const k = kit(`lot:${key}`);
  // the lot's edge, a fence of short posts
  s.appendChild(k.pencil(k.rect(8, 8, 424, 234, 0.8), 1.3, 0.55));
  let posts = '';
  for (let x = 14; x < 430; x += 18) posts += ` M${x.toFixed(0)} 5 L${k.j(x, 0.6).toFixed(1)} 11`;
  s.appendChild(k.pencil(posts, 0.9, 0.4));
  // my house in the corner, and the path from it
  s.appendChild(k.washed('M14 186 L70 186 L70 238 L14 238 Z', 'rgba(150,140,124,0.25)'));
  s.appendChild(k.pencil(k.line([[14, 186], [42, 168], [70, 186]]) + ' ' + k.rect(14, 186, 56, 52), 1.3, 0.8));
  s.appendChild(svg('text', { x: 24, y: 220, class: 'bp-lot-label' })).textContent = 'home';
  s.appendChild(k.pencil(k.line([[72, 214], [120, 222], [190, 214], [260, 222], [330, 210]], 1.2), 1.1, 0.35, '3 6'));
  const byId = new Map(page.buildings.map((b) => [b.id, b]));
  for (const [id, p] of Object.entries(PLOTS) as Array<[BuildingId, (typeof PLOTS)[BuildingId]]>) {
    const b = byId.get(id);
    const state: State = b?.state ?? 'plan';
    const lk = look(state);
    const d = plotShape(k, id);
    if (lk.wash && b) s.appendChild(k.washed(d, id === 'pond' ? WATER : KIND_WASH[b.kind]));
    s.appendChild(k.pencil(d, state === 'open' ? 1.5 : 1.2, lk.alpha, lk.dash));
    if (state === 'open' && id === 'woods') {
      for (let i = 0; i < 7; i++) {
        const tx = p.x + 12 + (i % 2) * 28 + k.r() * 10;
        const ty = p.y + 18 + i * 16;
        s.appendChild(k.pencil(k.blobAt(tx, ty, 8, 7, 7, 0.15), 1, 0.6));
      }
    }
    if (state === 'building') {
      // scaffolding: a hatch of crossed poles over the plot
      let hatch = '';
      for (let x = p.x + 6; x < p.x + p.w - 2; x += 10) hatch += ` M${x.toFixed(0)} ${p.y + 4} L${(x + 6).toFixed(0)} ${p.y + p.h - 4}`;
      for (let y = p.y + 10; y < p.y + p.h - 4; y += 14) hatch += ` M${p.x + 4} ${y.toFixed(0)} L${p.x + p.w - 4} ${y.toFixed(0)}`;
      s.appendChild(k.pencil(hatch, 0.8, 0.45));
    }
    const label = svg('text', {
      x: p.x + p.w / 2,
      y: id === 'cam' ? p.y - 5 : p.y + p.h / 2 + 5,
      'text-anchor': 'middle',
      class: `bp-lot-label is-${state}`,
    });
    label.textContent = p.label;
    s.appendChild(label);
  }
  return s;
}

// ------------------------------------------------------------------ one building, in its state

/** A sketch of one building (120 × 90) in its state: a plan is a dashed outline, going up wears scaffolding, open is drawn and washed. */
export function buildingSketch(b: BuildingView, key: string = b.id): SVGElement {
  const s = svg('svg', { viewBox: '0 0 120 90', 'aria-hidden': 'true', class: 'bp-bsketch' });
  const k = kit(`b:${b.id}:${key}`);
  const lk = look(b.state);
  const wash = KIND_WASH[b.kind];
  const add = (d: string, w = 1.3): void => {
    s.appendChild(k.pencil(d, w, lk.alpha, lk.dash));
  };
  const fill = (d: string, c = wash): void => {
    if (lk.wash) s.appendChild(k.washed(d, c));
  };
  const ground = (): void => {
    s.appendChild(k.pencil(k.seg(4, 82, 116, 82), 1, Math.min(0.6, lk.alpha)));
  };
  /** A gabled house: walls from x0 to x1, eaves at y, ridge at ry. */
  const house = (x0: number, x1: number, y: number, ry: number): void => {
    const mid = (x0 + x1) / 2;
    fill(`M${x0} ${y} L${mid} ${ry} L${x1} ${y} L${x1} 82 L${x0} 82 Z`);
    add(k.line([[x0 - 4, y + 2], [mid, ry], [x1 + 4, y + 2]], 0.5), 1.4);
    add(k.seg(x0, y, x0, 82) + ' ' + k.seg(x1, y, x1, 82));
  };
  switch (b.id) {
    case 'cam': {
      fill('M48 30 L60 30 L60 52 L48 52 Z', 'rgba(206,164,92,0.5)');
      add(k.seg(54, 18, 54, 82));
      add(k.rect(48, 30, 12, 22));
      add(k.rect(64, 24, 18, 11) + ' ' + k.seg(82, 28, 88, 27), 1.2);
      add(k.seg(60, 30, 66, 35), 1);
      ground();
      break;
    }
    case 'meadow': {
      fill('M4 60 C34 54 84 56 116 60 L116 82 L4 82 Z');
      for (let x = 10; x < 112; x += 9) add(k.line([[x - 2, 82], [x, 68 - (x % 4) * 2], [x + 2, 60 - (x % 5) * 2]]), 1);
      if (lk.wash) {
        for (const [x, y, c] of [[22, 58, '#c2645a'], [48, 52, '#d8a63c'], [70, 56, '#8a6fb0'], [94, 50, '#c2645a']] as Array<[number, number, string]>) {
          s.appendChild(svg('circle', { cx: x, cy: y, r: 3, fill: c, opacity: 0.7, filter: 'url(#bp-wash-fine)' }));
        }
      }
      ground();
      break;
    }
    case 'hall': {
      house(16, 104, 44, 22);
      add(k.rect(52, 58, 16, 24), 1.2);
      add(k.rect(26, 54, 16, 12) + ' ' + k.rect(78, 54, 16, 12), 1);
      ground();
      break;
    }
    case 'shop': {
      house(30, 90, 42, 24);
      add(k.line([[26, 50], [36, 56], [46, 50], [56, 56], [66, 50], [76, 56], [86, 50], [94, 56]], 0.4), 1.1);
      add(k.rect(52, 62, 14, 20), 1.1);
      ground();
      break;
    }
    case 'pond': {
      const water = k.blobAt(60, 66, 50, 14, 11, 0.08);
      fill(water, WATER);
      add(water);
      add(k.seg(36, 64, 56, 64) + ' ' + k.seg(64, 70, 84, 70), 0.9);
      for (const x of [14, 18, 22, 100, 104]) add(k.line([[x, 70], [x + 1, 50], [x + 3, 34 + (x % 6)]]), 1.1);
      break;
    }
    case 'woods': {
      for (const [x, h] of [[24, 54], [52, 66], [80, 50], [100, 40]] as Array<[number, number]>) {
        const top = 82 - h;
        const crown = `M${x} ${top} L${x - 14} ${top + h * 0.72} L${x + 14} ${top + h * 0.72} Z`;
        fill(crown, 'rgba(96,128,90,0.42)');
        add(k.line([[x, top], [x - 7, top + h * 0.36], [x - 14, top + h * 0.72], [x + 14, top + h * 0.72], [x + 7, top + h * 0.36], [x, top]], 0.5), 1.2);
        add(k.seg(x, top + h * 0.72, x, 82), 1.2);
      }
      ground();
      break;
    }
    case 'center': {
      fill('M18 40 L102 40 L102 82 L18 82 Z');
      add(k.rect(18, 40, 84, 42), 1.4);
      add(k.seg(12, 40, 108, 40), 1.6);
      add(k.rect(30, 50, 40, 18), 1.1);
      add(k.rect(78, 56, 14, 26), 1.1);
      add(k.seg(106, 40, 106, 10) + ' ' + k.line([[106, 11], [118, 15], [106, 19]], 0.3), 1.1);
      ground();
      break;
    }
    case 'banding': {
      house(14, 54, 50, 34);
      add(k.rect(28, 62, 12, 20), 1);
      // a mist net between two poles
      add(k.seg(66, 30, 66, 82) + ' ' + k.seg(112, 30, 112, 82), 1.2);
      let net = '';
      for (let y = 34; y < 74; y += 8) net += ` M66 ${y} L112 ${y}`;
      for (let x = 72; x < 112; x += 8) net += ` M${x} 32 L${x} 74`;
      s.appendChild(k.pencil(net, 0.6, lk.alpha * 0.6, lk.dash));
      ground();
      break;
    }
  }
  if (b.state === 'building') {
    // scaffolding: poles, boards and braces in front of it
    let sc = '';
    for (const x of [14, 46, 78, 108]) sc += ' ' + k.seg(x, 18, x, 84, 0.4);
    for (const y of [30, 52, 72]) sc += ' ' + k.seg(10, y, 112, y, 0.4);
    sc += ' ' + k.seg(14, 72, 46, 30, 0.4) + ' ' + k.seg(78, 72, 108, 30, 0.4);
    s.appendChild(k.pencil(sc, 1.1, 0.7));
  }
  return s;
}

// ------------------------------------------------------------------ bands and days

const COLOURS: Record<string, string> = {
  red: '#b3463a',
  orange: '#d98a3a',
  yellow: '#e0c04a',
  green: '#5f9a55',
  blue: '#4d78b4',
  'light blue': '#88b4d8',
  'dark blue': '#2f4f86',
  purple: '#7c5aa6',
  pink: '#e08fae',
  white: '#f8f5ec',
  black: '#2a2622',
  silver: '#b8b8b4',
  aluminium: '#b8b8b4',
  aluminum: '#b8b8b4',
  grey: '#9a968e',
  gray: '#9a968e',
  brown: '#8a5a36',
};

function colourOf(word: string): string {
  const w = word.toLowerCase().trim();
  if (COLOURS[w]) return COLOURS[w];
  const last = w.split(/\s+/).at(-1) ?? '';
  return COLOURS[last] ?? COLOURS.silver!;
}

/** A bird's leg in pencil with its colour bands, top to bottom as written ('green over white'). */
export function bandSvg(colours: string[], key: string): SVGElement {
  const s = svg('svg', { viewBox: '0 0 40 56', 'aria-hidden': 'true', class: 'bp-bandleg' });
  const k = kit(`band:${key}`);
  s.appendChild(k.pencil(k.line([[18, 2], [19, 16], [20, 34], [20, 44]], 0.3), 2.4, 0.8));
  s.appendChild(k.pencil(k.line([[20, 44], [8, 52]], 0.3) + ' ' + k.line([[20, 44], [21, 54]], 0.3) + ' ' + k.line([[20, 44], [32, 51]], 0.3), 1.6, 0.8));
  const list = colours.length ? colours : ['silver'];
  list.forEach((c, i) => {
    const y = 16 + i * 9;
    const d = `M13 ${y} L27 ${y - 1} L27 ${y + 7} L13 ${y + 8} Z`;
    s.appendChild(svg('path', { d, fill: colourOf(c), opacity: 0.92, filter: 'url(#bp-wash-fine)' }));
    s.appendChild(k.pencil(d, 1, 0.75));
  });
  return s;
}

/** The build's days as boxes: done ones hatched, the rest empty. */
export function dayBoxes(buildDays: number, daysLeft: number, key: string): SVGElement {
  const n = Math.max(1, Math.min(9, buildDays));
  const done = Math.max(0, Math.min(n, n - daysLeft));
  const w = n * 18 + 2;
  const s = svg('svg', { viewBox: `0 0 ${w} 18`, width: w, height: 18, 'aria-hidden': 'true', class: 'bp-days' });
  const k = kit(`days:${key}`);
  for (let i = 0; i < n; i++) {
    const x = 2 + i * 18;
    s.appendChild(k.pencil(k.rect(x, 2, 13, 13, 0.4), 1.1, 0.75));
    if (i < done) s.appendChild(k.pencil(`M${x + 2} ${13} L${x + 11} 4 M${x + 2} 8 L${x + 6} 4 M${x + 7} 13 L${x + 11} 9`, 1, 0.7));
  }
  return s;
}
