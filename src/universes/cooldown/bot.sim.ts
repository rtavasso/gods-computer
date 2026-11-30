// Cooldown's bots: one brain at five skill tiers (data.sim.ts, TIERS). The
// enemy hero in every match is this brain; so are the bot players on
// `cooldown.bots` that play the player's side through act().
//
// A bot reads the match but never changes it: think() returns commands, the
// same ones the player's screen sends. Skill comes from the tier's numbers:
// how often it thinks, how late it sees a skillshot, whether it dodges, how
// well it leads and aims, how well it times last hits, how brave it is, and
// whether it respects towers and plays the wave ("smart").
import { createRng, deriveSeed, nextFloat, type RngState } from '../../core/rng.ts';
import { HEROES, HZ, ITEMS, MINIONS, TONIC, TOWER, WAVE, MAP, ASTER, ROOK, tierDef, type HeroId, type ItemId, type MinionKind, type Slot, type Team, type TierDef } from './data.sim.ts';
import {
  abilityCooldown,
  abilityCost,
  abilityPower,
  attackDamage,
  canCast,
  canRank,
  canShop,
  command,
  createMatch,
  DEFAULT_RULES,
  dist,
  HARD_CAP_SECONDS,
  enemy,
  gap,
  heroOf,
  heroStats,
  isMinion,
  isStructure,
  mitigated,
  priceFor,
  segDist,
  stepMatch,
  structureOpen,
  targetable,
  unitById,
  walkable,
  type Brain,
  type Command,
  type Match,
  type Rules,
  type Unit,
} from './match.sim.ts';

export interface BotMem {
  /** Tick of the next decision. */
  next: number;
  /** Threats (bolts, zones) and the tick each was first seen. */
  seen: Map<number, number>;
  /** Threats already judged (dodge or not), so each gets one roll. */
  judged: Set<number>;
  dodge: { x: number; y: number; until: number } | null;
  /** Last move goal sent, to avoid re-sending the same order. */
  goal: [number, number] | null;
  /** All-in until this tick. */
  allIn: number;
  /** Planned back to the shop. */
  recall: boolean;
  /** What it decided last, for tests and debugging. */
  why: string;
  /** The minion an Intern has picked to swing at, kept until it dies. */
  pick: number;
}

export function newMem(): BotMem {
  return { next: 0, seen: new Map(), judged: new Set(), dodge: null, goal: null, allIn: 0, recall: false, why: '', pick: 0 };
}

const rnd = (rng: RngState) => nextFloat(rng);
/** Share of an Intern's decisions spent farming; the rest it drifts and looks around. */
const INTERN_FOCUS = 0.5;
const dirOf = (team: Team) => (team === 0 ? 1 : -1);

/** The commands a bot at `tier` gives its hero this tick. */
export function think(m: Match, team: Team, tier: number, mem: BotMem, rng: RngState): Command[] {
  const cfg = tierDef(tier);
  const me = heroOf(m, team);
  const foe = heroOf(m, enemy(team));
  const out: Command[] = [];
  const h = me.h!;

  // Spend skill points the moment they come.
  if (h.points > 0) {
    const order = HEROES[h.def].skillOrder;
    const want = order[Math.min(order.length - 1, h.level - 1)]!;
    const pick = ([want, 3, 0, 1, 2] as Slot[]).find((s) => canRank(me, s));
    if (pick !== undefined) out.push({ type: 'level', slot: pick });
  }
  if (canShop(m, me)) {
    const buy = nextPurchase(me, cfg);
    if (buy) out.push({ type: 'buy', item: buy });
  }
  if (!me.alive) return out;
  if (m.tick < 8) return out; // let the shop settle first

  // Skillshots and telegraphs: seen after the tier's reaction time, dodged by chance.
  const dodge = dodgeFor(m, me, cfg, mem, rng);
  if (dodge) {
    mem.dodge = dodge;
    mem.goal = null;
  }
  if (mem.dodge) {
    if (m.tick < mem.dodge.until && dist(me.x, me.y, mem.dodge.x, mem.dodge.y) > 12) {
      if (dodge) out.push({ type: 'move', x: mem.dodge.x, y: mem.dodge.y });
      // Aster can blink out of a beam or well she can't walk out of.
      return out;
    }
    mem.dodge = null;
  }

  if (m.tick < mem.next) {
    // Good farmers watch the wave every tick, not just when they think.
    if (cfg.lastHit >= 0.6 && (mem.why === 'farm' || mem.why === 'thin wave' || mem.why === 'push structure' || mem.why === 'last hit' || mem.why === 'siege') && me.windup <= 0) {
      const near = m.units.filter((u) => u.alive && isMinion(u) && u.team !== team && gap(me, u) < 700);
      const { now } = lastHits(m, me, cfg, near, rng);
      const cur = h.cmd.kind === 'attack' ? h.cmd.target : 0;
      if (now && now.id !== cur && !unsafeFor(m, me, now, cfg, rng)) {
        mem.why = 'last hit';
        mem.goal = null;
        out.push({ type: 'attack', target: now.id });
      } else if (!now && cur && cfg.smart) {
        // Wearing a minion down is fine until it gets low; then wait for the last hit instead of handing it to the wave.
        const t = unitById(m, cur);
        if (t && t.alive && isMinion(t) && t.hp - incoming(m, t, 2, team) <= mitigated(t, heroStats(me).ad, 'phys') * 2.4) {
          mem.goal = null;
          out.push({ type: 'stop' });
        }
      }
    }
    return out;
  }
  const jitter = 0.7 + 0.6 * rnd(rng);
  mem.next = m.tick + Math.max(1, Math.round(cfg.think * HZ * jitter));

  decide(m, me, foe, cfg, mem, rng, out);
  return out;
}

// ---------------------------------------------------------------- shopping

function owns(u: Unit, id: ItemId): boolean {
  return u.h!.items.includes(id);
}

/** The next thing to buy: the build in order, parts first when the whole is too dear. */
function nextPurchase(me: Unit, cfg: TierDef): ItemId | 'tonic' | null {
  const h = me.h!;
  const build = HEROES[h.def].build;
  for (let i = 0; i < build.length; i++) {
    const id = build[i]!;
    if (owns(me, id)) continue;
    // A part already built into something later in the list counts as owned.
    if (build.slice(i + 1).some((later) => ITEMS[later].from.includes(id) && owns(me, later))) continue;
    const { cost } = priceFor(me, id);
    if (h.gold >= cost) {
      if (h.items.every((it) => it !== null) && ITEMS[id].from.every((p) => !owns(me, p))) return null;
      return id;
    }
    for (const part of ITEMS[id].from) {
      if (owns(me, part)) continue;
      if (h.gold >= ITEMS[part].cost && h.items.some((it) => it === null)) return part;
    }
    break;
  }
  const wantTonics = cfg.smart ? 2 : 1;
  if (h.tonics < wantTonics && h.gold >= TONIC.cost + (h.level < 3 ? 0 : 200)) return 'tonic';
  return null;
}

