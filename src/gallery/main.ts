// Gallery: every screen in every important state, at phone, tablet and
// desktop widths, each in an iframe of the real game page frozen on a sample
// state. Reviewed by screenshot every build (scripts/gallery-shots.ts).
//   ?only=<sample id>   one sample
//   ?width=<px>         one width
import { SAMPLES } from '../core/samples.ts';

export const WIDTHS = [
  { id: 'phone', w: 360, h: 760 },
  { id: 'tablet', w: 820, h: 1000 },
  { id: 'desktop', w: 1366, h: 820 },
] as const;

/** Extra phone frames for panels that are tabs on a phone. */
const PHONE_TABS: Record<string, string[]> = {
  early: ['config', 'computer', 'log'],
  fragile: ['config'],
  late: ['config', 'computer'],
};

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
  figcaption { font: 12px ui-monospace, Menlo, monospace; color:#6f767f; margin-bottom:4px; }
  iframe { border:1px solid #2f343b; background:#121417; display:block; }
`;
document.head.appendChild(style);

const root = document.getElementById('gallery')!;
root.innerHTML = `<h1>God's Computer · screen gallery (${__BUILD__})</h1>`;

for (const sample of SAMPLES) {
  if (only && sample.id !== only) continue;
  const section = document.createElement('section');
  section.dataset.sample = sample.id;
  section.innerHTML = `<h2>${sample.title} <span style="color:#6f767f">(${sample.id})</span></h2><p class="checks">${sample.checks}</p>`;
  const frames = document.createElement('div');
  frames.className = 'frames';
  const shots: { label: string; w: number; h: number; tab?: string }[] = [];
  for (const size of WIDTHS) {
    if (onlyWidth && String(size.w) !== onlyWidth) continue;
    shots.push({ label: `${size.id} ${size.w}px`, w: size.w, h: size.h });
    if (size.id === 'phone') {
      for (const tab of PHONE_TABS[sample.id] ?? []) shots.push({ label: `phone · ${tab}`, w: size.w, h: size.h, tab });
    }
  }
  for (const shot of shots) {
    const fig = document.createElement('figure');
    const url = new URL('./index.html', location.href);
    url.searchParams.set('sample', sample.id);
    url.searchParams.set('freeze', '1');
    if (shot.tab) url.searchParams.set('tab', shot.tab);
    fig.innerHTML = `<figcaption>${shot.label}</figcaption>`;
    const iframe = document.createElement('iframe');
    iframe.src = url.toString();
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
