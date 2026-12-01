import { expect, type Page } from '@playwright/test';

export const SAVE_KEY = 'gods-computer.save';

/** Collects console errors and page errors; assert it is empty at the end. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** Read and parse the save in localStorage (GC1: base64 or raw JSON). */
export async function readSave(page: Page): Promise<Record<string, any> | null> {
  return page.evaluate((key) => {
    const text = localStorage.getItem(key);
    if (!text) return null;
    if (!text.startsWith('GC1:')) return JSON.parse(text);
    const bin = atob(text.slice(4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  }, SAVE_KEY);
}

export async function writeSave(page: Page, save: Record<string, unknown>): Promise<void> {
  await page.evaluate(([key, json]) => localStorage.setItem(key!, json!), [SAVE_KEY, JSON.stringify(save)]);
}

/** Give the computer cycles without waiting (test setup only). */
export async function addCycles(page: Page, n: number): Promise<void> {
  await page.evaluate((amount) => {
    const g = (window as any).__game;
    g.state.computer.compute = g.state.computer.compute.add(amount);
    g.state.computer.totalCompute = g.state.computer.totalCompute.add(amount);
    g.bump();
  }, n);
}

/**
 * Give the machine at least `n` FLOPS without the opening (test setup only):
 * threads, as if spawned (D-042).
 */
export async function addFlops(page: Page, n: number): Promise<void> {
  await page.evaluate((want) => {
    const g = (window as any).__game;
    const s = g.state;
    const cpu = 1 + (s.computer.upgrades.cpu ?? 0);
    const t = (s.computer.tiers.threads ??= { bought: 0, amount: 0 });
    t.amount = Math.max(t.amount, (want - cpu) / 2);
    g.bump();
  }, n);
}

export async function cycles(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__game.state.computer.compute.toNumber());
}

/** Cycles spent this run: earned less held. Spare FLOPS mine all the time (D-042), so what is held alone can't show a purchase. */
export async function spentCycles(page: Page): Promise<number> {
  return page.evaluate(() => {
    const c = (window as any).__game.state.computer;
    return c.totalCompute.sub(c.compute).toNumber();
  });
}

export async function helloChars(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__game.state.universes['hello-world'].state.chars.toNumber());
}

export async function isPhone(page: Page): Promise<boolean> {
  return (page.viewportSize()?.width ?? 1280) < 720;
}

/** Bring up the computer screen (a universe fills the window when open, D-024). */
export async function openComputer(page: Page): Promise<void> {
  const screen = await page.locator('[data-screen]').getAttribute('data-screen');
  if (screen === 'universe') await page.getByTestId('to-computer').click();
  await expect(page.getByTestId('computer')).toBeVisible();
}

/** Go back into the open universe from the computer screen. */
export async function backToUniverse(page: Page): Promise<void> {
  await page.getByTestId('back-to-universe').click();
  await expect(page.locator('[data-screen="universe"]')).toBeVisible();
}

/** Show one half of the computer screen: the universes or the computer's own parts (tabs on a phone; both on screen elsewhere). */
/** Open a panel of the computer screen. Wider than a phone, the corkboard (Computer) is always beside the console. */
export async function openTab(page: Page, name: 'Universes' | 'Machine' | 'Computer'): Promise<void> {
  await openComputer(page);
  const panels = page.getByRole('navigation', { name: 'Panels' });
  if (!(await isPhone(page)) && (name === 'Computer' || (await panels.count()) === 0)) return;
  await panels.getByRole('button', { name: new RegExp('^' + name) }).click();
}

/** Open a universe's own screen (its output, upgrades and config.h) from its tile. */
export async function openConfig(page: Page, universe: string): Promise<void> {
  await openTab(page, 'Universes');
  const name = new RegExp('^' + universe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  await page.getByRole('button', { name }).and(page.locator('button.tile')).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** Open the whole log from the display at the top of the console. */
export async function openLog(page: Page): Promise<void> {
  await openTab(page, 'Universes');
  await page.getByRole('button', { name: /^Log:/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

export async function closeDialog(page: Page): Promise<void> {
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

export async function startFresh(page: Page): Promise<void> {
  await page.goto('./computer.html');
  await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
  await page.reload();
  // Base reality first (D-039): the machine, and how far it is from hello.c.
  await expect(page.getByTestId('first-goal')).toBeVisible();
}

/** The machine's button that writes the first universe once its FLOPS are there (D-042). */
export function writeButton(page: Page) {
  return page.getByTestId('write-first');
}

/** Write hello.c (on a machine given 400 FLOPS: its 200, and room to turn a constant up) and wait for its view to mount. */
export async function writeHello(page: Page): Promise<void> {
  await addFlops(page, 400);
  await writeButton(page).click();
  await expect(page.getByTestId('universe-viewport').locator('canvas')).toBeVisible();
}
