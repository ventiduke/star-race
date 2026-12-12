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
garage  →  race  →  results  →  garage  →  …  eight races, three cuts
```

A season is **six racers and eight races**. Everybody races everybody, every
round: one grid, one race. Between races each racer visits the shop. After
races three, five and seven the racer with the fewest points is out. The last
race is among three and counts double. A race scores **10, 7, 5, 3, 2, 1** by
finishing place, and the title is the most points at the end.

## The race

**One circuit: the Tessaly Ring.** Two straights, two sweeps, two chicanes, two
hairpins and one debris field — about 800 units round, 64% straight by length.
Three laps, about forty seconds. One circuit on purpose: a build is easier to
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
its own so six ships are six ships.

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
| Pulse Laser  | 2.4s       | a ship is within 55 ahead          | 10 / 18 / 32 damage                               |
| Missile Rack | 8s         | a ship is within 120 ahead         | 42 / 75 / 135 damage, half a second later         |
| Mine Layer   | 6.5s       | a ship is within 80 behind         | drops a mine: 34 / 60 / 110 to the first ship over it |
| EMP          | 9s         | a ship is within 50, either way    | 20 / 36 / 66 to all of them, shields gone, 60% of their charge gone |

Weapons shoot **forwards**, mines catch what is **behind**. A gunship has to
be near somebody to matter; a leader with mines punishes whoever is chasing.

## Parts, stars and sets

A ship is a row of **slots** — three to start, seven at most — and a part in
each. Twenty parts, four in each of five **classes**:

| Class       | What it is for            | Two of them            | Four of them                                |
| ----------- | ------------------------- | ---------------------- | ------------------------------------------- |
| **Drive**   | straight-line pace        | +10 Speed              | +24 Speed, +12 Accel                        |
| **Aero**    | corner pace               | +10 Grip               | +24 Grip, brakes 30% later                  |
| **Bulwark** | staying in one piece      | +40 Hull               | +100 Hull, wrecks last half as long         |
| **Arms**    | hurting the ship ahead    | weapons hit 20% harder | weapons hit 50% harder, reach 30% further   |
| **Tech**    | faster abilities, tricks  | +20 Reactor            | +50 Reactor, abilities start charged        |

The class is the build. A set counts each _part_ once, whatever its stars, and
the four-piece bonus replaces the two-piece one.

**Stars.** A second copy of a part already aboard goes onto that part instead
of into a new slot. Three copies is two stars; nine is three. A star is roughly
1.8× the part.

| Part            | Class   | Cost | One star                                        |
| --------------- | ------- | ---- | ----------------------------------------------- |
| Ion Thruster    | Drive   | 2    | +14 Speed                                       |
| Torque Coil     | Drive   | 2    | +14 Accel                                       |
| Afterburner     | Drive   | 3    | +6 Speed, the afterburner                       |
| Fusion Drive    | Drive   | 5    | +22 Speed, +16 Accel                            |
| Winglets        | Aero    | 2    | +14 Grip                                        |
| Air Brake       | Aero    | 2    | +6 Grip, brakes 45% harder                      |
| Gyro            | Aero    | 3    | +10 Grip, runs wide half as often (never at ★★★) |
| Ground Effect   | Aero    | 5    | +20 Grip, +8 Speed                              |
| Hull Plating    | Bulwark | 2    | +55 Hull                                        |
| Shield Cell     | Bulwark | 2    | +40 Shield                                      |
| Repair Drone    | Bulwark | 3    | +20 Hull, the repair                            |
| Reactive Armor  | Bulwark | 5    | +60 Hull, throws back 40% of weapon damage      |
| Pulse Laser     | Arms    | 2    | the laser                                       |
| Mine Layer      | Arms    | 3    | the mines                                       |
| Missile Rack    | Arms    | 3    | the missiles                                    |
| EMP             | Arms    | 5    | the EMP                                         |
| Capacitor       | Tech    | 2    | +25 Reactor                                     |
| Tow Scoop       | Tech    | 3    | +8 Accel, tow twice as strong from further back |
| Jammer          | Tech    | 3    | +12 Reactor, 35% of shots at it miss            |
| Salvage Rig     | Tech    | 3    | +1 credit after every race; nothing on track    |

## The money

| What                         | How much                                             |
| ---------------------------- | ---------------------------------------------------- |
| Start                        | 6 credits, 3 slots                                   |
| A part                       | 2, 3 or 5 by tier                                    |
| A reroll                     | 1. A fresh shop is free after every race.            |
| The 4th, 5th, 6th, 7th slot  | 5, 7, 9, 12                                          |
| Selling a part               | what was paid for it, less 1                         |
| Every race                   | 5                                                    |
| Finishing 1st / 2nd / 3rd / 4th | +4 / +3 / +2 / +1                                 |
| Interest                     | +1 for every 5 held when the race starts, up to +3   |

The shop shows five offers. A bigger ship sees better ones: with three slots
28% of offers are a three-credit part and none a five; with seven, 40% and 32%.

Three things pull on every credit, and that is the game between races: **spend
it now** on a part that makes the next race better, **bank it** for interest,
or **buy a slot** so the ship is bigger for the rest of the season. A season
earns about seventy credits; seven slots and a ship of two-star parts costs
well over a hundred. Nobody gets everything.

**The cut is the risk that makes saving a decision.** It does not care why a
racer is last.

## The rivals

Five, each with a style — a class it leans toward and a way with money — so
that the field can be read. They shop by the rules the player does, from shops
of their own, and **they shop first**: their ships can be looked at before the
player buys anything. Tapping a racer in the standings shows what they carry.

| Rival      | Style         | Leans toward        |
| ---------- | ------------- | ------------------- |
| Vex Ardo   | Gunship       | Arms                |
| Sable Rook | Unbreakable   | Bulwark, then pace  |
| Juno Kest  | Flat out      | Drive               |
| Ilsa Crane | Late braker   | Aero                |
| Mott Rell  | Reactor build | abilities, and Tech; banks early |

## What the player sees

**The garage is one screen and it does not scroll.** Always in front of the
player: the credits and what they are earning, the standings with the cut
marked, the ship and its six numbers, its sets, its slots, and the shop. One
strip at the bottom explains whatever was last tapped — a card, a part, a
stat, a set, a rival, the bank. Tapping a card once shows what the ship would
be with it (the numbers that would change show the change); tapping it again,
or the button in the strip, buys it.

**The race is the arena.** A fixed camera high over the whole circuit, turned
so the long side of the circuit lies along the long side of the screen. Every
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

`npx tsx scripts/arena-parts.ts` — each part alone on the track, seconds a
race gained on a bare hull (44.1s), 24 seeds:

| Part          | ★    | ★★   | ★★★  |
| ------------- | ---- | ---- | ---- |
| Ion Thruster  | 0.78 | 1.21 | 1.62 |
| Torque Coil   | 0.69 | 1.08 | 1.57 |
| Afterburner   | 0.77 | 1.12 | 1.65 |
| Fusion Drive  | 2.02 | 3.13 | 4.51 |
| Winglets      | 0.95 | 1.68 | 2.91 |
| Air Brake     | 0.69 | 1.13 | 1.81 |
| Gyro          | 1.13 | 1.82 | 2.91 |
| Ground Effect | 1.80 | 3.07 | 5.11 |
| Tow Scoop     | 0.43 | 0.69 | 1.08 |

Armour, weapons, the reactor and the jammer read zero there by construction:
they need company. They are judged by seasons.

`npx tsx scripts/arena-balance.ts --seasons 300` — six styles, one in the
player's seat. A fair share of titles is 17%:

| Style in the player's seat | Titles                                                              |
| -------------------------- | ------------------------------------------------------------------- |
| all-rounder                | all-rounder 44 · cornerer 18 · gunner 16 · tank 10 · engineer 6 · racer 5 |
| a second gunner            | **tank 49** · gunners 20 · cornerer 13 · engineer 10 · racer 9       |
| a second racer             | racers 26 · gunner 24 · cornerer 24 · tank 20 · engineer 8           |

Two things worth knowing. **Armour is a counter, not a build**: with one
gunship in the field the armoured rival wins a tenth of titles, with two it
wins half. That is the counter-pick the brief asked for, and it is why the
rivals' ships can be looked at. And **the all-rounder is the strongest
shopper** — balanced, and it banks a little early — which is the bar a player
has to clear.

## Open calls — these are the owner's

1. **The tow breaks the old brief's rule 3** ("no drafting"). It is here
   because without it the field strings out and a race is six time trials.
   `TOW_SPEED = 0` turns it off.
2. **Weapons do damage.** The framework had them displace instead. Damage is
   what gives Hull and Shield a job.
3. **Tech and Bulwark are support classes** — splashed for a set bonus, not
   built around. The Capacitor, Jammer and Salvage Rig are in under 5% of
   champion ships. Either they get a reason to be a build, or that is fine.
4. **Is a wreck too much?** A ship is wrecked about once a race on average and
   it is the largest single swing in a result.
5. **Nothing for the player to do during a race.** The brief allowed "a
   handful of timed taps". None is built.
6. **One circuit.** Whether a second belongs, and what it should ask.
7. **Eight races and six racers** were picked, not measured.

## Later

Kept out until the above is judged: damage types and resistance; a bench;
shared and contested shops; streaks; items that modify parts; more circuits;
real opponents; sound.

## Tuning

Every number on this page is in `src/arena/sim/tuning.ts` or
`src/arena/sim/parts.ts`. Change it there and here in the same commit.
