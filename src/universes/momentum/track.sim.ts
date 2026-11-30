// Momentum tracks: what a track is, and the compiled form the physics reads.
//
// A track is authored as data (JSON, see tracks/*.json): polylines ("chains")
// of one-sided segments, ceiling anchors for the grapple, a start, gates
// (checkpoints and the finish), a kill plane and a guide line that measures
// progress. Each segment is solid on its normal side only. The normal of a→b
// is (−dy, dx)/len, so a floor drawn left to right faces up, and a solid
// block is drawn clockwise.
//
// Compiling precomputes tangents, normals, neighbours and a spatial grid. It
// uses only + − × ÷ and sqrt, which IEEE 754 rounds the same everywhere, so a
// replay gives the same positions on any machine.

export interface TrackData {
  id: string;
  name: string;
  /** One line on what the track teaches or asks. */
  blurb: string;
  cup: number;
  /** Polylines. Open chains marked `ground` are drawn filled down to the abyss. */
  chains: { points: [number, number][]; kind?: 'ground' | 'block' | 'platform'; closed?: boolean }[];
  anchors: [number, number][];
  start: [number, number];
  /** Vertical gates, in order; the last one is the finish. */
  gates: { x: number; y0: number; y1: number }[];
  /** Falling below this respawns at the last gate. */
  killY: number;
  /** Pits as [x0, x1, y]: dropping below y between x0 and x1 is a fall (no long slide down the abyss). */
  pits?: [number, number, number][];
  /** A line through the intended route, for progress, splits and bots. */
  guide: [number, number][];
  /**
   * Recorded lines as (tick, buttons) pairs from "go", found offline by the
   * expert search (tools/build-tracks.ts): the fast line, a calm safe line,
   * and the secret's line under the rules it needs.
   */
  routes?: { expert: number[]; safe: number[]; secret?: number[] };
  /** Optional God-only route, for display and tests. */
  secret?: { name: string; x: number; y: number; needs: string; gravity: number };
}

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Unit tangent a→b. */
  tx: number;
  ty: number;
  /** Unit normal (solid side faces this way). */
  nx: number;
  ny: number;
  len: number;
  /** Connected segment after b / before a, or −1. */
  next: number;
  prev: number;
  chain: number;
}

export interface Track {
  data: TrackData;
  segs: Seg[];
  anchors: { x: number; y: number }[];
  /** Grid of segment ids. */
  grid: { x0: number; y0: number; cell: number; cols: number; rows: number; cells: number[][] };
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  guide: { x: number; y: number; s: number }[];
  guideLength: number;
  /** Scratch for de-duplicating grid queries (no effect on results). */
  stamp: Int32Array;
  query: number;
}

const CELL = 4;

