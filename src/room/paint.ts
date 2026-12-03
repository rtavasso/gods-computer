// The painted style of the cutscene (Riley, 3 Dec, with three references: a
// painted dusk street whose lamps throw rainbow cones of light, a deep-blue
// forest of towering trunks over a misty lake, and a flat graphic red sun
// over a wall drawn in fine repeated lines). The same scene and camera as the
// pixel art; only the drawing changes:
//
// - surfaces are toon-shaded in a few flat value bands, the walls drawn in
//   fine wavy lines like an engraving;
// - the lamps throw solid rainbow cones of light;
// - the frame is painted: a Kuwahara filter, oriented along a slow swirl of
//   brush directions, turns gradients into flat strokes with crisp edges,
//   then the colour is graded (ultramarine shadows, richer colour, soft value
//   bands) and given dry-brush streaks and canvas tooth;
// - the worlds behind the wrong doors and the nightstand curios stay on the
//   clean layer, photographic and unpainted, as in the pixel style.
//
// The page and dialogue layers keep their pixel grid, so text reads the same.
import * as THREE from 'three';
import { COMMON, VERT, cleanSize, depthOnlyMaterial, dropSamples, renderCleanLayer, uiPixelSize, type Grid, type Post } from './post.ts';
import { SKY_NOISE } from './sky.ts';

/** About how many painted pixels along the window's long side. */
export const PAINT_LONG = 1100;

/** Device pixels per painted pixel (may be fractional; never below 1). */
export function paintPixelSize(devW: number, devH: number): number {
  return Math.max(1, Math.max(devW, devH) / PAINT_LONG);
}

