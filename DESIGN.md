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

**The circuit has four sides — north, south, east, west. In the middle of
each, the road forks, and comes back together before the corner. Which way a
ship goes is chosen in the garage — if it has the navigation to choose. The
forks are not all there from the start: the circuit grows.**

It has been the owner's three times over. First: _I do miss the positioning
aspect — maybe before the race I can pick sections, arms of a track._ Then:
_routes should be top, bottom, left, right; we incrementally add outings to
each section after each cut, so that the track grows longer._ Then, having
flown that: _the routes that split the track should fall in the middle of
each side, not take up the whole edge; and the third can split off later, not
all at the same point._

The ring is cut into nine: **a fork in the middle of each side, and a stretch
of plain ring between one fork and the next.** The corners of the circuit —
the two sweeps, the two hairpins, the ends of the straights — are one road,
where everybody is together again. A straight's fork is its middle 260 units,
with 60 of plain straight at each end; an end's fork is the chicane and the
short straights either side of it, with the sweep before and the hairpin
after left alone.

An **outing** leaves the ring at the gate into a fork and is back on it at
the gate out. **The second outing at each end does not leave the ring at
all**: it splits off the first, further out, and comes back to it before the
first comes back to the ring. A plan is one road for each fork. It is made
before the race and **flown every lap**; the grid stands on the ring whatever
the plan.

| Side  | Road                 | Opens       | What it is                                                                                            |
| ----- | -------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| South | The Straight         | —           | The ring. Nothing is quicker.                                                                          |
| South | **The Salvage Lane** | after cut 1 | A lane beside the straight. **Pays a credit every lap it is flown.** A few tenths slower.              |
| East  | The Chicane          | —           | The ring: short and slow, and two tight corners to run wide in.                                        |
| East  | **The Long Bow**     | after cut 1 | A banked loop out round the chicane. Longer, steadier: nobody runs wide on it.                         |
| East  | **The Sling**        | after cut 3 | **Splits off the Bow**, further out, round a **gravity well** that pulls the ship through and slings it out. |
| North | The Field            | —           | The ring: straight through the debris. Quick, and about 20 hull.                                       |
| North | **The Pit Lane**     | after cut 1 | A lane round the debris, and **the hull is mended on the way**: 12 a second, about 20 a lap.           |
| West  | The Chicane          | —           | The ring, as at the east end.                                                                          |
| West  | **The Breakers**     | after cut 1 | The quick way round the chicane, through a **debris field**: about 27 hull a lap on top of the Field's. |
| West  | **The Ion Lane**     | after cut 2 | **Splits off the Breakers** into an **ion storm**: nothing fires inside, and every ability charges 5× as fast. |

**It grows.** For the pacing laps and the first four races there is the ring
and nothing else — one road, the same for everybody, while a build is still
three parts and a guess. After the first cut **one outing opens on every
side**. After the second the Ion Lane opens off the Breakers, and after the
third the Sling off the Bow. The roads not yet open are drawn on the map as
dotted lines with the cut that opens them, so a player can see what is coming
and buy for it.

**Every outing goes round the outside, and every outing is banked.** The
infield is right there, and a road across it is forty per cent shorter than
the lap it skips; no price makes that a choice. And a road that leaves in the
middle of a side and is back before the corner has four bends in it where the
ring has two, or none — so its bends hold a ship harder than open road does,
by an amount that is the outing's own (`LANE_HOLD`, `BOW_HOLD` and the rest).
That is what lets a loop of four corners be about as quick as the chicane it
goes round, and what makes a banked corner one that nobody runs wide in.

**Beside a straight, an outing is a lane.** Nothing is quicker than a
straight, so a lane cannot pay in time; it pays in hull, or in money. On
rails, it costs a quarter of a second a lap for being further, and the tow it
is out of.

**Round the chicane, an outing is a loop**: out to the side, round two
corners, and home. The chicane is 257 units at about 85 a second; a loop is
430, and a bare hull gets round the Bow a twentieth of a second slower than
it gets through the chicane. A ship with speed is two tenths quicker on the
Bow, and one built for corners three tenths slower.

