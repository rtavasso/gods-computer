// Perchance's drawing pieces: boxed text (every string is fitted to its box
// and drawn with that box as its max width), the wordmark with a bird on its
// P, the live dot, pills and the tab icons.

import type { G } from '../avian/draw.ts';
import { fillRR, rrectPath } from '../avian/draw.ts';
import type { Ctx } from '../avian/icons.ts';
import { P, pi, pt } from './theme.ts';

/**
 * Draw `s` fitted to a box `maxW` wide (ellipsized if it's longer) and return the width drawn. The box
 * starts at x (left), ends at x (right) or is centred on x. The box is passed to fillText as its max
 * width too, so nothing can ever spill out of it.
 */
export function fit(g: G, s: string, x: number, y: number, maxW: number, font: string, color: string, align: CanvasTextAlign = 'left', baseline: CanvasTextBaseline = 'alphabetic'): number {
  const w = Math.max(1, maxW);
  const t = g.text.ellipsize(s, font, w);
  const { ctx } = g;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(t, x, y, w);
  return Math.min(w, g.text.width(t, font));
}

/**
 * Like fit, for names: the text face (Perchance Text) at `size`, stepped down toward `min` until it
 * fits whole, and only then ellipsized.
 */
export function fitShrink(g: G, s: string, x: number, y: number, maxW: number, weight: number, size: number, min: number, color: string, align: CanvasTextAlign = 'left'): number {
  let px = size;
  while (px > min && g.text.width(s, pt(weight, px)) > maxW) px = Math.max(min, px - 0.5);
  return fit(g, s, x, y, maxW, pt(weight, px), color, align);
}

/** A small perched bird silhouette, facing right, standing at (x, y) (its feet), `s` tall. */
export function perchedBird(ctx: Ctx, x: number, y: number, s: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 20, s / 20);
  ctx.fillStyle = color;
  ctx.beginPath();
  // Body, head and bill, tail down behind.
  ctx.moveTo(-11, -4);
  ctx.bezierCurveTo(-8, -12, 0, -14, 4, -13);
  ctx.bezierCurveTo(5, -18, 10, -20.5, 13, -18);
  ctx.lineTo(17.5, -16.6);
  ctx.lineTo(13.4, -14.8);
  ctx.bezierCurveTo(14, -9, 10, -3, 3, -2);
  ctx.lineTo(-4, -1.5);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-15, 1);
  ctx.closePath();
  ctx.fill();
  // Legs.
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -2.5);
  ctx.lineTo(-0.5, 0);
  ctx.moveTo(3.5, -2.5);
  ctx.lineTo(4, 0);
  ctx.stroke();
  ctx.restore();
}

/**
 * The PERCHANCE wordmark at (x, baseline y), `size` px: italic condensed caps, a lime bird perched on
 * the P. Returns its width.
 */
export function wordmark(g: G, x: number, y: number, size: number, color: string = P.ink, accent: string = P.lime): number {
  const { ctx } = g;
  const font = pi(size);
  const first = 'P';
  const rest = 'ERCHANCE';
  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = accent;
  const pw = g.text.width(first, font);
  ctx.fillText(first, x, y, pw + 0.5);
  ctx.fillStyle = color;
  const rw = g.text.width(rest, font);
  ctx.fillText(rest, x + pw + size * 0.02, y, rw + 0.5);
  // The bird sits on the P's bowl (the italic leans right, so its top is a little right of x).
  perchedBird(ctx, x + size * 0.36, y - size * 0.7, size * 0.5, accent);
  return pw + size * 0.02 + rw;
}

/** A live dot with a ring that breathes (u: 0 … 1, the ring's phase). */
export function liveDot(ctx: Ctx, cx: number, cy: number, r: number, u: number, color: string = P.live): void {
  ctx.save();
  ctx.globalAlpha = 0.55 * (1 - u);
  ctx.beginPath();
  ctx.arc(cx, cy, r + u * r * 1.8, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/** A pill-shaped background. */
export function pill(ctx: Ctx, x: number, y: number, w: number, h: number, color: string | CanvasGradient): void {
  fillRR(ctx, x, y, w, h, h / 2, color);
}

/** A hairline round rect border. */
export function outline(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, color: string, lw = 1): void {
  ctx.beginPath();
  rrectPath(ctx, x + lw / 2, y + lw / 2, w - lw, h - lw, r);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.stroke();
}

/** Tab icon: a feeder cam (a small camera on a pole). */
export function camIcon(ctx: Ctx, x: number, y: number, size: number, color: string, on: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  rrectPath(ctx, 3, 5, 14, 10, 2.5);
  if (on) ctx.fill();
  else ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(17, 8.5);
  ctx.lineTo(21.5, 6);
  ctx.lineTo(21.5, 14);
  ctx.lineTo(17, 11.5);
  ctx.closePath();
  if (on) ctx.fill();
  else ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(10, 15);
  ctx.lineTo(10, 21);
  ctx.moveTo(6, 21);
  ctx.lineTo(14, 21);
  ctx.stroke();
  ctx.fillStyle = on ? P.bar : color;
  ctx.beginPath();
  ctx.arc(7.2, 10, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Tab icon: a betting ticket with a notched edge. */
export function ticketIcon(ctx: Ctx, x: number, y: number, size: number, color: string, on: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(3, 5);
  ctx.lineTo(21, 5);
  ctx.lineTo(21, 9.5);
  ctx.arc(21, 12, 2.5, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(21, 19);
  ctx.lineTo(3, 19);
  ctx.lineTo(3, 14.5);
  ctx.arc(3, 12, 2.5, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
  if (on) ctx.fill();
  else ctx.stroke();
  ctx.strokeStyle = on ? P.bar : color;
  ctx.setLineDash([1.8, 2.2]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(15, 7);
  ctx.lineTo(15, 17);
  ctx.stroke();
  ctx.restore();
}

/** A tick in a circle (a winning outcome). */
export function tickDisc(ctx: Ctx, cx: number, cy: number, r: number, bg: string, fg: string): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = fg;
  ctx.lineWidth = r * 0.28;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.42, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.34);
  ctx.lineTo(cx + r * 0.46, cy - r * 0.32);
  ctx.stroke();
  ctx.restore();
}
