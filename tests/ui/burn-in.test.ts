// @vitest-environment happy-dom
// Burn-In's screen: the draft, the tray with what's in hand, placing and
// removing parts, a run and what it did. The canvases aren't drawn here
// (happy-dom has no 2D context); CI screenshots cover the look.
import { afterEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { layPath } from '../../src/burnin/auto.ts';
import BurnInGame from '../../src/burnin/BurnIn.svelte';
import { type BurnIn, type MilestoneId, newBurnIn, offersOf, pick, START_KIT } from '../../src/burnin/run.ts';

let app: ReturnType<typeof mount> | null = null;
let latest: BurnIn | null = null;
let told: MilestoneId[][] = [];

function setup(state: BurnIn) {
  document.body.innerHTML = '<div id="game"></div>';
  latest = null;
  told = [];
  app = mount(BurnInGame, {
    target: document.getElementById('game')!,
    props: { state, onchange: (b: BurnIn) => (latest = b), onmilestone: (ids: MilestoneId[]) => told.push(ids) },
  });
  flushSync();
}

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const click = (id: string) => {
  q(id)!.click();
  flushSync();
};

afterEach(() => {
  if (app) unmount(app);
  app = null;
});

describe('burn-in screen', () => {
  it('opens on the draft, and a pick fills the tray', () => {
    const b = newBurnIn(2);
    setup(b);
    expect(text('run-meta')).toContain('Round 1 of 8');
    expect(text('status')).toContain('DRAFT');
    const offer = offersOf(b)[0]!;
    click('offer-0');
    expect(text('status')).toContain('BUILD');
    expect(text('tool-wire')).toContain('free');
    const clamps = START_KIT.clamp + offer.filter((k) => k === 'clamp').length;
    expect(text('tool-clamp')).toContain(`×${clamps}`);
    expect(latest!.phase).toBe('build');
    expect(q('run')!.hasAttribute('disabled')).toBe(true);
  });

  it('places a part from hand, says so on the cell, and takes it back off', () => {
    const b = newBurnIn(2);
    pick(b, 0);
    setup(b);
    const before = b.stock.capacitor;
    click('tool-capacitor');
    click('cell-A2');
    expect(q('cell-A2')!.getAttribute('aria-label')).toBe('A2: capacitor, across');
    expect(text('tool-capacitor')).toContain(`×${before - 1}`);
    click('cell-A2');
    expect(q('cell-A2')!.getAttribute('aria-label')).toBe('A2: capacitor, down');
    expect(text('tool-capacitor')).toContain(`×${before - 1}`);
    click('tool-remove');
    click('cell-A2');
    expect(q('cell-A2')!.getAttribute('aria-label')).toBe('A2: empty');
    expect(text('tool-capacitor')).toContain(`×${before}`);
  });

  it('runs a board, shows what it did, seals the chip and tells the universe', () => {
    const b = newBurnIn(1);
    pick(b, 0);
    layPath(b, [{ kind: 'capacitor', turn: 0 }]);
    setup(b);
    click('run');
    // Settled the moment RUN is pressed: the save already has the chip.
    expect(latest!.chips).toHaveLength(1);
    expect(told).toEqual([]);
    // The screen still shows the round being played until the player moves on.
    expect(text('run-meta')).toContain('Round 1 of 8');
    expect(text('status')).toBe('RUNNING tick 0 of 96');
    click('skip');
    expect(text('run-meta')).toContain('Round 1 of 8');
    expect(text('result')).toBe('HELD');
    expect(text('sealed')).toMatch(/^Chip 1 takes \d+/);
    expect(told).toEqual([['held']]);
    click('next-round');
    expect(text('run-meta')).toContain('Round 2 of 8');
    expect(text('status')).toContain('DRAFT');
  });

  it('a failed board costs a fuse and keeps what did not blow', () => {
    const b = newBurnIn(1);
    pick(b, 0);
    layPath(b, [{ kind: 'clamp', turn: 0 }]);
    setup(b);
    click('run');
    expect(q('run-meta')!.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('3 of 3 fuses left');
    click('skip');
    expect(text('result')).toBe('BLEW');
    expect(text('after')).toContain('A fuse went');
    expect(q('run-meta')!.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('2 of 3 fuses left');
    click('try-again');
    expect(text('status')).toContain('BUILD');
    expect(q('cell-A2')!.getAttribute('aria-label')).toBe('A2: empty');
    expect(q('cell-B2')!.getAttribute('aria-label')).toBe('B2: wire, across');
  });
});
