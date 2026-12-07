// The bird game's controls (src/birds/input.ts) and its controller
// (src/birds/loop.ts): keys, mouse and touch into StepInput and Avian pointer
// events; the fixed step, autosave and time away.
import { describe, expect, it } from 'vitest';
import { InputMapper, type InputLayout, type TouchKey } from '../../src/birds/input.ts';
import { GameLoop, type SaveStore } from '../../src/birds/loop.ts';
import { SAVE_KEY, serialize, startGame } from '../../src/birds/sim/index.ts';
import { DT } from '../../src/birds/numbers.ts';
import { H as APP_H, W as APP_W } from '../../src/birds/avian/theme.ts';

/** A 1000 × 600 screen with the phone at (700, 100)-(895, 522) (half Avian size) and a few touch keys. */
function layout(): InputLayout {
  const keys: TouchKey[] = [
    { action: 'raise', x: 600, y: 100, w: 60, h: 60 },
    { action: 'shutter', x: 900, y: 250, w: 80, h: 80 },
    { action: 'lower', x: 900, y: 20, w: 60, h: 60 },
    { action: 'zoom', zoom: 2, x: 900, y: 400, w: 60, h: 40 },
  ];
  return {
    width: 1000,
    height: 600,
    toApp(x, y) {
      const r = { x: 700, y: 100, w: APP_W / 2, h: APP_H / 2 };
      if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) return null;
      return { x: (x - r.x) * 2, y: (y - r.y) * 2 };
    },
    touchKeys(raised) {
      return keys.filter((k) => (raised ? k.action !== 'raise' : k.action === 'raise'));
    },
  };
}

describe('desktop controls', () => {
  it('Space holds the hand out and rests it; a held key does not flicker it', () => {
    const m = new InputMapper(layout());
    expect(m.keyDown('Space')).toBe(true);
    expect(m.step().handOut).toBe(true);
    m.keyDown('Space', true);
    expect(m.step().handOut).toBe(true);
    m.keyUp('Space');
    m.keyDown('Space');
    expect(m.step().handOut).toBe(false);
    expect(m.keyDown('KeyQ')).toBe(false);
  });

  it('WASD and the arrows steady the hand; opposite keys cancel', () => {
    const m = new InputMapper(layout());
    m.keyDown('KeyD');
    m.keyDown('ArrowUp');
    let i = m.step();
    expect([i.steerX, i.steerY]).toEqual([1, 1]);
    m.keyDown('KeyA');
    i = m.step();
    expect(i.steerX).toBe(0);
    m.keyUp('KeyD');
    m.keyUp('KeyA');
    m.keyUp('ArrowUp');
    m.keyDown('KeyS');
    i = m.step();
    expect([i.steerX, i.steerY]).toEqual([0, -1]);
  });

  it('1-5 ask for a seed once', () => {
    const m = new InputMapper(layout());
    m.keyDown('Digit3');
    expect(m.step().seed).toBe('nyjer');
    expect(m.step().seed).toBeNull();
    m.keyDown('Numpad5');
    expect(m.step().seed).toBe('golden');
  });

  it('the right button raises the phone while held; E toggles it; Esc lowers it and opens the menu', () => {
    const m = new InputMapper(layout());
    m.mouseDown(2, 10, 10);
    expect(m.step().phoneRaised).toBe(true);
    m.mouseUp(2, 10, 10);
    expect(m.step().phoneRaised).toBe(false);
    m.keyDown('KeyE');
    expect(m.step().phoneRaised).toBe(true);
    m.keyDown('Escape');
    expect(m.step().phoneRaised).toBe(false);
    expect(m.takeMenu()).toBe(true);
    expect(m.takeMenu()).toBe(false);
  });

  it('the mouse aims while raised, finer when zoomed in', () => {
    const m = new InputMapper(layout());
    m.mouseDown(2, 0, 0);
    m.mouseMove(0, 0, 10, -5);
    const a = m.step(1);
    expect(a.aimYaw).toBeLessThan(0); // right turns right
    expect(a.aimPitch).toBeGreaterThan(0); // up looks up
    m.mouseMove(0, 0, 10, -5);
    const b = m.step(2);
    expect(b.aimYaw).toBeCloseTo(a.aimYaw / 2, 12);
    expect(m.step().aimYaw).toBe(0);
  });

  it('a click while raised fires once, even if released before the step', () => {
    const m = new InputMapper(layout());
    m.mouseDown(2, 0, 0);
    m.mouseDown(0, 0, 0);
    m.mouseUp(0, 0, 0);
    expect(m.step().shutter).toBe(true);
    expect(m.step().shutter).toBe(false);
    m.mouseDown(0, 0, 0);
    expect(m.step().shutter).toBe(true);
    expect(m.step().shutter).toBe(true); // held: burst
  });

  it('the wheel zooms while raised and scrolls Avian while lowered', () => {
    const m = new InputMapper(layout());
    m.wheel(100);
    expect(m.takeAvian()).toEqual([{ type: 'wheel', dy: 100 }]);
    expect(m.step().zoomBy).toBe(1);
    m.mouseDown(2, 0, 0);
    m.wheel(-100);
    expect(m.step().zoomBy).toBeGreaterThan(1);
    expect(m.takeAvian()).toEqual([]);
  });

  it('with the phone lowered, the mouse uses Avian on its screen', () => {
    const m = new InputMapper(layout());
    m.mouseDown(0, 100, 100); // not on the phone
    m.mouseMove(750, 200, 0, 0);
    m.mouseDown(0, 750, 200);
    m.mouseMove(760, 150, 10, -50);
    m.mouseUp(0, 760, 150);
    expect(m.takeAvian()).toEqual([
      { type: 'move', x: 100, y: 200 },
      { type: 'down', x: 100, y: 200 },
      { type: 'move', x: 120, y: 100 },
      { type: 'up', x: 120, y: 100 },
    ]);
    expect(m.step().shutter).toBe(false);
  });

  it('raising the phone mid-press drops the Avian press without a tap', () => {
    const m = new InputMapper(layout());
    m.mouseDown(0, 750, 200);
    m.takeAvian();
    m.keyDown('KeyE');
    m.mouseUp(0, 750, 200);
    expect(m.takeAvian()).toEqual([]);
  });
});

