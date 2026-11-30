// Strata's art, all made in code: a palette, 16 px tile textures from noise
// per material, item icons, a pixel font, and the frames the interface is
// cut from. Nothing here touches the DOM: it draws onto whatever 2D canvas
// it is given, so the browser and the screenshot script share it.
import { H, T, TILE_COUNT } from './tiles.sim.ts';

export type Ctx = CanvasRenderingContext2D;
export interface Surface {
  width: number;
  height: number;
  getContext(type: '2d'): Ctx | null;
}
export type MakeSurface = (w: number, h: number) => Surface;

export const TILE = 16;
export const VARIANTS = 4;

type RGBA = [number, number, number, number];

function hex(c: string, a = 255): RGBA {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

/** The game's colours. Earth, rock and torchlight; one cold accent for crystal. */
export const PAL = {
  ink: '#0d0b10',
  night: '#0a0d1c',
  shadow: '#17141c',
  panel: '#2b2530',
  panelHi: '#4a3f4c',
  panelLo: '#1a161d',
  slot: '#151218',
  slotHi: '#3a323d',
  text: '#efe6d2',
  dim: '#a89c8c',
  faint: '#6d6370',
  amber: '#f2b33d',
  amberLo: '#a8701e',
  red: '#d8483a',
  redLo: '#7c1f1a',
  green: '#7cc455',
  cyan: '#62e6da',
} as const;

// ---------------------------------------------------------------- noise

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise on a grid of `cell` px, tiling every 16 px. */
function vnoise(x: number, y: number, s: number, cell: number): number {
  const n = Math.ceil(TILE / cell);
  const gx = x / cell;
  const gy = y / cell;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const v = (i: number, j: number) => hash(((i % n) + n) % n, ((j % n) + n) % n, s);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * sx;
  const b = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}

function pick<T>(r: number, xs: readonly T[]): T {
  return xs[Math.min(xs.length - 1, Math.floor(r * xs.length))]!;
}

// ---------------------------------------------------------------- materials

type Px = (x: number, y: number, v: number) => RGBA | null;

const DIRT = ['#7a5234', '#6e4a2f', '#835a39'].map((c) => hex(c));
const DIRT_DARK = hex('#553722');
const PEBBLE = hex('#988877');

function dirt(x: number, y: number, v: number): RGBA {
  const s = 11 + v * 7;
  const r = hash(x, y, s);
  if (r < 0.05) return PEBBLE;
  if (r < 0.16) return DIRT_DARK;
  return pick(vnoise(x, y, s, 4), DIRT);
}

function stone(x: number, y: number, v: number): RGBA {
  const s = 31 + v * 5;
  const n = vnoise(x, y, s, 5);
  const crack = Math.abs(vnoise(x, y, s + 1, 8) - 0.5) < 0.035;
  if (crack) return hex('#5b5f67');
  const r = hash(x, y, s);
  if (r < 0.06) return hex('#9b9fa7');
  return n < 0.38 ? hex('#70747c') : n < 0.7 ? hex('#7d818a') : hex('#878b93');
}

function slate(x: number, y: number, v: number): RGBA {
  const s = 41 + v * 3;
  const band = Math.floor((y + vnoise(x, 0, s, 8) * 3) / 3) % 3;
  const r = hash(x, y, s);
  if (r < 0.05) return hex('#3e4652');
  return [hex('#525c6a'), hex('#5c6777'), hex('#485160')][band]!;
}

function basalt(x: number, y: number, v: number): RGBA {
  const s = 51 + v * 9;
  // Column joints: vertical seams with a step halfway down.
  const off = y < 8 ? 0 : 2;
  const seam = (x + off + v) % 6 === 0 || (y === 8 && hash(x, 3, s) < 0.6);
  if (seam) return hex('#232028');
  const n = vnoise(x, y, s, 4);
  return n < 0.5 ? hex('#34303b') : hex('#3c3843');
}

function grass(x: number, y: number, v: number): RGBA {
  const edge = 2 + (hash(x, 1, 61 + v) < 0.5 ? 1 : 0) + (hash(x, 2, 61 + v) < 0.2 ? 1 : 0);
  if (y === 0) return hash(x, 0, 62 + v) < 0.3 ? hex('#8fd05d') : hex('#6fb34a');
  if (y < edge) return hash(x, y, 63 + v) < 0.25 ? hex('#4a8a33') : hex('#5c9e3e');
  if (y === edge) return hex('#3f6b2a');
  return dirt(x, y, v);
}

function ore(base: Px, x: number, y: number, v: number, cols: readonly RGBA[], s: number): RGBA | null {
  // Three or four clusters per tile.
  for (let k = 0; k < 4; k++) {
    const cx = 2 + Math.floor(hash(k, v, s) * 12);
    const cy = 2 + Math.floor(hash(k, v, s + 1) * 12);
    const d = Math.abs(x - cx) + Math.abs(y - cy);
    if (d <= 1 + (hash(k, v, s + 2) < 0.5 ? 1 : 0)) return d === 0 ? cols[2]! : x < cx || y < cy ? cols[1]! : cols[0]!;
  }
  return base(x, y, v);
}

function crystal(x: number, y: number, v: number): RGBA | null {
  // Two facets: a tall diamond and a small one.
  const facets = [
    [5 + (v % 3), 8, 3, 6],
    [11 - (v % 2), 4 + v, 2, 3],
  ] as const;
  for (const [cx, cy, rx, ry] of facets) {
    const d = Math.abs(x - cx) / rx + Math.abs(y - cy) / ry;
    if (d <= 1) {
      if (d < 0.35) return hex('#e2fffb');
      return x <= cx ? hex('#62e6da') : y > cy ? hex('#2a9fb6') : hex('#9a7ae8');
    }
  }
  return basalt(x, y, v);
}

function bedrock(x: number, y: number, v: number): RGBA {
  const n = vnoise(x, y, 71 + v, 3);
  return n < 0.33 ? hex('#111015') : n < 0.66 ? hex('#1d1b21') : hex('#2b2930');
}

function trunk(x: number, y: number, v: number): RGBA | null {
  if (x < 3 || x > 12) return null;
  if (x === 3 || x === 12) return hex('#4e321c');
  const stripe = (x + Math.floor(vnoise(x, y, 81 + v, 4) * 3)) % 3 === 0;
  if (stripe) return hex('#5a3b21');
  return hash(x, y, 82 + v) < 0.1 ? hex('#8a6440') : hex('#6d4a2b');
}

function leaves(x: number, y: number, v: number): RGBA | null {
  // Holes only inside; the canopy's outline is cut where it meets the sky
  // (see trimLeaves in render.ts), so leaves join up into one crown.
  const n = vnoise(x, y, 91 + v, 3);
  if (n < 0.1 && x > 1 && y > 1 && x < 14 && y < 14) return hex('#1f4420');
  const r = hash(x, y, 92 + v);
  if (r < 0.08) return hex('#77c45a');
  return n < 0.45 ? hex('#2f6129') : n < 0.75 ? hex('#3f7d34') : hex('#4f9a40');
}

function planks(x: number, y: number, v: number): RGBA {
  const board = Math.floor(y / 4);
  if (y % 4 === 3) return hex('#6e4d2b');
  const joint = (board * 7 + v * 3 + 5) % 16;
  if (x === joint) return hex('#7c5832');
  if (hash(x, y, 101 + v) < 0.12) return hex('#9c7244');
  return board % 2 ? hex('#b38650') : hex('#a77b47');
}

function bricks(x: number, y: number, v: number): RGBA {
  if (y % 4 === 3) return hex('#55595f');
  const row = Math.floor(y / 4);
  if ((x + (row % 2) * 4) % 8 === 7) return hex('#55595f');
  const r = hash(x, y, 111 + v);
  if (y % 4 === 0 && r < 0.6) return hex('#9da2aa');
  return r < 0.15 ? hex('#757a82') : hex('#878c94');
}

function torch(x: number, y: number): RGBA | null {
  if ((x === 7 || x === 8) && y >= 7) return x === 7 ? hex('#8a6136') : hex('#6b4826');
  if (y >= 4 && y <= 6 && x >= 6 && x <= 9) return y === 6 ? hex('#3a2a1c') : hex('#5a4030');
  return null;
}

function bench(x: number, y: number, v: number): RGBA | null {
  if (y === 5) return hex('#5e4026');
  if (y >= 6 && y <= 7) return planks(x, y + 1, v);
  if (y >= 8 && (x === 2 || x === 3 || x === 12 || x === 13)) return x % 2 ? hex('#6b4826') : hex('#7c5630');
  if (y === 12 && x > 3 && x < 12) return hex('#7c5630');
  // A hammer and a saw on top.
  if (y >= 2 && y <= 4 && x >= 9 && x <= 12 && (y === 2 || x === 10)) return y === 2 ? hex('#9aa0a8') : hex('#6b4826');
  if (y === 4 && x >= 3 && x <= 7) return x === 3 ? hex('#6b4826') : hex('#c3c8ce');
  return null;
}

function furnace(x: number, y: number, v: number): RGBA | null {
  if (x < 1 || x > 14 || y < 2) return null;
  if (x === 1 || x === 14 || y === 2 || y === 15) return hex('#45484e');
  if (y >= 9 && y <= 13 && x >= 4 && x <= 11) return y === 9 || x === 4 || x === 11 ? hex('#2a2729') : hex('#141113');
  return bricks(x, y + 1, v);
}

function door(x: number, y: number, top: boolean): RGBA | null {
  if (x < 2 || x > 13) return null;
  if (x === 2 || x === 13 || (top && y === 0)) return hex('#5c3e22');
  if (top && y >= 3 && y <= 7 && x >= 5 && x <= 10) return x === 5 || y === 3 ? hex('#5c3e22') : y === 4 && x === 6 ? hex('#d6eef6') : hex('#86b9d2');
  if (!top && x === 11 && (y === 3 || y === 4)) return hex('#e3c16a');
  if (x === 7 || x === 8) return hex('#93693c');
  return hash(x, y, top ? 121 : 122) < 0.1 ? hex('#8d6338') : hex('#a7794a');
}

function ladder(x: number, y: number): RGBA | null {
  if (x === 3 || x === 12) return hex('#7a5530');
  if (x === 4 || x === 11) return hex('#8f6538');
  if (y % 4 === 2 && x > 4 && x < 11) return hex('#a2763f');
  return null;
}

function glass(x: number, y: number): RGBA | null {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex('#bfe0ea', 230);
  if (x + y === 6 || x + y === 7 || x + y === 18) return hex('#ffffff', 150);
  return hex('#9fd0e0', 40);
}

function chest(x: number, y: number): RGBA | null {
  if (x < 1 || x > 14 || y < 4) return null;
  if (x === 1 || x === 14 || y === 4 || y === 15) return hex('#4a2f17');
  if (y === 8) return hex('#5a3b1f');
  if (x === 3 || x === 12) return hex('#8a8f96');
  if (y >= 7 && y <= 9 && (x === 7 || x === 8)) return y === 9 ? hex('#a8862f') : hex('#e0c060');
  return y < 8 ? hex('#a6743f') : hex('#93653a');
}

function lamp(x: number, y: number): RGBA | null {
  if (y <= 2) return x === 7 || x === 8 ? hex('#3a3d44') : null;
  if (x < 4 || x > 11 || y > 13) return null;
  if (x === 4 || x === 11 || y === 3 || y === 13) return hex('#4a4e56');
  if (y === 4 || y === 12) return hex('#5c616a');
  return x < 7 && y < 8 ? hex('#fffbe0') : hex('#ffe58a');
}

function tilePx(t: number, x: number, y: number, v: number): RGBA | null {
  switch (t) {
    case T.GRASS:
      return grass(x, y, v);
    case T.DIRT:
      return dirt(x, y, v);
    case T.SAND: {
      const r = hash(x, y, 131 + v);
      return r < 0.12 ? hex('#c3a45e') : r < 0.22 ? hex('#ecd99c') : vnoise(x, y, 132 + v, 4) < 0.5 ? hex('#d8bf79') : hex('#dfc784');
    }
    case T.GRAVEL: {
      const n = vnoise(x, y, 141 + v, 3);
      const edge = Math.abs(n - 0.5) < 0.06;
      return edge ? hex('#4f4a45') : n < 0.5 ? hex('#7d766d') : hex('#958d82');
    }
    case T.STONE:
      return stone(x, y, v);
    case T.SLATE:
      return slate(x, y, v);
    case T.BASALT:
      return basalt(x, y, v);
    case T.BEDROCK:
      return bedrock(x, y, v);
    case T.COAL:
      return ore(stone, x, y, v, [hex('#18181c'), hex('#26262c'), hex('#4a4a54')], 151);
    case T.IRON:
      return ore(stone, x, y, v, [hex('#8a5234'), hex('#b5734a'), hex('#efb489')], 161);
    case T.CRYSTAL:
      return crystal(x, y, v);
    case T.TRUNK:
      return trunk(x, y, v);
    case T.LEAVES:
      return leaves(x, y, v);
    case T.PLANKS:
      return planks(x, y, v);
    case T.TORCH:
      return torch(x, y);
    case T.BENCH:
      return bench(x, y, v);
    case T.FURNACE:
      return furnace(x, y, v);
    case T.DOOR:
      return door(x, y, false);
    case T.DOOR_TOP:
      return door(x, y, true);
    case T.LADDER:
      return ladder(x, y);
    case T.GLASS:
      return glass(x, y);
    case T.BRICKS:
      return bricks(x, y, v);
    case T.CHEST:
      return chest(x, y);
    case T.LAMP:
      return lamp(x, y);
    default:
      return null;
  }
}

/** What the back of a cave looks like at this depth: 0 dirt, 1 stone, 2 slate, 3 basalt. */
export function wallKind(y: number, surface: number): number {
  if (y <= surface + 4) return 0;
  if (y < 110) return 1;
  if (y < 160) return 2;
  return 3;
}

function wallPx(k: number, x: number, y: number, v: number): RGBA {
  const base = [dirt, stone, slate, basalt][k]!(x, y, v);
  // Darker and flatter than the rock in front.
  return [Math.round(base[0] * 0.42), Math.round(base[1] * 0.42), Math.round(base[2] * 0.46), 255];
}

// ---------------------------------------------------------------- items

const WOOD = [hex('#6b4826'), hex('#8a6136'), hex('#b38650')];
const MAT: Record<string, RGBA[]> = {
  wood: [hex('#7a5530'), hex('#a77b47'), hex('#c99a5e')],
  stone: [hex('#5b5f67'), hex('#80848c'), hex('#a4a8b0')],
  iron: [hex('#8f9399'), hex('#c8ccd2'), hex('#f1f3f5')],
  crystal: [hex('#2a9fb6'), hex('#62e6da'), hex('#e2fffb')],
};

/** A pickaxe: a curved head on a diagonal handle. */
function pickaxe(x: number, y: number, m: RGBA[]): RGBA | null {
  // Handle from bottom-left to the head.
  if (x + y === 15 && x >= 2 && x <= 9) return WOOD[x % 2 ? 1 : 0]!;
  if (x + y === 16 && x >= 3 && x <= 9) return WOOD[0]!;
  // Head: an arc across the top-right.
  const head: [number, number][] = [
    [4, 2], [5, 1], [6, 1], [7, 1], [8, 1], [9, 2], [10, 2], [11, 3], [12, 4], [13, 5], [13, 6], [14, 7], [14, 8], [14, 9], [13, 10],
    [6, 2], [7, 2], [8, 2], [9, 3], [10, 3], [11, 4], [12, 5], [12, 6], [13, 7], [13, 8], [13, 9],
  ];
  const k = head.findIndex(([hx, hy]) => hx === x && hy === y);
  if (k < 0) return null;
  return k < 15 ? m[2]! : k < 22 ? m[1]! : m[0]!;
}

function sword(x: number, y: number, m: RGBA[]): RGBA | null {
  // Blade from top-right, guard, handle bottom-left.
  if (x + y === 15 && x >= 6 && x <= 13) return m[2]!;
  if (x + y === 16 && x >= 7 && x <= 13) return m[1]!;
  if (x + y === 14 && x >= 7 && x <= 12) return m[0]!;
  if ((x === 3 && y === 9) || (x === 4 && y === 10) || (x === 5 && y === 11) || (x === 6 && y === 12)) return hex('#4a4e56');
  if (x + y === 15 && x >= 2 && x <= 5) return WOOD[1]!;
  if (x === 1 && y === 14) return hex('#e0c060');
  return null;
}

function lump(x: number, y: number, cols: RGBA[], s: number): RGBA | null {
  const n = vnoise(x, y, s, 4);
  const d = Math.hypot(x - 7.5, y - 8.5) + (n - 0.5) * 4;
  if (d > 6) return null;
  if (d > 5) return cols[0]!;
  return x + y < 13 ? cols[2]! : cols[1]!;
}

function itemPx(id: string, x: number, y: number): RGBA | null {
  switch (id) {
    case 'wood_pick':
      return pickaxe(x, y, MAT.wood!);
    case 'stone_pick':
      return pickaxe(x, y, MAT.stone!);
    case 'iron_pick':
      return pickaxe(x, y, MAT.iron!);
    case 'crystal_pick':
      return pickaxe(x, y, MAT.crystal!);
    case 'wood_sword':
      return sword(x, y, MAT.wood!);
    case 'stone_sword':
      return sword(x, y, MAT.stone!);
    case 'iron_sword':
      return sword(x, y, MAT.iron!);
    case 'stick':
      return x + y === 15 && x >= 3 && x <= 12 ? WOOD[1]! : x + y === 16 && x >= 4 && x <= 12 ? WOOD[0]! : null;
    case 'coal':
      return lump(x, y, [hex('#0e0e11'), hex('#22222a'), hex('#4a4a56')], 171);
    case 'iron_ore':
      return lump(x, y, [hex('#5b5f67'), hex('#b5734a'), hex('#efb489')], 172);
    case 'crystal': {
      const d = Math.abs(x - 7.5) / 4 + Math.abs(y - 8) / 7;
      if (d > 1) return null;
      return d < 0.3 ? hex('#e2fffb') : x < 8 ? hex('#62e6da') : hex('#2a9fb6');
    }
    case 'iron_bar': {
      if (y < 6 || y > 11 || x < 2 || x > 13) return null;
      const inset = 11 - y;
      if (x < 2 + Math.max(0, inset - 3) || x > 13 - Math.max(0, inset - 3)) return null;
      return y === 6 || y === 7 ? hex('#f1f3f5') : y === 11 ? hex('#6f737a') : hex('#b9bdc4');
    }
    case 'log': {
      if (y < 4 || y > 12 || x < 1 || x > 14) return null;
      if (x >= 11) {
        const d = Math.hypot(x - 12, y - 8);
        return d > 4 ? null : d < 1.5 ? hex('#c99a5e') : d < 2.7 ? hex('#a77b47') : hex('#7a5530');
      }
      return y === 4 || y === 12 ? hex('#4e321c') : (x + y) % 3 === 0 ? hex('#5a3b21') : hex('#6d4a2b');
    }
    case 'glow_dust': {
      const pts = [[5, 6], [9, 4], [11, 9], [6, 11], [8, 8], [3, 9], [12, 5], [9, 12]];
      for (const [px, py] of pts) if (Math.abs(x - px!) + Math.abs(y - py!) <= (px! === 8 ? 1 : 0)) return hex(px! === 8 ? '#fff6c0' : '#ffd25a');
      return null;
    }
    case 'torch':
      if ((x === 7 || x === 8) && y >= 6) return x === 7 ? hex('#8a6136') : hex('#6b4826');
      if (y >= 2 && y <= 5 && x >= 6 && x <= 9) return y <= 3 ? hex('#fff2b0') : hex('#ff9a2e');
      return null;
    default: {
      // Blocks and furniture: their own tile.
      const t = BLOCK_TILE[id];
      return t === undefined ? null : tilePx(t, x, y, 1);
    }
  }
}

const BLOCK_TILE: Record<string, number> = {
  dirt: T.DIRT,
  sand: T.SAND,
  gravel: T.GRAVEL,
  stone: T.STONE,
  slate: T.SLATE,
  basalt: T.BASALT,
  planks: T.PLANKS,
  workbench: T.BENCH,
  furnace: T.FURNACE,
  door: T.DOOR,
  ladder: T.LADDER,
  glass: T.GLASS,
  bricks: T.BRICKS,
  chest: T.CHEST,
  lamp: T.LAMP,
};

// ---------------------------------------------------------------- pixel font

// 5×7 capitals, digits and the punctuation the game says. Text is drawn in
// capitals; widths vary (a space is 3).
const GLYPHS: Record<string, string> = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.####',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '###|.#.|.#.|.#.|.#.|.#.|###',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|#...#|##..#|#.#.#|#..##|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|#.#.#|.#.#.',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  '0': '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  '1': '.#.|##.|.#.|.#.|.#.|.#.|###',
  '2': '.###.|#...#|....#|...#.|..#..|.#...|#####',
  '3': '####.|....#|....#|.###.|....#|....#|####.',
  '4': '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  '5': '#####|#....|####.|....#|....#|#...#|.###.',
  '6': '..##.|.#...|#....|####.|#...#|#...#|.###.',
  '7': '#####|....#|...#.|..#..|.#...|.#...|.#...',
  '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  '9': '.###.|#...#|#...#|.####|....#|...#.|.##..',
  ' ': '...|...|...|...|...|...|...',
  '.': '.|.|.|.|.|.|#',
  ',': '..|..|..|..|..|.#|#.',
  ':': '.|.|#|.|.|#|.',
  ';': '..|..|.#|..|..|.#|#.',
  '!': '#|#|#|#|#|.|#',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  "'": '#|#|.|.|.|.|.',
  '’': '#|#|.|.|.|.|.',
  '"': '#.#|#.#|...|...|...|...|...',
  '-': '....|....|....|####|....|....|....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '=': '....|....|####|....|####|....|....',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  '(': '..#|.#.|#..|#..|#..|.#.|..#',
  ')': '#..|.#.|..#|..#|..#|.#.|#..',
  '%': '##..#|##..#|...#.|..#..|.#...|#..##|#..##',
  '×': '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
  '<': '...#|..#.|.#..|#...|.#..|..#.|...#',
  '>': '#...|.#..|..#.|...#|..#.|.#..|#...',
  '·': '.|.|.|#|.|.|.',
  '…': '.....|.....|.....|.....|.....|.....|#.#.#',
  '#': '.#.#.|#####|.#.#.|.#.#.|.#.#.|#####|.#.#.',
};

