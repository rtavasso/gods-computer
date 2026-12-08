// Drawing primitives shared by every Avian screen: shapes, cards, photos,
// avatars, stars, chips, buttons and the wordmark.

import type { AvatarSpec, BrandMotif } from './content.ts';
import type { ImageSource, Stars } from './model.ts';
import { icon, type Ctx, type IconName } from './icons.ts';
import type { TextKit } from './text.ts';
import { C, mf, tf } from './theme.ts';

/** What a screen draws with. */
export interface G {
  ctx: Ctx;
  text: TextKit;
  images: ImageSource;
  /** App time in seconds (for animation). */
  t: number;
  /** Call when a placeholder was drawn for an image that isn't ready. */
  missing(): void;
  /** Call from a draw that animates by itself (a pulse): asks for another frame. */
  tick(): void;
}

export function rrectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | [number, number, number, number]): void {
  const [a, b, c, d] = typeof r === 'number' ? [r, r, r, r] : r;
  const m = Math.min(w, h) / 2;
  const tl = Math.min(a, m);
  const tr = Math.min(b, m);
  const br = Math.min(c, m);
  const bl = Math.min(d, m);
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

export function fillRR(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | [number, number, number, number], color: string | CanvasGradient): void {
  ctx.beginPath();
  rrectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}

export function strokeRR(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, color: string, lw = 1): void {
  ctx.beginPath();
  rrectPath(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, r);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.stroke();
}

/** A raised card: soft shadow, warm fill, hairline edge. */
export function card(ctx: Ctx, x: number, y: number, w: number, h: number, r = 18, fill: string = C.card): void {
  ctx.save();
  ctx.shadowColor = C.shadow;
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  fillRR(ctx, x, y, w, h, r, fill);
  ctx.restore();
  strokeRR(ctx, x, y, w, h, r, 'rgba(120, 100, 60, 0.12)', 1);
}

export function sourceSize(img: CanvasImageSource): { w: number; h: number } {
  const a = img as unknown as { naturalWidth?: number; naturalHeight?: number; videoWidth?: number; videoHeight?: number; displayWidth?: number; displayHeight?: number; width?: number | { baseVal: { value: number } }; height?: number | { baseVal: { value: number } } };
  if (a.naturalWidth) return { w: a.naturalWidth, h: a.naturalHeight ?? 1 };
  if (a.videoWidth) return { w: a.videoWidth, h: a.videoHeight ?? 1 };
  if (a.displayWidth) return { w: a.displayWidth, h: a.displayHeight ?? 1 };
  const w = typeof a.width === 'number' ? a.width : a.width?.baseVal.value ?? 1;
  const h = typeof a.height === 'number' ? a.height : a.height?.baseVal.value ?? 1;
  return { w: w || 1, h: h || 1 };
}

/** Draw an image to cover a box (centre crop), clipped to a rounded rect. Returns false if it drew a placeholder. */
export function photo(g: G, img: CanvasImageSource | null, x: number, y: number, w: number, h: number, r: number | [number, number, number, number] = 0): boolean {
  const { ctx } = g;
  ctx.save();
  ctx.beginPath();
  rrectPath(ctx, x, y, w, h, r);
  ctx.clip();
  if (img) {
    const s = sourceSize(img);
    const k = Math.max(w / s.w, h / s.h);
    const dw = s.w * k;
    const dh = s.h * k;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    placeholder(g, x, y, w, h);
    g.missing();
  }
  ctx.restore();
  return !!img;
}

/** Soft paper with a slow pencil shimmer while a drawing isn't ready. */
export function placeholder(g: G, x: number, y: number, w: number, h: number): void {
  const { ctx } = g;
  ctx.fillStyle = '#eee6d6';
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const phase = (g.t * 0.6) % 1;
  const gx = x - w + phase * w * 3;
  const grad = ctx.createLinearGradient(gx, y, gx + w, y + h);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, 'rgba(255,253,246,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(120, 100, 70, 0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -h; i < w; i += 9) {
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h * 0.6, y);
  }
  ctx.stroke();
  ctx.restore();
}

