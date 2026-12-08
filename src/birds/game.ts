// The bird game's 3D scene: what you see from your own eyes in the yard.
// Your left hand holds seed out, palm up; your right holds the phone, low
// with Avian glanceable, brought close to read, or raised as a camera with
// the viewfinder live on its screen. Birds come in by stages and land on
// your hand. Everything is drawn by the sketchbook renderer (src/birds/render).
//
// The rules live in the sim (src/birds/sim) behind GameLoop (loop.ts); this
// file only draws state and passes on input and taps. The paper pages
// (src/birds/ui) are mounted over it and stop game input while they cover
// the yard.
//
// Step 6: where today is spent (the yard, or a habitat you built: its own
// model, loaded on first use behind the loading page; scene/place.ts), the
// sanctuary's drawings for the book (scene/sanctuary.ts), and the phone's
// home screen with Perchance beside Avian (scene/phoneScreen.ts). The phone
// OS is found by scene/phoneFactory.ts; without it the phone is Avian alone.
//
// Dev and test: birds.html?seed=<n>&save=0, ?sample=<id> (scene/samples.ts,
// held still; &light=, &mood= 0…1 override its hour and mood), &still=1 (freeze idle motion for screenshots), ?perf=1 (log
// frame times), &dpr=0.5 (draw at half the pixels: a quick, rough frame for the play
// tests on a software renderer), &draw=lazy (tests only: the 3D page is drawn when
// a test reads or holds a frame, and every 20th frame otherwise; the game, the
// paper and the phone run every frame as usual), &phone=home|avian|perchance (the
// phone open at that screen). window.__birds holds hooks for the e2e tests.
import * as THREE from 'three';
import { EYE, PHONE_EYE, PHOTO } from './numbers.ts';
import { speciesById } from './species.ts';
import { seedById } from './seeds.ts';
import { GameLoop } from './loop.ts';
import { InputMapper, bindInput, type InputLayout, type TouchKey } from './input.ts';
import {
  activeMods, bagSpot, birdPos, birdYaw, emptyEvents, phoneCamera, placeOf, placePos, productSpot, zoomMax,
  type Bird, type BirdsState, type Photo, type StepEvents,
} from './sim/index.ts';
import type { Clue, Nameplate, PaperModel, PaperUi, PhoneAppId } from './contract.ts';
import type { AvianApp } from './avian/app.ts';
import { createFakeImages } from './avian/fakeImages.ts';
import { createSketchLights, createSketchRenderer, type SketchRenderer } from './render/index.ts';
import { mountPaper } from './ui/index.ts';
import { loadAssets, type Assets, type BirdAsset } from './scene/assets.ts';
import { createLoadingPage, type LoadingPage } from './scene/loading.ts';
import { loadSceneFonts, handFont, GRAPHITE } from './scene/pencil.ts';
import { BirdView } from './scene/birdView.ts';
import { PhoneHand, SeedHand, screenUv, uvFlip } from './scene/hands.ts';
import { World } from './scene/world.ts';
import { PlaceModels, placeToShow, type HabitatId, type PlaceLoad } from './scene/place.ts';
import { createSanctuaryImages, type SanctuaryDrawings } from './scene/sanctuary.ts';
import { createPhoneScreen, type PhoneScreen } from './scene/phoneScreen.ts';
import { phoneOsFactory } from './scene/phoneFactory.ts';
import { PhotoStore, compositeImages } from './scene/photos.ts';
import { ClueLayer, type Projected } from './scene/clues.ts';
import {
  SCREEN_H, SCREEN_W, cameraTargets, drawCameraApp, drawNameplate, drawTouchKey, mapPoint, screenTransform, viewfinderLens,
  type ShotNote,
} from './scene/cameraUi.ts';
import { applySceneSample, isSceneSample, type SampleExtras } from './scene/samples.ts';

const PAPER_BG = '#f3ecdf';

/** The eyes at rest: a little left (toward the seed hand) and down. */
const REST_YAW = 0.11;
const REST_PITCH = -0.27;
/** Vertical field of view at rest (landscape); portrait windows widen it to keep this much across. */
const REST_VFOV = 58;
const MIN_HFOV = 60;
/**
 * How much of the window the raised phone's screen fills (of its height, and
 * at most of its width), and the phone brought close to read. The eye's field
 * of view stays put; the phone is held nearer or farther to fit, within an
 * arm's reach (RAISED_NEAR … RAISED_FAR). Only a narrow portrait window, where
 * even the nearest hold would leave the viewfinder too small, narrows the eye.
 */
const RAISED_FILL = 0.62;
const RAISED_FILL_W = 0.8;
const READING_FILL = 0.58;
const RAISED_NEAR = 0.2;
const RAISED_FAR = 0.36;
const READING_NEAR = 0.19;
const READING_FAR = 0.34;
/** A portrait window's viewfinder fills at least this much of its width, and the phone brought close to read this much. */
const PORTRAIT_FILL_W = 0.74;
const PORTRAIT_READ_W = 0.72;
/** Raise past which the screen shows the viewfinder instead of Avian. */
const VIEWFINDER_AT = 0.3;

const FILTER_NAMES = ['', 'Golden Hour Pro', 'Vivid+', 'Throwback'];

type Hooks = {
  /** The three.js scene and the eye's camera, for looking into a frame from tests. */
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ready: boolean;
  /** Set when the game couldn't start: 'webgl' when the browser can't draw in 3D, 'error' for anything else. The loading page says so. */
  failed: 'webgl' | 'error';
  frames: number;
  fps: number;
  frameMs: number;
  sample: string | null;
  loop: GameLoop;
  input: InputMapper;
  /** The Avian app (inside the phone once it has a home screen). */
  app: AvianApp;
  /** The phone's screen: the home screen and its apps, or Avian alone. */
  phone: PhoneScreen;
  paper: PaperUi;
  assets: { missing: string[] };
  /** Step 6: the habitats' models (what's loaded, what's missing) and the place showing now. */
  places: { state(id: HabitatId): PlaceLoad; failed(): HabitatId[]; showing(): string; load(id: HabitatId): Promise<boolean> };
  /** Step 6: the sanctuary's drawings for the book. */
  sanctuary: SanctuaryDrawings;
  pause(): void;
  resume(): void;
  paperAct(a: Parameters<GameLoop['paperAct']>[0]): void;
  photoReady(id: string): boolean;
  photoSize(id: string): { w: number; h: number } | null;
  stats(): { sceneCalls: number; triangles: number; dpr: number; birds: number; programs: number };
  /** Read the next drawn frame back: mean and spread of its brightness (a blank page has none). */
  probe(): Promise<{ mean: number; std: number; w: number; h: number }>;
  /** The touch keys showing now (viewport px). */
  keys(): TouchKey[];
  /** Stop drawing after the next frame (the last one stays on screen) so a screenshot is steady; thaw() goes on. */
  freeze(): Promise<void>;
  thaw(): void;
  /** Put the drawn seed hand where the state says, with no easing (a test that ran the game's clock on faster than it drew frames, which play never does). */
  settle(): void;
  stop(): void;
  /**
   * Show another sample in place, resolving once it has drawn. One page load
   * for every sample: a software-rendered load costs a CI machine a minute.
   */
  showSample(id: string): Promise<boolean>;
};

