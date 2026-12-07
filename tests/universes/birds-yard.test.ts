// The bird game's garden and the things you can buy for it, as built by
// blender/birds/build_yard.py: every file is there, under its budget, plain
// glTF the scene can load (WebP textures, quantized meshes, nothing else
// required), and carries the empties the scene places birds and items on.

import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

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
  textures?: { source?: number; extensions?: Record<string, { source: number }> }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

/** The JSON chunk of a .glb. */
function readGlb(file: string): { json: Gltf; bytes: number } {
  const buf = readFileSync(resolve(MODELS, file));
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf;
  return { json, bytes: buf.length };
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

function checkPlainGltf(g: Gltf): void {
  expect(g.asset.version).toBe('2.0');
  for (const ext of g.extensionsRequired ?? []) expect(LOADABLE.has(ext), `requires ${ext}`).toBe(true);
  for (const img of g.images ?? []) expect(img.mimeType).toBe('image/webp');
}

function checkPerches(nodes: Placed[], min: number): Placed[] {
  const perches = nodes.filter((n) => /^Perch_\d+$/.test(n.name));
  expect(perches.length).toBeGreaterThanOrEqual(min);
  for (const p of perches) {
    expect(p.hasMesh, `${p.name} is an empty`).toBe(false);
    expect(p.up[1], `${p.name} points up`).toBeGreaterThan(0.7);
  }
  return perches;
}

// ---- the yard

const KB = 1000;
const MB = 1000 * 1000;

describe('yard.glb', () => {
  const file = 'yard.glb';

  it('is under budget: 1.5 MB, 60,000 triangles', () => {
    expect(statSync(resolve(MODELS, file)).size).toBeLessThanOrEqual(1.5 * MB);
    const { json } = readGlb(file);
    expect(triangles(json)).toBeLessThanOrEqual(60000);
    checkPlainGltf(json);
  });

  const nodes = placed(readGlb(file).json);
  const byName = new Map(nodes.map((n) => [n.name, n]));

  it('has at least 10 perches, in front of the player and within reach of the view', () => {
    const perches = checkPerches(nodes, 10);
    for (const p of perches) {
      expect(p.pos[2], `${p.name} is in front`).toBeLessThan(-1.5);
      expect(p.pos[2]).toBeGreaterThan(-8);
      expect(p.pos[1]).toBeGreaterThan(0.2);
      expect(p.pos[1]).toBeLessThan(3.5);
    }
  });

  it('has a slot for each bought item, upright, where the scene expects it', () => {
    // [name, x range, y range, z range] (glTF metres; the eye is at (0, 1.6, 0) looking down -Z)
    type Range = [number, number];
    const want: [string, Range, Range, Range][] = [
      ['Slot_tube', [-0.5, 2.5], [1.3, 2.4], [-4.0, -1.8]],
      ['Slot_pinecone', [-2.5, 0.5], [1.3, 2.4], [-4.0, -1.8]],
      ['Slot_house', [-2.5, 1.0], [1.0, 1.8], [-4.5, -2.5]],
      ['Slot_bath', [-1.0, 2.0], [-0.01, 0.01], [-4.5, -2.0]],
      ['Slot_cam', [-3.0, 3.0], [0.8, 1.6], [-4.5, -3.0]],
    ];
    for (const [name, xr, yr, zr] of want) {
      const s = byName.get(name);
      expect(s, name).toBeDefined();
      if (!s) continue;
      expect(s.hasMesh).toBe(false);
      expect(s.pos[0], `${name} x`).toBeGreaterThanOrEqual(xr[0]);
      expect(s.pos[0], `${name} x`).toBeLessThanOrEqual(xr[1]);
      expect(s.pos[1], `${name} y`).toBeGreaterThanOrEqual(yr[0]);
      expect(s.pos[1], `${name} y`).toBeLessThanOrEqual(yr[1]);
      expect(s.pos[2], `${name} z`).toBeGreaterThanOrEqual(zr[0]);
      expect(s.pos[2], `${name} z`).toBeLessThanOrEqual(zr[1]);
      expect(s.up[1], `${name} is upright`).toBeGreaterThan(0.99);
      expect(Math.abs(s.face[1]), `${name} faces level`).toBeLessThan(0.05);
    }
    // the camera looks back into the garden, roughly towards the player's side
    const cam = byName.get('Slot_cam');
    if (cam) expect(cam.face[2]).toBeGreaterThan(0.3);
  });

  it('keeps the bought items apart, so none sits on another', () => {
    const slots = nodes.filter((n) => n.name.startsWith('Slot_'));
    slots.forEach((a, i) => {
      for (const b of slots.slice(i + 1)) {
        const d = Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]);
        expect(d, `${a.name} / ${b.name}`).toBeGreaterThan(0.6);
      }
    });
  });
});

// ---- the bought items

describe.each([
  ['feeder-tube.glb', 6],
  ['feeder-pinecone.glb', 4],
  ['birdhouse.glb', 4],
  ['birdbath.glb', 4],
  ['trailcam.glb', 1],
])('%s', (file, minPerches) => {
  it('is under budget: 300 KB', () => {
    expect(statSync(resolve(MODELS, file)).size).toBeLessThanOrEqual(300 * KB);
    const { json } = readGlb(file);
    checkPlainGltf(json);
    expect(json.meshes.length).toBeGreaterThan(0);
  });

  it(`has at least ${minPerches} perches`, () => {
    checkPerches(placed(readGlb(file).json), minPerches);
  });
});
