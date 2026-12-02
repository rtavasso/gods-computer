// Scene 1, God's room: a real-time three.js cutscene. The room, the door, God
// and Mom are glTF models built by blender/build.py; the director says where
// everything is at each moment; this file loads the models, applies each
// frame, runs the clock and the dialogue, and hands the picture to the
// dithering post-process.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BEATS, SHOTS, beatIndex, frameAt, nodeStates, type FrameState } from './director.ts';
import { drawUi } from './dialogue.ts';
import { createBuf, type PixBuf } from './pixbuf.ts';
import { createPost, type Post } from './post.ts';
import { HEMI, LIGHTS, SCREEN } from './rig.ts';
import { LINES, TYPE_SPEED } from './script.ts';
import { createSfx, syllableStarts, type Sfx } from './voice.ts';
import { drawPage } from './webpage.ts';

export interface RoomOptions {
  monitor: HTMLCanvasElement;
  shot?: string | null;
}

export interface Room {
  /** Plays scene 1; resolves when the monitor fills the screen at the end of the zoom. With a shot, renders that frozen moment and resolves. */
  playOpening(): Promise<void>;
  dispose(): void;
}

const MONITOR_W = 320;
const MONITOR_H = 240;

interface Rig {
  /** Every named node the director moves, with its rest pose. */
  nodes: Map<string, { node: THREE.Object3D; rest: THREE.Quaternion; y: number }>;
  mom: THREE.Object3D | null;
  wings: { node: THREE.Object3D; axis: THREE.Vector3; phase: number }[];
  screen: THREE.Mesh | null;
  gap: THREE.Mesh | null;
  gapColor: THREE.Color;
}

const MOVED = [
  'Door', 'Lock', 'God', 'Torso', 'Head', 'ArmL', 'ArmR', 'ForearmL', 'ForearmR', 'Mom', 'Core',
  'RingA', 'RingB', 'RingC', 'Rays', 'Orrery', 'Accretion', 'LavaBlob0', 'LavaBlob1', 'LavaBlob2',
];

/** Make a canvas-backed texture that samples as hard pixels. */
function pixelTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

function canvasFor(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; buf: PixBuf } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d'), buf: createBuf(w, h) };
}

function flush(c: { ctx: CanvasRenderingContext2D | null; buf: PixBuf }): void {
  if (!c.ctx) return;
  const img = new ImageData(c.buf.data as Uint8ClampedArray<ArrayBuffer>, c.buf.w, c.buf.h);
  c.ctx.putImageData(img, 0, 0);
}

/** Swap glTF's PBR materials for the 90s look: flat-shaded Lambert, and unlit for anything named glow_. */
function restyle(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material as THREE.MeshStandardMaterial;
    if (Array.isArray(src)) return;
    if (src.map) {
      src.map.minFilter = THREE.NearestFilter;
      src.map.magFilter = THREE.NearestFilter;
      src.map.generateMipmaps = false;
      src.map.needsUpdate = true;
    }
    const common = {
      color: src.color.clone(),
      map: src.map,
      transparent: src.transparent,
      opacity: src.opacity,
      side: src.transparent ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: !src.transparent,
    };
    const glow = src.name.startsWith('glow_');
    const next = glow ? new THREE.MeshBasicMaterial(common) : new THREE.MeshLambertMaterial({ ...common, flatShading: true });
    next.name = src.name;
    mesh.material = next;
    src.dispose();
  });
}

function findRig(scene: THREE.Object3D): Rig {
  const get = (n: string): THREE.Object3D | null => scene.getObjectByName(n) ?? null;
  const rig: Rig = {
    nodes: new Map(),
    mom: get('Mom'),
    wings: [],
    screen: (get('MonitorScreen') as THREE.Mesh | null) ?? null,
    gap: (get('DoorGap') as THREE.Mesh | null) ?? null,
    gapColor: new THREE.Color(),
  };
  for (const n of MOVED) {
    const o = get(n);
    if (o) rig.nodes.set(n, { node: o, rest: o.quaternion.clone(), y: o.position.y });
    else console.warn(`[room] model node "${n}" is missing`);
  }
  for (let k = 0; k < 6; k++) {
    const o = get(`Wing${k}`);
    if (!o || !rig.mom) continue;
    // the flap hinge: in the wing's plane, across the wing's direction
    const box = new THREE.Box3().setFromObject(o);
    const c = box.getCenter(new THREE.Vector3());
    rig.mom.updateMatrixWorld(true);
    const local = rig.mom.worldToLocal(c.clone());
    local.x = 0;
    const dir = local.normalize();
    const axis = new THREE.Vector3(0, dir.z, -dir.y).normalize();
    rig.wings.push({ node: o, axis, phase: k * 0.9 });
  }
  if (rig.gap) {
    const m = rig.gap.material as THREE.MeshBasicMaterial;
    rig.gapColor.copy(m.color);
  }
  return rig;
}

