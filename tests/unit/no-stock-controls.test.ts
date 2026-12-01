// Riley, 2026-11-30 (taste.md): "We need bespoke assets and stylings, not a
// generic web look." Nothing a player sees uses the browser's own sliders,
// checkboxes, number boxes or dropdowns; the shell has its own controls in
// src/ui/controls. Dev tools are for us, so they're exempt.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..', 'src');
const EXEMPT = new Set(['ui/DevPanel.svelte']);
const STOCK = /<select\b|<input\b[^>]*type=["'](?:range|checkbox|radio|number|color|date)["']|<progress\b|<meter\b/;

function svelteFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? svelteFiles(join(dir, e.name)) : e.name.endsWith('.svelte') ? [join(dir, e.name)] : [],
  );
}

describe('the shell draws its own controls', () => {
  const files = [...svelteFiles('ui'), ...svelteFiles('play'), ...svelteFiles('toys')].filter((f) => !EXEMPT.has(f));

  it('finds the shell', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files)('%s uses no native browser controls', (file) => {
    const src = readFileSync(join(ROOT, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    expect(src).not.toMatch(STOCK);
  });
});
