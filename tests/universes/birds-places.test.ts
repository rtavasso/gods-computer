// The bird game's habitats (step 6: the meadow, the pond, the woods), as
// built by blender/birds/build_places.py: every file is there, under its
// budget, plain glTF the scene can load (WebP textures, quantized meshes,
// nothing else required), carries a perch for every approach stage where a
// bird at that stage should be, and the two slots a deal's can and bag stand
// on; src/birds/place-perches.ts matches the files.

import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLACE_PERCHES, PLACE_SPOTS, type HabitatId } from '../../src/birds/place-perches.ts';

const MODELS = resolve(import.meta.dirname, '../../public/birds/models');

type Vec3 = [number, number, number];
type Quat = [number, number, number, number];

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: Vec3;
  rotation?: Quat;
  scale?: Vec3;
  matrix?: number[];
}

interface Gltf {
  asset: { version: string };
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: GltfNode[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[] }[];
  accessors: { count: number }[];
  images?: { mimeType?: string }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

/** The JSON chunk of a .glb. */
function readGlb(file: string): Gltf {
  const buf = readFileSync(resolve(MODELS, file));
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  return JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf;
}

function triangles(g: Gltf): number {
  let n = 0;
  for (const m of g.meshes) {
    for (const p of m.primitives) {
      expect(p.mode ?? 4).toBe(4);
      const acc = g.accessors[p.indices ?? p.attributes.POSITION ?? -1];
      expect(acc).toBeDefined();
      n += (acc?.count ?? 0) / 3;
    }
  }
  return n;
}

// ---- just enough transform maths to find where an empty is and which way it points

type Mat = number[]; // column-major 4x4

const at = (a: readonly number[], i: number): number => a[i] ?? 0;

function compose(t: Vec3 = [0, 0, 0], q: Quat = [0, 0, 0, 1], s: Vec3 = [1, 1, 1]): Mat {
  const [x, y, z, w] = q;
  const [sx, sy, sz] = s;
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}

function mul(a: Mat, b: Mat): Mat {
  const o: number[] = [];
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += at(a, k * 4 + r) * at(b, c * 4 + k);
      o.push(v);
    }
  }
  return o;
}

interface Placed { name: string; pos: Vec3; up: Vec3; face: Vec3; hasMesh: boolean }

