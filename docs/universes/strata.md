# Strata (strata.c)

Tier 2. A side-on world of falling sand, stone and ore that you dig, build and light. Spec: the "3 Strata" tab of the Claude Doc "God's Computer: universe specs". This page is the rules as numbers; the code in `src/universes/strata/` follows it, and a number changed here changes there.

## What the player does

Walk, dig, build. Chop a tree for logs, make a workbench, a wooden pickaxe, then stone tools. Dig down through dirt, stone, slate and basalt. Torches keep the dark back. At night, crawlers come out of the dark; a closed room with a door and a light keeps them out. Iron ore smelts into bars in a furnace; iron tools reach the basalt core, where crystal waits for the crystal pickaxe.

Complexity (God's goal, D-013) is what the player builds: every distinct item they have crafted or smelted, plus two for each room (an enclosed space with a door and a light inside).

## World

| | |
|---|---|
| Size | 400 × 200 tiles, 16 px each on screen |
| Surface | height 58 ± (4 + 12·ENTROPY), from three octaves of value noise; flat for 6 tiles either side of spawn (x 200) |
| Bands (top down) | grass, dirt 3–6 deep, stone to about y 110, slate to about y 160, basalt to y 198, bedrock at y 199 |
| Caves | open with probability 0.38 + 0.14·ENTROPY, then 5 rounds of a cave rule (a cell is rock with 5+ rock neighbours, stays rock with 4+); pockets under 12 cells filled; none above surface + 6, none near spawn |
| Coal | 70 veins of 4–9 in stone |
| Iron | 45 veins of 3–7, y 85–158, in stone and slate |
| Crystal | 30 veins of 2–5, y 158–194, in basalt |
| Sand, gravel | 25 sand pockets, 30 gravel pockets, a beach of sand 20–40 wide at least 30 tiles from spawn |
| Trees | every 6–12 tiles on grass, trunks 4–7 tall, none within 3 of spawn, at least two within 20 |

The world is generated the first time the universe is opened, from its seed and the ENTROPY setting at that moment, and kept as the base. Only tiles that differ from the base are saved. Sand settles before the player arrives.

## Tiles

Seconds to mine by hand at the surface; a pickaxe tier is needed for rock.

| Tile | Hardness s | Tier | Notes |
|---|---|---|---|
| grass, dirt | 0.6 | 0 | drop dirt |
| sand | 0.5 | 0 | falls, slides |
| gravel | 0.7 | 0 | falls |
| tree (trunk) | 1.2 | 0 | not solid; chopping fells the trunk above it |
| leaves | 0.15 | 0 | not solid, dims light by 2 |
| planks | 0.8 | 0 | |
| stone | 1.5 | 1 | |
| coal ore | 1.8 | 1 | |
| slate | 2.5 | 2 | |
| iron ore | 2.5 | 2 | |
| basalt | 3.5 | 3 | never falls |
| crystal | 4 | 3 | glows 3 |
| bedrock | — | — | unbreakable |

Pickaxes: hand tier 0 speed 1, wood tier 1 speed 2, stone tier 2 speed 3, iron tier 3 speed 4.5, crystal tier 4 speed 7.

Mining time = hardness × 3^(max(0, y − 60) / 50) ÷ (pickaxe speed × MINING_SPEED). Rock deep down is harder: ×3 at y 110, ×9 at y 160. The best pickaxe carried is used. Reach is REACH tiles from the player's middle to the tile's middle.

## Falling

Every 3rd frame (20 times a second), each loose tile with air under it moves one tile.

| GRAVITY | What falls |
|---|---|
| below 0.5 | nothing: sand hangs in the air |
| 0.5 and up | sand falls and slides off slopes (diagonally, into air only) |
| | gravel falls straight down |
| above 1.2 | gravel slides too |
| above 1.5 | dirt, stone, slate, ore, planks, glass and bricks fall when nothing holds them up: no tile under them and none beside them |

Lower tiles move first, so a column falls together. Grains are never created or destroyed. Basalt and bedrock never fall. Torches and lamps need a solid tile beside or under them; benches, furnaces, chests and doors need one under them, and drop as items when it goes.

## Light

Levels 0–15. Sky light is 15 in every cell above the first tile in its column that isn't clear (air, glass, torches and ladders are clear). Light spreads to the four neighbours, losing 1 into a clear cell, 2 into leaves and 4 into a solid tile, and stops there: solid tiles take light but don't pass it on. Torches give 8 (lit 7 tiles out), lamps 12, furnaces 4, crystal 3.

What a crawler sees is max(block light, sky light × daylight). Daylight is 1 by day and 0.12 at night.

## Day and night

A day lasts DAY_LENGTH minutes, sped up by 2^TIME. Day until 0.58 of the way through, dusk to 0.66, night to 0.94, then dawn. A new world starts at 0.04, early morning.

## Crawlers

| | |
|---|---|
| Health | 8 |
| Speed | 3.2 tiles/s, along air cells that touch a solid tile, corners included (they climb walls and ceilings and wrap round ledges) |
| Bite | 2 damage at 0.8 tiles, once a second; with REACH above 8 they bite from REACH − 8 tiles |
| Path | A* toward the player, at most 600 cells, again every 0.5 s; never through doors or light 6 and up |
| Light | they burn in light 6 and up: 2 health a second |
| Spawn | once a second, at a dark cell (light 3 or less) 12–30 tiles from the player: chance 0.5 at night, 0.15 underground (more than 15 below the surface) by day; never more than 6. At night above ground they come over the land (on top of the ground in that column); underground, out of any dark cell within 10 rows |
| Leave | despawn past 40 tiles, or after 15 s with no way toward the player; drop 1 glow dust when killed |

## Player

| | |
|---|---|
| Body | 0.7 × 1.75 tiles |
| Health | 20; back 1 every 2.5 s after 5 s without damage |
| Walk | 5.5 tiles/s; steps up 1 tile without jumping |
| Gravity | 48 × GRAVITY tiles/s² (at least 0.15 of that); falls at most 40 tiles/s |
| Jump | 15 tiles/s up (2.3 tiles high at GRAVITY 1), 0.1 s of coyote time and of jump buffer; letting go early halves the rise |
| Ladders | climb at 5 tiles/s, no falling |
| Fall damage | floor((tiles fallen − 8) × GRAVITY) |
| Buried | 1 damage every 0.5 s while the head is in a solid tile |
| Death | everything carried drops in a bag where you fell; you wake at spawn |
| Inventory | 30 slots, the first 10 are the hotbar; stacks of 99, tools 1 |

## Recipes

By hand: planks ×4 ← 1 log · sticks ×4 ← 2 planks · workbench ← 6 planks · torches ×4 ← 1 stick + 1 coal.

At a workbench (within 4.5 tiles): wooden pickaxe ← 3 planks + 2 sticks · wooden sword ← 2 planks + 1 stick · stone pickaxe ← 3 stone + 2 sticks · stone sword ← 2 stone + 1 stick · furnace ← 10 stone · door ← 6 planks · ladders ×4 ← 4 sticks · chest ← 8 planks · stone bricks ×4 ← 4 stone · iron pickaxe ← 3 iron bars + 2 sticks · iron sword ← 2 iron bars + 1 stick · lamp ← 2 glow dust + 1 glass + 1 iron bar · crystal pickaxe ← 5 crystal + 2 iron bars + 2 sticks.

Furnace: iron ore → iron bar, sand → glass, log → coal. 4 s an item ÷ 2^TIME. Fuel: coal 8 items, log 3, planks 1. Furnaces keep smelting while the universe runs in the background, and that is its background output.

Swords: hand 1 damage, wood 3, stone 4, iron 6; one swing every 0.4 s.

## Complexity and versions

Complexity = distinct items crafted or smelted (20 possible) + 2 × rooms, at most 40. A room is a space of 6–160 open cells closed off by solid tiles and doors, with a door in its wall and a torch or lamp inside.

| Version | Name | Refactor at | Cap |
|---|---|---|---|
| v1 | solid | 30 | 40 |

Output: blocks moved, one for every tile mined or placed and every item smelted. 5 cycles each before compiler upgrades.

## Constants God edits

| Constant | Effect | Levels | Cost (cycles) |
|---|---|---|---|
| MINING_SPEED | ×1.48 a level, ×1 to ×50 | 0–10 | 5000 × 2.6^level |
| REACH | 4 + level tiles; stable 4 to 8, past 8 crawlers bite from REACH − 8 | 0–12 | 8000 × 2.4^level |
| DAY_LENGTH | 10 + 5 × level minutes | 0–10 | 3000 × 2.2^level |

Shared constants act only through the rules (D-025), declared in `sharedEffects`:

| Constant | What it does in Strata | Stable |
|---|---|---|
| GRAVITY | What falls (table above), the player's fall speed, jump height and fall damage | 0.5 to 1.5: under it sand floats, over it cave roofs give way |
| ENTROPY | Roughness of the next world: hills, cave openness, tunnel count | 0 to 0.8: past it caves riddle the ground |
| TIME | Day clock and furnaces run at 2^TIME | no edge |

PROVISIONAL (Duet, until balance runs inside the computer): tier 2, unlock 40 000 cycles and 25 complexity, background cost 200 000 cycles, memory 2.

## Time steps

Fine steps of 1/60 s while open (`realtime: { hz: 60 }`). Unattended (background, offline): the day clock, furnaces (worked out exactly, so one long step equals many short ones) and any sand still falling. The player and crawlers wait.

## Controls

Keyboard and mouse: A/D or arrows walk, W, Space or Up jump, S or Down climbs down. Hold the left button to mine, or to attack a crawler under the pointer. Right-click places what's in hand, or opens a workbench, furnace or chest. E, Tab or I opens the bag (the workbench's recipes when one is near), 1–0 and the wheel pick a hotbar slot, Esc closes a panel or opens the pause menu. The game pauses when its window loses focus.

