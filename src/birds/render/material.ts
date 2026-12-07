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
uniform float uSkSkin;
uniform float uSkWater;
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
  vec3 skSunC = vec3( 1.0 );
  #if NUM_DIR_LIGHTS > 0
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) skDirMax += skLum( directionalLights[ i ].color );
  skSunC = directionalLights[ 0 ].color;
  #endif
  float skIndRef = skLum( ambientLightColor );
  vec3 skSkyC = vec3( 0.74, 0.8, 0.95 );
  #if NUM_HEMI_LIGHTS > 0
  for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) skIndRef += 0.5 * skLum( hemisphereLights[ i ].skyColor + hemisphereLights[ i ].groundColor );
  skSkyC = hemisphereLights[ 0 ].skyColor;
  #endif
  skDirMax *= RECIPROCAL_PI;
  skIndRef *= RECIPROCAL_PI;
  float dirL = skLum( reflectedLight.directDiffuse );
  float indL = skLum( reflectedLight.indirectDiffuse );
  // the light's value, 1 = a surface square to the sun; the sun-only shade drives line weight
  float light = ( dirL + indL ) / max( skDirMax * 0.94 + skIndRef * 0.8, 1e-4 );
  float shade = skDirMax > 0.0 ? clamp( 1.0 - dirL / ( skDirMax * 0.94 ), 0.0, 1.0 ) : clamp( 1.0 - light, 0.0, 1.0 );
  float spec = skLum( reflectedLight.directSpecular + reflectedLight.indirectSpecular ) / max( skDirMax + skIndRef, 1e-4 );
  // how much of the sun the shadow map lets through (1 where nothing is in the way)
  float skNL = 1.0;
  #if NUM_DIR_LIGHTS > 0
  skNL = max( dot( normal, directionalLights[ 0 ].direction ), 0.0 );
  #endif
  float skMet = max( 1.0 - metalnessFactor, 1e-3 );
  float skSh = clamp( dirL / max( skDirMax * skNL * skMet, 1e-6 ), 0.0, 1.0 );
  skSh = mix( 1.0, skSh, smoothstep( 0.01, 0.06, skNL ) );
  // foliage: leaf cards are lit as one mass, not card by card
  light = mix( light, 0.48 + 0.32 * light, uSkFoliage * 0.75 );
  shade = mix( shade, 0.3 + 0.4 * shade, uSkFoliage * 0.75 );

  float dist = length( vViewPosition );
  float kind = uSkKind;
  float subj = kind < 1.5 ? 1.0 : 0.0;
  // the form turning away from you: an artist shades it (the core of a
  // finger, the round of a breast) even in flat light, so a subject never
  // reads as a cut-out; strongest on skin
  {
    float ndv = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
    float turn = smoothstep( 0.62, 0.06, ndv ) * subj * mix( 0.26, 0.5, uSkSkin );
    light *= 1.0 - turn;
    shade = max( shade, turn * 1.2 );
  }
  // detail: 1 for subjects, looser through the yard, least in the far distance
  float detail = kind < 1.5 ? 1.0 : ( kind < 2.5 ? clamp( 0.8 - ( dist - 1.5 ) / 12.0, 0.1, 0.72 ) : 0.1 );
  // water is drawn darker and further out than the rest of the background: a
  // sketcher tones a pond with level strokes, or it reads as a field of snow
  float detW = mix( detail, max( detail, clamp( 0.85 - dist / 40.0, 0.3, 0.8 ) ), uSkWater );
  float fine = smoothstep( 0.76, 1.0, detail );
  float loose = 1.0 - fine;
  // the background as an artist keys it: a plane the sun reaches at all reads
  // lit, and the cast shadow is the statement, long at dawn and dusk (subjects
  // keep the true fall-off for their modelling)
  float dirW = skDirMax * skSh * sqrt( skNL ) * skMet;
  float keyB = loose * ( 1.0 - uSkFoliage );
  light = mix( light, ( dirW + indL ) / max( skDirMax * 0.94 + skIndRef * 0.8, 1e-4 ), keyB );
  shade = mix( shade, skDirMax > 0.0 ? clamp( 1.0 - dirW / ( skDirMax * 0.94 ), 0.0, 1.0 ) : shade, keyB );
  // stroke spacing, device px: fine and close on a subject, open in the yard
  float P = mix( 6.6, 3.4, pow( detail, 1.5 ) ) * uSkPx * mix( 1.0, 1.3, uSkSkin );
  float tLen = kind < 1.5 ? 0.014 : ( kind < 2.5 ? 0.42 : 1.4 );
  skJit = mix( 0.15, 0.2, loose );
  skTilt = mix( 0.16, 0.22, loose );
  skEnds = mix( 0.35, 0.55, loose );
  skKeep = mix( 1.0, 0.9, loose );
  skKeep = mix( skKeep, 0.96, uSkFoliage );
  skClus = 1.0;
  skRag = mix( 5.3, 1.2, loose );

  // the page's edge: pressure eases off, strokes get crisper and sparser
  float fade = skEdgeFade( gl_FragCoord.xy, uSkRes, uSkEdge, tSkNoise );
  float pres = pow( fade, 0.85 );
  float soft = mix( 0.6, 1.6, fine ) * mix( 0.45, 1.0, fade ) * uSkPx;
  float kGain = mix( 1.25, 1.55, fine );

  // paper tooth, fixed to the sheet
  float tooth = texture2D( tSkPaper, ( gl_FragCoord.xy + uSkPaperOffset ) * uSkPaperScale ).r;
  float grain = ( tooth - 0.5 ) * mix( 0.2, 0.26, fine );

  // ---- anchored stroke families
  vec3 p = vSkAnchor;
  // p's screen derivatives, taken here, where every pixel runs: the hatches
  // below are skipped wherever they would lay nothing
  vec3 dpx = dFdx( p );
  vec3 dpy = dFdy( p );
  float dF = skFw( dpx, dpy, uSkFlow );
  vec3 n = normalize( vSkNormal );
  float s1, t1, s2, t2, w1, w2, ds1, dt1, ds2, dt2;
  float tF = dot( p, uSkFlow );
  if ( uSkFamB > 0.5 ) {
    // around the flow axis F (a subject's form): two slice families, the one
    // whose strokes lie best along the surface wins (sharply, so they rarely cross)
    float nU = dot( n, uSkFlowU );
    float nV = dot( n, uSkFlowV );
    w1 = pow( max( 1.0 - nU * nU, 0.0 ), 10.0 );
    w2 = pow( max( 1.0 - nV * nV, 0.0 ), 10.0 );
    // along-stroke coordinates: along F, except where the surface faces F
    float bF = smoothstep( 0.35, 0.75, abs( dot( n, uSkFlow ) ) );
    s1 = dot( p, uSkFlowU );
    t1 = mix( tF, dot( p, uSkFlowV ), bF );
    s2 = dot( p, uSkFlowV );
    t2 = mix( tF, dot( p, uSkFlowU ), bF );
    ds1 = skFw( dpx, dpy, uSkFlowU );
    ds2 = skFw( dpx, dpy, uSkFlowV );
    dt1 = mix( dF, ds2, bF );
    dt2 = mix( dF, ds1, bF );
  } else {
    // the background, in one hand: a diagonal on walls and trunks, strokes
    // parallel to the horizon across the ground and anything facing up
    float up = smoothstep( 0.6, 0.9, abs( n.y ) );
    w1 = 1.0 - up;
    w2 = up;
    s1 = dot( p, uSkFlowU );
    t1 = tF;
    s2 = p.z + 0.08 * p.x;
    t2 = p.x;
    ds1 = skFw( dpx, dpy, uSkFlowU );
    dt1 = dF;
    ds2 = skFw( dpx, dpy, vec3( 0.08, 0.0, 1.0 ) );
    dt2 = skFw( dpx, dpy, vec3( 1.0, 0.0, 0.0 ) );
  }
  float wS = w1 + w2 + 1e-4;
  w1 /= wS;
  w2 /= wS;

  // ---- highlights go back to paper
  float hl = smoothstep( 0.16, 0.7, spec );
  // and the lit side goes toward paper: light is left, not drawn
  float over = smoothstep( 0.6, 1.3, light );

  // large, soft variation in how much pencil a background mass gets (never patches)
  float blot = texture2D( tSkNoise, vec2( dot( p, uSkFlowU ), dot( p, uSkFlowV ) + 0.37 * tF ) * 0.11 + uSkSeed * 0.13 ).r;
  float vary = mix( mix( 0.72, 1.18, smoothstep( 0.2, 0.8, blot ) ), 1.0, fine );

  // ---- layer 1: local colour, strokes along the form
  vec3 A = clamp( skAlbedo, 0.0, 1.0 );
  float aL = skLum( A );
  A = clamp( mix( vec3( aL ), A, kind < 2.5 ? mix( 0.82, 1.1, detail ) : 0.45 ), 0.0, 1.0 );
  // the background in a lighter hand: the distance is only suggested
  A = mix( vec3( 1.0 ), A, kind < 2.5 ? mix( 0.16, 1.0, detW * detW ) : 0.14 );
  A = mix( A, vec3( 1.0 ), clamp( hl * 0.95 + over * mix( 0.5, 0.4, fine ), 0.0, 1.0 ) * ( 1.0 - 0.65 * uSkWater ) );
  // skin in coloured pencil: a light, warm hand, the paper's tooth showing
  // through the lit side; the form is built in the shade, not filled in
  A = mix( A, 1.0 - ( 1.0 - A * vec3( 1.0, 1.05, 0.9 ) ) * mix( 0.8, 0.6, over ), uSkSkin );
  float kL0 = clamp( ( 1.0 - skMin3( A ) ) * kGain, 0.0, 1.0 );
  vec3 CL = clamp( ( A - 1.0 + kL0 ) / max( kL0, 1e-3 ), 0.0, 1.0 );
  CL = clamp( mix( vec3( skLum( CL ) ), CL, 1.0 + 0.3 * loose ), 0.0, 1.0 );
  CL = mix( CL, vec3( 1.0 ), 0.25 * loose );
  // a background pencil keeps the thing's hue at the stroke's value: mixing a
  // dark green toward the paper would leave only grey, and the yard is drawn
  // in coloured pencil too, just lighter and sparser
  vec3 A0 = clamp( skAlbedo, 0.0, 1.0 );
  float A0max = max( max( A0.r, A0.g ), max( A0.b, 1e-4 ) );
  vec3 Ah = A0 / A0max;
  Ah = mix( vec3( skLum( Ah ) ), Ah, ( kind < 2.5 ? 0.88 : 0.55 ) * smoothstep( 0.004, 0.04, A0max ) );
  vec3 CLh = clamp( Ah * ( skLum( CL ) / max( skLum( Ah ), 1e-3 ) ), 0.0, 1.0 );
  CL = mix( CLh, CL, fine );
  // a background is never filled solid: thin strokes, however dark the thing
  // is; a light or middling thing is left as paper and its outline, and only
  // the darker masses are toned at all (lighter and sparser with distance)
  float reach = smoothstep( 0.1, 0.72, detW );
  float kCap = mix( mix( 0.05, 0.34, reach ), 1.0, fine );
  float kLb = mix( smoothstep( 0.28, 0.95, kL0 ), kL0, fine );
  kLb = mix( kLb, kL0 * 0.8, uSkFoliage * reach );
  // the ground is mostly left as paper: a few strokes, the shadows do the rest
  kLb *= mix( 1.0, 0.4, ( 1.0 - fine ) * ( uSkFamB > 0.5 ? 0.0 : w2 ) * ( 1.0 - uSkFoliage ) * ( 1.0 - uSkWater ) );
  float kL = min( kLb * pres * vary, kCap );
  float cA, cB;
  if ( uSkFamB > 0.5 ) {
    // a subject: each family laid twice, a few degrees apart and at another
    // spacing, as layered coloured pencil is, so no two strokes line up into
    // a printed-looking screen
    float kL2 = 1.0 - sqrt( max( 1.0 - kL, 0.0 ) );
    vec3 U2 = normalize( uSkFlowU + 0.27 * uSkFlow );
    vec3 V2 = normalize( uSkFlowV - 0.27 * uSkFlow );
    // (each family only where it shows: a fragment rarely needs both)
    cA = 0.0;
    cB = 0.0;
    float dU2 = skFw( dpx, dpy, U2 );
    float dV2 = skFw( dpx, dpy, V2 );
    if ( w1 > 0.002 && kL > 0.002 ) {
      float a1 = skHatch( s1, t1, ds1, dt1, P, tLen, uSkSeed + 1.0, kL2, soft, grain );
      float a2 = skHatch( dot( p, U2 ), t1 + 0.31, dU2, dt1, P * 1.17, tLen * 0.8, uSkSeed + 5.0, kL2, soft, grain );
      cA = 1.0 - ( 1.0 - a1 ) * ( 1.0 - a2 );
    }
    if ( w2 > 0.002 && kL > 0.002 ) {
      float b1 = skHatch( s2, t2, ds2, dt2, P, tLen, uSkSeed + 2.0, kL2, soft, grain );
      float b2 = skHatch( dot( p, V2 ), t2 + 0.31, dV2, dt2, P * 1.17, tLen * 0.8, uSkSeed + 6.0, kL2, soft, grain );
      cB = 1.0 - ( 1.0 - b1 ) * ( 1.0 - b2 );
    }
  } else {
    cA = w1 > 0.002 && kL > 0.002 ? skHatch( s1, t1, ds1, dt1, P, tLen, uSkSeed + 1.0, kL, soft, grain ) : 0.0;
    cB = w2 > 0.002 && kL > 0.002 ? skHatch( s2, t2, ds2, dt2, P, tLen, uSkSeed + 2.0, kL, soft, grain ) : 0.0;
  }
  float covL = w1 * cA + w2 * cB;
  // a subject is drawn in layers until it is smooth: the strokes show in the
  // light and middle tones, the darks are burnished (the tooth fills in)
  float toothCov = smoothstep( 1.0 - kL - 0.16, 1.0 - kL + 0.16, tooth * 0.85 + 0.15 * cA );
  float burnL = subj * mix( 0.12, 0.6, smoothstep( 0.25, 0.95, kL ) ) * mix( 1.0, 0.6, uSkSkin );
  covL = mix( covL, mix( toothCov * kL * 1.35, kL, smoothstep( 0.35, 0.85, kL ) ), burnL );
  vec3 TL = mix( vec3( 1.0 ), CL, clamp( covL, 0.0, 1.0 ) );

  // ---- layer 2: the shadow in cool pencil, tinted by the sky
  vec3 skyT = skSkyC / max( skLum( skSkyC ), 1e-4 );
  vec3 refT = vec3( 0.74, 0.8, 0.95 ) / 0.7951;
  vec3 inkS = clamp( uSkInkShadow * pow( max( skyT / refT, vec3( 1e-3 ) ), vec3( 0.7 ) ), 0.02, 1.0 );
  if ( subj > 0.5 ) {
    // a subject's shade is graphite with a little of the sky's cool, and it
    // keeps the thing's own colour: a white breast greys (never lilac), a
    // hand's shade is warm, a cardinal's a deeper red
    vec3 cool = mix( vec3( 0.6, 0.6, 0.615 ), inkS, mix( 0.26, 0.1, uSkSkin ) );
    float aSat = ( A0max - skMin3( A0 ) ) / max( A0max, 1e-3 );
    vec3 hue = mix( vec3( 1.0 ), A0 / max( A0max, 1e-3 ), clamp( aSat * 1.25, 0.0, 1.0 ) * mix( 0.5, 0.62, uSkSkin ) );
    vec3 ink2 = cool * hue;
    ink2 *= skLum( inkS ) / max( skLum( ink2 ), 1e-3 );
    inkS = clamp( ink2, 0.02, 0.97 );
  }
  // the lit side keeps its local colour; shading starts where the form turns from the sun
  float Ls = 1.0 - smoothstep( mix( 0.62, 0.8, fine ), 0.1, light ) * 0.86;
  vec3 S = pow( inkS, vec3( log( Ls ) / log( skLum( inkS ) ) ) );
  S = mix( S, vec3( skLum( S ) ), 0.3 * loose );
  S = mix( S, vec3( 1.0 ), clamp( hl + ( 1.0 - detail ) * 0.42, 0.0, 1.0 ) );
  float kS0 = clamp( ( 1.0 - skMin3( S ) ) * kGain, 0.0, 1.0 );
  vec3 CS = clamp( ( S - 1.0 + kS0 ) / max( kS0, 1e-3 ), 0.0, 1.0 );
  float kSb = mix( smoothstep( 0.12, 0.85, kS0 ) * mix( 0.2, 1.0, reach ), kS0, fine );
  float kS = min( kSb * pres * vary, mix( mix( 0.08, 0.5, reach ), 1.0, fine ) );
  // the background's shadow in a softer pencil: a lighter line, laid closer
  float inkA = mix( 0.72, 1.0, fine );
  kS = min( kS / inkA, 1.0 );
  CS = mix( vec3( 1.0 ), CS, inkA );
  float kS2 = 1.0 - sqrt( max( 1.0 - kS, 0.0 ) );
  float c1, c2, crossW;
  float dD2 = skFw( dpx, dpy, uSkD2 );
  float dD2t = skFw( dpx, dpy, uSkD2t );
  if ( uSkFamB > 0.5 ) {
    // a subject: its own shadow diagonal, crossed in the deep shade
    crossW = smoothstep( 0.4, 0.75, kS );
    float dD1 = skFw( dpx, dpy, uSkD1 );
    float dD1t = skFw( dpx, dpy, uSkD1t );
    c1 = kS > 0.002 ? skHatch( dot( p, uSkD1 ), dot( p, uSkD1t ), dD1, dD1t, P * 1.06, tLen, uSkSeed + 3.0, mix( kS, kS2, crossW ), soft, grain ) : 0.0;
    c2 = crossW > 0.001 ? skHatch( dot( p, uSkD2 ), dot( p, uSkD2t ), dD2, dD2t, P * 1.12, tLen, uSkSeed + 4.0, kS2, soft, grain ) : 0.0;
  } else {
    // the background: the same hand, the same direction, closer together;
    // crossed only in the deepest shade close by
    crossW = smoothstep( 0.5, 0.8, kS ) * smoothstep( 0.45, 0.7, detail );
    // a darker shadow is more strokes, not fatter ones: two thin passes a few
    // degrees off the colour's strokes (and off each other), as a hand lays them
    float kB = mix( kS, kS2, crossW );
    float kB2 = 1.0 - sqrt( max( 1.0 - kB, 0.0 ) );
    float cs1 = 0.0;
    float cs2 = 0.0;
    vec3 Ua = normalize( uSkFlowU + 0.22 * uSkFlow );
    vec3 Ub = normalize( uSkFlowU + 0.4 * uSkFlow );
    float dUa = skFw( dpx, dpy, Ua );
    float dUb = skFw( dpx, dpy, Ub );
    float dG1 = skFw( dpx, dpy, vec3( 0.26, 0.0, 1.0 ) );
    float dG2 = skFw( dpx, dpy, vec3( 0.12, 0.0, 1.0 ) );
    if ( w1 > 0.002 && kB > 0.002 ) {
      float x1 = skHatch( dot( p, Ua ), t1 + 0.5, dUa, dt1, P * 0.94, tLen, uSkSeed + 3.0, kB2, soft, grain );
      float x2 = skHatch( dot( p, Ub ), t1 + 0.83, dUb, dt1, P * 1.13, tLen * 0.8, uSkSeed + 7.0, kB2, soft, grain );
      cs1 = 1.0 - ( 1.0 - x1 ) * ( 1.0 - x2 );
    }
    if ( w2 > 0.002 && kB > 0.002 ) {
      float y1 = skHatch( p.z + 0.26 * p.x, t2 + 0.5, dG1, dt2, P * 0.94, tLen, uSkSeed + 3.0, kB2, soft, grain );
      float y2 = skHatch( p.z + 0.12 * p.x, t2 + 0.83, dG2, dt2, P * 1.13, tLen * 0.8, uSkSeed + 7.0, kB2, soft, grain );
      cs2 = 1.0 - ( 1.0 - y1 ) * ( 1.0 - y2 );
    }
    c1 = w1 * cs1 + w2 * cs2;
    c2 = crossW > 0.001 ? skHatch( dot( p, uSkD2 ), dot( p, uSkD2t ), dD2, dD2t, P * 1.1, tLen, uSkSeed + 4.0, kS2, soft, grain ) : 0.0;
  }
  float covS = mix( c1, 1.0 - ( 1.0 - c1 ) * ( 1.0 - c2 ), crossW );
  float toothS = smoothstep( 1.0 - kS - 0.16, 1.0 - kS + 0.16, tooth * 0.85 + 0.15 * c1 );
  float burnS = subj * mix( 0.12, 0.5, smoothstep( 0.3, 0.95, kS ) );
  covS = mix( covS, mix( toothS * kS * 1.3, kS, smoothstep( 0.4, 0.9, kS ) ), burnS );
  vec3 TS = mix( vec3( 1.0 ), CS, clamp( covS, 0.0, 1.0 ) );

  // ---- the deepest darks, burnished violet-umber; a glaze of the sun's colour where it falls
  float darkness = 1.0 - skLum( A ) * Ls;
  float deep = smoothstep( 0.6, 0.97, darkness ) * fine * pres;
  vec3 TD = mix( vec3( 1.0 ), mix( uSkInkDeep, vec3( 0.46, 0.3, 0.25 ), uSkSkin ), deep * 0.62 );
  vec3 sunG = skSunC / max( max( skSunC.r, skSunC.g ), max( skSunC.b, 1e-4 ) );
  sunG = mix( sunG, uSkInkWarm, 0.25 );
  vec3 TW = mix( vec3( 1.0 ), sunG, ( 1.0 - shade ) * mix( 0.24, 0.29, fine ) * mix( 0.4, 1.0, detail ) * pres * smoothstep( 0.4, 0.9, light ) * ( 1.0 - hl ) );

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

/** Water (a material named water*, or userData.sketchWater) is toned with level strokes rather than left as paper. */
export function isWater(src: THREE.Material): boolean {
  const u = src.userData as { sketchWater?: boolean };
  if (typeof u.sketchWater === 'boolean') return u.sketchWater;
  return /(^|[^a-z])water/i.test(src.name);
}

/** Skin gets its own hand (lighter, warm shade, open strokes): a material named skin*, or userData.sketchSkin. */
export function isSkin(src: THREE.Material): boolean {
  const u = src.userData as { sketchSkin?: boolean };
  if (typeof u.sketchSkin === 'boolean') return u.sketchSkin;
  return /(^|[^a-z])skin/i.test(src.name);
}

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
    uSkSkin: { value: isSkin(src) ? 1 : 0 },
    uSkWater: { value: isWater(src) ? 1 : 0 },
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
  m.customProgramCacheKey = () => 'sketch-pencil-11';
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
