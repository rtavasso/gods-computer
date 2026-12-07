// The one full-screen pass that turns the pencil buffers into the page:
//
// - the paper: warm off-white, a slow mottle, its tooth faintly in relief;
// - the drawing multiplied onto it (attachment 0 holds the pencil's
//   transmittance, so the paper's own grain shows through everywhere);
// - graphite contours from depth and normal breaks in attachment 1, crisp on
//   the subjects and lighter and thinner with distance, widened on the shadow
//   side (each pixel looks for a break as far as its own shade allows, so the
//   line spreads into the dark side of the form), their pressure anchored to
//   the surface they sit on;
// - a faint horizon line, the first construction line of the page, broken
//   and anchored to the world's compass;
// - toward the page's edges the lines thin out with the pencil (the
//   materials ease their pressure off there, so the drawing is left
//   unfinished in loose strokes);
// - the phone's screen (kind 9) passed through exactly, untouched;
// - the character's mood (uColour): low mood drains the coloured pencil out
//   of the drawing toward plain graphite (the screen keeps its colour);
// - a sponsor's mandated filter (uFilter 1..3) laid over the finished page.
import * as THREE from 'three';
import { SK_COMMON } from './glsl.ts';

export const POST_VERT = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export const POST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tInfo;
uniform sampler2D tPaper;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform float uPx;
uniform float uPaperScale;
uniform vec2 uPaperOffset;
uniform vec3 uPaper;
uniform vec3 uInkLine;
uniform float uLine;
uniform float uVignette;
uniform float uHorizon;
uniform vec2 uTanHalf;
uniform mat3 uCamRot;
uniform float uColour;
uniform float uFilter;
${SK_COMMON}

// sRGB-ish encode/decode for the filters (tuned by eye in display space)
vec3 skEnc(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
vec3 skDec(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }

// A sponsor's filter, laid over the finished page (display space in, out).
vec3 skFilter(vec3 c, vec2 uv, float f) {
  float l = skLum(c);
  vec2 q = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float r = length(q);
  if (f < 1.5) {
    // 1 'Golden Hour Pro': the whole page steeped in syrup, a glow pouring in from the top left
    c = pow(c, vec3(0.88, 1.0, 1.3));
    c = c * vec3(1.1, 0.97, 0.74) + vec3(0.07, 0.035, 0.0);
    vec2 lk = (uv - vec2(-0.05, 1.05)) * vec2(uRes.x / uRes.y, 1.0);
    float leak = exp(-dot(lk, lk) * 2.2);
    c = 1.0 - (1.0 - c) * (1.0 - vec3(0.62, 0.34, 0.06) * leak);
    c = mix(c, c * vec3(0.9, 0.66, 0.42), smoothstep(0.45, 1.05, r) * 0.55);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.25);
  } else if (f < 2.5) {
    // 2 'Vivid+': every colour turned up past the point of taste, contrast
    // punched, the paper blown out to phone-screen white
    c = mix(vec3(l), c, mix(2.6, 1.1, smoothstep(0.72, 0.93, l)));
    c = (c - 0.5) * 1.25 + 0.5;
    c = c / 0.9;
    c *= vec3(1.0, 0.98, 1.04);
    c = mix(c, c * vec3(0.7, 0.68, 0.84), smoothstep(0.55, 1.05, r) * 0.45);
  } else {
    // 3 'Throwback': faded teal and cream, milky blacks, a dark rounded frame
    c = mix(vec3(l), c, 0.55);
    c = c * vec3(0.84, 0.94, 0.9) + vec3(0.11, 0.08, 0.05);
    c = mix(c, c * vec3(0.72, 0.9, 0.9), (1.0 - l) * 0.35);
    float grain = skHash2(floor(gl_FragCoord.xy / max(uPx, 1.0))) - 0.5;
    c += grain * 0.035;
    vec2 qq = abs(uv - 0.5) * 2.0;
    float corner = pow(pow(qq.x, 5.0) + pow(qq.y, 5.0), 0.2);
    c *= 1.0 - smoothstep(0.78, 1.02, corner) * 0.55;
  }
  return clamp(c, 0.0, 1.0);
}

vec4 info(vec2 p) { return texture2D(tInfo, p / uRes); }
vec3 nrm(vec4 i) { return vec3(i.xy, sqrt(max(1.0 - dot(i.xy, i.xy), 0.0))); }