interface Glyph {
  w: number;
  rows: string[];
}
const FONT: Record<string, Glyph> = Object.fromEntries(
  Object.entries(GLYPHS).map(([k, v]) => {
    const rows = v.split('|');
    return [k, { w: rows[0]!.length, rows }];
  }),
);
export const FONT_H = 7;

/** Width of `text` in font pixels (1 px between letters). */
export function textWidth(text: string): number {
  let w = 0;
  for (const ch of text.toUpperCase()) w += (FONT[ch] ?? FONT['?']!).w + 1;
  return Math.max(0, w - 1);
}

// ---------------------------------------------------------------- the kit

export interface Art {
  /** Tile textures: column = variant, row = tile id. */
  tiles: Surface;
  /** Cave walls: column = variant, row = wall kind. */
  walls: Surface;
  /** Item icons, one 16 px cell each, in ICON_ORDER. */
  icons: Surface;
  iconAt: Record<string, number>;
  /** Mining cracks, five stages left to right. */
  cracks: Surface;
  make: MakeSurface;
  /** Font atlases by colour, made on first use. */
  font: Map<string, Surface>;
}

function paint(make: MakeSurface, w: number, h: number, fill: (put: (x: number, y: number, c: RGBA | null) => void) => void): Surface {
  const s = make(w, h);
  const g = s.getContext('2d')!;
  const img = g.createImageData(w, h);
  const d = img.data;
  fill((x, y, c) => {
    if (!c || x < 0 || y < 0 || x >= w || y >= h) return;
    const k = (y * w + x) * 4;
    d[k] = c[0];
    d[k + 1] = c[1];
    d[k + 2] = c[2];
    d[k + 3] = c[3];
  });
  g.putImageData(img, 0, 0);
  return s;
}