**Distance is always the ring's.** A ship on an outing twice as long as the
stretch of ring it replaces covers the ring's distance at half its speed, and
that is the whole of how an outing is longer: laps, gaps, the running order
and the finish never have to know which way anybody went.

**Ships on different roads through the same fork cannot reach each other.**
No tow, no laser, no EMP, and a mine on one road is flown straight past on
another. **A missile is the exception**: it finds its own way. This is the
positioning: a road is not only a time, it is who you are with. **A road that
splits off another is that other road until it does** — on the Bow's way out
and its way home, a ship bound for the Sling is with the ships on the Bow.

Five things a road can be made of, and a sign over each:

- **Debris** — 30 hull a second.
- **An ion storm** — abilities charge five times as fast, and **none fires
  until the ship is out of it**. It is where a ship reloads.
- **A gravity well** — it pulls a ship through half as fast again as its
  engine could go, and **slings it out**: the same again for seven seconds
  after, which is the hairpin and the whole of the next straight.
- **Repairs** — the hull is mended, 12 a second, for as long as the ship is in
  the lane and not already whole. Hull only: a shield looks after itself.
- **Salvage** — a credit, once, on the way in. It is paid with the race, as
  its own line.

### The Salvage Lane is the bet the game is about

It costs about a place and pays three credits, half again what a race pays.
**It is a place now for more later, and the cut is what makes that a risk**:
the same trade as banking for interest, made on the track, where everybody
can see it being made.

### Navigation: none, choose, open, enhance

The owner's rule: _no navigation mod should lead to random pathing; level 1
lets you pick, level 2 unlocks options, level 3 enhances._ Navigation is
bought, not fitted — it takes no slot — in three steps, for 2, 4 and 6
credits.

| Navigation  | What the ship does at a fork                                                             | And on the route screen                                   |
| ----------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| **none**    | **Takes a road at random**, from the ones that are open: the same road every lap, a different one every race. | The roads, and that it will take whichever it comes to.   |
| **Nav I**   | **Goes where it is told.**                                                                | Every road measured for the ship in the garage.           |
| **Nav II**  | And the outings are **open to it a cut early**.                                           |                                                           |
| **Nav III** | And **every outing gives it more**: double the salvage, half again the repairs and the storm's charge, a sling that lasts half as long again. | Which way every rival is going.                           |

With no navigation the ring is as likely as anything else, so a ship is not
punished for having none — it is simply not flown. It may find itself in the
Breakers with no hull to spare, or picking up a credit it did not ask for. A
plan made in the garage is not looked at. Before the first cut there is only
the ring and nothing to be random about, which is when most of the field buys
the first step.

So the roads a ship can plan are the stages the cuts have opened, plus one
with Nav II — its **reach**. A racer with Nav II is on the Salvage Lane in the
pacing laps.

The measurement is a sum, not a simulation: the lap flown alone, flat out, on
that plan, with running wide averaged in. It knows nothing about the tow or
about who is shooting at whom — that part is the player's to judge, and Nav
III is what lets them.

**The rule lives in the simulation, not in the screen.** A plan is cut down to
what the ship can reach before the race runs; a road that is not open to it is
flown as the ring; and a ship with no navigation is sent by the race's own
seeded dice, not by anything the garage said.

### The rivals choose too

A rival with navigation flies, at each fork, the road open to it that costs it
least: the same sum, plus the debris as a share of the wreck it would add up
to (less a third of what a pit lane could mend), less what a storm's charge is
worth to a ship with abilities to charge, less what the road pays. **Money is
worth what is left of the season to spend it in — and nothing at all to a
rival within two places of the cut.** Every rival buys the first step for the
race the circuit first forks in — until then there is nothing to choose — and
the ones with a use for the outings go on: the Reactor build and Helix early,
the gunners a race later, Flat out all three. A rival that has been cut
before it bought any is the only one that ever wanders.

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

