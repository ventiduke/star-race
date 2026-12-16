# Star Race — the game as built

This is the source of truth for the rules. If the code and this page disagree,
this page is right and the code is a bug.

**Read this first: there are two games in this repository.** This page
describes the **arena game**, which is what `/star-race/` serves and what is
being worked on. The game it replaced — sectors, splits, navigation, crew wear,
the flight model — is still playable at `classic.html`, still tested, and its
rules are in [`DESIGN-classic.md`](DESIGN-classic.md). Nothing in it was
deleted. It was set aside on 2026-12-12, on the owner's read of it, and this
page starts from that read.

## Why it was started again

The owner, 2026-12-12, after playing the classic game with its new 3D view:

> In an auto battle, it's easy to see how the fight goes. Units have health,
> you can see them fight, the arena is visible all the time. Right now we can
> see the conclusion, but "what happened" isn't clear. Someone gets ahead; I
> then never see them the rest of the race. But also there's too much
> happening, clutter, and impossible to tell what is going on.

And: the garage is overwhelming and should be one screen without scrolling;
auto-chess has clear basics — health, damage, resistance — and this needs a
design pass to have them; a single track might be better for now; do not assume
anything already built is good.

What survives is the premise, in the owner's words: **a race version of an
auto-chess game. Picking elements of the ship rather than units. Trade-offs
between short-term gain, long-term gain and risk — saving up for later, and
being eliminated first.**

So the arena game is built on four decisions, each the answer to one of those
sentences:

1. **The whole race is on screen, all the time.** One compact circuit seen
   from a fixed camera, every ship on it at once. Nobody disappears up the
   road, and there is no camera to wobble.
2. **Six stats, each doing one thing**, and damage that works the way health
   does in an auto-battler: a bar that empties, and a consequence when it does.
3. **Few events, each of them big and said where it happens.** A boost, a hit,
   running wide, a wreck. Not a continuous model the player has to infer.
4. **Small numbers.** A part costs two, three or four. A plan fits in a head.

And three more from the owner's second read, the same day — _"definitely moving
in the right direction"_, and then: interactions **across** mods, factions or
energy types, two of the same does X and four does Y; the economy **snowballs**,
winning buys winning; **augments** to choose from after each cut; and the arena
is **cramped** — a wider track, and a view that is not always the whole arena
but always shows every ship.

5. **A part is two things.** A class, which is what it does, and a faction,
   which is who built it. Both pay at two and at four.
6. **Winning is for points.** The prize money is nearly flat.
7. **A cut is also a gift.** Everyone who survives one takes an augment.
8. **The camera frames the field**, not the circuit.

And a third read, still the same day — _"Good"_, then: the faction info could
not be found to tap; the track wider still; **ten** racers, and the first cut
**later**; and landscape as the way it is held.

9. **Every set is always on screen**, whether the ship has any of it or not,
   and anything that names a class or a faction is a way to its page.
10. **Ten on the grid.** Nobody is cut before race four.
11. **It is held on its side.** The layout is made for landscape; upright
    still works.

## The two rules that did not change

1. **The simulation is pure and deterministic.** `runRace(layout, entrants,
   seed)` and `playRound(season, layout)` are functions of their arguments. No
   DOM, no clock, no `Math.random`. ESLint enforces it for `src/arena/sim`
   exactly as it does for `src/sim`.
2. **The race advances on a fixed tick** of a sixtieth of a second, and is
   **computed whole before any of it is shown**. What the player watches is a
   film, so it can be paused, sped up, skipped and watched again, and the
   result could as easily have been computed somewhere else.

## The loop

```
three pacing laps  →  garage → race → results → garage → …  sixteen races, two cuts
each stage of four:   race · race · SOLO RUN · the ring grows · race · race · THE DASH
                      and on the last race of the second stage and the third,
                      before its dash: the cut
```

**The season is one table**, `STAGES` in `tuning.ts`: a row a stage, with how
many races it has, how many sides fork, whether the ring grows in it, after
which race its solo run comes, how many the cut after it takes, whether a dash
follows it, and what its last race's points count for. Every other number about
when things happen is worked out from it, and one function, `phaseOf`, says
what the season is waiting on — over, an augment, the dash, a pacing lap, the
solo run or a race — for `playRound`, the simulator and the page alike.

<!-- table:season-full -->
| Stage | Races | Forked sides | Ring grows | Solo run | Points | Purse | After its last race |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1–4 | 0 | yes | after race 2 | ×1 | — | the dash; an augment each, new forks |
| 2 | 5–8 | 2 | yes | after race 6 | ×1 | — | the 3 with fewest points are cut; the dash; an augment each, new forks |
| 3 | 9–12 | 3 | yes | after race 10 | ×1 | — | the 3 with fewest points are cut; the dash; an augment each, new forks |
| 4 | 13–16 | 4 | no | after race 14 | last race ×2 | — | the season ends |
<!-- /table:season-full -->

**A season opens with three pacing laps.** Each is the player alone against
two pace ships, for one lap of the circuit, and the pace ships are held to
seven-tenths of what a bare hull can do: **the player wins every one**, with
nothing fitted at all. A pacing lap is flown on the ring, which is all the
circuit there is until the first cut, so there is one way round it. A pacing
lap pays a winner's money and scores nothing. Between
them the shop is open as usual.

Every rival is paid the same three times and shops the same three times, off
the track. So when the first race starts, all ten ships have had four visits
to the shop, and nobody — the player least of all — is lining up for something
that counts on a bare hull. That is what the laps are for: the owner asked
for them as a way to **start a season warm**. (For one build three alike were
needed before a part worked, and a rival came to race one with three mods and
to the first lap with none, nine times in ten. One copy is a mod again: a
rival flies the first lap with nearly three and comes to race one with five.
See _Parts_.)

A season is **ten racers and sixteen races**. Everybody races everybody, every
round: one grid, one race. Between races each racer visits the shop. **Four
races are a stage, and there are four stages.** After the second stage and
the third — races **eight and twelve** — the **three** racers with the fewest
points are out: ten, seven, and a final four. The last race counts double.

**Nobody is cut after the first stage.** The owner: _the first cut should
happen the second full circuit; everyone should get a chance to see all the
different elements._ So all ten fly a whole stage — two races, the solo run,
the ring growing, two more races, the dash — and then the forks, before
anybody is out. It was two at a time after races four, eight and twelve.

**The cut falls on the race, and never after a reward run.** Races eight and
twelve are each the last of a stage, and a dash follows them. The cut used to
wait for the dash, and fall on the table as the prizes left it; the owner:
_cuts should not happen following a reward run. That feels bad._ So the
results of race eight say who is out, the three are gone, and **the dash is
flown by the seven who are left** — for prizes they get to use. A person who
is cut has no dash, and no season left to play: the results sheet says so,
and the next is the season's own. **It does not stop for anybody else.** `finishSeason` runs what is left
without them — the dash for the seven, their augments and their shops, every
race to the last, nobody watching and no film kept — so that there is a
champion to name and a final table to show — on the season's own sheet, to
the person who was cut as to anybody. The person's own row is not
touched: **their rank is where the cut left them**, eighth to tenth after the
first cut and fifth to seventh after the second.

**Four races to a stage**: it was two between one cut and the next, and the
owner found that too fast — _we need probably two more races between each
cut_ — a circuit was dealt and gone before a ship had been built for it.

### A sprint

**A season can be a sprint**, chosen on the new-season sheet beside the
league (_Full · 16 races_ or _Sprint · 9 races_) and kept in the profile's
setup with the hull and the league. The rules are the same; only the table is
another: `SPRINT_STAGES` in `tuning.ts`, beside `STAGES`, and every rule that
says when something happens reads the shape of the season being played
(`shapeOf`). A sprint is **nine races in three stages of three**: a solo run
and the ring growing after the first race of each stage, **one dash**, after
race three, **one cut**, after race six — three out, and seven fly the last stage —
and the last race counts double. The circuit forks two ways in the second
stage and three in the last. **An augment is offered at the end of every
stage but the last**, dash or none, as in a full season — two in a sprint.
The venues are the first, the second and the last of a full season's four.

<!-- table:season-sprint -->
| Stage | Races | Forked sides | Ring grows | Solo run | Points | Purse | After its last race |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 1–3 | 0 | yes | after race 2 | ×1 | ◈ 6 a race | the dash; an augment each, new forks |
| 2 | 4–6 | 2 | yes | after race 5 | ×1 | ◈ 6 a race | the 3 with fewest points are cut; an augment each, new forks |
| 3 | 7–9 | 4 | no | after race 8 | last race ×2 | ◈ 6 a race | the season ends |
<!-- /table:season-sprint -->

**A sprint pays a purse**: +6 credits after every race (`purse` in its rows),
on the race sheet as _sprint purse_. Without it a ship came to the last race
of a sprint on 10.1 stars and 0.02 three-star mods, against 15.4 and 2.1 at
the last race of a full season (30 seasons each, the seat shopping as A bit of
everything, Club); with it, 12.5 and 0.7 — a sprint is still a smaller ship,
but one that has stars on it. Nothing else in the table moved.

A saved season with no length is a full one, and so is a profile whose setup
has none: nothing saved before had to change, and `RUN_VERSION` did not.

**In the middle of every stage there is a solo run**: after two of its four
races, everybody flies a straight strip of obstacles alone, against the
clock, for money and no points. See _The solo run_.

**At the end of every stage but the last there is the dash**, and where
there is a cut it falls before it. One lap that the player flies by hand, for
a prize, with the bottom of the table let go first. See _The dash_.

A race scores **12, 10, 8, 7, 6, 5, 4, 3, 2, 1** by finishing place, and the
title is the most points at the end. **At the end of each stage, everyone
still in is offered three augments and takes one.**

**The circuit changes with the stages, and it gets bigger.** A season starts
on the ring alone. The second stage is dealt two forks, the third three, the
fourth four — **and each stage's are dealt from nothing**. And **in the
middle of each of the first three stages, after its solo run, the ring
itself is made longer** on a side the forks did not go to, for good — the
first time half way through the first stage. So something about the road
changes every two races. See _The route_.

It was six racers, eight races and one cut at a time from race three. The
owner asked for ten and a later first cut: four races is long enough for a
build to exist and for one bad race not to be the whole story.

## The race

**One circuit: the Tessaly Ring.** Two straights, two sweeps, two chicanes, two
hairpins and one debris field — about 1660 units round, 64% straight by length,
on a road 56 wide — **and, as the season goes, outings off every side of it**
(see _The route_). Three laps, about forty seconds. (It was 830 round on a road
18 wide, then 1330 on 34, and the owner asked for wider both times. Everything
is made bigger together — the circuit, every speed, every reach — so a lap
takes exactly as long as it always did and there is simply more room in it.) One circuit on purpose: a build is easier to
judge when the question does not change every race. More come back when the
rules they would vary are known to be fun.

A ship flies itself. Everything it does is one of these:

- **On a straight it accelerates to its top speed.** Top speed is **Speed**;
  how quickly it gets there is **Accel**.
- **Through a corner it goes as fast as its Grip allows** — a corner of radius
  _r_ is taken at √(grip × _r_) — and it brakes in time to do so.
- **At a tight corner it may run wide**: a 12% chance at each, whatever its
  stats. Wide, it keeps 72% of its corner speed until the corner ends. A Gyro
  is what stops this.
- **Close behind another ship on a straight it is towed**: 7% more top speed
  and 20% more acceleration. This is what keeps a field together and makes the
  end of a straight the place a pass happens.
- **In the debris field it takes damage** for as long as it is inside: 30 a
  second, about 20 a pass. For the first four races the one on the north
  straight is on the only road there is.

**The grid is the championship in reverse** — the leader starts at the back —
so the quick ships have to come through the field, and the racers behind are
handed a little of what they need. The first race is drawn from the seed.

Ships do not touch. They pass through one another; each is drawn in a lane of
its own — ten lanes, by grid slot — so ten ships are ten ships. The grid is
two abreast.

**What is in front is what is in front on the road.** A tow, a shot, a
pulse and a mine's "somebody is chasing" all measure how far apart two ships
are round the lap, not how far apart they are in the race: a ship being
lapped is a lap behind and right in front, and it can be towed off and shot
at like any other. (It could not: every one of them compared distance since
the start. Nobody is lapped in a season race as the game is — none in 3,200 —
so nothing measured moved.)

## The route

**The circuit has four sides — north, south, east, west. A season starts on
the ring alone. After every cut the circuit is dealt forks — more of them each
time, and different ones — and comes back together before each corner. Which
way a ship goes at a fork is chosen in the garage, if it has a navigation part
fitted to choose with.**

It has been the owner's five times over. _I do miss the positioning aspect —
maybe before the race I can pick sections, arms of a track._ Then: _routes
should be top, bottom, left, right; we incrementally add outings after each
cut, so that the track grows longer._ Then: _the routes that split the track
should fall in the middle of each side; and the third can split off later._
Then: _no navigation should lead to random pathing._ And then, having flown
all of that: _**navigation shouldn't be a separate system, it should be
something in the shop and take up mod slots** — and the navigation mods should
do something else too, like a chance at missing debris, a chance at missing
enemy fire. **Initially there are no route splits. As the game progresses we
add track extensions via adding splits. What type of split (shape, effect)
changes** — placing more importance on at least basic navigation._ He first
said the splits should change each race, and then: _**let's do changes after
every cut, not after every race.**_

### The ring, and where it can fork

The ring is cut into nine: **a place for a fork in the middle of each side,
and a stretch of plain ring between one and the next.** The corners of the
circuit — the two sweeps, the two hairpins, the ends of the straights — are
one road, where everybody is together again. A straight's fork is its middle
260 units, with 60 of plain straight at each end; an end's fork is the chicane
and the short straights either side of it.

An **outing** leaves the ring at the gate into a fork and is back on it at
the gate out. A plan is one road for each fork. It is made before the race and
**flown every lap**; the grid stands on the ring whatever the plan.

### The deal

| Stage of the season              | Races   | Forks | What may be dealt                                    |
| -------------------------------- | ------- | ----- | ---------------------------------------------------- |
| The pacing laps, and stage one   | 1 – 4   | **0** | The ring. One road, the same for everybody.          |
| Stage two                        | 5 – 8   | **2** | A lane or a loop on each of two sides.               |
| Stage three                      | 9 – 12  | **3** | And a loop may have a **second road that splits off it**. |
| Stage four                       | 13 – 16 | **4** | Every side.                                          |

("Cut" below, where it is about the circuit, now means the end of a stage:
the forks are dealt then whether or not anybody is cut.)

**Every cut deals the circuit again from nothing** (`dealSplits` in
`sim/circuit.ts`, from the season's seed): which sides have a fork, what
shape each road is, and what it is made of. The fork that was on the east end
before the cut may be gone after it, or be there as something else. A circuit
lasts the four races between one cut and the next, so a way round is chosen
**three times a season**, each time for a circuit nobody has flown — and
**every plan is thrown away at a cut**, because the circuit it was made for is
gone. A season's deal is its own: two seasons are not dealt the same.

**The shape** is decided by the side. Beside a straight an outing is a
**lane**: it swings out, runs alongside, and swings back. Round a chicane it
is a **loop** — out round the outside, or, a third of the time, **into the
infield** — and from the second cut a loop that goes outward may have a
**second road that splits off it** further out and comes back to it before it
comes back to the ring.

**The effect** is what the road is made of, and no two roads on one circuit
are made of the same thing while there is something left that is not used:

| Made of           | As a lane         | As a loop           | What it does                                                                          |
| ----------------- | ----------------- | ------------------- | ------------------------------------------------------------------------------------- |
| nothing           | —                 | **The Long Bow**    | Longer and steadier than the chicane: nobody runs wide on it. A tenth a lap quicker for most ships. |
| **debris**        | —                 | **The Breakers**    | The quick way round the chicane — two tenths a lap — for about 18 hull a lap.         |
| **an ion storm**  | The Ion Lane      | The Ion Loop        | Nothing fires inside, and every ability charges 5× as fast. A quarter second a lap.   |
| **a gravity well**| —                 | **The Sling**       | Pulls the ship through half as fast again as its engine could go, and slings it out for three and a half seconds after. Half a second a lap, for anybody. |
| **repairs**       | The Pit Lane      | The Pit Loop        | The hull is mended, 12 a second: about 16 a lap. A quarter second a lap.              |
| **salvage**       | The Salvage Lane  | The Salvage Run     | **Pays a credit every lap it is flown.** A quarter second a lap.                      |

A lane on the north side is also the way round the Field, the one debris
field the ring has. A road that splits off a loop is never made of rock: a
longer road that also hurts is nobody's choice.

**Every outing is banked.** A road that leaves in the middle of a side and is
back before the corner has four bends in it where the ring has two, or none —
so its bends hold a ship harder than open road does, by an amount that goes
with what the road is (`LANE_HOLD`, `LOOP_HOLD`, `BRANCH_HOLD`). A lane is on
rails and costs only the little further it is. A loop made of rock is banked
hardest, because it is the quick way and the hull pays for it; a plain one
enough to be about as quick as the chicane; and the ones that pay in
something else least, so that they cost about what a lane does. A banked
corner is one nobody runs wide in.

**Distance is always the ring's.** A ship on an outing twice as long as the
stretch of ring it replaces covers the ring's distance at half its speed, and
that is the whole of how an outing is longer: laps, gaps, the running order
and the finish never have to know which way anybody went. The lap is as long
as the ring is, whatever has been dealt onto it: 1663 units to begin with.

### The ring grows

The owner: _when we change the track between cuts, in addition to extra
routes and splits, portions of another track section should also expand,
adding a longer straight, debris, gravity, ion, whatever. So we add splits to
one side, then actually increase length and environment things in another —
making the track get bigger and bigger._

**In the middle of each of the first three stages — after its solo run —
one side of the ring is given more road, and something on it.** The owner:
_first track expansion should happen in the middle of circuit one, after the
solo interlude._ So races one and two of a season are on the ring as it
starts, and races three and four are on a longer one; and the same half way
through the second stage and the third. The last stage is not made longer.
The side is one that has no fork in that stage, while there is one. What
is on the new road is one of four things, and no two pieces of a season's
growing are the same thing:

| On the new road   | What it does to everybody who flies the ring there                    |
| ----------------- | --------------------------------------------------------------------- |
| nothing           | A longer straight: more of what an engine is for.                     |
| **debris**        | A second field of rock on the ring — about 60 units of it. Hull.      |
| **an ion storm**  | Nothing fires in it, and every ability charges 5× as fast.            |
| **a gravity well**| It pulls every ship through and slings it out the other side.         |

A straight gets **110** more units, on the end of it before the sweep; an end
gets **90**, after the sweep and before the chicane. **The side across from
it gets the same length and nothing on it**, because a ring only closes if
what is added to one side is added to the other — so each cut makes the lap
220 or 180 units longer. Never inside a fork: a fork is the same place, and
the same roads, on every circuit.

**What is added is kept.** Forks are dealt again for every stage; the ring
only ever grows. By the last stage it is about a third longer than it began —
2,200 to 2,300 units. And
because this is the ring and not a road off it, **nobody chooses it**: a
storm on the south straight is a storm for every ship, every lap, which is
what makes a build that was right for the last stage wrong for this one.

**Ships on different roads through the same fork cannot reach each other.**
No tow, no laser, no EMP, and a mine on one road is flown straight past on
another. **A missile is the exception**: it finds its own way. This is the
positioning: a road is not only a time, it is who you are with. **A road that
splits off another is that other road until it does.**

### Navigation is a part

**A ship with a navigation part fitted goes the way its racer chooses at every
fork, and its racer is shown each road measured for that ship. A ship with
none takes a road at random at every fork** — the ring as likely as any other,
the same road every lap, a different one every race — and whatever was
planned in the garage is not looked at.

Navigation is the sixth type of part. It is bought in the shop like any
other, **it takes a slot**, it is worth nothing on the bench, and it has stars
and a faction like any other. There are six, one from each faction, and
**each does one thing more**, because a slot is a lot to pay for a map:

<!-- table:nav -->
| Part | Faction | Tier | A copy | ★ | ★★ | ★★★ |
| --- | --- | --- | --- | --- | --- | --- |
| **Debris Scanner** | Drift | 1 | ◈ 2 | +6 Grip · Threads 40% of debris fields | +11 Grip · Threads 60% of debris fields | +20 Grip · Threads 80% of debris fields |
| **Race Uplink** | Helix | 3 | ◈ 4 | +18 Speed · +20 Reactor · Shows rivals' roads · simulates the race | +32 Speed · +36 Reactor · Shows rivals' roads · simulates the race | +58 Speed · +64 Reactor · Shows rivals' roads · simulates the race |
| **Evasion Plotter** | Aegis | 2 | ◈ 3 | +30 Hull · 18% of all enemy fire misses | +55 Hull · 28% of all enemy fire misses | +100 Hull · 42% of all enemy fire misses |
| **Prospector** | Forge | 1 | ◈ 2 | +30 Hull · Outings give ×1.5 · salvage pays double | +55 Hull · Outings give ×1.75 · salvage pays double | +100 Hull · Outings give ×2 · salvage pays double |
| **Tollgate** | Vault | 3 | ◈ 4 | +20 Speed · +1 ◈ per 3 places gained | +36 Speed · +1 ◈ per 2 places gained | +64 Speed · +1 ◈ per place gained |
| **Racing Line** | Tempo | 3 | ◈ 4 | +20 Speed · Momentum builds 50% faster | +36 Speed · Momentum builds 80% faster | +64 Speed · Momentum builds 120% faster |
<!-- /table:nav -->

One fitted is all the steering there is: a second adds only its one thing
more. The threading is decided once for each field, on the way in, and the
ship is told (_THREADED_). The Evasion Plotter is not the Jammer: a jammer
throws off what is aimed, a laser or a missile, more often; the plotter is a
smaller chance against anything at all. A ship can carry both, and each has
its own roll.

Before the first cut there is only the ring, and a navigation part is only
its one thing more — which is when to buy one, because the shop does not
always have one to sell.

### The simulator

The owner: _a high-end navigation, or at least one option of one, should
provide a "simulation" option: pay a small credit amount to simulate ten
races using existing choices and info on track and other ships. Adjust your
route, simulate again. It's another planning action in between races, but
costly._

**The Race Uplink is the high-end one**: the one at tier three, the only navigation
that knows anything about anybody else. With it fitted the route screen has a
**Simulate** button. **One credit** runs the race the season is waiting on
**ten times** — this ship as it is fitted now, this route as it is chosen
now, the rivals' ships as they are, the grid as it will be, the rivals that
steer going where they mean to and the ones that do not wandering — and says:

- where the ship finished each time, and on average;
- how far behind the winner, wrecks and times run wide a race;
- points, and credits off the road;
- who won, how often.

Change a road or a part and what it said is marked as being about something
else; pay again and it is run again, on other dice. **Never on the dice the
real race will use**: it is a rehearsal, not a look at the answer, and the
race can still go another way. It has nothing to say about a pacing lap or a
solo run. The rivals do not use it.

The measurement is a sum, not a simulation: the lap flown alone, flat out, on
that plan, with running wide and the scanner's threading averaged in. It
knows nothing about the tow or about who is shooting at whom — that part is
the player's to judge, and the Race Uplink is what lets them.

**The rule lives in the simulation, not in the screen.** Whether a ship keeps
to its plan is decided by the race, from the parts it is carrying; a plan is
cut down to the roads the circuit has before the race runs; and a ship with
no navigation is sent by the race's own seeded dice.

### The Salvage Lane is still the bet the game is about

When it is dealt. It pays three credits a race, half again what a race pays —
six, with a Prospector — for a quarter of a second a lap and the tow it is out
of. (As a fixed road it was measured at about a place; dealt, it has not been
measured on its own.) **A place now for more later, and
the cut is what makes that a risk**: the same trade as banking for interest,
made on the track, where everybody can see it being made.

### The rivals choose too, if they can

A rival with a navigation part flies, at each fork, the road that costs it
least: the same sum, plus the debris as a share of the wreck it would add up
to (less a third of what a pit lane could mend), less what a storm's charge is
worth to a ship with abilities to charge, less what the road pays. **Money is
worth what is left of the season to spend it in — and nothing at all to a
rival within two places of the cut.**

**And a rival that has more money than it is spending gives up no time for
more**: with twelve credits or more in hand, or in the last two visits of a
season, the road's pay is worth nothing to it. (It used to take the paying
road in a third of its races in the final four while sitting on eighteen
unspent credits.)

**A rival wants a navigator in time to steer at the first fork.** The shop
does not always oblige, so wanting one the visit before the forks arrive —
which is what the rivals did — is not having one: with three alike to a mod,
27% of them were steering at race five and 45% at six. Now a rival with no
navigator fitted values its first at `RIVAL_WORTH.steer` seconds a race from
the visit its league says (`LEAGUES.navFrom`: before race one in Works, race
three in Club, not until the second cut in Rookie) — and since one copy is the
mod, the first it is shown is the one it flies. How many are steering, race by race, is under _What has been
measured_.

## The solo run

The owner: _in the middle of a circuit, there should be a solo race. Everyone
races separate, in a straight track, with obstacles. Extra money for higher
placements._

**After two of a stage's four races, everybody still in flies the strip: one
at a time, alone, against the clock.** Four times a season, before races 3, 7,
11 and 15. It is not a race: **no points, nobody is cut for it, and it does
not use up a race**. It pays by place — **5, 4, 3, 2, 1 to the fastest five
and nothing below** — and everybody is dealt a new shop after it, as after a
race.

**The strip is a straight with things in the way**, dealt for the stage like
everything else: three of them to begin with and one more after every cut,
no two alike until there has been one of each, and never the same thing
twice running.

| In the way         | What it asks of a ship                                                          |
| ------------------ | ------------------------------------------------------------------------------- |
| **Debris**         | 420 units of rock: most of a bare hull. Two of them wreck a ship with no armour. |
| **A slalom**       | Three tight kinks, nine corners to run wide in: grip, and a Gyro.                |
| **An ion storm**   | Nothing fires inside; an afterburner comes out of it charged.                    |
| **A gravity well** | Slings the ship. Free speed, for everybody.                                      |

Between them, clear road: 300 units from the line, 260 between one thing and
the next, 340 to the gate. A run is 2,200 units at the start of a season and
about 3,900 at the end of one — thirteen to twenty-six seconds.

**Alone is the point of it.** No tow, nobody to shoot and nobody shooting:
weapons, a jammer and an Evasion Plotter are worth nothing here, and an
engine, grip, a hull and a Debris Scanner are worth what they are worth with
nobody to hide behind. Every ship flies it on the same dice, so if the
slalom catches one it would have caught any ship no steadier. And **the
bench is free**, so a ship can be refitted for the run and put back for the
race after it.

