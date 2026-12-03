// The sky through God's windows (Riley's art pass, 3 Dec: "the room felt too
// closed off"; the dithered-cloud reference). The model's SkyWindow box
// wears glow_sky; the game swaps in this shader, which colours each pixel by
// the direction it is seen in, like a skybox: blue hour at dinner time, big
// drifting clouds lit peach from below, a line of treetops with one street
// lamp, and a pale ringed planet where the moon should be (God's window,
// after all). It writes linear colour; the post dithers it with the rest.
import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const SKY_NOISE = /* glsl */ `
float sh(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = sh(i), b = sh(i + vec2(1.0, 0.0)), c = sh(i + vec2(0.0, 1.0)), d = sh(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}`;

const SKY_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uPaint;
varying vec3 vWorld;
${SKY_NOISE}
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
// The painted style's sky (paint.ts): ultramarine dusk, a big flat red sun
// over a cream cloud bank, a forest of towering deep-blue trunks with pale
// crowns standing in mist, a still lake below.
vec3 paintSky(vec3 d, float e, float az) {
  vec3 col;
  float t = clamp(e, -0.2, 1.0);
  vec3 h0 = vec3(0.96, 0.62, 0.42);
  vec3 h1 = vec3(0.17, 0.24, 0.72);
  vec3 h2 = vec3(0.08, 0.10, 0.42);
  vec3 h3 = vec3(0.04, 0.05, 0.19);
  if (t < 0.09) col = mix(h0, h1, smoothstep(0.0, 0.09, t));
  else if (t < 0.45) col = mix(h1, h2, smoothstep(0.09, 0.45, t));
  else col = mix(h2, h3, smoothstep(0.45, 0.95, t));
  // the sun
  vec3 S = normalize(vec3(-0.42, 0.2, -0.86));
  float sunAz = atan(S.x, -S.z);
  if (dot(d, S) > cos(0.105)) col = vec3(0.93, 0.25, 0.09);
  // the cloud bank, cream with a pale blue band under it
  float top = 0.15 + 0.035 * fbm(vec2(az * 5.0, 3.0)) + 0.012 * sin(az * 23.0);
  float bot = 0.105 + 0.008 * vnoise(vec2(az * 11.0, 1.0));
  if (e < top && e > bot) col = mix(vec3(0.95, 0.92, 0.85), vec3(0.84, 0.86, 0.9), smoothstep(top - 0.02, bot, e));
  if (e <= bot && e > bot - 0.018) col = vec3(0.36, 0.62, 0.84);
  // the forest: tall trunks with pale crowns, kept low around the sun
  float cell = floor(az * 34.0);
  float cx = fract(az * 34.0);
  float hgt = 0.06 + 0.36 * sh(vec2(cell, 4.0)) * smoothstep(0.12, 0.4, abs(az - sunAz));
  float trunkW = 0.22 + 0.2 * sh(vec2(cell, 9.0));
  float inTrunk = step(abs(cx - 0.5), trunkW);
  float crown = length(vec2((cx - 0.5) * 0.9, (e - hgt) * 34.0 * 0.55));
  vec3 trunkCol = mix(vec3(0.10, 0.14, 0.48), vec3(0.18, 0.26, 0.74), sh(vec2(cell, 2.0)));
  trunkCol *= 0.85 + 0.3 * vnoise(vec2(cx * 6.0, e * 90.0));
  float forestLine = 0.05 + 0.02 * vnoise(vec2(az * 20.0, 5.0));
  if (e < forestLine) col = mix(vec3(0.05, 0.07, 0.24), vec3(0.12, 0.16, 0.50), vnoise(vec2(az * 60.0, e * 40.0)));
  if (inTrunk > 0.0 && e < hgt && e > -0.02) col = trunkCol;
  if (crown < 0.42 && hgt > 0.1) col = mix(vec3(0.82, 0.86, 0.95), vec3(0.45, 0.55, 0.85), smoothstep(0.1, 0.42, crown) * (0.6 + 0.4 * vnoise(vec2(cx * 9.0, e * 120.0))));
  // mist along the foot of the trees
  col = mix(col, vec3(0.40, 0.50, 0.86), 0.65 * smoothstep(0.06, -0.01, e) * step(-0.03, e));
  // the lake, then a lawn far below
  if (e < -0.03) {
    float r = vnoise(vec2(az * 3.0, e * 260.0));
    col = mix(vec3(0.07, 0.10, 0.40), vec3(0.20, 0.30, 0.78), r * smoothstep(-0.2, -0.03, e));
    if (e < -0.22) col = mix(vec3(0.20, 0.38, 0.18), vec3(0.36, 0.56, 0.22), vnoise(vec2(az * 30.0, e * 30.0)));
  }
  return col;
}
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  float e = d.y;
  float az = atan(d.x, -d.z);
  if (uPaint > 0.5) {
    gl_FragColor = vec4(lin(paintSky(d, e, az)), 1.0);
    return;
  }
  // the gradient, in sRGB, horizon to zenith
  vec3 col;
  float t = clamp(e, -0.2, 1.0);
  vec3 c0 = vec3(0.957, 0.643, 0.541);  // peach
  vec3 c1 = vec3(0.878, 0.443, 0.541);  // rose
  vec3 c2 = vec3(0.435, 0.525, 0.941);  // periwinkle
  vec3 c3 = vec3(0.247, 0.373, 0.878);  // cobalt
  vec3 c4 = vec3(0.102, 0.137, 0.478);  // deep cobalt
  if (t < 0.05) col = mix(c0, c1, smoothstep(-0.05, 0.05, t));
  else if (t < 0.22) col = mix(c1, c2, smoothstep(0.05, 0.22, t));
  else if (t < 0.5) col = mix(c2, c3, smoothstep(0.22, 0.5, t));
  else col = mix(c3, c4, smoothstep(0.5, 0.95, t));
  // stars, high up
  vec2 sp = floor(d.xz / max(0.2, e) * 220.0);
  if (e > 0.45 && sh(sp) > 0.9965) col = mix(col, vec3(0.93, 0.91, 0.96), 0.8);
  // the ringed planet, low in the north-west
  vec3 P = normalize(vec3(-0.42, 0.3, -0.86));
  vec3 Pu = normalize(cross(P, vec3(0.0, 1.0, 0.0)));
  vec3 Pv = cross(Pu, P);
  vec2 q = vec2(dot(d, Pu), dot(d, Pv)) / 0.075;
  float onDisc = step(length(q), 1.0) * step(0.0, dot(d, P));
  if (onDisc > 0.0) {
    float lit = clamp(0.35 + 0.65 * dot(normalize(vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))))), normalize(vec3(-0.6, -0.5, 0.6))), 0.0, 1.0);
    vec3 pc = mix(vec3(0.62, 0.58, 0.75), vec3(1.0, 0.94, 0.85), lit);
    pc = mix(pc, vec3(0.95, 0.79, 0.63), 0.25 * step(0.5, fract(q.y * 3.0 + 0.3)));
    col = pc;
  }
  vec2 rq = vec2(q.x * cos(0.35) - q.y * sin(0.35), q.x * sin(0.35) + q.y * cos(0.35));
  float rr = length(vec2(rq.x, rq.y * 3.6));
  float ring = step(1.35, rr) * step(rr, 1.75) * step(0.0, dot(d, P));
  if (ring > 0.0 && (onDisc == 0.0 || rq.y < 0.0)) col = mix(col, vec3(0.96, 0.85, 0.72), 0.85);
  // clouds on a plane overhead, drifting
  if (e > 0.0) {
    vec2 p = d.xz / (e + 0.12) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
    float n = fbm(p * 0.9);
    float n2 = fbm(p * 0.9 + vec2(0.18, -0.12));
    float dens = smoothstep(0.48, 0.72, n) * smoothstep(0.02, 0.16, e);
    float lightUp = clamp((n - n2) * 6.0 + 0.5, 0.0, 1.0);
    vec3 shade = mix(vec3(0.42, 0.44, 0.58), vec3(0.66, 0.67, 0.75), smoothstep(0.55, 0.8, n));
    vec3 lit = mix(vec3(1.0, 0.79, 0.63), vec3(0.98, 0.94, 0.9), smoothstep(0.25, 0.7, e));
    vec3 cc = mix(shade, lit, lightUp * (1.0 - 0.5 * smoothstep(0.3, 0.9, e)));
    if (onDisc > 0.0) dens *= 0.5;
    col = mix(col, cc, dens);
  }
  // treetops along the horizon, and one street lamp
  float tree = 0.035 + 0.05 * fbm(vec2(az * 3.0, 1.0)) + 0.035 * pow(abs(fract(az * 26.0 + 0.3 * vnoise(vec2(az * 9.0, 2.0))) - 0.5) * 2.0, 1.5);
  vec3 dark = vec3(0.047, 0.078, 0.188);
  if (e < tree) {
    col = mix(dark, vec3(0.09, 0.16, 0.12), 0.35 * vnoise(vec2(az * 80.0, e * 80.0)));
    // below the horizon the town at dusk: haze over the rooftops, a lawn and
    // a street falling away, and lit windows scattered among the trees
    float below = clamp(-e / 0.35, 0.0, 1.0);
    vec3 haze = vec3(0.30, 0.30, 0.52);
    vec3 lawn = vec3(0.10, 0.17, 0.20);
    vec3 ground = mix(mix(haze, lawn, smoothstep(0.0, 0.25, below)), vec3(0.20, 0.20, 0.30), smoothstep(0.55, 1.0, below));
    col = mix(col, ground, smoothstep(0.0, 0.06, -e) * 0.9);
    vec2 wc = floor(vec2(az * 260.0, e * 260.0));
    float lit = step(0.9935, sh(wc + 7.0)) * step(-0.3, e) * step(e, 0.03);
    col = mix(col, mix(vec3(1.0, 0.79, 0.63), vec3(1.0, 0.94, 0.76), sh(wc + 3.0)), lit);
    // the street, a soft band of lamplight low down
    col += vec3(0.25, 0.16, 0.07) * smoothstep(0.08, 0.0, abs(e + 0.42)) * (0.6 + 0.4 * vnoise(vec2(az * 20.0, 0.0)));
  }
  float lampAz = 0.95;
  if (abs(az - lampAz) < 0.0035 && e < 0.11) col = dark * 0.6;
  float lg = length(vec2((az - lampAz) * 1.0, e - 0.115));
  if (lg < 0.009) col = vec3(1.0, 0.96, 0.76);
  else col = mix(col, vec3(1.0, 0.85, 0.55), 0.35 * smoothstep(0.05, 0.0, lg) * step(tree, e));
  gl_FragColor = vec4(lin(col), 1.0);
}`;

/** The sky shader; `paint` draws the painted style's sky in place of the pixel style's. */
export function createSkyMaterial(paint = false): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    uniforms: { uTime: { value: 0 }, uPaint: { value: paint ? 1 : 0 } },
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  m.name = 'glow_sky';
  return m;
}
