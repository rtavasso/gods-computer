// Scene 1 beat by beat. Each beat says, for any moment inside it, where the
// camera is, how the door, God and Mom stand, what the monitor shows and
// which dialogue line is up. frameAt() is a pure function of (beat, time,
// screen aspect), so a named shot is exactly reproducible and the room only
// has to apply the state it is given.
import {
  DOOR_CENTER,
  DOOR_OPEN,
  GOD_FACE_DOOR,
  GOD_HEAD,
  GOD_ROOT,
  MOM_HALL_OFFSET,
  MOM_POS,
  SCREEN,
  HOUSE_LIGHTS_OFF,
  type V3,
} from './rig.ts';
import { LINES, type Line, type NewSize } from './script.ts';

export type Ease = 'linear' | 'inOut' | 'in' | 'out' | 'whip' | 'cut';

export interface CamKey {
  readonly t: number;
  readonly pos?: V3;
  readonly look?: V3;
  /** Instead of pos/look: frame the monitor glass so it covers the view, times this distance. */
  readonly cover?: number;
  /** Vertical field of view, degrees, for a landscape screen. */
  readonly fov: number;
  /** Half-width (metres, at the look point) that must stay in view on a narrow screen. */
  readonly fit?: number;
  readonly roll?: number;
  /** How the move INTO this key eases. */
  readonly ease?: Ease;
  /** A control point the move into this key curves toward (a quadratic Bezier), to fly around things. */
  readonly via?: V3;
}

export interface CamState {
  readonly pos: V3;
  readonly look: V3;
  /** Vertical field of view in degrees, already widened for the aspect. */
  readonly fov: number;
  readonly roll: number;
}

/** Node name -> Euler XYZ rotation (radians), three.js axes, relative to the rest pose. */
export type Pose = Record<string, V3>;

export type Sound =
  | 'knock'
  | 'click'
  | 'rustle'
  | 'lock'
  | 'creak'
  | 'choir'
  | 'close'
  | 'whoosh'
  | 'swell'
  // scenes 5 to 7
  | 'rumble'
  | 'step'
  | 'squeak'
  | 'hum'
  | 'nom'
  | 'slam'
  | 'roll'
  | 'gasp';

export interface FrameState {
  beat: number;
  name: string;
  t: number;
  cam: CamState;
  /** 1 = the web page fills the screen, 0 = the 3D room (dissolved with the ordered dither). */
  pageMix: number;
  /** 1 = the live field fills the screen, untouched (the hand-off). */
  endMix: number;
  /** How much of the CRT's extra brightness in the dark room shows (eased out as the camera nears the glass). */
  glow: number;
  /** Time on the web page's own little script (cursor, clicks, scroll). */
  pageT: number;
  /** 0..1, God's cursor going for the tab's close box. */
  pageClose: number;
  monitor: 'page' | 'field';
  door: number;
  lock: number;
  godYaw: number;
  pose: Pose;
  mom: { visible: boolean; offset: number; look: V3 | null };
  /** Multipliers on the rig's lights by name, plus 'gap' for the glow under the door. */
  lights: Record<string, number>;
  monitorTint: string;
  box: { rise: number; line: number | null };
  title: number;
}

export interface Beat {
  readonly name: string;
  /** Shortest length in seconds; a line beat also waits for the player to advance. */
  readonly dur: number;
  readonly line?: number;
  readonly cams: readonly CamKey[];
  readonly sounds?: readonly { t: number; s: Sound }[];
  readonly build: (t: number, f: FrameState) => void;
}

