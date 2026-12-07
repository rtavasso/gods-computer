// Balance runs for the bird game: simulated players hold the seed hand
// steady, raise the phone, shoot, post, take deals and shop, through the real
// sim for three simulated hours, with the headless photo estimate.
//
//   node --experimental-strip-types --no-warnings scripts/birds-balance.ts
//   ... --hours 3 --seeds 3 --json
//
// Prints when each player first did each thing (a seed, an item, a species)
// and followers and money over time, then checks the average player against
// the targets in docs/universes/birds.md. Exit code 1 when a target fails.
import {
  DEFAULT_ENV, applyAction, aimAt, birdPos, emptyInput, handReady, palmPos, speciesWeights, startGame, step, emptyEvents,
  postValue, type Bird, type BirdsState, type StepInput,
} from '../src/birds/sim/index.ts';
import { DT, AVIAN, DEALS } from '../src/birds/numbers.ts';
import { SPECIES, SEED_IDS, speciesById, type SeedId } from '../src/birds/species.ts';
import { SEEDS, seedById } from '../src/birds/seeds.ts';
import { ITEMS } from '../src/birds/shop.ts';

// ------------------------------------------------------------ players

export interface Skill {
  name: string;
  /** Seconds between seeing the hand and reacting. */
  reaction: number;
  /** Offset (cm) the player lets go before nudging back, and how far ahead (s) they read the motion. */
  deadband: number;
  lead: number;
  /** Chance per step of a wrong key while steering. */
  slip: number;
  /** Aim speed, radians per second, and the aim error accepted before shooting. */
  aimSpeed: number;
  aimTol: number;
  /** Fires once the shake is below this. */
  shakeMax: number;
  /** Rests the arm at this fatigue (when no bird is coming). */
  restAt: number;
  /** Seconds between checking the app (posts, deals, shop). */
  appEvery: number;
  /** Shoots birds on the perches for a lifer, with zoom. */
  perchShots: boolean;
}

export const SKILLS: Record<string, Skill> = {
  steady: { name: 'steady/quick', reaction: 0.15, deadband: 0.4, lead: 0.5, slip: 0.01, aimSpeed: 2.5, aimTol: 0.02, shakeMax: 0.25, restAt: 0.55, appEvery: 2, perchShots: true },
  average: { name: 'average', reaction: 0.3, deadband: 0.8, lead: 0.35, slip: 0.04, aimSpeed: 1.6, aimTol: 0.03, shakeMax: 0.15, restAt: 0.65, appEvery: 4, perchShots: true },
  poor: { name: 'poor', reaction: 0.5, deadband: 1.5, lead: 0.1, slip: 0.12, aimSpeed: 1.0, aimTol: 0.05, shakeMax: 0.1, restAt: 0.8, appEvery: 8, perchShots: false },
};

/** What the player buys, in order (seeds by id). */
const PLAN: readonly string[] = [
  'sunflower', 'gloves', 'stabilizer', 'nyjer', 'tube', 'silent', 'brace', 'mealworm', 'motioncam', 'burst',
  'pinecone', 'lens', 'bath', 'golden', 'house', 'fastshutter',
];

interface Firsts {
  [k: string]: number;
}

export interface RunResult {
  skill: string;
  seed: number;
  firsts: Firsts;
  timeline: { t: number; followers: number; money: number; species: number }[];
  stats: BirdsState['stats'] & { posts: number; dealsDone: number; dealsMissed: number };
  money: { deals: number; dealsDone: number; dealsMissed: number; offers: number; bags: number; fund: number };
  goldenTime: number;
}

class Player {
  readonly s: BirdsState;
  private hist: { x: number; y: number; vx: number; vy: number }[] = [];
  private shotsThisVisit = 0;
  private visitBird = -1;
  private lastApp = -99;
  private lastSeedPick = -99;
  private resting = false;
  private perchTarget = -1;
  private noBirdFor = 0;
  private rngState: number;
  firsts: Firsts = {};
  money = { deals: 0, dealsDone: 0, dealsMissed: 0, offers: 0, bags: 0, fund: 0 };
  private seenDeals = new Map<string, string>();

  readonly skill: Skill;

  constructor(skill: Skill, seed: number) {
    this.skill = skill;
    this.s = startGame(seed);
    this.rngState = (seed * 2654435761) >>> 0 || 1;
  }