export const ICON_ORDER: readonly string[] = [
  'dirt', 'sand', 'gravel', 'stone', 'slate', 'basalt', 'coal', 'iron_ore', 'crystal', 'log', 'planks', 'stick', 'torch', 'workbench',
  'furnace', 'door', 'ladder', 'glass', 'bricks', 'chest', 'lamp', 'glow_dust', 'iron_bar', 'wood_pick', 'stone_pick', 'iron_pick',
  'crystal_pick', 'wood_sword', 'stone_sword', 'iron_sword',
];

export function makeArt(make: MakeSurface): Art {
  const tiles = paint(make, TILE * VARIANTS, TILE * TILE_COUNT, (put) => {
    for (let t = 1; t < TILE_COUNT; t++)
      for (let v = 0; v < VARIANTS; v++)
        for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) put(v * TILE + x, t * TILE + y, tilePx(t, x, y, v));
  });
  const walls = paint(make, TILE * VARIANTS, TILE * 4, (put) => {
    for (let k = 0; k < 4; k++)
      for (let v = 0; v < VARIANTS; v++)
        for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) put(v * TILE + x, k * TILE + y, wallPx(k, x, y, v));
  });
  const iconAt: Record<string, number> = {};
  ICON_ORDER.forEach((id, i) => (iconAt[id] = i));
  const icons = paint(make, TILE * ICON_ORDER.length, TILE, (put) => {
    ICON_ORDER.forEach((id, i) => {
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) put(i * TILE + x, y, itemPx(id, x, y));
    });
  });
  const cracks = paint(make, TILE * 5, TILE, (put) => {
    const ink = hex('#0d0b10', 200);
    const lit = hex('#ffffff', 60);
    for (let st = 0; st < 5; st++) {
      // Each stage adds branches: walk from the middle outward.
      for (let b = 0; b <= st; b++) {
        let x = 8;
        let y = 8;
        const dx = hash(b, 1, 191) < 0.5 ? -1 : 1;
        const dy = hash(b, 2, 191) < 0.5 ? -1 : 1;
        for (let k = 0; k < 4 + st * 2; k++) {
          put(st * TILE + x, y, ink);
          put(st * TILE + x + 1, y, k % 3 ? null : lit);
          if (hash(b, k, 192) < 0.5) x += dx;
          else y += dy;
          if (x < 0 || x > 15 || y < 0 || y > 15) break;
        }
      }
    }
  });
  return { tiles, walls, icons, iconAt, cracks, make, font: new Map() };
}

