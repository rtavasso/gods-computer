# Bird Feeding Game: Riley's design doc (verbatim)

Sent by Riley in the project chat on 2026-12-07 07:24 UTC, with: "Wrote a design doc for the game. Also, make sure you do e2e testing and verification on the game with screenshots to ensure quality." Kept here word for word; changes go through `docs/decisions.md`, and `docs/universes/birds.md` says how each part is built.

```
Bird Feeding Game: Design Doc

2026-12-06 · Riley Tavassoli

Working title only; the game has no name yet. Items marked Decided are Riley's calls. Items marked Proposed came out of design discussion and have not been confirmed.

Summary

A desktop game about hand-feeding wild birds, photographing them, and posting the photos on Avian, a social media app for birds. Followers bring brand deals, brand deals bring money, and money buys seed, gear and eventually buildings. Underneath the influencer economy is the real game: the player character starts out depressed, and gets better by building relationships with individual birds.

The moment the game is built to produce, in a player's words:

I saw a super rare bird and didn't even have the best seed and somehow got it to land for me and got a picture. It was kind of blurry because I was freaking out, so I didn't get as many followers as I could, but I still got like 3000 overnight and my first brand request.

That story sets four requirements: rare birds can appear without the best seed, photo quality depends on the player's real nerves, rewards arrive after a delay, and a flawed success still feels like a win.

Design pillars
The hand is a skill. Getting a bird to land and stay is something the player physically does, not a timer.
Birds are individuals. The player knows particular birds, not just species.
Relationships are what heal. Wellbeing comes from knowing birds, not from collecting or photographing them.
The economy is a silly satire. Avian, brand deals and growth targets are tongue in cheek, and they pull the player away from the birds.
It can grow into a tycoon. The game is allowed to shift away from feeding toward building, as long as something pulls the player back.

The intended feeling is a mix of cozy, collector's hunt, satire and tycoon. The target moment above suggests the collector's hunt and the physical skill are the core, with the others layered on.

Core loop

One visit runs as a sequence, so the three skills never compete for attention at once.

Step	What the player does	Skill
1. Prep	Chooses seed mix, spot and time of day	Knowledge
2. Approach	Watches birds come in by stages and reads calls and movement	Reading
3. Landing	Holds the feeding hand steady while the bird lands and eats	Stillness
4. Shot	Raises the camera and takes the photo	Stillness under pressure
5. Post	Posts to Avian; followers arrive overnight	None

Decided

The wait is filled by three things: common birds that land often and serve as practice, known individuals who return, and clues to read about what is nearby.
Raising the camera can spook the bird.
Pressing the shutter adds shake.

Proposed

Seeds shift the odds of which birds appear and never gate a species outright. Any bird can show up on any day.
Birds approach in stages (tree, branch, ground, hand), each with its own tolerance for movement.
Controls

Decided: desktop, with real skill. Stillness cannot mean leaving the mouse alone; it has to be an active balancing act, using keys, mouse, or both.

Proposed scheme

The arm drifts. Fatigue, wind and the bird's shifting weight push the feeding hand around. The player counter-steers with the mouse.
Birds judge smoothness. Slow corrections are tolerated; jerky ones spook. Overcorrecting is the main way to fail.
Keys run the camera hand. Holding a key raises the camera; raising it too fast spooks the bird.
Breath. Holding a key holds the character's breath, damping the tremor for a few seconds before it rebounds worse.
The shutter is the mouse click. Clicking jolts the mouse the player is holding steady, so blur comes from the player's real hand. Blur is computed from mouse speed during the exposure.

This scheme is untested and is the first thing to prototype.

Birds and relationships

Decided

Birds are individuals, and two birds of the same species can be told apart.
The game identifies a known bird with a nameplate.
The player names the bird, and only after building a relationship with it over multiple feedings.
There is no limit on how many birds can be named, but each relationship has to be maintained.
Trust goes down when the player has not seen a bird in a while.
Rare birds are hard to befriend because they rarely land.
The art style does not change based on how well the player knows a bird.

Proposed

Three stages: stranger, familiar, named. The "familiar" stage tells the player a bird is returning before the naming prompt appears.
Telling birds apart: behavior and voice at a distance (approach route, how it takes seed, time of day, call variations), plus one or two physical marks up close (bib shape, a bent tail feather, a pale patch, a nicked bill).
Individuals differ from their species. One chickadee is bold and hates the camera; another only comes before noon.
A feeding counts only when the bird lands and stays, so relationships are earned through the stillness skill and not by handing over seed.
The nameplate grows into a card of that bird's preferences, with entries appearing only once the player has witnessed them.
Named birds are reliable. Knowing a bird's habits means the player can always choose to go and see it, so losing trust is a decision and not bad luck.
Trust shows through behavior: how quickly a bird comes in, how long it stays, how much movement it forgives.
Softening decay: it runs on in-game days, a named bird becomes wary but keeps its name, and rebuilding is faster than the first time.
Migration pauses decay, which makes befriending a rare seasonal bird a multi-season project.
Wellbeing

Decided

The character starts the game depressed and on Lexapro, and takes up bird watching.
Depression lifts as the player builds relationships with birds: showing up, and learning about specific birds and what they like. Photographing birds is not what does it.
If the player later stops focusing on birds and only manages buildings, the depression comes back.
The working idea is a depression meter.

Proposed

Wellbeing is the sum of the player's live relationships. This makes the return of depression follow directly from trust decay, with a cause the player can see.
The medication is treated neutrally, neither as a villain nor as a joke, so the game does not read as "birds instead of meds."

Risk: a meter that drains and is refilled by feeding birds can turn birding into a maintenance chore. How the state is shown is an open question.

Avian, followers and brand deals

Decided

Photos are posted on Avian and earn followers. More followers mean better-paying brand deals.
Three things push back against the growth loop: trust that money cannot buy, a fickle audience, and brand deals that cost something.
Brand deals are a little silly: a tongue-in-cheek satire of capitalism.

Proposed

A deal never adds a system; it handicaps one step of the core loop. Each deal is a modifier, a payout and a duration.
Step	Example deal
Prep	Must use the sponsor's seed, which birds find mediocre
Landing	Wear their chunky smartwatch (more sag) or drink their energy drink (more tremor)
Shot	The product must be in frame, or their filter must be on
Post	Quotas, deadlines, a mandated caption, "pigeons only this week"
One or two deals active at a time, from a small cast of recurring sponsors that escalate in absurdity.
The audience wants novelty: repeat posts decay, and too many sponsored posts cost followers.
Named birds tolerate the camera and are the easiest good photos, so the audience gets attached to them and sponsors ask for them in the shot. A deal can then ask the player to cash in a relationship.
Economy and the building layer

Decided

Money from brand deals buys seed and gear.
The player can spend money on bird habitats, exhibits and educational facilities.
These raise avian awareness and increase the player's TAM (total addressable market).
Buildings may generate income passively.
A betting app on the character's phone lets the player place bets while waiting for birds.
The game does not have to stay the same loop of feeding birds; the pressure to return to the birds comes from the wellbeing system.

Proposed

TAM is the cap on followers. Without awareness spending the player plateaus; education raises the ceiling.
Habitats add new species pools and new places to stand.
Bets are about birds, for example which species turns up at a public feeder cam today, so field knowledge gives an edge.
The phone costs attention. It is in the camera hand and takes the player's eyes, so checking odds means missing clues and not being ready to shoot.
Leg bands from a banding station are the institutional way to identify birds, available late in the building layer.

The game has three layers, each with one job: the hand (skill), the phone (Avian, deals and bets: scoreboard and temptation), and the world (buildings: ceilings and income).

Art and tone
Decided: hyperrealism sketch style.
Decided: the style does not shift with bird knowledge.
Tone is sincere about the birds and the character's recovery, and silly about Avian, sponsors and growth.
Open questions
[ ] Is the depression state a visible meter, or only felt through play?
[ ] What is the worst outcome of neglecting a bird: a wary bird that can be won back, or one that leaves for good?
[ ] Does one visit maintain every bird that lands, or does each bird need its own conditions?
[ ] Can spooking a named bird or overusing it for sponsored shots lower trust, or does only absence do that?
[ ] Can a rare bird become a named regular?
[ ] Where does bird knowledge live: the player's head, an auto-filled card, or a notebook the player fills in?
[ ] Can the player lose badly enough at betting to be forced into a humiliating deal?
[ ] Do known birds move into the habitats the player builds?
[ ] Thirty hours in, is the player mostly holding out a hand or managing facilities?
[ ] What does the ending say: that the player can be big and well, or that they have to choose?
[ ] Can the player walk away from Avian and keep playing?
[ ] What is the game called?
Build order
The landing and the shot. One bird, a drifting hand, a camera key, and a blur score. If this is not fun in isolation, nothing built on top will fix it.
Approach and prep. Staged approach, clues, seed choice, a handful of common birds.
Individuals. Distinguishing marks, the three stages, naming, trust and decay.
Avian. Posting, overnight followers, the first brand deals.
Wellbeing. Tie it to relationships once those exist.
Buildings, TAM and the betting app. Last, since this is a second game's worth of work and depends on everything above.
```
