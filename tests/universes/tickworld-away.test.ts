// Tickworld on its own page (D-030): time away is played on return with the
// AFK model, and the welcome-back letter shows once you're looking again.
import { describe, expect, it } from 'vitest';
import { Solo } from '../../src/core/solo.ts';
import type { TwState } from '../../src/universes/tickworld/rules.sim.ts';
import { tickworld } from '../../src/universes/tickworld/sim.ts';
import { OBJECTS } from '../../src/universes/tickworld/world.sim.ts';

const WOODCUTTING = 4;

describe('tickworld time away on its own page', () => {
  it('keeps chopping while the page is closed, then writes the letter', () => {
    expect(tickworld.awayProgress).toBe(true);
    const solo = new Solo(tickworld, { seed: 9 });
    const s = solo.state as TwState;
    s.p.x = 22;
    s.p.y = 37;
    solo.act({ t: 'obj', o: OBJECTS.findIndex((o) => o.id === 'pine-15') });
    for (let i = 0; i < 300; i++) solo.step(0.1);
    expect(s.afk).not.toBeNull();
    const xp0 = s.xp[WOODCUTTING]!;
    const away = solo.catchUp(2 * 3600);
    expect(away.simulated).toBe(7200);
    // Back and looking: the letter comes with the next step.
    solo.step(0.1);
    expect(s.report).toMatch(/Banked [\d,]+ pine logs/);
    expect(s.xp[WOODCUTTING]! - xp0).toBeGreaterThan(5000);
    expect(s.away).toBeNull();
  });

  it('plays at most eight hours', () => {
    const solo = new Solo(tickworld, { seed: 2 });
    const r = solo.catchUp(3 * 24 * 3600);
    expect(r.capped).toBe(true);
    expect(r.simulated).toBe(8 * 3600);
  });
});
