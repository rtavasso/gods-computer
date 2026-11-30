// One whole frame of Strata, world and interface, from a state and a camera.
// Pure canvas with no DOM, so the view draws with it in the browser and the
// screenshot script draws with it in Node.
import type { UniverseContext } from '../../core/universe.ts';
import { BODY_H } from './entities.sim.ts';
import { drawHud, drawPanel, drawPause, layout, type HudInfo, type HudState, type Layout } from './hud.ts';
import { drawWorld, type Camera, type Look, type Renderer } from './render.ts';
import { benchNear, daySpeed, inReach, reachOf, surfaceAt } from './rules.sim.ts';
import type { StrataState } from './state.sim.ts';
import { H, W } from './tiles.sim.ts';
import type { World } from './world.sim.ts';
import { PAL, drawText, slab, textWidth, type Ctx } from './art.ts';

/** Fractions of a day when night starts and ends (daylight below one half). */
export const NIGHT_FROM = 0.58 + 0.08 * (0.5 / 0.88);
export const NIGHT_TO = 0.94 + 0.06 * (0.38 / 0.88);

export type Rules = Pick<UniverseContext, 'constants' | 'shared'>;

/** CSS px per tile: 2× the art on desktop, 1.5× on a phone (3× on its screen). */
export function tileSize(w: number): number {
  return w < 600 ? 24 : w >= 1700 ? 40 : 32;
}

/**
 * Where the camera wants to be: the player's middle, kept inside the world.
 * Near the surface it looks a little up, so the sky gets more of the screen
 * than the unlit ground does.
 */
export function cameraTarget(s: StrataState, cam: Camera, lead: number): { px: number; py: number; x: number; y: number } {
  const px = s.player.x + s.player.vx * lead;
  const py = s.player.y + s.player.vy * lead;
  const halfW = cam.w / 2 / cam.ts;
  const halfH = cam.h / 2 / cam.ts;
  const depth = s.world ? py - surfaceAt(s.world, px) : 0;
  const lift = Math.max(0, Math.min(1, (10 - depth) / 10)) * halfH * 0.3;
  return {
    px,
    py,
    x: Math.max(halfW, Math.min(W - halfW, px)),
    y: Math.max(halfH - 24, Math.min(H - halfH, py - BODY_H / 2 - lift)),
  };
}

export function isNightFrac(clock: number): boolean {
  const f = clock - Math.floor(clock);
  return f >= NIGHT_FROM && f < NIGHT_TO;
}

export function hudInfo(s: StrataState, w: World | null, rules: Rules, time: number, host: 'computer' | 'solo', paused: string | null): HudInfo {
  const speed = daySpeed(rules);
  const f = s.clock - Math.floor(s.clock);
  let untilNight: number | null = null;
  let untilDawn: number | null = null;
  if (f < NIGHT_FROM) untilNight = (NIGHT_FROM - f) / speed;
  else if (f >= NIGHT_TO) untilNight = (1 - f + NIGHT_FROM) / speed;
  else untilDawn = (NIGHT_TO - f) / speed;
  return {
    untilNight,
    untilDawn,
    depth: w ? Math.max(0, Math.floor(s.player.y) - surfaceAt(w, s.player.x)) : 0,
    day: Math.floor(s.clock) + 1,
    benchNear: !!w && benchNear(s, w),
    time,
    host,
    paused,
  };
}

export interface FrameOpts {
  cam: Camera;
  hud: HudState;
  rules: Rules;
  /** Seconds, for animation. */
  time: number;
  /** Drawn position of the player. */
  px: number;
  py: number;
  touch: boolean;
  host: 'computer' | 'solo';
  paused: string | null;
}

/** The window lost focus: the game waits, and says so. */
function drawAway(g: Ctx, r: Renderer, L: Layout): void {
  g.fillStyle = 'rgba(8,6,10,0.45)';
  g.fillRect(0, 0, L.w, L.h);
  const t1 = 'PAUSED';
  const t2 = 'CLICK OR PRESS A KEY TO CARRY ON';
  const small = textWidth(t2) * 2 + 48 > L.w - 24;
  const bw = Math.min(L.w - 24, Math.max(textWidth(t1) * 3, textWidth(t2) * (small ? 1 : 2)) + 48);
  const bx = Math.round((L.w - bw) / 2);
  const by = Math.round(L.h / 2 - 44);
  slab(g, bx, by, bw, 88, L.u);
  drawText(g, r.art, t1, L.w / 2, by + 16, { align: 'center', color: PAL.amber, scale: 3 });
  drawText(g, r.art, t2, L.w / 2, by + (small ? 60 : 56), { align: 'center', color: PAL.dim, scale: small ? 1 : 2 });
}

/** Draws everything; returns the layout used, for hit-testing. */
export function paintFrame(g: Ctx, r: Renderer, s: StrataState, o: FrameOpts): Layout {
  const w = s.world;
  const { cam, hud } = o;
  let aim: Look['aim'] = null;
  if (s.aim && !s.ui.panel) aim = { x: s.aim.x, y: s.aim.y, ok: inReach(s, s.aim.x, s.aim.y, reachOf(o.rules)) };
  const look: Look = {
    px: o.px,
    py: o.py,
    time: o.time,
    aim,
    held: s.inv[s.sel]?.id ?? null,
    swinging: !!s.mine || s.player.attackCd > 0.2,
  };
  if (w) drawWorld(g, r, s, w, cam, look);
  else {
    g.fillStyle = PAL.ink;
    g.fillRect(0, 0, cam.w, cam.h);
  }
  const L = layout(cam.w, cam.h, o.touch);
  const info = hudInfo(s, w, o.rules, o.time, o.host, o.paused);
  drawHud(g, r.art, s, L, hud, info);
  if (s.ui.panel) drawPanel(g, r.art, s, L, hud, info.benchNear);
  else hud.picked = -1;
  if (hud.pauseOpen) drawPause(g, r.art, L, o.host);
  else if (o.paused === 'away') drawAway(g, r, L);
  return L;
}
