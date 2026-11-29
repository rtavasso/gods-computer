// The simulation core must stay headless and deterministic: no DOM, no
// wall clock, no unseeded randomness. This test reads the source files.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..', 'src');

function simFiles(): string[] {
  const files: string[] = [];
  for (const f of readdirSync(join(ROOT, 'core'))) if (f.endsWith('.ts')) files.push(join(ROOT, 'core', f));
  for (const u of readdirSync(join(ROOT, 'universes'))) {
    const dir = join(ROOT, 'universes', u);
    if (!statSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir)) if (f === 'sim.ts' || f.endsWith('.sim.ts')) files.push(join(dir, f));
  }
  return files;
}

const FORBIDDEN = [
  /\bMath\.random\b/,
  /\bDate\.now\b/,
  /\bnew Date\b/,
  /\bperformance\.now\b/,
  /\bwindow\./,
  /\bdocument\./,
  /\blocalStorage\b/,
  /\brequestAnimationFrame\b/,
  /\bsetTimeout\b/,
  /\bsetInterval\b/,
  /from ['"][^'"]*\.svelte['"]/,
  /from ['"][^'"]*\/view(\.ts)?['"]/,
  /from ['"][^'"]*\/ui\//,
];

describe('simulation core is headless and deterministic', () => {
  const files = simFiles();
  it('finds the sim files', () => {
    expect(files.length).toBeGreaterThan(5);
  });
  for (const file of files) {
    it(file.slice(ROOT.length + 1), () => {
      const src = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const pattern of FORBIDDEN) expect(src, `${pattern} in ${file}`).not.toMatch(pattern);
    });
  }
});
