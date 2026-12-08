// Photos: a frame description (what's in the picture), its score, and the
// photo record. The scene describes the frame it actually drew (projected
// bounding boxes); headlessFrame() estimates the same from sim positions,
// for tests, the balance bots and the stand-in view. Blur comes from what
// moved during the exposure (Riley's doc: from the mouse's speed while the
// shutter is open, the click's jolt included).
import { PHONE, PHONE_EYE, PHOTO } from '../numbers.ts';
import { speciesById } from '../species.ts';
import { birdPos, birdYaw, handIndex, placeOf, productSpot, PRODUCT_SIZE, type StepEnvPerches, type Vec3 } from './places.ts';
import { modLevel } from './mods.ts';
import { clockOf } from './clock.ts';
import type { Bird, BirdsState, Photo } from './state.ts';
import type { Stars } from '../avian/model.ts';

/** One bird as it appears in the frame. Frame space is 0..1, x right, y down. */
export interface FrameBird {
  birdId: number;
  species: string;
  /** Share of the frame the bird's box covers (the part inside the frame). */
  share: number;
  /** Share of the bird's box that falls outside the frame. */
  cut: number;
  /** Box centre in frame space. */
  cx: number;
  cy: number;
  headUp: boolean;
  /** The near eye is visible (side-on or facing the camera). */
  eyeToward: boolean;
  wingsOpen: boolean;
  onHand: boolean;
  inFlight: boolean;
}

export interface FrameDescription {
  birds: FrameBird[];
  /** Degrees per second the phone was turning. */
  turnSpeed: number;
  /** 0..1. */
  shake: number;
  zoom: number;
  /** A 'product' deal's can is in the shot (optional: the sim estimates it when omitted). */
  product?: boolean;
}

/** What moved while the shutter was open (exposureMotion() in phone.ts): your hand's correction cm/s, turn °/s, shake. */
export interface ExposureMotion {
  hand: number;
  turn: number;
  shake: number;
}