function nextItemCost(me: Unit): number {
  const build = HEROES[me.h!.def].build;
  for (let i = 0; i < build.length; i++) {
    const id = build[i]!;
    if (owns(me, id) || build.slice(i + 1).some((later) => ITEMS[later].from.includes(id) && owns(me, later))) continue;
    return priceFor(me, id).cost;
  }
  return Infinity;
}

// ---------------------------------------------------------------- dodging

function dodgeFor(m: Match, me: Unit, cfg: TierDef, mem: BotMem, rng: RngState): BotMem['dodge'] {
  const react = Math.round(cfg.reaction * HZ);
  let best: BotMem['dodge'] = null;
  const consider = (id: number): boolean => {
    if (!mem.seen.has(id)) mem.seen.set(id, m.tick);
    if (m.tick - mem.seen.get(id)! < react) return false;
    if (mem.judged.has(id)) return false;
    mem.judged.add(id);
    return rnd(rng) < cfg.dodge;
  };
  for (const p of m.projectiles) {
    if (p.kind !== 'bolt' || p.team === me.team) continue;
    const sp = Math.hypot(p.vx, p.vy);
    if (sp < 1) continue;
    const tHit = ((me.x - p.x) * p.vx + (me.y - p.y) * p.vy) / (sp * sp);
    if (tHit < 0 || tHit * sp > p.left + me.r) continue;
    const cx = p.x + p.vx * tHit;
    const cy = p.y + p.vy * tHit;
    const miss = Math.hypot(me.x - cx, me.y - cy);
    const need = p.r + me.r + 18;
    if (miss >= need) continue;
    if (!consider(p.id)) continue;
    // Step to the side the bolt is already passing on.
    const nx = -p.vy / sp;
    const ny = p.vx / sp;
    const side = (me.x - cx) * nx + (me.y - cy) * ny >= 0 ? 1 : -1;
    const step = need - miss + 30;
    const [x, y] = walkable(me.x + nx * side * step, me.y + ny * side * step, me.r);
    // If the wall is in the way, the other side.
    const blocked = Math.hypot(x - me.x, y - me.y) < step * 0.6;
    const [x2, y2] = blocked ? walkable(me.x - nx * side * (need + miss + 30), me.y - ny * side * (need + miss + 30), me.r) : [x, y];
    best = { x: x2, y: y2, until: m.tick + Math.ceil((tHit + 0.15) * HZ) };
  }
  for (const z of m.zones) {
    if (z.team === me.team) continue;
    let ox: number;
    let oy: number;
    let depth: number;
    if (z.kind === 'beam') {
      const s = segDist(me.x, me.y, z.x, z.y, z.x2, z.y2);
      depth = z.r + me.r + 15 - s.d;
      const len = Math.hypot(z.x2 - z.x, z.y2 - z.y) || 1;
      const nx = -(z.y2 - z.y) / len;
      const ny = (z.x2 - z.x) / len;
      const px = z.x + (z.x2 - z.x) * s.t;
      const py = z.y + (z.y2 - z.y) * s.t;
      const side = (me.x - px) * nx + (me.y - py) * ny >= 0 ? 1 : -1;
      ox = nx * side;
      oy = ny * side;
    } else {
      const d = dist(me.x, me.y, z.x, z.y);
      depth = z.r + me.r + 15 - d;
      ox = d > 1 ? (me.x - z.x) / d : 1;
      oy = d > 1 ? (me.y - z.y) / d : 0;
    }
    if (depth <= 0 || z.t < 0.05) continue;
    if (!consider(z.id)) continue;
    let [x, y] = walkable(me.x + ox * (depth + 25), me.y + oy * (depth + 25), me.r);
    if (Math.hypot(x - me.x, y - me.y) < depth * 0.6) [x, y] = walkable(me.x - ox * (depth + 2 * me.r + 40), me.y - oy * (depth + 2 * me.r + 40), me.r);
    best = { x, y, until: m.tick + Math.ceil((z.t + 0.1) * HZ) };
  }
  return best;
}

// ---------------------------------------------------------------- reading the lane

interface Lane {
  dir: number;
  /** x of my most advanced minion (or my front tower). */
  myFront: number;
  /** x of the enemy's most advanced minion (or their front tower). */
  foeFront: number;
  myMinions: Unit[];
  foeMinions: Unit[];
  /** The enemy structure that can be hit now, and mine. */
  foeStructure: Unit | null;
  myStructure: Unit | null;
}

function readLane(m: Match, me: Unit): Lane {
  const team = me.team;
  const dir = dirOf(team);
  const myMinions: Unit[] = [];
  const foeMinions: Unit[] = [];
  let foeStructure: Unit | null = null;
  let myStructure: Unit | null = null;
  for (const u of m.units) {
    if (!u.alive) continue;
    if (isMinion(u)) (u.team === team ? myMinions : foeMinions).push(u);
    else if (isStructure(u) && structureOpen(m, u)) {
      if (u.team === team) myStructure = u;
      else foeStructure = u;
    }
  }
  const myBase = myStructure?.x ?? MAP.core[team];
  const foeBase = foeStructure?.x ?? MAP.core[enemy(team)];
  const myFront = myMinions.reduce((f, u) => (dir * u.x > dir * f ? u.x : f), myBase);
  const foeFront = foeMinions.reduce((f, u) => (dir * u.x < dir * f ? u.x : f), foeBase);
  return { dir, myFront, foeFront, myMinions, foeMinions, foeStructure, myStructure };
}

/** Is (x, y) inside a live enemy tower's reach (with a margin)? */
function towerAt(m: Match, team: Team, x: number, y: number, r: number, margin = 60): Unit | null {
  for (const u of m.units) {
    if (u.kind !== 'tower' || !u.alive || u.team === team) continue;
    if (dist(x, y, u.x, u.y) - u.r - r <= TOWER.range + margin) return u;
  }
  return null;
}

/** Allied minions the tower would shoot before me. */
function towerTanked(m: Match, tower: Unit, team: Team): boolean {
  return m.units.some((u) => u.alive && isMinion(u) && u.team === team && gap(u, tower) <= TOWER.range - 40);
}

