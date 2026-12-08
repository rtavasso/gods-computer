// The bird game's step 6 (docs/universes/birds.md): the habitats you build
// and go out to, the sanctuary spread in the book, and Perchance, the bird-cam
// betting app on the phone. Every new sample draws a real picture with no
// console errors, at desktop and phone sizes; and a play-through breaks ground
// on the feeder cam from the book, sleeps on it, goes out to the meadow the
// next morning and places a bet on a cam by tapping the phone.
// Screenshots: reports/out/screenshots/birds-<sample>-<project>.png and birds-step6-*.png.
//
// Its own file so it runs beside birds.spec.ts rather than after it: a
// software-rendered habitat takes a CI machine most of a minute to load.
import { existsSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { watchErrors } from './helpers.ts';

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

// src/birds/scene/samples.ts SCENE_SAMPLES (step 6's); the sanctuary spread last, as it opens over the yard
const SAMPLES: Record<string, readonly string[]> = {
  desktop: ['meadow', 'pond', 'woods', 'perchance', 'cap', 'sanctuary'],
  phone: ['pond', 'perchance', 'sanctuary'],
};

const LOAD = 120_000;
const STEP = 60_000;
// a habitat's model, and its first frame, on a software renderer
const PLACE = 120_000;

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).__birds?.ready === true, null, { timeout: LOAD });
}

async function probeAndFreeze(page: Page): Promise<{ mean: number; std: number }> {
  return page.evaluate(async () => {
    const b = (window as any).__birds;
    const [p] = await Promise.all([b.probe(), b.freeze()]);
    return p;
  });
}

async function shoot(page: Page, name: string, info: TestInfo): Promise<{ mean: number; std: number }> {
  const p = await probeAndFreeze(page);
  await page.screenshot({ path: `${OUT}/birds-${name}-${info.project.name}.png`, timeout: 60_000 });
  await page.evaluate(() => (window as any).__birds.thaw());
  return p;
}

/** A clock that moves a fixed fifth of a second a frame (see birds.spec.ts). */
async function frameClock(page: Page): Promise<void> {
  await page.evaluate(() => {
    const loop = (window as any).__birds.loop;
    let t = Date.now();
    loop.now = () => (t += 200);
    loop.lastWall = null;
  });
}

const phase = (page: Page): Promise<string> => page.evaluate(() => (window as any).__birds.loop.state.day.phase as string);

/** Run the game's own clock until the day reaches a phase (the pages in between turn over as they would in play). */
async function untilPhase(page: Page, want: string): Promise<void> {
  await page.waitForFunction(
    (w) => {
      const b = (window as any).__birds;
      if (b.loop.state.day.phase === w) return true;
      b.loop.advance(0.5);
      return false;
    },
    want,
    { timeout: STEP, polling: 100 },
  );
}

/** Tap a target on the phone's screen (ids as its home screen names them, e.g. 'perchance:cam:library'), once it's there: scrolling down to it as a thumb would. */
async function tapPhone(page: Page, match: string): Promise<string> {
  const handle = await page.waitForFunction(
    (m) => {
      const w = window as any;
      const t = (w.__birds.phone.hitTargets() as Array<{ id: string; x: number; y: number; w: number; h: number }>).find((h) => h.id.startsWith(m));
      if (!t) {
        w.__birds.phone.wheel(90);
        w.__tapSeen = null;
        return false;
      }
      // only once it has held still for a few drawn frames: a tap on a scroll still coasting just stops it
      const at = `${t.id}@${Math.round(t.x)},${Math.round(t.y)}`;
      const frames = w.__birds.frames as number;
      if (w.__tapSeen?.at !== at) {
        w.__tapSeen = { at, frames };
        return false;
      }
      return frames - w.__tapSeen.frames >= 4 ? t : false;
    },
    match,
    { timeout: STEP, polling: 150 },
  );
  const t = (await handle.jsonValue()) as { id: string; x: number; y: number; w: number; h: number };
  await page.evaluate((h) => {
    const p = (window as any).__birds.phone;
    const x = h.x + h.w / 2;
    const y = h.y + h.h / 2;
    p.pointerDown(x, y);
    p.pointerUp(x, y);
  }, t);
  return t.id;
}

test('birds step 6: the habitats, Perchance and the sanctuary spread draw', async ({ page }, info) => {
  const list = SAMPLES[info.project.name] ?? SAMPLES.desktop!;
  test.setTimeout(LOAD + list.length * PLACE);
  const errors = watchErrors(page);
  await page.goto(`./birds.html?sample=${list[0]}&still=1`);
  await ready(page);
  expect(await page.evaluate(() => (window as any).__birds.assets.missing)).toEqual([]);

  for (const id of list) {
    if (id !== list[0]) expect(await page.evaluate((i) => (window as any).__birds.showSample(i), id)).toBe(true);
    expect(await page.evaluate(() => (window as any).__birds.sample)).toBe(id);
    const where = await page.evaluate(() => ((window as any).__birds.loop.state.day.where as string | undefined) ?? 'yard');
    if (where !== 'yard') {
      // the habitat's own model is up, not the yard standing in for it
      await page.waitForFunction((w) => (window as any).__birds.places.showing() === w, where, { timeout: PLACE });
      expect(await page.evaluate(() => (window as any).__birds.places.failed())).toEqual([]);
    }
    if (id === 'sanctuary') await page.waitForTimeout(1500);
    const p = await shoot(page, id, info);
    expect(p.std, `${id}: the canvas has a picture on it`).toBeGreaterThan(8);
    expect(p.mean, id).toBeGreaterThan(20);
    expect(p.mean, id).toBeLessThan(250);
  }
  expect(errors).toEqual([]);
});

