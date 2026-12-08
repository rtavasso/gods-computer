// Stand-in models, built in code, to tune the sketch look honestly before
// the Blender models land: songbirds with painted feather textures, the left
// hand held out palm-up with seed, the right hand holding the phone (a
// canvas screen, the thumb over it), a tree with branches, a picket fence,
// grass, hedges, distant trees and a house. Layout from the doc: eyes at
// (0, 1.6, 0) looking -Z, seed hand ~(-0.13, 1.28, -0.42), phone
// ~(0.17, 1.30, -0.33), branches 2-3 m, fence at 4 m.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { rng } from './textures.ts';

type Rnd = () => number;
type Ctx = CanvasRenderingContext2D;

function canvasTexture(w: number, h: number, seed: number, paint: (ctx: Ctx, r: Rnd, w: number, h: number) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  paint(ctx, rng(seed), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

const colCache = new Map<string, THREE.Color>();
const col = (hex: string): THREE.Color => {
  let c = colCache.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    colCache.set(hex, c);
  }
  return c;
};
function mixHex(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  return out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));
}
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------- birds

export interface BirdPalette {
  belly: string;
  breast: string;
  back: string;
  flank: string;
  cap: string;
  /** Share of the head's top the cap covers (0 = none). */
  capSpan: number;
  bib: string;
  bibSpan: number;
  cheek: string;
  /** Dark mask around the beak (cardinal). */
  mask?: string;
  wing: string;
  wingEdge: string;
  tail: string;
  beak: string;
  legs: string;
  /** Streaks on the back (sparrow). */
  streak?: string;
  /** Length beak to tail, metres. */
  length: number;
}

export const PALETTES: Record<string, BirdPalette> = {
  chickadee: { belly: '#ece6d8', breast: '#efebe2', back: '#7c8089', flank: '#d6b285', cap: '#1d1c1c', capSpan: 0.62, bib: '#1f1e1d', bibSpan: 0.28, cheek: '#f3f1ea', wing: '#55585e', wingEdge: '#d9d9d6', tail: '#5d6066', beak: '#232222', legs: '#5a6270', length: 0.13 },
  cardinal: { belly: '#c8382c', breast: '#d63a2b', back: '#a5302a', flank: '#b8352a', cap: '#d23a2c', capSpan: 0.0, bib: '#1b1514', bibSpan: 0.22, cheek: '#c9372b', mask: '#171211', wing: '#8f2a25', wingEdge: '#b5463a', tail: '#8a2a26', beak: '#e2793a', legs: '#9a7266', length: 0.2 },
  bluebird: { belly: '#efe9df', breast: '#c4743f', back: '#4a76b8', flank: '#c97c45', cap: '#4b7bc0', capSpan: 0.9, bib: '#c4743f', bibSpan: 0.3, cheek: '#5682c2', wing: '#3f6fb4', wingEdge: '#7fa4d8', tail: '#3a66a8', beak: '#262424', legs: '#3d3a3a', length: 0.17 },
  sparrow: { belly: '#d9d4c8', breast: '#c9c3b6', back: '#8a6a48', flank: '#bcae98', cap: '#7c7f84', capSpan: 0.42, bib: '#22201e', bibSpan: 0.22, cheek: '#e3ddd0', wing: '#6e5137', wingEdge: '#c8a77c', tail: '#6a523c', beak: '#3b3633', legs: '#a08772', streak: '#3a2a1e', length: 0.155 },
  goldfinch: { belly: '#f1d43a', breast: '#f4d235', back: '#e9c52c', flank: '#efd040', cap: '#1d1c1a', capSpan: 0.42, bib: '#f2d238', bibSpan: 0.0, cheek: '#f2d339', wing: '#1f1e1d', wingEdge: '#efeee6', tail: '#242321', beak: '#e7b98a', legs: '#c2a58c', length: 0.12 },
};

function birdColourAt(p: BirdPalette, u: number, v: number, out: THREE.Color, tmp: THREE.Color): THREE.Color {
  const side = Math.abs(u - 0.5) * 2; // 0 back, 1 belly
  mixHex(col(p.back), col(p.belly), sstep(0.38, 0.78, side), out);
  // breast on the front-lower half
  if (side > 0.45) out.lerp(col(p.breast), sstep(0.5, 0.78, v) * sstep(0.45, 0.8, side));
  // flanks
  const fl = sstep(0.22, 0.32, v) * (1 - sstep(0.58, 0.68, v)) * sstep(0.38, 0.52, side) * (1 - sstep(0.7, 0.86, side));
  out.lerp(col(p.flank), fl * 0.85);
  // head
  const head = sstep(0.7, 0.76, v);
  if (head > 0) {
    tmp.copy(col(p.cheek));
    if (p.capSpan > 0) tmp.lerp(col(p.cap), 1 - sstep(p.capSpan - 0.08, p.capSpan + 0.06, side));
    if (p.bibSpan > 0) tmp.lerp(col(p.bib), sstep(1 - p.bibSpan - 0.05, 1 - p.bibSpan + 0.05, side) * sstep(0.76, 0.82, v));
    out.lerp(tmp, head);
  }
  if (p.mask) out.lerp(col(p.mask), sstep(0.9, 0.95, v) * sstep(0.35, 0.5, side));
  return out;
}

