// Number Line's own rules (the contract file checks what every universe shares).
import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { contextFor, dispatch, newGame } from '../../src/core/engine.ts';
import type { UniverseContext } from '../../src/core/universe.ts';
import {
  PERFECT_SHARE,
  autoAccuracy,
  beatLength,
  comboMult,
  hasNote,
  noteTime,
  notesPerSec,
  numberLine,
  windowSeconds,
  type NoteState,
} from '../../src/universes/number-line/sim.ts';

function setup(opts: { version?: number; focused?: boolean; shared?: Record<string, number>; levels?: Record<string, number> } = {}) {
  const game = newGame(3);
  const slot = game.universes['number-line']!;
  slot.unlocked = true;
  slot.version = opts.version ?? 1;
  for (const [id, level] of Object.entries(opts.levels ?? {})) slot.constants[id] = { level, setting: level };
  if (opts.shared) Object.assign(game.shared, opts.shared);
  game.focus = opts.focused === false ? null : 'number-line';
  const logs: string[] = [];
  const ctx: UniverseContext = { ...contextFor(game, slot), log: (t) => logs.push(t) };
  const state = numberLine.create(42, slot.version);
  return { game, slot, ctx, state, logs };
}

/** The next note on a lane at or after the cursor: its slot and universe time. */
function nextNote(state: NoteState, lane: number, ctx: UniverseContext): { slot: number; at: number } {
  let slot = state.lanes[lane]!.cursor;
  while (!hasNote(state, lane, slot)) slot++;
  return { slot, at: noteTime(lane, slot, state.version, ctx) };
}

/** Advance the clock to just before a time, the way ticks do. */
function runTo(state: NoteState, t: number, ctx: UniverseContext): void {
  const speed = 2 ** (ctx.shared.TIME ?? 0);
  while (state.clock + 0.1 * speed < t) numberLine.simulate(state, 0.1, ctx);
}

/** Hit whichever lane's note comes next, as a player covering every lane would. */
function hitNext(state: NoteState, ctx: UniverseContext, offset = 0) {
  const next = state.lanes.map((_, lane) => ({ lane, ...nextNote(state, lane, ctx) })).sort((a, b) => a.at - b.at)[0]!;
  runTo(state, next.at, ctx);
  return numberLine.act(state, { type: 'hit', lane: next.lane, t: next.at + offset }, ctx);
}

function hitOn(state: NoteState, lane: number, ctx: UniverseContext, offset = 0) {
  const { at } = nextNote(state, lane, ctx);
  runTo(state, at, ctx);
  return numberLine.act(state, { type: 'hit', lane, t: at + offset }, ctx);
}