// ---------------------------------------------------------------- damage estimates

/** Damage I could do to `t` in the next few seconds: ready abilities plus attacks. */
function burst(m: Match, me: Unit, t: Unit, seconds: number): number {
  const st = heroStats(me);
  let dmg = mitigated(t, st.ad, 'phys') * st.as * seconds;
  const def = HEROES[me.h!.def];
  for (let s = 0 as Slot; s < 4; s = (s + 1) as Slot) {
    if (me.h!.ranks[s] <= 0 || me.h!.cds[s] > seconds * 0.5) continue;
    if (me.h!.mana < abilityCost(m, me, s)) continue;
    if (def.id === 'rook' && s === 1) continue; // a shield, not damage
    if (def.id === 'aster' && s === 2) continue;
    const type = def.id === 'aster' ? 'magic' : 'phys';
    dmg += mitigated(t, abilityPower(me, s), type) * (def.id === 'aster' && s !== 3 ? 0.8 : 0.9);
  }
  if (def.id === 'aster') dmg += mitigated(t, ASTER.markBase + ASTER.markPerLevel * me.h!.level + ASTER.markRatio * st.ap, 'magic');
  return dmg;
}

/** What enemy minions near `me` would do over `seconds` if they turned on it. */
function minionThreat(m: Match, me: Unit, foeMinions: Unit[], seconds: number, radius = WAVE.callRadius): number {
  let d = 0;
  for (const u of foeMinions) {
    if (dist(u.x, u.y, me.x, me.y) > radius + 200) continue;
    const def = MINIONS[u.kind as MinionKind];
    d += mitigated(me, attackDamage(m, u), 'phys') * def.as * seconds * 0.7;
  }
  return d;
}

/** Damage `t` takes from everything else before `within` seconds pass: attacks winding up, shots in flight, and the next swings. */
export function incoming(m: Match, t: Unit, within: number, team: Team): number {
  let d = 0;
  for (const p of m.projectiles) {
    if (p.target !== t.id || p.kind === 'bolt') continue;
    if (dist(p.x, p.y, t.x, t.y) / p.speed <= within) d += p.kind === 'tower' ? p.dmg : mitigated(t, p.dmg, 'phys');
  }
  for (const u of m.units) {
    if (!u.alive || u.team !== team || u.h) continue;
    if (u.target !== t.id) continue;
    if (u.kind === 'tower') {
      const shot = MINIONS[t.kind as MinionKind]?.towerShot ?? 0;
      const travel = gap(u, t) / TOWER.projSpeed;
      for (let at = u.atkCd + travel; at <= within; at += TOWER.period) d += shot * t.maxHp;
      continue;
    }
    if (!isMinion(u)) continue;
    const def = MINIONS[u.kind as MinionKind];
    if (gap(u, t) > def.range + 10) continue;
    const period = 1 / def.as;
    const wind = 0.25 / def.as;
    const travel = def.projSpeed > 0 ? Math.max(0, gap(u, t)) / def.projSpeed : 0;
    const hit = mitigated(t, attackDamage(m, u), 'phys');
    let at = u.windup > 0 && u.windupTarget === t.id ? u.windup + travel : u.atkCd + wind + travel;
    for (; at <= within; at += period) d += hit;
  }
  return d;
}

/** How far an enemy hero can hit me from right now (its gap-closers included). */
function reachOf(m: Match, u: Unit): number {
  const st = heroStats(u);
  let r = st.range;
  if (u.h!.def === 'rook') {
    if (canCast(m, u, 2)) r = Math.max(r, HEROES.rook.abilities[2].range + st.range * 0.5);
    if (canCast(m, u, 3)) r = Math.max(r, HEROES.rook.abilities[3].range + HEROES.rook.abilities[3].size * 0.5);
  }
  return r + 40;
}

// ---------------------------------------------------------------- the decision

