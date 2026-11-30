// Strata's interface layout, at phone, tablet and desktop sizes: everything
// on screen, nothing overlapping, every target big enough for a thumb, and
// the hit-tests agree with what's drawn (spec #6 and #9).
import { describe, expect, it } from 'vitest';
import { Solo } from '../../src/core/solo.ts';
import { HOTBAR_SLOTS, INVENTORY_SLOTS } from '../../src/universes/strata/tiles.sim.ts';
import { strata, type StrataState } from '../../src/universes/strata/sim.ts';
import { addItem } from '../../src/universes/strata/state.sim.ts';
import { hitButton, hitPanel, hitPause, hitSlot, inside, layout, makeHud, panelLayout, type Rect } from '../../src/universes/strata/hud.ts';

const SIZES: [number, number, boolean][] = [
  [360, 640, true],
  [360, 760, true],
  [412, 839, true],
  [820, 1000, true],
  [1280, 800, false],
  [1366, 820, false],
  [1920, 1080, false],
];

const mid = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2] as const;
const onScreen = (r: Rect, w: number, h: number) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function state(): StrataState {
  const solo = new Solo(strata, { seed: 7 });
  for (let i = 0; i < 30; i++) solo.step(1 / 60);
  const s = solo.slot.state as StrataState;
  addItem(s.inv, 'log', 6);
  addItem(s.inv, 'stone', 30);
  addItem(s.inv, 'coal', 5);
  return s;
}

describe('the HUD', () => {
  for (const [w, h, touch] of SIZES) {
    it(`fits ${w}×${h}${touch ? ' (touch)' : ''}`, () => {
      const L = layout(w, h, touch);
      expect(L.slots).toHaveLength(HOTBAR_SLOTS);
      const buttons = Object.values(L.buttons) as Rect[];
      for (const r of [...L.slots, ...buttons]) {
        expect(onScreen(r, w, h), JSON.stringify(r)).toBe(true);
        expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(44);
      }
      // No button sits on another, or on the hotbar.
      for (let i = 0; i < buttons.length; i++) {
        for (let j = i + 1; j < buttons.length; j++) expect(overlap(buttons[i]!, buttons[j]!)).toBe(false);
        for (const s of L.slots) expect(overlap(buttons[i]!, s)).toBe(false);
      }
      // A tap at the middle of each thing hits that thing.
      L.slots.forEach((r, i) => expect(hitSlot(L, ...mid(r))).toBe(i));
      for (const [id, r] of Object.entries(L.buttons)) expect(hitButton(L, ...mid(r as Rect))).toBe(id);
      expect(touch ? L.buttons.left && L.buttons.jump : true).toBeTruthy();
    });
  }

  it('the pause menu’s two buttons are big and hit', () => {
    for (const [w, h] of SIZES) {
      const L = layout(w, h, true);
      // Find the buttons by scanning: each answers on its own rows.
      const hits = new Set<string>();
      for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) hits.add(String(hitPause(L, x, y)));
      expect(hits).toEqual(new Set(['null', 'resume', 'computer']));
    }
  });
});

describe('the panels', () => {
  const s = state();
  for (const panel of ['inventory', 'craft', 'furnace', 'chest'] as const) {
    for (const [w, h, touch] of SIZES) {
      it(`${panel} at ${w}×${h}`, () => {
        s.ui.panel = panel;
        s.ui.at = 0;
        const L = layout(w, h, touch);
        const hud = makeHud();
        const P = panelLayout(s, L, hud, true)!;
        expect(onScreen(P.box, w, h), JSON.stringify(P.box)).toBe(true);
        expect(P.inv).toHaveLength(INVENTORY_SLOTS);
        // The hotbar is whole rows at the top of the pack.
        const cols = P.inv.filter((r) => r.y === P.inv[0]!.y).length;
        expect(HOTBAR_SLOTS % cols).toBe(0);
        for (const r of [...P.inv, ...P.chest]) {
          expect(inside(P.box, r.x, r.y) && inside(P.box, r.x + r.w - 1, r.y + r.h - 1)).toBe(true);
          expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(40);
        }
        P.inv.forEach((r, i) => expect(hitPanel(s, L, hud, true, ...mid(r))).toEqual({ kind: 'inv', i }));
        P.chest.forEach((r, i) => expect(hitPanel(s, L, hud, true, ...mid(r))).toEqual({ kind: 'chest', i }));
        expect(hitPanel(s, L, hud, true, ...mid(P.close))).toEqual({ kind: 'close' });
        if (P.furnace) {
          for (const what of ['input', 'fuel', 'out'] as const) {
            const r = P.furnace[what];
            expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(44);
            expect(hitPanel(s, L, hud, true, ...mid(r))).toEqual({ kind: 'furnace', what });
          }
        }
        if (P.list) {
          expect(P.list.h).toBeGreaterThanOrEqual(2 * 48);
          for (const r of P.inv) expect(overlap(r, P.list)).toBe(false);
          const shown = P.rows.filter((row) => row.rect.y >= P.list!.y && row.rect.y + row.rect.h <= P.list!.y + P.list!.h);
          expect(shown.length).toBeGreaterThan(0);
          for (const row of shown) {
            expect(row.make.h).toBeGreaterThanOrEqual(40);
            expect(row.make.x + row.make.w).toBeLessThanOrEqual(P.list.x + P.list.w);
            if (row.ok) expect(hitPanel(s, L, hud, true, ...mid(row.make))).toMatchObject({ kind: 'make' });
          }
        }
      });
    }
  }
});
