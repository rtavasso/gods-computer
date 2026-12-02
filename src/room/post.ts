// The look (gap 1, read as: 3D in the 90s CG manner rendered down to dithered
// pixels). The room renders at a low internal resolution with no
// anti-aliasing; one pass ordered-dithers it (4x4 Bayer) to the 32-colour
// palette and lays the full-screen web page and the dialogue layer over it on
// the same pixel grid; a last pass scales that up nearest-neighbour to the
// window, and at the very end dissolves to the live field canvas untouched.
import * as THREE from 'three';
import { PALETTE, hexToRgb } from './palette.ts';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const COMMON = /* glsl */ `
float bayer4(vec2 p) {
  vec2 q = mod(p, 4.0);
  int i = int(q.y) * 4 + int(q.x);
  float b = 0.0;
  if (i == 0) b = 0.0; else if (i == 1) b = 8.0; else if (i == 2) b = 2.0; else if (i == 3) b = 10.0;
  else if (i == 4) b = 12.0; else if (i == 5) b = 4.0; else if (i == 6) b = 14.0; else if (i == 7) b = 6.0;
  else if (i == 8) b = 3.0; else if (i == 9) b = 11.0; else if (i == 10) b = 1.0; else if (i == 11) b = 9.0;
  else if (i == 12) b = 15.0; else if (i == 13) b = 7.0; else if (i == 14) b = 13.0; else b = 5.0;
  return (b + 0.5) / 16.0;
}
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}`;

const DITHER_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tPage;
uniform sampler2D tUi;
uniform float uPageMix;
uniform float uSpread;
uniform vec3 uPal[${PALETTE.length}];
varying vec2 vUv;
${COMMON}
void main() {
  vec2 ip = floor(gl_FragCoord.xy);
  float th = bayer4(ip);
  vec3 col;
  if (th < uPageMix) {
    col = texture2D(tPage, vUv).rgb;
  } else {
    vec3 c = toSrgb(texture2D(tScene, vUv).rgb) + (th - 0.5) * uSpread;
    float best = 1e9;
    col = uPal[0];
    for (int i = 0; i < ${PALETTE.length}; i++) {
      vec3 d = c - uPal[i];
      float e = dot(d * d, vec3(0.897, 1.761, 0.342));
      if (e < best) { best = e; col = uPal[i]; }
    }
  }
  vec4 ui = texture2D(tUi, vUv);
  col = mix(col, ui.rgb, ui.a);
  gl_FragColor = vec4(col, 1.0);
}`;

const UPSCALE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tLow;
uniform sampler2D tField;
uniform vec2 uLow;
uniform vec2 uScreen;
uniform float uPix;
uniform float uEndMix;
varying vec2 vUv;
${COMMON}
void main() {
  vec2 ip = floor(gl_FragCoord.xy / uPix);
  vec3 col = texture2D(tLow, (ip + 0.5) / uLow).rgb;
  if (uEndMix > 0.0 && bayer4(ip) < uEndMix) {
    col = toSrgb(texture2D(tField, gl_FragCoord.xy / uScreen).rgb);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export interface Post {
  /** Internal (low) resolution. */
  readonly low: { w: number; h: number; pix: number };
  readonly sceneTarget: THREE.WebGLRenderTarget;
  resize(devW: number, devH: number): void;
  render(opts: { pageMix: number; endMix: number; page: THREE.Texture; ui: THREE.Texture; field: THREE.Texture }): void;
  dispose(): void;
}

/** Device pixels per internal pixel, aiming for about 360 pixels along the long side. */
export function pixelSize(devW: number, devH: number): number {
  return Math.max(1, Math.round(Math.max(devW, devH) / 360));
}

export function createPost(renderer: THREE.WebGLRenderer): Post {
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
  const sceneTarget = new THREE.WebGLRenderTarget(2, 2, { ...nearest, type: THREE.HalfFloatType, depthBuffer: true });
  const lowTarget = new THREE.WebGLRenderTarget(2, 2, { ...nearest, type: THREE.UnsignedByteType, depthBuffer: false });
  const pal = PALETTE.map((h) => {
    const [r, g, b] = hexToRgb(h);
    return new THREE.Vector3(r / 255, g / 255, b / 255);
  });
  const ditherMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: DITHER_FRAG,
    uniforms: {
      tScene: { value: sceneTarget.texture },
      tPage: { value: null },
      tUi: { value: null },
      uPageMix: { value: 0 },
      uSpread: { value: 0.16 },
      uPal: { value: pal },
    },
    depthTest: false,
    depthWrite: false,
  });
  const upMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: UPSCALE_FRAG,
    uniforms: {
      tLow: { value: lowTarget.texture },
      tField: { value: null },
      uLow: { value: new THREE.Vector2(2, 2) },
      uScreen: { value: new THREE.Vector2(2, 2) },
      uPix: { value: 1 },
      uEndMix: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  // one triangle covering the screen
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri, ditherMat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const low = { w: 2, h: 2, pix: 1 };
  const screen = { w: 2, h: 2 };

  return {
    low,
    sceneTarget,
    resize(devW, devH) {
      const pix = pixelSize(devW, devH);
      low.pix = pix;
      low.w = Math.ceil(devW / pix);
      low.h = Math.ceil(devH / pix);
      screen.w = devW;
      screen.h = devH;
      sceneTarget.setSize(low.w, low.h);
      lowTarget.setSize(low.w, low.h);
      upMat.uniforms.uLow!.value.set(low.w, low.h);
      upMat.uniforms.uScreen!.value.set(devW, devH);
      upMat.uniforms.uPix!.value = pix;
    },
    render({ pageMix, endMix, page, ui, field }) {
      ditherMat.uniforms.tPage!.value = page;
      ditherMat.uniforms.tUi!.value = ui;
      ditherMat.uniforms.uPageMix!.value = pageMix;
      quad.material = ditherMat;
      renderer.setRenderTarget(lowTarget);
      renderer.render(scene, cam);
      upMat.uniforms.tField!.value = field;
      upMat.uniforms.uEndMix!.value = endMix;
      quad.material = upMat;
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, screen.w, screen.h);
      renderer.render(scene, cam);
    },
    dispose() {
      sceneTarget.dispose();
      lowTarget.dispose();
      ditherMat.dispose();
      upMat.dispose();
      tri.dispose();
    },
  };
}