function fontAtlas(art: Art, color: string): Surface {
  let s = art.font.get(color);
  if (s) return s;
  const keys = Object.keys(FONT);
  const c = hex(color);
  s = paint(art.make, keys.length * 6, FONT_H, (put) => {
    keys.forEach((k, i) => {
      const g = FONT[k]!;
      g.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) if (row[x] === '#') put(i * 6 + x, y, c);
      });
    });
  });
  art.font.set(color, s);
  return s;
}
const FONT_INDEX: Record<string, number> = Object.fromEntries(Object.keys(FONT).map((k, i) => [k, i]));

export interface TextOpts {
  /** CSS px per font pixel. */
  scale?: number;
  color?: string;
  /** Drop shadow colour (one font pixel down-right), or null for none. */
  shadow?: string | null;
  align?: 'left' | 'center' | 'right';
}

/** Draw text in the pixel font with its top-left (or top-centre / top-right) at x, y. Returns its width. */
export function drawText(g: Ctx, art: Art, text: string, x: number, y: number, o: TextOpts = {}): number {
  const scale = o.scale ?? 2;
  const up = text.toUpperCase();
  const w = textWidth(up) * scale;
  let cx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
  cx = Math.round(cx);
  const cy = Math.round(y);
  const shadow = o.shadow === undefined ? PAL.ink : o.shadow;
  const layers: [string, number][] = shadow ? [[shadow, scale], [o.color ?? PAL.text, 0]] : [[o.color ?? PAL.text, 0]];
  for (const [color, off] of layers) {
    const atlas = fontAtlas(art, color) as unknown as CanvasImageSource;
    let px = cx + off;
    for (const ch of up) {
      const k = FONT_INDEX[ch] ?? FONT_INDEX['?']!;
      const gl = FONT[ch] ?? FONT['?']!;
      g.drawImage(atlas, k * 6, 0, gl.w, FONT_H, px, cy + off, gl.w * scale, FONT_H * scale);
      px += (gl.w + 1) * scale;
    }
  }
  return w;
}

