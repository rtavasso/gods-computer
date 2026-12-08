// The world you stand in: the yard as it is today (the yard model, the items
// you've bought at their slots), or a habitat you built (step 6: its own
// place model, the yard's items left at home), and whatever your sponsors
// make you live with wherever you are (a watch on your wrist, a can in the
// shot, or Perchance's cap, a bag of their seed in plain view). The hands, the phone and the
// birds are drawn by game.ts the same everywhere.
import * as THREE from 'three';
import type { Assets } from './assets.ts';
import { ITEM_FILES } from './assets.ts';
import type { DealMod, PlaceId } from '../contract.ts';
import { GRAPHITE, displayFont, fillPaper, loadSceneFonts, textFont } from './pencil.ts';
import { YARD_BAG, productSpot } from '../sim/places.ts';
import { PERCHANCE_BRAND } from '../sim/sponsors.ts';
import { EYE, PHONE_EYE } from '../numbers.ts';
import { slotPos, type HabitatId } from './place.ts';

type Vec3 = [number, number, number];

/** Where the sponsor's can stands in the yard: where the sim judges "the product in frame" from. */
export const PRODUCT_AT = new THREE.Vector3(...productSpot());
/** Where the sponsor's seed bag sits in the yard: a fence post top in plain view. */
export const BAG_AT = new THREE.Vector3(...YARD_BAG);

/** Where today's can and bag stand: the place's own slot when its model has one, else the sim's spot. */
export function propSpots(model: THREE.Object3D | null, fallback: { product: Vec3; bag: Vec3 }): { product: Vec3; bag: Vec3 } {
  return {
    product: slotPos(model, 'Slot_product') ?? fallback.product,
    bag: slotPos(model, 'Slot_bag') ?? fallback.bag,
  };
}

export class World {
  readonly group = new THREE.Group();
  /** Where the can stands now (its base). */
  readonly productAt = PRODUCT_AT.clone();
  /** Where the bag sits now. */
  readonly bagAt = BAG_AT.clone();
  /** The yard model and the bought items: hidden while you stand somewhere else. */
  private yardRoot = new THREE.Group();
  private yardModel: THREE.Object3D | null;
  private places = new Map<HabitatId, THREE.Object3D>();
  private shown: PlaceId = 'yard';
  private items = new Map<string, THREE.Object3D>();
  private watch: THREE.Object3D | null = null;
  private can: THREE.Object3D | null = null;
  /** Perchance's cap: stands where the can would, while its deal runs. */
  private cap: THREE.Object3D | null = null;
  private bag: THREE.Object3D | null = null;
  private labels = new Map<THREE.Object3D, { brand: string; tex: THREE.CanvasTexture | null }>();
  private wrist: THREE.Object3D | null;