export interface PhotoScore {
  q: number;
  stars: Stars;
  main: FrameBird | null;
  framing: number;
  sharpness: number;
  moment: number;
  tags: string[];
  /** 0 … 1: how blurred (for the drawing). */
  blur?: number;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function framingOf(b: FrameBird): number {
  const s = b.share;
  let f: number;
  if (s < PHOTO.shareMin) f = 0;
  else if (s < PHOTO.shareBest) f = (s - PHOTO.shareMin) / (PHOTO.shareBest - PHOTO.shareMin);
  else if (s <= PHOTO.shareBestMax) f = 1;
  else f = 1 - (1 - PHOTO.shareBigFloor) * Math.min(1, (s - PHOTO.shareBestMax) / (1 - PHOTO.shareBestMax));
  f *= Math.max(0, 1 - PHOTO.cutPenalty * b.cut);
  const d = Math.hypot(b.cx - 0.5, b.cy - 0.5) / Math.SQRT1_2;
  f *= 1 - PHOTO.offCentre * Math.min(1, d * d);
  return clamp01(f);
}

/** How blurred a frame is (0 sharp): motion during the exposure, shake, turning. */
export function blurOf(frame: FrameDescription, motion?: ExposureMotion): number {
  const turn = motion ? motion.turn : frame.turnSpeed;
  const shake = motion ? motion.shake : frame.shake;
  const hand = motion ? motion.hand : 0;
  return hand / PHOTO.blurSpeed + turn / PHOTO.turnBlur + shake * PHOTO.shakeBlur;
}

export function scoreFrame(frame: FrameDescription, owned: Record<string, boolean>, motion?: ExposureMotion): PhotoScore {
  const inFrame = frame.birds.filter((b) => b.share >= PHOTO.shareMin);
  let main: FrameBird | null = null;
  for (const b of inFrame) if (!main || b.share > main.share) main = b;
  const blur = blurOf(frame, motion);
  if (!main) return { q: 0, stars: 0, main: null, framing: 0, sharpness: 0, moment: 1, tags: [], blur: clamp01(blur) };
  const framing = framingOf(main);
  let sharp = 1 - blur;
  if (main.inFlight && !owned.fastshutter) sharp -= PHOTO.flightBlur;
  if (frame.zoom > PHONE.softZoomAt + 1e-6 && !owned.lens) sharp *= PHONE.softZoom;
  sharp = clamp01(sharp);
  const M = PHOTO.moment;
  let moment = 1;
  const tags: string[] = [];
  if (main.headUp) moment *= M.headUp;
  if (main.eyeToward) moment *= M.eyeToward;
  if (main.wingsOpen) {
    moment *= M.wingsOpen;
    tags.push('WINGS OPEN');
  }
  if (main.onHand) {
    moment *= M.onHand;
    tags.unshift('HAND-FED');
  }
  if (main.inFlight && owned.fastshutter) {
    moment *= M.inFlight;
    tags.push('IN FLIGHT');
  }
  if (inFrame.length >= 2) {
    moment *= M.duo;
    tags.push('DUO');
  }
  const q = clamp01((framing * sharp * moment) / PHOTO.momentNorm);
  const stars = Math.max(1, Math.min(5, Math.ceil(q * 5 - 1e-9))) as Stars;
  return { q, stars, main, framing, sharpness: sharp, moment, tags, blur: clamp01(1 - sharp) };
}

// ------------------------------------------------------------ headless estimate

export interface Camera {
  eye: Vec3;
  yaw: number;
  pitch: number;
  /** Vertical field of view, degrees. */
  fov: number;
  aspect: number;
}

export function phoneCamera(s: BirdsState): Camera {
  const p = s.phone;
  return {
    eye: [PHONE_EYE[0], PHONE_EYE[1], PHONE_EYE[2]],
    yaw: p.yaw + p.shakeYaw,
    pitch: p.pitch + p.shakePitch,
    fov: (2 * Math.atan(Math.tan(((PHONE.fov / 2) * Math.PI) / 180) / p.zoom) * 180) / Math.PI,
    aspect: PHONE.aspect,
  };
}

/** Body size of a bird (metres) for the estimate: length, and height as a share of it. */
function birdBox(b: Bird): { w: number; h: number } {
  const L = speciesById(b.species).lengthCm / 100;
  const open = b.wings > 0.6;
  return { w: L * (open ? 1.5 : 1), h: L * (open ? 0.75 : 0.55) };
}

export function isInFlight(b: Bird): boolean {
  return b.flight !== null && b.flight.t > 0 && b.act !== 'takeoff';
}

/** Project the birds through a camera into a frame description. */
export function frameFrom(s: BirdsState, cam: Camera, env: StepEnvPerches, extra: { turnSpeed: number; shake: number; zoom: number }): FrameDescription {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const f: Vec3 = [-sy * cp, sp, -cy * cp];
  const r: Vec3 = [cy, 0, -sy];
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const tanV = Math.tan(((cam.fov / 2) * Math.PI) / 180);
  const tanH = tanV * cam.aspect;
  const birds: FrameBird[] = [];
  for (const b of s.birds) {
    const box = birdBox(b);
    const feet = birdPos(s, b, env);
    const c: Vec3 = [feet[0], feet[1] + box.h * 0.5, feet[2]];
    const d: Vec3 = [c[0] - cam.eye[0], c[1] - cam.eye[1], c[2] - cam.eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (z < 0.08) continue;
    const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
    const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
    const cx = 0.5 + x / (z * tanH) / 2;
    const cyy = 0.5 - y / (z * tanV) / 2;
    const w = box.w / (z * tanH) / 2;
    const h = box.h / (z * tanV) / 2;
    const x0 = Math.max(0, cx - w / 2), x1 = Math.min(1, cx + w / 2);
    const y0 = Math.max(0, cyy - h / 2), y1 = Math.min(1, cyy + h / 2);
    const vis = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    const full = w * h;
    if (vis <= 0) continue;
    // eye toward: the bird isn't facing away from the camera
    const yaw = birdYaw(s, b, env);
    const fwd: Vec3 = [Math.sin(yaw), 0, Math.cos(yaw)];
    const toCam: Vec3 = [-d[0], 0, -d[2]];
    const n = Math.hypot(toCam[0], toCam[2]) || 1;
    const facing = (fwd[0] * toCam[0] + fwd[2] * toCam[2]) / n;
    birds.push({
      birdId: b.id,
      species: b.species,
      share: vis,
      cut: full > 0 ? Math.max(0, 1 - vis / full) : 1,
      cx,
      cy: cyy,
      headUp: b.act !== 'peck',
      eyeToward: facing > -0.35,
      wingsOpen: b.wings > 0.6,
      onHand: b.phase === 'onHand' || (b.phase === 'leaving' && b.act === 'takeoff' && handIndex(b.place) >= 0),
      inFlight: isInFlight(b),
    });
  }
  // a sponsor's can, if a 'product' deal put one in the yard
  let product = false;
  if (s.deals.some((d) => d.state === 'active' && d.mods.some((m) => m.kind === 'product'))) {
    const base = productSpot(s);
    const c: Vec3 = [base[0], base[1] + PRODUCT_SIZE.h / 2, base[2]];
    const d: Vec3 = [c[0] - cam.eye[0], c[1] - cam.eye[1], c[2] - cam.eye[2]];
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (z > 0.1) {
      const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
      const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
      const cx = 0.5 + x / (z * tanH) / 2;
      const cyy = 0.5 - y / (z * tanV) / 2;
      // most of the can inside the frame, away from the very edge
      product = cx > 0.03 && cx < 0.97 && cyy > 0.03 && cyy < 0.97;
    }
  }
  return { birds, turnSpeed: extra.turnSpeed, shake: extra.shake, zoom: extra.zoom, product };
}

/** The phone's frame as the sim estimates it. */
export function headlessFrame(s: BirdsState, env: StepEnvPerches): FrameDescription {
  return frameFrom(s, phoneCamera(s), env, { turnSpeed: s.phone.turnSpeed, shake: s.phone.shake, zoom: s.phone.zoom });
}

/** Record a photo from a scored frame. Returns the photo and any photos dropped from a full roll. */
export function addPhoto(
  s: BirdsState,
  score: PhotoScore,
  opts: { motionCam?: boolean; place?: string | null; at?: number; indiv?: string | null; product?: boolean },
): { photo: Photo; dropped: string[] } {
  const species = score.main?.species ?? null;
  const tags = [...score.tags];
  if (opts.motionCam) tags.push('MOTION CAM');
  if (species) {
    const life = s.life[species];
    if (life && !life.photographed) tags.push('LIFER');
  }
  let indiv = opts.indiv ?? null;
  if (indiv === null && score.main && score.main.birdId >= 0) indiv = s.birds.find((b) => b.id === score.main!.birdId)?.indiv ?? null;
  const photo: Photo = {
    id: `p${s.ids.photo++}`,
    takenAt: opts.at ?? s.t,
    species,
    birdId: score.main?.birdId ?? null,
    indiv,
    q: score.q,
    stars: score.stars,
    tags,
    seed: s.seedInHand,
    posted: false,
    motionCam: !!opts.motionCam,
    blur: score.blur ?? 0,
    filter: opts.motionCam ? 0 : Math.round(modLevel(s, 'filter')),
    product: !!opts.product,
    day: s.day.n,
    clock: clockOf(s),
    shot: { yaw: s.phone.yaw, pitch: s.phone.pitch, zoom: s.phone.zoom, place: opts.place ?? null },
  };
  const where = placeOf(s);
  if (where !== 'yard') photo.where = where;
  s.roll.unshift(photo);
  s.stats.shots++;
  s.today.photos++;
  if (indiv && s.ties[indiv] && score.stars >= s.ties[indiv]!.photoStars) {
    s.ties[indiv]!.photoStars = score.stars;
    s.ties[indiv]!.photoId = photo.id;
  }
  if (species) {
    const life = s.life[species]!;
    life.photographed = true;
    if (score.stars > life.bestStars) {
      life.bestStars = score.stars;
      life.bestPhotoId = photo.id;
    }
  }
  // a full roll forgets its oldest unposted photo (never a posted one, nor a species' best)
  const dropped: string[] = [];
  const keep = (ph: Photo) => ph.posted || Object.values(s.life).some((l) => l.bestPhotoId === ph.id) || (ph.indiv !== null && s.ties[ph.indiv]?.photoId === ph.id);
  let loose = s.roll.filter((ph) => !keep(ph)).length;
  for (let i = s.roll.length - 1; i >= 0 && loose > PHOTO.rollMax; i--) {
    const ph = s.roll[i]!;
    if (keep(ph)) continue;
    dropped.push(ph.id);
    s.roll.splice(i, 1);
    loose--;
  }
  s.rev++;
  return { photo, dropped };
}
