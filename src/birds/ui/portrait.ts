// Pictures on the page: your best photo of a bird (printed and taped in) or a
// species drawing. Images arrive when they're ready (an ImageSource returns
// null until then), so each picture waits in a queue and is drawn on a later
// frame.
import type { ImageSource } from '../avian/model.ts';

export type Fit = 'cover' | 'contain';

interface Pending {
  canvas: HTMLCanvasElement;
  get: () => CanvasImageSource | null;
  fit: Fit;
  tries: number;
  /** Called once the picture is on the canvas (to take a placeholder away). */
  drawn?: () => void;
  /** Keep waiting for the picture however long it takes (a scene drawing that may come late). */
  patient?: boolean;
}

function imageSize(img: CanvasImageSource): [number, number] {
  const a = img as { naturalWidth?: number; videoWidth?: number; width?: number | { baseVal: { value: number } }; naturalHeight?: number; videoHeight?: number; height?: number | { baseVal: { value: number } } };
  const w = a.naturalWidth || a.videoWidth || (typeof a.width === 'number' ? a.width : a.width?.baseVal.value) || 0;
  const h = a.naturalHeight || a.videoHeight || (typeof a.height === 'number' ? a.height : a.height?.baseVal.value) || 0;
  return [w, h];
}

export class Pictures {
  private pending: Pending[] = [];

  private images: ImageSource;

  constructor(images: ImageSource) {
    this.images = images;
  }

  /** A canvas that will show the bird: its photo if there is one, otherwise the species drawing. */
  bird(photoId: string | null, speciesId: string, cls = ''): HTMLCanvasElement {
    const c = document.createElement('canvas');
    if (cls) c.className = cls;
    c.setAttribute('role', 'img');
    const images = this.images;
    if (photoId) {
      // a photo can be gone (deleted from the roll): fall back to the drawing after a while
      let n = 0;
      this.pending.push({
        canvas: c,
        fit: 'cover',
        tries: 0,
        get: () => images.photo(photoId) ?? (++n > 90 ? images.species(speciesId) : null),
      });
    } else {
      this.pending.push({ canvas: c, fit: 'contain', tries: 0, get: () => images.species(speciesId) });
    }
    return c;
  }

  /**
   * A canvas for any picture that may not be ready yet (the sanctuary's
   * drawings): drawn once `get` returns one; `drawn` runs then.
   */
  image(get: () => CanvasImageSource | null, fit: Fit = 'contain', drawn?: () => void, cls = ''): HTMLCanvasElement {
    const c = document.createElement('canvas');
    if (cls) c.className = cls;
    c.setAttribute('role', 'img');
    this.pending.push({ canvas: c, fit, tries: 0, get, drawn, patient: true });
    return c;
  }

  /** Try to draw what's waiting (call every frame; cheap when nothing is). */
  flush(): void {
    if (!this.pending.length) return;
    const keep: Pending[] = [];
    for (const p of this.pending) {
      // a picture on a page that isn't showing yet waits until it is
      if (!p.canvas.isConnected) {
        keep.push(p);
        continue;
      }
      const w = p.canvas.offsetWidth;
      const h = p.canvas.offsetHeight;
      if (!w || !h) {
        if (p.patient || ++p.tries < 600) keep.push(p);
        continue;
      }
      let img: CanvasImageSource | null = null;
      try {
        img = p.get();
      } catch {
        img = null;
      }
      if (!img) {
        keep.push(p);
        continue;
      }
      if (draw(p.canvas, img, w, h, p.fit)) p.drawn?.();
    }
    this.pending = keep;
  }

  /** Drop everything waiting (the pages it was for were thrown away). */
  forget(): void {
    this.pending = [];
  }

  get waiting(): number {
    return this.pending.length;
  }
}

function draw(c: HTMLCanvasElement, img: CanvasImageSource, w: number, h: number, fit: Fit): boolean {
  const dpr = Math.min(2, (globalThis as { devicePixelRatio?: number }).devicePixelRatio || 1);
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  let g: CanvasRenderingContext2D | null = null;
  try {
    g = c.getContext('2d');
  } catch {
    g = null;
  }
  if (!g) return false;
  const [iw, ih] = imageSize(img);
  if (!iw || !ih) return false;
  const s = fit === 'cover' ? Math.max(c.width / iw, c.height / ih) : Math.min(c.width / iw, c.height / ih) * 0.94;
  const dw = iw * s;
  const dh = ih * s;
  g.imageSmoothingQuality = 'high';
  if (fit === 'contain') {
    g.clearRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'multiply';
  }
  g.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  // a drawing made small loses its pencil to the paper: laid twice (multiplied),
  // its strokes keep their weight on the page while the paper stays paper
  if (fit === 'contain') g.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  g.globalCompositeOperation = 'source-over';
  if (fit === 'cover') {
    // a print, a little warm and soft at the edges
    const v = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.3, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.75);
    v.addColorStop(0, 'rgba(255,245,225,0)');
    v.addColorStop(1, 'rgba(120,90,50,0.16)');
    g.fillStyle = v;
    g.fillRect(0, 0, c.width, c.height);
  }
  return true;
}