  /** The player's own randomness (not the sim's). */
  private r(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private mark(key: string): void {
    if (!(key in this.firsts)) this.firsts[key] = this.s.t;
  }

  input(): StepInput {
    const s = this.s;
    const k = this.skill;
    const inp = emptyInput();
    const h = s.hand;

    // what you see, a moment late
    this.hist.push({ x: h.x, y: h.y, vx: h.vx, vy: h.vy });
    const lag = Math.round(k.reaction / DT);
    if (this.hist.length > lag + 1) this.hist.shift();
    const seen = this.hist[0]!;

    const onHand = s.birds.find((b) => b.phase === 'onHand') ?? null;
    const coming = s.birds.find((b) => b.phase === 'approaching') ?? null;
    const busy = !!(onHand || coming);

    // the arm: out, unless it needs a rest and nobody is coming
    if (!busy && h.fatigue > k.restAt) this.resting = true;
    if (this.resting && h.fatigue < 0.08) this.resting = false;
    inp.handOut = !this.resting;

    if (inp.handOut) {
      const ex = seen.x + k.lead * seen.vx;
      const ey = seen.y + k.lead * seen.vy;
      inp.steerX = Math.abs(ex) > k.deadband ? -Math.sign(ex) : 0;
      inp.steerY = Math.abs(ey) > k.deadband ? -Math.sign(ey) : 0;
      if (this.r() < k.slip) inp.steerX = this.r() < 0.5 ? -1 : 1;
      if (this.r() < k.slip) inp.steerY = this.r() < 0.5 ? -1 : 1;
    }

    // the phone
    let target: Bird | null = onHand ?? coming;
    if (k.perchShots && (!target || s.life[target.species]!.photographed)) {
      // a new species on a perch beats another of the regulars on the hand
      const lifer = s.birds.find((b) => b.phase === 'perched' && !s.life[b.species]!.photographed && (b.t > 3 || this.perchTarget === b.id || !busy));
      if (lifer && (lifer.t > 3 || this.perchTarget === lifer.id)) target = lifer;
    }
    this.perchTarget = target && target.phase === 'perched' ? target.id : -1;
    if (target) this.noBirdFor = 0;
    else this.noBirdFor += DT;
    inp.phoneRaised = !!target || (s.phone.raised && this.noBirdFor < 3);

    if (target && target.id !== this.visitBird) {
      this.visitBird = target.id;
      this.shotsThisVisit = 0;
    }

    if (s.phone.raise > 0) {
      let aimPoint: [number, number, number];
      if (target) {
        const p = birdPos(s, target, DEFAULT_ENV);
        aimPoint = [p[0], p[1] + 0.05, p[2]];
      } else {
        const p = palmPos(s);
        aimPoint = [p[0], p[1] + 0.05, p[2]];
      }
      const want = aimAt(aimPoint);
      const dy = want.yaw - s.phone.yaw;
      const dp = want.pitch - s.phone.pitch;
      const maxStep = k.aimSpeed * DT;
      inp.aimYaw = Math.max(-maxStep, Math.min(maxStep, dy));
      inp.aimPitch = Math.max(-maxStep, Math.min(maxStep, dp));
      inp.zoomTo = target && target.phase === 'perched' ? 2 : 1;
      const err = Math.hypot(dy, dp);
      const settled = s.phone.raise >= 1 && s.phone.shake <= k.shakeMax && s.phone.turnSpeed < 8 && err < k.aimTol;
      const visitShots = target?.phase === 'perched' ? 1 : s.owned.burst ? 2 : 3;
      const ready = target && (target.phase === 'onHand' || target.phase === 'perched') && settled && this.shotsThisVisit < visitShots;
      if (ready && s.phone.sinceShot > (s.owned.burst ? 0.8 : 1.1)) {
        inp.shutter = true;
        if (!s.phone.shutterHeld) this.shotsThisVisit++;
      } else if (s.owned.burst && s.phone.shutterHeld && s.phone.sinceShot < 0.4 && ready) {
        inp.shutter = true;
      }
    }
    return inp;
  }

  /** Check the app: deals, posting, the shop, the seed in hand. */
  app(): void {
    const s = this.s;
    const k = this.skill;
    if (s.t - this.lastApp < k.appEvery) return;
    this.lastApp = s.t;

    for (const d of s.deals) if (d.state === 'offer') applyAction(s, { kind: 'deal', dealId: d.id, accept: true });

    // post: a deal's ask first, then a lifer, then a good photo, never two inside the spam window
    if (s.t - s.lastPostAt >= AVIAN.spamWindow + 2) {
      const unposted = s.roll.filter((p) => !p.posted);
      const active = s.deals.filter((d) => d.state === 'active');
      const meets = (p: (typeof unposted)[number]) =>
        active.some((d) =>
          d.kind === 'stars3' ? p.stars >= 3
          : d.kind === 'handfed' ? p.tags.includes('HAND-FED')
          : d.kind === 'wings' ? p.tags.includes('WINGS OPEN')
          : d.kind === 'species' ? p.species === d.species
          : p.seed === d.seed && p.species !== null);
      let best: (typeof unposted)[number] | null = null;
      let bestV = 0;
      for (const p of unposted) {
        if (!p.species) continue;
        let v = postValue(s, p);
        if (meets(p)) v *= 10;
        if (v > bestV) {
          bestV = v;
          best = p;
        }
      }
      const lifer = best?.species ? !s.life[best.species]!.posted : false;
      const worth = best && (lifer || meets(best) || best.q > 0.4);
      if (best && worth) {
        applyAction(s, { kind: 'post', photoId: best.id, caption: '' });
        this.mark('post');
        if (best.species) this.mark(`posted:${best.species}`);
      }
    }

    // shop: the next thing on the plan, then keep the bag stocked
    for (const id of PLAN) {
      const isSeed = (SEED_IDS as readonly string[]).includes(id);
      const have = isSeed ? s.unlocked[id as SeedId] : s.owned[id];
      if (have) continue;
      const price = isSeed ? seedById(id as SeedId).unlock : ITEMS.find((i) => i.id === id)!.price;
      if (s.money >= price) {
        const r = applyAction(s, { kind: 'buy', itemId: id });
        if (r.ok) this.mark(`buy:${id}`);
      }
      break;
    }
    const inHand = s.seedInHand;
    if (inHand !== 'millet' && s.portions[inHand] < 4) {
      const bag = seedById(inHand).bag;
      const nextPlan = PLAN.find((id) => !((SEED_IDS as readonly string[]).includes(id) ? s.unlocked[id as SeedId] : s.owned[id]));
      const nextPrice = nextPlan ? ((SEED_IDS as readonly string[]).includes(nextPlan) ? seedById(nextPlan as SeedId).unlock : ITEMS.find((i) => i.id === nextPlan)!.price) : 0;
      // buy a bag unless it would delay the next big buy much
      if (s.money >= bag && (s.money - bag >= nextPrice * 0.5 || bag < nextPrice * 0.1)) {
        if (applyAction(s, { kind: 'buyBag', seed: inHand }).ok) this.money.bags += bag;
      }
    }

    // the seed: the one most likely to bring a bird worth posting
    if (s.t - this.lastSeedPick > 15 && !s.birds.some((b) => b.phase === 'onHand' || b.phase === 'approaching')) {
      this.lastSeedPick = s.t;
      let bestSeed: SeedId = 'millet';
      let bestU = -1;
      for (const id of SEED_IDS) {
        if (!s.unlocked[id]) continue;
        if (id !== 'millet' && s.portions[id] <= 0 && s.money < seedById(id).bag) continue;
        // players know the vagrant comes to golden blend in the end (the lifelist says so)
        const gt = s.goldenTime;
        s.goldenTime = 1e9;
        const w = speciesWeights(s, SEED_IDS.indexOf(id));
        s.goldenTime = gt;
        const tot = w.reduce((a, b) => a + b, 0);
        let u = 0;
        SPECIES.forEach((sp, i) => {
          const want = s.life[sp.id]!.posted ? 1 : 8;
          u += ((w[i] ?? 0) / tot) * sp.value * want;
        });
        u *= seedById(id).rate;
        // paid seed costs money per landing
        if (id !== 'millet') u -= seedById(id).bag / seedById(id).portions / 20;
        if (u > bestU) {
          bestU = u;
          bestSeed = id;
        }
      }
      if (bestSeed !== 'millet' && s.portions[bestSeed] <= 0 && applyAction(s, { kind: 'buyBag', seed: bestSeed }).ok) this.money.bags += seedById(bestSeed).bag;
      if (bestSeed !== s.seedInHand && !s.hand.pendingSeed) applyAction(s, { kind: 'equipSeed', seed: bestSeed });
    }
  }

  tick(): void {
    const s = this.s;
    const inp = this.input();
    const ev = step(s, inp, DEFAULT_ENV, emptyEvents());
    if (ev.landed.length) this.mark('onHand');
    for (const id of ev.arrived) {
      const b = s.birds.find((x) => x.id === id);
      if (b) this.mark(`seen:${b.species}`);
    }
    for (const id of ev.landed) {
      const b = s.birds.find((x) => x.id === id);
      if (b) this.mark(`hand:${b.species}`);
    }
    for (const id of ev.shots) {
      const p = s.roll.find((x) => x.id === id);
      if (p?.species) this.mark(`photo:${p.species}`);
    }
    if (s.deals.length) this.mark('deal');
    for (const d of s.deals) {
      const was = this.seenDeals.get(d.id);
      if (was === d.state) continue;
      this.seenDeals.set(d.id, d.state);
      if (!was) this.money.offers++;
      if (d.state === 'done') {
        this.money.dealsDone++;
        this.money.deals += d.pay;
      }
      if (d.state === 'missed') this.money.dealsMissed++;
    }
    this.money.fund = s.fundPaid;
    this.app();
    void handReady;
  }
}

export function runPlayer(skill: Skill, seed: number, hours: number): RunResult {
  const pl = new Player(skill, seed);
  const s = pl.s;
  const steps = Math.round((hours * 3600) / DT);
  const timeline: RunResult['timeline'] = [];
  const every = Math.round(600 / DT);
  for (let i = 0; i < steps; i++) {
    pl.tick();
    if ((i + 1) % every === 0) {
      timeline.push({ t: s.t, followers: Math.floor(s.followers), money: Math.floor(s.money), species: SPECIES.filter((sp) => s.life[sp.id]!.posted).length });
    }
  }
  return {
    skill: skill.name,
    seed,
    firsts: pl.firsts,
    timeline,
    stats: {
      ...s.stats,
      posts: s.posts.length,
      dealsDone: pl.money.dealsDone,
      dealsMissed: pl.money.dealsMissed,
    },
    money: pl.money,
    goldenTime: s.goldenTime,
  };
}

// ------------------------------------------------------------ targets

interface Target {
  key: string;
  label: string;
  /** Seconds; the average player's median must land in [lo, hi]. */
  lo: number;
  hi: number;
}

/** docs/universes/birds.md "Pacing", with a band around each. */
export const TARGETS: readonly Target[] = [
  { key: 'onHand', label: 'first bird on the hand', lo: 0, hi: 60 },
  { key: 'post', label: 'first post', lo: 0, hi: 120 },
  { key: 'deal', label: 'first brand deal', lo: 4 * 60, hi: 8 * 60 },
  { key: 'buy:sunflower', label: 'sunflower hearts', lo: 6 * 60, hi: 11 * 60 },
  { key: 'buy:nyjer', label: 'nyjer', lo: 15 * 60, hi: 26 * 60 },
  { key: 'buy:mealworm', label: 'mealworms', lo: 32 * 60, hi: 50 * 60 },
  { key: 'buy:motioncam', label: 'motion capture camera', lo: 38 * 60, hi: 55 * 60 },
  { key: 'buy:golden', label: 'golden blend', lo: 65 * 60, hi: 95 * 60 },
  { key: 'all', label: 'all 12 species posted', lo: 2.1 * 3600, hi: 3 * 3600 },
];

function median(xs: number[]): number {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (a.length === 0) return Infinity;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}

function fmt(t: number): string {
  if (!Number.isFinite(t)) return '—';
  if (t < 120) return `${t.toFixed(0)}s`;
  if (t < 7200) return `${(t / 60).toFixed(1)}m`;
  return `${(t / 3600).toFixed(2)}h`;
}

function allSpeciesAt(r: RunResult): number {
  const ts = SPECIES.map((sp) => r.firsts[`posted:${sp.id}`] ?? Infinity);
  return Math.max(...ts);
}

function main(): void {
  const args = process.argv.slice(2);
  const opt = (name: string, d: number) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? Number(args[i + 1]) : d;
  };
  const hours = opt('hours', 3);
  const nSeeds = opt('seeds', 6);
  const json = args.includes('--json');
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