A ship is a row of **slots** — three to start, seven at most, the rest earned
(see _Experience_) — and a part in each. Twenty parts. **Every part is two things**: a **type**, which says what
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

**The bench.** A part that is owned and not fitted is on the bench: **three
places to start with, six at most**, along the bottom of the garage. **It
races for nothing** — no stats, no sets, no abilities — but it is owned, so
copies still go onto it and a star earned there is a star. Buying a new part
fits it into a free slot if there is one and sends it to the bench if there is
not; only a full ship _and_ a full bench refuse it. Between races a benched
part can be fitted into a free slot, or swapped with a fitted one, and a
fitted part can be sent to the bench. None of that costs anything. The rivals
do not use theirs. A fourth, fifth and sixth place can be bought, for 2, 3
and 4 credits — or unlocked with a level.

It is what makes a build something that can change its mind: a part for a set
not finished yet has somewhere to wait, and what the field is carrying this
race can be answered without selling anything.

**Experience.** The owner: _we should slowly gain xp that unlocks either a
new ship slot or a new bench slot; start with three bench slots, option to
purchase extra._ Every race and every pacing lap is worth **2 experience**,
to everybody. Enough of it is a level — 4 for the first, then 6, 8, 10, 12,
14, 16 — and **a level unlocks one thing: another slot on the ship, or another
place on the bench. The racer chooses.** Experience can also be bought, 4 for
4 credits. **A ship slot cannot be bought any other way**: the old price list
for slots is gone, and what used to be "buy a slot" is "buy the experience
that earns one" — which also earns it for nothing, slowly, if left alone.
Thirteen outings is 26 experience, which is three levels and most of a
fourth without spending a credit.

There are seven things to unlock — four slots and three bench places — and so
seven levels. A bench place bought with credits is one a level can no longer
be spent on, and once everything is unlocked, experience stops counting.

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
| Start                        | 6 credits, 3 slots, 3 bench places                   |
| A part                       | 2, 3 or 5 by tier                                    |
| A reroll                     | 1. A fresh shop is free after every race.            |
| Experience                   | 4 for 4 credits; 2 for nothing after every race      |
| A 4th, 5th, 6th bench place  | 2, 3, 4 — or a level                                 |
| Navigation, three steps      | 2, 4, 6                                              |
| Selling a part               | what was paid for it, less 1                         |
| Every race                   | 6                                                    |
| Finishing 1st / 2nd / 3rd    | +2 / +1 / +1                                         |
| Interest                     | +1 for every 5 held when the race starts, up to +3   |

The shop shows five offers. A bigger ship sees better ones: with three slots
28% of offers are a three-credit part and none a five; with seven, 40% and 32%.

Three things pull on every credit, and that is the game between races: **spend
it now** on a part that makes the next race better, **bank it** for interest,
or **buy experience** so the ship is bigger sooner than it would be anyway. A
season earns about ninety credits; a ship of two-star parts, the experience
to be first to seven slots and all three steps of navigation cost well over a
hundred. Nobody gets everything.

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
  of its slots, so a slot unlocked is a ship visibly bigger**: a core and two
  wings to start with, then a nose, then an engine bay, then a second pair of
  wings. The next slot is drawn where it would go, dashed, with how far off
  the level that would unlock it is — and lit green, to be tapped, when a
  level is waiting. Above the ship: the level, a bar toward the next, and a
  button that buys experience.
- **Down the left, what the ship adds up to**: its six numbers, or — one tap —
  its factions. Each of the four has its count toward the next set and **five
  pips, one for each type of part it makes**, in that type's colour: lit when
  that part is on the ship, outlined when it is on the bench. A faction is a
  row of five different colours, and a set is any four of them lit.
- **Down the right, the field**: ten lines in championship order. Tap one and
  the diagram in the middle becomes _that_ racer's ship, in their colour;
  the player's own line is the way back.
- **Along the bottom, the bench** — as many places as it has, then one more
  drawn dashed with its price (or lit, with a level waiting), then the ones
  it could still grow to — and the three things there are to do: Shop,
  Route and Race. The Route button says which outings the ship is taking, or
  the race after which the first of them opens.
