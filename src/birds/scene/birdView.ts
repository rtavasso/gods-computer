// One bird on screen: a clone of its species' model, posed every frame from
// the sim's Bird (where it is, what it's doing) and its individual's marks.
// Poses: `grip` while perched, `spread` by the sim's wings (landing,
// takeoff, balancing), `flap` in flight. On top, by hand: the head turning
// where the sim says it looks, pecks, alert head-ups, a breath, a balance
// wobble when the hand under it moves, legs tucked in flight.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Bird } from '../sim/index.ts';
import type { Mark } from '../contract.ts';
import type { BirdAsset } from './assets.ts';
import { ClipSampler, RestPose, damp, turn } from './pose.ts';

export interface BirdFrame {
  /** Feet, world metres. */
  pos: readonly [number, number, number];
  /** Body yaw in the world. */
  yaw: number;
  /** The hand's velocity under it (cm/s, x right, y up) when on the hand, else 0. */
  handVx: number;
  handVy: number;
  /** Seconds (wall clock) for idle motion. */
  time: number;
  dt: number;
}

/** What marks do to the model: numbers only, so they can be tested. */
export interface MarkLook {
  scale: number;
  /** Plumage colour multiplier (linear RGB). */
  tint: [number, number, number];
  /** Tail length factor. */
  tail: number;
  /** 0 … 1 ruffled feathers. */
  scruff: number;
  /** −1 … 1 crest lowered … raised. */
  crest: number;
  /** Leg band colour, or null. */
  band: string | null;
}

export const BAND_COLORS = ['#c8423a', '#2f6db5', '#3f8f4e', '#e0b53a', '#f1efe8', '#e07b2e'] as const;

export function markLook(marks: readonly Mark[] | undefined): MarkLook {
  const look: MarkLook = { scale: 1, tint: [1, 1, 1], tail: 1, scruff: 0, crest: 0, band: null };
  for (const m of marks ?? []) {
    const v = Number.isFinite(m.v) ? m.v : 0;
    switch (m.kind) {
      case 'size':
        look.scale *= 1 + 0.06 * Math.max(-1, Math.min(1, v));
        break;
      case 'tone': {
        const k = 1 + 0.15 * Math.max(-1, Math.min(1, v));
        look.tint = [look.tint[0] * k, look.tint[1] * k, look.tint[2] * k];
        break;
      }
      case 'warm': {
        const w = Math.max(-1, Math.min(1, v));
        // about ±8° of hue: warmer pushes red up and blue down
        look.tint = [look.tint[0] * (1 + 0.07 * w), look.tint[1] * (1 + 0.01 * w), look.tint[2] * (1 - 0.08 * w)];
        break;
      }
      case 'tail':
        look.tail *= 1 - 0.3 * Math.max(0, Math.min(1, v));
        break;
      case 'scruffy':
        look.scruff = Math.max(look.scruff, Math.max(0, Math.min(1, v)));
        break;
      case 'crest':
        look.crest = Math.max(-1, Math.min(1, v));
        break;
      case 'band':
        look.band = BAND_COLORS[((Math.round(v) % BAND_COLORS.length) + BAND_COLORS.length) % BAND_COLORS.length]!;
        break;
    }
  }
  return look;
}

const tmpV = new THREE.Vector3();

export class BirdView {
  readonly root = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly species: string;
  readonly indiv: string | null;
  private rest: RestPose;
  private grip: ClipSampler | null;
  private spread: ClipSampler | null;
  private flap: ClipSampler | null;
  private flapSeconds: number;
  private bones: Record<string, THREE.Object3D | null>;
  private look: MarkLook;
  private ownMaterials: THREE.Material[] = [];
  private scruffSeeds: Array<[THREE.Object3D, number, number]> = [];
  private band: THREE.Mesh | null = null;
  // smoothed state
  private headYaw = 0;
  private headPitch = 0;
  private wings = 0;
  private flight = 0;
  private flapPhase = 0;
  private bodyPitch = 0;
  private tiltX = 0;
  private tiltZ = 0;
  private last: THREE.Vector3 | null = null;
  private vel = new THREE.Vector3();
  private seed: number;

