// The things in the cutscene that are not pixel art (Riley, 3 Dec: "if it's
// all pixelated but something else is completely different, not pixelated,
// that is interesting, like doors you open shouldn't be pixel art inside").
// Materials named clean_* in the models are drawn on the clean layer
// (post.ts): at the window's resolution, smooth and glossy.
//   clean_world_<name>  the faces of a room behind a wrong door: a photographic
//                       world (public/worlds/<name>.webp, rendered by
//                       blender/worlds.py) seen as if infinitely far away,
//                       like a sky through the doorway, with a little grain;
//   clean_glass         iridescent glass;   clean_chrome  a mirror metal;
//   clean_photo         a postcard of the world behind Mom's door;
//   any other clean_*   glossy paint in the model's own colour.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * How public/worlds/<name>.webp maps to directions (blender/worlds.py): a
 * partial equirectangular panorama, yaw -80..80 degrees left to right (yaw
 * turns right from the door's inward direction), pitch +60..-50 top to bottom.
 */
export const WORLD_MAP = { yaw0: -80, yaw1: 80, pitch0: 60, pitch1: -50 } as const;

/** Where each world's door looks (three.js, horizontal unit vector into the world). */
export const WORLD_FORWARD: Readonly<Record<string, readonly [number, number, number]>> = {
  mom: [0, 0, -1],
  // Turned 30 degrees so the doorway frames the grove left of the sun, not its glare.
  bath: [0.5, 0, -0.8660254],
  closet: [0, 0, 1],
};

/** The texture coordinate of a direction in a world's panorama (v measured from the top; outside 0..1 beyond its edges). */
export function worldUv(dir: readonly [number, number, number], forward: readonly [number, number, number]): [number, number] {
  const [fx, , fz] = forward;
  // right = forward x up
  const rx = -fz;
  const rz = fx;
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const d = [dir[0] / len, dir[1] / len, dir[2] / len] as const;
  const yaw = (Math.atan2(d[0] * rx + d[2] * rz, d[0] * fx + d[2] * fz) * 180) / Math.PI;
  const pitch = (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI;
  const u = (yaw - WORLD_MAP.yaw0) / (WORLD_MAP.yaw1 - WORLD_MAP.yaw0);
  const v = (WORLD_MAP.pitch0 - pitch) / (WORLD_MAP.pitch0 - WORLD_MAP.pitch1);
  return [u, v];
}

const WORLD_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const WORLD_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tWorld;
uniform vec3 uFwd;
uniform float uTime;
uniform float uLoaded;
uniform vec3 uEdge;
varying vec3 vWorld;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  vec3 right = vec3(-uFwd.z, 0.0, uFwd.x);
  float yaw = degrees(atan(dot(d, right), dot(d, uFwd)));
  float pitch = degrees(asin(clamp(d.y, -1.0, 1.0)));
  vec2 uv = vec2((yaw - (${WORLD_MAP.yaw0}.0)) / ${WORLD_MAP.yaw1 - WORLD_MAP.yaw0}.0,
                 (${WORLD_MAP.pitch0}.0 - pitch) / ${WORLD_MAP.pitch0 - WORLD_MAP.pitch1}.0);
  vec2 cuv = clamp(uv, vec2(0.001), vec2(0.999));
  vec3 c = texture2D(tWorld, vec2(cuv.x, 1.0 - cuv.y)).rgb;
  // past the edge of the panorama: hold the edge colour, darkening away
  float out_ = length(uv - cuv);
  c = mix(c, uEdge, clamp(out_ * 3.0, 0.0, 1.0));
  c = mix(uEdge, c, uLoaded);
  // a little film grain, moving
  float g = hash12(floor(gl_FragCoord.xy) + floor(uTime * 24.0) * 17.0) - 0.5;
  c *= 1.0 + g * 0.08;
  gl_FragColor = vec4(c, 1.0);
}`;

export interface CleanKit {
  /** The material for a clean_* material of a loaded model. */
  material(name: string, src: { color: THREE.Color; map: THREE.Texture | null }): THREE.Material;
  /** Resolves once every world picture that a material asked for has loaded (or failed). */
  ready(): Promise<void>;
  /** Advance the worlds' grain. */
  tick(t: number): void;
  dispose(): void;
}

export function createCleanKit(renderer: THREE.WebGLRenderer, base: string): CleanKit {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const env = pmrem.fromScene(envScene, 0.04).texture;
  envScene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();

  const loader = new THREE.TextureLoader();
  const worlds = new Map<string, { tex: THREE.Texture; loaded: Promise<void> }>();
  const worldMats: THREE.ShaderMaterial[] = [];
  const made: THREE.Material[] = [];

  function world(name: string): { tex: THREE.Texture; loaded: Promise<void> } {
    const have = worlds.get(name);
    if (have) return have;
    const tex = new THREE.Texture();
    const loaded = new Promise<void>((resolve) => {
      loader.load(
        `${base}${name}.webp`,
        (t) => {
          tex.image = t.image;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = 4;
          tex.needsUpdate = true;
          for (const m of worldMats) if (m.uniforms.tWorld!.value === tex) m.uniforms.uLoaded!.value = 1;
          t.dispose();
          resolve();
        },
        undefined,
        () => {
          console.warn(`[room] world picture "${name}" did not load`);
          resolve();
        },
      );
    });
    const w = { tex, loaded };
    worlds.set(name, w);
    return w;
  }

  function worldMaterial(name: string): THREE.ShaderMaterial {
    const w = world(name);
    const fwd = WORLD_FORWARD[name] ?? [0, 0, -1];
    const m = new THREE.ShaderMaterial({
      vertexShader: WORLD_VERT,
      fragmentShader: WORLD_FRAG,
      uniforms: {
        tWorld: { value: w.tex },
        uFwd: { value: new THREE.Vector3(fwd[0], fwd[1], fwd[2]) },
        uTime: { value: 0 },
        uLoaded: { value: 0 },
        uEdge: { value: new THREE.Color(name === 'closet' ? '#05040a' : name === 'bath' ? '#cfe3b0' : '#1b3fae') },
      },
      side: THREE.DoubleSide,
    });
    worldMats.push(m);
    return m;
  }

  return {
    material(name, src) {
      let m: THREE.Material;
      if (name.startsWith('clean_world_')) {
        m = worldMaterial(name.slice('clean_world_'.length));
      } else if (name === 'clean_glass') {
        m = new THREE.MeshPhysicalMaterial({
          color: '#d8f4ff',
          metalness: 0,
          roughness: 0.04,
          transparent: true,
          opacity: 0.5,
          iridescence: 1,
          iridescenceIOR: 1.35,
          iridescenceThicknessMinimum: 180,
          iridescenceThicknessMaximum: 620,
          envMap: env,
          envMapIntensity: 1.6,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
      } else if (name === 'clean_chrome') {
        m = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.05, envMap: env, envMapIntensity: 1.2 });
      } else if (name === 'clean_photo') {
        const w = world('mom');
        const tex = w.tex.clone();
        // the peak and its reflection, out of the middle of the panorama
        tex.repeat.set(0.36, 0.52);
        tex.offset.set(0.3, 0.2);
        void w.loaded.then(() => {
          tex.image = w.tex.image;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.needsUpdate = true;
        });
        m = new THREE.MeshBasicMaterial({ map: tex, color: '#ffffff' });
      } else {
        m = new THREE.MeshPhysicalMaterial({
          color: src.color,
          map: src.map,
          roughness: 0.32,
          metalness: 0,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
          envMap: env,
          envMapIntensity: 0.9,
        });
      }
      m.name = name;
      made.push(m);
      return m;
    },
    async ready() {
      await Promise.all([...worlds.values()].map((w) => w.loaded));
    },
    tick(t) {
      for (const m of worldMats) m.uniforms.uTime!.value = t;
    },
    dispose() {
      for (const m of made) m.dispose();
      for (const w of worlds.values()) w.tex.dispose();
      env.dispose();
    },
  };
}