// how strongly the surface breaks at p, from a pair of samples straddling it
// (0..1). A depth step (signed second difference) counts on its near side only,
// so a silhouette's line lies on the thing it outlines; a fold (normals
// turning, inside one solid form) counts on both sides. near: the nearer
// drawn sample of the strongest break so far.
float breakPair(vec4 c, float d0, vec3 n0, vec2 p, vec2 o, float dk, inout vec4 near, inout float best) {
  vec4 a = info(p + o);
  vec4 b = info(p - o);
  float lap = (a.z + b.z - 2.0 * d0) / max(d0, 1e-3);
  float e = smoothstep(0.018 * dk, 0.055 * dk, lap);
  float nd = max(1.0 - dot(n0, nrm(a)), 1.0 - dot(n0, nrm(b)));
  // creases only inside solid forms (not between leaves, not at the paper)
  float solid = step(0.5, c.w) * step(0.5, min(a.w, b.w)) * step(c.w, 4.5) * step(max(a.w, b.w), 4.5);
  e = max(e, smoothstep(0.22, 0.5, nd) * solid);
  if (e > best) {
    best = e;
    float aw = a.w > 0.5 ? a.z : 1e9;
    float bw = b.w > 0.5 ? b.z : 1e9;
    near = aw < bw ? a : b;
  }
  return e;
}

// the far side of a silhouette, one pixel out: a half-strength line that
// smooths the outline's stair-steps
float farSide(float d0, vec2 p, vec2 o, float dk, inout vec4 near) {
  vec4 a = info(p + o);
  vec4 b = info(p - o);
  float da = a.w > 0.5 ? a.z : 1000.0;
  float db = b.w > 0.5 ? b.z : 1000.0;
  float lap = (2.0 * d0 - da - db) / max(min(da, db), 1e-3);
  float e = smoothstep(0.03 * dk, 0.09 * dk, lap);
  if (e > 0.0 && near.w < 0.5) near = da < db ? a : b;
  return e;
}