Each run is flown by the same rules as a race — it is `runRace` with one
ship in it and a finish gate part-way round — and then **the runs are shown
together as one film, every ship in a lane of its own**. The strip is drawn
ten lanes wide, **eighteen units to a lane**, with a line between each pair,
and the player's lane is beside the middle. (Eleven to begin with; the owner
asked for more space between the lanes.) Nothing in that film is anything one
ship did to another; it is ten runs laid side by side, like a drag strip.
(It took three goes. First all ten on one ordinary road, a heap. Then the
player's ship alone, which was not what was meant either: _we should still
see all the other ships; they are just in their own lanes._) A track in this
game is a closed
loop, so the strip is one side of a long thin one: the road goes on past the
gate and back to the line, and nobody races the way back.

## The dash

**At the end of every stage but the last, after any cut: half a minute of a
different game.** It has been the owner's three times. First: _a mini race at
the end of each stage; losing positions get head starts; different rewards on
different paths; you can see them before the start and select a target; left,
right, both to brake; a "feel break" that gives losing players a slight
catch-up._ Then, having flown it round the circuit from behind the ship: _too
fast, and seeing the route I chose was hard._ And then:

> _This doesn't have to follow a normal route design. What I'm envisioning:
> top down view, with clear branching routes towards one of many end rewards.
> Each reward can only be claimed by one ship. If you follow others and miss
> a reward before the timer, you get a random one from the remaining
> available. It can feel like a different "mode". Main "skill" is identifying
> where you want to go, and taking corners (braking), but this shouldn't be a
> skill check really. Just fun mini game and catch-up for losing players._

So it is not flown on the circuit at all, and not in three dimensions.

**Seen from straight above, the whole of it on the screen at once: a road
that forks, and each branch forks again, four times, into sixteen — and a
reward at the end of each.** The ships are arrowheads in their colours, lined
up nose to tail below the first fork. The same picture is the briefing and
the game.

**The rewards are mostly credits and parts.** Of the sixteen: eight are
credits (8, 6, 5, 4, 4, 3, 3, 2), six are parts (three of the third tier and
three of the second), one is 6 experience and one is 2 points. Which is at
the end of which road is dealt for the stage. **A part won is one copy**, as
the shop would sell it, and it goes by the shop's rule: onto the ship at once
if the racer has none of it and a slot free (onto the bench if not); a spare
on the bench if the racer has the mod; the star, if it is the third spare;
and paid as the credits it would have cost — 4 or 3 — when there is nowhere
for it or the mod has every star.

It used to be a mod of three components, and the table dealt one dear, two
middling and three cheap. One copy of a first-tier part is two credits'
worth, the smallest thing on the table, so the six are now the two dearer
tiers: a third-tier copy is one a small ship's shop will not show it for
half a season, and a spare for a third-tier star is the hardest thing in the
game to find. Measured (60 seasons, seeds 1000 on, Club; 1,260 rewards
taken): parts were 47% of everything taken before the change and are 45%
after; a third-tier copy is taken 89% of the times one is dealt — an 8-credit
reward is taken every time, a 4-credit one 13% of the time — and a
second-tier copy 15%. A rival values a copy at half as much again as its
price (`DASH_WORTH.part` 1.5: a copy in the hand did not have to be found, at
a credit a look), and a copy of a mod it already has at 1.3 times that.

**Each reward can be claimed by one ship: the first to reach it.** There are
sixteen rewards and at most ten ships, so there is always something left.

**A ship that misses is given one of what is left, at random.** Missing is
getting to the end of a road somebody got to first, or still being on the
road when **the clock** — 34 seconds — runs out. That is the risk in
following another ship, and the whole of the penalty for anything that goes
wrong: nobody comes away with nothing.

**Before the start, tap a reward to go for it.** The way to it lights up —
the only road that is lit. A pip in each ship's colour under a reward shows
who is heading for it, so the thing to work out is where nobody ahead of you
is going. Then _Go_.

**Losing positions get head starts.** The ships are let go one at a time,
seven tenths of a second apart, **the bottom of the table first**. Every road
is as long as every other, so of two equal ships after the same reward the
one let go first has it.

**The two sides of the screen are left and right; both together are the
brakes.** (Arrow keys and the space bar on a keyboard.)

- **A side held is the way to go at the fork that is coming.** It changes
  that one turn and the lit road changes with it; let go, and the ship goes
  on as it was set. Held left from the start it ends at the leftmost reward.
  A ship that is told nothing goes where it was sent before the start.
- **The road bends as it leaves a fork and as it comes to the next**, and a
  bend holds only so much speed: the screen says **BRAKE** when it is time.
  A little too fast and the ship only eases back. More than 15% too fast and
  it **runs wide**: down to seven tenths of what the bend holds, and six
  tenths of a second before it can pick speed up again.

**It is meant to be easy.** Everything is at six tenths of racing speed. A
ship flown with no braking at all still gets to its reward — about half a
second later than one that brakes when told, a second and a half for a very
fast ship. The one thing that can go wrong is being beaten to it.

**The rivals steer and brake for themselves.** Each sets off for the reward
worth most to it that no ship ahead of it in the queue wants — a rival that
would be near the next cut counts a point at 5 where the rest count it at
2.2, which puts the two points (10) ahead of everything on the table: the
most credits are 8 and the dearest copy, of a mod it has, 7.8. (While a part
won was a mod of three the dearest one was worth more than the points, and
that was meant — the cut is four races off. One copy is not, and nobody has
decided that it should not be: `DASH_WORTH_AT_RISK` is the number.) And if
a ship further up the road
turns toward the one it is going for, it turns off for the best it can still
be first to, if there is a fork left to turn at. So a rival rarely misses,
and a person who snipes a rival's reward sends it somewhere else.
A copy of a part is worth half as much again to a rival as it would have
cost, and more again when it is a spare toward a star on a mod it already
has — but a copy of a mod it has at three stars, or one it has nowhere to
stand, would be paid out in credits, and is worth to it exactly the credits.

**Then the rewards are given, and nobody is cut.** Points won here count
toward the next cut, four races on; the one that was due fell before the
dash was lined up.

It is a pure function all the same (`sim/dash.ts`): the state, and which of
two buttons are down this tick. The same presses are the same dash, and a
season nobody is watching flies it with nobody's hands on it. It is drawn on
a canvas of its own (`ui/dash.ts`); the 3D stage is not used.

## The hull

**Chosen once, before the season, and kept**: what the ship is before a single
part is fitted. Three, and each is one line of rule, an `Effect` like a set's
(`HULL_TRAITS` in `tuning.ts`; its words are written from it):

<!-- table:hulls -->
| Hull | Its rule | What it does |
| --- | --- | --- |
| **Needle** | Slipstream | Tow 80% stronger, reaching 40% further. |
| **Lantern** | Shielded | +35 Shield. |
| **Anvil** | Plated | +32 Hull. |
<!-- /table:hulls -->

A hull changes play, so **none is ever locked**: all three are there from the
first launch. (Paint, finish and number are looks, never reach the simulation,
and are what a season pass gives.)

**The rule is carried as the racer's first augment**, of a kind of its own
(`'hull'`) that is never dealt in an offer. So nothing downstream learns a new
word: the race, the solo run, the dash, the garage's what-ifs and the scout
view all read a ship from its parts and its augments, and a rule that rides
there cannot be forgotten by any of them. `newGarage(seed, hull)` starts with
it; `hullFrom(augments)` reads it back. **Choosing a hull changes no dice**:
the same seed deals every racer the same shops whichever hull the player took.

**Every rival flies one too — three of each**, fixed for every season, and each
hull has a strong shopper, a middling one and a weak one, so that nobody
watches every Lantern lose and takes the hull for the reason (the table under
_The rivals_). The natural pairs are kept: the Drift works on the Needle, the
Aegis works on the Lantern, Unbreakable on the Anvil. The pace ships of a
pacing lap have no hull.

Rejected after measuring (`proposal-prematch-1.md`, 120 seasons a row):
_abilities start charged_ (worth nothing to a ship with no abilities, which is
every ship in stage one), _+1 credit a race_ (worth twice any of these: 0.46
of a place a race), and a small flat stat (+8 Grip or Speed is 0.4 of a place
and makes the quickest shopper quicker). That the three are level is under
_What has been measured_.

## The six stats

| Stat        | What it does, and nothing else                                            |
| ----------- | ------------------------------------------------------------------------- |
| **Speed**   | Top speed on the straights. +0.8% a point.                                |
| **Accel**   | How fast it gets back up to speed — out of corners, and after a wreck. +2.2% a point. |
| **Grip**    | Speed through corners. +0.5% sideways hold a point.                       |
| **Hull**    | Damage it takes before it is wrecked. Starts at 100.                      |
| **Shield**  | Soaks damage before the hull, and grows back when left alone.             |
| **Reactor** | How fast abilities charge. 100 points is twice as fast.                   |

Each stat does one thing on purpose. An earlier version tied running wide to
Speed-over-Grip, which made a first Speed part a net loss and nobody could have
guessed why. Measured, then removed.

## Damage is time

This is the auto-battler's health bar, turned into a race.

**Damage takes the shield first, then the hull. Hull gone, the ship is
wrecked**: dead in space for 2.6 seconds, crawling, then it restarts with its
hull whole. Nothing can hurt it while it is down or for a second and a half
after. A shield comes back at 14% of itself a second once nothing has landed
for two and a half seconds.

So a hull is a buffer against losing three or four seconds, a shield is a
buffer that refills, and a weapon is a way of taking three or four seconds off
somebody else. Nobody is ever out of a race.

## Abilities

An ability **charges, then fires by itself the moment it has something to do**.
The charge is a bar; the player watches it fill.

<!-- table:abilities -->
| Part | Charges in | Fires when | Power ★ / ★★ / ★★★ | At ★ |
| --- | --- | --- | --- | --- |
| **Afterburner** | 8s | It burns on a straight it can take at 98% of its top speed | 1.2 / 1.8 / 2.8 | 1.2s burn of +20% top speed and +60% acceleration every 8s |
| **Repair Drone** | 6s | It mends once the hull is down half what it mends | 28 / 50 / 90 | 28 hull every 6s |
| **Pulse Laser** | 2.2s | It shoots the nearest ship ahead within reach | 10 / 19 / 33 | 10 damage every 2.2s · reach 110 |
| **Mine Layer** | 6s | It drops a mine when somebody is within 160 behind | 34 / 62 / 109 | 34 damage every 6s |
| **Missile Rack** | 6s | It hits the nearest ship ahead within reach, down any road | 48 / 86 / 150 | 48 damage every 6s · reach 238 |
| **EMP** | 9s | It hits every ship within reach, empties their shields and takes 60% of their abilities' charge | 21 / 38 / 66 | 21 damage to all nearby every 9s · reach 100 |
| **Bounty Hook** | 2.2s | It shoots the nearest ship ahead within reach | 10 / 19 / 33 | 10 damage every 2.2s · reach 100 |
| **Shock Lance** | 5s | It shocks the nearest ship ahead within reach | 14 / 24 / 42 | 14 damage every 5s · reach 90; the ship it hits runs wide at its next tight corner |

