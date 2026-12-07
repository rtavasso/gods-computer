// birds.html?view=lab: the sketch look on a test scene, with a slowly
// swaying camera, for tuning and review. URL options:
//
//   scene=standins (default) | models (the Blender GLBs in public/birds/models,
//         stand-ins for any not there yet) | god (public/models/god.glb, a
//         detailed skinned test)
//   raw=1        the same scene without the style (plain three.js)
//   cam=default | hand | phone | yard | wide | god
//   sway=0       hold the camera still;  t=<seconds> freeze time there
//   vig=<0..1>   page-edge dissolve;  line=<x> contour weight
//   viewfinder=1 the phone's screen shows the scene through a second camera
//                (exercises render({ target }))
//   photo=1      take a photo with renderPhoto and show it in a corner
//   bird=<id>    (scene=models) that species stands on the hand
//   colour=<0..1> the character's mood (0 grey graphite, 1 coloured pencil)
//   filter=<0..3> a sponsor's influencer filter on the viewfinder and photo
//                (pagefilter=1 puts it on the page too)
//   day=<0..1>   time of day: 0 dawn, 0.5 midday, 1 dusk (cam=wide|yard
//                focus the sun's shadow map on the whole yard)
//   stats=1      frame time and draw calls in the caption
//   yardfile=<f> (scene=models) a place model in place of yard.glb, e.g.
//                place-meadow.glb (same conventions: Perch_* empties, eye at
//                0, 1.6, 0 looking −Z); items are left out
//   scene=glb&file=<f>&camnode=<name>  one model from public/birds/models,
//                seen from its own node <name> (a glTF camera, or an empty
//                looking down its −Z like a Blender camera); nodes named
//                Hide_* are hidden, show=<a,b> shows only the named
//                top-level nodes (and their children)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createSketchRenderer, type SketchRenderer } from './renderer.ts';
import { createSketchLights } from './lights.ts';
import { buildStandins, type Standins } from './standins.ts';
import type { SketchKind } from './material.ts';

interface LabState {
  ready: boolean;
  frames: number;
  ms: number;
  calls: number;
  triangles: number;
  loaded: string[];
}

declare global {
  interface Window {
    __lab?: LabState;
  }
}

const EYE = new THREE.Vector3(0, 1.6, 0);

interface CamPreset {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

function preset(name: string): CamPreset {
  switch (name) {
    case 'hand':
      return { pos: new THREE.Vector3(-0.02, 1.47, -0.2), look: new THREE.Vector3(-0.15, 1.33, -0.5), fov: 34 };
    case 'phone':
      return { pos: new THREE.Vector3(0.02, 1.52, -0.08), look: new THREE.Vector3(0.17, 1.3, -0.33), fov: 40 };
    case 'yard':
      return { pos: EYE.clone(), look: new THREE.Vector3(0.1, 1.45, -3), fov: 50 };
    case 'wide':
      return { pos: EYE.clone(), look: new THREE.Vector3(0, 1.25, -2), fov: 70 };
    case 'god':
      return { pos: EYE.clone(), look: new THREE.Vector3(0, 1.2, -2.4), fov: 50 };
    default:
      return { pos: EYE.clone(), look: new THREE.Vector3(0, 1.6 - Math.tan(0.27) * 2, -2), fov: 60 };
  }
}

async function loadCaptionFont(): Promise<string | null> {
  try {
    const url = new URL('../avian/fonts/fraunces-italic-mark-latin.woff2', import.meta.url).href;
    const ff = new FontFace('SketchLabCaption', `url(${url}) format('woff2')`, { style: 'italic' });
    await ff.load();
    document.fonts.add(ff);
    return 'SketchLabCaption';
  } catch {
    return null;
  }
}

async function glb(loader: GLTFLoader, url: string): Promise<THREE.Group | null> {
  try {
    const res = await fetch(url, { method: 'GET' });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('text/html')) return null;
    const buf = await res.arrayBuffer();
    const g = await loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
    g.scene.userData.animations = g.animations;
    return g.scene;
  } catch {
    return null;
  }
}

