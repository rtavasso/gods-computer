// @vitest-environment happy-dom
// The field's page: the count, the tools, the keyboard cursor, the line in
// the tray and the upgrades. The canvas isn't drawn here (happy-dom has no 2D
// context); CI screenshots cover the look.
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import Field from '../../src/field/Field.svelte';
import { RAISE, SEED, UPGRADES } from '../../src/field/numbers.ts';
import { fieldSampleById } from '../../src/field/samples.ts';
import { createField, type Field as FieldState, total } from '../../src/field/sim.ts';

let app: ReturnType<typeof mount> | null = null;
let saves = 0;

function setup(field: FieldState = createField(), note: string | null = null, frozen = true) {
  document.body.innerHTML = '<div id="field"></div>';
  saves = 0;
  app = mount(Field, { target: document.getElementById('field')!, props: { field, frozen, note, onsave: () => saves++ } });
  flushSync();
  return field;
}

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const click = (id: string) => {
  q(id)!.click();
  flushSync();
};
const keys = () => document.querySelector('.keys-layer') as HTMLElement;
function press(key: string, on: EventTarget = keys(), shiftKey = false) {
  on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, shiftKey }));
  flushSync();
}

afterEach(() => {
  if (app) unmount(app);
  app = null;
});

describe('the field page', () => {
  it('opens on nothing but the count and one line saying what to do', () => {
    setup();
    expect(text('structure')).toBe('0 structure');
    expect(text('line')).toContain('Click the noise to raise structure');
    expect(q('tool-weaver')).toBeNull();
    expect(q('tool-weaver-locked')).toBeNull();
  });

  it('raises structure from the keyboard at the cursor', () => {
    const f = setup();
    press('ArrowRight');
    press('Enter');
    expect(total(f)).toBeCloseTo(RAISE, 6);
    expect(text('structure')).toBe(`${RAISE} structure`);
    press(' ');
    expect(total(f)).toBeCloseTo(2 * RAISE, 6);
  });

  it('says why a seed cannot go down, and what it would take', () => {
    setup();
    press('2', window);
    expect(q('tool-seed')!.getAttribute('aria-pressed')).toBe('true');
    expect(text('tool-seed')).toContain(String(SEED.price));
    press('Enter');
    expect(text('line')).toContain('Seed: Not enough structure here.');
    expect(text('line')).toContain(`0 of ${SEED.price} within reach`);
  });

  it('places a seed where enough structure stands, and the price goes up', () => {
    const f = setup();
    for (let i = 0; i < 3; i++) press('Enter');
    click('tool-seed');
    press('Enter');
    expect(text('line')).toBe('Seed placed.');
    expect(f.gens).toHaveLength(1);
    expect(text('tool-seed')).toContain(String(Math.floor(SEED.price * SEED.growth)));
  });

  it('shows weavers locked until enough seeds stand', () => {
    setup(fieldSampleById('field-seeds')!.build());
    expect(text('tool-weaver-locked')).toBe('Weaver at 5 seeds');
    expect(text('line')).toContain('Raise a thick patch and hold it as a universe');
    setup(fieldSampleById('field-weavers')!.build());
    expect(q('tool-weaver')).not.toBeNull();
  });

  it('opens the upgrades, buys one from the whole field, and closes with Escape', () => {
    const f = setup(fieldSampleById('field-seeds')!.build());
    press('u', window);
    expect(q('upgrades')).not.toBeNull();
    expect(document.querySelectorAll('[data-testid^="buy-"]')).toHaveLength(Object.keys(UPGRADES).length);
    const before = f.up.reach;
    const had = total(f);
    click('buy-reach');
    if (had >= UPGRADES.reach.price) {
      expect(f.up.reach).toBe(before + 1);
      expect(text('line')).toContain('Wider hand: level');
    } else {
      expect(text('line')).toContain('Not enough structure on the field.');
    }
    expect(saves).toBe(1);
    press('Escape', window);
    expect(q('upgrades')).toBeNull();
  });

  it('opens the universe tool at three seeds and says why a spot will not hold', () => {
    setup(createField());
    expect(q('tool-universe')).toBeNull();
    setup(fieldSampleById('field-seeds')!.build());
    press('4', window);
    expect(q('tool-universe')!.getAttribute('aria-pressed')).toBe('true');
    // A seed stands at the centre, where the cursor starts.
    press('Enter');
    expect(text('line')).toContain('Universe: Automata stand where it would go.');
  });

  it('opens a universe\'s card from the keyboard, enters it, and comes back', async () => {
    setup(fieldSampleById('field-universe')!.build());
    expect(text('held')).toMatch(/^\d+ held in a universe$/);
    // The cursor starts at the centre, inside the universe.
    press('Enter');
    expect(text('universe-card')).toContain('Burn-In');
    expect(text('universe-card')).toContain('Hold a round: the universe grows by half again.');
    expect(text('glow')).toBe('Runs on its own once it has held a round.');
    click('enter');
    expect(q('universe-card')).toBeNull();
    expect(q('inside')).not.toBeNull();
    expect(q('burn-in')!.querySelector('h1')!.textContent).toBe('BURN-IN');
    // The field's own keys don't act while inside.
    press('4', window);
    expect(q('inside')).not.toBeNull();
    press('Escape', window);
    expect(q('inside')).toBeNull();
    expect(q('universe-card')).not.toBeNull();
  });

  it('shows a grown universe\'s milestone as done', () => {
    setup(fieldSampleById('field-universe-grown')!.build());
    press('Enter');
    expect(text('milestone-held')).toBe('Held the surge: done.');
    // Played, it grows on its own toward a ceiling its best run sets.
    expect(text('glow')).toMatch(/^Runs on its own: grows \d+(\.\d+)? an hour, \d+(\.\d+)? of \d+(\.\d+)? so far\.$/);
    // Its reservoir has filled from what it radiated.
    const bar = q('reservoir')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    expect(Number(bar.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(Number(bar.getAttribute('aria-valuemax')));
    expect(text('universe-card')).toMatch(/Shelters \d+ of \d+/);
  });

  it('plays a round of Burn-In inside a universe and hears what it earned', () => {
    // Not frozen: a frozen field (a screenshot) never pays a milestone.
    const f = setup(fieldSampleById('field-universe-grown')!.build(), null, false);
    press('Enter');
    click('enter');
    expect(text('news')).toMatch(/^A universe holding \d+\.$/);
    click('run');
    click('skip');
    expect(text('result')).toBe('HELD');
    expect(f.universes[0]!.milestones).toContain('chip');
    expect(text('news')).toMatch(/^Built on a chip: its reservoir shelters twice as much\. It holds \d+ now\.$/);
    press('Escape', window);
    expect(text('milestone-chip')).toBe('Built on a chip: done.');
  });

  it('shows looms and larger regions once Burn-In has opened them', () => {
    setup(fieldSampleById('field-burn-in-deep')!.build());
    expect(q('tool-loom')).not.toBeNull();
    expect(q('tool-large')).not.toBeNull();
  });

  it('shows what happened while the player was away first', () => {
    setup(createField(), 'You were away 3 minutes. The field grew from 2 to 40.');
    expect(text('line')).toBe('You were away 3 minutes. The field grew from 2 to 40.');
    press('Enter');
    expect(text('line')).not.toContain('away');
  });
});
