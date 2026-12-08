// birds.html?view=avian: Avian full size inside a drawn phone on a paper
// desk, with real pointer and wheel input and stand-in drawings, so the app
// can be judged before the game's renders exist.
//
// URL: ?sample=fresh|early|mid|late|morning|sponsored
//      ?tab=home|shop|post|deals|profile|lifelist|activity|compose
//      ?live=0 freezes the model (for screenshots); by default the in-game
//      clock runs, likes rise on today's posts and notifications arrive.
// Keys: 1-6 samples, H S P D F tabs, L lifelist, C raise/lower the phone
//      (camera), N sleep: the night counts today's posts into followers,
//      deals tick down a day and the phone wakes at 6:50 the next morning.

import { createAvianApp, type AvianApp } from './app.ts';
import { commentsFor, hashString } from './content.ts';
import { createFakeImages } from './fakeImages.ts';
import { loadAvianFonts } from './fonts.ts';
import type { AvianAction, AvianModel, NoteView, PostView } from './model.ts';
import { fitsDeal, isBirdName, mandatedCaption } from './sponsor.ts';
import { SAMPLE_NAMES, SHOP_DEFS, sample, type SampleName } from './samples.ts';
import { FONT_TEXT, H, W } from './theme.ts';
import type { Tab } from './ui.ts';

const TAB_KEYS: Record<string, Tab | 'lifelist'> = { h: 'home', s: 'shop', p: 'post', d: 'deals', f: 'profile', l: 'lifelist' };

export function mountAvianDev(root: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  const name = (SAMPLE_NAMES as readonly string[]).includes(q.get('sample') ?? '') ? (q.get('sample') as SampleName) : 'mid';
  const live = q.get('live') !== '0';
  const model: AvianModel = sample(name);

  document.documentElement.style.cssText = 'height:100%;background:#ece3d0;';
  document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#ece3d0;touch-action:none;user-select:none;-webkit-user-select:none;';
  root.style.cssText = 'position:fixed;inset:0;';

  const desk = document.createElement('canvas');
  desk.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  root.appendChild(desk);

  const images = createFakeImages((id) => {
    const p = model.roll.find((x) => x.id === id);
    return p ? { speciesId: p.speciesId, stars: p.stars, tags: p.tags } : undefined;
  });

  const narrow = (): boolean => window.innerWidth < 560;
  const fit = (): number => {
    if (narrow()) return Math.min(window.innerWidth / W, window.innerHeight / H);
    return Math.min((window.innerHeight - 56) / (H + 40), (window.innerWidth - 40) / (W + 40));
  };
  const dpr = window.devicePixelRatio || 1;
  const app: AvianApp = createAvianApp({ images, scale: Math.min(3, Math.max(2, Math.ceil(dpr * fit()))) });
  const cv = app.canvas as HTMLCanvasElement;
  cv.style.position = 'absolute';
  cv.style.touchAction = 'none';
  root.appendChild(cv);

  let k = 1;
  function layout(): void {
    k = fit();
    const w = W * k;
    const h = H * k;
    const x = (window.innerWidth - w) / 2;
    const y = narrow() ? (window.innerHeight - h) / 2 : (window.innerHeight - h) / 2 - 10;
    cv.style.left = `${x}px`;
    cv.style.top = `${y}px`;
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    cv.style.borderRadius = narrow() ? '0' : `${44 * k}px`;
    drawDesk(desk, x, y, w, h, k, narrow(), name);
  }
  window.addEventListener('resize', layout);
  void loadAvianFonts().then(layout);
  layout();

  // Input.
  const toLogical = (e: PointerEvent | WheelEvent): [number, number] => {
    const r = cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    app.pointerDown(...toLogical(e));
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => app.pointerMove(...toLogical(e)));
  cv.addEventListener('pointerup', (e) => app.pointerUp(...toLogical(e)));
  cv.addEventListener('pointercancel', (e) => app.pointerUp(...toLogical(e)));
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    app.wheel(e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? H : 1));
  }, { passive: false });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  let active = true;
  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    const n = Number(key);
    if (n >= 1 && n <= SAMPLE_NAMES.length) {
      const next = new URLSearchParams(location.search);
      next.set('sample', SAMPLE_NAMES[n - 1] as string);
      location.search = next.toString();
    } else if (TAB_KEYS[key]) app.open(TAB_KEYS[key] as Tab);
    else if (key === 'n') sleep(model);
    else if (key === 'c') {
      active = !active;
      app.setActive(active);
      cv.style.filter = active ? '' : 'brightness(0.35)';
    }
  });

  const tab = q.get('tab');
  if (tab) app.open(tab as Tab);

  // The loop.
  let last = performance.now();
  let noteClock = 0;
  let noteN = 0;
  const frame = (t: number): void => {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    if (live) {
      noteClock += dt;
      tickModel(model, dt);
      if (noteClock > 9) {
        noteClock = 0;
        pushNote(model, noteN++);
      }
    }
    const drew = app.update(model, dt);
    for (const a of app.takeActions()) applyAction(model, a);
    if (drew) document.body.dataset.ready = '1';
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  (window as unknown as { __avian: unknown }).__avian = { app, model };
}