// the site's root (birds.html sits there; also works for a page served from this folder)
function siteRoot(): string {
  return new URL(location.pathname.includes('/src/birds/render/') ? '../../../' : './', location.href).href;
}

/** Bought items and the yard slot each stands at. */
const ITEMS: readonly (readonly [string, string])[] = [
  ['feeder-tube.glb', 'Slot_tube'],
  ['feeder-pinecone.glb', 'Slot_pinecone'],
  ['birdhouse.glb', 'Slot_house'],
  ['birdbath.glb', 'Slot_bath'],
  ['trailcam.glb', 'Slot_cam'],
];
const YARD_PERCHES = ['Perch_14', 'Perch_22', 'Perch_5', 'Perch_18', 'Perch_2', 'Perch_9'];

const BIRD_IDS = ['chickadee', 'house-sparrow', 'cardinal', 'goldfinch', 'bluebird', 'junco', 'house-finch', 'titmouse', 'nuthatch', 'yellow-warbler', 'painted-bunting', 'great-tit',
  // step 6: the habitats' birds
  'song-sparrow', 'indigo-bunting', 'red-winged-blackbird', 'common-yellowthroat', 'downy-woodpecker', 'canada-jay'];

export function mountLab(root: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  const sceneName = q.get('scene') ?? 'standins';
  const raw = q.get('raw') === '1';
  const sway = q.get('sway') !== '0';
  const fixedT = q.has('t') ? Number(q.get('t')) : null;
  const camName = q.get('cam') ?? (sceneName === 'god' ? 'god' : 'default');
  const showStats = q.get('stats') === '1';
  const renderOpts: { vignette?: number; line?: number; colour?: number; filter?: number } = {};
  if (q.has('vig')) renderOpts.vignette = Number(q.get('vig'));
  if (q.has('line')) renderOpts.line = Number(q.get('line'));
  if (q.has('colour')) renderOpts.colour = Number(q.get('colour'));
  const filter = q.has('filter') ? Number(q.get('filter')) : 0;
  if (q.get('pagefilter') === '1') renderOpts.filter = filter;
  const lensOpts = { colour: renderOpts.colour, filter };

  document.documentElement.style.cssText = 'margin:0;height:100%;background:#f3ecdf;';
  document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#f3ecdf;';
  root.style.cssText = 'position:fixed;inset:0;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;';
  root.appendChild(canvas);
  const caption = document.createElement('div');
  caption.style.cssText = 'position:absolute;left:18px;bottom:12px;color:#4a4744;font-size:15px;letter-spacing:0.01em;opacity:0;pointer-events:none;user-select:none;';
  root.appendChild(caption);
  void loadCaptionFont().then((f) => {
    if (!f) return;
    caption.style.fontFamily = `${f}`;
    caption.style.fontStyle = 'italic';
    caption.style.opacity = '0.75';
  });

  const lab: LabState = { ready: false, frames: 0, ms: 0, calls: 0, triangles: 0, loaded: [] };
  window.__lab = lab;

  const sk: SketchRenderer = createSketchRenderer(canvas);
  (window as unknown as { __sk?: SketchRenderer; __labScene?: THREE.Scene }).__sk = sk;
  const renderer = sk.renderer;
  if (raw) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
  }
  const scene = new THREE.Scene();
  scene.background = raw ? new THREE.Color(0xdfe6ee) : null;
  const lights = createSketchLights(scene);
  if (q.has('day')) lights.setDaylight(Number(q.get('day')));
  // a camera on the whole yard wants the shadow map over the whole yard
  if (camName === 'wide' || camName === 'yard') lights.focusShadow(new THREE.Vector3(0, 0.8, -3.2), 5);
  (window as unknown as { __labScene?: THREE.Scene }).__labScene = scene;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.03, 200);
  (window as unknown as { __labCam?: THREE.Camera }).__labCam = camera;
  (window as unknown as { __THREE?: typeof THREE }).__THREE = THREE;
  const cam = preset(camName);
  camera.fov = cam.fov;

  let standins: Standins | null = null;
  const mixers: THREE.AnimationMixer[] = [];
  const prepare = (o: THREE.Object3D, k: SketchKind) => {
    if (!raw) sk.prepare(o, k);
  };

  const viewfinder = q.get('viewfinder') === '1';
  const viewTarget = viewfinder ? sk.createTarget(330, 720) : null;
  const lensCam = new THREE.PerspectiveCamera(40, 330 / 720, 0.03, 200);

  async function build(): Promise<void> {
    standins = buildStandins();
    scene.add(standins.scene);
    if (sceneName === 'god') {
      // a detailed, textured, skinned model as a stress test, in the middle of the yard
      standins.scene.remove(standins.seedHand, standins.phoneHand);
      const g = await glb(new GLTFLoader(), new URL('models/god.glb', siteRoot()).href);
      if (g) {
        const box = new THREE.Box3().setFromObject(g);
        const size = box.getSize(new THREE.Vector3());
        const s = 1.75 / Math.max(size.y, 1e-3);
        g.scale.setScalar(s);
        g.position.set(0, -box.min.y * s, -2.4);
        g.userData.sketchKind = 'subject';
        scene.add(g);
        const clips = (g.userData.animations as THREE.AnimationClip[]) ?? [];
        if (clips.length) {
          const mixer = new THREE.AnimationMixer(g);
          mixer.clipAction(clips[0]!).play();
          mixers.push(mixer);
        }
        lab.loaded.push('god.glb');
      }
    }
    if (sceneName === 'glb') {
      // one model, from one of its own nodes (the building vignettes, a place from above)
      standins.scene.visible = false;
      const file = q.get('file') ?? 'yard.glb';
      const g = await glb(new GLTFLoader(), new URL('birds/models/', siteRoot()).href + file);
      if (g) {
        g.userData.sketchKind = 'yard';
        const only = (q.get('show') ?? '').split(',').filter(Boolean);
        if (only.length) for (const c of g.children) c.visible = only.includes(c.name);
        g.traverse((o) => {
          if (o.name.startsWith('Hide_')) o.visible = false;
        });
        scene.add(g);
        g.updateMatrixWorld(true);
        const node = g.getObjectByName(q.get('camnode') ?? '');
        if (node) {
          const camObj = node instanceof THREE.PerspectiveCamera ? node : (node.children.find((c) => c instanceof THREE.PerspectiveCamera) as THREE.PerspectiveCamera | undefined) ?? node;
          camObj.updateWorldMatrix(true, false);
          camObj.getWorldPosition(cam.pos);
          const fw = new THREE.Vector3(0, 0, -1).transformDirection(camObj.matrixWorld);
          cam.look.copy(cam.pos).addScaledVector(fw, 4);
          if (camObj instanceof THREE.PerspectiveCamera) cam.fov = camObj.fov;
          camera.fov = cam.fov;
        }
        lights.focusShadow(new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()), 12);
        lab.loaded.push(file);
      }
    }
    if (sceneName === 'models') {
      // the GLBs are authored in place (world coordinates, doc layout); nothing is moved
      const loader = new GLTFLoader();
      const base = new URL('birds/models/', siteRoot()).href;
      const yardFile = q.get('yardfile') ?? 'yard.glb';
      const [hand, phone, seeds, yard] = await Promise.all(['hand-left.glb', 'phone.glb', 'seeds.glb', yardFile].map((f) => glb(loader, base + f)));
      const items = yardFile === 'yard.glb' ? await Promise.all(ITEMS.map(([f]) => glb(loader, base + f))) : ITEMS.map(() => null);
      if (yard) {
        standins.scene.children.filter((c) => c.userData.sketchKind === 'yard' || c.userData.sketchKind === 'far').forEach((c) => standins!.scene.remove(c));
        yard.userData.sketchKind = 'yard';
        scene.add(yard);
        lab.loaded.push(yardFile);
        // the bought items at their slots
        yard.updateMatrixWorld(true);
        items.forEach((item, i) => {
          const slot = yard.getObjectByName(ITEMS[i]![1]);
          if (!item || !slot) return;
          item.userData.sketchKind = 'yard';
          slot.getWorldPosition(item.position);
          slot.getWorldQuaternion(item.quaternion);
          scene.add(item);
          lab.loaded.push(ITEMS[i]![0]);
        });
        // the stand-in birds (all but the hand's) on the yard's perches
        const named = YARD_PERCHES.map((n) => yard.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
        const perches = named.length ? named : (() => {
          const all: THREE.Object3D[] = [];
          yard.traverse((o) => {
            if (o.name.startsWith('Perch_')) all.push(o);
          });
          return all.slice(0, 8);
        })();
        standins.birds.slice(1).forEach((b, i) => {
          const at = perches[i % Math.max(perches.length, 1)];
          if (!at) return;
          b.root.removeFromParent();
          at.getWorldPosition(b.root.position);
          b.root.rotation.set(0, -0.4 + i * 0.9, 0);
          scene.add(b.root);
        });
      }
      let perch: THREE.Object3D | null = null;
      if (hand) {
        standins.seedHand.visible = false;
        hand.userData.sketchKind = 'subject';
        scene.add(hand);
        perch = hand.getObjectByName('Perch_0') ?? null;
        const seedsAt = hand.getObjectByName('Seeds');
        if (seeds && seedsAt) {
          const pile = seeds.getObjectByName('Seeds_sunflower') ?? seeds.getObjectByName('Seeds_millet');
          if (pile) {
            pile.position.set(0, 0, 0);
            seedsAt.add(pile);
          }
        }
        lab.loaded.push('hand-left.glb');
      }
      if (phone) {
        standins.phoneHand.visible = false;
        phone.userData.sketchKind = 'subject';
        const scr = phone.getObjectByName('Screen') as THREE.Mesh | undefined;
        if (scr) {
          scr.userData.screen = true;
          const mat = standins.screen.material as THREE.MeshBasicMaterial;
          scr.material = new THREE.MeshBasicMaterial({ map: mat.map });
        }
        scene.add(phone);
        lab.loaded.push('phone.glb');
      }
      // bird=<id> puts that species on the hand
      const first = q.get('bird');
      const ids = first && BIRD_IDS.includes(first) ? [first, ...BIRD_IDS.filter((x) => x !== first)] : BIRD_IDS;
      const birds = await Promise.all(ids.map((id) => glb(loader, `${base}bird-${id}.glb`)));
      const found = birds.map((b, i) => [b, ids[i]!] as const).filter(([b]) => b);
      // the first real bird stands on the hand (Perch_0: +Y up, +Z the way it faces), the rest replace stand-ins
      found.forEach(([b, id], i) => {
        const bird = b!;
        bird.userData.sketchKind = 'subject';
        lab.loaded.push(`bird-${id}.glb`);
        const stand = standins!.birds[i];
        if (i === 0) {
          standins!.handBird.root.visible = false;
          const at = perch ?? standins!.handBird.root.parent!;
          at.updateWorldMatrix(true, false);
          const up = new THREE.Vector3(0, 1, 0).transformDirection(at.matrixWorld);
          if (up.y > 0.7) {
            at.add(bird);
          } else {
            // a perch whose +Y isn't up (reported to the lead): stand the bird upright there
            at.getWorldPosition(bird.position);
            const fw = new THREE.Vector3(0, 0, 1).transformDirection(at.matrixWorld);
            bird.rotation.set(0, Math.atan2(fw.x, fw.z), 0);
            scene.add(bird);
          }
        } else if (stand) {
          stand.root.visible = false;
          bird.position.copy(stand.root.position);
          bird.rotation.copy(stand.root.rotation);
          stand.root.parent!.add(bird);
        }
        const clips = (bird.userData.animations as THREE.AnimationClip[]) ?? [];
        const grip = clips.find((c) => c.name === 'grip');
        if (grip) {
          const mixer = new THREE.AnimationMixer(bird);
          const a = mixer.clipAction(grip);
          a.clampWhenFinished = true;
          a.setLoop(THREE.LoopOnce, 1);
          a.play();
          mixers.push(mixer);
        }
      });
    }
    // kinds come from userData; prepare everything once
    prepare(scene, 'yard');
    caption.textContent = `sketch lab · ${sceneName}${raw ? ' · raw' : ''}${lab.loaded.length ? ' · ' + lab.loaded.join(', ') : ''}`;
  }

  if (viewTarget && !raw) {
    // the phone's screen shows the viewfinder
    void Promise.resolve().then(() => {
      const s = standins?.screen;
      if (s) (s.material as THREE.MeshBasicMaterial).map = viewTarget.texture;
    });
  }

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dprQ = q.get('dpr');
    sk.setSize(w, h, dprQ ? Number(dprQ) : window.devicePixelRatio || 1);
    camera.aspect = w / h;
    // portrait: keep at least ~68 degrees across
    const minH = 68;
    const vFromH = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(minH / 2)) / camera.aspect));
    camera.fov = camera.aspect < 1 ? Math.max(cam.fov, vFromH) : cam.fov;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const look = new THREE.Vector3();
  const t0 = performance.now();
  let last = t0;
  let photoShown = false;
  let prevFrame = t0;

  const frame = () => {
    const now = performance.now();
    const t = fixedT ?? (now - t0) / 1000;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    standins?.update(t);
    for (const m of mixers) {
      if (fixedT !== null) m.setTime(fixedT);
      else m.update(dt);
    }
    // a slow handheld sway
    camera.position.copy(cam.pos);
    look.copy(cam.look);
    if (sway) {
      camera.position.x += Math.sin(t * 0.37) * 0.004;
      camera.position.y += Math.sin(t * 0.53 + 1) * 0.003;
      look.x += Math.sin(t * 0.29) * 0.03 + Math.sin(t * 0.83) * 0.008;
      look.y += Math.sin(t * 0.41 + 2) * 0.022;
    }
    camera.lookAt(look);
    if (sway) camera.rotateZ(Math.sin(t * 0.23) * 0.006);

    if (raw) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    } else {
      if (viewTarget && standins) {
        // the phone raised: its lens looks out into the yard
        const ph = standins.phoneHand;
        ph.updateMatrixWorld();
        lensCam.position.setFromMatrixPosition(ph.matrixWorld);
        lensCam.position.y += 0.1;
        lensCam.lookAt(lensCam.position.x - 0.15, lensCam.position.y - 0.12, lensCam.position.z - 2);
        sk.render(scene, lensCam, { target: viewTarget, ...lensOpts });
      }
      sk.render(scene, camera, renderOpts);
      lab.calls = sk.stats.sceneCalls + 1;
      lab.triangles = sk.stats.triangles;
      if (q.get('photo') === '1' && !photoShown && lab.frames > 2) {
        photoShown = true;
        const c = sk.renderPhoto(scene, camera, 800, 600, lensOpts);
        c.style.cssText = 'position:absolute;right:16px;top:16px;width:320px;height:240px;box-shadow:0 1px 6px rgba(60,50,40,0.25);';
        root.appendChild(c);
      }
    }
    lab.frames++;
    const ms = lab.frames === 0 ? 16 : now - prevFrame;
    prevFrame = now;
    lab.ms = lab.ms ? lab.ms * 0.9 + ms * 0.1 : ms;
    if (showStats && lab.frames % 20 === 0) {
      caption.textContent = `sketch lab · ${lab.ms.toFixed(1)} ms · ${lab.calls} draws · ${(lab.triangles / 1000).toFixed(0)}k tris · dpr ${sk.dpr}`;
    }
    if (lab.frames > 3 && standins) lab.ready = true;
    // a still (fixed time, no sway) needs no more frames once it is drawn
    if (fixedT !== null && !sway && lab.frames > 6 && !viewfinder) return;
    requestAnimationFrame(frame);
  };
  void build().then(() => {
    requestAnimationFrame(frame);
  });
  void lights;
}