Every weapon hit that gets past the shield to the hull also slows the ship it lands on by 20% for 1s (a Forge set's scorch is the stronger of the two, and lands on a shield too), and gives the ship that landed it +30% top speed for as long.
<!-- /table:abilities -->

Weapons shoot **forwards**, mines catch what is **behind**. A gunship has to
be near somebody to matter; a leader with mines punishes whoever is chasing.

## Parts: a type, a faction, stars and sets

A ship is a row of **slots** — three to start, nine at most, the rest earned
(see _Experience_) — and a part in each. Thirty-six parts. **Every part is two things**: a **type**, which says what
it does and gives it its colour, and a **faction**, which says who built it
and gives it its shape. Six types by six factions is thirty-six: one part in
every square. The sixth type is navigation, and it is under _The route_.

|             | ⬢ Helix      | ▲ Forge        | ● Aegis      | ◆ Drift       | ⏢ Vault     | ☾ Tempo      |
| ----------- | ------------ | -------------- | ------------ | ------------- | ----------- | ------------ |
| **Drive**   | Afterburner  | Fusion Drive   | Ion Thruster | Torque Coil   | Governor    | Flywheel     |
| **Aero**    | Gyro         | Air Brake      | Winglets     | Ground Effect | Keel        | Trim Vanes   |
| **Bulwark** | Repair Drone | Reactive Armor | Shield Cell  | Hull Plating  | Strongbox   | Crash Cage   |
| **Arms**    | Pulse Laser  | Missile Rack   | EMP          | Mine Layer    | Bounty Hook | Shock Lance  |
| **Tech**    | Capacitor    | Salvage Rig    | Jammer       | Tow Scoop     | Ledger      | Pace Clock   |
| **Nav**     | Race Uplink  | Prospector     | Evasion Plotter | Debris Scanner | Tollgate | Racing Line  |

**Every faction has the same tier shape**: three parts at tier one, two at
tier two, one at tier three — so no set is dearer to collect than another,
and every faction has a cheap part that adds pace. (Until 2026-12-15 Helix
had no cheap pace part and Forge was the dearest set: Gyro, Salvage Rig and
Prospector went down to tier one and Reactive Armor to tier two, with their
numbers as they were.)

**Vault and Tempo** (2026-12-15, the owner: _increase variety of build
options, strategies, factions_) each open a way to play the first four do
not, and each of their parts does a job no part before them did:

- **Vault — money held is power later.** Its set locks some of every race's
  pay in a **vault** that pays it back with more when the stage ends — if the
  ship is still in the season then: the vault is a bet on surviving the cut,
  and it takes nothing in the final stage. And what a Vault ship holds, in
  hand and in the vault, is pace: **+3% top speed for every 10 credits held
  as the race starts** — +4% with four (up to 40 counted). Its parts are honest and a little
  slow for their price, and pay in other ways: the Governor's reserve is top
  speed **on the last lap**; the Keel makes money held into pace on its own;
  a Strongbox pays for every wreck the ship suffers, a Bounty Hook (a light
  laser) for every wreck it causes, a Tollgate for places made up from the
  grid; a Ledger hands over experience after every race.
- **Tempo — momentum.** Clean running builds **momentum**, to full in 6
  seconds — about half a lap — and full momentum is top speed. **A wide or
  a wreck empties it; a hit that reaches the hull takes 30% of it.** So a Tempo ship is the
  fastest on the circuit left alone and an ordinary one harassed — which gives
  weapons and Forge a ship worth shooting, and shields a reason to fly with
  it (a hit the shield soaks costs nothing). Its parts protect the run: the
  Flywheel is momentum of its own, Trim Vanes keep some through a wide, a
  Pace Clock starts the race with it built, a Crash Cage braces for the first
  wrecks of a race, a Racing Line builds it faster — and the **Shock Lance**,
  a light weapon that also keeps some of its own ship's momentum through a
  wide, **sends the ship it hits wide at its next tight corner**: the one
  thing that breaks another Tempo ship's run.

The film flags both (_MOMENTUM_ at full, _VAULT_ while money adds pace), the
stage draws a ring for each under the ship, and the debrief says them: _Built
to full momentum by lap 2; lost it twice_, _Ran on money: +3% top speed all
race from what you hold, +4% on the last lap_.

**Everything that gives speaks one language.** A part at each of its stars,
each level of a set, every augment and every hull gives an `Effect`
(`sim/effect.ts`): a handful of named fields, each of which says once, in
`COMBINE`, how it meets the same field from elsewhere — stats and the tow add,
a multiplier multiplies, a chance takes the best, a switch stays on, and a
strength (surge, scorch, sling) travels with its own duration. `statsOf` folds
everything aboard by that one table: parts slot by slot, then sets, then
augments. Nothing that gives carries a sentence: every card, chip, set line,
augment and hull is written from its numbers by `sim/describe.ts`, so the
words cannot disagree with them, and a set may have as many levels as
`SET_SIZES` has sizes.

**A set is a faction, and only a faction.** Two of one pay, four of one pay
more, and **six — the whole faction — pay a rule a ship is built round**; a set
counts each part once whatever its stars. The four-piece bonus replaces the
two-piece one; **the six comes on top of the four** (`SET_ADDS`), so what a
six says on a card is its rule and nothing else. **Because a faction makes exactly one part
of each type, a set is never four of the same thing**: it is an engine and a
wing and a gun and a gadget that were built to work together.

There used to be a second kind of set — two and four of a *type*: four
weapons, four drives. The owner bought four weapons to finish one and said
what was wrong with it: _we don't want it to always be "go all in on
weapons / engines"; we want it to encourage pairing engine, shield, utility —
not necessarily super strict, but on average._ So it is gone. A type is what
a part does, and it pays nothing for being repeated. What the type sets paid
that a build could not do without went to the faction it belongs with:
weapon damage and reach to Forge, reactor and a charged start to Helix.

**Forge and Helix are for any ship** (2026-12-15). Until then a Forge set was
weapon damage and a slow on a hit, and a Helix set a surge when an ability
fired — nothing at all to a ship with no gun or no ability, and the rivals
were told to count them as nothing there. So each set now has a second
half that needs neither: **a Forge set is plating** (+15 Hull, +30 with
four), and **a Helix ship surges on its own after 6 seconds without a
surge**, as well as whenever it fires; Helix's levels charge abilities
faster where they used to add Reactor. (Forge first slowed the ships it
passed, −15% for a second: measured, that was 0.07 ±0.08 and 0.01 ±0.01 of
a place a race to an unarmed ship, at two and four — a ship already passed
is behind — and it was taken out again.) Measured (`arena:worth`, 60
seasons), Helix's two and four are 0.14 ±0.06 and 0.16 ±0.06 of a place a
race each to a ship with no ability; Forge's are under _What has been
measured_.

**A hit is pace for the shooter.** A weapon hit that reaches the hull slows
its target by 20% for a second — and gives the ship that landed it +30% top
speed for as long. Slowing the ship ahead alone was measured to gain the
shooter nothing (it lost the tow of the ship it slowed), and a weapon was
worth a third of a pace part to its owner. With the gain, a Pulse Laser is
worth about as much as an ordinary pace part per credit (Ion Thruster, Gyro).
Most of what a weapon is worth is still what it costs the ships it hits, not
seconds to its own. **And a hit is more of a weapon than a wreck is**
(2026-12-16): every weapon does a quarter less damage than it did (a Pulse
Laser 14 / 25 / 44 to 10 / 19 / 33; the Missile Rack, which lands seldom, a seventh less, 56 / 100 / 175 to 48 / 86 / 150), and the jolt went from
15% and 20% to 20% and 30%. A ship was wrecked about once a race in Club,
nine wrecks in ten by a weapon, and a wreck is three seconds in a race won
by five: the race was the wrecks. It is about 0.6 a race now, and a weapon
is still worth its slot (_What has been measured_).

**A faction's bonus is a rule that ties different kinds of part together.**
This is where one mod is a reason to want another:

<!-- table:sets -->
| Faction | What it is about | 2 of them | 4 of them | 6 of them |
| --- | --- | --- | --- | --- |
| **Helix** | Abilities feed speed | Fired or 6s idle: +10% speed 2s · Charge 15% faster | Fired or 6s idle: +20% speed 2.5s · Charge 60% faster · Start charged | 4-set + surging: charge twice as fast |
| **Forge** | Hits that slow | +15 Hull · Hits slow 25% for 1.5s · +20% weapon damage | +30 Hull · Hits slow 40% for 2.5s · +55% weapon damage | 4-set + weapons go through shields |
| **Aegis** | Shields that pay | +25 Shield · Shield regen ×2 · +3% pace while shielded | +60 Shield · Shield regen ×2 · +8% pace while shielded | 4-set + shield up: hull untouched |
| **Drift** | Passing and the tow | Pass a ship: +12% speed 2s · Tow +50%, reach +25% | Pass a ship: +24% speed 3s · Tow +100%, reach +50% | 4-set + tow holds through corners |
| **Vault** | Money held is power later | +5% speed per 10 ◈ held, to 40 · Vault 2 ◈ a race, ×1.5 at stage end | +7% speed per 10 ◈ held, to 40 · Vault 3 ◈ a race, ×2 at stage end | 4-set + interest uncapped |
| **Tempo** | Momentum from clean running | +12% speed, full momentum in 6s; hull hit −30% · Keeps 60% momentum when wide | +20% speed, full momentum in 6s; hull hit −30% · Keeps 80% momentum when wide | 4-set + momentum carries to next race |
<!-- /table:sets -->

The six's rules have names: Helix's is **Chain**, Forge's **Breach**, Aegis's **Ward**, Drift's **Slipstream**, Vault's **Uncapped** and Tempo's **Carry**.

Forge's six is the answer to Aegis's; a Shock Lance or a pack of guns is the
answer to Tempo's.

**A six is not simply the best build** (measured 2026-12-15 after the
balance pass, `arena:worth` in `arena:report`, 60 seasons, the set bonus
alone in places a race, to a ship that can use it, ± one standard error):

| Faction | to the two  | to the four | to the six  |
| ------- | ----------- | ----------- | ----------- |
| Helix   | 0.04 ±0.15  | 0.46 ±0.14  | 0.77 ±0.10  |
| Forge   | 0.51 ±0.14  | 0.54 ±0.10  | 0.00 ±0.06  |
| Aegis   | 0.57 ±0.09  | 0.45 ±0.06  | 0.08 ±0.04  |
| Drift   | 0.42 ±0.12  | 0.54 ±0.07  | −0.05 ±0.03 |
| Vault   | 0.01 ±0.03  | −0.01 ±0.02 | −0.05 ±0.02 |
| Tempo   | 0.38 ±0.07  | 0.09 ±0.05  | −0.03 ±0.01 |

Eight slots of sets, the best of each layout: a six and a two is at most 1.84
(Helix six, Aegis two), four and four 2.07 (Forge, Aegis), four, two and two
2.04 (Forge four, Aegis and Drift twos). Only Helix's six is worth more than
its four was; Forge's, Aegis's and Drift's are situational — a shielded
target, a hit taken with the shield up, a ship ahead in a corner — and a
full field gives them little. Vault and Tempo measure their money and their
carried momentum not at all: one race cannot see the next. Vault's sets are
paid in credits, which this table does not count: by the rule of thumb that
+1 credit a race is worth about 0.46 of a place a race, the two (+1 a race
net, a stage late) is about 0.46 and the four (+3) about 1.4 — if the ship
survives to spend it. A rival that holds Vault often does not: the Vault
works is cut at race eight in about half the seasons it is drawn for, and
finishes last of the twelve on average (6.89).

So a Pulse Laser is a weapon — and with one more Helix part aboard it is also
a speed boost every 2.2 seconds it has something to shoot at. A Shield Cell is
defence — and in an Aegis ship it is what makes the ship quick.

Four parts of a faction is four of its six, so there are always two types a
set of four can do without; and nine slots is two factions of four with one
over, or one of four and two of two — or **a whole faction and a two, with
one over**: the six is the one set that is every type, a ship built round one
house. That is the "on average", and its one exception.

**One copy is a mod. A star takes three spares.** The owner, 2026-12-14,
after playing the build in which three alike were needed before anything went
onto the ship:

> Requiring 3 copies to add something to the ship was not my intention and
> felt bad. A single copy can immediately go onto the ship, and should auto
> slot if there's a free slot. Upgrading is where we want to think about some
> kind of "need multiple" mechanic, so that you have to "hold" some things on
> the bench. Increase starting bench size to 5.

Earlier the same day the owner had said _bench slots are meaningless right
now, because purchased mods immediately apply; we need 3 matching to "apply",
meaning you need 2 bench slots taken up while you wait to get the third_ —
and that was built as written: nothing worked until there were three. **The
reading taken now** is that the waiting was always meant for the *upgrade*:
the first copy works, and it is the star that makes a racer hold things on
the bench. So (`garage.ts`; `KIT = 3` is spares to a star):

- **What the shop sells is one copy of a part**, for 2, 3 or 4 credits by
  tier.
- **The first copy of a part is the mod**, one star. It goes **straight onto
  the ship, into the first free slot**, and races. With every slot taken it
  stands on the bench; with the bench full too it is refused — _no room_.
- **A copy of a mod the racer already has is a spare.** It waits on the
  bench, a place each, and does nothing while it waits: no stats, no set.
- **The third spare is the star.** All three fold into the mod, wherever it
  is — on the ship or on the bench — and their places come back: ★ → ★★, and
  three more → ★★★. Seven copies in all is three stars (`COPIES_FOR` is 1, 4,
  7). **Buying the third needs no free place**, because it gives two back.
- **So an upgrade in progress holds two places on the bench**, and that is
  what the bench is for: how long it is says how many stars a racer can be
  working toward at once.
- **A spare with no room is refused** — unless it is the third.
- **A mod with three stars is not dealt.** Another copy of it could not be
  bought, so the shop leaves it out of the window and deals from the rest of
  its tier. A copy still standing in a window dealt before the last star was
  made is refused as _already at three stars_ — said before anything about
  money, because it is the one refusal saving up would not change.
- **A refusal for room is never for good.** Letting go of any one thing on
  the bench — a spare, for what it cost, or a mod — is always enough to take
  the copy that was refused.
- **A spare sells for what it cost.** Waiting for a third that never comes
  loses nothing but the place it stood in. **A mod sells for what its copies
  cost, less 1** — and any spares of it that were waiting go with it, each
  for what it cost: a spare is a spare of something.
- **A copy that is given** — a dash reward — goes by the same rule: it fits,
  or waits as a spare, or is the third and adds the star; and with nowhere
  to go, or every star already, it is paid as the credits it would have cost.

**The bench** is along the bottom of the garage: **five places to start
with** — the owner's number — **and six at most**, which is what the deck of
the narrowest phone holds at 44 px a place. Two kinds of thing stand on it, a
place each: a mod that is not fitted, and a spare that is waiting. Nothing on
it races. Five places is two stars in progress and one place over. Between
races a benched mod can be fitted into a free slot, or swapped with a fitted
one, and a fitted mod can be sent to the bench if there is a place. None of
that costs anything. The sixth place can be bought, for 3 credits — or
unlocked with a level.

**The rivals shop the same way**: see _The rivals_. The first copy of a part
is worth to a rival what the mod does, now; a spare is worth its star, for
every credit still to pay for it, times the chance that the rest of it turns
up in the shops the rival has left to see.

**Experience.** The owner: _we should slowly gain xp that unlocks either a
new ship slot or a new bench slot; start with three bench slots, option to
purchase extra._ (The bench starts at five now, at the owner's word: see
above.) Every race and every pacing lap is worth **2 experience**,
to everybody. Enough of it is a level — 4 for the first, then 6, 8, 10, 12,
14, 16 — and **a level unlocks one thing: another slot on the ship, or
another place on the bench. The racer chooses.** Experience can also be bought, 4 for
6 credits (it was 4 for 4 until 2026-12-16: dearer, so that a ship that
levels by buying is less far ahead of one that only races — _What has been
measured_). **A ship slot cannot be bought any other way**: the old price list
for slots is gone, and what used to be "buy a slot" is "buy the experience
that earns one" — which also earns it for nothing, slowly, if left alone.
Nineteen outings is 38 experience, which is four levels and most of a fifth
without spending a credit.

**A ship has nine slots at most** — it was seven; the owner asked for nine,
_and obviously the cost continues to grow_. So there are seven things to
unlock — six slots and the sixth bench place — and seven levels, each two
experience dearer than the last: all six slots is 54 experience, of which a
season gives 38 for nothing. A bench place bought with credits is one a
level can no longer be spent on, and once everything is unlocked, experience
stops counting. **A level is never left with nothing to open**: when a level
is waiting and the last bench place is all there is left for it, the level
pays for the place and the credits are kept; an Extra Bay is not offered for
a slot a waiting level already opens; and experience toward a level that can
no longer come is dropped.

**Stars.** One copy is the mod at one star, four are two stars and seven
three. A star is roughly 1.8× the mod. The cost column below is one copy: a
mod at two stars is four times it, and at three stars seven times.

<!-- table:parts -->
| Part | Type | Faction | Tier | A copy | ★ | ★★ | ★★★ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Ion Thruster** | Drive | Aegis | 1 | ◈ 2 | +15 Speed | +28 Speed | +50 Speed |
| **Torque Coil** | Drive | Drift | 1 | ◈ 2 | +15 Accel | +28 Accel | +50 Accel |
| **Afterburner** | Drive | Helix | 2 | ◈ 3 | +6 Speed · Burns +20% speed 1.2s every 8s | +11 Speed · Burns +20% speed 1.8s every 8s | +20 Speed · Burns +20% speed 2.8s every 8s |
| **Fusion Drive** | Drive | Forge | 3 | ◈ 4 | +22 Speed · +16 Accel | +40 Speed · +28 Accel | +72 Speed · +50 Accel |
| **Governor** | Drive | Vault | 1 | ◈ 2 | +16 Speed · +4% speed, last lap | +29 Speed · +6% speed, last lap | +52 Speed · +10% speed, last lap |
| **Flywheel** | Drive | Tempo | 1 | ◈ 2 | +12 Speed · +5% speed, full momentum in 6s; hull hit −30% | +22 Speed · +9% speed, full momentum in 6s; hull hit −30% | +40 Speed · +15% speed, full momentum in 6s; hull hit −30% |
| **Winglets** | Aero | Aegis | 1 | ◈ 2 | +13 Grip | +24 Grip | +45 Grip |
| **Air Brake** | Aero | Forge | 1 | ◈ 2 | +6 Grip · Brakes 24% harder | +11 Grip · Brakes 44% harder | +20 Grip · Brakes 72% harder |
| **Gyro** | Aero | Helix | 1 | ◈ 2 | +6 Grip · Runs wide 50% less | +12 Grip · Runs wide 75% less | +24 Grip · Your ship never runs wide |
| **Ground Effect** | Aero | Drift | 3 | ◈ 4 | +8 Speed · +20 Grip | +14 Speed · +36 Grip | +26 Speed · +66 Grip |
| **Keel** | Aero | Vault | 1 | ◈ 2 | +10 Grip · +1% speed per 10 ◈ held, to 40 | +18 Grip · +2% speed per 10 ◈ held, to 40 | +34 Grip · +3% speed per 10 ◈ held, to 40 |
| **Trim Vanes** | Aero | Tempo | 1 | ◈ 2 | +11 Grip · Keeps 40% momentum when wide | +20 Grip · Keeps 60% momentum when wide | +37 Grip · Keeps 80% momentum when wide |
| **Hull Plating** | Bulwark | Drift | 1 | ◈ 2 | +55 Hull | +100 Hull | +180 Hull |
| **Shield Cell** | Bulwark | Aegis | 1 | ◈ 2 | +55 Shield | +100 Shield | +180 Shield |
| **Repair Drone** | Bulwark | Helix | 2 | ◈ 3 | +20 Hull · Mends 28 hull every 6s | +36 Hull · Mends 50 hull every 6s | +66 Hull · Mends 90 hull every 6s |
| **Reactive Armor** | Bulwark | Forge | 2 | ◈ 3 | +60 Hull · Throws back 40% of weapon damage | +110 Hull · Throws back 60% of weapon damage | +200 Hull · Throws back 90% of weapon damage |
| **Strongbox** | Bulwark | Vault | 1 | ◈ 2 | +40 Hull · +2 ◈ per wreck suffered | +72 Hull · +3 ◈ per wreck suffered | +130 Hull · +4 ◈ per wreck suffered |
| **Crash Cage** | Bulwark | Tempo | 2 | ◈ 3 | +50 Hull · First wreck keeps momentum | +90 Hull · 2 wrecks keep momentum | +160 Hull · 3 wrecks keep momentum |
| **Pulse Laser** | Arms | Helix | 1 | ◈ 2 | 10 damage every 2.2s · reach 110 · Hull hit: it −20%, you +30% for 1s | 19 damage every 2.2s · reach 110 · Hull hit: it −20%, you +30% for 1s | 33 damage every 2.2s · reach 110 · Hull hit: it −20%, you +30% for 1s |
| **Mine Layer** | Arms | Drift | 2 | ◈ 3 | +8 Speed · Mine: 34 damage every 6s · Hull hit: it −20%, you +30% for 1s | +14 Speed · Mine: 62 damage every 6s · Hull hit: it −20%, you +30% for 1s | +26 Speed · Mine: 109 damage every 6s · Hull hit: it −20%, you +30% for 1s |
| **Missile Rack** | Arms | Forge | 2 | ◈ 3 | 48 damage every 6s · reach 238 · Hull hit: it −20%, you +30% for 1s | 86 damage every 6s · reach 238 · Hull hit: it −20%, you +30% for 1s | 150 damage every 6s · reach 238 · Hull hit: it −20%, you +30% for 1s |
| **EMP** | Arms | Aegis | 3 | ◈ 4 | 21 damage to all within 100 every 9s · Hull hit: it −20%, you +30% for 1s | 38 damage to all within 100 every 9s · Hull hit: it −20%, you +30% for 1s | 66 damage to all within 100 every 9s · Hull hit: it −20%, you +30% for 1s |
| **Bounty Hook** | Arms | Vault | 2 | ◈ 3 | 10 damage every 2.2s · reach 100 · Hull hit: it −20%, you +30% for 1s · +2 ◈ per wreck caused | 19 damage every 2.2s · reach 100 · Hull hit: it −20%, you +30% for 1s · +3 ◈ per wreck caused | 33 damage every 2.2s · reach 100 · Hull hit: it −20%, you +30% for 1s · +4 ◈ per wreck caused |
| **Shock Lance** | Arms | Tempo | 2 | ◈ 3 | 14 dmg + forces a wide, every 5s · Hull hit: it −20%, you +30% for 1s · Keeps 30% momentum when wide | 24 dmg + forces a wide, every 5s · Hull hit: it −20%, you +30% for 1s · Keeps 45% momentum when wide | 42 dmg + forces a wide, every 5s · Hull hit: it −20%, you +30% for 1s · Keeps 60% momentum when wide |
| **Capacitor** | Tech | Helix | 1 | ◈ 2 | +8 Accel · +25 Reactor | +14 Accel · +45 Reactor | +26 Accel · +80 Reactor |
| **Tow Scoop** | Tech | Drift | 2 | ◈ 3 | +8 Accel · Tow +100%, reach +50% | +14 Accel · Tow +160%, reach +80% | +26 Accel · Tow +240%, reach +120% |
| **Jammer** | Tech | Aegis | 2 | ◈ 3 | +20 Shield · +12 Reactor · 35% of shots at it miss | +36 Shield · +22 Reactor · 50% of shots at it miss | +64 Shield · +40 Reactor · 70% of shots at it miss |
| **Salvage Rig** | Tech | Forge | 1 | ◈ 2 | +8 Accel · +1 ◈ after every race | +14 Accel · +2 ◈ after every race | +26 Accel · +3 ◈ after every race |
| **Ledger** | Tech | Vault | 2 | ◈ 3 | +8 Accel · +1 XP a race | +14 Accel · +2 XP a race | +26 Accel · +3 XP a race |
| **Pace Clock** | Tech | Tempo | 1 | ◈ 2 | +8 Accel · Starts with 50% momentum | +14 Accel · Starts with 75% momentum | +26 Accel · Starts with 100% momentum |
| **Debris Scanner** | Nav | Drift | 1 | ◈ 2 | +6 Grip · Threads 40% of debris fields | +11 Grip · Threads 60% of debris fields | +20 Grip · Threads 80% of debris fields |
| **Race Uplink** | Nav | Helix | 3 | ◈ 4 | +18 Speed · +20 Reactor · Shows rivals' roads · simulates the race | +32 Speed · +36 Reactor · Shows rivals' roads · simulates the race | +58 Speed · +64 Reactor · Shows rivals' roads · simulates the race |
| **Evasion Plotter** | Nav | Aegis | 2 | ◈ 3 | +30 Hull · 18% of all enemy fire misses | +55 Hull · 28% of all enemy fire misses | +100 Hull · 42% of all enemy fire misses |
| **Prospector** | Nav | Forge | 1 | ◈ 2 | +30 Hull · Outings give ×1.5 · salvage pays double | +55 Hull · Outings give ×1.75 · salvage pays double | +100 Hull · Outings give ×2 · salvage pays double |
| **Tollgate** | Nav | Vault | 3 | ◈ 4 | +20 Speed · +1 ◈ per 3 places gained | +36 Speed · +1 ◈ per 2 places gained | +64 Speed · +1 ◈ per place gained |
| **Racing Line** | Nav | Tempo | 3 | ◈ 4 | +20 Speed · Momentum builds 50% faster | +36 Speed · Momentum builds 80% faster | +64 Speed · Momentum builds 120% faster |

A navigation part (type Nav) also lets its racer choose the road at every fork. A star takes 3 more copies: ★ is 1, ★★ 4, ★★★ 7.
<!-- /table:parts -->

## Augments

**At the end of each stage but the last, everyone still in is offered three
augments and takes one.** It is kept for the rest of the season. Three stage
ends — after races four, eight and twelve — so at most three augments.
A part is something bought and sold; an augment is something that happens to a
racer, and it is where a build gets its odd corner.

<!-- table:augments -->
| Augment | Kind | What it does |
| --- | --- | --- |
| **Overtuned** | ship | +18 Speed. |
| **Launch Control** | ship | +12 Accel. |
| **Downforce** | ship | +10 Grip. |
| **Reinforced** | ship | +45 Hull. |
| **Deflectors** | ship | +50 Shield. |
| **Overclock** | ship | +35 Reactor. |
| **Sponsor** | money | +2 ◈ after every race. |
| **Windfall** | money | +10 ◈, now. |
| **Extra Bay** | money | One more slot, now, for nothing. |
| **Banker** | money | Interest can pay up to 3 more a race. |
| **Dealer** | money | The first reroll in every shop is free. |
| **Clean Air** | rule | Debris fields do nothing to your ship. |
| **Second Wind** | rule | Your wrecks last 70% as long. |
| **Steady Hands** | rule | Your ship never runs wide. |
| **Slipstreamer** | rule | Tow 100% stronger, reaching 50% further. |
| **Keystone** | build | Whichever set you hold most of counts 2 more parts. |
| **Reserves** | build | Mods on the bench count toward their sets (their stats stay on the bench). |
| **Hot Restart** | rule | After a wreck, your ship restarts at full speed. |
| **Underdog** | rule | +12% top speed while in the back half of the field. |
| **Supply Line** | money | A free copy of the mod nearest its next star, now and at every stage end. |
| **Scholar** | money | +2 experience after every race. |
| **Strongroom** | build | 2 ◈ of every race's pay go into the vault, which pays back ×2 at each stage end — not in the final stage, and not to a ship that is cut. |
| **Cadence** | build | Momentum: up to +5% top speed, built over 6s of clean running; a wide or a wreck loses it, a hull hit takes 30% of it. The momentum a race ends with starts the next. |
| **Helix Emblem** | emblem | Counts as one more Helix part toward its set. |
| **Forge Emblem** | emblem | Counts as one more Forge part toward its set. |
| **Aegis Emblem** | emblem | Counts as one more Aegis part toward its set. |
| **Drift Emblem** | emblem | Counts as one more Drift part toward its set. |
| **Vault Emblem** | emblem | Counts as one more Vault part toward its set. |
| **Tempo Emblem** | emblem | Counts as one more Tempo part toward its set. |
| **Slipstream** | hull | Tow 80% stronger, reaching 40% further. |
| **Shielded** | hull | +35 Shield. |
| **Plated** | hull | +32 Hull. |
<!-- /table:augments -->

**Twenty-three, and six emblems** (fifteen until 2026-12-15). The eight that
came then are the ones a ship is built around or a season is played around:

- **Keystone** makes the set the ship is furthest into two parts nearer —
  always the next step of it, whatever its count. A set of three is a set of
  five with it, so it is the augment for the ship that has a faction already.
  (One more was worth 0.10 places a race: half the time it reached nothing.)
- **Reserves** puts the bench in the set: a mod on the bench counts toward its
  faction, though its stats and its type stay there. A ship can fly its best
  six parts and keep a set half-built beside them.
- **Strongroom** is a vault without a Vault part, and on top of a Vault set's:
  the Vault build's bet, taken by anybody. **Cadence** is Tempo's: a small
  momentum of its own and the Tempo six's rule, that a race ends where the
  next begins.
- **Supply Line** sends a copy of the mod nearest its next star — the one with
  the most spares waiting, then the dearest — the moment it is taken and at
  every stage end after: a season where holding a mod one short of a star pays.
  **Scholar** is experience, so slots, sooner.
- **Hot Restart** and **Underdog** are for the ship that is behind: a wreck
  costs the stall and not the climb back up to speed, and a ship in the back
  half of the field is quicker for being there (the back half of whatever
  field is left: sixth of ten, fifth of seven, third of four).

**What each is worth**, measured with `npm run arena:worth` (an augment that
acts in a race, against the same race without it, in a full field) and
`npm run arena:worth -- --season` (every augment, money ones too: the seat
takes it at its first offer, against the same season taking nothing then; see
_What has been measured_). **None is worth more than about twice the median
augment**: over a season the median is 0.30 places a race, and the most any
is worth is Extra Bay's 0.71 ± 0.11 — twice the median and a standard error.
`tests/arena/augment-worth.test.ts` holds the table and the bound. To get
there four were cut on 2026-12-15: Downforce +18 Grip to +10 and Launch
Control +22 Accel to +12 (in a race they had been worth 1.41 and 1.04 places,
four and three times the median), Reinforced +70 Hull to +45 and Second Wind
from wrecks half as long to 70% as long (over a season, 0.75 and 0.87 places a
race, two and a half and three times it).

**What is cheap**, measured the same way: Reserves, Banker, Strongroom and
the Forge, Tempo and Vault emblems are worth nothing to a seat that shops as
A bit of everything — it has no use for a bench set, a vault or a Tempo ship.
To the builder of the house they are for, they are worth something (see
_What has been measured_); they are offered to everybody. Strongroom is cheap
even to a Vault builder, and paying it back ×3 instead of ×2 did not change
that (0.05 ± 0.09 places a race to a Vault seat, 0.04 ± 0.10 to the
allrounder), so it stays at ×2 and is an open call.

The offer is three different augments, none already held, drawn from the
season's seed. A ship already at nine slots is not offered Extra Bay. Rivals
take one too — the one worth most to the ship they have, by the same sums that
pick their parts (see _The rivals_) — and theirs show when they are tapped in
the standings. **A racer's hull is carried as its first augment**, of a kind
of its own that is never dealt: see _The hull_.

## The money

**Everything a racer is given is one shape**, a grant (`sim/grant.ts`): lines,
each one thing given — credits, points, experience, a copy of a part, a slot, a
free reroll — how much, and what gave it, by name. A race's pay, a solo run's
prize, a dash reward and what an augment hands over when it is taken are all
grants, and all are handed over by one function (`applyGrant`), which is also
what counts every credit a racer ends up with as earned — a copy of a part
paid out for want of room included.

<!-- table:money -->
| What | How much |
| --- | --- |
| Credits to start a season | ◈ 6 |
| Paid to everybody who starts a race | ◈ 6 |
| On top, by place (1st, 2nd, …) | 2, 1, 1, 0, 0, 0, 0, 0, 0, 0 |
| Interest | ◈ 1 for every 5 held as a race starts, up to 3 |
| A copy of a part, by tier | tier 1: ◈ 2, tier 2: ◈ 3, tier 3: ◈ 4 |
| A mod at ★★ / ★★★, in all | ◈ 8 / 14, ◈ 12 / 21, ◈ 16 / 28 |
| A reroll of the shop | ◈ 1, 5 cards |
| Selling a mod | what its copies cost, less 1; a spare sells for what it cost |
| Experience | 2 a race; 4 for ◈ 6 |
| Experience for each slot after the first three | 4, 6, 8, 10, 12, 14, 16 |
| Slots | 3 to start, 9 at most |
| The bench | 5 places to start, 6 at most; one more for ◈ 3 |
| A solo run pays, by place | 5, 4, 3, 2, 1 |
| A simulation (with a Race Uplink) | ◈ 1 |
| Championship points, by place | 12, 10, 8, 7, 6, 5, 4, 3, 2, 1 |
<!-- /table:money -->

The shop shows five offers. A bigger ship sees better ones: **a ship of three
slots is offered the first tier and nothing else**, so the six credits a
season starts with are three parts for three slots; with four slots 34% of
offers are second-tier and 8% third; with nine, 38% and 44%. Every tier is in
the window of every ship of four slots or more, so **no spare waits for a
copy the shop cannot deal** — but for a dearer copy won in a dash by a ship
still at three slots, whose shop will not match it until the fourth.

<!-- table:shop-odds -->
| Slots | Tier 1 | Tier 2 | Tier 3 |
| --- | --- | --- | --- |
| 3 | 100% | 0% | 0% |
| 4 | 58% | 34% | 8% |
| 5 | 46% | 38% | 16% |
| 6 | 36% | 40% | 24% |
| 7 | 28% | 40% | 32% |
| 8 | 22% | 40% | 38% |
| 9 | 18% | 38% | 44% |
<!-- /table:shop-odds -->

Three things pull on every credit, and that is the game between races: **spend
it now** on a part that makes the next race better, **bank it** for interest,
or **buy experience** so the ship is bigger sooner than it would be anyway. A
season earns about a hundred and fifty credits. Nine mods are about
twenty-five of them and the experience to carry nine about twenty-five (it was
about twenty when experience was four credits); the rest
is stars, at six to twelve credits each and the rerolls it takes to find the
spares — a rival ends a season on sixteen stars across nine mods, two or
three of them at three. Nobody gets everything.

**What things cost was measured, not guessed** — a one-star mod is one copy
now instead of three, so the price of a copy had to move. Each row is the
same 200 seasons (seeds 1000 to 1576881, Club, `npm run arena:sweep`), and
says what a rival takes to the grid:

| A copy costs | Bare on pacing lap 1 | Mods on lap 1 | Race 1: mods / stars | Race 16: mods / stars | Mods at ★★★, race 16 | Credits at the end | Race-1 winner takes the title | Stage-1 leader does |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1, 2, 3 | 0% | 2.81 | 5.87 / 6.32 | 9.00 / 19.24 | 4.43 | 9.7 | 16% ±3 | 24% ±3 |
| **2, 3, 4** | 0% | 2.73 | 5.33 / 5.61 | 9.00 / 16.07 | 2.71 | 8.9 | 18% ±3 | 32% ±3 |
| 2, 3, 5 | 0% | 2.73 | 5.29 / 5.58 | 9.00 / 15.38 | 2.28 | 8.8 | 23% ±3 | 30% ±3 |
| 3, 4, 5 | 0.1% | 1.94 | 4.85 / 4.98 | 9.00 / 13.72 | 1.48 | 9.0 | 23% ±3 | 36% ±3 |

On the game the owner played (three alike to a mod), 87% of rivals were on a
bare hull on the first pacing lap and they came to race one with 3.5 mods;
the race-one winner took the title 24% of the time and the stage-one leader
43%. Every price here ends that: nobody is bare, anywhere. **Two, three, four
is the one chosen**: it is inside every band it was asked to meet — fifteen
to nineteen stars at the end, under fifteen credits unspent, the snowball no
worse than it was — and six credits is exactly three first-tier parts for
three slots. **One, two, three is the other candidate**, and the stage-one
leader's 24% is the best number in the table (9 ±4 points under two, three,
four, season against the same season); but it puts a rival on 19 stars with
four or five mods at three, and "nobody gets everything" stops being true.
Dearer than two, three, four and the stars thin out.

**No price puts "about three mods" on the grid for race one.** Three pacing
laps are three payouts and six experience, which is the first level for
nothing: a ship is offered a fourth slot before race one whatever a part
costs, and a one-star mod is the best thing a credit buys. Five mods at race
one is what the game had before three alike were needed ("a rival came to
race one with five").

**Two spares to a star, instead of three**, on the same seasons at two, three,
four: 21.9 stars at race sixteen, six of nine mods at three stars, and the
race-one winner and stage-one leader take the title 29% and 44% of the time
(+10 ±4 and +12 ±5 points). Three stars are reachable at three spares — 2.7
mods a finalist — so it stays three.

**The opening shop was re-measured too** (it had been set on a number that
was wrong: see _What has been measured_). With second-tier parts in a
three-slot ship's window — 72/28, 85/15, or 60/32/8 — the race-one winner's
title share moves by +3 ±4, −2 ±3 and +7 ±4 points and the stage-one
leader's by −4 ±4, −5 ±5 and −2 ±5: noise. What moves is the first lap: 2.7
mods a rival on first-tier-only against 2.4, 2.5 and 2.2. So first-tier-only
stays, for the reason that the first shop fills the ship.

**Navigation is not on this list any more: it is a part, and what it costs is
the slot.**

**The cut is the risk that makes saving a decision.** It does not care why a
racer is last.

**Winning is for points, not money.** The prize was 4 / 3 / 2 / 1 on a base of
5, which sent the winner home with eighty per cent more to spend than the back
of the field, and the owner felt it as winning buying winning. It is 2 / 1 / 1
on a base of 6: a third more at most. Measured over 400 seasons, the champion
earned 31% more credits a race than the racer who came last under the old
prizes and **14%** under these. The garage shows what the next race will pay
whatever happens in it, next to the credits, so a plan can be made in advance.

## The rivals

Nine a season, drawn from twelve, and each of them is somebody. They shop by
the rules the player does, from shops of their own, on the same income, and
**they shop first**: their ships can be looked at before the player buys
anything. Tapping a racer in the standings shows what they carry.

| Rival         | Style         | Hull    | Known by (its signature)                    | Money    | Nerve |
| ------------- | ------------- | ------- | ------------------------------------------- | -------- | ----- |
| Juno Kest     | Flat out      | Needle  | Ion Thruster · Torque Coil · Fusion Drive   | spender  | 0.25  |
| Orrin Vale    | Drift works   | Needle  | Torque Coil · Debris Scanner · Tow Scoop    | roller   | 0.20  |
| Cass Delune   | Helix works   | Needle  | Pulse Laser · Gyro · Afterburner            | roller   | 0.18  |
| Lio Sendra    | Tempo works   | Needle  | Flywheel · Trim Vanes · Crash Cage          | spender  | 0.15  |
| Ilsa Crane    | Late braker   | Lantern | Air Brake · Winglets · Ground Effect        | leveller | 0.10  |
| Thessa Kyre   | Aegis works   | Lantern | Shield Cell · Ion Thruster · EMP            | saver    | 0.08  |
| Mott Rell     | Reactor build | Lantern | Capacitor · Afterburner · Repair Drone      | leveller | 0.15  |
| Wren Halloway | the wildcard  | Lantern | whichever house the season deals her        |          |       |
| Vex Ardo      | Gunship       | Anvil   | Pulse Laser · Missile Rack · EMP            | roller   | 0.30  |
| Nyx Tarrow    | Forge works   | Anvil   | Air Brake · Missile Rack · Fusion Drive     | spender  | 0.22  |
| Sable Rook    | Unbreakable   | Anvil   | Hull Plating · Shield Cell · Repair Drone   | saver    | 0.05  |
| Pell Garrow   | Vault works   | Anvil   | Keel · Strongbox · Governor                 | spender  | 0.10  |

**A season draws nine of the twelve** (`fieldOf` in `season.ts`), from the
season's seed and dice of its own: one of each hull's four sits the season
out, so the grid is always **three of each hull**. The same seed is the same
nine, in roster order. Every one of the twelve flies about three seasons in
four. The new-season sheet shows the nine that season will race, before Start.

**The wildcard** builds a house — one of the six factions — that is dealt
each season: one that none of the other eight drawn builds, so a season with
no Helix works on its grid may have Wren Halloway building Helix instead.
Only when every house is on the grid already does she share one. She is the
house's builder in every way that season (signature, money, nerve), and the
garage's rival panel says so: _A different house every season: this one,
Helix works._

Three joined on 2026-12-15, when the factions became six and the field had
no Vault or Tempo builder: Pell Garrow, Lio Sendra and Wren Halloway. Each has
a livery of its own at least 0.153 OKLab from every other rival's (the
nearest pair of the first nine are 0.130 apart) and at least 0.188 from every
paint the player can choose.

### A rival manages a ship

