# Cooldown (cooldown.c)

Tier 2. A top-down, one-lane battler: pick a hero, out-farm and out-fight a bot, break its two towers and its core, then climb to a harder bot. Spec: the "4 Cooldown" tab of the Claude Doc "God's Computer: universe specs". This page is the rules as numbers; the code in `src/universes/cooldown/` follows it, and a number changed here changes there.

Everything is drawn in code: the lane, the units, the lettering (a stroke typeface on a 4 × 6 grid, `glyph.ts`), icons and the HUD. No native browser controls, no images, no fonts loaded.

## What the player does

Pick Aster or Rook and a bot from the ladder (Intern, Junior, Senior; each one unlocks by beating the one before). A match: minions march down the lane every 30 s, towers shoot whatever comes into reach, and the two heroes farm gold from last hits, level from XP, buy items at the fountain and fight. Break the enemy's outer tower, then its inner tower, then its core.

Complexity (God's goal) is what you've proved on the ladder: your best tier beaten, plus one for each hero who has beaten it, at most 5. Refactor (v2) unlocks at 5.

## Controls

| | Mouse and keyboard | Touch (phone) |
|---|---|---|
| Move, attack | right-click the lane or a unit; A then click attack-moves; S stops | left thumb stick moves; Attack button hits the enemy hero in reach, else the nearest target; Farm button goes for a last hit |
| Abilities | Q W E R cast at the cursor (hold to aim, release to cast); Shift or Ctrl + key levels up | tap to auto-aim; drag off the button to aim; drag back onto it to cancel; + levels up |
| Other | B recall, T or 1 tonic, P shop, wheel zooms, Esc menu (pauses) | buttons along the top: shop, recall, tonic, menu |

The shop opens by itself at the start of a match and marks the next item in the hero's build. Every control on the touch layout is at least 44 × 44 px at 360 px wide (checked in the browser test).

## The lane

Coordinates along the lane, 0 to 10 000; the lane is 940 wide. Blue's base is on the left, orange's on the right.

| | Blue | Orange |
|---|---|---|
| Fountain (heals 12% of max health and mana a second; burns enemies 800 a second) | 250 | 9750 |
| Core (2200 health, 30 armor) | 900 | 9100 |
| Inner tower (1700 health) | 2050 | 7950 |
| Outer tower (1300 health) | 3450 | 6550 |

Structures fall in order: only the frontmost standing one can be hit. Heroes hit structures 1.5× harder than their basic attack says, and a hero's basic attack on a structure adds half its ability power first, so both heroes can push.

## Minions

First wave at 0:15, then every 30 s: 3 melee and 3 casters, and a siege minion every third wave from minute 9 (every wave once a side's inner tower is down; those waves also hit structures 1.5× harder).

| | Health (+/min) | Damage (+/min) | Range | Attacks/s | Gold | XP |
|---|---|---|---|---|---|---|
| Melee | 420 (+16) | 13 (+0.6) | 110 | 0.8 | 21 | 60 |
| Caster | 280 (+10) | 22 (+1) | 500 | 0.66 | 14 | 30 |
| Siege | 880 (+30), 20 armor | 40 (+2) | 450 | 0.5 | 55 | 90 |

Minions keep a target in reach, else pick by priority; a hero who hits an enemy hero near enemy minions draws their aggro for 2.5 s.

## Towers

Range 775, one shot a second, 150 damage plus 10 a minute, 30 armor. Each shot in a row at the same hero does 40% more, up to +120%. A tower switches to a hero who damages an allied hero in its range (for 3 s); otherwise it keeps its target while it's in reach, else takes the nearest minion, else the hero. A tower shot takes 30% of a melee minion's max health, 50% of a caster's, 14% of a siege minion's. A tower with no enemy minions near it takes 35% of normal damage (backdoor). A tower is worth 250 gold.

## Overtime

From minute 7, minions hit structures 30% harder for each minute past 7. From minute 13 the front structure on each side loses 4% of its max health a second. If both cores would fall on the same tick, the one with less health left goes first; a dead heat is a seeded coin toss. A hard cap ends any match at 25 minutes on structure health (no match has reached it).

## Heroes

Hero names are PROVISIONAL (fork 6 in the spec: programmer-themed or played straight).

| | Aster, Mage | Rook, Bruiser |
|---|---|---|
| Health (+/level) | 570 (+84) | 640 (+100) |
| Mana (+/level), regen | 400 (+40), 5 (+0.4)/s | 280 (+35), 4 (+0.3)/s |
| Attack damage (+/level) | 54 (+3) | 58 (+3.4) |
| Attack speed (+/level) | 0.66 (+0.02) | 0.7 (+0.025) |
| Range | 525, bolt at 2200/s | 165 |
| Armor, magic resist (+/level) | 18 (+3.5), 30 (+1.2) | 32 (+4), 32 (+1.5) |
| Move speed | 335 | 345 |
| Passive | Afterglow: abilities mark a hero for 4 s; her next basic attack on it deals 20 + 6/level (+25% AP) magic | Grit: below 40% health, +25 armor and magic resist |

Abilities, per rank (basic abilities 3 ranks, rank n at level 2n−1; ultimates 2 ranks, at 4 and 7). Floor is the shortest the cooldown gets, however low COOLDOWN and haste take it.

| Hero | Key | Ability | Cooldown s | Mana | Damage | Floor |
|---|---|---|---|---|---|---|
| Aster | Q | Starbolt: a bolt 75 wide that stops at the first enemy hit, range 1050 | 5 / 4.5 / 4 | 55 / 60 / 65 | 90 / 135 / 180 + 65% AP | |
| | W | Gravity Well: bursts after 0.65 s in a 210 circle, slows 35% for 1.5 s | 9 / 8 / 7 | 70 / 75 / 80 | 90 / 140 / 190 + 50% AP | |
| | E | Phase Step: blink 420 toward the cursor | 16 / 14 / 12 | 60 | | 4 |
| | R | Supernova: rooted 0.7 s, then a 1400 beam | 60 / 45 | 100 | 230 / 360 + 90% AP | 20 |
| Rook | Q | Cleave: a 320 cone; heals 30% of damage to heroes, 10% to minions | 6 / 5.5 / 5 | 30 | 60 / 95 / 130 + 70% AD | |
| | W | Brace: a shield of 10% max health + flat for 3 s, +25% move speed for 2 s | 15 / 13 / 11 | 50 | 90 / 140 / 190 shield | 6 |
| | E | Charge: dash 480, stops at the first enemy; a hero hit is stunned 0.75 s | 13 / 12 / 11 | 45 | 50 / 85 / 120 + 50% AD | 4 |
| | R | Shatter: leap 650, a 300 circle stuns 1 s | 65 / 50 | 100 | 160 / 260 + 80% AD | 20 |

Levels: 1 to 9; XP to the next level 220 + 80·(level − 1). Minions give XP to heroes within 1400. Respawn 10 + 3·level seconds. Recall takes 6 s. A hero kill is 300 gold and 100 + 40·(victim level) XP, credited to the enemy hero if it hit the victim in the last 10 s. Crits do 1.6×; crit chance and damage spread grow with ENTROPY.

## Gold and items

Start with 500 gold; 2.2 gold a second passively. Minion gold goes only to the hero who lands the killing blow. Items sell back at 60%. Tonics: 50 gold, carry 3, heal 140 over 10 s. Six item slots.

| Item | Cost | Gives | Built from |
|---|---|---|---|
| Whetstone | 350 | +12 AD | |
| Focus Crystal | 400 | +22 AP | |
| Vital Charm | 400 | +160 health | |
| Buckler | 450 | +18 armor, +18 magic resist | |
| Swift Boots (one) | 300 | +45 move speed | |
| Prism Staff | 1100 | +65 AP, +300 mana, 15 haste | Focus Crystal |
| Warcleaver | 1150 | +28 AD, +260 health, 15 haste | Whetstone, Vital Charm |
| Bulwark | 1250 | +38 armor, +38 magic resist, +220 health | Buckler, Vital Charm |

## Bots

The same bot code plays the enemy and, for the computer's bots and the balance run, your side. A tier sets how often it thinks, how fast it reacts, how well it dodges, aims and leads, how well it last-hits and how bold it is:

| Tier | Thinks every | Reaction | Dodge | Aim error | Last-hit skill | Notes |
|---|---|---|---|---|---|---|
| Intern | 0.4 s | 0.6 s | 20% | 22% | 0 (swings at a random minion half the time) | forgets spells 3 times in 4, misreads towers |
| Junior | 0.23 s | 0.36 s | 55% | 10% | 0.6 | |
| Senior | 0.13 s | 0.22 s | 85% | 4% | 1 | reads tower damage before diving, calls off unreachable all-ins |

Each think the bot picks one mode: retreat, go to the shop, all in, leave a tower, poke, back off, siege, farm, last hit, thin the wave, push a structure, harass. It predicts minion health from the damage already on the way (in-flight projectiles, wind-ups, tower shots), dodges skillshots it sees, weighs a fight by burst, health and the tower it would stand under, and buys its hero's build.

Last-hit rate: minion gold taken ÷ enemy minions that died within 900 of the hero while it was alive, not recalling and not fighting a hero in the last 3 s (or that it killed).

## Constants (local)

| Constant | Levels | Effect | Cost |
|---|---|---|---|
| COOLDOWN | 1 − 0.1·level, to 20% | ability cooldowns, and their mana costs with them; stuns, shields, blinks and ultimates stop at their floor | 400 × 2.4^level |
| MANA_COST | 1 − 0.1·level, to 0 | mana costs | 300 × 2.2^level |
| GOLD_RATE | 1 + 0.25·level, to ×3 | gold from every source in a match: minions, kills, towers, the trickle | 600 × 2.6^level |

Shared constants: TIME speeds the whole match (walking, waves, cooldowns, respawns; stable −2 to +1; past +1 each unit adds 15 ticks of input lag). ENTROPY sets crit chance and damage spread (stable 0 to 0.6; past 0.6, 60% of hits per unit drop).

## Output to the computer

A won match pays the computer gold earned × the ladder tier's purse (1, 1.6, 2.4 for Intern, Junior, Senior) × GOLD_RATE. Unattended (running in the background or while away), your own bots play your best tier at 25% of a played match, using the headless model of gold a minute per tier (365, 352, 305), checked against real headless matches by a test.

Saves keep a match as its replay (seed, options and every input with its tick) and play it back on load to the same tick.

## Balance (headless, `src/universes/cooldown/balance.ts`)

Run with `node --experimental-strip-types --no-warnings src/universes/cooldown/balance.ts`. Last run (2026-11-30), 3100 matches in 246 s on 4 threads:

| Check (spec target) | Result | |
|---|---|---|
| Aster vs Rook, Senior, 400 each way (40–60% each way) | Aster wins 54% as blue, 54% as orange | pass |
| Aster vs Rook, Junior, 400 each way | 50% / 45% | pass |
| Aster vs Rook, Intern, 400 each way | 43% / 45% | pass |
| Junior beats Intern (≥70%) | 87% of 200 | pass |
| Senior beats Junior (≥70%) | 81% of 200 | pass |
| Median match (8–14 min) | 13.4 min | pass |
| Every match ends before 25 min | longest 14.2 min | pass |
| No unit stuck more than 3 s | 1.2 s at most | pass |
| Intern last hits (≤50%) | 49% | pass |
| Senior last hits (≥85%) | 78% (Junior 81%) | **not met** |
| COOLDOWN 20%: matches end within 20 min | 100% (median 7.3 min) | pass |
| COOLDOWN 20%: 40–60% each way, 150 each way | 51% / 58% | pass |
| A full match headless ≤2 s | slowest 1.89 s, with all 4 threads busy | pass |

Most even matches go to overtime and end on structure decay soon after minute 13, so the tower race decides them; a player who wins the lane ends it sooner. Senior last hits fall short mostly while sieging a tower: the bot's damage forecast counts only minions already aimed at a minion, not ones about to switch to it, so its wave steals some kills. That's the next thing to fix in the bots.

A replay test plays a Senior player bot against the ladder with a fixed seed and checks the match hash at minute 10 equals a replay of the same inputs.

## Changes made to meet the targets

- Minions stop short of the enemy core instead of pushing into it, and slide along structures instead of being nudged sideways (stuck time went from 4.7 s to under 1 s).
- Interns swing at a random minion half the time and forget spells 3 times in 4, so they last-hit about half; Seniors hold a swing for a minion about to drop instead of spending it on a tower.
- Juniors and Interns misread tower damage some of the time (Seniors always read it), and every tier calls off an all-in that would end under a tower that would kill it.
- Aster's blink-out averaged angles wrong and sent her toward the enemy half the time on blue; it now averages directions.
- Rook's attack damage 62 → 58 (+3.6 → +3.4 a level); Aster's 48 → 54 (+2.8 → +3) and her Gravity Well 70 / 110 / 150 → 90 / 140 / 190; and a hero's attack on a structure adds half its AP, so the mage can take towers.
- Starbolt 60 → 75 wide. Lower tiers aim worse, and the skillshot mage lost more to that than the bruiser: Aster won 33 to 41% as an Intern.
- COOLDOWN also scales mana costs, and stuns, shields, blinks and ultimates have floors. Without these, at 20% Rook's Cleave and Brace ran nearly nonstop while Aster ran dry, and Aster won 5 to 9% of matches.
- Core decay on the same tick was resolved blue first, so blue lost every dead heat (most Intern matches end on decay); it now goes by health left, then a coin toss.

## Contract notes

- The spec asks for the branch `universe/cooldown`; this build is on `claude/project-thread-ygw5nx`, the branch its session was given.
- `realtime: { hz: 30 }`; the view runs the match through `act` and the shell's real-time loop, and pauses with `setPaused` while the game's own menu is open.

## Versions

| Version | Name | What changes |
|---|---|---|
| 1 | one lane | one lane, two heroes, three bots on the ladder |
