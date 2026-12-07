// The bird game's 3D scene (birds.html, src/birds/game.ts): every sample state
// draws a real picture with no console errors, at desktop and phone sizes,
// and a photo goes from the raised phone into the roll, by mouse and by touch.
// Screenshots: reports/out/screenshots/birds-<sample>-<project>.png.
//
// A software-rendered frame of this scene takes a CI machine seconds, and a
// page load most of a minute, so each project loads the page once and shows
// the samples in place (__birds.showSample), and the play flows run the game's
// own clock between the few frames they draw (loop.advance), as a player's
// seconds would pass, instead of waiting frame by frame.
import { existsSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// A sandbox without Playwright's own browser keeps one at /tmp/chromium; CI has
// no such file and keeps its own browser untouched.
const LOCAL_CHROMIUM = '/tmp/chromium';
if (existsSync(LOCAL_CHROMIUM)) {
  test.use({
    launchOptions: {
      executablePath: LOCAL_CHROMIUM,
      args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  });
}

const OUT = 'reports/out/screenshots';

// src/birds/scene/samples.ts SCENE_SAMPLES, in an order that keeps the paper
// pages last (each opens over the one before). The phone shows the moments
// that change most at its size.
const SAMPLES: Record<string, readonly string[]> = {
  desktop: ['yard', 'onhand', 'raised', 'reading', 'items', 'deal', 'dusk', 'morning', 'evening', 'journal'],
  phone: ['onhand', 'raised', 'reading', 'evening', 'journal'],
};
const PAGES = new Set(['morning', 'evening', 'journal']);

// A software-rendered 3D page loads slowly on a CI machine, and a step that
// waits for the game to see an input waits on a frame or two.
const LOAD = 120_000;
const STEP = 60_000;

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).__birds?.ready === true, null, { timeout: LOAD });
}

/** Brightness of the next drawn frame: a blank or black canvas has no spread. */
async function probe(page: Page): Promise<{ mean: number; std: number }> {
  return page.evaluate(() => (window as any).__birds.probe());
}

/** Brightness of the next frame, which then stays on screen (both asked in one go, so they wait on the same draw). */
async function probeAndFreeze(page: Page): Promise<{ mean: number; std: number }> {
  return page.evaluate(async () => {
    const b = (window as any).__birds;
    const [p] = await Promise.all([b.probe(), b.freeze()]);
    return p;
  });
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

// The play flows check the rules and the controls, not the drawing (the
// samples above are the pictures to judge), so they draw at half the pixels
// (&dpr=0.5): three times the frames on a software renderer.

/**
 * Give the game a clock that moves a fixed fifth of a second per frame. A
 * software renderer on a busy machine can take seconds a frame, and the game
 * counts any frame over a quarter second as time away (it rests your hands),
 * so the play flows would never get going on wall time.
 */
async function frameClock(page: Page): Promise<void> {
  await page.evaluate(() => {
    const loop = (window as any).__birds.loop;
    let t = Date.now();
    loop.now = () => (t += 200);
    loop.lastWall = null;
  });
}

/** Hold the seed hand out and still until a bird is on it (the sim is run on in steps, so the test needn't wait out the yard's minutes). */
async function birdLands(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const b = (window as any).__birds;
      const on = (): boolean => b.loop.state.birds.some((x: any) => x.phase === 'onHand');
      // up to ten seconds of the yard per look, stopping the moment one lands
      for (let i = 0; i < 40 && !on(); i++) b.loop.advance(0.25);
      return on();
    },
    null,
    { timeout: 90_000, polling: 200 },
  );
}

/** The photo shows in Avian's roll (the app's own model, what its Post tab lists). */
async function inAviansRoll(page: Page, id: string): Promise<boolean> {
  return page.evaluate((pid) => (window as any).__birds.loop.model().roll.some((p: any) => p.id === pid), id);
}

/** The handwriting face the hints and pages use has really loaded (no stock font standing in). */
async function handFontLoaded(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Birds Paper Hand' && f.status === 'loaded');
  });
}

