# Birds (working title): hand-feeding, photos and Avian

The game for God's next universe size (Riley, 2026-12-07). Built on its own first: "build this game independent of gods computer or currency outside of the game for now". Page: `birds.html`, code in `src/birds/`, assets built by `blender/birds/` into `public/birds/`. The name is Riley's call; "Birds" is PROVISIONAL.

## Riley's design doc wins (2026-12-07)

Riley wrote a full design doc: `docs/universes/birds-riley-design.md` (verbatim). Where it differs from anything below, the doc wins. Its **Decided** items are Riley's calls; its **Proposed** items are defaults we use until Riley says otherwise; its open questions stay open, and any default picked for one is listed under "Picks for Riley's open questions" with PROVISIONAL. It sets the build order: (1) the landing and the shot, (2) the approach and prep, (3) individual birds, (4) Avian with overnight followers and the first deals, (5) wellbeing, (6) buildings, TAM and betting last. The beta covered 1 to 5; step 6 (buildings, TAM and betting) followed Riley's "Have it cover all the steps of the design doc" (2026-12-07) and is built, every number PROVISIONAL; see "Step 6" below.

Phase 2 works to one contract, `src/birds/contract.ts` (days, marks and individuals, clues, wellbeing, deals as handicaps, the paper pages' model), and `src/birds/yard-perches.ts` (perches by approach stage, generated from the yard model). Who owns what in phase 2: rules and controls `src/birds/sim/`, `input.ts`, `loop.ts`, `numbers.ts`, `seeds.ts`, `shop.ts`, `scripts/birds-balance.ts`; the 3D scene `src/birds/game.ts`, `src/birds/scene/`, `tests/e2e/birds*.spec.ts`; the paper pages `src/birds/ui/`; Avian `src/birds/avian/`; the look `src/birds/render/`; models `blender/birds/` and `public/birds/`.

### Picks for Riley's open questions (PROVISIONAL)

Filled in as phase 2 lands; each is a default Riley can overrule.

- **Is the depression state a meter?** Felt through play: the sim keeps it as a number (Wellbeing below) and low mood tires the arm sooner; the morning journal says how the birds are. How the pages show it is theirs.
- **Worst outcome of neglect?** A wary bird you can win back. Trust fades after a day unseen; a named bird never drops below 0.15 and never leaves for good, and trust rebuilds 1.8× faster up to its old best.
- **Does one visit maintain every bird?** No, each bird needs its own: fading counts days that bird wasn't seen, and a known bird plans its visits by its trust.
- **Can spooking or sponsored overuse lower trust?** Yes: a spook −0.05 (named −0.035), a jerk that flushes it −0.08, a sponsored post featuring it −0.05.
- **Can a rare bird become a named regular?** Yes, slowly: rare trust grows less than half as fast as a common bird's, and there are only one or two of each.
- **Where does bird knowledge live?** An auto-filled card that fills in only by being there (its seed, its hour, its quirk, learned from feedings).
- **Can you walk away from Avian and keep playing?** Yes: millet is free forever, and mood and trust come only from the birds.
- **Away:** under 4 h moves the daylight on; 4 h or more lets one night pass (never more), and nobody's trust fades while you're away.
- **Seen while on the phone:** a bird that comes while you read Avian isn't seen, so a yard spent on the phone lets the birds you know fade.
- **Can you lose badly enough at betting to be forced into a humiliating deal?** Offered, never forced: when Perchance leaves you nearly broke, Perchance itself writes that night with an advance in exchange for keeping its cap in every photo (set down on the grass by your hand) and its caption on every post. You can decline it.
- **Do known birds move into the habitats you build?** Some do: when a habitat opens, each bird you know whose kind lives there may move in (about a third), and you find it there from then on. The morning page says who lives where.
- **Thirty hours in, hand or facilities?** Both, in turns: habitats are new places to hold out a hand, buildings go faster and earn more on office days, and a run of office days lets the birds fade and the mood fall.
- **The ending and the name** stay open: not built. The name stays "Birds".
- **How the depression shows:** the world's colour. The game starts nearly grey (mood 0.18) and colour comes back as you get to know birds; no meter on screen. The scene's colour is `0.18 + mood × 0.95`.
- **Hints on a touch screen** speak touch (thumbs, the camera key, the shutter key) and move below the phone while it's raised on a narrow screen, so they never cover the camera.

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

Your real left hand plays the seed hand and your real right hand plays the phone hand (Riley's doc: the hands are the skill). The mapping lives in `src/birds/input.ts`.

**Desktop**

| Action | Input |
|---|---|
| Hold the seed hand out / rest it | `Space` (toggle) |
| Steady the seed hand | move the mouse gently against the drift (the pointer is locked while the hand is out; 0.018 cm of hand per px, up is up unless inverted) |
| Raise the phone, slowly | hold `W` or the right mouse button (pulses raise it gently) |
| Lower the phone | hold `S` |
| Frame (away from the palm) | `A` `D` and the arrow keys |
| Zoom | mouse wheel while the phone is up |
| Shutter | left click (hold for burst once owned) |
| Hold your breath | hold `Shift` |
| Read Avian | `Tab` brings the phone close (the mouse then works the app and the hand goes uncorrected); `Tab` again, or a click off the phone, puts it back. With the hand resting and the phone down, a click on the phone's screen brings it close too |
| Change seed | `1` to `5` (the hand closes and refills, 1.5 s) |
| Menu | `Esc` (lets go of every key) |

**Touch (phone, tablet)**

| Action | Input |
|---|---|
| Hold the seed hand out | touch and hold anywhere on the left half; lift to rest |
| Steady the seed hand | move that thumb against the drift (0.05 cm of hand per px) |
| Raise the phone | hold the raise key |
| Frame | drag on the right half while the phone is up (finer when zoomed) |
| Shutter, zoom, lower | the viewfinder's keys |
| Read Avian | touch the phone's screen: it comes close while you touch it and a moment after |

## Rules as numbers (all PROVISIONAL, in `src/birds/numbers.ts`)

The sim steps at a fixed 1/30 s with a seeded RNG in the state, no DOM and no clock, like `src/core`. Saves are version 2; a version 1 save is refused and the game starts over.

### Days

- A day is a morning page, about ten minutes of yard (600 s: early to 200 s, late from 400 s; arrivals × 1.25, 0.85, 1.05), dusk (the evening comes once no bird is on or coming to the hand, at most 45 s after), the evening page and the night.
- Bed resolves the night at once: posts get their night, sponsors write, trust fades for birds you didn't see, the mood moves.
- Away under 4 h only moves the daylight on; 4 h or more lets one night pass (never more). Nobody's trust fades for your being away.

### The seed hand

Eased on 2026-12-08 after Riley found it very hard to hold steady: a quarter less drift, twitches rarer and shown 0.9 s ahead (was 0.6 s) with a smaller kick, and softer gusts. Birds' tolerance is unchanged, so an unanswered twitch still sends a shy bird off. In the balance runs the average player's hand now spends 2.6% of a bird's time on it over the bird's limit (was 4.8%), and a shaky player's first feeding comes after about 2 minutes (was 8.5).

Hand offset `h` (cm, screen plane) and velocity `v = drift + your steering`:

- **Drift** is a smooth random push: a random force (time constant 1.4 s) eased into velocity (0.45 s), spread `1.25 cm/s × (1 + 1.6 · fatigue²)`; gloves take 20% off and the brace 20% more. A tired arm sinks, up to 1.3 cm/s at full fatigue.
- **Twitch:** every 22 to 50 s, 0.9 s of visible shaking, then a kick of 2.4 cm/s to the drift's force and a 6 cm/s surge of the hand. Answer it at once and a bird stays; ignore it and a shy bird flies.
- **Your steering** reaches the hand through the arm's lag (0.07 s). The arm pulls back toward rest at 0.22 /s. Past 4 cm it strains (fatigue 3× faster); past 9 cm it jerks back to rest and flushes every bird within 2.2 m.
- **What birds watch:** speed smoothed over 0.25 s and jerkiness (acceleration smoothed over 0.25 s).
- **Fatigue** rises 1/95 per s while out, × (1.2 − 0.4 × mood); falls 1/10 per s at rest. The brace slows it 30%.
- **Tremor** 0.09 cm at about 9 Hz, × (1 + 2.5 · fatigue²). **Holding your breath** eases in over 0.25 s and damps tremor to 25% for at most 4 s; then a rebound of up to 3.5 s (× the share held) multiplies it by 1.6.
- **Wind:** a gust every 22 to 65 s, 1.1 to 2.8 cm/s for 1.5 to 3.5 s. A landing bird pushes the hand down (2.4 cm/s × its length / 14 cm).

### Birds

- **Arrivals:** 0.055/s × seed rate × yard rate × hour rate, at most 5 in the yard. On day 1 the first two come at 5 s and 16 s, the first a house sparrow. A clue (a call, a rustle, a shadow, a flutter) comes 2.2 to 4.5 s before each.
- **Species** by `attraction × rarity weight` (common 1, uncommon 0.45, rare 0.2, epic 0.05, legendary 0.008). Seeds shift the odds and never gate: every species keeps 0.08 attraction to any seed, and 0.3 of its pull toward a hand holding a seed it doesn't care for (a rare bird can land without the best seed). The table of twelve species is in `src/birds/species.ts`.
- **Stages:** far perches (tree, fence, hedge, items) → near (the near branch, the ground) → flying at the hand → on the hand. A perched bird decides every 2 to 4.5 s: come a stage closer with chance `1.6 × boldness × lure × calm × phone` (a raised phone puts it off), hop, stay, or leave. It leaves after 4 to 7 decisions; rarer birds linger longer (+1 uncommon, +6 rare, +7 epic, +8 legendary decisions) so you get time to read them, and a bird waiting for your hand to be free uses its decisions at half the rate.
- **Tolerance:** speed `0.8 + 2.6 × boldness` cm/s and jerkiness `6 + 22 × boldness` cm/s², × the stage (tree 4.5, fence and hedge 5, items 4, near 2, ground 2.6, flying in 0.85, on the hand 1). Trust adds up to 0.35 to boldness. Stress = the larger share of either; alarm rises 2.2/s per unit over 1, falls 0.45/s; at 1 it flies.
- **The phone:** a raise faster than `0.55 + boldness` raises/s alarms at 4/s per unit over; the shutter's click adds 0.3 alarm to a bird on the hand and 0.1 near (none with the silent shutter).
- **On the hand** a bird stays `stay × (0.7 + 0.6 × steadiness) × (1 + 0.5 × trust)`. A feeding counts once it has eaten and stayed 2 s; a paid seed's feeding eats one portion.
- **Seen** counts only while you watch the yard: a bird that comes while you read your phone isn't seen.

### Birds you know

- Each species has a few individuals (common 5, uncommon 3, rare 2, epic 2, legendary 1), each with its own temperament, favourite seed, hour and quirk. Common birds are also a quarter passers-by.
- **Familiar** at its 2nd feeding; **naming** is offered after 4 feedings over at least 3 days.
- **Trust** per feeding: 0.22 common, 0.16 uncommon, 0.1 rare, 0.07 epic, 0.05 legendary, × (1 − 0.6 × trust), × 1.8 while rebuilding to its old best. A calm visit +0.012. Spooking it −0.05 (named −0.035), a jerk that flushes it −0.08, a sponsored post featuring it −0.05.
- **Fading:** none for a day unseen, then 0.025 × days past that, at most 0.08 a day. A named bird never drops below 0.15. Migrants are away 4 days in 12, which pauses fading.
- **What you learn** fills in by being there: its seed after 2 feedings on it, its hour after 2 feedings in it, its quirk by 4.

### Wellbeing

Mood moves 0.35 of the way to its target each night: `0.14 + 0.78 × (1 − e^(−R/6))`, where R sums each known bird's weight (familiar 0.12, named 0.45, plus 0.12 for each thing you've learned it likes) × (0.4 + 0.6 × trust) × 0.8 per day unseen. A day you fed a bird adds 0.04; a day without −0.06, and −0.04 more if it went to the phone and sponsors. A feeding lifts it a little at once (0.004, up to 0.05 over target). Low mood tires the arm sooner.

### The phone

- Raising: `0.55 × (1 + 2.2 × seconds held)` raises/s, up to 4; lowering 2.5/s; bringing it close to read 3.5/s.
- After the raise the picture shakes (0.8, × raise speed) and settles over 0.6 s; the stabilizer halves both. The shutter's jolt adds 0.35 shake; the exposure is 0.1 s and blur comes from your real mouse during it.
- Zoom 1× (50°) to 2×, 5× with the lens (past 2× without it, × 0.8). Cooldown 0.4 s; burst 6 a second, up to 8. The motion camera photographs a bird at a feeder about every 25 s.

### Photos

- **Framing:** the main bird's share of the frame (best 6% to 35%; nothing below 1%); cut by the edge loses 1.5× the share cut; off-centre up to 0.25.
- **Sharpness:** motion during the exposure (7 cm/s blurs to nothing), turn speed (40°/s), shake × 0.6, tremor × 1.4, in flight without the fast shutter −0.5.
- **Moment:** × 1.15 head up, × 1.1 eye toward you, × 1.5 wings open, × 1.25 on your hand, × 1.3 in flight, × 1.2 two birds. q = framing × sharpness × moment / 1.6, capped at 1; stars = ⌈5q⌉.

### Avian

- **A post's value** V = species value × (0.3 + 2.7 q²) × novelty: 3 for a lifer; otherwise 1 / (1 + n) for n posts of that species among your last 10. A named bird is worth 1.35× and its repeats fade at half the rate. Past 4 posts a day, each further post that day is worth 1 / (1 + 0.6 × posts over).
- **Followers** = V × 6 × (1 + F/120)^0.72 and likes = followers × 5 + 0.05 F × (0.3 + q). Through the day 10% of the followers and 35% of the likes trickle in (along 1 − e^(−t/70 s)); the rest come overnight. Creator fund $4 per 1,000 likes.
- **Sponsored fatigue:** each sponsored post adds 0.25, fading 0.15 a night; it takes up to half a post's value, and past 0.5 a night's sponsored posts cost a few followers.

### Brand deals

- From 120 followers, sponsors write overnight (the first one always, then 75% a night), at most 2 offers waiting and 2 deals running. An offer you don't answer lapses the next night and that sponsor comes back later.
- A deal asks for posts of a kind (any 3★, hand-fed, a species, its seed in hand, wings open, a named bird) within 1 to 3 days, with handicaps: a watch that sags the arm, an energy drink that adds tremor, the sponsor's seed (lure 0.75, arrivals 0.85), one species only (others worth 0.6), a mandated filter (−10%).
- Pay = round(difficulty × 5 × F^0.55 × round), rounds paying 1, 1.35, 1.7, 2.1; a named bird in the shot × 1.6. A missed deal costs the deal.

### Shop

| Item | Price | Does |
|---|---|---|
| Sunflower hearts | $35 unlock, $12 a bag (25 portions) | rate 1.15; chickadees, titmice, nuthatches, cardinals |
| Fingerless gloves | $60 | drift −20% |
| Phone grip stabilizer | $140 | shake and settle halved |
| Silent shutter | $180 | the click doesn't startle |
| Tube feeder | $260 | +25% arrivals, a perch, finches |
| Nyjer | $300, $35 a bag | rate 1.3; goldfinches |
| Wrist brace | $450 | drift −20% more, fatigue 30% slower |
| Burst mode | $600 | six frames a second |
| Clip-on zoom lens | $900 | zoom to 5×, sharp |
| Pinecone feeder | $1,000 | +25%, chickadees, titmice, nuthatches |
| Mealworms | $1,100, $140 a bag | rate 1.45; bluebirds, warblers |
| Bird bath | $1,600 | +15%, bluebirds and warblers |
| Motion capture camera | $3,000 | photographs birds at your feeders (needs one) |
| Platform bird house | $5,000 | +25%, a big perch, +20% to rare and up |
| Fast shutter | $6,000 | birds in flight come out sharp |
| Golden blend | $8,000, $700 a bag | rate 1.6; painted buntings and the vagrant |

### Away

Birds visit at 0.04/s × yard rate while you're away. With no motion capture camera you come back to "N visits while you were away"; with it, visits to the feeders are photographed (best 12 kept, marked MOTION CAM). The known birds who came go in the next morning's notes.

### Pacing (balance runs, PROVISIONAL)

`node --experimental-strip-types --no-warnings scripts/birds-balance.ts` plays four simulated players through real days (steady, average, poor, and a drifter who is average until day 12 and then spends the yard on the phone) over 4 seeds, and checks `balance/birds-targets.json`. Medians from 30-day runs (2026-12-07):

| | steady | average | poor | drifter |
|---|---|---|---|---|
| First bird on the hand | 19 s of yard | 19 s | 51 s | 19 s |
| First feeding | 23 s | 23 s | 8.5 min | 23 s |
| First familiar bird | day 1 | day 1 | day 4 | day 1 |
| First named bird | day 3 | day 3 | day 5.5 | day 3 |
| First sponsor | day 2 | day 3 | day 8.5 | day 3 |
| First rare bird fed | day 3.5 | day 17 to 20 | not by day 30 | not by day 30 |
| 1,000 / 10,000 followers | day 7.5 / 18 | day 12.5 / 25.5 | day 19.5 / — | day 12.5 / — |
| Golden blend bought | day 18 | day 23.5 | — | — |
| Shop bought out | day 19.5 | day 25 | — | — |
| Mood on day 28 | 0.96 | 0.96 | 0.81 | 0.08 |

A day of yard is ten minutes, so an average player buys everything after about four hours of yard. The poor player's hand is over a bird's limit 21% of the time and its first feeding takes eight minutes: the first day is hard for a shaky hand. Rare birds are the hard part for an average hand (about 1 in 20 rare visits ends in a feeding); the steady hand feeds its first within days.

## Step 6: buildings, the market you can reach, Perchance (PROVISIONAL)

Riley's doc: money buys habitats, exhibits and educational buildings; they raise avian awareness and the TAM, the cap on followers; some earn passively; a betting app on the phone takes bets on birds while you wait, and field knowledge gives an edge; leg bands from a banding station identify birds late in the game; managing buildings instead of the birds brings the depression back. Three layers, one job each: the hand (skill), the phone (Avian, deals and bets: scoreboard and temptation), the world (buildings: ceilings and income). Every number here is PROVISIONAL; the sim's tables (`src/birds/buildings.ts`, `numbers.ts`) are the source, and this section follows them.

### The market you can reach (TAM)

- Avian estimates the **bird people** your posts can reach: 15,000 to start (the base TAM). Each open building adds its awareness.
- Overnight follower gain is multiplied by the headroom, `max(0, 1 − F / TAM)`. Without buildings you plateau below 15,000; teaching people about birds raises the ceiling. You never lose followers to the cap.
- Avian's profile shows it as **Reach: F of TAM bird people**, and once you pass 80% Avian says, once, that growth is slowing because most bird people around here already follow you.

### Buildings

The sanctuary is the empty lot beside your house. It lives on its own spread in the sketchbook (the journal's second section), drawn from `sanctuary.glb` with the game's own sketch renderer: what's built is drawn, what's planned is a faint pencil outline, what's going up wears scaffolding. One crew: one building at a time. The price is paid when work starts; a night takes a day off the build; an office day takes one more.

| Building | Kind | Price | Days | Bird people + | $ a night | Needs | Also |
|---|---|---|---|---|---|---|---|
| Public feeder cam | education | 4,000 | 1 | 6,000 | 60, plus 4 per 1,000 followers | a yard feeder | your yard becomes a Perchance cam (you can't bet on it) |
| Wildflower meadow | habitat | 12,000 | 2 | 15,000 | 0 | | a new place to stand |
| Hall of Birds | exhibit | 25,000 | 3 | 25,000 | 300 | | your best photos on its walls |
| Pond and reeds | habitat | 40,000 | 3 | 25,000 | 0 | | a new place to stand |
| Gift shop | exhibit | 30,000 | 2 | 8,000 | 450 | the Hall | plush of your named birds |
| Woods trail | habitat | 110,000 | 4 | 35,000 | 0 | | a new place to stand |
| Nature center | education | 250,000 | 5 | 100,000 | 700 | a habitat | school groups |
| Banding station | education | 500,000 | 5 | 60,000 | 250 | the nature center | leg bands |

All built: 971,000 dollars; the TAM tops out at 289,000. (The late prices are steep because deals pay by followers, and followers grow with the TAM: an average builder has the money for the cam around day 22 and everything open around day 115.) A building that finishes on an office day opens that night, with the night's work.

### Where today: places and office days

- The morning page asks **where today**: the yard, any open habitat, or (once anything is built or building) **the office**.
- A **habitat** is its own first-person place (`place-<id>.glb`, perches in `place-perches.ts`) with its own birds. Feeders, the bath, the house and the motion camera stay in the yard; seeds and deals come with you (a deal's can and bag stand at the place's own spots).
- An **office day** skips the yard: the evening page comes at once and says what the day did. It takes a day off the build in progress and earns 60% of a night's building income plus 150 dollars (grant writing). It counts as a day without feeding (mood target −0.06) and a further −0.03, and every bird goes a day unseen (nobody plans a visit). A run of office days brings the low mood back, with a cause you can see. Perchance's cams wait at dawn through an office day; its bets settle that night.

### Birds of the habitats

Each species has the places it lives, with a weight. The yard keeps its twelve. New: Song Sparrow (common: meadow, pond), Indigo Bunting (rare, seasonal: meadow), Red-winged Blackbird (common, bold: pond), Common Yellowthroat (rare, seasonal: pond), Downy Woodpecker (uncommon: woods), Canada Jay (epic: woods; the bold one that takes the lot). Habitats share some yard birds: the meadow goldfinches, house finches and painted buntings; the pond song sparrows and yellow warblers; the woods chickadees, nuthatches, titmice and cardinals.

When a habitat opens, each bird you know whose kind lives there moves in with chance 0.35, and from then on plans its visits there, not the yard. New birds of a kind are born where you meet them. Habitats get 1.3 times the yard's base arrival rate (the yard's items help only in the yard; a game's scripted first visitor is the yard's). The morning page's choice says who lives where; the journal gives each bird's home.

### Banding station

When it opens, every bird you know gets a leg band (a colour band and a number, `Band 2851-03417, green over white`), and from then on so does any bird that feeds from your hand twice. A banded bird is known anywhere: its tag shows its band before you've named it, and the journal says where it was last seen.

### Perchance, the betting app

- Installs itself on the phone's home screen the morning after you first have 500 dollars, or on day 6, whichever is first. The phone gets a home screen (swipe up or tap the bar at the bottom to go home).
- Four public feeder cams, each with a feeder, a seed it's stocked with today (it changes about one day in four), a setting and the birds it really gets: **Millbrook Library** (nyjer tube by the reading-room window), **Harbor Park** (millet platform by the water), **Elm Street Diner** (sunflower hopper behind the kitchen), **Ridge Trail** (mealworm dish at the trailhead). Your own yard joins once you build the cam: you can't bet on it; it earns you a share.
- Each cam has two markets a day: **First visitor** (the first bird on the feeder after it opens; the five likeliest birds as the crowd sees them, plus Any other) and **Will a <bird> show by dusk?** (yes or no, for an uncommon or rarer bird).
- **The edge:** the odds come from the crowd, which prices birds by how common they are around that kind of place and reads only part of what the feeder is stocked with (it weighs a bird by 0.4 + 0.6 × the seed's draw, where the truth is the draw itself); it never reads the season or the weather. What really comes depends on the seed it's stocked with today, the setting and the season (a migrant that's away never shows; the weather sets how many birds come). Knowing which bird eats what, and who's away, beats the odds; betting on names doesn't. Odds = 1 / (crowd probability × 1.12), between 1.05 and 50. Will-it-show prices the crowd's chance over 14 visits. Each cam's day is drawn at dawn from Perchance's own random stream (so it never changes the yard) and shown as the yard's clock reaches it: the first bird between 60 and 260, then one every 35 s on average (× the weather), each staying 14 s.
- **Times** (yard seconds): markets open at dawn; First visitor closes at 60, and the first bird comes between 60 and 260; Will-it-show closes at 300 and settles as soon as the bird shows (yes) or at dusk (no).
- **Stakes:** 10, 25, 100, 500 dollars, or all you have. No debt. Winnings land at once.
- It costs attention: reading it is reading the phone, exactly like Avian.
- **The humiliating deal:** when you're down to under 20 dollars after losing at least 200 on Perchance in the last three days, Perchance writes that night with an advance (a deal paid up front: 150 + 4 × followers^0.55 dollars) for keeping its cap in every shot and putting its line on every post for three days. The cap (a black six-panel cap with a lime button and stitching, `sponsor-props.glb`'s `Cap`) stands where a can would, at the place's `Slot_product`, its label lettered PERCHANCE. It asks no posts, so it ends done. Decline it if you like. At most once a week.

### Balance targets (step 6)

- Never build: followers at day 40 between 11,000 and 15,000.
- First building affordable around day 18 to 26 for an average player.
- An average builder has everything open by day 100 to 140 (about 25 to 30 hours).
- An informed bettor makes +10% to +40% over 20 days; a bettor who picks at random loses 5% to 20%. (Return on what was staked, pooled over seeds; the bettors bet every market every morning, the informed one on the best edge from the true odds when it's above even.)
- A player who spends every day at the office once building starts drops below mood 0.3 within 10 days.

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
| Buildings, cams | `src/birds/buildings.ts`, `cams.ts`; `src/birds/sim/sanctuary.ts`, `reach.ts`, `perchance.ts` | step 6 tables and rules |
| Phone | `src/birds/phone/` | the home screen around Avian and Perchance (one canvas, one texture) |
| Perchance | `src/birds/perchance/` | the betting app; `perchance/fonts/` has its typeface and licence |
| Habitats | `src/birds/scene/place.ts`, `src/birds/place-perches.ts` | each place's model, its perches and the spots for a deal's props |
| Sanctuary drawings | `src/birds/scene/sanctuary.ts`, `src/birds/ui/sanctuary.ts` | `sanctuary.glb` drawn with the game's own pencil for the book's spread |
| Assets | `blender/birds/*.py` → `public/birds/models/*.glb` | `python3 blender/birds/build.py`; habitats `build_places.py`, the lot `build_sanctuary.py` |

### Testing and screenshots

- `npm run check` runs the bird unit, property and component tests (`tests/universes/birds*.test.ts`) and the balance targets (`balance/birds-targets.json`).
- `tests/e2e/birds.spec.ts` (CI; locally it uses `/tmp/chromium` when that file exists), one file so the game takes one CI worker and the rest of the suite runs beside it:
  - Per screen size, one page load shows every sample in place (`__birds.showSample`): the yard's moments, step 6's habitats (`meadow`, `pond`, `woods`, each once its own model is up), `perchance`, `cap` (Perchance's deal running, its cap in the viewfinder), the paper pages and the `sanctuary` spread. Each draws a real picture, the handwriting face has loaded, and no console errors. The phone size shows `onhand`, `raised`, `reading`, `pond`, `perchance`, `evening`, `journal` and `sanctuary`.
  - With WebGL taken away (`getContext` returns null), the loading page says the browser can't draw the yard and how to fix it, and stays (`__birds.failed === 'webgl'`); any other failure to start says reloading should help (`'error'`). Before this, such a browser waited on the loading page for ever.
  - A play flow by mouse and keys (desktop) and by touch keys (phone) takes a photo into Avian's roll.
  - A desktop play-through of step 6 breaks ground on the feeder cam from the book (its buttons), sleeps, finds the cam open and Perchance installed the next morning, goes out to the meadow from the morning page and places a 25 dollar bet by tapping the phone's own targets (a cam, the favourite in one of its markets still open, the stake, Place bet).
  - Every page here draws its 3D only when the test reads or holds a frame (`&draw=lazy`); the flows run the game's own clock (`loop.advance`) between those frames and draw at half the pixels (`&dpr=0.5`). In CI the samples draw at half the pixels too: CI's machine renders in software on two cores, and a habitat's first frame costs it most of a minute at full size. A local run draws the samples full size: those are the pictures to judge, and the review contact sheets come from them.
- The pencil tones water: a material named `water*` (or `userData.sketchWater`) keeps more of its colour at a distance and isn't lifted to paper where the sun hits it, so a pond reads as water and not as snow.
- Dev URLs: `birds.html?sample=<id>&still=1` (samples in `src/birds/scene/samples.ts`), `&light=` and `&mood=` (0…1) to see a sample at another hour or mood, `?seed=<n>&save=0` for a fresh game, `&dpr=0.5` for a rough, quick draw, `&draw=lazy` to draw the 3D only when a test asks for a frame.

### Private preview

A private claude.ai page plays the built game. That page can't serve `.glb` files, so the models are uploaded to it as assets and `assets/model-urls.js` (written next to the page, not in the repo) sets `window.__BIRDS_MODEL_URLS`, which `modelUrl()` in `src/birds/scene/assets.ts` reads before falling back to `birds/models/`.

### Asset conventions (shared by every model)

- Metres, glTF Y up. Real sizes: a bird's beak-to-tail length matches the table above.
- Textures embedded as WebP. Materials are plain glTF PBR (`baseColorTexture`, optional `normalTexture`, `roughness`); the renderer turns them into pencil.
- **Birds** (`public/birds/models/bird-<id>.glb`): the bird faces +Z, up +Y, origin between the feet where they touch the perch. One skeleton for every species with these bone names: `root`, `body`, `neck`, `head`, `jaw`, `tail`, `wing_L1`, `wing_L2`, `wing_L3`, `wing_R1`, `wing_R2`, `wing_R3`, `leg_L`, `foot_L`, `leg_R`, `foot_R` (more bones allowed under these, e.g. tail feathers or toes). Animation clips: `spread` (one pose: wings and tail fully open, as on landing), `flap` (one flight wingbeat, looping), `grip` (toes closed around a 1.5 cm perch). The resting mesh is the folded, perched bird. A node `eye_L` / `eye_R` at each eye.
- **Hands:** `hand-left.glb`, the left hand palm up with forearm and sleeve, empties `Seeds` (where the pile sits), `Perch_0`… `Perch_3` (where a bird can stand: +Y up, +Z the way it faces) and `Wrist` (where a sponsor's watch goes), and clip `close` (the hand closing to a loose fist). `phone.glb`: the right hand holding a phone, with a mesh named `Screen` (UV 0..1, portrait) and an empty `Lens` at the rear camera.
  - The seed hand's skin is MakeHuman's base mesh (hm08) cut to the left hand and forearm, with its default skeleton's weights: **CC0 1.0**, cleared for commercial use (source, licence text and the targets used in `blender/birds/third_party/makehuman/README.md`; the cut-out is `third_party/makehuman/hand_left.obj`). Built by `hand_left.py` (`python3 blender/birds/build_hands.py --only=hand`) from `hand_mh.py` (shaping, offering pose, fist), `hand_mh_skin.py` (creases, nails, skin colour) and `hand_common.py` (helpers shared with `phone_hand.py`).
  - The phone hand (`HandRight` in `phone.glb`) is the same mesh's right hand and forearm, the seed hand's twin: same CC0 source and licence, same targets, size (18.7 cm), creases, nails and skin colour (the cut-out is `third_party/makehuman/hand_right.obj`, made by `extract.py --side=R`). Built by `phone_hand.py` (`python3 blender/birds/build_hands.py --only=phone`): each finger's three joints are searched on a grid against the phone's shape (the finger's measured thickness, contact with the phone's back, the pad on the left edge, nothing over the screen, a natural curl), the skin is pushed out of the phone wherever it would still pass through, then reduced to 5,000 triangles and baked like the seed hand (768 px albedo and normal map, with the phone's shadow in the occlusion). The grip: the phone's back rests on the fingers and the heel of the hand; the four fingers wrap the left edge with only their tips at the screen's edge, the little finger lowest, near the bottom-left corner; the thumb lies along the right edge, low and off the screen; the wrist bends back 10° and 22° toward the little finger. The grip was worked out from hand anatomy and measurements, not yet checked against photos (PROVISIONAL). `phone.glb` is 198 KiB of its 200 KiB budget; with `hand-left.glb` (373 KiB) the two hands are 571 KiB of 600.
  - Measured against references (photos used for analysis only, never shipped): hand 18.7 cm wrist crease to middle fingertip, palm about 8.3 cm across the knuckles; the middle finger longest, the little finger's tip at the ring finger's last crease; fingers loosely together and gently curled, the palm slightly cupped; the thumb low on the side, turned about 90° with its pad toward the fingers; heart, head and life creases and the finger creases baked into the albedo and normal map; the palm lighter and pinker than the back. The fist (`close`'s last frame) bends the fingers about 85-90° at the knuckles, 100-105° and 65-70° at the finger joints, with the thumb laid over the index finger.
- **Seeds:** `seeds.glb` with one pile per seed: `Seeds_millet`, `Seeds_sunflower`, `Seeds_nyjer`, `Seeds_mealworm`, `Seeds_golden`.
- **Yard:** `yard.glb` (ground, fence, hedges, a small tree with branches, distant trees) with empties `Perch_*` and `Slot_tube`, `Slot_pinecone`, `Slot_house`, `Slot_bath`, `Slot_cam`. Each bought item is its own file (`feeder-tube.glb`, `feeder-pinecone.glb`, `birdhouse.glb`, `birdbath.glb`, `trailcam.glb`) with its own `Perch_*` empties, origin where it stands.
- The camera (your eyes) is at (0, 1.6, 0) looking toward −Z. The seed hand's palm rests about (−0.13, 1.28, −0.42); the phone in reading pose about (0.17, 1.30, −0.33). The tree's branches are 2 to 3 m away, the fence about 4 m.
- **Habitats:** `place-meadow.glb`, `place-pond.glb`, `place-woods.glb`, each a whole place around the same eye, with `Perch_<stage>_<n>` empties (as the yard's) and `Slot_product`, `Slot_bag` for a deal's props; `build_places.py` writes them and regenerates `src/birds/place-perches.ts`.
- **Sanctuary:** `sanctuary.glb`, the lot beside the house with, per building, `Bldg_<id>` (built), `Scaffold_<id>` (going up) and `Plan_<id>` (the pencil outline), and cameras `Cam_map` and `Cam_<id>` for the book's drawings.
- Budgets: a bird ≤ 300 KB, hands ≤ 600 KB, phone ≤ 200 KB, seeds ≤ 150 KB, yard ≤ 1.5 MB, each bought item ≤ 300 KB.