function decide(m: Match, me: Unit, foe: Unit, cfg: TierDef, mem: BotMem, rng: RngState, out: Command[]): void {
  const h = me.h!;
  const st = heroStats(me);
  const lane = readLane(m, me);
  const hpPct = me.hp / st.maxHp;
  const foeAlive = foe.alive;
  const foeGap = foeAlive ? gap(me, foe) : Infinity;
  const inFountain = canShop(m, me);

  // A recall under way: keep it unless something comes close.
  if (h.recall > 0) {
    const threat = foeGap < 900 || lane.foeMinions.some((u) => u.target === me.id);
    mem.why = 'recalling';
    if (!threat) return;
  }
  if (inFountain && (hpPct < 0.95 || h.mana < st.maxMana * 0.9)) {
    if (mem.recall) mem.recall = false;
    mem.why = 'healing';
    holdStill(me, mem, out);
    return;
  }
  if (inFountain) mem.recall = false;

  // Tonics.
  if (h.tonics > 0 && h.tonicT <= 0 && hpPct < (cfg.smart ? 0.55 : 0.4) && !inFountain) out.push({ type: 'tonic' });

  // Under an enemy tower with nothing to soak the shots: leave now.
  const tower = towerAt(m, me.team, me.x, me.y, me.r, 0);
  const towerOnMe = tower && tower.target === me.id;

  // Can I win a fight now, and can I lose one?
  const myBurst = foeAlive ? burst(m, me, foe, 3) : 0;
  const foeBurst = foeAlive ? burst(m, foe, me, 3) : 0;
  const foeEhp = foeAlive ? foe.hp + foe.shield : 0;
  const myEhp = me.hp + me.shield;
  const foeUnderTheirTower = foeAlive ? towerAt(m, me.team, foe.x, foe.y, foe.r, 60) : null;
  const foeUnderMyTower = foeAlive ? towerAt(m, foe.team, foe.x, foe.y, foe.r, 0) : null;
  const towerHit = (t: Unit, on: Unit) => mitigated(on, attackDamage(m, t), 'phys');
  // If I go in: their burst, their minions turning on me, their tower.
  let engageCost = foeBurst + minionThreat(m, foe, lane.foeMinions, 2.5);
  if (foeUnderTheirTower) engageCost += towerHit(foeUnderTheirTower, me) * 3.5;
  // If they come at me: their burst, and my tower if I'm under it.
  const meUnderFoeTower = tower && !towerTanked(m, tower, me.team);
  const defendCost = foeBurst + (meUnderFoeTower && tower ? towerHit(tower, me) * 2 : 0);
  let reward = myBurst;
  if (foeUnderMyTower) reward += towerHit(foeUnderMyTower, foe) * 3;
  const engageRange = st.range + (h.def === 'rook' ? HEROES.rook.abilities[2].range : 250) + 150;
  const reachable = foeAlive && foeGap < engageRange;
  // A duel: who goes down first, counting minions and towers.
  const myDps = foeAlive ? burst(m, me, foe, 5) / 5 + (foeUnderMyTower ? towerHit(foeUnderMyTower, foe) : 0) : 0;
  const foeDps = foeAlive ? burst(m, foe, me, 5) / 5 + engageCost / 6 - foeBurst / 6 : 1;
  const edge = foeAlive ? myEhp / Math.max(1, foeDps) / (foeEhp / Math.max(1, myDps)) : 0;
  const kill = reachable && (reward >= foeEhp * (cfg.smart ? 0.95 : 0.8) || edge * cfg.aggression > (cfg.smart ? 1.7 : 1.3));
  const lose = engageCost >= myEhp * 0.85 && edge < 1.2;
  const reach = foeAlive ? reachOf(m, foe) : 0;
  const threatened = foeAlive && foeGap < reach + 60 && defendCost >= myEhp * 0.7 && edge < 1;
  // Being jumped: fight back if the duel is even, else run.
  const jumped = foeAlive && foeGap < heroStats(foe).range + 120 && ((foe.h!.cmd.kind === 'attack' && foe.h!.cmd.target === me.id) || !!foe.h!.dash || me.stun > 0);

  // Low: go home.
  if (hpPct < cfg.retreat && !(kill && !lose)) {
    mem.why = 'retreat';
    retreat(m, me, foe, cfg, lane, mem, out, rng);
    return;
  }
  // Gold burning a hole: recall while the lane is quiet.
  const hunted = lane.foeMinions.some((u) => u.target === me.id) || m.projectiles.some((p) => p.team !== me.team && (p.target === me.id || p.kind === 'bolt'));
  const quiet = !hunted && (!foeAlive || foeGap > heroStats(foe).range + 450) && !meUnderFoeTower;
  const spend = nextItemCost(me);
  const rich = h.gold >= spend && (cfg.smart || h.gold >= spend + 600);
  // Their hero just died: push first, shop after, as long as I can take a tower hit or two.
  const foeAway = !foeAlive ? foe.h!.respawn > 4 : foe.h!.recall > 0 || foeGap > 2600;
  const window = foeAway && hpPct > (cfg.smart ? 0.35 : 0.5) && !meUnderFoeTower;
  if (!window && ((rich && (hpPct < 0.98 || lane.foeMinions.length === 0)) || (cfg.smart && hpPct < 0.4))) mem.recall = true;
  if (mem.recall && !(kill && !lose) && !window) {
    mem.why = 'going to shop';
    if (quiet && h.recall <= 0) {
      out.push({ type: 'recall' });
      return;
    }
    if (!quiet) moveTo(me, mem, out, ...safeSpot(m, me, lane));
    return;
  }

  // Fight.
  const brave = cfg.aggression * (cfg.smart ? 1 : 0.9 + 0.3 * rnd(rng));
  // A dive is worth it only if they drop before the tower's ramping shots drop me.
  // How often it remembers the tower at all: Seniors always, Juniors mostly, Interns now and then.
  const sense = cfg.smart ? 1 : cfg.lastHit > 0 ? 0.8 : 0.4;
  const diveRisk = !!foeUnderTheirTower && !towerTanked(m, foeUnderTheirTower, me.team) && rnd(rng) < sense &&
    foeBurst + towerTake(m, foeUnderTheirTower, me, foeEhp / Math.max(1, myDps) + 1.5) > myEhp * 0.9;
  if (kill && (!lose || (brave > 1.05 && !foeUnderTheirTower)) && !diveRisk) mem.allIn = m.tick + 3 * HZ;
  // Smart bots call it off when the target slips under its tower or out of reach.
  if (m.tick < mem.allIn && (diveRisk || (cfg.smart && !reachable))) mem.allIn = 0;
  // Being jumped under their tower is a reason to leave, not to stand and trade.
  const stand = !meUnderFoeTower || edge > (cfg.smart ? 1.6 : 1.2);
  if (jumped && stand && m.tick >= mem.allIn && (edge > 0.75 || hpPct > 0.5 || !cfg.smart)) mem.allIn = m.tick + 2 * HZ;
  if (foeAlive && m.tick < mem.allIn && !(lose && hpPct < 0.3)) {
    mem.why = 'all in';
    allIn(m, me, foe, cfg, mem, rng, out);
    return;
  }
  if (towerOnMe && tower && !towerTanked(m, tower, me.team)) {
    mem.why = 'leave tower';
    moveTo(me, mem, out, ...safeSpot(m, me, lane));
    return;
  }
  // Trade when it's in our favour.
  const safePoke = foeAlive && (foeGap > reach - 40 || edge > 1.1);
  const trade = foeAlive && !(foeUnderTheirTower && cfg.smart && foeGap < 900) && (safePoke || (!cfg.smart && rnd(rng) < 0.3)) && edge * brave > 0.55;
  if (trade && poke(m, me, foe, cfg, lane, mem, rng, out)) {
    mem.why = 'poke';
    return;
  }
  if (threatened && cfg.tier >= 2) {
    // Back off behind my wave.
    mem.why = 'back off';
    moveTo(me, mem, out, ...safeSpot(m, me, lane));
    return;
  }
  // Their hero is dead or gone home: take structures while it can't defend.
  if (foeAway && hpPct > 0.3 && (cfg.smart || rnd(rng) < 0.6)) {
    mem.why = 'siege';
    siege(m, me, cfg, lane, mem, rng, out);
    return;
  }
  mem.why = 'farm';
  farm(m, me, foe, cfg, lane, mem, rng, out);
}

/** What a tower deals to `on` over `seconds` of shots in a row, ramp included. */
function towerTake(m: Match, tower: Unit, on: Unit, seconds: number): number {
  const shots = Math.max(1, Math.ceil(seconds / TOWER.period));
  const hit = mitigated(on, attackDamage(m, tower), 'phys');
  let sum = 0;
  for (let k = 0; k < shots; k++) sum += hit * (1 + Math.min(TOWER.rampCap, TOWER.ramp * k));
  return sum;
}

