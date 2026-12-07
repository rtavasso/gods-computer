// The bird game's 3D scene, the parts that are plain numbers: how an
// individual's marks change its model, how the phone is held so its screen
// faces you upright, the viewfinder's lens (the photo's frame lands exactly
// in the camera app's 4:5 box), the camera app laid onto the projected
// screen, how long clues stay, and the screenshot samples.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BAND_COLORS, markLook } from '../../src/birds/scene/birdView.ts';
import { fromEye, poseFacing, screenFrame, screenUv, uvFlip } from '../../src/birds/scene/hands.ts';
import { CAMERA_KEYS, FRAME, SCREEN_H, SCREEN_W, cameraTargets, drawCameraApp, mapPoint, screenTransform, steadiness, viewfinderLens, zoomStops } from '../../src/birds/scene/cameraUi.ts';
import { ClueLayer } from '../../src/birds/scene/clues.ts';
import { modelUrl } from '../../src/birds/scene/assets.ts';
import { SCENE_SAMPLES, applySceneSample, isSceneSample } from '../../src/birds/scene/samples.ts';
import { EYE } from '../../src/birds/numbers.ts';
import { birdOnHand, newGame } from '../../src/birds/sim/index.ts';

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