describe('touch controls', () => {
  it('holding the left half holds the hand out, and the thumb steadies it', () => {
    const m = new InputMapper(layout());
    m.touchStart(1, 200, 300);
    let i = m.step();
    expect(i.handOut).toBe(true);
    expect(i.thumb).toEqual({ dx: 0, dy: 0 });
    m.touchMove(1, 210, 290);
    m.touchMove(1, 215, 295);
    i = m.step();
    expect(i.thumb).toEqual({ dx: 15, dy: 5 }); // the sim's y is up
    m.touchEnd(1, 215, 295);
    i = m.step();
    expect(i.handOut).toBe(false);
    expect(i.thumb).toBeNull();
  });

  it('the camera key raises the phone; the right half aims; the keys zoom, shoot and lower', () => {
    const m = new InputMapper(layout());
    m.touchStart(2, 620, 120);
    m.touchEnd(2, 620, 120);
    expect(m.step().phoneRaised).toBe(true);
    m.touchStart(3, 600, 300);
    m.touchMove(3, 640, 300);
    expect(m.step().aimYaw).toBeLessThan(0);
    m.touchEnd(3, 640, 300);
    m.touchStart(4, 920, 410);
    expect(m.step().zoomTo).toBe(2);
    m.touchEnd(4, 920, 410);
    m.touchStart(5, 930, 280);
    m.touchEnd(5, 930, 280);
    expect(m.step().shutter).toBe(true);
    m.touchStart(6, 920, 40);
    expect(m.step().phoneRaised).toBe(false);
  });

  it('the seed thumb and an aiming finger work together', () => {
    const m = new InputMapper(layout());
    m.keyDown('KeyE');
    m.touchStart(1, 100, 400);
    m.touchStart(2, 600, 400);
    m.touchMove(1, 100, 410);
    m.touchMove(2, 580, 400);
    const i = m.step();
    expect(i.handOut).toBe(true);
    expect(i.thumb).toEqual({ dx: 0, dy: -10 });
    expect(i.aimYaw).toBeGreaterThan(0);
  });

  it('dragging the lowered phone’s screen uses Avian', () => {
    const m = new InputMapper(layout());
    m.touchStart(7, 750, 300);
    m.touchMove(7, 750, 250);
    m.touchEnd(7, 750, 250);
    expect(m.takeAvian()).toEqual([
      { type: 'down', x: 100, y: 400 },
      { type: 'move', x: 100, y: 300 },
      { type: 'up', x: 100, y: 300 },
    ]);
    expect(m.step().handOut).toBe(false);
  });

  it('losing focus lets go of everything held; coming back from away resets the toggles', () => {
    const m = new InputMapper(layout());
    m.keyDown('Space');
    m.keyDown('KeyW');
    m.mouseDown(2, 0, 0);
    m.touchStart(1, 100, 100);
    m.releaseAll();
    let i = m.step();
    expect(i.steerY).toBe(0);
    expect(i.phoneRaised).toBe(false);
    expect(i.thumb).toBeNull();
    expect(i.handOut).toBe(true);
    m.reset();
    i = m.step();
    expect(i.handOut).toBe(false);
  });
});

