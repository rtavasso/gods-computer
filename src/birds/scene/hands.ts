// Your two hands. The left holds the seed out, palm up, where the sim puts
// the palm (its drift and your steadying move it); it closes for a seed
// change, sinks out of view at rest, shakes before a twitch. The right holds
// the phone: low at your side with Avian glanceable, brought close to read
// (phone.look), or raised in front of your eyes as a camera (phone.raise).
import * as THREE from 'three';
import { EYE, PALM } from '../numbers.ts';
import { palmPos, type BirdsState } from '../sim/index.ts';
import { ClipSampler, RestPose, damp } from './pose.ts';

const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------ the seed hand

/**
 * These parts catch shadows but cast none: the arms are a metre over the lawn,
 * so their shadows fell far below the hands as loose hatched streaks that read
 * as stray marks, not as an arm's (the seed hand and its sleeve, and the phone
 * with the hand holding it). The seed hand's self-shadow went with it, which
 * also took the shadow-acne stripes off the palm. The seeds and the bird still
 * cast onto the palm.
 */
function noArmShadow(root: THREE.Object3D, parts = /sleeve/i): void {
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || !parts.test(o.name)) return;
    o.userData.shadow = false;
    o.castShadow = false;
    o.receiveShadow = true;
  });
}

export class SeedHand {
  readonly root: THREE.Object3D;
  private close: ClipSampler | null;
  private rest: RestPose;
  private seedsAt: THREE.Object3D | null;
  private piles = new Map<string, THREE.Object3D>();
  private current: string | null = null;
  private out = 0;
  private jitter = new THREE.Vector3();
  /** The wrist, for a sponsor's watch. */
  readonly wrist: THREE.Object3D | null;
  /** Where the hand is drawn relative to the sim's palm (tremor, the drop at rest): a bird on it rides along. */
  readonly shift = new THREE.Vector3();

  constructor(hand: THREE.Group, clips: THREE.AnimationClip[], seeds: THREE.Group | null) {
    // the authored hand stands at the palm's rest point; we move its top node
    this.root = hand.getObjectByName('HandLeft') ?? hand;
    hand.userData.sketchKind = 'subject';
    noArmShadow(hand, /sleeve|handskin/i);
    this.rest = new RestPose(hand);
    const c = clips.find((x) => x.name === 'close');
    this.close = c ? new ClipSampler(c, hand) : null;
    this.seedsAt = hand.getObjectByName('Seeds') ?? null;
    this.wrist = hand.getObjectByName('WristWatch') ?? hand.getObjectByName('Wrist') ?? hand.getObjectByName('wrist') ?? null;
    if (seeds && this.seedsAt) {
      for (const o of [...seeds.children]) {
        const m = /^Seeds_(.+)$/.exec(o.name);
        if (!m) continue;
        o.position.set(0, 0, 0);
        o.visible = false;
        this.seedsAt.add(o);
        this.piles.set(m[1]!, o);
      }
    }
    hand.traverse((o) => {
      o.frustumCulled = false;
    });
  }

  /** Jump to where the state says the hand is, with no easing (a still picture, a sample shown in place). */
  snap(s: BirdsState): void {
    this.out = s.hand.out ? 1 : 0;
  }

  update(s: BirdsState, time: number, dt: number): void {
    const h = s.hand;
    this.out = damp(this.out, h.out ? 1 : 0, 5.5, dt);
    const k = smooth(this.out);
    const p = palmPos(s);
    // tremor before a twitch; the rebound after a held breath shakes too
    const shake = h.tremor * 0.0022 + Math.max(0, -(h.breath ?? 0)) * 0.0016 + Math.min(1, h.fatigue) * 0.0004;
    if (shake > 0) {
      this.jitter.set(Math.sin(time * 61.3) + 0.6 * Math.sin(time * 97.1), Math.sin(time * 53.7 + 1) + 0.6 * Math.sin(time * 89.9), 0).multiplyScalar(shake);
    } else {
      this.jitter.set(0, 0, 0);
    }
    // at rest the hand drops to your side, out of view
    this.root.position.set(
      p[0] + this.jitter.x - (1 - k) * 0.05,
      p[1] + this.jitter.y - (1 - k) * 0.5,
      p[2] + (1 - k) * 0.22,
    );
    this.shift.set(this.root.position.x - p[0], this.root.position.y - p[1], this.root.position.z - p[2]);
    this.root.rotation.set(-(1 - k) * 0.9 + h.vy * 0.002, 0, -h.vx * 0.002);
    this.root.visible = this.out > 0.01;

    this.rest.reset();
    this.close?.apply((1 - h.open) * (this.close.duration || 1), 1);

    // the seed in the palm
    const want = s.seedInHand;
    if (want !== this.current) {
      for (const [id, o] of this.piles) o.visible = id === want;
      this.current = want;
    }
    const pile = this.piles.get(want);
    if (pile) {
      pile.visible = h.open > 0.55;
      const left = want === 'millet' ? 1 : Math.min(1, 0.55 + 0.15 * (s.portions[want] ?? 0));
      // set down into the cupped palm, a little flatter, so its rim meets the
      // skin instead of sitting on it like a cut-out
      const k = 0.7 + 0.3 * left;
      pile.scale.set(k, k * 0.8, k);
      pile.position.y = -0.0025 * k;
    }
  }
}

