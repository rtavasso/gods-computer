# Tickworld (`tickworld`, file `tick.c`)

A skilling RPG on a 0.6-second tick, tier 3. You walk the Isle of Cadence by clicking, chop and fish and mine, burn and cook and smith, bank and trade, fight what lives in the woods, and light the lighthouse beacon so the fog lifts off the Brinewyrm's cove. While you're away an AFK task keeps earning on a rate model. Everything is original: the island, its people, items, monsters and quest are ours (no names, art or maps from any existing game).

Spec: the "Tickworld" tab of the Claude Doc "God's Computer: universe specs". Status: v1 "Island" first playable. Rules in `src/universes/tickworld/*.sim.ts`, view in `view.ts` and the files it draws with, tests in `tests/universes/tickworld*.test.ts`.

## Why 2D isometric pixel art

Riley: "2d or 3d doesn't matter to me, whatever is best for development speed and quality". We chose 2D isometric pixel art on canvas, every sprite, tile, glyph and panel drawn in code (`px.ts`, `terrain.ts`, `sprites.ts`, `icons.ts`, `font.ts`, `frames.ts`).

- **Speed:** a 64×64 tile world is cheap to author and to keep deterministic. Pathing, picking and depth sorting are a few hundred lines with no engine. A 3D scene would need a renderer, a camera, lighting and models made in code, each a project of its own.
- **Quality:** pixel art made in code can look hand-made and intentional at small sizes. Low-poly 3D made in code tends to look like a tech demo. It also fits Riley's bar of no generic web look: the whole interface, menus and dialogs included, is drawn in the same pixel style.
- **Phones:** one canvas at art resolution, scaled up by whole pixels, is light on a phone's GPU.

Recorded as D-028 in `docs/decisions.md`.

## Core play (v1, Island)

- **The tick.** Every action resolves on a tick: 0.6 s ÷ 2^TIME. Clicks are stamped with the real time they happened (`ctx.sinceStep`) and queued, so the same seed and the same clicks always give the same island.
- **Moving.** Click to walk (a yellow cross), click a thing to use it (a red cross). Right-click, or press and hold on a phone, opens a menu of everything you can do to it, first entry the plain click. Run (R, or the energy orb) moves two tiles a tick on run energy.
- **Gathering.** A swing takes 4 ticks. Its chance is `base + slope × (level − resource level) + tool bonus`, capped at 0.9.
  - **Striking on the beat:** pressing Strike (Space) on the third tick of a swing rolls it early at ×1.25 chance (cap 0.97). A gold ring under you shows the beat. That's what separates attentive play from AFK play (check 5).