/** Wrap text to lines no wider than `max` css px at `scale`. */
export function wrapText(text: string, max: number, scale = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next) * scale > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- frames

/**
 * A stone slab: a dark outline, a lit top-left edge and a shadowed
 * bottom-right, flat fill. `u` is the size of one pixel of the frame.
 */
export function slab(g: Ctx, x: number, y: number, w: number, h: number, u = 2, fill: string = PAL.panel): void {
  x = Math.round(x);
  y = Math.round(y);
  w = Math.round(w);
  h = Math.round(h);
  g.fillStyle = PAL.ink;
  g.fillRect(x + u, y, w - 2 * u, h);
  g.fillRect(x, y + u, w, h - 2 * u);
  g.fillStyle = fill;
  g.fillRect(x + u, y + u, w - 2 * u, h - 2 * u);
  g.fillStyle = PAL.panelHi;
  g.fillRect(x + u, y + u, w - 2 * u, u);
  g.fillRect(x + u, y + u, u, h - 2 * u);
  g.fillStyle = PAL.panelLo;
  g.fillRect(x + u, y + h - 2 * u, w - 2 * u, u);
  g.fillRect(x + w - 2 * u, y + u, u, h - 2 * u);
}

/** A recessed slot: shadow on the top-left, a lit lip on the bottom-right. */
export function well(g: Ctx, x: number, y: number, w: number, h: number, u = 2, selected = false): void {
  x = Math.round(x);
  y = Math.round(y);
  g.fillStyle = selected ? PAL.amber : PAL.ink;
  g.fillRect(x, y, w, h);
  const i = selected ? u : 0;
  g.fillStyle = PAL.slot;
  g.fillRect(x + i, y + i, w - 2 * i, h - 2 * i);
  g.fillStyle = PAL.panelLo;
  g.fillRect(x + i, y + i, w - 2 * i, u);
  g.fillRect(x + i, y + i, u, h - 2 * i);
  g.fillStyle = PAL.slotHi;
  g.fillRect(x + i, y + h - i - u, w - 2 * i, u);
  g.fillRect(x + w - i - u, y + i, u, h - 2 * i);
  if (selected) {
    g.fillStyle = '#ffe08a';
    g.fillRect(x, y, u * 3, u);
    g.fillRect(x, y, u, u * 3);
  }
}

