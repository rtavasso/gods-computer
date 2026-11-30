// Cooldown (cooldown.c): a one-lane battler. Pick a hero, take the lane from a
// bot, climb the ladder. The match itself lives in match.sim.ts and the bots
// in bot.sim.ts; this file is the program God runs: screens, the ladder,
// saves, gold for the computer, and what the build does to the game.
//
// Saves hold a match as its replay (seed, options and every input with its
// tick), never the units themselves: loading plays it back to the same tick.
import { clampNonNegative, Decimal, fromSaved, toSaved } from '../../core/bignum.ts';
import type { UniverseBot } from '../../core/bot.ts';
import { geometricCost, pastEdge, type LocalConstantDef, type SharedEffect } from '../../core/constants.ts';
import { deriveSeed, nextInt } from '../../core/rng.ts';
import type { ActResult, Json, UniverseContext, UniverseSim, UniverseStatus } from '../../core/universe.ts';
import { HERO_IDS, HEROES, HZ, ITEM_IDS, MAX_LEVEL, V1_TIERS, tierDef, type HeroId, type ItemId, type Slot } from './data.sim.ts';
import { command, createMatch, heroOf, seconds, SIM_REV, stepMatch, summarize, type Command, type Match, type MatchOptions, type Rules } from './match.sim.ts';
import { botBrain, newMem, think, type BotMem } from './bot.sim.ts';

export const ID = 'cooldown';

// ---------------------------------------------------------------- the ladder and the economy

/** What a win against each ladder tier pays the computer, per gold your hero earns in the match. */
export const PURSE = [1, 1.6, 2.4, 3.4, 4.6] as const;
/**
 * Gold per minute one side earns in a bot-vs-bot match at each tier (the
 * headless model, measured with balance.ts and checked by the tests).
 */
export const MODEL_GPM = [365, 352, 305, 300, 300] as const;
/** Unattended, your own bots play your best tier at this share of a played match. */
export const IDLE_SHARE = 0.25;
/** Past TIME's stable edge, each unit adds this many ticks of input lag. */
export const LAG_TICKS_PER_UNIT = 15;
/** Past ENTROPY's stable edge, this share of hits per unit drops (packet loss). */
export const DROP_PER_UNIT = 0.6;
/** A focused step never runs more ticks than this, whatever the clock says. */
const MAX_TICKS_PER_CALL = 8 * 30;

export function purse(tier: number): number {
  return PURSE[Math.max(1, Math.min(PURSE.length, Math.floor(tier))) - 1]!;
}

export const SHARED_EFFECTS: Readonly<Record<string, SharedEffect>> = {
  TIME: {
    effect: 'The whole match runs faster or slower: walking, waves, cooldowns, respawns. Past +1 the server falls behind and your inputs land late.',
    stable: { min: -2, max: 1 },
  },
  ENTROPY: {
    effect: 'Crit chance and damage spread. Past 0.6 packets drop and some hits never land.',
    stable: { min: 0, max: 0.6 },
  },
};

export const CONSTANTS: readonly LocalConstantDef[] = [
  {
    id: 'COOLDOWN',
    name: 'COOLDOWN',
    description: 'Ability cooldowns, and their mana costs with them, as a share of how God first wrote them. Lower means more spells, more fights. Stuns, shields, blinks and ultimates stop at a floor.',
    value: (l) => Math.round((1 - 0.1 * l) * 100) / 100,
    cost: geometricCost(400, 2.4),
    maxLevel: 8,
    display: (v) => `${Math.round(v * 100)}%`,
  },
  {
    id: 'MANA_COST',
    name: 'MANA_COST',
    description: 'What abilities cost in mana, as a share. At 0 nothing costs anything.',
    value: (l) => Math.round((1 - 0.1 * l) * 100) / 100,
    cost: geometricCost(300, 2.2),
    maxLevel: 10,
    display: (v) => `${Math.round(v * 100)}%`,
  },
  {
    id: 'GOLD_RATE',
    name: 'GOLD_RATE',
    description: 'Gold from every source in a match: minions, kills, towers, the passive trickle.',
    value: (l) => 1 + 0.25 * l,
    cost: geometricCost(600, 2.6),
    maxLevel: 8,
    display: (v) => `×${v}`,
  },
];

// ---------------------------------------------------------------- state

export type Screen = 'select' | 'match' | 'end';

