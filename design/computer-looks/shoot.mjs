// Screenshots every artboard in project/ at its $preview size, plus a report
// of fonts that failed to load and elements that overflow or leave the frame.
// Run in CI (.github/workflows/design-shots.yml); needs `playwright`
// installed in SHOOT_DIR (default /tmp/shoot).
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(join(process.env.SHOOT_DIR ?? '/tmp/shoot', 'package.json'));
const { chromium } = require('playwright');

const here = dirname(fileURLToPath(import.meta.url));
const projectDir = join(here, 'project');
const outDir = join(here, 'shots');
mkdirSync(outDir, { recursive: true });

const files = readdirSync(projectDir).filter((f) => f.endsWith('.dc.html')).sort();
const browser = await chromium.launch();
const report = {};

for (const file of files) {
  const src = readFileSync(join(projectDir, file), 'utf8');
  const m = src.match(/"\$preview":\{"width":(\d+),"height":(\d+)\}/);
  const width = m ? Number(m[1]) : 1440;
  const height = m ? Number(m[2]) : 900;
  const phone = width < 600;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: phone ? 2 : 1 });
  await page.goto(pathToFileURL(join(projectDir, file)).href, { waitUntil: 'networkidle' }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);

  const findings = await page.evaluate(({ width, height }) => {
    const out = { fonts: [], overflow: [], outside: [], docSize: null };
    for (const f of document.fonts) out.fonts.push(`${f.family} ${f.weight} ${f.status}`);
    out.docSize = [document.documentElement.scrollWidth, document.documentElement.scrollHeight];
    const label = (el) => {
      const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
      return `${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''} "${t}"`;
    };
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || el.closest('svg')) continue;
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
        out.overflow.push(`${label(el)} ${el.scrollWidth}>${el.clientWidth}`);
      }
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > width + 1 || r.bottom > height + 1 || r.left < -1 || r.top < -1)) {
        out.outside.push(`${label(el)} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`);
      }
    }
    out.overflow = out.overflow.slice(0, 40);
    out.outside = out.outside.slice(0, 40);
    return out;
  }, { width, height });

  report[file] = { width, height, ...findings };
  await page.screenshot({ path: join(outDir, file.replace('.dc.html', '.png')), fullPage: true });
  await page.close();
}

await browser.close();
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
