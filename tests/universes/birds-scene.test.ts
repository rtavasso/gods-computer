// The bird game's 3D scene, the parts that are plain numbers: how an
// individual's marks change its model, how the phone is held so its screen
// faces you upright, the viewfinder's lens (the photo's frame lands exactly
// in the camera app's 4:5 box), the camera app laid onto the projected
// screen, how long clues stay, and the screenshot samples. Step 6: which
// place the world shows (and the yard when a habitat's model is missing),
// the props at a place's slots, the sanctuary's drawings (one variant per
// building, drawn again only when the states change), the phone's taps
// routed per app, and the band on the tag.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BAND_COLORS, markLook } from '../../src/birds/scene/birdView.ts';
import { fromEye, poseFacing, screenFrame, screenUv, uvFlip } from '../../src/birds/scene/hands.ts';
import { CAMERA_KEYS, FRAME, SCREEN_H, SCREEN_W, bandParts, cameraTargets, drawCameraApp, drawNameplate, mapPoint, screenTransform, steadiness, viewfinderLens, zoomStops } from '../../src/birds/scene/cameraUi.ts';
import { ClueLayer } from '../../src/birds/scene/clues.ts';
import { modelUrl } from '../../src/birds/scene/assets.ts';
import { SCENE_SAMPLES, applySceneSample, isSceneSample, sampleSanctuary } from '../../src/birds/scene/samples.ts';
import { EYE } from '../../src/birds/numbers.ts';
import { birdOnHand, newGame } from '../../src/birds/sim/index.ts';
import { makePerchanceDeal } from '../../src/birds/sim/sponsors.ts';
import { PlaceModels, markPlace, placeFile, placeToShow, slotPos, type HabitatId, type PlaceLoad } from '../../src/birds/scene/place.ts';
import { World, propSpots } from '../../src/birds/scene/world.ts';
import type { Assets } from '../../src/birds/scene/assets.ts';
import {
  buildingStates, cameraView, createSanctuaryImages, drawingKey, markSanctuary, showVariants, variantFor,
} from '../../src/birds/scene/sanctuary.ts';
import { createPhoneScreen, type PhoneOsFactory } from '../../src/birds/scene/phoneScreen.ts';
import { BUILDING_IDS, type BuildingId, type PaperModel, type PerchanceModel, type PhoneOs } from '../../src/birds/contract.ts';

