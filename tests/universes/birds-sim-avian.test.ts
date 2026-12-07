// The bird game's simulation, the parts away from the hand: posting and what
// it earns (a little through the day, most of it overnight), brand deals from
// recurring sponsors as handicaps, the shop, time away, the save and the
// app's model.
import { afterEach, describe, expect, it } from 'vitest';
import {
  AWAY_MIN_SECONDS, DEFAULT_ENV, MIGRATIONS, SAVE_KEY, SAVE_VERSION, SPONSORS, activeMods, applyAction, buildAvianModel, buy, buyBag, catchUp,
  createAvianModelBuilder, dealPayFor, dismissAway, emptyInput, ensurePool, equipSeed, followersFor, goInside, lockedReason, parse,
  postValue, serialize, sleep, startDay, startGame, step, type BirdsState, type Deal, type Photo, type StepInput,
} from '../../src/birds/sim/index.ts';
import { addPhoto, type PhotoScore } from '../../src/birds/sim/photo.ts';
import { adNight, creditPosts, openDeals, postPhoto, respondDeal } from '../../src/birds/sim/avian.ts';
import { makeOffer } from '../../src/birds/sim/sponsors.ts';
import { AVIAN, BONDS, DAY, DEALS, DT, HAND } from '../../src/birds/numbers.ts';
import { SPECIES, speciesById } from '../../src/birds/species.ts';
import { SEEDS } from '../../src/birds/seeds.ts';
import { ITEMS } from '../../src/birds/shop.ts';
import type { Stars } from '../../src/birds/avian/model.ts';

function run(s: BirdsState, seconds: number, inp: Partial<StepInput> = {}): void {
  const base = { ...emptyInput(), ...inp };
  for (let i = 0; i < Math.round(seconds / DT); i++) step(s, base, DEFAULT_ENV);
}

/** A photo in the roll, as if just taken. */
function shoot(s: BirdsState, species: string | null, q = 0.6, tags: string[] = [], indiv: string | null = null): Photo {
  const stars = Math.max(1, Math.min(5, Math.ceil(q * 5))) as Stars;
  const score: PhotoScore = {
    q,
    stars,
    main: species
      ? { birdId: 1, species, share: 0.2, cut: 0, cx: 0.5, cy: 0.5, headUp: true, eyeToward: true, wingsOpen: tags.includes('WINGS OPEN'), onHand: tags.includes('HAND-FED'), inFlight: false }
      : null,
    framing: 1,
    sharpness: 1,
    moment: 1,
    tags,
  };
  return addPhoto(s, score, { indiv }).photo;
}

/** One of the yard's birds, named. */
function namedBird(s: BirdsState, species = 'chickadee', name = 'Pip'): string {
  const ind = ensurePool(s, species)[0]!;
  Object.assign(s.individuals[ind.id]!, { bond: 'named', name, trust: 0.6, feedings: 6, lastSeenDay: s.day.n });
  return ind.id;
}

/** The evening, then bed: the night resolves and the next morning begins. */
function night(s: BirdsState): void {
  if (s.day.phase === 'morning') startDay(s);
  goInside(s);
  sleep(s);
}

function json(x: unknown): string {
  return JSON.stringify(x);
}