  constructor(assets: Assets, wrist: THREE.Object3D | null) {
    this.group.name = 'World';
    this.yardRoot.name = 'Yard';
    this.group.add(this.yardRoot);
    this.wrist = wrist;
    const yard = assets.yard;
    this.yardModel = yard;
    if (yard) {
      yard.userData.sketchKind = 'yard';
      for (const n of ['FarTreeLine', 'FarTrees', 'House', 'Shed']) {
        const o = yard.getObjectByName(n);
        if (o) o.userData.sketchKind = 'far';
      }
      // the worn patches where seed lands: their warm earth hatched into loud orange stripes in the sun;
      // pulled toward the lawn's grey-brown they read as bare ground, not a stray mark
      yard.getObjectByName('BarePatches')?.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          const c = (m as THREE.MeshStandardMaterial).color;
          if (c) c.setRGB(0.8, 0.98, 1.45);
        }
      });
      this.yardRoot.add(yard);
      yard.updateMatrixWorld(true);
      for (const it of ITEM_FILES) {
        const model = assets.items.get(it.id);
        const slot = yard.getObjectByName(it.slot);
        if (!model || !slot) continue;
        model.userData.sketchKind = 'yard';
        slot.getWorldPosition(model.position);
        slot.getWorldQuaternion(model.quaternion);
        model.visible = false;
        this.yardRoot.add(model);
        this.items.set(it.id, model);
      }
    }
    const props = assets.props ?? standInProps();
    const pick = (n: string) => props.getObjectByName(n) ?? null;
    this.watch = pick('Watch');
    this.can = pick('Can');
    this.cap = pick('Cap');
    this.bag = pick('SeedBag');
    for (const o of [this.watch, this.can, this.cap, this.bag]) {
      if (!o) continue;
      o.removeFromParent();
      o.userData.sketchKind = 'subject';
      o.visible = false;
      this.labels.set(o, { brand: '', tex: null });
    }
    if (this.can) this.group.add(this.can);
    if (this.cap) this.group.add(this.cap);
    if (this.bag) this.group.add(this.bag);
    this.placeProps();
    if (this.watch) {
      if (this.wrist) {
        this.watch.position.set(0, 0, 0);
        this.watch.quaternion.identity();
        this.wrist.add(this.watch);
      } else {
        this.group.add(this.watch);
      }
    }
  }

  /** The place showing now. */
  get place(): PlaceId {
    return this.shown;
  }

  hasPlace(id: HabitatId): boolean {
    return this.places.has(id);
  }

  /** A habitat's model, loaded (place.ts PlaceModels): kept hidden until it's today's place. */
  addPlace(id: HabitatId, model: THREE.Object3D): void {
    if (this.places.has(id)) return;
    model.visible = this.shown === id;
    model.updateMatrixWorld(true);
    this.group.add(model);
    this.places.set(id, model);
  }

  /** The model of a place (the yard's own, or a loaded habitat's). */
  modelOf(id: PlaceId): THREE.Object3D | null {
    return id === 'yard' ? this.yardModel : (this.places.get(id) ?? null);
  }

  /**
   * Stand in `id` (a habitat must have been added; else the yard shows): its
   * model alone, the can and the bag at its Slot_product / Slot_bag (or at
   * `fallback`, the sim's spots, when it has none).
   */
  setPlace(id: PlaceId, fallback: { product: Vec3; bag: Vec3 }): void {
    const show: PlaceId = id === 'yard' || this.places.has(id) ? id : 'yard';
    if (show !== this.shown) {
      this.shown = show;
      this.yardRoot.visible = show === 'yard';
      for (const [pid, m] of this.places) m.visible = pid === show;
    }
    const s = this.spotsAt(show, fallback);
    if (!near(this.productAt, s.product) || !near(this.bagAt, s.bag)) {
      this.productAt.set(...s.product);
      this.bagAt.set(...s.bag);
      this.placeProps();
    }
  }

  /** The place's own slots, read once per model (a model is never moved). */
  private slots = new Map<PlaceId, { product: Vec3 | null; bag: Vec3 | null }>();
  private spotsAt(id: PlaceId, fallback: { product: Vec3; bag: Vec3 }): { product: Vec3; bag: Vec3 } {
    let sl = this.slots.get(id);
    if (!sl) {
      const m = this.modelOf(id);
      sl = { product: slotPos(m, 'Slot_product'), bag: slotPos(m, 'Slot_bag') };
      this.slots.set(id, sl);
    }
    return { product: sl.product ?? fallback.product, bag: sl.bag ?? fallback.bag };
  }

  /** Run `f` with the yard showing (a motion-cam photo is always of the yard), then put today's place back. */
  withYard<T>(f: () => T): T {
    if (this.shown === 'yard') return f();
    const was = this.shown;
    const m = this.places.get(was as HabitatId);
    this.yardRoot.visible = true;
    if (m) m.visible = false;
    try {
      return f();
    } finally {
      this.yardRoot.visible = false;
      if (m) m.visible = true;
    }
  }

  /** Bought items shown (in the yard), sponsor props shown with their brand lettered on (everywhere). */
  sync(owned: Record<string, boolean>, mods: readonly DealMod[]): void {
    for (const [id, o] of this.items) o.visible = !!owned[id];
    const brandOf = (k: DealMod['kind']) => mods.find((m) => m.kind === k)?.brand ?? null;
    this.show(this.watch, brandOf('watch'));
    // Perchance's product is its cap (the can stands in if the cap's model is missing)
    const product = brandOf('product');
    const cap = product === PERCHANCE_BRAND && this.cap !== null;
    this.show(this.can, cap ? null : product);
    this.show(this.cap, cap ? product : null);
    this.show(this.bag, brandOf('sponsor-seed'));
  }

  /** The can (or the cap) and the bag at today's spots, labels toward you (+Z is a prop's front). */
  private placeProps(): void {
    if (this.can) {
      this.can.position.copy(this.productAt);
      this.can.rotation.set(0, facing(this.productAt, PHONE_EYE) - 0.25, 0);
    }
    if (this.cap) {
      // set down crown up, its brim (and the label above it) turned three-quarters toward you
      this.cap.position.copy(this.productAt);
      this.cap.rotation.set(0, facing(this.productAt, PHONE_EYE) - 0.45, 0);
    }
    if (this.bag) {
      this.bag.position.copy(this.bagAt);
      this.bag.rotation.set(0, facing(this.bagAt, EYE), 0);
    }
  }

  private show(o: THREE.Object3D | null, brand: string | null): void {
    if (!o) return;
    o.visible = brand !== null;
    if (!brand) return;
    const l = this.labels.get(o);
    if (!l || l.brand === brand) return;
    l.brand = brand;
    const label = o.getObjectByName('Label') as THREE.Mesh | undefined;
    if (!label) return;
    const tex = labelTexture(brand, o.name);
    l.tex?.dispose();
    l.tex = tex;
    const m = label.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    if (m && 'map' in m) {
      m.map = tex;
      if ('color' in m && m.color) m.color.set(0xffffff);
      m.needsUpdate = true;
    }
  }
}

