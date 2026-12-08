// Perchance, the betting app (step 6, docs/universes/birds.md "Perchance,
// the betting app"; Riley's doc: bets are about birds, for example which
// species turns up at a public feeder cam today, so field knowledge gives an
// edge; the phone costs attention).
//
// Each cam's day is simulated at dawn from the true odds (how common a bird
// is, what the feeder is stocked with, the cam's setting, who is away for the
// season, the weather) and revealed as the yard's clock runs. The markets are
// priced the way the crowd sees them: by how common each bird is around that
// kind of place, never by the stock, the weather or the season. Knowing which
// bird eats what, and who's away, beats the odds; betting on names doesn't.
//
// Perchance has its own random stream (s.perchance.rng), so installing it
// never changes how the yard plays. Every number PROVISIONAL (numbers.ts).
import { BIRDS, BONDS, DAY, PERCHANCE } from '../numbers.ts';
import { SPECIES, SEED_IDS, placeWeight, speciesById, type SeedId, type Species } from '../species.ts';
import { CAMS, MY_CAM, WEATHER, camById, type CamDef } from '../cams.ts';
import {
  PLACE_IDS, type BetView, type CamView, type MarketView, type OutcomeView, type PerchanceAction, type PerchanceModel,
} from '../contract.ts';
import { chance, expo, hash01, int, pickWeighted, range } from './rng.ts';
import { clockOf } from './clock.ts';
import { awayToday } from './individuals.ts';
import { isOpen, ownCamIncome } from './sanctuary.ts';
import { rarityWeight, speciesWeights } from './birds.ts';
import { startDay } from './days.ts';
import { makePerchanceDeal } from './sponsors.ts';
import { offerNote, respondDeal } from './avian.ts';
import type { Bet, BirdsState, CamState, MarketState, PerchanceState } from './state.ts';

const DUSK = DAY.yardLen;
/** No event left today (finite, so it saves as a number). */
const NEVER = 1e9;

// ------------------------------------------------------------ the cams' clock

/**
 * Where the cams' day is, in yard seconds: 0 on the morning page, the yard's
 * clock through the yard, dusk after it. An office day keeps them at dawn
 * until the night (its bets settle that night).
 */
export function camTime(s: BirdsState): number {
  const d = s.day;
  if (d.phase === 'morning') return 0;
  if (d.phase === 'yard') return Math.min(DUSK, d.t);
  if (d.where === 'office' && d.phase === 'evening') return 0;
  return DUSK;
}

/** The yard day is under way (markets move only then). */
export function camsLive(s: BirdsState): boolean {
  return s.day.phase === 'yard' && s.day.t < DUSK;
}

// ------------------------------------------------------------ who comes, truly and as the crowd sees it

/** How much a species lives around a cam: its setting × the species' own weight in each place. */
export function presence(cam: CamDef, sp: Species): number {
  let w = 0;
  for (const pl of PLACE_IDS) w += (cam.setting[pl] ?? 0) * placeWeight(sp, pl);
  return w;
}

/** A seasonal species away on this day: judged by your own birds of that kind (all away), else by its kind's timing. */
export function speciesAway(s: BirdsState, sp: Species, day: number): boolean {
  if (sp.migrant !== 'seasonal') return false;
  const mine = Object.values(s.individuals).filter((i) => i.species === sp.id);
  if (mine.length > 0) return mine.every((i) => awayToday(s, i, day));
  const phase = Math.floor(hash01(SPECIES.indexOf(sp) + 1, 0x5ea50) * BONDS.migrateCycle);
  return (day + phase) % BONDS.migrateCycle < BONDS.migrateAway;
}

/** How likely each species (SPECIES order) is to be a visitor at this cam today, truly. */
export function trueWeights(s: BirdsState, cam: CamDef, seed: SeedId, day: number): number[] {
  const k = SEED_IDS.indexOf(seed);
  // your own yard's cam gets your yard's birds (its items, its migrants)
  if (cam.id === MY_CAM.id) return speciesWeights(s, k, 'yard');
  return SPECIES.map((sp) => {
    const pres = presence(cam, sp);
    if (pres <= 0 || speciesAway(s, sp, day)) return 0;
    return rarityWeight(sp) * Math.max(BIRDS.seedFloor, sp.seeds[k] ?? 0) * pres;
  });
}

