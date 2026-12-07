// The first-person props of the bird game, as built by blender/birds/build_hands.py:
// the left hand (palm up, rigged, with the `close` clip and the empties birds and
// seed land on), the right hand holding the phone (with its Screen and Lens), and
// the five seed piles. Every file is there, under its budget, plain glTF the scene
// can load (WebP textures, quantized meshes), and carries the nodes the game uses.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const MODELS = resolve(import.meta.dirname, '../../public/birds/models');
const KB = 1024;

type Vec3 = [number, number, number];

interface GltfNode {
  name?: string;
  mesh?: number;
  skin?: number;
  children?: number[];
  translation?: Vec3;
  rotation?: [number, number, number, number];
}

interface Primitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
}

interface Gltf {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: GltfNode[];
  meshes: { name?: string; primitives: Primitive[] }[];
  accessors: { count: number; min?: number[]; max?: number[]; componentType: number; normalized?: boolean }[];
  skins?: { joints: number[] }[];
  animations?: { name?: string; channels: { target: { node: number; path: string }; sampler: number }[]; samplers: { input: number }[] }[];
  images?: { mimeType?: string }[];
  extensionsRequired?: string[];
}

function readGlb(file: string): { json: Gltf; bytes: number } {
  const buf = readFileSync(resolve(MODELS, file));
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  return { json: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf, bytes: buf.length };
}

function byName(g: Gltf, name: string): GltfNode {
  const n = g.nodes.find((x) => x.name === name);
  expect(n, `node ${name}`).toBeDefined();
  return n as GltfNode;
}

function indexOf(g: Gltf, name: string): number {
  return g.nodes.findIndex((x) => x.name === name);
}

function parentOf(g: Gltf, child: number): number {
  return g.nodes.findIndex((n) => n.children?.includes(child));
}

/** Plain glTF: WebP textures only, and nothing required beyond quantized meshes and WebP. */
function plain(g: Gltf): void {
  for (const im of g.images ?? []) expect(im.mimeType).toBe('image/webp');
  for (const ext of g.extensionsRequired ?? []) expect(['KHR_mesh_quantization', 'EXT_texture_webp']).toContain(ext);
  expect(g.scenes[g.scene ?? 0]?.nodes.length).toBeGreaterThan(0);
}

