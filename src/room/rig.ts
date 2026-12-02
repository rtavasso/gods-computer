// Where things stand in God's room, and how it is lit. Positions are in
// three.js coordinates (metres, Y up). The room's models are built by
// blender/*.py in Blender's Z-up coordinates; LAYOUT repeats the numbers of
// blender/layout.py that the cutscene needs, converted with b(), and a unit
// test checks the two files agree.

export type V3 = readonly [number, number, number];

/** Blender (x, y, z), Z up -> three.js (x, y, z), Y up. */
export function b(x: number, y: number, z: number): V3 {
  return [x, z, -y];
}

/** Values copied from blender/layout.py (Blender coordinates). */
export const BLENDER_LAYOUT = {
  SCREEN_CENTER: [0.2, 1.905, 1.06],
  SCREEN_W: 0.34,
  SCREEN_H: 0.255,
  GOD_ROOT: [0.2, 1.22, 0.0],
  DOOR_HINGE: [2.01, -1.885, 0.0],
  MOM_POS: [1.78, -1.475, 1.12],
} as const;

const L = BLENDER_LAYOUT;
export const SCREEN = {
  center: b(L.SCREEN_CENTER[0], L.SCREEN_CENTER[1], L.SCREEN_CENTER[2]),
  w: L.SCREEN_W,
  h: L.SCREEN_H,
  /** The glass faces -Y in Blender, which is +Z here. */
  normal: [0, 0, 1] as V3,
};
export const GOD_ROOT = b(L.GOD_ROOT[0], L.GOD_ROOT[1], L.GOD_ROOT[2]);
export const GOD_HEAD: V3 = [GOD_ROOT[0], 1.29, GOD_ROOT[2] + 0.02];
export const DOOR_HINGE = b(L.DOOR_HINGE[0], L.DOOR_HINGE[1], L.DOOR_HINGE[2]);
export const DOOR_CENTER: V3 = [2.02, 1.02, 1.475];
export const MOM_POS = b(L.MOM_POS[0], L.MOM_POS[1], L.MOM_POS[2]);
/** Mom waits in the hallway this far behind the doorway before she glides in. */
export const MOM_HALL_OFFSET = 0.85;

/** How far God's chair turns to face the door (radians, about Y). */
export const GOD_FACE_DOOR = -2.32;
/** How far the door swings open (radians, about Y; positive swings it into the room). */
export const DOOR_OPEN = 1.72;

export interface PointLightDef {
  readonly name: string;
  readonly type: 'point' | 'dir';
  readonly pos: V3;
  readonly target?: V3;
  readonly color: string;
  /** three.js units: candela for point lights (inverse-square), lux for directional. */
  readonly intensity: number;
}

export const HEMI = { sky: '#a99bd8', ground: '#3a2e48', intensity: 1.35 } as const;

/** The light rig. Each light's intensity is scaled per frame by FrameState.lights[name] (default 1). */
export const LIGHTS: readonly PointLightDef[] = [
  // the monitor's glow on God and the desk; its colour follows what is on screen
  { name: 'monitor', type: 'point', pos: [0.2, 1.08, -1.72], color: '#c8e4ff', intensity: 0.85 },
  // the nightstand lamp's warm pool by the bed
  { name: 'lamp', type: 'point', pos: [-1.73, 0.82, -0.62], color: '#f6d6a8', intensity: 0.55 },
  // the nebula lava lamp on the desk
  { name: 'lava', type: 'point', pos: [-0.43, 1.0, -2.1], color: '#e0408f', intensity: 0.12 },
  // starlight through the window, a cool fill from the north
  { name: 'stars', type: 'dir', pos: [-1.3, 2.4, -4.0], target: [0.4, 0.4, 0.5], color: '#4fb3c8', intensity: 0.35 },
  // Mom's own radiance, at her core (off until the door opens)
  { name: 'mom', type: 'point', pos: [1.6, 1.15, 1.475], color: '#f2d04a', intensity: 2.6 },
  // a little warm spill from the hall through the open doorway
  { name: 'hall', type: 'point', pos: [2.5, 2.2, 1.0], color: '#f6d6a8', intensity: 0.9 },
];
