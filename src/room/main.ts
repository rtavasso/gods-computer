// room.html: God's room and house on their own, with a placeholder field on
// God's monitor. It plays scene 1, shows the field for a moment, then plays
// scenes 5 to 7 (the house) while the placeholder grows into a universe.
// ?house=1 starts at the house; ?auto=1 plays it all by itself; ?size=large plays the scene for a
// new size of universe (D-053). ?shot=<name> freezes a named moment of any of them
// (no animation, no sound) and sets document.body.dataset.ready = '1' once it
// has rendered, for screenshots.
import { NEW_SIZE_SHOTS, SHOTS } from './director.ts';
import { HOUSE_SHOTS } from './house.ts';
import { createPlaceholderField, type PlaceholderField } from './placeholder.ts';
import { mountRoom, type Room } from './room.ts';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const houseFirst = params.get('house') === '1';
/** ?size=large: only the scene for the first universe of a new size. */
const sizeOnly = params.get('size') === 'large' ? 'large' : null;
/** ?auto=1: the room plays itself (lines move on, God walks the route). */
const auto = params.get('auto') === '1';

document.documentElement.style.cssText = 'margin:0;height:100%;background:#07060d;overflow:hidden';
document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#07060d';
const host = document.getElementById('app') ?? document.body;
host.style.cssText = 'position:fixed;inset:0;overflow:hidden';

const field: PlaceholderField = createPlaceholderField(480, 300);

/** Without WebGL the room cannot draw; say so in place of a black page. */
function noWebgl(): boolean {
  const probe = document.createElement('canvas');
  if (probe.getContext('webgl2') || probe.getContext('webgl')) return false;
  const note = document.createElement('div');
  note.textContent = "GOD'S ROOM NEEDS 3D GRAPHICS (WEBGL), AND THIS BROWSER HAS IT TURNED OFF.";
  note.style.cssText =
    'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);max-width:30em;color:#c9c3e6;font:16px/1.5 ui-monospace,monospace;letter-spacing:.06em;text-align:center';
  host.appendChild(note);
  document.body.dataset.ready = '1';
  document.body.dataset.noWebgl = '1';
  return true;
}
/** Scene 7's monitor: the universe grew while God was away. */
const GROWN = ['sit', 'return'];

if (noWebgl()) {
  // nothing else to do
} else if (shot) {
  const isHouse = shot in HOUSE_SHOTS;
  const size = NEW_SIZE_SHOTS[shot]?.size ?? null;
  if (!isHouse && !size && !(shot in SHOTS)) {
    const known = [...Object.keys(SHOTS), ...Object.keys(HOUSE_SHOTS), ...Object.keys(NEW_SIZE_SHOTS)];
    console.warn(`[room] unknown shot "${shot}"; known: ${known.join(', ')}`);
  }
  // in the house the universe is partway grown, back at the desk it is full; a new size comes later still
  field.setComplexity(size ? 1 : isHouse ? (GROWN.includes(shot) ? 1 : 0.35) : 0);
  field.draw(0);
  const room = mountRoom(host, { monitor: field.canvas, shot });
  void (size ? room.playNewSize(size) : isHouse ? room.playHouse() : room.playOpening()).then(() => {
    document.body.dataset.ready = '1';
  });
} else {
  // the placeholder field runs on its own clock, as the real field would
  const t0 = performance.now();
  let growFrom: number | null = null;
  const loop = (now: number): void => {
    if (growFrom !== null) field.setComplexity(Math.min(1, (now - growFrom) / 60000));
    field.draw((now - t0) / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const c = field.canvas;

  const showField = (): void => {
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
    host.appendChild(c);
  };

  const house = async (room: Room): Promise<void> => {
    growFrom = performance.now();
    host.appendChild(room.element);
    c.remove();
    await room.playHouse();
    room.dispose();
    showField();
    document.body.dataset.done = '1';
  };

  void (async () => {
    if (sizeOnly) {
      field.setComplexity(1);
      const room = mountRoom(host, { monitor: c, auto });
      await room.playNewSize(sizeOnly);
      room.element.remove();
      room.dispose();
      showField();
      document.body.dataset.done = '1';
      return;
    }
    if (houseFirst) {
      showField();
      await house(mountRoom(host, { monitor: c, auto }));
      return;
    }
    const room = mountRoom(host, { monitor: c, auto });
    await room.playOpening();
    // the hand-off: the 3D view goes and the field fills the window in the same place
    room.element.remove();
    showField();
    // scenes 2 to 5 happen on the field; here, a few seconds of it stand in for them
    await new Promise((r) => setTimeout(r, 4000));
    await house(room);
  })();
}