  const results: Record<string, RunResult[]> = {};
  for (const [id, skill] of Object.entries(SKILLS)) {
    if (only && only !== id) continue;
    results[id] = [];
    for (let i = 0; i < nSeeds; i++) results[id]!.push(runPlayer(skill, 1000 + i * 77, hours));
  }

  const keys = [
    'onHand', 'post', 'deal',
    ...PLAN.map((id) => `buy:${id}`),
    ...SPECIES.map((sp) => `posted:${sp.id}`),
  ];
  const label = (k: string) => (k.startsWith('buy:') ? `buy ${k.slice(4)}` : k.startsWith('posted:') ? `post ${speciesById(k.slice(7)).name}` : k);
  const ids = Object.keys(results);
  console.log(`\nBirds balance: ${hours} h, ${nSeeds} seeds each, median first time\n`);
  console.log(['', ...ids.map((id) => SKILLS[id]!.name)].map((c, i) => (i === 0 ? c.padEnd(34) : c.padStart(14))).join(''));
  for (const k of keys) {
    const row = ids.map((id) => fmt(median(results[id]!.map((r) => r.firsts[k] ?? Infinity))));
    console.log([label(k).padEnd(34), ...row.map((c) => c.padStart(14))].join(''));
  }
  const allRow = ids.map((id) => fmt(median(results[id]!.map(allSpeciesAt))));
  console.log(['all 12 species posted'.padEnd(34), ...allRow.map((c) => c.padStart(14))].join(''));

