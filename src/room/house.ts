// Scenes 5 to 7: God gets hungry, leaves the computer, walks through his house
// to the kitchen, eats, and comes back. Everything here is pure: the house's
// plan and collision boxes, a grid path-finder for tap-to-walk, the walker
// (God on foot), the follow camera, and the scripted beats. A frame is a
// function of (sequence, beat, time, aspect, context) or of (walker, camera
// yaw, aspect, state), so a named shot is exactly reproducible; room.ts runs
// the clock and the input and applies what this returns.
//
// Gap 19 (look and camera of third-person play) is read as: the same 3D space
// and look as scene 1, God's room included, with a follow camera behind and
// above him. Gap 20 (the house): one hall, three other doors, the kitchen at
// the end, about 30 to 60 seconds of walking. Gap 21 (the wrong doors): they
// open on contact, with E or a tap; Mom's room, a linen closet onto a neon
// void, a bathroom with a giant rubber duck. Nothing can be failed; a scare
// only puts God back in the hall.
import {
  POSES,
  POSE_NODES,
  backOut,
  cameraAt,
  clamp01,
  lerp,
  smooth,
  span,
  type CamKey,
  type CamState,
  type NodeState,
  type Pose,
  type Sound,
} from './director.ts';
import { DOOR_OPEN, GOD_ROOT, HEMI, HEMI_HALL, HEMI_KITCHEN, HOUSE_LIGHTS_OFF, type Ambient, type V3 } from './rig.ts';
import { HOUSE_LINES, type Line } from './script.ts';

const HP = Math.PI / 2;
const ZERO: V3 = [0, 0, 0];

// ------------------------------------------------------------------ the plan

/** Values copied from blender/layout.py (Blender coordinates: x east, y north, z up). */
export const BLENDER_HOUSE = {
  CHAIR_AWAY: [-0.3, 0.62],
  CHAIR_AWAY_YAW: 0.5,
  HALL_X0: 2.1,
  HALL_X1: 9.6,
  HALL_Y0: -2.35,
  HALL_Y1: -0.6,
  MOMDOOR_X: 3.9,
  MOMDOOR_W: 0.82,
  CLOSET_X: 5.75,
  CLOSET_W: 0.7,
  BATHDOOR_X: 7.6,
  BATHDOOR_W: 0.78,
  MOM_FULL: [3.9, 1.25, 1.3],
  KITCHEN_X0: 9.7,
  KITCHEN_X1: 14.2,
  KITCHEN_Y0: -4.1,
  KITCHEN_Y1: 1.2,
  TABLE_C: [12.0, -1.475],
  TABLE_W: 1.5,
  TABLE_D: 0.95,
  TABLE_TOP: 0.76,
  PLATE: [11.45, -1.475],
} as const;

/** How far Body rises when God stands (blender/god.py STAND_LIFT). */
export const STAND_LIFT = 0.43;

const BH = BLENDER_HOUSE;

/** A floor-plan rectangle in three.js x and z. */
export interface Box {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  /** Walls also stop the camera; furniture is low enough to look over. */
  readonly wall?: boolean;
  readonly name?: string;
}

/** A rectangle given in Blender x and y, as three.js x and z (z = -y). */
function bb(x0: number, y0: number, x1: number, y1: number, name?: string, wall = false): Box {
  return { x0, x1, z0: -y1, z1: -y0, name, wall };
}

/** Blender (x, y) on the floor -> three.js (x, z). */
function xz(x: number, y: number): readonly [number, number] {
  return [x, -y];
}

export const HALL_Z = -(BH.HALL_Y0 + BH.HALL_Y1) / 2;
export const CHAIR_AWAY = xz(BH.CHAIR_AWAY[0], BH.CHAIR_AWAY[1]);
export const CHAIR_AWAY_YAW = BH.CHAIR_AWAY_YAW;
export const MOM_FULL: V3 = [BH.MOM_FULL[0], BH.MOM_FULL[2], -BH.MOM_FULL[1]];
export const TABLE = bb(
  BH.TABLE_C[0] - BH.TABLE_W / 2,
  BH.TABLE_C[1] - BH.TABLE_D / 2,
  BH.TABLE_C[0] + BH.TABLE_W / 2,
  BH.TABLE_C[1] + BH.TABLE_D / 2,
  'table',
);
export const PLATE = xz(BH.PLATE[0], BH.PLATE[1]);

/** God's radius on the floor. */
export const GOD_R = 0.24;
/** Walking speed, metres a second, and metres per full stride cycle (two steps). */
export const WALK_SPEED = 1.75;
export const STRIDE = 1.35;

/** Where God stands once he is up, and which way he faces then (toward his door). */
export const STAND_SPOT = xz(GOD_ROOT[0], -GOD_ROOT[2]);
export const WALK_START_YAW = -2.55;

/** The doors God can open: where he stands to open one, which way he faces, how far it swings. */
export type DoorId = 'mom' | 'closet' | 'bath';
export interface DoorDef {
  readonly id: DoorId;
  /** Centre of the opening, in the wall. */
  readonly at: readonly [number, number];
  readonly width: number;
  /** Where God stands to open it, facing `yaw`. */
  readonly spot: readonly [number, number];
  readonly yaw: number;
  readonly open: number;
}
const NORTH_FACE = -BH.HALL_Y1; // the hall's north wall, z
const SOUTH_FACE = -BH.HALL_Y0;
export const DOORS: Record<DoorId, DoorDef> = {
  mom: { id: 'mom', at: [BH.MOMDOOR_X, NORTH_FACE - 0.05], width: BH.MOMDOOR_W, spot: [BH.MOMDOOR_X, NORTH_FACE + 0.46], yaw: 0, open: 1.5 },
  closet: { id: 'closet', at: [BH.CLOSET_X, SOUTH_FACE + 0.05], width: BH.CLOSET_W, spot: [BH.CLOSET_X - 0.18, SOUTH_FACE - 0.5], yaw: Math.PI, open: -1.5 },
  bath: { id: 'bath', at: [BH.BATHDOOR_X, NORTH_FACE - 0.05], width: BH.BATHDOOR_W, spot: [BH.BATHDOOR_X, NORTH_FACE + 0.46], yaw: 0, open: 1.45 },
};

/** God's own door (its centre in the east wall of his room). */
export const ROOM_DOOR_AT = xz(2.05, -1.475);

/** Where God stands to eat: at the west end of the table, by his plate, facing east. */
export const EAT_SPOT: readonly [number, number] = [TABLE.x0 - 0.3, HALL_Z];
export const EAT_YAW = -HP;

/**
 * Everything God can bump into, three.js x/z. God's room's furniture follows
 * blender/room.py; the hall, the doors and the kitchen follow blender/house.py.
 * The wrong doors count as wall: they open, but God never goes through.
 */
export const HOUSE_BOXES: readonly Box[] = [
  // God's room
  bb(-2.1, -2.5, -2.0, 2.5, 'room west wall', true),
  bb(-2.1, 2.4, 2.1, 2.5, 'room north wall', true),
  bb(-2.1, -2.5, 2.1, -2.4, 'room south wall', true),
  bb(2.0, -2.5, 2.1, -1.9, 'room east wall', true),
  bb(2.0, -1.05, 2.1, 2.5, 'room east wall', true),
  bb(-0.55, 1.66, 0.95, 2.4, 'desk'),
  bb(-2.0, -0.66, -0.58, 1.48, 'bed'),
  bb(-0.6, 0.94, -0.14, 1.4, 'nightstand'),
  bb(-0.7, -2.4, 0.5, -1.88, 'dresser'),
  bb(-1.2, -2.21, -0.72, -1.73, 'laundry'),
  bb(-1.98, -2.4, -1.18, -2.08, 'bookcase'),
  bb(1.27, 1.94, 1.63, 2.3, 'plant'),
  bb(-1.92, 1.94, -1.6, 2.26, 'snake plant'),
  bb(-1.81, -1.81, -1.39, -1.39, 'monstera'),
  bb(-1.98, 2.26, -1.62, 2.4, 'curtain'),
  bb(-0.88, 2.26, -0.52, 2.4, 'curtain'),
  bb(1.18, -2.05, 2.0, -1.87, 'open door'),
  bb(BH.CHAIR_AWAY[0] - 0.27, BH.CHAIR_AWAY[1] - 0.27, BH.CHAIR_AWAY[0] + 0.27, BH.CHAIR_AWAY[1] + 0.27, 'chair'),
  // the hall
  bb(BH.HALL_X0, BH.HALL_Y1, BH.HALL_X1, BH.HALL_Y1 + 0.1, 'hall north wall', true),
  bb(BH.HALL_X0, BH.HALL_Y0 - 0.1, BH.HALL_X1, BH.HALL_Y0, 'hall south wall', true),
  bb(7.05, BH.HALL_Y0, 8.15, BH.HALL_Y0 + 0.34, 'console table'),
  // the kitchen
  bb(9.6, -4.2, 9.7, BH.HALL_Y0, 'kitchen west wall', true),
  bb(9.6, BH.HALL_Y1, 9.7, 1.3, 'kitchen west wall', true),
  bb(9.6, BH.KITCHEN_Y1, 14.3, 1.3, 'kitchen north wall', true),
  bb(9.6, -4.2, 14.3, BH.KITCHEN_Y0, 'kitchen south wall', true),
  bb(BH.KITCHEN_X1, -4.2, 14.3, 1.3, 'kitchen east wall', true),
  bb(10.28, 0.55, 13.37, 1.2, 'counter'),
  bb(13.55, -2.92, 14.2, 0.37, 'sink counter'),
  bb(13.4, 0.45, 14.2, 1.2, 'fridge'),
  bb(10.48, -4.1, 12.62, -3.62, 'hutch'),
  TABLE,
  ...([[11.7, -0.68], [12.35, -0.68], [12.0, -2.27], [13.1, -1.475]] as const).map(([cx, cy]) =>
    bb(cx - 0.22, cy - 0.22, cx + 0.22, cy + 0.22, 'kitchen chair'),
  ),
];

