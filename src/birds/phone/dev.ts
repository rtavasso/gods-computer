// birds.html?view=phone: the whole phone (home screen, Avian, Perchance) full
// size inside a drawn phone on a paper desk, with real pointer, wheel and
// swipe input and stand-in drawings, so it can be judged before the game
// wires it in.
//
// URL: ?sample=fresh|live|broke|evening|uninstalled (Perchance's model; Avian's
//      follows: &avian=<an Avian sample> overrides it)
//      ?app=home|avian|perchance (default avian, as in the game)
//      ?screen=cams|bets|cam:<id>|slip:<marketId>:<outcomeId> (Perchance's screen)
//      ?install=1 starts uninstalled and installs Perchance after two seconds
//      ?live=0 freezes the models (for screenshots); by default the clock runs
//      and the markets count down.
// Keys: 1-5 samples, H home, A Avian, P Perchance, C raise/lower the phone
//      (camera), S settle the open bets, I install or remove Perchance.

import { createFakeImages } from '../avian/fakeImages.ts';
import { loadAvianFonts } from '../avian/fonts.ts';
import type { AvianAction, AvianModel } from '../avian/model.ts';
import { SAMPLE_NAMES, sample, type SampleName } from '../avian/samples.ts';
import { FONT_TEXT } from '../avian/theme.ts';
import type { BetView, PerchanceAction, PerchanceModel, PhoneAppId } from '../contract.ts';
import { PERCHANCE_SAMPLES, perchanceSample, stakesFor, type PerchanceSampleName } from '../perchance/samples.ts';
import { createPhoneOs } from './os.ts';
import { H, W } from './home.ts';

/** The Avian sample that goes with each Perchance sample. */
const AVIAN_FOR: Record<PerchanceSampleName, SampleName> = {
  fresh: 'morning',
  live: 'sponsored',
  broke: 'late',
  evening: 'mid',
  uninstalled: 'early',
};

export function mountPhoneDev(root: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  const name = (PERCHANCE_SAMPLES as readonly string[]).includes(q.get('sample') ?? '') ? (q.get('sample') as PerchanceSampleName) : 'live';
  const avName = (SAMPLE_NAMES as readonly string[]).includes(q.get('avian') ?? '') ? (q.get('avian') as SampleName) : AVIAN_FOR[name];
  const live = q.get('live') !== '0';
  const pm: PerchanceModel = perchanceSample(name);
  const am: AvianModel = sample(avName);
  // One clock for the whole phone.
  am.timeOfDay = pm.timeOfDay;
  am.day = pm.day;
  am.rev++;
  const installLater = q.get('install') === '1';
  if (installLater) pm.installed = false;

  document.documentElement.style.cssText = 'height:100%;background:#ece3d0;';
  document.body.style.cssText = 'margin:0;height:100%;overflow:hidden;background:#ece3d0;touch-action:none;user-select:none;-webkit-user-select:none;';
  root.style.cssText = 'position:fixed;inset:0;';

  const desk = document.createElement('canvas');
  desk.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  root.appendChild(desk);

  const images = createFakeImages((id) => {
    const p = am.roll.find((x) => x.id === id);
    return p ? { speciesId: p.speciesId, stars: p.stars, tags: p.tags } : undefined;
  });

  const narrow = (): boolean => window.innerWidth < 560;
  const fitK = (): number => {
    if (narrow()) return Math.min(window.innerWidth / W, window.innerHeight / H);
    return Math.min((window.innerHeight - 56) / (H + 40), (window.innerWidth - 40) / (W + 40));
  };
  const dpr = window.devicePixelRatio || 1;
  const os = createPhoneOs({ images, scale: Math.min(3, Math.max(2, Math.ceil(dpr * fitK()))) });
  const cv = os.canvas as HTMLCanvasElement;
  cv.style.position = 'absolute';
  cv.style.touchAction = 'none';
  root.appendChild(cv);

  function layout(): void {
    const k = fitK();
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
    os.pointerDown(...toLogical(e));
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => os.pointerMove(...toLogical(e)));
  cv.addEventListener('pointerup', (e) => os.pointerUp(...toLogical(e)));
  cv.addEventListener('pointercancel', (e) => os.pointerUp(...toLogical(e)));
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    os.wheel(e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? H : 1));
  }, { passive: false });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  let active = true;
  let settleN = 0;
  window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    const n = Number(key);
    if (n >= 1 && n <= PERCHANCE_SAMPLES.length) {
      const next = new URLSearchParams(location.search);
      next.set('sample', PERCHANCE_SAMPLES[n - 1] as string);
      next.delete('avian');
      location.search = next.toString();
    } else if (key === 'h') os.open('home');
    else if (key === 'a') os.open('avian');
    else if (key === 'p') os.open('perchance');
    else if (key === 'c') {
      active = !active;
      os.setActive(active);
      cv.style.filter = active ? '' : 'brightness(0.35)';
    } else if (key === 's') settle(pm, settleN++);
    else if (key === 'i') {
      pm.installed = !pm.installed;
      pm.rev++;
    }
  });

  const screen = q.get('screen');
  if (screen) os.perchance.open(screen as Parameters<typeof os.perchance.open>[0]);
  const app = q.get('app');
  if (app === 'home' || app === 'avian' || app === 'perchance') os.open(app as PhoneAppId);

  // The loop.
  let last = performance.now();
  let clockT = 0;
  const frame = (t: number): void => {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    clockT += dt;
    if (installLater && !pm.installed && clockT > 2 && clockT - dt <= 2) {
      pm.installed = true;
      pm.rev++;
    }
    if (live) tick(am, pm, dt);
    const drew = os.update({ avian: am, perchance: pm }, dt);
    const acts = os.takeActions();
    for (const a of acts.avian) applyAvian(am, a);
    for (const a of acts.perchance) applyPerchance(pm, a);
    if (drew) document.body.dataset.ready = '1';
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  (window as unknown as { __phone: unknown }).__phone = { os, avian: am, perchance: pm, settle: () => settle(pm, settleN++) };
}