test('birds scene: every sample draws', async ({ page }, info) => {
  const list = SAMPLES[info.project.name] ?? SAMPLES.desktop!;
  test.setTimeout(LOAD + list.length * 45_000);
  const errors = watchErrors(page);
  await page.goto(`./birds.html?sample=${list[0]}&still=1`);
  await ready(page);
  expect(await page.evaluate(() => (window as any).__birds.assets.missing)).toEqual([]);
  // the loading page is gone once the yard is up
  await expect(page.getByTestId('birds-loading')).toHaveCount(0, { timeout: 10_000 });
  expect(await handFontLoaded(page), 'the hints are in the handwriting face').toBe(true);

  let prev = '';
  for (const id of list) {
    if (id !== list[0]) expect(await page.evaluate((i) => (window as any).__birds.showSample(i), id)).toBe(true);
    expect(await page.evaluate(() => (window as any).__birds.sample)).toBe(id);
    // a paper page opening or closing turns over a moment
    if (PAGES.has(id) || PAGES.has(prev)) await page.waitForTimeout(1500);
    // read back and hold the same frame: one draw for both, asked for together
    const p = await probeAndFreeze(page);
    expect(p.std, `${id}: the canvas has a picture on it`).toBeGreaterThan(8);
    expect(p.mean, id).toBeGreaterThan(20);
    expect(p.mean, id).toBeLessThan(250);
    await page.screenshot({ path: `${OUT}/birds-${id}-${info.project.name}.png`, timeout: 60_000 });
    await page.evaluate(() => (window as any).__birds.thaw());
    if (id === 'onhand') await perf(page, info, `${id} ${info.project.name}`);
    prev = id;
  }
  expect(errors).toEqual([]);
});

test('birds: hand out, raise the phone, shutter, and the photo lands in the roll', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'mouse and keys; the phone project taps below');
  test.setTimeout(LOAD + 240_000);
  const errors = watchErrors(page);
  await page.goto('./birds.html?seed=11&save=0&dpr=0.5');
  await ready(page);
  await expect(page.getByTestId('birds-canvas')).toBeVisible();

  // the morning page first: start the day
  if ((await page.evaluate(() => (window as any).__birds.loop.state.day.phase)) === 'morning') {
    await page.evaluate(() => (window as any).__birds.paperAct({ kind: 'startDay' }));
  }
  await page.waitForFunction(() => (window as any).__birds.loop.state.day.phase === 'yard', null, { timeout: STEP });
  await page.waitForFunction(() => !(window as any).__birds.paper.blocking(), null, { timeout: STEP });
  await frameClock(page);

  // the seed hand out: Space, as the game's own clock runs on
  await page.mouse.move(640, 420);
  await page.keyboard.press('Space');
  await page.waitForFunction(
    () => {
      const b = (window as any).__birds;
      if (b.loop.state.hand.out === true) return true;
      b.loop.advance(0.5);
      return false;
    },
    null,
    { timeout: STEP, polling: 100 },
  );

  // a bird comes to the hand
  await birdLands(page);
  await shoot(page, 'play-landed', info);

  // raise the phone: hold W (the right mouse button is the other way); the raise
  // is the game's own pace, so running its clock is the same raise a player sees
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    () => {
      const b = (window as any).__birds;
      if (b.loop.state.phone.raise >= 0.98) return true;
      b.loop.advance(0.5);
      return false;
    },
    null,
    { timeout: STEP, polling: 100 },
  );
  await page.keyboard.up('KeyW');
  const before = await probe(page);
  expect(before.std, 'the viewfinder shows the yard').toBeGreaterThan(6);

  // shutter: a left click (held until the game has seen it)
  const shots0 = await rollSize(page);
  await page.mouse.down({ button: 'left' });
  await page.waitForFunction(
    (n) => {
      const b = (window as any).__birds;
      if (b.loop.state.roll.length > n) return true;
      b.loop.advance(0.05);
      return false;
    },
    shots0,
    { timeout: STEP, polling: 100 },
  );
  await page.mouse.up({ button: 'left' });
  const photo = await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    return s.roll[s.roll.length - 1].id as string;
  });
  // the picture itself is drawn on the next frame
  await page.waitForFunction((pid) => (window as any).__birds.photoReady(pid), photo, { timeout: 60_000 });
  const size = await page.evaluate((pid) => (window as any).__birds.photoSize(pid), photo);
  expect(size, 'the photo is a real picture, 4:5').not.toBeNull();
  expect(size.w / size.h).toBeCloseTo(0.8, 2);
  expect(await inAviansRoll(page, photo), "the photo is in Avian's roll").toBe(true);
  await shoot(page, 'play-shot', info);
  await perf(page, info, 'play raised desktop');

  expect(await raise(page)).toBeGreaterThan(0.9);
  expect(errors).toEqual([]);
});