/** Push while the enemy hero can't answer: keep my wave alive, hit the structure whenever it's shooting something else. */
function siege(m: Match, me: Unit, cfg: TierDef, lane: Lane, mem: BotMem, rng: RngState, out: Command[]): void {
  const h = me.h!;
  const st = heroStats(me);
  const s = lane.foeStructure;
  if (!s) return;
  const wave = lane.myMinions.filter((u) => dist(u.x, u.y, s.x, s.y) < TOWER.backdoorRadius);
  const tanked = s.kind === 'core' || towerTanked(m, s, me.team);
  // Clear their minions first: they kill my wave, and my wave is what lets me hit the tower.
  const theirs = lane.foeMinions.filter((u) => gap(me, u) < st.range + 1200).sort((a, b) => gap(me, a) - gap(me, b));
  // A minion about to die is gold: take it first, even mid-push.
  const { now, soon } = cfg.lastHit > 0 ? lastHits(m, me, cfg, theirs, rng) : { now: null, soon: null };
  if (now && !unsafeFor(m, me, now, cfg, rng)) {
    attack(me, mem, out, now);
    return;
  }
  // Interns forget their spells most of the time.
  const spells = cfg.lastHit > 0 || rnd(rng) < 0.25;
  if (theirs.length > 0 && spells) {
    if (h.def === 'aster' && canCast(m, me, 1) && theirs.length >= 2 && gap(me, theirs[0]!) < HEROES.aster.abilities[1].range) {
      const c = theirs[0]!;
      out.push({ type: 'cast', slot: 1, x: c.x, y: c.y });
      return;
    }
    if (h.def === 'rook' && canCast(m, me, 0) && theirs.length >= 2 && gap(me, theirs[0]!) < 250) {
      const c = theirs[0]!;
      out.push({ type: 'cast', slot: 0, x: c.x, y: c.y });
      return;
    }
  }
  if (theirs.length > 0) {
    // Interns swing at their pick; the rest wear down the healthy ones and leave the low ones for the last hit.
    const myHit = mitigated(theirs[0]!, st.ad, 'phys');
    const big = theirs.filter((u) => u.hp - incoming(m, u, 2, me.team) > myHit * 2.4);
    const t = cfg.lastHit === 0 ? (rnd(rng) < INTERN_FOCUS ? internPick(mem, theirs, rng) : null) : soon ? null : (big[0] ?? null);
    if (t && !unsafeFor(m, me, t, cfg, rng)) {
      attack(me, mem, out, t);
      return;
    }
    // A Senior holds its swing for a minion about to drop rather than spend it on the tower.
    if (soon && (cfg.lastHit >= 0.9 || !(tanked && wave.length > 0))) {
      const cur = h.cmd.kind === 'attack' ? h.cmd.target : 0;
      if (cur !== soon.id) moveTo(me, mem, out, soon.x - lane.dir * (st.range * 0.8 + soon.r + me.r), soon.y);
      return;
    }
  }
  if ((wave.length > 0 && tanked) || s.kind === 'core') {
    attack(me, mem, out, s);
    return;
  }
  // Wait for my next wave at the edge of the tower's reach.
  const dir = lane.dir;
  const edge = s.x - dir * (TOWER.range + s.r + me.r + 60);
  const x = lane.myMinions.length > 0 ? (dir > 0 ? Math.min(edge, lane.myFront) : Math.max(edge, lane.myFront)) : edge;
  moveTo(me, mem, out, x, me.y * 0.5);
}

function holdStill(me: Unit, mem: BotMem, out: Command[]): void {
  if (me.h!.cmd.kind !== 'idle') out.push({ type: 'stop' });
  mem.goal = null;
}

function moveTo(me: Unit, mem: BotMem, out: Command[], x: number, y: number): void {
  const [wx, wy] = walkable(x, y, me.r);
  const g = mem.goal;
  if (g && dist(g[0], g[1], wx, wy) < 45 && me.h!.cmd.kind === 'move') return;
  if (dist(me.x, me.y, wx, wy) < 20) {
    if (me.h!.cmd.kind !== 'idle') out.push({ type: 'stop' });
    mem.goal = null;
    return;
  }
  mem.goal = [wx, wy];
  out.push({ type: 'move', x: wx, y: wy });
}

function attack(me: Unit, mem: BotMem, out: Command[], t: Unit): void {
  mem.goal = null;
  const cmd = me.h!.cmd;
  if (cmd.kind === 'attack' && cmd.target === t.id) return;
  out.push({ type: 'attack', target: t.id });
}

/** Behind my own wave, out of enemy tower reach. */
function safeSpot(m: Match, me: Unit, lane: Lane): [number, number] {
  const back = lane.myMinions.length > 0 ? lane.myFront - lane.dir * 420 : (lane.myStructure?.x ?? MAP.core[me.team]) - lane.dir * 250;
  let x = Math.min(Math.max(back, 300), MAP.length - 300);
  if (dirOf(me.team) * x > dirOf(me.team) * me.x) x = me.x - lane.dir * 300;
  return [x, me.y * 0.5];
}

function retreat(m: Match, me: Unit, foe: Unit, cfg: TierDef, lane: Lane, mem: BotMem, out: Command[], rng: RngState): void {
  const h = me.h!;
  const foeGap = foe.alive ? gap(me, foe) : Infinity;
  if (foeGap > 1300 && !lane.foeMinions.some((u) => u.target === me.id && gap(u, me) < 600)) {
    if (h.recall <= 0) out.push({ type: 'recall' });
    mem.recall = true;
    return;
  }
  // Escape tools.
  const home = MAP.fountain[me.team];
  if (foeGap < 450 && h.def === 'aster' && canCast(m, me, 2) && rnd(rng) < 0.5 + 0.5 * cfg.dodge) {
    out.push({ type: 'cast', slot: 2, x: me.x + (home > me.x ? 600 : -600), y: me.y * 0.3 });
    return;
  }
  if (foeGap < 500 && h.def === 'rook' && canCast(m, me, 1)) out.push({ type: 'cast', slot: 1, x: me.x, y: me.y });
  // A cornered bruiser turns and fights.
  if (h.def === 'rook' && foeGap < 220 && foe.alive && foe.hp < me.hp * 1.2) {
    attack(me, mem, out, foe);
    return;
  }
  moveTo(me, mem, out, home, 0);
}

// ---------------------------------------------------------------- aiming

/** Where to aim a skillshot at `t` that lands `delay` seconds from now. */
function aimAt(me: Unit, t: Unit, delay: number, cfg: TierDef, rng: RngState): [number, number] {
  const px = t.x + t.vx * delay * cfg.lead;
  const py = t.y + t.vy * delay * cfg.lead;
  const ang = Math.atan2(py - me.y, px - me.x) + (rnd(rng) * 2 - 1) * cfg.aimError * 2;
  const d = dist(me.x, me.y, px, py);
  return [me.x + Math.cos(ang) * d, me.y + Math.sin(ang) * d];
}

