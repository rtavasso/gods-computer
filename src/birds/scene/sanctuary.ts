// The sanctuary's drawings for the sketchbook (step 6): the empty lot beside
// the house with what you've built on it, drawn by the game's own sketch
// renderer from sanctuary.glb, so the book's pages and the yard are one hand.
//
// sanctuary.glb (art: blender/birds/) holds, per building id, three top-level
// variants: Bldg_<id> (built), Scaffold_<id> (going up) and Plan_<id> (a
// faint outline: planned or still locked), plus glTF cameras Cam_map (the
// whole lot from above) and Cam_<id> (one building, close). Each drawing
// shows exactly one variant per building, from the building's state in
// PaperModel.sanctuary. The model loads the first time a drawing is asked
// for; drawings are cached and drawn again only when the states (or the
// mood's colour) change. Null while not ready, or when the model or a camera
// is missing (the pages draw their own pencil placeholder then).
import * as THREE from 'three';
import { BUILDING_IDS, type BuildingId, type BuildingView, type PaperModel, type SanctuaryImages, type SanctuaryPage } from '../contract.ts';
import { createSketchLights, type SketchLights, type SketchRenderer } from '../render/index.ts';
import { loadModel } from './assets.ts';

export type SanctuaryVariant = 'Bldg' | 'Scaffold' | 'Plan';
export const SANCTUARY_VARIANTS: readonly SanctuaryVariant[] = ['Bldg', 'Scaffold', 'Plan'];
export const SANCTUARY_FILE = 'sanctuary.glb';

/** open → built, building → scaffolding, plan or locked → the faint outline. */
export function variantFor(state: BuildingView['state']): SanctuaryVariant {
  return state === 'open' ? 'Bldg' : state === 'building' ? 'Scaffold' : 'Plan';
}

/** Each building's state as the page has it (a building the page doesn't list is a plan). */
export function buildingStates(page: SanctuaryPage | null | undefined): Record<BuildingId, BuildingView['state']> {
  const out = {} as Record<BuildingId, BuildingView['state']>;
  for (const id of BUILDING_IDS) out[id] = 'plan';
  for (const b of page?.buildings ?? []) if ((BUILDING_IDS as readonly string[]).includes(b.id)) out[b.id] = b.state;
  return out;
}

/** What a drawing depends on: every building's variant, and the colour (in steps of a tenth). */
export function drawingKey(states: Record<BuildingId, BuildingView['state']>, colour: number): string {
  return `${BUILDING_IDS.map((id) => variantFor(states[id])[0]).join('')}|${Math.round(Math.max(0, Math.min(1, colour)) * 10)}`;
}

/**
 * Show exactly one variant per building (by its top-level node, or a node
 * anywhere when the art nests them), hide authoring helpers (Hide_*), and
 * pencil the plans as construction lines. Returns the nodes shown, by id.
 */
export function showVariants(model: THREE.Object3D, states: Record<BuildingId, BuildingView['state']>): Partial<Record<BuildingId, THREE.Object3D>> {
  const shown: Partial<Record<BuildingId, THREE.Object3D>> = {};
  for (const id of BUILDING_IDS) {
    const want = variantFor(states[id]);
    for (const v of SANCTUARY_VARIANTS) {
      const node = model.getObjectByName(`${v}_${id}`);
      if (!node) continue;
      node.visible = v === want;
      if (v === want) shown[id] = node;
    }
  }
  return shown;
}

/** Mark the model for the pencil once: the lot 'yard', the plans 'far' (faint construction lines); a kind the art sets itself wins. Helpers (Hide_*) and the file's own lights stay hidden. */
export function markSanctuary(model: THREE.Object3D): void {
  if (!model.userData.sketchKind) model.userData.sketchKind = 'yard';
  model.traverse((o) => {
    if (o.name.startsWith('Hide_') || (o as THREE.Light).isLight) o.visible = false;
    if (o.name.startsWith('Plan_') && !o.userData.sketchKind) o.userData.sketchKind = 'far';
  });
}

/** A camera node's view (a glTF camera, or an empty with one under it, or an empty looking down its −Z), or null. */
export function cameraView(model: THREE.Object3D, name: string): { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; aspect: number } | null {
  const node = model.getObjectByName(name);
  if (!node) return null;
  const cam = (node as THREE.PerspectiveCamera).isPerspectiveCamera
    ? (node as THREE.PerspectiveCamera)
    : ((node.children.find((c) => (c as THREE.PerspectiveCamera).isPerspectiveCamera) as THREE.PerspectiveCamera | undefined) ?? null);
  const src = cam ?? node;
  src.updateWorldMatrix(true, false);
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  src.matrixWorld.decompose(pos, quat, new THREE.Vector3());
  const fov = cam ? cam.fov : 40;
  // a glTF camera without an aspect ratio reads as 1; the pages are landscape, so a square view stays square
  const aspect = cam ? Math.max(0.6, Math.min(2.2, cam.aspect || 1)) : 4 / 3;
  return { pos, quat, fov, aspect };
}

export interface SanctuaryDrawingsOptions {
  sk: Pick<SketchRenderer, 'renderPhoto' | 'prepare'>;
  /** The paper model (its sanctuary page has the buildings' states). */
  paper(): PaperModel;
  /** 0 … 1: the mood's colour, as the yard is drawn (default 1). */
  colour?(): number;
  /** The model (default: sanctuary.glb from the models folder). */
  load?(): Promise<THREE.Group | null>;
  /** Longest side, px: the map and a building's close view. */
  mapSize?: number;
  buildingSize?: number;
  /**
   * The lot is drawn as a model at this scale (default DRAWN_SCALE). The
   * pencil draws the yard looser and lighter with distance; the lot's real
   * 30 to 40 m from its cameras would leave it nearly blank, so it's drawn
   * as an architect's model at arm's length: the same picture, the yard's
   * near hand.
   */
  modelScale?: number;
  warn?(msg: string): void;
}

