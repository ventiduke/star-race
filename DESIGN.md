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
11. **It is held on its side, in three columns.** Down the left edge, narrow, the
**field**: ten lines in championship order — place, colour, name, points —
with the cut marked where it falls; tap one to see what that racer carries. In
the middle, the **ship**, small, with its six numbers under it. On the right,
widest because it is where the deciding is done, the **panel**: the credits
and what the next race will pay, all five classes and all four factions as
chips, the ship's slots, and a strip that explains whatever was last tapped —
a part, a stat, a set, a rival, the bank, an augment. Nothing scrolls.

**The shop is not on that screen. It is a button, and it opens over all of
it.** Five cards, each big enough to carry everything about its part: what it
does, what it costs, the sets it counts toward and where buying it would leave
them — lit when it would complete one, with what that pays written out — and
its own Buy. Reroll and Add a slot are there too. The button says how many
offers are left and turns amber when the shop is new.

This is the third arrangement. The first had the shop as a row of small cards
beside everything else, tap-to-look and tap-again-to-buy; on a phone held
sideways that squeezed every row until the owner could not read the text. A
card that says everything needs no second tap, and a shop that is not always
on screen leaves the rest room to be read.

Upright still works — the same pieces, stacked, with the field in two rows of
five and the shop's cards one under another — and says once that sideways is
better. A button takes the whole screen and, where a phone allows a page to
ask, turns it.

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

`npm run arena:balance -- --seasons 300` — ten styles, the all-rounder in the
player's seat. A fair share of titles is 10%:

| Style         | Titles | Cut |
| ------------- | ------ | --- |
| Late braker   | 21%    | 40% |
| All-rounder   | 15%    | 47% |
| Flat out      | 14%    | 48% |
| Unbreakable   | 10%    | 53% |
| Aegis works   | 10%    | 56% |
| Forge works   | 9%     | 65% |
| Reactor build | 7%     | 75% |
| Drift works   | 6%     | 65% |
| Gunship       | 5%     | 77% |
| Helix works   | 4%     | 74% |

Everybody wins titles, and the spread is wider than it should be: **pace
still beats everything**, and the three rivals who mostly buy Drive and Aero
take half the titles between them. Corners most of all, which a Gyro cut from
+10 Grip to +6 only dented.

**Snowballing**, same run, by credits a race against where a racer finished
the season: 8.0 for the champion, 7.0 for anybody from fifth down.

## Open calls — these are the owner's

1. **The tow breaks the old brief's rule 3** ("no drafting"). It is here
   because without it the field strings out and a race is ten time trials.
   `TOW_SPEED = 0` turns it off.
2. **Weapons do damage.** The framework had them displace instead. Damage is
   what gives Hull and Shield a job.
3. **Are these the right four factions?** The names, the rules and which part
   sits in which square are all first guesses.
4. **Pace beats everything.** A ship of Drive and Aero wins more than a ship
   built round a faction or round guns. Either the faction sets are worth
   more than they are now, or pace is worth less.
5. **Is ten too many to read?** Ten tags in a pack is a lot of numbers. The
   order strip and the lanes carry it; whether they carry it well enough
   needs eyes on a race in motion.
6. **Two cut at a time**, and augments only after a cut. An opening augment
   before race one would give every season a different start.
7. **Nothing for the player to do during a race.**
8. **One circuit.**

## Later

Kept out until the above is judged: damage types and resistance; a bench;
shared and contested shops; streaks, and anything else that pays the back of
the field to catch up; a map in the corner for when the camera is close in;
more circuits; real opponents; sound.

## Tuning

Every number on this page is in `src/arena/sim/tuning.ts`,
`src/arena/sim/parts.ts` or `src/arena/sim/augments.ts`. Change it there and here in the same commit.
