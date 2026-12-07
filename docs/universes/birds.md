# Birds (working title): hand-feeding, photos and Avian

The game for God's next universe size (Riley, 2026-12-07). Built on its own first: "build this game independent of gods computer or currency outside of the game for now". Page: `birds.html`, code in `src/birds/`, assets built by `blender/birds/` into `public/birds/`. The name is Riley's call; "Birds" is PROVISIONAL.

## Riley's design doc wins (2026-12-07)

Riley wrote a full design doc: `docs/universes/birds-riley-design.md` (verbatim). Where it differs from anything below, the doc wins. Its **Decided** items are Riley's calls; its **Proposed** items are defaults we use until Riley says otherwise; its open questions stay open, and any default picked for one is listed under "Picks for Riley's open questions" with PROVISIONAL. It sets the build order: (1) the landing and the shot, (2) the approach and prep, (3) individual birds, (4) Avian with overnight followers and the first deals, (5) wellbeing, (6) buildings, TAM and betting last. This beta covers 1 to 5; 6 waits.

Phase 2 works to one contract, `src/birds/contract.ts` (days, marks and individuals, clues, wellbeing, deals as handicaps, the paper pages' model), and `src/birds/yard-perches.ts` (perches by approach stage, generated from the yard model). Who owns what in phase 2: rules and controls `src/birds/sim/`, `input.ts`, `loop.ts`, `numbers.ts`, `seeds.ts`, `shop.ts`, `scripts/birds-balance.ts`; the 3D scene `src/birds/game.ts`, `src/birds/scene/`, `tests/e2e/birds*.spec.ts`; the paper pages `src/birds/ui/`; Avian `src/birds/avian/`; the look `src/birds/render/`; models `blender/birds/` and `public/birds/`.

### Picks for Riley's open questions (PROVISIONAL)

Filled in as phase 2 lands; each is a default Riley can overrule.

## Riley's words (2026-12-07)

> "a bird feeding game, where you get birds to land on your hand with different seeds and by waiting, and then taking pictures of them, earning followers on avian, a social media app for posting birds. the more followers you get, the more brand deals will pay, and the better seeds you can buy, attracting rarer birds that get you more followers. this will by a hyperrealism sketch style."

> "new size. let's just build this game independent of gods computer or currency outside of the game for now. they will visit but you wont take pics while you're away until you get the motion capture camera upgrade. there should be pov, one hand holding the seed, one hand hold the phone, and you have ot raise your hand with the phone with some control scheme, and hold your hand with seeds steady with other control scheme or you scare birds away. later, you could buy bird houses and cameras. colored sketchbook. full phone app that you can scroll while waiting for birds to land on your hand. good beta scope."

> "add subagents doing useful work as is possible. i want this to be very high quality and polished. real assets made in blender against references"

References (Riley's uploads): a yellow tube feeder with a clear dome and a goldfinch on the tray; a pinecone feeder smeared with peanut butter and seed, with three tits; a wooden platform feeder house on a post with sparrows and finches; a great tit taking seed from an open palm; a yellow warbler held in a hand. Everything else below is Duet's default and PROVISIONAL until Riley reacts.

## The loop

You stand at the edge of a garden, first person. Your **left hand** is held out palm up with a handful of seed. Your **right hand** holds your phone, which shows **Avian**, a social app for bird photos, that you scroll while you wait.

1. Birds arrive in the yard and perch on branches, the fence and (once bought) feeders and the bird house. Which birds come depends on the seed in your hand and what's in the yard.
2. A perched bird may decide to fly to your hand. It only comes, and only stays, if your hand is **steady**. Your seed hand drifts and trembles, more as your arm tires; you counter the drift by hand. Moving too fast startles the bird and it flies off.
3. While a bird eats from your hand you **raise the phone** to take a photo: frame it, wait for a good moment (head up, wings open, looking at you), and shoot before it leaves.
4. Photos go to your camera roll. **Post** the good ones on Avian. Likes and followers roll in over the next minute. A species you've never posted is a lifer, worth far more.
5. Followers bring **brand deals**: post a certain kind of photo within a time and get paid. Pay grows with followers.
6. Money buys **better seed** (rarer birds), and **gear**: gloves and a brace for a steadier hand, a lens, a stabilizer, burst and a silent shutter for the phone, feeders, a bird house and a bath for the yard, and the **motion capture camera**, which keeps taking photos while you're away.

While you're away birds keep visiting, but nothing is photographed until you own the motion capture camera. Posts keep collecting likes while you're away; deals keep their timers.

## Controls

Your real left hand plays the seed hand and your real right hand plays the phone hand.

**Desktop**

| Action | Input |
|---|---|
| Hold the seed hand out / rest it | `Space` (toggle) |
| Steady the seed hand | `W A S D` or arrow keys (gentle nudges; each nudge moves the hand slowly) |
| Change seed | `1` to `5` (the hand closes and refills, about 1.5 s) |
| Use Avian (phone lowered) | mouse: wheel scrolls, click taps |
| Raise the phone to shoot | hold the **right mouse button** (like aiming down sights), or `E` to toggle |
| Aim | move the mouse while raised |
| Zoom | wheel while raised |
| Shutter | **left click** while raised (hold for burst once owned) |
| Menu | `Esc` |

**Touch (phone, tablet)**

| Action | Input |
|---|---|
| Hold the seed hand out | touch and hold anywhere on the left half; lift to rest |
| Steady the seed hand | move that thumb against the drift (the hand follows it, scaled down) |
| Use Avian | drag the phone screen to scroll, tap to press |
| Raise the phone | the camera key on the phone's edge (or swipe up on the phone) |
| Aim | drag anywhere on the right half while raised |
| Zoom | the zoom marks on the viewfinder |
| Shutter | the shutter key on the viewfinder |
| Lower the phone | the lower key, or swipe down |

## Rules as numbers (all PROVISIONAL, in `src/birds/numbers.ts`)

The sim steps at a fixed 1/30 s with a seeded RNG in the state, no DOM and no clock, like `src/core`.

### The seed hand

Hand offset `h` (cm, screen plane, x right, y up) and velocity `v = d + u`:

- **Drift `d`** is a random velocity (Ornstein–Uhlenbeck): time constant 1.6 s, spread `σ = 1.1 cm/s × (1 + 2.5·fatigue²) × gear`, where gloves take 20% off and the brace 20% more.
- **Twitch:** every 9 to 22 s the hand twitches: 0.6 s of visible shaking first (the warning), then a kick of 4.5 cm/s added to `d` in a random direction. Counter it straight away and it does little harm.
- **Your input `u`** eases toward the pressed direction × 3 cm/s at 6 /s (keyboard). On touch the hand follows the thumb: `u` = thumb velocity × 0.05 cm per px.
- A weak pull back toward rest, 0.35 /s on `h`. Past 4 cm from rest the arm strains (fatigue 3× faster). Past 9 cm the hand jerks back to rest: a scare.
- **Motion** `m` = |v| smoothed over 0.25 s. This is what birds watch.
- **Fatigue** rises 1/80 per s while the hand is out (3× when strained) and falls 1/12 per s while resting.
- Changing seed: the hand closes for 1.5 s (a bird on it leaves, calmly).

### Birds

- **Arrivals** come at `0.075/s × seed rate × yard rate`, at most 6 birds in the yard. Seed rate by tier: 1, 1.15, 1.3, 1.45, 1.6. Each feeder or bird house adds 25%, the bath 15%. The first bird of a fresh game comes at 4 s and the second at 12 s, so the first minute always has a visitor.
- **Species** are drawn by weight: `attraction[seed] × rarity weight + yard bonus`. Rarity weights: common 1, uncommon 0.45, rare 0.16, epic 0.05, legendary 0.012.
- **Perched** birds look around and hop for 2 to 5 s, then decide: come to the hand with probability `boldness × lure × calm`, where `lure` is the seed's attraction for that species and `calm = exp(-m / tolerance)`; otherwise move perch (60%) or leave (40%). A bird leaves after 3 to 5 decisions anyway. One bird at a time on the hand.
- **Tolerance** (cm/s of hand motion a bird puts up with) = 1.0 + 2.5 × boldness; 30% less while flying in to land.
- **Alarm** rises by `(m − tolerance) × 0.6` per s while `m` is over it, falls 0.3 per s, and adds 0.35 for a click of the shutter within a metre (none with the silent shutter). At 1 the bird flushes. A strained jerk back flushes every bird within 2 m.
- **On the hand** a bird stays `stay × (0.7 + 0.6 × steadiness)` seconds, where steadiness is the share of that time the hand was under tolerance. It pecks (0.35 s), looks up between pecks (head up 0.6 to 1.8 s), turns, sometimes opens its wings to balance (about every 4 s, for 0.4 s), and opens them fully on landing and take-off (0.5 s each). Each landing eats one portion of a paid seed.

### Species (12) and seeds (5)

| # | Species | Size | Rarity | Value | Bold | Stay | Millet | Sunflower | Nyjer | Mealworms | Golden |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | House Sparrow | 16 cm | common | 1 | 0.60 | 6 s | 1.0 | 0.4 | 0.1 | 0.1 | 0.2 |
| 2 | Dark-eyed Junco | 15 | common | 1.2 | 0.45 | 5 | 0.9 | 0.5 | 0.3 | 0.1 | 0.2 |
| 3 | House Finch | 14 | common | 1.3 | 0.50 | 5 | 0.8 | 0.6 | 0.5 | 0 | 0.2 |
| 4 | Black-capped Chickadee | 13 | common | 1.5 | 0.85 | 4 | 0.4 | 1.0 | 0.2 | 0.4 | 0.3 |
| 5 | Tufted Titmouse | 15 | uncommon | 2.5 | 0.65 | 4 | 0.1 | 0.8 | 0.1 | 0.3 | 0.3 |
| 6 | White-breasted Nuthatch | 14 | uncommon | 3 | 0.55 | 3 | 0 | 0.7 | 0 | 0.5 | 0.3 |
| 7 | American Goldfinch | 12 | uncommon | 3.5 | 0.50 | 6 | 0.05 | 0.2 | 1.0 | 0 | 0.3 |
| 8 | Northern Cardinal | 22 | rare | 6 | 0.25 | 5 | 0.05 | 0.6 | 0 | 0.1 | 0.4 |
| 9 | Eastern Bluebird | 18 | rare | 7 | 0.40 | 5 | 0 | 0 | 0 | 1.0 | 0.3 |
| 10 | Yellow Warbler | 12 | rare | 8 | 0.35 | 3 | 0 | 0 | 0 | 0.6 | 0.3 |
| 11 | Painted Bunting | 13 | epic | 20 | 0.30 | 4 | 0 | 0 | 0 | 0 | 0.6 |
| 12 | Great Tit (a vagrant from Europe) | 14 | legendary | 50 | 0.60 | 5 | 0 | 0 | 0 | 0 | 0.25 |

Seeds: **Millet mix** (free, never runs out), **Sunflower hearts**, **Nyjer**, **Mealworms**, **Golden blend** (fruit, nuts and white millet). A paid seed is unlocked once, then bought by the bag (25 portions).

### The phone

- Raising takes 0.35 s, then the picture shakes and settles (amplitude 1 → 0 over 0.5 s; the stabilizer halves both).
- Zoom 1× (50° field of view) to 2×; the clip-on lens reaches 5×. Past 2× without the lens the picture softens.
- Shutter cooldown 0.4 s; burst (owned) shoots 6 a second while held, up to 8.

### Photos

Each photo is scored when taken, from where the birds are in the frame and what they are doing:

- **Framing:** the main bird's share of the frame (best 6% to 35%; nothing below 1%); a bird cut by the edge loses 1.5× the share cut; off-centre loses a little.
- **Sharpness:** 1 − phone turn speed / 40° per s − shake × 0.6 − (bird in flight, without fast shutter) 0.5; past 2× zoom without the lens, × 0.8.
- **Moment:** × 1.15 head up, × 1.1 eye toward you, × 1.5 wings open, × 1.25 on your hand, × 1.3 in flight (fast shutter), × 1.2 two birds in frame.
- **Quality** q = framing × sharpness × moment / 1.6, capped at 1. Stars = 1 to 5 (q × 5, rounded up). No bird in the frame is a photo of leaves.

### Avian

- **A post's value** V = species value × (0.3 + 2.7 q²) × novelty, novelty = 3 for a lifer (first post of a species), otherwise 1 / (1 + 0.35 n) for n posts of that species among your last 10. Posting within 20 s of your last post halves it.
- **Followers from a post** = V × 10 × (1 + F/150)^0.62, and likes = new followers × 6 + 0.04 F × (0.3 + q). Both arrive along `1 − e^(−t/40 s)`.
- **Brand deals** arrive about every 2 minutes (at most 3 open) from 25 followers on. Each asks for one post within 4 to 9 minutes: any 3★ photo, a hand-fed photo, a named species, a photo taken with the brand's seed in hand, or a wings-open photo. Pay = round(difficulty × 3 × F^0.72), difficulty 0.8 to 1.6. Missing a deal costs nothing but the deal.
- **Creator fund:** $1 per 1,000 likes.

### Shop

| Item | Price | Does |
|---|---|---|
| Sunflower hearts | $35 unlock, $12 a bag | rate 1.15; chickadees, titmice, nuthatches, cardinals |
| Nyjer | $220, $35 a bag | rate 1.3; goldfinches |
| Mealworms | $1,100, $140 a bag | rate 1.45; bluebirds, warblers |
| Golden blend | $5,500, $550 a bag | rate 1.6; painted bunting, great tit |
| Fingerless gloves | $60 | drift −20% |
| Phone grip stabilizer | $140 | shake and settle halved |
| Silent shutter | $180 | the shutter doesn't startle |
| Tube feeder | $260 | +25% arrivals, a perch, favours finches |
| Wrist brace | $450 | drift −20%, fatigue 30% slower |
| Burst mode | $600 | hold the shutter: 6 a second |
| Clip-on zoom lens | $900 | zoom to 5×, sharp |
| Pinecone feeder | $1,000 | +25% arrivals, favours chickadees, titmice, nuthatches |
| Bird bath | $1,600 | +15% arrivals, favours bluebirds and warblers |
| Motion capture camera | $2,500 | photographs visits at the feeders while you're away (and while you're here) |
| Platform bird house | $3,500 | +25% arrivals, a big perch, favours rarer birds a little (+20% to rare and up) |
| Fast shutter | $4,000 | birds in flight come out sharp |

### Away

Birds visit at `0.04/s × yard rate` while you're away, for up to 12 hours. With no motion capture camera you come back to "N visits while you were away". With it, each visit to a feeder or the bird house is photographed with quality 0.25 to 0.7 (best 12 kept in your roll, marked MOTION CAM). Posts keep earning; deals keep counting down.

## Look: a colored sketchbook

Riley asked for "hyperrealism sketch" and a "colored sketchbook", completely unlike the pixel art. The target is a naturalist's sketchbook page drawn in graphite and colored pencil:

- **Paper:** warm off-white with visible tooth; the drawing fades into blank paper toward the edges of the screen in loose, unfinished strokes.
- **Subjects** (birds, hands, phone body) closest to hyperreal: full tonal range, fine strokes that follow the form (feather direction, skin contours), layered colour burnished in the darks, crisp graphite contours that thicken on the shadow side, highlights left as untouched paper.
- **The yard** looser and lighter the farther it is: fewer strokes, less colour, construction lines in the distance.
- **Shadows** hatched in cool pencil (indigo, violet), not black.
- **The phone's screen** is the one crisp, lit, digital thing in the picture. Photos shown in Avian are drawings too: the camera "draws" what it sees.
- No native browser controls and no system font as the game's face. Avian uses its own wordmark, icons and an openly licensed typeface vendored with its licence.

## Code and assets

| Part | Where | Notes |
|---|---|---|
| Rules, data | `src/birds/numbers.ts`, `species.ts`, `seeds.ts`, `shop.ts` | every number PROVISIONAL |
| Sim | `src/birds/sim/` | deterministic, fixed 1/30 s step, seeded RNG |
| Save | `src/birds/sim/save.ts` | `localStorage['gods-computer.birds']`, versioned; photo images in IndexedDB |
| Avian | `src/birds/avian/` | draws to a canvas used as the phone screen's texture; `model.ts` is its input |
| Renderer | `src/birds/render/` | the sketchbook look (three.js) |
| Scene | `src/birds/scene/` | loads the models, places them, animates birds and hands from the sim |
| Assets | `blender/birds/*.py` → `public/birds/models/*.glb` | `python3 blender/birds/build.py` |

### Asset conventions (shared by every model)

- Metres, glTF Y up. Real sizes: a bird's beak-to-tail length matches the table above.
- Textures embedded as WebP. Materials are plain glTF PBR (`baseColorTexture`, optional `normalTexture`, `roughness`); the renderer turns them into pencil.
- **Birds** (`public/birds/models/bird-<id>.glb`): the bird faces +Z, up +Y, origin between the feet where they touch the perch. One skeleton for every species with these bone names: `root`, `body`, `neck`, `head`, `jaw`, `tail`, `wing_L1`, `wing_L2`, `wing_L3`, `wing_R1`, `wing_R2`, `wing_R3`, `leg_L`, `foot_L`, `leg_R`, `foot_R` (more bones allowed under these, e.g. tail feathers or toes). Animation clips: `spread` (one pose: wings and tail fully open, as on landing), `flap` (one flight wingbeat, looping), `grip` (toes closed around a 1.5 cm perch). The resting mesh is the folded, perched bird. A node `eye_L` / `eye_R` at each eye.
- **Hands:** `hand-left.glb`, the left hand palm up with forearm and sleeve, empties `Seeds` (where the pile sits) and `Perch_0`… `Perch_3` (where a bird can stand: +Y up, +Z the way it faces), and clip `close` (the hand closing). `phone.glb`: the right hand holding a phone, with a mesh named `Screen` (UV 0..1, portrait) and an empty `Lens` at the rear camera.
- **Seeds:** `seeds.glb` with one pile per seed: `Seeds_millet`, `Seeds_sunflower`, `Seeds_nyjer`, `Seeds_mealworm`, `Seeds_golden`.
- **Yard:** `yard.glb` (ground, fence, hedges, a small tree with branches, distant trees) with empties `Perch_*` and `Slot_tube`, `Slot_pinecone`, `Slot_house`, `Slot_bath`, `Slot_cam`. Each bought item is its own file (`feeder-tube.glb`, `feeder-pinecone.glb`, `birdhouse.glb`, `birdbath.glb`, `trailcam.glb`) with its own `Perch_*` empties, origin where it stands.
- The camera (your eyes) is at (0, 1.6, 0) looking toward −Z. The seed hand's palm rests about (−0.13, 1.28, −0.42); the phone in reading pose about (0.17, 1.30, −0.33). The tree's branches are 2 to 3 m away, the fence about 4 m.
- Budgets: a bird ≤ 300 KB, hands ≤ 600 KB, phone ≤ 200 KB, seeds ≤ 150 KB, yard ≤ 1.5 MB, each bought item ≤ 300 KB.
