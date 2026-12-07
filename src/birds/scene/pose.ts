// A tiny pose blender for the models' clips. The birds' `spread` and `grip`
// are single poses (one key), `flap` a looping wingbeat, the hand's `close`
// a 0 … 1 s closing: each is sampled straight from its tracks and blended
// over the rest pose with slerp, so poses and procedural motion (a head
// turning, a peck) layer without an AnimationMixer's bookkeeping.
import * as THREE from 'three';

interface BoneTrack {
  bone: THREE.Object3D;
  interp: THREE.Interpolant;
}

export class ClipSampler {
  readonly duration: number;
  private tracks: BoneTrack[] = [];
  private q = new THREE.Quaternion();

  constructor(clip: THREE.AnimationClip, root: THREE.Object3D) {
    this.duration = clip.duration;
    for (const t of clip.tracks) {
      // only rotations: the rigs animate by turning bones
      const m = /^(.*)\.quaternion$/.exec(t.name);
      if (!m) continue;
      const bone = root.getObjectByName(m[1]!);
      if (!bone) continue;
      this.tracks.push({ bone, interp: (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant() });
    }
  }

  /** The bones this clip moves. */
  bones(): THREE.Object3D[] {
    return this.tracks.map((t) => t.bone);
  }

  /** Blend the clip's pose at `time` over each bone's current rotation by `w`. */
  apply(time: number, w: number): void {
    if (w <= 0) return;
    const tt = this.duration > 0 ? Math.max(0, Math.min(this.duration, time)) : 0;
    for (const t of this.tracks) {
      const v = t.interp.evaluate(tt) as unknown as ArrayLike<number>;
      this.q.set(v[0]!, v[1]!, v[2]!, v[3]!);
      if (w >= 1) t.bone.quaternion.copy(this.q);
      else t.bone.quaternion.slerp(this.q, w);
    }
  }
}

/** Every bone's rest rotation, to start each frame from. */
export class RestPose {
  private bones: THREE.Object3D[] = [];
  private rest: THREE.Quaternion[] = [];
  private pos: THREE.Vector3[] = [];
  private scale: THREE.Vector3[] = [];

  constructor(root: THREE.Object3D) {
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone || /^(root|body|neck|head|jaw|tail.*|wing_.*|sec_.*|pri_.*|leg_.|foot_.|toe_.*|crest.*)$/.test(o.name)) {
        this.bones.push(o);
        this.rest.push(o.quaternion.clone());
        this.pos.push(o.position.clone());
        this.scale.push(o.scale.clone());
      }
    });
  }

  reset(): void {
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i]!;
      b.quaternion.copy(this.rest[i]!);
      b.position.copy(this.pos[i]!);
      b.scale.copy(this.scale[i]!);
    }
  }

  /** The rest scale of a bone (marks scale bones on top of it). */
  restScale(bone: THREE.Object3D): THREE.Vector3 | null {
    const i = this.bones.indexOf(bone);
    return i >= 0 ? this.scale[i]! : null;
  }
}

/** Critically damped approach of `x` to `target` (stiffness k per second). */
export function damp(x: number, target: number, k: number, dt: number): number {
  return target + (x - target) * Math.exp(-k * dt);
}

const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

/** Turn a bone on top of its current rotation (local axes): pitch about X, yaw about Y, roll about Z. */
export function turn(bone: THREE.Object3D | null | undefined, pitch: number, yaw: number, roll = 0): void {
  if (!bone || (pitch === 0 && yaw === 0 && roll === 0)) return;
  tmpE.set(pitch, yaw, roll, 'YXZ');
  tmpQ.setFromEuler(tmpE);
  bone.quaternion.multiply(tmpQ);
}
