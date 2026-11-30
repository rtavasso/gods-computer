// Cooldown's match engine: one lane, two heroes, minion waves, towers and
// cores, at a fixed 30 Hz. Headless and deterministic: the same seed and the
// same timestamped commands give the same match, tick for tick, so a match is
// saved as its replay (seed, rules and commands) and rebuilt on load.
//
// Who controls a hero is outside this file: the player sends commands through
// the universe's act(), and bots send the same commands from bot.sim.ts.
import { createRng, nextFloat, type RngState } from '../../core/rng.ts';
import {
  ASSIST_SECONDS,
  ASTER,
  BREACH_STRUCTURE_MULT,
  HERO_VS_STRUCTURE,
  STRUCTURE_AP_RATIO,
  CORE,
  CRIT_MULT,
  DT,
  FOUNTAIN_BURN,
  FOUNTAIN_HEAL,
  HEROES,
  HZ,
  INVENTORY,
  ITEMS,
  KILL_GOLD,
  MAP,
  MAX_LEVEL,
  MAX_RANK,
  MINIONS,
  OVERTIME,
  PASSIVE_GOLD,
  RECALL_SECONDS,
  ROOK,
  SELL_SHARE,
  START_GOLD,
  TONIC,
  TOWER,
  ULT_LEVELS,
  WAVE,
  XP_RADIUS,
  killXp,
  respawnSeconds,
  xpToNext,
  type HeroId,
  type ItemId,
  type MinionKind,
  type Slot,
  type Team,
} from './data.sim.ts';

/** Bump when match rules change, so saved replays from older rules are dropped instead of replayed wrong. */
export const SIM_REV = 1;
/** A minion dying this close to an enemy hero counts as a last hit it could have taken. */
export const CS_RADIUS = 900;
/** ...unless the hero was fighting the other hero this recently, or recalling: a minion it had no time for isn't a missed last hit. */
export const CS_BUSY_SECONDS = 3;
/** A match that somehow reaches this is decided on structure health. */
export const HARD_CAP_SECONDS = 25 * 60;

export type UnitKind = 'hero' | MinionKind | 'tower' | 'core';

export interface HeroState {
  def: HeroId;
  level: number;
  xp: number;
  gold: number;
  /** Lifetime gold this match. */
  earned: number;
  mana: number;
  ranks: [number, number, number, number];
  /** Seconds left on each ability's cooldown. */
  cds: [number, number, number, number];
  points: number;
  items: (ItemId | null)[];
  tonics: number;
  tonicT: number;
  cmd: HeroCmd;
  /** An ability winding up: rooted until it fires. */
  cast: { slot: Slot; t: number; x: number; y: number } | null;
  /** A dash (Rook E), or a leap (Rook R) that can't be stopped. */
  dash: { x: number; y: number; speed: number; slot: Slot; leap: boolean } | null;
  /** Seconds left of a recall channel (0 = not recalling). */
  recall: number;
  /** Seconds until respawn while dead. */
  respawn: number;
  /** Afterglow: an enemy Aster's mark on this hero. */
  mark: number;
  msBuff: number;
  msBuffT: number;
  /** Last tick this hero hit, or was hit by, the enemy hero. */
  hitHeroAt: number;
  kills: number;
  deaths: number;
  cs: number;
  /** Enemy minions that died within CS_RADIUS of this hero while it was alive and free to farm: the last-hit denominator. */
  csChances: number;
  dmgToHeroes: number;
}

export type HeroCmd = { kind: 'idle' } | { kind: 'move'; x: number; y: number } | { kind: 'attack'; target: number } | { kind: 'amove'; x: number; y: number };

export interface Unit {
  id: number;
  kind: UnitKind;
  team: Team;
  x: number;
  y: number;
  /** Velocity over the last tick (u/s): for drawing between ticks and for bots leading skillshots. */
  vx: number;
  vy: number;
  /** Facing, radians. */
  face: number;
  r: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  target: number;
  /** Seconds until another attack may start. */
  atkCd: number;
  /** > 0 while an attack winds up; it lands at 0. */
  windup: number;
  windupTarget: number;
  stun: number;
  slow: number;
  slowPct: number;
  shield: number;
  shieldT: number;
  /** Minions: a hero they were called against, and for how long. */
  aggro: number;
  aggroT: number;
  /** Minions: lateral place in the lane. */
  lane: number;
  /** Seconds wanting to move without getting anywhere. */
  stuckT: number;
  /** Towers: consecutive shots on the same hero. */
  streak: number;
  streakTarget: number;
  structure: 'outer' | 'inner' | null;
  /** Last hero that damaged this unit, and when (tick). */
  lastHitBy: number;
  lastHitAt: number;
  h: HeroState | null;
}

export interface Projectile {
  id: number;
  team: Team;
  owner: number;
  kind: 'auto' | 'tower' | 'minion' | 'bolt';
  x: number;
  y: number;
  /** Homing projectiles chase this unit; linear ones fly (vx, vy). */
  target: number;
  vx: number;
  vy: number;
  speed: number;
  r: number;
  /** Distance a linear projectile may still travel. */
  left: number;
  dmg: number;
  crit: boolean;
}

export interface Zone {
  id: number;
  team: Team;
  owner: number;
  kind: 'well' | 'beam' | 'slam';
  x: number;
  y: number;
  /** Beams: the far end. */
  x2: number;
  y2: number;
  r: number;
  /** Seconds until it resolves. */
  t: number;
  /** Total delay, for drawing the telegraph filling up. */
  total: number;
  dmg: number;
}

export type MatchEvent =
  | { tick: number; kind: 'dmg'; unit: number; x: number; y: number; amount: number; dtype: DamageType; crit: boolean; byHero: boolean }
  | { tick: number; kind: 'gold'; hero: number; x: number; y: number; amount: number }
  | { tick: number; kind: 'kill'; victim: number; killer: number; x: number; y: number }
  | { tick: number; kind: 'level'; hero: number; level: number }
  | { tick: number; kind: 'cast'; hero: number; slot: Slot; x: number; y: number }
  | { tick: number; kind: 'down'; unit: number; x: number; y: number; structure: UnitKind }
  | { tick: number; kind: 'heal'; unit: number; amount: number };

export type DamageType = 'phys' | 'magic' | 'true';

export type Command =
  | { type: 'move'; x: number; y: number }
  | { type: 'attack'; target: number }
  | { type: 'amove'; x: number; y: number }
  | { type: 'smart'; mode: 'hero' | 'farm' }
  | { type: 'stop' }
  | { type: 'cast'; slot: Slot; x: number; y: number }
  | { type: 'level'; slot: Slot }
  | { type: 'buy'; item: ItemId | 'tonic' }
  | { type: 'sell'; index: number }
  | { type: 'tonic' }
  | { type: 'recall' };

export interface Rules {
  /** Cooldowns are multiplied by this (COOLDOWN). */
  cd: number;
  /** Mana costs are multiplied by this (MANA_COST). */
  mana: number;
  /** Every gold income is multiplied by this (GOLD_RATE). */
  gold: number;
  /** ENTROPY: crits and damage spread. */
  entropy: number;
  /** Share of hits that never land (packet loss, past ENTROPY's stable edge). */
  drop?: number;
}

export const DEFAULT_RULES: Rules = { cd: 1, mana: 1, gold: 1, entropy: 0.3 };

export interface MatchOptions {
  heroes: [HeroId, HeroId];
  /** Bot tier on each side (a player-controlled side ignores its tier). */
  tiers: [number, number];
  control: ['player' | 'bot', 'player' | 'bot'];
}

export interface MatchStats {
  /** Longest any unit stayed stuck, seconds. */
  maxStuck: number;
}

export interface Match {
  rev: number;
  seed: number;
  opts: MatchOptions;
  tick: number;
  rng: RngState;
  /** Unit id of each side's hero. */
  heroes: [number, number];
  units: Unit[];
  projectiles: Projectile[];
  zones: Zone[];
  nextId: number;
  wave: number;
  winner: Team | -1;
  rules: Rules;
  /** Gold earned per team, this tick and in total (output for the computer). */
  goldTick: [number, number];
  events: MatchEvent[];
  stats: MatchStats;
  /** Bot memories, one per side (null for a player side). Plain data. */
  bots: [unknown, unknown];
}

// ---------------------------------------------------------------- small helpers

