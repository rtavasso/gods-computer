// Soft early-morning light for the sketchbook: a low warm sun from the left
// and a little behind you, raking across the hands and the yard so every
// form has a lit side and a shadow side to hatch; a cool sky and a warm
// ground for the fill. The pencil materials calibrate to whatever lights the
// scene has, so these numbers set the mood, not the exposure.
import * as THREE from 'three';

export interface SketchLights {
  sun: THREE.DirectionalLight;
  sky: THREE.HemisphereLight;
  /** Centre the sun's shadow on a point (metres) covering `radius` around it. */
  focusShadow(center: THREE.Vector3, radius: number): void;
  /** Shadow map size: 2048 on desktop, 1024 on phones. */
  setShadowSize(size: number): void;
  dispose(): void;
}

/** Where the sun comes from (unit vector toward it): low, from the left, a little behind the viewer. */
export const SUN_DIRECTION = new THREE.Vector3(-0.6, 0.52, 0.62).normalize();

export function createSketchLights(scene: THREE.Object3D, opts: { shadowSize?: number } = {}): SketchLights {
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

  const sky = new THREE.HemisphereLight(new THREE.Color(0.74, 0.8, 0.95), new THREE.Color(0.62, 0.55, 0.43), Math.PI * 0.62);
  sky.name = 'SketchSky';
  sky.position.set(0, 10, 0);

  const target = sun.target;
  target.name = 'SketchSunTarget';
  scene.add(sun, target, sky);

  const focusShadow = (center: THREE.Vector3, radius: number): void => {
    target.position.copy(center);
    sun.position.copy(center).addScaledVector(SUN_DIRECTION, 12);
    cam.left = -radius;
    cam.right = radius;
    cam.top = radius;
    cam.bottom = -radius;
    cam.near = 12 - radius * 1.6;
    cam.far = 12 + radius * 1.6;
    cam.updateProjectionMatrix();
    target.updateMatrixWorld();
    sun.updateMatrixWorld();
  };
  // the near field (both hands, a bird on the hand) and the nearest branches
  focusShadow(new THREE.Vector3(-0.1, 1.2, -1.4), 2.2);

  return {
    sun,
    sky,
    focusShadow,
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
