import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

// The opening's field (opening.html?scene=field): holding the button grows
// structure, and the LOOSE counter appears once there is enough to matter.

test('holding the button grows structure and reveals LOOSE', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./opening.html?scene=field');
  await page.waitForSelector('body[data-ready="1"]');
  await expect(page.locator('body')).not.toHaveAttribute('data-reveal', /loose/);
  const box = (await page.locator('canvas').boundingBox())!;
  const x = box.x + Math.min(box.width, page.viewportSize()!.width) / 2;
  const y = box.y + Math.min(box.height, page.viewportSize()!.height) / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(page.locator('body')).toHaveAttribute('data-reveal', /loose/, { timeout: 5000 });
  await page.mouse.up();
  expect(errors).toEqual([]);
});