test('birds step 6: break ground on the feeder cam, out to the meadow, a bet on a cam', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one play-through; the samples cover the phone size');
  test.setTimeout(LOAD + PLACE + 300_000);
  page.setDefaultTimeout(STEP);
  const errors = watchErrors(page);
  await page.goto('./birds.html?seed=11&save=0&dpr=0.5');
  await ready(page);
  await frameClock(page);

  // a player some weeks in: money saved, a tube feeder up for the cam to point at
  expect(await phase(page)).toBe('morning');
  await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    s.money = 30000;
    s.owned.tube = true;
    s.rev++;
  });

  // the book's sanctuary plans, from the morning page: break ground on the cam
  await page.getByRole('button', { name: 'the sanctuary plans' }).click();
  await page.getByRole('button', { name: /^Break ground on Public feeder cam for/ }).click();
  await page.getByRole('button', { name: /^Yes: spend .* on Public feeder cam$/ }).click();
  await page.waitForFunction(() => (window as any).__birds.loop.state.sanctuary.building === 'cam', null, { timeout: STEP });
  expect(await page.evaluate(() => (window as any).__birds.loop.state.money)).toBe(26000);
  await page.waitForTimeout(1200);
  await shoot(page, 'step6-ground-broken', info);

  // back to today, out to the yard (with a building going up, the page offers the yard or the office), and the day runs to dusk
  await page.getByRole('tab', { name: 'Today’s page' }).click();
  await page.getByRole('button', { name: /^The yard: / }).click();
  await untilPhase(page, 'yard');
  await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    s.day.t = Math.max(s.day.t, 595);
  });
  await untilPhase(page, 'evening');

  // sleep: the crew finishes the cam overnight, and Perchance arrives on the phone
  await page.getByRole('button', { name: 'Go to sleep' }).click();
  await untilPhase(page, 'morning');
  const after = await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    return { open: s.sanctuary.open as string[], perchance: s.perchance.installed as boolean };
  });
  expect(after.open).toContain('cam');
  expect(after.perchance, 'Perchance installs the morning after you first have the money').toBe(true);

  // the meadow (its build sped past for the test), chosen on the morning page
  await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    s.sanctuary.open.push('meadow');
    s.rev++;
  });
  await page.locator('[data-key$="-where-meadow"]').first().click();
  await untilPhase(page, 'yard');
  expect(await page.evaluate(() => (window as any).__birds.loop.state.day.where)).toBe('meadow');
  await page.waitForFunction(() => (window as any).__birds.places.showing() === 'meadow', null, { timeout: PLACE });
  await page.waitForFunction(() => !(window as any).__birds.paper.blocking(), null, { timeout: STEP });
  const meadow = await shoot(page, 'step6-meadow', info);
  expect(meadow.std, 'the meadow is drawn').toBeGreaterThan(6);

  // Perchance: a cam, the favourite in one of its markets, $25, Place bet
  await page.evaluate(() => (window as any).__birds.phone.open('perchance'));
  const money0 = await page.evaluate(() => (window as any).__birds.loop.state.money as number);
  await tapPhone(page, 'perchance:cam:library');
  // the favourite in a market the app still takes bets on (first visitor closes a minute into the day, and the meadow may take longer to draw)
  const marketId = await page.evaluate(() => {
    const model = (window as any).__birds.loop.perchance();
    const cam = model.cams.find((c: any) => c.id === 'library');
    const open = cam.markets.filter((x: any) => x.state === 'open').sort((a: any, b: any) => b.closesIn - a.closesIn);
    const m = open[0];
    if (!m) return 'none open';
    const fav = m.outcomes.reduce((a: any, b: any) => (b.odds < a.odds ? b : a));
    return `${m.id}:${fav.id}`;
  });
  expect(marketId).not.toBe('none open');
  await tapPhone(page, `perchance:out:${marketId}`);
  await tapPhone(page, 'perchance:stake:25');
  await tapPhone(page, 'perchance:slip:place');
  await page.waitForFunction(() => (window as any).__birds.loop.state.perchance.bets.length === 1, null, { timeout: STEP });
  const bet = await page.evaluate(() => {
    const s = (window as any).__birds.loop.state;
    return { stake: s.perchance.bets[0].stake as number, money: s.money as number };
  });
  expect(bet.stake).toBe(25);
  expect(bet.money).toBe(money0 - 25);
  await shoot(page, 'step6-bet', info);

  expect(errors).toEqual([]);
});
