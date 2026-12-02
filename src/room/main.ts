// room.html: scene 1 on its own, with a placeholder field on God's monitor.
// ?shot=<name> freezes a named moment (no animation, no sound) and sets
// document.body.dataset.ready = '1' once it has rendered, for screenshots.
import { SHOTS } from './director.ts';
import { createPlaceholderField } from './placeholder.ts';
import { mountRoom } from './room.ts';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

document.documentElement.style.cssText = 'margin:0;height:100%;background:#07060d;overflow:hidden';
document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#07060d';
const host = document.getElementById('app') ?? document.body;
host.style.cssText = 'position:fixed;inset:0;overflow:hidden';

const field = createPlaceholderField(480, 300);
field.draw(0);

const room = mountRoom(host, { monitor: field.canvas, shot });

if (shot) {
  if (!(shot in SHOTS)) console.warn(`[room] unknown shot "${shot}"; known: ${Object.keys(SHOTS).join(', ')}`);
  void room.playOpening().then(() => {
    document.body.dataset.ready = '1';
  });
} else {
  // the placeholder field runs on its own clock, as the real field would
  const t0 = performance.now();
  const loop = (now: number): void => {
    field.draw((now - t0) / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  void room.playOpening().then(() => {
    // the hand-off: the 3D view goes and the field fills the window in the same place
    room.dispose();
    const c = field.canvas;
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
    host.appendChild(c);
    document.body.dataset.done = '1';
  });
}