Until 2026-12-14 a rival shopped by weights: a lean for each type of part, a
count of rerolls, a rule for when to want a navigator. It left a third of its
money on the table, never sold or swapped a mod, and a script that valued each
offer by lap seconds per credit took a third of the titles off it
(`audit-ai-balance.md`; 27% once the audit's bugs were fixed). Now
(`src/arena/sim/brain.ts`):

- **It values what the shop offers by what it would do**, in seconds a race,
  for each credit. The seconds are the sim's own lap estimate for the circuit
  the next race is on — with the thing, less without — plus, for what a lap
  does not show, `RIVAL_WORTH` in `tuning.ts`: **the table `npm run
  arena:worth` measures**, in seconds a race gained by the ship that carries
  the thing. When a part is retuned the tool is run and the table restated.
- **The first copy of a part is a mod, and is worth what the mod does, now**:
  into a free slot; or in place of a weaker mod; or, marked down, for a slot
  the ship does not have yet (and marked down again for every mod already on
  the bench waiting for one).
- **A copy of a mod it has is a spare, and is worth its star** — for every
  credit still to pay for that star, times **the chance the rest of it is
  ever found**: worked out from the shop's own odds for a ship its size, over
  the shops it has left to see (the rerolls it allows itself today, and a
  shop and its rerolls for every visit to come). And marked down once more
  when it is the first of the three, for the two bench places the upgrade
  will hold while it waits. So a rival starts a third-tier star late in the
  season, when its shop is nearly half third-tier, and does not start a
  first-tier one then.
- **What a credit has to buy to be spent is one number** (`RIVAL_BRAIN.bar`,
  0.05 seconds a race a credit) — and for a rival that spends down it falls
  away over its last three visits to nothing, because a credit kept past the
  end bought nothing.
- **It rerolls while it has money and something to find**, up to its league's
  limit, and not by a count of one or two — and on its last visit for as long
  as the money lasts.
- **It spends down before the end.** In the last two visits it keeps nothing
  back and starts no star on the strength of one spare in the window, and in
  the last it buys no spare that cannot be a star that day.
- **It sells and swaps.** A mod that would make the ship better than its
  weakest one goes on in its place, and the one that came off is sold once the
  ship has every slot. Spares that will never be a star — toward one worth
  nothing to the ship as it is, or, on the last visit, short of a third — are
  sold for what they cost; with the bench full, the spares it values least
  make room for something it values more.
- **Whether it buys experience is its league's** (`LEAGUES.levels`). One copy
  being a mod made this most of what shopping well is: a one-star mod in a
  new slot is the best thing a credit buys.
- **It takes the augment worth most** by the same table, and money by how
  much season is left to spend it in. (It used to score every rule-bending
  augment a flat 1.1, so Second Wind — the third best — was nearly never
  taken, and to take money by the calendar.)
- **It wants a navigator in time**, and gives up nothing on the road for money
  it is not spending: see _The route_.

**No race is flown inside a visit to the shop**: everything above is
arithmetic on a lap estimate, which is why nine rivals can do it between two
races on a phone.

**Seconds, not places — and focus.** Two things were measured before either
was believed, each on the same 60 seasons with a pace-per-credit searcher in
the seat (its share of titles; 10% is level):

| The nine rivals value… | Searcher's titles | Its average rank |
| --- | --- | --- |
| a mod by the **places** `arena:worth` gives it (a weapon included) | 33% ±6 | 2.80 |
| a mod by the **seconds** it gains its own ship, everything in the table | 58% ±6 | 2.08 |
| the same, at four tenths | 38% ±6 | 3.27 |
| **only what the lap shows** (and the parts each is known by) | 23% ±6 | 4.22 |

A weapon wins its carrier places by what it costs the ships around it and
gains it no time; a field that buys by places shoots itself slower. And a
rival that wants everything that would help a little collects eight things at
once on a bench with room for five, finishes few of them, and is slower than
one that wants six things badly. So the best-shopping rival buys for its lap —
and **carries a gun because of who it is, not because the sums say to**.

### Each is somebody

A field of nine perfect shoppers is nine of the same ship. What makes a rival
itself is four things, all in `RIVAL_MINDS`:

- **A signature**: three parts it is known by. Each is worth `pride` seconds a
  race to it for every star, on top of whatever it does, and it is never
  swapped out for a part that is not one. The Gunship has guns; the
  Unbreakable has armour.
- **A way with money** (`ECONOMIES`). A _spender_ keeps nothing, ever. A
  _saver_ banks five for the interest until the circuit forks. A _roller_ pays
  for three more rerolls a visit than its league allows (one more, in a
  league that allows none): three-star cheap mods, early. A _leveller_, from the second stage, buys experience a mod before its
  ship is full: a bigger ship, sooner.
- **A temperament, from its own dice.** Each season each rival likes each part
  a little more or less than it should (`misjudge`), the same all season — and
  that alone only changes what it buys first. In a league with a `fancy` (Club)
  it also **believes** some parts are worth what they are not: for every part
  but the three it is known by, so many seconds a race a star, one way or the
  other, drawn from its own dice and kept all season. That goes into what the
  ship is worth to it, so it buys the part, fits it, keeps it and stars it:
  one year the Late braker is fond of a Capacitor and flies one, and thinks
  little of a Gyro and passes it by. A different field every season from the
  same nine, and something on a rival's ship a player can see is a mistake.
- **Nerve.** In the dash a rival is let go in table order and goes for what is
  worth most to it that nobody ahead wants — unless it has the nerve: that
  often (the last column above), if the reward it wants most is one a slower
  ship ahead of it is going for, it goes for it anyway and races them to it.
  If it loses, it has one of what is left. It also brakes later or earlier
  than the ordinary rival (`brakes`). So the dash is no longer nine ships
  politely taking nine different rewards.

**Being somebody costs pace**, because the parts a rival can be told by are
mostly not the parts that make a lap quicker — a weapon gains its carrier
less time than a pace part of its price. That is the trade the leagues are made of, and it is why the rivals
known by drives and wings finish above the ones known by armour and guns. It
will stay so until the weapons and the armour are worth carrying (see _Later_).

**A brain is handed in.** The season sends everybody who is not a person to
the shop through one door (`visitShop` in `season.ts`), once for each thing the
season does, and asks whatever brain it was given: the rivals' own
(`stockBrains`), or any other a tool hands to `newSeason` and `playRound`. The
weights the rivals shopped by before are still there (`shopAs`, as
`stockBrain`), so the two can be flown against each other on the same seasons:
`npm run arena:census -- --set RIVAL_BRAIN.values=0`.

## The leagues

Chosen before a season: **Rookie, Club** (the default) **or Works**
(`LEAGUES` in `tuning.ts`, `SeasonSetup.league`). **A league is how well the
rivals shop — never what they are paid.** Every rival in every league has the
player's income, the player's shop odds and the player's parts; a rival that
was simply given more could not be learned from.

<!-- table:leagues -->
|  | Rookie | Club | Works |
| --- | --- | --- | --- |
| Buys experience (`levels`) | **never** | yes | yes |
| Paid rerolls a visit, at most (`rerolls`) | 1 | 3 | 30 |
| How wrong it is about a part (`misjudge`) | 1.2 | 1 | 0.05 |
| What it wrongly believes a part is worth (`fancy`, seconds a race a star, one standard deviation) | 0 | 0.7 | 0 |
| How much of what a lap does not show it believes (`spread`) | all of it | all of it | 0.3 |
| How far it goes to be itself (`pride`, seconds a race a star) | 0.8 | 0.7 | 0.7 |
| Sells and swaps (`sells`) | no | yes | yes |
| Spends down before the end (`spends`) | no | yes | yes |
| Credits it never spends (`idle`) | 0 | 0 | 0 |
| Wants a navigator from visit (`navFrom`, from 0) | 8 | 2 | 0 |
| Held to a share of its pace (`pace`) | no | no | no |
| Renown multiplied by (`renown`) | 1 | 1.4 | 1.7 |
<!-- /table:leagues -->

A Rookie rival buys from the first shop it sees and looks once more at
most, never sells, banks what it does not spend, and **never buys
experience**: its ship grows as fast as racing grows it — a
sixth slot by race eight, a seventh by the end. A Club rival is a character
who shops properly and **has favourites**: each season it believes a few
parts are worth what they are not, flies them and keeps them, and it believes
everything it has been told about armour and gadgets. A Works rival is the
same character with nothing wrong: it sees every shop it can pay for, has no
favourites, and spends on guns what a Club rival spends on armour — which is
what is hard on a player who builds for pace. The sheet a season starts from
says each of these in a line made from the numbers (`leagueLine` in
`src/arena/ui/setup.ts`); Club's ends "and fly parts they overrate".
**No league has a pace handicap**: the Rookie target was reached by
shopping alone. The table has a place for one (`pace`, and `handicapOf` for
the card to print) because the plan allowed it if shopping could not get
there; it is 1 in all three, and a league that ever sets it below 1 must say
so on its card.

**What separates the leagues was measured, not assumed — twice.** The first
answers (2026-12-14) were that experience was most of it and that believing
the worth table was what separated Club from Works. Measured again on the
code as it is (2026-12-15; seeds 1000 on, with `--set` on `arena:ladder`,
`arena:census` and `arena:sweep`; 100 seasons where it does not say 200), the
first still holds and the second does not:

- **Experience is most of Rookie.** A one-star mod in a new slot is the best
  thing a credit buys, so whether a rival levels is the widest step there is.
  Against Rookie rivals that levelled like the others, the casual buyer
  reaches race nine 23% of the time and the one who also rerolls
  58%; against ones that never do, 74% and 94%. (*Levelling late*
  was tried for Club before that and thrown out: the field stopped being
  level, because a small ship has no room for what a rival is known by *and*
  what makes it quick.)
- **Favourites are the step from Works to Club.** Give the Works rivals
  Club's `fancy` and nothing else and the searcher takes 35% ±4.8 of
  titles from them where it had 13% ±3.4. And it is what made Club a
  middle league: before, a scripted regular was cut at race eight six times
  in ten and the only things that helped it handed the season to the
  searcher. Rookie's handicaps put into a Club without favourites one at a
  time — the regular cut at race eight, the searcher's titles: as it was,
  54% and 22%; never levelling, 22% and 79%; never selling or swapping, 32%
  and 70%; never rerolling, 61% and 41%.

  | Club's rivals (200 seasons each) | The casual who rerolls reaches race 9 | The regular does | The regular's titles | The searcher's titles | Wrecks a ship a race | Rivals' average rank, best to worst | Two signature mods by race 6 | Race-1 winner takes the title |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | no favourites (`fancy` 0) | 25% | 40% | 1% ±0.7 | 23% ±3.0 | 0.57 | 3.83 to 7.68 | 87% | 26% ±3.1 |
  | `fancy` 0.5 | 45% | 56% | 2% ±0.9 | 38% ±3.4 | 0.65 | 4.09 to 6.50 | 82% | 27% ±3.1 |
  | **`fancy` 0.7 — Club as it is** | 52% | 65% | 2% ±1.0 | 35% ±3.4 | 0.72 | 4.43 to 6.44 | 79% | 24% ±3.0 |
  | 0.7, and believing 0.8 of the table | 46% | 62% | 3% ±1.1 | 37% ±3.4 | 0.79 | 4.31 to 6.21 | 79% | 20% ±2.8 |
  | 0.7, and believing 0.5 of the table | 44% | 63% | 4% ±1.4 | 33% ±3.3 | 0.93 | 4.45 to 6.04 | 81% | 19% ±2.7 |

  Up to a half, favourites make the field easier for everybody; past it, it
  is the regular that moves and not the searcher. They also make the field
  more level and the races rougher — a rival fond of a gun flies one.
- **How much of the worth table a rival believes no longer decides who wins.**
  From a Works field at 0.3, 0.6 and 1 the searcher takes 13% ±3.4,
  14% ±3.5 and 15% ±3.6; from Club at 0.5, 0.8 and 1, the
  last three rows above. (The day before, on the code as it then was, it took
  28% from a Works field at 1 and 14% at 0.3, and Works was set to 0.3 for
  it.) What it changes is the race: a Works field at 1 wins its races 0.43
  ±0.09 s sooner than at 0.3, and at 0, 0.26 ±0.10 s later; and a ship is
  wrecked 0.59 times a race at 1, 0.83 at 0.3 and 0.97 at 0, because a rival
  that believes less of the table has bought less armour. Club believes all
  of it and Works three tenths. Club was tried at 0.8 and put back: nothing
  was gained that 200 seasons can tell from luck, and at 0.5, where the
  ladder reads a little better, a ship is wrecked 0.93 times a race — more
  than a Club race should have (0.4 to 0.8 is what it is held to).
- **Banking for the interest was worth nothing to a rival** when it was tried
  (2026-12-14: every Works rival holding credits back until the cut or the
  end; not flown again). Not kept.

What each league is like to play is under _What has been measured_.

## The Pass

What a player keeps from one season to the next. **None of it reaches a race**:
the pass gives looks and records, never power, and a hull or a league is never
locked. No timers, no expiry, nothing to buy, nothing lost by not playing. All
of it is pure and lives in `src/arena/meta/`, under the simulation's lint
boundary; it reads the sim's own record of a season (`summaryOf`) and nothing
else. A season is numbered when it starts and paid into the profile when it
ends. **Where it is seen**: "+N Renown" on every round's sheet, the season's
own sheet when it ends, the pass sheet behind the chip on the screen a season
starts from, and the profile behind the pass and behind the plate under the
ship on that screen. **The three contracts are seen all season**: on the
garage's _Your ship_ button and in its strip, and in a line on every round's
sheet. All of it is under _What the player sees_.

### Renown

A season pays **Renown** for what was done in it (`renownOf`, numbers in
`meta/numbers.ts`):

| For | Renown |
| --- | --- |
| Each race, by place 1 to 10 | 19, 16, 14, 12, 10, 9, 8, 7, 6, 5 |
| Each solo run, places 1 to 5 | 15, 12, 10, 8, 6 |
| A reward reached in a dash (not a leftover) | 10 |
| Each cut survived | 40 |
| Final place in the championship, 1 to 10 | 120, 100, 85, 70, 55, 55, 55, 40, 40, 40 |
| The first season flown on each hull | 100 |
| A contract finished | 40, 50 or 55 |
| The league | the whole sum × 1 (Rookie), × 1.4 (Club), × 1.7 (Works), rounded once |

A season that is cut short has the rest run without the player and is paid its
final place; one that is abandoned has no final place and is paid for
everything else. **Every round's sheet says what it added** — a race's
results and the dash's, _+19 Renown_ in gold under the credits
(`renownGain(before, after)`, the league's multiplier already in it): those
add up, exactly, to what the track paid (`earnedSoFar`), and the season's own
sheet pays the rest — the final place, the hull, the contracts — and says how
much of its total was already said race by race. A warm-up says it earns
none.

### Tiers

Thirty tiers; tier *n* costs `200 + 15·n` Renown, 12,975 in all (`passOf`).
After the thirtieth the bar counts **laps of the pass**, 600 Renown each: a
number and nothing else. Every tier gives one thing to wear (`PASS_TIERS`):

| Tier | Gives | Tier | Gives | Tier | Gives |
| --- | --- | --- | --- | --- | --- |
| 1 | Paint: Bronze | 11 | Paint: Mulberry | 21 | Badge: Comet |
| 2 | Pattern: Split | 12 | Badge: Gate | 22 | Pattern: Band |
| 3 | Badge: Spark | 13 | Pattern: Chevrons | 23 | Paint: Lagoon |
| 4 | Trim: Ink | 14 | Paint: Indigo | 24 | Badge: Orbit |
| 5 | Paint: Orchid | 15 | Badge: Pennant | 25 | Plate: Outline |
| 6 | Badge: Delta | 16 | Trim: Gilt | 26 | Paint: Amethyst |
| 7 | Finish: Matte | 17 | Paint: Coral | 27 | Badge: Corona |
| 8 | Paint: Olive | 18 | Badge: Flight | 28 | Trim: Ember |
| 9 | Badge: Rails | 19 | Finish: Gloss | 29 | Badge: Nova |
| 10 | Plate: Block | 20 | Paint: Magenta | 30 | Finish: Polished metal |

### What there is to wear

| Kind | What it is | In all | Free from the start |
| --- | --- | --- | --- |
| Paint | the hull's main colour | 12 | Cobalt, Sky, Heather |
| Trim | the second colour, laid on by the pattern | 5 | Ice, White |
| Finish | how the paint takes the light | 4 | Satin |
| Pattern | how the trim is laid on | 5 | Solid, Stripe |
| Badge | the mark beside the number | 12, and none | Star, Chevron |
| Plate | how the number is lettered | 3 | Slant |
| Number | two digits, 00 to 99, never any of the twelve rivals' | — | all |
| Title | a word under the player's name | 11 | Rookie |

A fresh profile wears what the game wore before any of this: Cobalt with an
Ice stripe, a Star, 07. **Every paint is a colour no rival flies**: at least
0.14 from every rival's colour in OKLab (the two nearest rivals, red and
orange, are 0.13 apart) and at least 0.12 from every other paint, with a
contrast of 3.5 or more on the page; a test measures it against the livery
table as it is. A badge is called an emblem in the code and by the renderer,
and a *badge* on screen, because an emblem is already an augment.

**Titles come from records, not tiers**: Club Racer (reach the final in Club
or Works), Works Driver (top four in Works), Champion, Double Champion, Works
Champion, Untouchable (a whole season, flown to the last race, never wrecked),
Tycoon (end such a season with 60 credits), and one for a title on each hull —
Needlepoint, Lamplighter, Ironsmith.

### Contracts

Three are active at a time (`meta/contracts.ts`). Each is a question asked of
**one season's** summary, with a number for how far it has got: nothing is
carried over from one season to the next. When a season is paid, the
contracts it finished pay and are replaced from a deck: every contract once,
shuffled by the seeded generator, dealt by a counter in the profile, never one
that is already on the board. A new profile starts on three a first season can
reach — survive the first cut, finish two solo runs in the first five, take
eight mods to a grid — and the first deck starts with those three, dealt, so
none of them comes straight back: _Full ship_ used to be the second contract
dealt, to a player who had just finished it.

**The board never clogs** (2026-12-15). Before these two rules a player who
never swapped ended with three contracts nobody could finish on the board for
good: other hulls' hours and the Works papers, which their season could not
do, and the few that almost no season does (_Money in the bank_ is finished by
none of the scripts). The middle of a Club field finished 0.11 contracts a
season and walked the pass in 27 to 28 seasons.

- **Set aside, not lost.** A contract may name the one hull or the one league
  that can finish it (`only`: the three hulls' hours; _Works papers_). A
  season that cannot finish one sets it aside and deals its place again: the
  oldest set aside that this season can finish, else the next from the deck
  that it can (one the deck deals that it cannot is set aside too). A place
  freed when a season is paid is dealt the oldest set aside first. So a hull's
  hours wait for a season on that hull, and the pass lists what is set aside
  and what each wants (_Lantern hours (fly the Lantern)_). It is worked out
  from the hull and league picked, the same way everywhere (`fitFor`): the
  screen a season starts from shows the three the season will be flown for,
  and the garage, every round's sheet and the pay read the same three.
- **Two seasons each.** A contract not done in two seasons that it was on the
  board for goes back in the deck — it comes round again — and the next takes
  its place (`CONTRACT.seasons` in `meta/numbers.ts`). A season in which no
  race or solo run was flown does not count. The pass says _season 1 of 2_,
  and _last season of 2_ in amber; the season's own sheet lists what went
  _Back in the deck_ and what took each place.

**One contract may be swapped** for the next in the deck, free, **between
seasons**: on the pass from the screen a season starts from, for the season
about to be started. Once a race or a solo run of the season has been flown
the pass offers no swap, says why, and `withSwap` refuses one. Why between
seasons: a swap deals the next contract blind, and in the middle of a season
that could be one the season has already done — Renown for a coin toss, not
for a choice. Before it, a swap is a choice of what the season is to be flown
for. A contract the season has done is never swapped (it would go unpaid), and
the new one is one the season picked can finish.

Twenty-eight: survive the first cut · two solo runs in the first five · eight
mods on a grid · a mod from a dash · three different sets · a season on each
hull (three) — 40 each. Win a race · three podiums · all sixteen races · finish
fifth or better · win a solo run · a reward in every dash · race a three-star
mod · nine slots · a set of four · six races with no wreck either way · wreck
four rivals · pass 80 ships · end holding 15 stars — 50 each. Three wins · two
wins running · a podium in the final · the title · two sets of four · survive
a cut holding 30 credits · top four in Works — 60 each.

**In a sprint** every contract is asked of the season the sprint is: _all
sixteen races_ is **every race of the season** (nine), _a reward in every
dash_ is the one dash, _survive the first cut_ is its one cut after race six,
and _a podium in the final_ is race nine. They are done by what was done, and
the Pass pays a sprint the same way, race by race and place by place: about
half a season's Renown for about half the races. **One is seldom done in a
sprint and the pass says so**: _end holding 15 stars_ (5% of a Club rival's
sprints, 33% of its full seasons; it is marked on its row, _seldom done in a
sprint_, while a sprint is being played). The rest were measured on 60
sprints of a Club rival and can be done: passes, clean races, three wins and
two sets of four come less often, as in any shorter season, and none of them
needs a second cut or a second dash.

**Wanted and not there, because a season's record cannot say them**: wrecking
three rivals in *one* race, gaining five places from the grid, winning from
the back row (the ledger keeps totals and no grid), a title without a reroll
(rerolls are not counted), a set of six (there is none). A whole season
unwrecked was measured — 27% of a casual's Rookie seasons, none in a hundred
in Club or Works — and is a title, not a contract.

### The profile

`star-race.profile.v1` holds, beside the settings: the Renown, the look
chosen, the records (seasons, finals and titles by league and hull, best
place, races, wins, podiums, the longest run of wins, wrecks, the quickest
race of each stage, the faction whose set of four is raced most often,
contracts done), the titles earned, the three contracts and where the deck
stands, and which seasons have been paid. The settings are sound, the picture
(Auto, Low, High), the camera a race starts on, the speed a film starts at,
and whether Race asks first with credits unspent; the hints put away include
the first season's five coach marks. It is version 3. A version 1 profile
keeps its settings, hints and setup, and gains the rest from nothing; a
profile written before version 3 that has flown a season has the coach marks
put away — they are for somebody new — and one of version 3 that has asked
for them again keeps asking.

**A profile can be reset**, from the settings, and only after a sheet that
says what goes in numbers: the Renown and the tier, the things the tiers gave,
the titles and the look worn, the records (when there are any), the three
contracts, and the season being played, at its race, with the Renown it has
earned so far, unpaid. The settings and
the note about this browser's full screen stay. Then the game is as it was the
first time: the screen a season starts from, on the stock hull in Rookie. One
thing the player never sees goes on: the count that numbers seasons. A season
begun before the reset may still be flown in another visit (the game open
twice); it is taken as paid, so it is not paid into the new profile, and the
first season after the reset never shares its number.

**A season is paid once** (`applySeason(profile, summary, id)`). What
identifies a season is not its seed — the same seed can be played twice — but
a number taken from the profile when the season is started (`beginSeason`) and
kept beside the season in the save. Handed a number that has been paid, the
profile comes back untouched, with what that season paid if it was the last.

### How fast it goes

Measured 2026-12-15 on the game as released (Club's rivals with favourites)
with the ladder's scripted players in the seat, 100 seasons a row, seeds 1000
on (`npm run arena:renown`). *A season pays* is before the hull's first
season and before any contract. *Never swapping* is a career: the hundred
seasons flown one after another on one profile, the real deck dealt, no swap
made and no contract chased — the seasons it took to tier 30, and the
contracts it finished a season (measured again 2026-12-15 with the deck that
does not clog).

| League | In the seat | Top four | A season pays | With two contracts | Seasons to tier 30 | Never swapping |
| --- | --- | --- | --- | --- | --- | --- |
| Rookie | casual, rerolls | 86% | 473 | 572 | 23 | 24 (1.80) |
| Rookie | the old All-rounder | 96% | 546 | 645 | 21 | 20 (2.40) |
| Rookie | pace-per-credit searcher | 100% | 577 | 676 | 20 | 19 (2.54) |
| Club | casual, rerolls | 23% | 328 | 467 | 28 | 30 (0.86) |
| Club | the old All-rounder | 47% | 471 | 610 | 22 | 23 (1.60) |
| Club | a rival's brain | 45% | 445 | 584 | 23 | 23 (1.54) |
| Club | pace-per-credit searcher | 78% | 600 | 739 | 18 | 18 (2.00) |
| Works | a rival's brain | 57% | 601 | 769 | 17 | 16 (1.68) |
| Works | pace-per-credit searcher | 58% | 594 | 763 | 18 | 18 (1.59) |

**Measured again after the balance pass** (same seeds, 100 seasons a row;
_seasons to tier 30_ with two contracts): Rookie — casual with rerolls, top
four 87%, 23; a rival's brain 54%, 30; the searcher 100%, 20. Club — casual
with rerolls 3%, 38; a rival's brain 48%, 22; the searcher 51%, 22. Works —
casual with rerolls 3%, 35; a rival's brain 35%, 20; the searcher 31%, 21.
A player in the top four about half the seasons or more walks the pass in
20 to 23 in Club and Works and in Rookie for the scripts that are in it most
seasons, so `meta/numbers.ts` was not touched; the casual buyer in Club,
who is in the top four three seasons in a hundred now, takes 38 (see _The
balance pass_ under _What has been measured_).

**Measured again after Club's retune** (2026-12-16, same seeds, 100 seasons
a row; top four, then _seasons to tier 30_ with two contracts, then never
swapping): Rookie — casual with rerolls 87%, 23, 22; the regular 93%, 22, 21;
a rival's brain 51%, 31, 35; the searcher 100%, 20, 20. Club — casual with
rerolls 20%, 28, 32; the regular 18%, 27, 30; the old All-rounder 44%, 22,
23; a rival's brain 51%, 22, 26; the searcher 62%, 21, 21. Works — a rival's
brain 46%, 19, 19; the searcher 27%, 22, 22. A player in the top four about
half the seasons or more still walks the pass in 19 to 23 with two contracts,
so `meta/numbers.ts` was not touched. What looked to move is the career that never
swaps in the middle of Club: 26 seasons (1.42 contracts a season), where it
was 23 — it is paid 464 a season before contracts and finishes fewer of them.
That is one career, and one career's order of seasons moves it by three
either way: started at every one of 200 other seasons in turn it is 23.0
±1.6, where it was 23.6 ±2.1 (_Club again_, under _What has been measured_). The casual in Club
is in the top four 20 seasons in a hundred again (it was 3) and walks it in
28, where it was 38. The pacing test's twelve seasons (six in the top
four), three times over, are on the target's edge: 24, at 1.36 contracts a
season. They were 27 before the Missile Rack and the Bounty Hook were put
back near the bar — that edge moves with any change to how a season goes.

- **A player in the top four most seasons, doing two contracts a season,
  walks the pass in 17 to 21 seasons** in any league; the middle of a Club
  field (a rival's brain, top four 45 seasons in a hundred) in 23. Doing
  none, 18 to 27.
- **A first season in Club that ends in the middle of the table (4th to 7th)
  reaches tier 2 or 3**: all 138 such seasons of the four Club rows (67 tier
  2, 71 tier 3). **A first season in Rookie that ends there reaches tier 1 or
  2** (3 and 10 of the casual's 13): a first season is in Rookie, and the pass
  is slower there than the target written for Club.
- **A strong player is paid about the same in every league** before contracts
  (577 in Rookie, 600 in Club, 594 in Works for the searcher) and more in a
  harder one with them. The spec's table (30 for a win, 200 for the title, × 1
  / 1.5 / 2) paid a Rookie season won from the front 840 and walked the pass
  in 13; the tables were flattened until it did not.
- **No contract is worth more than a fifth of a season**: the dearest is 55,
  against the 318 a season pays the middle of the Club field before the
  league and before contracts. It was 60 until there were six factions: with
  36 parts that middle of the field holds fewer stars and fewer sets of four,
  and the twelve seasons the test flies paid it 294. Against a season that ends strictly fourth to
  seventh, with its own two contracts, it is about a seventh.
- **Why a race pays 19 to 5 and a cut 40**: when Club's rivals were given
  favourites the middle of the Club field fell from the top four in 62
  seasons of a hundred to 45, was paid 293 a season, and walked the pass in 24
  to 25 seasons, with the dearest contract above a fifth of its season. A
  point more for every place (it was 18 to 4) and the spec's own 40 for a cut
  (it was 30) put both back inside, and moved the strong players by two
  seasons at most.
- **A player who never swaps walks the pass in 16 to 24 seasons** in nine of
  the fifteen rows `arena:renown` flies — every script in Rookie but a
  rival's brain, the three stronger in Club, the two strongest in Works — and
  **the middle of a Club field in 23**, finishing a contract and a half a
  season without chasing one (1.54). Before the deck was mended the same
  career, measured on the same seasons, finished 0.11 a season — the deck
  soon dealt a hull the seat does not fly, and the board became three it
  could never finish — and took 27 to 28. One career is one order of seasons:
  the same hundred Club seasons of a rival's brain, started at ten different
  places, take 22 to 26 (median 24); its first twelve seasons flown three
  times over, 24 (`tests/arena/pacing.test.ts`).
- **The other six are slower, and contracts do not hide why**: the two
  weakest scripts in Club (top four 23 and 26 seasons in a hundred) take 30
  and 31, in Works (10% and 4%) 40 and 35, finishing 0.60 to 1.06 contracts a
  season; the old All-rounder in Works (23%) takes 26. What slows them is
  where they finish, which is what a season pays for, and a contract asks for
  something a season did. A rival's brain in Rookie takes 32: in the top four
  57 seasons in a hundred but fourth on average, in the league that pays ×1.

## What the player sees

**Every load opens on the home screen, which is the screen a season starts
from** (owner, 2026-12-15: "When i load the game, there should be a home
screen, for now this can be the ship cosmetic screen"). Whatever was saved, the
game shows one screen, made for a phone on its side from 640 by 340 upward, on
which three things are chosen and one button moves on. Two of them change play
and are kept for the whole season; the third changes nothing but what the ship
looks like. It is also where _New season_ leads when a season has ended. Two
things skip it: a season that has ended opens on its own sheet, as it always
did; and an address that names a seed (below) goes straight into that season.

- **Left, the hull** — headed _Hull · changes how it flies_: three cards, each
  with the hull seen from above, its name, the name of its rule and the rule
  itself as `HULL_TRAITS` has it. All three are on screen at once and none is
  ever locked.
- **Along the bottom, the league** — three buttons side by side, each with its
  name, what it pays in Renown (_×1.4 Renown_) and what its rivals do, said in
  two or three words a fact under the one word _Rivals_ at the left: _no
  rerolls · keep first fit · ◈ 4 unspent · often misjudge_ against _30 rerolls
  · swap weak mods · spend all · rarely misjudge_. The words are made from the
  numbers the league is (`leagueFacts` in `ui/setup.ts`, from the same table
  as the sentence `leagueLine` makes, which is what a screen reader is given),
  so a league that is retuned says so without anybody rewriting it. **Facts,
  not three sentences**: a sentence a league is 95 letters, three of them do
  not fit a phone at a size that can be read, and the choice is a comparison —
  so every league's facts are on screen together and nothing is behind a tap.
  A league that also held the rivals' pace back would say _held to 95% pace_
  among them; none does today.
- **In the middle, the ship**, on a turntable, wearing what is chosen: the 3D
  stage, fetched as the screen opens, with the ship fitted to the window the
  panels leave. It turns by itself and under a finger. A Lantern stands there
  with its shield up — its rule is in the picture. **Until the stage has
  arrived, and for good where there is no WebGL, the ship is a drawing** —
  the hull from above in the paint, the trim laid on by the pattern, the badge
  and the number — so the screen is whole from its first frame and nothing
  waits on three.js. Under the ship, a plate: its number as it is lettered,
  its badge, its hull with that hull's rule under it, and the title worn over
  _Records ›_ — **the plate is a button to the profile**.
- **Right, the look** — headed _Look · changes nothing but looks_: five tabs,
  **each showing what is worn in it** (the paint, the trim, the coat as a
  small panel of the hull, the badge, the number as it is lettered), so the
  whole look is read off the tabs and off the ship with nothing opened. One
  is open at a time: _Paint_ (twelve), _Trim_ (five), _Coat_ (the five
  patterns and the four finishes), _Badge_ (twelve and none) and _Number_
  (the three plates, and the number stepped by one or by ten past every
  number a rival flies). Each thing is a picture of itself at least 44 px
  square. **A thing that has to be earned is shown, as the colour or the shape
  it is, with a padlock and the tier that gives it (_Tier 7_), and cannot be
  put on — but it can be looked at** (owner, 2026-12-15: "Cosmetics that are
  locked should be viewable, just not equippable"): a tap on it puts it on the
  ship in the middle — the turntable, and the drawing that stands in for it,
  and the plate under it — as a **preview**. In the stand's top corners, over
  the ship rather than above it (above it, on a phone 320 px tall, the ship
  was left a thumbnail), a box says so — a padlock, its name and what unlocks
  it (_Bronze paint · Tier 1 of the pass_; the chip along the top says where
  the pass stands) — and _Back to yours_ is on the other side. The swatch is lit in
  amber beside the white of the one worn, and its heading names it padlocked,
  _preview_. A second tap on it, _Back to yours_, or a tap on anything owned
  ends it. **A preview is never kept**: not in the profile, never on the ship
  in the garage or a race; Start and Continue use what is owned and worn, and
  leaving the screen ends it. A title is not previewed: it is not on the ship.
  A preview that would change nothing on the ship lays on what it needs to be
  seen, and its heading says so: a trim over a solid coat is shown striped
  (_preview, striped_), a pattern over a trim too near its paint is shown in a
  free trim that can be seen (_preview, white trim_).
  From 320 px of height every paint and every badge is on
  screen at once in three rows; under that there are two rows, which slide
  sideways and fade at the edge that has more. A trim that cannot be seen —
  no pattern to lay it, or a paint too near it — says so beside its name.
- **Along the top**: _New season_ (with a season in progress, a button: see
  below); **who is on the grid** — the nine rivals'
  tags under the hull each flies, three and three and three, each underlined
  in its colour; and **the pass as a chip** — the tier, a bar toward the next
  and what the next gives (_Next · Bronze paint_). The chip opens the pass
  (below).
- **Bottom right, _Start season_**, always on the screen, with what is about
  to be started written under it (_Anvil · Works_).

**With a season in progress the home screen continues it.** The big button is
**_Continue_**, with where the season stands under it and what it is flown on
(_Continue · Race 7 of 16 · Needle · Club_; or _Pacing lap 2 of 3_, _Solo run
· before race 5_, _Augment to pick_, _The dash_, _Race 7 of 16 · results_,
_The dash · results_). It picks the season up exactly where it was left — the
garage, the augment to pick, the dash, or the sheet of a race or a dash that
was up — as a reload always did. **_New season_ is the top-left corner**, a
button where the title was, and it asks first. The grid along the top is that
season's rivals. **The hull, league and length pickers are lit with the
season's own**, and the hull's heading says _yours this season_. They are
for the next season: picking another hull, league or length makes them the
next season's — the heading says _for a new season_, **the big button becomes
_New season_** with what it would start (_Anvil · Club_), and _Continue_, with
where the season stands, moves to the corner. Picking the season's own again
puts Continue back. (Chosen over two fixed buttons because the big button then
always says what the pickers are for.)

**New season never gives up a season in progress by accident.** It opens a
sheet, _Give up this season?_, that says in numbers what is given up — the
races still to run and the championship (a season given up is paid no final
place), and the contracts not done, by name — and what it is paid now for what
was done: _+216 Renown — the pass goes from tier 0 to tier 1: Bronze paint_,
worked out by the same call that pays it (`previewEnd`, then `giveUp` in
`app/seasonEnd.ts`), as far as the season has really got (a race whose results
were up counts). _Keep it_ is the way on; _Give it up_ pays it — once, by its
number — and starts the new season on what is picked. The table place is said
once a race has been run, never on a pacing lap. **A season whose last race,
or whose cut, is on the sheet that was up has ended** as far as it got: the
sheet then says _This season is over_ — its last results and its own sheet go
unseen, nothing is given up, and it is paid as a season that has ended, final
place and all — with _New season_ and _Back_.

**The game open twice** (a tab and the Home Screen) reads what is stored at the
tap: Continue goes on from the stored season if it is the same one, however far
the other visit flew it; if the other visit gave it up or ended it, Continue
puts the home screen right as a load would (or opens the ended season's sheet)
and never flies a season that was given up again over the one in its place.
_Give it up_ gives up only the season the sheet was about, as it was when the
sheet said what it pays; otherwise the screen is put right — with Continue, if
a season is stored — and nothing is paid. _Start season_ on a home screen that
showed nothing to continue begins nothing over a season the other visit began:
that season is put on the screen, to continue or to give up by asking.
A visit that is in the middle of a season when the other gives it up still
saves over the store when it next moves: the last visit to save keeps its run,
as before.

**The garage's bar has a Home button**, a house, first in the bar: the season
is kept as it is, and Continue on the home screen comes back to it with
nothing lost. It is in the garage only — never in a race, a dash or on a sheet.
Measured on the 667 px bar: with it, the line about the next race still fits
in two lines between the race's number and the gear. Looks changed on the home
screen are on the season's ship when it continues; they never change a race.

What is worn is kept in the profile the instant it is put on; the hull and the
league are kept when the season is started, and are what the screen opens on
next time. **The first time, it opens on Rookie** (`FIRST_LEAGUE`), not on the
league the balance tools fly: measured on 200 seasons a script, a player who
fits what is new, pace first, collects spares and never rerolls or buys
experience reaches race nine in 77% of Rookie seasons and 15% of Club ones,
and a first season has to be one that somebody who has not found the reroll
button can survive. Club is the second league. An address that names a seed (`?seed=7`) skips
the screen — a seed is one season, on the usual hull in the usual league,
unless the address names those too (`&hull=anvil&league=works`) — and that
season is flown in the look the profile holds. If that season is the one
saved, it is picked up where it was; if another is saved, that one is given up
and paid for what was done in it, without asking (an address is for a script
or a shared link, and the screen check depends on it).

**The look goes where the ship goes.** On the stage the player's hull is the
paint, with the trim laid on by the pattern, in the finish, carrying the badge
and the number as its plate letters it. On a paint too pale for white — Sky,
Orchid, Coral — what is written on the hull is dark (`ShipLook.ink`; white
wherever white has a contrast of 2.2 or more on the paint, which is every
other paint and every rival). Off the stage the paint is the colour of the
player's row and marker everywhere, as it always was, and **the badge stands
before _You_ wherever the player is named**: the order in a race, a race's
results, the season's table, what the dash gave — but not the field beside
the garage, whose rows are too narrow on a phone for a badge and _YOU_ side by
side. The garage heads the ship with its badge and its number as the hull
letters it, and the
player's marker in the dash wears its trim down the middle. A finish is light
and is seen only on the stage. Rivals are painted as they always were.

**The garage is one pane, held on its side.**

- **In the middle, the ship — as a diagram.** A hull seen from above with a
  module for every slot, each module showing the part in it: its class colour
  and icon, its name, its stars, its faction's shape. **The hull is built out
  of its slots, so a slot unlocked is a ship visibly bigger**: a core and two
  wings to start with, then a nose, then an engine bay, then a second pair of
  wings. The next slot is drawn where it would go, dashed, with how far off
  the level that would unlock it is — and lit green, to be tapped, when a
  level is waiting. Down the edge of the drawing beside the nose — the one
  place no module ever stands — **the ship's name with its hull and its
  league under it**, quietly (_Anvil · Works_), **and the season's contracts
  under that** — _Contracts 1/3_, how many are done, over a bar for how far
  each has got. Tapped, the strip lists the three — what each wants, how far it
  has got, a done one with what it pays, one in its last season in amber —
  then the hull's rule and the league's line, and a button to the pass (during
  a season the pass has no swap). On a phone 320 px tall the three contracts
  fill the strip and the hull and the league under them scroll, so the ship
  keeps its size. Then the level the ship is on, a bar toward the
  next, a button that buys experience, and **one button for the augments**:
  how many there are, and tapped, what each of them does. The hull's rule
  rides among a racer's augments and is not counted as one: it is said as the
  hull. (The augments were a chip each, laid across the top of the ship, and
  a ship of nine slots is under that.) A part's name has its module's whole
  width and is never broken inside a word.
- **Down the left, what the ship adds up to**: its six numbers, or — one tap —
  its factions. Each of the six has its count toward the next set and **six
  pips, one for each type of part it makes**, in that type's colour: lit when
  that part is on the ship, outlined when it is on the bench. A faction is a
  row of six different colours; a set is two or four of them lit, and the
  whole row is the six.
- **Down the right, the field**: ten lines in championship order. Tap one and
  the diagram in the middle becomes _that_ racer's ship, in their colour,
  with the hull it flies under its name; the strip says **who it is** — its
  numbers, the parts it is known by, its way with money, whether it will race
  for a dash reward, and its hull's rule. The player's own line is the way
  back.
- **Along the bottom, the bench** — mods that are not fitted, then **the
  spares that are waiting**, alike side by side, each dimmed, dashed along
  the top and reading how many of the kit there are and the star they are
  for — _1 of 3 → ★★_ — with a pip for each; then the empty places — **five
  from the start** — one more drawn dashed with its price (or lit, with a
  level waiting), and whatever it could still grow to. Beside the bench's
  name is its rule: _3 spares add a star_. A spare's count, the rule and the
  price of a place are words to be read, and are 11 px on every phone, the
  smallest type there is. And the three things there are to
  do: Shop, Route and Race. The Route button says which outings the ship is taking, or
  the race after which the first of them opens.
- Under the ship, **a strip that explains** whatever was last tapped, with the
  buttons that go with it. It is there only while something is picked, and as
  tall as what it has to say — it used to stand always, at a height that cut
  its own last line off. With nothing picked the ship has the room; the one
  exception is **a hint**, said once and put away with a tap: how the screen
  works — _Tap anything to see what it is. Tap a part, then where it should
  go._ — once the first season's coach marks have shown the way to a race
  (the rule of buying is theirs to say, and they have said it); that a season
  could not be carried over, when the game has changed under it; and, where a
  browser has no full screen, that the Home Screen has.

**A level waiting to be spent says so**: the strip under the ship reads
_Level 2 — unlock one_, with a button for a ship slot and a button for a
bench place, and the slot and the bench place it would be are both lit. The
level is the one the ship is on, wherever it is written: a new ship is on
level 0, and its bar is how far off level 1 is.

Nothing scrolls. Tap a thing to see what it is. **Tap a part, then where it
should go, and it goes there** — a benched part onto a slot swaps with what
was in it; a fitted part onto an empty place on the bench comes off. The
numbers on the left show what the move would do before it is made.

**The shop is a button, and it opens over all of it: five cards, side by
side, with everything on them.** The owner's note on the arrangement before
this one (2026-12-14): _"Not seeing all the info on the cards made it
impossible to scan my five options quickly, I had to tap each one."_ So a card
is whole, and nothing about an offer is said anywhere else. From the top, and
in the same row on all five so the eye can run across:

- **what kind of part and what it costs** — the type's icon, colour and name,
  and the price, dimmed when it is more than there is to spend;
- **its name**, on two lines if it needs them;
- **what it does, in numbers**: a chip for each stat (_+15 Speed_), and a short
  line for anything else — an ability with what it does and how often (_28
  damage to all within 100 every 9s_), a passive with its number (_35% of
  shots at it miss_), and of every navigation part, _Choose your road_. Of a
  mod the racer already has, the numbers are the next star's, and are said to
  be: _At ★★ +28 Speed_. (A bare _★★_ in front of them, over _On ship ★_ and
  _Spare 2 of 3_, read as what one more copy does today — which is nothing.)
- **its faction, where that set stands, and what the set's step gives** —
  _Aegis 1/2_ and, run in after it, _+25 Shield · Shield regen ×2 · +3% pace
  while shielded_. The count is taken with this mod aboard when buying it puts
  it aboard. The step is the one the count is heading for; when buying this
  card completes it, the block is lit green and says _set bonus_; of a set
  with every step, it is the last, which the ship has (and a count past the
  set's size is the count alone: _Helix 5_, not _5/4_). A step's words are
  the step's whole bonus, not what it adds to the one below: it takes that
  one's place, which the strip says and the set's sentences say (_In place
  of the 2-piece bonus_). The words are the set's
  own numbers in their short form (`setShort`, describe.ts): every effect of
  the sentence, every number, fewer words. The owner had to tap each card to
  read its set (2026-12-15: _"Not seeing all the info on the cards made it
  impossible to scan my five options quickly"_), and a third of most cards was
  empty;
- **what is owned of it**: _On ship ★★_ or _On bench ★_, and a pip for each
  spare of the kit — the ones waiting lit, this one outlined;
- **one button, the card's foot: Buy, with the price, and under it what buying
  does this instant**, in two or three words and its own colour — _Fits now_
  and _Adds a star_ green, _To the bench_ and _Spare 2 of 3_ amber. (It was a
  row of its own until the set's step needed the room; on the button it says
  what the button does.) **One tap buys** — no card
  has to be chosen first, and there is no second tap. When it cannot be
  bought the button is the reason — _Need ◈ 2 more_, still with what it would
  do under it, or _Has every star_, which is said first: no money buys a
  fourth star — and
  **when the bench is full the button is the way out**: _Fit Gyro_, where a
  mod is standing on the bench with a slot free for it — the mod the spare is
  for as much as any other — which costs nothing;
  otherwise _Sell spare +◈ 2 · Shield Cell_, the spare it costs least to let
  go (one with no more like it on offer, then one that stands alone, then the
  cheaper; never a spare of the part being bought). It says _spare_ because
  the mod of that name is on the ship: _Sell Ion Thruster_ on a card read as
  selling the mod.

Where a card was bought its place says **where the purchase went** — _Ion
Thruster is now ★★_, _Capacitor: fitted to your ship_ — and when the shop is
put away **the slot or bench place each purchase took is lit once, and marked
_new_ or _+★_**: a part that fits the moment it is bought has to be seen to
have done it. Reroll, Buy experience, the credits, how many slots and bench
places are taken, and Done are in the bar along the top. The shop's button in
the garage says how many offers are left and turns amber when the shop is new.

Under the cards, where the phone is tall enough to spare two lines, is a
strip: the rule of the shop in words — and how a set is counted, which the
_2/4_ on a card does not say: each of its faction's mods on the ship once,
whatever its stars, an emblem as one more, and nothing on the bench (the
bench too, for a racer holding Reserves); and how the steps meet — the four
replaces the two, the six is added to the four — until a card is touched, and
then that card's sentences: the part in full, at the card's star, with when
what it fires fires, and every step of its faction's set in full. It is a
bonus and is simply not there on a phone 320 px tall; no card needs it.

The numbers on the cards are the sim's — which spare of how many, how many
make a star, how long the bench is, what a set's step gives — never a figure
written on the screen. A card's facts are cut where they would run into the
line below, and the screen check (`scripts/arena-ui-check.mjs`) fails if any
card is cut: the wordiest shop there can be — every navigation part, a name on
two lines, a Race Uplink a star short of three, whose _At ★★★_ takes a line of
its own, and beside it a card that completes a step, whose _set bonus_ takes a
line of its own on a card 125 px wide — has 7 px to spare at 667×375, 12 at
740×320 and 15 at 844×390 under a notch (measured 2026-12-15 in the game's own
type, and the same with Helix's second step, the longest a set has, as the
step completed; it was 18, 10 and
26 before the steps were on the cards, the outcome row having gone into the
button; on a phone 380 px tall or less the sheet gives its margins to the
cards).

(Two arrangements came before. Five cards of prose: across a phone each was
124 px wide, cut its own sentences and printed the price over the name. Then
five small tiles and one panel for the tile that was tapped, which fitted and
could not be shopped from.)

A mod on the ship carries a pip along its foot for each spare of it that is
waiting. Tapping a waiting spare says what it is a spare of, the star the kit
is for and what that star does, that it does nothing while it waits and holds
a bench place, and offers to sell it for what it cost. Tapping a mod that has
spares waiting says how many, and **its Sell button is the whole sale**: the
price is the mod's and every spare's together, and under it _and its spare_ or
_and 2 spares_ — they are spares of it and go when it does, which a button
that showed the mod's own price did not say.

**The route is a button too, and opens the same way.** The circuit from above
in the middle, drawn from the same geometry the race is flown on, and **each
side's roads on the side of the map they are on**: north along the top, south
along the bottom, west down the left, east down the right. Each card is the
colour of what its road is made of. Tap a card, or the road itself, and that
is the way the ship goes. A side with no fork this stage says so. The bar
along the top names the navigation part that is fitted and **what the circuit
is made of** — its name, and how much of it is straights and how much
corners, which is what a ship is built for.

**With no navigation part fitted nothing can be tapped**: every road is drawn
dashed, each card says _At random_ and carries no numbers, and the bar says
why — and, if there is a navigation part on the bench, that it is there to be
fitted. With one fitted every card carries the road measured for this ship;
with a Race Uplink, the tags of the rivals going that way, and how many
rivals have no navigation and so no way anybody can know.

Before the first cut the screen is the ring, as large as the sheet allows,
and a sentence under it: when the forks come, and that a ship without a
navigation part will take them at random. On
the first visit after a cut the Route button is lit and says _new forks ·
choose_, until something has been chosen. Under the map, in small type, is
what the season has done to the circuit: how many forks and since when, and
every piece the ring has grown by. (With no navigation part fitted the bar is
taken up by the warning, and what the circuit is made of is said here too.)

**With a Race Uplink fitted there is a Simulate button in the bar**, with its
price. What it says is a line under the bar: the places it finished in, the
average, the gap to the winner, wrecks, points, credits off the road and who
won. Change the ship or the route and the line dims and says so.

**Before a solo run the garage says so in three places**: the top bar reads
_Solo run · before race 7_, the big button reads _Solo run_, and the Route
button reads _the strip · no forks_. The Route screen, with nothing to
choose, is a card for each obstacle in the order it comes, and what each asks
of a ship. The run itself is watched like a race — the same two cameras, the
same order down the side — with a gate marked FINISH where it ends; the
results give times, and credits where points would be.

**After a race, a sheet.** Results, the augment choice, what the dash gave,
the end of a season, the pass and the profile are the same object: a header
that says what this is — the place, and **what it paid** — a middle that scrolls when it has to, and
a footer whose buttons never leave the screen, clear of the notch and the home
bar. **The cut is said in words**, in a band of its own between the two: who
is out, and where that leaves the player. A pacing lap's sheet is headed
_Warm-up_ and does not praise the ship for beating two ships made slow on
purpose; it says what is true of the ship instead — how many slots are
filled, how many warm-up laps are left, and what there is to spend. A part
won in the dash says where it went, read off the garage before and after: on
the ship, on the bench, a star added, a spare that waits — or, with nowhere to
put it, that it was paid out, and how much. Under the credits a round paid,
in gold, **what it added to the pass** (_+19 Renown_); the first thing in
its middle is **the season's three contracts in one line** — _Contracts ·
Still here 0/1 · Clear road 1/2 · ✓ Full ship_, the one the round finished
lit — and under it a contract the round finished, with what it will pay when
the season ends; and the title the player wears stands after _You_ wherever the
sheet lists the field.

**The end of a season is a sheet of its own** (`ui/summary.ts`). It is the
same whichever way the season ended: a player who was cut sees the season
flown to its end without them (`finishSeason`), so there is a champion to
name and a final table to read.

- **The header**: the place in the championship — _Champion_, _2nd_, or _Cut
  · 10th_ in red — the league and the hull, a sentence naming who won and with
  how many points (_Cut after race 8. The season was flown to its end without
  you: Ilsa Crane won it, 174 points._), and in gold what the season paid and
  where it moved the pass (_+651 Renown · Tier 0 → Tier 2_).
- **Left, the final table**, the champion's row crowned and outlined in gold,
  the cut faded with _cut_ beside them, the player's row lit. It stays in view
  while the other column is read down.
- **Right, the pass first**: a bar of a cell for every tier the season reached
  and one for the tier under way, filling one after another as the sheet
  opens (once: a tap on the sheet does not play it again; a phone asked for
  less motion shows it filled). Then **every thing the season unlocked,
  pictured as it will look** — a paint, a trim, a pattern or a finish on the
  player's own ship in the rest of what they wear, a badge as its glyph, a
  plate as their number lettered that way — **with one tap to wear it now**
  (_Wear_, and then _Worn_); titles earned the same way. Then **what the
  season paid, line by line** — races, solo runs, dash rewards, cuts, the
  championship, a first season on the hull, each contract — **the league's
  share on a line of its own** (_Club league ×1.4 +186_), the total, and how
  much of it each race's sheet had already said. Then the contracts finished,
  each with the one that took its place and what that pays in this league,
  and any that went _Back in the deck_ after two seasons, with what took each
  place.
  (The rewards come before the paid lines because they are what is new and
  what can be acted on; the header has already said the total.)
- **New season** is the only button, and goes to the screen a season starts
  from, wearing whatever was put on.

**A season is paid once, and its sheet survives a reload.** The finished
season stays saved until _New season_ is pressed (`store.loadRun` keeps it,
standing nowhere): coming back on its sheet shows the same sheet — the season
is paid by its number, so the second showing pays nothing and reads what the
first paid from the profile (`profile.last`).

**The pass is a sheet**, from the chip on the screen a season starts from
(`passSheet` in `ui/pass.ts`), and from the garage by the button in the
_Your ship_ strip. The garage has no chip: its top bar on a phone is full, and
there was no honest place for one.

- **The thirty tiers side by side**, a strip to slide with a thumb: each its
  reward pictured as above, its tier, and where it stands — _Yours_ (or
  _Worn_), **exactly one _next_** with how much Renown is left to it and a bar
  along its foot, or padlocked with the Renown it is reached at (_at 2,140_).
  The strip opens with the next tier in its middle. **From the home screen a
  tier not reached is a button**: a tap closes the sheet and puts that reward
  on the ship as a preview, as a tap on it in the look does (the heading says
  _tap one to try it on_). From the garage there is no turntable, and a tier
  is only a picture.
- Under it, **the three contracts**: what each wants, how far along it is
  (_0 / 8_) and which of its two seasons this is (_season 1 of 2_, _last
  season of 2_ in amber), what it pays in the league picked (_56_, _40
  ×1.4_), and — between seasons only — a **Swap** on each not done while the
  one free swap is unused; it counts for the season about to start. During a
  season the pass says why there is none — and that includes the home screen
  with a season in progress, where the pass is about that season. Under them, any set aside and what
  each wants (_Lantern hours (fly the Lantern)_).
- **How it is walked**, in a sentence, and once, plainly: _Nothing here is
  power, nothing has a timer, nothing is bought._
- The header: the tier, Renown to the next, and Renown earned in all.
  _Records_ opens the profile.

**The profile is a sheet** behind the pass (`profileSheet`): every record the
profile keeps — seasons and how many reached the last race, titles in all, by
league and by hull, best finish, most points, races, wins, podiums, the most
wins in a row, ships passed, wrecks dealt and taken, clean races, seasons
unwrecked, solo runs won, dash rewards, contracts done, the most banked at a
season's end, seasons by hull, the favourite set, the fastest race of each
stage, laps of the pass — and **the eleven titles**: those earned with _Wear_,
the rest padlocked with how each is earned, and **a title not earned cannot be
worn**. The one worn heads the sheet and stands after _You_ on every sheet
that lists the field — all but Rookie, the one everybody starts with, which
stands nowhere: "You ROOKIE" in a Rookie season's table read as the league.

**Settings are a sheet behind a gear** (`ui/settings.ts`), in the garage's top
bar — where a link to the classic game was, so the bar is no fuller — and at
the end of the top of the screen a season starts from. Every switch shows all
its choices with the one in force lit, and a line on what it does: sound,
picture, camera (_Top down_ or _Follow_, as the race screen says them), film
speed, _Ask before racing_, full screen where the browser has one, _Show
again_ for the first-season tips, _Reset…_, and the classic game. A choice is
in force at once. The picture's _Low_ and _High_ are held whatever the frame
rate; _Auto_ starts from everything and gives a phone that cannot keep up less
to draw. A choice made before the first race is the one the stage is built on.
None changes a race.

**The codex is every word the game uses for its own things** (`ui/codex.ts`),
in four groups — the ship, money, the season, the pass — a sentence or two
each, the word first, read row by row: part, mod, spare, star, kit, slot,
bench, type, faction, set, set step, hull; credits, interest, reroll, XP and
level, sell; pacing lap, points, stage, solo run, dash, cut, augment, emblem,
fork, league; Renown, tier, contract. **Every number in it is the rules' own**,
read from where they keep it, as a card's are (`describe.ts`): retune the
interest or the cut and the codex says the new one. It is reached from the
settings, from a _Codex_ button in the shop's bar, and from the pass, where it
opens at _Renown_ with the word lit. (There is no entry for _component_: the
game no longer says it anywhere. A copy is a part, and the first copy a mod.)

**The first season teaches, in five coach marks** (`ui/coach.ts`), each said
once, beside the thing it is about: the Shop button (_Parts are bought here:
five on offer, new after every race_), a Buy (_One copy of a part is a ★ mod
and fits at once. Three more copies add a star_), the set step on a card once
something has been bought (_Two mods of one faction make a set. This counts
yours, and says what the set gives_), Race once the shop has been seen, and a
race's _+N Renown_ (_Renown goes to the pass when the season ends. Its tiers
give things to wear, never speed_). **A mark never stands in the way**: it is
laid beside its thing, never over it, a finger goes through it to whatever is
under it, and only its own _Got it_ can be pressed — which is laid, where
there is such a place, over nothing else that can be tapped (`placeMark`: a
rival's row in the field is not taken by it). It is put away for good —
in the profile — when its thing is done, when _Got it_ is pressed, or when its
screen is left while it shows: said once means once. A pacing lap's sheet has
no Renown, so the last mark waits for the first race that scores. The
warm-ups praise nothing: their sheet is titled _Warm-up_, says the two pace
ships are slow on purpose, and leaves out every finding that is good news.

**Race asks first when credits are unspent** and the shop has not been opened
since the last race, if there is something in it the credits would buy: how
many credits, how many parts they would buy, and what holding them pays —
_every ◈ 5 held earns 1 more when a race pays, up to 3. These would earn +1_
(the cap is the ship's own, with an augment that raises it), or before a solo
run that it pays no interest. _Shop_ opens the shop; _Race_ races; _Don't ask
again_ races and turns the question off, as the settings can. Saving is a
choice, so it is asked, not told, and only when the shop has gone unseen.

**A race is run for good when it is run.** The season is kept the moment it is
made and whenever it moves, and the save says where it stands: closing the
page in the middle of a film, or on its sheet, comes back to the sheet — not
to the garage with the dice known. The same after a dash. What a player has
set — sound, how fast a film plays, which camera — is kept apart from the
season, and no change to the season's shape can lose it.

This is the fourth arrangement of the garage, and each was the owner's read
of the one before. First a row of small cards beside everything else, tap to look and
tap again to buy; on a phone held sideways that squeezed every row until the
text could not be read. Then the shop taken out into an overlay, and three
columns. Now one pane round a diagram — with the 3D model of the ship kept
for the race, where it is something to watch, and a drawing used here, where
what matters is what is in which slot.

Upright still works — the same pane, narrower, the ship stood on its tail —
and says once that sideways is better. A button takes the whole screen and,
where a phone allows a page to ask, turns it.

**The race is the arena, and the camera frames the field.** It stands high and
looks down the same way all race, turned so the long side of the circuit lies
along the long side of the screen — and it comes in to wherever the ships are:
close when they are bunched, back as they string out, the whole circuit when
they are spread right round it. **Every ship is always in the picture.** It
moves slowly and never turns, so there is nothing to make it wobble. Ships are
drawn bigger than life and smaller as the camera comes in, so one is about the
same size on screen wherever the camera is. A button swaps between the two
views there are: **Top down** (this one) and **Follow** (behind the player's
ship). There was a third, the whole circuit held still; the owner asked for
one view from above, and the one that shows the ships rather than the
circuit. It comes in closer than it did — to three-tenths of all the way out,
where it used to stop at half — because the circuit with its arms is twice as
wide as it was and half of it is no longer a close view of anything.

**Two moments are not looked at the way the player chose, whichever that
was.** While the lights count, the camera goes round the whole circuit from
outside it — the place, the ring, the field on the grid as a knot of colour —
and comes to the chosen view on GO. And the finish is seen from beside the
line: from 2.2 seconds of film before the winner crosses to 0.9 after, a
camera standing just past the line on a long lens watches that ship come
through, and then the same again for the player's own ship if it was not the
winner. The button still says what was chosen, and the film goes back to it.
(`FINISH_BEFORE`, `FINISH_AFTER` in `main.ts`; the stage's `orbit` and `tv`
cameras, with `focus` and `tvAt`.) Whether "every ship is always in the
picture" should hold all race is still the owner's: see Open calls.

**Behind the circuit is where it is.** The owner asked for a real space
backdrop round the track, where there was black and a few stars. From above,
what is behind the road is what is below it: Tessaly itself, cloud and ocean,
its edge curving through the frame, turned down to a quarter of its light so
a road made of light still reads across it; beyond the edge, the galaxy edge
on — a band of dust and far stars right round the sky — and a small moon.
From the Follow camera the same planet is the horizon under the ship.

**Each stage of a season is somewhere else.** The ring is the same ring; what
is under it changes when the stage does, and the light on the ships with it:

| Races | Where | What is under the road |
| --- | --- | --- |
| the pacing laps, 1–4 | Tessaly Ring | Tessaly: ocean and cloud, blue |
| 5–8 | Halo Deep | a ringed giant, tan, its rings across a corner of the frame |
| 9–12 | Cinder Reach | a molten moon: black, cracked with orange |
| 13–16 | Umbra Gate | an ice giant with the line between its day and its night under the circuit, and a hole in the sky |

The place is said under READY, while the camera goes round it. Every one is
written for a camera that looks down, and turned down until the road is the
brightest thing in the picture: the molten moon's cracks are a quarter of
their heat, the giant's rings six-tenths of their light, and the hole in
Umbra's sky a fifth of its own, because at full heat the cracks were
brighter than the road and the hole's disc was a white bar. None of them has loose rock drifting by the circuit — beside a
road, rock means a debris field. From the Follow camera the places differ
less than they do from above: the planet is under the road, so what changes
is the horizon and the light. The solo strip is none of the four and has a
sky of its own, where it had black. (`VENUES` and `venueOf(round)` in
`app/venue.ts` name them; the skies are in `render3d/sky.ts`;
`tests/arena/venue.test.ts` holds the one list to the other, and the change
of place to the end of a stage.)

Every road the circuit has this stage is drawn, and the ones the player's
ship is flying run with light. Each debris field, storm, well, dock and
stretch of salvage has its name beside it — beside the road, not on it, so no
ship is ever under a label; never under the running order, the buttons or the
panel; and where two would overlap, one is left out. **A lane is the colour
of what it pays:** a pit lane is green and a salvage lane is amber, on the
road and in the lights along it, where both were the same green. **A gravity
well can be seen:** the stretch is the colour of its sign where it was a dark
tint on a black sky, its lines slide across the road toward the inside of the
bend, and beside it stands what is pulling: a hole with a bright edge and arms
of light winding into it, drawn big enough to be a thing from the height the
circuit is watched from. It stands on the inside of the bend, just off the
edge of the road, unless another road is there — the other arm of a fork
often is — and then on the outside: never on a road. Its name is across the
road from it (`wellOffset`, `WELL_CLEAR` and `WELL_ROOM` in
`app/roadside.ts`, held by `tests/arena/roadside.test.ts` over forty seasons'
circuits and strips; `WELL_SCALE` in `main.ts`; `wellMesh` in
`render3d/fx.ts`). The stage is rebuilt
when the circuit is dealt again: three times a season.

**A ship says who it is and what it carries.** The hull is the one the player
chose — the Needle is the winged one, the Lantern the sphere in its ring, the
Anvil the twin hull — and every rival's is the one the simulation gives it.
Its upper surfaces are painted in the team's colour and its belly is left
bare; a second colour goes over the first in one of five patterns (solid,
stripe, split, chevron, band), and each rival flies one. It grows as slots
are added, at the same counts the garage's diagram does: four, five, six and
eight. **Every part is a shape of its own, lit in its type's colour** — the
colour the garage gives that type — so what is fitted can be read off the
model: a ring of small nozzles is an Ion Thruster and a long pipe with petals
an Afterburner; tip fins are Winglets and split flaps an Air Brake; a long
barrel is a Pulse Laser and a drum at the tail a Mine Layer; a dish, a whip,
a dome and a probe are the four navigators. Two stars and three are a size
bigger and a pip of the same light. A part with no shape yet — one a later
faction brings — is drawn as its type's plain one, in the right colour and
the right place. A look also carries a finish, a mark beside the number and
the way the number is lettered: the player's are chosen on the screen a
season starts from. Which of this a pattern, a mark or a part shows
from the height the race is watched from is limited: colour and silhouette
carry; the rest is for the finish, the Follow camera and the turntable.

**What happens is drawn where it happens**, as well as said. A wrecked ship is
a flash, a ring going out along the road, pieces thrown off it, and then a
dark hull with its lamps out, smoking, until it restarts — where it was a
white puff and an undamaged model. A laser is a red bar and a missile an
amber head with a tail, both as big as the ships are drawn; each leaves with a
flash at the muzzle and lands with a ring. A mine going off is its own ring
snapping shut; an EMP is a pulse going out along the road as far as the part
reaches. And a ship stands on a ring that says what it is in: green dashes
going round for a surge, a cyan ring that pulses for a slingshot, a broken red
one for being slowed, a fine white one for the moment after a wreck when
nothing can touch it. In a storm it crackles, in a dock mending rises off it.

**High and low quality are one picture at two prices.** Low has no glow pass
and draws at a lower resolution; it has the same colours, the same planet and
the same road, and its edges are smoothed. What glows is what gives off
light: a white hull in the sun no longer does. Behind a results sheet the
stage draws nothing at all.

**From behind the ship, what is said is said at the side.** The owner's note
on the Follow camera: _notifications come up centred and block the ship; they
should be smaller and off to the side._ From above, a word appears at the
ship it happened to; from behind, the middle of the screen *is* the player's
ship, so the same words — the damage numbers, BOOST, WIDE, WRECKED, who passed
whom, the lap time — go into a small feed down the right, under the buttons,
four lines at most. Other ships' numbers still ride on them, smaller. The
ship itself is clear of the panel along the bottom: the picture is slid up by
half of what the panel covers.

**READY and GO are said at the top**, in the gap between the running order
and the buttons, and not across the grid.

**It makes a sound.** The owner asked for basic ambience music, click and tap
indicators, and some sound effects. All of it is synthesised in the page, as
it is needed — there is not a sound file in the game:

- **Music** that is not a tune: four slow chords, a pad that swells into each,
  a note picked out over the top at no fixed time, and under a race a pulse on
  the chord's root. It does not loop, so it cannot be heard looping.
- **A click for every tap**, a different one for choosing a card, two rising
  notes for anything bought, two falling for anything sold, a low one for a
  tap that did nothing, a swell when a race starts.
- **The race**: the lights, an engine for the player's ship that rises with
  its speed (louder from behind it), and a sound for every event — boost,
  laser, missile, mine, EMP, a hit that is heavier the more it took, a wreck,
  running wide, a pass made and a pass suffered, a lap, salvage picked up, and
  a few notes at the line that go up for a podium and down for the back.
  **What happens to the player is heard; what happens to somebody else is
  overheard** — a quarter as loud, and never more than one of a kind at once —
  so ten ships are not ten times the noise.

A ♪ in the garage's bar and among the race's buttons turns it all off, and the
choice is remembered. A browser will not make a sound until the page has been
touched, so there is none before the first tap.

Every
ship carries a tag: its place, in its colour, and a bar for hull with a line
for shield — riding above the ship on a short lead, not on it, and from above
the ship stands on a ring of its team's colour (the player's has a second,
white). A tag never sits on the running order, the buttons or the panel. The
running order is a strip that reshuffles when somebody is
passed. The player's own hull, shield and abilities are along the bottom. A
word appears at a ship when something happens to it — a damage number, BOOST,
WIDE, WRECKED — and a line of text says the big things: who wrecked whom, who
the player passed. Pause, ×2, ×4, skip, and a Follow camera for the look of it.

**The results say where, why and what it paid**, in that order. Where: the
place and the gap. Why: up to four findings, each counted off the race just
run and the costly ones ending in what to buy — _Wrecked twice, 6.1s lost,
mostly missiles from Vex Ardo. More Hull or a Shield would have kept it
running._ Then a line per ability: how often it fired and what it did, or that
it never fired and why. Then the credits, itemised — what was picked up off
the road is its own line. **Which way everybody went** is there too, once
anybody has left the ring: the player's outings by name, and beside every
name in the order a mark for each outing that ship took, in the road's colour
— so the winner's way round can be read off the same list as the winner's
time.

## What has been measured

**The numbers below are kept, and checked.** `npm run arena:report` flies the
census, the ladder and the worth of everything and writes
`balance/baseline.json` and the page at `/star-race/design/balance.html`;
`npm run arena:check` flies a fresh, smaller run and fails if anything has
moved against the baseline by more than the noise in the two runs. Any number
in `tuning.ts`, `parts.ts` or `augments.ts` can be changed for one run with
`--set NAME=value`, and swept with `npm run arena:sweep -- NAME=a,b,c`, with
no file edited. Season _i_ is seed 1000 + 7919·_i_ in every tool.

### Club again: fewer wrecks, a hit that is pace, dearer experience (2026-12-16)

Lane `sim7`. The balance pass below left Club, the default league, much
harder and a ship wrecked about once a race. **What was found first**
(200 Club seasons, seeds 0 to 199, the ladder's new per-race table): every
seat lost 3.3 to 5 seconds a race to wrecks and 0.3 to wides, in races won in
42 s with 5.2 s from first to last, so wrecks were the race; nine wrecks in
ten were a weapon's. The seat was wrecked 1.2 to 1.75 times a race against
0.7 to 0.9 for the rivals round it, who carry more armour. A new script, the
_reader_, who buys a weapon and a shield or hull part before pace at a fair
price, landed four times the hits and was wrecked less, and did no better
than the regular (37% to race nine against 39%): a gun did not pay the seat
for its slot. And about half of the casual's fall was the script, not the
game: six weak parts had been given small pace chips, and a casual who reads
only the word Speed, Accel or Grip bought them (with the old list of pace
cards it reached race nine 33% of the time). The casual scripts now read the
size of the number as well as its name, as a person would.

**What changed**: every weapon does a quarter less damage (the Missile Rack,
which lands seldom, a seventh less) and a hull hit costs more time — the
target −20%, the shooter +30%, for a second (15% and 20%) — so a weapon is
paid in the places it takes on the road more than in wrecks; the Missile
Rack charges in 6s and the Bounty Hook in 2.2s; experience costs 6 credits
for 4 (it was 4): a full ship is dearer to grow, for the rivals as for the
player, which closes the gap to a player who never buys it; Club's rivals
misjudge 1 (it was 0.5), which pulled their ranks together, and Rookie's
1.2 (0.9), to stay the league that misjudges most; the Air Brake brakes a little less, the Governor gives more
speed and the Vault set counts held money for more. No rule changed.

Targets written before tuning; 200 Club seasons on each of seeds 0 to 199 and
200 to 399 (`--from 200`), ± one standard error, the census with the
All-rounder's brain in the seat, the worth of a part 60 seasons:

| Asked | Before | After (0–199 / 200–399) | Met? |
| --- | --- | --- | --- |
| Club: the casual who rerolls reaches race 9 at least 40% | 16% (23% on 100 seasons with the casual reading size) | 47% ±3.5 / 45% ±3.5 | yes |
| Club: the regular reaches race 9 at least 55% | 39% | 56% ±3.5 / 61% ±3.4 | yes |
| Club: the reader at least as far as the regular | 37% (two guns and a guard, as it was first written) | 57% ±3.5 / 51% ±3.5 | **on 0–199, not on 200–399** |
| Club: the searcher takes 20 to 35% of titles | 11% ±2.2 | 26% ±3.1 / 31% ±3.3 | yes |
| A ship wrecked 0.4 to 0.8 times a race in Club | 0.99 | 0.62 / 0.66 | yes |
| Every weapon at least a quarter of the best part's worth per 100 credits; the Pulse Laser over 18 | bar 11.7: Pulse 27, EMP 29, Shock 17, Bounty 16, Missile 15, **Mine 9.4** | bar 13.4 (Torque Coil 53.6): EMP 33.3, Pulse 22.3, Shock 20.4, Mine 18.3, Bounty 15.1, Missile 14.4 | yes |
| Rivals' average ranks within 2.5 of each other | 2.42 / 2.54 | 2.00 (Helix works 4.74 to Unbreakable 6.74) / 2.47 (Late braker 4.36 to Vault works 6.83) | yes, the second by a hair |
| No style over 20% of titles | Late braker 21% | 18% / 18% | yes |
| Rookie: the casual who rerolls takes at most half the titles | 56% ±3.5 | 62% ±3.4 | **no** |
| Rookie: the casual reaches race 9 at least 60% | 67% | 76% (cut at 8 24% ±3.0) | yes |
| Works: the searcher under 20% of titles | 3% | 5% ±1.5 | yes |
| Stretch: Vault and Tempo sets at four on 8% of ships at the end | 6%, 5% | Vault 6% / 5%, Tempo 5% / 5% | **no** |
| Stretch: Mine Layer over the bar | 9.4 under 11.7 | 18.3 over 13.4 | yes |

**What is still wrong.** The seat is still wrecked about once a race (0.8
to 1.3 by script) against 0.4 to 0.5 for the field round it: a ship built
for pace in Club carries less armour than the rivals do, and the reader, who
fits a shield or hull part, is wrecked least (0.83 to 0.86). Whether the
reader beats the regular is inside the noise (+1 on one range, −10 on the
other): reading the hull-hit line does not cost a player, and does not yet
win much. **Rookie is still a walkover for a player who rerolls** — no lever
tried moved it (misjudging 0.5, rivals that spend all, a nav part from race
2, three rerolls: 62 to 66% of titles; rivals that sell made it a wall, the
casual reaching race 9 34% of the time). The Vault works is still last in
Club on the second range (6.83): it spends, so its set's money-held pace
does little for it, and counting held money for more again (0.008 / 0.011)
brought it to 6.76 at the price of a four that is +44% speed on 40 credits
held, which was not taken. Crash Cage is under the bar (10.9). The sets'
fours at the end: Helix 20 to 22%, Drift 11%, Forge 9%, Aegis 7 to 8%.

**Checked again on seeds nobody tuned on** (the same day, a review; seasons
600 to 799, `--from 600`, 200 seasons a row, the worth 60; _before_ is the code
this lane started from, flown on the same seeds). Club: the casual who
rerolls reaches race nine 18% → 45% ±3.5, the regular 41% → 64% ±3.4, the
reader 62% ±3.4 (level with the regular, not ahead of it), the searcher's
titles 16% → 22% ±2.9. With the casual scripts reading only the word, as they
did before, on the new numbers: 42% and 58% — the targets are met by the
game's numbers, not by the script reading the size. A ship wrecked 0.96 →
0.61 times a race; the rivals' average ranks 2.61 → 1.81 best to worst; no
style over 18% of titles; Vault and Tempo fours 5% and 5%. The sprint is
better for it too (wrecks 1.04 → 0.67 a ship a race, ranks 2.53 → 1.93 best to worst, Vault and Tempo fours
6% and 6%). Works: the searcher 5% → 4% of titles. **Rookie moved the wrong
way**: the casual who rerolls takes 63% → 69% ±3.3 of titles, of which the
numbers are 2 points (65% with the old script) and the script's new reading
4; the casual reaches race nine 69% → 79%. The worth of a part per 100
credits (bar 13.4, Ground Effect 53.5): EMP 31.6, Shock Lance 21.5, Pulse
Laser 18.9, Missile Rack 16.9, Mine Layer 14.1, **Bounty Hook 13.2** — on
the bar, inside its error of about ±2.7, as Crash Cage (14.0) now is. **The
pass did not slow.** The middle of a Club field (a rival's brain in the
seat), never swapping, flown as a career started at every one of the 200
seasons in turn: 23.0 ±1.6 seasons to tier 30 (19% of starts over 24),
where it was 23.6 ±2.1 (35% over 24), at 571 Renown a season (560). The 26 given for it in the pass's section
above, and the 20 it was on these seeds, are one career each: one career's
order of seasons moves it by three either way. What did move is which
contracts that player finishes: _Constellation_ (15 stars) 44% → 23% and
_Nine slots_ 99% → 83% of seasons (experience is dearer), _And again_
41% → 24%; _Clean hands_ 37% → 44%; _Wrecking crew_ 47% → 46% (the regular
23% → 12%).

### The balance pass: a hit is pace, every set for any ship, the hulls level again (2026-12-15, later)

Lane `sim6`, Club and the Needle unless it says, season _i_ is seed 1000 +
7919·_i_, ± one standard error. The census is 200 seasons (`arena:census`,
the All-rounder's brain in the seat) and a second 200 (`--from 200`) where
it says 400; the worth of a part is 60 seasons of `arena:worth`. What was
asked, and whether it is met:

| Asked | Measured | Met? |
| --- | --- | --- |
| No part under a quarter of the best part's worth per credit | in the baseline's 60 seasons the best is Air Brake, 46.7 places a race per 100 credits, so the bar is 11.7: **Mine Layer is 9.4 ±2.3**, and Prospector and Crash Cage 11.9, Tollgate 12.0, Racing Line 12.4 are just over it. A run of the same 60 seasons before Forge's set became plating had the best at 53.1 and Mine Layer at 13.9: a part's figure moves by two or three between runs. (Before the pass: best 61.9, seventeen parts under its quarter.) | **no, for Mine Layer**; the rest yes |
| Weapons worth about double, or a time cost on a hit | a hit costs its target 15% for a second and speeds its shooter 20% for as long; per 100 credits (baseline) Pulse Laser 18 → 27, Missile Rack 9 → 15, Bounty Hook 2 → 16, Shock Lance 9 → 17, Mine Layer about 0 → 9, EMP 29 | yes, by the second route; the Pulse Laser is 1.5× |
| Forge's and Helix's sets do something for a ship with no weapon or ability | to such a ship, places a race each step (baseline): Helix two 0.16 ±0.05 and four 0.11 ±0.05; Forge, now plating, two 0.18 ±0.06 and four 0.08 ±0.04 (it was 0.07 ±0.08 and 0.01 ±0.01 with the ram, and nothing before) | yes |
| Rivals' average ranks within 2.5 of each other (Club) | 4.47 to 6.89, 2.42 (the next 200: 4.27 to 6.81, 2.54; before, 2.30 at 4.25 to 6.55) | on 200, not on the next 200 |
| Every set at four on at least 8% of ships at the last race | Helix 22%, Forge 9%, Aegis 8%, Drift 12%, **Vault 6%, Tempo 5%** (400 seasons; before: Forge 2.75%, Vault 1.4%, Tempo 1.85%) | **no, for Vault and Tempo** |
| No set strictly dominated | in places a race alone (baseline, table under _Parts_), Aegis (0.57, 0.45, 0.08) is above Tempo (0.38, 0.09, −0.03) and Vault (0.01, −0.01, −0.05) at every step; Helix, Forge and Drift are each best somewhere. Tempo's six carries momentum to the next race and Vault's sets pay money (+1 and +3 credits a race net, by the rule of thumb 0.46 and 1.4 places), which one race cannot see | **no, on race worth alone, for Tempo and Vault**; Vault not, counting its money |
| No style under 3% or over 20% of titles in Club | 3% (Tempo works, Vault works) to 21% (Late braker) on 200; on 400, Forge works 19%, Late braker 19%, Vault works 3%, Tempo works 3.5% (before: Late braker 24.6%, Tempo works 1.9%) | on 400; the Late braker is over on the first 200 |
| The hulls level within the noise | the same All-rounder on each, 200 seasons: Needle 5.57, Lantern 5.72, Anvil 5.70 (±0.2; before the retune, with hits that cost time: 5.88, 5.75, 5.28) | yes |
| The searcher under 20% of titles in Works | 3% ±1.2 (rank 6.32) | yes |
| Rookie's casual script reaches race 9 half the time | 67% ±3.3 (it was 70%) | yes |

**And the sprint** (200 seasons, `--length sprint`): titles 3% (Vault
works) to 19% (Late braker); the rivals' average ranks 4.53 to 7.24, **2.72**;
fours at the last race Helix 24%, Forge 9%, Aegis 8%, Drift 12%, **Vault 7%,
Tempo 6%**. The Vault works is last in both lengths (6.89 and 7.24): its
parts are slow for their price and pay in money, and a sprint has one stage
end for a vault to open at.

**What else moved.** A ship is wrecked about once a race in Club (0.99,
`arena:sweep`'s stock arm), where it was 0.72: a gun is worth carrying, so
more are carried, and the hits land. That is over the 0.4 to 0.8 Club was
held to, and is the first thing to look at next. The race-1 winner takes the
title 21% ±2.9 and the leader after stage one 30% ±3.2, as before.

**Club is harder than it was for a player who buys for pace — and it is
the default.** The ladder in Club (200 seasons a script, the baseline): the
casual buyer who rerolls reaches race nine 16% of the time (it was 52%), the
regular who also buys experience 39% (65%), and the pace-per-credit searcher
takes 11% ±2.2 of titles (35% ±3.4). The rivals did not get better at
shopping; their guns got better at costing a ship time, and the scripts read
a card only as far as Speed, Accel and Grip, so they carry no gun and little
armour into a field that does. Two levers were tried and are not enough:
Club's favourites at 1 instead of 0.7 (the casual with rerolls 20%, the
regular 43%) and every hull 130 instead of 100 (26% and 48%; wrecks 0.88 a
race; and the rivals' ranks spread to 2.85). **This is the open problem the
pass leaves**: Club as a middle league was A20's work and this pass has
undone part of it. A script that buys a gun when it has one to spare would
say whether it is the field or the scripts.

**Rookie** (200 seasons, `arena:ladder --league rookie`): its rivals now
look once more at the shop and leave nothing idle. The casual buyer who
rerolls took 70% ±3.2 of titles against Rookie as it was and takes 56%
±3.5; three rerolls was 58%, and Rookie rivals that bought experience made
the league a wall (the casual reached race nine 9% of the time). **It is
still a walkover for a player who rerolls** — the step that would change
that is experience, and it is the one that makes Rookie Club.

### Nine rivals of twelve, eight new augments, the sprint (2026-12-15)

Measured on lane `sim6`, Club league, stock hull; season _i_ is seed
1000 + 7919·_i_; ± is one standard error.

**The pool**, 100 seasons of `arena:census`, before the eight new augments
(each rival is counted over the seasons it was drawn for; a Forge rival is
drawn in about 80% of them):

| Who                  | Average place | Final four | Titles |
| -------------------- | ------------- | ---------- | ------ |
| the Forge rivals     | 4.20          |            | 24%    |
| Wren Halloway (wild) | 5.44          |            |        |
| the seat             | 5.82          | 36%        | 5%     |
| Pell Garrow (Vault)  | 6.25          |            |        |
| Lio Sendra (Tempo)   | 7.04          | 15%        | 1%     |

Before the pool the seat won 9% of seasons, reached the final four in 35% and
finished 5.57 on average. Lio Sendra is the weakest rival because the Tempo
house's parts are the weakest in a full field, not because of how he shops.

**What an augment is worth over a season**: `arena:worth -- --season`, 160
seasons, the allrounder seat takes the augment at its first offer against
the same season taking nothing then; places a race after the offer, in a
field of ten. Median 0.30.

| Augment        | Worth        | Augment         | Worth        |
| -------------- | ------------ | --------------- | ------------ |
| Extra Bay      | 0.71 ± 0.11  | Overclock       | 0.30         |
| Launch Control | 0.69 ± 0.10  | Clean Air       | 0.29         |
| Downforce      | 0.68 ± 0.09  | Scholar         | 0.27         |
| Overtuned      | 0.60         | Dealer          | 0.25         |
| Steady         | 0.60         | Cadence         | 0.24         |
| Keystone       | 0.55         | Helix emblem    | 0.23         |
| Windfall       | 0.52         | Hot Restart     | 0.23         |
| Reinforced     | 0.51         | Supply Line     | 0.21         |
| Second Wind    | 0.50         | Underdog        | 0.17         |
| Slipstreamer   | 0.50         | Forge emblem    | 0.06         |
| Deflectors     | 0.41         | Reserves        | 0.02         |
| Sponsor        | 0.38         | Tempo emblem    | 0.00         |
| Drift emblem   | 0.38         | Banker          | −0.01        |
| Aegis emblem   | 0.31         | Vault emblem    | −0.05        |
|                |              | Strongroom      | −0.07 ± 0.08 |

The errors run 0.08 to 0.11. **In the seat of the house it is for**, 120
seasons each: a Tempo seat gets 0.28 ± 0.09 from Cadence and 0.09 from the
Tempo emblem (Sponsor 0.39); a Vault seat gets 0.15 ± 0.09 from the Vault
emblem and −0.07 ± 0.08 from Strongroom (Sponsor 0.28).

**Per race**, `arena:worth`, 40 seasons, with the cuts already made except
Launch Control (still +16 then): Launch 0.90, Steady 0.75, Downforce 0.73,
Reinforced 0.72, Slipstreamer 0.71, Second Wind 0.68, Overtuned 0.67,
Keystone 0.42, Deflectors 0.37, Clean Air 0.32, Underdog 0.20, Cadence 0.16,
Hot Restart 0.14, Overclock 0.14, Reserves 0.11; median 0.42. Before the
cuts, Downforce +18 was 1.41 and Launch Control +22 was 1.04.

**The sprint ship**, 30 seasons, the allrounder seat at the last race: a full
season ends with 15.4 stars fitted and 2.1 three-star mods; a sprint with its
+6 purse ends with 12.5 and 0.7; a sprint without the purse ended with 10.1
and none. **The sprint's contracts and Renown**, 60 seasons of
`arena:renown -- --length sprint` in Club, with the eight new augments: only
Constellation (15 stars) is done in under one sprint in ten (0% by the rival
script, 7% by the regular), so it alone is marked _seldom done in a sprint_.
Clean Hands (six clean races) is halved by a sprint, 50% to 25% for the rival
script and 17% to 3% for the regular one, and is not marked; it is the next
to mark if the line is drawn for the weaker player. A sprint pays the rival
script 318 ± 16 Renown and the regular 229 ± 13, against 442 ± 25 and 272 ±
17 for a full season: more a race, less a season.

### Favourites in Club, three leagues, hulls (2026-12-15, before the balance pass)

Everything in this part is 200 seasons, seeds 1000 to 1,576,881, unless it
says otherwise; ± is one standard error; all of it was flown on the code as
it is. `--league` and `--hull` are options of `arena:census` and
`arena:ladder`, and the Club rows are `balance/baseline.json`. **The tables
further down this section were measured with the rivals' earlier judgement**
(weights and counts, `shopAs`), before hulls and before one copy was a mod;
they are kept as the record of how the game got here, and where one of them
disagrees with this part, this part is the game. The worth-of-a-part table
just below was measured in that earlier field too: it is what `RIVAL_WORTH`
was written from, and the page at `/star-race/design/balance.html` has it as
it measures now.

**The ladder: scripted players in the seat, in each league** (share of
seasons; a fair share of titles is 10%, of the final four 40%). The three
casual scripts are people who have understood one more thing each: that a
part fits and three spares add a star; that there is a reroll button; that
there is an experience button. They read the cards only as far as Speed,
Accel and Grip.

| In the seat | League | Titles | Final four | Reaches race 9 | Average rank | Stars at the end |
| --- | --- | --- | --- | --- | --- | --- |
| Buys the leftmost thing it can afford | Rookie | 0% ±0.0 | 2% | 21% ±2.9 | 8.71 ±0.11 | 7.2 |
| **Fits what is new, pace first, and collects spares; never rerolls, never levels** | **Rookie** | **12% ±2.3** | 45% | **77% ±3.0** | 5.17 ±0.20 | 11.5 |
| **The same, and rerolls up to six times a visit** | **Rookie** | **63% ±3.4** | 86% | **94% ±1.7** | 2.18 ±0.15 | 20.1 |
| The same again, and buys experience whenever its ship is full | Rookie | 70% ±3.3 | 94% | 100% ±0.5 | 1.72 ±0.10 | 18.3 |
| Pace-per-credit searcher | Rookie | 100% ±0.5 | 100% | 100% ±0.0 | 1.00 ±0.01 | 16.2 |
| Buys the leftmost thing it can afford | Club | 0% ±0.0 | 0% | 1% ±0.7 | 9.90 ±0.03 | 7.0 |
| Fits what is new, pace first, and collects spares; never rerolls, never levels | Club | 0% ±0.0 | 1% | 15% ±2.5 | 9.09 ±0.10 | 9.5 |
| **The same, and rerolls up to six times a visit** | **Club** | **6% ±1.6** | 24% | **52% ±3.5** | 6.93 ±0.21 | 16.0 |
| **The same again, and buys experience whenever its ship is full** | **Club** | **2% ±1.0** | 25% | **65% ±3.4** | 6.44 ±0.17 | 13.6 |
| Flat out as the rivals shopped until 2026-12-14 | Club | 13% ±2.3 | 53% | 83% ±2.7 | 4.63 ±0.19 | 14.9 |
| Flat out's brain of today, in the seat | Club | 8% ±1.9 | 44% | 74% ±3.1 | 5.21 ±0.19 | 14.1 |
| **Pace-per-credit searcher** | **Club** | **35% ±3.4** | 80% | **92% ±1.9** | 3.01 ±0.17 | 15.2 |
| The same, and rerolls up to six times a visit | Works | 1% ±0.7 | 9% | 24% ±3.0 | 8.63 ±0.15 | 14.0 |
| The same again, and buys experience whenever its ship is full | Works | 1% ±0.5 | 5% | 32% ±3.3 | 8.35 ±0.13 | 11.6 |
| Flat out as the rivals shopped until 2026-12-14 | Works | 3% ±1.1 | 22% | 58% ±3.5 | 6.83 ±0.17 | 13.0 |
| Flat out's brain of today, in the seat | Works | 9% ±2.0 | 52% | 85% ±2.6 | 4.62 ±0.17 | 14.6 |
| **Pace-per-credit searcher** | **Works** | **14% ±2.4** | 59% | **82% ±2.7** | 4.58 ±0.19 | 13.9 |

**Read as three leagues.** _Rookie_ can be survived by somebody who never
rerolls (77% reach race nine) and is won by anybody who does: the casual
buyer with rerolls takes 63% of titles. That is gentler than a first league
needs to be, and it was not changed: the bound asked of it is the other one.
_Club_ is a middle: the same player reaches race nine 52% of the time, and
65% with experience too — and still takes very few titles
(2% ±1.0), because the rivals known by drives and wings are not
wrong about those. Buying experience whenever the ship is full gets a script
through the cut and costs it stars (13.6 at the end against 16.0), which is why
the regular reaches race nine more often than the casual who rerolls and wins
no more. The searcher takes 35% ±3.4: Club can be beaten by shopping for
pace, three seasons in ten. _Works_ gives the searcher 14% ±2.4 — under the
20% asked of it — and one of its own rivals' brains in the seat 9% ±2.0.
Until 2026-12-15 Club was a wall for the same scripts (the casual with
rerolls reached race nine 25% of the time, the regular 40%, and the searcher
took 23% ±3.0); what changed it is under _The leagues_.

**What each thing the brain does is worth**, by taking it away from the Works
rivals: the searcher's titles and average rank against them, 100 seasons each
(seeds 1000 to 784,981; the direction is what to read, and a paired
`arena:sweep` is the tool for more).

| The Works rivals, but… | Searcher's titles | Its rank |
| --- | --- | --- |
| as they ship | 13% ±3.4 | 4.57 |
| they never sell or swap a mod | 59% ±4.9 | 2.13 |
| they do not spend down | 12% ±3.2 | 4.68 |
| six paid rerolls a visit, not thirty | 13% ±3.4 | 4.58 |
| they believe all of the worth table | 15% ±3.6 | 4.62 |
| no signatures at all (`pride` 0) | 16% ±3.7 | 5.09 |
| they want a navigator only from the second cut | 17% ±3.8 | 4.88 |
| they have Club's favourites (`fancy` 0.7) | 35% ±4.8 | 2.98 |

**Selling and swapping is most of what a Works rival's judgement is worth,
and being right about parts is the rest.** Spending down, thirty rerolls for
six, how much of the table it believes, its signature and an early navigator
each move the searcher by less than this table can see. The signature and the
navigator are kept for what they are, not what they win: a signature is who a
rival is, and a rival that steers is one the route screen can show a player.

**The Club field** — the default — with the All-rounder's brain in the seat
on the Needle.

| Rival | Titles | Final four | Cut at 8 | Average rank | Wrecks a race | Two signature mods by race 6 | Mods by type at race 8: drive / aero / bulwark / arms / tech / nav | Stars at the end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flat out | 16% ±2.6 | 52% | 15% | 4.43 | 0.96 | 98% | 3.1 / 1.9 / 1.2 / 0.6 / 0.8 / 1.1 | 14.8 |
| Late braker | 18% ±2.7 | 55% | 21% | 4.45 | 0.83 | 98% | 2.1 / 3.0 / 1.2 / 0.6 / 0.7 / 1.1 | 14.9 |
| Forge works | 23% ±3.0 | 57% | 24% | 4.46 | 0.70 | 74% | 2.3 / 2.3 / 1.1 / 0.9 / 1.0 / 1.1 | 14.6 |
| Drift works | 5% ±1.5 | 41% | 24% | 5.42 | 0.99 | 96% | 2.5 / 2.0 / 1.2 / 0.5 / 1.1 / 1.3 | 14.0 |
| (the seat: no signature) | 10% ±2.1 | 43% | 30% | 5.47 | 0.77 | — | 2.2 / 2.1 / 1.4 / 0.8 / 0.9 / 1.1 | 13.6 |
| Gunship | 7% ±1.8 | 32% | 30% | 5.87 | 0.61 | 38% | 1.9 / 1.8 / 1.1 / 1.8 / 0.9 / 1.1 | 12.9 |
| Helix works | 7% ±1.8 | 35% | 35% | 5.94 | 0.71 | 63% | 2.2 / 2.1 / 1.1 / 1.3 / 0.8 / 1.1 | 13.1 |
| Aegis works | 5% ±1.5 | 29% | 34% | 6.13 | 0.67 | 93% | 2.3 / 1.9 / 1.6 / 0.9 / 0.8 / 1.1 | 13.3 |
| Reactor build | 7% ±1.7 | 29% | 45% | 6.38 | 0.53 | 64% | 2.3 / 1.8 / 1.4 / 0.8 / 1.2 / 1.1 | 12.6 |
| Unbreakable | 4% ±1.4 | 30% | 45% | 6.44 | 0.40 | 92% | 1.9 / 1.9 / 2.6 / 0.6 / 0.7 / 1.0 | 12.8 |

**A more level field than it was, and still not level.** The rivals' average
rank runs from 4.43 to 6.44 (without favourites, 3.83 to 7.68), and
Forge works, Late braker and Flat out take 57% of titles between them. The
order is still the order of what each is known by — drives and wings at the top,
armour and gadgets at the bottom — because a favourite is never one of a
rival's own three parts, so the rivals known by pace are the ones that stay
right about pace. The seat is the one racer with no signature at all, so
everything it flies can be a favourite: its average rank was 4.25 in a Club
without them and is 5.47 now (13% of titles, and 10%). A person in the seat
has no favourites they did not choose.

**The three leagues as fields** (the All-rounder's brain in the seat).
_Signature_: of the grids of race six a rival was on, the share it was on with
two or more of its three signature mods fitted, averaged over the nine.
_Distance_: sort each rival's race-eight ship by type, and count the mods by
which two rivals differ, averaged over every pair.

| League | Race-1 winner takes the title | Stage-1 leader does | Titles, best to worst | Rivals' average rank, best to worst | Signature by race 6 | Distance between two rivals | Wrecks a ship a race | A race is won in | First to last | Mods / stars at race 8 | at race 16 | Steering at race 5 / 8 | The final four end holding |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Rookie | 25% ±3.1 | 37% ±3.4 | 28% to 3% | 3.48 to 7.45 | 46% | 1.27 mods | 0.07 | 41.5 s | 3.2 s | 6.1 / 7.9 | 7.7 / 11.0 | 52% / 67% | 151.6 |
| **Club** | 24% ±3.0 | 34% ±3.3 | 23% to 4% | 4.43 to 6.44 | 79% | 1.99 mods | 0.72 | 40.9 s | 4.8 s | 8.6 / 10.3 | 9.0 / 17.1 | 78% / 92% | 9.0 |
| Works | 22% ±2.9 | 42% ±3.5 | 27% to 1% | 4.17 to 7.58 | 89% | 2.60 mods | 0.79 | 39.8 s | 4.4 s | 8.6 / 10.3 | 9.0 / 16.7 | 89% / 98% | 8.2 |

**Read honestly.** _Club_ is where a rival is most like a field of
characters with something to see: a signature four times in five, a ship
wrecked 0.72 times a race. Of the nine, the ones whose signature is slowest to
come are Gunship 38%, Helix works 63% and Reactor build 64%. _Works_ is the
most itself (89%) and much less level than Club (its rivals' ranks run 4.17
to 7.58).
**_Rookie_ is not much of a race to watch**: its rivals never reroll, never
sell and never buy experience, so they fill six slots from the shops they are
dealt, buy little after that and bank the rest — a ship is wrecked 0.07
times a race, a rival has its signature 46% of the time, and the final four
end the season holding 152 credits. It does what was asked of it and
nothing else.

**Money.** A Club rival goes to the grid of every race holding between
1.0 and 2.8 credits, and a Works one between 1.0 and 1.6; the final
four end the season holding 9.0 and 8.2 — eight of which is the pay for the
last race, which nobody can spend. A Rookie rival goes to race eight holding
58 and to race sixteen holding 140.

**Steering.** With forks on the circuit, the share of rivals with a navigator
fitted at races five, six and eight: 78%, 86% and 92% in Club, 89%, 96% and
98% in Works, 52%, 52% and 67% in Rookie.

**The dash.** About one ship in 17 comes away with a leftover
(6% in Club): a rival with the nerve went for a reward a slower ship ahead
of it wanted, and lost the race to it.

**The hulls are probably not level.** The same shopper (the All-rounder's brain) in the
seat on each hull in turn, Club, 200 seasons each, the nine rivals on theirs:

| Seat's hull | Titles | Final four | Cut at 8 | Average rank | Wrecks a race |
| --- | --- | --- | --- | --- | --- |
| Needle | 10% ±2.1 | 43% | 30% | 5.47 ±0.20 | 0.77 |
| Lantern | 9% ±2.0 | 36% | 37% | 5.92 ±0.21 | 0.70 |
| Anvil | 13% ±2.3 | 47% | 27% | 5.20 ±0.21 | 0.61 |

Anvil to Lantern is 0.71 of a rank, which is 2.4 standard errors of the
difference between two of these rows. On the game as it was released on
2026-12-14 the same three runs gave 4.25, 4.62 and 4.12 (±0.18): the same
order, 0.50 of a rank, and it was written down as level. Twice in the same
order is harder to call luck than once: the Lantern looks about half a rank
behind the Anvil. By hull, the rivals' titles in the Club table above:
Needle 28%, Lantern 30%, Anvil 34% — but that is the shoppers as much as the
hulls. **Nothing has been done about it**: it is the hulls' numbers
(`HULL_TRAITS`), not the leagues', and it wants its own measurement — more
seasons, and the same shopper on each hull against the same field.

**What these runs do not say.** A bot does not build around its hull, its
league or a rival's habits, and a person will — and a rival's favourite is
exactly the kind of thing a person can see and use, and a script cannot. The
seat was always seat one. Nothing here was watched: whether a rival flying a
part it should not _reads_ as a mistake on the track is a question for
somebody with a phone in their hand. And 200 seasons resolves three points of
title share, not one: between 33% and 38% for the searcher in Club there
is nothing to choose, and the regular's 2% is 4 seasons in 200.


`npm run arena:worth -- --seasons 60` — what a part is worth **in a full
field**. A season is played as usual; before races 2, 6, 10 and 14 one rival's
race is flown four times as it is and four times with each change to its ship,
on the same dice, and the difference is the worth. A new one-star mod is
compared with the same ship carrying an _emblem_ of that part's faction, so a
set it completes is not counted as the part's. ± is one standard error over
the ships it was tried on. (This replaces `arena:parts`, which flew one ship
alone on an empty road and so read zero for every weapon, all the armour and
everything that needs company — thirteen parts of the twenty-four.)

| Part | Tier | A mod costs | Places a race | Seconds a race | Places per 100 credits | Ships |
| --- | --- | --- | --- | --- | --- | --- |
| Ion Thruster | 1 | 3 | 1.67 ±0.31 | 1.28 ±0.21 | 56 | 28 |
| Torque Coil | 1 | 3 | 1.45 ±0.18 | 1.08 ±0.11 | 48 | 59 |
| Air Brake | 1 | 3 | 1.42 ±0.15 | 1.08 ±0.11 | 47 | 78 |
| Winglets | 1 | 3 | 1.30 ±0.16 | 0.92 ±0.11 | 43 | 58 |
| Fusion Drive | 3 | 9 | 2.22 ±0.15 | 1.66 ±0.11 | 25 | 162 |
| Ground Effect | 3 | 9 | 1.91 ±0.13 | 1.45 ±0.07 | 21 | 165 |
| Pulse Laser | 1 | 3 | 0.56 ±0.07 | -0.07 ±0.06 | 19 | 190 |
| Hull Plating | 1 | 3 | 0.54 ±0.06 | 0.50 ±0.06 | 18 | 195 |
| Tow Scoop | 2 | 6 | 1.06 ±0.09 | 0.82 ±0.06 | 18 | 230 |
| Shield Cell | 1 | 3 | 0.50 ±0.06 | 0.43 ±0.05 | 17 | 197 |
| Afterburner | 2 | 6 | 0.95 ±0.09 | 0.80 ±0.07 | 16 | 190 |
| EMP | 3 | 9 | 1.40 ±0.10 | 0.12 ±0.06 | 16 | 224 |
| Gyro | 2 | 6 | 0.85 ±0.09 | 0.59 ±0.06 | 14 | 200 |
| Repair Drone | 2 | 6 | 0.71 ±0.08 | 0.62 ±0.07 | 12 | 227 |
| Missile Rack | 2 | 6 | 0.66 ±0.06 | -0.13 ±0.06 | 11 | 219 |
| Debris Scanner | 1 | 3 | 0.31 ±0.06 | 0.33 ±0.06 | 10 | 179 |
| Jammer | 2 | 6 | 0.44 ±0.06 | 0.43 ±0.05 | 7 | 227 |
| Reactive Armor | 3 | 9 | 0.66 ±0.07 | 0.55 ±0.06 | 7 | 228 |
| Evasion Plotter | 2 | 6 | 0.42 ±0.06 | 0.45 ±0.05 | 7 | 211 |
| Capacitor | 1 | 3 | 0.08 ±0.04 | 0.04 ±0.03 | 3 | 219 |
| Mine Layer | 2 | 6 | 0.14 ±0.05 | -0.20 ±0.05 | 2 | 230 |
| Prospector | 2 | 6 | 0.14 ±0.07 | 0.10 ±0.07 | 2 | 195 |
| Race Uplink | 3 | 9 | 0.15 ±0.05 | 0.14 ±0.05 | 2 | 213 |
| Salvage Rig | 2 | 6 | 0.00 ±0.00 | 0.00 ±0.00 | 0 | 224 |

The four cheap pace parts are worth forty to fifty-five places per hundred
credits and nothing else is worth twenty-five; six parts are under eight, and
the Salvage Rig is worth nothing on the track by construction. A weapon wins
places and no time. A part is tried only on ships that do not carry it, so the
cheap pace parts have the fewest ships, and those the weaker ones.

A set bonus alone, switched on with emblems, on ships that can use it and
ships that cannot (a Forge set with no weapon, a Helix set with no ability):

| Step | The ship | Places a race | Seconds a race | Ships |
| --- | --- | --- | --- | --- |
| Helix, to the 2-set | can use it | 0.17 ±0.12 | 0.05 ±0.10 | 66 |
| Helix, to the 2-set | **cannot use it** | 0.00 ±0.00 | 0.00 ±0.00 | 110 |
| Helix, to the 4-set | can use it | 0.39 ±0.14 | 0.12 ±0.18 | 58 |
| Helix, to the 4-set | **cannot use it** | 0.00 ±0.00 | 0.00 ±0.00 | 4 |
| Forge, to the 2-set | can use it | 0.51 ±0.14 | -0.07 ±0.10 | 48 |
| Forge, to the 2-set | **cannot use it** | 0.00 ±0.00 | 0.00 ±0.00 | 92 |
| Forge, to the 4-set | can use it | 0.34 ±0.17 | -0.09 ±0.22 | 29 |
| Forge, to the 4-set | **cannot use it** | 0.00 ±0.00 | 0.00 ±0.00 | 60 |
| Aegis, to the 2-set | can use it | 1.16 ±0.17 | 0.87 ±0.12 | 42 |
| Aegis, to the 4-set | can use it | 0.78 ±0.08 | 0.79 ±0.08 | 181 |
| Drift, to the 2-set | can use it | 0.85 ±0.12 | 0.57 ±0.08 | 107 |
| Drift, to the 4-set | can use it | 0.44 ±0.10 | 0.34 ±0.10 | 116 |

`npm run arena:balance -- --seasons 200` — ten styles, the all-rounder in the
player's seat; sixteen races, a solo run in the middle of each stage, a ring
that grows and forks dealt again at every cut. A fair share of titles is 10%.
_With nav_ is the share of a style's races on a circuit with forks in which
it had a navigation part fitted. _Solo_ is where it finished its solo runs as
a share of the field — lower is better — and what a run paid it.

| Style         | Titles | Cut | Slots | Stars | With nav | Solo | Credits a run |
| ------------- | ------ | --- | ----- | ----- | -------- | ---- | ------------- |
| Forge works   | 14%    | 66% | 6.8   | 11.4  | 56%      | 0.64 | 1.7           |
| Flat out      | 14%    | 41% | 6.9   | 12.5  | 61%      | 0.34 | 3.6           |
| Late braker   | 14%    | 49% | 6.9   | 12.0  | 62%      | 0.47 | 2.7           |
| Unbreakable   | 11%    | 44% | 6.9   | 12.6  | 58%      | 0.53 | 2.4           |
| Helix works   | 11%    | 71% | 6.9   | 11.8  | 56%      | 0.62 | 1.8           |
| All-rounder   | 11%    | 53% | 6.9   | 13.2  | 75%      | 0.51 | 2.5           |
| Gunship       | 9%     | 74% | 6.8   | 11.0  | 55%      | 0.66 | 1.4           |
| Drift works   | 7%     | 64% | 6.9   | 11.8  | 64%      | 0.70 | 1.4           |
| Aegis works   | 6%     | 64% | 6.9   | 12.3  | 67%      | 0.65 | 1.6           |
| Reactor build | 5%     | 75% | 6.9   | 11.3  | 66%      | 0.67 | 1.5           |

**All ten styles are between 5% and 14%**, the flattest this table has been.
A longer season is a longer time for a build that starts badly to come good:
the leader at the first cut takes the title **28%** of the time, from 42%
when there were ten races. Ships are more finished — 11 to 13 stars across
seven slots, from 9 to 11 — because sixteen races and four solo runs pay
about 150 credits where ten races paid 85.

**The solo run pays the fast.** Flat out is paid 3.6 credits a run and the
Gunship 1.4: a ship built to be quick alone is quick alone. Nobody in the
field wrecked on the strip — every rival carries enough hull by then — so in
practice it is a test of engine and grip. And it is money to the racers who
were already ahead: the champion earns 10.7 credits a race and the last
racer 7.6, forty per cent more, where it was twenty.

**The winner's race is 40.6 seconds on average**, from 37.8: the ring is a
third longer by the last stage, and ships are faster by then.

**As the season is now** — nobody cut after the first stage, three cut after
the second and the third, the ring growing in the middle of a stage, and
dash prizes that are mostly credits and components — 200 seasons flown by
autopilots:

| Style         | Titles | Cut | When (cut 1 / cut 2) |
| ------------- | ------ | --- | -------------------- |
| Flat out      | 23%    | 39% | 27 / 50              |
| Late braker   | 16%    | 50% | 45 / 55              |
| All-rounder   | 14%    | 53% | 60 / 45              |
| Unbreakable   | 11%    | 45% | 17 / 73              |
| Helix works   | 9%     | 72% | 85 / 58              |
| Forge works   | 8%     | 68% | 94 / 42              |
| Gunship       | 6%     | 78% | 89 / 67              |
| Aegis works   | 6%     | 60% | 45 / 75              |
| Drift works   | 5%     | 61% | 51 / 71              |
| Reactor build | 4%     | 76% | 87 / 64              |

**That is less even than it was**: 4% to 23%, where the tables above run 5%
to 16%. Flat out has gained most. Nothing has been tuned for it: eight races
with all ten ships, and then three gone at once, is a different season from
two gone after four races, and which of those did this has not been measured
apart. Every ship ends with all seven slots and 13 to 14.5 stars.

**Three alike to a mod, nine slots, and the cut before the dash**
(2026-12-14) — 200 seasons flown by autopilots, against the same 200 on the
rules of the day before:

| Style         | Titles | Cut | Slots | Stars |
| ------------- | ------ | --- | ----- | ----- |
| Flat out      | 20%    | 34% | 7.9   | 15.7  |
| Late braker   | 18%    | 48% | 7.4   | 14.6  |
| All-rounder   | 13%    | 47% | 7.7   | 14.1  |
| Drift works   | 12%    | 58% | 7.4   | 13.8  |
| Forge works   | 11%    | 62% | 7.3   | 13.6  |
| Gunship       | 8%     | 70% | 7.1   | 13.3  |
| Unbreakable   | 7%     | 61% | 7.2   | 13.8  |
| Aegis works   | 6%     | 61% | 7.3   | 14.0  |
| Helix works   | 4%     | 84% | 6.7   | 12.3  |
| Reactor build | 4%     | 77% | 7.4   | 12.5  |

About as uneven as it was (21% to 5% the day before), and not tuned. Slots
and stars here are averaged over every race a style ran, so they are lower
than a ship's last race.

**That table was measured with four things wrong in the rivals, and one of
them was the table's own.** The style in the player's seat — the All-rounder
— was visiting the shop twice a round where every rival went once, so its
row was not a rival's row; a rival collecting a star for a mod it already
flew counted that star as a new mod, found no slot for it, and stopped
buying; a rival went after dash mods it already had at three stars, and kept
components that could never become anything; and the shop dealt components
for mods that were finished. All four are fixed. The same 200 seeds, after
(and, in brackets, the table above):

| Style         | Titles    | Avg rank    | Cut       | Slots     | Stars       |
| ------------- | --------- | ----------- | --------- | --------- | ----------- |
| Flat out      | 23% (20%) | 3.95 (3.75) | 36% (34%) | 8.2 (7.9) | 16.3 (15.7) |
| Late braker   | 17% (18%) | 4.39 (4.69) | 42% (48%) | 8.0 (7.4) | 15.9 (14.6) |
| Unbreakable   | 12% (7%)  | 5.13 (5.57) | 56% (61%) | 8.0 (7.2) | 15.4 (13.8) |
| Drift works   | 11% (12%) | 5.29 (5.33) | 61% (58%) | 8.0 (7.4) | 14.6 (13.8) |
| Forge works   | 11% (11%) | 5.38 (5.55) | 59% (62%) | 7.8 (7.3) | 14.3 (13.6) |
| All-rounder   | 10% (13%) | 5.07 (4.72) | 53% (47%) | 8.1 (7.7) | 14.3 (14.1) |
| Aegis works   | 9% (6%)   | 5.29 (5.38) | 60% (61%) | 7.9 (7.3) | 15.0 (14.0) |
| Gunship       | 7% (8%)   | 6.18 (5.93) | 71% (70%) | 7.5 (7.1) | 13.6 (13.3) |
| Reactor build | 3% (4%)   | 6.67 (6.70) | 78% (77%) | 7.7 (7.4) | 12.7 (12.5) |
| Helix works   | 0% (4%)   | 7.65 (7.36) | 87% (84%) | 7.2 (6.7) | 12.2 (12.3) |

With the seat fixed and nothing else, the All-rounder took **6%** of titles
at an average rank of 5.64: that is what its 13% and 4.72 were worth. The
other three fixes bring it back to 10%, because they help every rival that
is not built on pace alone. The spread is no narrower — 0% to 23% — and
Helix works, cut at race eight in 124 seasons of 200, did not win one. That
is the catalogue's doing, not the shop's, and nothing here was tuned for it.
One standard error on a share of titles at 200 seasons is about two and a
half points.

**The snowball is worse than the table below it says.** On these 200 seasons
the winner of race one takes the title 24% of the time (it read 23%) and
**the leader after the first stage 43%** (it read 34%). Most of that moved
with the seat fix alone — 27% and 42% — so the 34% was partly the seat
shopping twice; one standard error on it is three and a half points. The
choice of a first-tier-only shop for a three-slot ship was made on the 34%.
It has not been measured again against the alternatives.

**What a rival's ship is, on the way there** (100 seasons; the day before in
brackets):

| Going into | Mods fitted | Slots     | Stars       | Every slot filled |
| ---------- | ----------- | --------- | ----------- | ----------------- |
| Pacing lap 1 | 0.5 (1.9) | 3.0 (3.0) | 0.5 (2.0)   | 0% (9%)           |
| Race 1     | 2.9 (5.0)   | 3.9 (5.3) | 4.3 (5.9)   | 7% (68%)          |
| Race 4     | 3.4 (6.2)   | 4.3 (6.4) | 6.9 (8.2)   | 14% (80%)         |
| Race 8     | 5.2 (7.0)   | 5.9 (7.0) | 10.4 (12.0) | 25% (100%)        |
| Race 12    | 6.6 (7.0)   | 7.3 (7.0) | 13.6 (13.8) | 22% (100%)        |
| Race 16    | 7.7 (7.0)   | 8.4 (7.0) | 17.4 (15.8) | 26% (100%)        |

**A ship is thinner for the first half of a season and better finished at the
end of it**, and it is almost never full: what a racer is short of is no
longer slots but kits. Nearly half the field flies the first pacing lap on a
bare hull (it was nobody), and nobody the first race. A rival holds two or
three components in waiting all season, on a bench that grows from three
places to five. It ends with about 22 credits it found nothing to spend on.

Part of that was the slot miscount. After the rival fixes above, on the same
100 seasons: 3.1 mods in 3.9 slots at race one and 17% of ships full; 5.9 in
6.5 and 33% at race eight; 7.4 in 8.0 and 44% at race twelve; **8.6 in 8.9,
18.9 stars and 70% full at race sixteen**. A rival goes into the last race
holding about 14 credits where it held 22.

**The snowball, and the one number changed for it.** With three alike to a
mod and the shop as it was — 72% first tier and 28% second for a three-slot
ship — the winner of race one took the title **36%** of the time and the
leader after the first stage **45%**, from 22% and 32% the day before: who
had a kit built by race one was luck, and the lead kept. Four shops were
flown, 200 seasons each:

| A three-slot ship's shop      | Start | Race-1 winner takes the title | Stage-1 leader | Mods at race 1 |
| ----------------------------- | ----- | ----------------------------- | -------------- | -------------- |
| 72% / 28%, as it was          | 6     | 36%                           | 45%            | 2.4            |
| **first tier only** (adopted) | 6     | **23%**                       | **34%**        | 2.9            |
| 72% / 28%                     | 10    | 31%                           | 42%            | 2.5            |
| first tier only               | 10    | 25%                           | 36%            | 3.0            |

Fewer different things to collect is what does it; more money to collect
them with does not.

**The winner's race is 39.9 seconds**, from 41.0, and first to last is 5.7
seconds from 6.5. The champion earns 10.4 credits a race and the last racer
7.3.

**The dash, now that the cut comes first**: 600 flown, 400 of them by the
seven or four the cut had left. A style takes about half a mod, two credits
and a fifth of a point from one. Nobody missed a reward.

**The dash**, same run, three a season, flown with nobody's hands on it.
What a style took from one, on average:

| Style         | Credits | Components | Experience | Points |
| ------------- | ------- | ---------- | ---------- | ------ |
| Gunship       | 2.9     | 0.22       | 0.8        | 0.31   |
| Helix works   | 2.7     | 0.29       | 0.6        | 0.29   |
| Reactor build | 2.9     | 0.30       | 0.6        | 0.25   |
| Late braker   | 2.6     | 0.29       | 0.7        | 0.24   |
| Forge works   | 2.9     | 0.28       | 0.7        | 0.23   |
| Aegis works   | 2.8     | 0.26       | 0.6        | 0.22   |
| Drift works   | 3.0     | 0.25       | 0.7        | 0.21   |
| All-rounder   | 2.7     | 0.29       | 0.7        | 0.18   |
| Unbreakable   | 2.5     | 0.29       | 0.7        | 0.18   |
| Flat out      | 2.9     | 0.26       | 0.6        | 0.13   |

It is nearly the same for everybody, which is what sixteen rewards for ten
ships does: the head start decides who has the eight credits and who has the
two, not who has something. The points go, more than twice as often, to the
styles that are cut most. **No rival ever missed**: they are let go in order,
they want different things, and they turn off for one another. **The rewards
changed who was cut at 25 of 400 cuts** — one in sixteen. Titles over the
same 200 seasons: 21 / 16 / 15 / 11 / 8 / 8 / 8 / 6 / 5 / 5.

**What the brakes are worth**, one ship alone to the leftmost reward: braking
when the screen says to is 0.4 to 0.6 seconds quicker than never braking, and
1.5 for a very fast ship. Never braking, a ship runs wide five times on the
way and still gets there.

**What each road is, for the ships rivals actually have at race six** (96 of
them): seconds a lap against the ring through the same fork, for the quickest
ship, the median and the slowest:

| Road                       | Least  | Median | Most   | And                      |
| -------------------------- | ------ | ------ | ------ | ------------------------ |
| A lane (any)               | +0.21  | +0.24  | +0.41  | 17 hull, 5.6s of charge, or a credit |
| The Long Bow               | −0.14  | −0.09  | +0.22  | no tight corners         |
| The Breakers               | −0.42  | −0.21  | +0.21  | −18 hull                 |
| The Sling                  | −0.63  | −0.47  | −0.32  |                          |
| A loop that pays           | +0.18  | +0.24  | +0.34  | 15 hull, 5.1s, or a credit |
| The Sling, as a second road| −0.25  | −0.12  | +0.03  |                          |
| A second road that pays    | +0.18  | +0.40  | +0.92  | 17 hull, 5.7s, or a credit |

Into the infield a loop is nine units longer and three or four hundredths
slower. (Those are from before the season was lengthened; the roads have not
changed.) **Which roads the rivals who could choose did choose**, 200 seasons
after the rival fixes: the Breakers 81% of the time it was dealt; the Sling
79%; the Long Bow 49%; the Salvage Lane 31%; the Salvage Run 25%; the Ion
Lane 13%; the Ion Loop 8%; the Pit Lane 4%; **the Pit Loop never**.

**Carried by a champion**, same run, as a share of the times it was carried:
Debris Scanner 13%, Evasion Plotter 12%, Race Uplink 8%, Prospector 13%. Ten
per cent is what a part that did nothing would score. The Debris Scanner is
the navigation most often on a ship at the end of a season (716 of 2,000,
then the Prospector on 516 and the Race Uplink on 508); the Uplink is three
credits a component, nine the mod, and the rivals never press its button.

**Snowballing**, same run, by credits a race against where a racer finished
the season: 10.7 for the champion, about 7.6 for the last two — salvage and
the solo runs are both in that. The winner of race one takes the title 28%
of the time, and so does the leader at the first cut.

## Open calls — these are the owner's

1. **The tow breaks the old brief's rule 3** ("no drafting"). It is here
   because without it the field strings out and a race is ten time trials.
   `TOW_SPEED = 0` turns it off.
2. **Weapons do damage.** The framework had them displace instead. Damage is
   what gives Hull and Shield a job.
3. **Are these the right six factions?** The names, the rules and which part
   sits in which square are all first guesses — Vault and Tempo (2026-12-15)
   most of all, and their numbers were measured once (see _What has been
   measured_), not tuned. **The faction marks are shapes, not colours**: a
   part's colour is its type, and six more colours on the same cards would be
   two codes in one palette. If a colour per faction is wanted, it is a token
   each in `tokens.css` and the mark's `color`.
4. **Four styles are still at the bottom**: the Gunship, Helix works, the
   Reactor build and Drift works, at 4–5% of titles where 10% is fair. Three
   of them are built round abilities. Forge got out by being given the weapon
   damage the Arms set used to pay; Helix was given the Reactor set's bonus
   and did not. The next thing to tune is what an ability is worth, not what
   a set is.
5. **Is ten too many to read?** Ten tags in a pack is a lot of numbers. The
   order strip and the lanes carry it; whether they carry it well enough
   needs eyes on a race in motion.
6. **Two cut at a time**, and augments only after a cut. An opening augment
   before race one would give every season a different start.
   **Three pacing laps of one lap each** is the owner's number and the first
   guess at a length; they could as easily be where an opening augment goes.
7. **Swapping is free.** A mod goes on and off the ship for nothing, every
   race. A place on the bench is no longer free, though: a spare waiting
   for its star takes one, and that is the cost the bench did not have.
8. **Nothing for the player to do during a race.**
9. **One circuit.**
10. **The route is flown every lap.** One choice for each fork, made in the
    garage. A system that lets a ship change its mind between laps was the
    classic game's top rung and is not here.
11. **Nothing to choose for the first four races**, as asked: the circuit
    starts as the ring. Then **two, three and four forks** (the `forks` column
    of `STAGES`). One fork from the start, or four from the first cut, is one
    number each.
12. **How much the deal changes.** Everything is dealt again at a cut: sides,
    shapes, what the roads are made of. A gentler deal — keep what was there
    and add to it — would let a player learn a road over four races instead
    of two. The owner asked for change; how much is his.
13. **The Sling is the road to take whenever it is dealt**: nearly half a
    second a lap for every ship there is. That is deliberate — it is what
    makes steering worth a slot (see _What has been measured_) — but it is a
    road that asks nothing of the build. **The Pit Loop is the opposite**: no
    rival ever chose it in 200 seasons. It is there for the race a ship is
    being shot to pieces in, and a wandering ship ends up on it.
14. **What a navigation part is worth against the slot it takes.** Choosing
    over wandering is 0.3 of a place after the first cut and 0.6 after the
    third. Before the first cut it is nothing but its one thing more. Whether
    that is "important" enough is a number of levers: how different the roads
    are, how many forks, and whether a wandering ship is as likely to stay on
    the ring as it is now.
15. **Random pathing is per race, and the ring is one of the roads.** It could
    be lap by lap, which would be livelier and harder to read. And **the shop
    does not promise a navigation part**: six of thirty-six, so a racer can
    want one and not be offered it. A guaranteed one in the first shop after
    a cut is the obvious fix, if that turns out to be a frustration and not a
    risk.
16. **Is a set of one-of-each too strict?** A faction makes exactly one part
    of each type, so its set of four cannot hold two of anything, and a six
    is every type it makes.
17. **Three of the four ship slots come for nothing**, by race six, to
    everybody. That is what "slowly gain xp" was read as; it also means the
    slot race — who is first to five — is now only a few credits' difference.
    Slower experience, or dearer levels, would bring it back.
18. **A level spent on the bench is seldom right now.** While three alike
    made a mod a ship with slots empty was short of bench to collect on, and
    the rivals put a level there whenever the ship was not full. One copy is
    a mod: the one bench place left to open is 3 credits, a slot is not for
    sale at any price, and a level on the bench is a slot that waits for the
    next one. **The rivals spend a level on a slot while there is a slot to
    have**, in every league (`brain.ts`), and on the bench place only after.
    Whether the sixth place belongs among the things a level opens at all is
    the call.
19. **The Race Uplink shows the rivals' plans exactly**, because they are
    worked out from ships that are already built. And **the four "one thing
    more"s are first guesses**: which faction makes which, and the numbers.
20. **The sound has not been heard by anybody.**
27. **Nobody has flown the dash**, in any of its three forms. This one was
    steered by a script at a frame or two a second. Whether the bends come
    up too fast to brake for, whether a side held is the right way to say
    "left at the next fork", whether 34 seconds is long — none of it is
    known. Every number is in `tuning.ts` under `DASH_`.
28. **A rival never misses.** They coordinate perfectly: each wants
    something no ship ahead of it wants, and turns off if beaten to it. So
    the only ship that can ever be given a leftover is the player's, or a
    rival the player has sniped at the last fork. Rivals that sometimes went
    for the same thing would make the rule ("miss, and it is one of what is
    left") something that is seen to happen.
29. **The pips show where everybody is heading**, before the start and all
    the way up. That makes "where is nobody going?" a question with an
    answer on the screen; hiding them would make it a guess and following
    somebody a real risk. The owner's words were about identifying where to
    go, so they are shown.
30. **Sixteen rewards for ten ships**, so the last ship let go — the leader
    — still has six to choose from, and the worst of the sixteen is two
    credits. The catch-up is the difference between first pick and tenth:
    eight credits or a five-credit part against a three. It decides one cut
    in sixteen.
31. **Braking hardly matters**, on purpose: half a second in fifteen. If the
    bends should be something to get right, `DASH_SLIP` and `DASH_STUN` are
    the numbers; as it is they are a rhythm, not a test.
32. **What a ship was built with still counts, a little**: a quick ship is
    two seconds quicker to its reward than a bare hull, which is three
    places in the queue. A dash in which every ship went the same speed
    would make the head start the only thing.
33. **Ten, seven, four.** "The first cut at the end of the second stage"
    leaves two cuts in a sixteen-race season, so three go at each to keep a
    final four. Two at each and a final six is the `cut` column of `STAGES`; a
    fifth stage and three cuts of two is one more row.
34. **The season is less even since the cuts moved**: Flat out wins 23% of
    seasons and the Reactor build 4%. Not tuned, and not yet understood.
35. **The ring grows three times, not four**: half way through each of the
    first three stages. The owner asked for the first; the other two were
    moved to match it, so that the forks change at the start of a stage and
    the ring in the middle of one. The last stage is left alone.
36. **A solo run is one ship on an empty strip.** Nothing to compare it with
    until the results: no ghost of the fastest run, no time to beat on the
    screen. Either would be easy to add.
37. **The dash at six tenths of racing speed** is a guess at what is
    readable on a phone. A ship is about fifteen seconds from the first fork
    to its reward.
21. **Sixteen races, four to a stage.** "Two more between each cut" was read
    as four everywhere, the stretch before the first cut included (it was
    already four) and the final stretch too (it was two). Six before the
    first cut, or a shorter final stage, is a change to the `STAGES` table. A
    season is now about twenty-three things to watch, pacing laps and solo
    runs included: it may be too long the other way.
22. **The solo run pays the racers who were already winning**, because the
    same ship is quick alone and quick in company. It could pay everybody a
    little and the fastest a little more; it could score a point or two; or
    the strip could ask for things a race does not — more rock, more slalom
    — so that a different ship wins it. As built, weapons and the Evasion
    Plotter are worth nothing on it, on purpose.
23. **Nobody in the field wrecks on the strip.** Two fields of rock wreck a
    bare hull, but no rival has one by the first solo run. Longer fields
    (`ROCK` in `strip.ts`) would make armour a decision there.
24. **The ring grows by a pair of sides**, because a ring has to close: the
    side with something on it, and the side across from it with nothing.
    "Expand one side" was asked for; one side with a feature and its
    opposite merely longer is the nearest a closed loop comes. A bulge —
    one side bowing outward — would grow one side alone, and is not built.
25. **What grows on the ring is for everybody**, every lap: there is no
    choosing it. A second debris field makes armour dearer for the whole
    field; a storm makes every ability build better. That is meant to be
    what makes a build stale between stages. Whether it reads as "the track
    changed" or as "the rules changed under me" is the owner's to say.
26. **The simulator is exact about the rivals**: it knows their ships and
    where the ones that steer will go. It costs one credit and can be pressed
    as often as there are credits; two or three a visit is a part not bought.
    It is the Race Uplink at every star — a second or third star adds only
    Reactor. A cheaper, blurrier one on another navigation part ("at least
    one option of one") is not built: there is one simulator.

38. **One copy is a mod and a star takes three spares** — settled by the
    owner, 2026-12-14, having played the other reading (three alike before
    anything works): _requiring 3 copies to add something to the ship was not
    my intention and felt bad._ What is still the owner's: whether the wait
    for a star is the right size. Three spares is 2.7 mods a finalist at
    three stars; two spares was measured and makes it six (see _The money_).
39. **Ships are wide before they are tall.** A one-star mod in a new slot is
    the best thing a credit buys, so a rival that buys experience has five
    mods at race one, every slot by race nine, and only then turns to stars.
    Nothing asked for that order; the levers, none pulled, are what a level
    costs and what a star is worth (a star is roughly 1.8× the mod for three
    times the price).
40. **A spare sells for what it cost**, so holding one is free but for the
    place it takes, and a mod's spares are sold with it at the same price. A
    loss on a spare would make every upgrade a bet.
41. **A three-slot ship's shop is the first tier only.** It was put there for
    the snowball when three alike made a mod; measured again under the rule
    as it is, the snowball does not care (see _The money_), and it stays for
    another reason — six credits fill three slots. It still means the first
    second-tier part cannot be seen until a fourth slot.
42. **Two, three, four a copy, or one, two, three.** The first was chosen;
    the second has the smaller snowball and more stars than "nobody gets
    everything" allows. The table is under _The money_.
43. **A person who is cut does not fly the dash that follows that race.**
    The season ends on the results sheet.
44. **Must every ship always be in the picture?** That rule is what puts the
   camera at the whole circuit for half a race: one wrecked or slow ship
   pulls it out for everybody, and at that distance a ship is a mark. Three
   ways out, none taken: leave a wrecked ship out of what is framed and mark
   it with an arrow at the edge; frame the leading group and inset the rest;
   or keep the rule and draw ships bigger at the far end (`SCALE_LEAST`, 2 to
   3). What was done instead needs no rule changed: the finish is watched
   from beside the line, and a tag no longer sits on its ship.
45. **Should the finish cut and the turn round the circuit on READY be
   switchable?** They happen in both views. A player who wants one fixed
   picture all race has no way to ask for it.
46. **How wrong should a Club rival be?** Each believes some parts are worth
    what they are not (`fancy`, 0.7 seconds a race a star) and flies them:
    that is what made Club a league a regular player gets through the cut in
    (65% of seasons for a script, where it was 40%), and it gives a
    pace-per-credit searcher 35% of titles where it had 23%. Whether a rival
    carrying a part it should not *reads* as a mistake, or as the rivals
    being stupid, nobody has looked at. The sheet says of Club that its
    rivals "fly parts they overrate".
47. **Rookie is a walkover for anybody who rerolls, and a dull race.** A
    casual script with rerolls takes 63% of Rookie titles; a Rookie rival
    ends the season holding about 150 credits it never spent, and a ship is
    wrecked there once in fourteen races. It was asked only that a casual
    player survive it, and it was not retuned when Club moved. A first
    league that is also a race to watch is a different set of numbers.
48. **The Lantern looks half a rank behind the Anvil** (same shopper, Club,
    200 seasons a hull: 5.92 and 5.20, ±0.2; and 4.62 and 4.12 the day
    before). Not acted on: see _What has been measured_.

## Later

Kept out until the above is judged: damage types and resistance;
shared and contested shops; streaks, and anything else that pays the back of
the field to catch up; a map in the corner for when the camera is close in;
more circuits; real opponents; a road changed between laps; a scrapyard — a
lane through the thick of the debris that pays; a second lane beside each
straight; a volume control rather than a switch.

## Tuning

Every number on this page is in `src/arena/sim/tuning.ts`,
`src/arena/sim/parts.ts` or `src/arena/sim/augments.ts`. Change it there and here in the same commit.
The one exception is the shape of the ring and of the roads off it, which is
drawn in `src/arena/sim/circuit.ts` beside the pieces it is made of.

What a rival weighs when it shops and when it takes an augment is one block,
`RIVAL_WEIGHTS`, at the end of `tuning.ts`. To try a number without changing
it: `npm run arena:sweep -- WIDE_CHANCE=0.08,0.12,0.16`, or `--set NAME=value`
on any balance tool.