/** Does a line from me toward (x, y) reach `t` before any other enemy? */
function lineClear(m: Match, me: Unit, t: Unit, x: number, y: number, width: number): boolean {
  const len = dist(me.x, me.y, x, y);
  const reach = segDist(t.x, t.y, me.x, me.y, x, y).t;
  for (const u of m.units) {
    if (!u.alive || u === t || u.team === me.team || isStructure(u)) continue;
    const s = segDist(u.x, u.y, me.x, me.y, x, y);
    if (s.d <= u.r + width && s.t < reach + 20 / Math.max(1, len)) return false;
  }
  return true;
}

function boltTime(me: Unit, t: Unit): number {
  return 0.2 + Math.max(0, gap(me, t)) / ASTER.boltSpeed;
}

/** Enemy units a Cleave toward `t` would hit. */
function coneCount(m: Match, me: Unit, ang: number, range: number): { minions: number; hero: boolean } {
  let minions = 0;
  let hero = false;
  for (const t of m.units) {
    if (!t.alive || t.team === me.team || isStructure(t)) continue;
    const d = dist(me.x, me.y, t.x, t.y);
    if (d - t.r > range) continue;
    let diff = Math.abs(Math.atan2(t.y - me.y, t.x - me.x) - ang) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > ROOK.coneHalfAngle) continue;
    if (t.h) hero = true;
    else minions++;
  }
  return { minions, hero };
}

// ---------------------------------------------------------------- fighting

function allIn(m: Match, me: Unit, foe: Unit, cfg: TierDef, mem: BotMem, rng: RngState, out: Command[]): void {
  const h = me.h!;
  const g = gap(me, foe);
  const def = HEROES[h.def];
  const hesitate = !cfg.smart && rnd(rng) < 0.25;
  if (h.def === 'aster') {
    // Well where they'll be, bolt, then the beam to finish.
    if (canCast(m, me, 1) && g < def.abilities[1].range + 100 && !hesitate) {
      const [x, y] = aimAt(me, foe, ASTER.wellDelay + def.abilities[1].windup, cfg, rng);
      out.push({ type: 'cast', slot: 1, x, y });
      return;
    }
    if (canCast(m, me, 0) && g < def.abilities[0].range - 60) {
      const [x, y] = aimAt(me, foe, boltTime(me, foe), cfg, rng);
      if (!cfg.smart || lineClear(m, me, foe, x, y, def.abilities[0].size)) {
        out.push({ type: 'cast', slot: 0, x, y });
        return;
      }
    }
    if (canCast(m, me, 3) && g < def.abilities[3].range - 100) {
      const finish = mitigated(foe, abilityPower(me, 3), 'magic') >= foe.hp * (cfg.smart ? 0.95 : 0.6);
      const pinned = foe.stun > 0.4 || foe.slow > 0.5 || !!foe.h!.cast;
      if (finish || pinned || !cfg.smart) {
        const [x, y] = aimAt(me, foe, def.abilities[3].windup, cfg, rng);
        out.push({ type: 'cast', slot: 3, x, y });
        return;
      }
    }
    // Blink out of a melee hero's face when hurt.
    const melee = HEROES[foe.h!.def].projSpeed === 0;
    if (melee && canCast(m, me, 2) && g < 200 && me.hp < me.maxHp * 0.55) {
      // Halfway between straight away from them and straight home (as vectors: averaging the angles sent blue's blink the wrong way).
      const home = MAP.fountain[me.team];
      const fromFoe = Math.atan2(me.y - foe.y, me.x - foe.x);
      const vx = Math.cos(fromFoe) + (home > me.x ? 1 : -1);
      const vy = Math.sin(fromFoe);
      const away = Math.atan2(vy, vx);
      out.push({ type: 'cast', slot: 2, x: me.x + Math.cos(away) * 600, y: me.y + Math.sin(away) * 600 });
      return;
    }
    // Kite a melee hero: swing when the attack is ready, step back between swings.
    const st = heroStats(me);
    if (melee && me.atkCd > 0.15 && me.windup <= 0 && g < heroStats(foe).range + 140 && (cfg.smart || rnd(rng) < (cfg.tier === 2 ? 0.5 : 0.35))) {
      const ang = Math.atan2(me.y - foe.y, me.x - foe.x);
      mem.goal = null;
      out.push({ type: 'move', x: me.x + Math.cos(ang) * 160, y: me.y + Math.sin(ang) * 160 * 0.5 });
      return;
    }
    if (g <= st.range + 10 || h.cmd.kind !== 'attack') attack(me, mem, out, foe);
    else attack(me, mem, out, foe);
    return;
  }
  // Rook: charge in, leap to finish, cleave, shield when hurt.
  if (canCast(m, me, 1) && (me.hp < me.maxHp * 0.6 || (g > 350 && g < 900)) && !hesitate) {
    out.push({ type: 'cast', slot: 1, x: me.x, y: me.y });
    return;
  }
  if (canCast(m, me, 2) && g > 150 && g < def.abilities[2].range + 40) {
    const [x, y] = aimAt(me, foe, g / ROOK.chargeSpeed, cfg, rng);
    if (!cfg.smart || lineClear(m, me, foe, x, y, me.r)) {
      out.push({ type: 'cast', slot: 2, x, y });
      return;
    }
  }
  if (canCast(m, me, 3) && g < def.abilities[3].range + def.abilities[3].size * 0.5 && (g > 200 || foe.hp < foe.maxHp * 0.5)) {
    const [x, y] = aimAt(me, foe, ROOK.leapSeconds + def.abilities[3].windup, cfg, rng);
    out.push({ type: 'cast', slot: 3, x, y });
    return;
  }
  if (canCast(m, me, 0) && g < def.abilities[0].range - 40) {
    const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
    out.push({ type: 'cast', slot: 0, x: me.x + Math.cos(ang) * 200, y: me.y + Math.sin(ang) * 200 });
    return;
  }
  attack(me, mem, out, foe);
}