/** How the crowd weighs each species at this cam: how common it is around that kind of place, a little of what it's stocked with (never the season). */
export function crowdWeights(cam: CamDef, seed: SeedId, crowdSeed: number = PERCHANCE.crowdSeed): number[] {
  const k = SEED_IDS.indexOf(seed);
  return SPECIES.map((sp) => rarityWeight(sp) * presence(cam, sp) * (1 - crowdSeed + crowdSeed * Math.max(BIRDS.seedFloor, sp.seeds[k] ?? 0)));
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Decimal odds for a probability: 1 / (p × margin), clamped. */
export function oddsFor(p: number): number {
  if (!(p > 0)) return PERCHANCE.oddsMax;
  return Math.max(PERCHANCE.oddsMin, Math.min(PERCHANCE.oddsMax, round2(1 / (p * PERCHANCE.margin))));
}

/** Chance a bird with share p of the visits shows at least once in n visits. */
function showsP(p: number, n: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), n);
}

// ------------------------------------------------------------ a cam's day

function camDefs(s: BirdsState): CamDef[] {
  return isOpen(s, 'cam') ? [...CAMS, MY_CAM] : [...CAMS];
}

function simulateVisits(s: BirdsState, def: CamDef, seed: SeedId, weather: number, day: number): CamState['visits'] {
  const p = s.perchance;
  const w = trueWeights(s, def, seed, day);
  const rate = PERCHANCE.visitRate * (WEATHER[weather]?.rate ?? 1);
  const visits: CamState['visits'] = [];
  let t = range(p.rng, PERCHANCE.firstOpen, PERCHANCE.firstBy);
  while (t < DUSK) {
    const sp = pickWeighted(p.rng, SPECIES, w);
    if (!sp) break;
    visits.push({ at: Math.round(t * 10) / 10, species: sp.id });
    t += expo(p.rng, rate);
  }
  return visits;
}

function makeMarkets(s: BirdsState, def: CamDef, seed: SeedId, day: number): MarketState[] {
  const p = s.perchance;
  const cw = crowdWeights(def, seed);
  const total = cw.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const order = SPECIES.map((_, i) => i).filter((i) => (cw[i] ?? 0) > 0);
  order.sort((a, b) => (cw[b] ?? 0) - (cw[a] ?? 0) || a - b);
  const top = order.slice(0, PERCHANCE.firstOutcomes);
  let inTop = 0;
  const outcomes: MarketState['outcomes'] = top.map((i) => {
    const q = (cw[i] ?? 0) / total;
    inTop += q;
    return { id: SPECIES[i]!.id, odds: oddsFor(q) };
  });
  if (order.length > top.length) outcomes.push({ id: 'other', odds: oddsFor(1 - inTop) });
  const markets: MarketState[] = [
    { id: `${day}:${def.id}:first`, kind: 'first', species: null, outcomes, result: null, closedAt: -1, settledAt: -1 },
  ];
  // Will-it-show: an uncommon or rarer bird the crowd thinks lives around here
  const cands = order.filter((i) => SPECIES[i]!.rarity !== 'common');
  const pick = pickWeighted(p.rng, cands, cands.map((i) => cw[i] ?? 0));
  if (pick !== null) {
    const yes = showsP((cw[pick] ?? 0) / total, PERCHANCE.crowdVisits);
    markets.push({
      id: `${day}:${def.id}:shows`, kind: 'shows', species: SPECIES[pick]!.id,
      outcomes: [{ id: 'yes', odds: oddsFor(yes) }, { id: 'no', odds: oddsFor(1 - yes) }],
      result: null, closedAt: -1, settledAt: -1,
    });
  }
  return markets;
}