export const seconds = (m: Match): number => m.tick / HZ;
export const minutes = (m: Match): number => m.tick / HZ / 60;
export const enemy = (t: Team): Team => (t === 0 ? 1 : 0);
export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
export const between = (a: Unit, b: Unit): number => dist(a.x, a.y, b.x, b.y);
/** Edge-to-edge distance. */
export const gap = (a: Unit, b: Unit): number => between(a, b) - a.r - b.r;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Distance from point P to segment AB, and how far along AB (0..1) the closest point is. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): { d: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1) : 0;
  return { d: dist(px, py, ax + dx * t, ay + dy * t), t };
}

// A lookup by id, rebuilt whenever the unit list changes (a new array, or a unit pushed on).
const unitIndex = new WeakMap<Match, { list: Unit[]; size: number; map: Map<number, Unit> }>();
export function unitById(m: Match, id: number): Unit | undefined {
  if (id <= 0) return undefined;
  let idx = unitIndex.get(m);
  if (!idx || idx.list !== m.units || idx.size !== m.units.length) {
    idx = { list: m.units, size: m.units.length, map: new Map(m.units.map((u) => [u.id, u])) };
    unitIndex.set(m, idx);
  }
  return idx.map.get(id);
}
export function heroOf(m: Match, team: Team): Unit {
  return unitById(m, m.heroes[team])!;
}

function rand(m: Match): number {
  return nextFloat(m.rng);
}

function pushEvent(m: Match, e: MatchEvent): void {
  m.events.push(e);
}

// ---------------------------------------------------------------- the map

/** Nearest walkable point for a circle of radius r. */
export function walkable(x: number, y: number, r: number): [number, number] {
  x = clamp(x, 120 + r, MAP.length - 120 - r);
  const half = MAP.laneHalf - r;
  if (Math.abs(y) <= half) return [x, y];
  // The two base rooms.
  let best: [number, number] = [x, Math.sign(y) * half];
  let bestD = Math.abs(Math.abs(y) - half);
  for (const cx of MAP.core) {
    const rad = MAP.baseRadius - r;
    const d = dist(x, y, cx, 0);
    if (d <= rad) return [x, y];
    const px = cx + ((x - cx) / d) * rad;
    const py = (y / d) * rad;
    const off = d - rad;
    if (off < bestD) {
      bestD = off;
      best = [px, py];
    }
  }
  return best;
}

export function inFountain(team: Team, x: number, y: number): boolean {
  return dist(x, y, MAP.fountain[team], 0) <= MAP.fountainRadius;
}

// ---------------------------------------------------------------- stats

export interface HeroStats {
  maxHp: number;
  maxMana: number;
  ad: number;
  ap: number;
  as: number;
  range: number;
  armor: number;
  mr: number;
  ms: number;
  haste: number;
  hpRegen: number;
  manaRegen: number;
}

export function heroStats(u: Unit): HeroStats {
  const h = u.h!;
  const def = HEROES[h.def];
  const l = h.level - 1;
  const s: HeroStats = {
    maxHp: def.hp.base + def.hp.per * l,
    maxMana: def.mana.base + def.mana.per * l,
    ad: def.ad.base + def.ad.per * l,
    ap: 0,
    as: def.as * (1 + def.asPer * l),
    range: def.range,
    armor: def.armor.base + def.armor.per * l,
    mr: def.mr.base + def.mr.per * l,
    ms: def.ms,
    haste: 0,
    hpRegen: def.hpRegen.base + def.hpRegen.per * l,
    manaRegen: def.manaRegen.base + def.manaRegen.per * l,
  };
  for (const id of h.items) {
    if (!id) continue;
    const st = ITEMS[id].stats;
    s.ad += st.ad ?? 0;
    s.ap += st.ap ?? 0;
    s.maxHp += st.hp ?? 0;
    s.maxMana += st.mana ?? 0;
    s.armor += st.armor ?? 0;
    s.mr += st.mr ?? 0;
    s.ms += st.ms ?? 0;
    s.haste += st.haste ?? 0;
  }
  if (h.def === 'rook' && u.hp < s.maxHp * ROOK.gritBelow) {
    s.armor += ROOK.gritArmor;
    s.mr += ROOK.gritArmor;
  }
  if (h.msBuffT > 0) s.ms *= 1 + h.msBuff;
  return s;
}

/** Effective movement speed now. */
export function moveSpeed(u: Unit): number {
  let ms: number;
  if (u.h) ms = heroStats(u).ms;
  else if (u.kind === 'melee' || u.kind === 'caster' || u.kind === 'siege') ms = MINIONS[u.kind].ms;
  else return 0;
  if (u.slow > 0) ms *= 1 - u.slowPct;
  return ms;
}

export function abilityCooldown(m: Match, u: Unit, slot: Slot, rank = u.h!.ranks[slot]): number {
  const def = HEROES[u.h!.def].abilities[slot];
  const base = def.cd[Math.max(0, rank - 1)] ?? def.cd[0]!;
  return Math.max(def.floor ?? 0, (base * m.rules.cd * 100) / (100 + heroStats(u).haste));
}

/** Mana for a cast. COOLDOWN scales it with the cooldown, so faster spells don't run a hero dry sooner. */
export function abilityCost(m: Match, u: Unit, slot: Slot, rank = u.h!.ranks[slot]): number {
  const def = HEROES[u.h!.def].abilities[slot];
  return (def.mana[Math.max(0, rank - 1)] ?? 0) * m.rules.mana * m.rules.cd;
}

/** Raw damage (or shield) an ability does now, before resistances. */
export function abilityPower(u: Unit, slot: Slot, rank = u.h!.ranks[slot]): number {
  const def = HEROES[u.h!.def].abilities[slot];
  const st = heroStats(u);
  const base = def.base[Math.max(0, rank - 1)] ?? 0;
  if (u.h!.def === 'aster') return base + def.ratio * st.ap;
  if (slot === 1) return base + def.ratio * st.maxHp;
  return base + def.ratio * st.ad;
}

export function canRank(u: Unit, slot: Slot): boolean {
  const h = u.h!;
  if (h.points <= 0) return false;
  const rank = h.ranks[slot];
  if (rank >= MAX_RANK[slot]) return false;
  if (slot === 3) return h.level >= ULT_LEVELS[rank]!;
  return h.level >= 2 * rank + 1;
}

export function canCast(m: Match, u: Unit, slot: Slot): boolean {
  const h = u.h;
  if (!h || !u.alive || u.stun > 0 || h.cast || h.dash) return false;
  if (h.ranks[slot] <= 0 || h.cds[slot] > 1e-9) return false;
  return h.mana + 1e-9 >= abilityCost(m, u, slot);
}

/** Can units of `team` damage this structure yet? Towers fall in order, then the core. */
export function structureOpen(m: Match, s: Unit): boolean {
  if (s.kind === 'tower' && s.structure === 'outer') return true;
  const own = m.units.filter((u) => u.team === s.team && u.alive);
  if (s.kind === 'tower') return !own.some((u) => u.structure === 'outer');
  return !own.some((u) => u.kind === 'tower');
}

/** Has this side lost its inner tower? Then the enemy's waves come harder. */
export function breached(m: Match, team: Team): boolean {
  return m.units.some((u) => u.team === team && u.structure === 'inner' && !u.alive);
}

export function isStructure(u: Unit): boolean {
  return u.kind === 'tower' || u.kind === 'core';
}
export function isMinion(u: Unit): boolean {
  return u.kind === 'melee' || u.kind === 'caster' || u.kind === 'siege';
}
export function targetable(m: Match, by: Team, u: Unit): boolean {
  if (!u.alive || u.team === by) return false;
  if (isStructure(u)) return structureOpen(m, u);
  return true;
}

export function attackRange(u: Unit): number {
  if (u.h) return heroStats(u).range;
  if (isMinion(u)) return MINIONS[u.kind as MinionKind].range;
  if (u.kind === 'tower') return TOWER.range;
  return 0;
}

/** Basic attack damage before resistances (minions scale with time). */
export function attackDamage(m: Match, u: Unit): number {
  if (u.h) return heroStats(u).ad;
  if (isMinion(u)) {
    const d = MINIONS[u.kind as MinionKind];
    return d.dmg + d.dmgPerMin * minutes(m);
  }
  if (u.kind === 'tower') return TOWER.dmg + TOWER.dmgPerMin * minutes(m);
  return 0;
}

export function armorOf(u: Unit): number {
  if (u.h) return heroStats(u).armor;
  if (isMinion(u)) return MINIONS[u.kind as MinionKind].armor;
  return u.kind === 'core' ? CORE.armor : TOWER.armor;
}
export function mrOf(u: Unit): number {
  if (u.h) return heroStats(u).mr;
  return isStructure(u) ? 40 : 0;
}