/** A short, favourable trade. Returns false if there was nothing worth doing. */
function poke(m: Match, me: Unit, foe: Unit, cfg: TierDef, lane: Lane, mem: BotMem, rng: RngState, out: Command[]): boolean {
  const h = me.h!;
  const st = heroStats(me);
  const g = gap(me, foe);
  const def = HEROES[h.def];
  const manaOk = h.mana > st.maxMana * (cfg.smart ? 0.3 : 0.1);
  if (h.def === 'aster') {
    if (manaOk && canCast(m, me, 0) && g < def.abilities[0].range - 80) {
      const [x, y] = aimAt(me, foe, boltTime(me, foe), cfg, rng);
      if (!cfg.smart || lineClear(m, me, foe, x, y, def.abilities[0].size)) {
        out.push({ type: 'cast', slot: 0, x, y });
        return true;
      }
    }
    // Pop the mark with an attack if it's safe to.
    if (foe.h!.mark > 0.3 && g <= st.range + 30 && minionThreat(m, me, lane.foeMinions, 1) < me.hp * 0.15) {
      attack(me, mem, out, foe);
      return true;
    }
    return false;
  }
  if (manaOk && canCast(m, me, 0) && g < def.abilities[0].range - 60) {
    const ang = Math.atan2(foe.y - me.y, foe.x - me.x);
    out.push({ type: 'cast', slot: 0, x: me.x + Math.cos(ang) * 200, y: me.y + Math.sin(ang) * 200 });
    return true;
  }
  if (g < 260 && minionThreat(m, me, lane.foeMinions, 1.5) < me.hp * 0.2) {
    attack(me, mem, out, foe);
    return true;
  }
  return false;
}

/** The minion to last-hit now, and one that will be ready soon. Imperfect tiers misjudge health. */
function lastHits(m: Match, me: Unit, cfg: TierDef, near: Unit[], rng: RngState): { now: Unit | null; soon: Unit | null } {
  const h = me.h!;
  const st = heroStats(me);
  const ranged = HEROES[h.def].projSpeed > 0;
  const windTime = 0.3 / st.as;
  const margin = 1 - 0.12 * m.rules.entropy - 0.01;
  let now: Unit | null = null;
  let best = Infinity;
  let soon: Unit | null = null;
  for (const t of near) {
    if (!targetable(m, me.team, t)) continue;
    const g = gap(me, t);
    const walk = Math.max(0, g - st.range) / Math.max(1, st.ms);
    if (walk > 1.2) continue;
    const travel = ranged ? Math.max(0, Math.min(g, st.range)) / HEROES[h.def].projSpeed : 0;
    const land = walk + windTime + travel;
    const dmg = mitigated(t, st.ad, 'phys') * margin;
    const seen = t.hp + (rnd(rng) * 2 - 1) * (1 - cfg.lastHit) * 0.5 * dmg;
    const inc = incoming(m, t, land, me.team) * cfg.lastHit;
    const predicted = seen - inc;
    let score = Infinity;
    // Sure if my swing lands first; worth trying, since a swing at a dead minion is refunded.
    if (seen <= dmg && walk < 0.2) score = seen / dmg;
    else if (predicted > 0 && predicted <= dmg) score = walk * 3 + predicted / dmg;
    if (score < best) {
      best = score;
      now = t;
    } else if (score === Infinity && predicted > 0) {
      const later = predicted - incoming(m, t, land + 1 / st.as, me.team) * cfg.lastHit;
      if (later <= dmg * 1.25 && (!soon || t.hp < soon.hp)) soon = t;
    }
  }
  return { now, soon };
}

/** Would hitting `t` mean standing in reach of an enemy tower that has nothing else to shoot? */
function unsafeFor(m: Match, me: Unit, t: Unit, cfg: TierDef, rng: RngState): boolean {
  if (!cfg.smart && rnd(rng) < 0.5) return false;
  // Where I'd stand to hit it.
  const d = dist(me.x, me.y, t.x, t.y);
  const reach = heroStats(me).range + me.r + t.r;
  const sx = d > reach ? t.x + ((me.x - t.x) / d) * reach : me.x;
  const sy = d > reach ? t.y + ((me.y - t.y) / d) * reach : me.y;
  const tw = towerAt(m, me.team, sx, sy, me.r, 20);
  return !!tw && !towerTanked(m, tw, me.team) && tw.target !== t.id;
}

// ---------------------------------------------------------------- farming and pushing

function farm(m: Match, me: Unit, foe: Unit, cfg: TierDef, lane: Lane, mem: BotMem, rng: RngState, out: Command[]): void {
  const h = me.h!;
  const st = heroStats(me);
  const ranged = HEROES[h.def].projSpeed > 0;
  const windTime = 0.3 / st.as;
  const foeAlive = foe.alive;
  const near = lane.foeMinions.filter((u) => gap(me, u) < 1100);

  // Wave clear with spare mana.
  // Everyone spams abilities on a wave; smarter bots keep mana for the hero.
  const spare = cfg.smart ? (h.def === 'aster' ? 0.4 : 0.65) : 0.35;
  if (h.mana > st.maxMana * spare && near.length >= (h.def === 'aster' ? 2 : 3) && (cfg.lastHit > 0 || rnd(rng) < 0.25)) {
    if (h.def === 'rook' && canCast(m, me, 0)) {
      const c = near.reduce<[number, number]>((a, u) => [a[0] + u.x, a[1] + u.y], [0, 0]);
      const ang = Math.atan2(c[1] / near.length - me.y, c[0] / near.length - me.x);
      if (coneCount(m, me, ang, HEROES.rook.abilities[0].range).minions >= 3) {
        out.push({ type: 'cast', slot: 0, x: me.x + Math.cos(ang) * 200, y: me.y + Math.sin(ang) * 200 });
        return;
      }
    }
    if (h.def === 'aster' && canCast(m, me, 1)) {
      const want = h.ranks[1] >= 2 ? 2 : 3;
      const clump = near.find((u) => near.filter((v) => dist(u.x, u.y, v.x, v.y) < 180).length >= want);
      if (clump && dist(me.x, me.y, clump.x, clump.y) < HEROES.aster.abilities[1].range) {
        out.push({ type: 'cast', slot: 1, x: clump.x, y: clump.y });
        return;
      }
    }
  }

  // Last hits.
  const myDmgTo = (t: Unit) => mitigated(t, st.ad, 'phys');
  const { now: killNow, soon } = cfg.lastHit > 0 ? lastHits(m, me, cfg, near, rng) : { now: null, soon: null };
  const unsafe = (t: Unit) => unsafeFor(m, me, t, cfg, rng);
  if (killNow && !unsafe(killNow)) {
    mem.why = 'last hit';
    attack(me, mem, out, killNow);
    return;
  }
  // Interns drift about part of the time instead of farming.
  if (cfg.lastHit === 0 && near.length > 0 && rnd(rng) > INTERN_FOCUS) {
    const [hx, hy] = holdPoint(m, me, foe, cfg, lane, null, rng);
    mem.why = 'drift';
    moveTo(me, mem, out, hx - lane.dir * 150 * rnd(rng), hy);
    return;
  }
  // Interns pick a minion, any minion, and keep swinging at it until it drops.
  if (cfg.lastHit === 0 && near.length > 0) {
    const t = internPick(mem, near, rng);
    if (!unsafe(t)) {
      attack(me, mem, out, t);
      return;
    }
  }
  // Push the tower when my wave is on it and their hero isn't a threat.
  const s = lane.foeStructure;
  if (s && lane.myMinions.some((u) => dist(u.x, u.y, s.x, s.y) < TOWER.backdoorRadius)) {
    const tanked = s.kind === 'core' || towerTanked(m, s, me.team);
    const safe = !foeAlive || gap(me, foe) > 900 || foe.hp < me.hp * 0.6;
    if (tanked && safe && !soon) {
      mem.why = 'push structure';
      attack(me, mem, out, s);
      return;
    }
  }
  // Harass the hero when nothing is about to die.
  if (!soon && foeAlive && cfg.smart) {
    const g = gap(me, foe);
    if (g <= st.range && g > reachOf(m, foe) - 60 && !towerAt(m, me.team, foe.x, foe.y, foe.r, 40) && minionThreat(m, me, lane.foeMinions, 1.5) < me.hp * 0.12) {
      mem.why = 'harass';
      attack(me, mem, out, foe);
      return;
    }
  }
  // When the wave is all healthy, thin it (smart bots push; others just swing).
  if (!soon && near.length > 0 && (cfg.smart || cfg.lastHit < 0.7)) {
    const big = near.filter((t) => t.hp - incoming(m, t, 2, me.team) > myDmgTo(t) * 2.4 && !unsafe(t));
    if (big.length > 0 && (cfg.lastHit < 0.7 || lane.foeMinions.length >= lane.myMinions.length - 1)) {
      const t = big.reduce((a, b) => (gap(me, a) <= gap(me, b) ? a : b));
      mem.why = 'thin wave';
      attack(me, mem, out, t);
      return;
    }
  }
  // Otherwise stand at the edge of my range from their wave, behind my own minions.
  const [hx, hy] = holdPoint(m, me, foe, cfg, lane, soon, rng);
  if (me.h!.cmd.kind === 'attack') {
    const t = unitById(m, (me.h!.cmd as { target: number }).target);
    if (t && t.alive && isMinion(t) && soon === t) return;
  }
  moveTo(me, mem, out, hx, hy);
}

