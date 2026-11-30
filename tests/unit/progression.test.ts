// Earned progression (D-033, Riley: "You have to earn unlocks and subsystems
// like constants and games and everything"): installs in a chain, constants
// exposed as a universe grows, material to write the later universes, and
// what God remembers across a Reflection.
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { COMPUTER_UPGRADES, faderId } from '../../src/core/computer.ts';
import {
  advance,
  dispatch,
  exposeCheck,
  exposedConstants,
  isExposed,
  newGame,
  sharedUnlocked,
  upgradeCost,
  visibleParts,
  visibleUpgrades,
  writeCheck,
} from '../../src/core/engine.ts';
import { REFLECT_AT } from '../../src/core/meta.ts';
import { EXPOSE_SHARE, REMEMBERED, WRITE_MATERIAL, exposeAfter, exposeAt, exposeBaseCost } from '../../src/core/progression.ts';
import { universeById } from '../../src/core/registry.ts';
import { SAVE_SCHEMA, fromSaveFile, toSaveFile } from '../../src/core/save.ts';
import type { GameState } from '../../src/core/state.ts';
import { useFixtures } from '../fixtures/universes.ts';
import { startedGame } from '../helpers.ts';

useFixtures();
const HW = 'hello-world';
const P = 'pulse';

function ids(s: GameState): string[] {
  return visibleUpgrades(s).map((u) => u.id);
}

function rich(s: GameState): GameState {
  s.computer.compute = new Decimal(1e12);
  return s;
}

describe('installs: the computer grows a piece at a time', () => {
  it('a run starts with the CPU and nothing else', () => {
    const s = newGame(1);
    expect(ids(s)).toEqual(['cpu']);
    expect(dispatch(rich(s), { type: 'buyUpgrade', id: 'compiler' }).reason).toBe('not available yet');
  });

  it('hello.c brings the compiler and memory; a second universe brings /bin and god.conf', () => {
    const s = rich(startedGame());
    expect(ids(s)).toEqual(['cpu', 'compiler', 'memory']);
    s.universes[P]!.unlocked = true;
    expect(ids(s)).toEqual(['cpu', 'compiler', 'memory', 'bin', 'godconf']);
    expect(dispatch(s, { type: 'buyUpgrade', id: 'workbench' }).reason).toBe('not available yet');
  });

  it('each install opens the next: /bin the workbench, god.conf its faders and the profiler', () => {
    const s = rich(startedGame());
    s.universes[P]!.unlocked = true;
    expect(dispatch(s, { type: 'buyUpgrade', id: 'bin' }).ok).toBe(true);
    expect(ids(s)).toContain('workbench');
    expect(dispatch(s, { type: 'buyUpgrade', id: 'godconf' }).ok).toBe(true);
    // Hello and Pulse read TIME and ENTROPY between them; nothing written reads GRAVITY.
    expect(ids(s)).toEqual(expect.arrayContaining([faderId('TIME'), faderId('ENTROPY'), 'profiler']));
    expect(ids(s)).not.toContain(faderId('GRAVITY'));
    expect(ids(s)).not.toContain('shell');
  });

  it('/bin/sh waits for a third universe', () => {
    const s = rich(startedGame());
    s.universes[P]!.unlocked = true;
    s.computer.upgrades.bin = 1;
    expect(ids(s)).not.toContain('shell');
    s.universes['pulse-rt']!.unlocked = true;
    expect(ids(s)).toContain('shell');
  });

  it('an install is bought once, and leaves the board', () => {
    const s = rich(startedGame());
    s.universes[P]!.unlocked = true;
    expect(dispatch(s, { type: 'buyUpgrade', id: 'bin' }).ok).toBe(true);
    expect(dispatch(s, { type: 'buyUpgrade', id: 'bin' }).reason).toBe('max level');
    expect(s.log.filter((e) => e.kind === 'commit').at(-1)!.text).toMatch(/mkdir \/bin/);
  });

  it('the build waits for god.conf and each fader', () => {
    const s = rich(startedGame());
    s.universes[P]!.unlocked = true;
    expect(sharedUnlocked(s, 'TIME')).toBe(false);
    dispatch(s, { type: 'buyUpgrade', id: 'godconf' });
    expect(sharedUnlocked(s, 'TIME')).toBe(false);
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 0.5 } }).reason).toBe('unchanged');
    dispatch(s, { type: 'buyUpgrade', id: faderId('TIME') });
    expect(sharedUnlocked(s, 'TIME')).toBe(true);
    expect(dispatch(s, { type: 'setBuild', values: { TIME: 0.5 } }).ok).toBe(true);
  });

  it('parts wait for the workbench', () => {
    const s = rich(startedGame());
    expect(visibleParts(s)).toEqual([]);
    s.universes[P]!.unlocked = true;
    dispatch(s, { type: 'buyUpgrade', id: 'bin' });
    dispatch(s, { type: 'buyUpgrade', id: 'workbench' });
    expect(visibleParts(s).map((p) => p.id)).toEqual(['toolchain']);
  });
});

