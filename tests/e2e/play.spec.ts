// The first minutes of play in a real browser, against the production build:
// boot, write hello.c, type, buy, save, reload, come back after time away.
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { addCycles, addFlops, backToUniverse, closeDialog, cycles, helloChars, openComputer, openConfig, openLog, openTab, readSave, spentCycles, startFresh, watchErrors, writeButton, writeHello, writeSave } from './helpers.ts';

test('first launch to first program, with keyboard and taps', async ({ page }) => {
  const errors = watchErrors(page);
  await startFresh(page);
  const write = writeButton(page);
  await expect(write).toBeDisabled();
  // Base reality's opening: CLOCK ticks cycles, and cycles buy threads, which add FLOPS.
  const clock = page.getByTestId('clock');
  for (let i = 0; i < 30; i++) await clock.click();
  await expect.poll(() => cycles(page)).toBeGreaterThanOrEqual(25);
  await page.getByTestId('buy-threads').click();
  await expect.poll(() => page.evaluate(() => (window as any).__game.state.computer.tiers.threads?.bought ?? 0)).toBe(1);
  // hello.c needs 200 FLOPS; the rest of the opening is skipped here.
  await addFlops(page, 200);
  await expect(write).toBeEnabled();
  await write.click();
  const viewport = page.getByTestId('universe-viewport');
  await expect(viewport).toBeVisible();
  await expect(viewport.locator('canvas')).toBeVisible();

  const before = await helloChars(page);
  for (let i = 0; i < 13; i++) await page.keyboard.press('h');
  await expect.poll(() => helloChars(page)).toBeGreaterThanOrEqual(before + 13);

  // Tapping the on-screen key types too.
  const key = viewport.locator('.hw-key').first();
  await key.click();
  await expect.poll(() => helloChars(page)).toBeGreaterThanOrEqual(before + 14);
  expect(errors).toEqual([]);
});

test('buying hardware and a constant spends cycles and shows up in git log', async ({ page }) => {
  const errors = watchErrors(page);
  await startFresh(page);
  await writeHello(page);
  await addCycles(page, 10_000);

  await openTab(page, 'Machine');
  const cpu = page.locator('article', { hasText: 'Overclock CPU' });
  const start = await spentCycles(page);
  await cpu.getByRole('button', { name: /upgrade/i }).click();
  await expect.poll(() => spentCycles(page)).toBeGreaterThan(start);

  await openConfig(page, 'Hello, World');
  const row = page.getByTestId('const-PRINT_SPEED');
  await expect(row).toContainText('#define');
  await row.locator('button[data-act="constant"]').click();
  await expect.poll(() =>
    page.evaluate(() => (window as any).__game.state.universes['hello-world'].constants.PRINT_SPEED.level),
  ).toBe(1);
  await closeDialog(page);

  await openLog(page);
  await expect(page.getByRole('dialog').getByText(/PRINT_SPEED 1 → 2/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('a universe fills the screen; the computer comes and goes over it', async ({ page }) => {
  const errors = watchErrors(page);
  await startFresh(page);
  await writeHello(page);
  // Nothing from the computer around the game.
  await expect(page.getByTestId('cycles')).toHaveCount(0);
  const box = await page.getByTestId('universe-viewport').boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.width).toBeGreaterThanOrEqual(vp.width - 1);
  expect(box!.height).toBeGreaterThanOrEqual(vp.height - 1);
  await openComputer(page);
  await expect(page.getByTestId('cycles')).toBeVisible();
  await backToUniverse(page);
  // Escape does the same, both ways.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('computer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('computer')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('progress survives a reload', async ({ page }) => {
  await startFresh(page);
  await writeHello(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press('h');
  await expect.poll(() => helloChars(page)).toBeGreaterThanOrEqual(5);
  await openComputer(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'Save now' }).click();
  const chars = await helloChars(page);
  await page.reload();
  await expect.poll(() => helloChars(page)).toBeGreaterThanOrEqual(chars);
  await expect(page.getByText('Nothing exists yet.')).toHaveCount(0);
});

test('a returning player is asked what to run: a universe, or base reality (D-039)', async ({ page }) => {
  const errors = watchErrors(page);
  await startFresh(page);
  await writeHello(page);
  await page.evaluate(() => (window as any).__game.save());
  await page.reload();
  const menu = page.getByTestId('boot-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button')).toHaveCount(2);
  await menu.getByTestId('boot-hello-world').click();
  await expect(page.locator('[data-screen="universe"]')).toBeVisible();
  await expect(page.getByTestId('universe-viewport').locator('canvas')).toBeVisible();
  // The keyboard works too: 0 boots base reality.
  await page.evaluate(() => (window as any).__game.save());
  await page.reload();
  await expect(page.getByTestId('boot-menu')).toBeVisible();
  await page.keyboard.press('0');
  await expect(page.getByTestId('boot-menu')).toHaveCount(0);
  await expect(page.getByTestId('computer')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__game.state.focus)).toBeNull();
  expect(errors).toEqual([]);
});

test('coming back after two hours shows what was earned', async ({ page }) => {
  await startFresh(page);
  await writeHello(page);
  await addCycles(page, 1e6);
  await page.evaluate(() => {
    const g = (window as any).__game;
    g.state.universes['hello-world'].state.loop = 5; // something to run while away
    // Running in the background needs memory installed first (D-037).
    g.act({ type: 'buyUpgrade', id: 'memory' });
    g.act({ type: 'setBackground', universe: 'hello-world', on: true });
  });
  await page.evaluate(() => (window as any).__game.save());
  const save = (await readSave(page))!;
  expect(save.game.universes['hello-world'].background).toBe(true);
  save.savedAt = Date.now() - 2 * 3600 * 1000;
  // Stop the running page from saving over the edited copy, then reload.
  await page.evaluate(() => (window as any).__game.stop());
  await writeSave(page, save);
  await page.reload();
  const report = page.getByTestId('offline-report');
  await expect(report).toBeVisible();
  await expect(report).toContainText(/2h|2 h|1h 59/);
  await report.getByRole('button', { name: 'Back to work' }).click();
  await expect(report).toHaveCount(0);
});

test('a damaged save does not break the game', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./computer.html');
  await page.evaluate(() => localStorage.setItem('gods-computer.save', 'GC1:not-a-save'));
  await page.reload();
  await expect(page.getByTestId('first-goal')).toBeVisible();
  expect(errors.filter((e) => !/Could not load save/.test(e))).toEqual([]);
});

// 'two-universes&boot=1' is the boot prompt.
for (const sample of ['first-launch', 'early', 'fragile', 'late', 'two-universes&boot=1']) {
  test(`no serious accessibility problems: ${sample}`, async ({ page }) => {
    await page.goto(`./computer.html?sample=${sample}&freeze=1`);
    await page.waitForTimeout(300);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    const detail = serious.map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.length}): ` +
        v.nodes
          .slice(0, 6)
          .map((n) => {
            const d = n.any[0]?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number } | undefined;
            return `${n.target.join(' ')}${d?.fgColor ? ` [${d.fgColor} on ${d.bgColor} = ${d.contrastRatio}]` : ''}`;
          })
          .join(' | '),
    );
    expect(detail).toEqual([]);
  });
}
