// GLSL shared by the pencil materials and the post pass.

/** Hashes, luminance and the page-edge fade. */
export const SK_COMMON = /* glsl */ `
float skHash(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float skHash2(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float skLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float skMin3(vec3 c) { return min(c.r, min(c.g, c.b)); }
// The page's edge: 1 inside the drawing, falling to 0 at the screen's edge
// along a wandering line (fixed to the sheet), so the pencil eases off there.
float skEdgeFade(vec2 fc, vec2 res, float amount, sampler2D noiseTex) {
  if (amount <= 0.0) return 1.0;
  float sh = min(res.x, res.y);
  vec2 dEdge = min(fc, res - fc) / sh;
  const float K = 16.0;
  float de = -log(exp(-dEdge.x * K) + exp(-dEdge.y * K)) / K;
  vec4 nz = texture2D(noiseTex, fc / (sh * 1.3) + vec2(0.31, 0.17));
  de += (nz.r - 0.5) * 0.09 + (nz.b - 0.5) * 0.035;
  return smoothstep(0.004, 0.2 * amount, de);
}
`;

/**
 * Hatching by coverage, the way a tonal art map works: a family of parallel
 * strokes across the iso-lines of an anchored scalar s (slices through the
 * object, so they wrap the form and stay put on the surface as it moves).
 * Each line is a run of separate strokes (segments along t, staggered from
 * line to line), each with its own small offset and tilt and a pressure that
 * lands, holds and lifts at the end. A stroke is a ridge (1 on its spine, 0
 * midway to the next); a pencil pressure k lays pigment where the ridge,
 * roughened by the paper's tooth, rises above 1 - k: light tones are thin
 * separate strokes, darker ones thicken until they merge. Spacing is held
 * near P device pixels by blending two octaves of slice spacing (powers of
 * two: the sparser octave's strokes are a subset of the denser one's, with
 * the same jitter, so nothing slides; strokes fade in between their
 * neighbours as the surface comes closer).
 */
export const SK_LINES = /* glsl */ `
// set per fragment before hatching: how loose the hand is
float skJit = 0.12;   // stroke offset across the line, in spacings
float skTilt = 0.12;  // stroke tilt, spacings over its length
float skEnds = 0.4;   // 0: pressure even to the end; 1: strokes lift right off
float skKeep = 1.0;   // fraction of stroke clusters drawn at all
float skClus = 1.0;   // lines per cluster
float skRag = 5.3;    // how far a cluster's strokes start apart (in stroke lengths)
float skPress(float t, float key) {
  float i = floor(t);
  float f = fract(t);
  float a = skHash(i * 1.913 + key);
  float b = skHash((i + 1.0) * 1.913 + key);
  return mix(a, b, f * f * (3.0 - 2.0 * f));
}
// fwidth of dot(p, d) for a constant d, from p's screen derivatives
float skFw(vec3 dx, vec3 dy, vec3 d) { return abs(dot(dx, d)) + abs(dot(dy, d)); }
float skHatchOct(float s, float per, float tt, float tvis, float seed, float th, float soft, float grain) {
  float u = s / per;
  float id = floor(u + 0.5);
  float key = id * per;
  float h = skHash(key * 7.31 + seed);
  // strokes come in clusters of skClus lines laid down together: they start and
  // stop at about the same place and share a tilt (1: every line on its own)
  float clKey = floor(id / skClus + 0.5) * per * skClus;
  float hc = skHash(clKey * 5.77 + seed * 1.3);
  float q = tt + hc * 5.3 + (h - 0.5) * skRag;
  float sg = floor(q);
  float a = q - sg;
  float hs = skHash2(vec2(clKey * 3.17 + seed, sg * 1.37 + 5.0));
  float hl = skHash2(vec2(key * 2.71 + seed, sg * 1.37 + 9.0));
  float off = ((hl - 0.5) * skJit + (a - 0.5) * (hs - 0.5) * skTilt * 2.0) * tvis;
  float ridge = 1.0 - abs(u - id - off) * 2.0;
  float pr = skPress(q * 2.3, key * 13.7 + seed);
  float env = smoothstep(0.0, 0.12, a) * (1.0 - smoothstep(0.55, 1.0, a) * 0.9);
  float lift = mix(1.0, env, skEnds * tvis) * mix(1.0, mix(0.72, 1.0, pr), tvis);
  float keep = step(fract(hs * 31.3), mix(1.0, skKeep, tvis)) * step(fract(h * 17.9), 0.5 + 0.5 * skKeep);
  float H = ridge * mix(1.0, lift, 0.45) + grain;
  return smoothstep(th - soft, th + soft, H) * mix(0.55, 1.0, lift) * keep;
}
// s: slice coordinate; t: coordinate along the strokes (both anchored, metres);
// ds, dt: their screen rate (fwidth, metres per device px), worked out by the
// caller outside any branch (skFw), so a branch may skip a hatch it doesn't
// need without breaking the derivatives; P: stroke spacing in device px;
// tLen: metres per stroke; k: coverage 0..1; softPx: edge softness in device
// px; grain: tooth offset (about -0.2..0.2).
float skHatch(float s, float t, float ds, float dt, float P, float tLen, float seed, float k, float softPx, float grain) {
  ds = max(ds, 1e-7);
  float tt = t / tLen;
  // strokes shorter than a dozen pixels would read as noise: run them together
  float tvis = clamp(1.6 - dt / tLen * 11.0, 0.0, 1.0);
  float lod = log2(P * ds);
  float o = floor(lod);
  float f = lod - o;
  float per = exp2(o);
  float pxA = max(per / ds, 1.0);
  float th = 1.0 - k * 1.1;
  float a = skHatchOct(s, per, tt, tvis, seed, th, min(softPx * 2.0 / pxA, 1.2), grain);
  float b = skHatchOct(s, per * 2.0, tt, tvis, seed, th, min(softPx / pxA, 1.2), grain);
  return mix(a, b, f);
}
`;
