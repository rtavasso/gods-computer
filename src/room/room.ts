// God's room and his house: real-time three.js scenes. Scene 1 is a cutscene
// in God's room; scenes 5 to 7 take God, played in third person, through the
// house to dinner and back. The room, the door, God, Mom and the house are
// glTF models built by blender/build.py; the director (scene 1) and house.ts
// (scenes 5 to 7) say where everything is at each moment; this file loads the
// models, applies each frame, runs the clock, the input and the dialogue, and
// hands the picture to the dithering post-process.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  BEATS,
  MONITOR_FIELD,
  NEW_SIZE_BEATS,
  NEW_SIZE_SHOTS,
  SHOTS,
  beatIndex,
  frameAt,
  nodeStates,
  smooth,
  type Beat,
  type CamState,
  type FrameState,
  type NodeState,
} from './director.ts';
import { drawUi, type Hint } from './dialogue.ts';
import {
  CHAIR_AWAY,
  DOORS,
  EAT_SPOT,
  HOUSE_BOXES,
  HOUSE_SHOTS,
  SEQUENCES,
  STAND_SPOT,
  WALK_START_YAW,
  afterDoor,
  atChair,
  atTable,
  doorContact,
  doorInReach,
  facing,
  findPath,
  followYaw,
  houseBeat,
  houseNodeStates,
  houseShotFrame,
  nearestFree,
  roomDoorWanted,
  sequenceFrame,
  stepWalker,
  walkFrame,
  walkerAt,
  type BeatCtx,
  type Box,
  type DoorId,
  type HouseFrame,
  type SequenceName,
  type Walker,
} from './house.ts';
import { createBuf, type PixBuf } from './pixbuf.ts';
import { createCleanKit, type CleanKit } from './clean.ts';
import { createPaintPost, lightCone, lineWallMaterial, pendantLamp, toonRamp } from './paint.ts';
import { CLEAN_LAYER, createPost, type Post } from './post.ts';
import { DOOR_OPEN, HEMI, LIGHTS, SCREEN, type Ambient, type V3 } from './rig.ts';
import { bindGod, moveGod, type GodRig } from './godrig.ts';
import { createSkyMaterial } from './sky.ts';
import { HOUSE_LINES, LINES, NEW_SIZE_LINES, TYPE_SPEED, WALK_HINT, type Line, type NewSize } from './script.ts';
import { pageStyle, type CutsceneStyle } from './style.ts';
import { createSfx, syllableStarts, type Sfx } from './voice.ts';
import { drawPage } from './webpage.ts';

export interface RoomOptions {
  monitor: HTMLCanvasElement;
  /** A named frozen moment: one of SHOTS (scene 1), HOUSE_SHOTS (scenes 5 to 7) or NEW_SIZE_SHOTS. */
  shot?: string | null;
  /**
   * Plays itself, for watching: each line moves on once it has had time to be
   * read, and in the house God walks to each wrong door in turn, then to the
   * kitchen, then back to his chair. Input still works on top of it.
   */
  auto?: boolean;
  /** The look to draw in (style.ts); without it, the page's ?style= or the one last picked. */
  style?: CutsceneStyle;
}

export interface Room {
  /** Plays scene 1; resolves when the monitor fills the screen at the end of the zoom. With a shot, renders that frozen moment and resolves. */
  playOpening(): Promise<void>;
  /**
   * Plays scenes 5 (its end) to 7. It opens on the live field filling the
   * screen, exactly as the field looks on its own (also while the models are
   * still loading), so the caller can show the room's view just before
   * calling it. God's stomach rumbles, he leaves the desk, the player walks
   * him through the house to dinner and back to his chair, and the monitor
   * grows until the field fills the screen again; then it resolves, holding
   * that frame. With a shot, renders that frozen moment and resolves.
   */
  playHouse(): Promise<void>;
  /**
   * The room again, the first time a new size of universe is made (D-053).
   * Like playHouse it opens on the live field filling the screen, also while
   * the models are still loading; the camera backs out of the monitor to God
   * at his desk, a few lines play, and it goes back in until the field fills
   * the screen; then it resolves, holding that frame. If the models can't
   * load it resolves at once. With a shot, renders that frozen moment.
   */
  playNewSize(size: NewSize): Promise<void>;
  /** The canvas the room draws into. */
  readonly element: HTMLCanvasElement;
  dispose(): void;
}

const MONITOR_W = 320;
const MONITOR_H = 240;
/** Seconds a dither dissolve across a camera cut takes. */
const CUT_DISSOLVE = 0.3;
/** Seconds the camera takes to settle from a scripted shot onto God's back. */
const CAM_HANDOFF = 0.7;

interface RigNode {
  node: THREE.Object3D;
  rest: THREE.Quaternion;
  restScale: THREE.Vector3;
  y: number;
}

interface Rig {
  /** Every named node the director moves, with its rest pose. */
  nodes: Map<string, RigNode>;
  mom: THREE.Object3D | null;
  wings: { node: THREE.Object3D; axis: THREE.Vector3; phase: number }[];
  screen: THREE.Mesh | null;
  gap: THREE.Mesh | null;
  gapColor: THREE.Color;
}

const MOVED = [
  // scene 1
  'Door', 'Lock', 'God', 'Chair', 'Body', 'Torso', 'Head', 'ArmL', 'ArmR', 'ForearmL', 'ForearmR',
  'ThighL', 'ThighR', 'ShinL', 'ShinR', 'Mom', 'Core', 'RingA', 'RingB', 'RingC', 'Rays', 'Orrery',
  'Accretion', 'LavaBlob0', 'LavaBlob1', 'LavaBlob2',
  // the house
  'DoorMom', 'DoorCloset', 'DoorBath', 'Food', 'Meatball0', 'Meatball1', 'Meatball2', 'PotSwirl',
  'ClockHand', 'Duck', 'DuckHead', 'VoidCube', 'Towel0', 'Towel1', 'Towel2',
];

