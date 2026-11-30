// @vitest-environment happy-dom
// The economy map's debug page (economy.html) draws every declared node and
// works the numbers out in a sample state.
import { describe, expect, it, vi } from 'vitest';
import { STATS } from '../../src/core/economy/defs.ts';
import { economyGraph } from '../../src/core/economy/graph.ts';

async function render(search: string): Promise<HTMLElement> {
  vi.resetModules();
  history.replaceState(null, '', `/economy.html${search}`);
  document.body.innerHTML = '<div id="economy"></div>';
  await import('../../src/economy-page/main.ts');
  return document.getElementById('economy')!;
}

describe('economy.html', () => {
  it('draws a card for every node and says the map checks out', async () => {
    const root = await render('');
    expect(root.querySelectorAll('.card').length).toBe(economyGraph().nodes.length);
    expect(root.textContent).toContain('The map checks out');
  });

  it('works out every stat in a sample state, with its terms', async () => {
    const root = await render('?sample=idle-layer');
    const text = root.textContent ?? '';
    for (const st of STATS) expect(text).toContain(st.label);
    expect(text).toContain('Numbers in Three universes on the patch bay');
    expect(text).toMatch(/can buy|not enough cycles/);
  });
});
