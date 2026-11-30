// Cooldown in a real browser: a match plays on the single-universe page with
// keyboard and mouse, the touch layout's targets are big enough at 360 px,
// and frame rate holds with 40 units under a 4x CPU slowdown. Screenshots
// are also printed to the log (CDSHOT lines, base64 JPEG) so a session that
// can't download artifacts can still look at them.
import { expect, test, type Page } from '@playwright/test';
import { watchErrors } from './helpers.ts';

const SAMPLES = ['cooldown-select', 'cooldown-laning', 'cooldown-tower', 'cooldown-shop', 'cooldown-end'];

async function printShot(page: Page, name: string): Promise<void> {
  const jpg = await page.screenshot({ type: 'jpeg', quality: 62 });
  const b64 = jpg.toString('base64');
  const size = 9000;
  const n = Math.ceil(b64.length / size);
  for (let i = 0; i < n; i++) console.log(`CDSHOT ${name} ${i + 1}/${n} ${b64.slice(i * size, (i + 1) * size)}`);
}

async function units(page: Page): Promise<number> {
  return page.evaluate(() => {
    const m = (window as any).__play?.solo?.slot?.state?.match;
    return m ? m.units.filter((u: { alive: boolean }) => u.alive).length : 0;
  });
}

test('cooldown: the gallery frames at phone and desktop width', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'explicit viewports');
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  for (const [w, h, label] of [
    [360, 760, 'phone'],
    [1280, 800, 'desktop'],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const id of SAMPLES) {
      await page.goto(`./index.html?sample=${id}&freeze=1`);
      await page.waitForLoadState('networkidle');
      await expect(page.getByTestId('cooldown')).toBeVisible();
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${id} at ${w}px`).toBeLessThanOrEqual(1);
      await printShot(page, `${id}-${label}`);
    }
  }
  expect(errors).toEqual([]);
});

test('cooldown: a match on the single-universe page, with keyboard and mouse', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop controls');
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await page.goto('./play.html?u=cooldown&fresh=1');
  await expect(page.getByTestId('cooldown')).toBeVisible();
  await page.getByTestId('cd-hero-aster').click();
  await page.getByTestId('cd-start').click();
  await expect(page.locator('.cd-hud')).toBeVisible();
  // Buy the suggested item, close the shop, walk out and cast.
  const next = page.locator('.cd-item.next');
  if (await next.count()) await next.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cd-shop')).toBeHidden();
  const canvas = page.locator('canvas.cd-world');
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.5, { button: 'right' });
  await page.keyboard.press('Shift+Q');
  await page.waitForTimeout(3000);
  const x = await page.evaluate(() => (window as any).__play.solo.slot.state.match.units.find((u: any) => u.kind === 'hero' && u.team === 0).x);
  expect(x).toBeGreaterThan(600);
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.45);
  await page.keyboard.press('q');
  // Escape opens the game's own menu and pauses; Resume carries on.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cd-resume')).toBeVisible();
  const t0 = await page.evaluate(() => (window as any).__play.solo.slot.state.match.tick);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).__play.solo.slot.state.match.tick)).toBe(t0);
  await page.getByTestId('cd-resume').click();
  await printShot(page, 'live-desktop');

  // Frame rate with a full lane, under a 4x CPU slowdown. A lane rarely holds 40 units at
  // once, so once both waves are out, copies of the minions crowd it to 40.
  const deadline = Date.now() + 60_000;
  while ((await units(page)) < 22 && Date.now() < deadline) await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const m = (window as any).__play.solo.slot.state.match;
    const minions = m.units.filter((u: any) => u.alive && (u.kind === 'melee' || u.kind === 'caster' || u.kind === 'siege'));
    let i = 0;
    while (m.units.filter((u: any) => u.alive).length < 40 && minions.length > 0) {
      const c = JSON.parse(JSON.stringify(minions[i++ % minions.length]));
      c.id = m.nextId++;
      c.x += (c.team === 0 ? -1 : 1) * (60 + 40 * Math.floor(i / minions.length));
      c.target = 0;
      m.units.push(c);
    }
  });
  const n = await units(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const fps = await page.evaluate(
    () =>
      new Promise<{ fps: number; worst: number }>((resolve) => {
        let frames = 0;
        let last = performance.now();
        let worst = 0;
        const t0 = last;
        const step = (t: number) => {
          frames++;
          worst = Math.max(worst, t - last);
          last = t;
          if (t - t0 < 4000) requestAnimationFrame(step);
          else resolve({ fps: (frames * 1000) / (t - t0), worst });
        };
        requestAnimationFrame(step);
      }),
  );
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(`CDPERF units=${n} fps=${fps.fps.toFixed(1)} worstFrameMs=${fps.worst.toFixed(1)} (4x CPU slowdown)`);
  await printShot(page, 'live-desktop-busy');
  expect(n).toBeGreaterThanOrEqual(40);
  expect(fps.fps).toBeGreaterThan(50);
  expect(errors).toEqual([]);
});

test('cooldown: touch controls at 360 px', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop', 'explicit device');
  test.setTimeout(90_000);
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await page.goto('./play.html?u=cooldown&fresh=1');
  await page.getByTestId('cd-hero-rook').tap();
  await page.getByTestId('cd-start').tap();
  await expect(page.locator('.cd-hud')).toBeVisible();
  await expect(page.locator('.cd.touch')).toBeVisible();
  await page.locator('.cd-shop [data-close]').tap();
  // Every control you can press in the HUD is at least 44 x 44.
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="cooldown"] button')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (r.width < 44 || r.height < 44) out.push(`${el.className || el.tagName} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`);
    }
    return out;
  });
  expect(small).toEqual([]);
  // The attack button finds a target, and an ability tap sends a cast.
  await page.getByTestId('cd-rank-0').tap();
  const before = await page.evaluate(() => (window as any).__play.solo.slot.state.log.length);
  await page.getByTestId('cd-attack').tap();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__play.solo.slot.state.log.length)).toBeGreaterThan(before);
  await page.waitForTimeout(16_000);
  await printShot(page, 'live-phone');
  expect(errors).toEqual([]);
  await ctx.close();
});