  constructor(asset: BirdAsset, species: string, indiv: string | null, marks: readonly Mark[] | undefined, seed: number) {
    this.species = species;
    this.indiv = indiv;
    this.seed = seed;
    this.flapPhase = (seed * 0.6180339887) % 1;
    this.model = cloneSkinned(asset.scene);
    this.model.name = `bird-${species}`;
    this.root.add(this.model);
    this.root.userData.sketchKind = 'subject';
    this.flapSeconds = asset.flapSeconds;
    const named = (n: string) => this.model.getObjectByName(n) ?? null;
    this.bones = {
      root: named('root'), body: named('body'), neck: named('neck'), head: named('head'), jaw: named('jaw'), tail: named('tail'),
      wingL: named('wing_L1'), wingR: named('wing_R1'), legL: named('leg_L'), legR: named('leg_R'), footL: named('foot_L'), footR: named('foot_R'),
      crest: named('crest'),
    };
    this.rest = new RestPose(this.model);
    const clip = (n: string) => asset.clips.find((c) => c.name === n);
    const mk = (n: string) => {
      const c = clip(n);
      return c ? new ClipSampler(c, this.model) : null;
    };
    this.grip = mk('grip');
    this.spread = mk('spread');
    this.flap = mk('flap');
    this.look = markLook(marks);

    // per-individual plumage tint: its own material (the renderer turns it into its own pencil)
    const [r, g, b] = this.look.tint;
    if (Math.abs(r - 1) + Math.abs(g - 1) + Math.abs(b - 1) > 0.005) {
      this.model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        const src = m.material as THREE.MeshStandardMaterial;
        if (!src || !(src as THREE.MeshStandardMaterial).color || /eye|beak|leg|foot/i.test(src.name)) return;
        const own = src.clone();
        own.color.setRGB(src.color.r * r, src.color.g * g, src.color.b * b);
        own.name = `${src.name}.${indiv ?? 'x'}`;
        m.material = own;
        this.ownMaterials.push(own);
      });
    }
    // ruffled feathers: a fixed random lift on some wing and tail feathers
    if (this.look.scruff > 0) {
      let i = 0;
      this.model.traverse((o) => {
        if (/^(sec_|tail_|pri_)/.test(o.name) && (i++ * 7 + seed) % 3 === 0) {
          const h = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
          const u = h - Math.floor(h);
          this.scruffSeeds.push([o, (u - 0.5) * 0.5, ((u * 7) % 1) - 0.5]);
        }
      });
    }
    // a leg band
    if (this.look.band && this.bones.legL) {
      const L = 0.004;
      const geo = new THREE.CylinderGeometry(L, L, L * 1.6, 12, 1, true);
      const mat = new THREE.MeshStandardMaterial({ color: this.look.band, roughness: 0.45, side: THREE.DoubleSide });
      mat.name = 'band';
      this.band = new THREE.Mesh(geo, mat);
      this.band.name = 'LegBand';
      // halfway down the leg bone, toward the foot
      const foot = this.bones.footL;
      if (foot) this.band.position.copy(foot.position).multiplyScalar(0.55);
      this.bones.legL.add(this.band);
      this.ownMaterials.push(mat);
    }
    this.model.scale.setScalar(this.look.scale);
    this.model.traverse((o) => {
      o.frustumCulled = false;
    });
  }

  /** Pose for this frame. */
  update(b: Bird, f: BirdFrame): void {
    const dt = Math.max(0, Math.min(0.1, f.dt));
    this.root.position.set(f.pos[0], f.pos[1], f.pos[2]);
    // velocity (for flight pitch)
    const p = this.root.position;
    if (this.last && dt > 0) {
      tmpV.subVectors(p, this.last).divideScalar(dt);
      this.vel.lerp(tmpV, Math.min(1, dt * 10));
      this.last.copy(p);
    } else {
      this.last = p.clone();
    }

    const flying = b.act === 'fly' || (b.flight !== null && b.flight.t > 0 && b.act !== 'land' && b.act !== 'takeoff');
    this.flight = damp(this.flight, flying ? 1 : 0, 9, dt);
    const wantWings = Math.max(b.wings, b.act === 'land' || b.act === 'takeoff' ? 0.9 : 0);
    this.wings = damp(this.wings, wantWings, 14, dt);

    this.rest.reset();
    const bn = this.bones;
    // poses
    this.grip?.apply(0, 1 - this.flight);
    this.spread?.apply(0, Math.min(1, this.wings * (1 - this.flight * 0.6)));
    if (this.flap && this.flight > 0.01) {
      const period = Math.max(0.06, this.flapSeconds);
      // glide a beat now and then on longer flights
      this.flapPhase = (this.flapPhase + dt / period) % 1;
      this.flap.apply(this.flapPhase * this.flap.duration, this.flight);
    }

    // body: facing, flight pitch, a breath, the balance wobble
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const climb = Math.atan2(this.vel.y, Math.max(0.3, speed));
    this.bodyPitch = damp(this.bodyPitch, flying ? 0.5 - climb * 0.4 : 0, 6, dt);
    const hv = Math.hypot(f.handVx, f.handVy);
    // the hand moving under it: lean against it, open the wings a little if it's a lot
    this.tiltX = damp(this.tiltX, Math.max(-0.35, Math.min(0.35, -f.handVy * 0.02)), 8, dt);
    this.tiltZ = damp(this.tiltZ, Math.max(-0.35, Math.min(0.35, f.handVx * 0.02)), 8, dt);
    if (hv > 6 && this.spread) this.spread.apply(0, Math.min(0.5, (hv - 6) * 0.05));
    const breath = Math.sin(f.time * (2.4 + (this.seed % 5) * 0.2) + this.seed) * 0.012;
    this.root.rotation.set(0, f.yaw, 0);
    turn(bn.root, this.bodyPitch + this.tiltX, 0, this.tiltZ);
    if (bn.body) bn.body.scale.y *= 1 + breath;

    // head: where the sim looks, snapping like a bird's (fast, then still)
    let yaw = b.lookYaw;
    let pitch = b.lookPitch;
    let neckDip = 0;
    if (b.act === 'peck') {
      const k = b.actDur > 0 ? Math.max(0, Math.min(1, b.actT / b.actDur)) : 0;
      // down fast, a beat at the seed, back up
      const dip = k < 0.35 ? k / 0.35 : k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      neckDip = dip;
      pitch = -0.2 * dip;
    } else if (b.act === 'headUp') {
      pitch = Math.max(pitch, 0.25);
    }
    this.headYaw = damp(this.headYaw, yaw, 22, dt);
    this.headPitch = damp(this.headPitch, pitch, 22, dt);
    turn(bn.neck, -this.headPitch * 0.35 + neckDip * 0.9, this.headYaw * 0.35, 0);
    turn(bn.head, -this.headPitch * 0.65 + neckDip * 0.45, this.headYaw * 0.65, 0);
    if (b.act === 'peck' && bn.jaw) turn(bn.jaw, neckDip * 0.25, 0, 0);
    if (bn.neck && neckDip > 0) bn.neck.position.z += neckDip * 0.006;

    // tail: flicks on landing and while balancing, fans with the wings
    const flick = b.act === 'balance' ? Math.sin(f.time * 18) * 0.12 : 0;
    turn(bn.tail, -0.15 * this.flight + flick, 0, 0);
    if (bn.tail && this.look.tail !== 1) bn.tail.scale.z *= this.look.tail;

    // legs: tucked back in flight, reaching forward to land
    const tuck = this.flight * (1 - (b.act === 'land' ? 1 : 0));
    const reach = b.act === 'land' ? 1 : 0;
    turn(bn.legL, tuck * 1.2 - reach * 0.4, 0, 0);
    turn(bn.legR, tuck * 1.2 - reach * 0.4, 0, 0);

    // marks on bones
    if (this.look.crest !== 0) {
      if (bn.crest) turn(bn.crest, -this.look.crest * 0.5, 0, 0);
      else if (bn.head) bn.head.scale.y *= 1 + 0.06 * this.look.crest;
    }
    for (const [o, a, c] of this.scruffSeeds) turn(o, a * this.look.scruff * 0.35, 0, c * this.look.scruff * 0.25);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const m of this.ownMaterials) m.dispose();
    this.band?.geometry.dispose();
  }
}