/**
 * The tops of the open doorways (God's own door and the arch into the
 * kitchen). God walks under them; the follow camera, which rides above door
 * height, treats them as wall so it never ends up inside one.
 */
export const DOOR_HEADERS: readonly Box[] = [
  bb(2.0, -1.9, 2.1, -1.05, "God's door header", true),
  bb(BH.HALL_X1, BH.HALL_Y0, BH.KITCHEN_X0, BH.HALL_Y1, 'kitchen arch header', true),
];

/** Where the house is, for the path grid (three.js x and z). */
const GRID = { x0: -2.2, z0: -2.6, x1: 14.4, z1: 4.3, cell: 0.08 } as const;

function boxDist(x: number, z: number, b: Box): number {
  const dx = Math.max(b.x0 - x, 0, x - b.x1);
  const dz = Math.max(b.z0 - z, 0, z - b.z1);
  return Math.hypot(dx, dz);
}

/** Can God stand here (his circle touches no box)? */
export function clearAt(x: number, z: number, boxes: readonly Box[] = HOUSE_BOXES, r = GOD_R): boolean {
  if (x < GRID.x0 || x > GRID.x1 || z < GRID.z0 || z > GRID.z1) return false;
  for (const b of boxes) if (boxDist(x, z, b) < r) return false;
  return true;
}

/** Is the straight walk from a to b clear all the way? */
export function segmentClear(ax: number, az: number, bx: number, bz: number, boxes: readonly Box[] = HOUSE_BOXES): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.04));
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    if (!clearAt(lerp(ax, bx, k), lerp(az, bz, k), boxes)) return false;
  }
  return true;
}

interface Grid {
  w: number;
  h: number;
  free: Uint8Array;
}
let gridCache: Grid | null = null;

function grid(): Grid {
  if (gridCache) return gridCache;
  const w = Math.ceil((GRID.x1 - GRID.x0) / GRID.cell);
  const h = Math.ceil((GRID.z1 - GRID.z0) / GRID.cell);
  const free = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) free[j * w + i] = clearAt(GRID.x0 + (i + 0.5) * GRID.cell, GRID.z0 + (j + 0.5) * GRID.cell) ? 1 : 0;
  gridCache = { w, h, free };
  return gridCache;
}

const cellOf = (x: number, z: number): [number, number] => [
  Math.floor((x - GRID.x0) / GRID.cell),
  Math.floor((z - GRID.z0) / GRID.cell),
];
const centreOf = (i: number, j: number): [number, number] => [GRID.x0 + (i + 0.5) * GRID.cell, GRID.z0 + (j + 0.5) * GRID.cell];

/** The free cell nearest to (x, z), within `maxR` metres, or null. */
export function nearestFree(x: number, z: number, maxR = 2.5): [number, number] | null {
  const g = grid();
  const [ci, cj] = cellOf(x, z);
  const steps = Math.ceil(maxR / GRID.cell);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let dj = -steps; dj <= steps; dj++)
    for (let di = -steps; di <= steps; di++) {
      const i = ci + di;
      const j = cj + dj;
      if (i < 0 || j < 0 || i >= g.w || j >= g.h || !g.free[j * g.w + i]) continue;
      const [cx, cz] = centreOf(i, j);
      const d = Math.hypot(cx - x, cz - z);
      if (d < bestD && d <= maxR) {
        bestD = d;
        best = [cx, cz];
      }
    }
  return best;
}

/**
 * A walkable path from `from` to (near) `to`, as waypoints after the start, or
 * null if there is none. Breadth-first on an 8 cm grid, then pulled straight
 * wherever the straight line is clear.
 */
export function findPath(from: readonly [number, number], to: readonly [number, number]): [number, number][] | null {
  const g = grid();
  const goal = nearestFree(to[0], to[1]);
  if (!goal) return null;
  let start: [number, number] = [from[0], from[1]];
  if (!clearAt(start[0], start[1])) {
    const s = nearestFree(start[0], start[1], 0.6);
    if (!s) return null;
    start = s;
  }
  const [si, sj] = cellOf(start[0], start[1]);
  const [gi, gj] = cellOf(goal[0], goal[1]);
  const prev = new Int32Array(g.w * g.h).fill(-1);
  const idx = (i: number, j: number): number => j * g.w + i;
  const startIdx = idx(Math.min(g.w - 1, Math.max(0, si)), Math.min(g.h - 1, Math.max(0, sj)));
  const goalIdx = idx(gi, gj);
  const queue = new Int32Array(g.w * g.h);
  let qh = 0;
  let qt = 0;
  queue[qt++] = startIdx;
  prev[startIdx] = startIdx;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const;
  while (qh < qt) {
    const c = queue[qh++] ?? 0;
    if (c === goalIdx) break;
    const ci = c % g.w;
    const cj = Math.floor(c / g.w);
    for (const [di, dj] of dirs) {
      const ni = ci + di;
      const nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= g.w || nj >= g.h) continue;
      const n = idx(ni, nj);
      if (prev[n] !== -1 || !g.free[n]) continue;
      if (di !== 0 && dj !== 0 && (!g.free[idx(ci + di, cj)] || !g.free[idx(ci, cj + dj)])) continue;
      prev[n] = c;
      queue[qt++] = n;
    }
  }
  if (prev[goalIdx] === -1) return null;
  const cells: [number, number][] = [];
  for (let c = goalIdx; ; c = prev[c] ?? startIdx) {
    cells.push(centreOf(c % g.w, Math.floor(c / g.w)));
    if (c === startIdx) break;
  }
  cells.reverse();
  cells[cells.length - 1] = goal;
  // pull the string: from each point, jump to the farthest point in plain sight
  const out: [number, number][] = [];
  let at: [number, number] = start;
  let k = 0;
  while (k < cells.length - 1) {
    let far = k + 1;
    for (let m = cells.length - 1; m > k + 1; m--) {
      const c = cells[m];
      if (c && segmentClear(at[0], at[1], c[0], c[1])) {
        far = m;
        break;
      }
    }
    const c = cells[far];
    if (!c) break;
    out.push(c);
    at = c;
    k = far;
  }
  if (out.length === 0) out.push(goal);
  return out;
}

// ------------------------------------------------------------------ God on foot

export interface Walker {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Speed he is trying to walk at. */
  readonly speed: number;
  /** Speed he actually moved at last step (drives the legs). */
  readonly moved: number;
  /** Walk cycle, in strides. */
  readonly phase: number;
}

export function walkerAt(x: number, z: number, yaw: number, moving = false, phase = 0): Walker {
  return { x, z, yaw, speed: moving ? WALK_SPEED : 0, moved: moving ? WALK_SPEED : 0, phase };
}

/** The direction God faces at a yaw (three.js x, z): yaw 0 faces -z. */
export function facing(yaw: number): [number, number] {
  return [-Math.sin(yaw), -Math.cos(yaw)];
}

export function yawOf(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

/** a - b, wrapped to -pi..pi. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function lerpAngle(a: number, b: number, k: number): number {
  return a + angleDiff(b, a) * k;
}

/** Push a circle out of every box it overlaps. */
export function collide(x: number, z: number, boxes: readonly Box[] = HOUSE_BOXES, r = GOD_R): [number, number] {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const b of boxes) {
      const cx = Math.min(Math.max(x, b.x0), b.x1);
      const cz = Math.min(Math.max(z, b.z0), b.z1);
      const dx = x - cx;
      const dz = z - cz;
      const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-6) {
        x = cx + (dx / d) * r;
        z = cz + (dz / d) * r;
      } else {
        // centre inside the box: leave by the nearest side
        const out = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
        const m = Math.min(...out);
        if (m === out[0]) x = b.x0 - r;
        else if (m === out[1]) x = b.x1 + r;
        else if (m === out[2]) z = b.z0 - r;
        else z = b.z1 + r;
      }
      moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}

