// The sketchbook renderer: two passes per picture.
//
// 1. The scene, with every mesh in a pencil material (prepare), into two
//    attachments: the pencil's transmittance (sRGB8, shade in alpha) and the
//    surface's view normal, depth and kind (half float).
// 2. One full-screen pass (post.ts): paper, contours, horizon, the unfinished
//    edge, and the phone's screen passed through crisp.
//
// The same two passes draw into a render target (the phone's viewfinder) and
// into photos (renderPhoto). Targets are kept per size; nothing is allocated
// per frame once a size has been seen.
import * as THREE from 'three';
import { createSketchTextures, PAPER_SIZE } from './textures.ts';
import {
  createShared, flowAxisFor, isSketchMaterial, makePencilMaterial, makeScreenMaterial,
  type SketchKind, type SketchMaterialData, type SketchShared,
} from './material.ts';
import { createPostMaterial } from './post.ts';
import { cappedDpr, evictOldest, paperTexelPixels, sizeKey, strokePixelScale } from './sizing.ts';

/** The camera layer the leaf-card depth pass draws (foliage meshes join it; nothing else should use it). */
export const PREPASS_LAYER = 30;

export interface SketchRendererOptions {
  /** DPR cap on desktop (default 2) and on phone-sized windows (default 1.5). */
  maxDpr?: number;
  maxDprPhone?: number;
  /** MSAA samples for the pencil pass (default 0: strokes and contours anti-alias themselves). */
  samples?: number;
  preserveDrawingBuffer?: boolean;
}

export interface SketchRenderOptions {
  /** Draw into this target instead of the canvas (the viewfinder). */
  target?: THREE.WebGLRenderTarget | null;
  /** Seconds; reserved (the drawing is deliberately still: no boiling). */
  time?: number;
  /** Draw the userData.screen meshes (default: on the canvas yes, into a target no). */
  screens?: boolean;
  /** 0..1, how much of the page's edge dissolves into strokes (default 1 on the canvas, 0.55 into a target). */
  vignette?: number;
  /** Device px per CSS px of pencil in a target (default 1; the canvas uses its DPR). */
  pixelScale?: number;
  /** Contour weight multiplier (default 1). */
  line?: number;
  /**
   * 0 … 1: the character's mood as colour. Low is a muted, greyer graphite
   * drawing with little colour; 1 (default) is full coloured pencil. The
   * phone's screen keeps its colour either way.
   */
  colour?: number;
  /**
   * A sponsor's mandated filter laid over the finished picture: 0 none
   * (default), 1 'Golden Hour Pro' (steeped in warm syrup, a light leak),
   * 2 'Vivid+' (oversaturated, punched), 3 'Throwback' (faded teal and cream,
   * milky blacks, dark rounded corners). Meant for the viewfinder and photos.
   */
  filter?: number;
}

export interface SketchRenderer {
  renderer: THREE.WebGLRenderer;
  /** CSS size and the window's DPR (capped inside). */
  setSize(w: number, h: number, dpr: number): void;
  /** The DPR actually drawn at. */
  readonly dpr: number;
  /**
   * Turn every mesh under `object` into pencil (idempotent). Kind: 'subject'
   * (birds, hands, phone: closest to hyperreal), 'yard' (looser, lighter with
   * distance) or 'far' (construction lines). Meshes with userData.screen are
   * drawn as the crisp lit screen instead. A mesh's own userData.sketchKind
   * (or the nearest ancestor's) wins over `kind`; userData.strokeAxis sets
   * the direction its strokes run (object space).
   */
  prepare(object: THREE.Object3D, kind?: SketchKind): void;
  render(scene: THREE.Scene, camera: THREE.Camera, opts?: SketchRenderOptions): void;
  /** A drawing of the scene as a w x h canvas (the camera's aspect is set to w/h for it). */
  renderPhoto(scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, opts?: SketchRenderOptions): HTMLCanvasElement;
  /** A render target fit for render({ target }) and for use as a map (sRGB, filtered). */
  createTarget(w: number, h: number): THREE.WebGLRenderTarget;
  /** Draw calls of the last render (scene pass + post). */
  readonly stats: { sceneCalls: number; triangles: number; passes: number };
  dispose(): void;
}

interface PassTargets {
  mrt: THREE.WebGLRenderTarget;
  w: number;
  h: number;
}