describe('posting', () => {
  it('a first post of a species is worth more than a repeat, and repeats fade', () => {
    const s = startGame(1);
    const a = shoot(s, 'chickadee', 0.5);
    const sp = speciesById('chickadee');
    const expected = sp.value * (AVIAN.qualityBase + AVIAN.qualityGain * 0.25) * AVIAN.lifer;
    expect(postValue(s, a)).toBeCloseTo(expected, 9);
    const post = postPhoto(s, a.id, 'hi')!;
    expect(post.tags).toContain('LIFER');
    expect(s.life.chickadee!.posted).toBe(true);
    const b = shoot(s, 'chickadee', 0.5);
    expect(postValue(s, b)).toBeCloseTo(expected / AVIAN.lifer / (1 + AVIAN.noveltyDecay), 9);
    expect(postPhoto(s, b.id, '')!.tags).not.toContain('LIFER');
    const c = shoot(s, 'chickadee', 0.5);
    expect(postValue(s, c)).toBeCloseTo(expected / AVIAN.lifer / (1 + 2 * AVIAN.noveltyDecay), 9);
  });

  it('a few posts a day land; past that, each further post that day is worth less', () => {
    const s = startGame(2);
    const first = postValue(s, shoot(s, null, 0.7));
    for (let i = 0; i < AVIAN.postsPerDay; i++) postPhoto(s, shoot(s, null, 0.7).id, '');
    expect(postValue(s, shoot(s, null, 0.7))).toBeCloseTo(first / (1 + AVIAN.overPost), 9);
    night(s);
    expect(postValue(s, shoot(s, null, 0.7))).toBeCloseTo(first, 9);
  });

  it('the audience knows your named birds: worth more, and they tire of them slower', () => {
    const s = startGame(3);
    const id = namedBird(s);
    s.life['chickadee']!.posted = true;
    s.life['junco']!.posted = true;
    const plain = postValue(s, shoot(s, 'junco', 0.6));
    const named = postValue(s, shoot(s, 'chickadee', 0.6, [], id));
    const plainChickadee = postValue(s, shoot(s, 'chickadee', 0.6));
    expect(named).toBeCloseTo(plainChickadee * AVIAN.namedBonus, 9);
    for (let i = 0; i < 2; i++) {
      postPhoto(s, shoot(s, 'junco', 0.6).id, '');
      postPhoto(s, shoot(s, 'chickadee', 0.6, [], id).id, '');
    }
    const plainTired = postValue(s, shoot(s, 'junco', 0.6)) / plain;
    const namedTired = postValue(s, shoot(s, 'chickadee', 0.6, [], id)) / named;
    expect(namedTired).toBeGreaterThan(plainTired);
  });

  it('quality counts as q², and a photo of leaves is worth almost nothing', () => {
    const s = startGame(4);
    const lo = postValue(s, shoot(s, 'junco', 0.2));
    const hi = postValue(s, shoot(s, 'junco', 1));
    expect(hi / lo).toBeCloseTo((AVIAN.qualityBase + AVIAN.qualityGain) / (AVIAN.qualityBase + AVIAN.qualityGain * 0.04), 6);
    expect(postValue(s, shoot(s, null, 1))).toBeCloseTo(AVIAN.leavesValue * (AVIAN.qualityBase + AVIAN.qualityGain), 9);
  });

  it('more followers bring more followers per post', () => {
    expect(followersFor(10, 0)).toBeCloseTo(10 * AVIAN.followerGain, 9);
    expect(followersFor(10, AVIAN.followerScale)).toBeCloseTo(10 * AVIAN.followerGain * 2 ** AVIAN.followerPow, 9);
  });

  it('a photo posts once, and a posted photo stays in the roll', () => {
    const s = startGame(5);
    const p = shoot(s, 'junco');
    expect(applyAction(s, { kind: 'post', photoId: p.id, caption: '' }).ok).toBe(true);
    expect(applyAction(s, { kind: 'post', photoId: p.id, caption: '' }).ok).toBe(false);
    expect(applyAction(s, { kind: 'deletePhotoFromRoll', photoId: p.id }).ok).toBe(false);
    const q = shoot(s, 'junco');
    expect(applyAction(s, { kind: 'deletePhotoFromRoll', photoId: q.id })).toEqual({ ok: true, removedPhotos: [q.id] });
    expect(s.roll.some((x) => x.id === q.id)).toBe(false);
  });

  it('likes trickle in through the day; the followers mostly land overnight', () => {
    const s = startGame(6);
    startDay(s);
    const post = postPhoto(s, shoot(s, 'cardinal', 0.8).id, '')!;
    expect(post.day).toBe(1);
    const f0 = s.followers;
    s.t = post.postedAt + AVIAN.curve;
    creditPosts(s);
    expect(post.creditedF).toBeCloseTo(post.followers * AVIAN.dayFollowers * (1 - Math.exp(-1)), 6);
    expect(post.creditedL).toBeCloseTo(post.likes * AVIAN.dayLikes * (1 - Math.exp(-1)), 6);
    expect(s.followers - f0).toBeCloseTo(post.creditedF, 6);
    const before = post.creditedF;
    night(s);
    expect(post.creditedF).toBe(post.followers);
    expect(post.creditedL).toBe(post.likes);
    expect(s.lastNight).toMatchObject({ day: 2, posts: 1, followers: Math.round(post.followers - before) });
    expect(s.notes[0]!.text).toMatch(/^Overnight: \+/);
    // the app says what last night brought, on the morning's day
    expect(buildAvianModel(s).overnight).toEqual({ day: 2, followers: s.lastNight!.followers, likes: s.lastNight!.likes, posts: 1 });
  });

  it('the creator fund pays per thousand likes, once', () => {
    const s = startGame(7);
    s.likes = 2999;
    creditPosts(s);
    expect(s.money).toBe(2 * AVIAN.fundPerThousand);
    creditPosts(s);
    expect(s.money).toBe(2 * AVIAN.fundPerThousand);
  });
});

