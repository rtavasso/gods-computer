// Perchance, the betting app on the bird game's phone: a whole bet comes out
// of the right taps, stakes never pass your money, your own cam can't be bet
// on, settled bets are news (a toast on screen, a notice off it), and no
// string it draws ever spills out of its box. There is no canvas in node, so
// the app draws into a stub context that measures text by character count
// and remembers every fillText.

import { describe, expect, it } from 'vitest';
import type { HitTarget } from '../../src/birds/avian/app.ts';
import type { ImageSource } from '../../src/birds/avian/model.ts';
import type { PerchanceAction, PerchanceModel } from '../../src/birds/contract.ts';
import { createPerchanceApp, type PerchanceApp } from '../../src/birds/perchance/app.ts';
import { PERCHANCE_SAMPLES, perchanceSample, stakesFor, type PerchanceSampleName } from '../../src/birds/perchance/samples.ts';
import { stakeLabel } from '../../src/birds/perchance/screens.ts';
import { birdColor, birdName, netLine, oddsText, ownCamLines, settledToast, toReturn } from '../../src/birds/perchance/words.ts';
import { W } from '../../src/birds/perchance/theme.ts';

// ---------------------------------------------------------------- stubs

interface Drawn {
  text: string;
  x: number;
  y: number;
  maxW: number | undefined;
  font: string;
  align: string;
}

function sizeOf(font: string): number {
  const m = /([\d.]+)px/.exec(font);
  return m ? Number(m[1]) : 10;
}

const measure = (t: string, font: string): number => t.length * sizeOf(font) * 0.55;