  console.log('\nFollowers / money / species posted, every 10 minutes (median seed):');
  for (const id of ids) {
    const runs = results[id]!;
    const n = runs[0]!.timeline.length;
    const cells: string[] = [];
    for (let i = 0; i < n; i++) {
      const f = median(runs.map((r) => r.timeline[i]?.followers ?? 0));
      const m = median(runs.map((r) => r.timeline[i]?.money ?? 0));
      const sp = median(runs.map((r) => r.timeline[i]?.species ?? 0));
      cells.push(`${((i + 1) * 10).toString().padStart(3)}m ${Math.round(f)}f $${Math.round(m)} ${sp}sp`);
    }
    console.log(`  ${SKILLS[id]!.name}:`);
    for (let i = 0; i < cells.length; i += 3) console.log('    ' + cells.slice(i, i + 3).map((c) => c.padEnd(28)).join(''));
    const st = runs.map((r) => r.stats);
    console.log(`    per run: ${median(st.map((x) => x.landings))} landings, ${median(st.map((x) => x.shots))} shots, ${median(st.map((x) => x.posts))} posts, ${median(st.map((x) => x.flushed))} flushed, ${median(st.map((x) => x.jerks))} jerks, deals ${median(st.map((x) => x.dealsDone))} done / ${median(st.map((x) => x.dealsMissed))} missed`);
    const mo = runs.map((r) => r.money);
    console.log(`    money: ${median(mo.map((x) => x.offers))} offers, $${median(mo.map((x) => x.deals))} from deals, $${median(mo.map((x) => x.fund))} creator fund, $${median(mo.map((x) => x.bags))} on bags`);
  }

  let failed = 0;
  if (results.average) {
    console.log('\nTargets (average player, median):');
    for (const tg of TARGETS) {
      const v = tg.key === 'all' ? median(results.average.map(allSpeciesAt)) : median(results.average.map((r) => r.firsts[tg.key] ?? Infinity));
      const ok = v >= tg.lo && v <= tg.hi;
      if (!ok) failed++;
      console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${tg.label.padEnd(26)} ${fmt(v).padStart(8)}   target ${fmt(tg.lo)}–${fmt(tg.hi)}`);
    }
    // the great tit comes last
    const last = median(results.average.map((r) => r.firsts['posted:great-tit'] ?? Infinity));
    const others = median(results.average.map((r) => Math.max(...SPECIES.filter((sp) => sp.id !== 'great-tit').map((sp) => r.firsts[`posted:${sp.id}`] ?? Infinity))));
    const gtLast = last >= others;
    if (!gtLast) failed++;
    console.log(`  ${gtLast ? 'ok  ' : 'FAIL'} great tit posted last         ${fmt(last).padStart(8)}   others by ${fmt(others)}`);
  }
  if (json) console.log(JSON.stringify(results, null, 1));
  void DEALS;
  void SEEDS;
  process.exitCode = failed ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) main();
