// The bird game's simulation: deterministic, headless, plain data. A view
// (the 3D scene in src/birds/game.ts) drives it through src/birds/loop.ts,
// which owns the clock, input and the save.
import { newGame, type BirdsState } from './state.ts';
import { seedFeed } from './avian.ts';

export * from './state.ts';
export * from './controls.ts';
export { step, emptyEvents, DEFAULT_ENV, type StepEnv, type StepEvents } from './step.ts';
export { applyAction, buy, buyBag, equipSeed, lockedReason, type ActionResult } from './actions.ts';
export { catchUp, dismissAway, AWAY_MIN_SECONDS, AWAY_PHOTOS_KEPT } from './offline.ts';
export { serialize, parse, SAVE_KEY, SAVE_VERSION, MIGRATIONS, type SaveFile } from './save.ts';
export { buildAvianModel, createAvianModelBuilder, followersRecent, type AvianModelBuilder } from './model.ts';
export { buildPaperModel, createPaperModelBuilder, applyPaperAction, activeMods, type PaperModelBuilder } from './paper.ts';
export { scoreFrame, headlessFrame, frameFrom, phoneCamera, blurOf, type FrameBird, type FrameDescription, type PhotoScore, type Camera, type ExposureMotion } from './photo.ts';
export { handReady, shakiness, breathFactor } from './hand.ts';
export {
  birdOnHand, handTaken, speciesWeights, arrivalRate, yardRate, placeRate, vagrantChance, tolerances, stressOf, ensureTies, dropLostBirds, type BirdEvents,
} from './birds.ts';
export {
  birdPos, birdYaw, placePos, placeYaw, palmPos, flightPoint, flightFraction, perchId, handIndex, productSpot, bagSpot, placeOf, placeEnv, PRODUCT_SIZE, YARD_BAG, type Vec3,
} from './places.ts';
export { postValue, followersFor, likesFor, activeDeals, dealDays, dealFor, filterNow } from './avian.ts';
export { zoomMax, aimAt, palmAim, exposureMotion } from './phone.ts';
export { startDay, officeDay, goInside, sleep, stepDay, relationships, moodTarget, putDown } from './days.ts';
export { clockOf, dayLight, timeLeft, hourOf, YARD_SPEED } from './clock.ts';
export { modLevel, hasMod } from './mods.ts';
export { FILTERS, SPONSORS, sponsorById, dealPayFor, photoMeets, perchanceOffer, makePerchanceDeal, PERCHANCE_CAPTION } from './sponsors.ts';
export {
  isOpen, openPlaces, placeOpen, nightIncome, officeIncome, officeAllowed, needsReason, buildingState, buildReason, startBuilding, openBuilding,
  sanctuaryNight, officeWork, whereChoices, sanctuaryPage, homeLabel, tamOf, devOpenBuilding, devStartBuilding,
} from './sanctuary.ts';
export { headroom, commas } from './reach.ts';
export {
  camTime, camsLive, presence, speciesAway, trueWeights, crowdWeights, oddsFor, marketState, perchanceNet, betReason, placeBet,
  applyPerchanceAction, trueOdds, stakeChips, buildPerchanceModel, createPerchanceModelBuilder, installPerchance, perchanceMorning, perchanceNight,
  stepPerchance, devInstallPerchance, devCamDay, devPerchanceDeal, type PerchanceModelBuilder,
} from './perchance.ts';
export {
  QUIRKS, describe, labelOf, trustWord, namingCandidate, nameBird, suggestNames, ensurePool, tieOf, tieView, knownSpecies, awayToday,
  homeOf, livesAt, moveHome, bandFor, bandBird,
} from './individuals.ts';
export { morningLines, eveningLines, medsLine, hints, touchHint, HINTS, moodBand } from './words.ts';

/** A new game, with other people's posts already in the feed. */
export function startGame(seed: number): BirdsState {
  const s = newGame(seed);
  seedFeed(s);
  return s;
}