function birdBodyTexture(p: BirdPalette, seed: number): THREE.CanvasTexture {
  return canvasTexture(512, 256, seed, (ctx, r, w, h) => {
    const img = ctx.createImageData(w, h);
    const c = new THREE.Color();
    const t = new THREE.Color();
    for (let y = 0; y < h; y++) {
      const v = 1 - (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        birdColourAt(p, u, v, c, t);
        const i = (y * w + x) * 4;
        img.data[i] = srgbByte(c.r);
        img.data[i + 1] = srgbByte(c.g);
        img.data[i + 2] = srgbByte(c.b);
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // feathers: short strokes along the body, darker centres and pale fringes, scallops on the back
    for (let k = 0; k < 5200; k++) {
      const u = r();
      const v = r();
      birdColourAt(p, u, v, c, t);
      const dark = r() < 0.55;
      const f = dark ? 0.72 + r() * 0.15 : 1.08 + r() * 0.12;
      ctx.strokeStyle = `rgba(${srgbByte(c.r * f)},${srgbByte(c.g * f)},${srgbByte(c.b * f)},${0.35 + r() * 0.35})`;
      ctx.lineWidth = 0.8 + r() * 1.3;
      const x = u * w;
      const y = (1 - v) * h;
      const len = 3 + r() * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (r() - 0.5) * 3, y + len * 0.5, x + (r() - 0.5) * 2, y + len);
      ctx.stroke();
    }
    if (p.streak) {
      for (let k = 0; k < 420; k++) {
        const u = 0.5 + (r() - 0.5) * 0.42;
        const v = 0.15 + r() * 0.55;
        ctx.strokeStyle = `rgba(30,22,16,${0.35 + r() * 0.4})`;
        ctx.lineWidth = 1.2 + r() * 2;
        ctx.beginPath();
        ctx.moveTo(u * w, (1 - v) * h);
        ctx.lineTo(u * w + (r() - 0.5) * 2, (1 - v) * h + 5 + r() * 8);
        ctx.stroke();
      }
    }
  });
}

function linToSrgb(x: number): number {
  return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}
function srgbByte(x: number): number {
  return Math.round(Math.min(1, Math.max(0, linToSrgb(x))) * 255);
}

/** Wing / tail texture: x along the feather (0 tip, 1 base), y across. Primaries at the tip, coverts at the base. */
function featherTexture(p: BirdPalette, seed: number, tail: boolean): THREE.CanvasTexture {
  return canvasTexture(256, 128, seed, (ctx, r, w, h) => {
    ctx.fillStyle = tail ? p.tail : p.wing;
    ctx.fillRect(0, 0, w, h);
    const edge = p.wingEdge;
    const n = tail ? 8 : 11;
    for (let i = 0; i < n; i++) {
      // long feathers, each with a pale outer edge
      const y0 = (i / n) * h;
      const len = tail ? w * (0.85 + r() * 0.1) : w * (0.55 + (i / n) * 0.35);
      ctx.fillStyle = tail ? p.tail : p.wing;
      ctx.strokeStyle = edge;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2 + r() * 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y0 + h / n);
      ctx.lineTo(len, y0 + h / n - 2);
      ctx.stroke();
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y0 + h / n * 0.5);
      ctx.lineTo(len, y0 + h / n * 0.5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (!tail) {
      // coverts with two pale bars
      for (let k = 0; k < 2; k++) {
        const x = w * (0.62 + k * 0.16);
        ctx.fillStyle = edge;
        ctx.globalAlpha = 0.7;
        for (let j = 0; j < 16; j++) {
          ctx.beginPath();
          ctx.ellipse(x + (r() - 0.5) * 6, (j + 0.5) * (h / 16), 5, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = p.back;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(w * 0.86, 0, w * 0.14, h);
      ctx.globalAlpha = 1;
    }
    for (let k = 0; k < 900; k++) {
      ctx.strokeStyle = r() < 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 0.8;
      const x = r() * w;
      const y = r() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4 + r() * 6, y + (r() - 0.5));
      ctx.stroke();
    }
  });
}

/** Planar UVs from a geometry's local (z, y) extents: x along z (0 at -z), y up. */
function planarUV(g: THREE.BufferGeometry): void {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getZ(i) - b.min.z) / (b.max.z - b.min.z);
    uv[i * 2 + 1] = (pos.getY(i) - b.min.y) / (b.max.y - b.min.y);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export interface StandinBird {
  root: THREE.Group;
  /** The part that turns and tilts (everything above the legs). */
  body: THREE.Group;
}

export function makeBird(p: BirdPalette, seed: number): StandinBird {
  const s = p.length / 0.13;
  const root = new THREE.Group();
  root.name = 'StandinBird';
  root.userData.sketchKind = 'subject';
  root.userData.strokeAxis = [0, 0, 1];
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);

  // body + head in one lathe: axis along +z (head forward)
  const prof = [
    [0.0, -0.05], [0.012, -0.045], [0.02, -0.035], [0.026, -0.02], [0.029, -0.005], [0.0285, 0.01],
    [0.025, 0.024], [0.0212, 0.034], [0.0198, 0.042], [0.0196, 0.05], [0.017, 0.058], [0.012, 0.064], [0.006, 0.068], [0.0, 0.07],
  ].map(([x, y]) => new THREE.Vector2(x!, y!));
  const curve = new THREE.SplineCurve(prof);
  const pts = curve.getPoints(44).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y));
  pts[0]!.x = 0;
  pts[pts.length - 1]!.x = 0;
  const g = new THREE.LatheGeometry(pts, 40);
  g.rotateX(Math.PI / 2);
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    let y = pos.getY(i);
    let x = pos.getX(i) * 0.9;
    y += sstep(0.03, 0.05, z) * 0.007; // the head sits up
    if (y < 0) y *= 1.06; // a full belly
    x *= 1 - sstep(0.04, 0.065, z) * 0.08;
    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  g.scale(s, s, s);
  const bodyMat = new THREE.MeshStandardMaterial({ map: birdBodyTexture(p, seed), roughness: 0.78, name: 'bird.body' });
  const torso = new THREE.Mesh(g, bodyMat);
  torso.name = 'torso';
  const frame = new THREE.Group();
  frame.rotation.x = -0.36; // perched: head up, tail down
  frame.position.set(0, 0.046 * s, 0);
  frame.add(torso);
  body.add(frame);

  // eyes: glossy black with a catchlight from the sun
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#0b0a0a', roughness: 0.12, metalness: 0, name: 'bird.eye' });
  const eyeG = new THREE.SphereGeometry(0.0029 * s, 16, 12);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(eyeG, eyeMat);
    e.name = sx < 0 ? 'eye_R' : 'eye_L';
    e.position.set(sx * 0.0148 * s, 0.0085 * s, 0.054 * s);
    frame.add(e);
  }
  // beak
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.0042 * s, 0.011 * s, 14), new THREE.MeshStandardMaterial({ color: p.beak, roughness: 0.45, name: 'bird.beak' }));
  beak.geometry.rotateX(Math.PI / 2);
  beak.position.set(0, 0.0045 * s, 0.073 * s);
  frame.add(beak);
  // wings
  const wingTex = featherTexture(p, seed + 1, false);
  const wingMat = new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.7, name: 'bird.wing' });
  for (const sx of [-1, 1]) {
    const wg = new THREE.SphereGeometry(1, 28, 16);
    wg.scale(0.0065 * s, 0.019 * s, 0.043 * s);
    planarUV(wg);
    const wing = new THREE.Mesh(wg, wingMat);
    wing.name = sx < 0 ? 'wing_R' : 'wing_L';
    wing.position.set(sx * 0.021 * s, 0.006 * s, -0.012 * s);
    wing.rotation.set(0.12, sx * 0.08, sx * -0.12);
    frame.add(wing);
  }
  // tail
  const tg = new THREE.SphereGeometry(1, 24, 10);
  tg.scale(0.013 * s, 0.0032 * s, 0.034 * s);
  planarUV(tg);
  const tail = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: featherTexture(p, seed + 2, true), roughness: 0.7, name: 'bird.tail' }));
  tail.name = 'tail';
  tail.position.set(0, -0.004 * s, -0.074 * s);
  tail.rotation.x = 0.16;
  frame.add(tail);
  // legs and toes (not part of the turning body)
  const legMat = new THREE.MeshStandardMaterial({ color: p.legs, roughness: 0.6, name: 'bird.legs' });
  const legG = new THREE.CylinderGeometry(0.0012 * s, 0.0014 * s, 0.026 * s, 6);
  const toeG = new THREE.CylinderGeometry(0.0009 * s, 0.0011 * s, 0.014 * s, 5);
  toeG.rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(legG, legMat);
    leg.position.set(sx * 0.0068 * s, 0.012 * s, 0.002 * s);
    leg.rotation.z = sx * 0.08;
    root.add(leg);
    for (const a of [-0.35, 0, 0.35, Math.PI]) {
      const toe = new THREE.Mesh(toeG, legMat);
      toe.position.set(sx * 0.0072 * s + Math.sin(a) * 0.006 * s, 0.001 * s, 0.002 * s + Math.cos(a) * 0.006 * s);
      toe.rotation.y = a;
      root.add(toe);
    }
  }
  return { root, body };
}

