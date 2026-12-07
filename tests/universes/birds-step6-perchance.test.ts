// Step 6: Perchance, the betting app (docs/universes/birds.md "Perchance, the
// betting app"). It installs itself; four public cams (and your yard once the
// cam is built) run their day with the yard's clock; markets are priced the
// way the crowd sees birds, not by the stock or the season, so knowing birds
// pays; bets never exceed your money; winnings land at once; and when it has
// left you broke, Perchance offers its humiliating deal.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  DEFAULT_ENV, applyAction, applyPaperAction, applyPerchanceAction, buildPaperModel, buildPerchanceModel, camTime, createPerchanceModelBuilder,
  activeMods, crowdWeights, devCamDay, devInstallPerchance, devPerchanceDeal, devOpenBuilding, devStartBuilding, emptyInput, goInside, oddsFor, officeDay, perchanceNet,
  placeBet, serialize, parse, sleep, speciesAway, stakeChips, startDay, startGame, step, trueOdds, trueWeights, type BirdsState,
} from '../../src/birds/sim/index.ts';
import { CAMS, MY_CAM } from '../../src/birds/cams.ts';
import { DAY, DT, PERCHANCE } from '../../src/birds/numbers.ts';
import { SPECIES } from '../../src/birds/species.ts';

/** The yard day, the evening, the night. */
function wholeDay(s: BirdsState): void {
  if (s.day.phase === 'morning') startDay(s);
  goInside(s);
  sleep(s);
}

/** Run the yard (no input) to yard second t. */
function yardTo(s: BirdsState, t: number): void {
  if (s.day.phase === 'morning') startDay(s);
  const inp = emptyInput();
  while (s.day.phase === 'yard' && s.day.t < t) step(s, inp, DEFAULT_ENV);
}

function cam(s: BirdsState, id = 'library') {
  return s.perchance.cams.find((c) => c.id === id)!;
}

describe('installing', () => {
  it('installs itself the morning after you first have $500', () => {
    const s = startGame(1);
    startDay(s);
    s.money = PERCHANCE.installMoney;
    step(s, emptyInput(), DEFAULT_ENV);
    expect(s.perchance.due).toBe(true);
    expect(s.perchance.installed).toBe(false);
    goInside(s);
    sleep(s);
    expect(s.perchance.installed).toBe(true);
    expect(s.perchance.cams.map((c) => c.id)).toEqual(CAMS.map((c) => c.id));
    expect(buildPaperModel(s).morning!.lines.some((l) => /Perchance/.test(l))).toBe(true);
  });

  it(`or on day ${PERCHANCE.installDay}, whichever is first`, () => {
    const s = startGame(2);
    while (s.day.n < PERCHANCE.installDay) {
      expect(s.perchance.installed).toBe(false);
      wholeDay(s);
    }
    expect(s.perchance.installed).toBe(true);
  });

  it("never changes how the yard plays (its own random stream)", () => {
    const a = startGame(3);
    const b = startGame(3);
    devInstallPerchance(b);
    expect(b.rng).toEqual(a.rng);
    for (const s of [a, b]) {
      startDay(s);
      const inp = { ...emptyInput(), handOut: true };
      for (let i = 0; i < Math.round(200 / DT); i++) step(s, inp, DEFAULT_ENV);
    }
    expect(b.rng).toEqual(a.rng);
    expect(b.birds.map((x) => [x.species, x.phase])).toEqual(a.birds.map((x) => [x.species, x.phase]));
  });
});

