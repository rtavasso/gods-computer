// The sanctuary spread: the book's second section, the lot next door. The
// first page is the overview (the lot's drawing, the bird people within
// reach with a pencil bar, what comes in each night, the crew, the money);
// then one entry per building with its drawing, what it is and does, its
// price and its state. Starting one costs real money, so "Break ground" names
// the price and asks again on the page itself before it sends anything.
import type { BuildingId, BuildingView, SanctuaryImages, SanctuaryPage } from '../contract.ts';
import {
  buildingStateLine, cantBuild, confirmLine, crewLine, kindWord, money, nightlyLine, reachWords,
} from './copy.ts';
import { choice, dashSvg, el, markLater, tape, tickSvg, tilt, wash } from './dom.ts';
import { roomFeather, type PageCtx } from './pages.ts';
import { buildingSketch, dayBoxes, lotPlan } from './sketches.ts';
import { GRAPHITE, SAGE, WASH } from './style.ts';

export interface SanctuaryActions {
  /** "Break ground": the first step, which only asks. */
  ask(id: BuildingId): void;
  /** "Yes, break ground": sends the build. */
  confirm(id: BuildingId): void;
  /** "Not now": back to the entry as it was. */
  cancel(id: BuildingId): void;
}

function section(cls = '', brk?: 'wide' | 'always'): HTMLElement {
  const s = el('div', `bp-section${cls ? ` ${cls}` : ''}`);
  if (brk) s.dataset.break = brk;
  return s;
}

/** A picture that is the scene's drawing once it's ready, and a pencil sketch until then (or for good, in tests). */
function drawing(ctx: PageCtx, placeholder: SVGElement, get: (() => CanvasImageSource | null) | null, cls: string): HTMLElement {
  const f = el('div', `bp-drawing ${cls}`);
  f.appendChild(placeholder);
  if (get) {
    const c = ctx.pics.image(get, 'contain', () => f.classList.add('is-drawn'));
    f.appendChild(c);
  }
  return f;
}

/** The overview at the top of the sanctuary: the lot, the reach, the money and the crew. */
function overview(ctx: PageCtx, p: SanctuaryPage, images: SanctuaryImages | undefined): HTMLElement[] {
  const out: HTMLElement[] = [];
  const key = 'sanctuary';
  const head = section();
  const h = el('div', 'bp-h1');
  h.appendChild(wash(WASH.sage, key, 'calc(var(--s) * -10px) calc(var(--s) * -26px) calc(var(--s) * -6px) calc(var(--s) * -18px)'));
  h.append(document.createTextNode('The sanctuary'));
  markLater(h, 'heading', key);
  head.appendChild(h);
  out.push(head);
  if (p.note.trim()) {
    const n = section();
    n.appendChild(tilt(el('p', 'bp-line', p.note), `${key}-note`, 0.4));
    out.push(n);
  }

  const ms = section();
  const map = tilt(el('div', 'bp-map'), `${key}-map`, 0.9);
  map.appendChild(tape(`${key}-map-l`, 'tl'));
  map.appendChild(tape(`${key}-map-r`, 'tr'));
  map.appendChild(drawing(ctx, lotPlan(p, key), images ? () => images.map() : null, 'is-map'));
  ms.appendChild(map);
  out.push(ms);

  const rs = section('bp-reach');
  rs.appendChild(el('div', 'bp-print', 'Bird people within reach'));
  const row = el('div', 'bp-reach-row');
  row.appendChild(el('span', 'bp-reach-num', reachWords(p)));
  rs.appendChild(row);
  const bar = el('div', 'bp-bar');
  const tam = Math.max(1, p.tam);
  bar.dataset.bpFrac = String(Math.max(0, Math.min(1, p.followers / tam)));
  if (p.tam > p.baseTam && p.baseTam > 0) bar.dataset.bpTick = String(p.baseTam / tam);
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `${reachWords(p)} bird people follow you`);
  markLater(bar, 'bar', `${key}-bar`, GRAPHITE);
  rs.appendChild(bar);
  const more = Math.round(p.tam - p.baseTam);
  rs.appendChild(
    el(
      'div',
      'bp-small bp-reach-cap',
      more > 0
        ? `${Math.round(p.baseTam).toLocaleString('en-US')} around here to start, ${more.toLocaleString('en-US')} more from what’s open.`
        : 'Only the bird people around here, until something opens.',
    ),
  );
  out.push(rs);

  const fs = section();
  const list = el('div', 'bp-list bp-facts');
  for (const [i, t] of [nightlyLine(p), crewLine(p), `${money(p.money)} to spend.`].entries()) {
    const li = el('div', 'bp-li');
    li.append(dashSvg(`${key}-f${i}`), document.createTextNode(t));
    list.appendChild(li);
  }
  fs.appendChild(list);
  out.push(fs);
  return out;
}

