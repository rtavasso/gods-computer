// The bird game's 3D scene (birds.html, src/birds/game.ts): every sample state
// draws a real picture with no console errors, at desktop and phone sizes,
// and a photo goes from the raised phone into the roll, by mouse and by touch.
// Screenshots: reports/out/screenshots/birds-<sample>-<project>.png.
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { watchErrors } from './helpers.ts';

const OUT = 'reports/out/screenshots';

// src/birds/scene/samples.ts SCENE_SAMPLES
const SAMPLES = ['morning', 'yard', 'onhand', 'raised', 'reading', 'evening', 'journal', 'items', 'deal', 'dusk'] as const;

// A software-rendered 3D page loads slowly on a CI machine.
const LOAD = 120_000;

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).__birds?.ready === true, null, { timeout: LOAD });
}

/** Brightness of the next drawn frame: a blank or black canvas has no spread. */
async function probe(page: Page): Promise<{ mean: number; std: number }> {
  return page.evaluate(() => (window as any).__birds.probe());
}

/** Hold the last frame still while the screenshot is taken. */
async function shoot(page: Page, name: string, info: TestInfo): Promise<void> {
  await page.evaluate(() => (window as any).__birds.freeze());
  await page.screenshot({ path: `${OUT}/birds-${name}-${info.project.name}.png`, timeout: 60_000 });
  await page.evaluate(() => (window as any).__birds.thaw());
}

async function perf(page: Page, info: TestInfo, label: string): Promise<void> {
  const p = await page.evaluate(() => {
    const b = (window as any).__birds;
    return { fps: b.fps as number, ms: b.frameMs as number, ...b.stats() };
  });
  // a software renderer on a shared machine says little about a player's GPU; recorded, not asserted
  info.annotations.push({ type: 'birds-perf', description: `${label}: ${p.fps.toFixed(1)} fps, ${p.ms.toFixed(1)} ms cpu/frame, ${p.sceneCalls} scene draws, ${p.triangles} triangles, dpr ${p.dpr}, ${p.birds} birds` });
}

const raise = (page: Page): Promise<number> => page.evaluate(() => (window as any).__birds.loop.state.phone.raise as number);
const rollSize = (page: Page): Promise<number> => page.evaluate(() => (window as any).__birds.loop.state.roll.length as number);

for (const id of SAMPLES) {
  test(`birds scene: the ${id} sample draws`, async ({ page }, info) => {
    test.setTimeout(LOAD + 60_000);
    const errors = watchErrors(page);
    await page.goto(`./birds.html?sample=${id}&still=1`);
    await ready(page);
    expect(await page.evaluate(() => (window as any).__birds.assets.missing)).toEqual([]);
    expect(await page.evaluate(() => (window as any).__birds.sample)).toBe(id);
    const p = await probe(page);
    expect(p.std, 'the canvas has a picture on it').toBeGreaterThan(8);
    expect(p.mean).toBeGreaterThan(20);
    expect(p.mean).toBeLessThan(250);
    // the loading page is gone once the yard is up
    await expect(page.getByTestId('birds-loading')).toHaveCount(0, { timeout: 10_000 });
    await shoot(page, id, info);
    if (id === 'onhand') await perf(page, info, `${id} ${info.project.name}`);
    expect(errors).toEqual([]);
  });
}