function newCamDay(s: BirdsState): void {
  const p = s.perchance;
  const day = s.day.n;
  const cams: CamState[] = [];
  for (const def of camDefs(s)) {
    const prev = p.cams.find((c) => c.id === def.id);
    const history = prev ? [...(prev.visits[0] ? [prev.visits[0].species] : []), ...prev.history].slice(0, PERCHANCE.historyKept) : [];
    let seed = (prev?.seed ?? def.stock[0] ?? 'millet') as SeedId;
    if (prev && def.stock.length > 1 && chance(p.rng, 1 / PERCHANCE.restockEvery)) {
      const others = def.stock.filter((x) => x !== seed);
      seed = others[int(p.rng, others.length)] ?? seed;
    }
    const weather = int(p.rng, WEATHER.length);
    const visits = simulateVisits(s, def, seed, weather, day);
    cams.push({ id: def.id, seed, weather, visits, history, markets: makeMarkets(s, def, seed, day) });
  }
  p.cams = cams;
  p.day = day;
  p.next = 0;
  s.rev++;
}

/** Perchance installs itself (the phone's home screen shows it from now on). */
export function installPerchance(s: BirdsState): void {
  const p = s.perchance;
  if (p.installed) return;
  p.installed = true;
  p.installedDay = s.day.n;
  s.rev++;
}

/** The morning: Perchance installs itself the morning after you first had the money (or on its day), and the cams start a new day. */
export function perchanceMorning(s: BirdsState): void {
  const p = s.perchance;
  if (!p.installed) {
    if (!p.due && s.day.n < PERCHANCE.installDay) return;
    installPerchance(s);
  }
  newCamDay(s);
}

// ------------------------------------------------------------ the day running

function closeAt(m: MarketState): number {
  return m.kind === 'first' ? PERCHANCE.firstClose : PERCHANCE.showsClose;
}

/** A market's state at cam time t. */
export function marketState(m: MarketState, t: number): 'open' | 'closed' | 'settled' {
  if (m.result !== null) return 'settled';
  if (m.closedAt >= 0 || t >= closeAt(m)) return 'closed';
  return 'open';
}

function addNet(p: PerchanceState, day: number, delta: number): void {
  let e = p.net.find((x) => x.day === day);
  if (!e) {
    e = { day, net: 0 };
    p.net.push(e);
    p.net.sort((a, b) => a.day - b.day);
    while (p.net.length > PERCHANCE.historyKept) p.net.shift();
  }
  e.net += delta;
}

function settle(s: BirdsState, m: MarketState, result: string, at: number): void {
  const p = s.perchance;
  m.result = result;
  m.settledAt = at;
  if (m.closedAt < 0) m.closedAt = at;
  for (const b of p.bets) {
    if (b.marketId !== m.id || b.state !== 'open') continue;
    const won = b.outcome === result;
    b.state = won ? 'won' : 'lost';
    b.payout = won ? Math.round(b.stake * b.odds) : 0;
    b.seq = ++p.seq;
    if (won) {
      s.money += b.payout;
      p.returned += b.payout;
      addNet(p, b.day, b.payout);
    }
  }
  s.rev++;
}

/** Runs the cams' day up to cam time t: closes, settles (winnings land at once), and finds the next event. */
function advance(s: BirdsState, t: number): void {
  const p = s.perchance;
  let next = NEVER;
  const soon = (x: number) => {
    if (x > t && x < next) next = x;
  };
  for (const cam of p.cams) {
    for (const v of cam.visits) {
      soon(v.at);
      soon(v.at + PERCHANCE.visitStay);
    }
    for (const m of cam.markets) {
      if (m.result !== null) continue;
      if (m.closedAt < 0 && t >= closeAt(m)) m.closedAt = closeAt(m);
      if (m.kind === 'first') {
        const v = cam.visits[0];
        if (v && t >= v.at) settle(s, m, m.outcomes.some((o) => o.id === v.species) ? v.species : 'other', v.at);
        else {
          soon(closeAt(m));
          if (v) soon(v.at);
        }
      } else {
        const v = cam.visits.find((x) => x.species === m.species);
        if (v && t >= v.at) settle(s, m, 'yes', v.at);
        else if (t >= DUSK) settle(s, m, 'no', DUSK);
        else {
          soon(closeAt(m));
          soon(v ? v.at : DUSK);
        }
      }
    }
  }
  p.next = next;
  s.rev++;
}