/** The in-game clock runs; likes roll in on today's posts (followers wait for the night). */
function tickModel(m: AvianModel, dt: number): void {
  m.now += dt;
  let changed = false;
  if (m.timeOfDay !== undefined) {
    const before = Math.floor(m.timeOfDay / 60);
    m.timeOfDay = Math.min(86399, m.timeOfDay + dt);
    if (Math.floor(m.timeOfDay / 60) !== before) changed = true;
  }
  for (const p of m.posts) {
    const age = m.now - p.postedAt;
    if (age < 120) {
      const rate = Math.exp(-age / 40) / 40;
      p.likes += 900 * rate * dt * 1.4;
      p.likes = Math.round(p.likes * 10) / 10;
      changed = true;
    }
  }
  for (const d of m.deals) {
    // Day-long deals wait for the night; older ones count down.
    if ((d.state === 'offer' || d.state === 'active') && d.days === undefined) {
      d.timeLeft = Math.max(0, d.timeLeft - dt);
      if (d.timeLeft === 0) d.state = 'missed';
      changed = true;
    }
  }
  if (changed) m.rev++;
}

/** N: a night passes. Today's posts bring their followers, deals move on a day, offers lapse, the phone wakes at 6:50. */
function sleep(m: AvianModel): void {
  const day = (m.day ?? 1) + 1;
  let followers = 0;
  let likes = 0;
  let posts = 0;
  for (const p of m.posts) {
    if (p.day !== undefined && p.day >= day - 1 && (p.followersGained ?? 0) === 0) {
      const gain = Math.round(40 + p.likes * 0.22);
      p.followersGained = gain;
      const more = Math.round(p.likes * 0.8);
      p.likes += more;
      followers += gain;
      likes += more;
      posts++;
    }
  }
  m.followers += followers;
  for (const d of m.deals) {
    if (d.state === 'offer') d.state = 'missed';
    else if (d.state === 'active' && d.days !== undefined) {
      d.days -= 1;
      if (d.days <= 0) d.state = 'missed';
    }
  }
  m.day = day;
  m.timeOfDay = 6 * 3600 + 50 * 60;
  m.now += 12 * 3600;
  m.overnight = { day, followers, likes, posts };
  m.notes = [...m.notes, { id: `night-${day}`, at: m.now, kind: 'followers', text: `${followers.toLocaleString('en-US')} new followers overnight` }];
  m.unread.home++;
  m.rev++;
}

const NOTES: [NoteView['kind'], string][] = [
  ['likes', 'Your latest post passed 200 likes'],
  ['comment', 'quiet.feeder: "is this an ad"'],
  ['comment', 'fern.notebook: "That eye contact"'],
  ['deal', 'Mossgate Feeders sent you an offer'],
  ['paid', 'Thimblewood Seed Co. paid you $520'],
];

function pushNote(m: AvianModel, i: number): void {
  const [kind, text] = NOTES[i % NOTES.length] as [NoteView['kind'], string];
  m.notes = [...m.notes, { id: `dev-${i}-${Math.floor(m.now)}`, at: m.now, kind, text }];
  if (kind === 'deal' || kind === 'paid') m.unread.deals++;
  else m.unread.home++;
  m.rev++;
}