// ------------------------------------------------------------ the phone hand

/** The screen's frame in its phone's local space: centre, unit right, unit up (as the image reads), unit normal (toward the viewer), size. */
export interface ScreenFrame {
  center: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  normal: THREE.Vector3;
  width: number;
  height: number;
  /**
   * The mesh's v runs up the image (v = 1 at the top), the other way from
   * glTF's convention: a texture on it needs v flipped (see screenUv, uvFlip).
   */
  vUp: boolean;
}

/**
 * Fit the screen's plane from its UVs and its normals. u runs right across the
 * image; v runs down it (glTF) or up it (some exports): the side the mesh's
 * normals face is the front, and v is read whichever way keeps the image
 * unmirrored seen from there.
 */
export function screenFrame(screen: THREE.Mesh, relativeTo: THREE.Object3D): ScreenFrame {
  const g = screen.geometry;
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  screen.updateWorldMatrix(true, false);
  relativeTo.updateWorldMatrix(true, false);
  const toRel = new THREE.Matrix4().copy(relativeTo.matrixWorld).invert().multiply(screen.matrixWorld);
  const P = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(toRel);
  // three vertices spanning the most UV area
  let best = [0, 1, 2];
  let bestA = -1;
  const n = pos.count;
  const step = Math.max(1, Math.floor(n / 24));
  for (let a = 0; a < n; a += step)
    for (let b = a + 1; b < n; b += step)
      for (let c = b + 1; c < n; c += step) {
        const area = Math.abs((uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) - (uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a)));
        if (area > bestA) {
          bestA = area;
          best = [a, b, c];
        }
      }
  const [a, b, c] = best as [number, number, number];
  // pos = O + u X + v Y; solve for X, Y from the two edges
  const du1 = uv.getX(b) - uv.getX(a), dv1 = uv.getY(b) - uv.getY(a);
  const du2 = uv.getX(c) - uv.getX(a), dv2 = uv.getY(c) - uv.getY(a);
  const det = du1 * dv2 - du2 * dv1 || 1e-9;
  const e1 = P(b).sub(P(a));
  const e2 = P(c).sub(P(a));
  const X = e1.clone().multiplyScalar(dv2).addScaledVector(e2, -dv1).divideScalar(det);
  const Y = e2.clone().multiplyScalar(du1).addScaledVector(e1, -du2).divideScalar(det);
  const O = P(a).addScaledVector(X, -uv.getX(a)).addScaledVector(Y, -uv.getY(a));
  const center = O.clone().addScaledVector(X, 0.5).addScaledVector(Y, 0.5);
  const width = X.length();
  const height = Y.length();
  const right = X.normalize();
  const up = Y.normalize().negate();
  let normal = new THREE.Vector3().crossVectors(right, up).normalize();
  // the front: where the mesh's own normals point
  const nrm = g.getAttribute('normal');
  let vUp = false;
  if (nrm) {
    const nm = new THREE.Matrix3().getNormalMatrix(toRel);
    const sum = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < nrm.count; i++) sum.add(v.fromBufferAttribute(nrm, i).applyMatrix3(nm));
    if (sum.lengthSq() > 1e-12 && sum.dot(normal) < 0) {
      vUp = true;
      up.negate();
      normal = new THREE.Vector3().crossVectors(right, up).normalize();
    }
  }
  return { center, right, up, normal, width, height, vUp };
}

