/**
 * God's body: one skinned mesh per garment over a skeleton of named joints.
 *
 * The model (blender/god.py) is sculpted in its own pose: arms a little out, elbows a
 * little bent, fingers curled. Its joints rest straight, which is the frame the director
 * poses in, and each joint keeps its modelled rotation as `userData.bind`. bindGod() poses
 * the joints into that modelled pose, binds every skinned mesh to the joints themselves
 * (not to the glTF bones), and puts the joints back at rest, so whatever the director
 * turns, the skin follows.
 *
 * The director moves a handful of joints (Body, Torso, Head, the arms and legs).
 * moveGod() runs after it every frame and does the rest:
 *  - shares the director's turns down the spine (lower back and chest) and neck (neck and head);
 *  - turns the half-joints at the shoulders, elbows, hips and knees by half, which keeps
 *    the volume where a limb bends;
 *  - takes the forearm's twist off the elbow and spreads it from the elbow to the wrist;
 *  - and, while the scene plays, breathes, blinks, moves the eyes, types, and talks.
 * Frozen shots pass `live: false` and get the still, open-eyed version of the same pose.
 */

import * as THREE from 'three';
import type { V3 } from './rig.ts';

export interface GodRig {
  /** Every joint under God, by name. */
  readonly j: ReadonlyMap<string, THREE.Object3D>;
  /** Each joint's modelled (bind) rotation, as a quaternion off its rest. */
  readonly bind: ReadonlyMap<string, THREE.Quaternion>;
  readonly meshes: readonly THREE.SkinnedMesh[];
}

/** What the scene tells God's body each frame besides the director's joints. */
export interface GodMotion {
  /** Seconds, for breathing, blinking and typing. */
  readonly t: number;
  /** False in a frozen shot: no breath, blink, glance or keystroke. */
  readonly live: boolean;
  /** 0..1, how much he is talking (his line is typing out). */
  readonly talk: number;
  /** The director's turn of each joint it moves (Euler XYZ off rest), to read the forearm twist from. */
  readonly rot: (name: string) => V3 | undefined;
}

const SIDES = ['L', 'R'] as const;
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;

const ID = new THREE.Quaternion();
/** Each joint's rest rotation, as exported (bindGod records it). */
const REST = new WeakMap<THREE.Object3D, THREE.Quaternion>();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const e = new THREE.Euler();

function fromEuler(x: number, y: number, z: number, out: THREE.Quaternion): THREE.Quaternion {
  return out.setFromEuler(e.set(x, y, z, 'XYZ'));
}

/** Find God's joints, bind his skin to them, and leave them at rest. Null if the model has no God. */
export function bindGod(scene: THREE.Object3D): GodRig | null {
  const god = scene.getObjectByName('God');
  if (!god) return null;
  const j = new Map<string, THREE.Object3D>();
  const bind = new Map<string, THREE.Quaternion>();
  const meshes: THREE.SkinnedMesh[] = [];
  god.traverse((o) => {
    const sm = o as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) meshes.push(sm);
    else if (!(o as THREE.Mesh).isMesh && !(o as THREE.Bone).isBone && o !== god && o.name) j.set(o.name, o);
  });
  // where each mesh's vertex data sit in the world as loaded: the glTF bind (bone x inverse bind x bind matrix)
  god.updateMatrixWorld(true);
  const dataToWorld = meshes.map((m) => {
    const b0 = m.skeleton.bones[0];
    const inv0 = m.skeleton.boneInverses[0];
    const d = new THREE.Matrix4();
    if (b0 && inv0) d.multiplyMatrices(b0.matrixWorld, inv0).multiply(m.bindMatrix);
    else d.copy(m.matrixWorld);
    return d;
  });
  const rest = new Map<THREE.Object3D, THREE.Quaternion>();
  for (const [name, o] of j) {
    rest.set(o, o.quaternion.clone());
    REST.set(o, o.quaternion.clone());
    const b = o.userData['bind'] as number[] | undefined;
    const q = b ? fromEuler(b[0] ?? 0, b[1] ?? 0, b[2] ?? 0, new THREE.Quaternion()) : new THREE.Quaternion();
    bind.set(name, q);
    o.quaternion.multiply(q);
  }
  god.updateMatrixWorld(true);
  const skeletons = new Map<string, THREE.Skeleton>();
  meshes.forEach((m, mi) => {
    const names = m.skeleton.bones.map((b) => b.name.replace(/^j_/, ''));
    const key = names.join(',');
    let sk = skeletons.get(key);
    if (!sk) {
      const joints = names.map((n) => j.get(n));
      if (joints.some((x) => !x)) {
        console.warn(`[god] ${m.name}: a joint is missing`);
        return;
      }
      // a Skeleton only reads each bone's matrixWorld, so plain joints serve as bones
      sk = new THREE.Skeleton(joints as unknown as THREE.Bone[]);
      skeletons.set(key, sk);
    }
    // the joints now stand in the modelled pose, which is the pose the vertex data were made in
    m.bind(sk, dataToWorld[mi]);
    // the skin moves far from where it was bound (he stands, walks, turns), so never cull it by its bind box
    m.frustumCulled = false;
  });
  for (const [o, q] of rest) o.quaternion.copy(q);
  god.updateMatrixWorld(true);
  return { j, bind, meshes };
}