/** Damage `amount` of `type` would do to `u` after resistances (no randomness). */
export function mitigated(u: Unit, amount: number, type: DamageType): number {
  if (type === 'true') return amount;
  const res = type === 'phys' ? armorOf(u) : mrOf(u);
  return (amount * 100) / (100 + Math.max(0, res));
}

// ---------------------------------------------------------------- creation

function baseUnit(m: Match, kind: UnitKind, team: Team, x: number, y: number, r: number, hp: number): Unit {
  return {
    id: m.nextId++,
    kind,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    face: team === 0 ? 0 : Math.PI,
    r,
    hp,
    maxHp: hp,
    alive: true,
    target: 0,
    atkCd: 0,
    windup: 0,
    windupTarget: 0,
    stun: 0,
    slow: 0,
    slowPct: 0,
    shield: 0,
    shieldT: 0,
    aggro: 0,
    aggroT: 0,
    lane: 0,
    stuckT: 0,
    streak: 0,
    streakTarget: 0,
    structure: null,
    lastHitBy: 0,
    lastHitAt: -1e9,
    h: null,
  };
}

function makeHero(m: Match, team: Team, def: HeroId): Unit {
  const d = HEROES[def];
  const u = baseUnit(m, 'hero', team, MAP.fountain[team], 0, d.r, d.hp.base);
  u.h = {
    def,
    level: 1,
    xp: 0,
    gold: START_GOLD,
    earned: 0,
    mana: d.mana.base,
    ranks: [0, 0, 0, 0],
    cds: [0, 0, 0, 0],
    points: 1,
    items: Array.from({ length: INVENTORY }, () => null),
    tonics: 0,
    tonicT: 0,
    cmd: { kind: 'idle' },
    cast: null,
    dash: null,
    recall: 0,
    respawn: 0,
    mark: 0,
    msBuff: 0,
    msBuffT: 0,
    hitHeroAt: -1e9,
    kills: 0,
    deaths: 0,
    cs: 0,
    csChances: 0,
    dmgToHeroes: 0,
  };
  return u;
}

export function createMatch(seed: number, opts: MatchOptions, rules: Rules = DEFAULT_RULES): Match {
  const m: Match = {
    rev: SIM_REV,
    seed: seed >>> 0,
    opts: { heroes: [...opts.heroes], tiers: [...opts.tiers], control: [...opts.control] },
    tick: 0,
    rng: createRng(seed >>> 0),
    heroes: [0, 0],
    units: [],
    projectiles: [],
    zones: [],
    nextId: 1,
    wave: 0,
    winner: -1,
    rules: { ...rules },
    goldTick: [0, 0],
    events: [],
    stats: { maxStuck: 0 },
    bots: [null, null],
  };
  for (const team of [0, 1] as Team[]) {
    const hero = makeHero(m, team, opts.heroes[team]);
    m.units.push(hero);
    m.heroes[team] = hero.id;
  }
  for (const team of [0, 1] as Team[]) {
    const core = baseUnit(m, 'core', team, MAP.core[team], 0, CORE.r, CORE.hp);
    m.units.push(core);
    for (const which of ['inner', 'outer'] as const) {
      const t = baseUnit(m, 'tower', team, MAP[which][team], 0, TOWER.r, TOWER.hp[which]);
      t.structure = which;
      m.units.push(t);
    }
  }
  return m;
}

function spawnWave(m: Match): void {
  const idx = m.wave++;
  const regular = idx >= WAVE.siegeFrom && idx % 3 === 0;
  const min = minutes(m);
  for (const team of [0, 1] as Team[]) {
    const siege = regular || breached(m, enemy(team));
    const dir = team === 0 ? 1 : -1;
    const x0 = MAP.core[team] + dir * 260;
    const lanes = [-110, 0, 110];
    const add = (kind: MinionKind, row: number, i: number) => {
      const d = MINIONS[kind];
      const hp = d.hp + d.hpPerMin * min;
      const u = baseUnit(m, kind, team, x0 - dir * row * 90, lanes[i]! * 0.8, d.r, hp);
      u.lane = lanes[i]!;
      m.units.push(u);
    };
    for (let i = 0; i < 3; i++) add('melee', 0, i);
    if (siege) add('siege', 1, 1);
    for (let i = 0; i < 3; i++) add('caster', siege ? 2 : 1, i);
  }
}

// ---------------------------------------------------------------- damage

interface DamageOpts {
  crit?: boolean;
  source: 'auto' | 'ability' | 'tower' | 'minion' | 'burn' | 'decay';
}

export function dealDamage(m: Match, src: Unit | null, dst: Unit, raw: number, type: DamageType, opts: DamageOpts): number {
  if (!dst.alive || raw <= 0) return 0;
  if (src && isStructure(dst) && !structureOpen(m, dst)) return 0;
  if (src && m.rules.drop && opts.source !== 'decay' && opts.source !== 'burn' && rand(m) < m.rules.drop) {
    pushEvent(m, { tick: m.tick, kind: 'dmg', unit: dst.id, x: dst.x, y: dst.y, amount: 0, dtype: type, crit: false, byHero: !!src.h });
    return 0;
  }
  let amount = raw;
  if (opts.source !== 'decay' && opts.source !== 'burn' && m.rules.entropy > 0) amount *= 1 + (rand(m) * 2 - 1) * 0.25 * m.rules.entropy;
  if (src && isStructure(dst)) {
    if (isMinion(src)) {
      amount *= MINIONS[src.kind as MinionKind].vsStructure * (breached(m, dst.team) ? BREACH_STRUCTURE_MULT : 1);
      const over = minutes(m) - OVERTIME.from;
      if (over > 0) amount *= 1 + OVERTIME.perMinute * over;
    } else if (src.h) {
      // Basic attacks on structures add half the hero's ability power, so a mage can take a tower too.
      if (opts.source === 'auto' && type === 'phys') amount += STRUCTURE_AP_RATIO * heroStats(src).ap;
      amount *= HERO_VS_STRUCTURE;
    }
    if (opts.source !== 'decay') {
      const covered = m.units.some((u) => u.alive && isMinion(u) && u.team === src.team && between(u, dst) <= TOWER.backdoorRadius);
      if (!covered) amount *= TOWER.backdoor;
    }
  }
  amount = mitigated(dst, amount, type);
  if (dst.shield > 0) {
    const absorbed = Math.min(dst.shield, amount);
    dst.shield -= absorbed;
    amount -= absorbed;
  }
  dst.hp -= amount;
  const srcHero = src?.h ? src : null;
  if (srcHero) {
    dst.lastHitBy = srcHero.id;
    dst.lastHitAt = m.tick;
  }
  if (dst.h) {
    dst.h.recall = 0;
    if (srcHero && srcHero.team !== dst.team) {
      srcHero.h!.hitHeroAt = m.tick;
      dst.h.hitHeroAt = m.tick;
      srcHero.h!.dmgToHeroes += amount;
      onHeroAttacksHero(m, srcHero, dst);
      if (opts.source === 'ability' && srcHero.h!.def === 'aster') dst.h.mark = ASTER.markSeconds;
    }
  }
  pushEvent(m, { tick: m.tick, kind: 'dmg', unit: dst.id, x: dst.x, y: dst.y, amount, dtype: type, crit: !!opts.crit, byHero: !!srcHero });
  if (dst.hp <= 0) kill(m, src, dst);
  return amount;
}

/** An enemy hero hit one of ours: nearby minions and towers turn on the attacker. */
function onHeroAttacksHero(m: Match, attacker: Unit, victim: Unit): void {
  for (const u of m.units) {
    if (!u.alive || u.team !== victim.team) continue;
    if (isMinion(u)) {
      if (between(u, victim) <= WAVE.callRadius && between(u, attacker) <= WAVE.acquire) {
        u.aggro = attacker.id;
        u.aggroT = WAVE.aggroSeconds;
      }
    } else if (u.kind === 'tower') {
      if (gap(u, victim) <= TOWER.range && gap(u, attacker) <= TOWER.range) {
        u.aggro = attacker.id;
        u.aggroT = TOWER.aggroSeconds;
        u.target = attacker.id;
      }
    }
  }
}

function giveGold(m: Match, hero: Unit, amount: number, x: number, y: number): void {
  const g = amount * m.rules.gold;
  hero.h!.gold += g;
  hero.h!.earned += g;
  m.goldTick[hero.team] += g;
  pushEvent(m, { tick: m.tick, kind: 'gold', hero: hero.id, x, y, amount: g });
}