describe('Number Line', () => {
  it('a press right on a note is perfect, builds the combo and pays more for it', () => {
    const { ctx, state } = setup();
    const r1 = hitOn(state, 0, ctx);
    expect(r1.ok).toBe(true);
    expect(state.last?.kind).toBe('perfect');
    expect(state.combo).toBe(1);
    expect(r1.output!.toNumber()).toBeCloseTo(comboMult(1) * 1.5, 9);
    const r2 = hitOn(state, 0, ctx);
    expect(state.combo).toBe(2);
    expect(r2.output!.toNumber()).toBeCloseTo(comboMult(2) * 1.5, 9);
    expect(state.bestCombo).toBe(2);
    expect(state.beats.toNumber()).toBeCloseTo(r1.output!.toNumber() + r2.output!.toNumber(), 9);
  });

  it('a press inside the window but off the beat is good, not perfect', () => {
    const { ctx, state } = setup();
    const win = windowSeconds(state, ctx);
    const r = hitOn(state, 0, ctx, win * (PERFECT_SHARE + 0.3));
    expect(r.ok).toBe(true);
    expect(state.last?.kind).toBe('good');
    expect(r.output!.toNumber()).toBeCloseTo(comboMult(1), 9);
  });

  it('a press outside the window is a miss and ends the combo', () => {
    const { ctx, state } = setup();
    hitOn(state, 0, ctx);
    hitOn(state, 0, ctx);
    expect(state.combo).toBe(2);
    const r = hitOn(state, 0, ctx, -windowSeconds(state, ctx) * 1.5);
    expect(r.reason).toBe('miss');
    expect(state.combo).toBe(0);
    expect(state.bestCombo).toBe(2);
    expect(state.misses).toBe(1);
  });

  it('in v3 a miss halves the combo instead of ending it', () => {
    const { ctx, state } = setup({ version: 3 });
    for (let i = 0; i < 4; i++) hitNext(state, ctx);
    expect(state.combo).toBe(4);
    hitNext(state, ctx, -windowSeconds(state, ctx) * 1.5);
    expect(state.combo).toBe(2);
  });

  it('letting a note pass while playing counts as a miss', () => {
    const { ctx, state } = setup();
    hitOn(state, 0, ctx);
    const { at } = nextNote(state, 0, ctx);
    runTo(state, at + windowSeconds(state, ctx) + 0.3, ctx);
    numberLine.simulate(state, 0.1, ctx);
    expect(state.misses).toBeGreaterThanOrEqual(1);
    expect(state.combo).toBe(0);
  });

  it('versions add lanes: one, then three against two, then three', () => {
    for (const [v, n] of [[1, 1], [2, 2], [3, 3]] as const) expect(numberLine.create(1, v).lanes.length).toBe(n);
    const { ctx, state } = setup({ version: 2 });
    expect(hitOn(state, 1, ctx).ok).toBe(true);
    expect(state.last?.lane).toBe(1);
    expect(numberLine.act(state, { type: 'hit', lane: 2, t: state.clock }, ctx).ok).toBe(false);
  });

  it('nobody plays in the background: output comes only from the drum machine', () => {
    const { ctx, state } = setup({ focused: false });
    expect(numberLine.simulate(state, 60, ctx).output.toNumber()).toBe(0);
    state.beats = new Decimal(1e6);
    for (let i = 0; i < 3; i++) expect(numberLine.act(state, { type: 'buy', upgrade: 'metronome' }, ctx).ok).toBe(true);
    const out = numberLine.simulate(state, 60, ctx).output.toNumber();
    expect(out).toBeCloseTo(notesPerSec(state, ctx) * 60 * autoAccuracy(state), 6);
    expect(autoAccuracy(state)).toBeCloseTo(1 - 0.8 ** 3, 12);
  });

  it('TIME is a rule here: at TIME 1 the line runs twice as fast', () => {
    const slow = setup({ focused: false });
    const fast = setup({ focused: false, shared: { TIME: 1 } });
    numberLine.simulate(slow.state, 10, slow.ctx);
    numberLine.simulate(fast.state, 10, fast.ctx);
    expect(fast.state.clock).toBeCloseTo(2 * slow.state.clock, 9);
    expect(notesPerSec(fast.state, fast.ctx)).toBeCloseTo(2 * notesPerSec(slow.state, slow.ctx), 9);
  });

  it('a new tempo carries on from now instead of judging a run of notes at once', () => {
    const { game, ctx, state } = setup({ levels: { BPM: 0 } });
    game.computer.compute = new Decimal(1e9);
    runTo(state, 30, ctx);
    const misses = state.misses;
    game.universes['number-line']!.state = state;
    expect(dispatch(game, { type: 'buyConstant', universe: 'number-line', constant: 'BPM' }).ok).toBe(true);
    const ctx2 = contextFor(game, game.universes['number-line']!);
    expect(beatLength(ctx2)).toBeCloseTo(60 / 100, 12);
    numberLine.simulate(state, 0.1, ctx2);
    expect(state.misses - misses).toBeLessThanOrEqual(1);
    expect(hitOn(state, 0, ctx2).ok).toBe(true);
    expect(state.last?.kind).toBe('perfect');
  });

  it('complexity grows with the best combo and stops at the version cap', () => {
    const { ctx, state } = setup();
    const c0 = numberLine.complexity(state, ctx);
    for (let i = 0; i < 8; i++) hitOn(state, 0, ctx);
    const c8 = numberLine.complexity(state, ctx);
    expect(c8).toBeGreaterThan(c0);
    state.bestCombo = 1e9;
    expect(numberLine.complexity(state, ctx)).toBe(numberLine.versions[0]!.cap);
  });

  it('status says when nobody is playing it', () => {
    const open = setup();
    expect(numberLine.status(open.state, open.ctx).detail).toBe('waiting for you to play');
    const away = setup({ focused: false });
    expect(numberLine.status(away.state, away.ctx).detail).toMatch(/nobody is playing/);
  });
});
