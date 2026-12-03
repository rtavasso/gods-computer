// Assembles reports/out/index.html and reports/out/summary.json from whatever
// results exist: unit tests (vitest JSON), balance (balance.json + chart),
// end-to-end (Playwright JSON) and screenshots (manifest.json). CI publishes
// reports/out at <site>/_ci/ so builds can be reviewed from a phone.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const OUT = 'reports/out';

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

const esc = (s: unknown) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function sha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'local';
  }
}

interface VitestJson {
  numTotalTests: number;
  numPassedTests: number;
  numFailedTests: number;
  testResults: { name: string; assertionResults: { fullName: string; status: string; failureMessages: string[] }[] }[];
}
interface PwSpec {
  title: string;
  tests: { projectName: string; results: { status: string; error?: { message?: string } }[] }[];
}
interface PwSuite {
  title: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}
interface PwJson {
  stats: { expected: number; unexpected: number; skipped: number; flaky: number };
  suites: PwSuite[];
}
interface Balance {
  results: { strategy: string; label: string; metrics: Record<string, number | null> }[];
  check: { ok: boolean; lines: string[] };
}
interface ShotEntry {
  name: string;
  sample: string;
  title: string;
  checks: string;
  label: string;
  file: string;
  w: number;
  h: number;
  overflow: number;
  bad: string | null;
  errors: string[];
}

const unit = readJson<VitestJson>(`${OUT}/unit-results.json`);
/** The main pass and the frame-rate pass (run alone, after it), as one result. */
function mergePw(a: PwJson | null, b: PwJson | null): PwJson | null {
  if (!a || !b) return a ?? b;
  return {
    ...a,
    stats: {
      ...a.stats,
      expected: a.stats.expected + b.stats.expected,
      unexpected: a.stats.unexpected + b.stats.unexpected,
      skipped: a.stats.skipped + b.stats.skipped,
      flaky: a.stats.flaky + b.stats.flaky,
    },
    suites: [...a.suites, ...b.suites],
  };
}
const e2e = mergePw(readJson<PwJson>(`${OUT}/e2e-results.json`), readJson<PwJson>(`${OUT}/e2e-timed.json`));
const balance = readJson<Balance>(`${OUT}/balance.json`);
const shots = readJson<ShotEntry[]>(`${OUT}/screenshots/manifest.json`);

const unitFailures = unit
  ? unit.testResults.flatMap((f) => f.assertionResults.filter((a) => a.status === 'failed').map((a) => a.fullName))
  : [];

function e2eRows(): { title: string; project: string; status: string; error: string }[] {
  const rows: { title: string; project: string; status: string; error: string }[] = [];
  const walk = (s: PwSuite, prefix: string) => {
    const name = [prefix, s.title].filter(Boolean).join(' › ');
    for (const spec of s.specs ?? []) {
      for (const t of spec.tests) {
        const last = t.results[t.results.length - 1];
        rows.push({
          title: `${name} › ${spec.title}`,
          project: t.projectName,
          status: last?.status ?? 'skipped',
          error: (last?.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 600),
        });
      }
    }
    for (const c of s.suites ?? []) walk(c, name);
  };
  for (const s of e2e?.suites ?? []) walk(s, '');
  return rows;
}
const e2eList = e2eRows();

const summary = {
  build: sha(),
  generatedAt: new Date().toISOString(),
  unit: unit ? { total: unit.numTotalTests, passed: unit.numPassedTests, failed: unit.numFailedTests, failures: unitFailures } : null,
  e2e: e2e
    ? { ...e2e.stats, failures: e2eList.filter((r) => r.status !== 'passed' && r.status !== 'skipped').map((r) => `${r.project}: ${r.title}: ${r.error}`) }
    : null,
  balance: balance ? { ok: balance.check.ok, failed: balance.check.lines.filter((l) => l.startsWith('FAIL')) } : null,
  screenshots: shots ? { count: shots.length, problems: shots.filter((s) => s.overflow > 1 || s.bad || s.errors.length).map((s) => s.name) } : null,
};
writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 2));

const badge = (ok: boolean | null, text: string) =>
  `<span class="badge ${ok === null ? 'none' : ok ? 'ok' : 'bad'}">${esc(text)}</span>`;