Touch: ◀ ▶, ▼ and jump buttons of 60 px at the bottom corners, the bag above jump, pause top left; the hotbar is two rows of five under the hearts. Hold a finger on a tile (250 ms) to dig it, dragging to the next; a short tap places, opens, or attacks a crawler within a tile. In panels, tap a slot then another to swap; tap MAKE to craft.

## Look and sound

Everything is drawn on one canvas from art made in code at load: 16 px tiles (shown at 2×, 1.5× on a phone), a pixel font with its own letters, parallax mountains and hills, a sky that turns from day to night with stars and a moon, torchlight that spreads around corners and fades into rock. The interface (hearts, hotbar, panels, buttons, pause menu, pointer) is drawn in the same pixel style; nothing is an HTML control.

Sound is made in code too: digging sounds by material, placing, hits, crafting, and a sparse score that changes with the time of day and the depth (brighter by day, darker at night, lower and slower underground).

## How it was checked (first playable)

- Rules: `tests/universes/strata.test.ts` (spec #1–7) and the shared contract test.
- Layout: `tests/universes/strata-hud.test.ts`, at seven screen sizes from 360×640 to 1920×1080: everything on screen, no overlaps, targets of 40 px or more, hit-tests agree with the drawing.
- Browser: `tests/e2e/strata.spec.ts` (CI): keyboard and mouse on desktop, touch on a phone, frame times at 4× CPU throttle (written to `reports/out/strata-perf-<project>.json`).
- Simulation cost in Node: an ordinary frame takes under 0.05 ms; 900 sand tiles falling at once with their light peak at 3.5 ms a frame (p99 2.1 ms).
- Screenshots: the five gallery samples (`strata-day`, `strata-cave`, `strata-night`, `strata-craft`, `strata-furnace`) at 360, 820 and 1366 wide.

## Acceptance checks (from the spec)

1. The same seed gives the same tile hash, for 5 seeds; generation takes 300 ms or less.
2. For 100 seeds, each ore has at least 20 tiles reachable from spawn with the tool before it.
3. The bot reaches iron tools within 25 game minutes on at least 90% of 50 seeds.
4. In a closed shelter the bot survives the first night every time; in the open without light it dies on at least half the seeds.
5. Sand keeps its count and never floats after a step; one big step equals many small ones.
6. A torch lights a 7-tile radius with falloff; a sealed cave stays dark.
7. After a 1-hour bot session the save is 200 KB or less and loads to the same tile hash.
8. 60 fps while mining at the screen's edge under 4× CPU throttle; sand and light updates take 4 ms a frame or less.
9. Screenshots at 360 and 1280: the surface by day, a lit cave, a night attack, the crafting panel.