export interface HeroRecord {
  games: number;
  wins: number;
  /** Highest ladder tier beaten with this hero (0: none). */
  best: number;
  kills: number;
  deaths: number;
  cs: number;
  csChances: number;
}

export interface MatchResult {
  won: boolean;
  surrendered: boolean;
  hero: HeroId;
  foe: HeroId;
  tier: number;
  seconds: number;
  kills: number;
  deaths: number;
  cs: number;
  csChances: number;
  level: number;
  /** Gold your hero earned in the match. */
  gold: number;
  /** What the computer got for it (gold × purse). */
  paid: number;
  /** The win opened the next ladder tier. */
  promoted: boolean;
}

/** One logged input: [tick, code, ...numbers]. Codes in `encode`. */
export type LogEntry = (number | string)[];

export interface CooldownState {
  seed: number;
  screen: Screen;
  /** Last picks on the select screen. */
  hero: HeroId;
  tier: number;
  /** Highest ladder tier you may play (beating it opens the next). */
  unlocked: number;
  record: Record<HeroId, HeroRecord>;
  /** Matches started, for match seeds. */
  matches: number;
  /** Patch notes written so far (flavour for constant changes). */
  patch: number;
  totalGold: Decimal;
  last: MatchResult | null;
  /** The match in play. Rebuilt from the log on load; never saved as units. */
  match: Match | null;
  matchSeed: number;
  matchOpts: MatchOptions | null;
  startRules: Rules;
  /** Every input applied to the match, in order, with the tick it was applied at. */
  log: LogEntry[];
  /** Inputs waiting out input lag (past TIME's edge). */
  pending: { at: number; cmd: Command }[];
  /** Fractional ticks owed by the clock (TIME). */
  acc: number;
}

export type CooldownAction =
  | { type: 'start'; hero: HeroId; tier: number }
  | { type: 'cmd'; cmd: Command }
  | { type: 'surrender' }
  | { type: 'continue' };

function emptyRecord(): HeroRecord {
  return { games: 0, wins: 0, best: 0, kills: 0, deaths: 0, cs: 0, csChances: 0 };
}

function other(h: HeroId): HeroId {
  return h === 'aster' ? 'rook' : 'aster';
}

