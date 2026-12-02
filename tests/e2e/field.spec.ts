import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The noise field (field.html): structure against entropy, on its own page.

const count = async (page: import('@playwright/test').Page) =>
  Number((await page.getByTestId('structure').locator('.num').textContent())!.replace(/[^\d.]/g, ''));

test('clicking the noise raises structure, and it fades when left alone', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./field.html');
  await page.evaluate(() => localStorage.removeItem('gods-computer.field'));
  await page.reload();
  await expect(page.getByTestId('structure')).toHaveText(/^0 structure/);
  const box = (await page.locator('canvas').boundingBox())!;
  for (let i = 0; i < 6; i++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const raised = await count(page);
  expect(raised).toBeGreaterThan(20);
  await page.waitForTimeout(3000);
  expect(await count(page)).toBeLessThan(raised);
  expect(errors).toEqual([]);
});

test('the field is kept on this device, and time away is caught up', async ({ page }) => {
  await page.goto('./field.html');
  await page.evaluate(() => localStorage.removeItem('gods-computer.field'));
  await page.reload();
  const box = (await page.locator('canvas').boundingBox())!;
  for (let i = 0; i < 4; i++) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByTestId('tool-seed').click();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('line')).toHaveText('Seed placed.');
  // Leave (leaving saves the field), and come back an hour later.
  await page.goto('./gallery.html?list=1');
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('gods-computer.field')!);
    save.at -= 3600 * 1000;
    localStorage.setItem('gods-computer.field', JSON.stringify(save));
  });
  await page.goto('./field.html');
  await expect(page.getByTestId('line')).toContainText('You were away 60 minutes. The field grew');
  await page.evaluate(() => localStorage.removeItem('gods-computer.field'));
});

test('the field fits the screen, with the tools in reach', async ({ page }) => {
  await page.goto('./field.html?sample=field-weavers&freeze=1');
  const size = page.viewportSize()!;
  for (const id of ['tool-raise', 'tool-seed', 'tool-weaver', 'open-upgrades']) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(size.width);
    expect(b.y + b.height).toBeLessThanOrEqual(size.height);
    expect(b.height).toBeGreaterThanOrEqual(36);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test('no serious accessibility problems on the field', async ({ page }) => {
  for (const url of [
    './?sample=field-fresh&freeze=1',
    './?sample=field-seeds&freeze=1&upgrades=1',
    './?sample=field-weavers&freeze=1&tool=weaver&at=36,30',
    './?sample=field-universe-grown&freeze=1&card=0',
    './?sample=field-universe-grown&freeze=1&enter=0&tick=96',
    './?sample=field-burn-in-deep&freeze=1&card=0',
  ]) {
    await page.goto(url);
    await page.waitForTimeout(300);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${url} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
});

test('a universe opens from the field, a round of Burn-In holds inside it, and the universe grows', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./field.html?sample=field-universe');
  // The cursor starts at the centre of the field, inside the universe.
  await page.locator('.keys-layer').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('universe-card')).toContainText('Burn-In');
  await expect(page.getByTestId('enter')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inside')).toBeVisible();
  await expect(page.getByTestId('leave')).toBeFocused();
  // Round one: draft, then a capacitor after IN (left of row 2) and wire round to OUT (right of row 5).
  await page.getByTestId('offer-0').click();
  await page.getByTestId('tool-capacitor').click();
  await page.getByTestId('cell-A2').click();
  await page.getByTestId('tool-wire').click();
  const turns: [string, number][] = [['B2', 1], ['C2', 1], ['D2', 1], ['E2', 1], ['F2', 5], ['F3', 2], ['F4', 2], ['F5', 3]];
  for (const [cell, clicks] of turns) for (let k = 0; k < clicks; k++) await page.getByTestId(`cell-${cell}`).click();
  await expect(page.getByTestId('cell-F2')).toHaveAttribute('aria-label', 'F2: wire, corner SW');
  await page.getByTestId('run').click();
  await page.getByTestId('skip').click();
  await expect(page.getByTestId('result')).toHaveText('HELD');
  await expect(page.getByTestId('sealed')).toContainText('Chip 1');
  await expect(page.getByTestId('news')).toContainText('Held the surge: the universe grows by half again.');
  await page.getByTestId('next-round').click();
  await expect(page.getByTestId('run-meta')).toContainText('Round 2 of 8');
  await page.getByTestId('leave').click();
  await expect(page.getByTestId('milestone-held')).toHaveText('Held the surge: done.');
  await expect(page.getByTestId('line')).toContainText('Held the surge');
  expect(errors).toEqual([]);
});

test('the game opens on the field, and links into the retired computer still land on it', async ({ page }) => {
  await page.goto('./field.html');
  await expect(page.getByTestId('field')).toBeVisible();
  await page.goto('./?sample=early&freeze=1&tab=machine');
  await expect(page).toHaveURL(/computer\.html\?sample=early&freeze=1&tab=machine$/);
  await expect(page.getByTestId('field')).toHaveCount(0);
});
