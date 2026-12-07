// The pencil materials. A loaded glTF material (MeshStandardMaterial with a
// base colour map, maybe a normal map, skinned or not) is cloned and its
// fragment shader's last step is replaced: three.js still does the lighting
// (with a white surface, so we get the light itself), and the drawing is made
// from the albedo, that light and anchored pencil strokes:
//
//   T = local colour layer x cool shadow layer x deep burnish x warm light
//
// where each layer is a pencil's transmittance on paper, its pressure
// modulated by strokes that follow the form (anchored to the bind-pose
// surface, so they ride along with skinning and never swim) and by the
// paper's tooth (screen-fixed: the sheet doesn't move). Highlights go back to
// paper. The material writes T (the paper is multiplied in by the post pass)
// to attachment 0, and to attachment 1 the view normal, linear depth and the
// object's kind for the contour pass.
import * as THREE from 'three';
import { SK_COMMON, SK_LINES } from './glsl.ts';

export type SketchKind = 'subject' | 'yard' | 'far';

/** Kind codes written to the info buffer (0 is blank paper). */
export const KIND_CODE: Record<SketchKind | 'screen' | 'foliage', number> = { subject: 1, yard: 2, far: 3, foliage: 5, screen: 9 };

/** Uniforms every pencil material shares with the renderer (one object per renderer). */
export interface SketchShared {
  tSkPaper: { value: THREE.Texture | null };
  tSkNoise: { value: THREE.Texture | null };
  /** 1 / (paper tile size x device px per texel). */
  uSkPaperScale: { value: number };
  uSkPaperOffset: { value: THREE.Vector2 };
  /** Device px per CSS px of pencil (stroke spacing and width scale). */
  uSkPx: { value: number };
  /** Size of the picture being drawn, device px. */
  uSkRes: { value: THREE.Vector2 };
  /** 0..1: how far in from the page's edge the pencil eases off. */
  uSkEdge: { value: number };
  /** Cool shadow pencil (indigo-violet) as a transmittance. */
  uSkInkShadow: { value: THREE.Color };
  /** The darkest burnish (warm violet-umber). */
  uSkInkDeep: { value: THREE.Color };
  /** Pale warm light (early sun), as a transmittance. */
  uSkInkWarm: { value: THREE.Color };
  /** Screens: brightness of the lit display. */
  uSkScreenGain: { value: number };
}

export function createShared(): SketchShared {
  return {
    tSkPaper: { value: null },
    tSkNoise: { value: null },
    uSkPaperScale: { value: 1 / 512 },
    uSkPaperOffset: { value: new THREE.Vector2(0, 0) },
    uSkPx: { value: 1 },
    uSkRes: { value: new THREE.Vector2(1, 1) },
    uSkEdge: { value: 1 },
    uSkInkShadow: { value: new THREE.Color(0.53, 0.52, 0.72) },
    uSkInkDeep: { value: new THREE.Color(0.36, 0.3, 0.36) },
    uSkInkWarm: { value: new THREE.Color(1.0, 0.9, 0.74) },
    uSkScreenGain: { value: 1.0 },
  };
}

const VERT_PARS = /* glsl */ `
varying vec3 vSkAnchor;
varying vec3 vSkNormal;
`;

// pre-skinning position and normal: the strokes are fixed to the bind-pose surface
const VERT_MAIN = /* glsl */ `
vSkAnchor = position * length(modelMatrix[0].xyz);
vSkNormal = normal;
`;

const FRAG_PARS = /* glsl */ `
layout(location = 1) out highp vec4 gSkInfo;
uniform sampler2D tSkPaper;
uniform sampler2D tSkNoise;
uniform float uSkPaperScale;
uniform vec2 uSkPaperOffset;
uniform float uSkPx;
uniform vec2 uSkRes;
uniform float uSkEdge;
uniform vec3 uSkInkShadow;
uniform vec3 uSkInkDeep;
uniform vec3 uSkInkWarm;
uniform float uSkKind;
uniform vec3 uSkFlow;
uniform vec3 uSkFlowU;
uniform vec3 uSkFlowV;
uniform float uSkSeed;
uniform float uSkFamB;
uniform float uSkFoliage;
uniform vec3 uSkD1;
uniform vec3 uSkD2;
uniform vec3 uSkD1t;
uniform vec3 uSkD2t;
varying vec3 vSkAnchor;
varying vec3 vSkNormal;
${SK_COMMON}
${SK_LINES}
`;