describe('the cams and their markets', () => {
  it('each cam has a First visitor market (the crowd’s five, plus Any other) and a Will-it-show market', () => {
    const s = startGame(4);
    devInstallPerchance(s);
    for (const c of s.perchance.cams) {
      const first = c.markets.find((m) => m.kind === 'first')!;
      expect(first.outcomes.length).toBeLessThanOrEqual(PERCHANCE.firstOutcomes + 1);
      expect(first.outcomes.at(-1)!.id).toBe('other');
      const shows = c.markets.find((m) => m.kind === 'shows')!;
      expect(shows.outcomes.map((o) => o.id)).toEqual(['yes', 'no']);
      expect(SPECIES.find((sp) => sp.id === shows.species)!.rarity).not.toBe('common');
      for (const m of c.markets) {
        for (const o of m.outcomes) {
          expect(o.odds).toBeGreaterThanOrEqual(PERCHANCE.oddsMin);
          expect(o.odds).toBeLessThanOrEqual(PERCHANCE.oddsMax);
        }
      }
    }
  });

  it('odds are 1 / (crowd chance × margin), clamped', () => {
    expect(oddsFor(0.5)).toBeCloseTo(1 / (0.5 * PERCHANCE.margin), 2);
    expect(oddsFor(0.99)).toBe(PERCHANCE.oddsMin);
    expect(oddsFor(0.0001)).toBe(PERCHANCE.oddsMax);
    const s = startGame(5);
    devInstallPerchance(s);
    const c = cam(s);
    const def = CAMS.find((x) => x.id === c.id)!;
    const w = crowdWeights(def, c.seed as never);
    const total = w.reduce((a, b) => a + b, 0);
    const first = c.markets.find((m) => m.kind === 'first')!;
    const fav = first.outcomes[0]!;
    expect(fav.odds).toBeCloseTo(oddsFor(w[SPECIES.findIndex((sp) => sp.id === fav.id)]! / total), 6);
  });

  it('the first visitor comes between 60 and 260; later ones until dusk', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = startGame(seed);
      devInstallPerchance(s);
      for (const c of s.perchance.cams) {
        expect(c.visits.length).toBeGreaterThan(0);
        expect(c.visits[0]!.at).toBeGreaterThanOrEqual(PERCHANCE.firstOpen);
        expect(c.visits[0]!.at).toBeLessThanOrEqual(PERCHANCE.firstBy);
        for (const v of c.visits) expect(v.at).toBeLessThan(DAY.yardLen);
      }
    }
  });

  it('true weights: a kind that is away never shows; the stock matters, the crowd only half sees it', () => {
    const s = startGame(6);
    const ridge = CAMS.find((c) => c.id === 'ridge')!;
    const i = SPECIES.findIndex((sp) => sp.id === 'indigo-bunting');
    let sawAway = false;
    for (let d = 1; d <= 24; d++) {
      const w = trueWeights(s, ridge, 'nyjer', d);
      if (speciesAway(s, SPECIES[i]!, d)) {
        sawAway = true;
        expect(w[i]).toBe(0);
      } else expect(w[i]).toBeGreaterThan(0);
    }
    expect(sawAway).toBe(true);
    // nyjer draws goldfinches far more than mealworms do; the crowd moves less
    const lib = CAMS.find((c) => c.id === 'library')!;
    const g = SPECIES.findIndex((sp) => sp.id === 'goldfinch');
    const trueRatio = trueWeights(s, lib, 'nyjer', 1)[g]! / trueWeights(s, lib, 'mealworm', 1)[g]!;
    const crowdRatio = crowdWeights(lib, 'nyjer')[g]! / crowdWeights(lib, 'mealworm')[g]!;
    expect(trueRatio).toBeGreaterThan(crowdRatio);
    expect(crowdRatio).toBeGreaterThan(1);
  });

  it("your yard joins once the cam is built: you can't bet on it", () => {
    const s = startGame(7);
    s.owned.tube = true;
    devOpenBuilding(s, 'cam');
    devInstallPerchance(s);
    wholeDay(s);
    const mine = cam(s, MY_CAM.id);
    expect(mine).toBeTruthy();
    const m = buildPerchanceModel(s);
    expect(m.cams.find((c) => c.id === MY_CAM.id)!.mine).toBe(true);
    s.money = 100;
    expect(placeBet(s, mine.markets[0]!.id, mine.markets[0]!.outcomes[0]!.id, 10)).toBe(false);
    expect(s.money).toBe(100);
  });
});