export function compileTrack(data: TrackData): Track {
  const segs: Seg[] = [];
  data.chains.forEach((chain, ci) => {
    const pts = chain.points;
    const n = pts.length;
    const count = chain.closed ? n : n - 1;
    const first = segs.length;
    for (let i = 0; i < count; i++) {
      const [ax, ay] = pts[i]!;
      const [bx, by] = pts[(i + 1) % n]!;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1e-6) continue;
      const tx = dx / len;
      const ty = dy / len;
      segs.push({ ax, ay, bx, by, tx, ty, nx: -ty, ny: tx, len, next: -1, prev: -1, chain: ci });
    }
    const last = segs.length - 1;
    for (let i = first; i <= last; i++) {
      if (i > first) segs[i]!.prev = i - 1;
      if (i < last) segs[i]!.next = i + 1;
    }
    if (chain.closed && last > first) {
      segs[first]!.prev = last;
      segs[last]!.next = first;
    }
  });
  // Chains whose ends meet another chain's start join up (so running across
  // two authored pieces feels like one floor).
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]!;
    if (s.next !== -1) continue;
    for (let j = 0; j < segs.length; j++) {
      const o = segs[j]!;
      if (j === i || o.prev !== -1) continue;
      if (Math.abs(o.ax - s.bx) < 1e-3 && Math.abs(o.ay - s.by) < 1e-3) {
        s.next = j;
        o.prev = i;
        break;
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of segs) {
    minX = Math.min(minX, s.ax, s.bx);
    maxX = Math.max(maxX, s.ax, s.bx);
    minY = Math.min(minY, s.ay, s.by);
    maxY = Math.max(maxY, s.ay, s.by);
  }
  const x0 = Math.floor(minX / CELL) * CELL - CELL;
  const y0 = Math.floor(Math.min(minY, data.killY) / CELL) * CELL - CELL;
  const cols = Math.ceil((maxX - x0) / CELL) + 2;
  const rows = Math.ceil((maxY + 40 - y0) / CELL) + 2;
  const cells: number[][] = Array.from({ length: cols * rows }, () => []);
  segs.forEach((s, id) => {
    const cx0 = Math.floor((Math.min(s.ax, s.bx) - x0) / CELL);
    const cx1 = Math.floor((Math.max(s.ax, s.bx) - x0) / CELL);
    const cy0 = Math.floor((Math.min(s.ay, s.by) - y0) / CELL);
    const cy1 = Math.floor((Math.max(s.ay, s.by) - y0) / CELL);
    for (let cy = Math.max(0, cy0); cy <= Math.min(rows - 1, cy1); cy++) {
      for (let cx = Math.max(0, cx0); cx <= Math.min(cols - 1, cx1); cx++) cells[cy * cols + cx]!.push(id);
    }
  });

  const guide: Track['guide'] = [];
  let acc = 0;
  data.guide.forEach(([x, y], i) => {
    if (i > 0) {
      const p = guide[i - 1]!;
      acc += Math.sqrt((x - p.x) * (x - p.x) + (y - p.y) * (y - p.y));
    }
    guide.push({ x, y, s: acc });
  });

  return {
    data,
    segs,
    anchors: data.anchors.map(([x, y]) => ({ x, y })),
    grid: { x0, y0, cell: CELL, cols, rows, cells },
    minX,
    maxX,
    minY,
    maxY,
    guide,
    guideLength: acc,
    stamp: new Int32Array(segs.length),
    query: 0,
  };
}

/** Segment ids whose grid cells overlap a box. Reuses `out`. */
export function segsNear(track: Track, x0: number, y0: number, x1: number, y1: number, out: number[]): number[] {
  out.length = 0;
  const g = track.grid;
  const cx0 = Math.max(0, Math.floor((x0 - g.x0) / g.cell));
  const cx1 = Math.min(g.cols - 1, Math.floor((x1 - g.x0) / g.cell));
  const cy0 = Math.max(0, Math.floor((y0 - g.y0) / g.cell));
  const cy1 = Math.min(g.rows - 1, Math.floor((y1 - g.y0) / g.cell));
  track.query = (track.query + 1) | 0;
  if (track.query === 0) {
    track.stamp.fill(0);
    track.query = 1;
  }
  const q = track.query;
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const cell = g.cells[cy * g.cols + cx]!;
      for (let i = 0; i < cell.length; i++) {
        const id = cell[i]!;
        if (track.stamp[id] === q) continue;
        track.stamp[id] = q;
        out.push(id);
      }
    }
  }
  return out;
}

/** Progress along the guide (metres) of the point nearest (x, y), searched near a hint. */
export function guideProgress(track: Track, x: number, y: number, hint = -1): number {
  const g = track.guide;
  let best = Infinity;
  let bestS = 0;
  let from = 0;
  let to = g.length - 1;
  if (hint >= 0) {
    // Search a window around the last known progress, so loops and stacked
    // floors don't jump the reading to another part of the route.
    let i = 0;
    while (i < g.length - 1 && g[i + 1]!.s < hint) i++;
    from = Math.max(0, i - 8);
    to = Math.min(g.length - 1, i + 12);
  }
  for (let i = from; i < to; i++) {
    const a = g[i]!;
    const b = g[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let u = l2 > 0 ? ((x - a.x) * dx + (y - a.y) * dy) / l2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const px = a.x + dx * u;
    const py = a.y + dy * u;
    const d = (x - px) * (x - px) + (y - py) * (y - py);
    if (d < best) {
      best = d;
      bestS = a.s + (b.s - a.s) * u;
    }
  }
  return bestS;
}

/** The secret's ledge: where it starts and ends, and its height. */
export function secretLedge(data: TrackData): { x0: number; x1: number; y: number } {
  const s = data.secret!;
  const ledge = data.chains.find((c) => c.kind === 'platform' && Math.abs(c.points[0]![1] - s.y) < 1e-3)!;
  return { x0: ledge.points[0]![0], x1: ledge.points[ledge.points.length - 1]![0], y: ledge.points[0]![1] };
}
