// The room comes back the first time a new size of universe is made (D-053):
// a short scene that opens and closes on the field filling the screen, speaks
// its lines once in order, uses only the bitmap font's letters, and keeps the
// camera out of God's head as scene 1 does.
import { describe, expect, it } from 'vitest';
import { NEW_SIZE_BEATS, NEW_SIZE_SHOTS, beatIndex, frameAt, lineOf } from '../../src/room/director.ts';
import { hasGlyph } from '../../src/room/font.ts';
import { GOD_ROOT } from '../../src/room/rig.ts';
import { NEW_SIZE_LINES, TYPE_SPEED, type NewSize } from '../../src/room/script.ts';

const SIZES = Object.keys(NEW_SIZE_BEATS) as NewSize[];
const ASPECTS = [360 / 760, 1366 / 820];

describe('the room for a new size', () => {
  it('has a scene for the large universe, and lines for every scene', () => {
    expect(SIZES).toEqual(['large']);
    for (const size of SIZES) {
      const lines = NEW_SIZE_LINES[size];
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) {
        expect(['MOM', 'GOD']).toContain(l.speaker);
        expect(TYPE_SPEED[l.speaker]).toBeGreaterThan(0);
        expect(l.text.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('can draw every character in the bitmap font', () => {
    const all = SIZES.flatMap((s) => NEW_SIZE_LINES[s].map((l) => `${l.speaker}${l.aside ?? ''}${l.text}`)).join('');
    expect([...new Set(all)].filter((ch) => ch !== ' ' && !hasGlyph(ch))).toEqual([]);
  });

  it('speaks every line once, in order, and stays short', () => {
    for (const size of SIZES) {
      const beats = NEW_SIZE_BEATS[size];
      const spoken = beats.flatMap((b) => (b.line === undefined ? [] : [b.line]));
      expect(spoken).toEqual(NEW_SIZE_LINES[size].map((_, i) => i));
      const names = beats.map((b) => b.name);
      expect(new Set(names).size).toBe(names.length);
      const total = beats.reduce((s, b) => s + b.dur, 0);
      expect(total).toBeGreaterThan(8);
      expect(total).toBeLessThan(25);
    }
  });

  it('opens and closes on the field filling the screen', () => {
    for (const size of SIZES) {
      const beats = NEW_SIZE_BEATS[size];
      const last = beats.length - 1;
      for (const aspect of ASPECTS) {
        const first = frameAt(0, 0, aspect, beats);
        expect(first.endMix).toBe(1);
        expect(first.monitor).toBe('field');
        const end = frameAt(last, beats[last]!.dur, aspect, beats);
        expect(end.endMix).toBe(1);
        // in between, the room shows
        expect(frameAt(1, 0.5, aspect, beats).endMix).toBe(0);
      }
    }
  });

  it('keeps the brightness steady where the field hands over', () => {
    // the CRT's extra glow in the dark room is off whenever the field fills the screen
    for (const size of SIZES) {
      const beats = NEW_SIZE_BEATS[size];
      const last = beats.length - 1;
      expect(frameAt(0, 0, 1.6, beats).glow).toBe(0);
      expect(frameAt(last, beats[last]!.dur, 1.6, beats).glow).toBe(0);
    }
  });

  it('runs into the zoom without a cut', () => {
    const beats = NEW_SIZE_BEATS.large;
    const zoom = beatIndex('zoom', beats);
    const before = beats[zoom - 1]!;
    const a = frameAt(zoom - 1, before.dur, 1.6, beats).cam;
    const b = frameAt(zoom, 0, 1.6, beats).cam;
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(a.look[k]! - b.look[k]!)).toBeLessThan(0.01);
      expect(Math.abs(a.pos[k]! - b.pos[k]!)).toBeLessThan(0.02);
    }
  });

  it('has its named shots inside real beats, with the right line up', () => {
    for (const [name, shot] of Object.entries(NEW_SIZE_SHOTS)) {
      const beats = NEW_SIZE_BEATS[shot.size];
      const i = beatIndex(shot.beat, beats);
      expect(i, name).toBeGreaterThanOrEqual(0);
      expect(shot.t, name).toBeLessThanOrEqual(beats[i]!.dur);
    }
    const at = (n: string) => {
      const s = NEW_SIZE_SHOTS[n]!;
      return frameAt(beatIndex(s.beat, NEW_SIZE_BEATS[s.size]), s.t, 1.6, NEW_SIZE_BEATS[s.size]);
    };
    expect(lineOf(at('big-whoa'), NEW_SIZE_LINES.large)?.speaker).toBe('GOD');
    expect(lineOf(at('big-mom'), NEW_SIZE_LINES.large)?.speaker).toBe('MOM');
    expect(at('big-out').endMix).toBe(0);
    expect(at('big-zoom').endMix).toBe(0);
  });

  it("is deterministic and finite, and keeps the camera out of God's head", () => {
    for (const size of SIZES) {
      const beats = NEW_SIZE_BEATS[size];
      for (const aspect of ASPECTS) {
        for (let i = 0; i < beats.length; i++) {
          for (let t = 0; t <= beats[i]!.dur; t += 0.05) {
            const f = frameAt(i, t, aspect, beats);
            expect(frameAt(i, t, aspect, beats)).toEqual(f);
            for (const v of [...f.cam.pos, ...f.cam.look, f.cam.fov]) expect(Number.isFinite(v)).toBe(true);
            expect(f.cam.fov).toBeGreaterThan(10);
            expect(f.cam.fov).toBeLessThan(120);
            const hx = GOD_ROOT[0] - 0.08 * Math.sin(f.godYaw);
            const hz = GOD_ROOT[2] - 0.08 * Math.cos(f.godYaw);
            const [x, y, z] = f.cam.pos;
            expect(Math.hypot(x - hx, y - 1.27, z - hz), `${beats[i]!.name} at ${t.toFixed(2)}`).toBeGreaterThan(0.22);
          }
        }
      }
    }
  });
});