// ------------------------------------------------------------------- hands

function skinTexture(seed: number, base = '#d6a184'): THREE.CanvasTexture {
  return canvasTexture(256, 256, seed, (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) {
      const warm = r() < 0.5;
      ctx.fillStyle = warm ? `rgba(196,108,90,${0.04 + r() * 0.06})` : `rgba(240,205,180,${0.04 + r() * 0.07})`;
      ctx.beginPath();
      ctx.arc(r() * w, r() * h, 1 + r() * 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(120,64,52,0.22)';
    for (let k = 0; k < 26; k++) {
      ctx.lineWidth = 0.6 + r();
      ctx.beginPath();
      const y = r() * h;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 30, w * 0.6, y + (r() - 0.5) * 30, w, y + (r() - 0.5) * 20);
      ctx.stroke();
    }
  }, true);
}

function knitTexture(seed: number, base: string, rib: string): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, seed, (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) {
      for (let y = 0; y < h; y += 6) {
        ctx.fillStyle = r() < 0.5 ? rib : 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.ellipse(x + 2, y + 3, 2.2, 3.3, 0.35, 0, Math.PI * 2);
        ctx.ellipse(x + 6, y + 3, 2.2, 3.3, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, true);
  t.repeat.set(3, 2);
  return t;
}

function capsuleAlong(radius: number, len: number, mat: THREE.Material, from: THREE.Vector3, dir: THREE.Vector3, name: string): THREE.Mesh {
  const g = new THREE.CapsuleGeometry(radius, len, 6, 14);
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  const d = dir.clone().normalize();
  m.position.copy(from).addScaledVector(d, len / 2 + radius * 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  return m;
}

/** The left hand palm-up with forearm and sleeve; returns the group and the local point where a bird can stand. */
export function makeSeedHand(seed: number): { root: THREE.Group; perch: THREE.Object3D; seeds: THREE.Object3D } {
  const root = new THREE.Group();
  root.name = 'StandinSeedHand';
  root.userData.sketchKind = 'subject';
  const skin = new THREE.MeshStandardMaterial({ map: skinTexture(seed), roughness: 0.62, name: 'skin' });
  // palm: a cupped, flattened ellipsoid; fingers toward -z, wrist at +z
  const pg = new THREE.SphereGeometry(1, 40, 24);
  const pp = pg.getAttribute('position');
  for (let i = 0; i < pp.count; i++) {
    let x = pp.getX(i) * 0.043;
    let y = pp.getY(i) * 0.016;
    let z = pp.getZ(i) * 0.05;
    y += (x * x + z * z) * 4.2; // cupped
    if (z > 0) x *= 1 - z * 2.2; // narrower toward the wrist
    pp.setXYZ(i, x, y, z);
  }
  pg.computeVertexNormals();
  const palm = new THREE.Mesh(pg, skin);
  palm.name = 'palm';
  root.add(palm);
  const fingers: Array<[number, number, number]> = [
    [-0.027, 0.06, 0.0],
    [-0.009, 0.068, 0.03],
    [0.009, 0.064, 0.06],
    [0.025, 0.052, 0.09],
  ];
  fingers.forEach(([x, len, splay], i) => {
    const base = new THREE.Vector3(x, 0.006, -0.042);
    const dir = new THREE.Vector3(splay * 0.6 - 0.05, 0.24, -1);
    const f = capsuleAlong(0.0088 - i * 0.0004, len - 0.016, skin, base, dir, `finger${i}`);
    root.add(f);
  });
  const thumb = capsuleAlong(0.0105, 0.038, skin, new THREE.Vector3(0.04, 0.004, 0.012), new THREE.Vector3(1, 0.42, -0.75), 'thumb');
  root.add(thumb);
  // forearm and sleeve, toward the viewer and down
  const armDir = new THREE.Vector3(-0.15, -0.42, 1).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.027, 0.26, 24), skin);
  arm.name = 'forearm';
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), armDir);
  arm.position.set(0, -0.004, 0.035).addScaledVector(armDir, 0.13);
  root.add(arm);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.054, 0.3, 28, 1, true), new THREE.MeshStandardMaterial({ map: knitTexture(seed + 5, '#7d8a5c', 'rgba(60,70,40,0.5)'), roughness: 0.95, side: THREE.DoubleSide, name: 'sleeve' }));
  sleeve.name = 'sleeve';
  sleeve.quaternion.copy(arm.quaternion);
  sleeve.position.set(0, -0.004, 0.035).addScaledVector(armDir, 0.25);
  root.add(sleeve);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.008, 10, 28), sleeve.material);
  cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), armDir);
  cuff.position.set(0, -0.004, 0.035).addScaledVector(armDir, 0.1);
  root.add(cuff);
  // seeds on the palm: black-oil sunflower and pale millet
  const seeds = new THREE.Group();
  seeds.name = 'Seeds';
  const r = rng(seed + 77);
  const sunG = new THREE.SphereGeometry(1, 10, 7);
  sunG.scale(0.0042, 0.0022, 0.0075);
  planarUV(sunG);
  const milG = new THREE.SphereGeometry(0.0021, 8, 6);
  const sunTex = canvasTexture(64, 32, seed + 9, (ctx, rr, w, h) => {
    ctx.fillStyle = '#1e1d1f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8c8a86';
    for (let k = 0; k < 6; k++) {
      ctx.lineWidth = 1 + rr() * 1.5;
      const y = (k + 0.5) * (h / 6);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (rr() - 0.5) * 3);
      ctx.stroke();
    }
  });
  const sunM = new THREE.InstancedMesh(sunG, new THREE.MeshStandardMaterial({ map: sunTex, roughness: 0.4, name: 'seed.sunflower' }), 44);
  const milM = new THREE.InstancedMesh(milG, new THREE.MeshStandardMaterial({ color: '#e0c98f', roughness: 0.55, name: 'seed.millet' }), 70);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3(1, 1, 1);
  const place = (im: THREE.InstancedMesh, n: number, lift: number) => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 0.026;
      const x = Math.cos(a) * d * 1.1;
      const z = Math.sin(a) * d - 0.004;
      const y = 0.0 + (x * x + z * z) * 4.2 + lift + (0.026 - d) * 0.35;
      v.set(x, y, z);
      e.set((r() - 0.5) * 0.9, r() * Math.PI * 2, (r() - 0.5) * 0.9);
      q.setFromEuler(e);
      im.setMatrixAt(i, m4.compose(v, q, sc));
    }
    im.instanceMatrix.needsUpdate = true;
  };
  place(milM, 70, 0.0035);
  place(sunM, 44, 0.006);
  seeds.add(milM, sunM);
  seeds.position.y = 0.012;
  root.add(seeds);
  const perch = new THREE.Object3D();
  perch.name = 'Perch_0';
  perch.position.set(-0.002, 0.03, -0.083);
  root.add(perch);
  return { root, perch, seeds };
}