/**
 * One step of walking. `dir` is the world direction he is asked to walk in
 * (unit length), or null to stop. He turns toward it quickly, speeds up and
 * slows down over a few frames, slides along walls, and his stride follows
 * the distance he really covers.
 */
export function stepWalker(w: Walker, dir: readonly [number, number] | null, dt: number, boxes: readonly Box[] = HOUSE_BOXES): Walker {
  const target = dir ? WALK_SPEED : 0;
  const acc = target > w.speed ? 9 : 14;
  const speed = target > w.speed ? Math.min(target, w.speed + acc * dt) : Math.max(target, w.speed - acc * dt);
  let yaw = w.yaw;
  if (dir) {
    const want = yawOf(dir[0], dir[1]);
    const d = angleDiff(want, yaw);
    const maxTurn = 11 * dt;
    yaw += Math.max(-maxTurn, Math.min(maxTurn, d));
  }
  const [mx, mz] = dir ?? facing(yaw);
  const [nx, nz] = collide(w.x + mx * speed * dt, w.z + mz * speed * dt, boxes);
  const dist = Math.hypot(nx - w.x, nz - w.z);
  const moved = dt > 0 ? dist / dt : 0;
  return { x: nx, z: nz, yaw, speed, moved, phase: w.phase + dist / STRIDE };
}

// ------------------------------------------------------------------ poses

export const LEG_NODES = ['ThighL', 'ThighR', 'ShinL', 'ShinR'] as const;
export const BODY_NODES = [...POSE_NODES, ...LEG_NODES] as const;

const SEATED_LEGS: Pose = { ThighL: ZERO, ThighR: ZERO, ShinL: ZERO, ShinR: ZERO };
export const STANDING: Pose = {
  Torso: [0.02, 0, 0],
  Head: [0.03, 0, 0],
  ArmL: [0.02, 0, -0.07],
  ArmR: [0.02, 0, 0.07],
  ForearmL: [0.15, 0, 0],
  ForearmR: [0.15, 0, 0],
  ThighL: [-HP, 0, 0],
  ThighR: [-HP, 0, 0],
  ShinL: [HP, 0, 0],
  ShinR: [HP, 0, 0],
};
/** Hands up, leaning back: what you do when an angel opens all its eyes at you. */
const RECOIL: Pose = {
  ...STANDING,
  Torso: [-0.2, 0, 0],
  Head: [-0.12, 0, 0],
  ArmL: [1.2, 0, -0.5],
  ArmR: [1.2, 0, 0.5],
  ForearmL: [1.3, 0.6, 0],
  ForearmR: [1.3, -0.6, 0],
};
/** Reaching for a door knob with his right hand. */
const REACH: Pose = { ...STANDING, ArmR: [1.007, 0, 0.132], ForearmR: [0.547, -0.413, 0], Torso: [0.08, 0, 0] };
/** Fork to mouth. */
const BITE: Pose = { ...STANDING, Torso: [0.18, 0, 0], Head: [0.12, 0, 0], ArmR: [0.769, 0, 0.251], ForearmR: [1.97, -0.959, 0], ArmL: [0.182, 0, -0.122], ForearmL: [0.904, 0.718, 0] };
const FORK_DOWN: Pose = { ...STANDING, Torso: [0.25, 0, 0], Head: [0.25, 0, 0], ArmR: [0.694, 0, 0.134], ForearmR: [0.8, -0.156, 0], ArmL: [0.176, 0, -0.122], ForearmL: [0.907, 0.52, 0] };
/** Patting his belly. */
const PAT: Pose = { ...STANDING, Torso: [-0.08, 0, 0], Head: [-0.12, 0, 0.06], ArmR: [0.368, 0, 0.34], ForearmR: [1.811, -1.244, 0], ArmL: [0.1, 0, -0.1] };
/** Hands on the desk, about to push the chair back. */
const PUSH: Pose = { ...POSES.upright, ...SEATED_LEGS, ArmR: [0.888, 0, 0.17], ForearmR: [0.588, -0.357, 0], ArmL: [0.877, 0, -0.177], ForearmL: [0.622, 0.706, 0] };

export function blend(a: Pose, b: Pose, k: number): Pose {
  const out: Pose = {};
  for (const n of BODY_NODES) {
    const pa = a[n] ?? ZERO;
    const pb = b[n] ?? ZERO;
    out[n] = [lerp(pa[0], pb[0], k), lerp(pa[1], pb[1], k), lerp(pa[2], pb[2], k)];
  }
  return out;
}

function add(p: Pose, node: string, d: V3): void {
  const v = p[node] ?? ZERO;
  p[node] = [v[0] + d[0], v[1] + d[1], v[2] + d[2]];
}

/** The walk cycle at `phase` (strides), `amt` 0 (standing) to 1 (walking). Returns the pose and how far the hips dip. */
export function walkPose(phase: number, amt: number, base: Pose = STANDING): { pose: Pose; dip: number } {
  const a = 2 * Math.PI * phase;
  const s = Math.sin(a);
  const c = Math.cos(a);
  const p = blend(base, base, 0);
  const swing = 0.4 * amt;
  add(p, 'ThighL', [swing * s, 0, 0]);
  add(p, 'ThighR', [-swing * s, 0, 0]);
  // the knee bends while its leg swings forward
  add(p, 'ShinL', [-(0.08 + 0.75 * Math.max(0, c)) * amt, 0, 0]);
  add(p, 'ShinR', [-(0.08 + 0.75 * Math.max(0, -c)) * amt, 0, 0]);
  add(p, 'ArmL', [-0.38 * s * amt, 0, 0]);
  add(p, 'ArmR', [0.38 * s * amt, 0, 0]);
  add(p, 'ForearmL', [0.15 * amt * (1 + s), 0, 0]);
  add(p, 'ForearmR', [0.15 * amt * (1 - s), 0, 0]);
  add(p, 'Torso', [0.05 * amt, 0.07 * s * amt, 0]);
  add(p, 'Head', [-0.03 * amt, -0.06 * s * amt, 0]);
  return { pose: p, dip: 0.045 * amt * Math.abs(s) };
}

// ------------------------------------------------------------------ the follow camera

/**
 * Behind and above God, a little over his right shoulder, looking past him.
 * The arm shortens (and the camera rises) where a wall is in the way. On a
 * tall narrow screen the camera sits higher and further back.
 */
export function followCam(w: { x: number; z: number }, camYaw: number, aspect: number, boxes: readonly Box[] = HOUSE_BOXES): CamState {
  const portrait = aspect < 0.9;
  const D = portrait ? 2.75 : 2.35;
  const H = portrait ? 2.2 : 1.95;
  const side = portrait ? 0.12 : 0.34;
  // the tops of doorways count as wall, except one he is standing in
  const headers = DOOR_HEADERS.filter((b) => boxDist(w.x, w.z, b) > 0.17);
  const walls = [...boxes.filter((b) => b.wall), ...headers];
  /** How far out the arm reaches at this yaw (0..1) before a wall is 16 cm away, and where it ends. */
  const arm = (yaw: number): { L: number; x: number; z: number } => {
    const [fx, fz] = facing(yaw);
    const wantX = w.x - fx * D - fz * side;
    const wantZ = w.z - fz * D + fx * side;
    const steps = 40;
    let L = 1;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      if (!clearAt(lerp(w.x, wantX, k), lerp(w.z, wantZ, k), walls, 0.16)) {
        L = (i - 1) / steps;
        break;
      }
    }
    return { L, x: lerp(w.x, wantX, L), z: lerp(w.z, wantZ, L) };
  };
  // straight behind him if there is room; squeezed (in a doorway, against a wall) swing round a little
  let best = arm(camYaw);
  if (best.L < 0.3) {
    for (const d of [0.5, -0.5, 1.0, -1.0]) {
      const a = arm(camYaw + d);
      if (a.L > best.L + 0.1) best = a;
    }
  }
  const { L, x, z } = best;
  let y = Math.min(2.42, H + (1 - L) * D * 0.42);
  // while he stands in a doorway, keep under its top
  if (DOOR_HEADERS.some((b) => boxDist(x, z, b) < 0.06)) y = Math.min(y, 1.98);
  const [fx, fz] = facing(camYaw);
  const ahead = portrait ? 0.9 : 1.2;
  const look: V3 = [w.x + fx * ahead - fz * 0.06, portrait ? 0.95 : 1.05, w.z + fz * ahead + fx * 0.06];
  const pos: V3 = [x, y, z];
  const dist = Math.hypot(look[0] - x, look[1] - y, look[2] - z);
  const fit = portrait ? 0.78 : 0;
  let fov = 56;
  if (fit > 0 && dist > 0) fov = Math.min(100, Math.max(fov, (2 * Math.atan(fit / dist / aspect) * 180) / Math.PI));
  return { pos, look, fov, roll: 0 };
}

