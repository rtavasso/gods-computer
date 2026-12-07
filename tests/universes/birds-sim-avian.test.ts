// The bird game's simulation, the parts away from the hand: posting and what
// it earns, brand deals, the shop, time away, the save and the app's model.
import { afterEach, describe, expect, it } from 'vitest';
import {
  AWAY_MIN_SECONDS, MIGRATIONS, SAVE_KEY, SAVE_VERSION, applyAction, buildAvianModel, buy, buyBag, catchUp,
  createAvianModelBuilder, dealPay, dismissAway, emptyInput, equipSeed, followersFor, lockedReason, parse,
  postValue, serialize, startGame, step, type BirdsState, type Deal, type Photo, type StepInput,
} from '../../src/birds/sim/index.ts';
import { addPhoto, type PhotoScore } from '../../src/birds/sim/photo.ts';
import { creditPosts, openDeals, postPhoto, respondDeal, stepDeals } from '../../src/birds/sim/avian.ts';
import { AVIAN, BIRDS, DEALS, DT, HAND } from '../../src/birds/numbers.ts';
import { SPECIES, speciesById } from '../../src/birds/species.ts';
import { SEEDS } from '../../src/birds/seeds.ts';
import { ITEMS } from '../../src/birds/shop.ts';
import type { Stars } from '../../src/birds/avian/model.ts';

function run(s: BirdsState, seconds: number, inp: Partial<StepInput> = {}): void {
  const base = { ...emptyInput(), ...inp };
  for (let i = 0; i < Math.round(seconds / DT); i++) step(s, base);
}

/** A photo in the roll, as if just taken. */
function shoot(s: BirdsState, species: string | null, q = 0.6, tags: string[] = []): Photo {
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
  return addPhoto(s, score, {}).photo;
}

function json(x: unknown): string {
  return JSON.stringify(x);
}

describe('posting', () => {
  it('a first post of a species is worth three times a repeat, and repeats fade', () => {
    const s = startGame(1);
    const a = shoot(s, 'chickadee', 0.5);
    const sp = speciesById('chickadee');
    const expected = sp.value * (AVIAN.qualityBase + AVIAN.qualityGain * 0.25) * AVIAN.lifer;
    expect(postValue(s, a)).toBeCloseTo(expected, 9);
    const post = postPhoto(s, a.id, 'hi')!;
    expect(post.tags).toContain('LIFER');
    expect(s.life.chickadee!.posted).toBe(true);

    const b = shoot(s, 'chickadee', 0.5);
    const later = s.lastPostAt + AVIAN.spamWindow + 1;
    expect(postValue(s, b, later)).toBeCloseTo(expected / AVIAN.lifer / (1 + AVIAN.noveltyDecay), 9);
    s.t = later;
    const p2 = postPhoto(s, b.id, '')!;
    expect(p2.tags).not.toContain('LIFER');
    const c = shoot(s, 'chickadee', 0.5);
    expect(postValue(s, c, s.t + AVIAN.spamWindow + 1)).toBeCloseTo(expected / AVIAN.lifer / (1 + 2 * AVIAN.noveltyDecay), 9);
  });

  it('posting again within the spam window halves a post', () => {
    const s = startGame(2);
    postPhoto(s, shoot(s, 'junco').id, '');
    const p = shoot(s, 'house-sparrow', 0.7);
    const soon = postValue(s, p, s.lastPostAt + AVIAN.spamWindow - 1);
    const later = postValue(s, p, s.lastPostAt + AVIAN.spamWindow + 1);
    expect(soon).toBeCloseTo(later * AVIAN.spamFactor, 9);
  });

  it('quality counts as q², and a photo of leaves is worth almost nothing', () => {
    const s = startGame(3);
    s.lastPostAt = -1e9;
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
    const s = startGame(4);
    const p = shoot(s, 'junco');
    expect(applyAction(s, { kind: 'post', photoId: p.id, caption: '' }).ok).toBe(true);
    expect(applyAction(s, { kind: 'post', photoId: p.id, caption: '' }).ok).toBe(false);
    expect(applyAction(s, { kind: 'deletePhotoFromRoll', photoId: p.id }).ok).toBe(false);
    const q = shoot(s, 'junco');
    const r = applyAction(s, { kind: 'deletePhotoFromRoll', photoId: q.id });
    expect(r).toEqual({ ok: true, removedPhotos: [q.id] });
    expect(s.roll.some((x) => x.id === q.id)).toBe(false);
  });

  it('followers and likes arrive along their curve, then the post says how it did', () => {
    const s = startGame(5);
    const post = postPhoto(s, shoot(s, 'cardinal', 0.8).id, '')!;
    const f0 = s.followers;
    s.t = post.postedAt + AVIAN.curve;
    creditPosts(s);
    expect(post.creditedF).toBeCloseTo(post.followers * (1 - Math.exp(-1)), 6);
    expect(s.followers - f0).toBeCloseTo(post.creditedF, 6);
    s.t = post.postedAt + AVIAN.curve * 10;
    creditPosts(s);
    expect(post.creditedF).toBe(post.followers);
    expect(post.creditedL).toBe(post.likes);
    expect(s.notes[0]!.kind).toBe('likes');
  });

  it('the creator fund pays a dollar per thousand likes, once', () => {
    const s = startGame(6);
    s.likes = 2999;
    creditPosts(s);
    expect(s.money).toBe(2 * AVIAN.fundPerThousand);
    creditPosts(s);
    expect(s.money).toBe(2 * AVIAN.fundPerThousand);
  });
});