test('birds: on a touch screen the camera key raises the phone and the shutter key takes a photo', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch keys');
  test.setTimeout(LOAD + 240_000);
  const errors = watchErrors(page);
  await page.goto('./birds.html?seed=11&save=0&dpr=0.5');
  await ready(page);
  if ((await page.evaluate(() => (window as any).__birds.loop.state.day.phase)) === 'morning') {
    await page.evaluate(() => (window as any).__birds.paperAct({ kind: 'startDay' }));
  }
  await page.waitForFunction(() => (window as any).__birds.loop.state.day.phase === 'yard', null, { timeout: STEP });
  await page.waitForFunction(() => !(window as any).__birds.paper.blocking(), null, { timeout: STEP });
  await frameClock(page);

  const key = async (action: string): Promise<{ x: number; y: number; w: number; h: number }> => {
    await page.waitForFunction((a) => (window as any).__birds.keys().some((k: any) => k.action === a), action, { timeout: STEP });
    return page.evaluate((a) => (window as any).__birds.keys().find((k: any) => k.action === a), action);
  };
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: 'touchStart' | 'touchEnd', k?: { x: number; y: number; w: number; h: number }): Promise<void> => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: k ? [{ x: k.x + k.w / 2, y: k.y + k.h / 2, id: 1 }] : [] });
  };
  /** Run the game's clock on until `phone.raise` passes `to` (up) or falls under it (down). */
  const raiseTo = (to: number, up: boolean): Promise<unknown> =>
    page.waitForFunction(
      ([t, u]) => {
        const b = (window as any).__birds;
        const r = b.loop.state.phone.raise as number;
        if (u ? r >= t : r <= t) return true;
        b.loop.advance(0.5);
        return false;
      },
      [to, up] as const,
      { timeout: STEP, polling: 100 },
    );

  await shoot(page, 'touch-lowered', info);
  // the hints speak touch here: no keys or mouse
  const hints = await page.evaluate(() => document.body.innerText);
  expect(hints).not.toMatch(/\bmouse\b|Hold W\b|\bShift\b|\bClick\b/);

  // the camera key raises while it's held
  await touch('touchStart', await key('raise'));
  await raiseTo(0.98, true);
  await touch('touchEnd');
  const shots0 = await rollSize(page);
  // the shutter key, held until the game has seen it
  await touch('touchStart', await key('shutter'));
  await page.waitForFunction(
    (n) => {
      const b = (window as any).__birds;
      if (b.loop.state.roll.length > n) return true;
      b.loop.advance(0.05);
      return false;
    },
    shots0,
    { timeout: STEP, polling: 100 },
  );
  await touch('touchEnd');
  const tapped = await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    return s.roll[s.roll.length - 1].id as string;
  });
  expect(await inAviansRoll(page, tapped), "the photo is in Avian's roll").toBe(true);
  await shoot(page, 'touch-shot', info);
  await perf(page, info, 'play raised phone');

  // and down again
  await touch('touchStart', await key('lower'));
  await raiseTo(0.02, false);
  await touch('touchEnd');
  expect(errors).toEqual([]);
});
