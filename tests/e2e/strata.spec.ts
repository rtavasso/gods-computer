// Strata in a real browser: the controls on desktop (keyboard and mouse) and
// on a phone (touch), its own pause menu, and how fast it draws on a CPU
// slowed four times. Runs on the single-universe page with a fixed seed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The world's width (tiles.sim.ts), for reading tiles out of the state.
const W = 400;

interface Peek {
  x: number;
  y: number;
  ground: boolean;
  mined: number;
  placed: number;
  panel: string | null;
}

async function peek(page: Page): Promise<Peek> {
  return page.evaluate(() => {
    const s = (window as any).__play.solo.slot.state;
    return { x: s.player.x, y: s.player.y, ground: s.player.ground, mined: s.counts.mined, placed: s.counts.placed, panel: s.ui.panel };
  });
}

async function open(page: Page): Promise<void> {
  await page.goto('./play.html?u=strata&fresh=1&seed=7');
  await expect(page.getByLabel(/^Strata:/)).toBeVisible();
  await page.waitForFunction(() => {
    const s = (window as any).__play?.solo.slot.state;
    return !!s?.world && s.player.ground && s.frames > 30;
  });
}

/** Where a tile's middle is on the page, from the view's own camera. */
async function tileOnPage(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([tx, ty]) => {
      const c = document.querySelector('canvas[aria-label^="Strata"]') as HTMLCanvasElement & { strataTileAt(x: number, y: number): [number, number] };
      const r = c.getBoundingClientRect();
      const [cx, cy] = c.strataTileAt(tx!, ty!);
      return { x: r.left + cx, y: r.top + cy };
    },
    [x, y],
  );
}

/** Waits for the player to stand still, so the camera settles. */
async function settle(page: Page): Promise<Peek> {
  let last = await peek(page);
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(100);
    const now = await peek(page);
    if (now.ground && Math.abs(now.x - last.x) < 0.01 && Math.abs(now.y - last.y) < 0.01) return now;
    last = now;
  }
  return last;
}

/** An open spot beside the player with ground under it, for placing a block. */
async function placeSpot(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate((width) => {
    const s = (window as any).__play.solo.slot.state;
    const gx = Math.floor(s.player.x);
    const gy = Math.round(s.player.y);
    for (const dy of [1, 2]) {
      for (const dx of [2, -2, 3, -3]) {
        const x = gx + dx;
        const y = gy - dy;
        if (s.world.tiles[y * width + x] === 0 && [1, 2, 5].includes(s.world.tiles[(y + 1) * width + x])) return { x, y };
      }
    }
    throw new Error('no open spot beside the player');
  }, W);
}

test('keyboard walks and jumps; the mouse digs and places; Escape pauses', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard and mouse');
  const errors = watchErrors(page);
  await open(page);
  await page.getByLabel(/^Strata:/).focus();

  // Walk right with D, then left with the arrow key.
  const a = await settle(page);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyD');
  const b = await settle(page);
  expect(b.x - a.x).toBeGreaterThan(1.5);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(400);
  await page.keyboard.up('ArrowLeft');
  const c = await settle(page);
  expect(c.x).toBeLessThan(b.x - 0.5);

  // Jump: the player leaves the ground and comes back down.
  await page.keyboard.down('Space');
  await page.waitForFunction((y0) => (window as any).__play.solo.slot.state.player.y < y0 - 0.5, c.y);
  await page.keyboard.up('Space');
  const d = await settle(page);

  // Hold the left button on the ground under the player: it gets dug.
  const under = await tileOnPage(page, Math.floor(d.x), Math.round(d.y));
  await page.mouse.move(under.x, under.y);
  await page.mouse.down();
  await page.waitForFunction((m) => (window as any).__play.solo.slot.state.counts.mined > m, d.mined, { timeout: 5000 });
  await page.mouse.up();
  const e = await settle(page);
  expect(e.mined).toBeGreaterThan(d.mined);

  // Right-click an open spot with dirt in hand: a block goes down.
  await page.evaluate(() => {
    const s = (window as any).__play.solo.slot.state;
    s.inv[0] = { id: 'dirt', n: 5 };
  });
  await page.keyboard.press('Digit1');
  const spot = await placeSpot(page);
  const at = await tileOnPage(page, spot.x, spot.y);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect.poll(async () => (await peek(page)).placed).toBeGreaterThan(e.placed);

  // E opens the bag and closes it again.
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).panel).toBe('inventory');
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await peek(page)).panel).toBe(null);

  // Escape pauses the world; Escape again carries on.
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).__play.paused())).toBe(true);
  const frozenAt = await page.evaluate(() => (window as any).__play.solo.slot.state.frames);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as any).__play.solo.slot.state.frames)).toBe(frozenAt);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as any).__play.paused())).toBe(false);

  expect(errors).toEqual([]);
});

