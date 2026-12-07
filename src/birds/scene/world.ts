// The yard as it is today: the yard model, the items you've bought at their
// slots, and whatever your sponsors make you live with (a watch on your
// wrist, a can in the shot, a bag of their seed on the fence post).
import * as THREE from 'three';
import type { Assets } from './assets.ts';
import { ITEM_FILES } from './assets.ts';
import type { DealMod } from '../contract.ts';
import { GRAPHITE, displayFont, fillPaper, loadSceneFonts, textFont } from './pencil.ts';
import { productSpot } from '../sim/places.ts';
import { EYE, PHONE_EYE } from '../numbers.ts';

/** Where the sponsor's can stands: where the sim judges "the product in frame" from. */
export const PRODUCT_AT = new THREE.Vector3(...productSpot());
/** Where the sponsor's seed bag sits: a fence post top in plain view. */
export const BAG_AT = new THREE.Vector3(0.5, 1.12, -4.2);

export class Yard {
  readonly group = new THREE.Group();
  private items = new Map<string, THREE.Object3D>();
  private watch: THREE.Object3D | null = null;
  private can: THREE.Object3D | null = null;
  private bag: THREE.Object3D | null = null;
  private labels = new Map<THREE.Object3D, { brand: string; tex: THREE.CanvasTexture | null }>();
  private wrist: THREE.Object3D | null;

  constructor(assets: Assets, wrist: THREE.Object3D | null) {
    this.group.name = 'Yard';
    this.wrist = wrist;
    const yard = assets.yard;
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
      this.group.add(yard);
      yard.updateMatrixWorld(true);
      for (const it of ITEM_FILES) {
        const model = assets.items.get(it.id);
        const slot = yard.getObjectByName(it.slot);
        if (!model || !slot) continue;
        model.userData.sketchKind = 'yard';
        slot.getWorldPosition(model.position);
        slot.getWorldQuaternion(model.quaternion);
        model.visible = false;
        this.group.add(model);
        this.items.set(it.id, model);
      }
    }
    const props = assets.props ?? standInProps();
    const pick = (n: string) => props.getObjectByName(n) ?? null;
    this.watch = pick('Watch');
    this.can = pick('Can');
    this.bag = pick('SeedBag');
    for (const o of [this.watch, this.can, this.bag]) {
      if (!o) continue;
      o.removeFromParent();
      o.userData.sketchKind = 'subject';
      o.visible = false;
      this.labels.set(o, { brand: '', tex: null });
    }
    // label toward you (+Z is a prop's front)
    if (this.can) {
      this.can.position.copy(PRODUCT_AT);
      this.can.rotation.set(0, facing(PRODUCT_AT, PHONE_EYE) - 0.25, 0);
      this.group.add(this.can);
    }
    if (this.bag) {
      this.bag.position.copy(BAG_AT);
      this.bag.rotation.set(0, facing(BAG_AT, EYE), 0);
      this.group.add(this.bag);
    }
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

  /** Bought items shown, sponsor props shown with their brand lettered on. */
  sync(owned: Record<string, boolean>, mods: readonly DealMod[]): void {
    for (const [id, o] of this.items) o.visible = !!owned[id];
    const brandOf = (k: DealMod['kind']) => mods.find((m) => m.kind === k)?.brand ?? null;
    this.show(this.watch, brandOf('watch'));
    this.show(this.can, brandOf('product'));
    this.show(this.bag, brandOf('sponsor-seed'));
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
 * a 330 ml can, a paper seed bag and a fitness watch, each with a Label mesh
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

  root.add(can, bag, watch);
  return root;
}

/** A sponsor's label, lettered on a canvas (UV 0..1 on the prop's Label mesh). */
export function labelTexture(brand: string, kind: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const loud = kind === 'Can';
  if (loud) {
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