/** A UV on the screen to a point in the image (0 … 1 each, y down). */
export function screenUv(frame: ScreenFrame | null, u: number, v: number): { x: number; y: number } {
  return { x: u, y: frame?.vUp ? 1 - v : v };
}

/**
 * Set a texture's v flip for the screen. `rowsDown`: the texture's first row is
 * the image's top at v = 0 (a canvas with flipY off); a render target's first
 * row is the image's bottom.
 */
export function uvFlip(tex: THREE.Texture, frame: ScreenFrame | null, rowsDown: boolean): void {
  const flip = rowsDown === !!frame?.vUp;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, flip ? -1 : 1);
  tex.offset.set(0, flip ? 1 : 0);
  tex.needsUpdate = true;
}

export interface PhonePose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

/**
 * The phone's pose that puts its screen centre at `at` (world), facing `eye`,
 * the image upright (tilted back by `tilt` radians, rolled by `roll`).
 */
export function poseFacing(frame: ScreenFrame, at: THREE.Vector3, eye: THREE.Vector3, roll = 0, tilt = 0): PhonePose {
  const n = new THREE.Vector3().subVectors(eye, at).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const r = new THREE.Vector3().crossVectors(worldUp, n).normalize();
  const u = new THREE.Vector3().crossVectors(n, r).normalize();
  // tilt the screen back about its right axis, then roll about its normal
  if (tilt) {
    const q = new THREE.Quaternion().setFromAxisAngle(r, -tilt);
    n.applyQuaternion(q);
    u.applyQuaternion(q);
  }
  if (roll) {
    const q = new THREE.Quaternion().setFromAxisAngle(n, roll);
    r.applyQuaternion(q);
    u.applyQuaternion(q);
  }
  const W = new THREE.Matrix4().makeBasis(r, u, n);
  const L = new THREE.Matrix4().makeBasis(frame.right, frame.up, frame.normal);
  const R = W.multiply(L.transpose());
  const quat = new THREE.Quaternion().setFromRotationMatrix(R);
  const pos = at.clone().sub(frame.center.clone().applyQuaternion(quat));
  return { pos, quat };
}

/** Where the screen's centre goes, from the eye: yaw (+ right), pitch (+ up), metres away. */
export function fromEye(yawRight: number, pitch: number, dist: number): THREE.Vector3 {
  const e = new THREE.Vector3(EYE[0], EYE[1], EYE[2]);
  const d = new THREE.Vector3(Math.sin(yawRight) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yawRight) * Math.cos(pitch));
  return e.addScaledVector(d, dist);
}

/**
 * How far in front of the eye the raised phone's screen is held, metres, by
 * default; the scene fits it to the window (PhoneHand.fit) so the eye never
 * zooms: the phone moves instead.
 */
export const RAISED_DIST = 0.3;
/** The reading pose: low and to the right of the eye, brought close. */
export const READING_AT = { yaw: 0.2, pitch: -0.56, dist: 0.27 } as const;

export class PhoneHand {
  /** The phone's top node (moved every frame). */
  readonly root: THREE.Object3D;
  readonly screen: THREE.Mesh | null;
  readonly frame: ScreenFrame | null;
  private low: PhonePose;
  private reading: PhonePose | null = null;
  /** Metres from the eye: the raised screen, and the reading pose (set by fit()). */
  raisedDist = RAISED_DIST;
  readingDist: number = READING_AT.dist;
  private eye = new THREE.Vector3(EYE[0], EYE[1], EYE[2]);
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private at = new THREE.Vector3();