/** One building's entry: drawing, name, kind, blurb, effect, and its state with "Break ground" when it can be started. */
function entry(ctx: PageCtx, p: SanctuaryPage, b: BuildingView, images: SanctuaryImages | undefined, confirming: boolean, on: SanctuaryActions): HTMLElement {
  const s = section(`bp-bldg is-${b.state}`);
  s.dataset.building = b.id;
  const key = `bldg-${b.id}`;
  const top = el('div', 'bp-bldg-top');
  top.appendChild(drawing(ctx, buildingSketch(b, key), images ? () => images.building(b.id) : null, 'is-building'));
  const t = el('div', 'bp-bldg-text');
  const head = el('div', 'bp-bldg-head');
  head.appendChild(el('span', 'bp-bldg-name', b.name));
  if (b.state === 'plan' || b.state === 'locked') head.appendChild(el('span', 'bp-price', money(b.price)));
  t.appendChild(head);
  t.appendChild(el('div', 'bp-print', kindWord(b.kind)));
  t.appendChild(el('div', 'bp-bldg-blurb', b.blurb));
  t.appendChild(el('div', 'bp-bldg-effect', b.effect));
  top.appendChild(t);
  s.appendChild(top);

  const st = el('div', 'bp-bldg-state');
  const line = el('div', 'bp-bldg-line');
  if (b.state === 'open') {
    line.append(tickSvg(`${key}-tick`, SAGE), document.createTextNode(buildingStateLine(b)));
    st.appendChild(line);
  } else if (b.state === 'building') {
    line.append(document.createTextNode(buildingStateLine(b)), dayBoxes(b.buildDays, b.daysLeft, key));
    st.appendChild(line);
  } else if (b.state === 'locked') {
    line.textContent = buildingStateLine(b);
    st.appendChild(line);
  } else if (confirming) {
    line.classList.add('is-ask');
    line.textContent = confirmLine(b, p.money);
    st.appendChild(line);
    const row = el('div', 'bp-choices');
    const yes = choice('Yes, break ground', () => on.confirm(b.id), { key: `${key}-yes`, label: `Yes: spend ${money(b.price)} on ${b.name}` });
    yes.classList.add('is-pre', 'is-spend');
    yes.dataset.key = `bg-yes-${b.id}`;
    const no = choice('Not now', () => on.cancel(b.id), { quiet: true, key: `${key}-no` });
    no.dataset.key = `bg-no-${b.id}`;
    row.append(yes, no);
    st.appendChild(row);
  } else {
    const why = cantBuild(b, p.money);
    line.append(document.createTextNode(buildingStateLine(b)));
    if (why) {
      const w = el('span', `bp-why${/short\.?$/.test(why) ? ' is-short' : ''}`, ` ${why}`);
      line.appendChild(w);
    }
    st.appendChild(line);
    const row = el('div', 'bp-choices');
    const go = choice(`Break ground for ${money(b.price)}`, () => on.ask(b.id), {
      key: `${key}-go`,
      arrow: !why,
      disabled: !!why,
      label: why ? `Break ground on ${b.name} for ${money(b.price)}: ${why}` : `Break ground on ${b.name} for ${money(b.price)}`,
    });
    go.classList.add('bp-ground');
    go.dataset.key = `bg-${b.id}`;
    row.appendChild(go);
    st.appendChild(row);
  }
  s.appendChild(st);
  return s;
}

/** The whole sanctuary as sections for the book to flow: the overview, then a page or two of buildings. */
export function sanctuarySections(
  ctx: PageCtx,
  p: SanctuaryPage,
  images: SanctuaryImages | undefined,
  confirming: BuildingId | null,
  on: SanctuaryActions,
): HTMLElement[] {
  const out = overview(ctx, p, images);
  p.buildings.forEach((b, i) => {
    const e = entry(ctx, p, b, images, confirming === b.id, on);
    // the plans' heading goes with the first of them, so it never sits alone at the foot of a page
    if (i === 0) e.prepend(el('div', 'bp-h2 bp-plans-h', 'Plans for the lot'));
    out.push(e);
  });
  out.push(roomFeather('sanctuary'));
  return out;
}

/** Whether "Break ground" is live for a building: a plan, the crew free, and the money there. */
export function canBreakGround(b: BuildingView, cash: number): boolean {
  return b.state === 'plan' && cantBuild(b, cash) === null;
}