/** A photo that meets this deal. */
function photoFor(s: BirdsState, d: Deal): Photo {
  const indiv = d.need === 'named' ? (d.indiv ?? namedBird(s)) : null;
  const species = d.species ?? (indiv ? s.individuals[indiv]!.species : 'chickadee');
  const p = shoot(s, species, 0.9, ['HAND-FED', 'WINGS OPEN'], indiv);
  if (d.seed) p.seed = d.seed;
  p.product = true;
  return p;
}

/** A game with this many followers, in the morning after a night (so sponsors have written). */
function famous(seed: number, followers: number): BirdsState {
  const s = startGame(seed);
  s.followers = followers;
  for (const sp of SPECIES.slice(0, 4)) s.life[sp.id]!.seen = true;
  night(s);
  return s;
}

describe('brand deals', () => {
  it('no sponsor writes below the minimum followers; at it, the first one writes that night', () => {
    const s = famous(10, DEALS.minFollowers - 1);
    expect(s.deals).toHaveLength(0);
    s.followers = DEALS.minFollowers;
    night(s);
    expect(s.deals.length).toBeGreaterThanOrEqual(1);
    const d = s.deals[0]!;
    expect(d).toMatchObject({ state: 'offer', round: 1, offeredDay: s.day.n });
    expect(SPONSORS.some((sp) => sp.id === d.sponsor)).toBe(true);
    expect(s.lastNight!.offers).toBe(s.deals.length);
    expect(s.notes.some((n) => n.kind === 'deal')).toBe(true);
  });

  it('accepting brings its handicaps into play; posts that meet it count, and the last one pays', () => {
    const s = famous(11, 400);
    const d = s.deals[0]!;
    expect(activeMods(s)).toHaveLength(0);
    expect(respondDeal(s, d.id, true)).toBe(true);
    expect(d.state).toBe('active');
    expect(d.endDay).toBe(s.day.n + d.window - 1);
    expect(activeMods(s).map((m) => m.kind)).toEqual(d.mods.map((m) => m.kind));
    const money = s.money;
    for (let i = 0; i < d.count; i++) {
      const post = postPhoto(s, photoFor(s, d).id, '')!;
      expect(post.dealId).toBe(d.id);
      expect(post.sponsor).toBe(d.brand);
      if (d.caption) expect(post.caption).toContain(d.caption);
    }
    expect(d.state).toBe('done');
    expect(s.money).toBe(money + d.pay);
    expect(activeMods(s)).toHaveLength(0);
  });

  it('an accepted deal past its last day is missed overnight; an offer left alone lapses, and that sponsor comes back', () => {
    const s = famous(12, 400);
    const [a] = s.deals;
    respondDeal(s, a!.id, true);
    for (let n = 0; n < a!.window; n++) night(s);
    expect(a!.state).toBe('missed');
    expect(s.notes.some((x) => /^Missed:/.test(x.text))).toBe(true);
    const offer = s.deals.find((x) => x.state === 'offer')!;
    const round = offer.round;
    night(s);
    expect(s.deals.includes(offer)).toBe(false);
    expect(s.sponsorRounds[offer.sponsor]).toBe(round - 1);
  });

  it('declining removes the offer for now; a deal is answered once; at most two run at once', () => {
    const s = famous(13, 5000);
    const offers = SPONSORS.slice(0, 3).map((sp) => makeOffer(s, sp));
    s.deals = offers;
    for (const d of offers) d.offeredDay = s.day.n;
    expect(respondDeal(s, offers[0]!.id, true)).toBe(true);
    expect(respondDeal(s, offers[0]!.id, false)).toBe(false);
    expect(respondDeal(s, offers[1]!.id, true)).toBe(true);
    expect(applyAction(s, { kind: 'deal', dealId: offers[2]!.id, accept: true })).toEqual({ ok: false, reason: `${DEALS.maxActive} deals are already running` });
    const round = s.sponsorRounds[offers[2]!.sponsor]!;
    expect(applyAction(s, { kind: 'deal', dealId: offers[2]!.id, accept: false }).ok).toBe(true);
    expect(s.deals.some((d) => d.id === offers[2]!.id)).toBe(false);
    expect(s.sponsorRounds[offers[2]!.sponsor]).toBe(round - 1);
    expect(openDeals(s)).toBe(2);
  });

  it('pay grows with followers, harder asks, heavier handicaps, later rounds and named birds', () => {
    const base = dealPayFor(500, 'stars3', 1, [], 1, null, false);
    expect(dealPayFor(5000, 'stars3', 1, [], 1, null, false)).toBeGreaterThan(base);
    expect(dealPayFor(500, 'wings', 1, [], 1, null, false)).toBeGreaterThan(base);
    expect(dealPayFor(500, 'stars3', 2, [], 1, null, false)).toBeGreaterThan(base);
    expect(dealPayFor(500, 'stars3', 1, [{ kind: 'watch', v: 1, text: '', brand: '' }], 1, null, false)).toBeGreaterThan(base);
    expect(dealPayFor(500, 'stars3', 1, [], 3, null, false)).toBeGreaterThan(base);
    expect(dealPayFor(500, 'stars3', 1, [], 1, null, true)).toBeGreaterThan(base);
  });

  it('a sponsor’s next deal asks more and pays more', () => {
    const s = famous(14, 2000);
    const sp = SPONSORS[0]!;
    s.sponsorRounds = {};
    const first = makeOffer(s, sp);
    const second = makeOffer(s, sp);
    expect([first.round, second.round]).toEqual([1, 2]);
    expect(second.pay).toBeGreaterThan(first.pay);
  });

  it('sponsored posts tire the audience: each is worth less, too many cost followers overnight, and a bird you know loses a little trust', () => {
    const s = famous(15, 1000);
    const d = s.deals[0]!;
    respondDeal(s, d.id, true);
    d.count = 10;
    const id = namedBird(s);
    const trust = s.individuals[id]!.trust;
    const p = photoFor(s, d);
    const fresh = postValue(s, p);
    s.adFatigue = 0.8;
    expect(postValue(s, p)).toBeCloseTo(fresh * (1 - AVIAN.adCut * 0.8), 9);
    s.adFatigue = 0;
    const q = shoot(s, 'chickadee', 0.9, ['HAND-FED', 'WINGS OPEN'], id);
    if (d.seed) q.seed = d.seed;
    q.product = true;
    postPhoto(s, q.id, '');
    expect(s.adFatigue).toBeCloseTo(AVIAN.adStep, 9);
    expect(s.individuals[id]!.trust).toBeCloseTo(trust - BONDS.sponsoredLoss, 9);
    s.adFatigue = 0.9;
    const f = s.followers;
    expect(adNight(s)).toBeGreaterThan(0);
    expect(s.followers).toBeLessThan(f);
  });
});