  constructor(phone: THREE.Group) {
    this.root = phone.getObjectByName('PhoneHand') ?? phone;
    phone.userData.sketchKind = 'subject';
    noArmShadow(phone, /./);
    // the hand holding the phone faces you and the sky, and its knuckles caught
    // the highlight and went back to bare paper. A matte skin keeps its colour
    // where the light falls.
    phone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const sm = m as THREE.MeshStandardMaterial;
        if (!sm.isMeshStandardMaterial || !/^skin/i.test(sm.name)) continue;
        sm.roughness = 1;
        sm.color.setRGB(0.86, 0.8, 0.78);
      }
    });
    this.screen = (phone.getObjectByName('Screen') as THREE.Mesh | undefined) ?? null;
    if (this.screen) this.screen.userData.screen = true;
    this.root.updateWorldMatrix(true, true);
    this.low = { pos: this.root.position.clone(), quat: this.root.quaternion.clone() };
    // At rest the hand holding the phone sat just under the bottom of the frame,
    // so only its fingertips showed and the phone seemed to float. Held a few
    // centimetres higher, the fingers wrapped round it come into view.
    this.low.pos.y += 0.035;
    this.frame = this.screen ? screenFrame(this.screen, this.root) : null;
    if (this.frame) {
      this.reading = poseFacing(this.frame, fromEye(READING_AT.yaw, READING_AT.pitch, this.readingDist), this.eye, 0.05, 0.1);
    }
    phone.traverse((o) => {
      o.frustumCulled = false;
    });
  }

  /** The reading pose's screen centre (world). */
  readingCenter(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(fromEye(READING_AT.yaw, READING_AT.pitch, this.readingDist));
  }

  /** Hold the phone at these distances from the eye (metres): raised, and brought close to read. */
  fit(raisedDist: number, readingDist: number): void {
    this.raisedDist = raisedDist;
    if (Math.abs(readingDist - this.readingDist) < 1e-4 && this.reading) return;
    this.readingDist = readingDist;
    if (this.frame) this.reading = poseFacing(this.frame, fromEye(READING_AT.yaw, READING_AT.pitch, readingDist), this.eye, 0.05, 0.1);
  }

  /** The screen centre in the world now. */
  screenCenter(out: THREE.Vector3): THREE.Vector3 {
    if (!this.frame) return this.root.getWorldPosition(out);
    this.root.updateWorldMatrix(true, false);
    return out.copy(this.frame.center).applyMatrix4(this.root.matrixWorld);
  }

  /** The screen's four corners in the world (top-left, top-right, bottom-right, bottom-left as the image reads). */
  screenCorners(out: THREE.Vector3[]): THREE.Vector3[] {
    const f = this.frame;
    if (!f) return out;
    this.root.updateWorldMatrix(true, false);
    const hw = f.width / 2;
    const hh = f.height / 2;
    const pts: Array<[number, number]> = [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]];
    for (let i = 0; i < 4; i++) {
      const [x, y] = pts[i]!;
      out[i] = (out[i] ?? new THREE.Vector3()).copy(f.center).addScaledVector(f.right, x).addScaledVector(f.up, y).applyMatrix4(this.root.matrixWorld);
    }
    return out;
  }

  /**
   * raise and look 0 … 1 (eased by the sim). `aim` is a unit vector from the
   * eye toward what the phone is pointed at: raised, the phone is held up in
   * front of the eyes on that line, its screen to you. Shake turns the phone
   * a little. Returns how far the phone is up in front of you (0 … 1).
   */
  update(raise: number, look: number, aim: THREE.Vector3, shakeYaw: number, shakePitch: number, time: number): number {
    const kr = smooth(raise);
    const kl = smooth(look) * (1 - kr);
    const pos = this.v.copy(this.low.pos);
    const q = this.q.copy(this.low.quat);
    if (this.reading && kl > 0) {
      pos.lerp(this.reading.pos, kl);
      q.slerp(this.reading.quat, kl);
    }
    if (this.frame && kr > 0) {
      this.at.copy(this.eye).addScaledVector(aim, this.raisedDist);
      const up = poseFacing(this.frame, this.at, this.eye, -0.015, 0.02);
      pos.lerp(up.pos, kr);
      q.slerp(up.quat, kr);
      // an arc on the way up
      pos.y += Math.sin(Math.PI * kr) * 0.03;
    }
    // a slow hold sway
    pos.x += Math.sin(time * 0.9) * 0.0012;
    pos.y += Math.sin(time * 1.3 + 1) * 0.0012;
    this.root.position.copy(pos);
    this.root.quaternion.copy(q);
    if (kr > 0) {
      this.root.rotateY(shakeYaw * 0.6 * kr);
      this.root.rotateX(shakePitch * 0.6 * kr);
    }
    return Math.max(kr, kl);
  }
}

/** The palm's rest point (for framing). */
export const PALM_REST = new THREE.Vector3(PALM[0], PALM[1], PALM[2]);