/** How the camera yaw follows God: lazily toward where he walks, never while he walks sideways. */
export function followYaw(camYaw: number, w: Walker, dt: number): number {
  if (w.moved < 0.2) return camYaw;
  const [fx, fz] = facing(camYaw);
  const [hx, hz] = facing(w.yaw);
  const dot = fx * hx + fz * hz;
  const weight = clamp01((dot + 0.2) / 1.0) * Math.min(1, w.moved / WALK_SPEED);
  return camYaw + angleDiff(w.yaw, camYaw) * Math.min(1, 1.6 * weight * dt);
}

// ------------------------------------------------------------------ light and air by place

function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbHex(c: readonly number[]): string {
  return `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}
function mixHex(a: string, b: string, k: number): string {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  return rgbHex(ca.map((v, i) => lerp(v, cb[i] ?? 0, k)));
}
function mixAmbient(a: Ambient, b: Ambient, k: number): Ambient {
  return { sky: mixHex(a.sky, b.sky, k), ground: mixHex(a.ground, b.ground, k), intensity: lerp(a.intensity, b.intensity, k) };
}

/** How much of God's room (1) or the kitchen (1) a camera at this x sees. */
export function placeAt(x: number): { room: number; kitchen: number } {
  return { room: 1 - smooth((x - 1.6) / 1.0), kitchen: smooth((x - 9.0) / 1.2) };
}

/** The ambient light for a camera at this x: night purple in God's room, warm in the hall, warmer in the kitchen. */
export function ambientAt(x: number): Ambient {
  const p = placeAt(x);
  const hall = mixAmbient(HEMI_HALL, HEMI_KITCHEN, p.kitchen);
  return mixAmbient(hall, HEMI, p.room);
}

// ------------------------------------------------------------------ frames

export interface HouseState {
  /** God has eaten: the plate is empty and the way back leads to his chair. */
  readonly fed: boolean;
  /** How far his own door stands open (radians). */
  readonly roomDoor: number;
}

export interface HouseFrame {
  name: string;
  t: number;
  cam: CamState;
  /** 1 = the live field fills the screen, untouched. */
  endMix: number;
  /** Screen shake, in internal pixels. */
  shake: number;
  box: { rise: number; line: Line | null };
  /** 0..1, the controls hint. */
  hint: number;
  lights: Record<string, number>;
  /** Where Mom's light is (she moves rooms). */
  momLight: V3 | null;
  /** The monitor's brightness: brighter in a dark room, the field's own levels when it fills the view. */
  monitorGain: number;
  ambient: Ambient;
  god: { x: number; z: number; yaw: number; lift: number; pose: Pose };
  chair: { x: number; z: number; yaw: number };
  doors: { room: number; mom: number; closet: number; bath: number };
  mom: { visible: boolean; pos: V3; yaw: number; scale: number; aim: number; look: V3 | null };
  /** 0..1: the duck turns its head to the door. */
  duck: number;
  /** Bites of dinner left (4 = untouched). */
  food: number;
}

export interface BeatCtx {
  /** Where God was when this sequence began. */
  readonly from: Walker;
  readonly st: HouseState;
}

export interface HouseBeat {
  readonly name: string;
  readonly dur: number;
  readonly line?: number;
  readonly cams: readonly CamKey[] | ((aspect: number, ctx: BeatCtx) => readonly CamKey[]);
  readonly sounds?: readonly { t: number; s: Sound }[];
  readonly build: (t: number, f: HouseFrame, ctx: BeatCtx) => void;
}

function baseFrame(name: string, t: number, st: HouseState): HouseFrame {
  return {
    name,
    t,
    cam: { pos: [0, 1.6, 0], look: [0, 1, -1], fov: 55, roll: 0 },
    endMix: 0,
    shake: 0,
    box: { rise: 0, line: null },
    hint: 0,
    lights: { monitor: 0.75, lamp: 1, lava: 1, stars: 1, mom: 0, hall: 0, gap: 0, ...HOUSE_LIGHTS_OFF, hallA: 1, hallB: 1, kitchen: 1, kitchenFill: 1 },
    momLight: null,
    monitorGain: 1.9,
    ambient: HEMI,
    god: { x: STAND_SPOT[0], z: STAND_SPOT[1], yaw: WALK_START_YAW, lift: STAND_LIFT, pose: { ...STANDING } },
    chair: { x: CHAIR_AWAY[0], z: CHAIR_AWAY[1], yaw: CHAIR_AWAY_YAW },
    doors: { room: st.roomDoor, mom: 0, closet: 0, bath: 0 },
    mom: { visible: false, pos: MOM_FULL, yaw: HP, scale: 1, aim: 0, look: null },
    duck: 0,
    food: st.fed ? 0 : 4,
  };
}

/** Camera-dependent finishing: the ambient and the room's own lights fade with distance from it. */
function finish(f: HouseFrame): void {
  f.ambient = ambientAt(f.cam.pos[0]);
  const p = placeAt(f.cam.pos[0]);
  f.lights.stars = (f.lights.stars ?? 1) * p.room;
}

function seated(f: HouseFrame, pose: Pose = POSES.mouse): void {
  f.god = { x: GOD_ROOT[0], z: GOD_ROOT[2], yaw: 0, lift: 0, pose: { ...SEATED_LEGS, ...pose } };
  f.chair = { x: GOD_ROOT[0], z: GOD_ROOT[2], yaw: 0 };
}

/** God walks (or turns) from where the sequence found him to a spot, over the first `dur` seconds. */
function arrive(f: HouseFrame, t: number, from: Walker, spot: readonly [number, number], yaw: number, dur = 0.55): void {
  const k = smooth(t / dur);
  const dist = Math.hypot(spot[0] - from.x, spot[1] - from.z);
  const moving = dist > 0.04 ? 1 - smooth((t - dur * 0.6) / (dur * 0.5)) : 0;
  const { pose, dip } = walkPose(from.phase + (dist * k) / STRIDE, moving);
  f.god = { x: lerp(from.x, spot[0], k), z: lerp(from.z, spot[1], k), yaw: lerpAngle(from.yaw, yaw, smooth(t / (dur * 0.8))), lift: STAND_LIFT - dip, pose };
}

/** Backing away from a door, `d` metres along `dir`, between t0 and t1; then turning to `endYaw`. */
function backAway(f: HouseFrame, t: number, spot: readonly [number, number], facingYaw: number, d: number, t0: number, t1: number, endYaw: number, tt0: number, tt1: number): void {
  const [fx, fz] = facing(facingYaw);
  const k = span(t, t0, t1, 'out');
  const moving = t > t0 && t < t1 ? 1 : 0;
  const { pose, dip } = walkPose(-(d * k) / STRIDE, moving * 0.8, f.god.pose);
  f.god = {
    x: spot[0] - fx * d * k,
    z: spot[1] - fz * d * k,
    yaw: lerpAngle(facingYaw, endYaw, span(t, tt0, tt1)),
    lift: STAND_LIFT - dip,
    pose,
  };
}

/** Where God ends up after backing away from a door, and which way he then faces. */
export function afterDoor(door: DoorDef, st: HouseState): Walker {
  const [fx, fz] = facing(door.yaw);
  const d = 0.62;
  // back toward the kitchen before dinner, toward his room after it
  return walkerAt(door.spot[0] - fx * d, door.spot[1] - fz * d, st.fed ? HP : -HP);
}

/** A key that puts the camera exactly where the follow camera would be. */
function followKey(t: number, w: { x: number; z: number; yaw: number }, aspect: number, ease: CamKey['ease'] = 'inOut'): CamKey {
  const c = followCam(w, w.yaw, aspect);
  return { t, pos: c.pos, look: c.look, fov: c.fov, ease };
}

const DOOR_SOUNDS = [
  { t: 0.42, s: 'click' as Sound },
  { t: 0.5, s: 'creak' as Sound },
];

function doorOpen(t: number, a: number, b: number): number {
  return backOut((t - a) / (b - a));
}

// The beats, grouped into sequences the game plays whole.
const M = DOORS.mom;
const C = DOORS.closet;
const B = DOORS.bath;
// Where God leans to once the bathroom door is open: back and to the left of
// the doorway's middle, so the camera over his right shoulder sees the duck.
const BATH_PEEK: readonly [number, number] = [B.spot[0] - 0.3, B.spot[1] + 0.12];
const BATH_CAM_IN = { pos: [7.8, 1.88, 2.15] as V3, look: [7.52, 1.1, -1.5] as V3, fov: 44, fit: 0.85 };
const BATH_CAM_HOLD = { pos: [7.79, 1.86, 2.05] as V3, look: [7.52, 1.12, -1.5] as V3, fov: 44, fit: 0.85 };
const MOM_HEAD = (f: HouseFrame): V3 => [f.god.x, 1.68 + f.god.lift - STAND_LIFT, f.god.z];

export const HOUSE_BEATS: readonly HouseBeat[] = [
  // ---------------------------------------------------------------- scene 5's end
  {
    // God's stomach rumbles. We are still inside the monitor.
    name: 'rumble',
    dur: 1.5,
    cams: [{ t: 0, cover: 1, fov: 30 }],
    sounds: [{ t: 0.1, s: 'rumble' }],
    build(t, f) {
      seated(f);
      f.endMix = 1;
      f.monitorGain = 1;
      f.shake = 2.2 * Math.sin(Math.PI * clamp01((t - 0.1) / 1.2)) * Math.abs(Math.sin(t * 31));
    },
  },
  {
    name: 'stomach',
    dur: 1.2,
    line: 0,
    cams: [{ t: 0, cover: 1, fov: 30 }],
    build(_t, f) {
      seated(f);
      f.endMix = 1;
      f.monitorGain = 1;
    },
  },
  {
    // The camera pulls back from the screen. We are in God's room again.
    name: 'pullback',
    dur: 3.4,
    cams: [
      { t: 0, cover: 1, fov: 30 },
      { t: 0.35, cover: 1, fov: 30 },
      { t: 3.0, pos: [-0.55, 1.55, -0.32], look: [0.22, 1.0, -1.85], fov: 52, fit: 0.55, ease: 'inOut', via: [-0.3, 1.3, -1.75] },
    ],
    sounds: [{ t: 0.35, s: 'whoosh' }],
    build(t, f) {
      seated(f, blendSeated(POSES.mouse, POSES.upright, span(t, 1.6, 2.6)));
      f.endMix = 1 - span(t, 0.25, 0.95, 'linear');
      f.monitorGain = 1 + 0.9 * span(t, 0.3, 2.2);
    },
  },
  {
    // He stands up: hands on the desk, the chair rolls back, he turns to the room.
    name: 'standup',
    dur: 3.3,
    cams: [
      { t: 0, pos: [1.25, 1.5, 0.2], look: [0.05, 1.05, -1.3], fov: 50, fit: 0.95 },
      { t: 3.3, pos: [1.1, 1.58, 0.42], look: [0.1, 1.08, -1.1], fov: 50, fit: 1.0, ease: 'linear' },
    ],
    sounds: [
      { t: 0.45, s: 'roll' },
      { t: 1.9, s: 'step' },
      { t: 2.3, s: 'step' },
    ],
    build(t, f) {
      const rise = span(t, 0.35, 1.35);
      const k = span(t, 0.45, 1.5, 'out');
      f.chair = {
        x: lerp(GOD_ROOT[0], CHAIR_AWAY[0], k),
        z: lerp(GOD_ROOT[2], CHAIR_AWAY[1], k),
        yaw: CHAIR_AWAY_YAW * k,
      };
      const lean = Math.sin(Math.PI * rise) * 0.4;
      let pose = blend({ ...PUSH }, STANDING, rise);
      pose = blend(blendSeated(POSES.upright, PUSH, span(t, 0, 0.35)), pose, span(t, 0.3, 0.5));
      add(pose, 'Torso', [lean, 0, 0]);
      add(pose, 'Head', [-lean * 0.5, 0, 0]);
      const turn = span(t, 1.55, 2.6);
      const stepping = Math.sin(Math.PI * turn);
      const w = walkPose(turn * 0.9, stepping * 0.7, pose);
      f.god = {
        x: STAND_SPOT[0],
        z: STAND_SPOT[1],
        yaw: lerpAngle(0, WALK_START_YAW, turn),
        lift: STAND_LIFT * rise - w.dip,
        pose: w.pose,
      };
    },
  },

  // ---------------------------------------------------------------- Mom's room
  {
    name: 'mom-open',
    dur: 2.7,
    cams: [
      { t: 0, pos: [4.42, 1.74, 2.22], look: [3.86, 1.3, -0.6], fov: 56, fit: 0.95 },
      { t: 2.7, pos: [4.3, 1.66, 2.05], look: [3.88, 1.42, -0.9], fov: 56, fit: 1.0, ease: 'linear' },
    ],
    sounds: [...DOOR_SOUNDS, { t: 0.7, s: 'choir' }, { t: 1.3, s: 'swell' }, { t: 1.95, s: 'gasp' }],
    build(t, f, { from }) {
      arrive(f, t, from, M.spot, M.yaw);
      f.god.pose = blend(f.god.pose, REACH, span(t, 0.25, 0.45) * (1 - span(t, 0.75, 1.0)));
      f.god.pose = blend(f.god.pose, RECOIL, span(t, 1.85, 2.2, 'out'));
      f.doors.mom = M.open * doorOpen(t, 0.45, 1.4);
      momFull(f, span(t, 1.2, 2.5), span(t, 1.7, 2.5));
      f.lights.mom = clamp01((t - 0.5) / 0.6) * (1 + 1.5 * span(t, 1.2, 2.5));
    },
  },
  {
    name: 'mom-afraid',
    dur: 1.8,
    line: 1,
    cams: [
      { t: 0, pos: [4.42, 1.2, 2.0], look: [3.84, 1.72, -1.25], fov: 62, fit: 1.1 },
      { t: 1.8, pos: [4.36, 1.24, 1.82], look: [3.84, 1.72, -1.25], fov: 60, fit: 1.1, ease: 'linear' },
    ],
    build(t, f) {
      f.god = { x: M.spot[0], z: M.spot[1], yaw: M.yaw, lift: STAND_LIFT, pose: { ...RECOIL } };
      add(f.god.pose, 'ArmL', [0.04 * Math.sin(t * 40), 0, 0]);
      add(f.god.pose, 'ArmR', [0.04 * Math.sin(t * 43), 0, 0]);
      f.doors.mom = M.open;
      momFull(f, 1, 1);
      f.lights.mom = 2.5;
      f.shake = 1.2 * (1 - span(t, 0, 1.0, 'linear'));
    },
  },
  {
    name: 'mom-sorry',
    dur: 1.7,
    line: 2,
    cams: [
      { t: 0, pos: [3.72, 1.5, 0.3], look: [3.9, 1.6, 1.4], fov: 48, fit: 0.55 },
      { t: 1.7, pos: [3.74, 1.52, 0.42], look: [3.9, 1.62, 1.7], fov: 48, fit: 0.55, ease: 'linear' },
    ],
    build(t, f) {
      f.god = { x: M.spot[0], z: M.spot[1], yaw: M.yaw, lift: STAND_LIFT, pose: { ...RECOIL } };
      backAway(f, t, M.spot, M.yaw, 0.5, 0.1, 1.5, M.yaw, 9, 9);
      f.doors.mom = M.open;
      momFull(f, 1, 1);
      f.lights.mom = 2.5;
    },
  },
  {
    name: 'mom-shut',
    dur: 1.6,
    cams: (aspect, { st }) => [
      { t: 0, pos: [2.55, 1.85, 1.95], look: [4.1, 1.15, 1.25], fov: 58, fit: 0.9 },
      { t: 0.6, pos: [2.55, 1.85, 1.95], look: [4.1, 1.15, 1.25], fov: 58, fit: 0.9 },
      followKey(1.6, afterDoor(M, st), aspect),
    ],
    sounds: [{ t: 0.12, s: 'slam' }],
    build(t, f, { st }) {
      const end = afterDoor(M, st);
      f.god = { x: M.spot[0], z: M.spot[1] + 0.5, yaw: M.yaw, lift: STAND_LIFT, pose: blend(RECOIL, STANDING, span(t, 0.3, 0.9)) };
      backAway(f, t, [M.spot[0], M.spot[1] + 0.5], M.yaw, end.z - M.spot[1] - 0.5, 0.25, 0.7, end.yaw, 0.7, 1.4);
      add(f.god.pose, 'Head', [0, 0.25 * Math.sin(t * 14) * span(t, 0.4, 0.6) * (1 - span(t, 0.9, 1.1)), 0]);
      f.doors.mom = M.open * (1 - span(t, 0, 0.14, 'in'));
      momFull(f, 1, 1);
      f.mom.visible = t < 0.2;
      f.lights.mom = 2.5 * (1 - span(t, 0.05, 0.2));
    },
  },

  // ---------------------------------------------------------------- the linen closet
  {
    name: 'closet-open',
    dur: 2.6,
    cams: [
      { t: 0, pos: [6.05, 1.82, 0.78], look: [5.7, 0.95, 4.6], fov: 56, fit: 0.9 },
      { t: 2.6, pos: [6.0, 1.76, 1.0], look: [5.72, 0.95, 4.8], fov: 56, fit: 0.9, ease: 'linear' },
    ],
    sounds: [...DOOR_SOUNDS, { t: 0.9, s: 'hum' }],
    build(t, f, { from }) {
      arrive(f, t, from, C.spot, C.yaw);
      f.god.pose = blend(f.god.pose, REACH, span(t, 0.25, 0.45) * (1 - span(t, 0.75, 1.0)));
      add(f.god.pose, 'Head', [-0.12 * span(t, 1.3, 1.9), 0, 0]);
      f.doors.closet = C.open * doorOpen(t, 0.45, 1.35);
      f.lights.void = clamp01((t - 0.55) / 0.5);
    },
  },
  {
    name: 'closet-towels',
    dur: 2.2,
    line: 3,
    // over his shoulder into the void; on a tall screen, from right behind him
    cams: (aspect) =>
      aspect < 0.9
        ? [
            { t: 0, pos: [5.62, 1.98, 0.68], look: [5.72, 0.75, 4.8], fov: 56, fit: 0.8 },
            { t: 2.2, pos: [5.62, 1.95, 0.78], look: [5.72, 0.78, 4.8], fov: 55, fit: 0.8, ease: 'linear' },
          ]
        : [
            { t: 0, pos: [6.18, 1.9, 0.82], look: [5.62, 0.85, 4.8], fov: 54, fit: 0.9 },
            { t: 2.2, pos: [6.14, 1.88, 0.92], look: [5.64, 0.88, 4.8], fov: 53, fit: 0.9, ease: 'linear' },
          ],
    build(t, f) {
      f.god = { x: C.spot[0], z: C.spot[1], yaw: C.yaw, lift: STAND_LIFT, pose: { ...STANDING } };
      add(f.god.pose, 'Head', [-0.12, 0.1 * Math.sin(t * 0.9), 0.08]);
      add(f.god.pose, 'ArmR', [0.2, 0, 0.1]);
      add(f.god.pose, 'ForearmR', [1.3, -0.7, 0]); // scratching his head
      f.doors.closet = C.open;
      f.lights.void = 1;
    },
  },
  {
    name: 'closet-shut',
    dur: 1.6,
    cams: (aspect, { st }) => [
      { t: 0, pos: [6.0, 1.76, 1.0], look: [5.72, 0.95, 4.8], fov: 56, fit: 0.9 },
      { t: 0.5, pos: [6.0, 1.76, 1.0], look: [5.72, 0.95, 4.8], fov: 56, fit: 0.9 },
      followKey(1.6, afterDoor(C, st), aspect),
    ],
    sounds: [{ t: 0.55, s: 'close' }],
    build(t, f, { st }) {
      const end = afterDoor(C, st);
      f.god = { x: C.spot[0], z: C.spot[1], yaw: C.yaw, lift: STAND_LIFT, pose: blend(REACH, STANDING, span(t, 0.5, 0.8)) };
      backAway(f, t, C.spot, C.yaw, Math.abs(end.z - C.spot[1]), 0.6, 1.1, end.yaw, 1.0, 1.55);
      f.doors.closet = C.open * (1 - span(t, 0.1, 0.55, 'in'));
      f.lights.void = 1 - span(t, 0.3, 0.55);
    },
  },

  // ---------------------------------------------------------------- the bathroom
  {
    name: 'bath-open',
    dur: 2.4,
    // High and over his right shoulder, square on the doorway; once the door
    // is open he leans back and to the left, so the duck has the frame.
    cams: [
      { t: 0, pos: [7.88, 1.78, 2.2], look: [7.62, 1.25, -1.0], fov: 52, fit: 0.95 },
      { t: 2.4, ...BATH_CAM_IN, ease: 'inOut' },
    ],
    sounds: [...DOOR_SOUNDS, { t: 1.55, s: 'squeak' }],
    build(t, f, { from }) {
      arrive(f, t, from, B.spot, B.yaw);
      f.god.pose = blend(f.god.pose, REACH, span(t, 0.25, 0.45) * (1 - span(t, 0.75, 1.0)));
      const aside = span(t, 1.45, 2.0, 'out');
      f.god.x = lerp(f.god.x, BATH_PEEK[0], aside);
      f.god.z = lerp(f.god.z, BATH_PEEK[1], aside);
      f.god.pose = blend(f.god.pose, blend(STANDING, RECOIL, 0.25), aside);
      f.doors.bath = B.open * doorOpen(t, 0.45, 1.35);
      f.lights.bath = clamp01((t - 0.5) / 0.4);
      f.duck = span(t, 1.3, 1.7, 'out');
    },
  },
  {
    name: 'bath-occupied',
    dur: 1.7,
    line: 4,
    cams: [
      { t: 0, ...BATH_CAM_IN },
      { t: 1.7, ...BATH_CAM_HOLD, ease: 'linear' },
    ],
    build(t, f) {
      f.god = { x: BATH_PEEK[0], z: BATH_PEEK[1], yaw: B.yaw, lift: STAND_LIFT, pose: blend(STANDING, RECOIL, 0.25) };
      add(f.god.pose, 'Head', [0, 0, 0.1 * Math.sin(t * 2)]);
      f.doors.bath = B.open;
      f.lights.bath = 1;
      f.duck = 1;
    },
  },
  {
    name: 'bath-shut',
    dur: 1.6,
    cams: (aspect, { st }) => [
      { t: 0, ...BATH_CAM_HOLD },
      { t: 0.5, ...BATH_CAM_HOLD },
      followKey(1.6, afterDoor(B, st), aspect),
    ],
    sounds: [{ t: 0.5, s: 'close' }],
    build(t, f, { st }) {
      const end = afterDoor(B, st);
      f.god = { x: B.spot[0], z: B.spot[1], yaw: B.yaw, lift: STAND_LIFT, pose: blend(blend(STANDING, RECOIL, 0.25), REACH, span(t, 0, 0.2) * (1 - span(t, 0.5, 0.8))) };
      backAway(f, t, B.spot, B.yaw, end.z - B.spot[1], 0.55, 1.05, end.yaw, 0.95, 1.5);
      // from where he leaned, back into line as he backs off
      const lean = 1 - span(t, 0.55, 1.05, 'out');
      f.god.x += (BATH_PEEK[0] - B.spot[0]) * lean;
      f.god.z += (BATH_PEEK[1] - B.spot[1]) * lean;
      f.doors.bath = B.open * (1 - span(t, 0.1, 0.5, 'in'));
      f.lights.bath = 1 - span(t, 0.3, 0.5);
      f.duck = 1;
    },
  },

  // ---------------------------------------------------------------- dinner
  {
    name: 'eat',
    dur: 3.8,
    // across the table, so we see him eat
    cams: [
      { t: 0, pos: [12.75, 1.52, 0.92], look: [11.1, 1.16, 1.5], fov: 48, fit: 0.65 },
      { t: 3.8, pos: [12.58, 1.48, 0.98], look: [11.08, 1.18, 1.5], fov: 46, fit: 0.65, ease: 'linear' },
    ],
    sounds: [
      { t: 1.05, s: 'nom' },
      { t: 1.65, s: 'nom' },
      { t: 2.25, s: 'nom' },
      { t: 2.85, s: 'nom' },
    ],
    build(t, f, { from }) {
      arrive(f, t, from, EAT_SPOT, EAT_YAW);
      // four bites: fork down to the plate, up to the mouth
      let pose = f.god.pose;
      if (t > 0.5) {
        const u = Math.max(0, t - 0.6) / 0.6;
        const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * Math.min(4, u));
        const eating = span(t, 0.5, 0.7) * (1 - span(t, 3.1, 3.4));
        pose = blend(pose, blend(FORK_DOWN, BITE, k), eating);
      }
      f.god.pose = pose;
      f.food = 4 - [1.05, 1.65, 2.25, 2.85].filter((b) => t >= b).length;
    },
  },
  {
    name: 'eat-line',
    dur: 1.8,
    line: 5,
    cams: [
      { t: 0, pos: [11.72, 1.55, 0.82], look: [10.95, 1.5, 1.475], fov: 46, fit: 0.5 },
      { t: 1.8, pos: [11.66, 1.55, 0.88], look: [10.95, 1.5, 1.475], fov: 45, fit: 0.5, ease: 'linear' },
    ],
    build(t, f) {
      f.god = { x: EAT_SPOT[0], z: EAT_SPOT[1], yaw: EAT_YAW, lift: STAND_LIFT, pose: blend(STANDING, PAT, span(t, 0, 0.4)) };
      add(f.god.pose, 'ForearmR', [0.12 * Math.sin(t * 9) * span(t, 0.4, 0.6), 0, 0]);
      f.food = 0;
    },
  },
  {
    name: 'eat-mom',
    dur: 2.2,
    line: 6,
    cams: (aspect) => [
      { t: 0, pos: [13.35, 2.1, 3.3], look: [11.0, 0.95, 1.35], fov: 58, fit: 1.0 },
      { t: 1.2, pos: [13.2, 2.05, 3.15], look: [11.0, 0.95, 1.35], fov: 58, fit: 1.0, ease: 'linear' },
      followKey(2.2, walkerAt(EAT_SPOT[0], EAT_SPOT[1], HP), aspect),
    ],
    build(t, f) {
      f.god = { x: EAT_SPOT[0], z: EAT_SPOT[1], yaw: lerpAngle(EAT_YAW, HP, span(t, 1.2, 2.0)), lift: STAND_LIFT, pose: blend(PAT, STANDING, span(t, 0, 0.4)) };
      // he looks up and around for where her voice came from
      add(f.god.pose, 'Head', [-0.25 * span(t, 0.2, 0.6) * (1 - span(t, 1.1, 1.4)), 0.5 * Math.sin(t * 2.2) * (1 - span(t, 1.0, 1.4)), 0]);
      f.food = 0;
    },
  },

  // ---------------------------------------------------------------- scene 7: back to the computer
  {
    name: 'sit',
    dur: 3.9,
    cams: [
      { t: 0, pos: [1.35, 1.75, 0.65], look: [-0.15, 0.85, -0.85], fov: 54, fit: 0.95 },
      { t: 1.9, pos: [1.2, 1.72, 0.45], look: [-0.05, 0.9, -0.95], fov: 54, fit: 0.95, ease: 'linear' },
      { t: 3.9, pos: [-0.55, 1.55, -0.32], look: [0.22, 1.0, -1.85], fov: 52, fit: 0.55, ease: 'inOut' },
    ],
    sounds: [
      { t: 1.2, s: 'roll' },
      { t: 2.0, s: 'roll' },
    ],
    build(t, f, { from }) {
      // to the chair, turn to sit with his back to it
      arrive(f, t, from, CHAIR_AWAY, CHAIR_AWAY_YAW, 0.7);
      const sit = span(t, 0.65, 1.5);
      const lean = Math.sin(Math.PI * sit) * 0.35;
      const pose = blend(f.god.pose, blendSeated(POSES.upright, POSES.upright, 0), sit);
      add(pose, 'Torso', [lean, 0, 0]);
      // the chair rolls back to the desk with him on it, turning to face it
      const roll = span(t, 1.7, 3.3);
      const x = lerp(CHAIR_AWAY[0], GOD_ROOT[0], roll);
      const z = lerp(CHAIR_AWAY[1], GOD_ROOT[2], roll);
      const yaw = CHAIR_AWAY_YAW * (1 - roll);
      f.chair = { x, z, yaw };
      const hands = span(t, 2.6, 3.6);
      f.god = {
        x: t < 1.6 ? f.god.x : x,
        z: t < 1.6 ? f.god.z : z,
        yaw: t < 1.6 ? f.god.yaw : yaw,
        lift: lerp(f.god.lift, 0, sit),
        pose: blend(pose, blendSeated(POSES.upright, POSES.mouse, 1), hands),
      };
      if (t >= 1.6) {
        f.god.x = x;
        f.god.z = z;
      }
    },
  },
  {
    // We sit back down: the universe is not empty any more.
    name: 'settle',
    dur: 2.0,
    cams: [
      { t: 0, pos: [-0.55, 1.55, -0.32], look: [0.22, 1.0, -1.85], fov: 52, fit: 0.55 },
      { t: 2.0, pos: [-0.47, 1.52, -0.46], look: [0.22, 1.02, -1.85], fov: 50, fit: 0.5, ease: 'linear' },
    ],
    build(t, f) {
      seated(f, POSES.mouse);
      add(f.god.pose, 'Head', [0.1 * span(t, 0.3, 1.2), 0, 0]);
      add(f.god.pose, 'Torso', [0.08 * span(t, 0.3, 1.2), 0, 0]);
    },
  },
  {
    // The monitor grows until it fills the screen.
    name: 'return',
    dur: 4.4,
    cams: [
      { t: 0, pos: [-0.47, 1.52, -0.46], look: [0.22, 1.02, -1.85], fov: 50, fit: 0.5 },
      { t: 0.4, pos: [-0.47, 1.52, -0.46], look: [0.22, 1.02, -1.85], fov: 50, fit: 0.5 },
      { t: 3.5, cover: 1, fov: 30, roll: 0, ease: 'in', via: [-0.3, 1.3, -1.75] },
    ],
    sounds: [{ t: 0.4, s: 'swell' }],
    build(t, f) {
      seated(f, POSES.mouse);
      add(f.god.pose, 'Head', [0.1, 0, 0]);
      f.endMix = span(t, 3.5, 4.3, 'linear');
      f.monitorGain = 1 + 0.9 * (1 - span(t, 0.4, 3.5));
      f.lights.monitor = 0.75 * (1 + 0.6 * span(t, 1.5, 3.5));
    },
  },
];

/** The sequences the game plays whole, by name. */
export const SEQUENCES = {
  wake: ['rumble', 'stomach', 'pullback', 'standup'],
  mom: ['mom-open', 'mom-afraid', 'mom-sorry', 'mom-shut'],
  closet: ['closet-open', 'closet-towels', 'closet-shut'],
  bath: ['bath-open', 'bath-occupied', 'bath-shut'],
  eat: ['eat', 'eat-line', 'eat-mom'],
  sit: ['sit', 'settle', 'return'],
} as const satisfies Record<string, readonly string[]>;

export type SequenceName = keyof typeof SEQUENCES;

export function houseBeat(name: string): HouseBeat | undefined {
  return HOUSE_BEATS.find((b) => b.name === name);
}

/** Seated poses keep the legs at rest. */
function blendSeated(a: Pose, b: Pose, k: number): Pose {
  return blend({ ...a, ...SEATED_LEGS }, { ...b, ...SEATED_LEGS }, k);
}

/** Mom in her room in her full form: `grow` 0..1 from her usual size to huge, `stare` 0..1 every eye turned to God. */
function momFull(f: HouseFrame, grow: number, stare: number): void {
  f.mom = { visible: true, pos: MOM_FULL, yaw: HP, scale: 1 + 1.5 * grow, aim: stare, look: MOM_HEAD(f) };
  f.momLight = [MOM_FULL[0], MOM_FULL[1], MOM_FULL[2] + 0.6];
}

function boxFor(seq: readonly string[], k: number, t: number): { rise: number; line: Line | null } {
  const beat = houseBeat(seq[k] ?? '');
  const prev = k > 0 ? houseBeat(seq[k - 1] ?? '') : undefined;
  const line = (i: number | undefined): Line | null => (i === undefined ? null : (HOUSE_LINES[i] ?? null));
  if (beat?.line !== undefined) return { rise: prev?.line !== undefined ? 1 : smooth(t / 0.3), line: line(beat.line) };
  if (prev?.line !== undefined) return { rise: 1 - smooth(t / 0.25), line: line(prev.line) };
  return { rise: 0, line: null };
}

/** The frame at time t into beat k of a sequence. */
export function sequenceFrame(seq: SequenceName, k: number, t: number, aspect: number, ctx: BeatCtx): HouseFrame {
  const names = SEQUENCES[seq];
  const beat = houseBeat(names[k] ?? '');
  const f = baseFrame(beat?.name ?? '', t, ctx.st);
  if (!beat) return f;
  beat.build(t, f, ctx);
  const keys = typeof beat.cams === 'function' ? beat.cams(aspect, ctx) : beat.cams;
  f.cam = cameraAt(keys, t, aspect, t + k * 1.7);
  f.box = boxFor(names, k, t);
  finish(f);
  return f;
}

/** The frame while the player walks God about. */
export function walkFrame(w: Walker, camYaw: number, aspect: number, st: HouseState, hint = 0): HouseFrame {
  const f = baseFrame('walk', 0, st);
  const amt = clamp01(w.moved / WALK_SPEED);
  const { pose, dip } = walkPose(w.phase, amt);
  f.god = { x: w.x, z: w.z, yaw: w.yaw, lift: STAND_LIFT - dip, pose };
  f.cam = followCam(w, camYaw, aspect);
  f.hint = hint;
  finish(f);
  return f;
}

/** Where the walk begins, and the sequence context a shot uses (God already on his spot). */
export function startCtx(seq: SequenceName, st: HouseState): BeatCtx {
  switch (seq) {
    case 'mom':
      return { from: walkerAt(M.spot[0], M.spot[1], M.yaw), st };
    case 'closet':
      return { from: walkerAt(C.spot[0], C.spot[1], C.yaw), st };
    case 'bath':
      return { from: walkerAt(B.spot[0], B.spot[1], B.yaw), st };
    case 'eat':
      return { from: walkerAt(EAT_SPOT[0], EAT_SPOT[1], EAT_YAW), st };
    case 'sit':
      return { from: walkerAt(CHAIR_AWAY[0], CHAIR_AWAY[1], CHAIR_AWAY_YAW), st };
    default:
      return { from: walkerAt(STAND_SPOT[0], STAND_SPOT[1], 0), st };
  }
}

// ------------------------------------------------------------------ triggers

/** Which wrong door God is pressing against, if any. */
export function doorContact(w: { x: number; z: number }): DoorId | null {
  for (const d of Object.values(DOORS)) {
    const dx = Math.abs(w.x - d.at[0]);
    const dz = Math.abs(w.z - d.at[1]);
    if (dx < d.width / 2 + 0.05 && dz < GOD_R + 0.2) return d.id;
  }
  return null;
}

/** The wrong door God is near and facing, for E. */
export function doorInReach(w: { x: number; z: number; yaw: number }): DoorId | null {
  const [fx, fz] = facing(w.yaw);
  for (const d of Object.values(DOORS)) {
    const dx = d.at[0] - w.x;
    const dz = d.at[1] - w.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.15 && (dx * fx + dz * fz) / dist > 0.35) return d.id;
  }
  return null;
}

/** Is God at the table, at the end where his plate is (and so about to eat)? */
export function atTable(w: { x: number; z: number }): boolean {
  return boxDist(w.x, w.z, TABLE) < GOD_R + 0.12 && Math.hypot(w.x - PLATE[0], w.z - PLATE[1]) < 1.25;
}

/** Is God at his chair (and so about to sit)? */
export function atChair(w: { x: number; z: number }): boolean {
  return Math.hypot(w.x - CHAIR_AWAY[0], w.z - CHAIR_AWAY[1]) < 0.27 * Math.SQRT2 + GOD_R + 0.12;
}

/** God's own door swings open as he comes near it. */
export function roomDoorWanted(w: { x: number; z: number }): boolean {
  return Math.hypot(w.x - ROOM_DOOR_AT[0], w.z - ROOM_DOOR_AT[1]) < 1.7;
}
export { DOOR_OPEN };

// ------------------------------------------------------------------ node states

/** The transforms of the models' named nodes in a house frame. `ambient` drives the idle motions. */
export function houseNodeStates(f: HouseFrame, ambient: number): Record<string, NodeState> {
  const g = f.god;
  const out: Record<string, NodeState> = {
    God: { pos: [g.x, 0, g.z], rot: [0, g.yaw, 0] },
    Body: { dy: g.lift },
    Chair: { pos: [f.chair.x, 0, f.chair.z], rot: [0, f.chair.yaw, 0] },
    Door: { rot: [0, f.doors.room, 0] },
    Lock: { rot: [Math.PI / 2, 0, 0] },
    DoorMom: { rot: [0, f.doors.mom, 0] },
    DoorCloset: { rot: [0, f.doors.closet, 0] },
    DoorBath: { rot: [0, f.doors.bath, 0] },
    Rays: { rot: [ambient * 0.12, 0, 0] },
    Orrery: { rot: [0, ambient * 0.25, 0] },
    Accretion: { rot: [0, ambient * 1.6, 0] },
    PotSwirl: { rot: [0, ambient * 1.3, 0] },
    ClockHand: { rot: [0, 0, -ambient * 4.1] },
    VoidCube: { rot: [0, ambient * 0.45, 0], dy: 0.08 * Math.sin(ambient * 0.9) },
    Duck: { dy: 0.015 * Math.sin(ambient * 1.7) },
    DuckHead: { rot: [0, -HP * f.duck, 0.18 * f.duck] },
    Food: { visible: f.food >= 1, scale: f.food >= 2 ? 1 : 0.6 },
    Meatball2: { visible: f.food >= 4 },
    Meatball1: { visible: f.food >= 3 },
    Meatball0: { visible: f.food >= 2 },
  };
  for (const n of BODY_NODES) out[n] = { rot: g.pose[n] ?? ZERO };
  for (let k = 0; k < 3; k++) {
    out[`Towel${k}`] = { rot: [0.3 * Math.sin(ambient * 0.4 + k), ambient * (0.15 + 0.1 * k), 0.2 * Math.sin(ambient * 0.3 + k * 2)], dy: 0.1 * Math.sin(ambient * 0.7 + k * 1.9) };
    out[`LavaBlob${k}`] = { dy: 0.05 * Math.sin(ambient * (0.5 + k * 0.23) + k * 2) };
  }
  // Mom: only in her room, in her full form
  const m = f.mom;
  const momPos: V3 = [m.pos[0], m.pos[1] + 0.035 * Math.sin(ambient * 1.3) * m.scale, m.pos[2]];
  out.Mom = { pos: momPos, visible: m.visible, scale: m.scale, rot: [0, m.yaw, 0] };
  // God's head in Mom's own frame (she is turned by her yaw)
  let aim: V3 = [0, 1, 0];
  if (m.look) {
    const dx = m.look[0] - momPos[0];
    const dy = m.look[1] - momPos[1];
    const dz = m.look[2] - momPos[2];
    const c = Math.cos(-m.yaw);
    const s = Math.sin(-m.yaw);
    const lx = dx * c + dz * s;
    const lz = -dx * s + dz * c;
    const n = Math.hypot(lx, dy, lz) || 1;
    aim = [lx / n, dy / n, lz / n];
    out.Core = { rot: [0, Math.atan2(lz, -lx), -Math.atan2(dy, Math.hypot(lx, lz))] };
  } else out.Core = { rot: ZERO };
  const speeds = [0.35, -0.5, 0.7];
  ['RingA', 'RingB', 'RingC'].forEach((n, k) => {
    out[n] = { rot: [0, ambient * (speeds[k] ?? 0.4), 0], aim, aimMix: m.aim, spin: ambient * 0.2 * (k + 1) * (k % 2 ? -1 : 1) };
  });
  return out;
}

// ------------------------------------------------------------------ named shots

export type HouseShot =
  | { readonly seq: SequenceName; readonly beat: string; readonly t: number; readonly fed?: boolean }
  | { readonly walk: Walker; readonly camYaw: number; readonly fed: boolean };

const OPEN_STATE = (fed: boolean): HouseState => ({ fed, roomDoor: DOOR_OPEN });

/** Frozen moments of scenes 5 to 7 for screenshots: room.html?shot=<name>. Dialogue on screen is shown complete. */
export const HOUSE_SHOTS: Record<string, HouseShot> = {
  stomach: { seq: 'wake', beat: 'stomach', t: 1.1 },
  standup: { seq: 'wake', beat: 'standup', t: 1.1 },
  hall: { walk: walkerAt(4.75, HALL_Z + 0.1, -HP - 0.06, true, 0.3), camYaw: -HP, fed: false },
  'wrong-door': { seq: 'mom', beat: 'mom-afraid', t: 1.3 },
  void: { seq: 'closet', beat: 'closet-towels', t: 1.6 },
  bath: { seq: 'bath', beat: 'bath-occupied', t: 1.2 },
  kitchen: { walk: walkerAt(10.05, HALL_Z + 0.08, -HP - 0.06, true, 0.8), camYaw: -HP + 0.08, fed: false },
  eat: { seq: 'eat', beat: 'eat', t: 1.95 },
  home: { walk: walkerAt(2.7, HALL_Z - 0.1, HP + 0.12, true, 0.55), camYaw: HP + 0.1, fed: true },
  sit: { seq: 'sit', beat: 'sit', t: 3.9, fed: true },
  return: { seq: 'sit', beat: 'return', t: 2.6, fed: true },
};

/** The frame of a named shot. */
export function houseShotFrame(shot: HouseShot, aspect: number): HouseFrame {
  if ('walk' in shot) return walkFrame(shot.walk, shot.camYaw, aspect, OPEN_STATE(shot.fed));
  const k = (SEQUENCES[shot.seq] as readonly string[]).indexOf(shot.beat);
  const st = OPEN_STATE(shot.fed ?? (shot.seq === 'sit'));
  return sequenceFrame(shot.seq, Math.max(0, k), shot.t, aspect, startCtx(shot.seq, st));
}