/** An Intern's target: often the one it picked before, often a fresh one at random, never the one about to die on purpose. */
function internPick(mem: BotMem, near: Unit[], rng: RngState): Unit {
  const kept = near.find((u) => u.id === mem.pick);
  if (kept && rnd(rng) < 0.5) return kept;
  const t = near[Math.floor(rnd(rng) * near.length)] ?? near[0]!;
  mem.pick = t.id;
  return t;
}

function holdPoint(m: Match, me: Unit, foe: Unit, cfg: TierDef, lane: Lane, soon: Unit | null, rng: RngState): [number, number] {
  const st = heroStats(me);
  const dir = lane.dir;
  let x: number;
  if (soon) x = soon.x - dir * (st.range * 0.8 + soon.r + me.r);
  else if (lane.foeMinions.length > 0) x = lane.foeFront - dir * (st.range * 0.85 + me.r + 30);
  else if (lane.myMinions.length > 0) x = lane.myFront - dir * 120;
  else x = (lane.myStructure?.x ?? MAP.core[me.team]) + dir * 250;
  // Ranged heroes stay behind their front line; nobody walks far ahead of it.
  if (HEROES[me.h!.def].projSpeed > 0 && lane.myMinions.length > 0) x = dir > 0 ? Math.min(x, lane.myFront - 40) : Math.max(x, lane.myFront + 40);
  const ahead = lane.myMinions.length > 0 ? lane.myFront + dir * 250 : (lane.myStructure?.x ?? MAP.core[me.team]) + dir * 500;
  if (dir * x > dir * ahead) x = ahead;
  // Respect the enemy tower unless my minions are soaking it.
  const tw = towerAt(m, me.team, x, 0, me.r, 80);
  if (tw && (cfg.smart || rnd(rng) < 0.6) && !towerTanked(m, tw, me.team)) x = tw.x - dir * (TOWER.range + tw.r + me.r + 90);
  // Don't stand in the enemy hero's face as the weaker one.
  if (foe.alive && cfg.smart) {
    const fg = dist(x, me.y, foe.x, foe.y) - me.r - foe.r;
    const foeRange = heroStats(foe).range;
    if (fg < foeRange + 60 && burst(m, foe, me, 2) > burst(m, me, foe, 2) * 1.2) x -= dir * (foeRange + 80 - fg);
  }
  // A little sideways spread so skillshots aren't free.
  const y = (me.id % 2 === 0 ? 1 : -1) * 110 + (rnd(rng) * 2 - 1) * 60;
  // Never back into my own fountain while the game's on.
  const minX = MAP.fountain[0] + MAP.fountainRadius;
  const maxX = MAP.fountain[1] - MAP.fountainRadius;
  return [Math.min(maxX, Math.max(minX, x)), y];
}

/** Cooldown of a slot after the rules, for tests and the HUD. */
export function cooldownOf(m: Match, me: Unit, slot: Slot): number {
  return abilityCooldown(m, me, slot);
}

// ---------------------------------------------------------------- running bots inside a match

interface BrainSlot {
  mem: BotMem;
  rng: RngState;
}

/** The brain for every bot-controlled side of a match: its memory and its own random stream live on the match. */
export const botBrain: Brain = (m, team) => {
  let slot = m.bots[team] as BrainSlot | null;
  if (!slot) {
    slot = { mem: newMem(), rng: createRng(deriveSeed(m.seed, `bot:${team}`)) };
    m.bots[team] = slot;
  }
  for (const c of think(m, team, m.opts.tiers[team], slot.mem, slot.rng)) command(m, team, c);
};

/** Play a match to the end with bots on both sides (balance runs, the idle model, tests). */
export function playOut(seed: number, heroes: [HeroId, HeroId], tiers: [number, number], rules: Rules = DEFAULT_RULES, maxSeconds = HARD_CAP_SECONDS + 1): Match {
  const m = createMatch(seed, { heroes, tiers, control: ['bot', 'bot'] }, rules);
  const limit = maxSeconds * HZ;
  while (m.winner === -1 && m.tick < limit) stepMatch(m, botBrain);
  return m;
}
