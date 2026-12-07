// Bottom sheets over the whole screen: a species page from the Lifelist, and
// the "delete this photo?" question from the compose page.

import { SEED_IDS, speciesById } from '../species.ts';
import { seedName } from './content.ts';
import { bar, button, chip, fillRR, photo, starRow, text } from './draw.ts';
import { icon, seedPile } from './icons.ts';
import { C, H, RARITY_COLOR, W, df, tf } from './theme.ts';
import type { Env, Node, Sheet } from './ui.ts';
import { lifeEntry, speciesArt } from './profile.ts';

export interface SheetLayout {
  /** Top edge of the sheet (it runs to the bottom of the screen). */
  top: number;
  nodes: Node[];
}

const PADX = 20;

export function buildSheet(env: Env, sheet: Sheet): SheetLayout {
  return sheet.kind === 'species' ? speciesSheet(env, sheet.speciesId) : deleteSheet(env, sheet.photoId);
}

function close(env: Env): void {
  env.ui.sheet = null;
  env.invalidate();
}

function frame(nodes: Node[], top: number): void {
  nodes.push({
    x: 0, y: top, w: W, h: H - top,
    hit: { id: 'sheet', press: 'none' },
    draw: (g) => {
      const { ctx } = g;
      ctx.save();
      ctx.shadowColor = 'rgba(20,20,10,0.25)';
      ctx.shadowBlur = 30;
      fillRR(ctx, 0, top, W, H - top + 40, [28, 28, 0, 0], C.bg);
      ctx.restore();
      fillRR(ctx, W / 2 - 22, top + 9, 44, 5, 2.5, 'rgba(60,50,30,0.22)');
    },
  });
}

/** The round close button, drawn last so it sits over the sheet's content. */
function closeButton(nodes: Node[], x: number, y: number, env: Env, onArt: boolean): void {
  nodes.push({
    x: x - 6, y: y - 6, w: 44, h: 44,
    hit: { id: 'sheet:close', press: 'scale', run: () => close(env) },
    draw: (g) => {
      fillRR(g.ctx, x, y, 32, 32, 16, onArt ? 'rgba(255,252,246,0.86)' : C.bgDeep);
      icon(g.ctx, 'close', x + 7, y + 7, 18, C.ink2, { weight: 2.6 });
    },
  });
}

function speciesSheet(env: Env, id: string): SheetLayout {
  const nodes: Node[] = [];
  const s = speciesById(id);
  const e = lifeEntry(env, id);
  const noteLines = env.text.wrap(e.seen ? s.note : 'Not seen in your yard yet. The right seed in a steady hand might bring one in.', tf(500, 14.5), W - PADX * 2, 4);
  const h = 254 + 64 + noteLines.length * 21 + 26 + SEED_IDS.length * 34 + 40 + 56;
  const top = Math.max(70, H - h);
  frame(nodes, top);
  nodes.push({
    x: 0, y: top, w: W, h: H - top,
    draw: (g) => {
      const { ctx } = g;
      let y = top + 28;
      speciesArt(g, id, e.seen, PADX, y, W - PADX * 2, 190, 20);
      y += 222;
      text(ctx, e.seen ? s.name : 'Unknown bird', PADX, y, df(700, 26), C.ink);
      y += 22;
      text(ctx, e.seen ? s.latin : 'Keep watching', PADX, y, `italic 500 14px "Avian Text", sans-serif`, C.ink2);
      y += 16;
      let cx = PADX;
      const rl = s.rarity.charAt(0).toUpperCase() + s.rarity.slice(1);
      cx += chip(g, rl, cx, y, { h: 26, bg: RARITY_COLOR[s.rarity] ?? C.ink2, fg: '#fff', font: tf(800, 11.5) }) + 6;
      cx += chip(g, `${s.lengthCm} cm`, cx, y, { h: 26, bg: C.bgDeep, fg: C.ink2, font: tf(700, 11.5) }) + 6;
      const hands = s.boldness >= 0.6 ? 'Comes to hands often' : s.boldness >= 0.4 ? 'Sometimes comes to hands' : 'Rarely comes to hands';
      chip(g, hands, cx, y, { h: 26, bg: C.bgDeep, fg: C.ink2, font: tf(700, 11.5), icon: 'hand' });
      y += 48;
      for (const l of noteLines) {
        text(ctx, l, PADX, y, tf(500, 14.5), C.ink);
        y += 21;
      }
      y += 14;
      text(ctx, 'What it eats', PADX, y, df(700, 17), C.ink);
      y += 14;
      const max = Math.max(...s.seeds, 0.01);
      SEED_IDS.forEach((seed, k) => {
        const a = s.seeds[k] ?? 0;
        seedPile(ctx, seed, PADX - 2, y + 2, 28);
        text(ctx, seedName(seed), PADX + 34, y + 21, tf(600, 13.5), a > 0 ? C.ink : C.ink3);
        bar(ctx, PADX + 170, y + 12, W - PADX * 2 - 170, 8, a / max, a >= 0.6 ? C.moss : a > 0 ? '#8fb39b' : C.bgDeep, C.bgDeep);
        y += 34;
      });
      y += 18;
      // Your record.
      const marks = [
        { on: e.seen, label: 'Seen' },
        { on: e.photographed, label: 'Photographed' },
        { on: e.posted, label: 'Posted' },
      ];
      let mx = PADX;
      for (const mk of marks) {
        const w = chip(g, mk.label, mx, y, { h: 30, bg: mk.on ? C.mossSoft : C.bgDeep, fg: mk.on ? C.moss : C.ink3, font: tf(700, 12.5), icon: mk.on ? 'check' : 'close' });
        mx += w + 6;
      }
      if (e.bestStars > 0) starRow(ctx, e.bestStars, W - PADX - 5 * 17, y + 7, 16, { gap: 1 });
    },
  });
  closeButton(nodes, W - PADX - 42, top + 38, env, true);
  return { top, nodes };
}

function deleteSheet(env: Env, photoId: string): SheetLayout {
  const nodes: Node[] = [];
  const top = H - 300;
  frame(nodes, top);
  nodes.push({
    x: 0, y: top, w: W, h: 150,
    draw: (g) => {
      photo(g, g.images.photo(photoId), PADX, top + 36, 72, 72, 14);
      text(g.ctx, 'Delete this photo?', PADX + 88, top + 64, df(700, 21), C.ink);
      text(g.ctx, "It'll be gone from your roll", PADX + 88, top + 88, tf(500, 14), C.ink2);
      text(g.ctx, 'for good.', PADX + 88, top + 106, tf(500, 14), C.ink2);
    },
  });
  const bw = W - PADX * 2;
  nodes.push({
    x: PADX, y: top + 134, w: bw, h: 52,
    hit: {
      id: 'delete:confirm',
      press: 'none',
      action: { kind: 'deletePhotoFromRoll', photoId },
      run: () => {
        env.ui.sheet = null;
        env.ui.compose = null;
        env.back();
        env.toast('Photo deleted');
      },
    },
    draw: (g, pressed) => button(g, 'Delete photo', PADX, top + 134, bw, 52, 'danger', { pressed, icon: 'trash' }),
  });
  nodes.push({
    x: PADX, y: top + 196, w: bw, h: 52,
    hit: { id: 'delete:keep', press: 'none', run: () => close(env) },
    draw: (g, pressed) => button(g, 'Keep it', PADX, top + 196, bw, 52, 'ghost', { pressed }),
  });
  closeButton(nodes, W - 50, top + 20, env, false);
  return { top, nodes };
}