/** Give the monitor glass UVs from its own shape, so the live canvas maps upright whatever the export did. */
function screenUvs(mesh: THREE.Mesh): void {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const v = new THREE.Vector3();
  const [cx, cy] = SCREEN.center;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[i * 2] = (v.x - (cx - SCREEN.w / 2)) / SCREEN.w;
    uv[i * 2 + 1] = (v.y - (cy - SCREEN.h / 2)) / SCREEN.h;
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function mountRoom(host: HTMLElement, opts: RoomOptions): Room {
  const shotName = opts.shot ?? null;
  const shot = shotName ? (SHOTS[shotName] ?? null) : null;
  const frozen = shotName !== null;

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: false,
    preserveDrawingBuffer: frozen,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.NoToneMapping;
  const el = renderer.domElement;
  el.style.display = 'block';
  el.style.width = '100%';
  el.style.height = '100%';
  el.style.imageRendering = 'pixelated';
  el.style.touchAction = 'manipulation';
  el.style.cursor = 'default';
  host.appendChild(el);

  const post: Post = createPost(renderer);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07060d');
  const camera = new THREE.PerspectiveCamera(50, 1, 0.03, 40);

  // lights
  scene.add(new THREE.HemisphereLight(HEMI.sky, HEMI.ground, HEMI.intensity));
  const lights = new Map<string, { light: THREE.PointLight | THREE.DirectionalLight; base: number }>();
  for (const def of LIGHTS) {
    let light: THREE.PointLight | THREE.DirectionalLight;
    if (def.type === 'point') light = new THREE.PointLight(def.color, def.intensity, 0, 2);
    else {
      const d = new THREE.DirectionalLight(def.color, def.intensity);
      const tgt = def.target ?? [0, 0, 0];
      d.target.position.set(tgt[0], tgt[1], tgt[2]);
      scene.add(d.target);
      light = d;
    }
    light.position.set(def.pos[0], def.pos[1], def.pos[2]);
    scene.add(light);
    lights.set(def.name, { light, base: def.intensity });
  }

  // 2D layers: the full-screen page, the dialogue layer (both at the internal resolution) and the monitor's page
  let pageLayer = canvasFor(2, 2);
  let uiLayer = canvasFor(2, 2);
  let pageTex = pixelTexture(pageLayer.canvas, false);
  let uiTex = pixelTexture(uiLayer.canvas, false);
  const monitorLayer = canvasFor(MONITOR_W, MONITOR_H);
  const monitorPageTex = pixelTexture(monitorLayer.canvas, true);
  const fieldTex = new THREE.CanvasTexture(opts.monitor);
  fieldTex.colorSpace = THREE.SRGBColorSpace;
  fieldTex.minFilter = THREE.LinearFilter;
  fieldTex.magFilter = THREE.LinearFilter;
  fieldTex.generateMipmaps = false;
  const screenMat = new THREE.MeshBasicMaterial({ map: monitorPageTex });

  let rig: Rig | null = null;
  let disposed = false;
  let aspect = 1;

  function resize(): void {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cssW = Math.max(1, host.clientWidth || window.innerWidth);
    const cssH = Math.max(1, host.clientHeight || window.innerHeight);
    const devW = Math.round(cssW * dpr);
    const devH = Math.round(cssH * dpr);
    renderer.setSize(devW, devH, false);
    post.resize(devW, devH);
    aspect = post.low.w / post.low.h;
    camera.aspect = aspect;
    if (pageLayer.buf.w !== post.low.w || pageLayer.buf.h !== post.low.h) {
      pageTex.dispose();
      uiTex.dispose();
      pageLayer = canvasFor(post.low.w, post.low.h);
      uiLayer = canvasFor(post.low.w, post.low.h);
      pageTex = pixelTexture(pageLayer.canvas, false);
      uiTex = pixelTexture(uiLayer.canvas, false);
    }
  }
  resize();

  function fieldCrop(): void {
    const fw = opts.monitor.width || 1;
    const fh = opts.monitor.height || 1;
    const fa = fw / fh;
    const sa = SCREEN.w / SCREEN.h;
    if (fa > sa) {
      fieldTex.repeat.set(sa / fa, 1);
      fieldTex.offset.set((1 - sa / fa) / 2, 0);
    } else {
      fieldTex.repeat.set(1, fa / sa);
      fieldTex.offset.set(0, (1 - fa / sa) / 2);
    }
  }

  // ------------------------------------------------------------ applying a frame

  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const lookAt = new THREE.Vector3();


  function apply(f: FrameState, ambient: number, ui: { chars: number; waiting: boolean; time: number }): void {
    // camera
    camera.position.set(f.cam.pos[0], f.cam.pos[1], f.cam.pos[2]);
    camera.up.set(0, 1, 0);
    lookAt.set(f.cam.look[0], f.cam.look[1], f.cam.look[2]);
    camera.lookAt(lookAt);
    if (f.cam.roll) camera.rotateZ(f.cam.roll);
    camera.fov = f.cam.fov;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    // lights
    for (const [name, l] of lights) l.light.intensity = l.base * (f.lights[name] ?? 1);
    const mon = lights.get('monitor');
    if (mon) mon.light.color.set(f.monitorTint);

    if (rig) {
      const states = nodeStates(f, ambient);
      for (const [name, st] of Object.entries(states)) {
        const n = rig.nodes.get(name);
        if (!n) continue;
        if (st.rot) {
          tmpE.set(st.rot[0], st.rot[1], st.rot[2], 'XYZ');
          tmpQ.setFromEuler(tmpE);
          n.node.quaternion.copy(n.rest).multiply(tmpQ);
        }
        if (st.pos) n.node.position.set(st.pos[0], st.pos[1], st.pos[2]);
        if (st.dy !== undefined) n.node.position.y = n.y + st.dy;
        if (st.visible !== undefined) n.node.visible = st.visible;
      }
      for (const w of rig.wings) w.node.quaternion.setFromAxisAngle(w.axis, 0.22 * Math.sin(ambient * 2.2 + w.phase));
      if (rig.gap) {
        const g = f.lights.gap ?? 0;
        rig.gap.visible = g > 0.01;
        (rig.gap.material as THREE.MeshBasicMaterial).color.copy(rig.gapColor).multiplyScalar(g);
      }
      // the monitor shows the page or the live field
      if (rig.screen) {
        if (f.monitor === 'page') {
          drawPage(monitorLayer.buf, f.pageT, f.pageClose);
          flush(monitorLayer);
          monitorPageTex.needsUpdate = true;
          screenMat.map = monitorPageTex;
          screenMat.color.setScalar(1);
        } else {
          fieldCrop();
          fieldTex.needsUpdate = true;
          screenMat.map = fieldTex;
          // a CRT reads brighter in a dark room; ease back to the field's own levels as we zoom in
          screenMat.color.setScalar(1 + 0.9 * (1 - f.endMix) * (f.name === 'zoom' ? Math.max(0, 1 - f.t / 4.3) : 1));
        }
      }
    }

    // full-screen page and dialogue layer
    if (f.pageMix > 0) {
      drawPage(pageLayer.buf, f.pageT, f.pageClose);
      flush(pageLayer);
      pageTex.needsUpdate = true;
    }
    drawUi(uiLayer.buf, { rise: f.box.rise, line: f.box.line, chars: ui.chars, waiting: ui.waiting, time: ui.time }, f.title);
    flush(uiLayer);
    uiTex.needsUpdate = true;
    if (f.endMix > 0) fieldTex.needsUpdate = true;
  }

  function draw(f: FrameState): void {
    if (f.pageMix < 1) {
      renderer.setRenderTarget(post.sceneTarget);
      renderer.render(scene, camera);
    }
    post.render({ pageMix: f.pageMix, endMix: f.endMix, page: pageTex, ui: uiTex, field: fieldTex });
  }

  // ------------------------------------------------------------ loading

  const loader = new GLTFLoader();
  const base = new URL('./models/', document.baseURI).href;
  const loaded: Promise<void> = Promise.all(
    ['room', 'door', 'god', 'mom'].map((n) => loader.loadAsync(`${base}${n}.glb`).then((g) => g.scene)),
  ).then((roots) => {
    if (disposed) return;
    for (const r of roots) {
      restyle(r);
      scene.add(r);
    }
    scene.updateMatrixWorld(true);
    rig = findRig(scene);
    if (rig.screen) {
      screenUvs(rig.screen);
      rig.screen.material = screenMat;
    }
  });

  // ------------------------------------------------------------ the clock and the dialogue

  const sfx: Sfx = createSfx();
  let beat = 0;
  let beatT = 0;
  let clock = 0;
  let lineChars = 0;
  let lineDoneAt = -1;
  let advanced = false;
  let raf = 0;
  let finish: (() => void) | null = null;

  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (!frozen && activation?.hasBeenActive) sfx.unlock();

  function lineText(): string | null {
    const b = BEATS[beat];
    if (!b || b.line === undefined) return null;
    return LINES[b.line]?.text ?? null;
  }

  function onAdvance(): void {
    if (frozen) return;
    sfx.unlock();
    const txt = lineText();
    if (txt === null || advanced) return;
    const n = [...txt].length;
    if (lineChars < n) {
      lineChars = n;
      lineDoneAt = clock;
      return;
    }
    if (clock - lineDoneAt < 0.2) return;
    advanced = true;
  }
  const onPointer = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    onAdvance();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!e.repeat) onAdvance();
    }
  };
  const ro = new ResizeObserver(() => {
    resize();
    if (frozen) renderShot();
  });
  ro.observe(host);

  function typeStart(): number {
    const prev = BEATS[beat - 1];
    return prev?.line !== undefined ? 0.12 : 0.35;
  }

  function step(dt: number): boolean {
    const b = BEATS[beat];
    if (!b) return false;
    const prevT = beatT;
    beatT += dt;
    clock += dt;
    for (const s of b.sounds ?? []) if (s.t > prevT && s.t <= beatT) sfx.play(s.s);
    if (b.line !== undefined) {
      const line = LINES[b.line];
      if (line) {
        const chars = [...line.text];
        const target = Math.max(0, Math.floor((beatT - typeStart()) * TYPE_SPEED[line.speaker]));
        const syl = syllableStarts(line.text);
        while (lineChars < Math.min(target, chars.length)) {
          const s = syl[lineChars];
          if (s) sfx.syllable(line.speaker, s, /\?/.test(line.text.slice(lineChars, lineChars + 12)), b.line === 0);
          lineChars++;
          if (lineChars >= chars.length) lineDoneAt = clock;
        }
      }
    }
    const done = beatT >= b.dur && (b.line === undefined || advanced);
    if (done) {
      beat++;
      beatT = 0;
      lineChars = 0;
      lineDoneAt = -1;
      advanced = false;
    }
    return beat < BEATS.length;
  }

  function tick(prev: number, now: number): void {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
    const running = step(dt);
    if (!running) {
      // hold the last frame: the field fills the screen
      const last = BEATS.length - 1;
      const lb = BEATS[last];
      const f = frameAt(last, lb ? lb.dur : 0, aspect);
      apply(f, clock, { chars: 0, waiting: false, time: clock });
      draw(f);
      finish?.();
      finish = null;
      return;
    }
    const f = frameAt(beat, beatT, aspect);
    const txt = lineText();
    const n = txt ? [...txt].length : 0;
    apply(f, clock, { chars: lineChars, waiting: txt !== null && lineChars >= n && !advanced, time: clock });
    draw(f);
    raf = requestAnimationFrame((t) => tick(now, t));
  }

  function renderShot(): void {
    if (!rig || !shot) return;
    const i = beatIndex(shot.beat);
    const f = frameAt(i, shot.t, aspect);
    const line = f.box.line === null ? null : LINES[f.box.line];
    apply(f, 1.0 + shot.t, { chars: line ? [...line.text].length : 0, waiting: false, time: 0 });
    draw(f);
  }

  return {
    async playOpening() {
      await loaded;
      if (disposed) return;
      if (frozen) {
        if (!shot) console.warn(`[room] unknown shot "${shotName}"; known: ${Object.keys(SHOTS).join(', ')}`);
        renderShot();
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        return;
      }
      host.addEventListener('pointerdown', onPointer);
      window.addEventListener('keydown', onKey);
      await new Promise<void>((resolve) => {
        finish = resolve;
        const t0 = performance.now();
        raf = requestAnimationFrame((t) => tick(t0, t));
      });
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      host.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
      sfx.dispose();
      post.dispose();
      pageTex.dispose();
      uiTex.dispose();
      monitorPageTex.dispose();
      fieldTex.dispose();
      screenMat.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat.dispose();
      });
      renderer.dispose();
      el.remove();
      finish?.();
      finish = null;
    },
  };
}
