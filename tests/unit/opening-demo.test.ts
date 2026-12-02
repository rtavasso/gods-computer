import { describe, expect, it } from 'vitest';
import { createDemo, type DemoHost } from '../../src/opening/demo.ts';
import * as N from '../../src/opening/numbers.ts';
import type { Stage } from '../../src/opening/save.ts';
import { buy, createSim, press, release, step, universe, upgrade, type MachineKind } from '../../src/opening/sim.ts';

// The watched opening (?watch=1) played against the real field rules with a
// stand-in for the app: it should get from the empty field to the garden and
// back out by itself, in a few minutes of real time.
function playWatched(): { seconds: number; host: ReturnType<typeof makeHost> } {
  const host = makeHost();
  const demo = createDemo(host.api);
  const dt = 1 / 30;
  let acc = 0;
  let seconds = 0;
  while (!demo.done && seconds < 900) {
    const speed = demo.tick(dt);
    seconds += dt;
    host.tick(dt);
    if (host.mode === 'field' || host.stage === 'free') {
      acc += dt * speed;
      while (acc >= N.DT) {
        step(host.sim);
        acc -= N.DT;
      }
    }
  }
  return { seconds, host };
}

function makeHost() {
  const sim = createSim(20261202);
  const h = {
    sim,
    mode: 'field' as 'noise' | 'field' | 'inside',
    stage: 'field' as Stage,
    plants: 0,
    placing: null as MachineKind | null,
    placed: [] as MachineKind[],
    upgrades: 0,
    away: 0,
    tick(dt: number): void {
      if (h.stage === 'away') {
        h.away += dt;
        if (h.away > 2) h.stage = 'garden';
      }
    },
    api: null as unknown as DemoHost,
  };
  h.api = {
    sim,
    mode: () => h.mode,
    stage: () => h.stage,
    plants: () => h.plants,
    cursor(x, y, down) {
      if (h.mode !== 'field') return;
      if (down && !sim.hand.down) press(sim, x, y);
      if (down) {
        sim.hand.x = x;
        sim.hand.y = y;
      }
      if (!down && sim.hand.down) release(sim);
    },
    hideCursor() {},
    recipe(kind) {
      h.placing = kind;
    },
    place(kind, wx, wy) {
      if (h.placing !== kind) return null;
      const m = buy(sim, kind, wx, wy);
      if (m) {
        h.placing = null;
        h.placed.push(kind);
      }
      return m;
    },
    menu() {},
    upgrade(id) {
      const ok = upgrade(sim, id);
      if (ok) h.upgrades++;
      return ok;
    },
    enter() {
      h.mode = 'inside';
      h.stage = 'universe';
    },
    plant() {
      h.plants++;
      if (h.plants >= N.SEEDS_TO_HANDOFF) h.stage = 'away';
    },
    back() {
      h.mode = 'field';
      h.stage = 'free';
    },
  };
  return h;
}

describe('the watched opening', () => {
  it('plays from the empty field to the garden and back out by itself, in a few minutes', () => {
    const { seconds, host } = playWatched();
    expect(host.placed).toEqual(['gen', 'cond', 'gen', 'cond', 'gen', 'universe']);
    expect(universe(host.sim)).not.toBeNull();
    expect(host.plants).toBe(3);
    expect(host.stage).toBe('free');
    expect(host.upgrades).toBeGreaterThanOrEqual(1);
    expect(seconds).toBeLessThan(240);
  });
});