const CLEAR_COLOR = new Float32Array([1, 1, 1, 0]);
const CLEAR_INFO = new Float32Array([0, 0, 1000, 0]);
const SCREEN_SRC = Symbol('sketchScreen');

export function createSketchRenderer(canvas: HTMLCanvasElement, opts: SketchRendererOptions = {}): SketchRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;
  const gl = renderer.getContext() as WebGL2RenderingContext;

  const tex = createSketchTextures();
  const shared: SketchShared = createShared();
  shared.tSkPaper.value = tex.paper;
  shared.tSkNoise.value = tex.noise;

  const post = createPostMaterial();
  post.uniforms.tPaper.value = tex.paper;
  post.uniforms.tNoise.value = tex.noise;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quad = new THREE.Mesh(tri, post);
  quad.frustumCulled = false;
  const postScene = new THREE.Scene();
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const samples = opts.samples ?? 0;
  const targets = new Map<string, PassTargets>();
  const photoTargets = new Map<string, THREE.WebGLRenderTarget>();
  const converted = new WeakMap<THREE.Material, Map<string, THREE.Material>>();
  const screens: THREE.Mesh[] = [];
  const screenWasVisible: boolean[] = [];
  const ownMaterials = new Set<THREE.Material>();
  // leaf cards: a depth-only companion for each pencil foliage material (see render)
  const prepassOf = new WeakMap<THREE.Material, THREE.Material>();
  const prepassMeshes: THREE.Mesh[] = [];
  const prepassMain: THREE.Material[] = [];

  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  const drawSize = new THREE.Vector2();
  const tmpColor = new THREE.Color();
  const stats = { sceneCalls: 0, triangles: 0, passes: 0 };

  function passTargets(w: number, h: number): PassTargets {
    const key = sizeKey(w, h);
    let t = targets.get(key);
    if (t) {
      // keep it most recent
      targets.delete(key);
      targets.set(key, t);
      return t;
    }
    const mrt = new THREE.WebGLRenderTarget(w, h, {
      count: 2,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      samples,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    mrt.textures[0]!.colorSpace = THREE.SRGBColorSpace;
    mrt.textures[0]!.name = 'sketch.pencil';
    mrt.textures[1]!.type = THREE.HalfFloatType;
    mrt.textures[1]!.colorSpace = THREE.NoColorSpace;
    mrt.textures[1]!.name = 'sketch.info';
    t = { mrt, w, h };
    targets.set(key, t);
    for (const old of evictOldest(targets, 4)) old.mrt.dispose();
    return t;
  }

  function kindOf(o: THREE.Object3D, fallback: SketchKind): SketchKind {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) {
      const k = (p.userData as { sketchKind?: SketchKind }).sketchKind;
      if (k === 'subject' || k === 'yard' || k === 'far') return k;
    }
    return fallback;
  }

  function strokeAxisOf(o: THREE.Object3D): number[] | undefined {
    for (let a: THREE.Object3D | null = o; a; a = a.parent) {
      const v = (a.userData as { strokeAxis?: number[] }).strokeAxis;
      if (v) return v;
    }
    return undefined;
  }

  function convert(mesh: THREE.Mesh, src: THREE.Material, kind: SketchKind): THREE.Material {
    if (isSketchMaterial(src)) return src;
    const isScreen = (mesh.userData as { screen?: boolean }).screen === true;
    const axis = strokeAxisOf(mesh);
    // subjects follow their form; the yard is hatched on one diagonal like a sketch's background
    const flow = axis || kind === 'subject' ? flowAxisFor(mesh.geometry, axis) : null;
    const key = isScreen ? 'screen' : flow ? `${kind}:${flow.x.toFixed(3)},${flow.y.toFixed(3)},${flow.z.toFixed(3)}` : `${kind}:diagonal`;
    let byKey = converted.get(src);
    if (!byKey) {
      byKey = new Map();
      converted.set(src, byKey);
    }
    let m = byKey.get(key);
    if (!m) {
      // leaf cards: alpha-cut, two-sided, not a subject
      const foliage = kind !== 'subject' && src.alphaTest > 0 && src.side === THREE.DoubleSide;
      m = isScreen ? makeScreenMaterial(src, shared) : makePencilMaterial(src, kind, shared, flow, foliage);
      byKey.set(key, m);
      ownMaterials.add(m);
      if (foliage && !isScreen) {
        // the cards are cut out in a cheap depth pass first, so the pencil
        // shader runs once per leaf pixel instead of once per card layer
        const s = src as THREE.MeshStandardMaterial;
        const d = new THREE.MeshDepthMaterial({ map: s.map ?? null, alphaMap: s.alphaMap ?? null, alphaTest: src.alphaTest, side: src.side });
        d.opacity = src.opacity;
        d.colorWrite = false;
        // a hair farther back, so the pencil pass's own depth always passes
        d.polygonOffset = true;
        d.polygonOffsetFactor = 1;
        d.polygonOffsetUnits = 2;
        d.name = `${m.name}.prepass`;
        prepassOf.set(m, d);
        ownMaterials.add(d);
        m.depthWrite = false;
      }
    }
    return m;
  }

  function prepareMesh(mesh: THREE.Mesh, kind: SketchKind): void {
    const k = kindOf(mesh, kind);
    const isScreen = (mesh.userData as { screen?: boolean }).screen === true;
    if (Array.isArray(mesh.material)) {
      let changed = false;
      const mats = mesh.material.map((mm) => {
        const c = convert(mesh, mm, k);
        if (c !== mm) changed = true;
        return c;
      });
      if (changed) mesh.material = mats;
    } else if (mesh.material && !isSketchMaterial(mesh.material)) {
      mesh.material = convert(mesh, mesh.material, k);
    }
    if (!Array.isArray(mesh.material) && prepassOf.has(mesh.material)) mesh.layers.enable(PREPASS_LAYER);
    if (isScreen) {
      if (!(mesh.userData as Record<symbol, boolean>)[SCREEN_SRC]) {
        (mesh.userData as Record<symbol, boolean>)[SCREEN_SRC] = true;
        screens.push(mesh);
        screenWasVisible.push(true);
      }
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    } else if ((mesh.userData as { shadow?: boolean }).shadow !== false) {
      mesh.castShadow = k !== 'far';
      mesh.receiveShadow = true;
    }
  }

  function prepare(object: THREE.Object3D, kind: SketchKind = 'yard'): void {
    object.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) prepareMesh(o as THREE.Mesh, kind);
    });
  }

  // auto-prepare anything added to the scene unprepared (as 'yard'), without allocating
  let autoKind: SketchKind = 'yard';
  const autoVisit = (o: THREE.Object3D): void => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material;
    if (!Array.isArray(mat) && mesh.visible && prepassOf.has(mat)) prepassMeshes.push(mesh);
    if (Array.isArray(mat)) {
      for (let i = 0; i < mat.length; i++) {
        if (!isSketchMaterial(mat[i])) {
          prepareMesh(mesh, autoKind);
          return;
        }
      }
    } else if (!isSketchMaterial(mat)) {
      prepareMesh(mesh, autoKind);
    }
  };

  function setSize(w: number, h: number, windowDpr: number): void {
    cssW = Math.max(1, w);
    cssH = Math.max(1, h);
    dpr = cappedDpr(windowDpr, cssW, cssH, opts.maxDpr ?? 2, opts.maxDprPhone ?? 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(cssW, cssH, true);
  }

  function setScreens(on: boolean): void {
    for (let i = 0; i < screens.length; i++) {
      const s = screens[i]!;
      if (on) {
        s.visible = screenWasVisible[i]!;
      } else {
        screenWasVisible[i] = s.visible;
        s.visible = false;
      }
    }
  }

  function render(scene: THREE.Scene, camera: THREE.Camera, ro: SketchRenderOptions = {}): void {
    const target = ro.target ?? null;
    let w: number;
    let h: number;
    let px: number;
    if (target) {
      w = target.width;
      h = target.height;
      px = ro.pixelScale ?? 1;
    } else {
      renderer.getDrawingBufferSize(drawSize);
      w = drawSize.x;
      h = drawSize.y;
      px = strokePixelScale(dpr);
    }
    const t = passTargets(w, h);
    const showScreens = ro.screens ?? !target;

    // shared uniforms for this picture
    const paperPx = target ? Math.max(1, px * 0.9) : paperTexelPixels(dpr);
    shared.uSkPx.value = px;
    shared.uSkPaperScale.value = 1 / (PAPER_SIZE * paperPx);
    const pu = post.uniforms;
    pu.uPx.value = px;
    pu.uPaperScale.value = shared.uSkPaperScale.value;
    pu.uRes.value.set(w, h);
    pu.uVignette.value = ro.vignette ?? (target ? 0.55 : 1);
    shared.uSkRes.value.set(w, h);
    shared.uSkEdge.value = pu.uVignette.value;
    pu.uLine.value = ro.line ?? 1;
    pu.uColour.value = Math.min(1, Math.max(0, ro.colour ?? 1));
    pu.uFilter.value = Math.min(3, Math.max(0, Math.round(ro.filter ?? 0)));

    // 1. the pencil pass
    autoKind = 'yard';
    scene.traverse(autoVisit);
    if (!showScreens) setScreens(false);
    const bg = scene.background;
    scene.background = null;
    const autoClear = renderer.autoClear;
    renderer.getClearColor(tmpColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.info.reset();
    renderer.setRenderTarget(t.mrt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    gl.clearBufferfv(gl.COLOR, 0, CLEAR_COLOR);
    gl.clearBufferfv(gl.COLOR, 1, CLEAR_INFO);
    if (prepassMeshes.length) {
      // the leaf cards' depth first (alpha-cut, no colour): in the pencil pass
      // a leaf behind another fails the depth test before it is shaded
      for (let i = 0; i < prepassMeshes.length; i++) {
        const mesh = prepassMeshes[i]!;
        prepassMain[i] = mesh.material as THREE.Material;
        mesh.material = prepassOf.get(prepassMain[i]!)!;
      }
      const mask = camera.layers.mask;
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      camera.layers.set(PREPASS_LAYER);
      renderer.render(scene, camera);
      camera.layers.mask = mask;
      renderer.shadowMap.autoUpdate = shadows;
      for (let i = 0; i < prepassMeshes.length; i++) prepassMeshes[i]!.material = prepassMain[i]!;
      prepassMeshes.length = 0;
      prepassMain.length = 0;
    }
    renderer.render(scene, camera);
    stats.sceneCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    scene.background = bg;
    if (!showScreens) setScreens(true);

    // 2. the page
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.isPerspectiveCamera) {
      const th = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) / cam.zoom;
      pu.uTanHalf.value.set(th * cam.aspect, th);
      pu.uHorizon.value = 0.16;
    } else {
      pu.uHorizon.value = 0;
    }
    pu.uCamRot.value.setFromMatrix4(camera.matrixWorld);
    pu.tColor.value = t.mrt.textures[0]!;
    pu.tInfo.value = t.mrt.textures[1]!;
    renderer.setRenderTarget(target);
    renderer.render(postScene, postCam);
    stats.passes = 2;

    renderer.setClearColor(tmpColor, clearAlpha);
    renderer.autoClear = autoClear;
  }

  function createTarget(w: number, h: number): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    rt.texture.name = 'sketch.view';
    return rt;
  }

  function renderPhoto(scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, ro: SketchRenderOptions = {}): HTMLCanvasElement {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const key = sizeKey(w, h);
    let out = photoTargets.get(key);
    if (!out) {
      out = createTarget(w, h);
      photoTargets.set(key, out);
      for (const old of evictOldest(photoTargets, 2)) old.dispose();
    }
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = cam.isPerspectiveCamera ? cam.aspect : 0;
    if (cam.isPerspectiveCamera) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    render(scene, camera, {
      ...ro,
      target: out,
      screens: ro.screens ?? false,
      pixelScale: ro.pixelScale ?? Math.max(1, Math.min(w, h) / 620),
      vignette: ro.vignette ?? 0.8,
    });
    if (cam.isPerspectiveCamera) {
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
    }
    const buf = new Uint8Array(w * h * 4);
    renderer.readRenderTargetPixels(out, 0, 0, w, h, buf);
    renderer.setRenderTarget(null);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(w, h);
      const row = w * 4;
      for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row);
      ctx.putImageData(img, 0, 0);
    }
    return c;
  }

  function dispose(): void {
    for (const t of targets.values()) t.mrt.dispose();
    targets.clear();
    for (const t of photoTargets.values()) t.dispose();
    photoTargets.clear();
    for (const m of ownMaterials) m.dispose();
    ownMaterials.clear();
    post.dispose();
    tri.dispose();
    tex.dispose();
    renderer.dispose();
  }

  return {
    renderer,
    setSize,
    get dpr() {
      return dpr;
    },
    prepare,
    render,
    renderPhoto,
    createTarget,
    stats,
    dispose,
  };
}

/** The source material a pencil material was made from (for tools that want the original). */
export function sourceMaterial(m: THREE.Material): THREE.Material | undefined {
  return (m.userData as Partial<SketchMaterialData>).source;
}