// after the physical material is set up: light a white surface, keep the albedo
const FRAG_WHITE = /* glsl */ `
#include <lights_physical_fragment>
vec3 skAlbedo = diffuseColor.rgb;
material.diffuseContribution = vec3( 1.0 - metalnessFactor );
`;

const FRAG_DRAW = /* glsl */ `
// ---------------------------------------------------------------- the drawing
{
  // how bright full light is here (whatever lights the scene has)
  float skDirMax = 0.0;
  #if NUM_DIR_LIGHTS > 0
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) skDirMax += skLum( directionalLights[ i ].color );
  #endif
  float skIndRef = skLum( ambientLightColor );
  #if NUM_HEMI_LIGHTS > 0
  for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) skIndRef += 0.5 * skLum( hemisphereLights[ i ].skyColor + hemisphereLights[ i ].groundColor );
  #endif
  skDirMax *= RECIPROCAL_PI;
  skIndRef *= RECIPROCAL_PI;
  float dirL = skLum( reflectedLight.directDiffuse );
  float indL = skLum( reflectedLight.indirectDiffuse );
  // the light's value, 1 = a surface square to the sun; the sun-only shade drives line weight
  float light = ( dirL + indL ) / max( skDirMax * 0.94 + skIndRef * 0.8, 1e-4 );
  float shade = skDirMax > 0.0 ? clamp( 1.0 - dirL / ( skDirMax * 0.94 ), 0.0, 1.0 ) : clamp( 1.0 - light, 0.0, 1.0 );
  float spec = skLum( reflectedLight.directSpecular + reflectedLight.indirectSpecular ) / max( skDirMax + skIndRef, 1e-4 );
  // foliage: leaf cards are lit as one mass, not card by card
  light = mix( light, 0.48 + 0.32 * light, uSkFoliage * 0.75 );
  shade = mix( shade, 0.3 + 0.4 * shade, uSkFoliage * 0.75 );

  float dist = length( vViewPosition );
  float kind = uSkKind;
  // detail: 1 for subjects, looser through the yard, least in the far distance
  float detail = kind < 1.5 ? 1.0 : ( kind < 2.5 ? clamp( 0.78 - ( dist - 1.5 ) / 14.0, 0.12, 0.72 ) : 0.12 );
  float fine = smoothstep( 0.76, 1.0, detail );
  float P = mix( 9.5, 3.8, pow( detail, 1.5 ) ) * uSkPx;
  float tLen = kind < 1.5 ? 0.018 : ( kind < 2.5 ? 0.22 : 1.0 );
  float loose = 1.0 - fine;
  skJit = mix( 0.1, 0.26, loose );
  skTilt = mix( 0.1, 0.32, loose );
  skEnds = mix( 0.35, 0.9, loose );
  skKeep = mix( 1.0, mix( 0.86, 0.62, smoothstep( 0.6, 0.15, detail ) ), loose );
  skKeep = mix( skKeep, 0.96, uSkFoliage );
  skClus = loose > 0.5 ? 6.0 : 1.0;
  skRag = mix( 5.3, 0.3, smoothstep( 0.3, 0.6, loose ) );

  // the page's edge: pressure eases off, strokes get crisper and sparser
  float fade = skEdgeFade( gl_FragCoord.xy, uSkRes, uSkEdge, tSkNoise );
  float pres = pow( fade, 0.85 );
  float soft = mix( 0.55, 1.75, fine ) * mix( 0.45, 1.0, fade ) * uSkPx;
  float kGain = mix( 1.3, 1.6, fine );

  // paper tooth, fixed to the sheet
  float tooth = texture2D( tSkPaper, ( gl_FragCoord.xy + uSkPaperOffset ) * uSkPaperScale ).r;
  float grain = ( tooth - 0.5 ) * mix( 0.34, 0.26, fine );

  // ---- anchored stroke frame: two slice families (U, V) around the flow axis F
  vec3 p = vSkAnchor;
  vec3 n = normalize( vSkNormal );
  float nU = dot( n, uSkFlowU );
  float nV = dot( n, uSkFlowV );
  float wU = pow( max( 1.0 - nU * nU, 0.0 ), 4.0 );
  float wV = pow( max( 1.0 - nV * nV, 0.0 ), 4.0 ) * uSkFamB;
  float wS = wU + wV + 1e-4;
  // along-stroke coordinates: along F, except where the surface faces F
  float bF = smoothstep( 0.35, 0.75, abs( dot( n, uSkFlow ) ) );
  float tF = dot( p, uSkFlow );
  float tU = mix( tF, dot( p, uSkFlowV ), bF );
  float tV = mix( tF, dot( p, uSkFlowU ), bF );

  // ---- highlights go back to paper
  float hl = smoothstep( 0.16, 0.7, spec );
  // and the lit side goes toward paper: light is left, not drawn
  float over = smoothstep( 0.6, 1.3, light );

  // ---- layer 1: local colour, strokes along the form
  vec3 A = clamp( skAlbedo, 0.0, 1.0 );
  float aL = skLum( A );
  A = clamp( mix( vec3( aL ), A, kind < 2.5 ? mix( 0.85, 1.1, detail ) : 0.5 ), 0.0, 1.0 );
  A = mix( vec3( 1.0 ), A, kind < 2.5 ? mix( 0.2, 1.0, detail * detail ) : 0.2 );
  A = mix( A, vec3( 1.0 ), clamp( hl * 0.95 + over * 0.42, 0.0, 1.0 ) );
  float kL0 = clamp( ( 1.0 - skMin3( A ) ) * kGain, 0.0, 1.0 );
  vec3 CL = clamp( ( A - 1.0 + kL0 ) / max( kL0, 1e-3 ), 0.0, 1.0 );
  // the background in a lighter hand, in purer colour
  CL = clamp( mix( vec3( skLum( CL ) ), CL, 1.0 + 0.35 * loose ), 0.0, 1.0 );
  CL = mix( CL, vec3( 1.0 ), 0.3 * loose );
  // an artist doesn't fill a background evenly: anchored patches of more and less pencil
  float blot = texture2D( tSkNoise, vec2( dot( p, uSkFlowU ), dot( p, uSkFlowV ) + 0.37 * tF ) * 0.16 + uSkSeed * 0.13 ).r;
  float blotL = mix( smoothstep( 0.3, 0.78, blot ) * 1.5, 1.0, fine );
  blotL = mix( blotL, mix( 0.75, 1.25, blot ), uSkFoliage );
  // a background is never filled solid: thin strokes, however dark the thing is
  // and the distance only suggested
  float kCap = mix( 0.48, 1.0, fine ) * mix( 0.5, 1.0, smoothstep( 0.12, 0.45, detail ) );
  float kL = min( kL0 * pres * blotL * ( 1.0 + 0.2 * loose ), kCap );
  float cU = skHatch( dot( p, uSkFlowU ), tU, P, tLen, uSkSeed + 1.0, kL, soft, grain );
  float cV = skHatch( dot( p, uSkFlowV ), tV, P, tLen, uSkSeed + 2.0, kL, soft, grain );
  vec3 TL = mix( vec3( 1.0 ), CL, ( wU * cU + wV * cV ) / wS );

  // ---- layer 2: the shadow in cool indigo, one diagonal, crossed in the deep shade
  // the lit side keeps its local colour; shading starts where the form turns from the sun
  float Ls = 1.0 - smoothstep( mix( 0.6, 0.8, fine ), 0.1, light ) * 0.86;
  vec3 S = pow( uSkInkShadow, vec3( log( Ls ) / log( skLum( uSkInkShadow ) ) ) );
  S = mix( S, vec3( skLum( S ) ), 0.35 * loose );
  S = mix( S, vec3( 1.0 ), clamp( hl + ( 1.0 - detail ) * 0.5, 0.0, 1.0 ) );
  float kS0 = clamp( ( 1.0 - skMin3( S ) ) * kGain, 0.0, 1.0 );
  vec3 CS = clamp( ( S - 1.0 + kS0 ) / max( kS0, 1e-3 ), 0.0, 1.0 );
  float kS = min( kS0 * pres * mix( mix( 0.4, 1.25, blot ), 1.0, fine ), kCap * 1.05 );
  float crossW = smoothstep( mix( 0.55, 0.38, fine ), mix( 0.9, 0.72, fine ), kS );
  float kS2 = 1.0 - sqrt( max( 1.0 - kS, 0.0 ) );
  float c1 = skHatch( dot( p, uSkD1 ), dot( p, uSkD1t ), P * 1.06, tLen, uSkSeed + 3.0, mix( kS, kS2, crossW ), soft, grain );
  float c2 = skHatch( dot( p, uSkD2 ), dot( p, uSkD2t ), P * 1.12, tLen, uSkSeed + 4.0, kS2, soft, grain );
  vec3 TS = mix( vec3( 1.0 ), CS, mix( c1, 1.0 - ( 1.0 - c1 ) * ( 1.0 - c2 ), crossW ) );

  // ---- the deepest darks, burnished violet-umber; a warm glaze where the sun falls
  float darkness = 1.0 - skLum( A ) * Ls;
  float deep = smoothstep( 0.62, 0.97, darkness ) * fine * pres;
  vec3 TD = mix( vec3( 1.0 ), uSkInkDeep, deep * 0.6 );
  vec3 TW = mix( vec3( 1.0 ), uSkInkWarm, ( 1.0 - shade ) * 0.3 * detail * pres * smoothstep( 0.4, 0.9, light ) * ( 1.0 - hl ) );

  vec3 T = TL * TS * TD * TW;

  // anchored pressure for the contour drawn over this surface
  float press = texture2D( tSkNoise, vec2( dot( p, uSkFlowU + 0.6 * uSkFlow ), dot( p, uSkFlowV - 0.4 * uSkFlow ) ) * ( kind < 1.5 ? 4.0 : 0.6 ) ).g;

  #ifdef OPAQUE
  gl_FragColor = vec4( T, shade );
  #else
  gl_FragColor = vec4( T, diffuseColor.a );
  #endif
  vec3 skN = normalize( nonPerturbedNormal );
  gSkInfo = vec4( skN.xy, vViewPosition.z, ( uSkFoliage > 0.5 ? 5.0 : kind ) + 0.49 * clamp( press, 0.0, 1.0 ) );
}
`;

