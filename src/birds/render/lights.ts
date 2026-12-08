// The sketchbook's light: a sun that crosses the sky through the day and a
// cool sky with a warm ground for the fill. At dawn the sun is low, warm and
// to your left, raking across the hands and the yard so every form has a lit
// side and a long shadow to hatch; at midday it is high behind you and
// nearly white; at dusk it is low, amber and to your right. The pencil
// materials calibrate to whatever lights the scene has, so these numbers set
// the mood and the shadows, not the exposure: the light's colour comes back
// as the warm glaze on lit sides, the sky's as the tint of the shadows.
import * as THREE from 'three';

export interface SketchLights {
  sun: THREE.DirectionalLight;
  sky: THREE.HemisphereLight;
  /** Centre the sun's shadow on a point (metres) covering `radius` around it. */
  focusShadow(center: THREE.Vector3, radius: number): void;
  /** Shadow map size: 2048 on desktop, 1024 on phones. */
  setShadowSize(size: number): void;
  /**
   * The time of day: 0 dawn (low warm sun from the left), 0.5 midday (high,
   * neutral, short shadows), 1 dusk (low amber sun from the right). Moves the
   * sun, its shadow and the colours. Cheap: call it every frame if you like.
   */
  setDaylight(t: number): void;
  /** The last setDaylight value (starts at DEFAULT_DAYLIGHT). */
  readonly daylight: number;
  dispose(): void;
}

/** The daylight the lights start at: early morning (the first-pass look). */
export const DEFAULT_DAYLIGHT = 0.16;

/** Where the sun comes from (unit vector toward it) at `t` (0 dawn … 0.5 midday … 1 dusk). */
export function sunDirectionAt(t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const d = THREE.MathUtils.clamp(t, 0, 1);
  const arc = Math.sin(Math.PI * d);
  // low (13°) at the ends of the day, about 59° at midday
  const el = THREE.MathUtils.degToRad(13 + 46 * Math.pow(arc, 0.8));
  // from the left, round behind you, to the right
  const az = Math.PI * d;
  const ce = Math.cos(el);
  return out.set(-Math.cos(az) * ce, Math.sin(el), (0.42 + 0.5 * Math.sin(az)) * ce).normalize();
}

/** The sun's colour at `t` (linear RGB, about unit luminance). */
export function sunColorAt(t: number, out = new THREE.Color()): THREE.Color {
  const d = THREE.MathUtils.clamp(t, 0, 1);
  // warmth: 1 at the ends of the day, 0 at midday; dusk a little deeper than dawn
  const warm = Math.pow(1 - Math.sin(Math.PI * d), 1.6) * (d > 0.5 ? 1.1 : 0.9);
  const r = 1.0;
  const g = THREE.MathUtils.lerp(0.97, 0.72, warm);
  const b = THREE.MathUtils.lerp(0.92, 0.46, warm);
  return out.setRGB(r, g, b);
}

/** The sky's colour at `t` (hemisphere sky colour, linear). */
export function skyColorAt(t: number, out = new THREE.Color()): THREE.Color {
  const d = THREE.MathUtils.clamp(t, 0, 1);
  const warm = Math.pow(1 - Math.sin(Math.PI * d), 2);
  // dawn: a rosy lilac; midday: clear blue; dusk: violet
  const dawn = new THREE.Color(0.8, 0.76, 0.92);
  const noon = new THREE.Color(0.72, 0.8, 0.96);
  const dusk = new THREE.Color(0.74, 0.68, 0.93);
  return out.copy(noon).lerp(d < 0.5 ? dawn : dusk, warm);
}

/** Back compatible: the sun's direction at DEFAULT_DAYLIGHT. */
export const SUN_DIRECTION = sunDirectionAt(DEFAULT_DAYLIGHT);

const GROUND = new THREE.Color(0.62, 0.55, 0.43);

export function createSketchLights(scene: THREE.Object3D, opts: { shadowSize?: number; daylight?: number } = {}): SketchLights {
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.86, 0.7), Math.PI * 1.0);
  sun.name = 'SketchSun';
  sun.castShadow = true;
  const size = opts.shadowSize ?? 2048;
  sun.shadow.mapSize.set(size, size);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 2.5;
  const cam = sun.shadow.camera;
  cam.near = 0.1;
  cam.far = 30;

  const sky = new THREE.HemisphereLight(new THREE.Color(0.74, 0.8, 0.95), GROUND.clone(), Math.PI * 0.62);
  sky.name = 'SketchSky';
  sky.position.set(0, 10, 0);

  const target = sun.target;
  target.name = 'SketchSunTarget';
  scene.add(sun, target, sky);

  const dir = new THREE.Vector3();
  const focus = { center: new THREE.Vector3(-0.1, 1.2, -1.4), radius: 2.2 };
  let daylight = THREE.MathUtils.clamp(opts.daylight ?? DEFAULT_DAYLIGHT, 0, 1);

  const placeSun = (): void => {
    const { center, radius } = focus;
    target.position.copy(center);
    sun.position.copy(center).addScaledVector(dir, 12);
    // a low sun stretches shadows across the ground: cover a little more of it
    const r = radius * (1 + 0.35 * (1 - dir.y));
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = Math.max(0.1, 12 - r * 1.6);
    cam.far = 12 + r * 1.6;
    cam.updateProjectionMatrix();
    target.updateMatrixWorld();
    sun.updateMatrixWorld();
  };

  const focusShadow = (center: THREE.Vector3, radius: number): void => {
    focus.center.copy(center);
    focus.radius = radius;
    placeSun();
  };

  const setDaylight = (t: number): void => {
    daylight = THREE.MathUtils.clamp(Number.isFinite(t) ? t : DEFAULT_DAYLIGHT, 0, 1);
    sunDirectionAt(daylight, dir);
    sunColorAt(daylight, sun.color);
    skyColorAt(daylight, sky.color);
    // the same light-to-shade ratio all day, so a dawn shadow is as legible as
    // a noon one: a warm sun keeps its brightness (its colour costs it none)
    // and the sky's fill stays a little under the noon share
    const arc = Math.sin(Math.PI * daylight);
    const c = sun.color;
    const lum = Math.max(0.5, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    sky.intensity = Math.PI * THREE.MathUtils.lerp(0.52, 0.58, arc);
    sun.intensity = (Math.PI * THREE.MathUtils.lerp(0.98, 1.02, arc)) / lum;
    placeSun();
  };

  setDaylight(daylight);
  // the near field (both hands, a bird on the hand) and the nearest branches
  focusShadow(focus.center, focus.radius);

  return {
    sun,
    sky,
    focusShadow,
    setDaylight,
    get daylight() {
      return daylight;
    },
    setShadowSize(s: number) {
      sun.shadow.mapSize.set(s, s);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    },
    dispose() {
      scene.remove(sun, target, sky);
      sun.shadow.map?.dispose();
      sun.dispose();
      sky.dispose();
    },
  };
}