/** What a tap on a named model means while walking. */
const TAP_DOORS: Record<string, DoorId> = { DoorMom: 'mom', DoorCloset: 'closet', DoorBath: 'bath' };
const TAP_TABLE = new Set(['Table', 'Food', 'Meatball0', 'Meatball1', 'Meatball2', 'Milk']);
const NAMED = new Set(['God', 'Chair', ...TAP_TABLE, ...Object.keys(TAP_DOORS)]);

/** God's own door, shut, as a box in the doorway (three.js x/z), while it is not yet open. */
const ROOM_DOOR_SHUT: Box = { x0: 1.98, x1: 2.12, z0: 1.05, z1: 1.9, name: 'room door (shut)' };

/** Make a canvas-backed texture that samples as hard pixels. */
function pixelTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function canvasFor(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; buf: PixBuf } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d'), buf: createBuf(w, h) };
}

function flush(c: { ctx: CanvasRenderingContext2D | null; buf: PixBuf }): void {
  if (!c.ctx) return;
  const img = new ImageData(c.buf.data as Uint8ClampedArray<ArrayBuffer>, c.buf.w, c.buf.h);
  c.ctx.putImageData(img, 0, 0);
}

/** What restyle() needs besides the model: the clean-layer kit, the sky, and a list it fills with clean meshes. */
interface Styler {
  kit: CleanKit;
  sky: THREE.Material;
  clean: THREE.Mesh[];
  /** The painted style's toon ramp, or null for the pixel style. */
  paint: THREE.Texture | null;
}

/**
 * Swap glTF's PBR materials for the 90s look: flat-shaded Lambert, smooth
 * for soft_*, unlit for glow_*, the sky shader for glow_sky, and the clean
 * layer's own materials (on CLEAN_LAYER) for clean_*. In the painted style
 * the lit surfaces are toon-shaded instead, textures are smoothed, and the
 * plaster walls become an engraving of fine lines (paint.ts).
 */
function restyle(root: THREE.Object3D, st: Styler): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(src)) return;
    if (src.map) {
      src.map.minFilter = st.paint ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
      src.map.magFilter = st.paint ? THREE.LinearFilter : THREE.NearestFilter;
      src.map.generateMipmaps = st.paint !== null;
      src.map.needsUpdate = true;
    }
    const name = src.name;
    let next: THREE.Material;
    if (name === 'glow_sky') {
      next = st.sky;
      if (src.map) src.map.dispose();
    } else if (name.startsWith('clean_')) {
      next = st.kit.material(name, { color: src.color.clone(), map: src.map });
      mesh.layers.set(CLEAN_LAYER);
      st.clean.push(mesh);
    } else {
      const common = {
        color: src.color.clone(),
        map: src.map,
        transparent: src.transparent,
        opacity: src.opacity,
        // God's hair, beard and brows are thin layers over his skin: both sides drawn, so no fold in one shows the skin
        side: src.transparent || name === 'soft_hair' || name === 'soft_beard' ? THREE.DoubleSide : THREE.FrontSide,
        depthWrite: !src.transparent,
        // God's skin and clothes carry their shading and tints per vertex
        vertexColors: mesh.geometry.getAttribute('color') !== undefined,
      };
      const glow = name.startsWith('glow_');
      if (glow) next = new THREE.MeshBasicMaterial(common);
      else if (st.paint && (name === 'soft_plaster' || name === 'soft_vault')) {
        next = lineWallMaterial(st.paint, name === 'soft_vault' ? '#1c2678' : '#26318e', name === 'soft_vault');
        if (src.map) src.map.dispose();
      } else if (st.paint) next = new THREE.MeshToonMaterial({ ...common, gradientMap: st.paint });
      else next = new THREE.MeshLambertMaterial({ ...common, flatShading: !name.startsWith('soft_') });
      next.name = name;
    }
    mesh.material = next;
    src.dispose();
  });
}

/** Is any of these meshes shown (it and its ancestors) and inside the camera's view? */
function anyInView(meshes: readonly THREE.Mesh[], camera: THREE.Camera): boolean {
  if (meshes.length === 0) return false;
  camera.updateMatrixWorld();
  viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(viewProj);
  for (const m of meshes) {
    if (!shown(m)) continue;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    sphere.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
    if (frustum.intersectsSphere(sphere)) return true;
  }
  return false;
}
const frustum = new THREE.Frustum();
const viewProj = new THREE.Matrix4();
const sphere = new THREE.Sphere();

function findRig(scene: THREE.Object3D): Rig {
  const get = (n: string): THREE.Object3D | null => scene.getObjectByName(n) ?? null;
  const rig: Rig = {
    nodes: new Map(),
    mom: get('Mom'),
    wings: [],
    screen: (get('MonitorScreen') as THREE.Mesh | null) ?? null,
    gap: (get('DoorGap') as THREE.Mesh | null) ?? null,
    gapColor: new THREE.Color(),
  };
  for (const n of MOVED) {
    const o = get(n);
    if (o) rig.nodes.set(n, { node: o, rest: o.quaternion.clone(), restScale: o.scale.clone(), y: o.position.y });
    else console.warn(`[room] model node "${n}" is missing`);
  }
  for (let k = 0; k < 6; k++) {
    const o = get(`Wing${k}`);
    if (!o || !rig.mom) continue;
    // the flap hinge: in the wing's plane, across the wing's direction
    const box = new THREE.Box3().setFromObject(o);
    const c = box.getCenter(new THREE.Vector3());
    rig.mom.updateMatrixWorld(true);
    const local = rig.mom.worldToLocal(c.clone());
    local.x = 0;
    const dir = local.normalize();
    const axis = new THREE.Vector3(0, dir.z, -dir.y).normalize();
    rig.wings.push({ node: o, axis, phase: k * 0.9 });
  }
  if (rig.gap) {
    const m = rig.gap.material as THREE.MeshBasicMaterial;
    rig.gapColor.copy(m.color);
  }
  return rig;
}