describe('the day running', () => {
  it('First visitor closes at 60 and settles on the first bird; Will-it-show closes at 300, settles on the bird or at dusk', () => {
    const s = startGame(8);
    devInstallPerchance(s);
    s.money = 1000;
    const c = cam(s);
    const first = c.markets.find((m) => m.kind === 'first')!;
    const shows = c.markets.find((m) => m.kind === 'shows')!;
    expect(placeBet(s, first.id, first.outcomes[0]!.id, 100)).toBe(true);
    expect(placeBet(s, shows.id, 'no', 100)).toBe(true);
    expect(s.money).toBe(800);
    yardTo(s, PERCHANCE.firstClose - 1);
    expect(buildPerchanceModel(s).cams[0]!.markets[0]!.state).toBe('open');
    yardTo(s, PERCHANCE.firstClose + 0.5);
    expect(placeBet(s, first.id, first.outcomes[0]!.id, 10)).toBe(false);
    const v0 = c.visits[0]!;
    yardTo(s, v0.at + 0.5);
    expect(first.result).toBe(first.outcomes.some((o) => o.id === v0.species) ? v0.species : 'other');
    const shownAt = c.visits.find((v) => v.species === shows.species)?.at;
    yardTo(s, DAY.yardLen);
    goInside(s);
    step(s, emptyInput(), DEFAULT_ENV);
    expect(shows.result).toBe(shownAt !== undefined ? 'yes' : 'no');
    if (shownAt !== undefined) expect(shows.settledAt).toBe(shownAt);
    // what came back is what the bets won, and it landed at once
    const back = s.perchance.bets.reduce((a, b) => a + b.payout, 0);
    expect(s.perchance.returned).toBe(back);
    for (const b of s.perchance.bets) {
      expect(b.state).not.toBe('open');
      expect(b.payout).toBe(b.state === 'won' ? Math.round(b.stake * b.odds) : 0);
    }
  });

  it('the model shows only what has happened by now', () => {
    const s = startGame(9);
    devCamDay(s, 0);
    let m = buildPerchanceModel(s);
    expect(m.live).toBe(true);
    for (const c of m.cams) expect(c.visitors).toEqual([]);
    devCamDay(s, 400);
    m = buildPerchanceModel(s);
    for (const c of m.cams) {
      const st = cam(s, c.id);
      expect(c.visitors).toEqual(st.visits.filter((v) => v.at <= 400).map((v) => v.species));
    }
  });

  it('the builder keeps the same model while nothing changes, and moves the countdown', () => {
    const s = startGame(10);
    devCamDay(s, 10);
    const b = createPerchanceModelBuilder();
    const m1 = b.build(s);
    const left = m1.cams[0]!.markets[0]!.closesIn;
    expect(left).toBeCloseTo(PERCHANCE.firstClose - 10, 6);
    s.day.t = 20;
    const m2 = b.build(s);
    expect(m2).toBe(m1);
    expect(m2.cams[0]!.markets[0]!.closesIn).toBeCloseTo(PERCHANCE.firstClose - 20, 6);
  });

  it('an office day settles its bets that night', () => {
    const s = startGame(11);
    devInstallPerchance(s);
    devStartBuilding(s, 'meadow', 2);
    s.money = 500;
    const first = cam(s).markets[0]!;
    expect(placeBet(s, first.id, first.outcomes[0]!.id, 100)).toBe(true);
    officeDay(s);
    step(s, emptyInput(), DEFAULT_ENV);
    expect(camTime(s)).toBe(0);
    expect(first.result).toBeNull();
    sleep(s);
    expect(s.perchance.bets[0]!.state).not.toBe('open');
    const night = buildPaperModel(s).morning!.bets!;
    expect(night.won + night.lost).toBe(1);
    expect(night.net).toBe(s.perchance.bets[0]!.payout - 100);
  });

  it('marking results read clears the unread count', () => {
    const s = startGame(12);
    devInstallPerchance(s);
    s.money = 50;
    const first = cam(s).markets[0]!;
    placeBet(s, first.id, first.outcomes[0]!.id, 10);
    wholeDay(s);
    expect(buildPerchanceModel(s).unread).toBe(1);
    expect(applyPerchanceAction(s, { kind: 'markRead' })).toBe(true);
    expect(buildPerchanceModel(s).unread).toBe(0);
  });

  it('a save mid-day plays on the same', () => {
    const s = startGame(13);
    devCamDay(s, 100);
    const t = parse(serialize(s, 0))!.state;
    yardTo(s, 500);
    yardTo(t, 500);
    expect(t.perchance).toEqual(s.perchance);
  });
});