export function rulesFrom(ctx: UniverseContext): Rules {
  return {
    cd: num(ctx.constants.COOLDOWN, 1),
    mana: num(ctx.constants.MANA_COST, 1),
    gold: num(ctx.constants.GOLD_RATE, 1),
    entropy: clamp(num(ctx.shared.ENTROPY, 0.3), 0, 1),
    drop: DROP_PER_UNIT * pastEdge(SHARED_EFFECTS.ENTROPY, clamp(num(ctx.shared.ENTROPY, 0.3), 0, 1)),
  };
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function timeScale(ctx: UniverseContext): number {
  return 2 ** clamp(num(ctx.shared.TIME, 0), -2, 2);
}
export function lagTicks(ctx: UniverseContext): number {
  return Math.round(LAG_TICKS_PER_UNIT * pastEdge(SHARED_EFFECTS.TIME, num(ctx.shared.TIME, 0)));
}

/** Highest tier beaten with any hero. */
export function bestTier(s: CooldownState): number {
  return Math.max(...HERO_IDS.map((h) => s.record[h].best));
}

/** Gold per second your bots earn unattended, at your best tier. */
export function idleGoldPerSec(s: CooldownState, ctx: UniverseContext): number {
  const best = bestTier(s);
  if (best <= 0) return 0;
  const gpm = MODEL_GPM[Math.min(MODEL_GPM.length, best) - 1]!;
  const edge = 1 - 0.5 * pastEdge(SHARED_EFFECTS.TIME, num(ctx.shared.TIME, 0)) - 0.8 * pastEdge(SHARED_EFFECTS.ENTROPY, num(ctx.shared.ENTROPY, 0.3));
  return (gpm / 60) * purse(best) * IDLE_SHARE * num(ctx.constants.GOLD_RATE, 1) * timeScale(ctx) * Math.max(0, edge);
}

// ---------------------------------------------------------------- the input log

const ITEM_CODES: readonly (ItemId | 'tonic')[] = [...ITEM_IDS, 'tonic'];

export function encode(tick: number, cmd: Command): LogEntry {
  switch (cmd.type) {
    case 'move':
      return [tick, 'm', cmd.x, cmd.y];
    case 'amove':
      return [tick, 'A', cmd.x, cmd.y];
    case 'attack':
      return [tick, 'a', cmd.target];
    case 'smart':
      return [tick, 's', cmd.mode === 'hero' ? 1 : 0];
    case 'stop':
      return [tick, 'x'];
    case 'cast':
      return [tick, 'c', cmd.slot, cmd.x, cmd.y];
    case 'level':
      return [tick, 'l', cmd.slot];
    case 'buy':
      return [tick, 'b', ITEM_CODES.indexOf(cmd.item)];
    case 'sell':
      return [tick, 'S', cmd.index];
    case 'tonic':
      return [tick, 't'];
    case 'recall':
      return [tick, 'r'];
  }
}

function decodeCmd(e: LogEntry): Command | null {
  const [, code, a, b, c] = e;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  switch (code) {
    case 'm':
      return parseCommand({ type: 'move', x: n(a), y: n(b) });
    case 'A':
      return parseCommand({ type: 'amove', x: n(a), y: n(b) });
    case 'a':
      return parseCommand({ type: 'attack', target: n(a) });
    case 's':
      return { type: 'smart', mode: a === 1 ? 'hero' : 'farm' };
    case 'x':
      return { type: 'stop' };
    case 'c':
      return parseCommand({ type: 'cast', slot: n(a), x: n(b), y: n(c) });
    case 'l':
      return parseCommand({ type: 'level', slot: n(a) });
    case 'b':
      return parseCommand({ type: 'buy', item: ITEM_CODES[n(a)] });
    case 'S':
      return parseCommand({ type: 'sell', index: n(a) });
    case 't':
      return { type: 'tonic' };
    case 'r':
      return { type: 'recall' };
  }
  return null;
}

function rulesEntry(tick: number, r: Rules): LogEntry {
  return [tick, 'R', r.cd, r.mana, r.gold, r.entropy, r.drop ?? 0];
}

function sameRules(a: Rules, b: Rules): boolean {
  return a.cd === b.cd && a.mana === b.mana && a.gold === b.gold && a.entropy === b.entropy && (a.drop ?? 0) === (b.drop ?? 0);
}

/** Positions to whole units, so a replay applies exactly what play applied. */
function normalize(cmd: Command): Command {
  if (cmd.type === 'move' || cmd.type === 'amove') return { ...cmd, x: Math.round(cmd.x), y: Math.round(cmd.y) };
  if (cmd.type === 'cast') return { ...cmd, x: Math.round(cmd.x), y: Math.round(cmd.y) };
  return cmd;
}

// ---------------------------------------------------------------- playing a match

function startMatch(s: CooldownState, hero: HeroId, tier: number, ctx: UniverseContext): void {
  s.hero = hero;
  s.tier = tier;
  s.matchSeed = deriveSeed(s.seed, `match:${s.matches}`);
  s.matches++;
  s.matchOpts = { heroes: [hero, other(hero)], tiers: [tier, tier], control: ['player', 'bot'] };
  s.startRules = rulesFrom(ctx);
  s.match = createMatch(s.matchSeed, s.matchOpts, s.startRules);
  s.log = [];
  s.pending = [];
  s.acc = 0;
  s.last = null;
  s.screen = 'match';
}

function apply(s: CooldownState, cmd: Command): ActResult {
  const m = s.match!;
  s.log.push(encode(m.tick, cmd));
  const r = command(m, 0, cmd);
  return r.ok ? { ok: true } : { ok: false, reason: r.reason ?? 'not now' };
}

/** One match tick: rules from the build, inputs whose lag is up, then the world. Returns gold your hero earned. */
function tickMatch(s: CooldownState, rules: Rules): number {
  const m = s.match!;
  if (!sameRules(m.rules, rules)) {
    m.rules = { ...rules };
    s.log.push(rulesEntry(m.tick, rules));
  }
  if (s.pending.length > 0) {
    const due = s.pending.filter((p) => p.at <= m.tick);
    if (due.length > 0) {
      s.pending = s.pending.filter((p) => p.at > m.tick);
      for (const p of due) apply(s, p.cmd);
    }
  }
  stepMatch(m, botBrain);
  return m.goldTick[0];
}

function finish(s: CooldownState, ctx: UniverseContext, surrendered: boolean): void {
  const m = s.match!;
  const me = summarize(m, 0);
  const won = !surrendered && m.winner === 0;
  const tier = s.tier;
  const rec = s.record[s.hero];
  rec.games++;
  rec.kills += me.kills;
  rec.deaths += me.deaths;
  rec.cs += me.cs;
  rec.csChances += me.csChances;
  let promoted = false;
  if (won) {
    rec.wins++;
    rec.best = Math.max(rec.best, tier);
    if (tier >= s.unlocked && s.unlocked < V1_TIERS) {
      s.unlocked++;
      promoted = true;
    }
  }
  const gold = heroOf(m, 0).h!.earned;
  s.last = {
    won,
    surrendered,
    hero: s.hero,
    foe: other(s.hero),
    tier,
    seconds: Math.round(seconds(m)),
    kills: me.kills,
    deaths: me.deaths,
    cs: me.cs,
    csChances: me.csChances,
    level: me.level,
    gold: Math.round(gold),
    paid: Math.round(gold * purse(tier)),
    promoted,
  };
  s.screen = 'end';
  s.pending = [];
  const t = tierDef(tier).name;
  const clock = mmss(seconds(m));
  if (won) ctx.log(`${HEROES[s.hero].name} beat the ${t} bot in ${clock}, ${me.kills}/${me.deaths}.${promoted ? ` Promoted: ${tierDef(s.unlocked).name} bots unlocked.` : ''}`, 'universe');
  else ctx.log(surrendered ? `Forfeit against the ${t} bot at ${clock}. Closed as won't fix.` : `Bug report: the ${t} bot took your core in ${clock}. Steps to reproduce: attached.`, surrendered ? 'universe' : 'bug');
}

export function mmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- parsing

const HERO_SET = new Set<string>(HERO_IDS);
const ITEM_SET = new Set<string>(ITEM_CODES);

function isNum(v: unknown, lo = -1e6, hi = 1e6): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
}
function isInt(v: unknown, lo: number, hi: number): v is number {
  return isNum(v, lo, hi) && Number.isInteger(v);
}
function isSlot(v: unknown): v is Slot {
  return isInt(v, 0, 3);
}

