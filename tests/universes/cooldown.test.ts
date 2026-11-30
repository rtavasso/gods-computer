// Cooldown's own rules (the contract file checks what every universe shares).
import { describe, expect, it } from 'vitest';
import { replay, runBot, Solo } from '../../src/core/solo.ts';
import { HZ, MINIONS, type HeroId } from '../../src/universes/cooldown/data.sim.ts';
import { createMatch, dealDamage, heroOf, isMinion, matchHash, seconds, stepMatch, type Match } from '../../src/universes/cooldown/match.sim.ts';
import { playOut } from '../../src/universes/cooldown/bot.sim.ts';
import { cooldown, idleGoldPerSec, MODEL_GPM, purse, type CooldownState } from '../../src/universes/cooldown/sim.ts';

/** Tests that play whole bot matches: each match is checked for speed on its own, so the test as a whole gets room on a busy CI runner. */
const HEAVY = 30_000;

const senior = cooldown.bots!.find((b) => b.id === 'senior')!;

function quiet(heroes: [HeroId, HeroId] = ['aster', 'rook']): Match {
  return createMatch(11, { heroes, tiers: [1, 1], control: ['player', 'player'] });
}

describe('Cooldown match', () => {
  it('the same seed and inputs reproduce the same match at minute 10', () => {
    // The Senior bot playing for the player often wins before minute 10, so take the
    // first seed whose opening match is still going at 10:15.
    let found = 0;
    for (let seed = 1; seed <= 20 && !found; seed++) {
      const run = runBot(cooldown, { seed }, senior, 615);
      const a = run.solo.state.match;
      if (!a || seconds(a) < 600) continue;
      found = seed;
      const again = replay(cooldown, { seed }, run.inputs, 615);
      expect(matchHash(again.state.match!)).toBe(matchHash(a));
    }
    expect(found).toBeGreaterThan(0);
  }, HEAVY);

  it('a match saved mid-lane loads back to the same tick and plays on the same', () => {
    const run = runBot(cooldown, { seed: 9 }, senior, 240);
    const loaded = Solo.load(cooldown, JSON.parse(JSON.stringify(run.solo.save())));
    expect(loaded.state.match!.tick).toBe(run.solo.state.match!.tick);
    expect(matchHash(loaded.state.match!)).toBe(matchHash(run.solo.state.match!));
    run.solo.advance(30);
    loaded.advance(30);
    expect(matchHash(loaded.state.match!)).toBe(matchHash(run.solo.state.match!));
  });

  it('a tower shoots minions first, and switches to a hero who attacks an allied hero in its range', () => {
    const m = quiet();
    while (seconds(m) < 16) stepMatch(m, null);
    const tower = m.units.find((u) => u.team === 0 && u.structure === 'outer')!;
    const ally = heroOf(m, 0);
    const foe = heroOf(m, 1);
    const minion = m.units.find((u) => u.team === 1 && isMinion(u))!;
    minion.x = tower.x + 300;
    minion.y = 0;
    ally.x = tower.x + 200;
    ally.y = 120;
    foe.x = tower.x + 420;
    foe.y = 120;
    for (let i = 0; i < 5; i++) stepMatch(m, null);
    expect(tower.target).toBe(minion.id);
    // The enemy hero swings at the allied hero under the tower.
    const start = m.tick;
    for (let i = 0; i < HZ * 3 && foe.h!.hitHeroAt <= start; i++) {
      if (foe.h!.cmd.kind !== 'attack') foe.h!.cmd = { kind: 'attack', target: ally.id };
      stepMatch(m, null);
    }
    expect(foe.h!.hitHeroAt).toBeGreaterThan(start);
    expect(tower.target).toBe(foe.id);
    stepMatch(m, null);
    expect(tower.target).toBe(foe.id);
  });

  it('gold goes only to the killing blow', () => {
    const m = quiet();
    while (seconds(m) < 16) stepMatch(m, null);
    const me = heroOf(m, 0);
    const theirs = m.units.filter((u) => u.team === 1 && u.alive && u.kind === 'melee');
    const mine = m.units.find((u) => u.team === 0 && u.alive && isMinion(u))!;
    const gold = me.h!.gold;
    me.x = theirs[0]!.x - 200;
    dealDamage(m, mine, theirs[0]!, 1e6, 'true', { source: 'minion' });
    expect(theirs[0]!.alive).toBe(false);
    expect(me.h!.gold).toBe(gold);
    dealDamage(m, me, theirs[1]!, 1e6, 'true', { source: 'auto' });
    expect(theirs[1]!.alive).toBe(false);
    expect(me.h!.gold).toBeCloseTo(gold + MINIONS.melee.gold, 6);
    expect(me.h!.cs).toBe(1);
  });

  it('bot matches end on time with nobody stuck, and run in well under 2 s', () => {
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      const m = playOut(700 + i, i % 2 ? ['aster', 'rook'] : ['rook', 'aster'], [3, 3]);
      const ms = performance.now() - t0;
      expect(m.winner).not.toBe(-1);
      expect(seconds(m)).toBeLessThan(25 * 60);
      expect(m.stats.maxStuck).toBeLessThanOrEqual(3);
      expect(ms).toBeLessThan(2000);
    }
  }, HEAVY);

  it('a higher tier bot beats the one below it', () => {
    let wins = 0;
    for (let i = 0; i < 6; i++) {
      const m = playOut(800 + i, i % 2 ? ['aster', 'rook'] : ['rook', 'aster'], [3, 2]);
      if (m.winner === 0) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  }, HEAVY);
});

