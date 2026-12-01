# The idle layer, for the beta

Riley, 2026-11-30: "Now that we have rough versions of games, let's stop developing them for now and focus on the idle game itself, how things flow into and out of subgames, cross-connections and influences, subsystems, and actually interesting idle game complexity. I want to get the idle game in a completed beta state next."

> **Since then (D-042, D-043, D-044):** universes no longer pay cycles. Cycles are mined by the FLOPS no running universe holds, and pressed out with CLOCK. Every universe's output is kept as its **yield** (what this page calls material), from the first universe on, so the compiler, `mkdir /bin`, the COMPILER and BIN cables and the bins are gone. The workbench shows with the second universe, /bin/sh with the workbench and a third, and the patch bay opens with /bin/sh. Milestones pay **insight**, once per rung per version. Base reality's **rule shop** (D-044): each universe's constants open three quarters of their levels until insight widens its range, and their top half also costs the yield of the universe it is paired with. Where this page says otherwise, the decisions win.

This is the design Duet is building toward that (D-032). The connection mechanics are Riley's to approve (brief, "Bring to Riley"), so every part of it can change; nothing here needs a game's own code to change, because the games are paused.

## What stays

- **Cycles** are what the computer spends. The CPU makes them, and each universe's output compiles into them.
- **Complexity** is what God wants (D-013): the best each universe reached this run, scaled by tier. It is never spent. It unlocks universes and Reflection.
- **The build** (TIME, ENTROPY, GRAVITY) is physics every game reads in its own rules (D-025). Changing it costs cycles and a recompile (D-027), paid when you jump back in (D-031).
- **Refactor** (one universe: next version, +1 knowledge) and **Reflection** (everything: insight for God's own constants).

## 0. Everything is earned (D-033)

Riley, 2026-11-30: "The idle game should be a real idle game too. You have to earn unlocks and subsystems like constants and games and everything. Right now its all just handed to you."

A new game starts with the CPU and hello.c. Everything else appears when the run has earned it, and costs cycles (or material) to take:

- **Games.** Only the next universe to write is shown. From the third one on, writing it also takes material from an older game's bin, so the patch bay is how the third game gets written:

  | Universe | Also needs |
  |---|---|
  | Hello, World; Number Line | cycles and complexity only |
  | Momentum | 400 beats from Number Line's bin |
  | Strata | 2,500 metres from Momentum's bin |
  | Cooldown | 2,000 lines from Hello, World's bin |
  | Tickworld | 5,000 gold from Cooldown's bin |

- **Constants.** A universe shows its first constant when it is written; the rest stay hidden in its source. The next one surfaces after the universe has run a while (4, 6, 8 or 12 minutes a constant, by tier, counted while it is played or idles) or once its peak reaches a share of what it can add (30% spread across its constants), whichever comes first. Exposing it costs cycles (5 times its first level, at least 250). The config panel says how many constants still hide.
- **Subsystems are installs.** Each is one purchase on the corkboard, shown once the one before it is in:

  | Install | Shown when | Cycles | Opens |
  |---|---|---|---|
  | Faster CPU, Better compiler | from the start, after hello.c | levels | more cycles |
  | mkdir /bin | 2 universes written | 3,000 | the patch bay: cables, bins |
  | Open the case | mkdir /bin | 8,000 | the workbench: parts |
  | Write /etc/god.conf | 2 universes written | 5,000 | the build panel |
  | The TIME, ENTROPY, GRAVITY faders | god.conf, and a written universe reads it | 6,000; 20,000; 50,000 | that fader |
  | Install a profiler | god.conf | 60,000 | measured Helps or Hurts |
  | Install /bin/sh | mkdir /bin and 3 universes written | 120,000 | pipes |

- **Reflection** resets the installs and the exposed constants with everything else, but God remembers them: what he installed or exposed before costs half the next time.
- An old save (schema 3) keeps what it had: installs and faders are granted from what it had already reached, and every constant of a written universe is exposed.

Pacing is measured by `npm run whole-run` against balance/run-targets.json. With the engaged player: second universe at 4 minutes, mkdir /bin at 10, the first constant exposed at 13, the first part at 24, the first Refactor at 67, the first pipe at 85, the first Reflection at 98 and the second 67 minutes later, never more than 13 minutes without something new. Without parts or pipes the first Reflection takes 162 minutes; evenings of 45 minutes reach it on the third evening; an idle player (5 minutes every 2 hours) in about 31 hours.

## 1. Flows out of the games: materials on cables

Every universe's output is a material of its own: lines, beats, metres, blocks, gold, XP. Each universe has one cable on the computer's patch bay, and the player chooses where it goes:

- **COMPILER**: compiled into cycles, as now. Every cable starts here.
- **BIN**: kept as that universe's material, to build the computer's parts (§2). Those cycles are given up.
- **Another universe**: piped in as its stdin (§3). Those cycles are given up too.

So every game's output is a choice between spending power now (cycles) and building something lasting. The patch bay opens with the install mkdir /bin (§0), offered once a second universe is written; until then Hello, World's lines just compile, so the tutorial is unchanged. Output from playing a game follows its cable, except that a piped game's own play still pays cycles (as now), so playing is never wasted.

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

Pipes need /bin/sh (an install, §0); the number of pipes is 1 plus the Bus level. No loops, one stdin per universe.

## 4. The build, read back: Helps or Hurts

Each cartridge's lamp says what the build on the faders does to it:

- **PAST EDGE** (red) or **MIXED** (amber): a constant it reads is past its stable range, from the game's own declared ranges.
- **HELPS** (green) or **HURTS** (red): with the profiler installed, the computer measures the game's unattended output under the build against God's original physics (every constant at its default), and shows the ratio ("idle ×1.4").
- **UNTOUCHED**: it reads no unlocked constant, or the build leaves it within 5%.

What the build does to play (harder, faster) is each game's effect line. The profiler (or FORESIGHT) is what turns on the measured verdicts.

## 5. Complexity: the spine

Since D-036 each universe's share is its output milestones this run: 8 rungs, ×5 apart, each worth an equal part of its tier's complexity, so the share climbs in visible steps and resets with Reflection.

A complexity sheet shows God's complexity, what each universe adds (its peak against what it could add), and what comes next: the next universe and the complexity it needs, how many levels each part allows, and when Reflection opens (400). Built parts and pipes count toward God's complexity too (8 a part level, 15 a pipe and 15 more for each level it grants): the computer is part of what he made.

## 6. Reflection

The mirror shows the insight a Reflection would pay now, what it resets (cycles, hardware and installs, parts, materials, cables and pipes, the build, every universe) and what it keeps (God's own constants, his best complexity, and what he installed and exposed, which cost half the next time), and the meta-constants to spend insight on. BLUEPRINTS starts each part at a level the moment its universe is written. Reflecting takes two presses.

## 7. How the computer screen explains itself (D-034)

Riley asked for the subsystems to be organized as "what is what, what currency is what, what effects what", with progressive disclosure, numbers kept on the screen they belong to, tips on hover, and parts of the screen that unlock.

- **Universes.** A grid with a slot for every universe. A written one is a cartridge with its output rate and whether it is playing, idling or stopped; pressing it opens that universe's own screen. A slot not written yet is greyed out and lists what writing it takes (complexity, then material from an older game's bin, then cycles), with the WRITE key once it can be written. Far slots show only the complexity they need.
- **One screen per universe.** Play (or Back to), then OUTPUT (what it makes, and where it goes once the patch bay exists: cycles, its bin or a pipe), UPGRADES (refactor, its constants and config.h; running in the background is a switch at the top of the screen once memory is installed, D-037), then CONNECTIONS (the part its material builds, the universe written from its material, what god.conf does to it, pipes in and out). Each line appears only once the thing it talks about exists.
- **Currencies.** Complexity and cycles are always in the strip. Pressing cycles opens a ledger: what earns them now (each universe's compiled output, the CPU), the multipliers on every cycle, and what cycles are spent on. Material appears once mkdir /bin is installed and insight after the first Reflection; each says what it is on hover.
- **The machine (D-038).** A panel beside the universes, once a game is written: the CLOCK key, the hardware (CPU, compiler, memory) and the generator rack (cores fork processes, processes spawn threads, threads compute cycles), each tier opening at God's complexity, with the next locked one teased.
- **The computer.** Its subsystems on the corkboard: the patch bay, parts, god.conf and the faders, prayers, tests and reflection. A group appears once it is unlocked; the next locked one is a single greyed line saying what opens it. The faders, recompile panel and saved builds appear only once god.conf is written.
- **Tips.** One bespoke tooltip, shown on hover and on keyboard focus, never the browser's own title.
- On a phone the three panels are tabs: Universes, Machine and Computer. Wider, the universes and the machine share the console on a tab row, and the corkboard stands beside it.

## 8. The two-way loop and the computer's systems (D-036)

Games gate the computer (combined complexity for writes and Reflection, a rung or a test of one game for an install), and the computer upgrades games only through their declared knobs. Three systems sit on the computer: Reflection milestones that keep things and open automators, tests worth +1% cycles each, and prayers from a game's inhabitants that wait in an inbox. Where they show:

- **Prayers:** a PRAYERS group on the corkboard, once two games are written. Each waiting prayer is a card with its reward and an ANSWER key; a running blessing counts down above them; with none waiting it says when the next comes.
- **Tests:** a TESTS group once the first passes ("N of M passing: ×cycles"), with a key that opens the suite: every test, the computer's and each written game's, PASS or not.
- **Reflection milestones:** the mirror lists what each Reflection teaches, learned or still to come, and what is kept now; the REFLECTION group names the next one. The cron jobs they open are cards there with an on/off switch.
- **Output milestones:** each game's screen shows its eight rungs as a ladder, with the next rung's size; the complexity sheet notches each row by rung.
- **Memory (D-037):** the switch to run a game in the background sits at the top of its screen, with the memory meter.
- **The machine (D-038):** CLOCK and the generator tiers are the computer's own clicks and idle generation; the tiers open at the complexity of every world together, so the games' progress opens them too.

## Order of work

1. Lamps that read Helps or Hurts.
2. The core: materials, cables, parts, pipes as tuning, with save migration and tests.
3. The screens: patch bay, parts, complexity sheet, mirror (pixel art, desktop, tablet and phone).
4. A whole-run balance harness (the computer's strategies plus each game's bots) and pacing targets for parts, pipes, the first Refactor and the first Reflection.
5. Earned progression (§0, D-033): installs, constant exposure, material to write games, Reflection that remembers.
6. The computer screen organized (§7, D-034): one screen per universe, locked slots, a cycles ledger, parts by subsystem, tips.
7. The economy as code (D-035), then contract 2 and the computer's systems (D-036).
8. The rework: memory as an install and one upgrade list per game (D-037), the systems' screens, then the machine's own screen (clicks and tiered generators).
