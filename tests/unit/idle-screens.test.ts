// The idle layer's screens, read through their view functions: the patch bay,
// the parts on the computer’s board, the complexity sheet and the mirror (D-032).
import { describe, expect, it } from 'vitest';
import { REFLECT_AT } from '../../src/core/meta.ts';
import { dispatch, godComplexity, pipeFrom, routeOf } from '../../src/core/engine.ts';
import { sampleById } from '../../src/core/samples.ts';
import { UNIVERSES } from '../../src/core/registry.ts';
import { complexitySheet, mirror, partRows, patchBay, pipeTargets, portOptions } from '../../src/ui/computer/idle-view.ts';
import { computerBoard } from '../../src/ui/computer/board.ts';
import { allShots, DIALOGS } from '../../src/gallery/shots.ts';
import { parseDialog } from '../../src/ui/tabs.ts';

const color = () => '#000';
const SECOND = UNIVERSES[1]!.id;
const THIRD = UNIVERSES[2]!.id;

function idle() {
  return sampleById('idle-layer')!.build().state;
}

describe('the idle-layer sample', () => {
  it('has a pipe that tunes a constant, a cable in the bin and one to the compiler', () => {
    const s = idle();
    expect(routeOf(s, 'hello-world')).toBe('pipe');
    expect(routeOf(s, THIRD)).toBe('bin');
    expect(routeOf(s, SECOND)).toBe('compiler');
    expect(pipeFrom(s, 'hello-world')!.grant).toBeGreaterThanOrEqual(1);
  });
});

describe('the patch bay', () => {
  it('shows a cable per written universe with its jack and flow', () => {
    const bay = patchBay(idle());
    expect(bay.open).toBe(true);
    expect(bay.pipes).toEqual({ used: 1, limit: 1, enabled: true });
    const byId = Object.fromEntries(bay.cables.map((c) => [c.id, c]));
    expect(Object.keys(byId)).toEqual(['hello-world', SECOND, THIRD]);
    expect(byId['hello-world']!.jack).toBe(UNIVERSES[1]!.file);
    expect(byId['hello-world']!.pipe!.grant).toBeGreaterThanOrEqual(1);
    expect(byId[SECOND]!.jack).toBe('CC');
    expect(byId[SECOND]!.flow).toMatch(/cycles\/s$/);
    expect(byId[THIRD]!.jack).toBe('BIN');
    expect(byId[THIRD]!.flow).toMatch(/to the bin$/);
    for (const c of bay.cables) expect(`${c.flow} ${c.stock}`).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('is closed until mkdir /bin is installed, and says so', () => {
    const bay = patchBay(sampleById('first-launch')!.build().state);
    expect(bay.open).toBe(false);
    expect(bay.note).toMatch(/mkdir \/bin/);
  });

  it('lists targets with the reason a pipe is refused', () => {
    const s = idle();
    const targets = pipeTargets(s, SECOND);
    // The Bus carries one pipe, already in use.
    expect(targets.every((t) => t.problem !== null)).toBe(true);
    expect(pipeTargets(s, 'hello-world').find((t) => t.id === SECOND)!.problem).toBeNull();
  });

  it('offers every port of the target with its value now and tuned', () => {
    const s = idle();
    const ports = portOptions(s, 'hello-world', SECOND);
    expect(ports.length).toBe(UNIVERSES[1]!.constants.length);
    expect(ports.filter((p) => p.current)).toHaveLength(1);
    const current = ports.find((p) => p.current)!;
    expect(current.levels).toBeGreaterThanOrEqual(1);
    // The profiler is installed, so each port says what the tuning does to idle output.
    for (const p of ports) {
      expect(p.idle).not.toBeNull();
      expect(`${p.now} ${p.tuned} ${p.idle}`).not.toMatch(/NaN|undefined/);
    }
  });

  it('retunes the pipe to another port', () => {
    const s = idle();
    const other = portOptions(s, 'hello-world', SECOND).find((p) => !p.current)!;
    dispatch(s, { type: 'pipe', from: 'hello-world', to: SECOND, port: other.id });
    expect(pipeFrom(s, 'hello-world')!.port).toBe(other.id);
    expect(portOptions(s, 'hello-world', SECOND).find((p) => p.current)!.id).toBe(other.id);
  });
});

describe('parts', () => {
  it('one row per written universe, with costs and why it can’t be built', () => {
    const rows = partRows(idle());
    expect(rows.map((r) => r.universe)).toEqual(['hello-world', SECOND, THIRD]);
    for (const r of rows) {
      expect(r.cap).toBeGreaterThanOrEqual(1);
      expect(r.level).toBeLessThanOrEqual(r.max);
      expect(r.can || r.why !== null || r.level >= r.max).toBe(true);
      expect(`${r.cycles} ${r.material} ${r.have}`).not.toMatch(/NaN|Infinity|undefined/);
    }
  });

  it('are pinned to the computer’s parts group and counted when ready', () => {
    const s = idle();
    const board = computerBoard(s, color);
    const parts = board.groups.find((g) => g.id === 'parts')!.cards.filter((c) => c.kind === 'part');
    expect(parts.length).toBe(3);
    const ready = parts.filter((c) => c.badge === 'READY').length;
    expect(board.ready).toBeGreaterThanOrEqual(ready);
  });
});

describe('the complexity sheet', () => {
  it('adds up each universe to God’s complexity', () => {
    const s = sampleById('reflection-ready')!.build().state;
    const sheet = complexitySheet(s);
    expect(sheet.god).toBe(godComplexity(s));
    expect(sheet.rows.reduce((n, r) => n + r.adds, 0) + sheet.wiring.parts + sheet.wiring.pipes).toBeCloseTo(sheet.god, 6);
    expect(sheet.wiring.parts).toBeGreaterThan(0);
    expect(sheet.canReflect).toBe(true);
    expect(sheet.reflectAt).toBe(REFLECT_AT);
    expect(sheet.most).toBeGreaterThan(sheet.reflectAt);
  });
});

describe('the mirror', () => {
  it('previews the insight a Reflection pays and what resets', () => {
    const m = mirror(sampleById('reflection-ready')!.build().state);
    expect(m.can).toBe(true);
    expect(m.gain).toBeGreaterThanOrEqual(3);
    expect(m.nextAt).toBeGreaterThan(m.god);
    expect(m.resets.join(' ')).toMatch(/parts, materials, cables and pipes/);
  });

  it('lists God’s own constants with costs in insight', () => {
    const m = mirror(sampleById('after-reflection')!.build().state);
    expect(m.insight).toBe(4);
    expect(m.meta.length).toBeGreaterThan(0);
    expect(m.meta.some((r) => r.can)).toBe(true);
  });
});

describe('gallery frames for the dialogs', () => {
  it('reads ?dialog=', () => {
    expect(parseDialog('patch')).toBe('patch');
    expect(parseDialog('sheet')).toBe('sheet');
    expect(parseDialog('mirror')).toBe('mirror');
    expect(parseDialog('ledger')).toBe('ledger');
    expect(parseDialog('game')).toBe('game');
    expect(parseDialog('nope')).toBeNull();
    expect(parseDialog(null)).toBeNull();
  });

  it('shoots every dialog at every width', () => {
    for (const [sample, dialogs] of Object.entries(DIALOGS)) {
      expect(sampleById(sample)).toBeDefined();
      const shots = allShots({ only: sample }).filter((s) => s.dialog);
      expect(shots).toHaveLength(dialogs.length * 3);
      for (const s of shots) expect(s.url).toContain(`dialog=${s.dialog}`);
    }
  });
});
