// Autosave, touch targets, keyboard reachability and the developer tools.
import { expect, test } from '@playwright/test';
import { SAVE_KEY, cycles, isPhone, openComputer, readSave, startFresh, writeHello } from './helpers.ts';

test('autosaves every 10 s and when the page is hidden', async ({ page }) => {
  test.setTimeout(40_000);
  await startFresh(page);
  await writeHello(page);
  await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
  await expect.poll(() => readSave(page), { timeout: 15_000, intervals: [1000] }).not.toBeNull();
  await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await readSave(page)).not.toBeNull();
});

test('every control is a real button or field, and big enough to tap on a phone', async ({ page }) => {
  for (const tab of ['', 'computer', 'machine', 'unlocks']) {
    await page.goto(`./computer.html?sample=early&freeze=1${tab ? `&tab=${tab}` : ''}`);
    await page.waitForTimeout(300);
    // Anything clickable must be keyboard-reachable: no click handlers on divs.
    const fake = await page.evaluate(() =>
      [...document.querySelectorAll('[onclick], [role="button"]')].filter((el) => !['BUTTON', 'A', 'INPUT'].includes(el.tagName)).length,
    );
    expect(fake, tab).toBe(0);
    if (!(await isPhone(page))) continue;
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, a[href], input, select, textarea')]
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44))
        .map(({ el, r }) => `${el.textContent?.trim() || el.getAttribute('aria-label')} ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
    expect(small, tab).toEqual([]);
  }
});

test('developer tools: add cycles, warp, time away, load a sample', async ({ page }) => {
  await startFresh(page);
  await page.goto('./computer.html?dev=1');
  const dev = page.getByRole('complementary', { name: 'Developer tools' });
  // Opens expanded; the toggle folds it away.
  await expect(dev.getByRole('button', { name: /dev/ })).toHaveAttribute('aria-expanded', 'true');
  const before = await cycles(page);
  await dev.getByRole('button', { name: '+1K' }).click();
  await expect.poll(() => cycles(page)).toBeGreaterThanOrEqual(before + 1000);
  await dev.getByRole('button', { name: '+10m' }).click();
  // Time is a sum of 0.1 s steps, so 600 s lands a hair under 600.
  await expect.poll(() => page.evaluate(() => (window as any).__game.state.time)).toBeGreaterThan(599.9);
  await dev.getByRole('button', { name: '8h' }).click();
  await expect(page.getByTestId('offline-report')).toBeVisible();
  await page.getByTestId('offline-report').getByRole('button', { name: 'Back to work' }).click();
  await dev.getByLabel('Load a sample state').selectOption('late');
  await dev.getByRole('button', { name: 'load' }).click();
  await openComputer(page);
  await expect(page.getByTestId('cycles')).toContainText('e45');
});
