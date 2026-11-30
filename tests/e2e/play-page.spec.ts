import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The single-universe page (play.html): each universe alone, full screen.

test('the list links every universe', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./play.html');
  await expect(page.getByRole('heading', { name: 'Universes' })).toBeVisible();
  const links = page.getByRole('listitem').getByRole('link');
  expect(await links.count()).toBeGreaterThanOrEqual(2);
  await links.first().click();
  await expect(page).toHaveURL(/play\.html\?u=/);
  await expect(page.getByTestId('play')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a universe fills the window; the menu comes and goes; the run survives a reload', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./play.html?u=hello-world&fresh=1');
  const view = page.getByTestId('universe-viewport');
  await expect(view).toBeVisible();
  const box = (await view.boundingBox())!;
  const size = page.viewportSize()!;
  expect(box.width).toBeGreaterThan(size.width - 2);
  expect(box.height).toBeGreaterThan(size.height - 2);
  await expect(page.getByTestId('computer')).toHaveCount(0);

  // Play a little, then the menu: version, constants, start over.
  await page.waitForFunction(() => (window as any).__play.solo.time > 1);
  await page.getByTestId('to-menu').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.evaluate(() => (window as any).__play.save());
  const before = await page.evaluate(() => (window as any).__play.solo.time);
  await page.goto('./play.html?u=hello-world');
  await expect(view).toBeVisible();
  expect(await page.evaluate(() => (window as any).__play.solo.time)).toBeGreaterThanOrEqual(before);
  expect(errors).toEqual([]);
});

test('an unknown universe lists the real ones', async ({ page }) => {
  await page.goto('./play.html?u=nope');
  await expect(page.getByText('No universe called "nope".')).toBeVisible();
});

test('no serious accessibility problems on the play page', async ({ page }) => {
  for (const url of ['./play.html', './play.html?u=hello-world&freeze=1']) {
    await page.goto(url);
    await page.waitForTimeout(300);
    if (url.includes('u=')) {
      await page.getByTestId('to-menu').click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${url} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
});