describe('the edge', () => {
  it('true odds are a distribution; knowing them beats the crowd on average', () => {
    let staked = 0;
    let back = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const s = startGame(seed);
      devInstallPerchance(s);
      for (let d = 0; d < 10; d++) {
        s.money = 1e6;
        for (const c of s.perchance.cams) {
          for (const m of c.markets) {
            const p = trueOdds(s, m.id);
            const sum = Object.values(p).reduce((a, b) => a + b, 0);
            expect(sum).toBeCloseTo(1, 6);
            let best: { id: string; ev: number } | null = null;
            for (const o of m.outcomes) {
              const ev = (p[o.id] ?? 0) * o.odds;
              if (!best || ev > best.ev) best = { id: o.id, ev };
            }
            if (best && best.ev > 1 && placeBet(s, m.id, best.id, 10)) staked += 10;
          }
        }
        const today = s.perchance.day;
        wholeDay(s);
        for (const b of s.perchance.bets) if (b.day === today) back += b.payout;
      }
    }
    expect(staked).toBeGreaterThan(0);
    expect(back / staked).toBeGreaterThan(1);
  });
});

describe('money', () => {
  it('stake chips are capped at your money, then all of it', () => {
    expect(stakeChips(0)).toEqual([]);
    expect(stakeChips(30)).toEqual([10, 25, 30]);
    expect(stakeChips(500)).toEqual([10, 25, 100, 500]);
    expect(stakeChips(1234.7)).toEqual([10, 25, 100, 500, 1234]);
  });

  it('property: money never goes negative and no bet is ever more than you had', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1e6 }),
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant('bet' as const), cam: fc.nat(4), market: fc.nat(1), outcome: fc.nat(6), stake: fc.oneof(fc.integer({ min: -50, max: 3000 }), fc.double({ min: -10, max: 5000, noNaN: true })) }),
            fc.record({ kind: fc.constant('wait' as const), secs: fc.integer({ min: 1, max: 200 }) }),
            fc.record({ kind: fc.constant('night' as const) }),
            fc.record({ kind: fc.constant('office' as const) }),
          ),
          { maxLength: 30 },
        ),
        fc.integer({ min: 0, max: 800 }),
        (seed, ops, money0) => {
          const s = startGame(seed);
          devInstallPerchance(s);
          s.money = money0;
          for (const op of ops) {
            if (op.kind === 'bet') {
              const c = s.perchance.cams[op.cam % s.perchance.cams.length]!;
              const m = c.markets[op.market % c.markets.length];
              if (!m) continue;
              const o = m.outcomes[op.outcome % m.outcomes.length]!;
              const had = s.money;
              const n = s.perchance.bets.length;
              const ok = placeBet(s, m.id, o.id, op.stake);
              if (ok) {
                const b = s.perchance.bets[0]!;
                expect(s.perchance.bets.length).toBeGreaterThanOrEqual(Math.min(n + 1, PERCHANCE.betsKept));
                expect(b.stake).toBeLessThanOrEqual(had);
                expect(b.stake).toBeGreaterThanOrEqual(1);
                expect(s.money).toBeCloseTo(had - b.stake, 9);
              } else expect(s.money).toBe(had);
            } else if (op.kind === 'wait') {
              if (s.day.phase === 'morning') startDay(s);
              const inp = emptyInput();
              for (let i = 0; i < Math.round(op.secs / DT) && s.day.phase === 'yard'; i += 10) {
                for (let k = 0; k < 10; k++) step(s, inp, DEFAULT_ENV);
              }
            } else if (op.kind === 'office') {
              if (s.day.phase === 'morning' && !applyPaperAction(s, { kind: 'officeDay' })) devStartBuilding(s, 'meadow', 3);
            } else {
              if (s.day.phase === 'morning') startDay(s);
              goInside(s);
              sleep(s);
            }
            expect(s.money).toBeGreaterThanOrEqual(0);
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('the humiliating deal', () => {
  /** Lose `lose` dollars on Perchance today, ending with `left`. */
  function loseBig(s: BirdsState, lose: number, left: number): void {
    devInstallPerchance(s);
    s.money = lose + left;
    // bet it all on the outcome that won't happen: a 'no' on a bird that comes, or a first visitor that isn't
    for (const c of s.perchance.cams) {
      const first = c.markets.find((m) => m.kind === 'first')!;
      const v0 = c.visits[0]!.species;
      const wrong = first.outcomes.find((o) => o.id !== v0 && !(o.id === 'other' && !first.outcomes.some((x) => x.id === v0)))!;
      if (lose > 0 && placeBet(s, first.id, wrong.id, Math.min(lose, 100))) lose -= Math.min(lose, 100);
    }
    s.money = Math.min(s.money, left);
  }

  it('comes the night you are broke after losing at least $200 on Perchance in three days', () => {
    const s = startGame(14);
    s.followers = 2000;
    loseBig(s, 300, 5);
    wholeDay(s);
    expect(perchanceNet(s, PERCHANCE.lossDays, s.day.n - 1)).toBeLessThanOrEqual(-PERCHANCE.lossFrom);
    const d = s.deals.find((x) => x.sponsor === 'perchance')!;
    expect(d).toBeTruthy();
    expect(d.state).toBe('offer');
    expect(d.advance).toBe(true);
    expect(d.mods.some((m) => m.kind === 'product' && m.brand === 'Perchance')).toBe(true);
    expect(d.mods.some((m) => m.kind === 'caption')).toBe(true);
    expect(d.caption).toBeTruthy();
    expect(d.pay).toBe(Math.round(PERCHANCE.advanceBase + PERCHANCE.advanceGain * Math.pow(2000, 0.55)));
    // accepting pays the advance at once
    const before = s.money;
    expect(applyAction(s, { kind: 'deal', dealId: d.id, accept: true }).ok).toBe(true);
    expect(s.money).toBe(before + d.pay);
    // three days with the cap on, then it ends done (it asked no posts)
    for (let i = 0; i < PERCHANCE.dealDays; i++) wholeDay(s);
    expect(d.state).toBe('done');
  });

  it("doesn't come if you still have money, or lost less", () => {
    const a = startGame(15);
    loseBig(a, 300, 50);
    wholeDay(a);
    expect(a.deals.some((x) => x.sponsor === 'perchance')).toBe(false);
    const b = startGame(15);
    loseBig(b, 100, 5);
    wholeDay(b);
    expect(b.deals.some((x) => x.sponsor === 'perchance')).toBe(false);
  });

  it('can be declined', () => {
    const s = startGame(16);
    loseBig(s, 300, 0);
    wholeDay(s);
    const d = s.deals.find((x) => x.sponsor === 'perchance')!;
    const money = s.money;
    expect(applyAction(s, { kind: 'deal', dealId: d.id, accept: false }).ok).toBe(true);
    expect(s.deals.some((x) => x.sponsor === 'perchance')).toBe(false);
    expect(s.money).toBe(money);
  });
});

describe('dev helpers', () => {
  it('devPerchanceDeal puts the cap on now; devCamDay runs the cams to a time', () => {
    const s = startGame(17);
    devPerchanceDeal(s);
    expect(activeMods(s).some((m) => m.kind === 'product' && m.brand === 'Perchance')).toBe(true);
    expect(s.perchance.installed).toBe(true);
    devCamDay(s, 300);
    expect(s.day.phase).toBe('yard');
    expect(camTime(s)).toBe(300);
    for (const c of s.perchance.cams) expect(c.markets.find((m) => m.kind === 'first')!.result).not.toBeNull();
  });
});