describe('the shop', () => {
  it('a seed unlocks once with its first bag, then sells by the bag', () => {
    const s = startGame(40);
    const sun = SEEDS[1]!;
    expect(buyBag(s, 'sunflower').reason).toBe('Unlock it first');
    expect(buy(s, 'sunflower').reason).toBe('Not enough money');
    s.money = sun.unlock + sun.bag;
    expect(buy(s, 'sunflower').ok).toBe(true);
    expect(s.unlocked.sunflower).toBe(true);
    expect(s.portions.sunflower).toBe(sun.portions);
    expect(buy(s, 'sunflower').reason).toBe('Already unlocked');
    expect(buyBag(s, 'sunflower').ok).toBe(true);
    expect(s.portions.sunflower).toBe(2 * sun.portions);
    expect(s.money).toBe(0);
    expect(buyBag(s, 'millet').ok).toBe(false);
  });

  it('the motion camera needs something to watch', () => {
    const s = startGame(41);
    s.money = 1e6;
    expect(lockedReason(s, 'motioncam')).toMatch(/feeder/);
    expect(buy(s, 'motioncam').ok).toBe(false);
    expect(buy(s, 'tube').ok).toBe(true);
    expect(lockedReason(s, 'motioncam')).toBeNull();
    expect(applyAction(s, { kind: 'buy', itemId: 'motioncam' }).ok).toBe(true);
    expect(s.owned.motioncam).toBe(true);
    expect(buy(s, 'motioncam').reason).toBe('Already owned');
    expect(buy(s, 'nonsense').ok).toBe(false);
  });

  it('putting a seed in the hand from Avian: at once at rest, a moment with the hand out', () => {
    const s = startGame(42);
    startDay(s);
    s.money = 100;
    buy(s, 'sunflower');
    expect(equipSeed(s, 'nyjer').reason).toBe('Unlock it first');
    expect(equipSeed(s, 'sunflower').ok).toBe(true);
    expect(s.seedInHand).toBe('sunflower');
    expect(equipSeed(s, 'millet').ok).toBe(true);
    run(s, 1, { handOut: true });
    expect(applyAction(s, { kind: 'equipSeed', seed: 'sunflower' }).ok).toBe(true);
    expect(s.seedInHand).toBe('millet');
    expect(s.hand.pendingSeed).toBe('sunflower');
    expect(buildAvianModel(s).seedInHand).toBe('sunflower');
    run(s, HAND.seedChange + 0.5, { handOut: true });
    expect(s.seedInHand).toBe('sunflower');
    expect(s.hand.pendingSeed).toBeNull();
  });

  it('an empty bag can’t be put in the hand', () => {
    const s = startGame(43);
    s.money = 100;
    buy(s, 'sunflower');
    s.portions.sunflower = 0;
    expect(equipSeed(s, 'sunflower').reason).toBe('The bag is empty');
  });
});