function avianMockTexture(seed: number): THREE.CanvasTexture {
  const t = canvasTexture(600, 1300, seed, (ctx, r, w, h) => {
    ctx.fillStyle = '#f7f3ea';
    ctx.fillRect(0, 0, w, h);
    // header: a little bird mark and pills (shapes only: the real app draws its own type)
    ctx.fillStyle = '#20324a';
    ctx.beginPath();
    ctx.ellipse(58, 70, 22, 16, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(76, 62);
    ctx.lineTo(96, 58);
    ctx.lineTo(78, 72);
    ctx.fill();
    ctx.fillStyle = '#1f2a3a';
    roundRect(ctx, 96, 52, 150, 34, 17);
    ctx.fillStyle = '#e45d3a';
    ctx.beginPath();
    ctx.arc(540, 68, 18, 0, Math.PI * 2);
    ctx.fill();
    // a post: avatar, name, the drawing, actions, caption
    const card = (y0: number, hue: string) => {
      ctx.fillStyle = '#c9d4e2';
      ctx.beginPath();
      ctx.arc(60, y0 + 30, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2a2f38';
      roundRect(ctx, 100, y0 + 14, 180, 16, 8);
      ctx.fillStyle = '#9aa3ad';
      roundRect(ctx, 100, y0 + 38, 120, 12, 6);
      // the photo: paper with a pencil bird
      ctx.fillStyle = '#efe7d8';
      ctx.fillRect(0, y0 + 70, w, 560);
      ctx.strokeStyle = 'rgba(70,64,60,0.55)';
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 160; k++) {
        const x = 120 + r() * 360;
        const y = y0 + 140 + r() * 420;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 14, y - 22);
        ctx.stroke();
      }
      ctx.fillStyle = hue;
      ctx.beginPath();
      ctx.ellipse(310, y0 + 360, 120, 86, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(408, y0 + 288, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(424, y0 + 278, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(456, y0 + 284);
      ctx.lineTo(486, y0 + 292);
      ctx.lineTo(456, y0 + 300);
      ctx.fill();
      ctx.strokeStyle = '#4a3a2c';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(110, y0 + 470);
      ctx.lineTo(520, y0 + 440);
      ctx.stroke();
      // actions
      ctx.fillStyle = '#e04a3c';
      heart(ctx, 52, y0 + 676, 15);
      ctx.strokeStyle = '#2a2f38';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(116, y0 + 676, 15, 0.3, Math.PI * 2 - 0.3);
      ctx.stroke();
      ctx.fillStyle = '#2a2f38';
      roundRect(ctx, 30, y0 + 716, 380, 14, 7);
      ctx.fillStyle = '#8b939c';
      roundRect(ctx, 30, y0 + 742, 300, 12, 6);
    };
    card(120, '#6d7580');
    card(900, '#c8392d');
    // tab bar
    ctx.fillStyle = '#efe9dd';
    ctx.fillRect(0, h - 110, w, 110);
    ctx.fillStyle = '#20324a';
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.arc(60 + k * 120, h - 55, k === 2 ? 26 : 14, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.fill();
}
function heart(ctx: Ctx, x: number, y: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.3, x, y - s * 0.4);
  ctx.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
  ctx.fill();
}

/** The right hand holding the phone (its screen faces local +z), the thumb over the screen. */
export function makePhoneHand(seed: number): { root: THREE.Group; screen: THREE.Mesh } {
  const root = new THREE.Group();
  root.name = 'StandinPhoneHand';
  root.userData.sketchKind = 'subject';
  const phone = new THREE.Group();
  phone.name = 'phone';
  root.add(phone);
  const caseMat = new THREE.MeshStandardMaterial({ color: '#2d333d', roughness: 0.38, name: 'phone.case' });
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.072, 0.152, 0.0085, 4, 0.006), caseMat);
  body.name = 'phoneBody';
  phone.add(body);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.0655, 0.1445), new THREE.MeshBasicMaterial({ map: avianMockTexture(seed), name: 'phone.screen' }));
  screen.name = 'Screen';
  screen.userData.screen = true;
  screen.position.z = 0.00435;
  phone.add(screen);
  const skin = new THREE.MeshStandardMaterial({ map: skinTexture(seed + 3, '#d39d80'), roughness: 0.62, name: 'skin.r' });
  // palm behind the lower right of the phone
  const pg = new THREE.SphereGeometry(1, 32, 20);
  pg.scale(0.042, 0.05, 0.02);
  const palm = new THREE.Mesh(pg, skin);
  palm.position.set(0.012, -0.05, -0.022);
  palm.rotation.z = -0.35;
  root.add(palm);
  // fingertips round the left edge
  for (let i = 0; i < 3; i++) {
    const f = capsuleAlong(0.0078, 0.03, skin, new THREE.Vector3(-0.006, -0.012 - i * 0.021, -0.012), new THREE.Vector3(-1, -0.12, 0.5), `fingertip${i}`);
    root.add(f);
  }
  // thumb over the lower right of the screen
  const thumb = capsuleAlong(0.0095, 0.042, skin, new THREE.Vector3(0.045, -0.072, 0.008), new THREE.Vector3(-0.72, 0.62, 0.18), 'thumb.r');
  root.add(thumb);
  // wrist and forearm, down and toward the viewer
  const armDir = new THREE.Vector3(0.35, -0.9, 0.55).normalize();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.026, 0.24, 22), skin);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), armDir);
  arm.position.set(0.02, -0.085, -0.02).addScaledVector(armDir, 0.11);
  root.add(arm);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.052, 0.26, 26, 1, true), new THREE.MeshStandardMaterial({ map: knitTexture(seed + 6, '#7d8a5c', 'rgba(60,70,40,0.5)'), roughness: 0.95, side: THREE.DoubleSide, name: 'sleeve.r' }));
  sleeve.quaternion.copy(arm.quaternion);
  sleeve.position.set(0.02, -0.085, -0.02).addScaledVector(armDir, 0.24);
  root.add(sleeve);
  return { root, screen };
}