export function parseCommand(raw: unknown): Command | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  switch (r.type) {
    case 'move':
    case 'amove':
      return isNum(r.x) && isNum(r.y) ? { type: r.type, x: r.x, y: r.y } : null;
    case 'attack':
      return isInt(r.target, 1, 1e9) ? { type: 'attack', target: r.target } : null;
    case 'smart':
      return r.mode === 'hero' || r.mode === 'farm' ? { type: 'smart', mode: r.mode } : null;
    case 'stop':
    case 'tonic':
    case 'recall':
      return { type: r.type };
    case 'cast':
      return isSlot(r.slot) && isNum(r.x) && isNum(r.y) ? { type: 'cast', slot: r.slot, x: r.x, y: r.y } : null;
    case 'level':
      return isSlot(r.slot) ? { type: 'level', slot: r.slot } : null;
    case 'buy':
      return typeof r.item === 'string' && ITEM_SET.has(r.item) ? { type: 'buy', item: r.item as ItemId | 'tonic' } : null;
    case 'sell':
      return isInt(r.index, 0, 5) ? { type: 'sell', index: r.index } : null;
  }
  return null;
}

// ---------------------------------------------------------------- saves

interface SavedMatch {
  rev: number;
  seed: number;
  opts: MatchOptions;
  rules: Rules;
  tick: number;
  acc: number;
  log: LogEntry[];
}

function parseRules(raw: unknown): Rules | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isNum(r.cd, 0, 10) || !isNum(r.mana, 0, 10) || !isNum(r.gold, 0, 100) || !isNum(r.entropy, 0, 1)) return null;
  return { cd: r.cd, mana: r.mana, gold: r.gold, entropy: r.entropy, drop: isNum(r.drop, 0, 1) ? r.drop : 0 };
}

function parseOpts(raw: unknown): MatchOptions | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const heroes = r.heroes;
  const tiers = r.tiers;
  if (!Array.isArray(heroes) || heroes.length !== 2 || !heroes.every((h) => typeof h === 'string' && HERO_SET.has(h))) return null;
  if (!Array.isArray(tiers) || tiers.length !== 2 || !tiers.every((t) => isInt(t, 1, 5))) return null;
  return { heroes: [heroes[0] as HeroId, heroes[1] as HeroId], tiers: [tiers[0] as number, tiers[1] as number], control: ['player', 'bot'] };
}