/** Every step once installed: a compare until the cams' next event. */
export function stepPerchance(s: BirdsState): void {
  const p = s.perchance;
  if (p.cams.length === 0) return;
  const t = camTime(s);
  if (t < p.next) return;
  advance(s, t);
}

/** The night: whatever is still open settles at dusk; the morning page reads what settled today. */
export function perchanceNight(s: BirdsState): void {
  const p = s.perchance;
  if (!p.installed || p.cams.length === 0) {
    p.lastNight = null;
    return;
  }
  advance(s, DUSK);
  let won = 0;
  let lost = 0;
  let net = 0;
  for (const b of p.bets) {
    if (b.day !== p.day || b.state === 'open') continue;
    if (b.state === 'won') won++;
    else lost++;
    net += b.payout - b.stake;
  }
  p.lastNight = won + lost > 0 ? { won, lost, net } : null;
}

/** Dollars won minus staked on Perchance over the last `days` days (today included). */
export function perchanceNet(s: BirdsState, days: number, today = s.day.n): number {
  let n = 0;
  for (const e of s.perchance.net) if (e.day > today - days && e.day <= today) n += e.net;
  return n;
}

// ------------------------------------------------------------ betting

function findMarket(s: BirdsState, marketId: string): { cam: CamState; m: MarketState } | null {
  for (const cam of s.perchance.cams) {
    const m = cam.markets.find((x) => x.id === marketId);
    if (m) return { cam, m };
  }
  return null;
}

/** Why a bet can't be placed now (null: it can). */
export function betReason(s: BirdsState, marketId: string, outcomeId: string, stake: number): string | null {
  const p = s.perchance;
  if (!p.installed) return 'Perchance isn’t on your phone yet';
  const f = findMarket(s, marketId);
  if (!f) return 'No such market';
  if (f.cam.id === MY_CAM.id) return 'You can’t bet on your own cam';
  if (marketState(f.m, camTime(s)) !== 'open') return 'Betting has closed';
  if (!f.m.outcomes.some((o) => o.id === outcomeId)) return 'No such outcome';
  if (!Number.isFinite(stake) || Math.floor(stake) < 1) return 'Pick a stake';
  if (Math.floor(stake) > Math.floor(s.money)) return 'Not enough money';
  return null;
}

/** Places a bet: the stake leaves your money at once (no debt). */
export function placeBet(s: BirdsState, marketId: string, outcomeId: string, stakeIn: number): boolean {
  if (betReason(s, marketId, outcomeId, stakeIn) !== null) return false;
  const p = s.perchance;
  const { cam, m } = findMarket(s, marketId)!;
  const stake = Math.floor(stakeIn);
  const odds = m.outcomes.find((o) => o.id === outcomeId)!.odds;
  s.money -= stake;
  p.staked += stake;
  addNet(p, p.day, -stake);
  p.bets.unshift({ id: `b${p.nextBet++}`, marketId, camId: cam.id, outcome: outcomeId, stake, odds, state: 'open', payout: 0, day: p.day, seq: 0 });
  // keep every open bet and the newest settled ones
  if (p.bets.length > PERCHANCE.betsKept) {
    let settled = 0;
    p.bets = p.bets.filter((b) => b.state === 'open' || ++settled <= PERCHANCE.betsKept);
  }
  s.rev++;
  return true;
}

export function applyPerchanceAction(s: BirdsState, a: PerchanceAction): boolean {
  switch (a.kind) {
    case 'bet':
      return placeBet(s, a.marketId, a.outcomeId, a.stake);
    case 'markRead': {
      const p = s.perchance;
      if (p.readSeq === p.seq) return false;
      p.readSeq = p.seq;
      s.rev++;
      return true;
    }
  }
}

