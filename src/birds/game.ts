// The bird game, playable with stand-in shapes until the real scene lands:
// plain three.js boxes and spheres for the yard, the seed hand and the birds,
// the real Avian app on the lowered phone, and a viewfinder when the phone is
// raised. The wiring (clock, input, save, time away) is GameLoop in loop.ts;
// this file only draws state and forwards taps, so the real scene can replace
// it whole.
import * as THREE from 'three';
import { EYE, PHONE, DEFAULT_PERCHES, type PerchDef } from './numbers.ts';
import { SPECIES, speciesById } from './species.ts';
import { seedById } from './seeds.ts';
import { GameLoop } from './loop.ts';
import { InputMapper, bindInput, type InputLayout, type TouchKey } from './input.ts';
import { birdPos, birdYaw, palmPos, phoneCamera, zoomMax, type Bird, type BirdsState } from './sim/index.ts';
import { createAvianApp } from './avian/app.ts';
import { createFakeImages } from './avian/fakeImages.ts';
import { H as APP_H, W as APP_W, tf } from './avian/theme.ts';

const PAPER = '#efe9dd';
const INK = '#2d2a26';

/** The eye camera's resting look and field of view. */
const EYE_PITCH = -0.22;
const EYE_FOV = 72;
/** The viewfinder's frame fills this share of the screen's height. */
const FRAME_FILL = 0.9;