/** Give the monitor glass UVs from its own shape, so the live canvas maps upright whatever the export did. */
function screenUvs(mesh: THREE.Mesh): void {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();
  const [cx, cy] = SCREEN.center;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[i * 2] = (v.x - (cx - SCREEN.w / 2)) / SCREEN.w;
    uv[i * 2 + 1] = (v.y - (cy - SCREEN.h / 2)) / SCREEN.h;
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function lerpV(a: V3, b: V3, k: number): V3 {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function lerpCam(a: CamState, b: CamState, k: number): CamState {
  return { pos: lerpV(a.pos, b.pos, k), look: lerpV(a.look, b.look, k), fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k };
}

/** Did the camera jump (a cut) between two frames? */
function isCut(a: CamState, b: CamState): boolean {
  const dp = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1], b.pos[2] - a.pos[2]);
  const ax = a.look[0] - a.pos[0];
  const ay = a.look[1] - a.pos[1];
  const az = a.look[2] - a.pos[2];
  const bx = b.look[0] - b.pos[0];
  const by = b.look[1] - b.pos[1];
  const bz = b.look[2] - b.pos[2];
  const dot = (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) || 1) * (Math.hypot(bx, by, bz) || 1));
  return dp > 0.35 || dot < 0.9;
}

/** The screen shake for a frame, in internal pixels, as a pure function of its time. */
function shakeOf(f: { shake: number; t: number }): [number, number] {
  if (f.shake <= 0) return [0, 0];
  return [f.shake * Math.sin(f.t * 47), f.shake * Math.cos(f.t * 39)];
}