const BONES = ['forearm', 'wrist', ...['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap((f) => [1, 2, 3].map((k) => `${f}_${k}`))];

describe('hand-left.glb', () => {
  const { json: g, bytes } = readGlb('hand-left.glb');

  it('is plain glTF', () => plain(g));

  it('has its root at the palm, in the game world', () => {
    const root = byName(g, 'HandLeft');
    const [x, y, z] = root.translation ?? [0, 0, 0];
    expect(x).toBeCloseTo(-0.13, 3);
    expect(y).toBeCloseTo(1.28, 3);
    expect(z).toBeCloseTo(-0.42, 3);
    expect(g.scenes[g.scene ?? 0]?.nodes).toContain(indexOf(g, 'HandLeft'));
  });

  it('is rigged: a wrist and three bones for each finger and the thumb, skinning the hand and sleeve', () => {
    for (const b of BONES) byName(g, b);
    expect(g.skins?.length).toBe(1);
    const joints = new Set((g.skins?.[0]?.joints ?? []).map((j) => g.nodes[j]?.name));
    for (const b of BONES) expect(joints.has(b)).toBe(true);
    for (const m of ['HandSkin', 'Sleeve']) {
      const n = byName(g, m);
      expect(n.mesh).toBeDefined();
      expect(n.skin).toBe(0);
      const prim = g.meshes[n.mesh ?? -1]?.primitives ?? [];
      for (const p of prim) for (const a of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0']) expect(p.attributes[a]).toBeDefined();
    }
  });

  it('has the empties for the seed and the perches, on the bones that carry them', () => {
    const on: Record<string, string> = { Seeds: 'wrist', Perch_0: 'index_1', Perch_1: 'middle_3', Perch_2: 'wrist', Perch_3: 'thumb_2' };
    for (const [e, bone] of Object.entries(on)) {
      byName(g, e);
      expect(g.nodes[parentOf(g, indexOf(g, e))]?.name).toBe(bone);
    }
  });

  it('has the `close` clip: about a second, curling every finger and the thumb', () => {
    const clip = g.animations?.find((a) => a.name === 'close');
    expect(clip).toBeDefined();
    const ends = (clip?.samplers ?? []).map((s) => g.accessors[s.input]?.max?.[0] ?? 0);
    const duration = Math.max(...ends);
    expect(duration).toBeGreaterThan(0.8);
    expect(duration).toBeLessThan(1.3);
    const moved = new Set((clip?.channels ?? []).filter((c) => c.target.path === 'rotation').map((c) => g.nodes[c.target.node]?.name));
    for (const b of BONES.slice(2)) expect(moved.has(b)).toBe(true);
  });

  it('fits its budget with the phone (600 KB for both)', () => {
    const phone = readGlb('phone.glb').bytes;
    expect(bytes + phone).toBeLessThanOrEqual(600 * KB);
  });
});

describe('phone.glb', () => {
  const { json: g, bytes } = readGlb('phone.glb');

  it('is plain glTF and under 200 KB', () => {
    plain(g);
    expect(bytes).toBeLessThanOrEqual(200 * KB);
  });

  it('has its root at the phone, in the game world, turned toward the eyes', () => {
    const root = byName(g, 'PhoneHand');
    const [x, y, z] = root.translation ?? [0, 0, 0];
    expect(x).toBeCloseTo(0.17, 3);
    expect(y).toBeCloseTo(1.3, 3);
    expect(z).toBeCloseTo(-0.33, 3);
    // the root's +Z (out of the screen) points at the eyes, (0, 1.6, 0)
    const [qx, qy, qz, qw] = root.rotation ?? [0, 0, 0, 1];
    const zAxis: Vec3 = [2 * (qx * qz + qw * qy), 2 * (qy * qz - qw * qx), 1 - 2 * (qx * qx + qy * qy)];
    const toEye: Vec3 = [0 - x, 1.6 - y, 0 - z];
    const len = Math.hypot(...toEye);
    const cos = (zAxis[0] * toEye[0] + zAxis[1] * toEye[1] + zAxis[2] * toEye[2]) / len;
    expect(cos).toBeGreaterThan(0.999);
  });

  it('has the phone, the hand, the sleeve, a Screen at exactly 390:844 with UVs, and the Lens', () => {
    const root = indexOf(g, 'PhoneHand');
    for (const name of ['Phone', 'Screen', 'HandRight', 'SleeveRight', 'Lens']) {
      byName(g, name);
      expect(parentOf(g, indexOf(g, name))).toBe(root);
    }
    const screen = g.meshes[byName(g, 'Screen').mesh ?? -1];
    expect(screen?.primitives.length).toBe(1);
    const p = screen?.primitives[0] as Primitive;
    expect(p.attributes.TEXCOORD_0).toBeDefined();
    const pos = g.accessors[p.attributes.POSITION ?? -1];
    const w = (pos?.max?.[0] ?? 0) - (pos?.min?.[0] ?? 0);
    const h = (pos?.max?.[1] ?? 0) - (pos?.min?.[1] ?? 0);
    expect(w / h).toBeCloseTo(390 / 844, 3);
    // the lens sits on the back of the phone (-Z) and looks out of it along its own -Z
    const lens = byName(g, 'Lens');
    expect(lens.translation?.[2] ?? 0).toBeLessThan(-0.004);
    const [qx, qy, qz] = lens.rotation ?? [0, 0, 0, 1];
    expect(Math.hypot(qx, qy, qz)).toBeLessThan(1e-4);
  });
});

describe('seeds.glb', () => {
  const { json: g, bytes } = readGlb('seeds.glb');

  it('is plain glTF and under 150 KB', () => {
    plain(g);
    expect(bytes).toBeLessThanOrEqual(150 * KB);
  });

  it('has the five piles, each one mesh about 5-6 cm across and 1.5 cm high, standing on its origin', () => {
    for (const food of ['millet', 'sunflower', 'nyjer', 'mealworm', 'golden']) {
      const n = byName(g, `Seeds_${food}`);
      expect(n.mesh).toBeDefined();
      const prims = g.meshes[n.mesh ?? -1]?.primitives ?? [];
      expect(prims.length).toBeGreaterThan(0);
      // positions may be quantized (normalized shorts: min and max are the stored integers)
      let lo: Vec3 = [Infinity, Infinity, Infinity];
      let hi: Vec3 = [-Infinity, -Infinity, -Infinity];
      for (const p of prims) {
        const a = g.accessors[p.attributes.POSITION ?? -1];
        const s = a?.normalized && a.componentType === 5122 ? 1 / 32767 : 1;
        lo = lo.map((v, i) => Math.min(v, (a?.min?.[i] ?? 0) * s)) as Vec3;
        hi = hi.map((v, i) => Math.max(v, (a?.max?.[i] ?? 0) * s)) as Vec3;
      }
      const across = Math.max(hi[0] - lo[0], hi[2] - lo[2]);
      expect(across).toBeGreaterThan(0.045);
      expect(across).toBeLessThan(0.075);
      expect(hi[1] - lo[1]).toBeGreaterThan(0.01);
      expect(hi[1] - lo[1]).toBeLessThan(0.025);
      expect(lo[1]).toBeGreaterThan(-0.001);
    }
  });
});
