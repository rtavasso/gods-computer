// The eighteen bird models, as built by blender/birds/build_birds.py: one GLB per
// species in src/birds/species.ts. Each is under budget (300 KB, 6,000 triangles),
// plain glTF the scene can load (WebP textures, quantized meshes), and carries the
// rig the game drives: the named bones, the spread / flap / grip clips and the
// eye_L / eye_R nodes. Songbirds perch with three toes forward and one back; the
// woodpecker with two each way.

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPECIES } from '../../src/birds/species.ts';

const MODELS = resolve(import.meta.dirname, '../../public/birds/models');
const KB = 1024;
const MAX_BYTES = 300 * KB;
const MAX_TRIS = 6000;

const BONES = [
  'root', 'body', 'neck', 'head', 'jaw', 'tail',
  'wing_L1', 'wing_L2', 'wing_L3', 'wing_R1', 'wing_R2', 'wing_R3',
  'leg_L', 'foot_L', 'leg_R', 'foot_R',
];
const EYES = ['eye_L', 'eye_R'];
// the crested species carry a `crest` bone under `head` that the scene turns about its
// local +x: positive raises the crest forward to upright, negative lays it back flat
const CRESTED = new Set(['cardinal', 'titmouse']);
const CLIPS = ['spread', 'flap', 'grip'];
// zygodactyl: the outer front toe (IV) turned back beside the hallux
const ZYGODACTYL = new Set(['downy-woodpecker']);

interface GltfNode {
  name?: string;
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  mesh?: number;
  skin?: number;
  children?: number[];
  extras?: Record<string, unknown>;
}

interface Gltf {
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: GltfNode[];
  meshes: { primitives: { indices?: number; mode?: number; attributes: Record<string, number> }[] }[];
  accessors: { count: number }[];
  skins?: { joints: number[] }[];
  animations?: { name?: string; channels: { target: { node: number; path: string } }[] }[];
  images?: { mimeType?: string; uri?: string }[];
  extensionsRequired?: string[];
}

function readGlb(file: string): { json: Gltf; bytes: number } {
  const buf = readFileSync(file);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  return { json: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf, bytes: buf.length };
}

type Mat = number[]; // 4x4, column-major like glTF

