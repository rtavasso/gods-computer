import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// Number Line in a real browser, on its own page (play.html): the setlist
// starts a song, keys and touches press, its own pause menu owns Escape,
// and the densest track holds 60 fps on a phone under a 4× CPU throttle
// (mean and 99th percentile frame on time; fails on more than 2% dropped).

/** Seed 2's track 12 is the densest of its setlist (checked in tests/universes/number-line.test.ts). */
const DENSE = { seed: 2, track: 11 };

type Run = { t: number; keys: number[]; lastPress: number; paused: boolean; practice: boolean; judged: number; end: string | null } | null;
const run = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as any).__play.solo.state.run as Run);

test('the setlist starts a song; keys and taps press; Escape pauses into its own menu', async ({ page }, info) => {
  const errors = watchErrors(page);
  await page.goto(`./play.html?u=number-line&fresh=1&seed=${DENSE.seed}`);
  await expect(page.getByRole('heading', { name: /Number\s*Line/ })).toBeVisible();
  await expect(page.locator('[data-play]')).toHaveCount(12);
  // Nothing on the setlist is wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

  await page.locator('[data-play="0"]').click();
  await expect.poll(async () => (await run(page))?.t ?? -99).toBeGreaterThan(0.3);
  expect((await run(page))!.practice).toBe(false);
  const canvas = page.locator('.nl canvas');
  await expect(canvas).toBeVisible();

  // A key press reaches the song, stamped with its song time.
  const before = (await run(page))!.lastPress;
  await page.keyboard.down('z');
  await expect.poll(async () => (await run(page))!.keys).toEqual([0]);
  await page.keyboard.up('z');
  await expect.poll(async () => (await run(page))!.keys).toEqual([]);
  const after = (await run(page))!.lastPress;
  expect(after).toBeGreaterThan(before);

  // So does a finger (or a click) on the line.
  if (info.project.name === 'phone') await canvas.tap();
  else await canvas.click();
  await expect.poll(async () => (await run(page))!.lastPress).toBeGreaterThan(after);

  // Escape pauses into the game's own menu; Resume counts back in.
  await page.keyboard.press('Escape');
  await expect(page.locator('.nl-pause')).toBeVisible();
  expect((await run(page))!.paused).toBe(true);
  await page.locator('.nl-pause [data-act="resume"]').click();
  await expect(page.locator('.nl-pause')).toBeHidden();
  await expect.poll(async () => (await run(page))!.paused).toBe(false);

  // And back to the setlist from the menu.
  await page.keyboard.press('Escape');
  await page.locator('.nl-pause [data-act="quit"]').click();
  await expect(page.locator('[data-play]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('no serious accessibility problems on the setlist', async ({ page }) => {
  await page.goto(`./play.html?u=number-line&freeze=1&seed=${DENSE.seed}`);
  await expect(page.locator('[data-play]')).toHaveCount(12);
  const results = await new AxeBuilder({ page }).include('.nl').analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
});

test('the densest track holds 60 fps on a phone under a 4× CPU throttle', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone viewport only');
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await page.goto(`./play.html?u=number-line&fresh=1&seed=${DENSE.seed}`);
  await expect(page.locator('[data-play]')).toHaveCount(12);

  // Open every band and play the densest track in practice, so it never
  // fails with nobody pressing: every note scrolls the whole way down.
  await page.evaluate((track) => {
    const solo = (window as any).__play.solo;
    for (const r of solo.state.records) r.clears = Math.max(1, r.clears);
    const res = solo.act({ type: 'start', track, practice: true });
    if (!res.ok) throw new Error(`could not start: ${res.reason}`);
  }, DENSE.track);
  await expect(page.locator('.nl canvas')).toBeVisible();

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // Past the lead-in and into the notes before measuring.
  await expect.poll(async () => (await run(page))?.t ?? -99, { timeout: 15_000 }).toBeGreaterThan(1);
  const startT = (await run(page))!.t;

  const frames = await page.evaluate(
    (ms) =>
      new Promise<number[]>((resolve) => {
        const out: number[] = [];
        let last = -1;
        let end = 0;
        const tick = (now: number) => {
          if (last < 0) end = now + ms;
          else out.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(tick);
          else resolve(out);
        };
        requestAnimationFrame(tick);
      }),
    60_000,
  );
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  const end = (await run(page))!;
  const sorted = [...frames].sort((a, b) => a - b);
  const worst = sorted[sorted.length - 1]!;
  const mean = frames.reduce((s, x) => s + x, 0) / frames.length;
  const p99 = sorted[Math.floor(sorted.length * 0.99)]!;
  // A frame that missed its vsync (over 1.5 of them, 25 ms) was dropped: it
  // took two, 33.3 ms, give or take timer jitter.
  const dropped = frames.filter((d) => d > 25).length;
  const stats = `${frames.length} frames, mean ${mean.toFixed(2)} ms, p99 ${p99.toFixed(1)} ms, worst ${worst.toFixed(1)} ms, ${dropped} dropped; song ${startT.toFixed(1)}→${end.t.toFixed(1)} s, ${end.judged} notes judged`;
  console.log(`number-line fps: ${stats}`);
  info.annotations.push({ type: 'fps', description: stats });

  // The song really ran the whole minute, notes and all.
  expect(end.end).toBeNull();
  expect(end.t - startT).toBeGreaterThan(55);
  expect(end.judged).toBeGreaterThan(300);
  // 60 fps: frames come every 16.7 ms on average and on 99% of frames. A
  // shared CI runner drops single frames whatever the page does (0 to 14 a
  // minute on runs of the same build), so the drops are logged above and the
  // check fails only on a real collapse: more than 2% dropped, or a frame
  // over 100 ms.
  expect(mean, stats).toBeLessThan(17.5);
  expect(p99, stats).toBeLessThan(20);
  expect(dropped, stats).toBeLessThanOrEqual(Math.floor(frames.length * 0.02));
  expect(worst, stats).toBeLessThan(100);
  expect(errors).toEqual([]);
});
