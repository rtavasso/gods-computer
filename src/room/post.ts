// The look (gap 1, read as: 3D in the 90s CG manner rendered down to dithered
// pixels; finer since Riley's art pass of 3 Dec). The room renders at a low
// internal resolution (about 720 pixels along the long side) with no
// anti-aliasing; one pass dithers it to the 64-colour palette (an 8x8 Bayer
// matrix roughened with a fixed noise, so it stipples rather than
// cross-hatches) and lays the full-screen web page over it. Objects on layer
// CLEAN_LAYER (the worlds behind the wrong doors, the curios on the
// nightstand) are not pixel art: they render at the window's own resolution,
// anti-aliased, behind a depth pass of everything else, and sit on top of the
// pixels. A last pass scales the pixels up nearest-neighbour to the window,
// shaking it if asked, dissolving from a held frame across a cut, adding the
// clean layer, dissolving to the live field canvas untouched at the very end,
// and drawing the dialogue layer on top of it all. The web page and the
// dialogue keep the old, coarser grid (about 360 pixels), so text stays the
// size it was.
import * as THREE from 'three';
import { PALETTE, hexToRgb } from './palette.ts';

/** The layer of the objects that are drawn clean (full resolution, not dithered). */
export const CLEAN_LAYER = 1;

export const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const COMMON = /* glsl */ `
float bayer2(vec2 a) {
  a = floor(a);
  return fract(a.x / 2.0 + a.y * a.y * 0.75);
}
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a) + 0.5 / 16.0; }
float bayer8(vec2 a) { return (bayer2(0.25 * a) * 0.25 + bayer2(0.5 * a)) * 0.25 + bayer2(a) + 0.5 / 64.0; }
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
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
uniform float uRough;
uniform vec2 uUiPix;
uniform vec3 uPal[${PALETTE.length}];
varying vec2 vUv;
${COMMON}
void main() {
  vec2 ip = floor(gl_FragCoord.xy);
  // the page dissolves in on its own coarser grid
  if (bayer4(floor(gl_FragCoord.xy / uUiPix)) < uPageMix) {
    gl_FragColor = vec4(texture2D(tPage, vUv).rgb, 1.0);
    return;
  }
  float th = mix(bayer8(ip), hash12(ip), uRough);
  vec3 c = toSrgb(texture2D(tScene, vUv).rgb) + (th - 0.5) * uSpread;
  float best = 1e9;
  vec3 col = uPal[0];
  for (int i = 0; i < ${PALETTE.length}; i++) {
    vec3 d = c - uPal[i];
    float e = dot(d * d, vec3(0.897, 1.761, 0.342));
    if (e < best) { best = e; col = uPal[i]; }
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
uniform sampler2D tClean;
uniform sampler2D tField;
uniform sampler2D tUi;
uniform vec2 uLow;
uniform vec2 uUi;
uniform vec2 uScreen;
uniform vec2 uShake;
uniform float uPix;
uniform float uUiPix;
uniform float uHold;
uniform float uClean;
uniform float uEndMix;
varying vec2 vUv;
${COMMON}
void main() {
  vec2 ip = floor(gl_FragCoord.xy / uPix);
  vec2 sp = clamp(ip + uShake, vec2(0.0), uLow - 1.0);
  vec2 up = floor(gl_FragCoord.xy / uUiPix);
  float th = bayer4(up);
  vec3 col = texture2D(tLow, (sp + 0.5) / uLow).rgb;
  if (uHold > 0.0 && th < uHold) col = texture2D(tHold, (ip + 0.5) / uLow).rgb;
  if (uClean > 0.0) {
    vec4 cl = texture2D(tClean, (gl_FragCoord.xy + uShake * uPix) / uScreen);
    col = col * (1.0 - cl.a) + toSrgb(cl.rgb);
  }
  if (uEndMix > 0.0 && th < uEndMix) {
    col = toSrgb(texture2D(tField, (gl_FragCoord.xy + uShake * uPix) / uScreen).rgb);
  }
  vec4 ui = texture2D(tUi, (up + 0.5) / uUi);
  col = mix(col, ui.rgb, ui.a);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface Grid {
  w: number;
  h: number;
  /** Device pixels per grid pixel. */
  pix: number;
}

export interface PostRenderOptions {
  pageMix: number;
  endMix: number;
  page: THREE.Texture;
  ui: THREE.Texture;
  field: THREE.Texture;
  /** Shake the picture by this many page-grid pixels (x, y). */
  shake?: readonly [number, number];
  /** 0..1: how much of the frame kept by hold() still shows, dissolving away with the dither. */
  hold?: number;
  /** Skip the scene passes and reuse the last ones (the 3D view is entirely covered). */
  reuse?: boolean;
}

/** A way of drawing the cutscene: the pixel look here, the painted look in paint.ts. */
export interface Post {
  /** The scene's internal grid (the camera's aspect follows it). */
  readonly low: Grid;
  /** The grid of the page and dialogue layers (coarser, so text keeps its size). */
  readonly ui: Grid;
  /**
   * Size the targets for a window of devW x devH device pixels. `quality`
   * 0 is full detail; each step up draws fewer pixels, for machines that
   * can't keep up (the room steps it up when frames run slow).
   */
  resize(devW: number, devH: number, quality?: number): void;
  /** Draw the 3D scene into the post's own targets (call before render, unless reusing). */
  renderScene(scene: THREE.Scene, camera: THREE.PerspectiveCamera, cleanVisible: boolean): void;
  render(opts: PostRenderOptions): void;
  /** Keep the last frame, to dissolve from it across a cut. */
  hold(): void;
  dispose(): void;
}

/** Device pixels per pixel of a grid about `long` pixels along the window's long side. */
export function gridPix(devW: number, devH: number, long: number, min = 1): number {
  return Math.max(min, Math.round(Math.max(devW, devH) / long));
}

/** Device pixels per internal (scene) pixel, aiming for about 720 pixels along the long side. */
export function pixelSize(devW: number, devH: number): number {
  return gridPix(devW, devH, 720, 2);
}

/** Device pixels per page/dialogue pixel, about 360 along the long side (the grid the text was drawn for). */
export function uiPixelSize(devW: number, devH: number): number {
  return gridPix(devW, devH, 360);
}

/** The clean layer's size: the window's, capped so a phone's 3x screen doesn't cost a 7-megapixel pass (and lower at a coarser quality). */
export function cleanSize(devW: number, devH: number, quality = 0): { w: number; h: number } {
  const k = Math.min(1, 1920 / (1 + quality) / Math.max(devW, devH));
  return { w: Math.max(1, Math.round(devW * k)), h: Math.max(1, Math.round(devH * k)) };
}

/** Draws only the depth of whatever it is put on (the pixel objects, before the clean pass). */
export function depthOnlyMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ colorWrite: false });
  m.name = 'depth-only';
  return m;
}

/**
 * Render the clean layer into `target`: the depth of everything else first
 * (so the pixel objects hide the clean ones), then the clean objects on a
 * transparent background. Leaves the renderer's clear colour and the scene's
 * background as they were.
 */
export function renderCleanLayer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  target: THREE.WebGLRenderTarget, depthOnly: THREE.Material): void {
  const clearColor = new THREE.Color();
  renderer.getClearColor(clearColor);
  const alpha = renderer.getClearAlpha();
  const bg = scene.background;
  const auto = renderer.autoClear;
  const layers = camera.layers.mask;
  scene.background = null;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, true);
  renderer.autoClear = false;
  camera.layers.set(0);
  scene.overrideMaterial = depthOnly;
  renderer.render(scene, camera);
  scene.overrideMaterial = null;
  camera.layers.set(CLEAN_LAYER);
  renderer.render(scene, camera);
  camera.layers.mask = layers;
  renderer.autoClear = auto;
  scene.background = bg;
  renderer.setClearColor(clearColor, alpha);
}

/** From quality 2 the clean layer goes without multisampling (the target is remade on its next use). */
export function dropSamples(target: THREE.WebGLRenderTarget, quality: number): void {
  const want = quality >= 2 ? 0 : 4;
  if (target.samples === want) return;
  target.samples = want;
  target.dispose();
}

export function createPost(renderer: THREE.WebGLRenderer): Post {
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
  const sceneTarget = new THREE.WebGLRenderTarget(2, 2, { ...nearest, type: THREE.HalfFloatType, depthBuffer: true });
  const lowTarget = new THREE.WebGLRenderTarget(2, 2, { ...nearest, type: THREE.UnsignedByteType, depthBuffer: false });
  const holdTarget = new THREE.WebGLRenderTarget(2, 2, { ...nearest, type: THREE.UnsignedByteType, depthBuffer: false });
  const cleanTarget = new THREE.WebGLRenderTarget(2, 2, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    type: THREE.HalfFloatType,
    depthBuffer: true,
    samples: 4,
  });
  const depthOnly = depthOnlyMaterial();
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
      uSpread: { value: 0.1 },
      uRough: { value: 0.35 },
      uUiPix: { value: new THREE.Vector2(1, 1) },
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
      tClean: { value: cleanTarget.texture },
      tField: { value: null },
      tUi: { value: null },
      uLow: { value: new THREE.Vector2(2, 2) },
      uUi: { value: new THREE.Vector2(2, 2) },
      uScreen: { value: new THREE.Vector2(2, 2) },
      uShake: { value: new THREE.Vector2(0, 0) },
      uPix: { value: 1 },
      uUiPix: { value: 1 },
      uHold: { value: 0 },
      uClean: { value: 0 },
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
  const scene2d = new THREE.Scene();
  scene2d.add(quad);
  const cam2d = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const low: Grid = { w: 2, h: 2, pix: 1 };
  const ui: Grid = { w: 2, h: 2, pix: 1 };
  const screen = { w: 2, h: 2 };
  let cleanOn = false;

  return {
    low,
    ui,
    resize(devW, devH, quality = 0) {
      low.pix = pixelSize(devW, devH) + quality;
      low.w = Math.ceil(devW / low.pix);
      low.h = Math.ceil(devH / low.pix);
      // the text keeps its size whatever the quality
      ui.pix = Math.max(pixelSize(devW, devH), uiPixelSize(devW, devH));
      ui.w = Math.ceil(devW / ui.pix);
      ui.h = Math.ceil(devH / ui.pix);
      screen.w = devW;
      screen.h = devH;
      sceneTarget.setSize(low.w, low.h);
      lowTarget.setSize(low.w, low.h);
      holdTarget.setSize(low.w, low.h);
      const cs = cleanSize(devW, devH, quality);
      cleanTarget.setSize(cs.w, cs.h);
      dropSamples(cleanTarget, quality);
      ditherMat.uniforms.uUiPix!.value.set(ui.pix / low.pix, ui.pix / low.pix);
      upMat.uniforms.uLow!.value.set(low.w, low.h);
      upMat.uniforms.uUi!.value.set(ui.w, ui.h);
      upMat.uniforms.uScreen!.value.set(devW, devH);
      upMat.uniforms.uPix!.value = low.pix;
      upMat.uniforms.uUiPix!.value = ui.pix;
    },
    renderScene(scene, camera, cleanVisible) {
      const layers = camera.layers.mask;
      // the pixels: everything but the clean layer
      camera.layers.set(0);
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      camera.layers.mask = layers;
      cleanOn = cleanVisible;
      if (cleanVisible) renderCleanLayer(renderer, scene, camera, cleanTarget, depthOnly);
      renderer.setRenderTarget(null);
    },
    render({ pageMix, endMix, page, ui: uiTex, field, shake, hold, reuse }) {
      if (!reuse) {
        ditherMat.uniforms.tPage!.value = page;
        ditherMat.uniforms.uPageMix!.value = pageMix;
        quad.material = ditherMat;
        renderer.setRenderTarget(lowTarget);
        renderer.render(scene2d, cam2d);
      }
      upMat.uniforms.tField!.value = field;
      upMat.uniforms.tUi!.value = uiTex;
      upMat.uniforms.uEndMix!.value = endMix;
      upMat.uniforms.uHold!.value = hold ?? 0;
      upMat.uniforms.uClean!.value = cleanOn ? 1 : 0;
      // shakes are given on the page grid; move the finer scene grid by as much
      const k = ui.pix / low.pix;
      upMat.uniforms.uShake!.value.set(Math.round((shake?.[0] ?? 0) * k), Math.round((shake?.[1] ?? 0) * k));
      quad.material = upMat;
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, screen.w, screen.h);
      renderer.render(scene2d, cam2d);
    },
    hold() {
      quad.material = copyMat;
      renderer.setRenderTarget(holdTarget);
      renderer.render(scene2d, cam2d);
      renderer.setRenderTarget(null);
    },
    dispose() {
      sceneTarget.dispose();
      lowTarget.dispose();
      holdTarget.dispose();
      cleanTarget.dispose();
      depthOnly.dispose();
      copyMat.dispose();
      ditherMat.dispose();
      upMat.dispose();
      tri.dispose();
    },
  };
}