function near(v: THREE.Vector3, p: Vec3): boolean {
  return Math.abs(v.x - p[0]) < 1e-6 && Math.abs(v.y - p[1]) < 1e-6 && Math.abs(v.z - p[2]) < 1e-6;
}

/** The yaw that turns an object's +Z toward `to`. */
function facing(from: THREE.Vector3, to: readonly [number, number, number]): number {
  return Math.atan2(to[0] - from.x, to[2] - from.z);
}

/** glTF's v runs down the image: flip three's built-in UVs to match the labels. */
function gltfUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  return geo;
}

/**
 * Code-made sponsor props, used until the art pass's sponsor-props.glb lands:
 * a 330 ml can, a paper seed bag, a fitness watch and a cap, each with a Label mesh
 * (UV 0 … 1, front +Z) that gets the brand lettered on.
 */
export function standInProps(): THREE.Group {
  const root = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9bcc2, metalness: 0.7, roughness: 0.35 });
  const label = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });

  const can = new THREE.Group();
  can.name = 'Can';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.122, 32), metal);
  body.position.y = 0.061;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.031, 0.008, 32), metal);
  lid.position.y = 0.126;
  // the label wraps the can with its middle (u 0.5) at +Z
  const wrap = new THREE.Mesh(gltfUv(new THREE.CylinderGeometry(0.0335, 0.0335, 0.1, 48, 1, true, -Math.PI, Math.PI * 2)), label());
  wrap.name = 'Label';
  wrap.position.y = 0.061;
  can.add(body, lid, wrap);

  const bag = new THREE.Group();
  bag.name = 'SeedBag';
  const paper = new THREE.MeshStandardMaterial({ color: 0xd8c9a6, roughness: 0.95 });
  const sack = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 0.07), paper);
  sack.position.y = 0.11;
  const fold = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.05), paper);
  fold.position.set(0, 0.232, -0.004);
  fold.rotation.x = 0.25;
  const front = new THREE.Mesh(gltfUv(new THREE.PlaneGeometry(0.14, 0.07)), label());
  front.name = 'Label';
  front.position.set(0, 0.12, 0.0355);
  bag.add(sack, fold, front);

  const watch = new THREE.Group();
  watch.name = 'Watch';
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0055, 10, 40), new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.8 }));
  strap.rotation.x = Math.PI / 2;
  strap.scale.set(1, 0.78, 1);
  const face = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.009, 0.042), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.3 }));
  face.position.set(0, 0, -0.026);
  const screen = new THREE.Mesh(gltfUv(new THREE.PlaneGeometry(0.03, 0.036)), label());
  screen.name = 'Label';
  screen.rotation.x = Math.PI / 2;
  screen.position.set(0, 0, -0.0312);
  watch.add(strap, face, screen);

  // Perchance's cap, set down crown up with its brim toward +Z
  const cap = new THREE.Group();
  cap.name = 'Cap';
  const twill = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.93 });
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.09, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), twill);
  crown.scale.set(1, 1.3, 0.88);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.004, 24, 1, false, -Math.PI / 2, Math.PI), twill);
  brim.scale.set(1.2, 1, 1);
  brim.position.set(0, 0.006, 0.07);
  const patch = new THREE.Mesh(gltfUv(new THREE.PlaneGeometry(0.092, 0.046)), label());
  patch.name = 'Label';
  patch.position.set(0, 0.054, 0.072);
  patch.rotation.x = -0.45;
  cap.add(crown, brim, patch);

  root.add(can, bag, watch, cap);
  return root;
}

/** A sponsor's label, lettered on a canvas (UV 0..1 on the prop's Label mesh). */
export function labelTexture(brand: string, kind: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const loud = kind === 'Can';
  if (kind === 'Cap') {
    // stitched on the crown: the twill's own dark, lime lettering
    g.fillStyle = '#1d1d24';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#c8f03a';
    g.font = displayFont(88, 800);
    g.textAlign = 'center';
    g.fillText(brand.toUpperCase(), 256, 146, 470);
    g.fillRect(70, 176, 372, 9);
  } else if (loud) {
    // an energy drink: loud
    const grad = g.createLinearGradient(0, 0, 512, 256);
    grad.addColorStop(0, '#1d1d24');
    grad.addColorStop(1, '#2b2a3a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#c8f03a';
    g.font = displayFont(78, 800);
    g.textAlign = 'center';
    g.fillText(brand.toUpperCase(), 256, 150, 480);
    g.fillRect(40, 178, 432, 10);
  } else {
    fillPaper(g, 0, 0, 512, 256);
    g.fillStyle = '#b8452e';
    g.fillRect(0, 0, 512, 46);
    g.fillRect(0, 210, 512, 46);
    g.fillStyle = GRAPHITE;
    g.font = displayFont(60, 700);
    g.textAlign = 'center';
    g.fillText(brand, 256, 140, 470);
    g.font = textFont(24, 600);
    g.fillText(kind === 'Watch' ? 'WRIST COACH' : 'PREMIUM BLEND', 256, 182);
  }
  void loadSceneFonts();
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
