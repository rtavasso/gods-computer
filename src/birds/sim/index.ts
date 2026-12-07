// The bird game's simulation: deterministic, headless, plain data. A view
// (the 3D scene, or the stand-in in src/birds/game.ts) drives it through
// src/birds/loop.ts, which owns the clock, input and the save.
import { newGame, type BirdsState } from './state.ts';
import { seedFeed } from './avian.ts';

export * from './state.ts';
export * from './controls.ts';
export { step, emptyEvents, DEFAULT_ENV, type StepEnv, type StepEvents } from './step.ts';
export { applyAction, buy, buyBag, equipSeed, lockedReason, type ActionResult } from './actions.ts';
export { catchUp, dismissAway, AWAY_MIN_SECONDS } from './offline.ts';
export { serialize, parse, SAVE_KEY, SAVE_VERSION, MIGRATIONS, type SaveFile } from './save.ts';
export { buildAvianModel, createAvianModelBuilder, followersRecent, type AvianModelBuilder } from './model.ts';
export { scoreFrame, headlessFrame, frameFrom, phoneCamera, type FrameBird, type FrameDescription, type PhotoScore, type Camera } from './photo.ts';
export { handReady } from './hand.ts';
export { birdOnHand, handTaken, speciesWeights, arrivalRate, yardRate, type BirdEvents } from './birds.ts';
export { birdPos, birdYaw, placePos, placeYaw, palmPos, flightPoint, flightFraction, perchId, handIndex, type Vec3 } from './places.ts';
export { postValue, followersFor, likesFor, dealPay } from './avian.ts';
export { zoomMax, aimAt } from './phone.ts';

/** A new game, with other people's posts already in the feed. */
export function startGame(seed: number): BirdsState {
  const s = newGame(seed);
  seedFeed(s);
  return s;
}
export { buildPaperModel, applyPaperAction, activeMods } from './paper.ts';
