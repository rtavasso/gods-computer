# The idle layer, for the beta

Riley, 2026-11-30: "Now that we have rough versions of games, let's stop developing them for now and focus on the idle game itself, how things flow into and out of subgames, cross-connections and influences, subsystems, and actually interesting idle game complexity. I want to get the idle game in a completed beta state next."

This is the design Duet is building toward that (D-032). The connection mechanics are Riley's to approve (brief, "Bring to Riley"), so every part of it can change; nothing here needs a game's own code to change, because the games are paused.

## What stays

- **Cycles** are what the computer spends. The CPU makes them, and each universe's output compiles into them.
- **Complexity** is what God wants (D-013): the best each universe reached this run, scaled by tier. It is never spent. It unlocks universes and Reflection.
- **The build** (TIME, ENTROPY, GRAVITY) is physics every game reads in its own rules (D-025). Changing it costs cycles and a recompile (D-027), paid when you jump back in (D-031).
- **Refactor** (one universe: next version, +1 knowledge) and **Reflection** (everything: insight for God's own constants).

## 1. Flows out of the games: materials on cables

Every universe's output is a material of its own: lines, beats, metres, blocks, gold, XP. Each universe has one cable on the computer's patch bay, and the player chooses where it goes:

- **COMPILER**: compiled into cycles, as now. Every cable starts here.
- **BIN**: kept as that universe's material, to build the computer's parts (§2). Those cycles are given up.
- **Another universe**: piped in as its stdin (§3). Those cycles are given up too.

So every game's output is a choice between spending power now (cycles) and building something lasting. The patch bay opens with the second universe; until then Hello, World's lines just compile, so the tutorial is unchanged. Output from playing a game follows its cable, except that a piped game's own play still pays cycles (as now), so playing is never wasted.

## 2. Subsystems: the computer is built from what the universes make

Each universe, once written, opens one part of God's computer. A part's levels cost cycles plus that universe's material. The pairings are meant to read on the nose, in the brief's tone:

| Part | Material | What it does |
|---|---|---|
| Toolchain | lines (Hello, World) | Every universe's constants cost fewer cycles to edit |
| Clock | beats (Number Line) | Every cycle the computer earns is multiplied |
| Bus | metres (Momentum) | More pipes, and each pipe tunes harder |
| RAM | blocks (Strata) | One more universe runs in the background per level |
| Cooling | gold (Cooldown) | Recompiles cost less and finish sooner |
| Scheduler | XP (Tickworld) | Longer time away counts, and background universes run faster |

**Games unlock the idle layer:** how many levels of a part can be built depends on how far its universe has grown (its peak complexity this run). Getting good at Number Line is how the Clock goes higher.

RAM moves here from the cycles-only hardware: memory stays 1 until Strata is written, so before then only one universe idles, and which one is a real choice. Strata's own blocks, mined while you play it, are what let it run in the background. CPU and the compiler stay cycles-only, so the first minutes don't change.

## 3. Flows into the games: pipes tune constants

A pipe sends one universe's stdout into another and **tunes one of the target's constants past what you've bought**. The player picks the source, the target and the port (which of the target's constants). The flow grants extra levels, more for a stronger flow and a better Bus, up to that constant's maximum.

That is an influence on play, not a bonus on a number: Number Line piped into Cooldown's COOLDOWN makes the heroes' cooldowns shorter in the match. A grant can push a constant past its stable range, and then the target's own rules decide what breaks (fine-tuning, the brief's pushback 5). If the source crashes, garbage leaks through and the target runs at half output for 30 s (interference, as now).

Pipes need /bin/sh (cycles); the number of pipes is 1 plus the Bus level. No loops, one stdin per universe.

## 4. The build, read back: Helps or Hurts

Each cartridge's lamp says what the build on the faders does to it:

- **PAST EDGE** (red) or **MIXED** (amber): a constant it reads is past its stable range, from the game's own declared ranges.
- **HELPS** (green) or **HURTS** (red): with the profiler installed, the computer measures the game's unattended output under the build against God's original physics (every constant at its default), and shows the ratio ("idle ×1.4").
- **UNTOUCHED**: it reads no unlocked constant, or the build leaves it within 5%.

What the build does to play (harder, faster) is each game's effect line. The profiler (or FORESIGHT) is what turns on the measured verdicts.

## 5. Complexity: the spine

A complexity sheet shows God's complexity, what each universe adds (its peak against what it could add), and what comes next: the next universe and the complexity it needs, how many levels each part allows, and when Reflection opens (250).

## 6. Reflection

The mirror shows the insight a Reflection would pay now, what it resets (cycles, parts, materials, cables and pipes, the build, every universe) and what it keeps (God's own constants and his best complexity), and the meta-constants to spend insight on. Reflecting takes two presses.

## Order of work

1. Lamps that read Helps or Hurts.
2. The core: materials, cables, parts, pipes as tuning, with save migration and tests.
3. The screens: patch bay, parts, complexity sheet, mirror (pixel art, desktop, tablet and phone).
4. A whole-run balance harness (the computer's strategies plus each game's bots) and pacing targets for parts, pipes, the first Refactor and the first Reflection.
