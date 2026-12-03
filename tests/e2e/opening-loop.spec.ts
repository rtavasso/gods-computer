import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The loop after the opening (D-053): inside a small universe a seed costs
// structure from the field; a large universe plays Burn-In over the canvas,
// and BACK (or Escape) returns to the field; the first large universe brings
// God's room back for a short scene.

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

test("the first large universe brings God's room back, then the field", async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'the room is 3D: played once, at desktop size');
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await page.goto('./opening.html?sample=large-placing');
  await page.waitForSelector('body[data-ready="1"]');
  const body = page.locator('body');
  const before = Number(await body.getAttribute('data-universes'));
  // the sample holds a large universe on the cursor: press where the cursor is drawn
  const canvas = page.locator('canvas[role="application"]');
  const at = await canvas.getAttribute('data-cursor');
  expect(at).toMatch(/^\d+,\d+$/);
  const [x, y] = (at ?? '0,0').split(',').map(Number);
  const box = await canvas.boundingBox();
  if (!box) throw new Error('no canvas');
  await page.mouse.click(box.x + (x ?? 0), box.y + (y ?? 0));
  await expect(body).toHaveAttribute('data-universes', String(before + 1));
  await expect(body).toHaveAttribute('data-room', 'large');
  await expect(page.getByTestId('room')).toBeVisible({ timeout: 30_000 });
  // move each line on until the camera has gone back into the monitor
  await expect(async () => {
    await page.keyboard.press('Space');
    await expect(page.getByTestId('room')).toBeHidden({ timeout: 400 });
  }).toPass({ timeout: 80_000, intervals: [250] });
  await expect(body).not.toHaveAttribute('data-room', /./);
  expect(errors).toEqual([]);
});
