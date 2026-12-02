// The whole opening, watched (?watch=1): it plays itself from scene 1 in the
// room, through the field and the first universe, the house walk, and back
// out to the field. Checks that every stage is reached with no errors, and
// keeps a screenshot every few seconds and a timeline in reports/out/watch,
// so the whole flow can be looked over from CI's report. A run started by
// hand also keeps a video of the whole thing (watch.webm).
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers.ts';

const OUT = 'reports/out/watch';
const EVERY = 7_000;
const MOST = 13 * 60_000;
const VIDEO = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' || process.env.WATCH_VIDEO === '1';

test.use({ video: VIDEO ? { mode: 'on', size: { width: 960, height: 600 } } : 'off' });

type Step = { t: number; mode: string; stage: string };

test('the opening plays itself from the room to the garden and back out', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'watched once, at desktop size');
  test.setTimeout(MOST + 60_000);
  mkdirSync(OUT, { recursive: true });
  const errors = watchErrors(page);
  await page.goto('./?watch=1');
  await page.waitForSelector('body[data-ready="1"]', { timeout: 60_000 });

  // Every change of mode or stage is noted in the page as it happens, so a
  // short stage (the garden lasts about five seconds) is not missed between shots.
  await page.evaluate(() => {
    const w = window as unknown as { __steps: Step[] };
    const t0 = performance.now();
    let last = '';
    w.__steps = [];
    const note = (): void => {
      const mode = document.body.dataset.mode ?? '';
      const stage = document.body.dataset.stage ?? '';
      if (`${mode}/${stage}` === last) return;
      last = `${mode}/${stage}`;
      w.__steps.push({ t: Math.round((performance.now() - t0) / 1000), mode, stage });
    };
    note();
    new MutationObserver(note).observe(document.body, { attributes: true, attributeFilter: ['data-mode', 'data-stage'] });
  });

  const t0 = Date.now();
  const shots: string[] = [];
  let k = 0;
  const look = async (): Promise<{ mode: string; stage: string }> =>
    page.evaluate(() => ({ mode: document.body.dataset.mode ?? '', stage: document.body.dataset.stage ?? '' }));
  for (;;) {
    const now = await look();
    const name = `${String(k++).padStart(3, '0')}-${Math.round((Date.now() - t0) / 1000)}s-${now.mode}-${now.stage || 'room'}.png`;
    await page.screenshot({ path: `${OUT}/${name}` });
    shots.push(name);
    if (now.stage === 'free' || Date.now() - t0 > MOST) break;
    await page.waitForTimeout(EVERY);
  }
  // a last look once the field has settled
  await page.waitForTimeout(3_000);
  await page.screenshot({ path: `${OUT}/${String(k).padStart(3, '0')}-end.png` });
  const timeline = await page.evaluate(() => (window as unknown as { __steps: Step[] }).__steps);
  const video = page.video();
  if (video) {
    await page.close();
    await video.saveAs(`${OUT}/watch.webm`);
    shrinkVideo(`${OUT}/watch.webm`);
  }
  writeFileSync(`${OUT}/timeline.json`, JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), timeline, shots, errors }, null, 2));

  const stages = timeline.map((s) => s.stage);
  for (const want of ['field', 'universe', 'away', 'garden', 'free']) expect(stages).toContain(want);
  expect(errors).toEqual([]);
});

/** The report is pushed to a branch, where no file may pass 100 MB: an mp4
 * if ffmpeg is on hand, otherwise the webm only if it is small enough. */
function shrinkVideo(webm: string): void {
  const mp4 = webm.replace(/\.webm$/, '.mp4');
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', webm, '-c:v', 'libx264', '-preset', 'medium', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
  if (r.status === 0) rmSync(webm);
  else if (statSync(webm).size > 80_000_000) rmSync(webm);
}
