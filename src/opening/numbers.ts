// Every tuning number in the opening's field, scenes 2 to 4, and the garden.
// All PROVISIONAL (D-052): the script asks for tone and interaction first, so
// these are first guesses, each tied to a gap in docs/opening.md.

/** The world is a fixed grid of cells, so saves and coordinates hold across window sizes. */
export const WORLD_W = 512;
export const WORLD_H = 384;
/** The simulation's fixed step. */
export const STEP_HZ = 20;
export const DT = 1 / STEP_HZ;

/**
 * CSS pixels per field pixel, at least: phones and desktops (gap 24). Wider
 * windows get bigger pixels, so about the same number of cells fit across and
 * structure stays the size it is in the prototype's screenshots.
 */
export const PX_PHONE = 3;
export const PX_DESKTOP = 4;
export const PHONE_MAX_W = 700;
/** About how many cells fit across the window. */
export const VIEW_CELLS_PHONE = 130;
export const VIEW_CELLS_DESKTOP = 340;

// Erosion (gap 5): every free cell with an empty side is lost at this rate,
// per second. Calibrated so an 800-cell blob lasts about 17 s and a speck 2 s.
export const ERODE_RATE = 0.46;
/** How much more an exposed cell is at risk: rate times (open sides) to this power. */
export const ERODE_EXPOSURE = 0.6;

// The hand (gap 24): holding grows this many cells a second, within this radius
// of the cursor; a click adds a burst.
export const HAND_RATE = 80;
export const HAND_R = 7;
export const CLICK_BURST = 6;

// Reveals (gap 10).
export const REVEAL_LOOSE = 30;
/** The generator recipe shows when loose structure first reaches half its cost. */
export const REVEAL_RECIPES = 60;

// Prices (gap 8).
export const GEN_COST = 120;
export const COND_COST = 160;
export const COST_GROWTH = 1.35;
export const UPGRADE_COST = 80;
export const UPGRADE_GROWTH = 1.6;

// Generator: motes a second at level 0, and the rate upgrade's multiplier.
export const GEN_RATE = 2.5;
export const GEN_RATE_UP = 1.5;
/** Cells in the speck each mote lands as. */
export const MOTE_SPECK = 4;
export const THROW_MIN = 6;
export const THROW_MAX = 22;

// Condenser: reach radius and its upgrade, how far past the reach it pulls,
// and how fast (each loose cell in range, a second; capped per condenser).
export const REACH_BASE = 14;
export const REACH_UP = 4;
export const PULL_EXTRA = 10;
export const PULL_RATE = 3;
export const PULL_CAP = 60;
/** Held structure starts this far from a condenser's centre. */
export const CORE_R = 2;
export const MAX_REACH = 64;

// Machine sizes, for placing and clicking.
export const GEN_R = 5;
export const COND_R = 6;
export const UNIVERSE_R = 11;

// The first universe (gaps 11, 12, 16).
export const UNIVERSE_AT = 1500;
/** Seconds the funnel takes to draw everything in. */
export const FUNNEL_SECONDS = 2.6;

/** Away time up to this is stepped live; beyond it, resolved in one go. */
export const CATCHUP_LIVE = 30;
/** Share of a generator's output that a condenser keeps while nobody watches. */
export const AWAY_KEEP = 0.8;

// The garden, inside the universe (gaps 18, 23).
export const GARDEN_N = 64;
export const GARDEN_HZ = 7;
/** Seeds before the hand-off to the house, or this many seconds. */
export const SEEDS_TO_HANDOFF = 3;
export const HANDOFF_SECONDS = 20;
/** Generations a second while the player is away, and the most it catches up. */
export const GARDEN_AWAY_HZ = 4;
export const GARDEN_AWAY_MAX = 1500;
/** At least this many generations have passed when the player comes back from the house. */
export const GARDEN_RETURN_MIN = 260;
/** Without a house scene to play, the fallback wait (seconds). */
export const HOUSE_FALLBACK_SECONDS = 6;

// ---- after the opening (D-053) ----------------------------------------------

// Tiers: a held Liquid cell is worth this many Rings.
export const LIQUID_WORTH = 6;
/** PRESS, bought once per condenser: its price, and how much more each one after costs. */
export const PRESS_COST = 600;
export const PRESS_GROWTH = 1.6;
/** Folds a second, for a pressing condenser whose patch is full. */
export const PRESS_HZ = 2;
/** Condenser reach once a garden is three quarters grown. */
export const MAX_REACH_2 = 96;

// Seeds after the guided segment: their price, and how much more each one after costs.
export const SEED_COST = 20;
export const SEED_GROWTH = 1.12;
/** A seed makes the ground this far around it fertile; SEEDS+ adds to it. */
export const SEED_REACH = 10;
export const SEED_REACH_UP = 3;
export const SEEDS_UP_COST = 300;
export const SEEDS_UP_GROWTH = 1.6;
export const SEEDS_UP_MAX = 5;
/** The living share of fertile ground once the maze has filled it. */
export const MAZE_DENSITY = 0.45;

// A garden's milestones, on how much of its disc is grown.
export const MILESTONE_GLOW = 0.25;
export const MILESTONE_TIER2 = 0.5;
export const MILESTONE_REACH = 0.75;
export const MILESTONE_LARGE = 1;
/** Generators this close to a universe whose garden is a quarter grown throw this much faster. */
export const GLOW_R = 40;
export const GLOW_GEN = 2;

// Universes by size: every universe of a size plays the same game.
export const SMALL_COST = 2000;
export const LARGE_COST = 9000;
export const UNIVERSE_GROWTH = 1.5;
export const LARGE_R = 16;
/** Seconds a milestone's tip stays up. */
export const NEWS_SECONDS = 7;