export function drawIcon(g: Ctx, art: Art, id: string, x: number, y: number, size: number): void {
  const k = art.iconAt[id];
  if (k === undefined) return;
  g.drawImage(art.icons as unknown as CanvasImageSource, k * TILE, 0, TILE, TILE, Math.round(x), Math.round(y), size, size);
}

/** Hearts, 7×6 font pixels each: empty, half and full, side by side (made once). */
const HEART_ROWS = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
const heartSheets = new WeakMap<Art, Surface>();
function heartSheet(art: Art): Surface {
  let sheet = heartSheets.get(art);
  if (sheet) return sheet;
  sheet = paint(art.make, 21, 6, (put) => {
    for (let fill = 0; fill < 3; fill++) {
      HEART_ROWS.forEach((row, ry) => {
        for (let rx = 0; rx < 7; rx++) {
          if (row[rx] !== '#') continue;
          const edge = ry === 0 || rx === 0 || rx === 6 || row[rx - 1] !== '#' || row[rx + 1] !== '#' || ry === 5;
          const full = fill === 2 || (fill === 1 && rx < 4);
          put(fill * 7 + rx, ry, hex(edge ? PAL.ink : full ? (ry === 1 && rx === 1 ? '#ff9a8a' : PAL.red) : '#3a2a2e'));
        }
      });
    }
  });
  heartSheets.set(art, sheet);
  return sheet;
}

/** A heart, 7×6 font pixels: full, half or empty. */
export function heart(g: Ctx, art: Art, x: number, y: number, u: number, fill: 0 | 1 | 2): void {
  g.imageSmoothingEnabled = false;
  g.drawImage(heartSheet(art) as unknown as CanvasImageSource, fill * 7, 0, 7, 6, Math.round(x), Math.round(y), 7 * u, 6 * u);
}

export { H };