function unit(v: Vec3): Vec3 {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const dist = (a: readonly number[], b: readonly number[]): number =>
  Math.hypot(at(a, 0) - at(b, 0), at(a, 1) - at(b, 1), at(a, 2) - at(b, 2));

/** Every named node with its world position, local +Y and +Z in world space. */
function placed(g: Gltf): Placed[] {
  const out: Placed[] = [];
  const walk = (i: number, parent: Mat): void => {
    const n = g.nodes[i];
    if (!n) return;
    const m = mul(parent, n.matrix ?? compose(n.translation, n.rotation, n.scale));
    out.push({
      name: n.name ?? '',
      pos: [at(m, 12), at(m, 13), at(m, 14)],
      up: unit([at(m, 4), at(m, 5), at(m, 6)]),
      face: unit([at(m, 8), at(m, 9), at(m, 10)]),
      hasMesh: n.mesh !== undefined,
    });
    for (const c of n.children ?? []) walk(c, m);
  };
  for (const i of g.scenes[g.scene ?? 0]?.nodes ?? []) walk(i, compose());
  return out;
}

/** What three.js's GLTFLoader reads without extra decoders (no Draco, no meshopt). */
const LOADABLE = new Set(['KHR_mesh_quantization', 'EXT_texture_webp', 'KHR_texture_transform', 'KHR_materials_emissive_strength']);

const MB = 1000 * 1000;
const PALM: Vec3 = [-0.13, 1.28, -0.42];
const EYE: Vec3 = [0, 1.6, 0];
/** Every approach stage, with the fewest perches it needs (as in the yard; habitats have no 'item' perches). */
const STAGES: Record<string, number> = { tree: 6, fence: 4, hedge: 1, near: 2, ground: 3 };
const PERCH = /^Perch_[a-z]+_\d+$/;

/** Degrees left/right of straight ahead, and up/down from the eyes' level. */
function bearing(p: Vec3): [number, number] {
  const d: Vec3 = [p[0] - EYE[0], p[1] - EYE[1], p[2] - EYE[2]];
  return [(Math.atan2(d[0], -d[2]) * 180) / Math.PI, (Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180) / Math.PI];
}

const HABITATS: HabitatId[] = ['meadow', 'pond', 'woods'];

describe.each(HABITATS)('place-%s.glb', (id) => {
  const file = `place-${id}.glb`;

  it('exists', () => {
    expect(existsSync(resolve(MODELS, file)), file).toBe(true);
  });

  it('is under budget (1.5 MB, 60,000 triangles) and plain glTF the scene can load', () => {
    expect(statSync(resolve(MODELS, file)).size).toBeLessThanOrEqual(1.5 * MB);
    const g = readGlb(file);
    expect(g.asset.version).toBe('2.0');
    expect(triangles(g)).toBeLessThanOrEqual(60000);
    for (const ext of g.extensionsRequired ?? []) expect(LOADABLE.has(ext), `requires ${ext}`).toBe(true);
    for (const ext of g.extensionsUsed ?? []) expect(LOADABLE.has(ext), `uses ${ext}`).toBe(true);
    expect(g.images?.length ?? 0).toBeGreaterThan(0);
    for (const img of g.images ?? []) expect(img.mimeType).toBe('image/webp');
    expect(g.meshes.length).toBeGreaterThan(0);
  });

  const nodes = existsSync(resolve(MODELS, file)) ? placed(readGlb(file)) : [];
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const perches = nodes.filter((n) => PERCH.test(n.name));

  it('names every perch Perch_<stage>_<n>, numbered from 1, every stage with enough of them', () => {
    const named = nodes.filter((n) => n.name.startsWith('Perch_'));
    expect(perches.length, 'no perch is named any other way').toBe(named.length);
    for (const [stage, min] of Object.entries(STAGES)) {
      const ns = perches.filter((p) => p.name.startsWith(`Perch_${stage}_`)).map((p) => Number(p.name.split('_')[2]));
      expect(ns.length, stage).toBeGreaterThanOrEqual(min);
      expect([...ns].sort((a, b) => a - b), `${stage} numbered 1..n`).toEqual(ns.map((_, i) => i + 1));
    }
    for (const p of perches) {
      expect(Object.keys(STAGES), p.name).toContain(p.name.split('_')[1]);
      expect(p.hasMesh, `${p.name} is an empty`).toBe(false);
      expect(p.up[1], `${p.name} stands level`).toBeGreaterThan(0.99);
      expect(Math.abs(p.face[1]), `${p.name} faces level`).toBeLessThan(0.05);
    }
  });

  it('puts each stage where a bird at that stage should be', () => {
    for (const p of perches) {
      const stage = p.name.split('_')[1];
      const [h, v] = bearing(p.pos);
      if (stage === 'tree' || stage === 'fence' || stage === 'hedge') {
        // the far waiting spots: across the place, in the view
        expect(p.pos[2], `${p.name} z`).toBeLessThan(-1.5);
        expect(p.pos[2], `${p.name} z`).toBeGreaterThan(-8);
        expect(p.pos[1], `${p.name} y`).toBeGreaterThan(0.2);
        expect(p.pos[1], `${p.name} y`).toBeLessThan(3.5);
        expect(Math.abs(h), `${p.name} in view`).toBeLessThan(40);
      } else if (stage === 'near') {
        // a stem or limb reaching towards the hand: about a metre off, near its height, left of it
        expect(dist(p.pos, PALM), `${p.name} from the hand`).toBeGreaterThan(0.8);
        expect(dist(p.pos, PALM), `${p.name} from the hand`).toBeLessThan(1.6);
        expect(Math.abs(p.pos[1] - PALM[1]), `${p.name} near hand height`).toBeLessThan(0.35);
        expect(p.pos[0], `${p.name} left of the hand`).toBeLessThan(PALM[0]);
        expect(h, `${p.name} in view`).toBeGreaterThan(-40);
      } else if (stage === 'ground') {
        // in front of you on open ground or planks, in view below the horizon
        expect(Math.abs(p.pos[1]), `${p.name} on the ground`).toBeLessThan(0.05);
        expect(p.pos[2], `${p.name} z`).toBeLessThan(-1.5);
        expect(p.pos[2], `${p.name} z`).toBeGreaterThan(-6);
        expect(Math.abs(h), `${p.name} in view`).toBeLessThan(30);
        expect(v, `${p.name} below the eyes`).toBeLessThan(-15);
      }
    }
  });

  it('keeps perches of a stage apart, so two birds never stand in one spot', () => {
    perches.forEach((a, i) => {
      for (const b of perches.slice(i + 1)) expect(dist(a.pos, b.pos), `${a.name} / ${b.name}`).toBeGreaterThan(0.12);
    });
  });

  it('has Slot_product on the ground in view and Slot_bag on something to stand on, apart', () => {
    const product = byName.get('Slot_product');
    const bag = byName.get('Slot_bag');
    expect(product, 'Slot_product').toBeDefined();
    expect(bag, 'Slot_bag').toBeDefined();
    if (!product || !bag) return;
    for (const s of [product, bag]) {
      expect(s.hasMesh, `${s.name} is an empty`).toBe(false);
      expect(s.up[1], `${s.name} is upright`).toBeGreaterThan(0.99);
      expect(Math.abs(bearing(s.pos)[0]), `${s.name} in view`).toBeLessThan(35);
      expect(s.pos[2], `${s.name} in front`).toBeLessThan(-1.2);
      expect(s.pos[2], `${s.name} in front`).toBeGreaterThan(-8);
    }
    expect(Math.abs(product.pos[1]), 'Slot_product on the ground').toBeLessThan(0.05);
    expect(bearing(product.pos)[1], 'Slot_product below the eyes').toBeLessThan(-15);
    expect(bag.pos[1], 'Slot_bag on a post top or stump').toBeGreaterThan(0.2);
    expect(bag.pos[1], 'Slot_bag below the eyes').toBeLessThan(1.5);
    expect(dist(product.pos, bag.pos)).toBeGreaterThan(0.6);
    for (const p of perches) {
      expect(dist(p.pos, product.pos), `${p.name} clear of the can`).toBeGreaterThan(0.15);
      expect(dist(p.pos, bag.pos), `${p.name} clear of the bag`).toBeGreaterThan(0.15);
    }
  });

  it('matches src/birds/place-perches.ts (regenerate it with build_places.py when a place changes)', () => {
    const entries = PLACE_PERCHES[id];
    expect(entries.length).toBe(perches.length);
    for (const e of entries) expect(e.stage).not.toBe('item');
    for (const p of perches) {
      const [, stage, k] = p.name.split('_');
      const e = entries.find((x) => x.id === `${stage}-${k}`);
      expect(e, p.name).toBeDefined();
      if (!e) continue;
      expect(e.stage).toBe(stage);
      expect(dist(e.pos, p.pos), `${e.id} position`).toBeLessThan(0.002);
      expect(Math.abs(e.yaw - Math.atan2(p.face[0], p.face[2])), `${e.id} yaw`).toBeLessThan(0.002);
    }
    const spots = PLACE_SPOTS[id];
    const product = byName.get('Slot_product');
    const bag = byName.get('Slot_bag');
    if (product) expect(dist(spots.product, product.pos), 'product spot').toBeLessThan(0.002);
    if (bag) expect(dist(spots.bag, bag.pos), 'bag spot').toBeLessThan(0.002);
  });
});
