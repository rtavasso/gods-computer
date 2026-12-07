// Days (Riley's doc: decay and migration run on in-game days; followers
// arrive overnight). A day is the morning page (the journal, how you are,
// what came overnight), the yard (about ten minutes, dawn to dusk), the
// evening (post the day's photos, the evening page, naming), and the night,
// resolved at once: posts get their followers, sponsors write, trust fades
// for birds you haven't seen, and how you are moves toward what your live
// relationships with birds make it.
import { BIRDS, DAY, HAND, MOOD } from '../numbers.ts';
import { speciesById } from '../species.ts';
import { range, rand } from './rng.ts';
import { birdOnHand } from './birds.ts';
import { adNight, creditNight, dealsNight, feedNight, note, offerNote, refreshDealTimes } from './avian.ts';
import { nightOffers } from './sponsors.ts';
import { awayToday, labelOf, nightDecay, planDay } from './individuals.ts';
import { newDayLog, type BirdsState, type NightLog } from './state.ts';

/** You put everything down: the hand rests, the phone is lowered and put away, the yard empties. */
export function putDown(s: BirdsState): void {
  s.birds = [];
  s.incoming = [];
  const h = s.hand;
  if (h.pendingSeed) s.seedInHand = h.pendingSeed;
  h.pendingSeed = null;
  h.changing = 0;
  h.out = false;
  h.open = 0;
  h.x = h.y = h.fx = h.fy = h.dx = h.dy = h.ux = h.uy = h.vx = h.vy = 0;
  h.motion = 0;
  h.jerk = 0;
  h.strained = false;
  h.tremor = 0;
  h.sinceJerk = 999;
  h.breath = 0;
  h.breathHeld = 0;
  const p = s.phone;
  p.raising = 0;
  p.raiseHeld = 0;
  p.raiseRate = 0;
  p.raised = false;
  p.raise = 0;
  p.shake = 0;
  p.jolt = 0;
  p.sinceRaised = 0;
  p.burstLeft = 0;
  p.shutterHeld = false;
  p.cooldown = 0;
  p.turnSpeed = 0;
  p.look = 0;
  p.exposure = 0;
  p.frameYaw = 0;
  p.framePitch = 0;
  p.zoom = 1;
}

/** Out into the yard (the morning page's button). */
export function startDay(s: BirdsState): boolean {
  if (s.day.phase !== 'morning') return false;
  putDown(s);
  s.day = { n: s.day.n, phase: 'yard', t: 0 };
  planDay(s);
  s.today = newDayLog(s.mood.level);
  s.missed = [];
  s.hand.fatigue = 0;
  s.hand.twitchAt = s.t + range(s.rng, HAND.twitchMin, HAND.twitchMax);
  s.wind = { next: range(s.rng, HAND.gustMin * 0.5, HAND.gustMax), t: 0, dur: 0, peak: 0, dir: 0, strength: 0 };
  s.motionCamClock = 0;
  const firsts = BIRDS.firstArrivals;
  s.nextArrival = s.day.n === 1 && s.arrivals === 0 ? s.t + (firsts[0] ?? 4) : s.t + range(s.rng, 2.5, 7);
  refreshDealTimes(s);
  s.rev++;
  return true;
}

/** Back inside for the evening (the dusk note's button, or dusk itself). */
export function goInside(s: BirdsState): boolean {
  if (s.day.phase !== 'yard') return false;
  putDown(s);
  s.learned.inside++;
  s.day = { n: s.day.n, phase: 'evening', t: 0 };
  refreshDealTimes(s);
  s.rev++;
  return true;
}

/** The day's clock. In the yard, dusk sends you in once no bird is on or coming to your hand (or a little later regardless). */
export function stepDay(s: BirdsState, dt: number): boolean {
  s.day.t += dt;
  if (s.day.phase !== 'yard') return false;
  const before = Math.floor((s.day.t - dt) / 10);
  if (Math.floor(s.day.t / 10) !== before) {
    // the deal bars and the paper's light move on
    refreshDealTimes(s);
  }
  if (s.day.t < DAY.yardLen) return false;
  const busy = !!birdOnHand(s) || s.birds.some((b) => b.phase === 'approaching');
  if (!busy || s.day.t >= DAY.yardLen + DAY.duskGrace) return goInside(s);
  return false;
}

// ------------------------------------------------------------ how you are

