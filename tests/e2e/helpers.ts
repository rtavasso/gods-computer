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

export async function cycles(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__game.state.computer.compute.toNumber());
}

export async function helloChars(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__game.state.universes['hello-world'].state.chars.toNumber());
}

export async function isPhone(page: Page): Promise<boolean> {
  return (page.viewportSize()?.width ?? 1280) < 720;
}

/** On a phone the panels are tabs; open one. */
export async function openTab(page: Page, name: 'Universe' | 'Config' | 'Computer' | 'Log'): Promise<void> {
  if (!(await isPhone(page))) return;
  await page.getByRole('navigation', { name: 'Panels' }).getByRole('button', { name: new RegExp('^' + name) }).click();
}

export async function startFresh(page: Page): Promise<void> {
  await page.goto('./');
  await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
  await page.reload();
  await expect(page.getByText('Nothing exists yet.')).toBeVisible();
}

/** The first-boot button in the universe area (desktop also lists it under ~/universes). */
export function writeButton(page: Page) {
  return page.getByRole('region', { name: 'Universe', exact: true }).getByRole('button', { name: /Write hello\.c/ });
}

/** Write hello.c (with 5 cycles added) and wait for its view to mount. */
export async function writeHello(page: Page): Promise<void> {
  await addCycles(page, 5);
  await writeButton(page).click();
  await expect(page.getByTestId('universe-viewport').locator('canvas')).toBeVisible();
}
