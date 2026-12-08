// Paper and cover, drawn once in code: cold-press sketchbook paper with tooth
// and fibres, and the sketchbook's linen-bound board. Also the SVG filters
// every page shares (graphite grain, watercolour wash, a print's soft edge).
import { rng } from './rand.ts';
import { svg } from './strokes.ts';

let paperUrl: string | null = null;
let coverUrl: string | null = null;

function canvas(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  try {
    return c.getContext('2d');
  } catch {
    return null;
  }
}

/** A tileable paper texture (data URL), or '' where canvases can't draw. */
export function paperTexture(): string {
  if (paperUrl !== null) return paperUrl;
  const S = 320;
  const g = canvas(S, S);
  if (!g) return (paperUrl = '');
  const r = rng('paper');
  const img = g.createImageData(S, S);
  // low-frequency tone (tileable: sums of whole-period sines) plus tooth
  const base = [244, 238, 225];
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * Math.PI * 2;
      const v = (y / S) * Math.PI * 2;
      const tone = Math.sin(u * 2 + 1.3) * Math.sin(v * 3 + 0.4) * 2.2 + Math.sin(u * 5 + v * 4) * 1.1;
      const tooth = (r() - 0.5) * 9 + (r() < 0.04 ? -7 * r() : 0);
      const i = (y * S + x) * 4;
      img.data[i] = base[0]! + tone + tooth;
      img.data[i + 1] = base[1]! + tone + tooth * 0.98;
      img.data[i + 2] = base[2]! + tone * 0.9 + tooth * 0.9;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // fibres: short faint curved hairs, wrapped so the tile repeats cleanly
  g.lineCap = 'round';
  for (let k = 0; k < 90; k++) {
    const x = r() * S;
    const y = r() * S;
    const a = r() * Math.PI * 2;
    const len = 4 + r() * 16;
    g.strokeStyle = r() < 0.5 ? 'rgba(150,130,100,0.10)' : 'rgba(255,255,250,0.35)';
    g.lineWidth = 0.6 + r() * 0.5;
    for (const [ox, oy] of [[0, 0], [-S, 0], [S, 0], [0, -S], [0, S]] as const) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + Math.cos(a + 0.6) * len * 0.5, y + oy + Math.sin(a + 0.6) * len * 0.5, x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      g.stroke();
    }
  }
  try {
    paperUrl = g.canvas.toDataURL('image/png');
  } catch {
    paperUrl = '';
  }
  return paperUrl;
}

/** The cover board: dark green linen weave (data URL). */
export function coverTexture(): string {
  if (coverUrl !== null) return coverUrl;
  const S = 128;
  const g = canvas(S, S);
  if (!g) return (coverUrl = '');
  const r = rng('cover');
  g.fillStyle = '#3d4a3f';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) {
    g.fillStyle = `rgba(${r() < 0.5 ? '255,255,240' : '10,20,10'},${0.04 + r() * 0.05})`;
    g.fillRect(0, y, S, 1);
  }
  for (let x = 0; x < S; x += 2) {
    g.fillStyle = `rgba(${r() < 0.5 ? '255,255,240' : '10,20,10'},${0.03 + r() * 0.05})`;
    g.fillRect(x, 0, 1, S);
  }
  for (let k = 0; k < 600; k++) {
    g.fillStyle = `rgba(0,0,0,${r() * 0.08})`;
    g.fillRect(r() * S, r() * S, 1, 1);
  }
  try {
    coverUrl = g.canvas.toDataURL('image/png');
  } catch {
    coverUrl = '';
  }
  return coverUrl;
}

/** The shared SVG <defs>: filters `bp-pencil`, `bp-pencil-soft`, `bp-wash`, `bp-rough`. Insert once per root. */
export function sharedDefs(): SVGElement {
  const root = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' });
  root.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
  root.innerHTML = `
<defs>
  <filter id="bp-pencil" x="-10%" y="-40%" width="120%" height="180%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="9" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.55" result="ga"/>
    <feComposite in="d" in2="ga" operator="in"/>
  </filter>
  <filter id="bp-pencil-soft" x="-10%" y="-40%" width="120%" height="180%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="2" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.9" numOctaves="1" seed="5" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.7" result="ga"/>
    <feComposite in="d" in2="ga" operator="in"/>
  </filter>
  <filter id="bp-wash" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.016" numOctaves="4" seed="7" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="30" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feGaussianBlur in="d" stdDeviation="1.1" result="b"/>
    <feMorphology in="b" operator="erode" radius="3.5" result="er"/>
    <feComposite in="b" in2="er" operator="out" result="rim"/>
    <feGaussianBlur in="rim" stdDeviation="1.3" result="rimb"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="3" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.8 1.15" result="ga"/>
    <feComposite in="b" in2="ga" operator="in" result="bg"/>
    <feMerge><feMergeNode in="bg"/><feMergeNode in="rimb"/></feMerge>
  </filter>
  <filter id="bp-wash-fine" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="12" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feGaussianBlur in="d" stdDeviation="0.5" result="b"/>
    <feMorphology in="b" operator="erode" radius="1.2" result="er"/>
    <feComposite in="b" in2="er" operator="out" result="rim"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.8 1.15" result="ga"/>
    <feComposite in="b" in2="ga" operator="in" result="bg"/>
    <feMerge><feMergeNode in="bg"/><feMergeNode in="rim"/></feMerge>
  </filter>
  <filter id="bp-rough" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="11" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
</defs>`;
  return root;
}