function applyAction(m: AvianModel, a: AvianAction): void {
  switch (a.kind) {
    case 'post': {
      const p = m.roll.find((x) => x.id === a.photoId);
      if (!p || p.posted) return;
      p.posted = true;
      const lifeE = m.lifelist.find((e) => e.speciesId === p.speciesId);
      const lifer = !!lifeE && !lifeE.posted;
      if (lifeE) lifeE.posted = true;
      const name = isBirdName(p.birdLabel) ? p.birdLabel : undefined;
      const post: PostView = {
        id: `post-${p.id}`, handle: m.handle, name: m.displayName, mine: true, photoId: p.id, speciesId: p.speciesId,
        caption: a.caption, postedAt: m.now, likes: 0, followersGained: 0,
        comments: commentsFor({ speciesId: p.speciesId, stars: p.stars, tags: p.tags, lifer, name }, hashString(p.id), 2), tags: p.tags,
      };
      if (name) post.birdName = name;
      if (m.day !== undefined) {
        post.day = m.day;
        post.clock = m.timeOfDay;
      }
      // Any active deal it meets, or whose line it carries, makes it a paid partnership (the sim decides in the game).
      const sponsor = m.deals.find((d) => d.state === 'active' && (fitsDeal(d, p) || !!mandatedCaption(d)));
      if (sponsor) post.sponsored = sponsor.brand;
      m.posts = [post, ...m.posts];
      break;
    }
    case 'deletePhotoFromRoll':
      m.roll = m.roll.filter((x) => x.id !== a.photoId);
      break;
    case 'deal': {
      const d = m.deals.find((x) => x.id === a.dealId);
      if (!d) return;
      if (a.accept) {
        d.state = 'active';
        if (d.days === undefined) {
          d.timeLeft = 300;
          d.duration = 300;
        }
      } else m.deals = m.deals.filter((x) => x.id !== a.dealId);
      break;
    }
    case 'buy': {
      const it = m.shop.find((x) => x.id === a.itemId);
      if (!it || it.owned || m.money < it.price) return;
      m.money -= it.price;
      it.owned = true;
      if (it.bagPrice !== undefined) {
        it.bags = 1;
        it.portions = 25;
      }
      break;
    }
    case 'buyBag': {
      const it = m.shop.find((x) => x.id === a.seed);
      if (!it || !it.owned || m.money < (it.bagPrice ?? 0)) return;
      m.money -= it.bagPrice ?? 0;
      it.bags = (it.bags ?? 0) + 1;
      it.portions = (it.portions ?? 0) + 25;
      break;
    }
    case 'equipSeed':
      m.seedInHand = a.seed;
      break;
    case 'markRead':
      m.unread[a.tab] = 0;
      break;
  }
  for (const it of m.shop) it.affordable = m.money >= it.price;
  void SHOP_DEFS;
  m.rev++;
}

/** The paper desk and the drawn phone around the app's canvas. */
function drawDesk(c: HTMLCanvasElement, x: number, y: number, w: number, h: number, k: number, bare: boolean, name: string): void {
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(window.innerWidth * dpr);
  c.height = Math.round(window.innerHeight * dpr);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const grad = g.createRadialGradient(vw / 2, vh / 2, 50, vw / 2, vh / 2, Math.max(vw, vh) * 0.75);
  grad.addColorStop(0, '#f3ecdc');
  grad.addColorStop(1, '#e2d6bd');
  g.fillStyle = grad;
  g.fillRect(0, 0, vw, vh);
  // Paper tooth.
  let s = 7;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  g.fillStyle = 'rgba(110, 90, 60, 0.06)';
  for (let i = 0; i < (vw * vh) / 140; i++) g.fillRect(rnd() * vw, rnd() * vh, 1, 1);
  if (bare) return;
  // Phone body with a pencil edge.
  const bz = 13 * k;
  const r = 50 * k;
  const bx = x - bz;
  const by = y - bz;
  const bw = w + bz * 2;
  const bh = h + bz * 2;
  g.save();
  g.shadowColor = 'rgba(60, 45, 20, 0.35)';
  g.shadowBlur = 40 * k;
  g.shadowOffsetY = 18 * k;
  rr(g, bx, by, bw, bh, r);
  g.fillStyle = '#26282a';
  g.fill();
  g.restore();
  rr(g, bx, by, bw, bh, r);
  const body = g.createLinearGradient(bx, by, bx + bw, by + bh);
  body.addColorStop(0, '#3a3d40');
  body.addColorStop(0.5, '#1f2123');
  body.addColorStop(1, '#2f3134');
  g.fillStyle = body;
  g.fill();
  g.strokeStyle = 'rgba(30, 25, 20, 0.8)';
  g.lineWidth = 1.5;
  g.stroke();
  // Side keys.
  g.fillStyle = '#2b2d30';
  rr(g, bx - 3 * k, by + 170 * k, 4 * k, 60 * k, 2 * k);
  g.fill();
  rr(g, bx - 3 * k, by + 245 * k, 4 * k, 60 * k, 2 * k);
  g.fill();
  rr(g, bx + bw - 1 * k, by + 210 * k, 4 * k, 90 * k, 2 * k);
  g.fill();
  // Legend under the phone, in the app's own type.
  g.font = `600 13px "${FONT_TEXT}", sans-serif`;
  g.fillStyle = 'rgba(70, 60, 40, 0.75)';
  g.textAlign = 'center';
  g.fillText(`sample: ${name}   ·   keys 1–6 samples · H S P D F tabs · L lifelist · C camera · N sleep`, vw / 2, by + bh + 26);
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