/** Step the deal clock forward in whole seconds. */
function dealsFor(s: BirdsState, seconds: number, each?: (s: BirdsState) => void): number {
  let missed = 0;
  for (let i = 0; i < seconds; i++) {
    s.t += 1;
    missed += stepDeals(s, 1);
    each?.(s);
  }
  return missed;
}

/** A photo that meets this deal. */
function photoFor(s: BirdsState, d: Deal): Photo {
  const p = shoot(s, d.species ?? 'chickadee', 0.9, ['HAND-FED', 'WINGS OPEN']);
  if (d.seed) p.seed = d.seed;
  return p;
}

describe('brand deals', () => {
  it('no deals before the minimum followers; the first offer comes soon after', () => {
    const s = startGame(7);
    s.life.junco!.seen = true;
    dealsFor(s, 600);
    expect(s.deals).toHaveLength(0);
    s.followers = DEALS.minFollowers;
    dealsFor(s, DEALS.firstAfter - 2);
    expect(s.deals).toHaveLength(0);
    dealsFor(s, 3);
    expect(s.deals).toHaveLength(1);
    const d = s.deals[0]!;
    expect(d.state).toBe('offer');
    expect(d.timeLeft).toBeGreaterThan(DEALS.offerLife - 2);
    if (d.kind !== 'species') expect(d.pay).toBe(dealPay(DEALS.difficulty[d.kind], s.followers));
    expect(s.notes[0]!.kind).toBe('deal');
  });

  it('accepting starts the clock, and a post that meets it pays', () => {
    const s = startGame(8);
    s.followers = 200;
    dealsFor(s, DEALS.firstAfter + 2);
    const d = s.deals[0]!;
    expect(applyAction(s, { kind: 'deal', dealId: d.id, accept: true }).ok).toBe(true);
    expect(d.state).toBe('active');
    expect(d.timeLeft).toBeGreaterThanOrEqual(DEALS.timeMin);
    expect(d.timeLeft).toBeLessThanOrEqual(DEALS.timeMax);
    // a photo that doesn't meet it doesn't pay
    const money = s.money;
    postPhoto(s, shoot(s, null, 0.1).id, '');
    expect(d.state).toBe('active');
    s.t += 100;
    const post = postPhoto(s, photoFor(s, d).id, '')!;
    expect(d.state).toBe('done');
    expect(post.dealId).toBe(d.id);
    expect(s.money).toBe(money + d.pay);
    expect(s.notes[0]!.kind).toBe('paid');
  });

  it('an accepted deal that runs out is missed; an offer left alone just goes', () => {
    const s = startGame(9);
    s.followers = 200;
    dealsFor(s, DEALS.firstAfter + 2);
    const d = s.deals[0]!;
    respondDeal(s, d.id, true);
    s.nextDealAt = 1e11; // no new offers for this test
    expect(dealsFor(s, Math.ceil(d.window) + 1)).toBe(1);
    expect(d.state).toBe('missed');

    const t = startGame(10);
    t.followers = 200;
    dealsFor(t, DEALS.firstAfter + 2);
    t.nextDealAt = 1e11;
    dealsFor(t, DEALS.offerLife + 1);
    expect(t.deals).toHaveLength(0);
  });

  it('declining removes the offer, and a deal can be answered once', () => {
    const s = startGame(11);
    s.followers = 200;
    dealsFor(s, DEALS.firstAfter + 2);
    const d = s.deals[0]!;
    expect(respondDeal(s, d.id, false)).toBe(true);
    expect(s.deals).toHaveLength(0);
    expect(applyAction(s, { kind: 'deal', dealId: d.id, accept: true }).ok).toBe(false);
  });

  it('never more than three open at once, and pay grows with followers', () => {
    const s = startGame(12);
    s.followers = 5000;
    let most = 0;
    dealsFor(s, 3 * 3600, (st) => {
      for (const d of st.deals) if (d.state === 'offer') respondDeal(st, d.id, true);
      most = Math.max(most, openDeals(st));
    });
    expect(most).toBe(DEALS.maxOpen);
    expect(s.deals.filter((d) => d.state === 'done' || d.state === 'missed').length).toBeLessThanOrEqual(8);
    expect(dealPay(1, 10_000)).toBeGreaterThan(dealPay(1, 100) * 10);
    expect(dealPay(1, 0)).toBeGreaterThanOrEqual(5);
  });

  it('asks only for birds you have seen and seeds you have bought', () => {
    const s = startGame(31);
    s.followers = 2000;
    s.life['house-sparrow']!.seen = true;
    const kinds = new Set<string>();
    dealsFor(s, 4 * 3600, (st) => {
      for (const d of st.deals) {
        if (d.state !== 'offer') continue;
        kinds.add(d.kind);
        if (d.kind === 'species') expect(d.species).toBe('house-sparrow');
        expect(d.kind).not.toBe('seed');
        respondDeal(st, d.id, false);
      }
    });
    expect(kinds.has('species')).toBe(true);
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

  it('changing seed at rest is instant; with the hand out it takes a moment', () => {
    const s = startGame(42);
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

  it('the number keys change seed only to one you have', () => {
    const s = startGame(44);
    step(s, { ...emptyInput(), seed: 'nyjer' });
    expect(s.seedInHand).toBe('millet');
    s.unlocked.nyjer = true;
    s.portions.nyjer = 25;
    step(s, { ...emptyInput(), seed: 'nyjer' });
    expect(s.seedInHand).toBe('nyjer'); // at rest: instant
    run(s, 1, { handOut: true });
    step(s, { ...emptyInput(), handOut: true, seed: 'millet' });
    expect(s.hand.pendingSeed).toBe('millet');
    expect(s.hand.changing).toBeGreaterThan(0);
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
    run(s, 20, { handOut: true });
    extra?.(s);
    return s;
  }

  it('without the motion camera birds still visit, but nothing is photographed', () => {
    const s = played(50);
    const roll = s.roll.length;
    const t0 = s.t;
    const r = catchUp(s, 3600);
    expect(r.seconds).toBe(3600);
    expect(s.t).toBeCloseTo(t0 + 3600, 6);
    expect(r.visits).toBeGreaterThan(10);
    expect(r.photos).toBe(0);
    expect(s.roll.length).toBe(roll);
    expect(SPECIES.filter((sp) => s.life[sp.id]!.seen).length).toBeGreaterThan(1);
    expect(s.birds).toHaveLength(0);
    expect(s.hand.out).toBe(false);
    expect(s.phone.raised).toBe(false);
    expect(s.away).toEqual(r);
    expect(s.notes[0]!.kind).toBe('away');
    dismissAway(s);
    expect(s.away).toBeNull();
  });

  it('with the motion camera on a feeder, the best twelve visits are photographed', () => {
    const s = played(51, (st) => {
      st.owned.tube = true;
      st.owned.motioncam = true;
    });
    const roll = s.roll.length;
    const t0 = s.t;
    const r = catchUp(s, 8 * 3600);
    expect(r.photos).toBe(12);
    const added = s.roll.slice(0, s.roll.length - roll);
    expect(added).toHaveLength(12);
    for (const p of added) {
      expect(p.motionCam).toBe(true);
      expect(p.tags).toContain('MOTION CAM');
      expect(p.shot.place).toMatch(/^perch:tube-/);
      expect(p.takenAt).toBeGreaterThanOrEqual(t0);
      expect(p.takenAt).toBeLessThanOrEqual(s.t);
    }
    // newest first in the roll
    for (let i = 1; i < added.length; i++) expect(added[i - 1]!.takenAt).toBeGreaterThanOrEqual(added[i]!.takenAt);
    expect(s.notes[0]!.text).toMatch(/12 motion cam photos/);
  });

  it('the motion camera with nothing to watch takes nothing', () => {
    const s = played(52, (st) => {
      st.owned.motioncam = true;
    });
    expect(catchUp(s, 3600).photos).toBe(0);
  });

  it('caps at twelve hours', () => {
    const s = played(53);
    const t0 = s.t;
    expect(catchUp(s, 48 * 3600).seconds).toBe(BIRDS.awayCap);
    expect(s.t).toBeCloseTo(t0 + BIRDS.awayCap, 6);
  });

  it('posts keep earning, deals keep counting down', () => {
    const s = played(54);
    const post = postPhoto(s, shoot(s, 'cardinal', 0.9).id, '')!;
    s.deals.push({ id: 'dx', brand: 'B', tagline: '', kind: 'stars3', species: null, seed: null, ask: '', pay: 10, state: 'active', timeLeft: 100, window: 300 , mods: []});
    s.nextDealAt = 1e11;
    const r = catchUp(s, 600);
    expect(post.creditedF).toBe(post.followers);
    expect(r.followers).toBeCloseTo(post.followers, 6);
    expect(r.dealsMissed).toBe(1);
    expect(s.deals.find((d) => d.id === 'dx')!.state).toBe('missed');
  });

  it('is deterministic, and the yard comes back to life', () => {
    const a = played(55, (st) => {
      st.owned.tube = true;
      st.owned.motioncam = true;
    });
    const b = JSON.parse(json(a)) as BirdsState;
    expect(json(catchUp(a, 5000))).toBe(json(catchUp(b, 5000)));
    expect(json(a)).toBe(json(b));
    run(a, 10, { handOut: true });
    expect(a.arrivals).toBeGreaterThan(b.arrivals);
    expect(AWAY_MIN_SECONDS).toBeGreaterThan(0);
  });
});

describe('the save', () => {
  afterEach(() => {
    delete MIGRATIONS[0];
  });

  it('writes to its own key, keeps no images, and reads back exactly', () => {
    expect(SAVE_KEY).toBe('gods-computer.birds');
    const s = startGame(60);
    run(s, 60, { handOut: true, phoneRaised: true, shutter: true });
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
    expect(parse(json({ version: 1, savedAt: 0, state: { nope: true } }))).toBeNull();
    const s = startGame(61);
    expect(parse(json({ version: SAVE_VERSION + 1, savedAt: 0, state: s }))).toBeNull();
  });

  it('runs migrations from older versions', () => {
    const s = startGame(62) as unknown as Record<string, unknown>;
    const old = { ...s, cash: 77 } as Record<string, unknown>;
    delete old.money;
    const file = json({ version: 0, savedAt: 5, state: old });
    expect(parse(file)).toBeNull(); // no migration from 0 yet
    MIGRATIONS[0] = (o) => {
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
    delete (s.life as Record<string, unknown>)['great-tit'];
    delete (s.ids as Record<string, unknown>).npc;
    delete (s.portions as Record<string, unknown>).golden;
    const f = parse(json({ version: 1, savedAt: 0, state: s }))!;
    expect(f.state.goldenTime).toBe(0);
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

  it('shows deals active first, then offers, then history', () => {
    const s = startGame(71);
    const d = (id: string, state: Deal['state'], timeLeft: number): Deal => ({ id, brand: id, tagline: '', kind: 'stars3', species: null, seed: null, ask: '', pay: 1, state, timeLeft, window: 300 , mods: []});
    s.deals = [d('done1', 'done', 0), d('offer1', 'offer', 50), d('act2', 'active', 200), d('missed1', 'missed', 0), d('act1', 'active', 100)];
    expect(buildAvianModel(s).deals.map((x) => x.id)).toEqual(['act1', 'act2', 'offer1', 'done1', 'missed1']);
  });

  it('comments come with likes, and my posts join the feed', () => {
    const s = startGame(72);
    s.followers = 500;
    const post = postPhoto(s, shoot(s, 'cardinal', 0.9).id, 'red')!;
    let m = buildAvianModel(s);
    expect(m.posts[0]!.comments).toHaveLength(0);
    expect(m.feed[0]!.id).toBe(post.id);
    s.t += AVIAN.curve * 10;
    creditPosts(s);
    m = buildAvianModel(s);
    expect(m.posts[0]!.likes).toBe(Math.floor(post.likes));
    expect(m.posts[0]!.comments.length).toBe(Math.min(AVIAN.commentMax, Math.floor(post.likes / AVIAN.likesPerComment)));
  });

  it('counts unread items until a tab is read', () => {
    const s = startGame(73);
    s.t = 10;
    s.feed.unshift({ id: 'fnew', seed: 1, species: 'junco', postedAt: 5, likes: 10 });
    s.followers = 100;
    dealsFor(s, DEALS.firstAfter + 2);
    let m = buildAvianModel(s);
    expect(m.unread.home).toBeGreaterThanOrEqual(1);
    expect(m.unread.deals).toBe(1);
    applyAction(s, { kind: 'markRead', tab: 'home' });
    applyAction(s, { kind: 'markRead', tab: 'deals' });
    m = buildAvianModel(s);
    expect(m.unread.home).toBe(0);
    expect(m.unread.deals).toBe(0);
  });

  it('the builder hands back the same model until something changes', () => {
    const s = startGame(74);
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
    // a cached model matches a fresh one
    expect(json(m3)).toBe(json(buildAvianModel(s)));
  });
});
