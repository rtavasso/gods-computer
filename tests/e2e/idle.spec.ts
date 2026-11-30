// The idle layer's screens (D-032, D-034): the patch bay, parts on the computer board,
// the complexity sheet and the mirror, driven like a player would.
import { expect, test, type Page } from '@playwright/test';
import { closeDialog, isPhone, openTab, watchErrors } from './helpers.ts';

const state = (page: Page) => page.evaluate(() => (window as any).__game.state);

test('the patch bay sends a cable to the bin and retunes a pipe', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?sample=idle-layer');
  await openTab(page, 'Computer');
  await page.getByRole('button', { name: 'Open the patch bay', exact: true }).click();
  const bay = page.getByRole('dialog');
  await expect(bay).toContainText('PATCH BAY');
  const second = (await state(page)).pipes[0].to as string;
  const secondName = (await bay.locator(`[data-cable="${second}"] strong`).textContent())!.trim();

  // The second universe's cable goes to the compiler; send it to the bin.
  const jacks = bay.getByRole('group', { name: `Where ${secondName}'s stdout goes` });
  await jacks.getByRole('button', { name: 'BIN' }).click();
  await expect.poll(async () => (await state(page)).bins).toContain(second);
  await expect(jacks.getByRole('button', { name: 'BIN' })).toHaveAttribute('aria-pressed', 'true');

  // hello.c's pipe tunes one constant; pick another.
  const hello = bay.getByRole('group', { name: "Where Hello, World's stdout goes" });
  await hello.getByRole('button', { name: 'PIPE' }).click();
  const before = (await state(page)).pipes[0].port as string;
  await bay.getByRole('button', { name: /^Tune / }).first().click();
  await expect.poll(async () => (await state(page)).pipes[0].port).not.toBe(before);
  await closeDialog(page);
  expect(errors).toEqual([]);
});

test('the complexity sheet leads to the mirror, and reflecting takes two presses', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?sample=reflection-ready');
  await page.getByRole('button', { name: /complexity/i }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Reflection is open.');
  await sheet.getByRole('button', { name: 'Look in the mirror' }).click();
  const mirror = page.getByRole('dialog');
  await expect(mirror).toContainText('THE MIRROR');
  await mirror.getByRole('button', { name: 'Reflect', exact: true }).click();
  // The first press only asks.
  expect((await state(page)).counters.reflections).toBe(0);
  await mirror.getByRole('button', { name: /^Reflect for \d+ insight$/ }).click();
  await expect.poll(async () => (await state(page)).counters.reflections).toBe(1);
  expect((await state(page)).meta.insight).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});

test('a part is built from cycles and a universe’s material', async ({ page }) => {
  await page.goto('./?sample=idle-layer');
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.state.computer.compute = g.state.computer.compute.add(1e12);
    g.state.materials['hello-world'] = g.state.materials['hello-world'].add(1e12);
  });
  if (await isPhone(page)) await openTab(page, 'Computer');
  const before = (await state(page)).parts.toolchain ?? 0;
  const card = page.locator('[data-card="p-toolchain"]');
  await card.getByRole('button').first().click();
  await expect.poll(async () => (await state(page)).parts.toolchain ?? 0).toBe(before + 1);
});

test('the dialogs’ controls are big enough to tap on a phone', async ({ page }) => {
  for (const [sample, dialog] of [
    ['idle-layer', 'patch'],
    ['idle-layer', 'sheet'],
    ['reflection-ready', 'mirror'],
    ['after-reflection', 'mirror'],
    ['earning', 'ledger'],
    ['idle-layer', 'game'],
  ]) {
    await page.goto(`./?sample=${sample}&freeze=1&dialog=${dialog}`);
    await expect(page.getByRole('dialog')).toBeVisible();
    if (!(await isPhone(page))) continue;
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('[role="dialog"] button')]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44))
        .map(({ el, r }) => `${el.textContent?.trim() || el.getAttribute('aria-label')} ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
    expect(small, `${sample} ${dialog}`).toEqual([]);
  }
});

test('each universe opens its own screen, cycles explain themselves, and hovering shows a tip', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?sample=earning');
  await openTab(page, 'Universes');
  await page.getByRole('button', { name: /^Hello, World/ }).and(page.locator('button.tile')).click();
  const screen = page.getByRole('dialog');
  await expect(screen).toContainText('HELLO, WORLD');
  await expect(screen).toContainText('UPGRADES');
  await expect(screen.getByRole('button', { name: /^(Play|Back to) Hello, World$/ })).toBeVisible();
  await closeDialog(page);

  // A universe not written yet sits in the grid with what it needs.
  await expect(page.locator('article.tile.locked').first()).toBeVisible();

  // The cycles readout opens where they come from.
  await page.getByTestId('cycles').click();
  const ledger = page.getByRole('dialog');
  await expect(ledger).toContainText('EARNING NOW');
  await expect(ledger).toContainText('Hello, World');
  await closeDialog(page);

  // A tip on hover, gone when the pointer leaves.
  if (!(await isPhone(page))) {
    await page.getByTestId('cycles').hover();
    await expect(page.getByRole('tooltip')).toBeVisible();
    await page.mouse.move(2, 2);
    await expect(page.getByRole('tooltip')).toBeHidden();
  }
  expect(errors).toEqual([]);
});