// -------------------------------------------------------------------- yard

function barkTexture(seed: number): THREE.CanvasTexture {
  const t = canvasTexture(256, 512, seed, (ctx, r, w, h) => {
    ctx.fillStyle = '#6b5a4a';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 700; k++) {
      const x = r() * w;
      ctx.strokeStyle = r() < 0.55 ? `rgba(40,30,24,${0.25 + r() * 0.4})` : `rgba(170,158,140,${0.2 + r() * 0.3})`;
      ctx.lineWidth = 1 + r() * 3;
      const y = r() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + (r() - 0.5) * 8, y + 20, x + (r() - 0.5) * 8, y + 40, x + (r() - 0.5) * 6, y + 30 + r() * 60);
      ctx.stroke();
    }
  }, true);
  t.repeat.set(1, 3);
  return t;
}

function woodTexture(seed: number): THREE.CanvasTexture {
  return canvasTexture(128, 512, seed, (ctx, r, w, h) => {
    ctx.fillStyle = '#a59a88';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) {
      const x = r() * w;
      ctx.strokeStyle = r() < 0.6 ? `rgba(80,70,60,${0.2 + r() * 0.3})` : `rgba(220,212,196,${0.2 + r() * 0.3})`;
      ctx.lineWidth = 0.6 + r() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (r() - 0.5) * 10, h * 0.3, x + (r() - 0.5) * 10, h * 0.6, x + (r() - 0.5) * 6, h);
      ctx.stroke();
    }
  }, true);
}