/** Play a saved match back to its tick. Null if anything doesn't fit (old rules, a broken log). */
function rebuild(s: CooldownState, raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  if (r.rev !== SIM_REV || !isInt(r.seed, 0, 2 ** 32) || !isInt(r.tick, 0, 25 * 60 * HZ + 10) || !Array.isArray(r.log)) return false;
  const opts = parseOpts(r.opts);
  const rules = parseRules(r.rules);
  if (!opts || !rules) return false;
  const m = createMatch(r.seed, opts, rules);
  s.match = m;
  s.matchSeed = r.seed;
  s.matchOpts = opts;
  s.startRules = rules;
  s.log = [];
  s.pending = [];
  s.acc = isNum(r.acc, 0, MAX_TICKS_PER_CALL) ? r.acc : 0;
  const entries = r.log as unknown[];
  let i = 0;
  for (;;) {
    while (i < entries.length) {
      const e = entries[i];
      if (!Array.isArray(e) || !isInt(e[0], 0, 1e7)) return false;
      if ((e[0] as number) > m.tick) break;
      if ((e[0] as number) < m.tick) return false;
      if (e[1] === 'R') {
        const rr = parseRules({ cd: e[2], mana: e[3], gold: e[4], entropy: e[5], drop: e[6] });
        if (!rr) return false;
        m.rules = rr;
        s.log.push(rulesEntry(m.tick, rr));
      } else {
        const cmd = decodeCmd(e as LogEntry);
        if (!cmd) return false;
        apply(s, cmd);
      }
      i++;
    }
    if (m.tick >= r.tick || m.winner !== -1) break;
    stepMatch(m, botBrain);
  }
  if (m.tick !== r.tick || m.winner !== -1) return false;
  // Whatever is left was waiting out input lag.
  for (; i < entries.length; i++) {
    const e = entries[i] as LogEntry;
    const cmd = Array.isArray(e) && e[1] !== 'R' ? decodeCmd(e) : null;
    if (cmd && isInt(e[0], 0, 1e7)) s.pending.push({ at: e[0] as number, cmd });
  }
  return true;
}

function parseRecord(raw: unknown): HeroRecord {
  const rec = emptyRecord();
  if (!raw || typeof raw !== 'object') return rec;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(rec) as (keyof HeroRecord)[]) if (isInt(r[k], 0, 1e12)) rec[k] = r[k] as number;
  rec.best = Math.min(rec.best, V1_TIERS);
  return rec;
}

function parseResult(raw: unknown): MatchResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.won !== 'boolean' || typeof r.hero !== 'string' || !HERO_SET.has(r.hero) || typeof r.foe !== 'string' || !HERO_SET.has(r.foe)) return null;
  const n = (k: string, hi = 1e12) => (isNum(r[k], 0, hi) ? (r[k] as number) : 0);
  return {
    won: r.won,
    surrendered: r.surrendered === true,
    hero: r.hero as HeroId,
    foe: r.foe as HeroId,
    tier: isInt(r.tier, 1, 5) ? r.tier : 1,
    seconds: n('seconds'),
    kills: n('kills'),
    deaths: n('deaths'),
    cs: n('cs'),
    csChances: n('csChances'),
    level: isInt(r.level, 1, MAX_LEVEL) ? r.level : 1,
    gold: n('gold'),
    paid: n('paid'),
    promoted: r.promoted === true,
  };
}

// ---------------------------------------------------------------- bots that play your side

const playerMems = new WeakMap<Match, BotMem>();

function playerBot(tier: number): UniverseBot<CooldownState, CooldownAction> {
  const name = tierDef(tier).name;
  return {
    id: name.toLowerCase(),
    label: `${name} bot`,
    decide(state, _ctx, rng) {
      if (state.screen === 'end') return [{ action: { type: 'continue' } }];
      if (state.screen === 'select' || !state.match) {
        const hero = HERO_IDS[nextInt(rng, HERO_IDS.length)]!;
        return [{ action: { type: 'start', hero, tier: Math.min(state.unlocked, tier) } }];
      }
      const m = state.match as Match;
      let mem = playerMems.get(m);
      if (!mem) {
        mem = newMem();
        playerMems.set(m, mem);
      }
      return think(m, 0, tier, mem, rng).map((cmd) => ({ action: { type: 'cmd', cmd } }));
    },
  };
}

// ---------------------------------------------------------------- the universe