export function giveXp(m: Match, hero: Unit, amount: number): void {
  const h = hero.h!;
  if (h.level >= MAX_LEVEL) return;
  h.xp += amount;
  while (h.level < MAX_LEVEL && h.xp >= xpToNext(h.level)) {
    const before = heroStats(hero);
    h.xp -= xpToNext(h.level);
    h.level++;
    h.points++;
    const after = heroStats(hero);
    if (hero.alive) {
      hero.hp += after.maxHp - before.maxHp;
      h.mana += after.maxMana - before.maxMana;
    }
    hero.maxHp = after.maxHp;
    pushEvent(m, { tick: m.tick, kind: 'level', hero: hero.id, level: h.level });
  }
  if (h.level >= MAX_LEVEL) h.xp = 0;
}

function kill(m: Match, src: Unit | null, dst: Unit): void {
  dst.alive = false;
  dst.hp = 0;
  const foe = enemy(dst.team);
  const foeHero = heroOf(m, foe);
  if (isMinion(dst)) {
    const d = MINIONS[dst.kind as MinionKind];
    const killer = src?.h ? src : null;
    if (killer) {
      killer.h!.cs++;
      giveGold(m, killer, d.gold, dst.x, dst.y);
    }
    // XP goes to enemy heroes in range; a minion dying near one is a last hit it could have had.
    if (foeHero.alive && between(foeHero, dst) <= XP_RADIUS) giveXp(m, foeHero, d.xp);
    const free = foeHero.h!.recall <= 0 && m.tick - foeHero.h!.hitHeroAt > CS_BUSY_SECONDS * HZ;
    if (foeHero.alive && ((free && between(foeHero, dst) <= CS_RADIUS) || killer === foeHero)) foeHero.h!.csChances++;
  } else if (dst.h) {
    const h = dst.h;
    h.deaths++;
    h.respawn = respawnSeconds(h.level);
    h.cast = null;
    h.dash = null;
    h.recall = 0;
    h.cmd = { kind: 'idle' };
    dst.windup = 0;
    dst.stun = 0;
    dst.slow = 0;
    dst.shield = 0;
    const credited = src?.h && src.team === foe ? src : dst.lastHitBy === foeHero.id && m.tick - dst.lastHitAt <= ASSIST_SECONDS * HZ ? foeHero : null;
    if (credited) {
      credited.h!.kills++;
      giveGold(m, credited, KILL_GOLD, dst.x, dst.y);
      giveXp(m, credited, killXp(h.level));
    }
    pushEvent(m, { tick: m.tick, kind: 'kill', victim: dst.id, killer: credited?.id ?? src?.id ?? 0, x: dst.x, y: dst.y });
  } else if (dst.kind === 'tower') {
    giveGold(m, foeHero, TOWER.gold, dst.x, dst.y);
    pushEvent(m, { tick: m.tick, kind: 'down', unit: dst.id, x: dst.x, y: dst.y, structure: 'tower' });
  } else if (dst.kind === 'core') {
    pushEvent(m, { tick: m.tick, kind: 'down', unit: dst.id, x: dst.x, y: dst.y, structure: 'core' });
    if (m.winner === -1) m.winner = foe;
  }
}

// ---------------------------------------------------------------- commands

export interface CommandResult {
  ok: boolean;
  reason?: string;
}

/** Can this hero use the shop right now (in its fountain, or dead)? */
export function canShop(m: Match, u: Unit): boolean {
  return !u.alive || inFountain(u.team, u.x, u.y);
}

/** Gold this hero would pay for an item, after the parts it already holds. */
export function priceFor(u: Unit, id: ItemId): { cost: number; uses: number[] } {
  const def = ITEMS[id];
  const items = u.h!.items;
  const uses: number[] = [];
  let cost = def.cost;
  for (const part of def.from) {
    const at = items.findIndex((it, i) => it === part && !uses.includes(i));
    if (at >= 0) {
      uses.push(at);
      cost -= ITEMS[part].cost;
    }
  }
  return { cost: Math.max(0, cost), uses };
}

function buy(m: Match, u: Unit, item: ItemId | 'tonic'): CommandResult {
  const h = u.h!;
  if (!canShop(m, u)) return { ok: false, reason: 'shop only in your fountain' };
  if (item === 'tonic') {
    if (h.tonics >= TONIC.max) return { ok: false, reason: 'tonics full' };
    if (h.gold + 1e-9 < TONIC.cost) return { ok: false, reason: 'not enough gold' };
    h.gold -= TONIC.cost;
    h.tonics++;
    return { ok: true };
  }
  const def = ITEMS[item];
  if (def.unique && h.items.includes(item)) return { ok: false, reason: 'already owned' };
  const { cost, uses } = priceFor(u, item);
  if (h.gold + 1e-9 < cost) return { ok: false, reason: 'not enough gold' };
  const free = h.items.filter((it) => it === null).length + uses.length;
  if (free < 1) return { ok: false, reason: 'inventory full' };
  const before = heroStats(u);
  for (const i of uses) h.items[i] = null;
  const slot = h.items.indexOf(null);
  h.items[slot] = item;
  h.gold -= cost;
  const after = heroStats(u);
  u.hp += Math.max(0, after.maxHp - before.maxHp);
  h.mana += Math.max(0, after.maxMana - before.maxMana);
  u.maxHp = after.maxHp;
  return { ok: true };
}

function sell(m: Match, u: Unit, index: number): CommandResult {
  const h = u.h!;
  if (!canShop(m, u)) return { ok: false, reason: 'shop only in your fountain' };
  const id = h.items[index];
  if (!id) return { ok: false, reason: 'empty slot' };
  h.items[index] = null;
  h.gold += Math.floor(ITEMS[id].cost * SELL_SHARE);
  const st = heroStats(u);
  u.maxHp = st.maxHp;
  u.hp = Math.min(u.hp, st.maxHp);
  h.mana = Math.min(h.mana, st.maxMana);
  return { ok: true };
}

/** The target a touch attack button picks: the enemy hero first, or the minion closest to a last hit. */
export function smartTarget(m: Match, u: Unit, mode: 'hero' | 'farm'): Unit | null {
  const range = attackRange(u);
  const foe = heroOf(m, enemy(u.team));
  if (mode === 'hero' && foe.alive && gap(u, foe) <= range + 260) return foe;
  const reach = range + (mode === 'farm' ? 260 : 160);
  const hit = attackDamage(m, u);
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const t of m.units) {
    if (!isMinion(t) || !targetable(m, u.team, t) || gap(u, t) > reach) continue;
    const dmg = mitigated(t, hit, 'phys');
    // Killable minions first, lowest health first; then the weakest.
    const score = (t.hp <= dmg ? 0 : 1e6) + t.hp + gap(u, t) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  if (best) return best;
  if (mode === 'farm' || !foe.alive) {
    for (const t of m.units) if (isStructure(t) && targetable(m, u.team, t) && gap(u, t) <= range + 160) return t;
  }
  return mode === 'hero' && foe.alive && gap(u, foe) <= range + 500 ? foe : null;
}

/** A point a unit of radius r can stand on: pushed out of any standing structure, toward the lane's middle line. */
function clearOfStructures(m: Match, x: number, y: number, r: number): [number, number] {
  for (const s of m.units) {
    if (!s.alive || !isStructure(s)) continue;
    const min = s.r + r + 4;
    const dx = x - s.x;
    const dy = y - s.y;
    const d = Math.hypot(dx, dy);
    if (d >= min) continue;
    // Step out sideways (the lane runs along x), on whichever side the point already leans to.
    const side = dy !== 0 ? Math.sign(dy) : 1;
    const ox = Math.abs(dx) < min ? dx : Math.sign(dx) * min;
    return walkable(s.x + ox, s.y + side * Math.sqrt(Math.max(0, min * min - ox * ox)), r);
  }
  return [x, y];
}

