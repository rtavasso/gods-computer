// The cutscene's two looks (Riley, 3 Dec): which one a page picks, the
// painted grid's size, and where the worlds behind the wrong doors are seen.
import { describe, expect, it } from 'vitest';
import { WORLD_FORWARD, worldUv } from '../../src/room/clean.ts';
import { paintPixelSize } from '../../src/room/paint.ts';
import { STYLE_KEY, chooseStyle } from '../../src/room/style.ts';
import { PAINT_SHOTS } from '../../src/gallery/shots.ts';
import { HOUSE_SHOTS } from '../../src/room/house.ts';
import { SHOTS } from '../../src/room/director.ts';

function memory(init: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('cutscene style', () => {
  it('is the pixel art until another is picked', () => {
    expect(chooseStyle('', memory())).toBe('pixel');
    expect(chooseStyle('', null)).toBe('pixel');
  });

  it('takes ?style= and remembers it for the pages that follow', () => {
    const store = memory();
    expect(chooseStyle('?style=paint', store)).toBe('paint');
    expect(store.data[STYLE_KEY]).toBe('paint');
    expect(chooseStyle('', store)).toBe('paint');
    expect(chooseStyle('?style=pixel', store)).toBe('pixel');
    expect(chooseStyle('', store)).toBe('pixel');
  });

  it('ignores a style it does not know', () => {
    const store = memory({ [STYLE_KEY]: 'paint' });
    expect(chooseStyle('?style=watercolour', store)).toBe('paint');
    expect(chooseStyle('', memory({ [STYLE_KEY]: 'nonsense' }))).toBe('pixel');
  });

  it('paints on a grid of about 1100 pixels, never coarser than the screen', () => {
    expect(paintPixelSize(1366, 820)).toBeCloseTo(1366 / 1100, 5);
    expect(paintPixelSize(2560, 1440)).toBeCloseTo(2560 / 1100, 5);
    expect(paintPixelSize(360, 760)).toBe(1);
  });

  it('frames every painted gallery shot from a real frozen moment', () => {
    for (const s of PAINT_SHOTS) expect(s.id in SHOTS || s.id in HOUSE_SHOTS).toBe(true);
  });
});

describe('worlds behind the wrong doors', () => {
  it('maps straight through a door to the middle of its panorama', () => {
    const [u, v] = worldUv([0, 0, -1], WORLD_FORWARD.mom!);
    expect(u).toBeCloseTo(0.5, 5);
    expect(v).toBeCloseTo(60 / 110, 5);
  });

  it('turns the bathroom view off the sun, into the grove', () => {
    const [u] = worldUv([0, 0, -1], WORLD_FORWARD.bath!);
    expect(u).toBeCloseTo((-30 + 80) / 160, 3);
  });
});