test('birds: hand out, raise the phone, shutter, and the photo lands in the roll', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mouse and keys; the phone project taps below');
  test.setTimeout(LOAD + 120_000);
  const errors = watchErrors(page);
  await page.goto('./birds.html?seed=11&save=0');
  await ready(page);
  await expect(page.getByTestId('birds-canvas')).toBeVisible();

  // the morning page first: start the day
  if ((await page.evaluate(() => (window as any).__birds.loop.state.day.phase)) === 'morning') {
    await page.evaluate(() => (window as any).__birds.paperAct({ kind: 'startDay' }));
  }
  await page.waitForFunction(() => (window as any).__birds.loop.state.day.phase === 'yard', null, { timeout: 30_000 });
  await page.waitForFunction(() => !(window as any).__birds.paper.blocking(), null, { timeout: 30_000 });

  // the seed hand out
  await page.mouse.move(640, 420);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => (window as any).__birds.loop.state.hand.out === true, null, { timeout: 10_000 });

  // raise the phone: the raise key, held (it toggles or holds, depending on the scheme)
  await page.keyboard.down('KeyE');
  try {
    await page.waitForFunction(() => (window as any).__birds.loop.state.phone.raise >= 0.98, null, { timeout: 20_000 });
  } catch {
    // the other documented way: hold the right mouse button
    await page.keyboard.up('KeyE');
    await page.mouse.down({ button: 'right' });
    await page.waitForFunction(() => (window as any).__birds.loop.state.phone.raise >= 0.98, null, { timeout: 20_000 });
  }
  await page.waitForTimeout(600); // the viewfinder settles
  const before = await probe(page);
  expect(before.std, 'the viewfinder shows the yard').toBeGreaterThan(6);
  await shoot(page, 'play-raised', info);

  // shutter: a left click
  const shots0 = await rollSize(page);
  await page.mouse.down({ button: 'left' });
  await page.waitForTimeout(120);
  await page.mouse.up({ button: 'left' });
  await page.waitForFunction((n) => (window as any).__birds.loop.state.roll.length > n, shots0, { timeout: 20_000 });
  const photo = await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    return s.roll[s.roll.length - 1].id as string;
  });
  await page.waitForFunction((pid) => (window as any).__birds.photoReady(pid), photo, { timeout: 20_000 });
  const size = await page.evaluate((pid) => (window as any).__birds.photoSize(pid), photo);
  expect(size, 'the photo is a real picture, 4:5').not.toBeNull();
  expect(size.w / size.h).toBeCloseTo(0.8, 2);
  await page.waitForTimeout(300);
  await shoot(page, 'play-shot', info);
  await perf(page, info, 'play raised desktop');

  expect(await raise(page)).toBeGreaterThan(0.9);
  expect(errors).toEqual([]);
});

test('birds: on a touch screen the camera key raises the phone and the shutter key takes a photo', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch keys');
  test.setTimeout(LOAD + 120_000);
  const errors = watchErrors(page);
  await page.goto('./birds.html?seed=11&save=0');
  await ready(page);
  if ((await page.evaluate(() => (window as any).__birds.loop.state.day.phase)) === 'morning') {
    await page.evaluate(() => (window as any).__birds.paperAct({ kind: 'startDay' }));
  }
  await page.waitForFunction(() => (window as any).__birds.loop.state.day.phase === 'yard', null, { timeout: 30_000 });
  await page.waitForFunction(() => !(window as any).__birds.paper.blocking(), null, { timeout: 30_000 });

  const key = async (action: string): Promise<{ x: number; y: number; w: number; h: number }> => {
    await page.waitForFunction((a) => (window as any).__birds.keys().some((k: any) => k.action === a), action, { timeout: 20_000 });
    return page.evaluate((a) => (window as any).__birds.keys().find((k: any) => k.action === a), action);
  };
  const tap = async (k: { x: number; y: number; w: number; h: number }): Promise<void> => {
    await page.touchscreen.tap(k.x + k.w / 2, k.y + k.h / 2);
  };

  await shoot(page, 'touch-lowered', info);
  await tap(await key('raise'));
  await page.waitForFunction(() => (window as any).__birds.loop.state.phone.raise >= 0.98, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  const shots0 = await rollSize(page);
  await tap(await key('shutter'));
  await page.waitForFunction((n) => (window as any).__birds.loop.state.roll.length > n, shots0, { timeout: 20_000 });
  await page.waitForTimeout(300);
  await shoot(page, 'touch-shot', info);
  await perf(page, info, 'play raised phone');

  // and down again
  await tap(await key('lower'));
  await page.waitForFunction(() => (window as any).__birds.loop.state.phone.raise <= 0.02, null, { timeout: 20_000 });
  expect(errors).toEqual([]);
});