- Under the ship, **a strip that explains** whatever was last tapped, with the
  buttons that go with it.

**A level waiting to be spent says so**: the strip under the ship reads
_Level 2 — unlock one_, with a button for a ship slot and a button for a
bench place, and the slot and the bench place it would be are both lit.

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
Reroll and Buy experience are there too. The shop's button says how many offers
are left and turns amber when the shop is new. **A part the player already
owns is lit**: a green edge and a band across the top of its card — _On your
ship ★_ or _On your bench ★_ — so a copy toward a star is the first card the
eye finds in a new shop.

**The route is a button too, and opens the same way.** The circuit from above
in the middle, drawn from the same geometry the race is flown on — a bump in
the middle of each side, and at each end a second road peeling off the first
— and **each side's roads on the side of the map they are on**: north along
the top, south along the bottom, west down the left, east down the right.
Each card is the colour of its road. Tap a card, or the road itself, and that
is the way the ship goes. A road that is not open yet is there, dimmed, with
the cut that opens it — and, if Nav II would open it now, that. **With no
navigation nothing can be tapped**: every open road is drawn dashed, each
card says _At random_, and the bar along the top says why and offers the
first step, lit. With Nav I every card carries the road measured for this
ship; with Nav III, the tags of the rivals going that way. The button for the
next step is in the bar along the top, with what it would add.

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
player's seat; pacing laps, faction-only sets, experience, three steps of
navigation and the circuit with a fork in the middle of each side. A fair
share of titles is 10%. The last four columns are the share of a style's races
on each outing of that side — every race, including the four before anything
is open:

| Style         | Titles | Cut | Nav  | Slots | South: Salvage | East: Bow / Sling | North: Pit Lane | West: Breakers / Ion |
| ------------- | ------ | --- | ---- | ----- | -------------- | ----------------- | --------------- | -------------------- |
| All-rounder   | 14%    | 46% | 0.51 | 6.8   | 17             | 41 / 8            | 7               | 34 / 8               |
| Late braker   | 14%    | 64% | 0.37 | 6.6   | 14             | 34 / 6            | 18              | 31 / 1               |
| Aegis works   | 13%    | 53% | 0.43 | 6.8   | 18             | 37 / 5            | 4               | 35 / 6               |
| Unbreakable   | 12%    | 36% | 0.45 | 6.8   | 21             | 41 / 6            | 5               | 33 / 11              |
| Flat out      | 12%    | 50% | 1.11 | 6.7   | 7              | 28 / 22           | 10              | 39 / 7               |
| Forge works   | 12%    | 67% | 0.75 | 6.6   | 11             | 26 / 13           | 12              | 24 / 9               |
| Drift works   | 9%     | 64% | 0.58 | 6.8   | 16             | 29 / 12           | 9               | 29 / 8               |
| Gunship       | 8%     | 77% | 0.78 | 6.5   | 10             | 28 / 8            | 17              | 13 / 19              |
| Helix works   | 5%     | 68% | 1.00 | 6.7   | 12             | 29 / 11           | 12              | 8 / 29               |
| Reactor build | 3%     | 78% | 1.13 | 6.7   | 12             | 20 / 15           | 12              | 8 / 25               |

Nav is the step a style carried, averaged over all its races: low, because
nobody buys the first until the race the circuit forks in. **Eight styles are
between 8% and 14%**, which is the flattest this table has been. Flat out,
27% four changes ago, is at 12%. The Reactor build and Helix are still at the
bottom.

**Experience made every ship bigger.** A rival finished a season with 5.5 to
6 slots when a slot cost 5, 7, 9 and 12 credits; it finishes with 6.5 to 6.8
now that three of the four come for nothing. The credits that used to buy
slots buy parts, and the winner's race is about a second quicker for it.

**What an outing is really worth** — the same race run again with one ship
sent a different way, everything else as it was: seconds a race against
staying on the ring (negative is quicker) and places gained. Race six, 60
seasons, every ship given every road for the test:

