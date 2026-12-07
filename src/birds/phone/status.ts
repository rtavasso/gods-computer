// The phone's status bar (clock, signal, wifi, battery), the same one Avian
// draws, in any colour: dark on Avian's cream, light on Perchance and the
// home screen's wallpaper. The battery follows the in-game day (full at six,
// low by bedtime).

import type { G } from '../avian/draw.ts';
import { dot, fillRR, rrectPath } from '../avian/draw.ts';
import { clock12 } from '../avian/format.ts';
import { tf } from '../avian/theme.ts';
import { fit } from '../perchance/draw.ts';
import { W } from '../perchance/theme.ts';

/** Battery level for an in-game time of day. */
export function batteryLevel(timeOfDay: number): number {
  return Math.max(0.16, Math.min(0.98, 0.98 - (Math.max(0, timeOfDay - 21600) / 61200) * 0.78));
}

export function drawStatusBar(g: G, timeOfDay: number, ink: string, faint: string, low: string): void {
  const { ctx } = g;
  fit(g, clock12(timeOfDay), 34, 30, 70, tf(700, 16), ink, 'left');
  // Signal bars.
  const sx = W - 104;
  for (let i = 0; i < 4; i++) {
    const bh = 4 + i * 2.6;
    fillRR(ctx, sx + i * 5, 26 - bh, 3.4, bh, 1, i < 3 ? ink : faint);
  }
  // Wifi.
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(W - 70, 27, 3 + i * 3.8, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();
  }
  dot(ctx, W - 70, 26.2, 1.6, ink);
  ctx.restore();
  // Battery.
  const level = batteryLevel(timeOfDay);
  const bx = W - 52;
  ctx.save();
  ctx.beginPath();
  rrectPath(ctx, bx + 0.5, 16.5, 25, 12, 3.6);
  ctx.strokeStyle = faint;
  ctx.lineWidth = 1;
  ctx.stroke();
  fillRR(ctx, bx + 2.5, 18.5, 21 * level, 8, 2, level < 0.25 ? low : ink);
  fillRR(ctx, bx + 27, 20.5, 2, 4, 1, faint);
  ctx.restore();
}