describe('time away', () => {
  function played(seed: number, extra?: (s: BirdsState) => void): BirdsState {
    const s = startGame(seed);
    startDay(s);
    run(s, 20, { handOut: true });
    extra?.(s);
    return s;
  }

  it('without the motion camera birds still visit, but nothing is photographed; dusk comes while you are away', () => {
    const s = played(50);
    const roll = s.roll.length;
    const t0 = s.t;
    const r = catchUp(s, 3600);
    expect(r.seconds).toBe(3600);
    expect(s.t).toBeCloseTo(t0 + 3600, 6);
    expect(r.visits).toBeGreaterThan(5);
    expect(r.photos).toBe(0);
    expect(r.nights).toBe(0);
    expect(s.roll.length).toBe(roll);
    expect(s.day.phase).toBe('evening');
    expect(s.birds).toHaveLength(0);
    expect(s.hand.out).toBe(false);
    expect(s.phone.raise).toBe(0);
    expect(s.away).toEqual(r);
    expect(s.notes[0]!.kind).toBe('away');
    dismissAway(s);
    expect(s.away).toBeNull();
  });

  it('with the motion camera on a feeder, the best visits are photographed, at most twelve', () => {
    const s = played(51, (st) => {
      st.owned.tube = true;
      st.owned.motioncam = true;
    });
    const roll = s.roll.length;
    const t0 = s.t;
    const r = catchUp(s, 3600);
    expect(r.photos).toBeGreaterThan(3);
    expect(r.photos).toBeLessThanOrEqual(12);
    const added = s.roll.slice(0, s.roll.length - roll);
    expect(added).toHaveLength(r.photos);
    for (const p of added) {
      expect(p.motionCam).toBe(true);
      expect(p.tags).toContain('MOTION CAM');
      expect(p.shot.place).toMatch(/^perch:tube-/);
      expect(p.takenAt).toBeGreaterThanOrEqual(t0);
      expect(p.takenAt).toBeLessThanOrEqual(s.t);
      expect(p.day).toBe(1);
    }
    for (let i = 1; i < added.length; i++) expect(added[i - 1]!.takenAt).toBeGreaterThanOrEqual(added[i]!.takenAt);
  });

  it('the motion camera with nothing to watch takes nothing', () => {
    const s = played(52, (st) => {
      st.owned.motioncam = true;
    });
    expect(catchUp(s, 3600).photos).toBe(0);
  });

  it('a long absence lets one night pass, never more', () => {
    const s = played(53);
    const t0 = s.t;
    const r = catchUp(s, 48 * 3600);
    expect(r.nights).toBe(1);
    expect(s.t).toBeCloseTo(t0 + 48 * 3600, 6);
    expect(s.day).toMatchObject({ n: 2, phase: 'morning' });
    expect(catchUp(s, DAY.sleepAway + 1).nights).toBe(0); // the morning page waits for you
  });

  it('posts earn and deals run out while you are away', () => {
    const s = played(54);
    const post = postPhoto(s, shoot(s, 'cardinal', 0.9).id, '')!;
    s.followers = 300;
    const d = makeOffer(s, SPONSORS[0]!);
    d.state = 'active';
    d.endDay = s.day.n;
    s.deals.push(d);
    const r = catchUp(s, DAY.sleepAway);
    expect(post.creditedF).toBe(post.followers);
    expect(r.followers).toBeGreaterThan(post.followers * 0.99);
    expect(r.dealsMissed).toBe(1);
    expect(d.state).toBe('missed');
  });

  it('is deterministic, and the yard comes back to life', () => {
    const a = played(55, (st) => {
      st.owned.tube = true;
      st.owned.motioncam = true;
    });
    const b = JSON.parse(json(a)) as BirdsState;
    expect(json(catchUp(a, 120))).toBe(json(catchUp(b, 120)));
    expect(json(a)).toBe(json(b));
    expect(a.day.phase).toBe('yard');
    run(a, 15, { handOut: true });
    expect(a.arrivals).toBeGreaterThan(b.arrivals);
    expect(AWAY_MIN_SECONDS).toBeGreaterThan(0);
  });
});

