// The look (gap 1, read as: 3D in the 90s CG manner rendered down to dithered
// pixels). The room renders at a low internal resolution with no
// anti-aliasing; one pass ordered-dithers it (4x4 Bayer) to the 32-colour
// palette and lays the full-screen web page over it; a last pass scales that
// up nearest-neighbour to the window, shaking it if asked, dissolving from a
// held frame across a cut, dissolving to the live field canvas untouched at
// the very end, and drawing the dialogue layer on top of it all on the same
// pixel grid (so a line can sit over the field).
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
  gl_FragColor = vec4(col, 1.0);
}`;

const COPY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0);
}`;

const UPSCALE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tLow;
uniform sampler2D tHold;
uniform sampler2D tField;
uniform sampler2D tUi;
uniform vec2 uLow;
uniform vec2 uScreen;
uniform vec2 uShake;
uniform float uPix;
uniform float uHold;
uniform float uEndMix;
varying vec2 vUv;
${COMMON}
void main() {
  vec2 ip = floor(gl_FragCoord.xy / uPix);
  vec2 sp = clamp(ip + uShake, vec2(0.0), uLow - 1.0);
  float th = bayer4(ip);
  vec3 col = texture2D(tLow, (sp + 0.5) / uLow).rgb;
  if (uHold > 0.0 && th < uHold) col = texture2D(tHold, (ip + 0.5) / uLow).rgb;
  if (uEndMix > 0.0 && th < uEndMix) {
    col = toSrgb(texture2D(tField, (gl_FragCoord.xy + uShake * uPix) / uScreen).rgb);
  }
  vec4 ui = texture2D(tUi, (ip + 0.5) / uLow);
  col = mix(col, ui.rgb, ui.a);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface Post {
  /** Internal (low) resolution. */
  readonly low: { w: number; h: number; pix: number };
  readonly sceneTarget: THREE.WebGLRenderTarget;
  resize(devW: number, devH: number): void;
  render(opts: {
    pageMix: number;
    endMix: number;
    page: THREE.Texture;
    ui: THREE.Texture;
    field: THREE.Texture;
    /** Shake the picture by this many internal pixels (x, y). */
    shake?: readonly [number, number];
    /** 0..1: how much of the frame kept by hold() still shows, dissolving away with the dither. */
    hold?: number;
    /** Skip the dither pass and reuse the last one (the 3D view is entirely covered). */
    reuse?: boolean;
  }): void;
  /** Keep the last dithered frame, to dissolve from it across a cut. */
  hold(): void;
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
  const holdTarget = new THREE.WebGLRenderTarget(2, 2, { ...nearest, type: THREE.UnsignedByteType, depthBuffer: false });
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
      tHold: { value: holdTarget.texture },
      tField: { value: null },
      tUi: { value: null },
      uLow: { value: new THREE.Vector2(2, 2) },
      uScreen: { value: new THREE.Vector2(2, 2) },
      uShake: { value: new THREE.Vector2(0, 0) },
      uPix: { value: 1 },
      uHold: { value: 0 },
      uEndMix: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const copyMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: COPY_FRAG,
    uniforms: { tSrc: { value: lowTarget.texture } },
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
      holdTarget.setSize(low.w, low.h);
      upMat.uniforms.uLow!.value.set(low.w, low.h);
      upMat.uniforms.uScreen!.value.set(devW, devH);
      upMat.uniforms.uPix!.value = pix;
    },
    render({ pageMix, endMix, page, ui, field, shake, hold, reuse }) {
      if (!reuse) {
        ditherMat.uniforms.tPage!.value = page;
        ditherMat.uniforms.uPageMix!.value = pageMix;
        quad.material = ditherMat;
        renderer.setRenderTarget(lowTarget);
        renderer.render(scene, cam);
      }
      upMat.uniforms.tField!.value = field;
      upMat.uniforms.tUi!.value = ui;
      upMat.uniforms.uEndMix!.value = endMix;
      upMat.uniforms.uHold!.value = hold ?? 0;
      upMat.uniforms.uShake!.value.set(Math.round(shake?.[0] ?? 0), Math.round(shake?.[1] ?? 0));
      quad.material = upMat;
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, screen.w, screen.h);
      renderer.render(scene, cam);
    },
    hold() {
      quad.material = copyMat;
      renderer.setRenderTarget(holdTarget);
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
    },
    dispose() {
      sceneTarget.dispose();
      lowTarget.dispose();
      holdTarget.dispose();
      copyMat.dispose();
      ditherMat.dispose();
      upMat.dispose();
      tri.dispose();
    },
  };
}