class MemoryStore implements SaveStore {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

function clock(start = 1_700_000_000_000) {
  const c = { t: start, now: () => c.t, add: (s: number) => (c.t += s * 1000) };
  return c;
}

/** Play `seconds` of frames at 60 fps. */
function frames(loop: GameLoop, c: ReturnType<typeof clock>, seconds: number): void {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    c.add(1 / 60);
    loop.frame();
  }
}

describe('the game loop', () => {
  it('steps at the fixed rate with the player’s input, and autosaves', () => {
    const store = new MemoryStore();
    const c = clock();
    const input = new InputMapper(layout());
    const loop = new GameLoop({ seed: 5, storage: store, now: c.now, input });
    expect(loop.loaded).toBe(false);
    loop.frame();
    input.keyDown('Space');
    frames(loop, c, 3);
    expect(loop.state.t).toBeCloseTo(3, 1);
    expect(loop.state.hand.out).toBe(true);
    expect(store.getItem(SAVE_KEY)).toBeNull();
    frames(loop, c, 3);
    expect(store.getItem(SAVE_KEY)).not.toBeNull();
    expect(loop.model().timeOfDay).toBeGreaterThanOrEqual(0);
  });

  it('comes back from a save with the time away caught up', () => {
    const store = new MemoryStore();
    const c = clock();
    const s = startGame(6);
    store.setItem(SAVE_KEY, serialize(s, c.t));
    c.add(2 * 3600);
    const loop = new GameLoop({ storage: store, now: c.now });
    expect(loop.loaded).toBe(true);
    expect(loop.state.t).toBeCloseTo(2 * 3600, 3);
    expect(loop.away?.seconds).toBe(2 * 3600);
    expect(loop.away!.visits).toBeGreaterThan(0);
    loop.dismissAway();
    expect(loop.away).toBeNull();
  });

  it('a short gap is played through, not reported', () => {
    const store = new MemoryStore();
    const c = clock();
    store.setItem(SAVE_KEY, serialize(startGame(7), c.t));
    c.add(10);
    const loop = new GameLoop({ storage: store, now: c.now });
    expect(loop.away).toBeNull();
    expect(loop.state.t).toBeCloseTo(10, 6);
  });

  it('a hidden tab catches up when frames resume', () => {
    const c = clock();
    const input = new InputMapper(layout());
    const loop = new GameLoop({ seed: 8, storage: null, now: c.now, input });
    loop.frame();
    input.keyDown('Space');
    frames(loop, c, 1);
    const t0 = loop.state.t;
    c.add(600);
    loop.frame();
    expect(loop.state.t).toBeCloseTo(t0 + 600, 3);
    expect(loop.away?.seconds).toBeCloseTo(600, 3);
    // the hand was put down, and stays down until the player holds it out again
    frames(loop, c, 0.5);
    expect(loop.state.hand.out).toBe(false);
  });

  it('keeps a save it can’t read instead of writing over it', () => {
    const store = new MemoryStore();
    store.setItem(SAVE_KEY, '{"version":99,"state":{}}');
    const c = clock();
    const loop = new GameLoop({ seed: 9, storage: store, now: c.now });
    expect(loop.loaded).toBe(false);
    expect(store.getItem(`${SAVE_KEY}.unreadable`)).toBe('{"version":99,"state":{}}');
    loop.save();
    expect(JSON.parse(store.getItem(SAVE_KEY)!).version).toBe(1);
  });

  it('Avian’s taps change the game, and a deleted photo is reported for its image', () => {
    const c = clock();
    const loop = new GameLoop({ seed: 10, storage: null, now: c.now });
    loop.state.money = 50;
    expect(loop.act({ kind: 'buy', itemId: 'sunflower' }).ok).toBe(true);
    expect(loop.model().shop.find((i) => i.id === 'sunflower')!.owned).toBe(true);
    loop.state.roll.unshift({ id: 'px', takenAt: 0, species: null, birdId: null, q: 0, stars: 1, tags: [], seed: 'millet', posted: false, motionCam: false, shot: { yaw: 0, pitch: 0, zoom: 1, place: null } });
    loop.act({ kind: 'deletePhotoFromRoll', photoId: 'px' });
    expect(loop.frame().dropped).toEqual(['px']);
    c.add(DT);
    expect(loop.frame().dropped).toEqual([]);
  });
});
