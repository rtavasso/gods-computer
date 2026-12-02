// The whole opening, watched (?watch=1): it plays itself from scene 1 in the
// room, through the field and the first universe, the house walk, and back
// out to the field. Checks that every stage is reached with no errors, and
// keeps a screenshot every few seconds and a timeline in reports/out/watch,
// so the whole flow can be looked over from CI's report.
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

const OUT = 'reports/out/watch';
const EVERY = 7_000;
const MOST = 13 * 60_000;

test('the opening plays itself from the room to the garden and back out', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'watched once, at desktop size');
  test.setTimeout(MOST + 60_000);
  mkdirSync(OUT, { recursive: true });
  const errors = watchErrors(page);
  await page.goto('./?watch=1');
  await page.waitForSelector('body[data-ready="1"]', { timeout: 60_000 });

  const t0 = Date.now();
  const timeline: { t: number; mode: string; stage: string }[] = [];
  const shots: string[] = [];
  let last = '';
  let k = 0;
  const look = async (): Promise<{ mode: string; stage: string }> =>
    page.evaluate(() => ({ mode: document.body.dataset.mode ?? '', stage: document.body.dataset.stage ?? '' }));
  for (;;) {
    const now = await look();
    const key = `${now.mode}/${now.stage}`;
    if (key !== last) {
      timeline.push({ t: Math.round((Date.now() - t0) / 1000), ...now });
      last = key;
    }
    const name = `${String(k++).padStart(3, '0')}-${Math.round((Date.now() - t0) / 1000)}s-${now.mode}-${now.stage || 'room'}.png`;
    await page.screenshot({ path: `${OUT}/${name}` });
    shots.push(name);
    if (now.stage === 'free' || Date.now() - t0 > MOST) break;
    await page.waitForTimeout(EVERY);
  }
  // a last look once the field has settled
  await page.waitForTimeout(3_000);
  await page.screenshot({ path: `${OUT}/${String(k).padStart(3, '0')}-end.png` });
  writeFileSync(`${OUT}/timeline.json`, JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), timeline, shots, errors }, null, 2));

  const stages = timeline.map((s) => s.stage);
  for (const want of ['field', 'universe', 'away', 'garden', 'free']) expect(stages).toContain(want);
  expect(errors).toEqual([]);
});
