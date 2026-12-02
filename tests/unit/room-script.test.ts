// Scene 1, God's room (src/room/): the dialogue follows the script, the
// director's shots and beats hang together, the bitmap font can draw every
// line, and the Blender layout and models match what the cutscene expects.
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LINES, TITLE, TYPE_SPEED } from '../../src/room/script.ts';
import { BEATS, SHOTS, beatIndex, frameAt, lineOf, nodeStates } from '../../src/room/director.ts';
import { hasGlyph } from '../../src/room/font.ts';
import { BLENDER_LAYOUT, GOD_ROOT } from '../../src/room/rig.ts';

const ROOT = resolve(import.meta.dirname, '../..');

describe('room dialogue', () => {
  it('gives every line a speaker and some text', () => {
    expect(LINES.length).toBeGreaterThan(0);
    for (const line of LINES) {
      expect(['MOM', 'GOD']).toContain(line.speaker);
      expect(line.text.trim().length).toBeGreaterThan(0);
      expect(TYPE_SPEED[line.speaker]).toBeGreaterThan(0);
    }
  });

  it('keeps the order of the script (draft 4, scene 1)', () => {
    const expected: [string, RegExp][] = [
      ['MOM', /^God! Dinner's almost ready!.*Why is the door locked\?$/],
      ['MOM', /^You haven't even started!$/],
      ['GOD', /^I was busy/],
      ['MOM', /^Doing what\?$/],
      ['GOD', /it's not important\.$/],
      ['MOM', /^Ok well this is important\..*Deal\?$/],
      ['GOD', /^Fine/],
      ['GOD', /harumph/],
    ];
    expect(LINES.map((l) => l.speaker)).toEqual(expected.map(([s]) => s));
    LINES.forEach((line, i) => expect(line.text).toMatch(expected[i]![1]));
    expect(LINES[0]!.aside).toMatch(/through the door/);
  });

  it('can draw every character of the dialogue and the title in the bitmap font', () => {
    const all = LINES.map((l) => `${l.speaker}${l.aside ?? ''}${l.text}`).join('') + TITLE;
    const missing = [...new Set(all)].filter((ch) => ch !== ' ' && !hasGlyph(ch));
    expect(missing).toEqual([]);
  });
});

describe('room director', () => {
  it('speaks every line once, in order', () => {
    const spoken = BEATS.flatMap((b) => (b.line === undefined || b.line === null ? [] : [b.line]));
    expect(spoken).toEqual(LINES.map((_, i) => i));
  });

  it('names beats uniquely and keeps its fixed timing under two minutes', () => {
    // Line beats also wait for the player, so the whole scene runs longer than this.
    const names = BEATS.map((b) => b.name);
    expect(new Set(names).size).toBe(names.length);
    const total = BEATS.reduce((s, b) => s + b.dur, 0);
    expect(total).toBeGreaterThan(40);
    expect(total).toBeLessThan(120);
  });

  it('has the named shots, each inside a real beat', () => {
    for (const name of ['page', 'room', 'mom', 'zoom']) expect(SHOTS).toHaveProperty(name);
    for (const [name, shot] of Object.entries(SHOTS)) {
      const i = beatIndex(shot.beat);
      expect(i, name).toBeGreaterThanOrEqual(0);
      expect(shot.t, name).toBeGreaterThanOrEqual(0);
      expect(shot.t, name).toBeLessThanOrEqual(BEATS[i]!.dur);
    }
  });

  it('frames the shots the brief asks for', () => {
    const at = (name: string, aspect = 1366 / 820) => {
      const s = SHOTS[name]!;
      return frameAt(beatIndex(s.beat), s.t, aspect);
    };
    expect(at('page').pageMix).toBe(1);
    const room = at('room');
    expect(room.pageMix).toBe(0);
    expect(room.door).toBe(0);
    const mom = at('mom');
    expect(mom.mom.visible).toBe(true);
    expect(lineOf(mom)?.text).toBe("You haven't even started!");
    const zoom = at('zoom');
    expect(zoom.pageMix).toBe(0);
    expect(zoom.endMix).toBeLessThan(1);
  });

  it('is deterministic and finite on phones and desktops', () => {
    for (const aspect of [360 / 760, 1366 / 820]) {
      for (let i = 0; i < BEATS.length; i++) {
        for (const t of [0, BEATS[i]!.dur / 2, BEATS[i]!.dur]) {
          const a = frameAt(i, t, aspect);
          expect(frameAt(i, t, aspect)).toEqual(a);
          for (const v of [...a.cam.pos, ...a.cam.look, a.cam.fov]) expect(Number.isFinite(v)).toBe(true);
          expect(a.cam.fov).toBeGreaterThan(10);
          expect(a.cam.fov).toBeLessThan(120);
        }
      }
    }
  });

  it("keeps the camera out of God's head", () => {
    // His head sits about 1.27 m up, a little in front of the chair's axis, and turns with the chair.
    for (const aspect of [360 / 760, 1366 / 820]) {
      for (let i = 0; i < BEATS.length; i++) {
        for (let t = 0; t <= BEATS[i]!.dur; t += 0.05) {
          const f = frameAt(i, t, aspect);
          const hx = GOD_ROOT[0] - 0.08 * Math.sin(f.godYaw);
          const hz = GOD_ROOT[2] - 0.08 * Math.cos(f.godYaw);
          const [x, y, z] = f.cam.pos;
          expect(Math.hypot(x - hx, y - 1.27, z - hz), `${BEATS[i]!.name} at ${t.toFixed(2)}`).toBeGreaterThan(0.22);
        }
      }
    }
  });
});

/** The node names in a .glb's JSON chunk. */
function glbNodeNames(path: string): Set<string> {
  const buf = readFileSync(path);
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const len = buf.readUInt32LE(12);
  expect(buf.toString('ascii', 16, 20)).toBe('JSON');
  const json = JSON.parse(buf.toString('utf8', 20, 20 + len)) as { nodes?: { name?: string }[] };
  return new Set((json.nodes ?? []).map((n) => n.name ?? ''));
}

describe('room models', () => {
  const files = ['room', 'door', 'god', 'mom'].map((n) => resolve(ROOT, 'public/models', `${n}.glb`));

  it('stay small', () => {
    const total = files.reduce((s, f) => s + statSync(f).size, 0);
    expect(total).toBeLessThan(2 * 1024 * 1024);
  });

  it('have every node the cutscene moves', () => {
    const names = new Set(files.flatMap((f) => [...glbNodeNames(f)]));
    const f = frameAt(beatIndex('haven'), 0.5, 1.6);
    const wanted = [...Object.keys(nodeStates(f, 0)), 'MonitorScreen', 'DoorGap'];
    for (let k = 0; k < 6; k++) wanted.push(`Wing${k}`);
    expect(wanted.filter((n) => !names.has(n))).toEqual([]);
  });

  it('agree with blender/layout.py', () => {
    const py = readFileSync(resolve(ROOT, 'blender/layout.py'), 'utf8');
    const num = (name: string): number[] => {
      const tuple = new RegExp(`^${name} = \\(([^)]*)\\)`, 'm').exec(py);
      if (tuple) return tuple[1]!.split(',').map(Number);
      // "A, B = 1.0, 2.0"
      for (const m of py.matchAll(/^([A-Z_, ]+) = ([-0-9., ]+)$/gm)) {
        const keys = m[1]!.split(',').map((s) => s.trim());
        const vals = m[2]!.split(',').map(Number);
        const k = keys.indexOf(name);
        if (k >= 0) return [vals[k]!];
      }
      throw new Error(`${name} not found in layout.py`);
    };
    for (const [name, value] of Object.entries(BLENDER_LAYOUT)) {
      expect(num(name), name).toEqual(typeof value === 'number' ? [value] : [...value]);
    }
  });
});