const SCREEN_VERT_PARS = /* glsl */ `
varying vec3 vSkView;
`;
const SCREEN_VERT_MAIN = /* glsl */ `
vSkView = mvPosition.xyz;
`;
const SCREEN_FRAG_PARS = /* glsl */ `
layout(location = 1) out highp vec4 gSkInfo;
uniform float uSkScreenGain;
varying vec3 vSkView;
`;
// the screen is lit by itself: its texture as is, a faint glass sheen, no pencil
const SCREEN_FRAG_OUT = /* glsl */ `
#include <opaque_fragment>
{
  vec3 skN = normalize( cross( dFdx( vSkView ), dFdy( vSkView ) ) );
  #ifdef USE_MAP
  float sheen = smoothstep( 0.55, 0.0, abs( vMapUv.x * 0.8 + vMapUv.y * 0.55 - 0.82 ) ) * 0.035;
  #else
  float sheen = 0.0;
  #endif
  gl_FragColor.rgb = gl_FragColor.rgb * uSkScreenGain + sheen;
  gl_FragColor.a = 0.0;
  gSkInfo = vec4( skN.xy, -vSkView.z, 9.0 );
}
`;

/** Options a mesh (or one of its ancestors) can carry in userData. */
export interface SketchUserData {
  /** 'subject' | 'yard' | 'far' (prepare's argument wins). */
  sketchKind?: SketchKind;
  /** Object-space axis the strokes run along (feather direction); default: the mesh's longest extent. */
  strokeAxis?: [number, number, number];
  /** The phone's screen: drawn crisp and lit, untouched by pencil. */
  screen?: boolean;
}