| Style       | Salvage Lane | Long Bow     | Sling        | Pit Lane     | Breakers     | Ion Lane     |
| ----------- | ------------ | ------------ | ------------ | ------------ | ------------ | ------------ |
| Flat out    | +0.8s, −0.4  | −1.1s, +1.2  | −0.8s, +0.9  | +0.7s, −0.3  | −0.8s, +1.2  | 0.0s, +0.2   |
| Late braker | +1.3s, −1.3  | −0.7s, +0.4  | −0.2s, +0.1  | +1.0s, −0.9  | −0.1s, 0.0   | +0.6s, −0.4  |
| Unbreakable | +0.7s, −0.5  | −0.6s, +0.5  | −0.8s, +0.8  | 0.0s, +0.1   | −0.6s, +0.7  | +0.2s, −0.1  |
| Aegis works | +0.9s, −0.9  | −0.5s, +0.6  | +0.1s, 0.0   | +0.8s, −0.8  | 0.0s, 0.0    | +1.0s, −1.0  |
| Helix works | +1.6s, −1.3  | −0.2s, +0.2  | +0.4s, −0.1  | +0.8s, −0.6  | −0.5s, +0.4  | +0.7s, −0.7  |
| Gunship     | +1.5s, −1.6  | 0.0s, 0.0    | −0.2s, +0.1  | +0.8s, −0.7  | +0.5s, −0.7  | +1.1s, −0.9  |

Read across. The Salvage Lane is about a place for three credits, for
everybody. **The Long Bow is a gain for nearly everybody at race six** — half
a place, more for a ship with an engine — which is more than its numbers on
the route screen say, and most of it is being off the chicane when somebody
runs wide in it. The Breakers pays the ships that can take it. The Pit Lane
costs a little more than it saves on average, and is there for the race in
which a ship is the one being shot at. **The Ion Lane costs every style time
and places**: it is the weakest road on the circuit, and the one a rival
built round abilities takes most.

**Snowballing**, same run, by credits a race against where a racer finished
the season: 8.8 for the champion, about 7.5 for anybody from fifth down — the
Salvage Lane is in that, and it is the racers who are safe who take it. The
winner of race one takes the title 25% of the time, and the leader at the
first cut 37%.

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
    ring, as asked, and the route screen says so. Nav II is the way round
    that. One outing open from the start is one number in `circuit.ts`.
12. **Four outings at the first cut, one at each of the others.** Every side
    gets something at the first cut; the second and third each open the road
    that splits off an end's first.
13. **The Long Bow is too good in the middle of a season**: half a place for
    nearly everybody, and the rivals only take it a third of the time because
    their sum says it is about even. Less banking on it (`BOW_HOLD`) is the
    number. **The Ion Lane is too weak**, as it has been since it was built.
14. **The Sling is not the engine's road any more.** Inside a fork in the
    middle of a side there is not the room for a road that pays for top
    speed, so the well pulls and slings instead — which is worth most to a
    ship with *no* engine. It is about even for everybody, and alone.
15. **Random pathing is gentle.** A ship with no navigation is as likely to
    stay on the ring as to leave it, and nobody is wandering for long: the
    first step costs 2 credits. It could cost more, or wandering could be
    lap by lap rather than race by race, which would be livelier and harder
    to read.
16. **Is a set of one-of-each too strict?** A faction makes exactly one part
    of each type, so its set of four cannot hold two of anything.
17. **Three of the four ship slots come for nothing**, by race six, to
    everybody. That is what "slowly gain xp" was read as; it also means the
    slot race — who is first to five — is now only a few credits' difference.
    Slower experience, or dearer levels, would bring it back.
18. **A level spent on the bench is rarely right** while there is a ship slot
    to unlock: a bench place is 2 to 4 credits and a slot is not for sale.
    The choice is real only at the end, or for a racer holding copies.
19. **Nav III shows the rivals' plans exactly**, because they are worked out
    from ships that are already built.
20. **The sound has not been heard by anybody.**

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