/**
 * The true chance of each outcome of a market as the day stands at dawn (what
 * someone who knows the birds, the stock and the season could work out; the
 * informed bettor and the tests read it). The weather counts only in how many
 * birds come.
 */
export function trueOdds(s: BirdsState, marketId: string): Record<string, number> {
  const f = findMarket(s, marketId);
  const out: Record<string, number> = {};
  if (!f) return out;
  const def = camById(f.cam.id);
  if (!def) return out;
  const w = trueWeights(s, def, f.cam.seed as SeedId, s.perchance.day);
  const total = w.reduce((a, b) => a + b, 0);
  const share = (id: string) => (total > 0 ? (w[SPECIES.findIndex((x) => x.id === id)] ?? 0) / total : 0);
  if (f.m.kind === 'first') {
    let named = 0;
    for (const o of f.m.outcomes) {
      if (o.id === 'other') continue;
      out[o.id] = share(o.id);
      named += out[o.id]!;
    }
    if (f.m.outcomes.some((o) => o.id === 'other')) out.other = Math.max(0, 1 - named);
  } else {
    // the first visit, then a Poisson stream until dusk: P(none) = (1 − q) · E[e^(−r q (dusk − first))], first ~ U(open, by)
    const q = share(f.m.species ?? '');
    const r = PERCHANCE.visitRate * (WEATHER[f.cam.weather]?.rate ?? 1);
    const a = DUSK - PERCHANCE.firstBy;
    const b = DUSK - PERCHANCE.firstOpen;
    const rq = r * q;
    const avg = rq > 1e-9 ? (Math.exp(-rq * a) - Math.exp(-rq * b)) / (rq * (b - a)) : 1;
    const none = (1 - q) * avg;
    out.yes = 1 - none;
    out.no = none;
  }
  return out;
}

// ------------------------------------------------------------ the app's model

function article(name: string): string {
  return /^[AEIOU]/.test(name) ? 'an' : 'a';
}

function marketTitle(m: MarketState): string {
  if (m.kind === 'first') return 'First visitor';
  const name = speciesById(m.species ?? '').name;
  return `Will ${article(name)} ${name} show by dusk?`;
}

function outcomeLabel(id: string): string {
  if (id === 'other') return 'Any other';
  if (id === 'yes') return 'Yes';
  if (id === 'no') return 'No';
  return speciesById(id).name;
}

function marketView(cam: CamState, m: MarketState, t: number): MarketView {
  const state = marketState(m, t);
  return {
    id: m.id,
    camId: cam.id,
    kind: m.kind,
    title: marketTitle(m),
    state,
    closesIn: state === 'open' ? Math.max(0, closeAt(m) - t) : 0,
    outcomes: m.outcomes.map((o): OutcomeView => ({ id: o.id, label: outcomeLabel(o.id), odds: o.odds })),
    result: m.result,
  };
}

function nowAt(cam: CamState, t: number): string | null {
  let now: string | null = null;
  for (const v of cam.visits) {
    if (v.at > t) break;
    if (t < v.at + PERCHANCE.visitStay) now = v.species;
  }
  return now;
}

function camView(s: BirdsState, cam: CamState, t: number): CamView {
  const def = camById(cam.id) ?? MY_CAM;
  return {
    id: cam.id,
    name: def.name,
    feeder: def.feeder,
    seed: cam.seed as SeedId,
    weather: WEATHER[cam.weather]?.text ?? 'Overcast',
    mine: cam.id === MY_CAM.id,
    ...(cam.id === MY_CAM.id ? { earns: ownCamIncome(s) } : {}),
    now: nowAt(cam, t),
    visitors: cam.visits.filter((v) => v.at <= t).map((v) => v.species),
    history: cam.history.slice(0, PERCHANCE.historyKept),
    markets: cam.markets.map((m) => marketView(cam, m, t)),
    imageSeed: def.imageSeed,
  };
}

