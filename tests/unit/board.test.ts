// The computer organized by what each thing is (D-034), read through its
// view functions: the universes grid with locked slots, one screen per
// universe, where the cycles come from, the extra currencies, and the
// subsystems that appear as they are unlocked.
import { writeIn } from '../helpers.ts';
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { cyclesPerSec, dispatch, newGame } from '../../src/core/engine.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import { sampleById } from '../../src/core/samples.ts';
import { computerBoard, extraCurrencies, gameCards, gameScreen, ledger, tiles, universesReady } from '../../src/ui/computer/board.ts';

const color = () => '#000';
const build = (s: ReturnType<typeof newGame>) => s.shared;
const sample = (id: string) => sampleById(id)!.build().state;

describe('the universes grid', () => {
  it('has a slot for every universe, written or not', () => {
    const s = sample('two-universes');
    const t = tiles(s, build(s));
    expect(t.map((x) => x.id)).toEqual(UNIVERSES.map((u) => u.id));
    expect(t.filter((x) => x.kind === 'written').length).toBe(2);
  });

  it('tells a near slot everything it needs, and a far one only the complexity it waits for', () => {
    const s = sample('earning');
    const locked = tiles(s, build(s)).filter((x) => x.kind === 'locked');
    const near = locked.filter((x) => x.kind === 'locked' && x.near);
    const far = locked.filter((x) => x.kind === 'locked' && !x.near);
    expect(near.length).toBeGreaterThanOrEqual(1);
    expect(far.length).toBeGreaterThanOrEqual(1);
    for (const x of near) if (x.kind === 'locked') expect(x.needs.some((n) => /FLOPS/.test(n.text))).toBe(true);
    for (const x of far) if (x.kind === 'locked') expect(x.needs.map((n) => n.text)).toEqual([expect.stringMatching(/^complexity /)]);
    for (const x of locked) if (x.kind === 'locked') for (const n of x.needs) expect(n.tip.length).toBeGreaterThan(20);
  });

  it('says where each written universe’s output goes', () => {
    const s = sample('idle-layer');
    const byId = Object.fromEntries(tiles(s, build(s)).map((x) => [x.id, x]));
    const flows = Object.values(byId).flatMap((x) => (x.kind === 'written' ? [x.flow] : []));
    expect(flows.some((f) => /\/s of yield/.test(f) || /runs while open|switched off/.test(f))).toBe(true);
    expect(flows.some((f) => /piped into/.test(f))).toBe(true);
  });

  it('counts what is ready for the phone tab', () => {
    const s = sample('two-universes');
    s.computer.compute = new Decimal(1e12);
    expect(universesReady(s)).toBeGreaterThan(0);
  });
});

describe('a universe’s screen', () => {
  it('has play, output, growth, its upgrades and nothing it can’t use yet', () => {
    const s = sample('earning');
    const v = gameScreen(s, 'hello-world', build(s), '#fff')!;
    expect(v.makes.line).toMatch(/^Makes /);
    // Its yield shows from the start; the pipe key waits for /bin/sh (D-043).
    expect(v.route?.now).toBe('yield');
    expect(v.route?.pipes).toBe(false);
    expect(v.route?.stock).toMatch(/ of yield$/);
    expect(v.cards.map((c) => c.kind)).toContain('refactor');
    // Where its yield goes: a part and the next universe; no pipes yet.
    expect(v.links.length).toBeGreaterThan(0);
    expect(v.links.every((l) => /build the |write /.test(l.text))).toBe(true);
    expect(v.links.some((l) => /[Pp]iped/.test(l.text))).toBe(false);
  });

  it('gains route keys and connections as the computer grows', () => {
    const s = sample('idle-layer');
    const v = gameScreen(s, 'hello-world', build(s), '#fff')!;
    expect(v.route?.now).toBe('pipe');
    expect(v.route?.pipes).toBe(true);
    expect(v.links.some((l) => /Piped into/.test(l.text))).toBe(true);
    expect(v.links.some((l) => /build the /.test(l.text))).toBe(true);
  });

  it('is nothing for a universe not written yet', () => {
    const s = newGame(1);
    expect(gameScreen(s, 'hello-world', build(s), '#fff')).toBeNull();
  });
});

describe('the cycles ledger', () => {
  it('adds up to the cycles a second on the wheels', () => {
    for (const id of ['two-universes', 'earning', 'idle-layer', 'late']) {
      const s = sampleById(id)?.build().state;
      if (!s) continue;
      const l = ledger(s);
      expect(l.rows[0]!.id).toBe('mining');
      const sum = l.rows.reduce((n, r) => n + (r.off ? 0 : Number(r.rate.replace(/[+/s,]/g, '')) || 0), 0);
      const total = cyclesPerSec(s).toNumber();
      if (total < 1e6 && l.rows.every((r) => !/[a-zA-Z]/.test(r.rate.replace('/s', '')))) expect(Math.abs(sum - total)).toBeLessThan(1);
      expect(l.total).toMatch(/^\+.*\/s$/);
    }
  });

  it('only lists what cycles buy so far', () => {
    expect(ledger(sample('earning')).spend.some((x) => /Parts/.test(x))).toBe(false);
    expect(ledger(sample('idle-layer')).spend.some((x) => /Parts/.test(x))).toBe(true);
  });
});