function shown(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function namedAncestor(o: THREE.Object3D | null): string | null {
  for (let p = o; p; p = p.parent) if (NAMED.has(p.name)) return p.name;
  return null;
}

type UiState = { chars: number; waiting: boolean; time: number };

export function mountRoom(host: HTMLElement, opts: RoomOptions): Room {
  const shotName = opts.shot ?? null;
  const openingShot = shotName ? (SHOTS[shotName] ?? null) : null;
  const houseShot = shotName ? (HOUSE_SHOTS[shotName] ?? null) : null;
  const sizeShot = shotName ? (NEW_SIZE_SHOTS[shotName] ?? null) : null;
  const frozen = shotName !== null;
  const auto = !frozen && opts.auto === true;
  const style: CutsceneStyle = opts.style ?? pageStyle();

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: frozen,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.NoToneMapping;
  const el = renderer.domElement;
  el.style.display = 'block';
  el.style.width = '100%';
  el.style.height = '100%';
  el.style.imageRendering = style === 'paint' ? 'auto' : 'pixelated';
  el.style.touchAction = 'none';
  el.style.cursor = 'default';
  el.style.userSelect = 'none';
  host.appendChild(el);

  const post: Post = style === 'paint' ? createPaintPost(renderer) : createPost(renderer);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07060d');
  const camera = new THREE.PerspectiveCamera(50, 1, 0.03, 40);

  // lights
  const hemi = new THREE.HemisphereLight(HEMI.sky, HEMI.ground, HEMI.intensity);
  hemi.layers.enableAll();
  scene.add(hemi);
  const lights = new Map<string, { light: THREE.PointLight | THREE.DirectionalLight; base: number; home: V3 }>();
  for (const def of LIGHTS) {
    let light: THREE.PointLight | THREE.DirectionalLight;
    if (def.type === 'point') light = new THREE.PointLight(def.color, def.intensity, 0, 2);
    else {
      const d = new THREE.DirectionalLight(def.color, def.intensity);
      const tgt = def.target ?? [0, 0, 0];
      d.target.position.set(tgt[0], tgt[1], tgt[2]);
      scene.add(d.target);
      light = d;
    }
    light.position.set(def.pos[0], def.pos[1], def.pos[2]);
    light.layers.enableAll();
    scene.add(light);
    lights.set(def.name, { light, base: def.intensity, home: def.pos });
  }

  // 2D layers: the full-screen page, the dialogue layer (both at the internal resolution) and the monitor's page
  let pageLayer = canvasFor(2, 2);
  let uiLayer = canvasFor(2, 2);
  let pageTex = pixelTexture(pageLayer.canvas, false);
  let uiTex = pixelTexture(uiLayer.canvas, false);
  const monitorLayer = canvasFor(MONITOR_W, MONITOR_H);
  const monitorPageTex = pixelTexture(monitorLayer.canvas, true);
  const fieldTex = new THREE.CanvasTexture(opts.monitor);
  fieldTex.colorSpace = THREE.SRGBColorSpace;
  fieldTex.minFilter = THREE.LinearFilter;
  fieldTex.magFilter = THREE.LinearFilter;
  fieldTex.generateMipmaps = false;
  const screenMat = new THREE.MeshBasicMaterial({ map: monitorPageTex });

  let rig: Rig | null = null;
  let godRig: GodRig | null = null;
  let disposed = false;
  let aspect = 1;
  let mode: 'opening' | 'house' = houseShot ? 'house' : 'opening';
  /** The cutscene the director plays outside the house: scene 1, or a new size's scene. */
  interface Cut {
    beats: readonly Beat[];
    lines: readonly Line[];
    /** Whose line is heard through the door (scene 1's first). */
    muffledLine: number | null;
  }
  const SCENE_1: Cut = { beats: BEATS, lines: LINES, muffledLine: 0 };
  const sizeCut = (size: NewSize): Cut => ({ beats: NEW_SIZE_BEATS[size], lines: NEW_SIZE_LINES[size], muffledLine: null });
  let cut: Cut = sizeShot ? sizeCut(sizeShot.size) : SCENE_1;

  /**
   * Detail drops a step at a time while frames run slow (above about 18 a
   * second), so a slow machine still plays the scene at its pace. A frozen
   * shot draws once at full detail. ?quality=1..3 starts lower, for testing.
   */
  let quality = Math.max(0, Math.min(3, Number(new URLSearchParams(location.search).get('quality')) || 0));
  let frameEma = 0;
  let framesAtQuality = 0;
  const MAX_QUALITY = 3;
  function govern(prev: number, now: number): void {
    if (frozen || quality >= MAX_QUALITY) return;
    const raw = now - prev;
    if (!(raw > 0) || raw > 1000) return; // a hidden tab, not a slow frame
    frameEma = framesAtQuality === 0 ? raw : frameEma * 0.9 + raw * 0.1;
    framesAtQuality++;
    if (framesAtQuality > 24 && frameEma > 55) {
      quality++;
      framesAtQuality = 0;
      document.body.dataset.quality = String(quality);
      resize();
    }
  }

  function resize(): void {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cssW = Math.max(1, host.clientWidth || window.innerWidth);
    const cssH = Math.max(1, host.clientHeight || window.innerHeight);
    const devW = Math.round(cssW * dpr);
    const devH = Math.round(cssH * dpr);
    renderer.setSize(devW, devH, false);
    post.resize(devW, devH, quality);
    aspect = post.low.w / post.low.h;
    camera.aspect = aspect;
    if (pageLayer.buf.w !== post.ui.w || pageLayer.buf.h !== post.ui.h) {
      pageTex.dispose();
      uiTex.dispose();
      pageLayer = canvasFor(post.ui.w, post.ui.h);
      uiLayer = canvasFor(post.ui.w, post.ui.h);
      pageTex = pixelTexture(pageLayer.canvas, false);
      uiTex = pixelTexture(uiLayer.canvas, false);
    }
  }
  resize();

  function fieldCrop(): void {
    const fw = opts.monitor.width || 1;
    const fh = opts.monitor.height || 1;
    const fa = fw / fh;
    const sa = SCREEN.w / SCREEN.h;
    if (fa > sa) {
      fieldTex.repeat.set(sa / fa, 1);
      fieldTex.offset.set((1 - sa / fa) / 2, 0);
    } else {
      fieldTex.repeat.set(1, fa / sa);
      fieldTex.offset.set(0, (1 - fa / sa) / 2);
    }
  }

  // ------------------------------------------------------------ applying a frame

  const tmpQ = new THREE.Quaternion();
  const aimQ = new THREE.Quaternion();
  const spinQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const aimV = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const lookAt = new THREE.Vector3();

  function setCamera(c: CamState): void {
    camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
    camera.up.set(0, 1, 0);
    lookAt.set(c.look[0], c.look[1], c.look[2]);
    camera.lookAt(lookAt);
    if (c.roll) camera.rotateZ(c.roll);
    camera.fov = c.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function setLights(levels: Record<string, number>, momAt: V3 | null, ambient: Ambient): void {
    for (const [name, l] of lights) l.light.intensity = l.base * (levels[name] ?? 1);
    const mom = lights.get('mom');
    if (mom) {
      const p = momAt ?? mom.home;
      mom.light.position.set(p[0], p[1], p[2]);
    }
    hemi.color.set(ambient.sky);
    hemi.groundColor.set(ambient.ground);
    hemi.intensity = ambient.intensity;
  }

  function applyNodes(states: Record<string, NodeState>, ambient: number, gap: number): void {
    if (!rig) return;
    for (const [name, st] of Object.entries(states)) {
      const n = rig.nodes.get(name);
      if (!n) continue;
      if (st.rot || st.aim) {
        const r = st.rot ?? [0, 0, 0];
        tmpE.set(r[0], r[1], r[2], 'XYZ');
        tmpQ.setFromEuler(tmpE);
        const q = n.node.quaternion.copy(n.rest).multiply(tmpQ);
        const mix = st.aimMix ?? 0;
        if (st.aim && mix > 0) {
          // turn the node's +Y toward `aim` (in its parent's frame), spun about it
          aimV.set(st.aim[0], st.aim[1], st.aim[2]).normalize();
          aimQ.setFromUnitVectors(UP, aimV);
          spinQ.setFromAxisAngle(UP, st.spin ?? 0);
          aimQ.multiply(spinQ);
          q.slerp(aimQ, Math.min(1, mix));
        }
      }
      if (st.pos) n.node.position.set(st.pos[0], st.pos[1], st.pos[2]);
      if (st.dy !== undefined) n.node.position.y = n.y + st.dy;
      if (st.visible !== undefined) n.node.visible = st.visible;
      if (st.scale !== undefined) n.node.scale.copy(n.restScale).multiplyScalar(st.scale);
    }
    for (const w of rig.wings) w.node.quaternion.setFromAxisAngle(w.axis, 0.22 * Math.sin(ambient * 2.2 + w.phase));
    if (rig.gap) {
      rig.gap.visible = gap > 0.01;
      (rig.gap.material as THREE.MeshBasicMaterial).color.copy(rig.gapColor).multiplyScalar(gap);
    }
  }

  /** God's breath, eyes, hands, jaw and the joints the director leaves alone (godrig.ts). */
  function moveBody(states: Record<string, NodeState>, t: number, line: Line | null, ui: UiState): void {
    if (!godRig) return;
    const talking = line !== null && line.speaker === 'GOD' && ui.chars < [...line.text].length;
    moveGod(godRig, { t, live: !frozen, talk: talking ? 1 : 0, rot: (n) => states[n]?.rot });
  }

  /** The monitor shows the live field, at this brightness. */
  function showField(gain: number): void {
    if (!rig?.screen) return;
    fieldCrop();
    fieldTex.needsUpdate = true;
    screenMat.map = fieldTex;
    screenMat.color.setScalar(gain);
  }

  function drawUiLayer(box: { rise: number; line: Line | null }, ui: UiState, title: number, hint: Hint | null): void {
    drawUi(uiLayer.buf, { rise: box.rise, line: box.line, chars: ui.chars, waiting: ui.waiting, time: ui.time }, title, hint);
    flush(uiLayer);
    uiTex.needsUpdate = true;
  }

  function apply(f: FrameState, ambient: number, ui: UiState): void {
    skyMat.uniforms.uTime!.value = ambient;
    kit.tick(ambient);
    setCamera(f.cam);
    setLights(f.lights, null, HEMI);
    const mon = lights.get('monitor');
    if (mon) mon.light.color.set(f.monitorTint);
    const states = nodeStates(f, ambient);
    applyNodes(states, ambient, f.lights.gap ?? 0);
    moveBody(states, ambient, f.box.line === null ? null : (cut.lines[f.box.line] ?? null), ui);
    if (rig?.screen) {
      if (f.monitor === 'page') {
        drawPage(monitorLayer.buf, f.pageT, f.pageClose);
        flush(monitorLayer);
        monitorPageTex.needsUpdate = true;
        screenMat.map = monitorPageTex;
        screenMat.color.setScalar(1);
      } else {
        // a CRT reads brighter in a dark room; ease back to the field's own levels as we zoom in
        showField(1 + 0.9 * (1 - f.endMix) * f.glow);
      }
    }
    if (f.pageMix > 0) {
      drawPage(pageLayer.buf, f.pageT, f.pageClose);
      flush(pageLayer);
      pageTex.needsUpdate = true;
    }
    const line = f.box.line === null ? null : (cut.lines[f.box.line] ?? null);
    drawUiLayer({ rise: f.box.rise, line }, ui, f.title, null);
    if (f.endMix > 0) fieldTex.needsUpdate = true;
  }

  function applyHouse(f: HouseFrame, ambient: number, ui: UiState, hint: Hint | null): void {
    skyMat.uniforms.uTime!.value = ambient;
    kit.tick(ambient);
    setCamera(f.cam);
    setLights(f.lights, f.momLight, f.ambient);
    const mon = lights.get('monitor');
    if (mon) mon.light.color.set(MONITOR_FIELD);
    const states = houseNodeStates(f, ambient);
    applyNodes(states, ambient, 0);
    moveBody(states, ambient, f.box.line, ui);
    showField(f.monitorGain);
    drawUiLayer(f.box, ui, 0, hint);
    if (f.endMix > 0) fieldTex.needsUpdate = true;
  }

  function draw(o: { pageMix: number; endMix: number; shake?: readonly [number, number]; hold?: number }): void {
    const covered = o.pageMix >= 1 || o.endMix >= 1 || !rig;
    if (!covered) {
      post.renderScene(scene, camera, anyInView(cleanMeshes, camera));
    }
    post.render({
      pageMix: o.pageMix,
      endMix: rig ? o.endMix : 1,
      page: pageTex,
      ui: uiTex,
      field: fieldTex,
      shake: o.shake,
      hold: o.hold,
      reuse: o.endMix >= 1 || !rig,
    });
  }

  // ------------------------------------------------------------ loading

  const loader = new GLTFLoader();
  const base = new URL('./models/', document.baseURI).href;
  const kit = createCleanKit(renderer, new URL('./worlds/', document.baseURI).href);
  const skyMat = createSkyMaterial(style === 'paint');
  const cleanMeshes: THREE.Mesh[] = [];
  const ramp = style === 'paint' ? toonRamp() : null;
  const models: Promise<void> = Promise.all(
    ['room', 'door', 'god', 'mom', 'house'].map((n) => loader.loadAsync(`${base}${n}.glb`).then((g) => g.scene)),
  ).then((roots) => {
    if (disposed) return;
    for (const r of roots) {
      restyle(r, { kit, sky: skyMat, clean: cleanMeshes, paint: ramp });
      scene.add(r);
    }
    if (ramp) {
      // the painted room's lamps throw cones of rainbow light: the nightstand lamp, and a pendant over the desk
      const lamp = LIGHTS.find((l) => l.name === 'lamp');
      if (lamp) scene.add(lightCone([lamp.pos[0], lamp.pos[1] - 0.02, lamp.pos[2]], lamp.pos[1] - 0.02, 0.08, 0.46, 0.5, 2.2));
      const pend: V3 = [-0.95, 2.2, -2.15];
      scene.add(pendantLamp(pend, 5.4, ramp));
      scene.add(lightCone([pend[0], pend[1] - 0.02, pend[2]], pend[1] - 0.02, 0.17, 0.62, 0.42, 0.4));
    }
    scene.updateMatrixWorld(true);
    godRig = bindGod(scene);
    rig = findRig(scene);
    if (rig.screen) {
      screenUvs(rig.screen);
      rig.screen.material = screenMat;
    }
  });
  // a frozen shot waits for the worlds behind the doors too; live play doesn't need them until the house
  const loaded: Promise<void> = frozen ? models.then(() => kit.ready()) : models;

  // ------------------------------------------------------------ the clock and the dialogue

  const sfx: Sfx = createSfx();
  let beat = 0;
  let beatT = 0;
  let clock = 0;
  let lineChars = 0;
  let lineDoneAt = -1;
  let advanced = false;
  let raf = 0;
  let finish: (() => void) | null = null;

  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (!frozen && activation?.hasBeenActive) sfx.unlock();

  /** The line on screen now, in either scene. */
  function currentLine(): Line | null {
    if (mode === 'house') return house.line();
    const b = cut.beats[beat];
    if (!b || b.line === undefined) return null;
    return cut.lines[b.line] ?? null;
  }

  /** A click, tap, Space or Enter: finish typing the line, or move past it. Returns whether a line took it. */
  function onAdvance(): boolean {
    if (frozen) return false;
    sfx.unlock();
    const line = currentLine();
    if (line === null) return false;
    if (advanced) return true;
    const n = [...line.text].length;
    if (lineChars < n) {
      lineChars = n;
      lineDoneAt = clock;
      return true;
    }
    if (clock - lineDoneAt >= 0.2) advanced = true;
    return true;
  }

  /** Type a line out over time, voicing its syllables; `t` is seconds into the beat, `start` when typing begins. */
  function typeLine(line: Line, t: number, start: number, muffled: boolean): void {
    const chars = [...line.text];
    const target = Math.max(0, Math.floor((t - start) * TYPE_SPEED[line.speaker] * (line.big ? 0.45 : 1)));
    const syl = syllableStarts(line.text);
    while (lineChars < Math.min(target, chars.length)) {
      const s = syl[lineChars];
      if (s) sfx.syllable(line.speaker, s, /\?/.test(line.text.slice(lineChars, lineChars + 12)), muffled, line.big);
      lineChars++;
      if (lineChars >= chars.length) lineDoneAt = clock;
    }
  }

  /** Watching: a line moves on by itself once it has been on screen long enough to read. */
  function autoRead(line: Line): void {
    if (!auto || advanced) return;
    const n = [...line.text].length;
    if (lineChars >= n && lineDoneAt >= 0 && clock - lineDoneAt >= 1.1 + n * 0.035) advanced = true;
  }

  function nextLine(): void {
    lineChars = 0;
    lineDoneAt = -1;
    advanced = false;
  }

  function uiState(line: Line | null): UiState {
    const n = line ? [...line.text].length : 0;
    return { chars: lineChars, waiting: line !== null && lineChars >= n && !advanced, time: clock };
  }

  // ------------------------------------------------------------ scene 1

  function typeStart(): number {
    const prev = cut.beats[beat - 1];
    return prev?.line !== undefined ? 0.12 : 0.35;
  }

  function step(dt: number): boolean {
    const b = cut.beats[beat];
    if (!b) return false;
    // a scene that starts before the models are in holds its first frame (the field) until they are
    if (!rig) return true;
    const prevT = beatT;
    beatT += dt;
    clock += dt;
    for (const s of b.sounds ?? []) if (s.t > prevT && s.t <= beatT) sfx.play(s.s);
    if (b.line !== undefined) {
      const line = cut.lines[b.line];
      if (line) {
        typeLine(line, beatT, typeStart(), line.muffled === true || b.line === cut.muffledLine);
        autoRead(line);
      }
    }
    const done = beatT >= b.dur && (b.line === undefined || advanced);
    if (done) {
      beat++;
      beatT = 0;
      nextLine();
    }
    return beat < cut.beats.length;
  }

  function tick(prev: number, now: number): void {
    if (disposed) return;
    govern(prev, now);
    const dt = Math.min(0.1, Math.max(0, (now - prev) / 1000));
    const running = step(dt);
    if (!running) {
      // hold the last frame: the field fills the screen
      const last = cut.beats.length - 1;
      const lb = cut.beats[last];
      const f = frameAt(last, lb ? lb.dur : 0, aspect, cut.beats);
      apply(f, clock, { chars: 0, waiting: false, time: clock });
      draw(f);
      finish?.();
      finish = null;
      return;
    }
    const f = frameAt(beat, beatT, aspect, cut.beats);
    apply(f, clock, uiState(currentLine()));
    draw(f);
    raf = requestAnimationFrame((t) => tick(now, t));
  }

  // ------------------------------------------------------------ scenes 5 to 7: the house

  const touchFirst = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  const house = (() => {
    interface Running {
      name: SequenceName;
      k: number;
      t: number;
      ctx: BeatCtx;
    }
    let seq: Running | null = null;
    let walker: Walker = walkerAt(STAND_SPOT[0], STAND_SPOT[1], WALK_START_YAW);
    let camYaw = WALK_START_YAW;
    const st = { fed: false, roomDoor: 0 };
    let doorOpening = false;
    let camFrom: { cam: CamState; t: number } | null = null;
    let smoothCam: CamState | null = null;
    let lastCam: CamState | null = null;
    let lastEndMix = 1;
    let hold = 0;
    let walkTime = 0;
    let hasMoved = false;
    let path: [number, number][] | null = null;
    let pendingDoor: DoorId | null = null;
    let stuck = 0;
    const armed: Record<DoorId, boolean> = { mom: true, closet: true, bath: true };
    const keys = new Set<string>();
    let inputYaw: number | null = null;
    let done = false;
    /** Watching: where God goes next, in order; a wrong door is ticked off once it opens. */
    const route: (DoorId | 'eat' | 'sit')[] = ['mom', 'closet', 'bath', 'eat', 'sit'];
    let routeWait = 0;

    const walking = (): boolean => seq === null && !done;

    function beatOf(r: Running) {
      return houseBeat(SEQUENCES[r.name][r.k] ?? '');
    }

    function start(name: SequenceName, from: Walker): void {
      seq = { name, k: 0, t: 0, ctx: { from, st: { ...st } } };
      path = null;
      pendingDoor = null;
      keys.clear();
      inputYaw = null;
      nextLine();
    }

    function toWalk(w: Walker): void {
      seq = null;
      walker = w;
      camYaw = w.yaw;
      camFrom = lastCam ? { cam: lastCam, t: 0 } : null;
      smoothCam = null;
      walkTime = 0;
    }

    function ended(name: SequenceName): void {
      switch (name) {
        case 'wake':
          toWalk(walkerAt(STAND_SPOT[0], STAND_SPOT[1], WALK_START_YAW));
          break;
        case 'mom':
        case 'closet':
        case 'bath':
          toWalk(afterDoor(DOORS[name], st));
          break;
        case 'eat':
          st.fed = true;
          toWalk(walkerAt(EAT_SPOT[0], EAT_SPOT[1], Math.PI / 2));
          break;
        case 'sit':
          done = true;
          break;
      }
    }

    function seqStep(r: Running, dt: number): void {
      const b = beatOf(r);
      if (!b) {
        seq = null;
        ended(r.name);
        return;
      }
      const prevT = r.t;
      r.t += dt;
      for (const s of b.sounds ?? []) if (s.t > prevT && s.t <= r.t) sfx.play(s.s);
      if (b.line !== undefined) {
        const line = HOUSE_LINES[b.line];
        const prev = r.k > 0 ? houseBeat(SEQUENCES[r.name][r.k - 1] ?? '') : undefined;
        if (line) {
          typeLine(line, r.t, prev?.line !== undefined ? 0.12 : 0.3, false);
          autoRead(line);
        }
      }
      if (r.t >= b.dur && (b.line === undefined || advanced)) {
        r.k++;
        r.t = 0;
        nextLine();
        if (r.k >= SEQUENCES[r.name].length) {
          seq = null;
          ended(r.name);
        }
      }
    }

    /** The boxes God bumps into right now (his own door, while shut). */
    function boxes(): readonly Box[] {
      return st.roomDoor < 0.6 ? [...HOUSE_BOXES, ROOM_DOOR_SHUT] : HOUSE_BOXES;
    }

    function openDoor(id: DoorId): void {
      armed[id] = false;
      if (route[0] === id) route.shift();
      start(id, walker);
    }

    /** Watching: once God has stood a moment, set him walking to the next stop on the route. */
    function autoWalk(dt: number): void {
      if (!auto || path || keys.size) return;
      routeWait += dt;
      if (routeWait < 0.9) return;
      routeWait = 0;
      while (route[0] === 'eat' && st.fed) route.shift();
      const next = route[0];
      if (!next) return;
      const from: [number, number] = [walker.x, walker.z];
      hasMoved = true;
      if (next === 'eat') path = findPath(from, EAT_SPOT);
      else if (next === 'sit') {
        // on the way back nothing in the hall stops him
        for (const id of Object.keys(armed) as DoorId[]) armed[id] = false;
        path = findPath(from, CHAIR_AWAY);
      } else {
        path = findPath(from, DOORS[next].spot);
        if (path) pendingDoor = next;
      }
      // a stop he cannot reach is skipped
      if (!path && next !== 'sit') route.shift();
    }

    function walkStep(dt: number): void {
      walkTime += dt;
      autoWalk(dt);
      if (camFrom) {
        camFrom.t += dt;
        if (camFrom.t >= CAM_HANDOFF) camFrom = null;
      }
      // the keys, in the camera's frame as it was when they went down (so the camera can swing round without turning the controls)
      const kz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
      const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      let dir: [number, number] | null = null;
      if (kx !== 0 || kz !== 0) {
        path = null;
        pendingDoor = null;
        if (inputYaw === null) inputYaw = camYaw;
        const [fx, fz] = facing(inputYaw);
        const dx = fx * kz - fz * kx;
        const dz = fz * kz + fx * kx;
        const n = Math.hypot(dx, dz) || 1;
        dir = [dx / n, dz / n];
        hasMoved = true;
      } else inputYaw = null;
      if (!dir && path) {
        const wp = path[0];
        if (wp) {
          const dx = wp[0] - walker.x;
          const dz = wp[1] - walker.z;
          const d = Math.hypot(dx, dz);
          if (d < (path.length > 1 ? 0.2 : 0.1)) path.shift();
          else dir = [dx / d, dz / d];
        }
        if (path.length === 0) path = null;
      }
      const before = walker;
      walker = stepWalker(walker, dir, dt, boxes());
      // a path that is not getting anywhere is given up
      if (path && walker.moved < 0.15) {
        stuck += dt;
        if (stuck > 0.6) {
          path = null;
          pendingDoor = null;
        }
      } else stuck = 0;
      camYaw = followYaw(camYaw, walker, dt);
      if (Math.floor(walker.phase * 2) !== Math.floor(before.phase * 2)) sfx.play('step');
      // his own door opens as he comes to it, and stays open
      if (!doorOpening && roomDoorWanted(walker) && st.roomDoor < DOOR_OPEN) {
        doorOpening = true;
        sfx.play('creak');
      }
      if (doorOpening) st.roomDoor = Math.min(DOOR_OPEN, st.roomDoor + 2.8 * dt);
      // the wrong doors: on contact, and again only once he has stepped a metre away
      for (const d of Object.values(DOORS)) {
        if (auto && route[0] === 'sit') break;
        if (!armed[d.id] && Math.hypot(walker.x - d.at[0], walker.z - d.at[1]) > 1.0) armed[d.id] = true;
      }
      const touching = doorContact(walker);
      if (touching && armed[touching]) return openDoor(touching);
      if (pendingDoor && !path) {
        const d = DOORS[pendingDoor];
        if (Math.hypot(walker.x - d.spot[0], walker.z - d.spot[1]) < 0.4) return openDoor(pendingDoor);
        pendingDoor = null;
      }
      if (!st.fed && atTable(walker)) return start('eat', walker);
      if (st.fed && atChair(walker)) return start('sit', walker);
    }

    function frame(dt: number): HouseFrame {
      if (seq) return sequenceFrame(seq.name, seq.k, seq.t, aspect, seq.ctx);
      const hintA = hasMoved ? 0 : smooth((walkTime - 1.2) / 0.5);
      const f = walkFrame(walker, camYaw, aspect, st, hintA);
      // the camera: settle onto God's back from the last shot, and ease out its small jumps against walls
      let cam = f.cam;
      if (camFrom) cam = lerpCam(camFrom.cam, cam, smooth(camFrom.t / CAM_HANDOFF));
      if (smoothCam) cam = lerpCam(smoothCam, cam, 1 - Math.exp(-dt * 14));
      smoothCam = cam;
      f.cam = cam;
      return f;
    }

    return {
      reset(roomDoor: number): void {
        st.fed = false;
        st.roomDoor = roomDoor;
        doorOpening = roomDoor >= DOOR_OPEN;
        hasMoved = false;
        done = false;
        lastCam = null;
        lastEndMix = 1;
        start('wake', walkerAt(STAND_SPOT[0], STAND_SPOT[1], 0));
      },
      get done(): boolean {
        return done;
      },
      walking,
      line(): Line | null {
        if (!seq) return null;
        const b = beatOf(seq);
        return b?.line === undefined ? null : (HOUSE_LINES[b.line] ?? null);
      },
      step(dt: number): void {
        if (done) return;
        if (seq) seqStep(seq, dt);
        else walkStep(dt);
      },
      /** Draw the current moment; a jump of the camera dissolves across from the frame before. */
      render(dt: number): void {
        const f = frame(dt);
        if (lastCam && lastEndMix < 1 && f.endMix < 1 && isCut(lastCam, f.cam)) {
          post.hold();
          hold = 1;
        }
        lastCam = f.cam;
        lastEndMix = f.endMix;
        const hint: Hint | null = f.hint > 0 ? { text: touchFirst ? WALK_HINT.touch : WALK_HINT.keys, alpha: f.hint } : null;
        applyHouse(f, clock, uiState(f.box.line), hint);
        draw({ pageMix: 0, endMix: f.endMix, shake: shakeOf(f), hold });
        hold = Math.max(0, hold - dt / CUT_DISSOLVE);
      },
      key(k: string, down: boolean): void {
        if (down) keys.add(k);
        else keys.delete(k);
      },
      clearKeys(): void {
        keys.clear();
        inputYaw = null;
      },
      /** E: open the wrong door God faces, if he is close. */
      use(): void {
        if (!walking()) return;
        const id = doorInReach(walker);
        if (id) {
          hasMoved = true;
          openDoor(id);
        }
      },
      /** A tap or click on the 3D view while walking: walk there, or to the door, the table or the chair tapped. */
      tap(ndcX: number, ndcY: number): void {
        if (!walking() || !rig) return;
        hasMoved = true;
        raycaster.setFromCamera(ndc.set(ndcX, ndcY), camera);
        const from: [number, number] = [walker.x, walker.z];
        for (const h of raycaster.intersectObjects(scene.children, true)) {
          if (!shown(h.object)) continue;
          const named = namedAncestor(h.object);
          if (named === 'God') continue;
          pendingDoor = null;
          const door = named ? TAP_DOORS[named] : undefined;
          if (door) {
            const d = DOORS[door];
            // already there: open it now
            if (Math.hypot(walker.x - d.spot[0], walker.z - d.spot[1]) < 0.4) return openDoor(door);
            path = findPath(from, d.spot);
            if (path) pendingDoor = door;
            return;
          }
          if (named && TAP_TABLE.has(named) && !st.fed) {
            path = findPath(from, EAT_SPOT);
            return;
          }
          if (named === 'Chair') {
            path = findPath(from, CHAIR_AWAY);
            return;
          }
          const goal = nearestFree(h.point.x, h.point.z, 1.2);
          path = goal ? findPath(from, goal) : null;
          return;
        }
      },
    };
  })();

  function houseTick(prev: number, now: number): void {
    if (disposed) return;
    govern(prev, now);
    const dt = Math.min(0.1, Math.max(0, (now - prev) / 1000));
    clock += dt;
    if (!rig) {
      // the models are still loading: the field, as it is
      fieldTex.needsUpdate = true;
      drawUiLayer({ rise: 0, line: null }, uiState(null), 0, null);
      draw({ pageMix: 0, endMix: 1 });
      raf = requestAnimationFrame((t) => houseTick(now, t));
      return;
    }
    house.step(dt);
    house.render(dt);
    if (house.done) {
      finish?.();
      finish = null;
      return;
    }
    raf = requestAnimationFrame((t) => houseTick(now, t));
  }

  // ------------------------------------------------------------ input

  const onPointer = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (onAdvance()) return;
    if (mode === 'house' && house.walking()) {
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      const y = -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
      house.tap(x, y);
    }
  };
  const WALK_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) onAdvance();
      return;
    }
    if (mode !== 'house') return;
    const k = e.key.toLowerCase();
    if (WALK_KEYS.has(k)) {
      e.preventDefault();
      sfx.unlock();
      house.key(k, true);
    } else if (k === 'e' && !e.repeat) {
      sfx.unlock();
      house.use();
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (WALK_KEYS.has(k)) house.key(k, false);
  };
  const onBlur = (): void => house.clearKeys();

  function listen(): void {
    el.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
  }
  function unlisten(): void {
    el.removeEventListener('pointerdown', onPointer);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  }

  const ro = new ResizeObserver(() => {
    resize();
    if (frozen) renderShot();
  });
  ro.observe(host);

  // ------------------------------------------------------------ frozen shots

  function renderShot(): void {
    if (!rig) return;
    if (houseShot) {
      const f = houseShotFrame(houseShot, aspect);
      const t = 'walk' in houseShot ? 0 : houseShot.t;
      const chars = f.box.line ? [...f.box.line.text].length : 0;
      applyHouse(f, 1.0 + t, { chars, waiting: false, time: 0 }, null);
      draw({ pageMix: 0, endMix: f.endMix, shake: shakeOf(f) });
      return;
    }
    const shot = openingShot ?? sizeShot;
    if (!shot) return;
    const i = beatIndex(shot.beat, cut.beats);
    const f = frameAt(i, shot.t, aspect, cut.beats);
    const line = f.box.line === null ? null : cut.lines[f.box.line];
    apply(f, 1.0 + shot.t, { chars: line ? [...line.text].length : 0, waiting: false, time: 0 });
    draw(f);
  }

  async function playFrozen(): Promise<void> {
    await loaded;
    if (disposed) return;
    if (!openingShot && !houseShot && !sizeShot) {
      const known = [...Object.keys(SHOTS), ...Object.keys(HOUSE_SHOTS), ...Object.keys(NEW_SIZE_SHOTS)];
      console.warn(`[room] unknown shot "${shotName}"; known: ${known.join(', ')}`);
    }
    renderShot();
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  }

  return {
    element: el,
    async playOpening() {
      if (frozen) return playFrozen();
      await loaded;
      if (disposed) return;
      mode = 'opening';
      cut = SCENE_1;
      beat = 0;
      beatT = 0;
      nextLine();
      listen();
      await new Promise<void>((resolve) => {
        finish = resolve;
        const t0 = performance.now();
        raf = requestAnimationFrame((t) => tick(t0, t));
      });
      unlisten();
    },
    async playHouse() {
      if (frozen) return playFrozen();
      if (disposed) return;
      mode = 'house';
      cancelAnimationFrame(raf);
      // God's door is as scene 1 left it (shut)
      const lastBeat = BEATS.length - 1;
      house.reset(frameAt(lastBeat, BEATS[lastBeat]?.dur ?? 0, aspect).door);
      nextLine();
      listen();
      await new Promise<void>((resolve) => {
        finish = resolve;
        const t0 = performance.now();
        raf = requestAnimationFrame((t) => houseTick(t0, t));
      });
      unlisten();
    },
    async playNewSize(size) {
      if (frozen) return playFrozen();
      if (disposed) return;
      mode = 'opening';
      cut = sizeCut(size);
      cancelAnimationFrame(raf);
      beat = 0;
      beatT = 0;
      nextLine();
      listen();
      await new Promise<void>((resolve) => {
        finish = resolve;
        // without the models there is no room to show: end at once, on the field
        loaded.catch(() => {
          finish?.();
          finish = null;
        });
        const t0 = performance.now();
        raf = requestAnimationFrame((t) => tick(t0, t));
      });
      cancelAnimationFrame(raf);
      unlisten();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      unlisten();
      sfx.dispose();
      post.dispose();
      kit.dispose();
      ramp?.dispose();
      pageTex.dispose();
      uiTex.dispose();
      monitorPageTex.dispose();
      fieldTex.dispose();
      screenMat.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat.dispose();
      });
      renderer.dispose();
      el.remove();
      finish?.();
      finish = null;
    },
  };
}