function grassTexture(seed: number): THREE.CanvasTexture {
  const t = canvasTexture(512, 512, seed, (ctx, r, w, h) => {
    ctx.fillStyle = '#7f8f52';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 140; k++) {
      ctx.fillStyle = r() < 0.5 ? `rgba(150,132,80,${0.15 + r() * 0.2})` : `rgba(70,98,48,${0.15 + r() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 10 + r() * 40, 6 + r() * 20, r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let k = 0; k < 6000; k++) {
      const x = r() * w;
      const y = r() * h;
      ctx.strokeStyle = r() < 0.5 ? `rgba(60,84,40,${0.3 + r() * 0.4})` : `rgba(176,184,112,${0.25 + r() * 0.35})`;
      ctx.lineWidth = 0.8 + r();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 4, y - 4 - r() * 8);
      ctx.stroke();
    }
  }, true);
  t.repeat.set(14, 14);
  return t;
}

function leafTexture(seed: number, base: string): THREE.CanvasTexture {
  const t = canvasTexture(256, 256, seed, (ctx, r, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 1400; k++) {
      ctx.fillStyle = r() < 0.5 ? `rgba(30,52,26,${0.25 + r() * 0.35})` : `rgba(160,180,96,${0.2 + r() * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 3 + r() * 5, 1.5 + r() * 2.5, r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, true);
  t.repeat.set(2, 2);
  return t;
}

function tube(points: Array<[number, number, number]>, r0: number, r1: number, mat: THREE.Material, name: string): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const g = new THREE.TubeGeometry(curve, Math.max(8, points.length * 8), 1, 10, false);
  // taper along the length
  const pos = g.getAttribute('position');
  const nSeg = Math.max(8, points.length * 8);
  const ring = 11;
  const c = new THREE.Vector3();
  for (let i = 0; i <= nSeg; i++) {
    curve.getPointAt(i / nSeg, c);
    const rad = r0 + (r1 - r0) * (i / nSeg);
    for (let j = 0; j < ring; j++) {
      const k = i * ring + j;
      if (k >= pos.count) break;
      pos.setXYZ(k, c.x + (pos.getX(k) - c.x) * rad, c.y + (pos.getY(k) - c.y) * rad, c.z + (pos.getZ(k) - c.z) * rad);
    }
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  return m;
}

export function makeTree(seed: number): { root: THREE.Group; perches: THREE.Vector3[] } {
  const root = new THREE.Group();
  root.name = 'StandinTree';
  const bark = new THREE.MeshStandardMaterial({ map: barkTexture(seed), roughness: 0.92, name: 'bark' });
  root.add(tube([[1.1, -0.05, -3.3], [1.05, 0.8, -3.25], [1.12, 1.6, -3.3], [1.0, 2.6, -3.35], [1.05, 3.4, -3.4]], 0.11, 0.05, bark, 'trunk'));
  // a long low branch reaching toward the viewer and left: the main perch
  root.add(tube([[1.06, 1.45, -3.28], [0.6, 1.58, -3.0], [0.0, 1.66, -2.7], [-0.6, 1.7, -2.45], [-1.0, 1.78, -2.35]], 0.045, 0.012, bark, 'branchLow'));
  root.add(tube([[0.3, 1.63, -2.86], [0.15, 1.85, -2.6], [0.05, 2.05, -2.45]], 0.014, 0.006, bark, 'twigA'));
  root.add(tube([[-0.45, 1.69, -2.5], [-0.55, 1.6, -2.25], [-0.75, 1.55, -2.1]], 0.012, 0.005, bark, 'twigB'));
  root.add(tube([[1.05, 2.1, -3.32], [1.5, 2.35, -3.0], [2.0, 2.45, -2.8], [2.4, 2.7, -2.7]], 0.04, 0.012, bark, 'branchHigh'));
  root.add(tube([[1.04, 2.6, -3.36], [0.6, 2.95, -3.5], [0.1, 3.1, -3.6]], 0.035, 0.01, bark, 'branchTop'));
  // a few leafy clumps (early spring)
  const leaf = new THREE.MeshStandardMaterial({ map: leafTexture(seed + 1, '#5f7a3c'), roughness: 0.85, name: 'leaves' });
  const r = rng(seed + 9);
  const clumpG = new THREE.IcosahedronGeometry(1, 2);
  for (const [x, y, z, s] of [[1.9, 2.75, -2.9, 0.45], [2.4, 2.95, -2.7, 0.35], [0.4, 3.3, -3.6, 0.55], [1.2, 3.6, -3.5, 0.6], [-0.2, 3.1, -3.5, 0.4]] as Array<[number, number, number, number]>) {
    const m = new THREE.Mesh(clumpG, leaf);
    m.position.set(x, y, z);
    m.scale.set(s * (0.9 + r() * 0.3), s * (0.7 + r() * 0.2), s * (0.9 + r() * 0.3));
    m.rotation.set(r(), r() * 3, r());
    root.add(m);
  }
  return { root, perches: [new THREE.Vector3(-0.15, 1.69, -2.63), new THREE.Vector3(0.62, 1.6, -3.0)] };
}

export function makeFence(seed: number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'StandinFence';
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture(seed), roughness: 0.9, name: 'wood' });
  const n = 92;
  const picketG = new THREE.BoxGeometry(0.085, 1.05, 0.022);
  // pointed tops
  const pp = picketG.getAttribute('position');
  for (let i = 0; i < pp.count; i++) if (pp.getY(i) > 0.5 && Math.abs(pp.getX(i)) > 0.01) pp.setY(i, 0.47);
  picketG.computeVertexNormals();
  const pickets = new THREE.InstancedMesh(picketG, wood, n);
  const r = rng(seed);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const x = -6 + i * 0.13;
    e.set((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.04);
    q.setFromEuler(e);
    pickets.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 0.52 + (r() - 0.5) * 0.02, -4.0), q, new THREE.Vector3(1, 1, 1)));
  }
  pickets.instanceMatrix.needsUpdate = true;
  root.add(pickets);
  for (const y of [0.25, 0.8]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(12, 0.07, 0.035), wood);
    rail.position.set(0, y, -4.035);
    root.add(rail);
  }
  return root;
}