export function mountGame(root: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  document.documentElement.style.cssText = `height:100%;background:${PAPER};`;
  document.body.style.cssText = `margin:0;height:100%;overflow:hidden;background:${PAPER};user-select:none;-webkit-user-select:none;`;
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;cursor:default;';

  // ------------------------------------------------------------ layers
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  root.appendChild(renderer.domElement);

  const hud = document.createElement('canvas');
  hud.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  root.appendChild(hud);
  const g = hud.getContext('2d')!;

  // the phone (Avian), drawn by the app on its own canvas
  let loop: GameLoop;
  const images = createFakeImages((id) => {
    const p = loop.state.roll.find((x) => x.id === id);
    return p ? { speciesId: p.species, stars: p.stars, tags: p.tags } : undefined;
  });
  const app = createAvianApp({ images, scale: Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1))) });
  const phone = app.canvas as HTMLCanvasElement;
  phone.style.cssText = `position:absolute;pointer-events:none;box-shadow:0 0 0 10px ${INK},0 18px 40px rgba(0,0,0,.35);transition:transform .3s ease, opacity .3s ease;`;
  root.appendChild(phone);
  const phoneRect = { x: 0, y: 0, w: 0, h: 0 };

  let touchUi = matchMedia('(pointer: coarse)').matches;
  let keys: TouchKey[] = [];
  const layout: InputLayout = {
    get width() {
      return root.clientWidth;
    },
    get height() {
      return root.clientHeight;
    },
    toApp(x, y) {
      const r = phoneRect;
      if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) return null;
      return { x: ((x - r.x) / r.w) * APP_W, y: ((y - r.y) / r.h) * APP_H };
    },
    touchKeys(raised) {
      return touchUi ? keys.filter((k) => (raised ? k.action !== 'raise' : k.action === 'raise')) : [];
    },
  };
  const input = new InputMapper(layout);
  const seed = Number(q.get('seed'));
  loop = new GameLoop({ input, seed: Number.isFinite(seed) && seed > 0 ? seed : undefined, storage: q.get('save') === '0' ? null : undefined });
  const unbind = bindInput(root, input);
  const unlife = loop.attachLifecycle();
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && !touchUi) {
      touchUi = true;
      resize();
    }
  });

  // ------------------------------------------------------------ the yard
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dfe6e3');
  scene.fog = new THREE.Fog('#dfe6e3', 7, 16);
  scene.add(new THREE.HemisphereLight('#f4f1e8', '#6f7d5a', 1.6));
  const sun = new THREE.DirectionalLight('#fff4dc', 1.6);
  sun.position.set(3, 6, 2);
  scene.add(sun);

  const mat = (color: string) => new THREE.MeshLambertMaterial({ color });
  const box = (w: number, h: number, d: number, color: string) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  const cyl = (r: number, h: number, color: string, r2 = r) => new THREE.Mesh(new THREE.CylinderGeometry(r, r2, h, 12), mat(color));

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), mat('#8f9a6a'));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const hedge = box(6, 1.6, 0.8, '#55683f');
  hedge.position.set(0, 0.8, -5.6);
  scene.add(hedge);
  const rail = box(5.5, 0.06, 0.06, '#a08f74');
  rail.position.set(0, 1.07, -4);
  scene.add(rail);
  for (let x = -2.5; x <= 2.5; x += 0.5) {
    const post = box(0.08, 1.1, 0.04, '#b3a385');
    post.position.set(x, 0.55, -4);
    scene.add(post);
  }
  for (const side of [-1, 1]) {
    const trunk = cyl(0.12, 3.4, '#6b5643', 0.16);
    trunk.position.set(side * 1.9, 1.7, -2.8);
    scene.add(trunk);
  }

  // a twig under every perch in the yard (feeders draw their own)
  const yardItems = new Map<string, THREE.Object3D>();
  const twig = (p: PerchDef) => {
    const t = cyl(0.012, 0.5, '#5e4a39');
    t.rotation.z = Math.PI / 2;
    t.rotation.y = p.yaw;
    t.position.set(p.pos[0], p.pos[1] - 0.012, p.pos[2]);
    return t;
  };
  for (const p of DEFAULT_PERCHES) if (!p.requires && !p.id.startsWith('fence')) scene.add(twig(p));
  {
    const tube = new THREE.Group();
    const body = cyl(0.045, 0.34, '#cfd8d6');
    body.position.set(1.01, 1.55, -2.6);
    const cap = cyl(0.07, 0.03, '#3d5a45', 0.05);
    cap.position.set(1.01, 1.73, -2.6);
    const bar = cyl(0.006, 0.2, '#888');
    bar.rotation.z = Math.PI / 2;
    bar.position.set(1.01, 1.415, -2.6);
    tube.add(body, cap, bar);
    yardItems.set('tube', tube);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 10), mat('#8a6440'));
    cone.rotation.x = Math.PI;
    cone.position.set(-0.85, 1.65, -2.2);
    yardItems.set('pinecone', cone);
    const house = new THREE.Group();
    const tray = box(0.42, 0.03, 0.26, '#a77f55');
    tray.position.set(-1.58, 1.4, -3.32);
    const roof = box(0.46, 0.03, 0.32, '#6f4d34');
    roof.position.set(-1.58, 1.7, -3.4);
    const pole = cyl(0.03, 1.4, '#6f4d34');
    pole.position.set(-1.58, 0.7, -3.32);
    house.add(tray, roof, pole);
    yardItems.set('house', house);
    const bath = new THREE.Group();
    const bowl = cyl(0.22, 0.06, '#b9b4a8', 0.16);
    bowl.position.set(0.6, 0.58, -3);
    const water = cyl(0.19, 0.01, '#9fc1cc');
    water.position.set(0.6, 0.615, -3);
    const ped = cyl(0.05, 0.56, '#b9b4a8', 0.08);
    ped.position.set(0.6, 0.28, -3);
    bath.add(bowl, water, ped);
    yardItems.set('bath', bath);
    for (const o of yardItems.values()) {
      o.visible = false;
      scene.add(o);
    }
  }

  // ------------------------------------------------------------ the seed hand
  const hand = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 10), mat('#e2b597'));
  palm.scale.set(1.25, 0.35, 1);
  const arm = cyl(0.04, 0.5, '#8a7a9a', 0.05);
  arm.rotation.x = Math.PI / 2.6;
  arm.position.set(-0.03, -0.12, 0.24);
  const fingers = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const f = cyl(0.009, 0.07, '#e2b597');
    f.rotation.z = Math.PI / 2;
    f.position.set(0.07, 0.006, -0.03 + i * 0.02);
    fingers.add(f);
  }
  const pile = cyl(0.03, 0.012, '#d8c27a', 0.04);
  pile.position.y = 0.018;
  hand.add(palm, arm, fingers, pile);
  scene.add(hand);
  const SEED_COLOR: Record<string, string> = { millet: '#e0cf95', sunflower: '#9a8a62', nyjer: '#2b2722', mealworm: '#c99b5a', golden: '#e3a640' };

  // ------------------------------------------------------------ birds
  const birdMeshes = new Map<number, { g: THREE.Group; head: THREE.Mesh; wl: THREE.Mesh; wr: THREE.Mesh }>();
  function birdMesh(b: Bird) {
    let m = birdMeshes.get(b.id);
    if (m) return m;
    const sp = speciesById(b.species);
    const L = sp.lengthCm / 100;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(L * 0.3, 14, 10), mat(sp.ui[0]));
    body.scale.set(0.8, 0.85, 1.25);
    body.position.y = L * 0.32;
    const head = new THREE.Mesh(new THREE.SphereGeometry(L * 0.17, 12, 8), mat(sp.ui[1]));
    head.position.set(0, L * 0.55, L * 0.22);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(L * 0.04, L * 0.12, 6), mat('#4a3f33'));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0, L * 0.18);
    head.add(beak);
    const tail = box(L * 0.18, L * 0.03, L * 0.35, sp.ui[0]);
    tail.position.set(0, L * 0.3, -L * 0.42);
    tail.rotation.x = -0.3;
    const wl = box(L * 0.5, L * 0.02, L * 0.4, sp.ui[0]);
    const wr = wl.clone();
    wl.position.set(-L * 0.2, L * 0.42, 0);
    wr.position.set(L * 0.2, L * 0.42, 0);
    g.add(body, head, tail, wl, wr);
    scene.add(g);
    m = { g, head, wl, wr };
    birdMeshes.set(b.id, m);
    return m;
  }

  // ------------------------------------------------------------ cameras
  const camera = new THREE.PerspectiveCamera(EYE_FOV, 1, 0.02, 60);
  const eyeQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(EYE_PITCH, 0, 0, 'YXZ'));
  const eyePos = new THREE.Vector3(EYE[0], EYE[1], EYE[2]);
  const phoneQ = new THREE.Quaternion();
  const phonePos = new THREE.Vector3();

  function resize(): void {
    const w = root.clientWidth;
    const h = root.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    hud.width = Math.round(w * dpr);
    hud.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the phone: bottom right, as if held in the right hand
    const ph = Math.min(h * 0.8, (w * 0.42) / (APP_W / APP_H));
    const pw = ph * (APP_W / APP_H);
    phoneRect.w = pw;
    phoneRect.h = ph;
    phoneRect.x = w - pw - Math.max(16, w * 0.04);
    phoneRect.y = h - ph - Math.max(16, h * 0.04);
    Object.assign(phone.style, { left: `${phoneRect.x}px`, top: `${phoneRect.y}px`, width: `${pw}px`, height: `${ph}px`, borderRadius: `${pw * 0.11}px` });
    // touch keys
    const r = Math.max(28, Math.min(w, h) * 0.06);
    keys = [
      { action: 'raise', x: phoneRect.x - r * 2.4, y: phoneRect.y + r * 0.2, w: r * 2, h: r * 2 },
      { action: 'shutter', x: w - r * 3, y: h / 2 - r * 1.2, w: r * 2.4, h: r * 2.4 },
      { action: 'lower', x: w - r * 2.6, y: r * 0.6, w: r * 2, h: r * 2 },
      { action: 'zoom', zoom: 1, x: w - r * 2.6, y: h / 2 + r * 1.8, w: r * 1.6, h: r * 1.3 },
      { action: 'zoom', zoom: 2, x: w - r * 2.6, y: h / 2 + r * 3.3, w: r * 1.6, h: r * 1.3 },
      { action: 'zoom', zoom: 5, x: w - r * 2.6, y: h / 2 + r * 4.8, w: r * 1.6, h: r * 1.3 },
    ];
  }
  window.addEventListener('resize', resize);
  resize();

  // ------------------------------------------------------------ per frame
  let flash = 0;
  let toast: { text: string; t: number } | null = null;
  let awayShown = 0;
  let helpOpen = false;
  let last = performance.now();

  function syncScene(s: BirdsState, time: number): void {
    for (const [id, o] of yardItems) o.visible = !!s.owned[id];

    // the hand rises as it opens, and sinks out of view at rest
    const p = palmPos(s);
    const rest = s.hand.out ? 0 : 1;
    hand.position.set(p[0], p[1] - rest * 0.35 + s.hand.tremor * 0.002 * Math.sin(time * 60), p[2] + rest * 0.1);
    fingers.rotation.z = (1 - s.hand.open) * 0.9;
    pile.visible = s.hand.open > 0.3;
    (pile.material as THREE.MeshLambertMaterial).color.set(SEED_COLOR[s.seedInHand] ?? '#ccc');

    const alive = new Set<number>();
    for (const b of s.birds) {
      alive.add(b.id);
      const m = birdMesh(b);
      const pos = birdPos(s, b, loop.env);
      m.g.position.set(pos[0], pos[1], pos[2]);
      m.g.rotation.y = birdYaw(s, b, loop.env);
      const flap = b.act === 'fly' ? Math.sin(time * 40) * 0.9 : 0;
      const open = Math.max(b.wings, Math.abs(flap)) * 1.2;
      m.wl.rotation.z = open;
      m.wr.rotation.z = -open;
      m.head.rotation.x = b.act === 'peck' ? 0.9 : -b.lookPitch;
      m.head.rotation.y = b.lookYaw;
    }
    for (const [id, m] of birdMeshes) {
      if (alive.has(id)) continue;
      scene.remove(m.g);
      m.g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      birdMeshes.delete(id);
    }

    // camera: from the eyes to the phone's viewfinder as it rises
    const cam = phoneCamera(s);
    phonePos.set(cam.eye[0], cam.eye[1], cam.eye[2]);
    phoneQ.setFromEuler(new THREE.Euler(cam.pitch, cam.yaw, 0, 'YXZ'));
    const k = s.phone.raise * s.phone.raise * (3 - 2 * s.phone.raise);
    camera.position.lerpVectors(eyePos, phonePos, k);
    camera.quaternion.slerpQuaternions(eyeQ, phoneQ, k);
    const viewFov = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) / FRAME_FILL) * 180) / Math.PI;
    camera.fov = EYE_FOV + (viewFov - EYE_FOV) * k;
    camera.updateProjectionMatrix();
  }

  function drawHud(s: BirdsState, dt: number): void {
    const w = root.clientWidth;
    const h = root.clientHeight;
    g.clearRect(0, 0, w, h);
    const raised = s.phone.raise;

    if (raised > 0.98) {
      // the viewfinder: the photo's frame, dimmed outside
      const fh = h * FRAME_FILL;
      const fw = fh * PHONE.aspect;
      const fx = (w - fw) / 2;
      const fy = (h - fh) / 2;
      g.fillStyle = 'rgba(20,18,16,.55)';
      g.fillRect(0, 0, w, fy);
      g.fillRect(0, fy + fh, w, h - fy - fh);
      g.fillRect(0, fy, fx, fh);
      g.fillRect(fx + fw, fy, w - fx - fw, fh);
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.lineWidth = 2;
      const c = 22;
      for (const [x, y, dx, dy] of [[fx, fy, 1, 1], [fx + fw, fy, -1, 1], [fx, fy + fh, 1, -1], [fx + fw, fy + fh, -1, -1]] as const) {
        g.beginPath();
        g.moveTo(x + dx * c, y);
        g.lineTo(x, y);
        g.lineTo(x, y + dy * c);
        g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.font = tf(600, 15);
      g.textAlign = 'center';
      g.fillText(`${s.phone.zoom.toFixed(1)}×  ·  max ${zoomMax(s)}×${s.owned.burst ? '  ·  burst' : ''}`, w / 2, fy + fh - 14);
      if (s.phone.shake > 0.05) g.fillText('steadying…', w / 2, fy + 26);
    }

    if (flash > 0) {
      g.fillStyle = `rgba(255,255,255,${flash})`;
      g.fillRect(0, 0, w, h);
      flash = Math.max(0, flash - dt * 4);
    }

    // touch keys
    for (const k of layout.touchKeys(raised > 0.5)) {
      if (k.action === 'zoom' && (k.zoom ?? 1) > zoomMax(s)) continue;
      g.fillStyle = k.action === 'shutter' ? 'rgba(255,255,255,.9)' : 'rgba(45,42,38,.75)';
      g.beginPath();
      g.ellipse(k.x + k.w / 2, k.y + k.h / 2, k.w / 2, k.h / 2, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = k.action === 'shutter' ? INK : PAPER;
      g.font = tf(700, 14);
      g.textAlign = 'center';
      const label = k.action === 'zoom' ? `${k.zoom}×` : k.action === 'raise' ? 'camera' : k.action === 'lower' ? 'lower' : '';
      g.fillText(label, k.x + k.w / 2, k.y + k.h / 2 + 5);
    }

    // the seed hand's state
    g.textAlign = 'left';
    g.fillStyle = INK;
    g.font = tf(700, 16);
    const seed = seedById(s.seedInHand);
    const left = s.seedInHand === 'millet' ? '' : ` · ${s.portions[s.seedInHand]} left`;
    g.fillText(`${seed.name}${left}${s.hand.pendingSeed ? ` → ${seedById(s.hand.pendingSeed).name}` : ''}`, 18, 30);
    g.font = tf(500, 14);
    const status = !s.hand.out ? (touchUi ? 'Hold the left half to hold out your hand' : 'Space: hold out your hand') : s.hand.strained ? 'Your arm is straining' : s.hand.tremor > 0 ? 'Your hand is about to twitch' : 'Keep it steady';
    g.fillText(status, 18, 52);
    // fatigue and motion
    g.fillStyle = 'rgba(45,42,38,.15)';
    g.fillRect(18, 62, 140, 6);
    g.fillStyle = s.hand.fatigue > 0.7 ? '#b24a2e' : '#5f7a4a';
    g.fillRect(18, 62, 140 * s.hand.fatigue, 6);
    g.fillStyle = 'rgba(45,42,38,.15)';
    g.fillRect(18, 72, 140, 6);
    g.fillStyle = s.hand.motion > 2 ? '#b24a2e' : '#3f6fb8';
    g.fillRect(18, 72, Math.min(140, 140 * (s.hand.motion / 6)), 6);

    if (toast) {
      toast.t -= dt;
      g.textAlign = 'center';
      g.font = tf(700, 18);
      g.fillStyle = `rgba(255,255,255,${Math.min(1, toast.t)})`;
      g.fillText(toast.text, w / 2, h * 0.12);
      if (toast.t <= 0) toast = null;
    }

    const away = s.away;
    if (away) {
      awayShown += dt;
      const cw = Math.min(420, w - 40);
      const cx = (w - cw) / 2;
      const cy = h * 0.3;
      g.fillStyle = 'rgba(239,233,221,.96)';
      g.fillRect(cx, cy, cw, 130);
      g.strokeStyle = INK;
      g.strokeRect(cx, cy, cw, 130);
      g.fillStyle = INK;
      g.textAlign = 'center';
      g.font = tf(700, 18);
      const hrs = away.seconds >= 3600 ? `${(away.seconds / 3600).toFixed(1)} h` : `${Math.round(away.seconds / 60)} min`;
      g.fillText(`While you were away (${hrs})`, w / 2, cy + 34);
      g.font = tf(500, 15);
      g.fillText(`${away.visits} visits · ${away.photos} motion cam photos`, w / 2, cy + 64);
      g.fillText(`+${Math.round(away.followers)} followers · +${Math.round(away.likes)} likes${away.dealsMissed ? ` · ${away.dealsMissed} deals missed` : ''}`, w / 2, cy + 90);
      if (awayShown > 6) {
        loop.dismissAway();
        awayShown = 0;
      }
    }

    if (helpOpen) {
      const lines = touchUi
        ? ['Hold the left half: hold out your hand. Move that thumb against the drift.', 'Camera key: raise the phone. Drag the right half to aim.', 'Shutter key to shoot; zoom marks to zoom; lower to put it down.', 'With the phone down, use Avian on its screen.']
        : ['Space: hold out / rest your hand.  WASD or arrows: steady it.  1-5: seed.', 'Right mouse (hold) or E: raise the phone. Mouse aims, wheel zooms, left click shoots.', 'With the phone down, the mouse uses Avian on its screen.', 'Esc: this help.'];
      g.fillStyle = 'rgba(239,233,221,.96)';
      g.fillRect(20, h - 30 - lines.length * 24 - 20, Math.min(680, w - 40), lines.length * 24 + 30);
      g.fillStyle = INK;
      g.textAlign = 'left';
      g.font = tf(500, 15);
      lines.forEach((l, i) => g.fillText(l, 36, h - 30 - (lines.length - i - 1) * 24 - 12));
    }
  }

  function tick(now: number): void {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const ev = loop.frame();
    if (input.takeMenu()) helpOpen = !helpOpen;
    const s = loop.state;

    // the phone: Avian while lowered
    const lowered = s.phone.raise <= 0 && !input.phoneRaised;
    app.setActive(lowered);
    phone.style.transform = lowered ? 'none' : `translateY(${phoneRect.h * 0.9}px) rotate(-8deg)`;
    phone.style.opacity = lowered ? '1' : '0';
    for (const e of input.takeAvian()) {
      if (e.type === 'wheel') app.wheel(e.dy);
      else if (e.type === 'down') app.pointerDown(e.x, e.y);
      else if (e.type === 'move') app.pointerMove(e.x, e.y);
      else app.pointerUp(e.x, e.y);
    }
    app.update(loop.model(), dt);
    for (const a of app.takeActions()) loop.act(a);

    if (ev.shots.length) {
      flash = 0.7;
      const p = s.roll.find((x) => x.id === ev.shots[ev.shots.length - 1]);
      if (p && !p.motionCam) {
        const name = p.species ? speciesById(p.species).name : 'Leaves';
        toast = { text: `${'★'.repeat(p.stars)}${'☆'.repeat(5 - p.stars)}  ${name}${p.tags.length ? `  ${p.tags.join(' · ')}` : ''}`, t: 2 };
      }
    }
    if (ev.flushed.length && !toast) toast = { text: 'Too much movement: it flew off', t: 1.5 };

    syncScene(s, now / 1000);
    renderer.render(scene, camera);
    drawHud(s, dt);
    raf = requestAnimationFrame(tick);
  }
  let raf = requestAnimationFrame(tick);

  // dev and test hooks
  (window as unknown as { __birds: unknown }).__birds = {
    loop,
    input,
    app,
    species: SPECIES.map((x) => x.id),
    stop() {
      cancelAnimationFrame(raf);
      unbind();
      unlife();
      loop.save();
    },
  };
}