/** The in-game clock runs; open markets count down and close. */
function tick(am: AvianModel, pm: PerchanceModel, dt: number): void {
  const before = Math.floor(pm.timeOfDay / 60);
  pm.timeOfDay = Math.min(86399, pm.timeOfDay + dt);
  am.timeOfDay = pm.timeOfDay;
  if (Math.floor(pm.timeOfDay / 60) !== before) am.rev++;
  if (!pm.live) return;
  let changed = false;
  for (const c of pm.cams) {
    for (const m of c.markets) {
      if (m.state !== 'open') continue;
      const sec = Math.ceil(m.closesIn);
      m.closesIn = Math.max(0, m.closesIn - dt);
      if (m.closesIn === 0) m.state = 'closed';
      if (Math.ceil(m.closesIn) !== sec || m.state !== 'open') changed = true;
    }
  }
  // A new model only when a countdown's second (or the minute) turns, as the sim does.
  if (changed || Math.floor(pm.timeOfDay / 60) !== before) pm.rev++;
}

/** S: every open bet settles (alternately won and lost), as the sim would when the birds decide. */
function settle(pm: PerchanceModel, n: number): void {
  let i = n;
  for (const b of pm.bets) {
    if (b.state !== 'open') continue;
    const won = i++ % 2 === 0;
    b.state = won ? 'won' : 'lost';
    b.payout = won ? Math.round(b.stake * b.odds) : 0;
    if (won) {
      pm.money += b.payout;
      pm.returned += b.payout;
    }
    pm.unread++;
    for (const c of pm.cams) {
      const m = c.markets.find((x) => x.id === b.marketId);
      if (m) {
        m.state = 'settled';
        m.closesIn = 0;
        m.result = won ? b.pick : (m.outcomes.find((o) => o.id !== b.pick)?.id ?? null);
      }
    }
  }
  pm.stakes = stakesFor(pm.money);
  pm.rev++;
}

function applyPerchance(pm: PerchanceModel, a: PerchanceAction): void {
  if (a.kind === 'markRead') {
    pm.unread = 0;
    pm.rev++;
    return;
  }
  const cam = pm.cams.find((c) => c.markets.some((m) => m.id === a.marketId));
  const m = cam?.markets.find((x) => x.id === a.marketId);
  const o = m?.outcomes.find((x) => x.id === a.outcomeId);
  if (!cam || !m || !o || cam.mine || m.state !== 'open' || a.stake <= 0 || a.stake > pm.money) return;
  pm.money -= a.stake;
  pm.staked += a.stake;
  const b: BetView = {
    id: `dev-${pm.rev}-${pm.bets.length}`, marketId: m.id, camName: cam.name, title: m.title, pick: o.id, pickLabel: o.label,
    stake: a.stake, odds: o.odds, state: 'open', payout: 0, day: pm.day,
  };
  pm.bets = [b, ...pm.bets];
  pm.stakes = stakesFor(pm.money);
  pm.rev++;
}

function applyAvian(am: AvianModel, a: AvianAction): void {
  if (a.kind === 'markRead') {
    am.unread[a.tab] = 0;
    am.rev++;
  } else if (a.kind === 'equipSeed') {
    am.seedInHand = a.seed;
    am.rev++;
  }
}

/** The paper desk and the drawn phone around the screen's canvas. */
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
  let s = 7;
  const rnd = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  g.fillStyle = 'rgba(110, 90, 60, 0.06)';
  for (let i = 0; i < (vw * vh) / 140; i++) g.fillRect(rnd() * vw, rnd() * vh, 1, 1);
  if (bare) return;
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
  g.fillStyle = '#2b2d30';
  rr(g, bx - 3 * k, by + 170 * k, 4 * k, 60 * k, 2 * k);
  g.fill();
  rr(g, bx - 3 * k, by + 245 * k, 4 * k, 60 * k, 2 * k);
  g.fill();
  rr(g, bx + bw - 1 * k, by + 210 * k, 4 * k, 90 * k, 2 * k);
  g.fill();
  g.font = `600 13px "${FONT_TEXT}", sans-serif`;
  g.fillStyle = 'rgba(70, 60, 40, 0.75)';
  g.textAlign = 'center';
  g.fillText(`sample: ${name}   ·   keys 1–5 samples · H home · A Avian · P Perchance · S settle · I install · C camera`, vw / 2, by + bh + 26, vw - 20);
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