// line weight (px) and darkness for a surface of this kind, shade and distance
vec2 lineFor(float kind, float shade, float far) {
  if (kind < 1.5) return vec2(mix(0.75, 2.4, smoothstep(0.1, 0.85, shade)), 0.92);   // subject: crisp, thick in the shade
  if (kind < 2.5) return vec2(mix(0.7, 1.7, smoothstep(0.15, 0.85, shade)) * mix(1.0, 0.7, far), mix(0.66, 0.3, far)); // yard
  if (kind < 3.5) return vec2(0.6, 0.34);                                              // far: construction lines
  return vec2(0.65 * mix(1.0, 0.75, far), mix(0.4, 0.16, far));                         // foliage: a loose suggestion
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 uv = fc / uRes;
  vec4 c = texture2D(tInfo, uv);
  float kind = floor(c.w + 0.001);
  vec4 col = texture2D(tColor, uv);
  if (kind > 8.5) {
    gl_FragColor = vec4(col.rgb, 1.0);
    #include <colorspace_fragment>
    return;
  }
  bool drawn = kind > 0.5;

  // ---- paper
  float tooth = texture2D(tPaper, (fc + uPaperOffset) * uPaperScale).r;
  vec4 mot = texture2D(tNoise, (fc + uPaperOffset * 0.37) / (720.0 * uPx));
  vec3 paper = uPaper * (1.0 + 0.03 * (mot.r - 0.5) + 0.018 * (mot.b - 0.5));
  paper *= 1.0 - 0.045 * (1.0 - tooth);
  vec3 T = drawn ? col.rgb : vec3(1.0);
  float shade = drawn ? col.a : 0.0;

  // ---- contours
  float d0 = drawn ? c.z : 1000.0;
  vec3 n0 = drawn ? nrm(c) : vec3(0.0, 0.0, 1.0);
  float press = drawn ? fract(c.w) * 2.04 : 0.8;
  float far = smoothstep(2.5, 22.0, d0);
  // on the paper beside a silhouette, the line belongs to the surface it outlines:
  // look at the subject's width first, then settle on the nearer surface's own
  vec2 lw = drawn ? lineFor(kind, shade, far) : vec2(0.62, 0.85);
  float dk = kind > 4.5 ? 3.0 : 1.0;
  float r = lw.x * uLine * uPx;
  vec4 near = vec4(0.0);
  float best = 0.0;
  float e = breakPair(c, d0, n0, fc, vec2(r, 0.0), dk, near, best);
  e = max(e, breakPair(c, d0, n0, fc, vec2(0.0, r), dk, near, best));
  e = max(e, breakPair(c, d0, n0, fc, vec2(r, r) * 0.7071, dk, near, best));
  e = max(e, breakPair(c, d0, n0, fc, vec2(r, -r) * 0.7071, dk, near, best));
  // anti-aliasing: the outer side of a silhouette, one pixel out, at half strength
  vec4 nearF = vec4(0.0);
  float ef = farSide(d0, fc, vec2(uPx, 0.0), dk, nearF);
  ef = max(ef, farSide(d0, fc, vec2(0.0, uPx), dk, nearF));
  ef *= 0.5;
  bool useFar = ef > e;
  if (useFar) near = nearF;
  e = max(e, ef);
  float lineA = lw.y;
  if (near.w > 0.5 && (!drawn || useFar)) {
    float nk = floor(near.w + 0.001);
    lineA = nk < 1.5 ? 0.85 : lineFor(nk, 0.0, smoothstep(2.5, 22.0, near.z)).y;
    press = fract(near.w) * 2.04;
  }
  // graphite on the tooth, pressure anchored to the surface
  float fade = skEdgeFade(fc, uRes, uVignette, tNoise);
  float lineMask = e * fade * fade * lineA * mix(0.62, 1.0, tooth) * mix(0.72, 1.08, clamp(press, 0.0, 1.0));
  T *= mix(vec3(1.0), uInkLine, clamp(lineMask, 0.0, 1.0));

  // ---- horizon: a faint, broken construction line across the distance
  {
    vec2 ndc = uv * 2.0 - 1.0;
    vec3 ray = uCamRot * normalize(vec3(ndc * uTanHalf, -1.0));
    float el = ray.y / max(length(ray.xz), 1e-3);
    float px = 2.0 * uTanHalf.y / uRes.y * (1.0 + el * el);
    float hline = 1.0 - smoothstep(0.35 * uPx, 1.1 * uPx, abs(el) / px);
    float az = atan(ray.x, -ray.z);
    float dash = smoothstep(0.3, 0.45, skHash(floor(az * 38.0)) * 0.6 + 0.4 * texture2D(tNoise, vec2(az * 3.0, 0.5)).g);
    float where = (!drawn || d0 > 9.0) ? 1.0 : 0.0;
    T *= mix(vec3(1.0), uInkLine, hline * dash * uHorizon * where * fade);
  }

  // ---- mood: low spirits drain the colour toward plain graphite
  float tl = skLum(T);
  vec3 graphite = vec3(tl) * vec3(0.985, 0.99, 1.0);
  T = mix(graphite, T, mix(0.1, 1.0, smoothstep(0.0, 1.0, uColour)));
  paper = mix(vec3(skLum(paper)) * vec3(1.0, 0.985, 0.96), paper, mix(0.55, 1.0, uColour));

  vec3 outC = paper * T;
  if (uFilter > 0.5) outC = skDec(skFilter(skEnc(outC), uv, uFilter));
  gl_FragColor = vec4(outC, 1.0);
  #include <colorspace_fragment>
}`;

export interface PostUniforms {
  tColor: { value: THREE.Texture | null };
  tInfo: { value: THREE.Texture | null };
  tPaper: { value: THREE.Texture | null };
  tNoise: { value: THREE.Texture | null };
  uRes: { value: THREE.Vector2 };
  uPx: { value: number };
  uPaperScale: { value: number };
  uPaperOffset: { value: THREE.Vector2 };
  uPaper: { value: THREE.Color };
  uInkLine: { value: THREE.Color };
  uLine: { value: number };
  uVignette: { value: number };
  uHorizon: { value: number };
  uTanHalf: { value: THREE.Vector2 };
  uCamRot: { value: THREE.Matrix3 };
  /** 0..1: the character's mood, as colour (1 = full coloured pencil). */
  uColour: { value: number };
  /** 0: none; 1..3: a sponsor's filter. */
  uFilter: { value: number };
}

/** The paper colour (sRGB #f3ecdf: warm off-white). */
export const PAPER_SRGB = 0xf3ecdf;

export function createPostMaterial(): THREE.ShaderMaterial & { uniforms: PostUniforms } {
  const uniforms: PostUniforms = {
    tColor: { value: null },
    tInfo: { value: null },
    tPaper: { value: null },
    tNoise: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uPx: { value: 1 },
    uPaperScale: { value: 1 / 512 },
    uPaperOffset: { value: new THREE.Vector2(0, 0) },
    uPaper: { value: new THREE.Color(PAPER_SRGB) },
    // graphite as a transmittance: a cool dark grey
    uInkLine: { value: new THREE.Color(0.15, 0.15, 0.18) },
    uLine: { value: 1 },
    uVignette: { value: 1 },
    uHorizon: { value: 0.16 },
    uTanHalf: { value: new THREE.Vector2(1, 1) },
    uCamRot: { value: new THREE.Matrix3() },
    uColour: { value: 1 },
    uFilter: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    vertexShader: POST_VERT,
    fragmentShader: POST_FRAG,
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    depthTest: false,
    depthWrite: false,
  });
  m.name = 'sketch-post';
  return m as THREE.ShaderMaterial & { uniforms: PostUniforms };
}