export type SanctuaryLoad = 'idle' | 'loading' | 'ready' | 'failed';

export interface SanctuaryDrawings extends SanctuaryImages {
  readonly state: SanctuaryLoad;
  /** Start loading now (idempotent); resolves true once ready. */
  ready(): Promise<boolean>;
  /** Drawings made so far (for tests and the dev hooks). */
  readonly renders: number;
  dispose(): void;
}

/** The time of day the sanctuary is drawn at: a clear morning, long enough shadows to read the forms. */
const SANCTUARY_DAYLIGHT = 0.3;
/** The scale the lot is drawn at (see SanctuaryDrawingsOptions.modelScale). 0.12 still read faint on the map; 0.05 keeps the hatching and tone (reviewed 2026-12-07). */
export const DRAWN_SCALE = 0.05;

export function createSanctuaryImages(opts: SanctuaryDrawingsOptions): SanctuaryDrawings {
  const warn = opts.warn ?? ((m: string) => console.warn(m));
  const mapSize = opts.mapSize ?? 1400;
  const buildingSize = opts.buildingSize ?? 900;
  const scene = new THREE.Scene();
  scene.name = 'Sanctuary';
  const holder = new THREE.Group();
  holder.scale.setScalar(opts.modelScale ?? DRAWN_SCALE);
  scene.add(holder);
  let lights: SketchLights | null = null;
  let model: THREE.Group | null = null;
  let state: SanctuaryLoad = 'idle';
  let pending: Promise<boolean> | null = null;
  let renders = 0;
  const cam = new THREE.PerspectiveCamera(40, 4 / 3, 0.05, 400);
  const cache = new Map<string, { key: string; image: HTMLCanvasElement | null }>();
  const warned = new Set<string>();
  const warnOnce = (k: string, msg: string): void => {
    if (warned.has(k)) return;
    warned.add(k);
    warn(msg);
  };
  const box = new THREE.Box3();
  const mid = new THREE.Vector3();
  const size = new THREE.Vector3();

  function ready(): Promise<boolean> {
    if (pending) return pending;
    state = 'loading';
    const load = opts.load ?? (() => loadModel(SANCTUARY_FILE).then((r) => r?.scene ?? null));
    pending = load()
      .catch(() => null)
      .then((g) => {
        if (!g) {
          state = 'failed';
          warnOnce('file', `[birds] ${SANCTUARY_FILE} is missing: the sanctuary pages draw their placeholders`);
          return false;
        }
        model = g;
        markSanctuary(g);
        opts.sk.prepare(g, 'yard');
        holder.add(g);
        lights = createSketchLights(scene, { shadowSize: 2048, daylight: SANCTUARY_DAYLIGHT });
        g.updateMatrixWorld(true);
        state = 'ready';
        return true;
      });
    return pending;
  }

  /** Draw (or reuse) the view from camera `camName`, the shadow focused on `focus` (the lot, or one building). */
  function draw(slot: string, camName: string, longSide: number, focus: (shown: Partial<Record<BuildingId, THREE.Object3D>>) => THREE.Object3D | null): HTMLCanvasElement | null {
    if (state !== 'ready') {
      if (state === 'idle') void ready();
      return null;
    }
    const g = model!;
    const states = buildingStates(opts.paper().sanctuary);
    const colour = opts.colour?.() ?? 1;
    const key = drawingKey(states, colour);
    const had = cache.get(slot);
    if (had && had.key === key) return had.image;
    const view = cameraView(g, camName);
    if (!view) {
      warnOnce(camName, `[birds] ${SANCTUARY_FILE} has no ${camName} camera`);
      cache.set(slot, { key, image: null });
      return null;
    }
    const shown = showVariants(g, states);
    g.updateMatrixWorld(true);
    const target = focus(shown) ?? g;
    box.setFromObject(target);
    if (!box.isEmpty() && lights) {
      box.getCenter(mid);
      box.getSize(size);
      lights.focusShadow(mid, Math.max(0.3, Math.max(size.x, size.y, size.z) * 0.6));
    }
    cam.near = 0.05 * holder.scale.x;
    cam.far = 400 * holder.scale.x;
    cam.position.copy(view.pos);
    cam.quaternion.copy(view.quat);
    cam.fov = view.fov;
    cam.aspect = view.aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const w = view.aspect >= 1 ? longSide : Math.round(longSide * view.aspect);
    const h = view.aspect >= 1 ? Math.round(longSide / view.aspect) : longSide;
    const image = opts.sk.renderPhoto(scene, cam, w, h, { colour: Math.max(0.25, Math.min(1, colour)), vignette: 1, filter: 0, screens: false });
    renders++;
    cache.set(slot, { key, image });
    return image;
  }

  return {
    get state() {
      return state;
    },
    get renders() {
      return renders;
    },
    ready,
    map() {
      return draw('map', 'Cam_map', mapSize, () => null);
    },
    building(id: BuildingId) {
      if (!(BUILDING_IDS as readonly string[]).includes(id)) return null;
      return draw(`b:${id}`, `Cam_${id}`, buildingSize, (shown) => shown[id] ?? null);
    },
    dispose() {
      lights?.dispose();
      if (model) holder.remove(model);
      cache.clear();
    },
  };
}
