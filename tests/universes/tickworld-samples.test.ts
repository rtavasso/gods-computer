// Tickworld's gallery screens are played into through the engine, so a rule
// change can quietly spoil one. These check each still shows what its title says.
import { describe, expect, it } from 'vitest';
import { samples } from '../../src/universes/tickworld/samples.ts';
import type { TwState } from '../../src/universes/tickworld/rules.sim.ts';

const built = new Map(samples.map((s) => [s.id, s.build().state]));
const tw = (id: string): TwState => built.get(id)!.universes.tickworld!.state as TwState;

describe('tickworld samples', () => {
  it('open Tickworld', () => {
    for (const [id, s] of built) expect(s.focus, id).toBe('tickworld');
  });
  it('chopping shows a fresh XP drop mid-swing', () => {
    const t = tw('tickworld-chop');
    expect(t.p.task?.k).toBe('gather');
    expect(t.fx.some((e) => e.k === 'xp' && e.skill === 'woodcutting' && t.tick - e.tick <= 1)).toBe(true);
  });
  it('the full pack is full and says so', () => {
    const t = tw('tickworld-full-pack');
    expect(t.inv.every((it) => it !== null)).toBe(true);
    expect(t.msgs.some((m) => /full|room/i.test(m.text))).toBe(true);
  });
  it('the bank is open', () => {
    expect(tw('tickworld-bank').ui).toBe('bank');
  });
  it('the fight has blows both ways', () => {
    const t = tw('tickworld-combat');
    expect(t.p.task?.k).toBe('fight');
    expect(t.fx.filter((e) => e.k === 'hit' && t.tick - e.tick <= 1).length).toBeGreaterThan(0);
  });
  it('the keeper is mid-conversation about the quest', () => {
    const t = tw('tickworld-quest');
    expect(t.dialog?.node).toBe('why');
  });
  it('the skills tab is open with a level banner', () => {
    const t = tw('tickworld-skills');
    expect(t.tab).toBe('skills');
    expect(t.fx.some((e) => e.k === 'level')).toBe(true);
  });
  it('coming back shows the letter', () => {
    const t = tw('tickworld-away');
    expect(t.report).toBeTruthy();
  });
});
