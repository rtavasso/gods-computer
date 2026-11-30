import { describe, expect, it } from 'vitest';
import { Decimal } from '../../src/core/bignum.ts';
import { SAMPLES } from '../../src/core/samples.ts';
import { SAVE_SCHEMA, SaveError, decodeSave, encodeSave, fromSaveFile, stateHash, toSaveFile } from '../../src/core/save.ts';
import { hello, startedGame, typeKeys } from '../helpers.ts';

describe('save format', () => {
  it('round-trips a played game exactly', () => {
    const s = startedGame(3);
    typeKeys(s, 100);
    s.computer.compute = new Decimal('1.234e56');
    const file = toSaveFile(s, 1234);
    const back = fromSaveFile(JSON.parse(JSON.stringify(file)));
    expect(back.savedAt).toBe(1234);
    expect(stateHash(back.state)).toBe(stateHash(s));
    expect(hello(back.state).bytes.eq(hello(s).bytes)).toBe(true);
  });

  it('every gallery sample round-trips', () => {
    for (const sample of SAMPLES) {
      const { state } = sample.build();
      const back = fromSaveFile(JSON.parse(JSON.stringify(toSaveFile(state, 0)))).state;
      expect(stateHash(back), sample.id).toBe(stateHash(state));
    }
    // Every game's samples, built by playing: room for the whole gallery on a busy CI runner.
  }, 60_000);

  it('export text round-trips, including non-ASCII log text', () => {
    const s = startedGame();
    s.log.push({ t: 0, kind: 'universe', text: 'Grüße, Welt — 世界' });
    const text = encodeSave(toSaveFile(s, 99));
    expect(text.startsWith('GC1:')).toBe(true);
    const back = fromSaveFile(decodeSave(text));
    expect(stateHash(back.state)).toBe(stateHash(s));
  });

  it('accepts raw JSON as import text', () => {
    const s = startedGame();
    const back = fromSaveFile(decodeSave(JSON.stringify(toSaveFile(s, 5))));
    expect(back.savedAt).toBe(5);
  });

  it('rejects damaged or foreign saves with a readable error', () => {
    expect(() => decodeSave('GC1:%%%')).toThrow(SaveError);
    expect(() => decodeSave('{"hello":1}')).toThrow(SaveError);
    expect(() => decodeSave('not json')).toThrow(SaveError);
    expect(() => fromSaveFile({ format: 'gods-computer-save', schema: SAVE_SCHEMA + 1, game: {} })).toThrow(/newer/);
    expect(() => fromSaveFile({ format: 'gods-computer-save', schema: 0, game: {} })).toThrow(SaveError);
  });

  it('tolerates missing and hostile fields', () => {
    const { state } = fromSaveFile({
      format: 'gods-computer-save',
      schema: 1,
      savedAt: 'yesterday',
      game: {
        computer: { compute: '-50', upgrades: { cpu: -3, compiler: 'lots' } },
        universes: { 'hello-world': { unlocked: true, constants: { PRINT_SPEED: { level: 999, setting: 1000 } }, state: { bytes: 'NaN' } }, ghost: {} },
        focus: 'ghost',
        log: [{ t: 'x', kind: 'evil', text: 42 }],
      },
    });
    expect(state.computer.compute.toNumber()).toBe(0);
    expect(state.computer.upgrades.cpu).toBe(0);
    expect(state.universes['hello-world']!.constants.PRINT_SPEED).toEqual({ level: 14, setting: 14 });
    expect(state.focus).toBeNull();
    expect(state.universes.ghost).toBeUndefined();
    expect(hello(state).bytes.toNumber()).toBe(0);
    expect(state.log[0]!.kind).toBe('system');
  });
});
