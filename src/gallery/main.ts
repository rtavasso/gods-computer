// Gallery: every screen in every important state, at phone, tablet and
// desktop widths, each in an iframe of the real game page frozen on a sample
// state. Screenshotted on every CI build (tests/e2e/gallery.spec.ts).
//   ?only=<sample id>   one sample
//   ?width=<px>         one width
//   ?list=1             no frames: only expose the shot list (window.__shots) for CI
import { allShots } from './shots.ts';

const params = new URLSearchParams(location.search);
const only = params.get('only');
const onlyWidth = params.get('width');

const style = document.createElement('style');
style.textContent = `
  body { margin:0; background:#0b0c0e; color:#e9e6df; font: 14px system-ui, sans-serif; }
  h1 { font: 700 18px ui-monospace, Menlo, monospace; margin: 16px; }
  section { margin: 0 16px 32px; }
  h2 { font: 700 15px ui-monospace, Menlo, monospace; margin: 0 0 4px; }
  p.checks { margin: 0 0 10px; color:#a3a9b1; }
  .frames { display:flex; flex-wrap:wrap; gap:16px; align-items:flex-start; }
  figure { margin:0; }
  figcaption { font: 12px ui-monospace, Menlo, monospace; color:#8a919a; margin-bottom:4px; }
  iframe { border:1px solid #2f343b; background:#121417; display:block; }
`;
document.head.appendChild(style);

const root = document.getElementById('gallery')!;
root.innerHTML = `<h1>God's Computer · screen gallery (${__BUILD__})</h1>`;

const shots = allShots({ only, width: onlyWidth });
(window as unknown as { __shots: typeof shots }).__shots = shots;
const listOnly = params.get('list') === '1';
// One section per sample (and per page outside the computer, like the circuit toy), in shot order.
const groups = [...new Map(shots.map((s) => [s.sample, { id: s.sample, title: s.title, checks: s.checks }])).values()];
for (const sample of listOnly ? [] : groups) {
  const mine = shots.filter((s) => s.sample === sample.id);
  const section = document.createElement('section');
  section.dataset.sample = sample.id;
  section.innerHTML = `<h2>${sample.title} <span style="color:#8a919a">(${sample.id})</span></h2><p class="checks">${sample.checks}</p>`;
  const frames = document.createElement('div');
  frames.className = 'frames';
  for (const shot of mine) {
    const fig = document.createElement('figure');
    fig.innerHTML = `<figcaption>${shot.label}</figcaption>`;
    const iframe = document.createElement('iframe');
    iframe.src = new URL(shot.url, location.href).toString();
    iframe.width = String(shot.w);
    iframe.height = String(shot.h);
    iframe.loading = 'lazy';
    iframe.title = `${sample.title}, ${shot.label}`;
    fig.appendChild(iframe);
    frames.appendChild(fig);
  }
  section.appendChild(frames);
  root.appendChild(section);
}