function stubContext(sink: Drawn[]): CanvasRenderingContext2D {
  const state: Record<string | symbol, unknown> = { font: '10px sans-serif', textAlign: 'start' };
  const noop = (): void => {};
  const gradient = { addColorStop: noop };
  return new Proxy(state, {
    get(target, prop) {
      if (prop === 'measureText') return (t: string) => ({ width: measure(t, String(target.font)) });
      if (prop === 'fillText') {
        return (t: string, x: number, y: number, maxW?: number) =>
          void sink.push({ text: String(t), x, y, maxW, font: String(target.font), align: String(target.textAlign) });
      }
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createPattern') return () => gradient;
      if (prop in target) return target[prop];
      return noop;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function stubCanvas(sink: Drawn[]): HTMLCanvasElement {
  const ctx = stubContext(sink);
  return { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

const stubImage = { width: 64, height: 48 } as unknown as CanvasImageSource;
const images: ImageSource = { photo: () => stubImage, generated: () => stubImage, species: () => stubImage };

interface Rig {
  app: PerchanceApp;
  model: PerchanceModel;
  drawn: Drawn[];
  step(n?: number): void;
  tap(id: string): void;
  find(id: string): HitTarget | undefined;
  ids(): string[];
  text(): string[];
  /** A new model (the sim made one): bump rev and feed it. */
  set(m: PerchanceModel): void;
}

async function rig(name: PerchanceSampleName | PerchanceModel = 'live'): Promise<Rig> {
  const clock = { t: 1000 };
  const drawn: Drawn[] = [];
  const app = createPerchanceApp({ images, canvas: stubCanvas(drawn), clock: () => clock.t });
  await new Promise((r) => setTimeout(r, 0));
  const r: Rig = {
    app,
    model: typeof name === 'string' ? perchanceSample(name) : name,
    drawn,
    step(n = 1) {
      for (let i = 0; i < n; i++) {
        clock.t += 1000 / 60;
        app.update(r.model, 1 / 60);
      }
    },
    find: (id) => app.hitTargets().find((h) => h.id === id),
    ids: () => app.hitTargets().map((h) => h.id),
    tap(id) {
      const h = r.find(id);
      if (!h) throw new Error(`no tap target ${id}; have ${r.ids().join(', ')}`);
      const x = h.x + h.w / 2;
      const y = h.y + h.h / 2;
      app.pointerDown(x, y);
      clock.t += 60;
      app.pointerUp(x, y);
      r.step(30);
    },
    text: () => drawn.map((d) => d.text),
    set(m) {
      r.model = { ...m, rev: r.model.rev + 1 };
      r.step(2);
    },
  };
  r.step(2);
  return r;
}

/** Everything drawn on a screen as you scroll all the way down it. */
function scrollThrough(r: Rig, screens = 8): Drawn[] {
  const seen: Drawn[] = [...r.drawn];
  for (let i = 0; i < screens; i++) {
    r.drawn.length = 0;
    r.app.wheel(420);
    r.step(40);
    seen.push(...r.drawn);
  }
  return seen;
}

/** Scroll down until a target is on screen (or give up), then let the list rest. */
function scrollTo(r: Rig, pred: (id: string) => boolean): void {
  for (let i = 0; i < 30 && !r.ids().some(pred); i++) {
    r.app.wheel(240);
    r.step(30);
  }
  r.step(60);
}

function bets(acts: PerchanceAction[]): Extract<PerchanceAction, { kind: 'bet' }>[] {
  return acts.filter((a): a is Extract<PerchanceAction, { kind: 'bet' }> => a.kind === 'bet');
}

// ---------------------------------------------------------------- words

describe('Perchance words', () => {
  it('prints odds as a sportsbook does', () => {
    expect(oddsText(1.05)).toBe('1.05');
    expect(oddsText(3.4)).toBe('3.40');
    expect(oddsText(12.5)).toBe('12.5');
    expect(oddsText(50)).toBe('50.0');
    expect(oddsText(Number.NaN)).toBe('—');
  });

  it('returns stake times odds, stake included', () => {
    expect(toReturn(25, 9)).toBe(225);
    expect(toReturn(10, 1.06)).toBe(11);
  });

  it("names every bird the cams can show, the habitats' too", () => {
    for (const id of ['goldfinch', 'song-sparrow', 'indigo-bunting', 'red-winged-blackbird', 'common-yellowthroat', 'downy-woodpecker', 'canada-jay']) {
      expect(birdName(id)).not.toBe(id);
      expect(birdColor(id)).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(birdName('other')).toBe('Any other');
  });

  it('is honest about what you have lost', () => {
    expect(netLine(500, 120)).toContain('$380');
    expect(netLine(500, 120)).toMatch(/down/);
    expect(netLine(100, 300)).toMatch(/up \$200/);
    const lost = settledToast({ id: 'b', marketId: 'm', camName: 'Harbor Park', title: 'First visitor', pick: 'junco', pickLabel: 'Dark-eyed Junco', stake: 25, odds: 3.6, state: 'lost', payout: 0, day: 3 });
    expect(lost.won).toBe(false);
    const won = settledToast({ id: 'b', marketId: 'm', camName: 'Harbor Park', title: 'First visitor', pick: 'junco', pickLabel: 'Dark-eyed Junco', stake: 25, odds: 3.6, state: 'won', payout: 90, day: 3 });
    expect(won.won).toBe(true);
    expect(won.head + won.sub).toContain('$90');
  });

  it('offers 10, 25, 100, 500 and all you have, never more than you have', () => {
    expect(stakesFor(1240)).toEqual([10, 25, 100, 500, 1240]);
    expect(stakesFor(14)).toEqual([10, 14]);
    expect(stakesFor(500)).toEqual([10, 25, 100, 500]);
    expect(stakesFor(0)).toEqual([]);
    expect(stakeLabel(1240, 1240).top).toBe('ALL IN');
    expect(stakeLabel(100, 1240).top).toBeNull();
  });
});

// ---------------------------------------------------------------- samples

describe('Perchance samples', () => {
  it('are consistent: bets point at markets, settled markets have a result, stakes fit the money', () => {
    for (const name of PERCHANCE_SAMPLES) {
      const m = perchanceSample(name);
      for (const v of m.stakes) expect(v, name).toBeLessThanOrEqual(m.money);
      const ids = new Set(m.cams.flatMap((c) => c.markets.map((k) => k.id)));
      for (const c of m.cams) {
        for (const k of c.markets) {
          if (k.state === 'settled') expect(k.outcomes.map((o) => o.id), `${name} ${k.id}`).toContain(k.result);
          if (k.state === 'open') expect(k.closesIn, `${name} ${k.id}`).toBeGreaterThan(0);
          for (const o of k.outcomes) expect(o.odds).toBeGreaterThanOrEqual(1.05);
        }
      }
      for (const b of m.bets.filter((x) => x.day === m.day)) expect(ids.has(b.marketId), `${name} ${b.id}`).toBe(true);
      if (!m.installed) expect(m.cams).toHaveLength(0);
    }
  });
});

// ---------------------------------------------------------------- the app

describe('Perchance app', () => {
  it('opens on the cams: a card per cam, with what it is stocked with today and its weather', async () => {
    const r = await rig('fresh');
    expect(r.app.screen).toBe('cams');
    const text = scrollThrough(r).map((d) => d.text).join('\n');
    for (const c of r.model.cams) {
      expect(text).toContain(c.name);
      expect(r.ids().length).toBeGreaterThan(0);
    }
    expect(text).toContain('Stocked with nyjer');
    expect(text).toContain('Clear, cold');
  });

  it('shows a cam: its markets with odds to tap, the visitors and the last week', async () => {
    const r = await rig('live');
    r.app.open('cam:library');
    r.step(3);
    expect(r.app.screen).toBe('cam:library');
    const text = scrollThrough(r).map((d) => d.text).join('\n');
    expect(text).toContain('Millbrook Library');
    expect(text).toContain('Stocked with nyjer');
    expect(text).toContain('Northern Cardinal');
    expect(text).toContain('show by dusk?');
    expect(text).toContain('5.20');
    expect(text.replace(/\n/g, ' ')).toContain('The crowd does not read the feeder');
    expect(text).toContain('First visitors, last 7 days');
  });

  it('places a bet by taps: cam, outcome, stake, Place bet', async () => {
    const r = await rig('fresh');
    r.tap('cam:library');
    expect(r.app.screen).toBe('cam:library');
    r.drawn.length = 0;
    r.tap('out:library-d6-first:goldfinch');
    expect(r.app.screen).toBe('cam:library+slip');
    expect(r.text()).toContain('American Goldfinch');
    expect(r.text()).toContain('9.00');
    r.drawn.length = 0;
    r.tap('stake:25');
    expect(r.text()).toContain('$225');
    r.app.takeActions();
    r.drawn.length = 0;
    r.tap('slip:place');
    expect(bets(r.app.takeActions())).toEqual([{ kind: 'bet', marketId: 'library-d6-first', outcomeId: 'goldfinch', stake: 25 }]);
    expect(r.app.screen).toBe('cam:library');
    // Placing it says so.
    expect(r.text()).toContain('Bet placed');
  });

  it('offers no stake above your money, even when the model offers one', async () => {
    const m = perchanceSample('broke');
    m.stakes = [10, 25, 100, 500];
    const r = await rig(m);
    r.app.open('slip:library-d12-cardinal:yes');
    r.step(20);
    const stakes = r.ids().filter((id) => id.startsWith('stake:'));
    expect(stakes).toEqual(['stake:10']);
    r.tap('stake:10');
    r.tap('slip:place');
    expect(bets(r.app.takeActions())[0]?.stake).toBe(10);
  });

  it('caps the stake chips at your money, all in last, and falls back when the money goes', async () => {
    const r = await rig('broke');
    r.app.open('slip:library-d12-cardinal:yes');
    r.drawn.length = 0;
    r.step(20);
    expect(r.ids().filter((id) => id.startsWith('stake:'))).toEqual(['stake:10', 'stake:14']);
    expect(r.text()).toContain('ALL IN');
    r.tap('stake:14');
    // The money drops to 12 (another bet settled elsewhere): 14 is no longer on offer.
    r.set({ ...r.model, money: 12, stakes: stakesFor(12) });
    r.tap('slip:place');
    const b = bets(r.app.takeActions());
    expect(b).toHaveLength(1);
    expect(b[0]?.stake).toBeLessThanOrEqual(12);
  });

  it('has nothing to bet with at zero', async () => {
    const r = await rig({ ...perchanceSample('broke'), money: 0, stakes: [] });
    r.app.open('slip:library-d12-cardinal:yes');
    r.drawn.length = 0;
    r.step(20);
    expect(r.ids().filter((id) => id.startsWith('stake:'))).toEqual([]);
    expect(r.ids()).not.toContain('slip:place');
    expect(r.text().join('\n')).toMatch(/out of money/);
  });

  it("won't take a bet on your own cam, and says what it earns you", async () => {
    const r = await rig('live');
    scrollTo(r, (id) => id === 'cam:mine');
    r.drawn.length = 0;
    r.tap('cam:mine');
    expect(r.app.screen).toBe('cam:mine');
    const text = r.text().join('\n');
    expect(text).toContain("You can't bet on your own cam");
    expect(text).toContain('$38');
    expect(r.ids().filter((id) => id.startsWith('out:mine'))).toEqual([]);
    // Even forced open, the slip has no Place bet.
    r.app.open('slip:mine-d9-cardinal:yes');
    r.drawn.length = 0;
    r.step(20);
    expect(r.ids()).not.toContain('slip:place');
    expect(r.text()).toContain('YOUR OWN CAM');
    expect(bets(r.app.takeActions())).toEqual([]);
    expect(ownCamLines(38).head).toBe("You can't bet on your own cam");
  });

  it("takes no bet on a market that's closed or settled", async () => {
    const r = await rig('live');
    r.app.open('cam:ridge');
    r.step(5);
    // Ridge's first visitor is closed (waiting on the bird); its Will-it-show is open.
    scrollTo(r, (id) => id.startsWith('out:ridge-d9-canada-jay:'));
    expect(r.ids().some((id) => id.startsWith('out:ridge-d9-canada-jay:'))).toBe(true);
    const all: string[] = [];
    r.app.open('cam:ridge');
    for (let i = 0; i < 10; i++) {
      all.push(...r.ids());
      r.app.wheel(200);
      r.step(30);
    }
    expect(all.some((id) => id.startsWith('out:ridge-d9-first:'))).toBe(false);
  });

  it('counts down in place, the way the sim moves its clocks (no new rev)', async () => {
    const r = await rig('fresh');
    r.app.open('cam:library');
    r.step(3);
    const market = r.model.cams[0]?.markets[0];
    if (!market) throw new Error('no market');
    market.closesIn = 31.5;
    r.drawn.length = 0;
    r.step(2);
    expect(r.text().join('\n')).toContain('0:32');
    market.closesIn = 0;
    r.step(2);
    expect(r.ids().some((id) => id.startsWith('out:library-d6-first:'))).toBe(false);
  });

  it('marks settled bets read when you look at My bets, once', async () => {
    const r = await rig('live');
    expect(r.model.unread).toBe(1);
    r.app.takeActions();
    r.tap('tab:bets');
    r.step(10);
    expect(r.app.takeActions().filter((a) => a.kind === 'markRead')).toHaveLength(1);
    const text = scrollThrough(r).map((d) => d.text).join('\n');
    expect(text).toContain('STAKED');
    expect(text).toContain('Canada Jay');
    expect(text).toMatch(/You're up \$10/);
  });

  it('shows a settled bet as a toast on screen, and as a notice when off screen', async () => {
    const r = await rig('live');
    const settle = (m: PerchanceModel, id: string, won: boolean): PerchanceModel => ({
      ...m,
      bets: m.bets.map((b) => (b.id === id ? { ...b, state: won ? 'won' : 'lost', payout: won ? Math.round(b.stake * b.odds) : 0 } : b)),
    });
    r.set(settle(r.model, 'b9-3', true));
    r.drawn.length = 0;
    r.step(5);
    expect(r.text().join('\n')).toContain('$550');
    expect(r.app.takeNotices()).toEqual([]);
    r.app.setActive(false);
    r.set(settle(r.model, 'b9-2', false));
    const notes = r.app.takeNotices();
    expect(notes).toHaveLength(1);
    expect(notes[0]?.won).toBe(false);
    expect(notes[0]?.betId).toBe('b9-2');
  });

  it('opens a toast\'s tab when you tap it', async () => {
    const r = await rig('fresh');
    r.tap('cam:library');
    r.tap('out:library-d6-first:goldfinch');
    r.tap('slip:place');
    r.tap('toast');
    expect(r.app.tab).toBe('bets');
  });

  it('closes the slip from its close button and from the scrim', async () => {
    const r = await rig('fresh');
    r.app.open('slip:harbor-d6-first:song-sparrow');
    r.step(20);
    r.tap('slip:close');
    expect(r.app.screen).toBe('cam:harbor');
    r.app.open('slip:harbor-d6-first:song-sparrow');
    r.step(20);
    r.app.pointerDown(W / 2, 120);
    r.app.pointerUp(W / 2, 120);
    r.step(20);
    expect(r.app.screen).toBe('cam:harbor');
    expect(r.app.takeActions().filter((a) => a.kind === 'bet')).toEqual([]);
  });

  it('goes back from a cam with the header and the tab', async () => {
    const r = await rig('live');
    r.tap('cam:harbor');
    r.tap('header:back');
    expect(r.app.screen).toBe('cams');
    r.tap('cam:harbor');
    r.tap('tab:cams');
    expect(r.app.screen).toBe('cams');
  });

  it('keeps every string inside its box on every sample screen', async () => {
    const bad: string[] = [];
    const check = (where: string, list: Drawn[]): void => {
      for (const d of list) {
        if (d.maxW === undefined) {
          bad.push(`${where}: "${d.text}" drawn without a box`);
          continue;
        }
        const w = measure(d.text, d.font);
        if (w > d.maxW + 0.5) bad.push(`${where}: "${d.text}" is ${w.toFixed(1)} wide in a ${d.maxW.toFixed(1)} box`);
        const x0 = d.align === 'center' ? d.x - d.maxW / 2 : d.align === 'right' || d.align === 'end' ? d.x - d.maxW : d.x;
        if (x0 < -0.5 || x0 + d.maxW > W + 0.5) bad.push(`${where}: "${d.text}" box ${x0.toFixed(1)}…${(x0 + d.maxW).toFixed(1)} leaves the screen`);
      }
    };
    for (const name of PERCHANCE_SAMPLES) {
      const m = perchanceSample(name);
      const wheres: string[] = ['cams', 'bets', ...m.cams.map((c) => `cam:${c.id}`)];
      for (const c of m.cams) {
        for (const k of c.markets) {
          const o = k.outcomes[0];
          if (o) wheres.push(`slip:${k.id}:${o.id}`);
        }
      }
      for (const where of wheres) {
        const r = await rig(perchanceSample(name));
        r.app.open(where as Parameters<PerchanceApp['open']>[0]);
        r.step(25);
        r.drawn.length = 0;
        r.step(2);
        check(`${name} ${where}`, where.startsWith('slip:') ? r.drawn : scrollThrough(r));
      }
    }
    expect(bad).toEqual([]);
  });
});