describe('constants surface as a universe grows', () => {
  const hello = universeById(HW)!;

  it('a universe is written with its first constant; the rest hide in its source', () => {
    const s = rich(startedGame());
    expect(exposedConstants(s, HW).map((c) => c.id)).toEqual([hello.constants[0]!.id]);
    const second = hello.constants[1]!;
    expect(isExposed(s, HW, second.id)).toBe(false);
    expect(dispatch(s, { type: 'buyConstant', universe: HW, constant: second.id }).reason).toBe('still hidden in its source');
  });

  it('the next shows at its share of the tier’s points and costs cycles to expose', () => {
    const s = startedGame();
    const second = hello.constants[1]!;
    const at = exposeAt(100, 1, hello.constants.length);
    expect(at).toBe(Math.ceil((100 * EXPOSE_SHARE) / (hello.constants.length - 1)));
    const check = exposeCheck(s, HW);
    expect(check.def?.id).toBe(second.id);
    expect(check.at).toBe(at);
    expect(dispatch(s, { type: 'expose', universe: HW }).reason).toMatch(/must run longer, or reach complexity/);
    s.universes[HW]!.peak = at;
    expect(dispatch(s, { type: 'expose', universe: HW }).reason).toBe('not enough cycles');
    const cost = exposeBaseCost(second);
    s.computer.compute = cost;
    expect(dispatch(s, { type: 'expose', universe: HW }).ok).toBe(true);
    expect(s.computer.compute.toNumber()).toBe(0);
    expect(isExposed(s, HW, second.id)).toBe(true);
    s.computer.compute = new Decimal(1e9);
    expect(dispatch(s, { type: 'buyConstant', universe: HW, constant: second.id }).ok).toBe(true);
  });

  it('running long enough surfaces the next one too, so growth that needs it never sticks', () => {
    const s = rich(startedGame());
    const after = exposeAfter(hello.tier, 1);
    expect(exposeCheck(s, HW).surfaced).toBe(false);
    advance(s, after - 1);
    expect(exposeCheck(s, HW).surfaced).toBe(false);
    advance(s, 2);
    expect(s.universes[HW]!.ran).toBeGreaterThanOrEqual(after);
    expect(exposeCheck(s, HW).surfaced).toBe(true);
    expect(dispatch(s, { type: 'expose', universe: HW }).ok).toBe(true);
    // A universe that isn't running doesn't count the time.
    s.universes[P]!.unlocked = true;
    advance(s, 60);
    expect(s.universes[P]!.ran).toBe(0);
  });

  it('exposed constants stay through a refactor', () => {
    const s = rich(startedGame());
    s.universes[HW]!.exposed = 2;
    s.universes[HW]!.peak = 1e6;
    (s.universes[HW]!.state as { lines: Decimal }).lines = new Decimal(2 ** 20);
    advance(s, 0.1);
    expect(dispatch(s, { type: 'refactor', universe: HW }).ok).toBe(true);
    expect(s.universes[HW]!.exposed).toBe(2);
  });

  it('a pipe can only tune an exposed constant', () => {
    const s = rich(startedGame());
    s.universes[P]!.unlocked = true;
    s.universes[HW]!.unlocked = true;
    s.computer.upgrades.shell = 1;
    const hidden = hello.constants[1]!.id;
    expect(dispatch(s, { type: 'pipe', from: P, to: HW, port: hidden }).reason).toMatch(/still hidden/);
    expect(dispatch(s, { type: 'pipe', from: P, to: HW }).ok).toBe(true);
  });
});

describe('later universes are built from older ones', () => {
  it('needs material from an older universe’s bin, and uses it up', () => {
    const [id, need] = Object.entries(WRITE_MATERIAL)[0]!;
    const sim = universeById(id)!;
    const s = rich(startedGame());
    s.universes[HW]!.peak = sim.unlock.complexity + 1;
    s.universes[need.from]!.unlocked = true;
    const check = writeCheck(s, id);
    expect(check.ok).toBe(false);
    expect(check.missing).toMatch(/bin/);
    s.materials[need.from] = new Decimal(need.amount + 5);
    expect(writeCheck(s, id).ok).toBe(true);
    expect(dispatch(s, { type: 'write', universe: id }).ok).toBe(true);
    expect(s.materials[need.from]!.toNumber()).toBe(5);
  });

  it('each one names a universe that is written before it', () => {
    for (const [id, need] of Object.entries(WRITE_MATERIAL)) {
      const sim = universeById(id)!;
      const from = universeById(need.from)!;
      expect(from.unlock.complexity).toBeLessThan(sim.unlock.complexity);
    }
  });
});

