import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The circuit toy (toy.html): universe one's first test, on its own page.

test('an example runs to the end and says how the board did', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./toy.html');
  await expect(page.getByTestId('circuit-toy')).toBeVisible();
  await page.getByTestId('example-clamped').click();
  await page.getByTestId('speed').click();
  await page.getByTestId('run').click();
  await expect(page.getByTestId('status')).toContainText('RUNNING');
  await expect(page.getByTestId('result')).toHaveText('HELD', { timeout: 15_000 });
  await page.getByTestId('example-bare').click();
  await page.getByTestId('run').click();
  await expect(page.getByTestId('result')).toHaveText('BLEW', { timeout: 15_000 });
  await expect(page.getByTestId('status')).toContainText('wire at A2');
  expect(errors).toEqual([]);
});

test('a board built by hand is kept on this device', async ({ page }) => {
  await page.goto('./toy.html');
  await page.getByTestId('tool-splitter').click();
  await page.getByTestId('cell-C3').click();
  await page.getByTestId('cell-C3').click();
  await expect(page.getByTestId('cell-C3')).toHaveAttribute('aria-label', /C3: splitter/);
  await page.reload();
  await expect(page.getByTestId('cell-C3')).toHaveAttribute('aria-label', /C3: splitter/);
  await page.evaluate(() => localStorage.removeItem('gods-computer.circuit-toy'));
});

test('the board fits the screen and every cell is big enough to tap', async ({ page }) => {
  await page.goto('./toy.html?example=split');
  const size = page.viewportSize()!;
  const board = (await page.getByTestId('board-canvas').boundingBox())!;
  expect(board.x + board.width).toBeLessThanOrEqual(size.width);
  const cell = (await page.getByTestId('cell-A1').boundingBox())!;
  expect(cell.width).toBeGreaterThanOrEqual(32);
  expect(cell.height).toBeGreaterThanOrEqual(32);
});

test('no serious accessibility problems on the toy', async ({ page }) => {
  for (const url of ['./toy.html?example=split', './toy.html?example=bare&t=96']) {
    await page.goto(url);
    await page.waitForTimeout(300);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${url} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
});