// ------------------------------------------------------------------ deterministic wobble

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in 0..1. */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i + seed * 57.3) * (1 - u) + hash(i + 1 + seed * 57.3) * u;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 0..1..0 over a blink that starts every few seconds (irregularly), 0 between. */
export function blinkAt(t: number): number {
  // blinks come every 2.5 to 6 s; each closes in 70 ms and opens in 130 ms
  let start = 0;
  for (let k = 0; k < 400 && start <= t; k++) {
    const next = start + 2.5 + 3.5 * hash(k + 0.5);
    if (t < next) break;
    start = next;
  }
  const d = t - start;
  if (start === 0 || d > 0.2) return 0;
  return d < 0.07 ? d / 0.07 : 1 - (d - 0.07) / 0.13;
}

// ------------------------------------------------------------------ the frame

/** The joint's turn off its rest pose, as a quaternion (copied into `out`). */
function turnOf(o: THREE.Object3D, rest: THREE.Quaternion, out: THREE.Quaternion): THREE.Quaternion {
  return out.copy(rest).invert().multiply(o.quaternion);
}

/** Set a joint to its rest turned by q. */
function setTurn(o: THREE.Object3D, rest: THREE.Quaternion, q: THREE.Quaternion): void {
  o.quaternion.copy(rest).multiply(q);
}

function restOf(o: THREE.Object3D): THREE.Quaternion {
  return REST.get(o) ?? ID;
}

/**
 * Give the share `part` of a's turn (which the director set) to its child b, and keep the rest on a.
 * Both turn about the same axis, so together they make the director's whole turn.
 */
function share(a: THREE.Object3D, b: THREE.Object3D, part: number): void {
  const ra = restOf(a);
  const rb = restOf(b);
  turnOf(a, ra, qa);
  qb.copy(ID).slerp(qa, part);
  setTurn(b, rb, qb);
  qb.copy(ID).slerp(qa, 1 - part);
  setTurn(a, ra, qb);
}

/** Turn joint `half` by half of `full`'s turn (they share a parent and a pivot). */
function halfOf(full: THREE.Object3D, half: THREE.Object3D): void {
  turnOf(full, restOf(full), qa);
  qb.copy(ID).slerp(qa, 0.5);
  setTurn(half, restOf(half), qb);
}

/** The director's arm pose for typing: how close is the left arm to it (1 = there). */
const TYPE_ARM: V3 = [0.869, 0, -0.122];
const TYPE_FORE: V3 = [0.897, 1.161, 0];