export const cooldown: UniverseSim<CooldownState, CooldownAction> = {
  id: ID,
  name: 'Cooldown',
  file: 'cooldown.c',
  tagline: 'One lane, two heroes, a bot after your core.',
  tier: 2,
  unlock: { cycles: 25_000, complexity: 30 },
  backgroundCost: 150_000,
  memory: 2,
  outputUnit: 'gold',
  cyclesPerOutput: 4,
  versions: [{ version: 1, name: 'one lane', summary: 'One lane, two heroes, three bots on the ladder.', refactorAt: 5, cap: 5 }],
  stateVersion: 1,
  realtime: { hz: HZ },
  bots: [playerBot(1), playerBot(2), playerBot(3)],
  constants: CONSTANTS,
  sharedEffects: SHARED_EFFECTS,

  create(seed): CooldownState {
    return {
      seed: seed >>> 0,
      screen: 'select',
      hero: 'aster',
      tier: 1,
      unlocked: 1,
      record: { aster: emptyRecord(), rook: emptyRecord() },
      matches: 0,
      patch: 0,
      totalGold: new Decimal(0),
      last: null,
      match: null,
      matchSeed: 0,
      matchOpts: null,
      startRules: { cd: 1, mana: 1, gold: 1, entropy: 0.3, drop: 0 },
      log: [],
      pending: [],
      acc: 0,
    };
  },

  simulate(s, dt, ctx) {
    if (!(dt > 0)) return { output: new Decimal(0) };
    // A match only moves while you're playing it; otherwise your bots grind the ladder.
    if (ctx.focused && s.screen === 'match' && s.match) {
      const rules = rulesFrom(ctx);
      s.acc = Math.min(s.acc + dt * HZ * timeScale(ctx), MAX_TICKS_PER_CALL);
      let gold = 0;
      while (s.acc >= 1 - 1e-9 && s.match.winner === -1) {
        s.acc = Math.max(0, s.acc - 1);
        gold += tickMatch(s, rules);
      }
      const tier = s.tier;
      if (s.match.winner !== -1) finish(s, ctx, false);
      const out = new Decimal(gold * purse(tier));
      s.totalGold = s.totalGold.add(out);
      return { output: out };
    }
    const rate = idleGoldPerSec(s, ctx);
    if (rate <= 0) return { output: new Decimal(0) };
    const out = new Decimal(rate * dt);
    s.totalGold = s.totalGold.add(out);
    return { output: out };
  },

  act(s, action, ctx): ActResult {
    switch (action.type) {
      case 'start': {
        if (s.screen === 'match') return { ok: false, reason: 'a match is on' };
        if (action.tier > s.unlocked) return { ok: false, reason: `beat the ${tierDef(s.unlocked).name} bot first` };
        startMatch(s, action.hero, action.tier, ctx);
        return { ok: true };
      }
      case 'cmd': {
        if (s.screen !== 'match' || !s.match) return { ok: false, reason: 'no match' };
        const cmd = normalize(action.cmd);
        const lag = lagTicks(ctx);
        if (lag > 0) {
          s.pending.push({ at: s.match.tick + lag, cmd });
          return { ok: true };
        }
        return apply(s, cmd);
      }
      case 'surrender': {
        if (s.screen !== 'match' || !s.match) return { ok: false, reason: 'no match' };
        finish(s, ctx, true);
        return { ok: true };
      }
      case 'continue': {
        if (s.screen !== 'end') return { ok: false, reason: 'nothing to close' };
        s.screen = 'select';
        s.match = null;
        return { ok: true };
      }
    }
  },

  onConstantChange(s, id, value, ctx) {
    s.patch++;
    const v = `1.${s.patch}`;
    if (id === 'COOLDOWN') ctx.log(`Patch ${v}: ability cooldowns now ${Math.round(value * 100)}% of base. Bots report "it feels like a different game".`, 'commit');
    else if (id === 'MANA_COST') ctx.log(`Patch ${v}: mana costs now ${Math.round(value * 100)}%.${value <= 0 ? ' Mana bars kept for nostalgia.' : ''}`, 'commit');
    else if (id === 'GOLD_RATE') ctx.log(`Patch ${v}: gold income ×${value}. Item prices unchanged, economists alarmed.`, 'commit');
  },

  status(s, ctx): UniverseStatus {
    const edge = pastEdge(SHARED_EFFECTS.TIME, num(ctx.shared.TIME, 0)) + pastEdge(SHARED_EFFECTS.ENTROPY, num(ctx.shared.ENTROPY, 0.3));
    const health = edge > 0 ? 'fragile' : 'ok';
    if (s.screen === 'match' && s.match) {
      const m = s.match;
      const sec = Math.max(1, seconds(m));
      const rate = (heroOf(m, 0).h!.earned / sec) * purse(s.tier) * timeScale(ctx);
      return { outputPerSec: new Decimal(rate), health, detail: `${HEROES[s.hero].name} vs the ${tierDef(s.tier).name} bot, ${mmss(seconds(m))}` };
    }
    const best = bestTier(s);
    const wins = HERO_IDS.reduce((a, h) => a + s.record[h].wins, 0);
    const detail = best > 0 ? `${tierDef(best).name} cleared, ${wins} ${wins === 1 ? 'win' : 'wins'}` : 'no wins yet';
    return { outputPerSec: new Decimal(idleGoldPerSec(s, ctx)), health, detail };
  },

  complexity(s): number {
    const best = Math.min(V1_TIERS, bestTier(s));
    if (best <= 0) return 0;
    const heroes = HERO_IDS.filter((h) => s.record[h].best >= best).length;
    return Math.min(5, best + heroes);
  },

  parseAction(raw): CooldownAction | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    switch (r.type) {
      case 'start':
        return typeof r.hero === 'string' && HERO_SET.has(r.hero) && isInt(r.tier, 1, V1_TIERS) ? { type: 'start', hero: r.hero as HeroId, tier: r.tier } : null;
      case 'cmd': {
        const cmd = parseCommand(r.cmd);
        return cmd ? { type: 'cmd', cmd } : null;
      }
      case 'surrender':
      case 'continue':
        return { type: r.type };
    }
    return null;
  },

  save(s): Json {
    const inMatch = s.screen === 'match' && s.match !== null && s.matchOpts !== null;
    const match: SavedMatch | null = inMatch
      ? {
          rev: SIM_REV,
          seed: s.matchSeed,
          opts: { heroes: [...s.matchOpts!.heroes], tiers: [...s.matchOpts!.tiers], control: ['player', 'bot'] },
          rules: { ...s.startRules, drop: s.startRules.drop ?? 0 },
          tick: s.match!.tick,
          acc: s.acc,
          log: [...s.log.map((e) => [...e]), ...s.pending.map((p) => encode(p.at, p.cmd))],
        }
      : null;
    return {
      seed: s.seed,
      screen: inMatch ? 'match' : s.screen === 'end' ? 'end' : 'select',
      hero: s.hero,
      tier: s.tier,
      unlocked: s.unlocked,
      record: { aster: { ...s.record.aster }, rook: { ...s.record.rook } },
      matches: s.matches,
      patch: s.patch,
      totalGold: toSaved(s.totalGold),
      last: s.last ? { ...s.last } : null,
      match: match as unknown as Json,
    };
  },

  load(data): CooldownState {
    const r = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
    const s = cooldown.create(isInt(r.seed, 0, 2 ** 32) ? r.seed : 1, 1);
    s.hero = typeof r.hero === 'string' && HERO_SET.has(r.hero) ? (r.hero as HeroId) : 'aster';
    s.unlocked = isInt(r.unlocked, 1, V1_TIERS) ? r.unlocked : 1;
    s.tier = isInt(r.tier, 1, V1_TIERS) ? Math.min(r.tier, s.unlocked) : 1;
    const rec = r.record && typeof r.record === 'object' ? (r.record as Record<string, unknown>) : {};
    s.record = { aster: parseRecord(rec.aster), rook: parseRecord(rec.rook) };
    s.matches = isInt(r.matches, 0, 1e9) ? r.matches : 0;
    s.patch = isInt(r.patch, 0, 1e9) ? r.patch : 0;
    s.totalGold = clampNonNegative(fromSaved(r.totalGold));
    s.last = parseResult(r.last);
    if (r.screen === 'match' && rebuild(s, r.match)) {
      s.screen = 'match';
      // The opponent's tier was the match's.
      s.tier = s.matchOpts!.tiers[1];
      s.hero = s.matchOpts!.heroes[0];
    } else {
      s.match = null;
      s.matchOpts = null;
      s.log = [];
      s.pending = [];
      s.acc = 0;
      s.screen = r.screen === 'end' && s.last ? 'end' : 'select';
    }
    return s;
  },
};