declare global {
  interface Window {
    __birds?: Partial<Hooks>;
  }
}

const smooth = (x: number): number => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const deg = (r: number): number => (r * 180) / Math.PI;
const rad = (d: number): number => (d * Math.PI) / 180;
/** Vertical fov (deg) whose horizontal is `h` (deg) at `aspect`. */
const vFromH = (h: number, aspect: number): number => deg(2 * Math.atan(Math.tan(rad(h) / 2) / aspect));
const hFromV = (v: number, aspect: number): number => deg(2 * Math.atan(Math.tan(rad(v) / 2) * aspect));

/** What the loading page says when the browser can't draw in 3D. */
export const NO_WEBGL_WORDS = "This browser can't draw the yard: WebGL is switched off. Turning on hardware acceleration, or opening another browser, should let the birds in.";
/** What it says when anything else stops the game starting. */
export const START_FAILED_WORDS = 'Something went wrong setting out the yard. Reloading the page should help.';

export function mountGame(root: HTMLElement): void {
  // a game that can't start says so on its loading page rather than waiting there for ever
  const started: { loading?: LoadingPage } = {};
  start(root, started).catch((e: unknown) => {
    console.error('[birds] the game could not start', e);
    const hooks = window.__birds;
    if (hooks && !hooks.failed) hooks.failed = 'error';
    started.loading?.fail(START_FAILED_WORDS);
  });
}