- **The pack and bank.** 28 slots (INVENTORY changes it). Tools stay when you deposit all. The bank holds anything, stacked.
- **Processing.** Fires (light logs anywhere, 3 ticks an attempt, burn 90 ticks), cooking on a fire or the range (the range burns 6% less), the furnace (bars) and the anvil (tools, weapons, armour, the quest's bracket).
- **Combat.** Melee in three styles (accurate, aggressive, defensive, each training its skill). Eating holds your next swing back 2 ticks.
  - **The Brinewyrm:** every 11 ticks it marks your tile and the four around it, and 2 ticks later the wave lands for 12–20. Step off the mark and it's dazed for 4 ticks.
- **The quest, "Light on the Water"** (2 quest points):
  1. Bring Keeper Ilse 5 oak logs.
  2. Smith a bronze bracket.
  3. Light the beacon (Firemaking 10).

  Rewards: 650 Firemaking XP, 400 Smithing XP and 250 coins. The fog over the cove lifts.
- **Pell's store.** It buys at 45% of value, 3% less for each one it already holds (down to a fifth), and restocks one item every 50 ticks.

### Skills and the XP curve

Ten skills: Attack, Strength, Defence, Hitpoints, Woodcutting, Fishing, Mining, Firemaking, Cooking, Smithing.

- **XP per level:** going from L to L+1 costs `100 × 1.16^(L−1)` XP. The spec said about 10%. With oak at 12 and ash at 22 coming in, 10% and 13% both put level 30 under 90 minutes, so we use 16%, which lands it near 2¼ hours.
- **Level cap:** 30 in v1 (60 and 99 reserved for later versions).
- **Hitpoints:** start at level 10.
- **Combat XP:** 6 per damage dealt to the style's skill, plus 2 per damage to Hitpoints.

| Resource | Skill | Level | XP | Base chance | Depletes | Respawn (ticks) |
|---|---|---|---|---|---|---|
| Pine | Woodcutting | 1 | 20 | 0.32 | every log | 14 |
| Oak | Woodcutting | 12 | 42 | 0.30 | 1 in 6 | 24 |
| Ash | Woodcutting | 22 | 66 | 0.26 | 1 in 9 | 40 |
| Copper, tin | Mining | 1 | 18 | 0.36 | every ore | 8 |
| Iron | Mining | 12 | 36 | 0.32 | every ore | 14 |
| Coal | Mining | 22 | 52 | 0.27 | every ore | 30 |
| Shallows (net) | Fishing | 1 | 15 | 0.46 | never | |
| River pool (rod) | Fishing | 10 | 32 | 0.38 | never | |
| Spinefish run (harpoon) | Fishing | 20 | 55 | 0.30 | never | |

Slope is about +0.012 per level above the resource's level.

**Tools:**

| Tool | Chance bonus | Level needed |
|---|---|---|
| Bronze | +0 | 1 |
| Iron | +0.07 | 6 |
| Steel | +0.14 | 16 |

**Cooking:**

| Fish | Level | XP | Burn chance at that level |
|---|---|---|---|
| Silverfin | 1 | 22 | 0.42 |
| Char | 10 | 48 | 0.46 |
| Spinefish | 20 | 74 | 0.50 |

Burn chance falls 3.5% per level.

**Firemaking:**

| Logs | Level | XP |
|---|---|---|
| Pine | 1 | 40 |
| Oak | 12 | 62 |
| Ash | 22 | 95 |

**Smithing:**

| Metal | Bar | Level | Smelting XP |
|---|---|---|---|
| Bronze | copper and tin | 1 | 8 |
| Iron | iron ore (fussy: 70% + 3% a level) | 12 | 14 |
| Steel | iron ore and 2 coal | 22 | 20 |

Smithing XP per bar: 15 for bronze, 28 for iron, 40 for steel.

Items, gear stats, monsters and drops are in `data.sim.ts`, written to be read.

**Monsters:**

| Monster | Level | HP |
|---|---|---|
| Skitter | 3 | 5 |
| Thornback boar | 10 | 14 |
| Moss golem | 20 | 26 |
| Brinewyrm | 38 | 110 |

**Hit chance and damage:**
- Chance to hit: `0.5 + 0.03 × (attack − defence)`, from 0.08 to 0.95.
- Max hit: `1 + strength ÷ 5`.

## Output and background

- **Output:** XP, at 40 cycles per XP.
- **Background:** costs 2,000,000 cycles. After that the island earns its AFK rate while closed and while you're away.
- **Memory:** 3.
- **Unlock:** 1,000,000 cycles and complexity 120.
- **On its own page** (`awayProgress`, D-030): time away, up to 8 hours, is played on return with the AFK model, and the letter shows when you're back.
- **Complexity:** total level plus 5 per quest point. It caps at 310 in v1, and the Refactor offer comes at 260.

Unlock, background and memory are tier 3's prices from D-029. Cycles per XP and the constant costs below are ours, set by hand; all of them are PROVISIONAL until the balance harness plays every game inside the computer.

### The AFK model (`afk.sim.ts`)

While you're away (or the universe runs in the background), an AFK task picked in the hourglass tab earns on a rate model, not a simulation.

- **What a cycle costs:** 4 ticks a swing divided by the success chance, plus walking overhead. The overhead comes from walking the real site once with fixed-seed dice: how far the trees are from each other and from the bank, how often they're used up, the trip with a full pack.
- **What limits it:** inventory and bank trips, and stock in the bank for processing tasks.
- **Why one big step is safe:** the rate is integrated piecewise between level-ups and running out of stock, so one 8-hour step gives what 48,000 short ones would. Check 2 holds it to within 2% of playing the same task out tick by tick.
- **Coming back:** a "While you were away" letter tells you what you gathered and what you learned.

## Constants (edited from the computer, paid in cycles)

| Constant | Value | Cost | Notes |
|---|---|---|---|
| XP_RATE | 2^level, 1,000 at level 10 | 250,000×6^n | XP for everything. Levels still stop at the version's cap. |
| RESPAWN | 100% − 10% a level, min 10% | 150,000×3.2^n | How fast trees, rocks and monsters come back. |
| INVENTORY | 28 + 14 a level (max 112) | 200,000×4^n | Pack slots. Fewer bank trips. |

Each is a dial, settable anywhere from its base up to the bought level. For an hour after one changes, the islanders talk about it when you speak to them.

## Shared constants

Read straight into the rules (D-025).

- **TIME:** the tick is 0.6 s ÷ 2^TIME.
  - Stable from −2 to +1.5.
  - Past ×3 (ticks under 0.2 s), hands slip: each gathering swing or fire-lighting attempt fails outright with chance `0.6 × (0.2 − tick) ÷ 0.2`, and the status reads fragile.
- **ENTROPY:** luck.
  - Drop counts swing wider by ±ENTROPY÷2.
  - Each successful gather has a 0.008 × ENTROPY chance of a bonus coin purse: a gull's nest, a glint in the net, a purse in the rock.
- **GRAVITY:** run energy costs `(0.55 + 0.06 × gear weight) × GRAVITY` per tile.

## Controls

- **Mouse:** left-click walks or does the first action. Right-click opens the menu. The wheel zooms. Drag in the pack swaps slots.
- **Touch:** tap walks or acts. Press and hold (0.45 s) opens the menu. Pinch zooms.
- **Keys:**
  - Space strikes, says the first dialog answer, or closes the away letter.
  - 1–9 pick a dialog answer, a menu entry, or a tab.
  - R toggles run.
  - Escape closes the menu, use mode, a panel or a dialog, then goes to the computer.
- **Layout:** the top-left 48 px is the computer's. Wide screens get a dock on the right with five tabs (pack, skills, gear, quest, AFK), the minimap with orbs, an XP counter, and paper chat bottom left. Phones get a tab bar along the bottom, a panel above it, chat above that, and the world on top.

## The look and the sound

- **Look:** pixel art at 1 art pixel to N device pixels, whole numbers only. The palette and every frame (wood planks, sea-glass slots, torn-paper dialogs, a rope-ringed minimap) are drawn in code, and so is the bitmap font. There are no native browser controls and no system font anywhere in the view.
- **Sound** (`sound.ts`, all synthesised, PROVISIONAL: sound is Riley's call):
  - A wood-block knock every tick of a swing, brighter on the strike beat, so the rhythm can be heard.
  - A voice for each skill when it pays out, and a level-up phrase.
  - Thuds for hits, and a rumble for the wyrm's slam.
  - A slow tide pad in D dorian, with bells on every eighth tick.

## Bots (`bots.sim.ts`)

- `plan`: does the beacon quest, then trains for and kills the Brinewyrm.
- `woodcutter`: chops the best tree it can and banks, to level 30.
- `afk-chop`: chops pine and banks, clicking only when something finishes.
- `tick-chop`: the same, but striking on the third tick and running.

## Acceptance checks (spec)

| # | Check | Result | How |
|---|---|---|---|
| 1 | Same seed and stamped clicks give the same state hash after 2 h | pass | `tickworld.test.ts` |
| 2 | Rate model within 2% of the full sim at 1 h and 8 h | pass: ratios 0.987 and 0.998 | `tickworld.test.ts` |
| 3 | Plan bot: quest and boss within 3 h on 20 seeds, no softlock | pass: quest at 51–60 min, wyrm at 151–164 min | `tickworld.test.ts` |
| 4 | Level 10 in 8–15 min, 30 in 2–4 h at XP_RATE ×1 | pass: 10.4 min, 2 h 14 | `tickworld.test.ts` |
| 5 | Tick bot ≥1.4× AFK bot XP/h | pass: 1.71× | `tickworld.test.ts` |
| 6 | Every walkable tile reachable; path ≤2 ms | pass | `tickworld.test.ts` |
| 7 | 60 fps at 1280, ≥30 fps phone at 4× throttle, ≤150 draw calls | partly judged, see below | local headless Chromium |
| 8 | Save ≤50 KB | pass, also for a stuffed save | `tickworld.test.ts` |
| 9 | Screens at 360 and 1280 px | pass by eye: seven played-in samples | `samples.ts`, `tickworld-samples.test.ts`, gallery |

### Check 7: performance

Draw calls are counted by the view (`data-calls` and `data-peak` on the top canvas).

- **Draw calls:** a frame takes 44–100 in play, peaking at 128 with the pack full. The limit is 150.
- **Phone:** 59 fps at 360×760, DPR 3, under 4× CPU throttle. The target is ≥30.
- **Desktop at 1280:**
  - Our own drawing takes about 0.7 ms a frame.
  - This sandbox's Chromium has no GPU. The host page alone (the Hello, World sample) runs at 27 fps here, and Tickworld at 33.
  - So the 60 fps target can't be judged here, and needs a real machine or CI with a GPU.

The world is painted at art resolution and scaled up by CSS, and the panels are redrawn only when what they show changes.

## Not built yet

- **v2 and v3** (the spec's later versions, level caps 60 and 99). v3's simulated adventurers wait on Riley's call on tone.
- **Whether Refactor resets levels** (Riley's call).
- **More quests and areas.**

## Connections (proposal)

None decided. Natural ones: logs or ore traded to a crafting universe, or XP that other universes' inhabitants can learn from.