function closeness(a: V3 | undefined, b: V3, width: number): number {
  if (!a) return 0;
  const d = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  return 1 - smooth(0, width, d);
}

/** Pose everything the director doesn't, for this frame. Call after the director's joints are set. */
export function moveGod(r: GodRig, m: GodMotion): void {
  const J = (n: string): THREE.Object3D | undefined => r.j.get(n);
  const bindTo = (n: string, extra?: THREE.Quaternion): void => {
    const o = J(n);
    if (!o) return;
    const q = qa.copy(r.bind.get(n) ?? ID);
    if (extra) q.multiply(extra);
    setTurn(o, restOf(o), q);
  };
  const add = (n: string, x: number, y: number, z: number): void => {
    const o = J(n);
    if (o) o.quaternion.multiply(fromEuler(x, y, z, qb));
  };
  const t = m.t;
  const live = m.live ? 1 : 0;

  // ---- spine and neck: the director's turn of the torso is shared with the chest; the head's with the neck
  const torso = J('Torso');
  const chest = J('Chest');
  const neck = J('Neck');
  const head = J('Head');
  if (torso && chest) share(torso, chest, 0.45);
  if (head && neck) share(head, neck, 0.4);
  // breath: about 14 a minute, in a little quicker than out; the chest lifts and opens, the
  // shoulders ride up with it, and the neck takes the head back level
  const ph = ((t / 4.3) % 1 + 1) % 1;
  const breath = live * (ph < 0.42 ? smooth(0, 0.42, ph) : 1 - smooth(0.42, 1, ph)) * 2 - live;
  add('Chest', 0.014 * breath, 0, 0);
  add('Neck', -0.01 * breath, 0, 0);
  // he settles in the chair now and then: a slow lean from side to side through the lower back
  const sway = live * (noise1(t * 0.11, 5) - 0.5);
  add('Torso', 0, 0.02 * sway, 0.016 * sway);
  add('Chest', 0, -0.01 * sway, -0.008 * sway);

  // ---- eyes: a glance every second or two (a fast turn, then still); the head follows the eyes
  // a fraction, later and slower; the lids follow the eyes down, rest a little heavy, and blink
  const gaze = (at: number, settleTime: number): [number, number] => {
    const g = Math.floor(at / 1.6);
    const k = smooth(0, settleTime, at - g * 1.6);
    const y = (hash(g + 7.1) - 0.5) * 0.3 * k + (hash(g + 6.1) - 0.5) * 0.3 * (1 - k);
    const p = (hash(g + 9.3) - 0.5) * 0.14 * k + (hash(g + 8.3) - 0.5) * 0.14 * (1 - k);
    return [y * live, p * live];
  };
  const [yaw, pitch] = gaze(t, 0.05);
  const [hyaw, hpitch] = gaze(t - 0.12, 0.45);
  const blink = live * blinkAt(t);

  // the head is never quite still while the scene runs; it nods along when he talks
  const drift = live * (noise1(t * 0.35, 3) - 0.5);
  const words = smooth(0.3, 0.5, noise1(t * 2.3, 6));
  const nod = m.talk * live * Math.sin(t * 4.3) * 0.022 * (0.4 + 0.6 * words);
  add('Head', 0.02 * drift + nod + 0.3 * hpitch, 0.035 * live * (noise1(t * 0.23, 4) - 0.5) + 0.28 * hyaw, 0.015 * drift);

  // ---- jaw: opens and closes with the syllables while he talks, closing between words
  const syll = 0.5 - 0.5 * Math.cos(t * 15.0 + 2.0 * Math.sin(t * 4.7));
  bindTo('Jaw');
  add('Jaw', -0.13 * m.talk * live * (0.2 + 0.8 * syll) * (0.25 + 0.75 * words), 0, 0);

  for (const s of SIDES) {
    bindTo(`Eye${s}`);
    add(`Eye${s}`, pitch, yaw, 0);
    bindTo(`Lid${s}`);
    add(`Lid${s}`, -0.05 + Math.min(0, pitch) * 0.7 - 0.8 * blink, 0, 0);
  }

  // ---- arms: shoulders and elbows keep their volume through the half-joints; the twist moves down the forearm
  const typing = closeness(m.rot('ArmL'), TYPE_ARM, 0.4) * closeness(m.rot('ForearmL'), TYPE_FORE, 0.4);
  for (const s of SIDES) {
    const arm = J(`Arm${s}`);
    const fore = J(`Forearm${s}`);
    const harm = J(`HalfArm${s}`);
    const hfore = J(`HalfForearm${s}`);
    if (fore) {
      const d = m.rot(`Forearm${s}`) ?? [0, 0, 0];
      setTurn(fore, restOf(fore), fromEuler(d[0], 0, d[2], qa));
      const tw = -1.1 * d[1];
      bindTo(`Twist${s}`, fromEuler(0, tw * 0.5, 0, qb));
      bindTo(`Wrist${s}`, fromEuler(0, tw, 0, qb));
    }
    if (arm && harm) halfOf(arm, harm);
    if (fore && hfore) halfOf(fore, hfore);

    // the hand and fingers, from the modelled relaxed curl; typing taps the left hand's fingers
    const sg = s === 'R' ? -1 : 1;
    const keys = s === 'L' ? typing : 0;
    const mouse = s === 'R' ? typing : 0;
    bindTo(`Hand${s}`);
    // the mouse hand drifts as he moves the pointer
    const steer = mouse * live * (noise1(t * 0.9, 12) - 0.5);
    add(`Hand${s}`, -0.25 * keys - 0.12 * mouse + 0.03 * steer, 0.02 * steer, 0.14 * steer);
    FINGERS.forEach((f, k) => {
      let tap = 0;
      if (keys > 0 && live) {
        const n = noise1(t * 7 + k * 3.1, 11 + k);
        tap = smooth(0.55, 0.8, n) * keys;
      }
      let click = 0;
      if (mouse > 0 && live && f === 'Index') {
        const c = (t + 0.4) % 2.9;
        click = (c < 0.12 ? 1 - Math.abs(c - 0.06) / 0.06 : 0) * mouse;
      }
      // on the keys the fingers are a little more curled, and lift before they strike
      const base = 0.18 * keys + 0.1 * mouse;
      const c1 = base + 0.35 * tap + 0.2 * click;
      const c2 = 0.6 * base + 0.25 * tap;
      bindTo(`${f}${s}1`, fromEuler(0, 0, sg * c1, qb));
      bindTo(`${f}${s}2`, fromEuler(0, 0, sg * c2, qb));
    });
    bindTo(`Thumb${s}1`);
    bindTo(`Thumb${s}2`);
  }

  // ---- legs: hips and knees keep their volume; the foot rolls to stay near flat on the floor
  for (const s of SIDES) {
    const th = J(`Thigh${s}`);
    const sh = J(`Shin${s}`);
    const hth = J(`HalfThigh${s}`);
    const hsh = J(`HalfShin${s}`);
    if (th && hth) halfOf(th, hth);
    if (sh && hsh) halfOf(sh, hsh);
    const a = m.rot(`Thigh${s}`)?.[0] ?? 0;
    const b = m.rot(`Shin${s}`)?.[0] ?? 0;
    bindTo(`Foot${s}`);
    add(`Foot${s}`, -0.7 * (a + b), 0, 0);
  }
  // the shirt's front hem lies on both thighs: it takes their average turn, forward onto the lap
  // as he sits, down as he stands, and stays still while they swing against each other in a stride
  const lap = J('Lap');
  const tl = J('ThighL');
  const tr = J('ThighR');
  if (lap && tl && tr) {
    turnOf(tl, restOf(tl), qa);
    turnOf(tr, restOf(tr), qb);
    qa.slerp(qb, 0.5);
    setTurn(lap, restOf(lap), qa);
  }
}
