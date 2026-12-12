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
four-fifths of what a bare hull can do: **the player wins every one**, with
nothing fitted at all (1,200 laps out of 1,200, by eight-tenths of a second at
the least). A pacing lap pays a winner's money and scores nothing. Between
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

It was six racers, eight races and one cut at a time from race three. The
owner asked for ten and a later first cut: four races is long enough for a
build to exist and for one bad race not to be the whole story.

## The race

**One circuit: the Tessaly Ring.** Two straights, two sweeps, two chicanes, two
hairpins and one debris field — about 1660 units round, 64% straight by length,
on a road 56 wide. Three laps, about forty seconds. (It was 830 round on a road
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
  second, about 20 a pass.

**The grid is the championship in reverse** — the leader starts at the back —
so the quick ships have to come through the field, and the racers behind are
handed a little of what they need. The first race is drawn from the seed.

Ships do not touch. They pass through one another; each is drawn in a lane of
its own — ten lanes, by grid slot — so ten ships are ten ships. The grid is
two abreast.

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

## Parts: a class, a faction, stars and sets

A ship is a row of **slots** — three to start, seven at most — and a part in
each. Twenty parts. **Every part is two things**: a **class**, which says what
it does and gives it its colour, and a **faction**, which says who built it
and gives it its shape. Five classes by four factions is twenty: one part in
every square.

|             | ⬢ Helix      | ▲ Forge        | ● Aegis      | ◆ Drift       |
| ----------- | ------------ | -------------- | ------------ | ------------- |
| **Drive**   | Afterburner  | Fusion Drive   | Ion Thruster | Torque Coil   |
| **Aero**    | Gyro         | Air Brake      | Winglets     | Ground Effect |
| **Bulwark** | Repair Drone | Reactive Armor | Shield Cell  | Hull Plating  |
| **Arms**    | Pulse Laser  | Missile Rack   | EMP          | Mine Layer    |
| **Tech**    | Capacitor    | Salvage Rig    | Jammer       | Tow Scoop     |

Both pay at **two** and at **four**, a set counts each part once whatever its
stars, and the four-piece bonus replaces the two-piece one.

**A class set is more of what the class does.**

| Class       | What it is for            | Two of them            | Four of them                                |
| ----------- | ------------------------- | ---------------------- | ------------------------------------------- |
| **Drive**   | straight-line pace        | +10 Speed              | +24 Speed, +12 Accel                        |
| **Aero**    | corner pace               | +10 Grip               | +24 Grip, brakes 30% later                  |
| **Bulwark** | staying in one piece      | +40 Hull               | +100 Hull, wrecks last half as long         |
| **Arms**    | hurting the ship ahead    | weapons hit 30% harder | weapons hit 50% harder, reach 30% further   |
| **Tech**    | faster abilities, tricks  | +20 Reactor            | +50 Reactor, abilities start charged        |

**A faction set is a rule that ties different kinds of part together.** This
is where one mod is a reason to want another:

| Faction   | Ties together        | Two of them                                              | Four of them                                                    |
| --------- | -------------------- | -------------------------------------------------------- | --------------------------------------------------------------- |
| **Helix** | abilities and speed  | firing _any_ ability: +10% top speed for 2s              | the surge is +20% for 2.5s, and abilities charge 25% faster     |
| **Forge** | weapons and control  | your weapon hits slow the target 25% for 1.5s            | 40% for 2.5s, and weapons hit 25% harder                        |
| **Aegis** | shields and pace     | +25 Shield that grows back twice as fast, +3% pace while any shield is up | +60 Shield, and +8% pace while any shield is up |
| **Drift** | passing and the tow  | passing a ship: +12% top speed for 2s; tow 50% stronger  | the slingshot is +24% for 3s, and the tow is twice as strong    |

So a Pulse Laser is a weapon — and with one more Helix part aboard it is also
a speed boost every 2.2 seconds it has something to shoot at. A Shield Cell is
defence — and in an Aegis ship it is what makes the ship quick. That crossing
is the point of the second axis.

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
| An emblem   | one for each class and each faction: counts as one more part of it, toward its set             |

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
grid.

## What the player sees

**The garage is one pane, held on its side.**

- **In the middle, the ship — as a diagram.** A hull seen from above with a
  module for every slot, each module showing the part in it: its class colour
  and icon, its name, its stars, its faction's shape. **The hull is built out
  of its slots, so a slot bought is a ship visibly bigger**: a core and two
  wings to start with, then a nose, then an engine bay, then a second pair of
  wings. The next slot is drawn where it would go, dashed, with its price.
- **Down the left, what the ship adds up to**: its six numbers, or — one tap —
  its sets, all five classes and all four factions, dim until the ship has
  one.
- **Down the right, the field**: ten lines in championship order. Tap one and
  the diagram in the middle becomes _that_ racer's ship, in their colour;
  the player's own line is the way back.
- **Along the bottom, the bench**, and the two things there are to do: Shop
  and Race.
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
are left and turns amber when the shop is new.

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
same size on screen wherever the camera is. A button steps through the three
views: **Field** (this one), **Circuit** (the whole loop, fixed) and **Follow**
(behind the player's ship). Every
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
it never fired and why. Then the credits, itemised.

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
player's seat, pacing laps and all. A fair share of titles is 10%:

| Style         | Titles | Cut |
| ------------- | ------ | --- |
| Flat out      | 27%    | 35% |
| Late braker   | 20%    | 35% |
| All-rounder   | 9%     | 50% |
| Unbreakable   | 9%     | 51% |
| Drift works   | 8%     | 62% |
| Aegis works   | 7%     | 69% |
| Forge works   | 7%     | 67% |
| Gunship       | 6%     | 75% |
| Reactor build | 5%     | 79% |
| Helix works   | 3%     | 80% |

Everybody wins titles, and the spread is wider than it should be: **pace
still beats everything**, and more so with the pacing laps in — three more
visits to the shop is three more parts, and the two rivals who spend all of
them on going faster take nearly half the titles between them.

**Snowballing**, same run, by credits a race against where a racer finished
the season: 8.1 for the champion, about 7.1 for anybody from fifth down.

## Open calls — these are the owner's

1. **The tow breaks the old brief's rule 3** ("no drafting"). It is here
   because without it the field strings out and a race is ten time trials.
   `TOW_SPEED = 0` turns it off.
2. **Weapons do damage.** The framework had them displace instead. Damage is
   what gives Hull and Shield a job.
3. **Are these the right four factions?** The names, the rules and which part
   sits in which square are all first guesses.
4. **Pace beats everything**, and the pacing laps made it worse. A ship of
   Drive and Aero wins more than a ship built round a faction or round guns.
   Either the faction sets are worth more than they are now, or pace is worth
   less. This is the next thing to tune.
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

## Later

Kept out until the above is judged: damage types and resistance; a bench;
shared and contested shops; streaks, and anything else that pays the back of
the field to catch up; a map in the corner for when the camera is close in;
more circuits; real opponents; sound.

## Tuning

Every number on this page is in `src/arena/sim/tuning.ts`,
`src/arena/sim/parts.ts` or `src/arena/sim/augments.ts`. Change it there and here in the same commit.