/** Marker on every material made here. */
export interface SketchMaterialData {
  sketch: true;
  kind: SketchKind | 'screen';
  source?: THREE.Material;
}

export function isSketchMaterial(m: THREE.Material | null | undefined): boolean {
  return !!m && (m.userData as Partial<SketchMaterialData>).sketch === true;
}

/** The axis the strokes follow: the mesh's longest bounding-box extent (ties go to x, then z). */
export function flowAxisFor(geometry: THREE.BufferGeometry, override?: readonly number[]): THREE.Vector3 {
  if (override && override.length === 3) {
    const v = new THREE.Vector3(override[0], override[1], override[2]);
    if (v.lengthSq() > 1e-12) return v.normalize();
  }
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  if (!b) return new THREE.Vector3(0, 0, 1);
  const sx = b.max.x - b.min.x;
  const sy = b.max.y - b.min.y;
  const sz = b.max.z - b.min.z;
  if (sx >= sy * 1.05 && sx >= sz * 0.98) return new THREE.Vector3(1, 0, 0);
  if (sz >= sy * 1.05) return new THREE.Vector3(0, 0, 1);
  return new THREE.Vector3(0, 1, 0);
}

/** Two unit vectors completing a right-handed frame around `f`. */
export function frameAround(f: THREE.Vector3): { u: THREE.Vector3; v: THREE.Vector3 } {
  const helper = Math.abs(f.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(f, helper).normalize();
  const v = new THREE.Vector3().crossVectors(f, u).normalize();
  return { u, v };
}

/** The stroke families a material hatches with (object space). */
export interface StrokeFrame {
  /** Along the strokes of both local-colour families. */
  f: THREE.Vector3;
  /** Normals of the two local-colour slice families. */
  u: THREE.Vector3;
  v: THREE.Vector3;
  /** How much the second family is used (1: as much as the first). */
  famB: number;
  /** Shadow families (slice normals) and a coordinate along each. */
  d1: THREE.Vector3;
  d2: THREE.Vector3;
  d1t: THREE.Vector3;
  d2t: THREE.Vector3;
}

/**
 * Strokes around a flow axis (subjects: along the body, the feathers, the
 * fingers), or, with no axis, the one hand-held diagonal a sketcher hatches
 * a background with: rising to the right on walls facing the viewer and
 * across the ground, steeper for the shadows.
 */
export function strokeFrame(flow: THREE.Vector3 | null): StrokeFrame {
  if (!flow) {
    const u = new THREE.Vector3(1, -1, 0.75).normalize();
    const v = new THREE.Vector3(-0.75, 0, 1).normalize();
    const f = new THREE.Vector3().crossVectors(u, v).normalize();
    // shadows: the same hand, a steeper diagonal; crossed only in the deepest shade
    const d1 = new THREE.Vector3(1, -1.5, 0.5).normalize();
    const d2 = new THREE.Vector3(-1, -1, 0.6).normalize();
    return { f, u, v, famB: 0.12, d1, d2, d1t: along(d1), d2t: along(d2) };
  }
  const f = flow.clone().normalize();
  const { u, v } = frameAround(f);
  const d1 = f.clone().multiplyScalar(0.8).add(u).addScaledVector(v, 0.7).normalize();
  const d2 = f.clone().multiplyScalar(-0.55).add(u).addScaledVector(v, -0.9).normalize();
  return { f, u, v, famB: 1, d1, d2, d1t: new THREE.Vector3().crossVectors(d1, v).normalize(), d2t: new THREE.Vector3().crossVectors(d2, u).normalize() };
}

// a direction across d (for the coordinate along its strokes), never parallel to it
function along(d: THREE.Vector3): THREE.Vector3 {
  const helper = Math.abs(d.y) < 0.8 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  return new THREE.Vector3().crossVectors(d, helper).normalize();
}

let seedCounter = 0;

/**
 * A pencil material made from any mesh material (glTF's MeshStandardMaterial,
 * or anything with a color/map). `flow`: the axis its strokes follow, or null
 * for the background diagonal. `foliage`: leaf cards (shaded as one mass,
 * outlined lightly).
 */
export function makePencilMaterial(src: THREE.Material, kind: SketchKind, shared: SketchShared, flow: THREE.Vector3 | null, foliage = false): THREE.MeshStandardMaterial {
  let m: THREE.MeshStandardMaterial;
  if ((src as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    m = (src as THREE.MeshStandardMaterial).clone();
  } else {
    const s = src as THREE.MeshBasicMaterial & { map?: THREE.Texture | null; color?: THREE.Color };
    m = new THREE.MeshStandardMaterial({ color: s.color ?? new THREE.Color(0.8, 0.8, 0.8), map: s.map ?? null, roughness: 0.75, metalness: 0 });
    m.transparent = src.transparent;
    m.opacity = src.opacity;
    m.alphaTest = src.alphaTest;
    m.side = src.side;
    m.vertexColors = src.vertexColors;
  }
  m.envMap = null;
  m.name = `${src.name || 'material'}.sketch`;
  const fr = strokeFrame(flow);
  const own = {
    uSkKind: { value: KIND_CODE[kind] },
    uSkFlow: { value: fr.f },
    uSkFlowU: { value: fr.u },
    uSkFlowV: { value: fr.v },
    uSkFamB: { value: fr.famB },
    uSkFoliage: { value: foliage ? 1 : 0 },
    uSkD1: { value: fr.d1 },
    uSkD2: { value: fr.d2 },
    uSkD1t: { value: fr.d1t },
    uSkD2t: { value: fr.d2t },
    uSkSeed: { value: (seedCounter++ % 17) * 3.1 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, own);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_MAIN}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <lights_physical_fragment>', FRAG_WHITE)
      .replace('#include <opaque_fragment>', FRAG_DRAW);
  };
  m.customProgramCacheKey = () => 'sketch-pencil-1';
  const data: SketchMaterialData = { sketch: true, kind, source: src };
  m.userData = { ...m.userData, ...data };
  m.needsUpdate = true;
  return m;
}

/** The screen: its own texture, lit by itself, crisp, never pencilled. */
export function makeScreenMaterial(src: THREE.Material, shared: SketchShared): THREE.MeshBasicMaterial {
  const s = src as THREE.MeshBasicMaterial & { map?: THREE.Texture | null; emissiveMap?: THREE.Texture | null; color?: THREE.Color };
  const map = s.map ?? s.emissiveMap ?? null;
  const m = new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : (s.color ?? new THREE.Color(0.05, 0.05, 0.06)) });
  m.name = `${src.name || 'screen'}.sketch-screen`;
  m.toneMapped = false;
  m.side = src.side;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSkScreenGain = shared.uSkScreenGain;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${SCREEN_VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${SCREEN_VERT_MAIN}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SCREEN_FRAG_PARS}`)
      .replace('#include <opaque_fragment>', SCREEN_FRAG_OUT);
  };
  m.customProgramCacheKey = () => 'sketch-screen-1';
  const data: SketchMaterialData = { sketch: true, kind: 'screen', source: src };
  m.userData = { ...m.userData, ...data };
  return m;
}
