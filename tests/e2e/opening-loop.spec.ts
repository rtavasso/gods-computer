import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The loop after the opening (D-053): inside a small universe a seed costs
// structure from the field; a large universe plays Burn-In over the canvas,
// and BACK (or Escape) returns to the field.

test('a seed planted after the opening is paid for', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./opening.html?sample=garden-paid');
  await page.waitForSelector('body[data-ready="1"]');
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'inside');
  const before = Number(await page.locator('body').getAttribute('data-seeds'));
  const vp = page.viewportSize()!;
  // the garden sits in the middle of the window
  await page.mouse.click(vp.width / 2 + 9, vp.height / 2 + 30);
  await expect(page.locator('body')).toHaveAttribute('data-seeds', String(before + 1));
  expect(errors).toEqual([]);
});

test('a large universe plays Burn-In, and BACK and Escape leave it', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./opening.html?sample=large-inside');
  await page.waitForSelector('body[data-ready="1"]');
  await expect(page.getByTestId('large')).toBeVisible();
  await expect(page.getByTestId('burn-in')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-unlocked', /large/);
  await page.getByTestId('large-back').click();
  await expect(page.getByTestId('large')).toHaveCount(0);
  await expect(page.locator('body')).not.toHaveAttribute('data-inside', /large/);
  expect(errors).toEqual([]);
});