describe('Reflection: God remembers what he built', () => {
  function reflected(): GameState {
    const s = rich(startedGame());
    s.universes[P]!.unlocked = true;
    dispatch(s, { type: 'buyUpgrade', id: 'bin' });
    s.universes[HW]!.exposed = 2;
    s.universes[HW]!.peak = REFLECT_AT;
    expect(dispatch(s, { type: 'reflect' }).ok).toBe(true);
    return s;
  }

  it('installs and exposed constants come back at a discount', () => {
    const s = reflected();
    expect(s.computer.upgrades.bin).toBe(0);
    expect(s.universes[HW]!.exposed).toBe(1);
    const bin = COMPUTER_UPGRADES.find((u) => u.id === 'bin')!;
    expect(upgradeCost(s, bin).toNumber()).toBe(Math.ceil(bin.cost(0).toNumber() * REMEMBERED));
    const godconf = COMPUTER_UPGRADES.find((u) => u.id === 'godconf')!;
    expect(upgradeCost(s, godconf).toNumber()).toBe(godconf.cost(0).toNumber());
    s.computer.compute = new Decimal(5);
    dispatch(s, { type: 'write', universe: HW });
    s.universes[HW]!.peak = 100;
    const second = universeById(HW)!.constants[1]!;
    expect(exposeCheck(s, HW).cost.toNumber()).toBe(exposeBaseCost(second).mul(REMEMBERED).ceil().toNumber());
  });

  it('saves keep what is exposed and what God remembers', () => {
    const s = reflected();
    s.computer.compute = new Decimal(5);
    dispatch(s, { type: 'write', universe: HW });
    s.universes[HW]!.exposed = 2;
    const { state } = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(s, 0))));
    expect(state.universes[HW]!.exposed).toBe(2);
    expect(state.meta.known).toEqual(s.meta.known);
    expect(state.meta.known).toContain('install:bin');
  });

  it('a schema 3 save keeps what used to come free', () => {
    const s = startedGame();
    s.universes[P]!.unlocked = true;
    const file = JSON.parse(JSON.stringify(toSaveFile(s, 0)));
    file.schema = 3;
    delete file.game.universes[HW].exposed;
    file.game.computer.upgrades = { cpu: 3, compiler: 1, profiler: 0, shell: 0 };
    delete file.game.meta.known;
    expect(SAVE_SCHEMA).toBe(5);
    const { state } = fromSaveFile(file);
    expect(state.computer.upgrades.bin).toBe(1);
    expect(state.computer.upgrades.godconf).toBe(1);
    expect(sharedUnlocked(state, 'TIME')).toBe(true);
    expect(sharedUnlocked(state, 'GRAVITY')).toBe(false);
    expect(state.universes[HW]!.exposed).toBe(universeById(HW)!.constants.length);
    expect(state.meta.known).toEqual([]);
  });
});

describe('the earning sample (gallery)', () => {
  it('hands nothing over: installs to buy, a constant surfacing, and a bin to fill for the next universe', async () => {
    const { sampleById } = await import('../../src/core/samples.ts');
    const { computerBoard, gameCards, tiles } = await import('../../src/ui/computer/board.ts');
    const s = sampleById('earning')!.build().state;
    expect(s.computer.upgrades.bin ?? 0).toBe(0);
    expect(s.computer.upgrades.godconf ?? 0).toBe(0);
    const board = computerBoard(s, () => '#fff');
    const all = board.groups.flatMap((g) => g.cards);
    const installs = all.filter((c) => c.upgrade === 'bin' || c.upgrade === 'godconf');
    expect(installs.map((c) => c.upgrade).sort()).toEqual(['bin', 'godconf']);
    expect(installs.every((c) => c.action?.enabled)).toBe(true);
    // Each install sits in the group for what it does.
    expect(board.groups.find((g) => g.id === 'patch')!.cards.some((c) => c.upgrade === 'bin')).toBe(true);
    expect(board.groups.find((g) => g.id === 'build')!.cards.some((c) => c.upgrade === 'godconf')).toBe(true);
    const second = Object.keys(s.universes).find((id) => id !== 'hello-world' && s.universes[id]!.unlocked)!;
    const expose = gameCards(s, second, '#fff').find((c) => c.kind === 'expose');
    expect(expose?.title).toMatch(/hides/);
    // The next universe is a locked slot in the grid that names the bin it needs.
    const next = tiles(s, s.shared).find((t) => t.kind === 'locked' && t.near && t.needs.length > 1);
    expect(next?.kind).toBe('locked');
    if (next?.kind !== 'locked') return;
    const material = next.needs.find((n) => /from/.test(n.text))!;
    expect(material.text).toMatch(/400 .* from /);
    expect(material.met).toBe(false);
    expect(material.tip).toMatch(/mkdir \/bin/);
    s.computer.upgrades.bin = 1;
    const after = tiles(s, s.shared).find((t) => t.id === next.id);
    expect(after?.kind === 'locked' && after.needs.find((n) => /from/.test(n.text))!.tip).toMatch(/patch bay/);
  });
});
