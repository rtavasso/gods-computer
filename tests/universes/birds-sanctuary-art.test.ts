// The sanctuary's model for the sketchbook (step 6), as built by
// blender/birds/build_sanctuary.py: public/birds/models/sanctuary.glb is
// there, under its budget, plain glTF the scene can load (WebP textures,
// quantized meshes, nothing else required), and holds what
// src/birds/scene/sanctuary.ts looks for: the always-drawn `Lot`, per
// building id the three variants Bldg_<id>, Scaffold_<id> and Plan_<id> at
// the top level, and the perspective cameras Cam_map and Cam_<id>.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILDING_IDS } from '../../src/birds/contract.ts';

const FILE = resolve(import.meta.dirname, '../../public/birds/models/sanctuary.glb');
const MAX_BYTES = 2.5 * 1024 * 1024;
const MAX_TRIS = 80_000;

interface GltfNode {
  name?: string;
  mesh?: number;
  camera?: number;
  children?: number[];
  translation?: [number, number, number];
  extras?: { sketchKind?: string };
}

interface Gltf {
  asset: { version: string };
  scene?: number;
  scenes: { nodes: number[] }[];
  nodes: GltfNode[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number; mode?: number }[] }[];
  accessors: { count: number }[];
  cameras?: { type: string; perspective?: { yfov: number; aspectRatio?: number; znear: number; zfar?: number } }[];
  images?: { mimeType?: string; uri?: string }[];
  extensionsRequired?: string[];
}

function readGlb(): { json: Gltf; bytes: number } {
  const buf = readFileSync(FILE);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  expect(buf.readUInt32LE(8)).toBe(buf.length);
  const len = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  return { json: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) as Gltf, bytes: buf.length };
}

/** What three.js's GLTFLoader reads without extra decoders (no Draco, no meshopt). */
const LOADABLE = new Set(['KHR_mesh_quantization', 'EXT_texture_webp', 'KHR_texture_transform', 'KHR_materials_emissive_strength']);

function triangles(g: Gltf, meshes: Iterable<number>): number {
  let n = 0;
  for (const i of meshes) {
    for (const p of g.meshes[i]?.primitives ?? []) {
      expect(p.mode ?? 4, 'triangle lists only').toBe(4);
      n += (g.accessors[p.indices ?? p.attributes.POSITION ?? -1]?.count ?? 0) / 3;
    }
  }
  return n;
}

/** The meshes under a node (itself included). */
function meshesUnder(g: Gltf, i: number): number[] {
  const out: number[] = [];
  const walk = (k: number): void => {
    const n = g.nodes[k];
    if (!n) return;
    if (n.mesh !== undefined) out.push(n.mesh);
    for (const c of n.children ?? []) walk(c);
  };
  walk(i);
  return out;
}

describe('sanctuary.glb', () => {
  it('exists and is under budget', () => {
    expect(existsSync(FILE), FILE).toBe(true);
    const { json, bytes } = readGlb();
    expect(bytes).toBeLessThanOrEqual(MAX_BYTES);
    const tris = triangles(json, json.meshes.keys());
    expect(tris).toBeGreaterThan(5000);
    expect(tris).toBeLessThanOrEqual(MAX_TRIS);
  });

  it('is plain glTF with embedded WebP textures', () => {
    const { json } = readGlb();
    expect(json.asset.version).toBe('2.0');
    for (const ext of json.extensionsRequired ?? []) expect(LOADABLE.has(ext), `requires ${ext}`).toBe(true);
    expect(json.images?.length ?? 0).toBeGreaterThan(0);
    for (const im of json.images ?? []) {
      expect(im.uri, 'embedded, not an external file').toBeUndefined();
      expect(im.mimeType).toBe('image/webp');
    }
  });

  it('has the lot and, per building, its three variants at the top level, each with something to draw', () => {
    const { json } = readGlb();
    const top = new Map((json.scenes[json.scene ?? 0]?.nodes ?? []).map((i) => [json.nodes[i]?.name ?? '', i]));
    expect(top.has('Lot'), 'Lot').toBe(true);
    expect(triangles(json, meshesUnder(json, top.get('Lot')!))).toBeGreaterThan(1000);
    for (const id of BUILDING_IDS) {
      for (const v of ['Bldg', 'Scaffold', 'Plan']) {
        const name = `${v}_${id}`;
        expect(top.has(name), name).toBe(true);
        expect(triangles(json, meshesUnder(json, top.get(name)!)), `${name} has geometry`).toBeGreaterThan(10);
      }
    }
    // nothing else at the top level carries geometry the scene can't switch off
    for (const [name, i] of top) {
      if (name === 'Lot' || /^(Bldg|Scaffold|Plan)_/.test(name)) continue;
      expect(meshesUnder(json, i).length, `${name} is not drawn`).toBe(0);
    }
  });

  it("draws each plan's marking paint crisp (its own pencil kind, under a name the scene doesn't mark faint)", () => {
    const { json } = readGlb();
    const byName = new Map(json.nodes.map((n, i) => [n.name ?? '', i]));
    for (const id of BUILDING_IDS) {
      const plan = byName.get(`Plan_${id}`)!;
      const marking = byName.get(`Marking_${id}`);
      expect(marking, `Marking_${id}`).toBeDefined();
      expect(json.nodes[plan]!.children ?? []).toContain(marking);
      expect(json.nodes[marking!]!.extras?.sketchKind).toBe('subject');
      expect(triangles(json, meshesUnder(json, marking!))).toBeGreaterThan(4);
    }
  });

  it('has a perspective camera for the map and for each building', () => {
    const { json } = readGlb();
    const cams = new Map(json.nodes.filter((n) => n.camera !== undefined).map((n) => [n.name ?? '', n]));
    for (const name of ['Cam_map', ...BUILDING_IDS.map((id) => `Cam_${id}`)]) {
      const node = cams.get(name);
      expect(node, name).toBeDefined();
      const cam = json.cameras?.[node!.camera!];
      expect(cam?.type, name).toBe('perspective');
      const p = cam!.perspective!;
      expect(p.yfov).toBeGreaterThan(0.2);
      expect(p.yfov).toBeLessThan(1.2);
      expect(p.aspectRatio ?? 0).toBeGreaterThan(1);
      // above the ground, looking down on the lot (glTF is y up)
      expect(node!.translation?.[1] ?? 0, `${name} is above the lot`).toBeGreaterThan(3);
    }
  });
});