describe('the save', () => {
  afterEach(() => {
    delete MIGRATIONS[1];
  });

  it('writes to its own key, keeps no images, and reads back exactly', () => {
    expect(SAVE_KEY).toBe('gods-computer.birds');
    const s = startGame(60);
    startDay(s);
    run(s, 60, { handOut: true, raise: 1, shutter: true });
    postPhoto(s, shoot(s, 'junco').id, 'a junco');
    const text = serialize(s, 1234);
    expect(text).not.toMatch(/data:image|blob:/);
    const f = parse(text)!;
    expect(f.version).toBe(SAVE_VERSION);
    expect(f.savedAt).toBe(1234);
    expect(json(f.state)).toBe(json(s));
    // and plays on identically
    const a = JSON.parse(json(s)) as BirdsState;
    run(a, 30, { handOut: true });
    run(f.state, 30, { handOut: true });
    expect(json(f.state)).toBe(json(a));
  });

  it('turns away what isn’t a save, or comes from a newer build', () => {
    expect(parse(null)).toBeNull();
    expect(parse('')).toBeNull();
    expect(parse('not json')).toBeNull();
    expect(parse('{}')).toBeNull();
    expect(parse('[1,2]')).toBeNull();
    expect(parse(json({ version: SAVE_VERSION, savedAt: 0, state: { nope: true } }))).toBeNull();
    const s = startGame(61);
    expect(parse(json({ version: SAVE_VERSION + 1, savedAt: 0, state: s }))).toBeNull();
  });

  it('runs migrations from older versions, and refuses one it has no way up from', () => {
    const s = startGame(62) as unknown as Record<string, unknown>;
    const old = { ...s, cash: 77 } as Record<string, unknown>;
    delete old.money;
    const file = json({ version: SAVE_VERSION - 1, savedAt: 5, state: old });
    expect(parse(file)).toBeNull(); // the phase-1 beta's saves start over
    MIGRATIONS[SAVE_VERSION - 1] = (o) => {
      const r = { ...(o as Record<string, unknown>) };
      r.money = r.cash;
      delete r.cash;
      return r;
    };
    const f = parse(file)!;
    expect(f.version).toBe(SAVE_VERSION);
    expect(f.state.money).toBe(77);
    expect('cash' in f.state).toBe(false);
  });

  it('fills in what a newer build added', () => {
    const s = startGame(63) as unknown as Record<string, unknown>;
    delete s.goldenTime;
    delete s.adFatigue;
    delete (s.life as Record<string, unknown>)['great-tit'];
    delete (s.ids as Record<string, unknown>).npc;
    delete (s.portions as Record<string, unknown>).golden;
    const f = parse(json({ version: SAVE_VERSION, savedAt: 0, state: s }))!;
    expect(f.state.goldenTime).toBe(0);
    expect(f.state.adFatigue).toBe(0);
    expect(f.state.life['great-tit']).toEqual({ seen: false, photographed: false, posted: false, bestStars: 0, bestPhotoId: null });
    expect(f.state.ids.npc).toBe(1);
    expect(f.state.portions.golden).toBe(0);
  });
});