/** A 2D context that does nothing (node has no canvas). */
function stubContext(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = { measureText: (t: string) => ({ width: t.length * 8 }) };
  return new Proxy(target, {
    get: (o, k) => (k in o ? o[k as string] : () => undefined),
    set: (o, k, v) => {
      o[k as string] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('marks on the model', () => {
  it('a plain bird is the species as drawn', () => {
    const l = markLook([]);
    expect(l.scale).toBe(1);
    expect(l.tint).toEqual([1, 1, 1]);
    expect(l.tail).toBe(1);
    expect(l.band).toBeNull();
  });

  it('size is ±6% and tone ±15% at the ends of their range', () => {
    expect(markLook([{ kind: 'size', v: 1, text: '' }]).scale).toBeCloseTo(1.06);
    expect(markLook([{ kind: 'size', v: -1, text: '' }]).scale).toBeCloseTo(0.94);
    expect(markLook([{ kind: 'tone', v: 1, text: '' }]).tint[1]).toBeCloseTo(1.15);
    expect(markLook([{ kind: 'tone', v: -1, text: '' }]).tint[1]).toBeCloseTo(0.85);
    // out of range is clamped
    expect(markLook([{ kind: 'size', v: 9, text: '' }]).scale).toBeCloseTo(1.06);
  });

  it('warmer plumage is redder and less blue', () => {
    const [r, , b] = markLook([{ kind: 'warm', v: 1, text: '' }]).tint;
    expect(r).toBeGreaterThan(1);
    expect(b).toBeLessThan(1);
  });

  it('a notched tail is up to 30% shorter; a band picks a colour', () => {
    expect(markLook([{ kind: 'tail', v: 1, text: '' }]).tail).toBeCloseTo(0.7);
    expect(markLook([{ kind: 'band', v: 2, text: '' }]).band).toBe(BAND_COLORS[2]);
    expect(markLook([{ kind: 'band', v: -1, text: '' }]).band).toBe(BAND_COLORS[BAND_COLORS.length - 1]);
  });
});

describe('the phone held up to the eye', () => {
  // a screen like the phone's: 7 × 15 cm in the phone's XY plane facing +Z, glTF UVs (v runs down the image)
  function screenMesh(vUp = false): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(0.07, 0.15);
    const uv = geo.getAttribute('uv');
    if (!vUp) for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    return new THREE.Mesh(geo);
  }

  it('reads the screen frame from its UVs', () => {
    const phone = new THREE.Group();
    const screen = screenMesh();
    phone.add(screen);
    const f = screenFrame(screen, phone);
    expect(f.width).toBeCloseTo(0.07, 4);
    expect(f.height).toBeCloseTo(0.15, 4);
    expect(f.up.y).toBeCloseTo(1, 4);
    expect(f.right.x).toBeCloseTo(1, 4);
    expect(f.normal.z).toBeCloseTo(1, 4);
    expect(f.vUp).toBe(false);
  });

  it('a screen whose v runs up the image (phone.glb today) still faces the way its normals do, image upright', () => {
    const phone = new THREE.Group();
    const screen = screenMesh(true);
    phone.add(screen);
    const f = screenFrame(screen, phone);
    expect(f.vUp).toBe(true);
    expect(f.up.y).toBeCloseTo(1, 4);
    expect(f.right.x).toBeCloseTo(1, 4);
    expect(f.normal.z).toBeCloseTo(1, 4);
    // a tap at the top-left corner (u 0, v 1 on this mesh) is the image's top-left
    expect(screenUv(f, 0, 1)).toEqual({ x: 0, y: 0 });
    // a canvas (first row at the top) needs v flipped on it; a render target doesn't
    const tex = new THREE.Texture();
    uvFlip(tex, f, true);
    expect([tex.repeat.y, tex.offset.y]).toEqual([-1, 1]);
    uvFlip(tex, f, false);
    expect([tex.repeat.y, tex.offset.y]).toEqual([1, 0]);
  });

  it('poses the phone with its screen centred where asked, facing the eye, image upright', () => {
    const phone = new THREE.Group();
    const screen = screenMesh();
    phone.add(screen);
    const f = screenFrame(screen, phone);
    const eye = new THREE.Vector3(EYE[0], EYE[1], EYE[2]);
    for (const [yaw, pitch] of [[0, 0], [0.4, -0.5], [-0.6, 0.3]] as const) {
      const at = fromEye(yaw, pitch, 0.3);
      expect(at.distanceTo(eye)).toBeCloseTo(0.3, 6);
      const pose = poseFacing(f, at, eye);
      const centre = f.center.clone().applyQuaternion(pose.quat).add(pose.pos);
      expect(centre.distanceTo(at)).toBeLessThan(1e-6);
      const normal = f.normal.clone().applyQuaternion(pose.quat);
      const toEye = eye.clone().sub(at).normalize();
      expect(normal.dot(toEye)).toBeGreaterThan(0.999);
      // the image's up has no roll: it lies in the vertical plane through the line of sight
      const up = f.up.clone().applyQuaternion(pose.quat);
      expect(up.y).toBeGreaterThan(0.5);
      const right = f.right.clone().applyQuaternion(pose.quat);
      expect(Math.abs(right.y)).toBeLessThan(1e-6);
    }
  });

  it('fromEye turns right for positive yaw and up for positive pitch', () => {
    const r = fromEye(0.5, 0, 1);
    expect(r.x).toBeGreaterThan(EYE[0]);
    const u = fromEye(0, 0.5, 1);
    expect(u.y).toBeGreaterThan(EYE[1]);
    expect(fromEye(0, 0, 1).z).toBeCloseTo(EYE[2] - 1);
  });
});

describe('the viewfinder', () => {
  it('puts the photo’s field exactly in the 4:5 frame', () => {
    expect(FRAME.w / FRAME.h).toBeCloseTo(0.8, 6);
    for (const photoFov of [50, 25, 10]) {
      const lens = viewfinderLens(photoFov);
      // half the frame's height, as a tangent, matches the photo's
      const tFull = Math.tan((lens.fov * Math.PI) / 360);
      const tFrame = (tFull * FRAME.h) / SCREEN_H;
      expect(tFrame).toBeCloseTo(Math.tan((photoFov * Math.PI) / 360), 6);
      // and across: the screen's full width is the photo's width
      const tAcross = tFull * (SCREEN_W / SCREEN_H);
      expect(tAcross).toBeCloseTo(Math.tan((photoFov * Math.PI) / 360) * 0.8, 6);
    }
    // the frame sits above the screen's middle: the lens shifts up
    expect(viewfinderLens(50).shiftY).toBeLessThan(0);
    expect(FRAME.y + FRAME.h).toBeLessThan(SCREEN_H - 120);
  });

  it('maps the app’s px onto the projected screen', () => {
    const m = screenTransform({ x: 100, y: 50 }, { x: 300, y: 60 }, { x: 90, y: 480 });
    const tl = mapPoint(m, 0, 0);
    const tr = mapPoint(m, SCREEN_W, 0);
    const bl = mapPoint(m, 0, SCREEN_H);
    expect([tl.x, tl.y]).toEqual([100, 50]);
    expect(tr.x).toBeCloseTo(300);
    expect(tr.y).toBeCloseTo(60);
    expect(bl.x).toBeCloseTo(90);
    expect(bl.y).toBeCloseTo(480);
  });

  it('offers zoom stops up to the lens, and touch targets for each', () => {
    expect(zoomStops(2)).toEqual([1, 2]);
    expect(zoomStops(5)).toEqual([1, 2, 3, 5]);
    const t = cameraTargets(5);
    expect(t.filter((k) => k.action === 'zoom').map((k) => k.zoom)).toEqual([1, 2, 3, 5]);
    expect(t.some((k) => k.action === 'shutter')).toBe(true);
    expect(t.some((k) => k.action === 'lower')).toBe(true);
    for (const k of t) {
      expect(k.x).toBeGreaterThanOrEqual(0);
      expect(k.x + k.w).toBeLessThanOrEqual(SCREEN_W);
      expect(k.y + k.h).toBeLessThanOrEqual(SCREEN_H);
    }
  });

  it('zoom stops sit at the foot of the frame, clear of the shutter', () => {
    const t = cameraTargets(5);
    const sh = CAMERA_KEYS.shutter;
    for (const k of t.filter((k) => k.action === 'zoom')) {
      expect(k.y).toBeGreaterThan(FRAME.y + FRAME.h / 2);
      expect(k.y + k.h).toBeLessThanOrEqual(FRAME.y + FRAME.h);
      expect(k.y + k.h).toBeLessThan(sh.y - sh.r);
    }
  });

  it('the steadiness gauge reads the blur a shot would have now', () => {
    expect(steadiness(0).word).toBe('Steady');
    expect(steadiness(0.3).word).toBe('A little shaky');
    expect(steadiness(0.8).word).toBe('Blurry');
    expect(steadiness(5).f).toBe(1);
    expect(steadiness(-1).f).toBe(0);
  });

  it('draws Avian’s camera with every part showing (a deal’s filter and product, the seed, a verdict, the flash)', () => {
    const g = stubContext();
    const grad = (): CanvasGradient => ({ addColorStop: () => undefined }) as unknown as CanvasGradient;
    Object.assign(g, { createLinearGradient: grad, createRadialGradient: grad });
    const info = {
      raise: 1, zoom: 1.8, zoomMax: 5, burst: true, shake: 0.4, blur: 0.35, seed: 'millet' as const, sinceShot: 0.05,
      shot: { title: 'Pip', stars: 4, tags: ['on hand', 'head up'], age: 0.5 }, thumb: null,
      filter: 'Golden Hour Pro', product: 'Zing', productIn: false, time: 1, focus: null, touch: true,
    };
    expect(() => drawCameraApp(g, info as Parameters<typeof drawCameraApp>[1])).not.toThrow();
    expect(() => drawCameraApp(g, { ...info, raise: 0.5 } as Parameters<typeof drawCameraApp>[1])).not.toThrow();
  });
});

describe('clues', () => {
  it('fade out on their own: a call lasts longest, a flutter shortest', () => {
    const layer = new ClueLayer();
    const g = stubContext();
    const project = () => ({ x: 100, y: 100, front: true });
    layer.add({ kind: 'call', species: 'chickadee', place: 'hedge-1', text: 'chick-a-dee' }, [0, 1, -5]);
    layer.add({ kind: 'flutter', species: 'junco', place: 'near-1' }, [0, 1, -2]);
    expect(layer.count).toBe(2);
    layer.draw(g, project, 800, 600, 1, 1);
    expect(layer.count).toBe(1);
    layer.draw(g, project, 800, 600, 3, 1);
    expect(layer.count).toBe(0);
  });

  it('keeps at most a dozen', () => {
    const layer = new ClueLayer();
    for (let i = 0; i < 20; i++) layer.add({ kind: 'rustle', species: 'junco', place: 'near-1' }, [0, 1, -2]);
    expect(layer.count).toBe(12);
  });
});

describe('screenshot samples', () => {
  it('every sample makes a state the scene can draw', () => {
    for (const id of SCENE_SAMPLES) {
      expect(isSceneSample(id)).toBe(true);
      const s = newGame(7);
      const x = applySceneSample(s, id);
      expect(x).toBeTruthy();
      for (const b of s.birds) expect(b.species).toBeTruthy();
    }
    expect(isSceneSample('nope')).toBe(false);
  });

  it('the bird-on-hand samples have a named bird on the hand', () => {
    const s = newGame(7);
    const x = applySceneSample(s, 'onhand');
    const b = birdOnHand(s);
    expect(b?.indiv).toBe('i1');
    expect(s.individuals['i1']?.name).toBe('Pip');
    expect(x.nameplate?.label).toBe('Pip');
  });

  it('the step 6 samples are at their places, and Perchance has a bet riding', () => {
    for (const [id, where, onHand] of [['pond', 'pond', 'song-sparrow'], ['woods', 'woods', 'canada-jay']] as const) {
      const s = newGame(7);
      const x = applySceneSample(s, id);
      expect(s.day.where).toBe(where);
      expect(birdOnHand(s)?.species).toBe(onHand);
      expect(x.phoneApp).toBe('avian');
    }
    const s = newGame(7);
    const x = applySceneSample(s, 'perchance');
    expect(x.phoneApp).toBe('perchance');
    expect(s.perchance.installed).toBe(true);
    expect(s.perchance.bets.filter((b) => b.state === 'open')).toHaveLength(1);
    expect(s.phone.look).toBe(1);
  });

  it('the raised sample has the phone up and a photo in the roll', () => {
    const s = newGame(7);
    applySceneSample(s, 'raised');
    expect(s.phone.raise).toBe(1);
    expect(s.roll.length).toBeGreaterThan(0);
  });
});

describe('model addresses', () => {
  it('load from the site by default, and from a host page\'s map when it gives one', () => {
    const g = globalThis as { __BIRDS_MODEL_URLS?: Record<string, string> };
    expect(modelUrl('https://x.test/birds/models/', 'yard.glb')).toBe('https://x.test/birds/models/yard.glb');
    g.__BIRDS_MODEL_URLS = { 'yard.glb': '/_blob/abc' };
    try {
      expect(modelUrl('https://x.test/birds/models/', 'yard.glb')).toBe('/_blob/abc');
      expect(modelUrl('https://x.test/birds/models/', 'phone.glb')).toBe('https://x.test/birds/models/phone.glb');
    } finally {
      delete g.__BIRDS_MODEL_URLS;
    }
  });
});

// ------------------------------------------------------------ step 6: places

/** An empty at a point (a Perch_ or Slot_ in a model). */
function empty(name: string, x: number, y: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(x, y, z);
  return o;
}

function box(name: string): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
  m.name = name;
  return m;
}

describe('places: which the world shows', () => {
  const states = (m: Partial<Record<HabitatId, PlaceLoad>>) => (id: HabitatId): PlaceLoad => m[id] ?? 'idle';

  it('the yard is always the yard', () => {
    expect(placeToShow('yard', states({}))).toEqual({ show: 'yard', load: null, waiting: false });
  });

  it('a habitat never asked for starts loading, the yard behind the loading page, the day waiting', () => {
    expect(placeToShow('meadow', states({}))).toEqual({ show: 'yard', load: 'meadow', waiting: true });
    // asked once: no second load while it's on its way
    expect(placeToShow('meadow', states({ meadow: 'loading' }))).toEqual({ show: 'yard', load: null, waiting: true });
  });

  it('a loaded habitat shows as itself; a missing one falls back to the yard for good', () => {
    expect(placeToShow('pond', states({ pond: 'ready' }))).toEqual({ show: 'pond', load: null, waiting: false });
    expect(placeToShow('woods', states({ woods: 'failed' }))).toEqual({ show: 'yard', load: null, waiting: false });
  });

  it('files are place-<id>.glb', () => {
    expect(placeFile('meadow')).toBe('place-meadow.glb');
  });

  it('a missing model fails once, warns once, and is never fetched again', async () => {
    const warnings: string[] = [];
    let fetches = 0;
    const places = new PlaceModels(async () => {
      fetches++;
      return null;
    }, (m) => warnings.push(m));
    expect(places.state('pond')).toBe('idle');
    const a = places.load('pond');
    expect(places.state('pond')).toBe('loading');
    expect(await a).toBeNull();
    expect(await places.load('pond')).toBeNull();
    expect(places.state('pond')).toBe('failed');
    expect(places.failed()).toEqual(['pond']);
    expect(fetches).toBe(1);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('place-pond.glb');
    expect(placeToShow('pond', (id) => places.state(id)).show).toBe('yard');
  });

  it('a found model is marked for the pencil and kept', async () => {
    const g = new THREE.Group();
    const far = new THREE.Group();
    far.name = 'FarTrees';
    const helper = box('Hide_Guide');
    const own = new THREE.Group();
    own.name = 'FarReeds';
    own.userData.sketchKind = 'subject';
    g.add(far, helper, own, empty('Slot_product', -1, 0, -1.2));
    const places = new PlaceModels(async (file) => (file === 'place-meadow.glb' ? { scene: g } : null), () => undefined);
    const m = await places.load('meadow');
    expect(m).toBe(g);
    expect(places.model('meadow')).toBe(g);
    expect(places.state('meadow')).toBe('ready');
    expect(g.userData.sketchKind).toBe('yard');
    expect(far.userData.sketchKind).toBe('far');
    expect(own.userData.sketchKind).toBe('subject');
    expect(helper.visible).toBe(false);
    expect(slotPos(g, 'Slot_product')).toEqual([-1, 0, -1.2]);
    expect(slotPos(g, 'Slot_bag')).toBeNull();
    markPlace(g); // idempotent
    expect(g.userData.sketchKind).toBe('yard');
  });

});

describe('places: the world', () => {
  function yardModel(): THREE.Group {
    const y = new THREE.Group();
    y.name = 'YardModel';
    y.add(box('Lawn'), empty('Slot_tube', 1, 0, -2));
    return y;
  }
  function assets(): Assets {
    const tube = new THREE.Group();
    tube.add(box('Tube'));
    return { yard: yardModel(), hand: null, handClips: [], phone: null, seeds: null, items: new Map([['tube', tube]]), props: null, birds: new Map(), missing: [] };
  }
  const fallback = { product: [-1.3, 0, -1.1] as [number, number, number], bag: [0.5, 1.12, -4.2] as [number, number, number] };

  it('a habitat shows its own model alone, the yard and its items hidden, the props at its slots', () => {
    const w = new World(assets(), null);
    const meadow = new THREE.Group();
    meadow.add(box('Grass'), empty('Slot_product', -0.9, 0.02, -1.4), empty('Slot_bag', 0.2, 0.6, -3));
    w.addPlace('meadow', meadow);
    expect(meadow.visible).toBe(false);
    w.sync({ tube: true }, []);
    w.setPlace('meadow', fallback);
    expect(w.place).toBe('meadow');
    expect(meadow.visible).toBe(true);
    const yardRoot = w.group.getObjectByName('Yard')!;
    expect(yardRoot.visible).toBe(false);
    expect(w.productAt.toArray()).toEqual([-0.9, 0.02, -1.4]);
    expect(w.bagAt.toArray()).toEqual([0.2, 0.6, -3]);
    // the motion cam's photos are of the yard: shown for the draw, then put back
    const seen = w.withYard(() => [yardRoot.visible, meadow.visible]);
    expect(seen).toEqual([true, false]);
    expect([yardRoot.visible, meadow.visible]).toEqual([false, true]);
    // back home
    w.setPlace('yard', fallback);
    expect(w.place).toBe('yard');
    expect(yardRoot.visible).toBe(true);
    expect(meadow.visible).toBe(false);
    expect(w.productAt.toArray()).toEqual(fallback.product);
  });

  it('a habitat with no model yet, or no slots, stands in with the yard and the sim\'s spots', () => {
    const w = new World(assets(), null);
    w.setPlace('pond', fallback);
    expect(w.place).toBe('yard');
    const bare = new THREE.Group();
    bare.add(box('Reeds'));
    w.addPlace('pond', bare);
    const spots = { product: [-1, 0, -2] as [number, number, number], bag: [0, 1, -5] as [number, number, number] };
    w.setPlace('pond', spots);
    expect(w.place).toBe('pond');
    expect(w.productAt.toArray()).toEqual(spots.product);
    expect(w.bagAt.toArray()).toEqual(spots.bag);
    expect(propSpots(null, spots)).toEqual(spots);
  });

  it('the can and the bag go where you go, shown while a deal asks for them', () => {
    const w = new World(assets(), null);
    const can = w.group.getObjectByName('Can')!;
    expect(can.visible).toBe(false);
    const meadow = new THREE.Group();
    meadow.add(empty('Slot_product', -0.5, 0, -1));
    w.addPlace('meadow', meadow);
    w.setPlace('meadow', fallback);
    expect(can.parent).toBe(w.group);
    expect(can.position.toArray()).toEqual([-0.5, 0, -1]);
  });

  it('Perchance\'s deal puts its cap where the can would stand; any other brand\'s, the can', () => {
    // labels are lettered on a canvas: a context where every call answers with another that takes any call
    const anything = (): unknown => new Proxy(() => anything(), { get: (_, k) => (k === 'measureText' ? () => ({ width: 40 }) : anything()), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => anything() }) });
    try {
      const w = new World(assets(), null);
      const can = w.group.getObjectByName('Can')!;
      const cap = w.group.getObjectByName('Cap')!;
      expect(cap.parent).toBe(w.group);
      w.setPlace('yard', fallback);
      const perchance = makePerchanceDeal(newGame(3)).mods;
      w.sync({}, perchance);
      expect(cap.visible).toBe(true);
      expect(can.visible).toBe(false);
      expect(cap.position.toArray()).toEqual(w.productAt.toArray());
      w.sync({}, [{ kind: 'product', v: 1, text: 'A can of Zing in the shot', brand: 'Zing' }]);
      expect(can.visible).toBe(true);
      expect(cap.visible).toBe(false);
      w.sync({}, []);
      expect(can.visible || cap.visible).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// ------------------------------------------------------------ step 6: the sanctuary

/** A small sanctuary: a lot, three variants per building, a map camera and one camera per building. */
function sanctuaryModel(opts: { cameras?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  g.add(box('Lot'));
  BUILDING_IDS.forEach((id, i) => {
    for (const v of ['Bldg', 'Scaffold', 'Plan']) {
      const n = new THREE.Group();
      n.name = `${v}_${id}`;
      const b = box(`${v}_${id}_mesh`);
      b.position.set(i * 3, 0.5, 0);
      n.add(b);
      g.add(n);
    }
  });
  if (opts.cameras !== false) {
    const map = new THREE.PerspectiveCamera(35, 1.5, 0.1, 200);
    map.name = 'Cam_map';
    map.position.set(10, 30, 20);
    map.lookAt(10, 0, 0);
    g.add(map);
    BUILDING_IDS.forEach((id, i) => {
      const c = new THREE.PerspectiveCamera(30, 4 / 3, 0.1, 100);
      c.name = `Cam_${id}`;
      c.position.set(i * 3, 3, 8);
      g.add(c);
    });
  }
  return g;
}

function paperWith(states: Partial<Record<BuildingId, 'locked' | 'plan' | 'building' | 'open'>>): PaperModel {
  const page = sampleSanctuary(undefined);
  page.buildings = page.buildings.map((b) => ({ ...b, state: states[b.id] ?? 'plan' }));
  return { sanctuary: page } as unknown as PaperModel;
}

describe('the sanctuary drawings', () => {
  it('a building is drawn built, going up, or as a faint plan', () => {
    expect(variantFor('open')).toBe('Bldg');
    expect(variantFor('building')).toBe('Scaffold');
    expect(variantFor('plan')).toBe('Plan');
    expect(variantFor('locked')).toBe('Plan');
    const st = buildingStates(paperWith({ cam: 'open', hall: 'building', shop: 'locked' }).sanctuary);
    expect(st.cam).toBe('open');
    expect(st.hall).toBe('building');
    expect(st.woods).toBe('plan');
    // no page yet: every building a plan
    expect(Object.values(buildingStates(undefined)).every((x) => x === 'plan')).toBe(true);
    // a lock and a plan look the same: no new drawing between them
    expect(drawingKey({ ...st, shop: 'plan' }, 1)).toBe(drawingKey(st, 1));
    expect(drawingKey({ ...st, pond: 'open' }, 1)).not.toBe(drawingKey(st, 1));
    expect(drawingKey(st, 0.52)).toBe(drawingKey(st, 0.48));
    expect(drawingKey(st, 0.3)).not.toBe(drawingKey(st, 0.9));
  });

  it('shows exactly one variant per building, and pencils plans as construction lines', () => {
    const g = sanctuaryModel();
    markSanctuary(g);
    expect(g.getObjectByName('Plan_cam')!.userData.sketchKind).toBe('far');
    const shown = showVariants(g, buildingStates(paperWith({ cam: 'open', hall: 'building' }).sanctuary));
    for (const id of BUILDING_IDS) {
      const vis = ['Bldg', 'Scaffold', 'Plan'].filter((v) => g.getObjectByName(`${v}_${id}`)!.visible);
      expect(vis, id).toHaveLength(1);
    }
    expect(g.getObjectByName('Bldg_cam')!.visible).toBe(true);
    expect(g.getObjectByName('Scaffold_hall')!.visible).toBe(true);
    expect(g.getObjectByName('Plan_woods')!.visible).toBe(true);
    expect(shown.cam?.name).toBe('Bldg_cam');
  });

  it('reads a glTF camera, or an empty looking down its −Z', () => {
    const g = sanctuaryModel();
    const v = cameraView(g, 'Cam_map')!;
    expect(v.fov).toBe(35);
    expect(v.aspect).toBeCloseTo(1.5);
    const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(v.quat);
    expect(fw.y).toBeLessThan(-0.5);
    const e = empty('Cam_x', 0, 2, 5);
    g.add(e);
    expect(cameraView(g, 'Cam_x')!.aspect).toBeCloseTo(4 / 3);
    expect(cameraView(g, 'Cam_nope')).toBeNull();
  });

  function fakeSk(log: Array<{ w: number; h: number; visible: string[] }>, g: { model: THREE.Group | null }) {
    return {
      prepare: () => undefined,
      renderPhoto: (_scene: THREE.Scene, _cam: THREE.Camera, w: number, h: number) => {
        const visible = BUILDING_IDS.map((id) => ['Bldg', 'Scaffold', 'Plan'].find((v) => g.model?.getObjectByName(`${v}_${id}`)?.visible)!.slice(0, 1)).join('');
        log.push({ w, h, visible: [visible] });
        return { width: w, height: h } as unknown as HTMLCanvasElement;
      },
    };
  }

  it('loads when first asked, draws once, and draws again only when the states change', async () => {
    const log: Array<{ w: number; h: number; visible: string[] }> = [];
    const holder = { model: null as THREE.Group | null };
    let paper = paperWith({ cam: 'open', meadow: 'open', hall: 'building' });
    let loads = 0;
    const s = createSanctuaryImages({
      sk: fakeSk(log, holder),
      paper: () => paper,
      load: async () => {
        loads++;
        holder.model = sanctuaryModel();
        return holder.model;
      },
      mapSize: 1200,
      buildingSize: 800,
      warn: () => undefined,
    });
    expect(s.state).toBe('idle');
    expect(s.map()).toBeNull(); // not ready: the pages draw their placeholder
    expect(s.state).toBe('loading');
    expect(await s.ready()).toBe(true);
    const a = s.map();
    expect(a).toEqual({ width: 1200, height: 800 });
    expect(log.at(-1)!.visible[0]).toBe('BBSPPPPP');
    expect(s.map()).toBe(a);
    expect(s.renders).toBe(1);
    const hall = s.building('hall');
    expect(hall).toEqual({ width: 800, height: 600 });
    expect(s.building('hall')).toBe(hall);
    expect(s.renders).toBe(2);
    // the hall opens: both drawn again, the hall built
    paper = paperWith({ cam: 'open', meadow: 'open', hall: 'open' });
    expect(s.map()).not.toBe(a);
    expect(log.at(-1)!.visible[0]).toBe('BBBPPPPP');
    s.building('hall');
    expect(s.renders).toBe(4);
    expect(loads).toBe(1);
    s.dispose();
  });

  it('a missing model or camera gives no drawing, with one warning each', async () => {
    const warnings: string[] = [];
    const s = createSanctuaryImages({ sk: fakeSk([], { model: null }), paper: () => paperWith({}), load: async () => null, warn: (m) => warnings.push(m) });
    expect(await s.ready()).toBe(false);
    expect(s.map()).toBeNull();
    expect(s.state).toBe('failed');
    expect(warnings).toHaveLength(1);

    const w2: string[] = [];
    const holder = { model: sanctuaryModel({ cameras: false }) };
    const t = createSanctuaryImages({ sk: fakeSk([], holder), paper: () => paperWith({}), load: async () => holder.model, warn: (m) => w2.push(m) });
    await t.ready();
    expect(t.map()).toBeNull();
    expect(t.map()).toBeNull();
    expect(t.building('cam')).toBeNull();
    expect(w2).toHaveLength(2);
    expect(w2[0]).toContain('Cam_map');
  });

  it('the sample sanctuary keeps the sim\'s buildings and sets its own states', () => {
    const page = sampleSanctuary(undefined);
    expect(page.buildings.map((b) => b.id)).toEqual([...BUILDING_IDS]);
    expect(page.buildings.find((b) => b.id === 'hall')!.state).toBe('building');
    expect(page.tam).toBe(15000 + 6000 + 15000);
    const sim = { ...page, note: 'from the sim', buildings: page.buildings.map((b) => ({ ...b, name: `Sim ${b.name}`, state: 'plan' as const })) };
    const again = sampleSanctuary(sim);
    expect(again.note).toBe('Two open, and the Hall of Birds going up.'); // the sample's own lot, not the sim's empty one
    expect(again.buildings[0]!.name).toBe('Sim Public feeder cam');
    expect(again.buildings[0]!.state).toBe('open');
  });
});

// ------------------------------------------------------------ step 6: the phone

describe('the phone: its home screen and its apps', () => {
  function fakeOs(log: string[]): PhoneOsFactory {
    return (opts) => {
      log.push(`made at ${opts.scale}`);
      const os: PhoneOs = {
        canvas: { width: 780, height: 1688 } as unknown as HTMLCanvasElement,
        avian: { tab: 'home' } as unknown as PhoneOs['avian'],
        app: 'avian',
        update: (m, dt) => {
          log.push(`update ${m.perchance.installed} ${dt}`);
          return true;
        },
        pointerDown: (x, y) => log.push(`down ${x} ${y}`),
        pointerMove: () => undefined,
        pointerUp: (x, y) => log.push(`up ${x} ${y}`),
        wheel: (dy) => log.push(`wheel ${dy}`),
        takeActions: () => ({ avian: [{ kind: 'markRead' } as never], perchance: [{ kind: 'bet', marketId: 'm1', outcomeId: 'yes', stake: 25 }] }),
        setActive: (a) => log.push(`active ${a}`),
        open: (app) => log.push(`open ${app}`),
        hitTargets: () => [{ id: 'home:perchance', x: 0, y: 0, w: 10, h: 10 }],
      };
      return os;
    };
  }

  it('wraps the phone when it has landed, keeps its Avian app reachable, and routes each app\'s taps', () => {
    const log: string[] = [];
    const p = createPhoneScreen({ images: {} as never, scale: 2, factory: fakeOs(log) });
    expect(p.os).not.toBeNull();
    expect(p.avian).toBe(p.os!.avian);
    expect(log[0]).toBe('made at 2');
    p.setActive(true);
    p.pointerDown(10, 20);
    p.pointerUp(10, 20);
    p.wheel(3);
    p.open('perchance');
    expect(p.update({} as never, () => ({ installed: false }) as PerchanceModel, 0.016)).toBe(true);
    expect(log.slice(1)).toEqual(['active true', 'down 10 20', 'up 10 20', 'wheel 3', 'open perchance', 'update false 0.016']);
    const taps = p.takeActions();
    expect(taps.avian).toHaveLength(1);
    expect(taps.perchance[0]).toMatchObject({ kind: 'bet', stake: 25 });
    expect(p.hitTargets()[0]!.id).toBe('home:perchance');
  });

});

describe('the tag beside the bird on your hand', () => {
  it('reads a band: its number, and its colours when the words name them', () => {
    expect(bandParts('Band 2851-03417, green over white')).toEqual({ code: '2851-03417', colours: ['#3f8f4e', '#f1efe8'] });
    expect(bandParts('Band 1234-5678').colours).toEqual([]);
    expect(bandParts('Band 1234-5678').code).toBe('1234-5678');
    expect(bandParts('Band 77-0001, mauve over taupe').colours).toEqual([]);
  });

  it('draws a banded tag, named or not, and the old tags as before', () => {
    const g = stubContext();
    for (const bond of ['named', 'familiar', 'stranger', null] as const) {
      expect(() => drawNameplate(g, { x: 100, y: 100 }, 'Pip', bond, 1, 1, 7, 'Band 2851-03417, green over white')).not.toThrow();
      expect(() => drawNameplate(g, { x: 100, y: 100 }, 'Pip', bond, 1, 1, 7)).not.toThrow();
    }
  });

  it('the meadow sample has a banded bird on the hand, at the meadow', () => {
    const s = newGame(7);
    const x = applySceneSample(s, 'meadow');
    expect(s.day.where).toBe('meadow');
    expect(x.nameplate?.band).toContain('2851');
    expect(birdOnHand(s)?.indiv).toBe('i3');
  });
});
