// The habitats you build, as places to stand (step 6): each is its own model,
// place-<id>.glb, laid out like the yard (eye at 0, 1.6, 0 looking −Z, the
// hand and the phone where they always are) with its own Perch_* empties and
// Slot_product / Slot_bag for a deal's can and bag. A place is loaded the
// first time a day is spent there (the loading page covers the wait) and
// kept; the yard stays loaded. A place whose model is missing falls back to
// the yard, with one warning.
import * as THREE from 'three';
import type { PlaceId } from '../contract.ts';
import type { HabitatId } from '../place-perches.ts';
import { loadModel } from './assets.ts';

export type { HabitatId };

/** idle: never asked for. loading: on its way. ready: in hand. failed: missing or unreadable (the yard stands in). */
export type PlaceLoad = 'idle' | 'loading' | 'ready' | 'failed';

export interface PlacePick {
  /** The place the world shows now. */
  show: PlaceId;
  /** A habitat to start loading now (it was never asked for). */
  load: HabitatId | null;
  /** Today's place is still on its way: the loading page stays up and the day waits. */
  waiting: boolean;
}

/** The file a habitat's model lives in. */
export function placeFile(id: HabitatId): string {
  return `place-${id}.glb`;
}

/**
 * What the world shows when today's place is `want`: the yard for the yard,
 * a loaded habitat as itself, the yard behind the loading page while a
 * habitat is on its way, and the yard for good when its model is missing.
 */
export function placeToShow(want: PlaceId, load: (id: HabitatId) => PlaceLoad): PlacePick {
  if (want === 'yard') return { show: 'yard', load: null, waiting: false };
  const st = load(want);
  if (st === 'ready') return { show: want, load: null, waiting: false };
  if (st === 'failed') return { show: 'yard', load: null, waiting: false };
  return { show: 'yard', load: st === 'idle' ? want : null, waiting: true };
}

/**
 * Mark a place model for the pencil the way the yard is marked: the whole of
 * it 'yard' (looser, lighter with distance), anything named Far* as
 * construction lines; a kind the model sets itself (glTF extras) wins.
 * Nodes named Hide_* are authoring helpers and stay hidden, and so do any
 * lights the file brought (the scene has its own sun and sky).
 */
export function markPlace(model: THREE.Object3D): void {
  if (!model.userData.sketchKind) model.userData.sketchKind = 'yard';
  model.traverse((o) => {
    if (o === model) return;
    if (o.name.startsWith('Hide_') || (o as THREE.Light).isLight) o.visible = false;
    if (/^Far/.test(o.name) && !o.userData.sketchKind) o.userData.sketchKind = 'far';
  });
}

/** A named empty's world position, or null when the model has none. */
export function slotPos(model: THREE.Object3D | null, name: string): [number, number, number] | null {
  const o = model?.getObjectByName(name);
  if (!o) return null;
  o.updateWorldMatrix(true, false);
  const v = o.getWorldPosition(new THREE.Vector3());
  return [v.x, v.y, v.z];
}

/** The habitats' models, loaded on first use and kept. */
export class PlaceModels {
  private states = new Map<HabitatId, PlaceLoad>();
  private models = new Map<HabitatId, THREE.Group>();
  private pending = new Map<HabitatId, Promise<THREE.Group | null>>();
  private warned = new Set<HabitatId>();

  private readonly fetchModel: (file: string, progress: (f: number) => void) => Promise<{ scene: THREE.Group } | null>;
  private readonly warn: (msg: string) => void;

  constructor(
    fetchModel: (file: string, progress: (f: number) => void) => Promise<{ scene: THREE.Group } | null> = loadModel,
    warn: (msg: string) => void = (m) => console.warn(m),
  ) {
    this.fetchModel = fetchModel;
    this.warn = warn;
  }

  state(id: HabitatId): PlaceLoad {
    return this.states.get(id) ?? 'idle';
  }

  model(id: HabitatId): THREE.Group | null {
    return this.models.get(id) ?? null;
  }

  /** Every habitat that failed (for the dev hooks). */
  failed(): HabitatId[] {
    return [...this.states].filter(([, s]) => s === 'failed').map(([id]) => id);
  }

  /** Load a habitat once (later calls share the first); null when it's missing. */
  load(id: HabitatId, progress: (f: number) => void = () => {}): Promise<THREE.Group | null> {
    const had = this.pending.get(id);
    if (had) return had;
    this.states.set(id, 'loading');
    const p = this.fetchModel(placeFile(id), progress).then(
      (r) => r,
      () => null,
    ).then((r) => {
      if (!r) {
        this.states.set(id, 'failed');
        if (!this.warned.has(id)) {
          this.warned.add(id);
          this.warn(`[birds] ${placeFile(id)} is missing: the yard stands in for the ${id}`);
        }
        return null;
      }
      markPlace(r.scene);
      r.scene.name = `Place_${id}`;
      this.models.set(id, r.scene);
      this.states.set(id, 'ready');
      return r.scene;
    });
    this.pending.set(id, p);
    return p;
  }
}