describe('the app’s model', () => {
  it('lists every seed and item, and all twelve birds', () => {
    const s = startGame(70);
    const m = buildAvianModel(s);
    expect(m.shop).toHaveLength(SEEDS.length + ITEMS.length);
    expect(m.shop.find((i) => i.id === 'motioncam')!.lockedReason).toMatch(/feeder/);
    expect(m.shop.find((i) => i.id === 'millet')!.owned).toBe(true);
    expect(m.lifelist.map((l) => l.speciesId)).toEqual(SPECIES.map((sp) => sp.id));
    expect(m.feed.length).toBeGreaterThan(0);
    expect(m.feed.every((p) => !p.mine)).toBe(true);
  });

  it('reads in game time: the day, the time of day, when deals start, and how tired the audience is', () => {
    const s = startGame(71);
    startDay(s);
    run(s, 30);
    s.adFatigue = 0.3;
    const m = buildAvianModel(s);
    expect(m.day).toBe(1);
    expect(m.timeOfDay).toBeGreaterThan(5 * 3600);
    expect(m.timeOfDay).toBeLessThan(10 * 3600);
    expect(m.dealsFrom).toBe(DEALS.minFollowers);
    expect(m.adFatigue).toBeCloseTo(0.3, 9);
    expect(m.overnight ?? null).toBeNull();
  });

  it('shows deals active first, then offers, then history, with their handicaps, round, days and caption', () => {
    const s = famous(72, 5000);
    const ds = SPONSORS.slice(0, 5).map((sp) => makeOffer(s, sp));
    const [a, b, c, d, e] = ds as [Deal, Deal, Deal, Deal, Deal];
    a.state = 'done';
    b.state = 'offer';
    c.state = 'active';
    c.endDay = s.day.n + 2;
    d.state = 'missed';
    e.state = 'active';
    e.endDay = s.day.n;
    s.deals = ds;
    const m = buildAvianModel(s);
    expect(m.deals.map((x) => x.id)).toEqual([e.id, c.id, b.id, a.id, d.id]);
    const v = m.deals[1]!;
    expect(v.mods).toEqual(c.mods.map((x) => ({ kind: x.kind, text: x.text })));
    expect(v.sponsorRound).toBe(c.round);
    expect(v.days).toBe(3);
    expect(m.deals[0]!.days).toBe(1);
    expect(m.deals[2]!.days).toBe(b.window);
    if (c.caption) expect(v.caption).toBe(c.caption);
  });

  it('my posts and photos carry the day, the clock, and the bird’s name; sponsored posts say whose', () => {
    const s = famous(73, 500);
    startDay(s);
    run(s, 10);
    const id = namedBird(s, 'junco', 'Ash');
    const photo = shoot(s, 'junco', 0.9, ['HAND-FED'], id);
    postPhoto(s, photo.id, 'Ash again');
    const m = buildAvianModel(s);
    const pv = m.posts[0]!;
    expect(pv).toMatchObject({ birdName: 'Ash', day: s.day.n });
    expect(pv.clock).toBeGreaterThan(5 * 3600);
    expect(m.roll.find((r) => r.id === photo.id)).toMatchObject({ birdLabel: 'Ash', indivId: id, day: s.day.n });
    const d = s.deals[0]!;
    respondDeal(s, d.id, true);
    postPhoto(s, photoFor(s, d).id, '');
    expect(buildAvianModel(s).posts[0]!.sponsored).toBe(d.brand);
  });

  it('comments come with likes, and my posts join the feed', () => {
    const s = startGame(74);
    s.followers = 500;
    const post = postPhoto(s, shoot(s, 'cardinal', 0.9).id, 'red')!;
    let m = buildAvianModel(s);
    expect(m.posts[0]!.comments).toHaveLength(0);
    expect(m.feed[0]!.id).toBe(post.id);
    night(s);
    m = buildAvianModel(s);
    expect(m.posts[0]!.likes).toBe(Math.floor(post.likes));
    expect(m.posts[0]!.comments.length).toBe(Math.min(AVIAN.commentMax, Math.floor(post.likes / AVIAN.likesPerComment)));
  });

  it('counts unread items until a tab is read', () => {
    const s = startGame(75);
    s.t = 10;
    s.feed.unshift({ id: 'fnew', seed: 1, species: 'junco', postedAt: 5, likes: 10 });
    s.followers = DEALS.minFollowers;
    night(s);
    let m = buildAvianModel(s);
    expect(m.unread.home).toBeGreaterThanOrEqual(1);
    expect(m.unread.deals).toBeGreaterThanOrEqual(1);
    applyAction(s, { kind: 'markRead', tab: 'home' });
    applyAction(s, { kind: 'markRead', tab: 'deals' });
    m = buildAvianModel(s);
    expect(m.unread.home).toBe(0);
    expect(m.unread.deals).toBe(0);
  });

  it('the builder hands back the same model until something changes', () => {
    const s = startGame(76);
    const b = createAvianModelBuilder();
    const m1 = b.build(s);
    s.t += 1;
    const m2 = b.build(s);
    expect(m2).toBe(m1);
    expect(m2.now).toBe(s.t);
    s.money += 5;
    s.rev++;
    const m3 = b.build(s);
    expect(m3).not.toBe(m1);
    expect(m3.money).toBe(5);
    expect(json(m3)).toBe(json(buildAvianModel(s)));
  });
});