/** A drawn avatar in a circle of diameter d at (x, y). */
export function avatar(ctx: Ctx, spec: AvatarSpec, x: number, y: number, d: number, ring?: string): void {
  const r = d / 2;
  const cx = x + r;
  const cy = y + r;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = spec.bg;
  ctx.fill();
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(spec.tilt);
  if (spec.flip) ctx.scale(-1, 1);
  const s = d / 40;
  ctx.scale(s, s);
  motif(ctx, spec);
  ctx.restore();
  if (ring) {
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.6, 0, Math.PI * 2);
    ctx.strokeStyle = ring;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function motif(ctx: Ctx, a: AvatarSpec): void {
  const { fg, accent, bg } = a;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (a.motif) {
    case 'bird': {
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(-1, 8, 13, 11, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(5, -6, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(12.4, -7.6);
      ctx.lineTo(18, -5.2);
      ctx.lineTo(12.2, -3.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(7.6, -7.4, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1d1d1b';
      ctx.beginPath();
      ctx.arc(7.9, -7.3, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = bg;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.quadraticCurveTo(-2, 0, 4, 8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case 'leaf': {
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-13, 14);
      ctx.bezierCurveTo(-15, -2, -4, -13, 14, -14);
      ctx.bezierCurveTo(14, 4, 4, 15, -13, 14);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, 14);
      ctx.bezierCurveTo(-5, 6, 3, -2, 10, -10);
      ctx.stroke();
      break;
    }
    case 'sun': {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 2, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-22, 22);
      ctx.lineTo(-22, 9);
      ctx.quadraticCurveTo(-8, 1, 4, 10);
      ctx.quadraticCurveTo(12, 5, 22, 9);
      ctx.lineTo(22, 22);
      ctx.fill();
      break;
    }
    case 'feather': {
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(12, -15);
      ctx.bezierCurveTo(1, -14, -8, -5, -9, 9);
      ctx.lineTo(-8, 10);
      ctx.bezierCurveTo(5, 9, 12, -1, 12, -15);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-14, 16);
      ctx.lineTo(7, -7);
      ctx.stroke();
      break;
    }
    case 'mushroom': {
      ctx.fillStyle = '#f2ead8';
      ctx.beginPath();
      ctx.moveTo(-4, 1);
      ctx.lineTo(-5, 15);
      ctx.quadraticCurveTo(0, 17, 5, 15);
      ctx.lineTo(4, 1);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-15, 3);
      ctx.bezierCurveTo(-14, -12, 14, -12, 15, 3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bg;
      for (const [px, py, pr] of [[-7, -3, 2.2], [2, -6, 2.6], [8, -1, 1.8]] as const) {
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = fg;
      ctx.fillRect(-22, 15, 44, 10);
      break;
    }
    case 'egg': {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.ellipse(0, 2, 10, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fg;
      for (const [px, py, pr] of [[-4, -4, 1.6], [3, -1, 1.2], [-1, 6, 1.8], [5, 7, 1.1], [-5, 3, 1]] as const) {
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'mountain': {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(9, -9, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-22, 20);
      ctx.lineTo(-6, -6);
      ctx.lineTo(4, 8);
      ctx.lineTo(10, 0);
      ctx.lineTo(22, 20);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(-10, 0.5);
      ctx.lineTo(-6, -1);
      ctx.lineTo(-3, 1);
      ctx.lineTo(-1.6, 0.6);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'flower': {
      ctx.fillStyle = accent;
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath();
        ctx.ellipse(0, -8, 4.4, 7.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'moon': {
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-2, 1, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(4, -3, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(10, 8, 1.6, 0, Math.PI * 2);
      ctx.arc(13, -10, 1.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'binoculars': {
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-7, 4, 7, 0, Math.PI * 2);
      ctx.arc(7, 4, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-9, -9, 6, 12);
      ctx.fillRect(3, -9, 6, 12);
      ctx.fillRect(-3, -4, 6, 5);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(-7, 4, 3.6, 0, Math.PI * 2);
      ctx.arc(7, 4, 3.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'hand': {
      // An open palm from below with a small bird standing on it.
      ctx.fillStyle = '#f1cfae';
      ctx.beginPath();
      ctx.moveTo(-17, 6);
      ctx.bezierCurveTo(-14, 16, -6, 21, 3, 21);
      ctx.bezierCurveTo(11, 21, 17, 15, 18, 6);
      ctx.lineTo(20, 1);
      ctx.quadraticCurveTo(21, -1.5, 18.6, -1);
      ctx.lineTo(14, 4.6);
      ctx.bezierCurveTo(4, 8, -8, 8, -17, 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#c99a74';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(-1, -2, 8, 6.4, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(5, -8.4, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-15, 2.6);
      ctx.lineTo(-7.4, 3.4);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(9, -9.6);
      ctx.lineTo(12.6, -8.2);
      ctx.lineTo(9, -7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(6.4, -9.4, 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7a5a3a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-2, 4);
      ctx.lineTo(-2.6, 7);
      ctx.moveTo(1.4, 4);
      ctx.lineTo(1.6, 7);
      ctx.stroke();
      break;
    }
  }
}

/** A brand's logo badge: rounded square in the brand colour with its motif. */
export function brandBadge(ctx: Ctx, motifName: BrandMotif, color: string, x: number, y: number, d: number): void {
  ctx.save();
  ctx.beginPath();
  rrectPath(ctx, x, y, d, d, d * 0.3);
  ctx.fillStyle = color;
  ctx.fill();
  const lighten = 'rgba(255,255,255,0.14)';
  ctx.clip();
  ctx.fillStyle = lighten;
  ctx.beginPath();
  ctx.arc(x + d * 0.2, y + d * 0.1, d * 0.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const map: Record<BrandMotif, IconName> = {
    seed: 'seed', lens: 'lens', mountain: 'leaf', bean: 'seed', house: 'birdhouse', feather: 'feather', leaf: 'leaf', sun: 'sparkle', drop: 'bath',
    watch: 'watch', can: 'can', filter: 'filter', megaphone: 'megaphone',
  };
  const s = d * 0.56;
  if (motifName === 'mountain') {
    ctx.save();
    ctx.translate(x + d / 2, y + d / 2);
    ctx.scale(d / 40, d / 40);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(-12, 8);
    ctx.lineTo(-3, -7);
    ctx.lineTo(2, 0);
    ctx.lineTo(6, -4);
    ctx.lineTo(13, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
  if (motifName === 'bean') {
    ctx.save();
    ctx.translate(x + d / 2, y + d / 2);
    ctx.rotate(0.6);
    ctx.scale(d / 40, d / 40);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.bezierCurveTo(-3.5, -4, 3.5, 4, 0, 10);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const fillIcons = motifName === 'seed' || motifName === 'feather' || motifName === 'leaf' || motifName === 'sun' || motifName === 'watch' || motifName === 'can' || motifName === 'megaphone';
  icon(ctx, map[motifName], x + (d - s) / 2, y + (d - s) / 2, s, '#fff', { fill: fillIcons, knock: color, weight: 2.2 });
}

/** A row of n stars (filled up to `stars`). Returns the width used. */
export function starRow(ctx: Ctx, stars: Stars | number, x: number, y: number, size: number, opts: { max?: number; on?: string; off?: string; gap?: number } = {}): number {
  const max = opts.max ?? 5;
  const gap = opts.gap ?? size * 0.08;
  for (let i = 0; i < max; i++) {
    const on = i < stars;
    icon(ctx, 'star', x + i * (size + gap), y, size, on ? (opts.on ?? C.gold) : (opts.off ?? 'rgba(120,110,90,0.28)'), { fill: true, weight: 1.2 });
  }
  return max * size + (max - 1) * gap;
}

/** A pill-shaped chip with optional leading icon. Returns its width. */
export function chip(g: G, label: string, x: number, y: number, opts: { h?: number; bg: string; fg: string; font?: string; icon?: IconName; iconFill?: boolean; padX?: number; border?: string }): number {
  const { ctx } = g;
  const h = opts.h ?? 24;
  const font = opts.font ?? tf(700, 11.5);
  const padX = opts.padX ?? 9;
  const iw = opts.icon ? h * 0.58 : 0;
  const gap = opts.icon ? 4 : 0;
  const tw = g.text.width(label, font);
  const w = padX * 2 + iw + gap + tw;
  fillRR(ctx, x, y, w, h, h / 2, opts.bg);
  if (opts.border) strokeRR(ctx, x, y, w, h, h / 2, opts.border, 1);
  if (opts.icon) icon(ctx, opts.icon, x + padX, y + (h - iw) / 2, iw, opts.fg, { fill: opts.iconFill, weight: 2.3 });
  ctx.font = font;
  ctx.fillStyle = opts.fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + padX + iw + gap, y + h / 2 + 0.5);
  return w;
}

export function chipWidth(g: G, label: string, opts: { h?: number; font?: string; icon?: boolean; padX?: number }): number {
  const h = opts.h ?? 24;
  const font = opts.font ?? tf(700, 11.5);
  const padX = opts.padX ?? 9;
  return padX * 2 + (opts.icon ? h * 0.58 + 4 : 0) + g.text.width(label, font);
}

export type ButtonStyle = 'primary' | 'accent' | 'ghost' | 'quiet' | 'disabled' | 'done' | 'dark' | 'danger';

/** A drawn button. */
export function button(g: G, label: string, x: number, y: number, w: number, h: number, style: ButtonStyle, opts: { icon?: IconName; font?: string; pressed?: boolean; sub?: string } = {}): void {
  const { ctx } = g;
  const r = h / 2;
  const pal: Record<ButtonStyle, { bg: string; fg: string; border?: string }> = {
    primary: { bg: C.moss, fg: '#fff' },
    accent: { bg: C.ember, fg: '#fff' },
    dark: { bg: C.ink, fg: '#fff' },
    danger: { bg: C.danger, fg: '#fff' },
    ghost: { bg: 'rgba(0,0,0,0)', fg: C.ink, border: C.line },
    quiet: { bg: C.bgDeep, fg: C.ink },
    disabled: { bg: '#ebe5d8', fg: C.ink3 },
    done: { bg: C.mossSoft, fg: C.moss },
  };
  const p = pal[style];
  ctx.save();
  if (opts.pressed) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(0.96, 0.96);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }
  if (style === 'primary' || style === 'accent' || style === 'dark' || style === 'danger') {
    ctx.save();
    ctx.shadowColor = style === 'accent' ? 'rgba(200, 80, 40, 0.28)' : 'rgba(30, 60, 40, 0.25)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    fillRR(ctx, x, y, w, h, r, p.bg);
    ctx.restore();
    // A faint top highlight gives the button some body.
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0.16)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0)');
    fillRR(ctx, x, y, w, h, r, grad);
  } else {
    fillRR(ctx, x, y, w, h, r, p.bg);
  }
  if (p.border) strokeRR(ctx, x, y, w, h, r, p.border, 1.2);
  if (opts.pressed) fillRR(ctx, x, y, w, h, r, 'rgba(0,0,0,0.08)');
  const font = opts.font ?? tf(700, 14.5);
  const tw = g.text.width(label, font);
  const iw = opts.icon ? 17 : 0;
  const gap = opts.icon ? 6 : 0;
  const total = iw + gap + tw;
  let tx = x + (w - total) / 2;
  if (opts.icon) {
    icon(g.ctx, opts.icon, tx, y + (h - iw) / 2, iw, p.fg, { weight: 2.4 });
    tx += iw + gap;
  }
  ctx.font = font;
  ctx.fillStyle = p.fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, tx, y + h / 2 + 0.5);
  ctx.restore();
}

/** Plain text helper. */
export function text(ctx: Ctx, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', baseline: CanvasTextBaseline = 'alphabetic'): void {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(s, x, y);
}

/**
 * The Avian wordmark: "avian" in Fraunces italic, with the i's dot drawn as a
 * tilted seed in ember. (x, baseline y); returns its width.
 */
export function wordmark(g: G, x: number, y: number, size: number, color: string = C.ink, seed: string = C.ember): number {
  const { ctx } = g;
  const font = mf(size);
  const parts = ['av', 'ı', 'an'];
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let cx = x;
  let iCenter = 0;
  for (const p of parts) {
    const w = g.text.width(p, font);
    ctx.fillText(p, cx, y);
    if (p === 'ı') iCenter = cx + w * 0.62;
    cx += w;
  }
  // The seed sits where the tittle would.
  ctx.save();
  ctx.translate(iCenter + size * 0.035, y - size * 0.66);
  ctx.rotate(0.55);
  ctx.fillStyle = seed;
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.12);
  ctx.bezierCurveTo(size * 0.085, -size * 0.07, size * 0.08, size * 0.06, 0, size * 0.1);
  ctx.bezierCurveTo(-size * 0.08, size * 0.06, -size * 0.085, -size * 0.07, 0, -size * 0.12);
  ctx.fill();
  ctx.restore();
  return cx - x;
}

/** A small red count badge (or a dot when n is 0 and dot is set). */
export function badge(g: G, n: number, cx: number, cy: number): void {
  const { ctx } = g;
  const label = n > 99 ? '99+' : String(n);
  const font = tf(800, 10.5);
  const w = Math.max(17, g.text.width(label, font) + 9);
  const h = 17;
  ctx.save();
  fillRR(ctx, cx - w / 2 - 1.6, cy - h / 2 - 1.6, w + 3.2, h + 3.2, (h + 3.2) / 2, C.card);
  fillRR(ctx, cx - w / 2, cy - h / 2, w, h, h / 2, C.ember);
  text(ctx, label, cx, cy + 0.6, font, '#fff', 'center', 'middle');
  ctx.restore();
}

export function dot(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function hairline(ctx: Ctx, x1: number, y: number, x2: number, color: string = C.lineSoft): void {
  ctx.fillStyle = color;
  ctx.fillRect(x1, y, x2 - x1, 1);
}

/** A progress bar. */
export function bar(ctx: Ctx, x: number, y: number, w: number, h: number, f: number, fg: string, bg: string): void {
  fillRR(ctx, x, y, w, h, h / 2, bg);
  const fw = Math.max(0, Math.min(1, f)) * w;
  if (fw > 0.5) fillRR(ctx, x, y, Math.max(h, fw), h, h / 2, fg);
}