async function start(root: HTMLElement, started: { loading?: LoadingPage }): Promise<void> {
  const q = new URLSearchParams(location.search);
  const sampleId = q.get('sample');
  const sample = isSceneSample(sampleId) ? sampleId : null;
  const still = q.get('still') === '1';
  const lazyDraw = q.get('draw') === 'lazy';
  const perf = q.get('perf') === '1';
  document.documentElement.style.cssText = `height:100%;background:${PAPER_BG};`;
  document.body.style.cssText = `margin:0;height:100%;overflow:hidden;background:${PAPER_BG};user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;`;
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;cursor:default;';
  const hooks: Partial<Hooks> = { ready: false, frames: 0, fps: 0, frameMs: 0, sample };
  window.__birds = hooks;

  // ------------------------------------------------------------ layers: the drawing, the chrome over it, the paper pages
  const glCanvas = document.createElement('canvas');
  glCanvas.dataset.testid = 'birds-canvas';
  glCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;z-index:0;outline:none;';
  root.appendChild(glCanvas);
  const hud = document.createElement('canvas');
  hud.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;';
  root.appendChild(hud);
  const g = hud.getContext('2d')!;
  // the light at the day's ends, washed over the page (the phone's glass keeps its own light)
  const wash = document.createElement('div');
  wash.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;mix-blend-mode:multiply;opacity:0;';
  root.insertBefore(wash, hud);
  let washLook = '';

  const loading = createLoadingPage(root);
  started.loading = loading;
  let loadF = 0;
  const assetsP = loadAssets((f) => {
    loadF = f;
    loading.set(f * 0.92);
  });
  const fontsP = loadSceneFonts().catch(() => undefined);

  const dprQ = Number(q.get('dpr'));
  let sk: SketchRenderer;
  try {
    sk = createSketchRenderer(glCanvas, dprQ > 0 ? { maxDpr: dprQ, maxDprPhone: dprQ } : {});
  } catch (e) {
    // no WebGL (switched off, blocked, or no graphics the browser will use): nothing here can draw
    console.error('[birds] no WebGL', e);
    hooks.failed = 'webgl';
    loading.fail(NO_WEBGL_WORDS);
    return;
  }
  const renderer = sk.renderer;
  const scene = new THREE.Scene();
  const lights = createSketchLights(scene, { shadowSize: Math.min(window.innerWidth, window.innerHeight) < 700 ? 1024 : 2048 });

  // ------------------------------------------------------------ the sim, input, the phone's app
  let touchUi = matchMedia('(pointer: coarse)').matches;
  let keys: TouchKey[] = [];
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let screenShowsApp = true;
  let phoneHand: PhoneHand | null = null;
  const eyeCam = new THREE.PerspectiveCamera(REST_VFOV, 1, 0.03, 90);
  hooks.camera = eyeCam;

  const layout: InputLayout = {
    get width() {
      return root.clientWidth;
    },
    get height() {
      return root.clientHeight;
    },
    toApp(x, y) {
      const screen = phoneHand?.screen;
      if (!screen || !screenShowsApp) return null;
      ndc.set((x / Math.max(1, root.clientWidth)) * 2 - 1, -(y / Math.max(1, root.clientHeight)) * 2 + 1);
      raycaster.setFromCamera(ndc, eyeCam);
      const hit = raycaster.intersectObject(screen, false)[0];
      if (!hit?.uv) return null;
      const at = screenUv(phoneHand?.frame ?? null, hit.uv.x, hit.uv.y);
      return { x: at.x * SCREEN_W, y: at.y * SCREEN_H };
    },
    touchKeys(raised) {
      if (!touchUi) return [];
      return keys.filter((k) => (raised ? k.action !== 'raise' : k.action === 'raise'));
    },
  };
  const input = new InputMapper(layout);
  const seedQ = Number(q.get('seed'));
  const loop = new GameLoop({
    input,
    seed: Number.isFinite(seedQ) && seedQ > 0 ? seedQ : undefined,
    storage: q.get('save') === '0' || sample ? null : undefined,
  });
  hooks.loop = loop;
  hooks.scene = scene;
  hooks.input = input;
  let extras: SampleExtras | null = null;
  let paused = false;
  if (sample) {
    loop.newGame(Number.isFinite(seedQ) && seedQ > 0 ? seedQ : 7);
    extras = applySceneSample(loop.state, sample);
    // dev: &light=0…1 and &mood=0…1 to look at a sample at another hour or mood
    const lightQ = Number(q.get('light') ?? NaN);
    const moodQ = Number(q.get('mood') ?? NaN);
    if (Number.isFinite(lightQ)) extras.daylight = Math.max(0, Math.min(1, lightQ));
    if (Number.isFinite(moodQ)) loop.state.mood.level = Math.max(0, Math.min(1, moodQ));
    paused = true;
  }

  // the habitats' models: today's, if a saved day is already under way there, loads with everything else
  const places = new PlaceModels();
  const firstPlace = placeOf(loop.state);
  const firstPlaceP = firstPlace !== 'yard' ? places.load(firstPlace) : Promise.resolve(null);

  const photos = new PhotoStore(!sample && q.get('save') !== '0');
  const fake = createFakeImages((id) => {
    const p = loop.state.roll.find((x) => x.id === id);
    return p ? { speciesId: p.species, stars: p.stars, tags: p.tags } : undefined;
  });
  const images = compositeImages(photos, fake);
  // the phone: its home screen with Avian (and Perchance, once installed), or Avian alone before the phone lands
  const phone = createPhoneScreen({ images, scale: 2, factory: phoneOsFactory });
  const app = phone.avian;
  hooks.app = app;
  hooks.phone = phone;
  const phoneQ = q.get('phone');
  if (phoneQ === 'home' || phoneQ === 'avian' || phoneQ === 'perchance') phone.open(phoneQ as PhoneAppId);
  const appCanvas = phone.canvas as HTMLCanvasElement;
  const appTex = new THREE.CanvasTexture(appCanvas);
  appTex.flipY = false;
  appTex.colorSpace = THREE.SRGBColorSpace;
  appTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  appTex.generateMipmaps = true;
  appTex.minFilter = THREE.LinearMipmapLinearFilter;

  /** The last paper model a sample changed (see paperModel). */
  let sampled: { from: PaperModel; extras: SampleExtras; out: PaperModel } | null = null;

  // the sanctuary's drawings for the book: sanctuary.glb drawn with the same pencil, made when the pages first ask
  const sanctScaleQ = Number(q.get('sanctscale'));
  const sanctuary = createSanctuaryImages({
    sk,
    // dev: &sanctscale= the scale the lot is drawn at (scene/sanctuary.ts DRAWN_SCALE)
    ...(sanctScaleQ > 0 ? { modelScale: sanctScaleQ } : {}),
    paper: () => paperModel(),
    colour: () => Math.max(0, Math.min(1, 0.18 + loop.state.mood.level * 0.95)),
  });
  hooks.sanctuary = sanctuary;

  // the paper pages over the yard
  const paper = mountPaper(root, {
    paper: () => paperModel(),
    act: (a) => loop.paperAct(a),
    images,
    sanctuary,
  });
  hooks.paper = paper;
  hooks.paperAct = (a) => loop.paperAct(a);
  if (extras?.journal) paper.openJournal();
  if (extras?.sanctuaryOpen) paper.openSanctuary?.();
  if (extras && !phoneQ) phone.show(extras.phoneApp);

  /** The sim's paper model; a sample can supply the tag (and the sanctuary's states) the sim doesn't make for it. */
  function paperModel(): PaperModel {
    const m = loop.paper();
    const x = extras;
    if (!x || (!(x.nameplate && !m.nameplate) && !x.sanctuary)) return m;
    // the same object while the sim's is the same, so the pages see no change
    if (sampled && sampled.from === m && sampled.extras === x) return sampled.out;
    const out: PaperModel = { ...m };
    if (x.nameplate && !m.nameplate) out.nameplate = x.nameplate;
    if (x.sanctuary) out.sanctuary = x.sanctuary(m.sanctuary);
    sampled = { from: m, extras: x, out };
    return out;
  }

  // keys go to the paper pages while one is open; J opens the journal
  document.addEventListener('keydown', (e) => {
    if (paper.blocking()) {
      e.stopPropagation();
      return;
    }
    if (e.code === 'KeyJ' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      paper.openJournal();
      input.releaseAll();
      e.stopPropagation();
    }
  });
  const unbind = bindInput(glCanvas, input);
  const unlife = loop.attachLifecycle();
  glCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && !touchUi) {
      touchUi = true;
      resize();
    }
  });

  // ------------------------------------------------------------ the world
  await fontsP;
  const assets: Assets = await assetsP;
  hooks.assets = { missing: assets.missing };
  if (assets.missing.length) console.warn(`[birds] models missing: ${assets.missing.join(', ')}`);

  const seedHand = assets.hand ? new SeedHand(assets.hand, assets.handClips, assets.seeds) : null;
  // a sample is a still picture: the hand starts where it is, not easing out
  if (sample) seedHand?.snap(loop.state);
  const world = new World(assets, seedHand?.wrist ?? null);
  scene.add(world.group);
  sk.prepare(world.group, 'yard');
  /** A habitat's model into the world (hidden until it's today's place). */
  function addPlace(id: HabitatId, model: THREE.Group): void {
    if (world.hasPlace(id)) return;
    sk.prepare(model, 'yard');
    world.addPlace(id, model);
  }
  const firstModel = await firstPlaceP;
  if (firstModel && firstPlace !== 'yard') addPlace(firstPlace, firstModel);
  /** Loading pages waiting for their place's first drawn frame (its first, slowest frame stays behind the page). */
  const placePages: { id: HabitatId; finish(): void }[] = [];
  /** A habitat asked for the first time: its model loads behind a loading page while the day waits. */
  function startPlaceLoad(id: HabitatId): void {
    const page = createLoadingPage(root);
    void places.load(id, (f) => page.set(f)).then((m) => {
      if (!m) return void page.finish();
      addPlace(id, m);
      page.set(1);
      placePages.push({ id, finish: () => void page.finish() });
    });
  }
  hooks.places = {
    state: (id) => places.state(id),
    failed: () => places.failed(),
    showing: () => world.place,
    load: (id) =>
      places.load(id).then((m) => {
        if (m) addPlace(id, m);
        return !!m;
      }),
  };
  if (assets.hand) {
    scene.add(assets.hand);
    sk.prepare(assets.hand, 'subject');
  }
  if (assets.phone) {
    phoneHand = new PhoneHand(assets.phone);
    uvFlip(appTex, phoneHand.frame, true);
    scene.add(assets.phone);
    sk.prepare(assets.phone, 'subject');
  }
  const screenMat = (phoneHand?.screen?.material ?? null) as THREE.MeshBasicMaterial | null;
  const motionCamSlot = assets.yard?.getObjectByName('Slot_cam') ?? null;

  // the viewfinder: a render target the phone's screen shows while raised
  const vfCam = new THREE.PerspectiveCamera(50, SCREEN_W / SCREEN_H, 0.02, 90);
  let vfTarget: THREE.WebGLRenderTarget | null = null;
  let vfH = 0;
  const vfTex = (): THREE.Texture | null => vfTarget?.texture ?? null;
  const setScreenMap = (map: THREE.Texture | null): void => {
    if (!screenMat || screenMat.map === map) return;
    screenMat.map = map;
    screenMat.color.set(0xffffff);
    screenMat.needsUpdate = true;
  };
  setScreenMap(appTex);

  // birds, made on arrival from their species' model
  const fallbackBird: BirdAsset | null = assets.birds.get('chickadee') ?? [...assets.birds.values()][0] ?? null;
  const views = new Map<number, BirdView>();
  const heads = new WeakMap<BirdView, THREE.Object3D | null>();
  function viewFor(s: BirdsState, b: Bird): BirdView | null {
    let v = views.get(b.id);
    if (v) return v;
    const asset = assets.birds.get(b.species) ?? fallbackBird;
    if (!asset) return null;
    const ind = b.indiv ? s.individuals[b.indiv] : undefined;
    v = new BirdView(asset, b.species, b.indiv, ind?.marks, b.id * 7919 + 13);
    scene.add(v.root);
    sk.prepare(v.root, 'subject');
    views.set(b.id, v);
    heads.set(v, v.model.getObjectByName('head') ?? null);
    return v;
  }

  // ------------------------------------------------------------ size
  let W = 1;
  let H = 1;
  let hudDpr = 1;
  function resize(): void {
    W = Math.max(1, root.clientWidth);
    H = Math.max(1, root.clientHeight);
    sk.setSize(W, H, window.devicePixelRatio || 1);
    eyeCam.aspect = W / H;
    hudDpr = Math.min(2, window.devicePixelRatio || 1);
    hud.width = Math.round(W * hudDpr);
    hud.height = Math.round(H * hudDpr);
    lights.setShadowSize(Math.min(W, H) < 700 ? 1024 : 2048);
    // the raise key, above the lowered phone on the right
    const r = Math.max(30, Math.min(46, Math.min(W, H) * 0.075));
    raiseKey = { action: 'raise', x: W - r * 2 - Math.max(14, W * 0.03), y: H * 0.36, w: r * 2, h: r * 2 };
  }
  let raiseKey: TouchKey = { action: 'raise', x: 0, y: 0, w: 0, h: 0 };
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------ the eyes
  const eyePos = new THREE.Vector3(EYE[0], EYE[1], EYE[2]);
  const qRest = new THREE.Quaternion();
  const qLook = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const mLook = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const aimDir = new THREE.Vector3(0, 0, -1);
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function restFov(): number {
    const aspect = W / H;
    return hFromV(REST_VFOV, aspect) < MIN_HFOV ? Math.min(100, vFromH(MIN_HFOV, aspect)) : REST_VFOV;
  }

  /** Where the eye looks along the phone's aim: a point at a distance that suits the pitch (the hand when aimed down at it). */
  function aimTarget(s: BirdsState, out: THREE.Vector3): THREE.Vector3 {
    const p = s.phone;
    const cp = Math.cos(p.pitch);
    const d = vA.set(-Math.sin(p.yaw) * cp, Math.sin(p.pitch), -Math.cos(p.yaw) * cp);
    const dist = THREE.MathUtils.lerp(0.34, 3.2, smooth((p.pitch + 0.62) / 0.5));
    return out.set(PHONE_EYE[0], PHONE_EYE[1], PHONE_EYE[2]).addScaledVector(d, dist);
  }

  function lookQuat(from: THREE.Vector3, to: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
    mLook.lookAt(from, to, UP);
    return out.setFromRotationMatrix(mLook);
  }

  /** The eye's fov with the phone fully raised (see fitPhone; set every frame). */
  let raisedFov = REST_VFOV;
  /** The eye's fov with the phone brought close to read (the rest fov but on narrow portrait windows). */
  let readingFov = REST_VFOV;

  /** The distance (m) at which a screen w × h metres fills `fillH` of the window's height and at most `fillW` of its width, at this fov. */
  function fitDist(w: number, h: number, fillH: number, fillW: number, vfov: number): number {
    const tv = Math.tan(rad(vfov) / 2);
    const th = tv * (W / H);
    return Math.max(h / 2 / (fillH * tv), w / 2 / (fillW * th));
  }

  /** Fit the phone's holds to the window, and the fovs a raised or read phone needs (the rest fov but on narrow portrait windows). */
  function fitPhone(): void {
    const f = phoneHand?.frame;
    const rest = restFov();
    raisedFov = readingFov = rest;
    if (!phoneHand || !f) return;
    const raised = THREE.MathUtils.clamp(fitDist(f.width, f.height, RAISED_FILL, RAISED_FILL_W, rest), RAISED_NEAR, RAISED_FAR);
    const reading = THREE.MathUtils.clamp(fitDist(f.width, f.height, READING_FILL, 0.7, rest), READING_NEAR, READING_FAR);
    phoneHand.fit(raised, reading);
    if (W >= H) return;
    // portrait: even the nearest hold leaves the screen too small to read, so the eye narrows just enough
    const hRest = Math.tan(rad(hFromV(rest, W / H)) / 2);
    const narrow = (dist: number, fill: number): number =>
      f.width / 2 / (dist * hRest) < fill ? Math.min(rest, vFromH(deg(2 * Math.atan(f.width / 2 / (fill * dist))), W / H)) : rest;
    raisedFov = narrow(raised, PORTRAIT_FILL_W);
    readingFov = narrow(reading, PORTRAIT_READ_W);
  }

  /** How much of the window's height the raised screen covers now. */
  function raisedFill(): number {
    const f = phoneHand?.frame;
    if (!phoneHand || !f) return RAISED_FILL;
    return Math.min(1, f.height / 2 / (phoneHand.raisedDist * Math.tan(rad(eyeCam.fov) / 2)));
  }

  /**
   * The evening (and, softer, the dawn) over the page: a multiply wash, violet
   * above and warm low down, greyer as the mood drains the colour. The phone's
   * screen is cut out of it.
   */
  function updateWash(daylight: number, colour: number): void {
    const dusk = smooth((daylight - 0.72) / 0.28);
    const dawn = smooth((0.12 - daylight) / 0.12);
    const k = dusk * 0.6 + dawn * 0.28;
    if (k < 0.01) {
      if (washLook) {
        wash.style.opacity = '0';
        washLook = '';
      }
      return;
    }
    const c = Math.max(0.25, Math.min(1, colour));
    const tint = (r: number, gg: number, b: number): string => {
      const y = 0.3 * r + 0.55 * gg + 0.15 * b;
      return `rgb(${Math.round(y + (r - y) * c)},${Math.round(y + (gg - y) * c)},${Math.round(y + (b - y) * c)})`;
    };
    const top = dusk >= dawn ? tint(112, 100, 168) : tint(196, 188, 226);
    const mid = dusk >= dawn ? tint(184, 160, 178) : tint(226, 218, 232);
    const low = dusk >= dawn ? tint(244, 182, 128) : tint(246, 214, 196);
    let clip = 'none';
    const f = phoneHand?.frame;
    if (f && phoneHand) {
      phoneHand.screenCorners(corners);
      const p = [0, 1, 2, 3].map((i) => project(corners[i]!));
      if (p.every((q) => q.front)) clip = `path(evenodd, 'M-10 -10 H${W + 10} V${H + 10} H-10 Z M${p.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' L')} Z')`;
    }
    const look = `${k.toFixed(3)}|${top}|${low}|${clip}`;
    if (look === washLook) return;
    washLook = look;
    wash.style.opacity = k.toFixed(3);
    wash.style.background = `linear-gradient(to bottom, ${top} 0%, ${mid} 48%, ${low} 100%)`;
    wash.style.clipPath = clip;
  }

  /** Place the eye camera: at rest, reading the phone, or behind the raised phone (the eye turns to it; the phone moves, the eye doesn't zoom). */
  function placeEye(s: BirdsState, time: number): void {
    const kr = smooth(s.phone.raise);
    const kl = smooth(s.phone.look ?? 0) * (1 - kr);
    const sway = still ? 0 : 1;
    euler.set(REST_PITCH + sway * 0.004 * Math.sin(time * 0.71), REST_YAW + sway * 0.003 * Math.sin(time * 0.53 + 1), 0);
    qRest.setFromEuler(euler);
    const rest = restFov();
    let fov = rest;
    eyeCam.position.copy(eyePos);
    eyeCam.quaternion.copy(qRest);
    const f = phoneHand?.frame;
    if (phoneHand && f && kl > 0) {
      phoneHand.readingCenter(vB);
      // look most of the way to the phone, keeping the yard in the top of your eye
      // (a narrow portrait window, its eye narrowed, looks nearly straight at it)
      const portrait = W < H;
      vB.y += portrait ? 0.012 : 0.028;
      lookQuat(eyePos, vB, qLook);
      eyeCam.quaternion.slerp(qLook, kl * (portrait ? 1 : 0.72));
      fov = THREE.MathUtils.lerp(rest, readingFov, kl * kl);
    }
    if (phoneHand && f && kr > 0) {
      phoneHand.screenCenter(vB);
      lookQuat(eyePos, vB, qLook);
      qTmp.copy(eyeCam.quaternion).slerp(qLook, kr);
      eyeCam.quaternion.copy(qTmp);
      fov = THREE.MathUtils.lerp(fov, raisedFov, kr * kr);
    }
    eyeCam.fov = fov;
    eyeCam.updateProjectionMatrix();
    eyeCam.updateMatrixWorld();
  }

  const proj = new THREE.Vector3();
  const camSpace = new THREE.Vector3();
  function project(p: readonly [number, number, number] | THREE.Vector3): Projected {
    if (p instanceof THREE.Vector3) proj.copy(p);
    else proj.set(p[0], p[1], p[2]);
    camSpace.copy(proj).applyMatrix4(eyeCam.matrixWorldInverse);
    proj.project(eyeCam);
    return { x: ((proj.x + 1) / 2) * W, y: ((1 - proj.y) / 2) * H, front: camSpace.z < 0 };
  }

  // ------------------------------------------------------------ photos
  const photoSize = (): [number, number] => (Math.min(W, H) < 700 ? [720, 900] : [960, 1200]);
  const shotCam = new THREE.PerspectiveCamera(50, 0.8, 0.02, 90);
  const missing: string[] = [];
  photos.onMissing = (id) => missing.push(id);

  function aimCamera(cam: THREE.PerspectiveCamera, eye: readonly number[], yaw: number, pitch: number, fov: number): void {
    cam.position.set(eye[0]!, eye[1]!, eye[2]!);
    cam.rotation.set(pitch, yaw, 0, 'YXZ');
    cam.fov = fov;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** The sponsor's can is in the photo's frame now (most of it, away from the edge, as the sim judges it: from the sim's spot). */
  const frameCam = new THREE.PerspectiveCamera(50, 0.8, 0.02, 200);
  const canMid = new THREE.Vector3();
  const spotWarned = new Set<string>();
  function productInShot(s: BirdsState): boolean {
    const c = phoneCamera(s);
    aimCamera(frameCam, c.eye, c.yaw, c.pitch, c.fov);
    frameCam.aspect = c.aspect;
    frameCam.updateProjectionMatrix();
    const at = productSpot(s);
    // the can is drawn at the place's Slot_product; the sim judges from its own table of spots: they should agree
    if (!spotWarned.has(world.place) && world.productAt.distanceTo(vA.set(at[0], at[1], at[2])) > 0.15) {
      spotWarned.add(world.place);
      console.warn(`[birds] the can stands ${world.productAt.distanceTo(vA).toFixed(2)} m from where the sim judges it in the ${world.place}`);
    }
    canMid.set(at[0], at[1] + 0.061, at[2]).project(frameCam);
    return canMid.z < 1 && Math.abs(canMid.x) < 0.94 && Math.abs(canMid.y) < 0.94;
  }

  function filterOf(s: BirdsState): number {
    const m = activeMods(s).find((x) => x.kind === 'filter');
    return m ? Math.max(1, Math.min(3, Math.round(m.v))) : 0;
  }

  function renderShot(s: BirdsState, p: Photo): HTMLCanvasElement {
    const [pw, ph] = photoSize();
    if (p.motionCam && motionCamSlot) {
      motionCamSlot.getWorldPosition(shotCam.position);
      const at = p.shot.place ? placePos(s, p.shot.place, loop.env) : [0.95, 1.42, -2.6];
      shotCam.fov = 38;
      shotCam.clearViewOffset();
      shotCam.up.set(0, 1, 0);
      shotCam.lookAt(at[0]!, at[1]! + 0.06, at[2]!);
      shotCam.updateProjectionMatrix();
      shotCam.updateMatrixWorld();
    } else {
      const fov = deg(2 * Math.atan(Math.tan(rad(50) / 2) / Math.max(1, p.shot.zoom)));
      aimCamera(shotCam, PHONE_EYE, p.shot.yaw, p.shot.pitch, fov);
    }
    const phoneWas = phoneHand?.root.visible ?? false;
    if (phoneHand) phoneHand.root.visible = false;
    const filter = typeof p.filter === 'number' ? p.filter : filterOf(s);
    // the motion camera watches the yard's feeders, wherever you are today
    const draw = (): HTMLCanvasElement => sk.renderPhoto(scene, shotCam, pw, ph, { filter, colour: 1 });
    const c = p.motionCam ? world.withYard(draw) : draw();
    if (phoneHand) phoneHand.root.visible = phoneWas;
    return c;
  }

  function capture(s: BirdsState, id: string): void {
    const p = s.roll.find((x) => x.id === id);
    if (!p) return;
    const cam = phoneCamera(s);
    // the live aim (with this frame's shake), not the rounded record
    if (!p.motionCam) p.shot = { ...p.shot, yaw: cam.yaw, pitch: cam.pitch, zoom: s.phone.zoom };
    photos.put(id, renderShot(s, p));
  }

  /** Draw a photo again that has no stored image (taken while away, or lost): the bird it shows, where it was. */
  function reconstruct(s: BirdsState, id: string): void {
    const p = s.roll.find((x) => x.id === id) ?? null;
    if (!p) return;
    const asset = p.species ? (assets.birds.get(p.species) ?? fallbackBird) : null;
    let temp: BirdView | null = null;
    const place = p.shot.place;
    if (asset && p.species && place) {
      temp = new BirdView(asset, p.species, null, undefined, Number(id.replace(/\D/g, '')) || 1);
      scene.add(temp.root);
      sk.prepare(temp.root, 'subject');
      const at = placePos(s, place, loop.env);
      const fake: Bird = {
        id: -1, species: p.species, indiv: null, phase: 'perched', t: 2, place, flight: null, stage: 'near', decisionsLeft: 0, nextDecision: 9, alarm: 0, unease: 0,
        fled: false, onHandTime: 0, calmTime: 0, ate: false, fed: false, nextCall: 9, act: 'idle', actT: 0, actDur: 1, facing: 0, lookYaw: 0.3, lookPitch: 0,
        wings: 0, sinceBalance: 9,
      };
      temp.update(fake, { pos: at, yaw: Math.atan2(-at[0], -at[2]) + Math.PI, handVx: 0, handVy: 0, time: 0, dt: 0 });
    }
    photos.put(id, renderShot(s, p));
    if (temp) {
      scene.remove(temp.root);
      temp.dispose();
    }
  }
  hooks.photoReady = (id) => photos.has(id);
  hooks.photoSize = (id) => {
    const c = photos.get(id) as { width?: number; height?: number } | null;
    return c && c.width && c.height ? { w: c.width, h: c.height } : null;
  };

  // ------------------------------------------------------------ what the chrome shows
  const clues = new ClueLayer();
  for (const c of extras?.clues ?? []) clues.add(c, placePos(loop.state, c.place, loop.env), 0.35);
  let shotNote: ShotNote | null = null;
  let seedNote: { text: string; age: number } | null = null;
  let awayNote: { text: string; age: number } | null = null;
  let camTime = 0;
  let screenM: number[] | null = null;
  const corners: THREE.Vector3[] = [];

  function onEvents(s: BirdsState, ev: StepEvents): void {
    for (const id of ev.shots) capture(s, id);
    photos.drop(ev.dropped);
    const own = ev.shots.map((id) => s.roll.find((x) => x.id === id)).filter((p): p is Photo => !!p && !p.motionCam);
    const last = own[own.length - 1];
    if (last) {
      shotNote = {
        stars: last.stars,
        title: last.species ? speciesById(last.species).name : 'No bird in frame',
        tags: last.tags,
        age: 0,
      };
    }
    const evClues = (ev as StepEvents & { clues?: Clue[] }).clues ?? [];
    for (const c of evClues) clues.add(c, placePos(s, c.place, loop.env));
    for (const id of ev.flushed) {
      const b = s.birds.find((x) => x.id === id);
      if (b) clues.add({ kind: 'flutter', species: b.species, place: b.place }, birdPos(s, b, loop.env));
    }
    if (ev.seedChanged) seedNote = { text: seedById(s.hand.pendingSeed ?? s.seedInHand).name.toLowerCase(), age: 0 };
  }

  // ------------------------------------------------------------ touch keys and the camera app's targets
  function updateKeys(s: BirdsState): void {
    if (!touchUi) {
      keys = [];
      return;
    }
    let rk = raiseKey;
    if (W < H && (s.phone.look ?? 0) > 0.5 && phoneHand?.frame) {
      // reading on a portrait window: the phone fills the middle, so the key waits in the yard above it
      phoneHand.screenCorners(corners);
      const top = Math.min(project(corners[0]!).y, project(corners[1]!).y);
      rk = { ...raiseKey, x: W / 2 - raiseKey.w / 2, y: Math.max(8, top - raiseKey.h - 12) };
    }
    const out: TouchKey[] = [rk];
    if (screenM && s.phone.raise > 0.5) {
      for (const t of cameraTargets(zoomMax(s))) {
        const a = mapPoint(screenM, t.x, t.y);
        const b = mapPoint(screenM, t.x + t.w, t.y + t.h);
        const k: TouchKey = { action: t.action, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
        if (t.zoom) k.zoom = t.zoom;
        out.push(k);
      }
    }
    keys = out;
  }

  // ------------------------------------------------------------ the HUD
  function drawHud(s: BirdsState, dt: number, nameplate: Nameplate | null): void {
    g.setTransform(hudDpr, 0, 0, hudDpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const raise = s.phone.raise;
    const scale = Math.max(0.7, Math.min(1.25, Math.min(W, H) / 820));
    // the paper pages word their hints and place their notes by these
    const phoneAttr = raise > 0.5 ? 'up' : 'down';
    if (root.dataset.phone !== phoneAttr) root.dataset.phone = phoneAttr;
    const inputAttr = touchUi ? 'touch' : 'mouse';
    if (root.dataset.input !== inputAttr) root.dataset.input = inputAttr;

    // clues while you look out at the yard
    if (raise < 0.9) {
      g.save();
      g.globalAlpha = 1 - smooth(raise / 0.9);
      clues.draw(g, project, W, H, still ? 0 : dt, scale);
      g.restore();
    } else {
      clues.draw(g, project, -1e6, -1e6, dt, scale);
    }

    // the tag beside the bird on your hand
    if (nameplate && raise < 0.6) {
      const b = s.birds.find((x) => x.phase === 'onHand' && (!nameplate.indivId || x.indiv === nameplate.indivId)) ?? s.birds.find((x) => x.phase === 'onHand');
      const v = b ? views.get(b.id) : undefined;
      const head = v ? heads.get(v) : null;
      if (v && b) {
        if (head) head.getWorldPosition(vA);
        else vA.copy(v.root.position).add(vB.set(0, 0.08, 0));
        const p = project(vA);
        if (p.front) drawNameplate(g, p, nameplate.label, nameplate.bond, (1 - raise / 0.6) * Math.min(1, b.onHandTime / 0.6 + (paused ? 1 : 0)), scale, b.id * 31 + 7, nameplate.band);
      }
    }

    // the seed you just changed to, pencilled by the palm
    if (seedNote) {
      seedNote.age += dt;
      if (seedNote.age > 2.2) seedNote = null;
      else if (raise < 0.5 && seedHand) {
        const p = project(seedHand.root.position);
        g.save();
        g.globalAlpha = Math.min(1, seedNote.age / 0.2) * Math.min(1, (2.2 - seedNote.age) / 0.5);
        g.font = handFont(22 * scale);
        g.fillStyle = GRAPHITE;
        g.textAlign = 'center';
        g.fillText(seedNote.text, p.x, p.y + 60 * scale - seedNote.age * 8);
        g.restore();
      }
    }

    // the camera app, laid over the raised phone's screen
    screenM = null;
    if (phoneHand?.frame && raise > 0.5) {
      phoneHand.screenCorners(corners);
      const tl = project(corners[0]!);
      const tr = project(corners[1]!);
      const bl = project(corners[3]!);
      screenM = screenTransform(tl, tr, bl);
      if (raise > 0.82) {
        g.save();
        g.transform(screenM[0]!, screenM[1]!, screenM[2]!, screenM[3]!, screenM[4]!, screenM[5]!);
        // keep the chrome on the glass
        g.beginPath();
        g.rect(0, 0, SCREEN_W, SCREEN_H);
        g.clip();
        const mods = activeMods(s);
        const product = mods.find((m) => m.kind === 'product');
        const latest = s.roll.find((p) => !p.motionCam) ?? null;
        drawCameraApp(g, {
          raise,
          zoom: s.phone.zoom,
          zoomMax: zoomMax(s),
          burst: !!s.owned.burst,
          shake: Math.min(1, s.phone.shake),
          blur: s.hand.motion / PHOTO.blurSpeed + s.phone.turnSpeed / PHOTO.turnBlur + (s.phone.shake + s.phone.jolt) * PHOTO.shakeBlur,
          seed: s.seedInHand,
          sinceShot: s.phone.sinceShot,
          shot: shotNote,
          thumb: latest ? photos.get(latest.id) : null,
          filter: FILTER_NAMES[filterOf(s)] || null,
          product: product ? product.brand : null,
          productIn: product ? productInShot(s) : false,
          time: camTime,
          focus: null,
          touch: touchUi,
        });
        g.restore();
      }
    }
    if (shotNote) {
      shotNote.age += dt;
      if (shotNote.age > 3) shotNote = null;
    }

    // touch keys (the camera app draws its own while raised)
    if (touchUi && raise < 0.5) drawTouchKey(g, keys[0] ?? raiseKey, 41, scale);

    // back after a while away
    if (s.away && !awayNote) {
      const a = s.away;
      awayNote = { text: `While you were away: ${a.visits} ${a.visits === 1 ? 'visit' : 'visits'}${a.photos ? `, ${a.photos} motion-cam ${a.photos === 1 ? 'photo' : 'photos'}` : ''}.`, age: 0 };
    }
    if (awayNote) {
      awayNote.age += dt;
      g.save();
      g.globalAlpha = Math.min(1, awayNote.age / 0.4) * Math.min(1, (6 - awayNote.age) / 0.6);
      g.font = handFont(24 * scale);
      g.fillStyle = GRAPHITE;
      g.textAlign = 'center';
      g.fillText(awayNote.text, W / 2, H * 0.16);
      g.restore();
      if (awayNote.age > 6) {
        awayNote = null;
        loop.dismissAway();
      }
    }
  }

  // ------------------------------------------------------------ read-back for tests
  const probes: Array<(r: { mean: number; std: number; w: number; h: number }) => void> = [];
  function readBack(): void {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = Math.max(1, Math.round((160 * H) / W));
    const cg = c.getContext('2d', { willReadFrequently: true });
    let r = { mean: 0, std: 0, w: c.width, h: c.height };
    if (cg) {
      cg.drawImage(glCanvas, 0, 0, c.width, c.height);
      const d = cg.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      let sq = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        const y = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
        sum += y;
        sq += y * y;
      }
      const mean = sum / n;
      r = { mean, std: Math.sqrt(Math.max(0, sq / n - mean * mean)), w: c.width, h: c.height };
    }
    for (const p of probes.splice(0)) p(r);
  }

  // ------------------------------------------------------------ per frame
  let last = performance.now();
  let time = 0;
  let raf = 0;
  const frameTimes: number[] = [];
  const cpuTimes: number[] = [];
  let lastPaperBlock = false;

  let frozen = false;
  const onFrozen: (() => void)[] = [];

  function tick(now: number): void {
    raf = frozen ? 0 : requestAnimationFrame(tick);
    const t0 = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (!still) time += dt;

    paper.update();
    const blocking = paper.blocking();
    if (blocking) {
      // a page covers the yard: let go of everything; nothing reaches the game
      input.releaseAll();
      input.takeAvian();
      input.takeMenu();
    } else if (lastPaperBlock) {
      input.releaseAll();
    }
    lastPaperBlock = blocking;

    // where you stand today: the yard, or a habitat (its model loaded on first use; the day waits behind the loading page)
    const pick = placeToShow(placeOf(loop.state), (id) => places.state(id));
    if (pick.load) startPlaceLoad(pick.load);
    if (pick.show !== 'yard' && !world.hasPlace(pick.show)) {
      const m = places.model(pick.show);
      if (m) addPlace(pick.show, m);
    }

    const ev = paused || pick.waiting ? emptyEvents() : loop.frame();
    const s = loop.state;
    input.takeMenu();
    onEvents(s, ev);
    if (missing.length) reconstruct(s, missing.shift()!);

    // the phone: Avian while it's down or close, the viewfinder while raised
    const raise = s.phone.raise;
    camTime = raise > 0.82 ? camTime + dt : 0;
    const appActive = raise <= 0.02 && !blocking;
    phone.setActive(appActive);
    screenShowsApp = raise < VIEWFINDER_AT;
    for (const e of input.takeAvian()) {
      if (!appActive) continue;
      if (e.type === 'wheel') phone.wheel(e.dy);
      else if (e.type === 'down') phone.pointerDown(e.x, e.y);
      else if (e.type === 'move') phone.pointerMove(e.x, e.y);
      else phone.pointerUp(e.x, e.y);
    }
    if (phone.update(loop.model(), () => loop.perchance(), dt)) appTex.needsUpdate = true;
    const taps = phone.takeActions();
    for (const a of taps.avian) loop.act(a);
    for (const a of taps.perchance) loop.perchanceAct(a);

    // the world: today's place, the props where it puts them
    world.setPlace(pick.show, { product: productSpot(s), bag: bagSpot(s) });
    const mods = activeMods(s);
    world.sync(s.owned, mods);
    seedHand?.update(s, time, dt);
    const alive = new Set<number>();
    for (const b of s.birds) {
      const v = viewFor(s, b);
      if (!v) continue;
      alive.add(b.id);
      const pos = birdPos(s, b, loop.env);
      const onHand = b.phase === 'onHand';
      if (onHand && seedHand) {
        pos[0] += seedHand.shift.x;
        pos[1] += seedHand.shift.y;
        pos[2] += seedHand.shift.z;
      }
      v.update(b, { pos, yaw: birdYaw(s, b, loop.env), handVx: onHand ? s.hand.vx : 0, handVy: onHand ? s.hand.vy : 0, time, dt });
    }
    for (const [id, v] of views) {
      if (alive.has(id)) continue;
      scene.remove(v.root);
      v.dispose();
      views.delete(id);
    }

    const pm = paperModel();
    const daylight = extras?.daylight ?? pm.day.light;
    if (Math.abs(lights.daylight - daylight) > 1e-4) lights.setDaylight(daylight);

    // the phone in your hand, and your eyes
    fitPhone();
    if (phoneHand) {
      if (raise > 0) aimDir.copy(aimTarget(s, vB).sub(eyePos).normalize());
      phoneHand.update(raise, s.phone.look ?? 0, aimDir, s.phone.shakeYaw, s.phone.shakePitch, time);
    }
    placeEye(s, time);

    // the 3D page; with &draw=lazy, only when a test reads or holds this frame, a loading page is about to lift off it, or every 20th
    const drawWorld = !lazyDraw || !hooks.ready || probes.length > 0 || frozen || placePages.length > 0 || (hooks.frames ?? 0) % 20 === 0;

    // the viewfinder, into the phone's screen
    const filter = filterOf(s);
    if (!drawWorld) {
      // the canvas keeps the last picture drawn
    } else if (phoneHand && raise >= VIEWFINDER_AT) {
      const want = Math.min(1500, Math.max(480, Math.round(H * raisedFill() * sk.dpr)));
      if (!vfTarget || Math.abs(vfH - want) > 64) {
        vfTarget?.dispose();
        vfH = want;
        vfTarget = sk.createTarget(Math.round((want * SCREEN_W) / SCREEN_H), want);
        // the target's rows run up the image
        uvFlip(vfTarget.texture, phoneHand.frame, false);
      }
      const cam = phoneCamera(s);
      const lens = viewfinderLens(cam.fov);
      aimCamera(vfCam, cam.eye, cam.yaw, cam.pitch, lens.fov);
      vfCam.aspect = SCREEN_W / SCREEN_H;
      const tw = vfTarget.width;
      const th = vfTarget.height;
      vfCam.setViewOffset(tw, th, 0, -lens.shiftY * th, tw, th);
      vfCam.updateProjectionMatrix();
      phoneHand.root.visible = false;
      sk.render(scene, vfCam, { target: vfTarget, colour: 1, filter, vignette: 0, pixelScale: Math.max(1, th / 900) });
      phoneHand.root.visible = true;
      setScreenMap(vfTex());
    } else {
      setScreenMap(appTex);
    }

    // the page
    const colour = Math.max(0, Math.min(1, 0.18 + s.mood.level * 0.95));
    if (drawWorld) sk.render(scene, eyeCam, { colour });
    updateWash(lights.daylight, colour);
    if (probes.length) readBack();

    updateKeys(s);
    drawHud(s, dt, pm.nameplate);

    // stats
    const cpu = performance.now() - t0;
    frameTimes.push(dt);
    cpuTimes.push(cpu);
    if (frameTimes.length > 90) {
      frameTimes.shift();
      cpuTimes.shift();
    }
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    hooks.fps = avg > 0 ? 1 / avg : 0;
    hooks.frameMs = cpuTimes.reduce((a, b) => a + b, 0) / cpuTimes.length;
    hooks.frames = (hooks.frames ?? 0) + 1;
    if (perf && hooks.frames % 120 === 0) console.info(`[birds] ${hooks.fps.toFixed(1)} fps, ${hooks.frameMs.toFixed(1)} ms cpu, ${sk.stats.sceneCalls} calls, ${sk.stats.triangles} tris`);
    if (!hooks.ready && hooks.frames >= 3) {
      hooks.ready = true;
      void loading.finish();
    }
    // a habitat's page lifts once a frame has drawn it (or today is no longer spent there)
    for (const w of placePages.splice(0)) {
      if (world.place === w.id || placeOf(loop.state) !== w.id) w.finish();
      else placePages.push(w);
    }
    if (frozen) onFrozen.splice(0).forEach((f) => f());
  }

  loading.set(Math.max(loadF, 0.95));
  last = performance.now();
  raf = requestAnimationFrame(tick);

  hooks.pause = () => {
    paused = true;
  };
  hooks.resume = () => {
    paused = false;
  };
  hooks.probe = () => new Promise((res) => probes.push(res));
  hooks.keys = () => keys.slice();
  hooks.freeze = () =>
    new Promise<void>((res) => {
      frozen = true;
      onFrozen.push(res);
      if (!raf) raf = requestAnimationFrame(tick);
    });
  hooks.settle = () => seedHand?.snap(loop.state);
  hooks.thaw = () => {
    frozen = false;
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(tick);
  };
  let samplesShown = 0;
  hooks.showSample = (id: string): Promise<boolean> => {
    if (!isSceneSample(id)) return Promise.resolve(false);
    samplesShown++;
    loop.newGame(Number.isFinite(seedQ) && seedQ > 0 ? seedQ : 7);
    // photo ids stay unique across samples, so no picture cached for the last one is reused
    loop.state.ids.photo = samplesShown * 1000;
    extras = applySceneSample(loop.state, id);
    paused = true;
    hooks.sample = id;
    for (const v of views.values()) {
      scene.remove(v.root);
      v.dispose();
    }
    views.clear();
    clues.clear();
    for (const c of extras.clues) clues.add(c, placePos(loop.state, c.place, loop.env), 0.35);
    seedHand?.snap(loop.state);
    // the pages read this sample's state before one opens over it (the sanctuary spread opens only once there is a sanctuary)
    paper.update();
    if (extras.journal) paper.openJournal();
    // from the journal the sanctuary is the next section of the same open book
    else if (!extras.sanctuaryOpen) paper.closeJournal();
    if (extras.sanctuaryOpen) paper.openSanctuary?.();
    else paper.closeSanctuary?.();
    phone.show(extras.phoneApp);
    // a sample somewhere else waits for that place's model (or its fallback to the yard)
    const want = placeOf(loop.state);
    const placeP: Promise<unknown> = want !== 'yard' ? hooks.places!.load(want) : Promise.resolve();
    return placeP.then(
      () =>
        new Promise<boolean>((res) => {
          // resolves just after the next tick has drawn the sample (the tick was asked for first, so it runs first)
          if (!raf) raf = requestAnimationFrame(tick);
          requestAnimationFrame(() => res(true));
        }),
    );
  };
  hooks.stats = () => ({ sceneCalls: sk.stats.sceneCalls, triangles: sk.stats.triangles, dpr: sk.dpr, birds: views.size, programs: sk.renderer.info.programs?.length ?? 0 });
  hooks.stop = () => {
    cancelAnimationFrame(raf);
    unbind();
    unlife();
    paper.dispose();
    loop.save();
  };
}
