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
4. **Small numbers.** A part costs two, three or five. A plan fits in a head.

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
three pacing laps  →  garage → race → results → garage → …  ten races, three cuts
```

**A season opens with three pacing laps.** Each is the player alone against
two pace ships, for one lap of the circuit, and the pace ships are held to
seven-tenths of what a bare hull can do: **the player wins every one**, with
nothing fitted at all and whichever way round they go — every one of the
thirty-six plans the circuit allows is flown in the tests. (It was four-fifths
until there were outings: a bare hull on every slow road at once lost.) A pacing lap pays a winner's money and scores nothing. Between
them the shop is open as usual.

Every rival is paid the same three times and shops the same three times, off
the track. So when the first race starts, all ten ships have had four visits
to the shop, and nobody — the player least of all — is lining up for something
that counts with two parts and a guess. That is what the laps are for: the
owner asked for them as a way to **start a season warm**.

A season is **ten racers and ten races**. Everybody races everybody, every
round: one grid, one race. Between races each racer visits the shop. After
races **four, six and eight** the **two** racers with the fewest points are
out — ten, eight, six, and a final four — and the last race counts double. A
race scores **12, 10, 8, 7, 6, 5, 4, 3, 2, 1** by finishing place, and the
title is the most points at the end. **After each cut, everyone still in is
offered three augments and takes one.**

**The circuit grows with the cuts.** A season starts on the ring alone. After
the first cut an outing opens on every side of it; after the second and the
third, a longer one. See _The route_.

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

## The route

**The circuit has four sides — north, south, east, west — and each has the
ring through it and outings off it. Which way a ship goes is chosen in the
garage. The outings are not all there from the start: the circuit grows.**

Both halves are the owner's. First: _I do miss the positioning aspect — maybe
before the race I can pick sections, arms of a track; navigation systems give
more options, show more info about track sections._ Then, having flown it:
_track routes should be top, bottom, left, right; we incrementally add outings
to each section after each cut, so that the track grows longer as the game
progresses._

The ring is cut into four at the gates: the south straight (the grid and the
line), the east end, the north straight, the west end. An **outing** leaves
the ring at the gate into a side and is back on it at the gate out. A plan is
one choice for each side. It is made before the race and **flown every lap**;
the grid stands on the ring whatever the plan.

| Side  | Road                 | Opens       | What it is                                                                                                |
| ----- | -------------------- | ----------- | --------------------------------------------------------------------------------------------------------- |
| South | The Straight         | —           | The ring: the grid and the line. Nothing is quicker.                                                       |
| South | **The Salvage Lane** | after cut 1 | A lane beside the straight. **Pays a credit every lap it is flown.** Two to four tenths slower, and out of the tow. |
| East  | The Esses            | —           | The ring: a sweep, a chicane and a hairpin. Short and slow, and three tight corners to run wide in.        |
| East  | **The Long Bow**     | after cut 1 | Round the outside on one wide curve. Three-quarters longer, never tightens: nobody runs wide on it.        |
| East  | **The Sling**        | after cut 3 | The longest road there is, round a **gravity well** that holds the ship in the turn: as fast as the engine goes. |
| North | The Field            | —           | The ring: straight through the debris. Quick, and about 20 hull.                                           |
| North | **The Pit Lane**     | after cut 1 | A lane round the debris, and **the hull is mended on the way**: 12 a second, about 30 a lap. Two to four tenths slower, and out of the tow. |
| West  | The Esses            | —           | The ring, as at the east end.                                                                              |
| West  | **The Breakers**     | after cut 1 | The quick way round, through a **debris field**: about 40 hull a lap on top of the Field's 20.              |
| West  | **The Ion Lane**     | after cut 2 | The slow way, through an **ion storm**: nothing fires inside it, and every ability charges 4× as fast.      |

**It grows.** For the pacing laps and the first four races there is the ring
and nothing else — one road, the same for everybody, while a build is still
three parts and a guess. After the first cut **one outing opens on every
side**. After the second the west end gets its long loop, and after the third
the east gets the longest road in the game. The lap a fast ship flies in race
nine is half as long again as the one everybody flew in race one — and takes
about as long, because by then the ship is that much quicker. The roads not
yet open are drawn on the map as dotted lines with the cut that opens them, so
a player can see what is coming and buy for it.

**Every outing goes round the outside.** The infield is right there, and a
road across it is forty per cent shorter than the lap it skips; no price makes
that a choice instead of the answer.

**Round an end, an outing is a loop.** The ring there averages about 90 units
a second and a loop 150, so a road nearly twice as long comes out about even —
which leaves room for each to be for something: the Bow for a ship with no
grip to spare, the Breakers for one with hull to burn, the Ion Lane for one
with abilities to charge, the Sling for an engine.

**Beside a straight, an outing is a lane, and a lane is on rails.** Nothing is
quicker than a straight, so a lane cannot pay in time; it pays in hull, or in
money. What it costs is the little further it is and the tow it is out of.
Its four bends cost next to nothing: a bend in a lane is taken as if the ship
had twice its grip, which for most ships is as if it were not a bend. (Without
the rails a lane was six to nine tenths a lap slower, and measured in races it
cost two places to save a quarter of a wreck — or to earn three credits. The
first version of the route had no outings on the straights for exactly that
reason.)

**Distance is always the ring's.** A ship on an outing twice as long as the
stretch of ring it replaces covers the ring's distance at half its speed, and
that is the whole of how an outing is longer: laps, gaps, the running order
and the finish never have to know which way anybody went.

**Ships on different roads through the same side cannot reach each other.** No
tow, no laser, no EMP, and a mine on one road is flown straight past on
another. **A missile is the exception**: it finds its own way. This is the
positioning: a road is not only a time, it is who you are with. Measured, a
ship alone on a loop takes a third less damage in a race than the same ship on
the ring (missiles 94 → 69, lasers 25 → 16, mines 23 → 18).

Five things a road can be made of, and a sign over each:

- **Debris** — 30 hull a second.
- **An ion storm** — abilities charge four times as fast, and **none fires
  until the ship is out of it**. It is where a ship reloads. (The first version
  let them fire, and the lane became a gallery: a laser every half second at
  whoever was ahead on it.)
- **A gravity well** — a corner inside one is taken as if the ship had a
  quarter more grip, so on the Sling's one long turn a bare hull is flat out
  and a fast ship is limited by its engine, not its wings.
- **Repairs** — the hull is mended, 12 a second, for as long as the ship is in
  the lane and not already whole. Hull only: a shield looks after itself.
  (At 16 a second a lap in the pits put back nearly half a bare hull, most of
  the field took it every lap it could, and weapons stopped mattering: the
  Gunship fell from 8% of titles to 3%.)
- **Salvage** — a credit, once, on the way in. It is paid with the race, as
  its own line.

### The Salvage Lane is the bet the game is about

Measured in races, the Salvage Lane costs between half a second and a second
and a half — **about a place** — and pays three credits, half again what a
race pays. **It is a place now for more later, and the cut is what makes that
a risk**: the same trade as banking for interest, made on the track, where
everybody can see it being made. With a navigation system it can be flown
from the first pacing lap.

### Navigation

**A navigation system is bought, not fitted**: it takes no slot. The first
costs 3 credits and the second 5. What one does is the two things the owner
named — more options, and more known about each:

| System     | Roads                                    | What the route screen shows                                                                     |
| ---------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| none       | What the cuts have opened                | What each road is, in words.                                                                     |
| **Nav I**  | **A cut early**: stage one from the start | Every road **measured for the ship in the garage**: seconds a lap against the ring, hull a lap, hull mended, credits, tight corners, seconds of charge. |
| **Nav II** | **Two cuts early**                       | And **which way every rival is going**.                                                          |

So the roads a ship can plan are the stages the season has opened plus one
for each system it carries — its **reach**. A racer with Nav I is on the
Salvage Lane in the pacing laps; one with both has the Ion Lane before
anybody has been cut.

The measurement is a sum, not a simulation: the lap flown alone, flat out, on
that plan, with running wide averaged in. It knows nothing about the tow or
about who is shooting at whom — that part is the player's to judge, and Nav II
is what lets them.

**The rule lives in the simulation, not in the screen.** A plan is cut down to
what the ship can reach before the race runs; a road that is not open to it is
flown as the ring.

### The rivals choose too

A rival flies, on each side, the road open to it that costs it least: the same
sum, plus the debris as a share of the wreck it would add up to (less what a
pit lane mends, the same way), less what a storm's charge is worth to a ship
with abilities to charge, less what the road pays. A rival counts on a third
of what a pit lane could mend, because a pit lane mends only what is broken.
**Money is worth what is left of the season to spend it in — and nothing at
all to a rival within two places of the cut.** (Without that last clause the two rivals who like money
best took the Salvage Lane straight out of the season: cut at the first cut
114 and 120 times in 200.) Some buy systems and some never do — the Reactor
build and Helix early, the gunners a race later, Flat out both, and the Late
braker, the Unbreakable and Aegis none at all.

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

| Ability      | Charges in | Fires when                         | Does                                              |
| ------------ | ---------- | ---------------------------------- | ------------------------------------------------- |
| Afterburner  | 8s         | on a straight with room to run     | +20% top speed, +60% acceleration for 1.2 / 1.8 / 2.8s |
| Repair Drone | 6s         | the hull is down by half a repair  | restores 28 / 50 / 90 hull                        |
| Pulse Laser  | 2.2s       | a ship is within 110 ahead         | 14 / 25 / 44 damage                               |
| Missile Rack | 8s         | a ship is within 238 ahead         | 56 / 100 / 175 damage, half a second later        |
| Mine Layer   | 6.5s       | a ship is within 160 behind        | drops a mine: 46 / 82 / 145 to the first ship over it |
| EMP          | 9s         | a ship is within 100, either way   | 28 / 50 / 88 to all of them, shields gone, 60% of their charge gone |

Weapons shoot **forwards**, mines catch what is **behind**. A gunship has to
be near somebody to matter; a leader with mines punishes whoever is chasing.

## Parts: a type, a faction, stars and sets

A ship is a row of **slots** — three to start, seven at most — and a part in
each. Twenty parts. **Every part is two things**: a **type**, which says what
it does and gives it its colour, and a **faction**, which says who built it
and gives it its shape. Five types by four factions is twenty: one part in
every square.

|             | ⬢ Helix      | ▲ Forge        | ● Aegis      | ◆ Drift       |
| ----------- | ------------ | -------------- | ------------ | ------------- |
| **Drive**   | Afterburner  | Fusion Drive   | Ion Thruster | Torque Coil   |
| **Aero**    | Gyro         | Air Brake      | Winglets     | Ground Effect |
| **Bulwark** | Repair Drone | Reactive Armor | Shield Cell  | Hull Plating  |
| **Arms**    | Pulse Laser  | Missile Rack   | EMP          | Mine Layer    |
| **Tech**    | Capacitor    | Salvage Rig    | Jammer       | Tow Scoop     |

**A set is a faction, and only a faction.** Two of one pay, and four of one
pay more; a set counts each part once whatever its stars, and the four-piece
bonus replaces the two-piece one. **Because a faction makes exactly one part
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

**A faction's bonus is a rule that ties different kinds of part together.**
This is where one mod is a reason to want another:

| Faction   | Ties together        | Two of them                                                               | Four of them                                                                       |
| --------- | -------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Helix** | abilities and speed  | firing _any_ ability: +10% top speed for 2s; +15 Reactor                  | the surge is +20% for 2.5s; +30 Reactor, abilities charge 25% faster and start charged |
| **Forge** | weapons and control  | your weapon hits slow the target 25% for 1.5s, and hit 20% harder         | 40% for 2.5s; weapons hit 45% harder and reach 30% further                          |
| **Aegis** | shields and pace     | +25 Shield that grows back twice as fast, +3% pace while any shield is up | +60 Shield, and +8% pace while any shield is up                                     |
| **Drift** | passing and the tow  | passing a ship: +12% top speed for 2s; tow 50% stronger                   | the slingshot is +24% for 3s, and the tow is twice as strong                        |

So a Pulse Laser is a weapon — and with one more Helix part aboard it is also
a speed boost every 2.2 seconds it has something to shoot at. A Shield Cell is
defence — and in an Aegis ship it is what makes the ship quick.

Four parts of a faction is four of its five, so there is always one type a
set can do without; and seven slots is one faction of four and another of two,
or three, with room over. That is the "on average".

**The bench.** A part that is owned and not fitted is on the bench: six
places, along the bottom of the garage. **It races for nothing** — no stats,
no sets, no abilities — but it is owned, so copies still go onto it and a star
earned there is a star. Buying a new part fits it into a free slot if there is
one and sends it to the bench if there is not; only a full ship _and_ a full
bench refuse it. Between races a benched part can be fitted into a free slot,
or swapped with a fitted one, and a fitted part can be sent to the bench. None
of that costs anything. The rivals do not use theirs.

It is what makes a build something that can change its mind: a part for a set
not finished yet has somewhere to wait, and what the field is carrying this
race can be answered without selling anything.

**Stars.** A second copy of a part already owned goes onto that part instead
of into a new slot. Three copies is two stars; nine is three. A star is roughly
1.8× the part.

| Part            | Class   | Faction | Cost | One star                                        |
| --------------- | ------- | ------- | ---- | ----------------------------------------------- |
| Ion Thruster    | Drive   | Aegis   | 2    | +15 Speed                                       |
| Torque Coil     | Drive   | Drift   | 2    | +15 Accel                                       |
| Afterburner     | Drive   | Helix   | 3    | +6 Speed, the afterburner                       |
| Fusion Drive    | Drive   | Forge   | 5    | +22 Speed, +16 Accel                            |
| Winglets        | Aero    | Aegis   | 2    | +13 Grip                                        |
| Air Brake       | Aero    | Forge   | 2    | +6 Grip, brakes 45% harder                      |
| Gyro            | Aero    | Helix   | 3    | +6 Grip, runs wide half as often (never at ★★★)  |
| Ground Effect   | Aero    | Drift   | 5    | +20 Grip, +8 Speed                              |
| Hull Plating    | Bulwark | Drift   | 2    | +55 Hull                                        |
| Shield Cell     | Bulwark | Aegis   | 2    | +40 Shield                                      |
| Repair Drone    | Bulwark | Helix   | 3    | +20 Hull, the repair                            |
| Reactive Armor  | Bulwark | Forge   | 5    | +60 Hull, throws back 40% of weapon damage      |
| Pulse Laser     | Arms    | Helix   | 2    | the laser                                       |
| Mine Layer      | Arms    | Drift   | 3    | the mines                                       |
| Missile Rack    | Arms    | Forge   | 3    | the missiles                                    |
| EMP             | Arms    | Aegis   | 5    | the EMP                                         |
| Capacitor       | Tech    | Helix   | 2    | +25 Reactor                                     |
| Tow Scoop       | Tech    | Drift   | 3    | +8 Accel, tow twice as strong from further back |
| Jammer          | Tech    | Aegis   | 3    | +12 Reactor, 35% of shots at it miss            |
| Salvage Rig     | Tech    | Forge   | 3    | +1 credit after every race; nothing on track    |

## Augments

**After each cut, everyone still in is offered three augments and takes one.**
It is kept for the rest of the season. Three cuts — after races four, six and
eight — so at most three augments.
A part is something bought and sold; an augment is something that happens to a
racer, and it is where a build gets its odd corner.

| Kind        | Augments                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------- |
| The ship    | Overtuned +18 Speed · Launch Control +22 Accel · Downforce +18 Grip · Reinforced +70 Hull · Deflectors +50 Shield · Overclock +35 Reactor |
| The money   | Sponsor +2 credits a race · Windfall +10 now · Extra Bay a free slot now · Banker interest up to 3 more · Dealer the first reroll of every shop is free |
| A rule bent | Clean Air the debris does nothing · Second Wind wrecks last half as long · Steady Hands never run wide · Slipstreamer tow twice as strong |
| An emblem   | one for each faction: counts as one more part of it, toward its set                            |

The offer is three different augments, none already held, drawn from the
season's seed. A ship already at seven slots is not offered Extra Bay. Rivals
take one too, by the same leaning that picks their parts, and theirs show when
they are tapped in the standings.

## The money

| What                         | How much                                             |
| ---------------------------- | ---------------------------------------------------- |
| Start                        | 6 credits, 3 slots                                   |
| A part                       | 2, 3 or 5 by tier                                    |
| A reroll                     | 1. A fresh shop is free after every race.            |
| The 4th, 5th, 6th, 7th slot  | 5, 7, 9, 12                                          |
| Selling a part               | what was paid for it, less 1                         |
| Every race                   | 6                                                    |
| Finishing 1st / 2nd / 3rd    | +2 / +1 / +1                                         |
| Interest                     | +1 for every 5 held when the race starts, up to +3   |

The shop shows five offers. A bigger ship sees better ones: with three slots
28% of offers are a three-credit part and none a five; with seven, 40% and 32%.

Three things pull on every credit, and that is the game between races: **spend
it now** on a part that makes the next race better, **bank it** for interest,
or **buy a slot** so the ship is bigger for the rest of the season. A season
earns about eighty credits; seven slots and a ship of two-star parts costs
well over a hundred. Nobody gets everything.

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

Nine, each with a style, so that the field can be read. Five lean on a
**class** and four build a **faction** on purpose — between them the grid
shows a player what every set in the game looks like when somebody goes for
it. They shop by the rules the player does, from shops of their own, and
**they shop first**: their ships can be looked at before the player buys
anything. Tapping a racer in the standings shows what they carry.

| Rival       | Style         | Goes for            |
| ----------- | ------------- | ------------------- |
| Vex Ardo    | Gunship       | Arms                |
| Sable Rook  | Unbreakable   | Bulwark, then pace  |
| Juno Kest   | Flat out      | Drive               |
| Ilsa Crane  | Late braker   | Aero                |
| Mott Rell   | Reactor build | abilities           |
| Cass Delune | Helix works   | the Helix set       |
| Orrin Vale  | Drift works   | the Drift set       |
| Thessa Kyre | Aegis works   | the Aegis set       |
| Nyx Tarrow  | Forge works   | the Forge set       |

Every rival banks five credits for interest from the second race to the
fourth, and nothing before the first: six credits banked is a bare hull on the
grid. Which of them buy a navigation system, and which way they then go, is
under _The route_. One short of a faction's set is worth reaching for, to all
of them; nobody reaches for four of a type any more, because it pays nothing.

## What the player sees

**The garage is one pane, held on its side.**

- **In the middle, the ship — as a diagram.** A hull seen from above with a
  module for every slot, each module showing the part in it: its class colour
  and icon, its name, its stars, its faction's shape. **The hull is built out
  of its slots, so a slot bought is a ship visibly bigger**: a core and two
  wings to start with, then a nose, then an engine bay, then a second pair of
  wings. The next slot is drawn where it would go, dashed, with its price.
- **Down the left, what the ship adds up to**: its six numbers, or — one tap —
  its factions. Each of the four has its count toward the next set and **five
  pips, one for each type of part it makes**, in that type's colour: lit when
  that part is on the ship, outlined when it is on the bench. A faction is a
  row of five different colours, and a set is any four of them lit.
- **Down the right, the field**: ten lines in championship order. Tap one and
  the diagram in the middle becomes _that_ racer's ship, in their colour;
  the player's own line is the way back.
- **Along the bottom, the bench**, and the three things there are to do: Shop,
  Route and Race. The Route button says which outings the ship is taking, or
  the race after which the first of them opens.
- Under the ship, **a strip that explains** whatever was last tapped, with the
  buttons that go with it.

Nothing scrolls. Tap a thing to see what it is. **Tap a part, then where it
should go, and it goes there** — a benched part onto a slot swaps with what
was in it; a fitted part onto an empty place on the bench comes off. The
numbers on the left show what the move would do before it is made.

**The shop is a button, and it opens over all of it.** Five cards, each big
enough to carry everything about its part: what it does, what it costs, the
sets it counts toward and where buying it would leave them — lit when it would
complete one, with what that pays written out — where it would go if the ship
is full. **A card is the button: tap it to choose it, tap it again to buy
it.** A band pinned along the foot of every card says which of those the next
tap is, or why there is not one — _Tap to choose_, _Tap again to buy_, _Not
enough credits_. (Each card used to carry a Buy button of its own, and a part
with a lot to say about itself pushed the button off the bottom of the card.)
Reroll and Add a slot are there too. The shop's button says how many offers
are left and turns amber when the shop is new. **A part the player already
owns is lit**: a green edge and a band across the top of its card — _On your
ship ★_ or _On your bench ★_ — so a copy toward a star is the first card the
eye finds in a new shop.

**The route is a button too, and opens the same way.** The circuit from above
in the middle, drawn from the same geometry the race is flown on, and **each
side's roads on the side of the map they are on**: north along the top, south
along the bottom, west down the left, east down the right. Each card is the
colour of its road. Tap a card, or the road itself, and that is the way the
ship goes: the road thickens on the map and the card says _Your way_. A road
that is not open yet is there, dimmed, with the cut that opens it — and, if
the next navigation system would open it now, that. With Nav I every card
carries the road measured for this ship — _+0.6s a lap · mends 41_; with Nav
II, the tags of the rivals going that way. The button for the next system is
in the bar along the top, with what it would add; so is one line saying where
the season has got to: _only the ring until race 4 is run_.

This is the fourth arrangement, and each was the owner's read of the one
before. First a row of small cards beside everything else, tap to look and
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

**Behind the circuit is where it is.** The owner asked for a real space
backdrop round the track, where there was black and a few stars. From above,
what is behind the road is what is below it: Tessaly itself, cloud and ocean,
its edge curving through the frame, turned down to a quarter of its light so
a road made of light still reads across it; beyond the edge, the galaxy edge
on — a band of dust and far stars right round the sky — and a small moon.
From the Follow camera the same planet is the horizon under the ship.

Every road that is open to anybody in the race is drawn — the next stage as a
faint hint of itself — and the ones the player planned run with light. Each
debris field, storm, well, pit lane and salvage lane has its name over it.

**From behind the ship, what is said is said at the side.** The owner's note
on the Follow camera: _notifications come up centred and block the ship; they
should be smaller and off to the side._ From above, a word appears at the
ship it happened to; from behind, the middle of the screen *is* the player's
ship, so the same words — the damage numbers, BOOST, WIDE, WRECKED, who passed
whom, the lap time — go into a small feed down the right, under the buttons,
four lines at most. Other ships' numbers still ride on them, smaller, and
READY and GO are half the size and above the horizon.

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
for shield. The running order is a strip that reshuffles when somebody is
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

`npm run arena:parts` — each part alone on the track, seconds a race gained on
a bare hull (44.1s), 24 seeds:

| Part          | ★    | ★★   | ★★★  |
| ------------- | ---- | ---- | ---- |
| Ion Thruster  | 0.80 | 1.25 | 1.62 |
| Torque Coil   | 0.73 | 1.14 | 1.61 |
| Afterburner   | 0.76 | 1.11 | 1.64 |
| Fusion Drive  | 2.03 | 3.13 | 4.45 |
| Winglets      | 0.89 | 1.56 | 2.77 |
| Air Brake     | 0.69 | 1.16 | 1.85 |
| Gyro          | 1.11 | 1.84 | 2.94 |
| Ground Effect | 1.82 | 3.07 | 5.12 |
| Tow Scoop     | 0.46 | 0.70 | 1.09 |

Armour, weapons, the reactor and the jammer read zero there by construction:
they need company. They are judged by seasons.

`npm run arena:balance -- --seasons 200` — ten styles, the all-rounder in the
player's seat; pacing laps, faction-only sets and the growing circuit. A fair
share of titles is 10%. The last four columns are the share of a style's races
on each road of that side — every race, including the four before anything is
open:

| Style         | Titles | Cut | Nav  | South: Salvage | East: Bow / Sling | North: Pit Lane | West: Breakers / Ion |
| ------------- | ------ | --- | ---- | -------------- | ----------------- | --------------- | -------------------- |
| All-rounder   | 19%    | 46% | 0    | 19             | 6 / 6             | 26              | 3 / 23               |
| Late braker   | 18%    | 40% | 0    | 19             | 4 / 5             | 34              | 3 / 16               |
| Forge works   | 13%    | 71% | 0.57 | 18             | 5 / 11            | 36              | 2 / 28               |
| Unbreakable   | 12%    | 37% | 0    | 20             | 7 / 6             | 14              | 12 / 21              |
| Flat out      | 11%    | 55% | 0.97 | 17             | 2 / 14            | 40              | 2 / 28               |
| Aegis works   | 11%    | 44% | 0    | 18             | 9 / 6             | 11              | 21 / 12              |
| Gunship       | 5%     | 79% | 0.55 | 16             | 4 / 8             | 39              | 1 / 33               |
| Helix works   | 5%     | 84% | 0.67 | 19             | 5 / 7             | 51              | 2 / 30               |
| Reactor build | 4%     | 85% | 0.78 | 21             | 5 / 6             | 55              | 1 / 31               |
| Drift works   | 4%     | 62% | 0.63 | 15             | 1 / 7             | 22              | 7 / 15               |

**What taking the type sets out did.** The two rivals who only want to go
faster took 47% of titles between them three changes ago, 33% with the first
route, and take 29% now; Flat out alone has gone from 27% to 11%, because four
drives no longer pay it for being four drives. Forge works has gone from 5% to
13%: the weapon damage the Arms set used to pay is in its set now, where a
ship gets it by pairing a gun with an engine. Six styles are between 11% and
19%. The other four are still at the bottom, and it is the same four as ever
but for Forge leaving and Drift joining.

**The lanes sort the field the way they should.** The Unbreakable and Aegis,
who have hull and shield to spare, take the Pit Lane least and the Breakers
most; the styles that get wrecked most take the Pit Lane most. Everybody who
is safe from the cut takes the Salvage Lane, and nobody near it does.

**What an outing is really worth** — the same race run again with one ship
sent a different way, everything else as it was: seconds a race against
staying on the ring (negative is quicker) and places gained. Race six, 60
seasons, every ship given every road for the test:

| Style       | Salvage Lane    | Long Bow        | Sling           | Pit Lane        | Breakers        | Ion Lane        |
| ----------- | --------------- | --------------- | --------------- | --------------- | --------------- | --------------- |
| Flat out    | +1.6s, −1.9     | +0.1s, −0.1     | 0.0s, 0.0       | +0.9s, −0.9     | +1.2s, −1.5     | +0.4s, −0.4     |
| Late braker | +0.5s, −0.1     | +0.5s, −0.4     | 0.0s, +0.2      | +0.6s, −0.3     | +1.2s, −1.0     | +0.5s, −0.4     |
| Unbreakable | +0.7s, −0.6     | +0.2s, +0.1     | −0.2s, +0.4     | +0.7s, −0.5     | −0.4s, +0.5     | +0.2s, +0.1     |
| Aegis works | +0.9s, −1.1     | −0.3s, +0.4     | −0.6s, +0.6     | +0.8s, −1.3     | −0.7s, +0.8     | −0.2s, 0.0      |
| Helix works | +0.8s, −1.1     | −0.1s, +0.2     | −0.7s, +0.8     | +0.7s, −0.5     | +0.4s, −0.4     | +0.7s, −1.2     |
| Gunship     | +0.9s, −1.3     | −0.1s, −0.2     | −0.3s, +0.1     | +0.2s, −0.2     | +0.9s, −1.3     | +0.2s, −0.5     |

(The Pit Lane was mending 16 a second when this was run; it mends 12 now.)
Read across: the Salvage Lane is about a place for three credits, for
everybody. The Breakers is a gain for the two ships built to take a beating
and a second lost for everybody else. The loops are worth a few tenths to the
ship they suit at race six and, measured last time at race nine, up to a
second. **The Pit Lane costs a little more than it saves on average** — about
half a place for a sixth of a wreck — and is there for the race in which a
ship is the one being shot at.

**Snowballing**, same run, by credits a race against where a racer finished
the season: 8.9 for the champion, about 7.6 for anybody from fifth down — the
Salvage Lane is in that, and it is the racers who are safe who take it. The
winner of race one takes the title 28% of the time, and the leader at the
first cut 36%; it was 31% and 49%.

## Open calls — these are the owner's

1. **The tow breaks the old brief's rule 3** ("no drafting"). It is here
   because without it the field strings out and a race is ten time trials.
   `TOW_SPEED = 0` turns it off.
2. **Weapons do damage.** The framework had them displace instead. Damage is
   what gives Hull and Shield a job.
3. **Are these the right four factions?** The names, the rules and which part
   sits in which square are all first guesses.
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
7. **The bench is free.** Swapping costs nothing and can be done every race.
   That is generous; a cost, or a limit, is one number away.
8. **Nothing for the player to do during a race.**
9. **One circuit.**
10. **The route is flown every lap.** One choice for each side, made in the
    garage. A system that lets a ship change its mind between laps was the
    classic game's top rung and is not here.
11. **Nothing to choose for the first four races.** The circuit starts as the
    ring, as asked, and the route screen says so. A navigation system is the
    way round that, and whether a new player finds it is a question for one.
    One outing open from the start is one number in `circuit.ts`.
12. **Four outings at the first cut, one at each of the others.** Every side
    gets something at the first cut; the second and third each open one long
    loop. It could as easily be two, two and two.
13. **Late in a season the ring is rarely the best way round an end.** Every
    loop is long and fast, every ship gets faster, and by race nine the Esses
    are the slow way for nearly everybody. Opening the long loops late is
    partly an answer to that: the road grows as the ships do.
14. **The Ion Lane does not pay for itself until late**, and now does not open
    until race seven.
15. **Is a set of one-of-each too strict?** A faction makes exactly one part
    of each type, so its set of four cannot hold two of anything. The owner
    said _not necessarily super strict, but on average_; a faction with a
    second drive in it would be the loose version.
16. **Nav II shows the rivals' plans exactly**, because they are worked out
    from ships that are already built.
17. **The sound has not been heard by anybody.** It is made, it is measured
    to be making something, and nobody has listened to it. The music's
    chords, the level of everything against everything else, and whether a
    laser sounds like one are all first guesses.

## Later

Kept out until the above is judged: damage types and resistance; a bench;
shared and contested shops; streaks, and anything else that pays the back of
the field to catch up; a map in the corner for when the camera is close in;
more circuits; real opponents; a road changed between laps; a scrapyard — a
lane through the thick of the debris that pays; a second lane beside each
straight; a volume control rather than a switch.

## Tuning

Every number on this page is in `src/arena/sim/tuning.ts`,
`src/arena/sim/parts.ts` or `src/arena/sim/augments.ts`. Change it there and here in the same commit.