// ------------------------------------------------------------------ easing

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
export function ease(kind: Ease, x: number): number {
  const t = clamp01(x);
  switch (kind) {
    case 'linear':
      return t;
    case 'in':
      return t * t * t;
    case 'out':
      return 1 - (1 - t) ** 3;
    case 'whip':
      return t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2;
    case 'cut':
      return t >= 1 ? 1 : 0;
    default:
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  }
}
/** 0 before a, 1 after b, eased between. */
export const span = (t: number, a: number, b: number, kind: Ease = 'inOut'): number => ease(kind, (t - a) / (b - a));
export const backOut = (x: number): number => {
  const t = clamp01(x);
  const c = 1.4;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

// ------------------------------------------------------------------ poses

const ZERO: V3 = [0, 0, 0];
export const POSE_NODES = ['Torso', 'Head', 'ArmL', 'ArmR', 'ForearmL', 'ForearmR'] as const;

export const POSES = {
  mouse: {
    Torso: [-0.14, 0, 0],
    Head: [-0.1, 0, 0],
    ArmR: [1.01, 0, 0.221],
    ForearmR: [0.8, -1.622, 0],
    ArmL: [0.869, 0, -0.122],
    ForearmL: [0.897, 1.161, 0],
  },
  tug: {
    Torso: [0.04, 0, 0],
    Head: [0.12, 0, 0],
    ArmR: [0.327, 0, 0.115],
    ForearmR: [1.506, -0.662, 0],
    ArmL: [0.324, 0, -0.12],
    ForearmL: [1.503, 0.599, 0],
  },
  upright: {
    Torso: [0.05, 0, 0],
    Head: [0.05, 0, 0],
    ArmR: [0.386, 0, 0.075],
    ForearmR: [1.098, -1.046, 0],
    ArmL: [0.384, 0, -0.073],
    ForearmL: [1.106, 1.086, 0],
  },
  shrug: {
    Torso: [0.03, 0, 0],
    Head: [0.04, 0, 0.2],
    ArmR: [0.352, 0, 0.529],
    ForearmR: [1.534, 1.401, 0],
    ArmL: [0.36, 0, -0.532],
    ForearmL: [1.535, -1.532, 0],
  },
  away: {
    Torso: [0, 0.14, 0],
    Head: [-0.15, 0.7, 0],
    ArmR: [0.391, 0, 0.075],
    ForearmR: [1.097, -1.149, 0],
    ArmL: [0.39, 0, -0.074],
    ForearmL: [1.102, 1.185, 0],
  },
  slump: {
    Torso: [-0.3, 0, 0],
    Head: [-0.32, 0, 0],
    ArmR: [0.15, 0, 0.05],
    ForearmR: [0.35, -0.3, 0],
    ArmL: [0.15, 0, -0.05],
    ForearmL: [0.35, 0.3, 0],
  },
} satisfies Record<string, Pose>;

export type PoseName = keyof typeof POSES;

function blendPose(a: Pose, b: Pose, k: number): Pose {
  const out: Pose = {};
  for (const n of POSE_NODES) {
    const pa = a[n] ?? ZERO;
    const pb = b[n] ?? ZERO;
    out[n] = [lerp(pa[0], pb[0], k), lerp(pa[1], pb[1], k), lerp(pa[2], pb[2], k)];
  }
  return out;
}

function addTo(p: Pose, node: string, d: V3): void {
  const v = p[node] ?? ZERO;
  p[node] = [v[0] + d[0], v[1] + d[1], v[2] + d[2]];
}

function breathe(p: Pose, t: number): void {
  addTo(p, 'Torso', [0.012 * Math.sin(t * 1.7), 0, 0]);
}

// ------------------------------------------------------------------ places and cameras

const S = SCREEN.center;
const M = MOM_POS;
const D = DOOR_CENTER;
const H = GOD_HEAD;
/** Behind God's left shoulder, looking past him at the monitor. */
const OVER_SHOULDER = { pos: [-0.55, 1.55, -0.32] as V3, look: [0.22, 1.0, -1.85] as V3, fov: 52, fit: 0.55 };
/** The same spot, turned to the door. */
const AT_DOOR = { pos: [-0.5, 1.5, -0.27] as V3, look: D, fov: 46, fit: 0.7 };

// ------------------------------------------------------------------ the beats

const MONITOR_PAGE = '#ffd6ee';
export const MONITOR_FIELD = '#7d8fc0';

function boxFor(beats: readonly Beat[], i: number, t: number): { rise: number; line: number | null } {
  const beat = beats[i];
  const prev = i > 0 ? beats[i - 1] : undefined;
  const hasLine = beat?.line !== undefined;
  const prevLine = prev?.line !== undefined;
  if (hasLine) return { rise: prevLine ? 1 : smooth(t / 0.3), line: beat?.line ?? null };
  if (prevLine) return { rise: 1 - smooth(t / 0.25), line: prev?.line ?? null };
  return { rise: 0, line: null };
}

export const BEATS: readonly Beat[] = [
  {
    // FULL SCREEN: A WEB PAGE. About ten seconds to work out what this site is.
    name: 'page',
    dur: 10,
    cams: [{ t: 0, cover: 1, fov: 40 }],
    sounds: [
      { t: 1.9, s: 'click' },
      { t: 3.6, s: 'click' },
      { t: 8.2, s: 'click' },
    ],
    build(t, f) {
      f.pageMix = 1;
      f.pageT = t;
      f.pose = blendPose(POSES.mouse, POSES.mouse, 0);
      addTo(f.pose, 'ArmR', [0, 0, 0.04 * Math.sin(t * 2.6)]);
      addTo(f.pose, 'ForearmR', [0.04 * Math.sin(t * 1.9), 0, 0]);
    },
  },
  {
    // A knock on a door. God freezes.
    name: 'knock',
    dur: 1.5,
    cams: [{ t: 0, cover: 1, fov: 40 }],
    sounds: [
      { t: 0.12, s: 'knock' },
      { t: 0.42, s: 'knock' },
      { t: 0.72, s: 'knock' },
    ],
    build(_t, f) {
      f.pageMix = 1;
      f.pageT = 10;
      f.lights.gap = 1;
    },
  },
  {
    // Mom through the door. The camera pulls back from the monitor, then swivels to the closed door.
    name: 'call',
    dur: 7,
    line: 0,
    cams: [
      { t: 0, cover: 1, fov: 40 },
      { t: 1.8, cover: 1, fov: 40 },
      { t: 4.6, ...OVER_SHOULDER, roll: 0, ease: 'inOut', via: [-0.3, 1.3, -1.55] }, // swing round God's left side
      { t: 5.0, ...OVER_SHOULDER },
      { t: 6.2, ...AT_DOOR, roll: -0.04, ease: 'whip' },
    ],
    sounds: [{ t: 5.0, s: 'whoosh' }],
    build(t, f) {
      f.pageMix = 1 - span(t, 1.3, 1.8, 'linear');
      f.pageT = 10;
      f.lights.gap = 1;
      // God freezes mid-scroll, then his head comes up toward the door
      f.pose = blendPose(POSES.mouse, POSES.mouse, 0);
      addTo(f.pose, 'Head', [0.12 * span(t, 4.4, 5.2), -0.35 * span(t, 5.0, 6.0), 0]);
    },
  },
  {
    // God closes the tab and straightens his clothes in a hurry. The lock turns.
    name: 'panic',
    dur: 3.4,
    cams: [
      { t: 0, ...AT_DOOR, roll: -0.04 },
      { t: 0.45, pos: [1.0, 1.42, -0.55], look: [0.25, 1.05, -1.6], fov: 50, fit: 0.45, ease: 'whip', roll: 0.03 },
      { t: 2.4, pos: [0.95, 1.4, -0.6], look: [0.25, 1.05, -1.6], fov: 50, fit: 0.45, roll: 0.03 },
      { t: 3.0, pos: [0.2, 1.45, -0.55], look: D, fov: 48, fit: 0.6, ease: 'whip', roll: 0 },
    ],
    sounds: [
      { t: 0.35, s: 'whoosh' },
      { t: 0.92, s: 'click' },
      { t: 1.1, s: 'rustle' },
      { t: 1.5, s: 'rustle' },
      { t: 1.9, s: 'rustle' },
      { t: 2.45, s: 'lock' },
      { t: 2.75, s: 'whoosh' },
    ],
    build(t, f) {
      f.pageT = 10;
      f.pageClose = span(t, 0.45, 0.9, 'out');
      f.monitor = t < 0.95 ? 'page' : 'field';
      f.lights.gap = 1;
      f.lock = (Math.PI / 2) * span(t, 2.45, 2.65, 'out');
      const tug = span(t, 0.95, 1.15) * (1 - span(t, 2.1, 2.35));
      f.pose = blendPose(blendPose(POSES.mouse, POSES.tug, tug), POSES.upright, span(t, 2.1, 2.45));
      if (tug > 0) {
        const w = Math.sin(t * 21) * 0.2 * tug;
        addTo(f.pose, 'ArmR', [w, 0, 0]);
        addTo(f.pose, 'ArmL', [-w, 0, 0]);
        addTo(f.pose, 'Torso', [0, 0.06 * Math.sin(t * 11) * tug, 0]);
      }
      addTo(f.pose, 'Head', [0, -0.35 * (1 - span(t, 0.3, 0.6)) - 0.3 * span(t, 2.3, 2.8), 0]);
    },
  },
  {
    // The door opens just as he finishes. Mom in the doorway; God swivels to face her.
    name: 'open',
    dur: 2.6,
    cams: [
      { t: 0, pos: [0.2, 1.45, -0.55], look: D, fov: 48, fit: 0.6 },
      { t: 2.6, pos: [0.55, 1.4, -0.15], look: [1.85, 1.18, 1.45], fov: 46, fit: 0.95, ease: 'out' },
    ],
    sounds: [
      { t: 0.05, s: 'creak' },
      { t: 0.35, s: 'choir' },
    ],
    build(t, f) {
      f.monitor = 'field';
      f.lock = Math.PI / 2;
      const open = backOut((t - 0.05) / 1.1);
      f.door = DOOR_OPEN * open;
      const glide = span(t, 0.15, 1.5, 'out');
      f.mom = { visible: true, offset: MOM_HALL_OFFSET * (1 - glide), look: H };
      f.lights.mom = clamp01(open);
      f.lights.hall = clamp01(open);
      f.lights.gap = 1 - clamp01(open);
      f.godYaw = GOD_FACE_DOOR * span(t, 0.3, 1.25, 'inOut');
      f.pose = { ...POSES.upright };
      addTo(f.pose, 'Head', [0.1 * span(t, 0.3, 0.8), -0.3 * (1 - span(t, 0.3, 1.25)), 0]);
    },
  },
  {
    // On the monitor now: cosmic background noise. Mom looks at it.
    name: 'look',
    dur: 2.4,
    cams: [
      { t: 0, pos: [1.25, 1.6, 0.45], look: [0.25, 1.0, -1.75], fov: 50, fit: 0.65 },
      { t: 2.4, pos: [1.12, 1.56, 0.3], look: [0.23, 1.02, -1.8], fov: 46, fit: 0.6, ease: 'linear' },
    ],
    build(t, f) {
      f.monitor = 'field';
      f.lock = Math.PI / 2;
      f.door = DOOR_OPEN;
      f.mom = { visible: true, offset: 0, look: t < 0.3 ? H : S };
      f.godYaw = GOD_FACE_DOOR;
      f.pose = { ...POSES.upright };
      addTo(f.pose, 'Head', [0.1, 0, 0]);
    },
  },
  momLine(1, 1.6, 'haven'),
  godLine(2, 1.8, 'shrug'),
  {
    ...momLine(3, 1.4, 'what'),
    cams: [
      { t: 0, pos: [0.45, 1.28, -0.05], look: M, fov: 40, fit: 0.8 },
      { t: 1.4, pos: [0.7, 1.24, 0.28], look: M, fov: 36, fit: 0.75, ease: 'out' },
    ],
  },
  godLine(4, 2.0, 'away'),
  {
    name: 'deal',
    dur: 3,
    line: 5,
    cams: [
      { t: 0, pos: [-1.45, 1.78, -1.95], look: [0.95, 1.05, 0.15], fov: 56, fit: 1.5 },
      { t: 3, pos: [-1.3, 1.72, -1.8], look: [0.95, 1.05, 0.15], fov: 54, fit: 1.5, ease: 'linear' },
    ],
    build(t, f) {
      roomAfterOpen(f);
      f.mom = { visible: true, offset: 0, look: H };
      f.pose = { ...POSES.upright };
      addTo(f.pose, 'Head', [-0.05, 0, 0.08 * Math.sin(t * 0.8)]);
    },
  },
  godLine(6, 1.6, 'slump'),
  {
    // Mom closes the door.
    name: 'leave',
    dur: 2.8,
    cams: [
      { t: 0, pos: [-0.85, 1.5, -0.65], look: D, fov: 52, fit: 0.8 },
      { t: 2.8, pos: [-0.75, 1.5, -0.55], look: D, fov: 50, fit: 0.8, ease: 'linear' },
    ],
    sounds: [{ t: 1.55, s: 'close' }],
    build(t, f) {
      f.monitor = 'field';
      f.lock = Math.PI / 2;
      const glide = span(t, 0.1, 0.9, 'in');
      const shut = span(t, 0.7, 1.55, 'in');
      f.door = DOOR_OPEN * (1 - shut);
      f.mom = { visible: shut < 1, offset: MOM_HALL_OFFSET * glide, look: H };
      f.lights.mom = 1 - shut;
      f.lights.hall = 1 - shut;
      f.lights.gap = shut * (1 - span(t, 1.8, 2.8, 'linear'));
      f.godYaw = GOD_FACE_DOOR;
      f.pose = blendPose(POSES.slump, POSES.upright, 0.4);
    },
  },
  {
    // The camera turns back toward the computer as God turns too.
    name: 'turn',
    dur: 2.0,
    cams: [
      { t: 0, pos: [-0.75, 1.5, -0.55], look: D, fov: 50, fit: 0.8 },
      { t: 1.5, pos: [-0.45, 1.5, -0.45], look: [0.22, 1.0, -1.85], fov: 50, fit: 0.55, ease: 'inOut' },
    ],
    build(t, f) {
      f.monitor = 'field';
      f.lock = Math.PI / 2;
      f.godYaw = GOD_FACE_DOOR * (1 - span(t, 0.1, 1.35, 'inOut'));
      f.pose = blendPose(blendPose(POSES.slump, POSES.upright, 0.4), POSES.mouse, span(t, 0.9, 1.8));
    },
  },
  {
    // He gives a little harumph, shown as a line of text.
    name: 'harumph',
    dur: 1.4,
    line: 7,
    cams: [
      { t: 0, pos: [-0.45, 1.5, -0.45], look: [0.22, 1.0, -1.85], fov: 50, fit: 0.55 },
      { t: 1.4, pos: [-0.36, 1.47, -0.62], look: [0.22, 1.02, -1.85], fov: 48, fit: 0.5, ease: 'linear' },
    ],
    build(t, f) {
      f.monitor = 'field';
      f.lock = Math.PI / 2;
      f.pose = blendPose(POSES.mouse, POSES.mouse, 0);
      const puff = Math.sin(clamp01(t / 0.5) * Math.PI);
      addTo(f.pose, 'Torso', [0.08 * puff, 0, 0]);
      addTo(f.pose, 'Head', [0.12 * puff, 0, 0]);
    },
  },
  {
    // The monitor grows until the noise fills our screen; the title appears and fades.
    name: 'zoom',
    dur: 5.2,
    cams: [
      { t: 0, pos: [-0.36, 1.47, -0.62], look: [0.22, 1.02, -1.85], fov: 48, fit: 0.5 },
      { t: 0.6, pos: [-0.36, 1.47, -0.62], look: [0.22, 1.02, -1.85], fov: 48, fit: 0.5 },
      // round God's left side and in front of his face, so the camera never passes through him
      { t: 4.3, cover: 1, fov: 30, roll: 0, ease: 'in', via: [-0.3, 1.3, -1.75] },
    ],
    sounds: [{ t: 0.6, s: 'swell' }],
    build(t, f) {
      f.monitor = 'field';
      f.lock = Math.PI / 2;
      f.pose = { ...POSES.mouse };
      f.title = span(t, 1.0, 1.8, 'linear') * (1 - span(t, 3.0, 3.8, 'linear'));
      f.endMix = span(t, 4.3, 5.1, 'linear');
      f.glow = Math.max(0, 1 - t / 4.3);
      f.lights.monitor = 1 + 0.6 * span(t, 2.0, 4.3);
    },
  },
];

function roomAfterOpen(f: FrameState): void {
  f.monitor = 'field';
  f.lock = Math.PI / 2;
  f.door = DOOR_OPEN;
  f.godYaw = GOD_FACE_DOOR;
}

/** Mom speaks; the camera looks at her past God's shoulder. */
function momLine(line: number, dur: number, name: string): Beat {
  return {
    name,
    dur,
    line,
    cams: [
      { t: 0, pos: [-0.32, 1.42, -1.4], look: M, fov: 40, fit: 0.85 },
      { t: dur, pos: [-0.24, 1.41, -1.3], look: M, fov: 39, fit: 0.85, ease: 'linear' },
    ],
    build(_t, f) {
      roomAfterOpen(f);
      f.mom = { visible: true, offset: 0, look: H };
      f.pose = { ...POSES.upright };
    },
  };
}

/** God answers; the camera looks at him from Mom's side. */
function godLine(line: number, dur: number, pose: PoseName): Beat {
  return {
    name: `god${line}`,
    dur,
    line,
    cams: [
      { t: 0, pos: [0.86, 1.27, -0.78], look: H, fov: 40, fit: 0.32 },
      { t: dur, pos: [0.8, 1.27, -0.84], look: H, fov: 38, fit: 0.32, ease: 'linear' },
    ],
    build(t, f) {
      roomAfterOpen(f);
      f.mom = { visible: true, offset: 0, look: H };
      f.pose = blendPose(POSES.upright, POSES[pose], span(t, 0, 0.45));
    },
  };
}

// ------------------------------------------------------------------ a new size of universe

// The room comes back the first time a new size of universe is made (D-053).
// It is short: out of the screen to God at his desk, his line, Mom calling
// from downstairs, his answer, and back in through the screen as scene 1
// ends. Every camera here is one scene 1 already uses, so the scene shows
// nothing the opening hasn't.

/** Behind God at the desk, where scene 1's zoom starts. */
const DESK_WIDE = { pos: [-0.36, 1.47, -0.62] as V3, look: [0.22, 1.02, -1.85] as V3, fov: 48, fit: 0.5 };
/** On God's right, his face and the monitor (scene 1's panic). */
const DESK_SIDE = { pos: [1.0, 1.42, -0.55] as V3, look: [0.25, 1.05, -1.6] as V3, fov: 50, fit: 0.45 };
const DESK_SIDE_END = { pos: [0.95, 1.4, -0.6] as V3, look: [0.25, 1.05, -1.6] as V3, fov: 50, fit: 0.45 };
/** Round God's left side and in front of his face, as scene 1's zoom goes in, so the camera never passes through him. */
const ROUND_GOD: V3 = [-0.3, 1.3, -1.75];

function atDesk(f: FrameState): void {
  f.monitor = 'field';
  f.lock = Math.PI / 2;
  f.pose = { ...POSES.mouse };
}

/** Out of the screen: the field fills the view, then the camera backs out round God to his desk. */
function outOfScreen(dur: number): Beat {
  return {
    name: 'out',
    dur,
    cams: [
      { t: 0, cover: 1, fov: 30, roll: 0 },
      { t: 0.7, cover: 1, fov: 30, roll: 0 },
      { t: dur, ...DESK_WIDE, roll: 0, ease: 'out', via: ROUND_GOD },
    ],
    sounds: [{ t: 0.7, s: 'whoosh' }],
    build(t, f) {
      atDesk(f);
      f.endMix = 1 - span(t, 0, 0.7, 'linear');
      f.glow = span(t, 0.7, dur);
      f.lights.monitor = 1 + 0.6 * (1 - span(t, 0.7, dur));
    },
  };
}

/** Back in through the screen, as scene 1 ends, but with no title. */
function intoScreen(dur: number): Beat {
  const at = dur - 0.9;
  return {
    name: 'zoom',
    dur,
    cams: [
      { t: 0, ...DESK_WIDE },
      { t: 0.4, ...DESK_WIDE },
      { t: at, cover: 1, fov: 30, roll: 0, ease: 'in', via: ROUND_GOD },
    ],
    sounds: [{ t: 0.4, s: 'swell' }],
    build(t, f) {
      atDesk(f);
      f.endMix = span(t, at, at + 0.8, 'linear');
      f.glow = Math.max(0, 1 - t / at);
      f.lights.monitor = 1 + 0.6 * span(t, 1.4, at);
    },
  };
}

export const NEW_SIZE_BEATS: Record<NewSize, readonly Beat[]> = {
  large: [
    outOfScreen(3.2),
    {
      // He sits back from it.
      name: 'whoa',
      dur: 1.8,
      line: 0,
      cams: [
        { t: 0, ...DESK_SIDE },
        { t: 1.8, ...DESK_SIDE_END, ease: 'linear' },
      ],
      build(t, f) {
        atDesk(f);
        f.pose = blendPose(POSES.mouse, POSES.upright, span(t, 0, 0.5, 'out'));
        addTo(f.pose, 'Head', [0.1 * span(t, 0.1, 0.6), 0, 0]);
      },
    },
    {
      // Mom, from downstairs. The hall light comes on under the door, and he turns toward it.
      name: 'downstairs',
      dur: 2.2,
      line: 1,
      cams: [
        { t: 0, ...AT_DOOR },
        { t: 2.2, pos: [-0.46, 1.5, -0.3], look: D, fov: 44, fit: 0.7, ease: 'linear' },
      ],
      build(t, f) {
        atDesk(f);
        f.pose = { ...POSES.upright };
        f.lights.gap = span(t, 0, 0.4, 'linear');
        addTo(f.pose, 'Head', [0.1, -0.35 * span(t, 0.3, 1.0), 0]);
      },
    },
    {
      // He calls back over his shoulder.
      name: 'yell',
      dur: 1.5,
      line: 2,
      cams: [
        { t: 0, ...OVER_SHOULDER },
        { t: 1.5, pos: [-0.5, 1.53, -0.36], look: [0.22, 1.0, -1.85], fov: 50, fit: 0.55, ease: 'linear' },
      ],
      build(t, f) {
        atDesk(f);
        f.pose = { ...POSES.upright };
        f.lights.gap = 1;
        addTo(f.pose, 'Head', [0.14, -0.35, 0]);
        addTo(f.pose, 'Torso', [0.04 * Math.sin(clamp01(t / 0.4) * Math.PI), 0, 0]);
      },
    },
    {
      // And, to himself, back at the screen.
      name: 'kindof',
      dur: 1.6,
      line: 3,
      cams: [
        { t: 0, pos: [-0.4, 1.49, -0.55], look: [0.22, 1.01, -1.85], fov: 49, fit: 0.52 },
        { t: 1.6, ...DESK_WIDE, ease: 'linear' },
      ],
      build(t, f) {
        atDesk(f);
        f.lights.gap = 1 - span(t, 0.2, 0.8, 'linear');
        f.pose = blendPose(POSES.upright, POSES.mouse, span(t, 0, 0.6));
        addTo(f.pose, 'Head', [-0.05 * span(t, 0, 0.6), 0, 0]);
      },
    },
    intoScreen(4.6),
  ],
};

// ------------------------------------------------------------------ evaluation

export function beatIndex(name: string, beats: readonly Beat[] = BEATS): number {
  return beats.findIndex((b) => b.name === name);
}

function baseFrame(i: number, t: number, beats: readonly Beat[]): FrameState {
  return {
    beat: i,
    name: beats[i]?.name ?? '',
    t,
    cam: { pos: [0, 1, 0], look: [0, 1, -1], fov: 50, roll: 0 },
    pageMix: 0,
    endMix: 0,
    glow: 1,
    pageT: 10,
    pageClose: 0,
    monitor: 'page',
    door: 0,
    lock: 0,
    godYaw: 0,
    pose: { ...POSES.mouse },
    mom: { visible: false, offset: MOM_HALL_OFFSET, look: null },
    lights: { monitor: 1, lamp: 1, lava: 1, stars: 1, mom: 0, hall: 0, gap: 0, ...HOUSE_LIGHTS_OFF },
    monitorTint: MONITOR_PAGE,
    box: { rise: 0, line: null },
    title: 0,
  };
}

/** How far from the glass the camera must sit for the glass to cover the view. */
export function coverDistance(aspect: number, fovDeg: number): number {
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const byH = SCREEN.h / 2 / tanV;
  const byW = SCREEN.w / 2 / (tanV * aspect);
  return Math.min(byH, byW) * 0.97;
}

function resolveKey(k: CamKey, aspect: number): { pos: V3; look: V3; fov: number; fit: number; roll: number } {
  if (k.cover !== undefined) {
    const d = coverDistance(aspect, k.fov) * k.cover;
    const n = SCREEN.normal;
    return {
      pos: [S[0] + n[0] * d, S[1] + n[1] * d, S[2] + n[2] * d],
      look: S,
      fov: k.fov,
      fit: 0,
      roll: k.roll ?? 0,
    };
  }
  return { pos: k.pos ?? [0, 1, 0], look: k.look ?? S, fov: k.fov, fit: k.fit ?? 0, roll: k.roll ?? 0 };
}

function lerp3(a: V3, b: V3, k: number): V3 {
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

function bezier3(a: V3, c: V3, b: V3, u: number): V3 {
  return lerp3(lerp3(a, c, u), lerp3(c, b, u), u);
}

export function cameraAt(keys: readonly CamKey[], t: number, aspect: number, drift: number): CamState {
  const first = keys[0];
  if (!first) return { pos: [0, 1, 0], look: S, fov: 50, roll: 0 };
  let a = resolveKey(first, aspect);
  let out = a;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    const prev = keys[i - 1];
    if (!k || !prev) continue;
    const b = resolveKey(k, aspect);
    if (t >= k.t) {
      a = b;
      out = b;
      continue;
    }
    if (t > prev.t) {
      const u = ease(k.ease ?? 'inOut', (t - prev.t) / (k.t - prev.t));
      out = {
        pos: k.via ? bezier3(a.pos, k.via, b.pos, u) : lerp3(a.pos, b.pos, u),
        look: lerp3(a.look, b.look, u),
        fov: lerp(a.fov, b.fov, u),
        fit: lerp(a.fit, b.fit, u),
        roll: lerp(a.roll, b.roll, u),
      };
    }
    break;
  }
  // keep `fit` metres of width in view on narrow screens
  const dx = out.look[0] - out.pos[0];
  const dy = out.look[1] - out.pos[1];
  const dz = out.look[2] - out.pos[2];
  const dist = Math.hypot(dx, dy, dz);
  let fov = out.fov;
  if (out.fit > 0 && dist > 0) {
    const need = (2 * Math.atan(out.fit / dist / aspect) * 180) / Math.PI;
    fov = Math.min(100, Math.max(fov, need));
  }
  // a slow handheld drift
  const h = drift;
  const pos: V3 = [out.pos[0] + 0.006 * Math.sin(h * 0.71), out.pos[1] + 0.004 * Math.sin(h * 0.93 + 1), out.pos[2]];
  return { pos, look: out.look, fov, roll: out.roll };
}

/** The whole state of the scene at time t into beat i (of scene 1, or of another cutscene's beats), for a screen of the given aspect. */
export function frameAt(i: number, t: number, aspect: number, beats: readonly Beat[] = BEATS): FrameState {
  const beat = beats[i];
  const f = baseFrame(i, t, beats);
  if (!beat) return f;
  beat.build(t, f);
  f.pose = { ...f.pose };
  breathe(f.pose, t + i * 3.1);
  f.cam = cameraAt(beat.cams, t, aspect, t + i * 2.3);
  f.box = boxFor(beats, i, t);
  f.monitorTint = f.monitor === 'page' ? MONITOR_PAGE : MONITOR_FIELD;
  if (f.monitor === 'field' && f.lights.monitor === 1) f.lights.monitor = 0.75;
  return f;
}

/** Line index -> its line, for convenience. */
export function lineOf(f: FrameState, lines: readonly Line[] = LINES): Line | null {
  return f.box.line === null ? null : (lines[f.box.line] ?? null);
}

// ------------------------------------------------------------------ named shots

export interface Shot {
  readonly beat: string;
  readonly t: number;
}

/** Frozen moments for screenshots: ?shot=<name>. Dialogue on screen is shown complete. */
export const SHOTS: Record<string, Shot> = {
  page: { beat: 'page', t: 3.0 },
  knock: { beat: 'call', t: 0.9 },
  room: { beat: 'call', t: 4.8 },
  door: { beat: 'call', t: 6.8 },
  panic: { beat: 'panic', t: 1.5 },
  open: { beat: 'open', t: 2.5 },
  look: { beat: 'look', t: 1.8 },
  mom: { beat: 'haven', t: 1.5 },
  god: { beat: 'god2', t: 1.6 },
  deal: { beat: 'deal', t: 2.0 },
  leave: { beat: 'leave', t: 0.6 },
  harumph: { beat: 'harumph', t: 1.2 },
  zoom: { beat: 'zoom', t: 2.4 },
  end: { beat: 'zoom', t: 5.2 },
};

/** A frozen moment of a new size's scene: room.html?shot=<name>. */
export interface NewSizeShot extends Shot {
  readonly size: NewSize;
}

export const NEW_SIZE_SHOTS: Record<string, NewSizeShot> = {
  'big-out': { size: 'large', beat: 'out', t: 2.0 },
  'big-whoa': { size: 'large', beat: 'whoa', t: 1.6 },
  'big-mom': { size: 'large', beat: 'downstairs', t: 2.0 },
  'big-yell': { size: 'large', beat: 'yell', t: 1.3 },
  'big-zoom': { size: 'large', beat: 'zoom', t: 2.2 },
};

// ------------------------------------------------------------------ node states

/** What one named model node does in a frame. `rot` is Euler XYZ relative to the node's rest rotation. */
export interface NodeState {
  rot?: V3;
  pos?: V3;
  /** Added to the node's rest height. */
  dy?: number;
  visible?: boolean;
  /** Uniform scale. */
  scale?: number;
  /** Turn the node's local +Y toward this direction (in its parent's frame), spun by `spin` about it, blended in by `aimMix`. */
  aim?: V3;
  aimMix?: number;
  spin?: number;
}

/**
 * The transforms of the models' named nodes for a frame. `ambient` drives the
 * idle motions (Mom's rings and rays, the lava lamp, the orrery, the black
 * hole's disk); a frozen shot passes a fixed value.
 */
export function nodeStates(f: FrameState, ambient: number): Record<string, NodeState> {
  const out: Record<string, NodeState> = {
    Door: { rot: [0, f.door, 0] },
    Lock: { rot: [f.lock, 0, 0] },
    // scene 1 keeps God seated in his chair at the desk; the chair swivels with him
    God: { rot: [0, f.godYaw, 0], pos: GOD_ROOT },
    Chair: { rot: [0, f.godYaw, 0], pos: GOD_ROOT },
    Body: { dy: 0 },
    ThighL: { rot: ZERO },
    ThighR: { rot: ZERO },
    ShinL: { rot: ZERO },
    ShinR: { rot: ZERO },
    Rays: { rot: [ambient * 0.12, 0, 0] },
    Orrery: { rot: [0, ambient * 0.25, 0] },
    Accretion: { rot: [0, ambient * 1.6, 0] },
  };
  for (const n of POSE_NODES) out[n] = { rot: f.pose[n] ?? ZERO };
  const momPos: V3 = [MOM_POS[0] + f.mom.offset, MOM_POS[1] + 0.035 * Math.sin(ambient * 1.3), MOM_POS[2]];
  out.Mom = { pos: momPos, visible: f.mom.visible, scale: 1, rot: ZERO };
  const speeds = [0.35, -0.5, 0.7];
  ['RingA', 'RingB', 'RingC'].forEach((n, k) => {
    out[n] = { rot: [0, ambient * (speeds[k] ?? 0.4), 0] };
  });
  const look = f.mom.look;
  if (look) {
    const dx = look[0] - momPos[0];
    const dy = look[1] - momPos[1];
    const dz = look[2] - momPos[2];
    out.Core = { rot: [0, Math.atan2(dz, -dx), -Math.atan2(dy, Math.hypot(dx, dz))] };
  } else out.Core = { rot: ZERO };
  for (let k = 0; k < 3; k++) out[`LavaBlob${k}`] = { dy: 0.05 * Math.sin(ambient * (0.5 + k * 0.23) + k * 2) };
  return out;
}