export function makeGround(seed: number): THREE.Group {
  const root = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80, 1, 1), new THREE.MeshStandardMaterial({ map: grassTexture(seed), roughness: 1, name: 'grass' }));
  ground.geometry.rotateX(-Math.PI / 2);
  ground.name = 'ground';
  root.add(ground);
  // tufts along the fence and around the tree
  const tuftG = new THREE.ConeGeometry(0.05, 0.22, 5, 1, true);
  tuftG.translate(0, 0.11, 0);
  const tufts = new THREE.InstancedMesh(tuftG, new THREE.MeshStandardMaterial({ color: '#7a8f48', roughness: 1, side: THREE.DoubleSide, name: 'tuft' }), 140);
  const r = rng(seed + 3);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 140; i++) {
    const nearFence = i < 100;
    const x = nearFence ? -6 + r() * 12 : 0.6 + (r() - 0.5) * 1.4;
    const z = nearFence ? -3.85 + r() * 0.3 : -3.3 + (r() - 0.5) * 1.2;
    const s = 0.6 + r() * 0.9;
    m4.makeScale(s, s * (0.7 + r() * 0.8), s);
    m4.setPosition(x, 0, z);
    tufts.setMatrixAt(i, m4);
  }
  tufts.instanceMatrix.needsUpdate = true;
  root.add(tufts);
  // hedges beyond the fence
  const hedgeG = new THREE.IcosahedronGeometry(1, 3);
  const hedge = new THREE.InstancedMesh(hedgeG, new THREE.MeshStandardMaterial({ map: leafTexture(seed + 4, '#4f6a36'), roughness: 0.9, name: 'hedge' }), 16);
  for (let i = 0; i < 16; i++) {
    const s = 0.7 + r() * 0.5;
    m4.makeScale(s * 1.2, s, s);
    m4.setPosition(-7 + i * 0.95 + r() * 0.3, s * 0.65, -5.6 - r() * 0.5);
    hedge.setMatrixAt(i, m4);
  }
  hedge.instanceMatrix.needsUpdate = true;
  root.add(hedge);
  return root;
}