/** The sum of your live relationships with birds (Riley's doc: wellbeing is that sum). */
export function relationships(s: BirdsState, day = s.day.n): number {
  let r = 0;
  for (const ind of Object.values(s.individuals)) {
    if (ind.bond === 'stranger') continue;
    const known = (ind.learned.seed ? 1 : 0) + (ind.learned.hour ? 1 : 0) + (ind.learned.quirk ? 1 : 0);
    const w = (ind.bond === 'named' ? MOOD.named : MOOD.familiar) + MOOD.known * known;
    const since = Math.max(0, day - ind.lastSeenDay - 1);
    const recency = ind.migrating ? 0.5 : Math.pow(MOOD.recencyDecay, since);
    r += w * (0.4 + 0.6 * ind.trust) * recency;
  }
  return r;
}

/** Where tonight's mood is heading: your relationships, and whether you showed up for the birds today. */
export function moodTarget(s: BirdsState): number {
  const R = relationships(s);
  let t = MOOD.floor + MOOD.span * (1 - Math.exp(-R / MOOD.scale));
  const t2 = s.today;
  if (t2.fed.length > 0) t += MOOD.showedUp;
  else {
    t += MOOD.noFeeding;
    // a day spent on the phone and the sponsors, not the birds, sinks it further
    if (t2.sponsored > 0 || t2.phoneTime > t2.handTime) t += MOOD.phoneOnly;
  }
  return Math.max(0.05, Math.min(0.97, t));
}

// ------------------------------------------------------------ the night

/** What today meant, for tomorrow's journal (words.ts turns these into lines). */
function dayEvents(s: BirdsState, decay: { fading: string[]; away: string[] }, back: string[]): string[] {
  const ev: string[] = [];
  const t = s.today;
  if (t.named[0]) ev.push(`named:${t.named[0]}`);
  const first = t.fed.find((f) => f.firstTime && f.indiv);
  if (first) ev.push(`first:${labelOf(s, first.indiv, first.species)}`);
  const rare = t.fed.find((f) => ['rare', 'epic', 'legendary'].includes(speciesById(f.species).rarity));
  if (rare) ev.push(`rare:${speciesById(rare.species).name}`);
  const named = t.fed.find((f) => f.indiv && s.individuals[f.indiv]?.bond === 'named' && !t.named.includes(s.individuals[f.indiv]!.name ?? ''));
  if (named) ev.push(`fedNamed:${s.individuals[named.indiv!]!.name}`);
  for (const b of back.slice(0, 1)) ev.push(`back:${b}`);
  for (const a of decay.away.slice(0, 1)) ev.push(`away:${a}`);
  for (const f of decay.fading.slice(0, 1)) ev.push(`fading:${f}`);
  if (t.fed.length === 0) {
    ev.push('nofeed');
    if (t.phoneTime > Math.max(60, t.handTime)) ev.push('phone');
  } else if (t.flushed > t.fed.length && t.flushed >= 3) ev.push('flushed');
  return ev;
}

/** Bed: the night resolves at once and the next morning begins. */
export function sleep(s: BirdsState): NightLog | null {
  if (s.day.phase === 'yard') goInside(s);
  if (s.day.phase !== 'evening') return null;
  putDown(s);
  const n = s.day.n;

  // posts get their night; too many ads cost a few followers
  const credited = creditNight(s);
  const lost = adNight(s);

  // deals: unanswered offers lapse, accepted ones past their last day are missed
  dealsNight(s);

  // the birds: trust fades for ones you haven't seen; some leave or come back for the season
  const decay = nightDecay(s);
  const back: string[] = [];
  for (const ind of Object.values(s.individuals)) {
    const next = awayToday(s, ind, n + 1);
    if (ind.migrating && !next && ind.bond !== 'stranger') back.push(labelOf(s, ind.id, ind.species));
  }

  // how you are
  const target = moodTarget(s);
  s.mood.level = Math.max(0, Math.min(1, s.mood.level + (target - s.mood.level) * MOOD.follow));

  const events = dayEvents(s, decay, back);

  // a new day
  s.day = { n: n + 1, phase: 'morning', t: 0 };
  for (const ind of Object.values(s.individuals)) ind.migrating = awayToday(s, ind);
  s.today = newDayLog(s.mood.level);

  // sponsors write overnight
  const offers = nightOffers(s, () => rand(s.rng));
  for (const d of offers) {
    s.deals.push(d);
    offerNote(s, d);
  }
  refreshDealTimes(s);
  feedNight(s);

  const log: NightLog = { day: n + 1, followers: Math.round(credited.followers - lost), likes: Math.round(credited.likes), posts: credited.posts, offers: offers.length, events };
  s.lastNight = log;
  if (credited.posts > 0) {
    const f = Math.round(credited.followers);
    note(s, 'followers', `Overnight: +${f} follower${f === 1 ? '' : 's'}, ${Math.round(credited.likes)} likes on ${credited.posts} post${credited.posts === 1 ? '' : 's'}`);
  }
  if (lost > 0) note(s, 'followers', `${lost} people unfollowed (too many ads)`);
  s.rev++;
  return log;
}