function betView(s: BirdsState, b: Bet): BetView {
  const f = findMarket(s, b.marketId);
  const def = camById(b.camId);
  const title = f ? marketTitle(f.m) : b.marketId.endsWith(':first') ? 'First visitor' : 'Will it show by dusk?';
  return {
    id: b.id,
    marketId: b.marketId,
    camName: def?.name ?? b.camId,
    title,
    pick: b.outcome,
    pickLabel: outcomeLabel(b.outcome),
    stake: b.stake,
    odds: b.odds,
    state: b.state,
    payout: b.payout,
    day: b.day,
  };
}

/** Stake chips (dollars) capped at your money, then all you have. */
export function stakeChips(money: number): number[] {
  const m = Math.max(0, Math.floor(money));
  const out = PERCHANCE.chips.filter((c) => c <= m);
  if (m > 0 && !out.includes(m)) out.push(m);
  return out;
}

export function buildPerchanceModel(s: BirdsState): PerchanceModel {
  const p = s.perchance;
  const t = camTime(s);
  const bets = p.bets.map((b) => betView(s, b));
  bets.sort((a, b) => (a.state === 'open' ? 0 : 1) - (b.state === 'open' ? 0 : 1));
  return {
    rev: s.rev,
    installed: p.installed,
    money: Math.floor(s.money),
    day: s.day.n,
    timeOfDay: clockOf(s),
    live: camsLive(s),
    cams: p.installed ? p.cams.map((c) => camView(s, c, t)) : [],
    bets,
    staked: p.staked,
    returned: p.returned,
    stakes: stakeChips(s.money),
    unread: p.bets.filter((b) => b.seq > p.readSeq).length,
  };
}

export interface PerchanceModelBuilder {
  /** The model for this state (the same object while nothing changed; the clocks move in place). */
  build(s: BirdsState): PerchanceModel;
}

export function createPerchanceModelBuilder(): PerchanceModelBuilder {
  let last: PerchanceModel | null = null;
  let lastState: BirdsState | null = null;
  return {
    build(s: BirdsState): PerchanceModel {
      if (last && lastState === s && last.rev === s.rev) {
        const t = camTime(s);
        last.timeOfDay = clockOf(s);
        last.live = camsLive(s);
        for (const c of last.cams) for (const m of c.markets) {
          if (m.state !== 'open') continue;
          m.closesIn = Math.max(0, (m.kind === 'first' ? PERCHANCE.firstClose : PERCHANCE.showsClose) - t);
          // The clock ran out between revisions: show it closed now, not at the next change.
          if (m.closesIn <= 0) m.state = 'closed';
        }
        return last;
      }
      lastState = s;
      last = buildPerchanceModel(s);
      return last;
    },
  };
}

// ------------------------------------------------------------ dev helpers

/** Dev: install Perchance now and start the cams' day. */
export function devInstallPerchance(s: BirdsState): void {
  installPerchance(s);
  if (s.perchance.day !== s.day.n || s.perchance.cams.length === 0) newCamDay(s);
  else s.rev++;
}

/**
 * Dev: a day at the cams, yardSeconds in (installs Perchance if needed; starts
 * the yard if on the morning page). Settles what that time settles.
 */
export function devCamDay(s: BirdsState, yardSeconds: number): void {
  devInstallPerchance(s);
  if (s.day.phase === 'morning') startDay(s, 'yard');
  if (s.day.phase === 'yard') s.day.t = Math.max(0, Math.min(DUSK, yardSeconds));
  s.perchance.next = 0;
  stepPerchance(s);
}

/** Dev: Perchance's humiliating deal, offered now (and accepted, cap on, unless `accept` is false). */
export function devPerchanceDeal(s: BirdsState, accept = true): string {
  devInstallPerchance(s);
  const d = makePerchanceDeal(s);
  s.deals.push(d);
  offerNote(s, d);
  if (accept) respondDeal(s, d.id, true);
  s.rev++;
  return d.id;
}