export function makeDistance(seed: number): THREE.Group {
  const root = new THREE.Group();
  root.name = 'StandinDistance';
  root.userData.sketchKind = 'far';
  const r = rng(seed);
  const trunkM = new THREE.MeshStandardMaterial({ color: '#6b5d50', roughness: 1, name: 'far.trunk' });
  const crownM = new THREE.MeshStandardMaterial({ map: leafTexture(seed + 2, '#4e6a3e'), roughness: 1, name: 'far.crown' });
  const pineM = new THREE.MeshStandardMaterial({ map: leafTexture(seed + 3, '#3e5a40'), roughness: 1, name: 'far.pine' });
  for (let i = 0; i < 16; i++) {
    const x = -26 + i * 3.4 + (r() - 0.5) * 2;
    const z = -16 - r() * 18;
    const pine = r() < 0.45;
    const hgt = 5 + r() * 6;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, hgt * 0.5, 7), trunkM);
    trunk.position.set(x, hgt * 0.25, z);
    root.add(trunk);
    if (pine) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(hgt * 0.22, hgt * 0.8, 9), pineM);
      c.position.set(x, hgt * 0.62, z);
      root.add(c);
    } else {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(hgt * 0.28, 1), crownM);
      c.scale.set(1.1, 0.85, 1);
      c.position.set(x, hgt * 0.62, z);
      root.add(c);
    }
  }
  // a house across the field
  const wall = new THREE.MeshStandardMaterial({ color: '#d8d0c0', roughness: 1, name: 'far.wall' });
  const roof = new THREE.MeshStandardMaterial({ color: '#7d4a3c', roughness: 1, name: 'far.roof' });
  const house = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(6, 3.2, 5), wall);
  box.position.y = 1.6;
  const rf = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 3.8, 2.2, 4, 1), roof);
  rf.rotation.y = Math.PI / 4;
  rf.scale.set(1.05, 1, 0.9);
  rf.position.y = 4.3;
  house.add(box, rf);
  house.position.set(9, 0, -24);
  house.rotation.y = -0.35;
  root.add(house);
  return root;
}

export interface Standins {
  scene: THREE.Group;
  birds: StandinBird[];
  handBird: StandinBird;
  seedHand: THREE.Group;
  phoneHand: THREE.Group;
  screen: THREE.Mesh;
  /** Move the parts a little over time (birds turn, hands breathe) to check that strokes hold still on moving things. */
  update(t: number): void;
}

/** The whole stand-in scene, laid out as in the doc. Kinds are set in userData (subject / yard / far). */
export function buildStandins(): Standins {
  const scene = new THREE.Group();
  scene.name = 'Standins';
  const yard = new THREE.Group();
  yard.userData.sketchKind = 'yard';
  scene.add(yard);
  yard.add(makeGround(11));
  yard.add(makeFence(12));
  const tree = makeTree(13);
  yard.add(tree.root);
  scene.add(makeDistance(14));

  const seed = makeSeedHand(21);
  seed.root.position.set(-0.13, 1.28, -0.42);
  seed.root.rotation.set(0.18, 0.42, -0.12);
  scene.add(seed.root);
  const phone = makePhoneHand(22);
  phone.root.position.set(0.17, 1.3, -0.33);
  phone.root.lookAt(0, 1.6, 0);
  phone.root.rotateZ(0.08);
  scene.add(phone.root);

  const handBird = makeBird(PALETTES.chickadee!, 31);
  seed.perch.add(handBird.root);
  handBird.root.rotation.y = -1.35;
  const birds: StandinBird[] = [handBird];
  const b2 = makeBird(PALETTES.cardinal!, 32);
  b2.root.position.copy(tree.perches[0]!);
  b2.root.rotation.y = 0.9;
  b2.root.userData.sketchKind = 'subject';
  scene.add(b2.root);
  birds.push(b2);
  const b3 = makeBird(PALETTES.goldfinch!, 33);
  b3.root.position.copy(tree.perches[1]!);
  b3.root.rotation.y = -0.8;
  scene.add(b3.root);
  birds.push(b3);
  const b4 = makeBird(PALETTES.bluebird!, 34);
  b4.root.position.set(-1.1, 1.08, -4.02);
  b4.root.rotation.y = 0.5;
  scene.add(b4.root);
  birds.push(b4);
  const b5 = makeBird(PALETTES.sparrow!, 35);
  b5.root.position.set(1.6, 0.0, -2.2);
  b5.root.rotation.y = -1.9;
  scene.add(b5.root);
  birds.push(b5);

  const seedBase = seed.root.position.clone();
  const phoneBase = phone.root.position.clone();
  return {
    scene,
    birds,
    handBird,
    seedHand: seed.root,
    phoneHand: phone.root,
    screen: phone.screen,
    update(t: number) {
      // the bird on the hand looks about; the others shift now and then
      handBird.body.rotation.y = Math.sin(t * 0.7) * 0.45 + Math.sin(t * 1.9) * 0.1;
      handBird.body.rotation.x = Math.sin(t * 1.3) * 0.08;
      for (let i = 1; i < birds.length; i++) birds[i]!.body.rotation.y = Math.sin(t * 0.5 + i * 1.7) * 0.35;
      // breathing hands
      seed.root.position.set(seedBase.x + Math.sin(t * 0.9) * 0.002, seedBase.y + Math.sin(t * 1.3) * 0.0015, seedBase.z);
      phone.root.position.set(phoneBase.x, phoneBase.y + Math.sin(t * 1.1 + 1) * 0.0012, phoneBase.z);
    },
  };
}