const PAINT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tPage;
uniform float uPageMix;
uniform vec2 uRes;
uniform vec2 uUiPix;
uniform float uBrush;
varying vec2 vUv;
${COMMON}
${SKY_NOISE}
vec3 grab(vec2 p) { return texture2D(tScene, p / uRes).rgb; }
void main() {
  vec2 ip = gl_FragCoord.xy;
  if (bayer4(floor(ip / uUiPix)) < uPageMix) {
    gl_FragColor = vec4(texture2D(tPage, vUv).rgb, 1.0);
    return;
  }
  // brush strokes follow a slow swirl
  float a = (vnoise(ip * 0.0045) - 0.5) * 3.6 + 0.5 + (vnoise(ip * 0.02 + 7.0) - 0.5) * 0.5;
  vec2 dir = vec2(cos(a), sin(a));
  vec2 nrm = vec2(-dir.y, dir.x);
  // Kuwahara over four sectors of a box stretched along the stroke
  vec3 m0 = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), m3 = vec3(0.0);
  vec3 s0 = vec3(0.0), s1 = vec3(0.0), s2 = vec3(0.0), s3 = vec3(0.0);
  for (int j = -3; j <= 3; j++) {
    for (int i = -3; i <= 3; i++) {
      vec2 off = (dir * float(i) * 1.7 + nrm * float(j) * 0.85) * uBrush;
      vec3 c = sqrt(max(grab(ip + off), vec3(0.0)));
      vec3 c2 = c * c;
      if (i <= 0 && j <= 0) { m0 += c; s0 += c2; }
      if (i >= 0 && j <= 0) { m1 += c; s1 += c2; }
      if (i <= 0 && j >= 0) { m2 += c; s2 += c2; }
      if (i >= 0 && j >= 0) { m3 += c; s3 += c2; }
    }
  }
  const float n = 16.0;
  m0 /= n; m1 /= n; m2 /= n; m3 /= n;
  float v0 = dot(s0 / n - m0 * m0, vec3(1.0));
  float v1 = dot(s1 / n - m1 * m1, vec3(1.0));
  float v2 = dot(s2 / n - m2 * m2, vec3(1.0));
  float v3 = dot(s3 / n - m3 * m3, vec3(1.0));
  vec3 col = m0;
  float best = v0;
  if (v1 < best) { best = v1; col = m1; }
  if (v2 < best) { best = v2; col = m2; }
  if (v3 < best) { best = v3; col = m3; }
  // from the sqrt space the filter ran in, back to linear, then to sRGB
  col = toSrgb(col * col);
  // grade: richer colour, ultramarine in the shadows, warm in the lights, soft value bands
  float L = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(L), col, 1.28);
  col = mix(col, vec3(0.07, 0.09, 0.36), 0.5 * pow(1.0 - clamp(L, 0.0, 1.0), 3.0));
  col *= mix(vec3(1.0), vec3(1.06, 1.0, 0.9), smoothstep(0.55, 0.95, L));
  float Lq = floor(L * 7.0 + 0.5) / 7.0;
  col *= mix(1.0, (Lq + 0.03) / (L + 0.03), 0.28);
  // dry-brush streaks along the stroke, and the canvas's tooth
  vec2 wp = ip + 24.0 * vec2(vnoise(ip * 0.008), vnoise(ip * 0.008 + 11.0));
  float streak = vnoise(vec2(wp.x * 0.5, wp.y * 0.035)) * 0.6 + vnoise(vec2(wp.x * 0.04, wp.y * 0.45) + 3.0) * 0.4;
  col *= 0.93 + 0.14 * streak;
  col += (hash12(floor(ip)) - 0.5) * 0.035;
  float weave = sin(ip.x * 1.9) * sin(ip.y * 1.9);
  col *= 1.0 + 0.02 * weave;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const COPY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tSrc;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0);
}`;

const OUT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tPaint;
uniform sampler2D tHold;
uniform sampler2D tClean;
uniform sampler2D tField;
uniform sampler2D tUi;
uniform vec2 uUi;
uniform vec2 uScreen;
uniform vec2 uShake;
uniform float uUiPix;
uniform float uHold;
uniform float uClean;
uniform float uEndMix;
varying vec2 vUv;
${COMMON}
void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 uv = clamp((fc + uShake) / uScreen, vec2(0.0), vec2(1.0));
  vec2 up = floor(fc / uUiPix);
  float th = bayer4(up);
  vec3 col = texture2D(tPaint, uv).rgb;
  if (uHold > 0.0 && th < uHold) col = texture2D(tHold, fc / uScreen).rgb;
  if (uClean > 0.0) {
    vec4 cl = texture2D(tClean, uv);
    col = col * (1.0 - cl.a) + toSrgb(cl.rgb);
  }
  if (uEndMix > 0.0 && th < uEndMix) col = toSrgb(texture2D(tField, uv).rgb);
  vec4 ui = texture2D(tUi, (up + 0.5) / uUi);
  col = mix(col, ui.rgb, ui.a);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createPaintPost(renderer: THREE.WebGLRenderer): Post {
  const linear = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const sceneTarget = new THREE.WebGLRenderTarget(2, 2, { ...linear, type: THREE.HalfFloatType, depthBuffer: true, samples: 4 });
  const paintTarget = new THREE.WebGLRenderTarget(2, 2, { ...linear, type: THREE.UnsignedByteType, depthBuffer: false });
  const holdTarget = new THREE.WebGLRenderTarget(2, 2, { ...linear, type: THREE.UnsignedByteType, depthBuffer: false });
  const cleanTarget = new THREE.WebGLRenderTarget(2, 2, { ...linear, type: THREE.HalfFloatType, depthBuffer: true, samples: 4 });
  const depthOnly = depthOnlyMaterial();
  const paintMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: PAINT_FRAG,
    uniforms: {
      tScene: { value: sceneTarget.texture },
      tPage: { value: null },
      uPageMix: { value: 0 },
      uRes: { value: new THREE.Vector2(2, 2) },
      uUiPix: { value: new THREE.Vector2(1, 1) },
      uBrush: { value: 1 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const outMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: OUT_FRAG,
    uniforms: {
      tPaint: { value: paintTarget.texture },
      tHold: { value: holdTarget.texture },
      tClean: { value: cleanTarget.texture },
      tField: { value: null },
      tUi: { value: null },
      uUi: { value: new THREE.Vector2(2, 2) },
      uScreen: { value: new THREE.Vector2(2, 2) },
      uShake: { value: new THREE.Vector2(0, 0) },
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
    uniforms: { tSrc: { value: paintTarget.texture } },
    depthTest: false,
    depthWrite: false,
  });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri, paintMat);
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
      low.pix = paintPixelSize(devW, devH) * (1 + 0.4 * quality);
      low.w = Math.max(1, Math.round(devW / low.pix));
      low.h = Math.max(1, Math.round(devH / low.pix));
      ui.pix = uiPixelSize(devW, devH);
      ui.w = Math.ceil(devW / ui.pix);
      ui.h = Math.ceil(devH / ui.pix);
      screen.w = devW;
      screen.h = devH;
      sceneTarget.setSize(low.w, low.h);
      paintTarget.setSize(low.w, low.h);
      holdTarget.setSize(low.w, low.h);
      const cs = cleanSize(devW, devH, quality);
      cleanTarget.setSize(cs.w, cs.h);
      dropSamples(cleanTarget, quality);
      dropSamples(sceneTarget, quality);
      paintMat.uniforms.uRes!.value.set(low.w, low.h);
      paintMat.uniforms.uUiPix!.value.set(ui.pix / low.pix, ui.pix / low.pix);
      // the brush keeps its size on screen whatever the window: about 1.2 painted pixels per step at 1100 wide
      paintMat.uniforms.uBrush!.value = Math.max(0.7, Math.min(1.4, Math.max(low.w, low.h) / 900));
      outMat.uniforms.uUi!.value.set(ui.w, ui.h);
      outMat.uniforms.uScreen!.value.set(devW, devH);
      outMat.uniforms.uUiPix!.value = ui.pix;
    },
    renderScene(scene, camera, cleanVisible) {
      const layers = camera.layers.mask;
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
        paintMat.uniforms.tPage!.value = page;
        paintMat.uniforms.uPageMix!.value = pageMix;
        quad.material = paintMat;
        renderer.setRenderTarget(paintTarget);
        renderer.render(scene2d, cam2d);
      }
      outMat.uniforms.tField!.value = field;
      outMat.uniforms.tUi!.value = uiTex;
      outMat.uniforms.uEndMix!.value = endMix;
      outMat.uniforms.uHold!.value = hold ?? 0;
      outMat.uniforms.uClean!.value = cleanOn ? 1 : 0;
      // shakes are given on the page grid, in its pixels
      outMat.uniforms.uShake!.value.set((shake?.[0] ?? 0) * ui.pix, (shake?.[1] ?? 0) * ui.pix);
      quad.material = outMat;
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
      paintTarget.dispose();
      holdTarget.dispose();
      cleanTarget.dispose();
      depthOnly.dispose();
      paintMat.dispose();
      outMat.dispose();
      copyMat.dispose();
      tri.dispose();
    },
  };
}

// ------------------------------------------------------------------ materials

/** Four flat value bands for the toon shading. */
export function toonRamp(): THREE.DataTexture {
  const levels = [70, 130, 200, 255];
  const data = new Uint8Array(levels.length * 4);
  levels.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const tex = new THREE.DataTexture(data, levels.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * The walls as an engraving: fine wavy lines of pale ink over deep blue, the
 * lines following slow swells (the wall of lines in Riley's third reference),
 * a few of them picked out in rust and gold.
 */
export function lineWallMaterial(ramp: THREE.Texture, base: string, vault: boolean): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ color: new THREE.Color(base), gradientMap: ramp });
  m.name = vault ? 'paint_vault' : 'paint_wall';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWPos;
float lhash(float n) { return fract(sin(n * 91.345) * 47453.21); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 p = vWPos;
  float f = p.y * ${vault ? '15.0' : '21.0'} + 1.6 * sin(p.x * 1.1 + p.z * 0.8) + 0.9 * sin(p.z * 2.3 - p.x * 0.6) + 0.5 * sin((p.x + p.z) * 4.1);
  float w = fwidth(f);
  float d = abs(fract(f) - 0.5);
  float line = 1.0 - smoothstep(0.17, 0.17 + w * 1.5, d);
  float which = lhash(floor(f));
  vec3 ink = vec3(0.86, 0.85, 0.95);
  if (which > 0.93) ink = vec3(0.95, 0.52, 0.30);
  else if (which > 0.88) ink = vec3(0.98, 0.84, 0.42);
  // lines thin out and break where the wall swells
  float brk = step(0.18, fract(f * 0.37 + sin(p.x * 3.0 + p.z * 2.0) * 0.3 + lhash(floor(f) + 3.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, ink, line * brk * 0.55);
}`,
      );
  };
  return m;
}