const metricNames = balance ? Object.keys(balance.results[0]?.metrics ?? {}) : [];
const balanceTable = balance
  ? `<table><thead><tr><th>metric</th>${balance.results.map((r) => `<th>${esc(r.label)}</th>`).join('')}</tr></thead><tbody>${metricNames
      .map(
        (m) =>
          `<tr><td class="mono">${esc(m)}</td>${balance.results
            .map((r) => `<td class="num">${r.metrics[m] === null ? 'never' : esc(r.metrics[m])}</td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table>
     <pre>${balance.check.lines.map(esc).join('\n')}</pre>`
  : '<p class="dim">No balance results.</p>';

const chart = existsSync(`${OUT}/balance-cycles.svg`)
  ? `<img class="chart" src="balance-cycles.svg" alt="Cycles over time for each simulated player">`
  : '';

const e2eTable = e2e
  ? `<table><thead><tr><th>test</th><th>device</th><th>result</th></tr></thead><tbody>${e2eList
      .map(
        (r) =>
          `<tr><td>${esc(r.title)}${r.error ? `<pre class="err">${esc(r.error)}</pre>` : ''}</td><td>${esc(r.project)}</td><td>${badge(
            r.status === 'skipped' ? null : r.status === 'passed',
            r.status,
          )}</td></tr>`,
      )
      .join('')}</tbody></table>`
  : '<p class="dim">End-to-end tests did not run.</p>';

const gallery = shots
  ? (() => {
      const bySample = new Map<string, ShotEntry[]>();
      for (const s of shots) bySample.set(s.sample, [...(bySample.get(s.sample) ?? []), s]);
      return [...bySample.values()]
        .map(
          (list) => `<section><h3>${esc(list[0]!.title)}</h3><p class="dim">${esc(list[0]!.checks)}</p><div class="shots">${list
            .map(
              (s) =>
                `<figure><figcaption>${esc(s.label)}${s.overflow > 1 ? ` ${badge(false, `overflow ${s.overflow}px`)}` : ''}${s.bad ? ` ${badge(false, s.bad)}` : ''}${
                  s.errors.length ? ` ${badge(false, 'console error')}` : ''
                }</figcaption><a href="${esc(s.file)}"><img loading="lazy" src="${esc(s.file)}" width="${Math.round(s.w / 2)}" alt="${esc(`${s.title}, ${s.label}`)}"></a></figure>`,
            )
            .join('')}</div></section>`,
        )
        .join('')
    })()
  : '<p class="dim">No screenshots this build.</p>';

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>God's Computer · build ${esc(summary.build)}</title>
<style>
  body { margin:0; padding:16px; background:#121417; color:#e9e6df; font:14px/1.45 system-ui,sans-serif; }
  h1 { font:700 18px ui-monospace,Menlo,monospace; margin:0 0 4px; }
  h2 { font:700 15px ui-monospace,Menlo,monospace; margin:28px 0 8px; border-bottom:1px solid #2f343b; padding-bottom:4px; }
  h3 { font:600 14px ui-monospace,Menlo,monospace; margin:18px 0 2px; }
  a { color:#7fb2ff; }
  .dim { color:#a3a9b1; margin:0 0 8px; }
  .mono, pre { font-family:ui-monospace,Menlo,monospace; }
  pre { font-size:12px; white-space:pre-wrap; color:#c9ccd1; }
  pre.err { color:#ff9b8f; margin:4px 0 0; }
  table { border-collapse:collapse; font-size:13px; display:block; overflow-x:auto; }
  th, td { text-align:left; padding:4px 10px 4px 0; border-bottom:1px solid #22262c; vertical-align:top; }
  td.num { font-variant-numeric:tabular-nums; text-align:right; }
  .badge { display:inline-block; padding:0 6px; border-radius:4px; font:600 12px ui-monospace,Menlo,monospace; }
  .badge.ok { background:#13361f; color:#7ee2a1; } .badge.bad { background:#3d1714; color:#ff9b8f; } .badge.none { background:#22262c; color:#a3a9b1; }
  .shots { display:flex; flex-wrap:wrap; gap:12px; align-items:flex-start; }
  figure { margin:0; } figcaption { font:12px ui-monospace,Menlo,monospace; color:#a3a9b1; margin-bottom:4px; }
  figure img { display:block; border:1px solid #2f343b; height:auto; max-width:100%; }
  img.chart { max-width:100%; height:auto; background:#1a1d21; border:1px solid #2f343b; }
  .row { display:flex; gap:8px; flex-wrap:wrap; margin:8px 0; }
</style></head><body>
<h1>God's Computer · build ${esc(summary.build)}</h1>
<p class="dim">${esc(summary.generatedAt)} · <a href="../">play this build</a> · <a href="../gallery.html">live gallery</a> · <a href="summary.json">summary.json</a></p>
<div class="row">
  ${summary.unit ? badge(summary.unit.failed === 0, `unit ${summary.unit.passed}/${summary.unit.total}`) : badge(null, 'unit: not run')}
  ${summary.e2e ? badge(summary.e2e.unexpected === 0, `e2e ${summary.e2e.expected} passed, ${summary.e2e.unexpected} failed`) : badge(null, 'e2e: not run')}
  ${summary.balance ? badge(summary.balance.ok, summary.balance.ok ? 'balance targets pass' : 'balance targets fail') : badge(null, 'balance: not run')}
  ${summary.screenshots ? badge(summary.screenshots.problems.length === 0, `${summary.screenshots.count} screenshots`) : badge(null, 'no screenshots')}
</div>
${unitFailures.length ? `<h2>Failing unit tests</h2><pre class="err">${unitFailures.map(esc).join('\n')}</pre>` : ''}
<h2>End-to-end</h2>${e2eTable}
<h2>Balance</h2>${chart}${balanceTable}
<h2>Screens</h2>${gallery}
</body></html>`;

writeFileSync(`${OUT}/index.html`, html);
console.log(`report: ${OUT}/index.html`, JSON.stringify({ unit: summary.unit?.failed, e2e: summary.e2e?.unexpected, balance: summary.balance?.ok }));
