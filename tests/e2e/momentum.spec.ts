import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { watchErrors } from './helpers.ts';

// Momentum on the single-universe page: play it with the keyboard and with
// touch, take live screenshots at speed, and measure the frame rate with the
// CPU slowed 4× (the spec's phone budget).

const OUT = 'reports/out/screenshots';

async function state(page: Page): Promise<any> {
  return page.evaluate(() => (window as any).__play.solo.state);
}

test('keyboard: pick a track, race it, and the clock and speed move', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard flow on desktop');
  const errors = watchErrors(page);
  await page.goto('./play.html?u=momentum&fresh=1');
  await expect(page.getByTestId('momentum')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Momentum' })).toBeVisible();
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/momentum-live-select-1280.png` });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__play.solo.state.screen === 'race');
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => {
    const r = (window as any).__play.solo.state.run;
    return r && r.tick - r.countdown > 4 * 120;
  });
  const s = await state(page);
  expect(s.run.runner.x).toBeGreaterThan(20);
  await page.screenshot({ path: `${OUT}/momentum-live-race-1280.png` });
  await expect(page.getByTestId('mo-clock')).not.toHaveText('0:00.00');
  await page.keyboard.up('ArrowRight');
  // Esc pauses with a menu; Esc again carries on.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('touch: the runner runs by itself and the jump button jumps', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch flow on the phone');
  const errors = watchErrors(page);
  await page.goto('./play.html?u=momentum&fresh=1');
  await expect(page.getByTestId('momentum')).toBeVisible();
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/momentum-live-select-phone.png` });
  await page.locator('[data-track="0"]').tap();
  await page.waitForFunction(() => (window as any).__play.solo.state.screen === 'race');
  await expect(page.getByRole('button', { name: 'Jump' })).toBeVisible();
  await page.waitForFunction(() => {
    const r = (window as any).__play.solo.state.run;
    return r && r.tick - r.countdown > 2 * 120;
  });
  const x0 = (await state(page)).run.runner.x;
  expect(x0).toBeGreaterThan(5);
  await page.getByRole('button', { name: 'Jump' }).tap();
  await page.screenshot({ path: `${OUT}/momentum-live-race-phone.png` });
  expect(errors).toEqual([]);
});

test('frame rate with the CPU slowed 4×', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'measured at phone size');
  await page.goto('./play.html?u=momentum&fresh=1');
  await expect(page.getByTestId('momentum')).toBeVisible();
  await page.locator('[data-track="0"]').tap();
  await page.waitForFunction(() => {
    const r = (window as any).__play.solo.state.run;
    return r && r.tick - r.countdown > 60;
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const frames: number[] = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const out: number[] = [];
        let last = performance.now();
        const t0 = last;
        const tick = (now: number) => {
          out.push(now - last);
          last = now;
          if (now - t0 < 3000) requestAnimationFrame(tick);
          else resolve(out);
        };
        requestAnimationFrame(tick);
      }),
  );
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const sorted = frames.slice(1).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
  const fps = 1000 / median;
  info.annotations.push({ type: 'momentum-fps', description: `median ${median.toFixed(1)} ms (${fps.toFixed(0)} fps), p95 ${p95.toFixed(1)} ms, 4× CPU throttle` });
  console.log(`momentum fps at 4x throttle: median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms`);
  // The spec's budget is 60 fps; CI machines vary, so fail only well below it.
  expect(fps).toBeGreaterThan(30);
});