export function command(m: Match, team: Team, cmd: Command): CommandResult {
  if (m.winner !== -1) return { ok: false, reason: 'match over' };
  const u = heroOf(m, team);
  const h = u.h!;
  switch (cmd.type) {
    case 'level': {
      if (!canRank(u, cmd.slot)) return { ok: false, reason: 'cannot rank up' };
      h.ranks[cmd.slot]++;
      h.points--;
      return { ok: true };
    }
    case 'buy':
      return buy(m, u, cmd.item);
    case 'sell':
      return sell(m, u, cmd.index);
    default:
      break;
  }
  if (!u.alive) return { ok: false, reason: 'dead' };
  switch (cmd.type) {
    case 'move': {
      const [x, y] = clearOfStructures(m, ...walkable(cmd.x, cmd.y, u.r), u.r);
      h.cmd = { kind: 'move', x, y };
      cancelAttack(u);
      h.recall = 0;
      if (!h.cast && !h.dash && u.stun <= 0) aimVelocity(u, x, y);
      return { ok: true };
    }
    case 'amove': {
      const [x, y] = clearOfStructures(m, ...walkable(cmd.x, cmd.y, u.r), u.r);
      let best: Unit | null = null;
      let bestD = 420;
      for (const t of m.units) {
        if (!targetable(m, team, t)) continue;
        const d = dist(t.x, t.y, x, y) - t.r;
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
      h.recall = 0;
      if (best) {
        if (h.cmd.kind !== 'attack' || h.cmd.target !== best.id) cancelAttack(u);
        h.cmd = { kind: 'attack', target: best.id };
      } else {
        h.cmd = { kind: 'amove', x, y };
        cancelAttack(u);
      }
      return { ok: true };
    }
    case 'attack': {
      const t = unitById(m, cmd.target);
      if (!t || !targetable(m, team, t)) return { ok: false, reason: 'not a target' };
      if (h.cmd.kind !== 'attack' || h.cmd.target !== t.id) cancelAttack(u);
      h.cmd = { kind: 'attack', target: t.id };
      h.recall = 0;
      return { ok: true };
    }
    case 'smart': {
      const t = smartTarget(m, u, cmd.mode);
      if (!t) return { ok: false, reason: 'nothing in range' };
      if (h.cmd.kind !== 'attack' || h.cmd.target !== t.id) cancelAttack(u);
      h.cmd = { kind: 'attack', target: t.id };
      h.recall = 0;
      return { ok: true };
    }
    case 'stop': {
      h.cmd = { kind: 'idle' };
      cancelAttack(u);
      return { ok: true };
    }
    case 'tonic': {
      if (h.tonics <= 0) return { ok: false, reason: 'no tonics' };
      if (h.tonicT > 0) return { ok: false, reason: 'already drinking' };
      h.tonics--;
      h.tonicT = TONIC.seconds;
      return { ok: true };
    }
    case 'recall': {
      if (h.recall > 0) return { ok: false, reason: 'already recalling' };
      if (h.cast || h.dash) return { ok: false, reason: 'busy' };
      h.recall = RECALL_SECONDS;
      h.cmd = { kind: 'idle' };
      cancelAttack(u);
      return { ok: true };
    }
    case 'cast':
      return cast(m, u, cmd.slot, cmd.x, cmd.y);
  }
}

function cancelAttack(u: Unit): void {
  if (u.windup > 0) {
    u.windup = 0;
    u.atkCd = 0;
  }
}

/** Point the velocity at a goal straight away, so a fresh move order shows before the next tick. */
function aimVelocity(u: Unit, x: number, y: number): void {
  const d = dist(u.x, u.y, x, y);
  if (d < 1) {
    u.vx = 0;
    u.vy = 0;
    return;
  }
  const s = moveSpeed(u);
  u.vx = ((x - u.x) / d) * s;
  u.vy = ((y - u.y) / d) * s;
  u.face = Math.atan2(y - u.y, x - u.x);
}

function cast(m: Match, u: Unit, slot: Slot, tx: number, ty: number): CommandResult {
  const h = u.h!;
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return { ok: false, reason: 'bad aim' };
  if (h.ranks[slot] <= 0) return { ok: false, reason: 'not learned' };
  if (u.stun > 0) return { ok: false, reason: 'stunned' };
  if (h.cast || h.dash) return { ok: false, reason: 'busy' };
  if (h.cds[slot] > 1e-9) return { ok: false, reason: 'on cooldown' };
  const cost = abilityCost(m, u, slot);
  if (h.mana + 1e-9 < cost) return { ok: false, reason: 'not enough mana' };
  h.mana -= cost;
  h.cds[slot] = abilityCooldown(m, u, slot);
  h.recall = 0;
  cancelAttack(u);
  const def = HEROES[h.def].abilities[slot];
  if (Math.abs(tx - u.x) + Math.abs(ty - u.y) > 1) u.face = Math.atan2(ty - u.y, tx - u.x);
  pushEvent(m, { tick: m.tick, kind: 'cast', hero: u.id, slot, x: tx, y: ty });
  // Telegraphs that start at the cast, so they can be read and dodged.
  if (h.def === 'aster' && slot === 3) {
    const a = u.face;
    m.zones.push({
      id: m.nextId++,
      team: u.team,
      owner: u.id,
      kind: 'beam',
      x: u.x,
      y: u.y,
      x2: u.x + Math.cos(a) * def.range,
      y2: u.y + Math.sin(a) * def.range,
      r: def.size,
      t: def.windup,
      total: def.windup,
      dmg: abilityPower(u, slot),
    });
  }
  if (def.windup > 0) {
    h.cast = { slot, t: def.windup, x: tx, y: ty };
    u.vx = 0;
    u.vy = 0;
  } else fire(m, u, slot, tx, ty);
  return { ok: true };
}

/** An ability's effect, when its windup ends. */
function fire(m: Match, u: Unit, slot: Slot, tx: number, ty: number): void {
  const h = u.h!;
  const def = HEROES[h.def].abilities[slot];
  const dx = tx - u.x;
  const dy = ty - u.y;
  const len = Math.hypot(dx, dy);
  const ang = len > 1 ? Math.atan2(dy, dx) : u.face;
  u.face = ang;
  const power = abilityPower(u, slot);
  if (h.def === 'aster') {
    if (slot === 0) {
      m.projectiles.push({
        id: m.nextId++,
        team: u.team,
        owner: u.id,
        kind: 'bolt',
        x: u.x + Math.cos(ang) * u.r,
        y: u.y + Math.sin(ang) * u.r,
        target: 0,
        vx: Math.cos(ang) * ASTER.boltSpeed,
        vy: Math.sin(ang) * ASTER.boltSpeed,
        speed: ASTER.boltSpeed,
        r: def.size,
        left: def.range - u.r,
        dmg: power,
        crit: false,
      });
    } else if (slot === 1) {
      const reach = Math.min(def.range, len);
      const [x, y] = walkable(u.x + Math.cos(ang) * reach, u.y + Math.sin(ang) * reach, 0);
      m.zones.push({ id: m.nextId++, team: u.team, owner: u.id, kind: 'well', x, y, x2: x, y2: y, r: def.size, t: ASTER.wellDelay, total: ASTER.wellDelay, dmg: power });
    } else if (slot === 2) {
      const reach = Math.min(def.range, len);
      const [x, y] = walkable(u.x + Math.cos(ang) * reach, u.y + Math.sin(ang) * reach, u.r);
      const [px, py] = pushOutOfStructures(m, x, y, u.r);
      u.x = px;
      u.y = py;
      u.vx = 0;
      u.vy = 0;
      if (h.cmd.kind === 'move') h.cmd = { kind: 'idle' };
    }
    // Slot 3 (the beam) resolves as its zone.
  } else {
    if (slot === 0) {
      let dealt = 0;
      for (const t of m.units) {
        if (!t.alive || t.team === u.team || isStructure(t)) continue;
        if (between(u, t) - t.r > def.range) continue;
        const a = Math.atan2(t.y - u.y, t.x - u.x);
        let diff = Math.abs(a - ang) % (Math.PI * 2);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        // Units the arc's edge touches count too.
        const widen = Math.asin(Math.min(1, t.r / Math.max(t.r, between(u, t))));
        if (diff > ROOK.coneHalfAngle + widen) continue;
        const done = dealDamage(m, u, t, power, 'phys', { source: 'ability' });
        dealt += done * (t.h ? ROOK.healHero : ROOK.healMinion);
      }
      if (dealt > 0) heal(m, u, dealt);
    } else if (slot === 1) {
      u.shield = power;
      u.shieldT = ROOK.shieldSeconds;
      h.msBuff = ROOK.braceSpeed;
      h.msBuffT = ROOK.braceSpeedSeconds;
    } else if (slot === 2) {
      const reach = Math.min(def.range, Math.max(len, def.range));
      const [x, y] = walkable(u.x + Math.cos(ang) * reach, u.y + Math.sin(ang) * reach, u.r);
      h.dash = { x, y, speed: ROOK.chargeSpeed, slot, leap: false };
    } else {
      const reach = Math.min(def.range, len);
      const [x, y] = walkable(u.x + Math.cos(ang) * reach, u.y + Math.sin(ang) * reach, u.r);
      const d = dist(u.x, u.y, x, y);
      h.dash = { x, y, speed: Math.max(1, d / ROOK.leapSeconds), slot, leap: true };
      m.zones.push({ id: m.nextId++, team: u.team, owner: u.id, kind: 'slam', x, y, x2: x, y2: y, r: def.size, t: ROOK.leapSeconds, total: ROOK.leapSeconds, dmg: power });
    }
  }
}

function heal(m: Match, u: Unit, amount: number): void {
  const before = u.hp;
  u.hp = Math.min(u.maxHp, u.hp + amount);
  if (u.hp > before + 0.5) pushEvent(m, { tick: m.tick, kind: 'heal', unit: u.id, amount: u.hp - before });
}

function pushOutOfStructures(m: Match, x: number, y: number, r: number): [number, number] {
  for (const s of m.units) {
    if (!s.alive || !isStructure(s)) continue;
    const d = dist(x, y, s.x, s.y);
    const min = s.r + r;
    if (d < min) {
      const nx = d > 0.01 ? (x - s.x) / d : 0;
      const ny = d > 0.01 ? (y - s.y) / d : 1;
      x = s.x + nx * min;
      y = s.y + ny * min;
    }
  }
  return walkable(x, y, r);
}

// ---------------------------------------------------------------- one tick

/** A bot (or anything else) that controls a side: called every tick for each side it drives. */
export type Brain = (m: Match, team: Team) => void;

export function stepMatch(m: Match, brain: Brain | null): void {
  if (m.winner !== -1) return;
  m.tick++;
  m.goldTick[0] = 0;
  m.goldTick[1] = 0;
  const t = seconds(m);
  // Drop old events (the view reads the last few seconds).
  if (m.events.length > 0 && m.events[0]!.tick < m.tick - 3 * HZ) m.events = m.events.filter((e) => e.tick >= m.tick - 3 * HZ);

  if (t >= WAVE.first + m.wave * WAVE.every) spawnWave(m);

  if (brain) for (const team of [0, 1] as Team[]) if (m.opts.control[team] === 'bot') brain(m, team);

  const forward = m.tick % 2 === 0;
  const n = m.units.length;
  for (let k = 0; k < n; k++) {
    const u = m.units[forward ? k : n - 1 - k]!;
    if (u.h) updateHero(m, u);
    else if (!u.alive) continue;
    else if (isMinion(u)) updateMinion(m, u);
    else if (u.kind === 'tower') updateTower(m, u);
  }
  if (m.winner !== -1) return;
  moveUnits(m);
  updateProjectiles(m);
  updateZones(m);
  overtime(m);
  // Remove the dead (heroes stay, waiting to respawn; structures stay as rubble).
  if (m.units.some((u) => !u.alive && isMinion(u))) m.units = m.units.filter((u) => u.alive || !isMinion(u));
  if (m.winner === -1 && t >= HARD_CAP_SECONDS) m.winner = decideOnStructures(m);
}

function decideOnStructures(m: Match): Team {
  const score = (team: Team) => m.units.filter((u) => u.team === team && isStructure(u)).reduce((s, u) => s + (u.alive ? u.hp / u.maxHp : 0), 0);
  return score(0) >= score(1) ? 0 : 1;
}

function overtime(m: Match): void {
  const min = minutes(m);
  if (min < OVERTIME.decayFrom) return;
  // Only the front structure decays, so towers still fall in order.
  const fronts = ([0, 1] as Team[]).map((team) => m.units.find((u) => u.team === team && u.alive && isStructure(u) && structureOpen(m, u)));
  const bite = (u: Unit) => OVERTIME.decay * u.maxHp * DT;
  const [a, b] = fronts;
  // Both cores would fall this tick: the one with less left goes first, a dead heat is a coin
  // toss, and the other lasts the tick. Otherwise blue, decaying first, would lose every tie.
  if (a && b && a.kind === 'core' && b.kind === 'core' && a.hp <= bite(a) && b.hp <= bite(b)) {
    const first = a.hp / a.maxHp < b.hp / b.maxHp ? 0 : b.hp / b.maxHp < a.hp / a.maxHp ? 1 : rand(m) < 0.5 ? 0 : 1;
    fronts[1 - first] = undefined;
  }
  for (const front of fronts) if (front) dealDamage(m, null, front, bite(front), 'true', { source: 'decay' });
}

function tickTimers(u: Unit): void {
  if (u.atkCd > 0) u.atkCd = Math.max(0, u.atkCd - DT);
  if (u.stun > 0) u.stun = Math.max(0, u.stun - DT);
  if (u.slow > 0) u.slow = Math.max(0, u.slow - DT);
  if (u.shieldT > 0) {
    u.shieldT = Math.max(0, u.shieldT - DT);
    if (u.shieldT === 0) u.shield = 0;
  }
  if (u.aggroT > 0) {
    u.aggroT = Math.max(0, u.aggroT - DT);
    if (u.aggroT === 0) u.aggro = 0;
  }
}

function updateHero(m: Match, u: Unit): void {
  const h = u.h!;
  if (!u.alive) {
    u.vx = 0;
    u.vy = 0;
    h.respawn -= DT;
    if (h.respawn <= 0) {
      const st = heroStats(u);
      u.alive = true;
      u.x = MAP.fountain[u.team];
      u.y = 0;
      u.maxHp = st.maxHp;
      u.hp = st.maxHp;
      h.mana = st.maxMana;
      h.respawn = 0;
      h.mark = 0;
      u.lastHitBy = 0;
    }
    return;
  }
  tickTimers(u);
  for (let i = 0; i < 4; i++) if (h.cds[i]! > 0) h.cds[i] = Math.max(0, h.cds[i]! - DT);
  if (h.mark > 0) h.mark = Math.max(0, h.mark - DT);
  if (h.msBuffT > 0) h.msBuffT = Math.max(0, h.msBuffT - DT);
  const st = heroStats(u);
  u.maxHp = st.maxHp;
  // Regeneration, tonics and the fountain.
  let regen = st.hpRegen;
  if (h.tonicT > 0) {
    regen += TONIC.heal / TONIC.seconds;
    h.tonicT = Math.max(0, h.tonicT - DT);
  }
  let manaRegen = st.manaRegen;
  if (inFountain(u.team, u.x, u.y)) {
    regen += FOUNTAIN_HEAL * st.maxHp;
    manaRegen += FOUNTAIN_HEAL * st.maxMana;
  }
  u.hp = Math.min(st.maxHp, u.hp + regen * DT);
  h.mana = Math.min(st.maxMana, h.mana + manaRegen * DT);
  if (inFountain(enemy(u.team), u.x, u.y)) dealDamage(m, null, u, FOUNTAIN_BURN * DT, 'true', { source: 'burn' });
  if (!u.alive) return;
  if (seconds(m) >= WAVE.first) {
    const g = PASSIVE_GOLD * m.rules.gold * DT;
    h.gold += g;
    h.earned += g;
    m.goldTick[u.team] += g;
  }

  // A recall channel.
  if (h.recall > 0) {
    u.vx = 0;
    u.vy = 0;
    h.recall -= DT;
    if (h.recall <= 0) {
      h.recall = 0;
      u.x = MAP.fountain[u.team];
      u.y = 0;
      h.cmd = { kind: 'idle' };
    }
    return;
  }
  // Dashes and leaps move the hero themselves.
  if (h.dash) {
    dashStep(m, u);
    return;
  }
  if (u.stun > 0) {
    if (h.cast && !(h.def === 'aster' && h.cast.slot === 3)) h.cast = null;
    u.windup = 0;
    u.vx = 0;
    u.vy = 0;
    return;
  }
  if (h.cast) {
    u.vx = 0;
    u.vy = 0;
    h.cast.t -= DT;
    if (h.cast.t <= 1e-9) {
      const c = h.cast;
      h.cast = null;
      fire(m, u, c.slot, c.x, c.y);
    }
    return;
  }
  // Basic attacks and movement from the current order.
  const cmd = h.cmd;
  let goal: [number, number] | null = null;
  let target: Unit | undefined;
  if (cmd.kind === 'attack') {
    target = unitById(m, cmd.target);
    if (!target || !targetable(m, u.team, target)) {
      h.cmd = { kind: 'idle' };
      target = undefined;
    }
  } else if (cmd.kind === 'amove') {
    // Attack-move: take the nearest enemy that comes in range on the way.
    let best: Unit | null = null;
    let bestD = st.range + 60;
    for (const t of m.units) {
      if (!targetable(m, u.team, t)) continue;
      const d = gap(u, t);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    if (best) target = best;
    else goal = [cmd.x, cmd.y];
  } else if (cmd.kind === 'move') goal = [cmd.x, cmd.y];

  if (u.windup > 0) {
    u.vx = 0;
    u.vy = 0;
    const t = unitById(m, u.windupTarget);
    if (!t || !targetable(m, u.team, t)) {
      // The target died mid-swing: the swing is refunded.
      u.windup = 0;
      u.atkCd = 0;
      return;
    }
    u.windup -= DT;
    if (u.windup <= 1e-9) {
      u.windup = 0;
      heroAttackLands(m, u, t, st);
    }
    return;
  }
  if (target) {
    u.face = Math.atan2(target.y - u.y, target.x - u.x);
    if (gap(u, target) <= st.range) {
      u.vx = 0;
      u.vy = 0;
      if (u.atkCd <= 1e-9) {
        u.windup = 0.3 / st.as;
        u.windupTarget = target.id;
        u.atkCd = 1 / st.as;
      }
      return;
    }
    goal = [target.x, target.y];
  }
  if (goal) {
    const d = dist(u.x, u.y, goal[0], goal[1]);
    if (d < 8) {
      u.vx = 0;
      u.vy = 0;
      if (cmd.kind === 'move' || cmd.kind === 'amove') h.cmd = { kind: 'idle' };
    } else aimVelocity(u, goal[0], goal[1]);
  } else {
    u.vx = 0;
    u.vy = 0;
  }
}

function heroAttackLands(m: Match, u: Unit, t: Unit, st: HeroStats): void {
  const crit = rand(m) < 0.5 * m.rules.entropy;
  let dmg = st.ad * (crit ? CRIT_MULT : 1);
  if (HEROES[u.h!.def].projSpeed > 0) {
    m.projectiles.push({ id: m.nextId++, team: u.team, owner: u.id, kind: 'auto', x: u.x, y: u.y, target: t.id, vx: 0, vy: 0, speed: HEROES[u.h!.def].projSpeed, r: 0, left: 0, dmg, crit });
  } else {
    dealDamage(m, u, t, dmg, 'phys', { crit, source: 'auto' });
  }
}

function dashStep(m: Match, u: Unit): void {
  const h = u.h!;
  const d = h.dash!;
  const left = dist(u.x, u.y, d.x, d.y);
  const stepLen = Math.min(left, d.speed * DT);
  const ang = Math.atan2(d.y - u.y, d.x - u.x);
  const nx = u.x + Math.cos(ang) * stepLen;
  const ny = u.y + Math.sin(ang) * stepLen;
  if (!d.leap) {
    // Rook's charge stops at the first enemy it reaches along the way.
    let hit: Unit | null = null;
    let hitT = Infinity;
    for (const t of m.units) {
      if (!t.alive || t.team === u.team || isStructure(t)) continue;
      const s = segDist(t.x, t.y, u.x, u.y, nx, ny);
      if (s.d <= t.r + u.r && s.t < hitT) {
        hitT = s.t;
        hit = t;
      }
    }
    if (hit) {
      u.x += (nx - u.x) * hitT;
      u.y += (ny - u.y) * hitT;
      u.vx = 0;
      u.vy = 0;
      h.dash = null;
      dealDamage(m, u, hit, abilityPower(u, 2), 'phys', { source: 'ability' });
      if (hit.h && hit.alive) {
        hit.stun = Math.max(hit.stun, ROOK.chargeStun);
        hit.h.cast = hit.h.cast && !(hit.h.def === 'aster' && hit.h.cast.slot === 3) ? null : hit.h.cast;
      }
      if (hit.alive) h.cmd = { kind: 'attack', target: hit.id };
      const [px, py] = pushOutOfStructures(m, u.x, u.y, u.r);
      u.x = px;
      u.y = py;
      return;
    }
  }
  u.vx = (nx - u.x) / DT;
  u.vy = (ny - u.y) / DT;
  u.x = nx;
  u.y = ny;
  u.face = ang;
  if (left - stepLen < 1) {
    h.dash = null;
    const [px, py] = pushOutOfStructures(m, u.x, u.y, u.r);
    u.x = px;
    u.y = py;
    if (h.cmd.kind === 'move') h.cmd = { kind: 'idle' };
  }
}

function updateMinion(m: Match, u: Unit): void {
  tickTimers(u);
  const def = MINIONS[u.kind as MinionKind];
  if (u.stun > 0) {
    u.vx = 0;
    u.vy = 0;
    u.windup = 0;
    return;
  }
  // Targeting: a hero we were called against, else keep a target in reach, else the best by priority.
  let target = u.aggroT > 0 ? unitById(m, u.aggro) : undefined;
  if (target && (!targetable(m, u.team, target) || between(u, target) > WAVE.acquire * 1.3)) {
    target = undefined;
    u.aggro = 0;
    u.aggroT = 0;
  }
  if (!target) {
    const cur = unitById(m, u.target);
    const keep = cur && targetable(m, u.team, cur) && gap(u, cur) <= WAVE.acquire && (isMinion(cur) || (m.tick + u.id) % 8 !== 0);
    target = keep ? cur : pickMinionTarget(m, u);
  }
  u.target = target?.id ?? 0;

  if (u.windup > 0) {
    u.vx = 0;
    u.vy = 0;
    u.windup -= DT;
    if (u.windup <= 1e-9) {
      u.windup = 0;
      const t = unitById(m, u.windupTarget);
      if (t && targetable(m, u.team, t)) {
        const dmg = attackDamage(m, u);
        if (def.projSpeed > 0) m.projectiles.push({ id: m.nextId++, team: u.team, owner: u.id, kind: 'minion', x: u.x, y: u.y, target: t.id, vx: 0, vy: 0, speed: def.projSpeed, r: 0, left: 0, dmg, crit: false });
        else dealDamage(m, u, t, dmg, 'phys', { source: 'minion' });
      }
    }
    return;
  }
  if (target) {
    u.face = Math.atan2(target.y - u.y, target.x - u.x);
    if (gap(u, target) <= def.range) {
      u.vx = 0;
      u.vy = 0;
      if (u.atkCd <= 1e-9) {
        u.windup = 0.25 / def.as;
        u.windupTarget = target.id;
        u.atkCd = 1 / def.as;
      }
      return;
    }
    aimVelocity(u, target.x, target.y);
    return;
  }
  // March down the lane toward the enemy core, and wait at it while it can't be hit yet.
  const goalX = MAP.core[enemy(u.team)];
  if (Math.abs(u.x - goalX) < CORE.r + u.r + 40) {
    u.vx = 0;
    u.vy = 0;
    return;
  }
  aimVelocity(u, goalX, u.lane);
}

function pickMinionTarget(m: Match, u: Unit): Unit | undefined {
  let best: Unit | undefined;
  let bestScore = Infinity;
  for (const t of m.units) {
    if (!targetable(m, u.team, t)) continue;
    const d = gap(u, t);
    if (d > WAVE.acquire) continue;
    // Minions first, then heroes, then structures; nearest within each.
    const tier = isMinion(t) ? 0 : t.h ? 1 : 2;
    const score = tier * 10_000 + d;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function updateTower(m: Match, u: Unit): void {
  tickTimers(u);
  let target = u.aggroT > 0 ? unitById(m, u.aggro) : unitById(m, u.target);
  if (target && (!targetable(m, u.team, target) || gap(u, target) > TOWER.range)) {
    target = undefined;
    if (u.aggroT > 0) {
      u.aggro = 0;
      u.aggroT = 0;
    }
  }
  if (!target) {
    // Nearest minion, else nearest hero.
    let bestScore = Infinity;
    for (const t of m.units) {
      if (!t.alive || t.team === u.team || isStructure(t)) continue;
      const d = gap(u, t);
      if (d > TOWER.range) continue;
      const score = (t.h ? 10_000 : 0) + d;
      if (score < bestScore) {
        bestScore = score;
        target = t;
      }
    }
  }
  u.target = target?.id ?? 0;
  if (!target || u.atkCd > 1e-9) return;
  u.atkCd = TOWER.period;
  let dmg: number;
  if (target.h) {
    u.streak = u.streakTarget === target.id ? Math.min(u.streak + 1, Math.round(TOWER.rampCap / TOWER.ramp)) : 0;
    u.streakTarget = target.id;
    dmg = attackDamage(m, u) * (1 + TOWER.ramp * u.streak);
  } else {
    u.streak = 0;
    u.streakTarget = 0;
    dmg = MINIONS[target.kind as MinionKind].towerShot * target.maxHp;
  }
  m.projectiles.push({ id: m.nextId++, team: u.team, owner: u.id, kind: 'tower', x: u.x, y: u.y, target: target.id, vx: 0, vy: 0, speed: TOWER.projSpeed, r: 0, left: 0, dmg, crit: false });
}

function moveUnits(m: Match): void {
  const movers = m.units.filter((u) => u.alive && !isStructure(u));
  const before = movers.map((u) => [u.x, u.y] as const);
  const wanted = movers.map((u) => Math.hypot(u.vx, u.vy));
  for (const u of movers) {
    if (u.h?.dash) continue; // dashes moved already
    u.x += u.vx * DT;
    u.y += u.vy * DT;
  }
  // Soft separation: overlapping units push apart, heavier ones less. A unit stuck for a while ghosts through the crowd.
  const mass = (u: Unit) => (u.h ? 3 : u.kind === 'siege' ? 2 : 1);
  const ghost = (u: Unit) => !!u.h?.dash || u.stuckT > 1.5;
  for (let i = 0; i < movers.length; i++) {
    const a = movers[i]!;
    if (ghost(a)) continue;
    for (let j = i + 1; j < movers.length; j++) {
      const b = movers[j]!;
      if (ghost(b)) continue;
      const min = (a.r + b.r) * 0.9;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      const nx = d > 0.01 ? dx / d : a.id < b.id ? 1 : -1;
      const ny = d > 0.01 ? dy / d : 0;
      const push = (min - d) * 0.5;
      const wa = mass(b) / (mass(a) + mass(b));
      a.x -= nx * push * wa;
      a.y -= ny * push * wa;
      b.x += nx * push * (1 - wa);
      b.y += ny * push * (1 - wa);
    }
  }
  movers.forEach((u, i) => {
    // Structures are solid: slide around them.
    for (const s of m.units) {
      if (!s.alive || !isStructure(s)) continue;
      const dx = u.x - s.x;
      const dy = u.y - s.y;
      const min = s.r + u.r;
      const d = Math.hypot(dx, dy);
      if (d < min) {
        const nx = d > 0.01 ? dx / d : 0;
        const ny = d > 0.01 ? dy / d : u.lane >= 0 ? 1 : -1;
        u.x = s.x + nx * min;
        u.y = s.y + ny * min;
        // Walking into it: slide along its edge instead, so a unit headed straight at a tower goes round it.
        if (!u.h?.dash && u.vx * nx + u.vy * ny < 0) {
          const tx = -ny;
          const ty = nx;
          const vt = u.vx * tx + u.vy * ty;
          const side = Math.abs(vt) > 1 ? Math.sign(vt) : (u.lane !== 0 ? Math.sign(u.lane) : u.id % 2 === 0 ? 1 : -1) * (ty >= 0 ? 1 : -1);
          const step = moveSpeed(u) * DT * 0.9;
          u.x += tx * side * step;
          u.y += ty * side * step;
        }
      }
    }
    const [x, y] = walkable(u.x, u.y, u.r);
    u.x = x;
    u.y = y;
    const [bx, by] = before[i]!;
    const moved = Math.hypot(u.x - bx, u.y - by);
    if (!u.h?.dash) {
      u.vx = (u.x - bx) / DT;
      u.vy = (u.y - by) / DT;
    }
    // Stuck: wanting to move but getting almost nowhere.
    const want = wanted[i]!;
    if (want > 1 && moved < want * DT * 0.2) {
      u.stuckT += DT;
      if (u.stuckT > m.stats.maxStuck) m.stats.maxStuck = u.stuckT;
      if (isMinion(u) && u.stuckT > 1) {
        u.lane = u.lane === 0 ? (u.id % 2 ? 140 : -140) : -u.lane;
        u.target = 0;
      }
    } else u.stuckT = 0;
  });
}

function updateProjectiles(m: Match): void {
  const keep: Projectile[] = [];
  for (const p of m.projectiles) {
    if (p.kind === 'bolt') {
      const nx = p.x + p.vx * DT;
      const ny = p.y + p.vy * DT;
      let hit: Unit | null = null;
      let hitT = Infinity;
      for (const t of m.units) {
        if (!t.alive || t.team === p.team || isStructure(t)) continue;
        const s = segDist(t.x, t.y, p.x, p.y, nx, ny);
        if (s.d <= t.r + p.r && s.t < hitT) {
          hitT = s.t;
          hit = t;
        }
      }
      if (hit) {
        const owner = unitById(m, p.owner) ?? null;
        dealDamage(m, owner, hit, p.dmg, 'magic', { source: 'ability' });
        continue;
      }
      p.left -= p.speed * DT;
      p.x = nx;
      p.y = ny;
      if (p.left > 0) keep.push(p);
      continue;
    }
    const t = unitById(m, p.target);
    if (!t || !t.alive) continue;
    const d = dist(p.x, p.y, t.x, t.y);
    const stepLen = p.speed * DT;
    if (d <= stepLen + t.r * 0.5) {
      const owner = unitById(m, p.owner) ?? null;
      if (p.kind === 'tower') dealDamage(m, owner, t, p.dmg, t.h ? 'phys' : 'true', { source: 'tower' });
      else if (p.kind === 'minion') dealDamage(m, owner, t, p.dmg, 'phys', { source: 'minion' });
      else {
        dealDamage(m, owner, t, p.dmg, 'phys', { crit: p.crit, source: 'auto' });
        // Afterglow: Aster's attack consumes her mark for bonus magic damage.
        if (owner?.h?.def === 'aster' && t.h && t.h.mark > 0 && t.alive) {
          t.h.mark = 0;
          const st = heroStats(owner);
          dealDamage(m, owner, t, ASTER.markBase + ASTER.markPerLevel * owner.h.level + ASTER.markRatio * st.ap, 'magic', { source: 'auto' });
        }
      }
      continue;
    }
    p.vx = ((t.x - p.x) / d) * p.speed;
    p.vy = ((t.y - p.y) / d) * p.speed;
    p.x += p.vx * DT;
    p.y += p.vy * DT;
    keep.push(p);
  }
  m.projectiles = keep;
}

function updateZones(m: Match): void {
  if (m.zones.length === 0) return;
  const keep: Zone[] = [];
  for (const z of m.zones) {
    z.t -= DT;
    if (z.t > 1e-9) {
      keep.push(z);
      continue;
    }
    const owner = unitById(m, z.owner) ?? null;
    for (const t of m.units) {
      if (!t.alive || t.team === z.team || isStructure(t)) continue;
      let inside: boolean;
      if (z.kind === 'beam') inside = segDist(t.x, t.y, z.x, z.y, z.x2, z.y2).d <= z.r + t.r;
      else inside = dist(t.x, t.y, z.x, z.y) <= z.r + t.r;
      if (!inside) continue;
      dealDamage(m, owner, t, z.dmg, z.kind === 'slam' ? 'phys' : 'magic', { source: 'ability' });
      if (!t.alive) continue;
      if (z.kind === 'well') {
        t.slow = ASTER.wellSlowSeconds;
        t.slowPct = Math.max(t.slow > 0 ? t.slowPct : 0, ASTER.wellSlow);
      } else if (z.kind === 'slam') {
        t.stun = Math.max(t.stun, ROOK.leapStun);
        if (t.h?.cast && !(t.h.def === 'aster' && t.h.cast.slot === 3)) t.h.cast = null;
      }
    }
  }
  m.zones = keep;
}

// ---------------------------------------------------------------- reading a match

/** A stable hash of everything that matters in a match (acceptance check: replays reproduce). */
export function matchHash(m: Match): string {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    const s = Number.isInteger(v) ? String(v) : v.toFixed(4);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 124, 0x01000193);
  };
  mix(m.tick);
  mix(m.winner);
  mix(m.wave);
  for (const u of m.units) {
    mix(u.id);
    mix(u.x);
    mix(u.y);
    mix(u.hp);
    mix(u.alive ? 1 : 0);
    if (u.h) {
      mix(u.h.gold);
      mix(u.h.level);
      mix(u.h.xp);
      mix(u.h.mana);
      for (const c of u.h.cds) mix(c);
    }
  }
  for (const p of m.projectiles) {
    mix(p.x);
    mix(p.y);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface SideSummary {
  hero: HeroId;
  level: number;
  kills: number;
  deaths: number;
  cs: number;
  csChances: number;
  gold: number;
  towers: number;
}

export function summarize(m: Match, team: Team): SideSummary {
  const u = heroOf(m, team);
  const h = u.h!;
  return {
    hero: h.def,
    level: h.level,
    kills: h.kills,
    deaths: h.deaths,
    cs: h.cs,
    csChances: h.csChances,
    gold: h.earned,
    towers: m.units.filter((s) => s.kind === 'tower' && s.team !== team && !s.alive).length,
  };
}