test('touch: the arrows walk, a held finger digs, a tap places', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch');
  const errors = watchErrors(page);
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: 'touchStart' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const size = page.viewportSize()!;

  // The right arrow, bottom left (hud.ts layout: 60 px buttons, 12 px margin).
  const a = await settle(page);
  await touch('touchStart', 12 + 60 + 8 + 30, size.height - 12 - 30);
  await page.waitForTimeout(700);
  await touch('touchEnd', 0, 0);
  const b = await settle(page);
  expect(b.x - a.x).toBeGreaterThan(1.5);

  // Hold a finger on the ground under the player.
  const under = await tileOnPage(page, Math.floor(b.x), Math.round(b.y));
  await touch('touchStart', under.x, under.y);
  await page.waitForFunction((m) => (window as any).__play.solo.slot.state.counts.mined > m, b.mined, { timeout: 5000 });
  await touch('touchEnd', 0, 0);
  const c = await settle(page);

  // Tap an open spot with dirt in hand.
  await page.evaluate(() => {
    const s = (window as any).__play.solo.slot.state;
    s.inv[0] = { id: 'dirt', n: 5 };
    s.sel = 0;
  });
  const spot = await placeSpot(page);
  const at = await tileOnPage(page, spot.x, spot.y);
  await touch('touchStart', at.x, at.y);
  await page.waitForTimeout(60);
  await touch('touchEnd', 0, 0);
  await expect.poll(async () => (await peek(page)).placed).toBeGreaterThan(c.placed);

  // The pause button, top left.
  await touch('touchStart', 32, 32);
  await touch('touchEnd', 0, 0);
  await expect.poll(() => page.evaluate(() => (window as any).__play.paused())).toBe(true);

  expect(errors).toEqual([]);
});

test('draws smoothly on a CPU slowed four times, while walking and digging', async ({ page }, info) => {
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.getByLabel(/^Strata:/).focus();

  // Frame times from the page's own clock, over four seconds of play:
  // walking right (new ground scrolls in) with the button held on the ground ahead.
  await page.evaluate(() => {
    const w = window as any;
    w.__frames = [];
    const tick = (t: number) => {
      w.__frames.push(t);
      if (w.__frames.length < 2000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const p = await peek(page);
  const ahead = await tileOnPage(page, Math.floor(p.x) + 2, Math.round(p.y));
  await page.mouse.move(ahead.x, ahead.y);
  await page.mouse.down();
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(4000);
  await page.keyboard.up('KeyD');
  await page.mouse.up();
  const frames: number[] = await page.evaluate(() => (window as any).__frames);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  const gaps = frames
    .slice(1)
    .map((t, i) => t - frames[i]!)
    .sort((x, y) => x - y);
  const at = (q: number) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))]! * 10) / 10;
  const result = { project: info.project.name, frames: gaps.length, p50: at(0.5), p95: at(0.95), worst: at(1), fps: Math.round(1000 / at(0.5)) };
  console.log(`strata at 4x CPU throttle: ${JSON.stringify(result)}`);
  info.annotations.push({ type: 'perf', description: JSON.stringify(result) });
  mkdirSync('reports/out', { recursive: true });
  writeFileSync(`reports/out/strata-perf-${info.project.name}.json`, JSON.stringify(result, null, 2));
  // The spec's bar is 60 fps on a real phone; CI's software-rendered canvas
  // is slower than any phone, so this only catches a frame that falls apart.
  expect(result.p50).toBeLessThan(100);
  expect(errors).toEqual([]);
});
