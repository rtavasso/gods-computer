// The template universe passes the whole contract before anyone copies it,
// and its bot actually plays it.
import { describe, expect, it } from 'vitest';
import { runBot } from '../../src/core/solo.ts';
import { template, timingBot } from '../../src/universes/_template/sim.ts';
import { contractSuite, type AnySim } from './contract.ts';

describe('template', () => {
  contractSuite(template as AnySim);

  it('its timing bot hits nearly every beat, and faster time means more beats', () => {
    const slow = runBot(template, { seed: 1, version: 1 }, timingBot, 30).solo;
    const fast = runBot(template, { seed: 1, version: 1, shared: { TIME: 1 } }, timingBot, 30).solo;
    expect(slow.state.hits).toBeGreaterThan(25);
    expect(slow.state.misses).toBeLessThan(3);
    expect(fast.state.hits).toBeGreaterThan(slow.state.hits * 1.8);
  });
});
