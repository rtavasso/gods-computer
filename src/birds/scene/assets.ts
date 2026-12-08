// Loads every model the scene draws (public/birds/models), reporting
// progress for the loading page. The GLBs are authored in place: the yard,
// the hands and the phone sit where the doc's layout puts them (world
// coordinates), birds and bought items at their own origins.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SPECIES } from '../species.ts';

export interface BirdAsset {
  /** The species' model (never added to the scene: it is cloned per visit). */
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  /** Wingbeat length from the model's extras, seconds. */
  flapSeconds: number;
}

export interface Assets {
  yard: THREE.Group | null;
  hand: THREE.Group | null;
  handClips: THREE.AnimationClip[];
  phone: THREE.Group | null;
  seeds: THREE.Group | null;
  /** Bought items by shop id (tube, pinecone, house, bath, motioncam). */
  items: Map<string, THREE.Group>;
  /** Sponsor props (Watch, Can, SeedBag), if built. */
  props: THREE.Group | null;
  birds: Map<string, BirdAsset>;
  /** Files that failed (missing or unreadable). */
  missing: string[];
}

/** A bought item's file and the yard slot it stands at, by shop id. */
export const ITEM_FILES: readonly { id: string; file: string; slot: string }[] = [
  { id: 'tube', file: 'feeder-tube.glb', slot: 'Slot_tube' },
  { id: 'pinecone', file: 'feeder-pinecone.glb', slot: 'Slot_pinecone' },
  { id: 'house', file: 'birdhouse.glb', slot: 'Slot_house' },
  { id: 'bath', file: 'birdbath.glb', slot: 'Slot_bath' },
  { id: 'motioncam', file: 'trailcam.glb', slot: 'Slot_cam' },
];

/** The site's root (birds.html sits there). */
export function siteRoot(): string {
  return new URL('./', location.href).href;
}

/**
 * Where a model file is served. A host page may keep the models somewhere else
 * (the private preview stores them as uploaded assets): it sets
 * window.__BIRDS_MODEL_URLS to map a file name to its address.
 */
export function modelUrl(base: string, file: string): string {
  const map = (globalThis as { __BIRDS_MODEL_URLS?: Record<string, string> }).__BIRDS_MODEL_URLS;
  const url = map?.[file];
  return typeof url === 'string' ? url : base + file;
}

export interface Loaded {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

async function fetchGlb(loader: GLTFLoader, url: string, onBytes: (n: number) => void): Promise<Loaded | null> {
  try {
    const res = await fetch(url);
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    onBytes(buf.byteLength);
    const g = await loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
    return { scene: g.scene, animations: g.animations };
  } catch {
    return null;
  }
}

/**
 * One model loaded on its own, later than the rest (a habitat's place, the
 * sanctuary), with its bytes' progress (0 … 1, when the server says the size).
 * Null when it's missing or unreadable.
 */
export async function loadModel(file: string, progress: (f: number) => void = () => {}, base = new URL('birds/models/', siteRoot()).href): Promise<Loaded | null> {
  const url = modelUrl(base, file);
  try {
    const res = await fetch(url);
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('text/html')) return null;
    const size = Number(res.headers.get('content-length')) || 0;
    let buf: ArrayBuffer;
    if (size > 0 && res.body) {
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.byteLength;
        progress(Math.min(0.95, (got / size) * 0.95));
      }
      const all = new Uint8Array(got);
      let at = 0;
      for (const p of parts) {
        all.set(p, at);
        at += p.byteLength;
      }
      buf = all.buffer;
    } else {
      buf = await res.arrayBuffer();
    }
    progress(0.95);
    const g = await new GLTFLoader().parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
    progress(1);
    return { scene: g.scene, animations: g.animations };
  } catch {
    return null;
  }
}

/** Every model, in parallel. `progress` gets 0 … 1 as files arrive. */
export async function loadAssets(progress: (f: number) => void, base = new URL('birds/models/', siteRoot()).href): Promise<Assets> {
  const loader = new GLTFLoader();
  const files: string[] = [
    'yard.glb', 'hand-left.glb', 'phone.glb', 'seeds.glb', 'sponsor-props.glb',
    ...ITEM_FILES.map((i) => i.file),
    ...SPECIES.map((s) => `bird-${s.id}.glb`),
  ];
  let done = 0;
  progress(0);
  const missing: string[] = [];
  const results = await Promise.all(
    files.map(async (f) => {
      const r = await fetchGlb(loader, modelUrl(base, f), () => {});
      done++;
      progress(done / files.length);
      if (!r && f !== 'sponsor-props.glb') missing.push(f);
      return [f, r] as const;
    }),
  );
  const by = new Map(results);
  const birds = new Map<string, BirdAsset>();
  for (const s of SPECIES) {
    const r = by.get(`bird-${s.id}.glb`);
    if (!r) continue;
    const top = r.scene.children.find((c) => c.userData?.species !== undefined) ?? r.scene;
    const flap = Number((top.userData as { flapSeconds?: number }).flapSeconds) || 0.12;
    birds.set(s.id, { scene: r.scene, clips: r.animations, flapSeconds: flap });
  }
  const items = new Map<string, THREE.Group>();
  for (const it of ITEM_FILES) {
    const r = by.get(it.file);
    if (r) items.set(it.id, r.scene);
  }
  const hand = by.get('hand-left.glb') ?? null;
  return {
    yard: by.get('yard.glb')?.scene ?? null,
    hand: hand?.scene ?? null,
    handClips: hand?.animations ?? [],
    phone: by.get('phone.glb')?.scene ?? null,
    seeds: by.get('seeds.glb')?.scene ?? null,
    items,
    props: by.get('sponsor-props.glb')?.scene ?? null,
    birds,
    missing,
  };
}