describe('Cooldown ladder and economy', () => {
  it('a win opens the next tier, and complexity counts the best tier plus each hero that beat it', () => {
    const run = runBot(cooldown, { seed: 3 }, senior, 1500, 1, (s) => s.state.screen === 'end');
    const s = run.solo.state;
    expect(s.screen).toBe('end');
    expect(s.last!.won).toBe(true);
    expect(s.last!.promoted).toBe(true);
    expect(s.unlocked).toBe(2);
    expect(run.solo.complexity()).toBe(2);
    expect(run.solo.output.toNumber()).toBeCloseTo(s.last!.gold * purse(1), -1);
    expect(run.solo.log.some((l) => l.text.includes('Promoted'))).toBe(true);
    // Tier 2 is locked until then; tier 3 still is.
    const ctx = run.solo.context();
    cooldown.act(s, { type: 'continue' }, ctx);
    expect(cooldown.act(s, { type: 'start', hero: 'rook', tier: 3 }, ctx).ok).toBe(false);
    expect(cooldown.act(s, { type: 'start', hero: 'rook', tier: 2 }, ctx).ok).toBe(true);
  }, HEAVY);

  it('unattended, your bots earn a share of your best tier', () => {
    const solo = new Solo(cooldown, { seed: 1, focused: false });
    const s = solo.state as CooldownState;
    expect(idleGoldPerSec(s, solo.context())).toBe(0);
    s.record.aster.best = 2;
    const rate = idleGoldPerSec(s, solo.context());
    expect(rate).toBeCloseTo((MODEL_GPM[1] / 60) * purse(2) * 0.25, 6);
    solo.advance(60);
    expect(solo.output.toNumber()).toBeCloseTo(rate * 60, 3);
    // TIME runs the bots' matches faster; past its edge they start to fall apart.
    solo.setShared({ TIME: 1 });
    expect(idleGoldPerSec(s, solo.context())).toBeCloseTo(rate * 2, 6);
    solo.setShared({ TIME: 2 });
    expect(idleGoldPerSec(s, solo.context())).toBeLessThan(rate * 4);
  });

  it('the idle model matches headless bot matches at each tier', () => {
    for (const tier of [1, 2, 3]) {
      let gold = 0;
      let minutes = 0;
      for (let i = 0; i < 2; i++) {
        const m = playOut(9000 + i, i % 2 ? ['aster', 'rook'] : ['rook', 'aster'], [tier, tier]);
        gold += heroOf(m, 0).h!.earned;
        minutes += seconds(m) / 60;
      }
      const gpm = gold / minutes;
      expect(gpm / MODEL_GPM[tier - 1]!).toBeGreaterThan(0.75);
      expect(gpm / MODEL_GPM[tier - 1]!).toBeLessThan(1.25);
    }
  }, HEAVY);

  it('past TIME’s edge your inputs land late; past ENTROPY’s some hits drop', () => {
    const solo = new Solo(cooldown, { seed: 2, shared: { TIME: 2 } });
    const ctx = solo.context();
    cooldown.act(solo.state, { type: 'start', hero: 'aster', tier: 1 }, ctx);
    solo.advance(1);
    cooldown.act(solo.state, { type: 'cmd', cmd: { type: 'move', x: 1500, y: 0 } }, solo.context());
    expect(heroOf(solo.state.match!, 0).h!.cmd.kind).toBe('idle');
    expect(solo.state.pending.length).toBe(1);
    solo.advance(0.5);
    expect(heroOf(solo.state.match!, 0).h!.cmd.kind).toBe('move');

    const m = quiet();
    m.rules = { ...m.rules, drop: 1 };
    while (seconds(m) < 16) stepMatch(m, null);
    const a = m.units.find((u) => u.team === 0 && isMinion(u))!;
    const b = m.units.find((u) => u.team === 1 && isMinion(u))!;
    expect(dealDamage(m, a, b, 50, 'phys', { source: 'minion' })).toBe(0);
  });

  it('changing a constant writes patch notes', () => {
    const solo = new Solo(cooldown, { seed: 4 });
    solo.setLevel('COOLDOWN', 3);
    expect(solo.log.at(-1)!.text).toMatch(/cooldowns now 70%/);
  });
});