const CONE_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vLocal;
void main() {
  vUv = uv;
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const CONE_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uOpacity;
uniform float uHueShift;
varying vec2 vUv;
varying vec3 vLocal;
vec3 band(float t) {
  // top to bottom: lamp-white, yellow, orange, red, magenta, violet
  vec3 c0 = vec3(1.0, 0.95, 0.72);
  vec3 c1 = vec3(1.0, 0.78, 0.22);
  vec3 c2 = vec3(0.98, 0.45, 0.12);
  vec3 c3 = vec3(0.88, 0.16, 0.18);
  vec3 c4 = vec3(0.72, 0.16, 0.55);
  vec3 c5 = vec3(0.30, 0.22, 0.72);
  if (t < 0.12) return mix(c0, c1, t / 0.12);
  if (t < 0.35) return mix(c1, c2, (t - 0.12) / 0.23);
  if (t < 0.6) return mix(c2, c3, (t - 0.35) / 0.25);
  if (t < 0.82) return mix(c3, c4, (t - 0.6) / 0.22);
  return mix(c4, c5, (t - 0.82) / 0.18);
}
void main() {
  float t = 1.0 - vUv.y;
  float side = sin(vUv.x * 6.2831853 + uHueShift);
  vec3 col = band(clamp(t + 0.18 * side * t, 0.0, 1.0));
  // one flank runs green, as in the painting
  col = mix(col, vec3(0.42, 0.78, 0.30), smoothstep(0.55, 1.0, side) * smoothstep(0.25, 0.75, t) * 0.75);
  float a = uOpacity * mix(0.9, 0.55, t);
  gl_FragColor = vec4(pow(col, vec3(2.2)), a);
}`;

/** A cone of rainbow light, apex at `top`, spreading to `radius` over `height` straight down. */
export function lightCone(top: readonly [number, number, number], height: number, topRadius: number, radius: number,
  opacity: number, hueShift: number): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(topRadius, radius, height, 48, 6, true);
  const mat = new THREE.ShaderMaterial({
    vertexShader: CONE_VERT,
    fragmentShader: CONE_FRAG,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: opacity }, uHueShift: { value: hueShift } },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  mat.name = 'paint_cone';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'PaintCone';
  mesh.position.set(top[0], top[1] - height / 2, top[2]);
  mesh.renderOrder = 2;
  return mesh;
}

/** A hanging lamp for the painted room: a dark stem from the vault and a dark shade, its cone below. */
export function pendantLamp(at: readonly [number, number, number], ceiling: number, ramp: THREE.Texture): THREE.Group {
  const g = new THREE.Group();
  g.name = 'PaintPendant';
  const dark = new THREE.MeshToonMaterial({ color: new THREE.Color('#1c1a3a'), gradientMap: ramp });
  const stemLen = ceiling - at[1] - 0.18;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, stemLen, 8), dark);
  stem.position.set(at[0], at[1] + 0.18 + stemLen / 2, at[2]);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.2, 0.2, 32, 1, true), dark);
  shade.material = dark.clone();
  (shade.material as THREE.MeshToonMaterial).side = THREE.DoubleSide;
  shade.position.set(at[0], at[1] + 0.08, at[2]);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4c8') }));
  bulb.position.set(at[0], at[1] - 0.01, at[2]);
  g.add(stem, shade, bulb);
  return g;
}
