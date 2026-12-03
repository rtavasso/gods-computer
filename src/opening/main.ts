// opening.html: the script's opening, scenes 1 to 7. Scene 1 is God's room
// (src/room), with this page's field canvas on the monitor showing only dim
// noise; then the field fills the window (scenes 2 to 4); the first universe
// is entered and seeded (scene 5); the room walks God through the house
// (scene 6) while the garden runs on the monitor; and back at the desk the
// garden has grown (scene 7).
//
// ?scene=field|universe|garden starts at that scene, ?sample=<id> at a named
// state built by playing (samples.ts), &freeze=1 draws one deterministic
// frame. Any of these leaves the browser save alone. ?reset=1 clears it.
// ?watch=1 plays the whole opening by itself (room lines, the field, the
// garden, the house walk) and saves nothing; a press takes over in the field.
// body[data-ready] is set once the first frame is drawn.
import type { Room, RoomOptions } from '../room/room.ts';
import type { NewSize } from '../room/script.ts';
import { createOpening } from './app.ts';
import { OPENING_SAMPLES, findSample } from './samples.ts';
import { clearSave, readSave } from './save.ts';

type HouseRoom = Room & { playHouse?: () => Promise<void>; playNewSize?: (size: NewSize) => Promise<void> };

/** The room (three.js and its models) loads only when a scene needs it, so the field and its frames start fast. */
async function mountRoom(host: HTMLElement, opts: RoomOptions): Promise<HouseRoom> {
  const room = await import('../room/room.ts');
  return room.mountRoom(host, opts);
}

const params = new URLSearchParams(location.search);
const scene = params.get('scene');
const sampleId = params.get('sample');
const freeze = params.get('freeze') === '1';
/** ?watch=1: the whole opening plays itself, from a fresh start, and saves nothing. */
const watch = params.get('watch') === '1';
if (params.get('reset') === '1') clearSave();

document.documentElement.style.cssText = 'margin:0;height:100%;background:#07060d;overflow:hidden';
document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#07060d;overscroll-behavior:none';
const host = document.getElementById('app') ?? document.body;
host.style.cssText = 'position:fixed;inset:0;overflow:hidden';
const roomHost = document.createElement('div');
roomHost.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:2;display:none;background:#07060d';
roomHost.dataset.testid = 'room';
document.body.appendChild(roomHost);

const sceneSample: Record<string, string> = { universe: 'empty-universe', garden: 'garden' };
const wanted = sampleId ?? (scene ? (sceneSample[scene] ?? null) : null);
const sample = findSample(wanted);
if (wanted && !sample) console.warn(`[opening] unknown sample "${wanted}"; known: ${OPENING_SAMPLES.map((s) => s.id).join(', ')}`);
const testing = scene !== null || sampleId !== null || freeze;
const save = testing || watch ? null : readSave();
const playRoom = watch || (!testing && (!save || save.stage === 'room'));

/** Scene 6: the room's house walk with the garden on the monitor, or a short wait without it. */
async function house(): Promise<void> {
  opening.lockSize(true);
  roomHost.style.display = 'block';
  let room: HouseRoom | null = null;
  try {
    room = await mountRoom(roomHost, { monitor: opening.canvas, auto: watch });
  } catch (e: unknown) {
    console.warn('[opening] the room could not play the house; waiting in the field instead', e);
  }
  if (!room || typeof room.playHouse !== 'function') {
    room?.dispose();
    roomHost.style.display = 'none';
    opening.lockSize(false);
    await opening.fallbackAway();
    return;
  }
  try {
    await room.playHouse();
  } finally {
    room.dispose();
    roomHost.style.display = 'none';
    opening.lockSize(false);
  }
}

/**
 * The room again, the first time a universe of a new size is made (D-053).
 * The room (three.js and its models) loads before it is shown, so the field
 * stays in view meanwhile; then the scene opens on the field filling the
 * screen, as the room draws it, and ends the same way. Without the room
 * (no WebGL, or it fails to load) the field simply carries on.
 */
async function newSize(size: NewSize): Promise<void> {
  opening.lockSize(true);
  let room: HouseRoom | null = null;
  try {
    room = await mountRoom(roomHost, { monitor: opening.canvas, auto: watch });
  } catch (e: unknown) {
    console.warn('[opening] the room could not play the new size; staying in the field', e);
  }
  if (!room || typeof room.playNewSize !== 'function') {
    room?.dispose();
    opening.lockSize(false);
    return;
  }
  const played = room.playNewSize(size);
  roomHost.style.display = 'block';
  try {
    await played;
  } finally {
    room.dispose();
    roomHost.style.display = 'none';
    opening.lockSize(false);
  }
}

const opening = createOpening({
  host,
  freeze,
  persist: !testing && !watch,
  seed: testing || watch ? 20261202 : (Date.now() & 0x7fffffff) || 1,
  built: sample ? sample.build() : null,
  save,
  noise: playRoom,
  house,
  newSize,
  watch,
});

declare global {
  interface Window {
    godsComputer?: { exportSave(): string; importSave(text: string): boolean; reset(): void };
  }
}
window.godsComputer = {
  exportSave: () => opening.exportSave(),
  importSave: (text: string) => opening.importSave(text),
  reset: () => {
    clearSave();
    location.reload();
  },
};

if (playRoom) {
  // scene 1: the room on top, the field canvas on its monitor at a fixed size
  opening.lockSize(true);
  opening.start();
  roomHost.style.display = 'block';
  void mountRoom(roomHost, { monitor: opening.canvas, auto: watch })
    .then(async (room) => {
      await room.playOpening();
      room.dispose();
    })
    .catch((e: unknown) => console.warn('[opening] the room could not play; going straight to the field', e))
    .finally(() => {
      roomHost.style.display = 'none';
      opening.lockSize(false);
      opening.beginField();
    });
} else {
  opening.start();
}
