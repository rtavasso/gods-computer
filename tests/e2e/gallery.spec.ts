// Screenshots every gallery frame (each sample state at phone, tablet and
// desktop widths) into reports/out/screenshots, with a manifest the CI report
// page reads. Also checks each frame for horizontal overflow and errors.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Shot } from '../../src/gallery/shots.ts';

const OUT = 'reports/out/screenshots';

test.describe.configure({ mode: 'serial' });

test('gallery frames', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'screenshots are taken once, with explicit viewports');
  test.setTimeout(180_000);
  mkdirSync(OUT, { recursive: true });
  const manifest: Record<string, unknown>[] = [];
  const problems: string[] = [];
  // The shot list comes from the built gallery page itself: samples are found
  // by Vite (import.meta.glob), which Playwright's own loader can't do.
  await page.goto('./gallery.html?list=1');
  const shots = await page.evaluate(() => (window as unknown as { __shots: Shot[] }).__shots);
  expect(shots.length).toBeGreaterThan(10);
  // Each universe adds its samples at three widths, so the limit grows with
  // the gallery (about a second a frame in CI, with room to spare).
  test.setTimeout(60_000 + shots.length * 3_000);
  for (const shot of shots) {
    const errors: string[] = [];
    const onConsole = (m: { type(): string; text(): string }) => {
      if (m.type() === 'error') errors.push(m.text());
    };
    const onError = (e: Error) => errors.push(String(e));
    page.on('console', onConsole);
    page.on('pageerror', onError);
    await page.setViewportSize({ width: shot.w, height: shot.h });
    await page.goto(`./${shot.url}`);
    await page.waitForLoadState('networkidle');
    if (shot.ready) await page.waitForSelector('body[data-ready="1"]', { timeout: 30_000 });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const text = await page.evaluate(() => document.body.innerText);
    const bad = /NaN|Infinity|undefined/.exec(text)?.[0];
    await page.screenshot({ path: `${OUT}/${shot.name}.png` });
    page.off('console', onConsole);
    page.off('pageerror', onError);
    if (overflow > 1) problems.push(`${shot.name}: page is ${overflow}px wider than the screen`);
    if (bad) problems.push(`${shot.name}: shows "${bad}"`);
    for (const e of errors) problems.push(`${shot.name}: ${e}`);
    manifest.push({ ...shot, file: `screenshots/${shot.name}.png`, overflow, bad: bad ?? null, errors });
  }
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));
  expect(problems).toEqual([]);
});