describe('currencies', () => {
  it('add yield once a universe has sent some up, and insight after a Reflection', () => {
    expect(extraCurrencies(sample('earning')).map((c) => c.id)).toEqual([]);
    expect(extraCurrencies(sample('idle-layer')).map((c) => c.id)).toEqual(['material']);
    expect(extraCurrencies(sample('after-reflection')).map((c) => c.id)).toContain('insight');
  });
});

describe('the computer’s subsystems', () => {
  it('starts empty, with the next subsystem teased (the hardware is on the machine)', () => {
    const s = newGame(1);
    const b = computerBoard(s, color);
    expect(b.groups.map((g) => g.id)).toEqual([]);
    expect(b.teaser?.name).toBe('PARTS');
    expect(b.teaser?.opens).toMatch(/second universe/);
  });

  it('opens each group as it is unlocked, with every install in the group for what it does', () => {
    const s = sample('idle-layer');
    const b = computerBoard(s, color);
    const ids = b.groups.map((g) => g.id);
    expect(ids).toEqual(expect.arrayContaining(['patch', 'parts', 'build']));
    expect(ids).not.toContain('hardware');
    const patch = b.groups.find((g) => g.id === 'patch')!;
    expect(patch.summary).toMatch(/up as yield · \d+\/\d+ piped/);
    expect(patch.open?.to).toBe('patch');
    for (const g of b.groups) for (const c of g.cards) if (c.upgrade?.startsWith('fader:')) expect(g.id).toBe('build');
  });

  it('opens RULES with the first insight: one range card per written universe, widened with insight (D-044)', () => {
    const s = sample('two-universes');
    s.meta.insight = 0;
    s.meta.insightTotal = 0;
    expect(computerBoard(s, color).groups.map((g) => g.id)).not.toContain('rules');
    s.meta.insight = 100;
    s.meta.insightTotal = 100;
    const rules = computerBoard(s, color).groups.find((g) => g.id === 'rules')!;
    const written = UNIVERSES.filter((u) => s.universes[u.id]?.unlocked).map((u) => u.id);
    expect(rules.cards.map((c) => c.universe)).toEqual(written);
    const card = rules.cards[0]!;
    expect(card.kind).toBe('widen');
    expect(card.action).toMatchObject({ label: 'WIDEN 3', enabled: true });
    expect(card.sub).toBe('Constants open to 75% → 88% of their levels');
    expect(dispatch(s, { type: 'widen', universe: card.universe! }).ok).toBe(true);
    expect(computerBoard(s, color).groups.find((g) => g.id === 'rules')!.cards[0]!.title).toMatch(/lv 1\/2/);
  });

  it('keeps RULES shut while nothing is written, as after a Reflection (D-044)', () => {
    const s = newGame(1);
    s.meta.insight = 4;
    s.meta.insightTotal = 4;
    expect(computerBoard(s, color).groups.map((g) => g.id)).not.toContain('rules');
  });

  it('a constant at its range says to widen it; one in its top half says whose yield it takes (D-044)', () => {
    const s = sample('two-universes');
    s.computer.compute = new Decimal(1e30);
    const hw = s.universes['hello-world']!;
    hw.exposed = Object.keys(hw.constants).length;
    hw.constants.PRINT_SPEED = { level: 11, setting: 11 };
    let card = gameCards(s, 'hello-world', '#fff').find((c) => c.constant === 'PRINT_SPEED')!;
    expect(card.action).toMatchObject({ label: 'WIDEN FIRST', enabled: false });
    expect(card.note).toMatch(/open to lv 11 of 14: widen hello\.c in RULES/);
    hw.constants.PRINT_SPEED = { level: 8, setting: 8 };
    card = gameCards(s, 'hello-world', '#fff').find((c) => c.constant === 'PRINT_SPEED')!;
    expect(card.note).toMatch(/its top levels also take [\d,.]+\w* beats of Number Line’s yield/);
    expect(card.action?.tip).toMatch(/cycles and .* beats of Number Line’s yield/);
    expect(card.badge).toBeUndefined();
  });

  it('a written universe moves its write out of the computer and into the grid', () => {
    const s = sample('two-universes');
    s.computer.compute = new Decimal(1e9);
    const b = computerBoard(s, color);
    expect(b.groups.flatMap((g) => g.cards).some((c) => (c.kind as string) === 'write')).toBe(false);
    const third = UNIVERSES[2]!.id;
    const before = tiles(s, s.shared).find((t) => t.id === third)!;
    expect(before.kind).toBe('locked');
    if (before.kind === 'locked' && before.ok) {
      expect(writeIn(s, third).ok).toBe(true);
      expect(tiles(s, s.shared).find((t) => t.id === third)!.kind).toBe('written');
    }
  });
});