function trs(n: GltfNode): Mat {
  const [tx = 0, ty = 0, tz = 0] = n.translation ?? [];
  const [x = 0, y = 0, z = 0, w = 1] = n.rotation ?? [];
  const [sx = 1, sy = 1, sz = 1] = n.scale ?? [];
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function mul(a: Mat, b: Mat): Mat {
  const out: Mat = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}

/** A node's position in the model's space (the bird faces +Z). */
function worldPos(g: Gltf, i: number): [number, number, number] {
  const parent = new Map<number, number>();
  g.nodes.forEach((n, p) => (n.children ?? []).forEach((c) => parent.set(c, p)));
  let m = trs(g.nodes[i]!);
  for (let p = parent.get(i); p !== undefined; p = parent.get(p)) m = mul(trs(g.nodes[p]!), m);
  return [m[12]!, m[13]!, m[14]!];
}

function triangles(g: Gltf): number {
  let n = 0;
  for (const m of g.meshes) {
    for (const p of m.primitives) {
      expect(p.mode ?? 4, 'triangle lists only').toBe(4);
      const count = p.indices !== undefined ? g.accessors[p.indices]!.count : g.accessors[p.attributes.POSITION!]!.count;
      n += count / 3;
    }
  }
  return n;
}

describe('bird models', () => {
  for (const sp of SPECIES) {
    describe(sp.id, () => {
      const file = resolve(MODELS, `bird-${sp.id}.glb`);

      it('exists and is under budget', () => {
        expect(existsSync(file), file).toBe(true);
        const { json, bytes } = readGlb(file);
        expect(bytes).toBeLessThanOrEqual(MAX_BYTES);
        const tris = triangles(json);
        expect(tris).toBeGreaterThan(1000);
        expect(tris).toBeLessThanOrEqual(MAX_TRIS);
      });

      it('is plain glTF with embedded WebP textures', () => {
        const { json } = readGlb(file);
        for (const ext of json.extensionsRequired ?? []) {
          expect(['EXT_texture_webp', 'KHR_mesh_quantization']).toContain(ext);
        }
        expect(json.images?.length ?? 0).toBeGreaterThan(0);
        for (const im of json.images ?? []) {
          expect(im.uri, 'embedded, not an external file').toBeUndefined();
          expect(im.mimeType).toBe('image/webp');
        }
      });

      it('has the bones, eye nodes and clips the game drives', () => {
        const { json } = readGlb(file);
        const names = new Map(json.nodes.map((n, i) => [n.name, i]));
        for (const b of [...BONES, ...EYES]) expect(names.has(b), `node ${b}`).toBe(true);

        // the bones are joints of the bird's one skin
        expect(json.skins?.length).toBe(1);
        const joints = new Set(json.skins![0]!.joints);
        for (const b of BONES) expect(joints.has(names.get(b)!), `${b} is a joint`).toBe(true);
        const skinned = json.nodes.filter((n) => n.mesh !== undefined);
        expect(skinned.length).toBeGreaterThan(0);
        for (const n of skinned) expect(n.skin).toBe(0);

        // the eyes hang off the head
        const head = json.nodes[names.get('head')!]!;
        for (const e of EYES) expect(head.children ?? []).toContain(names.get(e));

        const clips = new Map((json.animations ?? []).map((a) => [a.name, a]));
        for (const c of CLIPS) {
          expect(clips.has(c), `clip ${c}`).toBe(true);
          expect(clips.get(c)!.channels.length).toBeGreaterThan(0);
        }
        // spread and flap move the wings; grip closes the toes and nothing else
        const targets = (c: string) => clips.get(c)!.channels.map((ch) => json.nodes[ch.target.node]!.name ?? '');
        for (const c of ['spread', 'flap']) {
          expect(targets(c).some((n) => n.startsWith('wing_L'))).toBe(true);
          expect(targets(c).some((n) => n.startsWith('wing_R'))).toBe(true);
        }
        expect(targets('grip').length).toBeGreaterThan(0);
        for (const n of targets('grip')) expect(n.startsWith('toe_'), `grip keys ${n}`).toBe(true);
      });

      it(CRESTED.has(sp.id) ? 'has a crest bone under the head' : 'has no crest bone', () => {
        const { json } = readGlb(file);
        const names = new Map(json.nodes.map((n, i) => [n.name, i]));
        if (!CRESTED.has(sp.id)) {
          expect(names.has('crest')).toBe(false);
          return;
        }
        const crest = names.get('crest');
        expect(crest, 'node crest').toBeDefined();
        expect(json.skins![0]!.joints).toContain(crest);
        expect(json.nodes[names.get('head')!]!.children ?? []).toContain(crest);
        // no clip moves it: the scene owns the crest
        for (const a of json.animations ?? []) {
          for (const ch of a.channels) expect(ch.target.node, `${a.name} keys crest`).not.toBe(crest);
        }
      });

      it(ZYGODACTYL.has(sp.id) ? 'has two toes forward and two back' : 'has three toes forward and one back', () => {
        const { json } = readGlb(file);
        const names = new Map(json.nodes.map((n, i) => [n.name, i]));
        for (const side of ['L', 'R']) {
          const back = ['1', '2', '3', '4'].filter((t) => {
            const a = worldPos(json, names.get(`toe_${side}${t}_1`)!);
            const b = worldPos(json, names.get(`toe_${side}${t}_2`)!);
            return b[2] < a[2];
          });
          expect(back, `toes pointing back on the ${side}`).toEqual(ZYGODACTYL.has(sp.id) ? ['1', '4'] : ['1']);
        }
      });

      it('says which bird it is', () => {
        const { json } = readGlb(file);
        const top = json.scenes[json.scene ?? 0]!.nodes.map((i) => json.nodes[i]!);
        const tagged = top.find((n) => n.extras?.species !== undefined);
        expect(tagged?.extras?.species).toBe(sp.id);
        expect(tagged?.extras?.lengthCm).toBe(sp.lengthCm);
      });
    });
  }
});
