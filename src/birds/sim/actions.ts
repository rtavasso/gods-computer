// What a tap in Avian does to the game: post, deals, the shop, the seed in hand.
import { SEED_IDS, type SeedId } from '../species.ts';
import { seedById } from '../seeds.ts';
import { itemById } from '../shop.ts';
import { DEALS, HAND } from '../numbers.ts';
import type { AvianAction } from '../avian/model.ts';
import type { BirdsState } from './state.ts';
import { activeDeals, note, postPhoto, respondDeal } from './avian.ts';

export interface ActionResult {
  ok: boolean;
  reason?: string;
  /** Photo images the view can forget. */
  removedPhotos?: string[];
}

function isSeed(id: string): id is SeedId {
  return (SEED_IDS as readonly string[]).includes(id);
}

/** Why an item can't be bought yet (null when it can, money aside). */
export function lockedReason(s: BirdsState, id: string): string | null {
  const it = itemById(id);
  if (!it?.needsAny) return null;
  return it.needsAny.some((n) => s.owned[n]) ? null : (it.needsText ?? 'Not yet');
}

export function buy(s: BirdsState, id: string): ActionResult {
  if (isSeed(id)) {
    const seed = seedById(id);
    if (s.unlocked[id]) return { ok: false, reason: 'Already unlocked' };
    if (s.money < seed.unlock) return { ok: false, reason: 'Not enough money' };
    s.money -= seed.unlock;
    s.unlocked[id] = true;
    s.portions[id] += seed.portions;
    note(s, 'paid', `Unlocked ${seed.name}: ${seed.portions} portions in the bag`);
    s.rev++;
    return { ok: true };
  }
  const it = itemById(id);
  if (!it) return { ok: false, reason: 'No such item' };
  if (s.owned[id]) return { ok: false, reason: 'Already owned' };
  const lock = lockedReason(s, id);
  if (lock) return { ok: false, reason: lock };
  if (s.money < it.price) return { ok: false, reason: 'Not enough money' };
  s.money -= it.price;
  s.owned[id] = true;
  s.rev++;
  return { ok: true };
}

export function buyBag(s: BirdsState, id: SeedId): ActionResult {
  const seed = seedById(id);
  if (id === 'millet') return { ok: false, reason: 'Millet is free' };
  if (!s.unlocked[id]) return { ok: false, reason: 'Unlock it first' };
  if (s.money < seed.bag) return { ok: false, reason: 'Not enough money' };
  s.money -= seed.bag;
  s.portions[id] += seed.portions;
  s.rev++;
  return { ok: true };
}

/** Put a different seed in the hand (the hand closes and refills). */
export function equipSeed(s: BirdsState, id: SeedId): ActionResult {
  if (!s.unlocked[id]) return { ok: false, reason: 'Unlock it first' };
  if (id !== 'millet' && s.portions[id] <= 0) return { ok: false, reason: 'The bag is empty' };
  if (id === s.seedInHand && !s.hand.pendingSeed) return { ok: true };
  if (!s.hand.out) {
    s.seedInHand = id;
    s.hand.pendingSeed = null;
    s.hand.changing = 0;
  } else {
    s.hand.pendingSeed = id;
    s.hand.changing = HAND.seedChange;
  }
  s.rev++;
  return { ok: true };
}

export function applyAction(s: BirdsState, a: AvianAction): ActionResult {
  switch (a.kind) {
    case 'post': {
      const p = postPhoto(s, a.photoId, a.caption);
      return p ? { ok: true } : { ok: false, reason: 'Can’t post that photo' };
    }
    case 'deletePhotoFromRoll': {
      const i = s.roll.findIndex((p) => p.id === a.photoId);
      if (i < 0) return { ok: false, reason: 'No such photo' };
      if (s.roll[i]!.posted) return { ok: false, reason: 'It’s posted' };
      s.roll.splice(i, 1);
      for (const l of Object.values(s.life)) if (l.bestPhotoId === a.photoId) l.bestPhotoId = null;
      s.rev++;
      return { ok: true, removedPhotos: [a.photoId] };
    }
    case 'deal': {
      if (respondDeal(s, a.dealId, a.accept)) return { ok: true };
      const d = s.deals.find((x) => x.id === a.dealId);
      if (d?.state === 'offer' && a.accept && activeDeals(s).length >= DEALS.maxActive) return { ok: false, reason: `${DEALS.maxActive} deals are already running` };
      return { ok: false, reason: 'That deal is gone' };
    }
    case 'buy':
      return buy(s, a.itemId);
    case 'buyBag':
      return buyBag(s, a.seed);
    case 'equipSeed':
      return equipSeed(s, a.seed);
    case 'markRead':
      s.read[a.tab] = s.t;
      s.rev++;
      return { ok: true };
  }
}

