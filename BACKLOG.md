# Backlog

One item per agent session, written as an acceptance test. Pick the top
unblocked item, work in a branch, open a PR.

The design is `design/catalogue/framework.md`; `DESIGN.md` is what is built so
far and grows one stage at a time. The 2026 vertical slice is finished — its
last commit is `543ac1e`, and its code sits in `legacy/` until someone deletes
it — and this backlog builds the framework from a clean slate.

**The order is deliberate.** S1 is the bet the game rests on and it is cheap to
test. If a ship swinging wide is not interesting to watch and plan against,
nothing further down the list saves it.

## S1 — the swing

**S1 is done when:** a ship flies an authored loop on a phone, you can see it
swing wide when it carries too much speed into a bend, and switching between
Lift, Carry and Charge visibly changes the race.

### S1.1 Scaffold and the loop — **done**

Vite, TypeScript, ESLint with the `src/sim` purity rule, Vitest, CI, Pages.
`src/sim/rng.ts` (seeded), `src/sim/tuning.ts`, `src/sim/track.ts` walking
pieces into a centreline, `src/sim/race.ts` with the tick loop and the swing,
canvas rendering, and the controls.
Done when: the Pages URL shows the ship flying the loop, and the same seed
replays identically.

### S1.2 Make the swing feel like something — **done**

The pass where the arithmetic became a moment, and where the two findings from
S1.1 were answered.

**The wide penalty now scales with how far out the ship is thrown.** Clipping
the edge costs almost nothing; being thrown right out is expensive. That is
what fixed Thrust dominance: under the old flat penalty the worst swing cost
the same as the mildest, so speed was always worth it. On the Kestrel Loop a
reckless build now laps 30.4s against a balanced build's 28.0s, where before it
lapped 23.95s against 28.63s.

**Three tracks, and no strategy wins on all of them** — which was the second
finding's real answer. A ship slow enough for every bend has no corner
decision, so the fix was a track whose bends are tight enough to ask one:

| Track        | Length | Best build and plan | Lap   |
| ------------ | ------ | ------------------- | ----- |
| Kestrel Loop | 1408   | balanced, Charge    | 28.0s |
| Meridian Run | 2370   | reckless, Carry     | 39.3s |
| Cinder Coil  | 688    | nimble, Charge      | 16.9s |

30 seeded laps per cell. Balance is close enough for now, not settled: the
nimble build is still inert on the Kestrel Loop, where nothing it meets is
tight enough to swing it.

**Feel.** A wake behind the ship, the golden path's two edges drawn so crossing
one is an event, marks where the last few bends threw it, and recovery that is
proportional rather than linear — quick at first, fighting the last few units
back to the line.

### S1.3 Sector times and a par

A sector is timed and the loop has a par time per sector, so a run can be read
as faster or slower rather than only watched.
Done when: crossing a checkpoint shows the sector's time against par, and the
lap ends with a total.

## S2 — the heat — **done**

**S2 was done when:** three ships fly the same loop for two laps with a pit
stop between, the tracking bar says who leads on total time, and you can tell
at a glance whether you are winning. All four items are merged.

- **S2.1 Three ships.** `src/sim/field.ts` steps three entrants in lockstep,
  each with its own state and its own seeded draws. A test holds the line that
  matters: changing the player's plan does not move a rival's time by a tick.
- **S2.2 Bots.** `src/sim/bot.ts` reads the track's **tightness** and tilts its
  build toward Handling or Thrust, then wanders off that on a seeded draw, and
  picks a plan to suit its own build. It re-picks every lap. On the Meridian
  Run bots build for Thrust; on the Cinder Coil they build for Handling.
- **S2.3 Two laps and the pit stop.** The clock never resets; the pit stop
  halts everyone, restarts them level from a standstill, and is where the plan
  may change.
- **S2.4 The tracking bar.** A lane per ship: place, progress round the lap,
  and the gap on total time — totals instead of gaps once everyone is in.

**What the numbers say.** 40 seeded heats per cell, player at Thrust 1 /
Handling 1 against two bots:

| Track        | Lift | Carry | Charge |
| ------------ | ---- | ----- | ------ |
| Kestrel Loop | 0%   | 13%   | 45%    |
| Meridian Run | 0%   | 0%    | 0%     |
| Cinder Coil  | 0%   | 33%   | 33%    |

The Meridian column is the interesting one, and it is not a dead track: the
bots build for Thrust there because that is what the track rewards, and a
balanced ship simply cannot go with them. Move the player's Thrust to 1.3 and
the win rate goes to 63%; to 1.55 and Carry wins 75%. Reading the track and
building for it is the game, and the bots do it too.

Lift never wins a heat on any track. That is honest — it is the safe plan, and
safety is currently worth nothing because there is no damage and nothing to
protect. It should become a real choice when run health arrives.

## S3 — the ship, and the shop — **done**

**S3 was done when:** the player starts with a budget and a stocked shop, fits
components into four slots, and a fitted build visibly changes how the ship
takes bends. All four items are merged.

- **S3.1 Stats and components.** `src/sim/ship.ts` holds the components and
  `resolveBuild(fitted) → stats`. The catalogue's arrows become numbers here,
  which is what the build stage is for.
- **S3.2 Slots and the shop as an inventory.** `src/sim/garage.ts`: buy, hold
  unfitted, fit, remove, sell, upgrade. Four slots to start, +1 for finishing.
- **S3.3 Upgrades.** Three levels per component, and a level 3 that takes a
  second slot — refused unless the slot is free.
- **S3.4 The board.** The panel between heats: credits, slots, what the build
  adds up to, and the shop.

**Only three of the catalogue's eighteen components are stocked**, and the
board says why the rest are not: shields need damage, navigation needs splits,
weapons need something to hit, collection needs an economy. The catalogue is
ahead of the simulation, which is the right way round — but it means S3 is a
shop with three engines in it, and it will not feel like a build until S4 and
S6 give the other categories something to do.

**What the numbers say.** 30 seeded heats per build, best corner plan, against
two bots that build for the track:

| Build (affordable at the start)    | Kestrel | Meridian | Cinder  |
| ---------------------------------- | ------- | -------- | ------- |
| 2× balanced — 1.08/1.00            | **77%** | 7%       | 33%     |
| 2× speed + balanced — 1.43/0.69    | 30%     | **73%**  | 27%     |
| 2× handling + balanced — 0.85/1.35 | 0%      | 0%       | **67%** |

Three tracks, three different right answers, none of them dominant. The first
pass had handling builds losing everywhere, because the base ship was slow
enough that spending on Handling left nothing to go with; `BASE_THRUST` went
from 0.70 to 0.78 and the handling engine's thrust penalty halved.

## S3.5 — shields and crew, and the systems that make them real — **done**

Asked for directly: the shop needed more than engines. Both categories needed a
system first, and both systems are in the framework already.

- **Damage.** The ground off the path hurts, once per excursion. Shields soak
  it, hull is underneath, and a ship with no hull is out of the heat.
- **Gravity.** Cornering load and engine effort wear the crew; endurance
  resists; a spent crew loses a third of the ship's handling.

Eight new components: general shields at three levels, and four crews —
engineers, androids, scientists, nanites. Bots now **shop in the same garage**,
with the same budget and slots, so a rival is a build rather than a pair of
numbers.

**What the numbers say.** Over 24 seeded heats per cell:

- **Crew pay on the Cinder Coil and nowhere else.** There a crew is worth about
  four seconds a lap — no crew at all leaves you spent by mid-race, and Charge
  demands a better crew than Carry does. On the Meridian Run the bends are too
  open to tire anyone.
- **A low-handling build on the tight track is now genuinely dangerous**: five
  or six heats in twenty-four end with the hull gone. On the open tracks it is
  nearly free.

**Two things that did not work, left honest rather than tuned away:**

- **Shields never win a heat.** They cost a slot, and a slot is worth more as
  an engine, because being lost is rare and the hull resets every heat. Shields
  should start paying when hull becomes **run health** across a whole run —
  which is what S5 is for, and what the framework always said hull was.
- **Lift still wins nothing.** Damage was the obvious candidate to rescue it
  and did not: Lift survives, but it is so slow it loses on time anyway.

## S3.6 — damage breaks things, and the crew fixes them — **done**

Dictated: damage should cost the ship its effectiveness for the rest of the
race, break one or more components depending on how big the hit was, be
repaired by the crew as you fly at a rate that differs by crew, and be put
right entirely between races.

That replaces the hull pool. There is no hull: a hit past the shields breaks
the **frame** or a **component**, each carries its own **condition**, and a
part in poor condition gives proportionally less of whatever it gives. The
frame gives way more slowly than a component, so a ship with parts fitted
spreads its damage instead of taking it all in one place.

**It does the balancing job it was asked to do.** 24 seeded heats a cell:

| Meridian Run, a speed build | Carry   | Charge |
| --------------------------- | ------- | ------ |
| three engines, no crew      | 58%     | 50%    |
| two engines + nanites       | **75%** | 58%    |
| two engines + shields       | **75%** | 54%    |

Giving up an engine for a crew or a shield is now worth about seventeen points
of win rate on the track a speed build belongs on. On the Cinder Coil a crew is
worth a similar amount to a balanced build — 42/50% against 25/25% without one.
Before this, shields and crew never paid for their slot at all.

**Lift still wins nothing**, on any track, with any build. Damage was the
second thing tried on it and it did not work either: over two laps the
degradation never compounds enough to beat what Lift gives away in speed. The
plan probably needs either longer races or something of its own.

## S3.7 — one idea instead of three — **done**

Dictated: now that damage is about what a component is still worth, hull and
frame are not carrying anything, and every ship should finish regardless.

Removed: the hull pool, the frame's own condition, and the **lost** state. A
hit past the shields breaks fitted parts and nothing else, and a heat always
ends with three ships across the line. Three concepts became one.

**It did not cost the balance anything — damage bites harder, if anything**,
because every hit now lands on a part rather than sometimes on a frame that
shrugged most of it off. 24 seeded heats a cell:

|                                       | Kestrel | Meridian      | Cinder           |
| ------------------------------------- | ------- | ------------- | ---------------- |
| speed ×3, no crew — ship left         | 52%     | 96%           | **30%**          |
| speed ×2 + nanites — ship left        | 97%     | 98%           | 80%              |
| Meridian win rate, no crew → nanites  |         | 63% → **75%** |                  |
| Cinder win rate, balanced → + nanites |         |               | 25% → **42/50%** |

**A ship with nothing fitted cannot be damaged**, since there is nothing to
break. That is a degenerate case rather than a strategy: an empty ship is far
too slow to win anything.

## S3.8 — the segment, and two screens — **done**

Dictated: the unit of compute is whatever section of the track falls between
decision points; playback and decisions become separate screens; anything
bought during playback waits for the next decision point.

**`src/sim/segment.ts`.** `recordSegment` steps the field to the next decision
point up front and keeps the film — one small frame per ship per tick, holding
only what the screen needs. `main.ts` then moves a cursor through it. Nothing is
simulated while the player watches. The claim that makes this safe is that it
changes nothing, and the test says so: a recorded segment has the same phase,
the same lap ticks and the same standings as one stepped live.

**Two screens**, swappable mid-lap, with the tracking bar on both. The player's
entrant is rebuilt from the garage in exactly one place — `nextSegment` — which
is what makes a mid-playback purchase land on the next lap and not this one.
Damage follows a part by the id it was bought under (`Fitted.uid`), so
refitting a part does not launder its damage off.

**The one thing this broke, and the fix.** A bar reading `standings(segment.end)`
announces the result over the race being shown — during lap 1 it read _+9.78_
when the ships were still nose to tail. `orderAt` now reads the film at the
cursor: placed by banked time plus ticks run, gap to the leader measured as how
long ago the leader was where you are. Past the line each ship sits frozen at
whatever overshoot its last tick left, so the road stops comparing there and
finished ships are separated by their times instead. The test is that cutting
the film off at the cursor changes no answer.

**Worth knowing for S4 and S5:** on the Kestrel Loop with seed `segment`, a
Charge runs **third the whole lap — 28 ticks down at half distance — and wins by
one tick at the line**. That is the bet paying off, and it is invisible unless
the bar tracks the road rather than the result. It is also an argument for the
sector times in S1.3: the lap total hides where it was won.

## S4 — the route — **done**

All three items are in. A sector offers more than one way through it, navigation
decides how much of that you may plan, and a swing big enough to put you off the
path takes the fork away from you.

**A split is one number.** A lateral bulge on the sector's own line, measured
toward the inside of whatever its bends are doing — positive hugs the inside of
every bend (shorter, tighter), negative runs the outside of every one (longer,
opens up). Its length, its bends and where it is drawn all come out of that.
Canonical distance stays on the main line, so laps and standings never have to
know which way anyone went; a short line simply buys canonical distance faster.

**What the route is worth**, best readable line against the golden path, 24
seeds, tuned on 8 others so the check is honest:

|                          | Kestrel      | Meridian      | Cinder        |
| ------------------------ | ------------ | ------------- | ------------- |
| handling 0.7 — Nav 0 → 2 | −9 → **−9**  | −17 → **−51** | −0 → **+71**  |
| handling 1.0 — Nav 0 → 2 | −4 → **−48** | −8 → **−38**  | −12 → **−12** |
| handling 1.4 — Nav 0 → 2 | −3 → **−47** | −16 → **−52** | −18 → **−30** |

Ticks a lap; minus is faster. **Navigation is worth 0.6–0.9s a lap, and only to
a ship with handling to spare.** On the Kestrel it is worth nothing at all below
handling 1.0 — the lines it unlocks are the tight ones, and a ship that cannot
hold them is better off on the golden path. That is the gate working.

**Three things worth the next session's attention.**

- **Nav 2 does not reliably beat Nav 1.** On the Meridian the dark split is the
  outer arc, which is never faster — its worth is that it opens the bends, and a
  one-lap clock cannot see safety. On the Cinder the dark split came out +71 at
  handling 0.7 on the check seeds having looked good on the tuning seeds. The
  dark grade is meant to be the best grade and on one track of three it is not.
- **Measuring a split carries seed noise.** Changing route changes which seeded
  stream the bends draw from, so the same split is lucky on one seed and unlucky
  on another — around ±30 ticks at 10 seeds. Anything measured about routes
  needs 24 seeds or it is measuring the draw.
- **A navigation system does not fit a full build at the starting budget.** Two
  engines, a shield and a crew is already 94–120c against 100. Nav competes
  directly with the shield or the crew rather than joining them, which is the
  right tension, but it means nav is untested alongside a competitive build.

**The Cinder Coil barely wants splits.** Half the track is bends, so any line off
the golden path pays more in length than it wins in speed; three rounds of
tuning could not make its inside lines better than neutral. Its splits are now
a handling gamble (inside) plus one dark wide line that is worth 60 ticks to a
ship with **no** handling and costs 49 to one with plenty — an inversion, and
the most interesting thing on that track.

## S4.4 — the route in a season

Not scheduled. What S4 leaves for later: junctions that open as the loop grows,
sectors spliced in from a season seed holding the darkest splits, and augments
that add a split or a whole sector. All of it is in the framework; none of it
means anything until S5 gives the season somewhere to keep it.

## V1 — the chase camera — **done**

Dictated: follow the ship in third person, from behind and above; see the track
and nearby rivals the way a racing game does; parallax space behind it; the old
track view demoted to a mini-map. Art quality explicitly left for later — the
question was whether the view feels right.

**It is a pinhole camera over a flat plane**, in `src/render/camera.ts`. The
world the simulation knows is already flat, so the only new dimension is the
one the camera adds by sitting above it. No 3D library, no dependency, and the
simulation neither knows nor cares: the same `ShipView` feeds both views, and
three tracks raced end to end gave lap times identical to the frame before the
camera existed.

**There is no ground and no sky** — the track is a ribbon in the void, and the
starfield wraps all the way round. That fell out of a mistake: the first version
painted a sky gradient above a ground plane, and the pale wedges either side of
the road looked like a desert. Space is better and simpler.

**Parallax is three layers**: stars at no distance at all (they turn, never
slide), bodies at 2,600–9,000 units, dust at 260–900. A background whose layers
all move together says nothing about moving.

**Four things that were wrong and are worth remembering.**

- Quads made seams. Painting the road as a strip of quads put a visible
  diagonal scar at every join, because neighbours were filled at slightly
  different distances. Each surface is now one polygon with a gradient down the
  screen; the fade is anchored to the ship's own patch of track, not to the
  canvas, or the road only reaches full colour off the bottom of the screen.
- Ships were drawn four times too big and hid the rivals right behind them. A
  ship is 2 units of half-size against an 18-unit road, which is about as big as
  one can honestly be with three of them abreast.
- Splits and wakes were both cyan, so an alternate line and a line a ship left
  behind were the same thing on screen. Splits are green now, in both views.
- The chase view drew the track's name at its own top-left, which landed inside
  the mini-map when it was the small one. Named once, at canvas level.

**Left for the art pass:** ships are darts, checkpoints are two thin posts, and
there is no sense of the ship banking into a bend. Frame cost is 16.7ms median
at 420×900 with 520 stars, so there is room.

## V1.1 — the camera stops shaking — **done**

Reported: a little shake in the chase camera. Two causes, neither of them the
camera.

**The track is sampled every 3 units and a ship covers 0.85 in a tick.** So a
snapped lookup held the ship still for three ticks and then moved it the whole
3 units at once, and a snapped heading turned 0 radians twice and then 0.043 in
one go. A camera following that staircase shakes. `placeSmooth` interpolates
between samples and lives **alongside** `sampleOn` rather than replacing it: a
bend's radius is a fact about the bend and must not be averaged across its edge,
so the tick loop still reads the snapped one.

**The film is one frame per tick and the screen refreshes on its own schedule.**
Some display frames advanced the ship a whole tick, some none. The leftover time
is now spent rather than dropped — `frameBetween` blends the two neighbouring
frames. Position blends; whether a ship is wide and which way it went at a fork
do not, because half of either is not a thing.

Two smaller fixes fell out of it. Route headings came from a forward difference,
so every heading lagged its own sample by half a step; they are central
differences now. And a route's endpoint headings are taken from the main line
exactly, rather than estimated one-sidedly from the route's own points — every
route of a sector leaves and arrives on the checkpoint with the lateral profile
flat there, so it genuinely is tangent, and saying so exactly is what stops a
ship flicking as it crosses into the next sector's route. Without that the
Cinder Coil still turned 0.119 rad in a tick where its tightest bend allows
0.033.

**Measured, before and after**, as the per-frame change in one scanline of the
canvas — how much the drawn scene jumps between frames:

|        | median   | 90th     | worst    |
| ------ | -------- | -------- | -------- |
| before | 1.59     | 3.75     | 11.81    |
| after  | **0.17** | **0.28** | **2.66** |

The camera's easing is also a time now rather than a share per frame, which it
should have been from the start: a share per frame gives a 120Hz screen a
camera twice as tight as a 60Hz one.

**Nine lap times across three tracks and three corner plans are identical before
and after**, which is the check that says a drawing fix stayed a drawing fix.
`tests/sim/smooth.test.ts` pins all of it.

## V1.2 — splits become forks, and the track gets edges — **done**

Two asks. Splits were, visually, small deviations from one road; they should be
a fork with two genuinely separate paths. And a swing could be too wide, so
there should be a drivable width with something at the edge of it.

**A split is a fork now.** The bulges went from 6–20 units to 35–70 against a
path 18 across, which puts the two roads out of each other's corridors: they
meet at the checkpoints and nowhere in between. Three things had to change to
let them grow that far.

- **The bulge no longer follows the turn.** Following it was right for a racing
  line and nonsense for a fork: a big one weaving in and out of an S-bend came
  out 93% longer than the road beside it. A split leaves the path, runs one way,
  and comes back.
- **A split reads its own bends off its own curve.** "The same bend moved
  sideways" stops being true at this distance — offset a 42-radius bend by 60
  and the arithmetic returns a negative radius. The golden path still keeps the
  bends the track authored; deriving those from curvature was tried in S4 and it
  turned an r42 hairpin into r60.
- **The fan-out is gentle** — 40% of the sector at each end, up from 22%. Moving
  50 units sideways in a short run is a tighter corner than anything the track
  authors, and at 22% the fork itself was the hardest bend on the Kestrel.

**The corridor.** A ship can now be thrown about three path-widths either side
and no further. It was needed: on the Cinder Coil a low-handling ship charging
its hairpins wanted to go **128 units** off the line, seven times the width of
the path. A capable ship never touches the wall at all — measured across three
tracks, three plans and twelve seeds, handling 1.5 finds it 0.0–0.3 times a lap
while handling 0.6 finds it up to 4.5.

The position is capped and the cost is not: damage was already charged on how
far the swing _wanted_ to go, and the wall scrubs speed the same way. **Once per
contact, not per tick** — per tick was a death spiral that could not finish a
lap, which is the same lesson damage learned in S3.6.

**A latent bug the new geometry exposed.** On a bend, Carry and Lift never
accelerated: they only ever scrubbed speed _down_ toward the limit. It never
showed because every route began on a straight. The moment a split's fan-out
counted as a bend at distance 0, a ship sat at a standstill forever.

**What the splits are worth now**, best readable route against the golden path,
24 fresh seeds, tuned on 8 others:

|                          | Kestrel     | Meridian       | Cinder       |
| ------------------------ | ----------- | -------------- | ------------ |
| handling 0.7 — Nav 0 → 2 | 0 → **0**   | −10 → **−151** | 0 → **−132** |
| handling 1.0 — Nav 0 → 2 | 0 → **−25** | 0 → **−115**   | 0 → **−80**  |
| handling 1.4 — Nav 0 → 2 | 0 → **−25** | −2 → **−119**  | 0 → **−51**  |

Each track now has its own answer to what the route is for. **The Kestrel gates
on handling**: its splits are shorter, tighter lines that cost a weak ship a
second a lap and pay a strong one, so navigation buys nothing at handling 0.7
and 25 ticks above it. **The Meridian is the navigation track** — its bends
barely bind, so cutting inside one is nearly free and the good lines are simply
behind a system, worth 1 to 2.5 seconds a lap. **The Coil is hostile to
leaving the line at all**: its wide lines are an inversion, cheap to a slow ship
and dear to a quick one, and its one real prize needs the best system to see.

**Two findings worth keeping.**

- **A sector that is three-quarters straight has no fork worth taking.** Kestrel
  sector 2 was measured at five bulges and three handlings and not one was ever
  better than going straight. It has no split now, and that is the honest answer
  rather than a decoy.
- **An outside line only pays where the bend actually binds.** On the Meridian a
  stock ship takes its r85 sweepers at almost top speed, so opening them up buys
  nothing and costs 7–11% in length. Every wide line on that track is a safety
  option, and a one-lap clock cannot see safety.

## S5 — the season — **done**

**S5 was done when:** a run is several heats with a cut at the end of a phase,
and the standings are worth protecting.

- **S5.1 The purse and points.** Finish order, and the margin bonus. — done
- **S5.2 Credits, interest and the shop between heats.** — done
- **S5.3 Phases, groups and the cut.** — done
- **S5.4 The pacing lap**, paid against par rather than against anyone. — done

Nine racers, three phases of three heats, a group of three cut at the end of
each — so the last phase is one group racing each other for the season. Every
heat the field is drawn into groups and every group races; the player's is drawn
first and watched, the rest are the same simulation resolved with nobody
watching. What carries is the garage. `DESIGN.md` has the rules.

**A season is a value the seed decides.** `newSeason`, `nextUp`, `settleHeat`,
`applyCut` — nothing mutates, and `nextUp` says what is due rather than doing
it, so the caller either watches a heat or resolves it. That seam is what let
the difficulty be measured at all: the same functions run the season headless.

**How hard it is.** A player who shops exactly as well as a rival and paces 6%
over par, 24 seeds:

|                    |             |
| ------------------ | ----------- |
| survived both cuts | **13 / 24** |
| won the season     | **5 / 24**  |

Winning one season in five off bot-quality shopping is about right for a floor —
it leaves the player room to be better without needing to be good.

**But the two cuts are not the same cut.** Every elimination in those 24 seeds
happened at the _second_ phase; the player survived the first in **24 of 24**,
going into it ranked between 1st and 6th of 9 and never once in the bottom
three. So the first cut is theatre and the second is the whole filter. The
likely reason is the pacing lap: it pays the player credits no rival gets, one
heat before anyone has won anything, and the table breaks ties on credits. That
is a thing to measure against a real player before touching — a floor that never
eliminates on the opening phase may be the right feel for the opening phase —
but it should not be mistaken for a cut that bites.

**Two findings worth keeping.**

- **Slots stop being the constraint, and then stats do.** A slot per finish puts
  the player on 13 by the last heat where they started on the opening budget's
  worth, and in **24 of 24 seeds handling finished pinned at `STAT_MAX`**. Late
  in a season there is nothing left to decide with the credits: the shop is
  answering a question that has already been answered. Either the cap has to
  move, the slots have to stop coming, or — better — the late-season purse needs
  something to buy that is not a stat. S6's weapons and fixtures are the obvious
  candidate; it is worth re-measuring this after them rather than tuning now.
- **The margin bonus is doing its job and is cheap to overpay.** A third on the
  winner's tail scores about twice a beaten third. At `MARGIN_POINTS` 3 against a
  10/6/3 table that is worth roughly half a place, which is enough to keep a lost
  heat live without letting a good loss beat a bad win. Raising it past 4 would
  make third-and-close outscore second-and-distant, which is a different game.

**One rule the browser found.** Being cut ends the run. The season is still a
well-formed value afterwards and the rivals could go on racing each other, but
the player was being offered heats they were not in. `nextUp` answers `over` for
a cut player now, and `playerIsOut` is what the UI reads.

## S6 — interaction — **done**

**S6 was done when:** what another ship bought changes your race.

- **S6.1 Abilities**, firing automatically on proximity, track conditions or
  the moment. — done
- **S6.2 Weapons**: missiles, gravity mines, the tractor beam. Displacement,
  not contact. — done
- **S6.3 Fixtures**: placed before a heat and shown to the heat, and the
  ability-made kind that appears mid-race. — done
- **S6.4 Collection**: dark matter as inventory, salvage from a shield that
  keeps what hits it. — done

`DESIGN.md` has the rules. The seam is `src/sim/world.ts`, and the one rule that
makes interaction safe to have is that **nothing lands on the tick it was
fired**: every ship reads a world built from the state before the tick, and what
it sends out arrives on the tick after. So no ship's move can depend on where
another got to this tick, and the order the ships sit in the array cannot change
the race. It is the rule the sim already ran on — a decision is an input, fixed
before the tick that consumes it — applied to ships instead of players.

**Two bugs the probes found and the reading did not.**

- **A thing on the road bit every tick a ship was near it**, which nearly doubled
  a lap time. This is the third time: damage learned it in S3.6, the corridor
  wall learned it in V1.2, and this layer made it again. A fixture bites once per
  ship per lap now. If a fourth thing ever lands on a ship over several ticks,
  assume it has this bug until a test says otherwise.
- **Three abilities never fired at all.** The mine reused the missile's range,
  which is zero without a rack; and the three-bend chain counted bends only on
  the current route, so on a track of short sectors the ability a whole engine is
  built around never fired once. Both were invisible until a probe counted
  firings — nothing crashed, nothing looked wrong, the parts simply did nothing.

**Two more the measurement found**, which is why the measurement is worth the
time it costs:

- **`clearAhead` read a hairpin as clear road.** The samples are 3 units apart,
  so a ship one sample into a bend still reads `radius 0`; and `nextBendOn` only
  returns bends that _start_ at or after the ship, so the bend it is standing in
  was skipped. A ship 20 units into a 94-unit hairpin was told it had 174 units
  of straight and boosted into the corner. On the Cinder Coil — longest straight
  80 units, against a `BOOST_WANTS_CLEAR` of 150 — that was **every boost it ever
  fired**. `nextBendOn` itself was left alone on purpose: `lookAhead` uses it for
  braking, and changing it would move lap times that are pinned for other
  reasons.
- **A full collector shield never depleted.** A capture cost no shielding, so a
  shield that started full stayed full and captured every weapon for the rest of
  the race — free immunity, and 127–189 credits a heat against a 70-credit first
  place and a 100-credit starting ship. Collecting was quietly a better living
  than racing. A capture now loads the shield, so the next one has to wait for
  the recharge.

**Six constants moved on the numbers**, all with the measurement in the comment:
`SALVAGE_PER_POWER` 0.9 → 0.2, `CHARGE_PER_TICK` 0.0042 → 0.0018,
`PERFECT_BENDS` 3 → 2, `PUSH_PER_POWER` 0.55 → 0.3, `TRACTOR_SCRUB` roughly
doubled, `BOOST_TICKS` 70 → 180. A new `CHARGE_FROM_REGEN` halves how much a
crew's shield-regeneration rating also speeds up abilities: the catalogue does
say Engineers do both, but at the full multiplier they silently doubled or
tripled every ability in the game.

**What the tuning fixed, measured after the fact.**

- **The chain's variance is back.** On the Cinder Coil the chain-on build ran a
  standard deviation of 0.0 over 72 races — one distinct finishing time in
  seventy-two. It now runs sd 122 against a chain-off control of sd 144, fires
  1.28 times a lap rather than 3.00, and is worth 197 ticks rather than 520. The
  loop that does it is the right one: being thrown wide costs charge, so a ship
  that needs the chain most can least afford it.
- **Boost fires honestly.** Zero firings into a bend on all three tracks, against
  63% / 32% / 100% before, and none at all on the Cinder Coil, whose longest
  straight is 80 units against a requirement of 150. Worth +18 ticks a heat on
  the Kestrel and +124 on the Meridian, against +7 and +77.
- **Charge is a resource.** A build with no ability to spend it on idles at full
  charge 81% of its ticks on the Kestrel and 9% on the Cinder Coil, against 94%
  and 92% before. On the Coil, where a ship is off the path three-quarters of the
  lap, it now barely fills at all.
- **The collector is a bonus, not an immunity.** 33 credits a heat on the Kestrel
  and the Meridian and 7 on the Coil, against a 26-credit third place and a
  70-credit win — and it is no longer faster, no longer wins more, and no longer
  takes less damage than plain shields of the same level.

**One regression the re-measurement caught in the tuning itself.** Cutting the
charge rate and the push at once multiplied: weapons fired a third as often and
each landing hit moved a ship half as far, so output fell about sixfold and every
weapon became worse than leaving the slot empty. `MISSILE_POWER` and `MINE_POWER`
were raised to pay it back on the axis that does not bring back the
one-hit-to-the-wall problem — a bigger power beats the shields that were eating
them whole, where a bigger push per point would not. Two cuts to one output is
the mistake to remember; neither looked like much on its own.

**The finding that S6 does not fix, and the next milestone has to.**

**A second engine beats every weapon, in every slot, on every track.** After the
power raise a weapon is roughly a wash against an empty slot — within 20 to 60
ticks either way over a two-lap heat — and a balanced engine in the same slot is
worth 435 to 1675 ticks of margin. The best a weapon was ever measured doing to
the rest of the field is about 20 ticks.

**Raising the numbers further will not fix it, and that is the point.** A push
big enough to compete with a permanent stat is a push that takes an unshielded
ship from the centreline to the wall in one hit — which is the thing the corridor
work in V1.2 existed to stop. A displacement weapon costs its target a line and a
few dozen ticks of recovery; an engine gives its owner eighteen per cent more top
speed for the whole race. Those are not the same size of thing and no constant in
`tuning.ts` makes them one.

So this is not really an S6 number. **Thrust has dominated since S3**, and
interaction is the first system measured against it and so the first to show it.
One thing to check before anything is repriced: weapons only ever target the ship
_ahead_, so they are a rubber band, and an earlier round of this measurement had
them raising win rate while costing clock. That did not survive the retune — they
now cost both — but the season pays by place and the cut is on points, so the
measurement that decides this is seasons won, not ticks gained, and it has still
never been run. That is S7.1, and it comes first for a reason.

**The first build was correct and invisible.** Played rather than measured, the
whole layer read as nothing: ships were bounced by nobody in particular, and
there was no sign a charge existed, let alone that it was being spent. The sim
was right and the screen said none of it. What fixed it was naming the cause — a
charge meter, a shot drawn going somewhere, a flash where it lands, and a state
line that says _whose_ mine that was. Worth remembering before the next system
lands: a mechanic the player cannot attribute to a decision they made is a
mechanic they do not have.

**Smaller things left standing**, recorded rather than fixed:

- **The tractor beam may want rewriting rather than retuning.** Doubling its
  scrub makes it roughly break even; it still has no job that the missile and the
  mine do not do better.
- **Collector shields are useless at L1–L2 and the whole part at L3.** Capture is
  the only reason to own one. A part with nothing at its first two levels is a
  shape worth avoiding next time something is added to the shop.
- **The longest pin in the game is now made by a boost, not by a weapon.** A
  180-tick boost holds a ship above its own top speed into bends, so it swings
  wider: the dark-boost field's worst spell on the corridor wall went from 97 to
  127 ticks on average and 555 at its worst, the longest anywhere in a
  3,888-race sweep. Its laps got faster too, so it is the trade the game is
  built on — but the pin problem is not closed just because the missiles were
  cut.
- **Damage is a non-event in a two-lap heat**: mean integrity loss 0.000–0.034.
  Shields' real job in S6 is stopping pushes, not soaking damage. Either heats
  get longer or `HAZARD_DAMAGE` matters more than it does.
- **Augments** — a player adding a split or a whole sector — are not in S6 and
  are still blocked on the same thing as the track tool, under "Not scheduled".

## S7 — the shop is a real choice

**S7 is done when:** two builds that spend the same credits differently both win
seasons, and neither is "buy engines".

- **S7.1 Measure in seasons, not ticks.** — **done**. `npm run balance`. Re-run
  after the flight model, 2026-09-22: `nav` wins 69 seasons in 72. See the
  bottom of this file.
- **S7.2 The engine ladder.** — **half done**: the level curve and stacking are
  fixed, the cap is not. See below.
- **S7.3 Give the tractor beam a job.** — **done, and it did not help much**.
- **S7.4 Levels 1 and 2 of the collector shield.** — **done, and it did not help
  at all**. Both below.

### S7.1 — the harness

`scripts/balance.ts` runs whole seasons where every racer follows a **policy** —
a build they are shopping toward — and reports how often each survives the cuts
and wins. `settleHeat` takes a `Shopper` so rivals are not hardcoded bots, which
is what lets policies race each other rather than race bots. A heat-clock
measurement cannot answer what the shop asks, because the season pays by place
and the cut is on points.

**It told two lies before it told the truth, and both looked like tables.**
Buying the first affordable thing each heat ended every policy with eleven
engines bolted on and washed out the differences it existed to measure. Giving
each policy three parts had them finish shopping by heat three and bank three
hundred credits while the degenerate build kept buying — it was reading "stopped
shopping" and reporting "spent differently". Both are recorded in the script's
header. A harness is a thing to be suspicious of in exactly the way a result is.

**It is slow**: a 72-season, 12-policy run is about fifteen minutes. 24 seasons
is a couple of minutes and is enough for a direction, not for a ranking — the
standard error on a win count at 24 is about 2.3, so the 9/8/7 top three in the
first run were one number.

### S7.2 — what was wrong, and what is still wrong

**Fixed: a level is now worth more than a copy.** Only engines and shields add up
at all, and in those two the arithmetic said buy another — 106 credits bought a
level 3 balanced engine for +0.30, or three level 1s for +0.45. Every level now
adds at least what its own first level did, and each further copy of the same
component is worth 60% of the last. `DESIGN.md` has the rule.

**Not fixed: bolting on cheap engines is still the best build in the game.**
Over 72 seasons with every policy racing the others:

| policy          | seasons won |     | policy          | seasons won |
| --------------- | ----------- | --- | --------------- | ----------- |
| **engine-spam** | **25 / 72** |     | speed           | 6           |
| handling        | 17          |     | collector       | 6           |
| nav             | 15          |     | shields         | 6           |
| engines         | 8           |     | dark            | 3           |
| bot             | 7           |     | mines           | 1           |
|                 |             |     | armed · tractor | 0           |

An even share of twelve policies is 6. So spam is four times its share, and two
of the top three are engine builds — the bar S7 set is not met.

**Why the falloff did not finish the job.** Two numbers explain it.

- **The headroom is tiny.** `STAT_MAX` is 1.6 against a base thrust of 0.78 and
  a base handling of 0.7, so there is 0.82 and 0.90 of room. Eleven cheap engines
  plus a maxed one clear it even at a 60% falloff: handling lands on 1.59 against
  a cap of 1.60. Steepening the falloff barely moves that — 0.40 gives 1.47, and
  0.25 gives 1.42 — because a geometric series converges and the cap is close.
- **The balanced engine has no downside.** Every other part in the shop trades
  something: the speed engine gives up grip, the handling engine gives up thrust,
  a weapon gives up thrust, a deep part gives up a slot. A balanced engine at
  +0.15/+0.15 costs only credits, and slots arrive free at one a race. So
  stacking generalists is never a trade, and a ship of twelve reaches **both**
  caps where a two-part specialist build reaches one: spam finishes on thrust
  1.60 / handling 1.59, against 1.28 / 1.60 for a maxed handling engine beside a
  maxed balanced one.

**The remaining choice is the owner's**, because every version of it changes how
the game feels rather than what a part costs:

1. **Raise `STAT_MAX`.** S5 already found handling pinned at the cap in 24 of 24
   seasons, so the top of the ladder is flat and the ships that reach it stop
   differing. Room above it is what lets a deep specialist beat a wide generalist
   at its own stat. It also makes every ship faster and every bend quicker, and
   the tracks were authored against the current range.
2. **Make fitting a part cost something.** Mass is the obvious candidate and the
   framework gestures at it — gravity "acts on the crew _and_ on the ship" — but
   it is a new rule, not a number, and it is not in `DESIGN.md`.
3. **Fall off per category rather than per component**, for engines only. Cheap
   to try and it needs no new rule, but it contradicts "a category may be fitted
   more than once" and it would also weaken the honest two-engine builds.

None of the three is a tuning pass, which is why none of them is in this one.
The owner chose to leave it and take S7.3 and S7.4 instead.

### S7.3 and S7.4 — two parts that now have a reason to exist, and still lose

Both had the same thing wrong: nothing to do. A tractor beam took speed off the
ship ahead, which is not a reason to fit one over a missile. A collector shield
needed level 3 _and_ full shields to keep anything, so its first two levels
collected nothing and were strictly worse than plain shielding.

Both are fixed as designs. **A tether pulls both ways**, so holding the ship
ahead back now tows the ship holding it — the only weapon that helps its owner
rather than only hurting somebody. **A collector keeps a piece of every weapon
that lands**, more of it the deeper the part, with the whole-weapon capture still
reserved for level 3 at full shields.

Neither made its build competitive, and the numbers say so plainly. Seventy-two
seasons, every policy racing the others, before and after:

| policy      | before | after  |     | policy        | before | after     |
| ----------- | ------ | ------ | --- | ------------- | ------ | --------- |
| engine-spam | 25     | **21** |     | shields       | 6      | 8         |
| handling    | 17     | **21** |     | speed         | 6      | 7         |
| **dark**    | 3      | **16** |     | collector     | 6      | **7**     |
| nav         | 15     | 12     |     | bot           | 7      | 7         |
| engines     | 8      | 9      |     | **tractor**   | 0      | **2**     |
|             |        |        |     | armed · mines | 0 · 1  | **0 · 0** |

- **The tether moved the tractor beam from 0 to 2 of 72.** That is about one
  standard error. It is a better part and it is still near the bottom.
- **Collecting at every level moved the collector from 6 to 7.** That is nothing.
  The income is real and it does not buy enough to change a season.
- **The thing that actually moved was neither.** `dark` went from 3 to 16, and
  that was the _level curve_ — the dark matter engine was added in S6 and never
  repriced, so it still had the old diminishing ladder. The shop test caught it;
  no one would have found it by playing. Repricing one mediocre part was worth
  five times what redesigning two parts was.

**The lesson worth keeping: "has a reason to exist" is not "is worth buying".**
Both parts are better designed than they were and neither is competitive, because
the problem was never that they had no job — it was that a slot spent on a stat
pays every tick of every lap and a slot spent on a weapon pays a few dozen ticks
a heat. That gap is the same one S6 measured on the clock, and it is untouched.

**Weapons win nothing, now measured three ways**: on the heat clock in S6, over
seasons against bots, and over seasons against other policies. `armed` and
`mines` won 0 of 72 each. Nothing in `tuning.ts` fixes this — a push big enough
to compete with a permanent stat is the one-hit-to-the-wall problem the corridor
work exists to stop — so it belongs with the three rule changes above rather than
with another tuning pass.

### The opening track moved the table, and it was the shape that did it

Measured after pinning every season's first heat to the Proving Ground and
reshaping that track so its golden path crosses itself (PR #72). Seventy-two
seasons a policy, **same seeds on both sides** — `scripts/balance.ts` seeds
seasons 0..n, so `main` and the branch raced identical seasons and the only
variable was the change. Standard error on a win count at 72 is about 2.3.

| policy       | before | after  |     | policy    | before | after |
| ------------ | ------ | ------ | --- | --------- | ------ | ----- |
| **handling** | 21     | **31** |     | collector | 12     | 10    |
| **dark**     | 23     | **14** |     | speed     | 5      | 6     |
| engine-spam  | 23     | 23     |     | tractor   | 5      | 5     |
| engines      | 14     | 18     |     | armed     | 3      | 4     |
| shields      | 9      | 12     |     | mines     | 2      | 2     |
| nav          | 11     | 8      |     | bot       | 5      | 10    |

Handling +10 and dark −9 are both about four standard errors. They are real, and
they survived being found at 24 seasons first — where BACKLOG's own note says a
24-season run is good for a direction and not a ranking, which was exactly right.

**It is the shape, not the pinning.** The obvious reading is that dark lost
because it sees fewer black holes, and that reading is backwards: the Proving
Ground carries the game's only black-hole fixture and a pinned opener means the
field races it **more**, not less. Nine heats drawn from four tracks is 2.25
Proving Ground heats a season; one pinned plus eight drawn is 3.

What moved is how much of that track is bend:

|                                                   | old   | new       |
| ------------------------------------------------- | ----- | --------- |
| lap                                               | 1081  | 1252      |
| of it bend                                        | 33%   | **43%**   |
| a thrust build's pace advantage over a grip build | 22.0% | **17.7%** |

So the one track every season is guaranteed to race got substantially kinder to
grip. `handling` is the policy that buys grip and it gained; `dark` spends two of
its four slots on dark-matter gear and buys no handling part at all, so it is on
the wrong side of the same change — and the extra dark matter it harvests does
not pay for the extra bend it is now slow through.

**What this is worth knowing for.** A track is content, and this is a measurement
of how much content moves balance: one heat in nine, reshaped, moved two policies
by 4σ while leaving `engine-spam` on exactly 23. The standing problem is immune
to level data, which is another way of saying the three rule changes above are
still the only things that touch it. It also means **the next tuning pass has to
state which tracks it was measured on**, because the answer now depends on that
more than it did.

### The engine cap beat engine-spam, and replaced it with a monoculture

One engine per ship, levels bought in copies, slots bought in progress.
Seventy-two seasons a policy, harness fixed twice along the way (see below).

| policy          | before | after  |     | policy       | before | after |
| --------------- | ------ | ------ | --- | ------------ | ------ | ----- |
| engines         | 18     | **37** |     | mines        | 7      | 5     |
| collector       | 16     | **37** |     | dark         | 24     | **2** |
| shields         | 18     | 33     |     | armed        | 2      | 1     |
| nav             | 9      | 18     |     | **speed**    | 6      | **0** |
| tractor         | 5      | 9      |     | **handling** | 37     | **0** |
| **engine-spam** | 22     | **7**  |     | bot          | 7      | 0     |

**The degenerate build is finished.** Engine-spam fell from 22 to 7 of 72,
survives 18 seasons in 72 against 63 for the leaders, and ends a season as a
bare `balanced3` holding 281 credits it cannot spend. Four tuning passes failed
at this and one rule did it, because the problem was never the price: a balanced
engine trades nothing, and no price bites on a part whose only cost is credits.
A limit is not a price.

_Superseded on 2026-09-22 — see "Navigation is the new engine-spam" below.
Re-measured after the flight model, `nav` wins 69 of 72 and the spread in this
table is gone. What survives it: `speed` and `handling` still win nothing._

**And it created a new one.** `balanced3` now leads nine of the twelve builds,
and every policy built on a specialist engine is at the bottom — `handling` and
`speed` won 0 of 72 each. Measured directly, one maxed engine plus a maxed crew
and shield, mean lap over four tracks and three corner plans:

| the one engine | thrust | handling | mean lap    |
| -------------- | ------ | -------- | ----------- |
| **balanced**   | 1.30   | 1.22     | **1624**    |
| dark matter    | 1.48   | 0.78     | 1803 (+11%) |
| speed          | 1.58   | 0.58     | 1967 (+21%) |
| handling       | 0.76   | 1.52     | 2343 (+44%) |

The specialists were never balanced to be flown alone. They were balanced as
_one half of a pair_: `handling3 + balanced3` reached thrust 1.28 and handling
1.60, which is what made a grip build viable, and that ship is illegal now. A
handling engine on its own leaves a ship at thrust 0.76 — **below the 0.78 it
would have with no engine at all**.

So this is the same root cause BACKLOG already named, wearing a new symptom. "A
balanced engine costs only credits" used to mean _stack them_; now it means
_fit the only one that does not cost you something_.

**What would fix it is a tuning pass, not another rule**, and it is the owner's
call because it changes what a specialist is for:

- A specialist should not push the other stat **below base**. Trading less
  growth is a trade; trading away the floor is a trap.
- A specialist should **beat the balanced engine on its own stat by more than it
  does**, so that a track whose demands are lopsided has an answer that a
  generalist cannot match. Today balanced is within 0.10 of handling's own stat
  while being 0.54 better on the other.

**The harness lied twice more before this table was trustworthy**, which makes
four times in total and is worth the space:

- No policy called `buyProgress`, so when slots stopped arriving free, every
  policy simply hoarded. Engine-spam ended a season on 473 credits.
- Four policies name two engines in their want list. The buy succeeded, the fit
  silently failed, the part sat on the shelf and the credits were gone — every
  heat, forever, because the want was never met. `handling` finished on two
  parts and 0 of 72, which looked exactly like a policy that had been beaten.

Both are fixed. The pattern never varies: **a policy that has stopped spending,
or is spending on nothing, reads exactly like a policy that is simply worse.**
Any rule change that touches what a garage can do needs the harness read
alongside it, not after it.

### The racing line is a constant, and that is why navigation is not a stat

The owner fitted a speed build with no navigation system, rarely left the path,
and said it felt wrong. It is, and the cause is deeper than the tuning.

**Measured: the optimum does not move.** Lap-time optimal entry speed, as a
multiple of the bend's holding speed, over 18 shapes crossed with three ships —
`npm run optimal` and the sweep behind it:

|                              | grippy 1.0/1.5 | balanced 1.3/1.2 | fast 1.6/0.9  |
| ---------------------------- | -------------- | ---------------- | ------------- |
| r30, any sweep, any straight | 1.45 (+0%)     | 1.45–1.55        | **1.45–1.50** |
| r55, any sweep, any straight | 1.10 (+0%)     | 1.45–1.50        | **1.45–1.50** |
| r90, any sweep, any straight | 0.90 (+0%)     | 1.25 (+0%)       | **1.45–1.50** |

The fast ship wants 1.45 to 1.50 in **all eighteen** cases. Radius does not move
it, sweep does not move it, and the straight in front of the bend does not move
it. The grippy and balanced rows that read lower are ties — `+0%` is the cost of
being 0.3 off, and where it is zero the aim does not matter at all, because the
ship cannot reach the bend's limit in the first place.

So the closed form was not a simplification that lost the variation. **There is
no variation.** The game has one right answer everywhere.

**Why, structurally.** Three things, and none of them is a tuning number:

- **Aim is a multiple of the holding speed**, and holding speed already contains
  the radius and the handling. Expressing the target that way normalises away
  exactly the two variables that should have moved it.
- **The straight has no path into the swing at all.** Nothing in the swing
  formula knows how far it is to the next bend, or how far it has been since the
  last one.
- **A bend forgives whatever came before it.** `swingTarget = -bend.turn * swing`
  is an _absolute_ target: a ship arriving twenty units wide has its offset
  discarded and the bend starts it fresh from the centre. Arriving badly costs
  nothing at the next bend.

That third one is the load-bearing one. It is why a sequence of bends is not
harder than one bend, and why a short straight is not harder than a long one.

**What a navigation system is worth today**: 0% where the ship cannot reach the
limit, up to 19% for a fast ship on a tight short shape. Real, but it is
precision against a fixed number rather than judgement about a situation — and a
fixed number is nothing to be good at.

**Candidate fixes, in the order I would try them.** Each is a rule change:

1. **Make the swing compound.** `swingTarget = offset - bend.turn * swing`,
   clamped to the corridor. Arriving wide then makes the next bend worse, so a
   short straight punishes over-driving and handling matters for the _optimum_
   rather than only for the recovery. A run of bends becomes a compounding risk,
   which is also the most watchable thing on this list.
2. **Reward the exit.** Speed out of a bend scales with how near the path the
   ship was through it, so carrying too much in costs the straight that follows.
   This is the tradeoff real racing is built on and the sim has no version of it.
3. **Let the approach matter.** Braking distance is already computed; a longer
   straight could allow a later, harder brake and so a higher entry. Today the
   ship simply hits its target whenever there is room.

Until one of these lands, a computed plan is a computed constant, and a
navigation system can only add noise around it.

**And the S7 bar is not met.** "Two builds that spend the same credits
differently both win seasons, and neither is buy engines": the top five are
engine-spam, handling, dark, nav and engines. Every one of them is led by an
engine. The non-engine ideas — weapons, collection, shields — are the whole
bottom half.

### The racing line is a shape now — four mechanisms, and a table

_Resolved, 2026-09-21._ All three candidate fixes above landed, plus a fourth
that turned out to be the load-bearing one. `npm run table` prints the result.

**What shipped:**

1. **The swing compounds.** `swingTarget = offset * SWING_COMPOUND - turn * swing`.
   Arriving wide makes the next bend worse. Deliberately _not_ clamped to the
   corridor: clamping caps `exposure`, which reads `swingTarget`, and would make
   a huge swing exactly as cheap as one that merely reaches the wall. The
   per-tick offset clamp already stops it running away.
2. **The exit is rewarded.** `EXIT_BONUS` — on leaving a bend, speed gains
   `(1 - worst/PATH_HALF_WIDTH) * EXIT_BONUS` of itself. Carrying too much in
   costs the straight that follows. Needs `bendWorst` on `RaceState`.
3. **The approach matters.** `BRAKE_PER_HANDLING` — braking force scales with
   handling, so a grippy ship brakes later and a long straight is worth more to
   it than to a loose one.
4. **The swing knows the geometry** (this one is beyond the three that were
   asked for). `spread` was `SWING_SPREAD * excess^EXP` with _no radius in it_ —
   a hairpin and a sweeper threw a ship the same distance for the same relative
   excess. Now `* (SWING_REFERENCE_RADIUS / radius)^SWING_TIGHTNESS`, and
   `safeAim` inverts the same formula so the closed form still means what it says.

**Measured: mechanisms 1–3 alone barely moved anything.** The optimum stayed in
1.40–1.55, which is where it already was. Putting radius into the swing is what
unlocked the variation — the table below is with all four.

**The table** (`npm run table`, 5 seeds a point, 4 radii × 3 straights ×
3 sweeps × 4 ships). Entry speed as a multiple of holding speed; `(+N%)` is the
cost of being 0.3 out on the cheaper side; `+0%` means the ship cannot reach the
bend's limit so the aim is moot.

- **Radius is the dominant axis:** 1.30–1.35 at r26 rising to 1.50–1.65 at r110.
- **The approach moves it:** r70/60°/fast reads 1.45 / 1.50 / 1.55 as the
  straight in front goes 60 / 200 / 400.
- **`safeAim` tracks it closely** — 1.33 / 1.40 / 1.48 / 1.57 against radius —
  and sits a little under, on purpose: the table is the _fastest_ line and the
  fastest line accepts leaving the path sometimes.
- **Where the aim matters at all, the optimum spans 1.25 to 1.65**, and being
  0.3 out costs 6–19%.

**Two consequences, both for the next session:**

- **The Kestrel's three splits are now strictly worse than the golden path at
  every handling.** They were tuned against a swing with no radius term and the
  term made every one of them a losing line. Re-tune them against the new
  geometry, or replace them.
- **Only Meridian sector 2 still discriminates — and it discriminates harder
  than anything before**: `[0,0,1,0]` is **+221 ticks for a low-handling ship
  and −52 for a grippy one**, a 273-tick swing. `tests/sim/route.test.ts` moved
  its split test here from the Kestrel needle for that reason.
- **Every balance number in this file is stale.** The 72-season harness has not
  run since the swing changed shape, and nav may now be over- or under-powered
  in the shop. Re-run `npm run balance` before trusting any S7 conclusion above.

## The feel lab — driving as physics instead of a dice roll

_Opened 2026-09-21, and this is where the next session should start._

The owner's verdict on the four-mechanism swing: **"the feel is off"**. In
particular: the penalty for going wide is too strong, navigation is invisible,
a high-level balanced engine looks like it would not want navigation at all,
and — the one that matters most —

> the visual of racing. It seems like we're either going max speed or way slow.
> No in between. We want a sense of acceleration, braking, etc. The same ship,
> going the same speed into a curve, but with better handling should deviate
> less.

That last sentence is a specification, and the swing model cannot meet it. A
swing is drawn once at the bend's entry from `SWING_SPREAD · excess^EXP ·
tightness`; handling reaches it only through `holdingSpeed`, which the aim is
quoted as a multiple of, so it cancels. **Nothing a ship does between turn-in
and the exit changes where it ends up.** No amount of tuning fixes that.

`lab.html` (`npm run dev`, or `/star-race/preview/<pr>/lab.html`) is the other
route: one straight, one bend, one straight, and a ship you drive yourself with
thrust, brake and steering. Nothing scores. **Going wide costs nothing at all**,
on purpose — the lab is about what the ship does, not what it costs.

### The model

`src/lab/flight.ts`, pure and with no randomness at all, not even seeded. One
relation carries it:

```
a bend of radius r throws a ship outward at  v² / r
a ship answers with at most                  grip
so flat out through the bend is              v = sqrt(grip · r)
```

which is the game's `holdingSpeed` exactly — the lab runs at the game's scale,
so what is learned here transfers. What is new is `yaw`: how far the ship points
away from where the road goes. The ship's nose turns at `lateral acceleration /
speed`, the road's heading turns at `curvature × speed`, and yaw is the
difference. A ship with yaw is going sideways and **keeps going sideways until
something turns it back**, so correcting a line costs room and time.

### What it already shows

**1. Handling now does what the owner said it should.** Held at one speed
through one bend (r55, 90°), driver steering exactly what the bend asks:

| handling | holds at | 42/s  | 48/s | 54/s | 60/s   |
| -------- | -------- | ----- | ---- | ---- | ------ |
| 0.7      | 33/s     | 97    | 264  | 278  | 285    |
| 1.0      | 39/s     | **8** | 75   | 225  | 267    |
| 1.3      | 45/s     | **8** | 10   | 79   | 209    |
| 1.6      | 50/s     | **8** | 10   | 12   | 95     |
| 2.0      | 56/s     | **8** | 10   | 11   | **14** |

Units off the line; the path is 9 either side. Read a column: same bend, same
speed, only handling changes, and it is the difference between on the road and
twenty path-widths off it. `npm run feel` prints this.

**2. Anticipation is what a navigation system buys.** The clearest finding in
the lab. Two drivers, same ship, same speed, same target line — one reads the
road one steering-lag ahead, the other reads it underfoot:

| bend | anticipating | reacting    |
| ---- | ------------ | ----------- |
| r26  | 0.4 – 1.0    | 17.4 – 22.8 |
| r45  | 0.5 – 0.8    | 14.5 – 16.9 |
| r70  | 0.6 – 0.8    | 13.7 – 18.0 |
| r110 | 0.5 – 0.7    | 14.3 – 22.0 |

The anticipating one holds the line on every ship and every bend; the reacting
one is off it on all sixteen. And the lead that does it is not fitted — it is
`1 / STEER_RATE`, the steering's own time constant, and the measurement finds
that value at every rate tried (11 ticks at rate 0.09, ~20 at 0.05, ~29 at
0.035). **At the limit there is no lock left over to correct with**, so the
moment is not recoverable afterwards. That is a reason for a component to exist
that "precision against a fixed number" never was.

**3. The bang-bang was two bugs, not one.** Speed was only ever flat out or
crawling because acceleration was a flat rate; a taper (`accel · (1 - v/top)`)
plus a throttle that eases rather than switches gives a real profile. Then the
same fault turned up in the _steering_: a key is on or off, and a ship that
goes from straight to full lock in half a second cannot be placed on a line
either. The fix is to keep the two apart — `STEER_RATE` is the ship's lag and
`KEY_STEER_ON` is the pilot's. Slowing the ship's own steering to make the
keyboard feel better costs a perfect driver the line: best achievable goes from
1.4 units off at 0.09 to 7.5 at 0.05 to 14.6 at 0.035, whatever it anticipates.

### Navigation is a rating from 0 to 100, and it is a lever in the lab

_Added 2026-09-21._ The ghost now has a **Navigation** slider. At 100 it is the
reference line exactly, with no randomness in it at all; below that the _same
driver_ is worse informed in three ways, each something a pilot would plausibly
be bad at rather than a number bolted onto the outcome:

- **how far ahead it reads the road** — `GHOST_LEAD × skill`, deterministic,
  and the measured big lever;
- **where it thinks the line is** — a slow wander, `NAV_WANDER_LINE` half-widths;
- **how fast it thinks it can go** — a slow wander, `NAV_WANDER_PACE` of its ceiling.

Both wanders are slow on purpose (`WANDER_SETTLE` = 0.02, a time constant of
fifty ticks). Fast jitter is filtered out by the ship's own steering lag and
changes almost nothing, and it reads as a twitch rather than as misjudgement.
Bad driving is being in the wrong place and late to notice.

The filter is normalised to unit variance. Without that it shrinks its own input
by about seventeen times at this settle rate, and every amplitude constant means
something other than what it says.

**Measured** (`npm run feel`, r55/90°, handling 1.2, 60 runs a row):

| nav | worst off: median | 90th | ticks | left the path |
| --- | ----------------- | ---- | ----- | ------------- |
| 0   | 13.1              | 30.5 | 896   | 87%           |
| 25  | 9.6               | 26.7 | 866   | 57%           |
| 55  | 5.5               | 17.3 | 835   | 15%           |
| 85  | 1.8               | 3.7  | 820   | 0%            |
| 100 | 0.6               | 0.6  | 817   | 0%            |

Smooth and monotone on both measures, and about 10% on the clock end to end.
**The 90th column is the interesting one**: a low rating is not reliably
mediocre, it is a _range_. Being badly navigated is mostly about the bad days,
which is a much better thing to sell a component against than an average.

Each run draws a fresh seed, so pressing `R` a few times shows the spread rather
than one lucky attempt.

### A shove you place, and a recovery worth the name

_Added 2026-09-21, after playtesting the rating._ Four things, all from the
same session's feedback: 0 and 50 felt alike, correcting back to the line was
too lazy, it was unclear whether perfect navigation could recover at all, and
there was no way to make it try.

**The shove.** `Shape.bump` is a sideways velocity applied at a point on the
course — tap the road in the lab to place it, or use the sliders. It is a
_crossing_, not a proximity, so a fast ship cannot step over it and a stopped
one cannot sit in it. Both the player and the ghost hit it. It is what turned
"can it recover?" from a guess into a measurement.

**Recovery, rebuilt around two rules.** The gains are about ten times what they
were, which is only safe because of these:

1. **The bend is served first.** The correction may only have the lock the
   feed-forward is not using, plus `RECOVER_OVERDRAW`. Without this rule a
   stiff correction fights the feed-forward and the ship simply leaves the
   corner: shoved before turn-in, the same gains give 6.8 units off with the
   rule and **60.7 without it**.
2. **When there is no lock spare, slow down.** If getting back needs `fix` of
   the lock, the bend may only have `1 - fix`, so the ship must be down to
   `sqrt(grip · (1 - fix) / curvature)`. This was the missing piece: with rule 1
   alone, a shove mid-bend went from 5.6 units off to 19.9, because at the limit
   there is nothing to allocate. Lifting fixes it (19.9 → 8.0).

Net against the old controller: **back on the line in 142 ticks instead of
245**, a tighter clean lap (0.63 units off instead of 0.90), the same width
after a shove, for 1.5% on the clock.

**And this is where the cost of an excursion comes from.** Nothing in the lab
punishes going wide. It is slow anyway, because getting back spends the grip
the corner was using. A penalty that falls out of the physics beats one that is
invented, and it means the game may not need `WIDE_SPEED_FLOOR` and its
friends at all.

**The rating, reshaped.** A straight line through all three failings made 0 and
50 feel alike; simply making the bottom worse made 0 and 25 feel alike instead.
What separates them is failing **differently**:

- anticipation comes back fast (`skill ^ 0.6`), so 50 already looks broadly
  competent;
- the wobble in where it thinks the line is fades about evenly (`^1.3`), and its
  amplitude is now _smaller_ than before;
- misjudging its own pace is concentrated at the very bottom (`^3.0`), so a ship
  with no navigation does not wobble more, it arrives at corners hopelessly
  wrong and blows them.

| nav | median off | 90th | ticks | left the path |
| --- | ---------- | ---- | ----- | ------------- |
| 0   | 22.4       | 33.5 | 1226  | 100%          |
| 25  | 16.1       | 28.2 | 1073  | 100%          |
| 55  | 8.7        | 10.6 | 1038  | 40%           |
| 85  | 1.6        | 2.1  | 861   | 0%            |
| 100 | 0.4        | 0.4  | 831   | 0%            |

0 against 50 is now 22.4 units against ~10, and 48% longer against 25%.

### Bumpers, and the overshoot that was making recovery look violent

_Added 2026-09-21._ The owner, on the recovery rebuilt an hour earlier: _"it
seems pretty aggressive when we get off course. I'm envisioning something like
invisible bumpers that kinda push us back toward the track."_

**The diagnosis was not what the word suggested.** Tracing the offset through a
recovery showed the ship was not being _forceful_, it was **oscillating**:

```
0 → 8 → 14 → 16 → 14 → 9 → 1 → -4 → -6 → -7   (and back again)
```

It swung clean past the centre and out the other side. The tuning pass that
caused it scored _"ticks until back within one unit of the line"_ — a metric
that rewards a fast first crossing and says **nothing at all** about what
happens after it. A controller can score perfectly on it while ringing like a
bell. Scored on overshoot instead, the answer is the opposite of what the
earlier pass concluded: **halve the pull and raise the damping**. The same
shove now reads

```
0 → 8 → 13 → 9 → 6 → 5 → 4 → 3 → 2
```

|                                | before    | after         |
| ------------------------------ | --------- | ------------- |
| past the centre, the other way | 9.7 units | **0.1**       |
| mean yaw through the recovery  | 0.29      | **0.13**      |
| ticks pinned at the yaw clamp  | 95        | **9**         |
| worst offset after a shove     | 22.6      | **14.0**      |
| clean lap                      | 2453t     | 2506t (+0.6%) |

**And the bumpers, which are what made the gentler gains affordable.**
`Shape.bumpers` is a soft lateral push back toward the road once a ship is
`from` units off centre, easing in over `ramp` and saturating after. It is not a
wall, not a penalty, and not the pilot's doing — the road leans on the ship. The
force is absolute rather than scaled by grip, because it belongs to the road: a
grippy ship should not be shoved back harder than a loose one. With them on, the
worst a shove does falls from 22.6 to 14.0 _despite_ the halved correction.

**They change what the navigation dial can mean, and that is worth knowing.** A
bumper bounds how far _anybody_ gets, so the separation between ratings moves
off the ruler and onto the clock. Re-fitted (`NAV_WANDER_LINE` 0.9 → 1.6,
`NAV_PACE_CURVE` 3.0 → 1.6), measured with bumpers on, which is what the lab
now runs:

| nav | median off | 90th | ticks | left the path |
| --- | ---------- | ---- | ----- | ------------- |
| 0   | 12.3       | 14.0 | 1171  | 100%          |
| 25  | 10.5       | 12.8 | 1067  | 78%           |
| 55  | 5.6        | 8.9  | 978   | 5%            |
| 85  | 1.3        | 2.0  | 843   | 0%            |
| 100 | 0.4        | 0.4  | 834   | 0%            |

The 90th-percentile tail is gone, which was previously the best argument for
owning a navigation system ("it is mostly about the bad days"). That argument
now has to be made on the clock and on the off-path rate instead — 43% longer
and off the path every run at 0, against 17% and one run in twenty at 55.
**Whether that is a better or worse thing to sell a component against is an
open design question, not a settled one.**

`scripts/feel.ts` now builds its shape from the same defaults the lab opens
with, bumpers included, so its tables are the numbers you actually feel.

### Left open, deliberately

- **No penalty of any kind.** Pricing an excursion is the next question, not
  this one, and the owner asked for it out of the way first.
- **Forward and sideways have separate budgets.** No friction circle: braking
  and cornering do not compete. Left out until it is clear the simpler thing is
  not already enough.
- **The ghost holds the centre line, which is not the fastest line.** Measured
  against an out-in-out line that stays legally inside the corridor, the ghost
  gives away 0% to 2.3% — most on a tight bend with a grippy ship, where the
  corridor is widest relative to the radius, and nothing at all on an open
  sweeper where the corner was never the limit. So "navigation 100" means
  _perfectly on the line_, not _fastest possible_. That ~2% is unclaimed
  headroom: either the ghost learns the real racing line, or the gap is
  deliberately where a higher tier of component, or player skill, lives.
- **Nothing in `src/sim` has changed.** The lab is an experiment; the game's
  rules and `DESIGN.md` are untouched by it. If the model earns its way in,
  `src/lab/knobs.ts` folds into `tuning.ts` and `DESIGN.md` changes in that PR.
- **The four-mechanism swing is still what the game runs.** It is not reverted,
  because the lab has not yet replaced it — but if the lab holds up, most of it
  becomes unnecessary rather than wrong: compounding, the exit bonus and the
  radius term all fall out of the physics for free.

## The flight model is the game's model now, and four things it changed

_Landed 2026-09-21._ `src/sim/flight.ts` holds the physics and the pilot;
`race.ts` feeds it a circuit and `src/lab` feeds it one bend. The swing,
`safeAim`/`aimFor`, `config.aim`, the `WIDE_SPEED_*` penalties, `SWING_*`,
`RECOVER_FLOOR`/`RECOVER_PER_HANDLING`, `SIGHT_EXCESS` and `EXIT_BONUS` are all
gone, and `npm run optimal` and `npm run table` with them — they measured a
thing that no longer exists.

**The owner asked for a tuning pass afterwards. These are the four places that
most want it, all measured, none of them touched:**

**1. Laps are two to three times slower for a ship with no navigation.** A
stock `bareShip(1, 1)` has `BASE_NAV` — no navigation system at all — and now
flies like it:

| track          | nav 0 | nav 1 | nav 2 | nav 3 |
| -------------- | ----- | ----- | ----- | ----- |
| Kestrel Loop   | 3535  | 3210  | 2607  | 1996  |
| Meridian Run   | 4149  | 3593  | 3061  | 2656  |
| Cinder Coil    | 2529  | 2358  | 1772  | 1358  |
| Proving Ground | 3152  | 2959  | 2355  | 1779  |

Every track's `par` was authored against the old model and is now only
reachable with a good navigation system. That is arguably correct — it makes
the component matter, which was the whole point — but it is a balance decision
nobody has taken.

_Superseded on 2026-09-22 — see "The misjudgement moved from the line to the
pace" below. The gap is about half as fast again rather than two to three
times, and the steps between the ratings are even. Still nobody's par._

**2. Excursion damage has become rare and mild.** A ship is held near the line
by the bumpers and gets back without flailing, so a shield pool of 22 soaks
every excursion of a nineteen-bend race and regenerates between them; a crew
patches what gets through faster than the next one arrives. Damage now only
reaches a ship flying blind with nothing aboard to absorb or repair. Several
tests had to drop shields and crew to observe it at all.

**3. The corridor is doing no work.** Across every track, engine and handling
the suite flies, the widest any ship gets is ~15 units against a wall at 26.
Nothing touches it. Either the bumpers move out to give the wall something to
do, or the wall is honest scenery — but it should be a decision.

**4. No split that ships is a win any more.** Every one was authored against a
swing, where a tighter line was worth taking if you could hold it. Under
flight, a tighter line is simply a lower holding speed and the ship slows for
it. The Meridian's inside line costs 159 / 74 / 32 ticks at handling 0.7 / 1.2
/ 1.8 — always a cost. The _cost_ still scales with grip, which is what
`route.test.ts` now pins, but the choice is gone until the splits are
re-authored against the road ships actually fly. This is a content job.

Also stale and unmeasured since: the 72-season balance harness, every number
under S7, and where `nav` sits in the shop now that it does two jobs.

## A race takes 30 seconds to watch, whatever it took to fly

_Landed 2026-09-22._ The flight model made laps long: a stock ship flies the
Proving Ground in 4096 ticks, which is 68 seconds of watching, and a heat is
two of them. The film's length is known before the first frame of it is drawn,
so the cursor is now moved at whatever rate fits a whole race into
`VIEW_SECONDS` — `src/ui/playback.ts`, one number. A pacing lap gets the thirty
to itself; a heat gives each lap fifteen. Measured in a browser: 30.1s, then
15.0s and 15.2s.

Nothing slows down. A race already inside its share keeps the speed it was
flown at, so thirty seconds is a ceiling rather than a stretch.

**The cost, and it is a real one: going faster no longer looks faster.** A ship
that flies a lap in 2000 ticks and one that takes 4000 are played back over the
same fifteen seconds, so the improvement the player bought reads on the clock
and in the standings but not in the window. Inside a race nothing is lost —
every ship shares one film, so gaps and overtakes are as they were.

Two things would get it back, neither taken here:

- **Anchor the rate to the track rather than the film.** A lap at par takes the
  viewing length and a slow lap overruns it, which is the honest version — but
  every par is stale (item 1 above), so it wants the tuning pass first.
- **Shorten the race rather than the watching.** 4096 ticks for one lap is the
  flight model's doing, and the pars say the tracks were authored for something
  a third of that.

## The misjudgement moved from the line to the pace

_Landed 2026-09-22._ The owner, on watching a race at the new playback speed:
"the low nav jitters too much, too much random turning. Instead it could do a
little of that, and a little random braking/acceleration. Still sub optimal,
but not as jarring."

It was measurable, and worse than it looked. A ship with no navigation system
believed the line was up to **14 units** out when the path is 9 wide, and sawed
at the steering chasing it: **0.051 of full lock put on or taken off every
tick**, against 0.008 for a maxed system and about 0.025 to take an actual
bend. Twice the steering of driving, spent on nothing.

Four numbers moved, all in `tuning.ts`, plus one new rule in `flight.ts`:

| | was | now |
| --- | --- | --- |
| `NAV_WANDER_LINE` | 1.6 | 0.35 |
| `NAV_WANDER_PACE` | 0.35 | 0.65 |
| `WANDER_SETTLE` | 0.02 | 0.008 |
| `NAV_PACE_CURVE` | 1.6 | 0.7 |
| `PACE_LEAST` | — | 0.5 |

`WANDER_SETTLE` is a consequence of the projector: a misjudgement lasting fifty
ticks was written when a race was watched at the speed it was flown, and a race
is now played into thirty seconds, so the same wander arrived two to three
times faster on screen. It is spent in race ticks, so it is fixed here.

**`PACE_LEAST` is the new rule, and it is not a refinement.** Moving the
misjudgement onto the pace with nothing under it had a ship with no navigation
spending **a sixth of the lap under a quarter of its own average speed, once
for nearly five seconds together** — the "either flat out or way slow, no in
between" the owner complained about two rounds ago, arriving by another door. A
pilot now believes at worst half of its own ceiling. Only the downside is
floored: arriving too hot is the interesting half and bounds itself.

`NAV_PACE_CURVE` is a consequence of the swap. With the pace concentrated at
the very bottom (1.6) and the line no longer carrying the failing, nav 2 flew
within 4% of nav 3 — the top of the stat bought nothing. The two curves swapped
roles because the two failings did.

What it measures out at, over a lap with no navigation system:

| | was | now |
| --- | --- | --- |
| off the line, rms / worst | 6.8 / 14 | 2.1 / 5 |
| steering moved per tick | 0.051 | 0.029 |
| ticks off the power | 23% | 29% |
| longest crawl under a quarter speed | 1.4s | 0.7s |
| lap, Kestrel | 76.5s | 58.7s |

And the ladder is even now — 58.7 / 52.8 / 47.5 / 40.4 on the Kestrel at nav
0 / 1 / 2 / 3, against 76.5 / 66.4 / 56.5 / 40.4 before, where the whole gap
sat between 2 and 3.

### What this cost, and it is the thing to look at next

**An unguided ship no longer leaves the golden path on its own.** Worst off the
line is 5 units against a path of 9, so:

- **Excursion damage is now a handling failure only.** A ship with a big engine
  and no grip is still thrown past the edge on 12 laps in 20, and hurt on 11 in
  20 — but a ship that is merely badly navigated is not. Four tests moved onto
  a fast, loose build because of it, and the damage tests moved from the Cinder
  Coil to the Kestrel: under flight a tight track is a _slow_ one, and what
  damage costs scales with how fast the ship was going when it was thrown.
- **The corridor is doing even less work** than item 3 above says. The wall is
  at 26; nothing a stock ship does reaches 6.
- **`FORK_PULL` is nearly unreachable at 11.** Being carried onto the wrong
  side of a fork was something a big wander did; it now takes a genuine
  excursion.

None of that is tuned away here. If going wide should be a more common event,
the lever is `BUMPER_FROM` — the bumpers start exactly at the path edge, so
they catch a ship the moment it is off it.

### One thing got better on its own

A split is no longer always a cost. On the Meridian's inside line, an unguided
ship pays 100 / 42 / **−7** ticks at handling 0.7 / 1.2 / 1.8 — at the top of
the handling range the tighter line stops costing anything. Flown well it is
still a cost at every grip (108 / 111 / 121), and _rises_ with grip, because
the main line is being flown faster. That is the nearest thing to a split being
worth taking that the game has, and `route.test.ts` now pins it.

## Navigation is the new engine-spam: 69 seasons in 72

_Measured 2026-09-22, on the first `npm run balance` since the flight model._

The harness had not been run since ships started flying differently, so every
number under S7 was from a different game. Re-run over 72 seasons a policy:

| policy          | won        | survived | mean place |
| --------------- | ---------- | -------- | ---------- |
| **nav**         | **69 / 72**| 72 / 72  | **1.04**   |
| tractor         | 4          | 38 / 72  | 3.50       |
| engines         | 3          | 39 / 72  | 3.71       |
| mines           | 3          | 27 / 72  | 4.35       |
| shields         | 3          | 39 / 72  | 3.63       |
| collector       | 2          | 38 / 72  | 3.65       |
| bot             | 2          | 7 / 72   | 6.19       |
| armed           | 1          | 15 / 72  | 5.15       |
| engine-spam     | 0          | 5 / 72   | 6.33       |
| speed           | 0          | **0 / 72** | 8.10     |
| handling        | 0          | **0 / 72** | 7.67     |
| dark            | 0          | 8 / 72   | 5.65       |

Against the last table — engines 37, collector 37, shields 33, nav 18 — the
spread is gone. **One monoculture was replaced by a sharper one**, and it is
the same shape as engine-spam was: not a price that is wrong, but a part whose
value does not trade against anything.

### Ruled out first: this is not the pacing lap

The pacing lap changed in the same session — the harness flies it now instead
of assuming `par * 1.06`, and a policy that buys a navigation system first
flies it best and banks up to `PACING_CAP` before heat one. That is a confound
this session introduced, and this harness has reported a funding difference as
a skill difference four times already.

Control, 24 seasons with the pacing payout flattened to `PACING_BASE` for
every policy, which is what it effectively was before: **nav still wins 21 of
24**, mean place 1.21. The flight model owns this result. The pacing lap is
worth a few points of it at most.

### Why, in one table

Kestrel Loop, mean lap over six seeds, from a bare hull:

|              | no nav | nav 1 | nav 3    |
| ------------ | ------ | ----- | -------- |
| **engine 1** | 3843   | 3360  | **2581** |
| **engine 3** | 2901   | 2670  | 2099     |

Two more levels of engine — six copies of a component — buy **942 ticks**. A
navigation system buys **1262**, and its first level costs 26 credits. The two
are not additive either: with nav 3 fitted, the engine ladder is only worth
482.

"Anticipation is what a navigation system buys" was the right model. The
trouble is that it is now worth more than what the ship is made of.

### What this is really asking, and it is S7's question

`nav` does two jobs: **what routes a ship may plan**, and **how well it is
flown**. The second is worth more than any other part in the game. S7 asks for
two builds that spend the same credits differently and both win, and today
there is one build and the rest are hobbies.

Three directions, none taken here because they are design decisions rather
than tuning:

- **Split the stat.** Route-reading and pilot skill were one number because the
  flight model wanted a rating and this was the rating the game had. They are
  not the same thing and nothing says they must be one component.
- **Cap what it can close.** A navigation system could buy anticipation without
  buying the whole gap — the pilot's three failings fade at different rates
  already, and `NAV_LEAD_CURVE` is the one that matters.
- **Reprice it.** Cheapest to try, least likely to work. Engine-spam took four
  tuning passes and one rule; a part whose only cost is credits does not
  respond to price.

Also still true from the last table, and now measured twice: **`speed` and
`handling` win 0 of 72 and survive 0 of 72.** A specialist engine flown alone
is not a build. That is the Pit Wall's open question — should a specialist beat
the generalist on its own stat, or be a track-specific answer that loses on
average? — and S7 waits on the answer.

### Two instruments were lying

- **The harness faked the pacing lap** as `par * 1.06`, which is over par
  whatever par is, so every policy took `PACING_BASE` and nothing else. Fixed:
  it flies the lap. Five times now, and the shape never varies — a policy that
  cannot earn reads exactly like a policy that is worse.
- **`npm run feel` put the bumpers 81 units out** instead of 9. `BUMPER_FROM`
  became an absolute distance when it moved into `tuning.ts` and this caller
  kept multiplying by the half-width. Every table it printed after that was
  measured on a course with no bumpers, under a comment promising "the numbers
  you feel".

## Track content — seven tracks, and a reason for every split (2026-12-12)

**Done.** The three race tracks have properties and re-authored splits, there
are three new tracks (Halo Ringway, Event Horizon, Umbra Crossing), the season
deals across all seven with no track twice running, and every par is re-derived.
`DESIGN.md` › "Seven tracks, and what each one asks" is the description; this is
the measurement.

### The instrument

`npx tsx scripts/routes.ts` (`--track <name>`, `--seeds N`, `--md`, `--worth`).
For every track, sector and road it flies a whole heat — two laps, the pit stop,
the track's own fixtures — in four builds, taking that one split and the golden
path everywhere else, and prints the difference from the all-golden-path heat:
ticks, damage (what the shields soaked plus what broke), and salvage. A probe is
given the navigation to be *allowed* every road and is still flown by what its
build can do. The builds: **opening** (balanced engine 1, nav 1), **mid**
(engine 2, nav 2, general shields 1), **late** (engine 3, nav 3, shields 2),
**dark** (dark matter engine 2, nav 2, collector shield 1).

It is not an `npm run` script only because `package.json` was off limits to the
session that wrote it. Add `"routes": "tsx scripts/routes.ts"` when convenient.

### What a tick is worth, which is what a pocket has to beat

`npx tsx scripts/routes.ts --worth --seasons 12`: seasons of bots, and for each
phase what finishing N ticks later would have cost in purse and points.

| Later by | Phase 1 | Phase 2 | Phase 3 |
| --- | --- | --- | --- |
| 40 ticks | 1.5 cr · 0.32 pt | 0.9 cr · 0.18 pt | 0.0 cr · 0.03 pt |
| 80 ticks | 3.1 cr · 0.67 pt | 1.6 cr · 0.39 pt | 0.5 cr · 0.17 pt |
| 160 ticks | 4.7 cr · 1.09 pt | 2.7 cr · 0.62 pt | 2.4 cr · 0.56 pt |
| 320 ticks | 8.4 cr · 1.99 pt | 6.7 cr · 1.41 pt | 5.6 cr · 1.25 pt |

So a wide line costing 150 to 300 ticks a heat should pay 10 to 20 credits, not
the 40 a lap this file once guessed at ("pocket 10 over 400 units") — that would
have been worth more than winning. `WIDE_LINE_POCKET = 2` puts every paying line
at about 20 credits a heat, which is the gap between second and third.

### The table

Δ against the golden path, per **heat** (two laps), mean of 8 seeds.

**Kestrel Loop — 1408 units · 4 sectors · tightest r42 · par 3724**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 6806t · dmg 0 · 0cr | 5378t · dmg 0 · 0cr | 4198t · dmg 0 · 0cr | 5600t · dmg 0 · 0cr |
| S1 **The long way round** | clear | 13% longer · opens up · r85 | pocket 2×492u = 10/lap | +238t · +0 dmg · +20cr | +191t · +0 dmg · +20cr | +160t · +0 dmg · +20cr | +206t · +0 dmg · +20cr |
| S2 **The cut** | dim | 7% shorter · tighter · r26 | pocket 4×250u = 10/lap | +182t · +0 dmg · +20cr | +209t · +0 dmg · +20cr | +278t · +0 dmg · +20cr | +230t · +0 dmg · +20cr |
| S4 **The needle** | dark | 12% shorter · tighter · r38 | open road | −110t · +0 dmg · +0cr | −83t · +0 dmg · +0cr | −78t · +0 dmg · +0cr | −110t · +0 dmg · +0cr |

**Meridian Run — 2370 units · 4 sectors · tightest r62 · par 5370**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 10125t · dmg 0 · 0cr | 7688t · dmg 0 · 0cr | 5854t · dmg 0 · 0cr | 7375t · dmg 0 · 0cr |
| S1 **The outer arc** | clear | 10% longer · same bends · r85 | pocket 1×889u = 9/lap | +323t · +0 dmg · +18cr | +258t · +0 dmg · +18cr | +174t · +0 dmg · +18cr | +265t · −0 dmg · +18cr |
| S2 main | clear | 376u · r62 | nebula 70u | — | — | — | — |
| S2 **The wide line** | dim | 16% longer · opens up · r70 | open road | −23t · +0 dmg · +0cr | −10t · +0 dmg · +0cr | −70t · +0 dmg · +0cr | −64t · +0 dmg · +0cr |
| S3 **The inside line** | clear | 11% shorter · tighter · r70 | debris 720u | −207t · +5 dmg · +0cr | −216t · +7 dmg · +0cr | −114t · +8 dmg · +0cr | −222t · +7 dmg · +0cr |
| S4 main | clear | 376u · r62 | shadow 270u | — | — | — | — |
| S4 **The far side** | dark | 19% longer · opens up · r120 | pocket 4×449u = 18/lap | +230t · +0 dmg · +36cr | +125t · +0 dmg · +36cr | +134t · +0 dmg · +36cr | +112t · −0 dmg · +36cr |

**Cinder Coil — 688 units · 3 sectors · tightest r26 · par 2529**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 4415t · dmg 0 · 0cr | 3556t · dmg 0 · 0cr | 2796t · dmg 0 · 0cr | 3857t · dmg 0 · 0cr |
| S1 **The tight line** | dark | 19% shorter · opens up · r30 | open road | −423t · +0 dmg · +0cr | −340t · +0 dmg · +0cr | −256t · +0 dmg · +0cr | −377t · +0 dmg · +0cr |
| S2 main | clear | 262u · r30 | shadow 135u | — | — | — | — |
| S2 **The outside** | dim | 15% longer · opens up · r45 | open road | −16t · +0 dmg · +0cr | −25t · +0 dmg · +0cr | −38t · +0 dmg · +0cr | −6t · +0 dmg · +0cr |
| S3 **The slingshot** | clear | 8% longer · same bends · r26 | debris 233u, pocket 4×233u = 9/lap | +130t · +3 dmg · +19cr | +1t · +5 dmg · +19cr | +42t · +7 dmg · +19cr | −31t · +5 dmg · +19cr |

**The Proving Ground — 1252 units · 4 sectors · tightest r50 · par 3633**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 7080t · dmg 54 · 40cr | 4826t · dmg 103 · 40cr | 3736t · dmg 115 · 40cr | 4970t · dmg 50 · 47cr |
| S1 **The long way round** | dim | 86% longer · opens up · r90 | open road | +1305t · −1 dmg · +0cr | +781t · +1 dmg · +0cr | +504t · −0 dmg · +0cr | +824t · +1 dmg · +0cr |
| S2 main | clear | 205u · r75 | nebula 205u, mine 26 | — | — | — | — |
| S3 main | clear | 421u · r50 | debris 220u, pocket 9×220u = 20/lap, debris 201u | — | — | — | — |
| S4 main | clear | 205u · r75 | shadow 205u, black-hole 22 | — | — | — | — |

**Halo Ringway — 2579 units · 6 sectors · tightest r90 · par 5618**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 10542t · dmg 0 · 0cr | 7991t · dmg 0 · 0cr | 5772t · dmg 0 · 0cr | 7574t · dmg 0 · 0cr |
| S2 **The thread** | dark | 10% shorter · opens up · r100 | open road | −191t · +0 dmg · +0cr | −159t · +0 dmg · +0cr | −178t · +0 dmg · +0cr | −170t · +0 dmg · +0cr |
| S3 **The debris lane** | dim | 12% shorter · tighter · r150 | debris 561u | −18t · +7 dmg · +0cr | −190t · +10 dmg · +0cr | −44t · +12 dmg · +0cr | −96t · +10 dmg · +0cr |
| S3 **The outer ring** | clear | 12% longer · tighter · r100 | pocket 2×524u = 10/lap | +279t · +0 dmg · +21cr | +254t · +0 dmg · +21cr | +310t · +0 dmg · +21cr | +434t · +0 dmg · +21cr |

**Event Horizon — 2560 units · 6 sectors · tightest r32 · par 6094**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 11627t · dmg 24 · 0cr | 8316t · dmg 24 · 0cr | 6318t · dmg 24 · 0cr | 8191t · dmg 0 · 0cr |
| S3 main | clear | 340u · r60 | black-hole 6 | — | — | — | — |
| S3 **The inner orbit** | dim | 25% shorter · tighter · r40 | open road | −498t · −12 dmg · +0cr | −27t · −12 dmg · +0cr | +24t · −12 dmg · +0cr | +39t · +0 dmg · +0cr |
| S4 main | clear | 311u · r32 | black-hole 6 | — | — | — | — |
| S4 **The skirt** | dark | 28% shorter · opens up · r46 | open road | −646t · −12 dmg · +0cr | −207t · −12 dmg · +0cr | −94t · −12 dmg · +0cr | −83t · +0 dmg · +0cr |

**Umbra Crossing — 2326 units · 6 sectors · tightest r46 · par 5600**

| Road | Grade | Shape | What it says | opening | mid | late | dark |
| --- | --- | --- | --- | --- | --- | --- | --- |
| _the golden path, whole heat_ | | | | 10441t · dmg 0 · 0cr | 7937t · dmg 0 · 0cr | 5966t · dmg 0 · 0cr | 7907t · dmg 2 · 0cr |
| S1 **The penumbra** | dim | 17% shorter · tighter · r80 | shadow 401u | −285t · +0 dmg · +0cr | −127t · +0 dmg · +0cr | −8t · +0 dmg · +0cr | −22t · −1 dmg · +0cr |
| S2 main | clear | 472u · r60 | shadow 382u | — | — | — | — |
| S3 main | clear | 256u · r46 | shadow 256u | — | — | — | — |
| S3 **The sunward cut** | dark | 42% shorter · tighter · r36 | open road | −315t · +0 dmg · +0cr | −227t · +0 dmg · +0cr | −80t · +0 dmg · +0cr | −165t · −2 dmg · +0cr |
| S4 main | clear | 405u · r60 | shadow 244u, nebula 161u | — | — | — | — |
| S5 main | clear | 340u · r90 | nebula 115u | — | — | — | — |

### What the table says

- **Every dark split is now the best road**, which three of them were not. The
  Kestrel's needle was 100 ticks a heat *slower* than the esses; re-searched
  (`[S(30)]`, radius 38) it is 80 to 110 quicker. The Meridian's inside line
  came back at radius 34 and lost 170 to 210; at radius 70 it gains 110 to 220
  and costs hull instead. Nothing through the Meridian's last sweep beats the
  golden path in any shape tried — 30 candidates — so its dark road is a pocket.
- **Shields decide Event Horizon.** A hole of 6 costs the unshielded opening
  build about 250 ticks a bite; a ship with one level of general shields soaks
  it whole at any power up to 18. Power is therefore a dial for unshielded
  ships only. 6 was chosen so a bare rival is hurt, not eliminated; at 14
  skirting the hairpin was worth 1100 ticks a heat to the opening build.
- **Hull has no price beyond the heat.** Condition resets between heats, so
  every hazard is finally denominated in ticks. "Hull for ticks" trades are
  real within a heat and invisible to the economy. If damage should ever cost
  credits, the repair bill is the missing rule — a design decision, not made
  here.
- **Shadow is worth almost nothing.** Shadowing the Cinder's coil moved a bare
  ship's lap by one tick and the reference build's not at all; the Meridian's
  shadowed sweep the same. `sight` shortens the warning a ship gets of a bend,
  and at the speeds these ships carry into these corners the warning was never
  the constraint. Umbra Crossing is built on shadow and its penumbra split is
  simply quicker for everyone who can see it. **This is the next thing to look
  at**: either `ENVIRONMENTS.shadow.sight` needs to be far lower than 0.55 or
  shadow needs to do something else (hide the corner plan, hide rivals).
- **Bots do not read any of this.** `botRoutes` scores a road on length and
  tightness alone, so a rival will take a debris line with no shields and will
  never take a pocket for the credits. Not changed here — bot rules were out of
  scope — and it is the obvious follow-up now that roads differ in more than
  shape.

### Found on the way, and what was done

- **A pit stop emptied the hold.** `leavePit` restarted each ship from
  `startRace`, which zeroes salvage and dark matter, so a two-lap heat paid for
  its last lap only. Fixed in `src/sim/field.ts`, own commit, test in
  `content.test.ts`. **This doubles collector income** on any heat with a mine
  or hole on the track, and `SALVAGE_PER_POWER` and `DARK_MATTER_VALUE` were
  tuned with the bug in. A level-3 collector on Event Horizon's golden path
  now banks 4 holes × 12 × 1.4 = 67 credits a heat, which is a win's purse.
  Re-run `npx tsx scripts/balance.ts --only collector` before trusting either.
- **Pars were measured on a road the player never gets.** `scripts/pars.ts` and
  `par.test.ts` flew a bare `stepRace`, which has no world, so a track's own
  holes and mines were not on it. Both fly through the field now, and on the
  same four seeds — they used eight and four, which only agreed by luck.
- **A true figure of eight cannot ship.** One self-crossing means the lap turns
  through 0° or 720°, never 360°, and the handedness tests want a clockwise
  turn. Umbra Crossing therefore crosses twice; Event Horizon sweeps −720°.
- **A track that ships cannot use `closingSection`.** The closer picks whatever
  radius the gap needs and the builder's catalogue has no family for most of
  them, so all three new rings were closed by solving two straights instead.
  A catalogue-aware closer would make the builder's "close the loop" shippable.
- **Catalogue families are closed intervals read back through floats.**
  `B(160, 30)` reads back as 29.9999° and belongs to no family. Stay a degree
  inside every boundary, or give `familyOf` an epsilon.
- **The Proving Ground's split is 86% longer than the road it leaves** (+500 to
  +1300 ticks a heat), not the 21% its comment says. Not re-authored — it is
  the demonstration track — but nobody should take it.
- **Heats on the new tracks are long**: 174 to 194 seconds in the opening build
  against 113 on the Kestrel. All three are 2300 to 2600 units. If that is too
  long to watch, scale the rings before anything is tuned against them.

## The crew flies the ship, and five parts to build round that (2026-12-12)

**Done**, with one target missed and said so below. `DESIGN.md` › "Who is
flying", "Gravity and the crew" and "The parts that widened the catalogue" are
the rules; this is the measurement.

What changed: the crew is the pilot and the navigation system the autopilot
under it; gravity is priced so a crew actually wears; wear is charged to the
flying and no longer to the handling; the engines were rebalanced; and the
catalogue gained vector thrusters, inertia dampeners, deflector shields, an
afterburner and a standard engine. Nanites' and scientists' shop discounts,
which were shown and never applied, are applied.

### The instrument was measuring the seat

`npm run balance` put one policy in the player's seat against eight bots. The
player flies the pacing lap and is paid for it and the rivals are not, so once
every policy could buy a pilot, **ten different policies each won more than
half their seasons** from that seat. That is this file's own confound — "the
pacing lap funds whoever flies it best" — and it had been hidden only because
one policy used to win everything.

By default the harness now seats nine policies against each other: same empty
garage, all nine paid the pacing lap, all nine shop before every heat, policies
dealt round the seats so each races exactly `--seasons` seasons. A win is a
share and a fair one is 11%. `--vs bots` is the game as it ships; `--vs seat`
is the old table. It also prints heats won by track and what was aboard the
winning builds.

### Before, three ways

Seasons won in 72, on the four tracks there were, before any rule changed.

| policy | old harness (seat) | every seat a policy |
| --- | --- | --- |
| nav | 69 | 71 (99%) |
| collector | 2 | 7 |
| shields | 3 | 4 |
| engines | 3 | 2 |
| mines | 3 | 2 |
| tractor | 4 | 1 |
| bot | 2 | 1 |
| armed | 1 | 0 |
| dark · handling · speed · engine-spam | 0 | 0 |

The navigation build won 93 to 100% of its *heats* on every track, and the
balanced engine was aboard all 88 winning builds.

### After, on the four tracks it was tuned on

Same harness, same 72 seasons a policy, eighteen policies (seven of them new,
for the new builds). `GRAVITY_PER_CORNER` 11, autopilot 0.34 / 0.5 / 0.66.

| policy | won | | policy | won |
| --- | --- | --- | --- | --- |
| nav | 20 · 28% | | thrusters | 7 · 10% |
| dampened | 19 · 26% | | handling | 6 · 8% |
| engines | 14 · 19% | | tractor | 5 · 7% |
| speed | 13 · 18% | | autopilot | 4 · 6% |
| collector | 12 · 17% | | deflector | 4 · 6% |
| shields | 9 · 13% | | mines | 4 · 6% |
| wide | 8 · 11% | | overdrive | 2 · 3% |
| armed | 8 · 11% | | dark | 1 · 1% |
| pilot | 8 · 11% | | bot | 0 |

**All three targets met**: nobody over 35%, eleven policies at 8% or more,
every stocked part aboard a winning build. Speed won 72% of its heats on the
Meridian and handling 61% on the Coil, where neither had won a season.

### After, on seven tracks — which is what ships

The merge brought three long open tracks and splits re-authored to be worth
taking. On the numbers above that was **nav 44 seasons in 72 (61%) and
autopilot 21 (29%)**, and it took an experiment to say why: with the autopilot
given no skill at all, nav fell to a third and `autopilot` to nothing. So about
half of it was the floor and not the routes. Wear is charged by the tick, the
new tracks are 2300 to 2600 units against 1400 to 2100, and at 11 no crew short
of level three androids finished one still flying — the autopilot flew every
lap that mattered, on four tracks in seven.

Two numbers moved: `GRAVITY_PER_CORNER` 11 → 8, and the autopilot's top three
grades 0.34 / 0.5 / 0.66 → 0.28 / 0.42 / 0.56. Pars re-derived for all seven.
The final table, `npm run balance -- --seasons 72`:

| policy | won | survived both cuts | mean place |
| --- | --- | --- | --- |
| speed | 29 · 40% | 52 | 2.51 |
| nav | 27 · 38% | 49 | 2.88 |
| dark | 17 · 24% | 39 | 3.50 |
| dampened | 14 · 19% | 32 | 4.22 |
| pilot | 11 · 15% | 17 | 5.60 |
| engines | 8 · 11% | 28 | 4.71 |
| collector | 7 · 10% | 33 | 4.72 |
| mines | 7 · 10% | 18 | 5.69 |
| shields | 5 · 7% | 29 | 4.17 |
| deflector | 5 · 7% | 22 | 5.33 |
| armed | 4 · 6% | 19 | 5.49 |
| thrusters | 3 · 4% | 29 | 4.40 |
| overdrive | 3 · 4% | 13 | 5.79 |
| autopilot | 2 · 3% | 22 | 5.15 |
| tractor | 2 · 3% | 17 | 5.90 |
| wide | 0 | 12 | 4.86 |
| handling | 0 | 0 | 7.32 |
| bot | 0 | 1 | 7.75 |

Heats won by track, the policies that are a track's answer:

| policy | Proving | Coil | Meridian | Kestrel | Umbra | Event Horizon | Halo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| speed | 49% | 25% | 66% | 25% | 60% | 61% | 76% |
| nav | 38% | 83% | 30% | 30% | 75% | 59% | 72% |
| dark | 43% | 8% | 61% | 13% | 39% | 63% | 68% |
| dampened | 35% | 32% | 44% | 58% | 44% | 34% | 37% |
| handling | 4% | 69% | 0% | 24% | 3% | 3% | 0% |
| thrusters | 33% | 51% | 34% | 47% | 26% | 14% | 22% |
| autopilot | 9% | 53% | 17% | 16% | 44% | 34% | 39% |

Aboard the 144 winning builds: general shields 109, balanced engine 92, vector
thrusters 82, mercenaries 56, engineers 40, androids 38, speed engine 32,
navigation system 29, collector shield 24, inertia dampeners 22, dark matter
engine 17, nanites 8, gravity mines 7, deflector shields 5, missile rack 4,
standard engine 3, afterburner 3, scientists 2, tractor beam 2, **handling
engine 0**.

**Against the targets:** eight policies at 8% or more (wanted five). **The cap
is missed: speed 40% and nav 38% against 35%.** One stocked part is in no
winning build, the handling engine, and the reason is the track mix: it wins
69% of its heats on the Coil and nothing anywhere else, and the Coil is one
track in seven. One more nudge was tried and reverted — speed engine thrust
0.78 → 0.75 gave speed 31 seasons, not fewer — because the number is not the
cause.

### What is still open

1. **Four tracks in seven are open ones, and thrust wins them.** Speed and
   dark matter between them take 60 to 76% of the heats on the Meridian, Halo
   and Event Horizon. That is level data, not an engine number. Either the
   mix wants another tight track, or the long tracks want more in them that
   grip answers.
2. **Navigation is the routes now, and the routes are big.** With the
   autopilot worth nothing nav still won a third of its seasons, on splits
   alone: "every dark split is now the best road". That is the content
   section's own conclusion meeting this one's. A level one system costs 26
   credits and reads a third of them.
3. **The rivals are no opposition.** `--vs bots`, 72 seasons on four tracks:
   sixteen of eighteen policies won 93 to 100% of their seasons (handling
   90%), and the `bot` control won 36% from the player's seat, where 11% is
   fair. Not re-run on seven tracks. Two things:
   the seat is paid the pacing lap and the rivals are not, and `botShop` buys
   five level-one parts before it deepens any, so a rival finishes a season
   flown by a level-one crew. Before today most policies *lost* to the bots,
   because a bot might draw a navigation system and they had no pilot. Having
   rivals deepen crew and engine first was tried (three in four deepening
   trips) and reverted: it moved nothing measurable. It needs a proper pass —
   a bot that shops toward a build — and probably pacing pay for everyone.
4. **An afterburner without a rebuilder is a trap, and bots draw one at
   random.** A level three burner behind level-one androids costs a level
   three speed engine ten seconds a heat on the Meridian and leaves the engine
   at half. With nanites and dampeners it is the quickest ship measured on a
   solo lap, and `overdrive` still wins only 4% of its seasons: by the time
   both are bought the season is over. Cheaper wear, or a first level that
   does not need answering, would make it a build rather than a finishing move.
5. **Weapons, the deflector and `wide` are weak.** armed 6%, mines 10%,
   tractor 3%, deflector 7%, wide 0. A deflector is worth what is fired at
   it, and in a field of nine policies three carry weapons.
6. **A level-one crew is spent on every long track** (wear table in
   `DESIGN.md`). On Halo and Umbra a level one navigation system alone laps
   quicker than an engine and level-one engineers, which is the reference
   build a par is made from. Wear by the tick means a track's length is a
   difficulty setting nobody chose.
7. **A hole read as a corner is worth nothing on the clock.** Between 6 ticks
   quicker and 6 slower in 4000 over 24 seeds, whoever is flying.
   `content.test.ts` asserted "quicker" and passed or failed by two ticks
   with each tuning pass; it now pins what is true — the reader loses
   nothing, the ship that cannot read loses seconds. If a hole is meant to be
   a gain, `BLACK_HOLE_CARRY` is the number.
8. **What a shadow costs on the clock is a tenth of a percent, either way.**
   The same finding as the content section's, reached from the other side:
   `properties.test.ts`'s two sight tests passed by 1.2 units in 2000 and only
   because wear used to come off the handling. They are now flown on the ship
   with least grip, where the claim holds.
9. **`scripts/routes.ts` still flies ships with no crew.** Its four builds
   are an engine and a navigation system, which was a pilot when it was
   written. Its tables in the section above want re-running with a crew
   aboard before anything is tuned against them.
10. **Tests that name a heat are brittle.** Six debrief and content tests
    broke twice in one day on fixtures chosen for what a film showed. Four now
    look for the phenomenon among a few heats rather than naming one.

## Not scheduled

**Real players.** The destination, and the reason for the third rule in
`DESIGN.md`. Nothing above blocks it; it is a project of its own.

**A closer view of the terrain.** Parked in the brief: the top-down view is
functional, and the systems matter more until they are proven. _Done — the
chase camera landed in V1, and the loop from above is the mini-map._

**Tracks that snap together.** A tool the owner uses to design and build
tracks, and — later — sections players add themselves. What that needs is a
catalogue of sector shapes where **any sector snaps onto any other and the
circuit still closes**.

It is worth writing down now what stands in the way, because it is not the
tool. A track today is one authored piece list walked into a loop, and
`loopFromHalf` refuses a half that does not sweep exactly 180°: **closure is a
global constraint on the whole list.** That is the opposite of snapping. For
sections to click together each has to carry its own entry and exit pose, and
closure has to become a property of an assembled set — something the tool
checks, or something the catalogue guarantees by construction — rather than a
rule the author obeys by hand.

The route work already pushes the same way: a sector owns its routes, and every
route of a sector leaves and arrives on its checkpoint. That is most of a snap
joint already. What is missing is that the sectors themselves are still cut out
of one continuous walk rather than being things with ends.

**More reasons for a split than the clock.** S4 balanced every split on lap
time because lap time was the only thing measurable, which made every wide
line a trap — the Meridian's are 26 to 48 ticks slower with no upside a one-lap
measurement can see. A split should also be worth taking because it holds
resources, or because it is safer, or be a genuinely bad route whose whole job
is to make a navigation system worth its slot.

**The blocker is not the split, it is the golden path.** A safer line is worth
nothing while the golden path is free: damage today comes only from being
thrown off it, so there is no danger on it to buy safety from. Hazards that sit
_on_ the track have to land before "safer" is a reason to go anywhere.

_Unblocked — stage 5 of the track model landed the mechanism._ A stretch of
road can now be thick, dangerous, hard to read, or worth money, and the track
can carry the author's own mines and holes. What has **not** happened is anybody
using it: the three tracks that ship still say nothing about themselves, so
every split is still balanced on the clock alone and the Meridian's wide lines
are still 26 to 48 ticks of nothing.

That is the next job, and it is a content and balance job rather than an
engineering one. The question to answer with seeded runs, not by eye: **how much
pocket is a wide line worth?** The Meridian's outer arc costs about 30 ticks; at
`POCKET_PER` = 100 units per point, a pocket of 10 over a 400-unit stretch pays
40 salvage. Whether 40 salvage is worth 30 ticks is a season-level question and
`npm run balance` is the thing that answers it. Do not guess it into `track.ts`.

Two smaller things left behind by the same stage:

- ~~**The chase view does not draw environment.**~~ _Done._ Both views draw it
  now, and the chase camera labels each stretch and each fixture by name. The
  shapes are placeholders — a tint, a post, a word — and the art is a separate
  job whenever it is worth doing.
- **Nothing that ships is balanced around any of it.** The Proving Ground exists
  to be looked at, not played: its numbers were picked to be visible, not fair.
  The three real tracks still say nothing about themselves. This is sharper now
  that every season opens on the Proving Ground — an unbalanced track that used
  to turn up a quarter of the time is now guaranteed, and it moved two policies
  by 4σ when its shape changed. See the measurement under S7.
- **A fixture cannot be dragged on the canvas.** The builder places one with
  three sliders (sector, road, how far along), which is enough to author with
  and is not enough to author _comfortably_. Sectors themselves now drag.

**~~Splits could be allowed to cross the circuit now.~~** _Done._ The rule is
now "two roads may cross, they may not be in the same place", measured against
the relief. Figure-eights and crossovers are authorable, and **the Proving Ground
is one**: its golden path crosses itself, which is what put a hill on the line a
player actually flies. Old note, for the reasoning: `tests/sim/section.test.ts`
refuses any shipped track whose split runs within a corridor of another part of
the loop, because "a road that crosses another road is a junction the game has
no rules for". Verticality is what makes that rule narrower than it needs to
be: two roads that cross in the plan view are separated in height, and the sim
never compared positions anyway. Loosening it would open up a whole family of
track shapes — figure-eights, crossovers — that cannot be authored today. Left
alone for now because the four tracks that ship are all plain loops and nothing
is waiting on it; the change is to the _invariant_, not to any code.

## B1 — the race is a broadcast, and a heat says what the build did

_Landed 2026-12-12._ The owner's brief: the race has to be entertaining to
watch, and the player has to be able to pick up what is working, what is not,
and what needs adjusting in their build. Three things answer it.

- **The stage** (`src/render3d`, three.js). Built ships whose fitted parts are
  pieces of the model, a holo-ribbon road, sector gates, a landmark behind each
  circuit, four cameras. The flat canvas is the corner map and the fallback.
- **The broadcast layer** (`src/ui/hud.ts`, `readout.ts`, `story.ts`). Timing
  tower, telemetry, labels tethered to the parts that are doing something,
  race radio, a film strip with pause, scrub and ×2/×4.
- **The debrief** (`src/sim/debrief.ts`, `src/ui/debrief.ts`). The heat flown
  again without each part, so "what was it worth" is a measurement; findings
  in words; sector times against the quickest rival. DESIGN.md has the rules.

`VIEW_SECONDS` went from 30 to 45 with this: thirty was the length of a
readout, and it was too short once there was something to look at. The section
above headed "A race takes 30 seconds to watch" is the history, not the number.

### Not checked, and it needs a person

Everything above was verified in headless Chromium on software GL, which draws
correctly at a few frames a second. So: **frame rate on a real GPU, and on a
phone, has never been seen.** `?q=low` is the lever if a phone struggles; the
automatic choice is by device pixel ratio and core count and is a guess. The
director camera's cuts have been seen as stills and never in motion.

### What writing the debrief found in the sim

The debrief reads the film closely enough to notice things the film gets
wrong. None of these is fixed; each is a rule question or a bug to take one at
a time.

- **Wall scrub is never charged for sliding into the wall.** DESIGN.md says it
  is.
- ~~**Collection resets at the pit stop**, so salvage and dark matter are paid
  for the last lap only.~~ _Fixed with the track content (`leavePit` carries
  the hold through), and it doubles collector income on a two-lap heat. The
  collector's numbers were set with the bug in and have not been re-balanced._
- **A swing mark carries the wrong sector** when its bend ends on a checkpoint.
- **Crew is never spent with shop parts fitted and never recovers.** DESIGN.md's
  "Coasting sheds it" describes something that does not happen.
- **The 'crew' and 'line' causes of an excursion never occur** in a season.
- **A missile's shove over the edge does hazard damage**, against "Weapons
  displace, they do not damage".
- **`Frame.firedAt` is not tick-guarded**, and the comment on throttle says 0–1
  where the value runs −1..1.

### Left over in the renderer

- `placeLabels` is tested (`tests/ui/hud.test.ts`); `raceReadout`, the other pure
  half of the HUD, is not.
- The main bundle is 800 kB (218 kB gzipped), nearly all of it three.js. It
  could be split so the garage paints before the stage loads.

## A1 — the arena game: started again from what the owner could not see

_Landed 2026-12-12._ `DESIGN.md` is the rules and the reasons. This is what was
measured getting there, and what is next.

The owner played the classic game in its new 3D view and said the visuals were
better and the game was not: the conclusion is visible and what happened is
not; a ship that gets ahead is never seen again; there is too much going on;
the garage is overwhelming; there are no clear basics. The arena game is the
answer to that, built beside the classic one rather than out of it —
`classic.html` still serves the old game.

### What was measured on the way, and what it changed

- **Speed was worth nothing, then less than nothing.** The first circuit's
  straights were 130 units and a ship spent most of each one accelerating, so
  a point of top speed bought almost no time. Running wide was then tied to
  Speed-over-Grip, and an Ion Thruster alone measured **−0.10s a race**. The
  straights went to 190, base acceleration from 43 to 58 so top speed is
  reached, and running wide stopped depending on any stat. It now measures
  +0.78s. `npm run arena:parts` is the instrument.
- **A debris field tuned to wreck a bare hull exactly once is a cliff.** At 48
  damage a second every defensive part measured the same 1.97s — the price of
  one wreck — and an Afterburner measured 2.5s for getting through the field
  quicker. At 30 a bare hull survives the debris alone and is left with a
  third of its hull, which is what makes the first laser hit count.
- **Corners first beat everything**, 66% of titles, until Grip per point came
  down and Speed and Accel per point went up.
- **The rival who saves was cut in round three, 46 seasons in 120.** Banking
  ten credits before buying anything is a rule for losing. It banks five,
  after the first race.
- **Armour is a counter.** One gunship in six: the armoured rival wins 10% of
  titles. Two: 49%.

### Not checked, and it needs a person

Everything was looked at in headless Chromium on software GL, as stills.
**Nobody has watched a race in motion.** Whether forty seconds of it is fun to
watch is the entire question and it has not been asked yet. Frame rate on a
real phone is unknown; the arena view draws less than the chase camera did,
and `?q=low` is there.

### Next, in the order the owner's answer will probably put them

1. **Whatever the owner says after playing it.** The open calls at the end of
   `DESIGN.md` are the ones that are theirs.
2. **Weapons are hard to see from the arena camera.** The beam and the missile
   are drawn at a ship's true scale; a hit reads from the number and the flash,
   not from the shot. Draw them for the camera they are seen from.
3. **Tech and Bulwark as builds.** Under 5% of champions carry a Capacitor, a
   Jammer or a Salvage Rig.
4. **The first race is a coin toss.** Everyone has two or three one-star parts
   and the grid is drawn from the seed.
5. **A second circuit**, when one is wanted: something short and twisty that
   asks for Grip and Accel where the Ring asks for Speed.
6. **Something to do during a race.** One tap, at most.
7. **The classic game.** Delete it, or keep it, when the arena game has been
   judged. Until then nothing imports from the arena into it or relies on it
   changing.

## A2 — factions, augments, flatter money, and a camera that frames the field

_Landed 2026-12-12, the same day as A1, on the owner's second read:_ moving in
the right direction; wants interactions across mods (factions, two does X and
four does Y); the economy snowballs; augments after each cut; the arena is
cramped and the view should follow the ships without ever losing one.

### What was measured

- **Snowballing was mostly in the prize.** `npm run arena:balance` now reports
  it. Under 4/3/2/1 on a base of 5 the champion earned 31% more credits a race
  than last place (8.4 against 6.4); under 2/1/1 on a base of 6, 14% (8.2
  against 7.2). The leader after race three takes the title 39% of the time
  either way — that part is points and a better ship, not money.
- **The all-rounder won 44% of titles from the player's seat**, then 53% once
  the prize was flattened, because the five rivals each over-bought one class
  and three of them never banked. With every rival banking five for the first
  three races and wanting pace as well as their own class, six styles land
  between 12% and 24%.
- **Weapons were too weak to matter once the rivals got quicker**: 0.3 wrecks a
  ship a race, the gunship on 7% of titles. Damage went up by about a third
  (laser 10→14, missile 42→56, mines 34→46, EMP 20→28) and it is 0.5 and 15%.
- **Making the world 1.6 times bigger changed nothing**, which was the idea:
  every part measures within 0.02s of what it did.

### What is not known

Still stills, still software GL. **The pack camera has never been watched
moving.** It is eased over 0.9 seconds and never rotates, which should be
calm; whether it is, and whether coming in to half the circuit is too close or
not close enough, needs eyes. `PACK_CLOSEST`, `PACK_MARGIN` and `PACK_EASE` in
`src/render3d/stage.ts` are the three numbers.

### Next

1. **What the owner says.** The open calls in `DESIGN.md`.
2. **The rivals do not build factions on purpose.** They will finish a faction
   set they are one short of and no more. A rival that goes for four Helix
   would show a player what the faction is for.
3. **A map in the corner**, for when the camera is in close and the player has
   lost where on the lap they are.
4. **Weapons seen from above** — still drawn at a ship's true size.
5. **Tech.** Carried by rivals about once in forty seasons.

## A3 — ten on the grid, a wider road again, landscape, and sets you can always see

_Landed 2026-12-12, on the owner's third read:_ good; the faction info could
not be tapped; the track wider still; start with ten and cut later; landscape
by default.

- **"I can't click on faction info" was not a dead button.** Real touch and
  mouse presses were tested against the chips and they answered. The chips
  were only drawn for factions the ship already had a part of, and the
  faction named on a card was plain text — so there was nothing to tap for a
  faction a player was thinking about buying into. All nine sets are always
  drawn now, and a part's class and faction are buttons.
- **The world is 2× its first size**, road 56 wide, ten lanes, two-abreast
  grid. Each part still measures within a few hundredths of a second of what
  it did.
- **Ten racers, ten races, two cut after races 4, 6 and 8.** Four new rivals,
  each building one faction on purpose (`house` in `bots.ts`).
- **The rivals were turning up to race one with nothing fitted.** Banking five
  from the start left one credit of the opening six to spend. They bank from
  the second race.
- **Landscape.** The garage is two columns sized off the screen's height; the
  results are two columns; the augment choice is three across. Checked at
  844×390 and 1280×800, and upright at 390×780.

### What is off

- **Balance at ten is wider than at six**: 4% to 21% round a fair 10%. The
  three pace rivals take half the titles. See open call 4 in `DESIGN.md`.
- **A stale label**: the order strip showed LEADER on second place when the
  gap rounded to nothing. Fixed; the cache key had no place in it.
- **Under software GL ten ships is one or two frames a second**, so nothing
  about how it moves has been seen. A real phone has not been tried.

## A4 — the landscape garage, arranged again: a rail, a panel, and the shop as an overlay

_Landed 2026-12-12, on the owner's fourth read:_ on its side the right-hand
panel was squished and the text could not all be read; the ship could be
smaller, the opponents a vertical list down one side, and the shop a toggle
that overlays the screen.

All four as asked. `garage.ts` now draws into five places — bar, rail, the
ship's numbers, the panel, and the shop sheet — and the shop's cards carry a
Buy each, so tap-to-look-then-tap-to-buy is gone. The ship is lifted clear of
its numbers by telling the studio camera how much of its view is covered
(`inset.bottom`, the same field the race cameras use).

Checked at 844×390, 390×780 and 1280×800, with real presses. Not checked on
a phone. The one thing to watch: at 667×375 and smaller the panel's strip is
the row that gives, and a long faction bonus may still clip.

## A5 — one pane round a diagram of the ship, and a bench

_Landed 2026-12-12, on the owner's fifth read:_ rather than split panes, one
pane. The ship as a diagram showing what is in each slot, bigger with more
slots; opponents on the right; the shop still a toggle; a bottom row of
things bought and not equipped; stats down the left, or a toggle to sets.

- **The diagram** (`shipHtml` in `ui/garage.ts`) is a hull polygon behind
  seven module positions, drawn to fill whatever space it is given. Slots are
  bought in a fixed order, so the ship grows the same way every time. Tapping
  a rival draws theirs.
- **The bench is a rule, not only a row** (`bench`, `stow`, `fit`, `sellBench`,
  `landsOn` in `sim/garage.ts`; `BENCH_SIZE`). Benched parts race for nothing
  and still take copies. Rivals ignore it.
- **The 3D model is no longer drawn in the garage.** The stage rests there and
  starts again for the race.
- Checked with real presses — buy to a full ship, stow, swap, refit — at
  844×390 and 390×780.

### A mistake to know about

**#82 deleted most of `DESIGN.md`.** An edit meant for the paragraph that
begins "It is held on its side" under "What the player sees" matched the list
item near the top that begins with the same words, and everything between
them — the loop, the race, the stats, damage, abilities, parts, augments, the
money, the rivals — went with it. No code changed and no test could have
noticed. It is restored here from #81's copy with the edits reapplied.

The lesson is about the tool rather than the doc: **when replacing a stretch
of a long file by its first and last words, assert that the first words occur
once**, or find them after the heading they belong under. And look at the
headings of `DESIGN.md` before committing a change to it.

### To look at

- **A benched part still gets stars for free.** Buying copies of a part that
  is not racing costs only the credits. Fine, probably; say if not.
- **The hull at three slots is a pinched shape.** The outline is generated
  from the slots present; a few hand-drawn outlines might look better than
  one rule.
- **Upright, the left column is narrow** and the stat names lose their icons
  to fit. Landscape is the layout that was designed.

## A6 — cards that are their own Buy button, and three pacing laps to start warm

_Landed 2026-12-12, on the owner's sixth read:_ looking good; sometimes the
buy button does not show because the item text is too long, so no buy button —
tap to select, tap again to purchase; and a pacing lap three times before the
real races, against two slow bots, guaranteed wins, to help a cold start.

- **The shop's cards are buttons** (`offerPick` in `ui/garage.ts`). A band
  pinned to the foot of each says what the next tap does. It cannot be pushed
  off: it is positioned, not laid out after the text.
- **Pacing laps are a rule** (`pacing` on `Season`, `playPacing`, `PACE_SHIPS`
  in `sim/season.ts`; `handicap` on a race `Entrant`; `PACING_LAPS`,
  `PACING_LENGTH`, `PACE_HANDICAP`). Measured: a bare hull wins 1,200 of
  1,200, smallest margin 0.77s, about 15s a lap.
- **The rivals pace too**, off the track: the same winner's pay and a visit to
  the shop each time. Without that the player would start race one three
  shops ahead of everybody.

### What it did to the balance

With three more shop visits before anything counts, the two rivals who spend
everything on pace went from 14% and 21% of titles to 27% and 20%, and the
faction-builders fell to 3–8%. `DESIGN.md` open call 4. The first things to
try, in order: faction bonuses up; the pace rivals banking through the pacing
laps instead of spending; Speed and Grip a little less per point.


## A7 — a route: three ways round each end, navigation, one view from above, and somewhere for it to be

_Landed 2026-12-12, on the owner's seventh read:_ only one top-down view during
a race, not the whole circuit but enough to see all ships, with a realistic
space background round it; the follow camera is good for now; and _I do miss
the positioning aspect — maybe before the race I can pick sections, arms of a
track; navigation systems give more options, show more info about track
sections; a separate screen we can open and close._

- **The circuit has arms** (`sim/circuit.ts`). The ring is cut into four
  sectors and each end has two more roads round the outside, built on the
  classic track module's splits — which the 3D renderer already knew how to
  draw. `Fork`, `Arm`, `Plan`, and `readingOf(layout, plan)`: the lap as one
  plan flies it, per unit of the ring, with a `rate` that is how an arm is
  longer.
- **The race flies each ship on its own reading** (`sim/race.ts`): `plan` and
  `nav` on an `Entrant`, `Race.plans`, `apart()` for two roads that cannot
  reach each other, a storm that holds fire and a well that holds the turn.
- **Navigation is bought, not fitted** (`nav`, `plan`, `buyNav`, `planArm` on
  the garage; `NAV_COST`, `NAV_FOR`).
- **`sim/route.ts`** is the sum the route screen shows and the rivals choose
  by: `estimateLap`, `readArms`, `bestPlan`.
- **The route screen** (`ui/route.ts`, `#route`): a map and six cards.
- **Two cameras**, Top down and Follow; `PACK_CLOSEST` 0.5 → 0.3. `Stage.jump()`
  so a skip cuts instead of flying.
- **A sky** (`render3d/sky.ts`): the Tessaly venue has a planet under the
  circuit and a galaxy (`band`) behind it.
- `scripts/arena-balance.ts` prints which way each style went.

### How the arms got to be what they are

Measured at each step; the dead ends are worth keeping.

1. **A road across the infield** was the first idea and is 40% shorter than
   the lap it skips. Nothing prices that.
2. **A way round the back-straight debris** needs four bends on a straight
   that had none: a second a lap, to save twenty hull. Dropped; the back
   straight keeps one road.
3. **Outside the ends, everything is cheap**, because the ring there is slow.
   A plain semicircle round an end was 0.9s a lap *quicker* than the Esses for
   a bare hull. Each arm was then lengthened until it was about even for the
   ship it is not for.
4. **The well at ×2.4 grip** made the Sling 1.5 to 2 seconds a lap quicker for
   anything with an engine. It is ×1.25 now.
5. **A storm that let abilities fire** turned the Ion Lane into a gallery:
   laser damage taken on it 59 against 25 on the ring, wrecks 1.12 a race
   against 0.66. Nothing fires in a storm now.
6. **A lonely road is a safe one.** The Sling, same ship, same race: missiles
   taken 94 → 69, lasers 25 → 16, wrecks 0.66 → 0.38. Nobody designed that;
   it is what "cannot reach across" comes to, and it is most of what the
   route is worth to a ship that is being shot at.

### What it did to the balance

Before, with the pacing laps: Flat out 27%, Late braker 20%, and 3–9% for
everybody else. After, 200 seasons: 17 / 17 / 16 / 12 / 10 / 9 / 9 / 5 / 5 / 3.
The two pace rivals went from 47% of titles to 33%. The four ability styles
did not move. `DESIGN.md` has the table, with which way each style went.

### To look at

- **Nothing here has been seen moving.** Headless, the ten-ship race draws at
  one or two frames a second. Whether ships peeling off onto three roads reads
  as a decision or as a mess is a question for a phone.
- **The circuit is now three times as wide as it is tall** (about 1,100 by
  350). The top-down camera does not show all of it unless the field is
  spread all the way round; the results backdrop does, and it is small there.
- **The planet is at a quarter of its light.** At half, the road's grid washed
  out over cloud. It may still be too much, or now too little, on a real
  screen.
- **The map on the route screen is small** on a phone: about 300 by 110.
  The cards are the buttons; the roads on the map can be tapped too, but
  nobody should have to.
- **Rivals overrate the Ion Lane mid-season** (`DESIGN.md` open call 12).
- **Portrait** got a layout for the route screen and has not been looked at
  beyond one screenshot.

## A8 — sets that are factions, a circuit that grows, a feed at the side, and sound

_Landed 2026-12-13, on the owner's eighth read._ Five things:

1. _In follow camera, notifications come up centred and block the ship. They
   should be smaller and off to the side._ → `.r-feed` in `ui/raceHud.ts`:
   from behind the ship, the player's pops and the ticker go into four small
   lines down the right. READY and GO are half the size and higher.
2. _Faction stuff should spread across mod types. I purchased 4 weapons to get
   4 of a type; we want it to encourage pairing engine, shield, utility._ →
   **the type sets are gone** (`SETS` deleted from `tuning.ts`). A set is a
   faction, and a faction is one part of each type. Forge was given the Arms
   set's damage and reach, Helix the Tech set's reactor and charged start. The
   class emblems went with them: nineteen augments, not twenty-four.
3. _Track routes should be top, bottom, left, right. We incrementally add
   outings to each section after each cut, so that the track grows longer._ →
   four sides (`south`, `east`, `north`, `west`), six outings, each with a
   `stage`; a ship's `reach` is the cuts so far plus its navigation systems
   (`stagesOpen`, `reachOf`, `rivalPlan` in `sim/season.ts`). Two new roads —
   the Pit Lane and the Salvage Lane — and two new things a road can be made
   of: `dock` and `salvage`. The route screen puts each side's roads on the
   side of the map they are on.
4. _If I have a mod on my ship or bench, it should be highlighted in the shop
   if rolled._ → `.offer.owned`.
5. _We need some sounds: basic ambience music, click/tap indicators, sound
   effects._ → `ui/audio.ts`, all synthesised.

### Dead ends worth keeping

- **A way round a straight is four bends.** Unrailed, a lane cost 0.6–0.9s a
  lap and, measured in races, two places — to earn three credits, or to save a
  quarter of a wreck. `LANE_HOLD` puts a lane on rails; it costs 0.2–0.35s
  now, and about a place with the tow it is out of.
- **Rivals took the Salvage Lane out of the season.** A credit valued by what
  is left of the season, and nothing else, sent the two greediest styles down
  it from race three; they were cut at the first cut 114 and 120 times in 200.
  `CUT_MARGIN`: money is worth nothing to a rival within two places of the cut.
- **A pit lane that mends 16 a second undoes the guns.** Most of the field
  took it every lap and the Gunship fell from 8% of titles to 3%. It mends 12,
  and a rival counts on a third of that (`DOCK_TRUST`).
- **The pace ships had to slow down.** With every slow outing taken, a bare
  hull lost a pacing lap to a pace ship at four-fifths. They are at seven
  tenths (`PACE_HANDICAP`), and the test flies all thirty-six plans.
- **Twelve outings — one for every side at every cut — was the literal reading
  and was not built.** Six good ones over three cuts was. The schedule is the
  `opens(n)` beside each road in `circuit.ts`.

### Balance

200 seasons: 19 / 18 / 13 / 12 / 11 / 11 / 5 / 5 / 4 / 4. Flat out is at 11%
(it was 27% three changes ago). `DESIGN.md` has the table and what each
outing is worth in a race.

### To look at

- **Nobody has heard the sound.** A script can read that the page is making
  one (`window.__arena.sound()`), and that is all.
- **Nothing has been seen moving**, as ever: headless, one or two frames a
  second.
- **The route screen has ten cards on it** on a phone held sideways. They
  fit; whether they read is for a person.
- **The lanes are close to the ring** — 71 units, centre to centre, between
  roads 56 wide — and from above read as an extra lane more than as a road of
  their own. That may be right for a pit lane.
- **`pocket: 2` is a dock** and `environment: 'shadow'` is a well, because the
  track module has no word for either. If the track module ever grows more
  kinds of stretch, those two should move to real ones.

## A9 — forks in the middle of each side, experience, a three-place bench, and navigation that has to be bought to steer

_Landed 2026-12-13, on the owner's ninth read._ Four things:

1. _The routes that split the track should fall in the middle of each side,
   not take up the whole edge. The third can split off later, not all at the
   same point._ → the ring is cut into nine (`RING` in `sim/circuit.ts`): a
   fork in the middle of each side and plain ring between. A straight's fork
   is its middle 260; an end's is the chicane, with the sweep and the hairpin
   left as shared road. The Sling splits off the Long Bow and the Ion Lane off
   the Breakers (`TRUNK`): on the shared stretch a ship on one is on the
   other's road. Every outing is banked (`HOLD`, and `LANE_HOLD`, `BOW_HOLD`,
   `BREAKERS_HOLD`, `ION_HOLD`, `WELL_GRIP` in `tuning.ts`).
2. _We should slowly gain xp that unlocks either a new ship slot or a new
   bench slot._ → `xp`, `level`, `unlocks` on the garage; `gainXp`, `buyXp`,
   `unlockSlot`, `unlockBench`. Two a race for nothing, four for four credits.
   **`addSlot` and `SLOT_COST` are gone**: a ship slot is only ever unlocked.
3. _Start with 3 bench slots, option to purchase extra._ → `benchSlots`,
   `BENCH_START`, `BENCH_MOST`, `BENCH_COST`, `buyBench`.
4. _No navigation mod should lead to random pathing. Level 1 lets you pick,
   level 2 unlocks options, level 3 enhances._ → `NAV_COST` has three steps;
   `wander` and `keen` on a race `Entrant`; `wanders`, `keenOf`, `reachOf` in
   `sim/season.ts`. A wandering ship's road comes from the race's own seeded
   dice, one fork at a time.

### What the geometry would and would not do

- **A loop that leaves mid-side and is back before the corner is short**: 430
  units against the old loops' 760 to 980. There is no room in it for a road
  that is about top speed, which is what the Sling was. The well now pulls a
  ship through (`WELL_WHIP`) and slings it out for seven seconds; measured,
  that is worth most to a ship with no engine.
- **A road that splits off another cannot be quicker than it**: it is the
  same road plus 120 units. The Ion Lane pays in charge. The Sling pays in
  the sling, and comes out about even.
- **Unbanked, none of it works.** A loop of four corners at open-road grip
  was 1.2 to 2.2 seconds a lap slower than the chicane.
- **The pace ships did not need slowing again**: the test flies all 36 plans.

### Balance

200 seasons: 14 / 14 / 13 / 12 / 12 / 12 / 9 / 8 / 5 / 3. Eight styles between
8% and 14%. Ships are bigger — 6.5 to 6.8 slots at the end of a season, from
5.5 to 6 — because three of the four slots now come for nothing.

### To look at

- **The Long Bow is worth half a place to nearly everybody at race six**, and
  the rivals' sum says it is even. `BOW_HOLD` down a little.
- **The Ion Lane costs every style time and places**, still.
- **Three slots for nothing by race six** may be too quick. `XP_PER_RACE` or
  `XP_FOR`.
- **Wandering is per race, not per lap.** Per lap would need a reading for
  each lap of a ship's race; the race keeps one.
- **Two gates stand sixty units apart** at the line and the south fork. From
  above they read as one thing with two frames.
- **Nobody has seen any of it move, or heard it.**

## A10 — navigation is a part, and the circuit is dealt again at every cut

_Landed 2026-12-13, on the owner's tenth read._ Two things, and a correction:

1. _Navigation shouldn't be a separate system, it should be something in the
   shop and take up mod slots. The navigation mods should do something else
   too — a chance at missing debris, a chance at missing enemy fire._ → a
   sixth part type, `nav`, and four parts in `parts.ts`: the Debris Scanner
   (`scan`: threads a debris field, decided on the way in), the Evasion
   Plotter (`dodge`: any weapon can miss, a mine and an EMP included), the
   Prospector (`survey`: what an outing gives is multiplied) and the Race
   Uplink (`scout`: the route screen shows the rivals). `ShipStats` has
   `nav`, `thread`, `dodge`, `keen`, `scout`. **`garage.nav`, `buyNav`,
   `NAV_COST`, `reach` and `keen` on an `Entrant` are gone**: a ship wanders
   when `stats.nav === 0`, decided in `runRace`.
2. _Initially there are no route splits. As the game progresses we add track
   extensions via adding splits. What type of split (shape, effect) changes._
   → `buildCircuit(splits)` authors a circuit from a list of forks;
   `dealSplits(seed, stage)` deals one; `circuitFor(seed, round)` and
   `circuitOf(season)` are what a race is flown on. `ARENA` is the ring alone.
   A loop can go into the infield (`inside`), and a loop can have a second
   road off it (`branch`). `Arm.stage` is gone: every road on the circuit is
   open. `RoundResult.layout` is the circuit a race used.
3. _Let's do changes after every cut, not after every race._ → the deal is by
   stage (`stageOf(round)`, `FORKS_BY_STAGE = [0, 2, 3, 4]`), and every plan is
   emptied at a cut.

The save key is `v9`: an old save has a `nav` number and no such part.

### Dead ends worth keeping

- **Every road within a quarter second of the ring** makes each fork a real
  question and navigation worth 0.2 to 0.4 of a place — not enough to give a
  slot to. **One road three quarters of a second quicker than anything**
  makes navigation worth a whole place and the question one with a single
  answer. `LOOP_HOLD` and `WELL_WHIP_TIME` are where it sits now, between.
- **A plain lane round the Field** was dealt and no rival took it in 100
  seasons: a quarter second a lap to save a scratch. A north lane is always
  made of something now.
- **Dealing the sides in shuffled order** put the same thing on both
  straights when the loops had used the rest. Lanes are dealt first.
- **The debrief called a ship that took two lanes "slow in the corners — 7.5s
  behind"**, because a lane is all bend. The pace findings compare only ships
  that went the same way round now; with four forks that is often nobody,
  and then nothing is said.
- **The build cache threw the ring away** when it filled, and `ARENA` stopped
  being the circuit a new season starts on. It keeps the ring.

### Balance

200 seasons: 16 / 15 / 13 / 12 / 11 / 10 / 8 / 7 / 6 / 6. Every style between
6% and 16%. 46% to 62% of a style's races on a forked circuit are flown with
a navigation part.

### To look at

- **The Pit Loop was never chosen** by a rival that could choose. Either it
  mends more, or it is banked harder, or it is only ever a second road.
- **The Sling is everybody's road.** If that reads as no choice at all, bank
  it less and make the Breakers the quick one that costs.
- **Rivals never swap a part out for a navigation part.** A rival with a full
  ship and none fitted wanders for the rest of the season. Selling the part
  it wants least is the missing move in `bots.ts`.
- **A Debris Scanner makes the Breakers very good**, and a rival does not buy
  one for that reason: it values a scanner as any navigation part.
- **The route screen's cards overflow** on a side with three roads at phone
  height: the text is cut with an ellipsis. A shorter `what` for a second
  road would fit.
- **Nothing here has been seen in motion or heard.** Software GL draws a
  frame or two a second. The THREADED call, the scanner's two notes and a
  stage that is rebuilt after a cut were looked at as stills and as numbers.

## A11 — four races to a stage, a solo run in the middle, a ring that grows, and a simulator

_Landed 2026-12-13, on the owner's eleventh read._ Four things:

1. _We need probably 2 more races between each cut, right now it's too fast._
   → `ROUNDS = 16`, `CUT_AFTER = [4, 8, 12]`, `STAGE_RACES`. A rival's credit
   is worth no more for the season being longer (`CREDIT_HORIZON`).
2. _In the middle of a circuit, there should be a solo race. Everyone races
   separate, in a straight track, with obstacles. Extra money for higher
   placements._ → `sim/strip.ts` (`buildStrip`, `dealObstacles`, `stripFor`);
   `soloDue`, `stripOf` and `playSolo` in `season.ts`; `Season.solos`;
   `RoundResult.solo` and `.strip`. Each ship is `runRace` alone with a
   `distance` to finish at; `together()` lays the runs side by side as one
   film. `SOLO_AFTER`, `SOLO_PRIZE`, `SOLO_OBSTACLES`.
3. _Portions of another track section should also expand, adding a longer
   straight, debris, gravity, ion… making the track get bigger and bigger._ →
   `GrowSpec`, `dealGrowth`, `growthOf` and `grownRing` in `circuit.ts`;
   `buildCircuit(splits, grown)`; `Layout.grown`. The ring reads wells now as
   well as rock and storms. `GROW_STRAIGHT`, `GROW_END`, `GROW_ROUGH`.
4. _A high-end navigation should provide a "simulation" option: pay a small
   credit amount to simulate 10 races… adjust your route, simulate again._ →
   the Race Uplink is tier 3; `paySim`, `canSimulate`, `Garage.sims`;
   `rehearse(season, turn)` in `season.ts`; `SIM_COST`, `SIM_RACES`.

The save key is `v10`.

### What would not go the way it was first drawn

- **A track here is a closed loop** (`assemblePlan` throws on anything else),
  so there is no such thing as a straight strip. The strip is one side of a
  long thin loop with the finish part-way round, and `runRace` was given a
  distance to stop at. The way back is drawn and never raced.
- **One side of a ring cannot grow alone.** Whatever is added to a straight
  has to be added to the straight across from it. So growing is by pairs, one
  of the pair with something on it.
- **The strip was too short twice.** A ship does 170 units a second, not 85:
  the first strip was a nine-second run in which nothing could wreck. It is
  2,200 to 3,900 units now, with rock enough that two fields wreck a bare hull.
- **Ten separate runs drawn in one lane** were ten ships on top of each
  other. `together()` moves each into a lane of its own.
- **The same dice for every solo run** means every ship is offered the same
  corners to run wide in. That is on purpose: the clock is comparing ships,
  not luck.

### Balance

200 seasons: 14 / 14 / 14 / 11 / 11 / 11 / 9 / 7 / 6 / 5. Every style between
5% and 14%. The leader at the first cut wins 28% of the time, from 42%.
Ships end a season with 11 to 13 stars, from 9 to 11.

### To look at

- **The solo run is the fast ship's money**: Flat out 3.6 credits a run, the
  Gunship 1.4. The champion now earns 40% more a race than the last racer.
- **Nobody wrecks on the strip.** `ROCK` up, or a field that a scanner is the
  only way through.
- **The rivals carry the Race Uplink more than any other navigation** and
  never simulate. They could be given a cheaper preference, or a use for it.
- **Experience was not retuned.** Nineteen outings give 38 for nothing, so
  every ship has seven slots by about race eleven of sixteen.
- **A season is long now**: three pacing laps, sixteen races, four solo runs.
  Nobody has sat through one.
- **Nothing here has been seen in motion or heard**, again: stills and state
  from a headless browser, a frame or two a second.

## A12 — the dash: a lap flown by hand at the end of every stage, before the cut

_Landed 2026-12-13, on the owner's twelfth read._ _At the end of each stage, we
have a "mini race". Losing positions get head starts. The track has different
rewards on different paths. You can see them before the start and select a
target. You control your ship with left, right screen presses, both to brake…
always in "follow" camera._

- `sim/dash.ts`: `dealDash` (the circuit and the prizes), `startDash`,
  `stepDash(dash, input)` — one tick, pure — `autopilot`, `finishDash`,
  `takesOf`, and `shouldBrake` / `forkAhead` for the cues.
- `season.ts`: the last race of a stage no longer cuts. `playRound(season,
  layout, hold)` with `hold` leaves `season.dash` set for a person to fly;
  without, autopilots fly it there and then and `result.dash` carries it.
  `newDash`, `dashOrder`, `dashTargets`, `endStage(season, takes)` — which is
  where the cut, the new shop and the augments now are.
- `ui/dash.ts`: the briefing, the HUD, the result. `main.ts`: modes `brief`,
  `dash`, `dashdone`; fingers, keys and `__arena.press` are the two buttons.
- The save key is `v11`. A reload in the middle of a dash comes back to its
  briefing.

### What it took to make the brakes worth pressing

Measured each time, one ship alone round the ring, never braking against
braking exactly on the cue:

- **Sliding to the edge and scraping** (the first rule): never braking was
  **4 seconds a lap quicker**. Scraping took speed off faster than the brakes.
- **A stun at the edge**: still 2 seconds quicker. A chicane's bends are 50
  units; a ship is through one before a slide reaches the edge, then slides
  back the other way through the next. The edge is never touched.
- **Losing it past 12% over, speed bled at 520 a second**: still half a
  second quicker — that is a later, better brake — and the 12% was free
  speed for anybody who went in hot.
- **As built**: past an eighth over, speed is gone at once to half what the
  corner holds, and the ship cannot accelerate for 1.2 seconds, longer the
  faster it went in. Braking on the cue is now 0.4 to 0.7 seconds a lap
  quicker for every ship tried. A third of a second late is as bad as never.

### Balance

200 seasons, autopilots: 16 / 15 / 14 / 12 / 11 / 9 / 7 / 7 / 6 / 6. The
prizes changed who was cut at 214 of 600 stage ends.

### To look at

- **Nobody has flown it.** Everything about how it feels is a guess.
- **A third of cuts decided by it** is more than slight. `DASH_PRIZES`.
- **The rivals never lose a corner.** `DASH_RIVAL` down, or a little noise in
  when they brake, would make them beatable by a person who is learning.
- **The prize signs are DOM labels**, projected from the road. A prize has
  no object on the track: nothing to fly through but a sign.
- **The other ships are rarely in view**: half a second apart at 170 units a
  second is 85 units, and most go a different way.
- **No "watch again"** for a dash: it is not recorded as a film.

## A13 — a ship that has its prize is done, and stops

_Landed 2026-12-13._ The owner: _each ship can only claim one; once they get
one, they stop, are done._ One prize each was already the rule; a ship that
had one went on flying the lap. Now `stepDash` puts a ship that is done on
the brakes until it is still, and takes no input for it, and the dash is over
when everybody is done **and stopped**. `tests/arena/dash.test.ts` pins it.

A stopped ship stays on the road where it stopped. Nothing collides with
anything in this game, so it is only something to fly past.

## A14 — notes from a first play: the solo run alone, a slower dash, component prizes, a later first cut, and the ring growing mid-stage

_Landed 2026-12-13, on the owner's notes after playing A11–A13._ Five things:

1. _The solo interlude showed all ships. It should just be one ship in a
   lane._ → `RoundResult.alone` is the player's own run; `main.ts` shows that
   film and one ship (`filmEntrants`). `together()` is still what the results
   are made from.
2. _The reward interlude — movement is too fast, and seeing the route I chose
   was hard. Slow it down, make it easier to actually navigate._ →
   `DASH_PACE = 0.6` (speed by the share; acceleration, braking and grip by
   its square); `DASH_STAGGER` 0.9 to match; `DASH_LOOK` 320 so a fork is
   called three seconds out; `RouteSight.dim` in `render3d/course.ts` so
   every road but the chosen one is nearly dark; a gauge across the bottom
   of the screen (`.d-bar`) showing where the ship is and where the fork
   wants it.
3. _Rewards should be mostly credits and components._ → `DASH_PRIZES` and
   `DASH_FOURTH`; prize kind `part`; `kindNow`; `gain(garage, id)`. The first
   ship to a component has the part; ships after it are paid.
4. _The first cut should happen the second full circuit._ → `STAGE_END =
   [4, 8, 12]` is where a stage ends (the dash, new forks, augments);
   `CUT_AFTER = [8, 12]` is where anybody is cut; `CUT_COUNT = 3`.
   `stageOf` goes by `STAGE_END`.
5. _First track expansion should happen in the middle of circuit 1, after the
   solo interlude._ → `grownBy(round)`, `GROW_STAGES`; `dealGrowth(seed,
   pieces)` — piece k goes on a side with no fork in stage k − 1.

### Balance

200 seasons: 23 / 16 / 14 / 11 / 9 / 8 / 6 / 6 / 5 / 4. **Wider than it was**
(5–16%). Not tuned. The dash now changes one cut in fifteen.

### To look at

- **Why Flat out went from 14% to 23%.** Candidates: eight races before
  anybody is cut; three cut at once; the ring being longer from race three.
  Run each change alone.
- **The solo HUD still has a one-line running order** that says "1 YOU
  LEADER". A clock would say more.
- **Nothing here has been seen in motion**, again. The dash was flown by a
  script at a frame or two a second; six tenths of racing speed is a guess.

## A15 — the solo run is a drag strip of lanes, and the dash is a mode of its own: a forking road, from above

_Landed 2026-12-13, on the owner's notes after A14._ Two things:

1. _In the solo race we should still see all the other ships. They are just
   in their own lanes._ → back to `together()`: every run in one film.
   `soloLane(ship)`, `SOLO_LANE`, `SOLO_SWAY`; the strip is drawn
   `FIELD × SOLO_LANE` wide with a line between lanes (`lanes` in
   `render3d/course.ts`, `uLanes` in the road shader), and ships are drawn
   at `SCALE_SOLO` so that one fits in a lane. `RoundResult.alone` is gone.
2. _[The reward run] doesn't have to follow a normal route design… top down
   view, with clear branching routes towards one of many end rewards. Each
   reward can only be claimed by one ship. If you follow others and miss a
   reward before the timer, you get a random one from the remaining… this
   shouldn't be a skill check really._ → `sim/dash.ts` rewritten: `EDGES`,
   `nodeAt`, `turnsTo` / `leafOf`, `dealRewards`, `startDash`, `stepDash`,
   `aimAt`, `gone`, `takesOf` (with `leftover`). `ui/dash.ts` rewritten: a 2D
   canvas (`#dashmap`), `drawDash`, `rewardAt`, the HUD. `season.ts`:
   `dashOf` is the rewards, `dashWorth`, `dashTargets`. The circuit, the
   follow camera, `RouteSight.dim` and the gauge are all gone from it.

The save key is `v13`.

### Dead ends worth keeping

- **A rival that only changed its mind when its reward was taken** was too
  late every time: the ship that takes it is seven tenths of a second ahead
  on the same last road. It now turns off as soon as a ship further up the
  road is heading for what it wants (`gone`).
- **The map is stretched** — wider than it is tall by more than the road is —
  so that sixteen rewards have room for their names along the top of a
  phone. The physics is on the true shape; only the picture is stretched.
- **A ship that brakes to a stop** never finishes and the dash never ends
  early. The brakes bottom out at an eighth of top speed.

### Balance

200 seasons: 21 / 16 / 15 / 11 / 8 / 8 / 8 / 6 / 5 / 5. The dash changes one
cut in sixteen. No rival ever missed a reward.

### To look at

- **Rivals never miss**, so "one of what is left" only ever happens to the
  player. A little disagreement between rivals would show the rule working.
- **Whether a held side is the right control** for "left at the next fork".
  A tap that sets it, or swiping the lit road, are the alternatives.
- **The lane lines are faint from above** at a distance: the strip's lanes
  read better in the follow camera than the top-down one.
- **Flat out still wins a fifth of seasons** (see A14). Untouched.
- **Nothing here has been seen in motion.**

## A16 — three alike make a mod, nine slots, the cut before the dash, wider solo lanes

_Landed 2026-12-14, on the owner's notes after A15._ Four things:

1. _Can we have 9 slots? Obviously the cost continues to grow._ →
   `MOST_SLOTS = 9`; `XP_FOR` runs on to 18 and 20; `SHOP_ODDS` for eight and
   nine; two more cells in the ship diagram (`CELLS`, `hullOf`: a third pair
   of wings, forward of the first, inside the same drawing).
2. _Bench slots are meaningless right now. This is because purchased mods
   immediately apply. We need 3 matching to "apply", meaning you need 2
   bench slots taken up while you wait to get the third._ → the shop sells
   **components** (`KIT = 3`, `TIER_COST = [1, 2, 3]`). `Garage.loose` is
   the components waiting, a bench place each; `buy` puts one there and
   builds the mod on the third (`completes`, `built`, `landsOn` is now
   `wait | star | ship | bench`); `gain` gives a mod whole; `sellLoose`
   refunds a component in full. `Owned.copies` counts components, so
   `COPIES_FOR = [3, 6, 9]`. The rivals collect kits (`want`, `spare`,
   `fitAll` in `bots.ts`). The garage shows waiting components on the bench
   and says on every card which third it is.
3. _Cuts should not happen following a reward run. That feels bad._ → the
   cut is in `playRound`, on the race; `endStage` cuts nobody and
   `StageEnd.cuts` is gone. A person who is cut gets no dash. The results
   sheet says the cut in the line under the place and on the rows.
4. _Add more space between lanes in the solo run._ → `SOLO_LANE` 11 → 18,
   `SOLO_SWAY` 3.5 → 4.5.

The save key is `v14`. A bot in the player's seat no longer ends the season
by being cut (`playRound`): a season nobody is watching runs to race sixteen,
so the harness measures whole seasons and no longer has to un-end them.

### Dead ends worth keeping

- **The second tier in a three-slot shop made the opening a lottery.** With
  twenty-one different components in the window, the winner of race one took
  the title 36% of the time (22% the day before). First tier only for a
  three-slot ship: 23%. Four more starting credits instead: 31%. It is the
  number of different things, not the money. Table in `DESIGN.md`.
- **A rival that would not sell could not shop.** Three bench places is a
  pair and an odd one; a rival holding three odd components could buy
  nothing that did not make a third. `spare` sells the odd one it wants
  least when a second of something is on offer.
- **The cut in a box of its own on the results sheet** pushed Continue off a
  phone, again (see A12). It is in the header line and on the rows.
- **The at-risk rival no longer always takes the points** in a dash. The cut
  it fears is four races off now, and the dearest mod — a whole one, worth 9
  — outscores two points at 5 each. Left as it fell out.

### Balance

200 seasons: 20 / 18 / 13 / 12 / 11 / 8 / 7 / 6 / 4 / 4 (was 21 / 16 / 15 /
11 / 8 / 8 / 8 / 6 / 5 / 5). Race-1 winner takes the title 23%, stage-1
leader 34% (22%, 32%). A rival goes into race one with 2.9 mods on 3.9
slots (5.0 parts on 5.3), into race eight with 5.2 on 5.9 (7.0 on 7.0), and
into the last with 7.7 on 8.4 and 17.4 stars (7.0 on 7.0, 15.8). It has every
slot filled about a fifth of the time, where it was nearly always.

### To look at

- **Which reading of "3 matching to apply" the owner meant.** Built: nothing
  works until the third. The other: one works, and the second and third wait
  on the bench for a star. One function (`buy`) and the rivals' `want`.
- **The opening.** Half the field flies the first pacing lap on a bare hull.
  A longer starting bench, a sixth card in the shop, or a first kit handed
  out are the levers; none was pulled.
- **Rivals end with ~22 credits unspent**, stopped by the bench. They never
  sell a built mod, never swap one, and spend a level on the bench whenever
  the ship is not full — all guesses.
- **Helix works and Reactor build are at 4%**; Flat out is still at 20%.
- **A full bench and a second of something on offer** is the moment the new
  rule is about. Whether the garage makes that moment readable — the card
  says _Bench is full_, and the answer is to sell an odd component — has not
  been tried by a person.
- **Nothing here has been seen in motion**, and not on a real phone.

## A17 — the foundations of the "next level" pass: a faster, corrected sim, a balance toolbench, a shell that fits a phone

_Landed 2026-12-14._ The owner asked for a major review pass: a pre-match
screen with cosmetics, a season pass, more build variety and factions, mobile
first layouts, graphics, AI and balance tools. Six read-only audits came
first; this is the first of several changes built from them. **Still to
come, in this order:** hulls + rival brains + leagues, the first graphics
pass, then the pass/pre-season screen and the two new factions, then the
re-layout of the garage on the tokens.

What landed:

1. **The sim, corrected.** A bot in the player's seat shopped twice a round,
   so every balance table's seat row was inflated (the All-rounder's "13% of
   titles" was 6%); `rivalsShop` is now the only place a style shops. Rivals
   no longer refuse a new kit while collecting a star, chase a dash mod they
   cannot use, or sit on components behind a three-star mod. `playRound`
   refuses a finished season and never drops a person's augment
   (`chooseFor`). Lap one is timed from the lights; a Jammer's misses and an
   EMP's real hits are what the debrief counts; a payout is itemised
   (`Payout.lines`), so a Sponsor is no longer "salvage". A level can no
   longer be stranded; the shop does not deal a component for a three-star
   mod; ship-to-ship distance is measured on the road (`roadGap`), so a
   lapped ship can be shot.
2. **The sim, faster, with no result changed.** `npm run arena:digest` hashes
   whole seasons; it is identical before and after the speed-ups.
   `runRace(layout, entrants, seed, { film: false })`: Simulate is 221 → 98
   ms, 200 balance seasons 80 → 32 s on one core.
3. **A balance toolbench.** `arena:census`, `arena:worth` (replaces
   `arena:parts`), `arena:ladder`, `arena:sweep`, `arena:report` (a committed
   `balance/baseline.json` and `/star-race/design/balance.html`),
   `arena:check`. Seasons are flown across the cores; `--set NAME=value`
   changes any number in `tuning.ts`, `parts.ts` or `augments.ts` for a run
   with no file edited. Every number the race, strip, dash, debrief and
   rivals weigh is now in `tuning.ts` (`RIVAL_WEIGHTS`). Property tests for
   the garage and the season (`tests/arena/invariants.test.ts`).
4. **A shell that fits a phone.** three.js is not fetched until there is a
   race to watch: first load is about 57 kB gzip of script where it was about 250.
   One storage module (`app/store.ts`): the season under `star-race.run` with
   a version inside, a profile under `star-race.profile.v1` that a season
   change never drops, a new season saved when made, and **a round committed
   when it is run** — a reload on the results sheet comes back to the same
   result. One sheet (`ui/sheet.ts`) with a pinned header and footer and safe
   areas: Continue is always on the screen. The shop is five tiles and a
   panel with a Buy button. `tokens.css` (type scale with an 11 px floor,
   44 px targets). Icons and a manifest that installs. A wake lock during a
   race. `scripts/arena-ui-check.mjs` measures every screen on three phones.

### Findings the next sessions need

- **The leader after stage one takes the title 43% of the time**, not the 34%
  A16 wrote down: it was 42% as soon as the seat stopped shopping twice. The
  "first tier only for a three-slot ship" call was made on the wrong number
  and wants re-measuring with `arena:sweep`.
- **The field is a cliff and a walkover** (`arena:ladder`, 200 seasons): a
  buyer who collects kits and rerolls is cut at race 8 in 89% of seasons; a
  shopper that values offers by lap seconds per credit wins 27% ±3 of titles.
  Leagues and a better rival brain are the next change.
- **Pace is the only thing worth a slot** (`arena:worth`): eight of 24 parts
  are under 10 places per 100 credits (Jammer, Reactive Armor, Evasion
  Plotter, Capacitor, Mine Layer, Prospector, Race Uplink, Salvage Rig).
  Helix works won 0 of 200 titles; Reactor build 3%. Sets flown at four:
  Helix 1%, Forge 4%, Aegis 6%, Drift 5% of ship-races. It is the catalogue,
  not the shop.
- Only 27% of rivals steer at the first forked race: `NAV_FROM` predates
  three-component kits.
- Rivals are now full 70% of the time at race sixteen and hold about 14
  credits going into it (26% and 22 before the fixes).
- `arena:check` enforces drift from the baseline only; the absolute targets
  (no style over 18% of titles, rank spread under 2.5) are not enforced
  because today's game fails them.

### Dead ends worth keeping

- **Overriding tuning in-process** (`export let` and a setter, or a threaded
  Rules object) touches every sim file and the tick loop. The tools instead
  rewrite the *text* of a temporary mirror of the sim and fly seasons from it
  in child processes (`scripts/arena/overrides.ts`, `mirror.ts`).
- A shared season fixture sped `season.test.ts` up (8.0 → 5.6 s) and did
  nothing for `stage` and `augments`; dropping the film in tests that read
  frames with `?? 0` fallbacks would silently weaken them.

### Not checked

Nothing was seen in motion or on a real phone (software GL, stills only).
DESIGN.md still carries stale passages from before A14 that the audits
listed; it is due to be regenerated from the code with a drift test.

## A18 — one copy is a mod and it fits; a star takes three held spares; a bench of five; a shop of five whole cards; hulls, leagues and rivals that manage a ship

_Landed 2026-12-14._ The owner played A16/A17 and said, in their words:
"Requiring 3 copies to add something to the ship was not my intention and felt
bad. A single copy can immediately go onto the ship, and should auto slot if
there's a free slot. Upgrading is where we want to think about some kind of
'need multiple' mechanic, so that you have to 'hold' some things on the bench.
Increase starting bench size to 5." And of the A17 shop (five tiles and a
detail panel): "Not seeing all the info on the cards made it impossible to
scan my five options quickly, I had to tap each one." A16's reading of "three
matching to apply" was wrong; this entry replaces it.

What landed:

1. **One copy is a ★ mod and fits the first free slot at once** (the bench if
   the ship is full; refused, with the reason, if neither). A further copy of
   a mod already held is a **spare**: it waits on the bench, a place each, and
   the third (`KIT`) folds them into the mod for a star, needing no free
   place. `COPIES_FOR` is 1, 4, 7. A spare sells for what it cost; selling a
   mod takes its spares with it. A part won in a dash or given is one copy by
   the same rule (`landsOn`: ship, bench, wait, star).
2. **The bench starts at five places**, one more for 3 credits
   (`BENCH_START`, `BENCH_MOST` 6, `BENCH_COST`).
3. **Prices are 2, 3, 4 a copy** (`TIER_COST`), swept against 1/2/3, 2/3/5 and
   3/4/5; six credits at the start is three first-tier parts for three slots.
   A three-slot ship is still offered the first tier only, now for a measured
   reason (it fills the ship: 2.7 mods on pacing lap one against 2.2 to 2.5).
4. **The shop is five whole cards.** Each says what it does in numbers, its
   price, its faction and set standing, the stars and spares already held, and
   what buying does right now ("Fits now", "To the bench", "Spare 2 of 3",
   "Adds a star", "No room"), with one Buy button a card and no detail panel.
   When it cannot be bought the button is the reason or the way out ("Need ◈ 2
   more", "Sell Air Brake +◈ 2 · makes room"). The garage lights what a
   purchase became when the shop closes.
5. **Every ship flies a hull with one rule** (Needle: tow; Lantern: a shield;
   Anvil: hull) and the nine rivals fly three of each. **Three leagues**
   (Rookie, Club, Works: how well the rivals shop, never their pace), chosen
   with the hull on a plain new-season sheet and remembered. The sheet opens
   on Rookie the first time (`FIRST_LEAGUE`); a season asked for by seed alone
   flies the stock hull in Club.
6. **The rivals manage a ship** (`brain.ts`): they value a mod by what it does
   for their lap per credit, reroll while they have money, buy experience,
   swap a weak mod out, want a navigator before the first fork, and each is
   known by signature parts. `summaryOf(season)` says what a season's player
   did, from a ledger kept on every racer.
7. **The race is drawn to be read** (first graphics pass): painted hulls with a
   pattern, a shape and colour for every part type, wrecks and each weapon
   drawn where they happen, rings for surge/slingshot/slow/safe, tags clear
   of the HUD, low quality the same picture as high.
8. The run save is version 3: a season saved under three-alike is not loaded,
   and the player is told once. The profile is kept.

### Measured (200 seasons, seeds 1000 + 7919·i, Club unless said; `balance/baseline.json`)

- **Nobody is bare.** A rival has 2.8 mods on pacing lap one, 5.1 mods and 5.4
  stars at race one, 8.6 and 10.1 at race eight, 9 and 16.3 at race sixteen
  with 2.7 mods at three stars; the final four end on 11.3 credits.
- **Two spares to a star was measured and is not it** (`--set KIT=2`): 21.9
  stars at the end, six of nine mods at three, and the race-one winner and
  stage-one leader take the title 29% and 44% against 18% and 32% (the same
  seasons, on the code as it was when the sweep was flown: before the last
  league numbers).
- **The snowball is where it was.** Race-one winner takes the title 26% ±3,
  the leader after stage one 38% ±3 (24% and 43% in A17).
- **The ladder.** Rookie: novice is cut at race eight 77%, casual 61%, casual
  with rerolls 27% (27% of titles), regular (also buys experience) 17% (33%).
  Club: novice and casual 100%, casual with rerolls 94%, regular 88%, the old
  stock rival 42% (6.5% of titles), the searcher 12% (24%). Works: regular 90%,
  searcher 19% (14% of titles).

### Findings

- **There is no middle league.** Club and Works are the same wall to anybody
  short of the searcher; the regular script goes from a third of Rookie's
  titles to none of Club's and is 7.7th of ten in race one. Putting Rookie's
  misjudgement, one reroll or the whole worth table into Club did not move
  it. Being looked at next: what the wall is made of (the rivals level to five
  slots by race one and eight and a half by race eight), and Club's numbers.
- **The field is wide.** Forge works takes 30% of titles, Unbreakable, Helix
  works, Drift, Aegis and Reactor 2 to 4% each. The catalogue, still (A17).
- A first shop of nine first-tier parts deals the same card two or three
  times in five. Not wrong, but it reads as less choice than it is.

### Not checked

Motion, frame rate and feel (software GL, stills only), and a real phone. The
screen check was run by the lane that built the shop before the two lanes met;
after the merge the game was walked by script at 844x390 and 667x375 (sheet,
first purchases, spares, a full bench, five rounds, a reload on the results
sheet) with no console errors. A reviewer is going over the copy rule and the
screens on all three phones now; what it finds is the next change.

## A19 — the new rule read on three phones; a place for every stage; a well you can see

_Landed 2026-12-15._ Two reviewers went over A18 before anything else was
built on it: one tried to break the copy rule in the sim, one played the merged
build on 667x375, 740x320, 844x390 and 844x390 with a notch in the game's own
type. This entry is the screen half and the venues; the sim half (the ledger
fix, a rival that takes a slot before a bench place, Club as a middle league
and a new baseline) lands with the next balance run.

What landed:

1. **Sell says what the sale pays.** On a mod with spares waiting the button
   showed the mod's own price and silently took the spares; it now shows the
   whole sum and "and its spare" / "and 2 spares".
2. **A spare's card says its numbers are the next star's**: "At ★★ +28 Speed",
   where "★★ +28 Speed" over "On ship ★" read as what one copy gives now.
3. **The way out of a full bench names the spare**: "Sell spare +◈2 / Shield
   Cell / makes room", a line each; it will fit the spare's own mod from the
   bench when a slot is free; a fitted part that cannot go to the bench says
   "Bench is full".
4. **The bench reads on a phone**: the spare count, "3 spares add a star" and
   the bench-place price were 8 to 9.8 px and are 11 px.
5. **Each stage is flown somewhere else**: Tessaly Ring, Halo Deep, Cinder
   Reach and Umbra Gate under the same ring, named under READY
   (`app/venue.ts`, `render3d/sky.ts`). The venue follows the race's own
   round, so a reopened result is staged where it was flown.
6. **A gravity well is a thing beside the road**: a hole with a bright edge
   and arms of light, stood where no road is (`app/roadside.ts`; on 200 dealt
   circuits the inside of the bend was another road for 16 wells of 126, and
   on the strips for 136 of 149), its stretch in the colour of its sign.
7. On the solo strip a stretch's name stands beside the strip, not in lane
   three.
8. The screen check stops (exit 2) when the game's type did not load, takes
   `--scenes`, holds every shop scene to the cards its save is there to show,
   and flies the dash for a part. `CLAUDE.md` says what the screens now are.

### Checked

- The reviewer's oracle for the copy rule (the rule written a second time;
  31,200 random actions with books kept to the credit and the copy; every
  part probed at every state) found nothing wrong in `garage.ts`. Its tests
  land with the sim half.
- Screen check, in the game's type: 0 primary, 0 small, 0 clipped, 0 inset in
  42 screens on each of the four phones (full runs before the last wording
  changes; the changed scenes re-run after).
- Stage cost at one fixed frame (seed 6, race 4, 844x390 at 2x): a well in
  view is 5 draw calls and 1,450 triangles; the four venues are 456 to 484
  calls and 95.7 to 100.9 thousand triangles. The classic game's calls and
  triangles are identical before and after.
- 1,050 tests; a five-round walk of the built site at 667x375 with a reload on
  a results sheet: no console or network error.

### Found, not fixed

- **A card still keeps one thing behind a tap: what its set does.** The card
  says "Drift 1/2" and the hint line says "Touch a card for its set", with a
  third of the card empty. The owner's note was that every option should be
  readable without a tap; the set's rule belongs on the card.
- **A shop often deals the same card two or three times** (three Torque Coils
  of five seen at round 0). With spares wanted that is sometimes welcome, but
  in the first shops it is three choices where five were promised.
- A script that buys whatever is offered fills its bench with mods it has no
  slot for and then meets "No room" on every card with money in hand. The
  way out is there and says so; whether a first-time player reads "level up
  for a slot" from it is not known.
- Bench part names (8 to 8.6 px), ship-module stars (8 px) and the field rail
  at 740x320 (10 px) are under the 11 px floor: the older garage, left for
  its re-lay.
- Selling a fitted mod closes the gap, so the other parts move to other
  modules on the diagram.
- From the Follow camera the four venues differ by horizon and light only; in
  high quality the glow washes a well's hole dark purple, not black.
- Not judged: motion, frame rate, feel, a real phone. The well's sliding
  lines and spinning disc were checked as stills and by reading the shader.

## A20 — Club is a middle league: its rivals have favourites

_Landed 2026-12-15._ A18 found no middle league: a scripted player who did
everything the game teaches (fits what is new, collects spares, rerolls, buys
experience when full) took a third of Rookie's titles and none of Club's.

What landed:

1. **A Club rival has favourites** (`LEAGUES.club.fancy` 0.7, a new league
   number): each season it believes some parts are worth what they are not, a
   normal draw from its own dice, the same all season, never about its three
   signature parts. It flies them, and keeps them. Rookie and Works have none
   (0 adds exactly nothing: 30 census seasons of each byte-identical with and
   without the code). The new-season sheet says it: "…and fly parts they
   overrate".
2. **The ladder's scripts read the cards**: of two things they would buy as
   soon, and of the augments offered, they take the one whose card says
   Speed, Accel or Grip. A script that took the leftmost card was most of what
   the ladder measured.
3. From the copy-rule review (nothing in `garage.ts` broke under an oracle of
   31,200 random actions, every part probed at every state;
   `tests/arena/copy-rule.test.ts`): a dash part paid out in credits is now
   counted in what the season earned; a rival with a free slot spends a level
   on the slot, not the sixth bench place; a three-star mod says so whatever
   the money; the brain's inline numbers are named in `RIVAL_BRAIN`.
4. `arena:check` holds a share to the error of both runs together: it called
   a style with none of the first 40 titles 3.9 standard errors off.

### Measured (200 seasons a script, seeds 1000 + 7919·i)

| Reaches race 9 · titles | Rookie | Club | Works |
| --- | --- | --- | --- |
| novice | 21% · 0% | 1% · 0% | — |
| casual | 77% · 12% | 15% · 0% | — |
| casual-rerolls | 94% · 63% | 52% · 6% | 24% · 1% |
| regular | 100% · 70% | 65% · 2% ±1.0 | 32% · 1% |
| searcher | 100% · 100% | 92% · 35% ±3.4 | 82% · 14% ±2.4 |

Club before (no favourites, same scripts): regular reaches race 9 in 40%,
casual-rerolls 25%, searcher 23% of titles. Club's field: two signature mods
by race six 79%, 0.72 wrecks a ship a race, the race-one winner takes the
title 24% ±3.0, rivals' average ranks 4.43 to 6.44 (were 3.83 to 7.68).
`FIRST_LEAGUE` stays Rookie: the casual script reaches race 9 in 77% of
Rookie seasons and 15% of Club's.

### Found, not fixed

- **Rookie is a walkover for anyone who rerolls** (63% of titles) and a dull
  race (0.07 wrecks a ship a race; the final four end on 152 credits: Rookie
  rivals hoard, 61% of visits end with a full bench and an affordable offer
  refused).
- **The hulls are probably not level in Club**: the seat's average rank is
  Needle 5.72, Lantern 6.11, Anvil 5.32 (±0.19 each).
- The regular script's Club titles are 2% ±1.0 against a 3% aim; lowering
  what a rival believes of the worth table lifts it but puts wrecks over 0.9.
- A rival near the cut now wants the dash's two points above any part (10
  against 7.8 for the dearest copy); `DASH_WORTH_AT_RISK` was set when a part
  prize was a whole mod.
- Works' `spread` of 0.3 no longer has a measured reason.
- Nobody has watched a Club rival carry a part it should not: whether it
  reads as character or as a stupid rival needs a person.

## A21 — one framework under every card; the set on the card; a season starts from a screen of its own; the Pass

_Landed 2026-12-15._ Two lanes, merged and reviewed together.

What landed:

1. **One framework** (no race result moved: `arena:digest` lean `7d35458d…575b`,
   full `2fc18450…2d2f` at every commit after the digest's own change, below).
   - `Effect` (`sim/effect.ts`): a part at each star, a set at each level, an
     augment and a hull give in one schema; `COMBINE` says how each field
     meets itself; `foldEffects` is the only fold.
   - `describe.ts` writes every card, chip, set line, augment, hull and the
     debrief's Gyro advice from the numbers; no blurb is typed any more.
   - `STAGES` in `tuning.ts` is the season's shape, one row a stage; `ROUNDS`,
     `CUT_AFTER`, `FORKS_BY_STAGE` and the rest are worked out from it, and
     `phaseOf` says what a season waits on. `--set` refuses a derived name.
   - `Grant` (`sim/grant.ts`): everything a racer is given goes through
     `garage.applyGrant`.
   - `arena:digest` now hashes a fitted part by id and a set by its state: it
     hashed the whole catalogue entry and each set's sentence, so a change of
     wording moved it.
2. **Every shop card says its set's step** — _Helix 2/4 +30 Reactor · Ability
   fired: +20% speed 2.5s · …_ — lit green with _set bonus_ when this copy
   completes it. The outcome (_Fits now_, _Spare 2 of 3_) moved into the Buy
   button to make the room. A step's words are its whole bonus; above the
   first, the set's sentences end _In place of the 2-piece bonus_, and the
   strip says a step replaces the one before.
3. **A season starts from a screen of its own** (`ui/preseason.ts`): the three
   hulls with their rules, the three leagues with what their rivals do and
   their Renown, the ship on a 3D turntable (a drawing until it arrives), and
   paint, trim, pattern, finish, badge and number, locked ones padlocked with
   their tier.
4. **The Pass** (`src/arena/meta`, `ui/pass.ts`, `ui/summary.ts`): Renown for
   what a season did (a place in every race 19 down to 5, a cut survived 40,
   solo runs, dash rewards, the league ×1 / ×1.4 / ×1.7), 30 tiers of looks,
   three contracts with one free swap, records and 11 titles. Every round's
   sheet says _+N Renown_; a season ends on a sheet of its own (table, the bar
   filling, each unlock pictured with Wear, the pay itemised), kept through a
   reload until New season and paid once. Nothing in it is power: lint stops
   the sim importing `meta`, and `power.test.ts` flies the same seasons under
   a bare and a fully unlocked profile, to the last number.
5. From the reviews, fixed: a corrupt season count near 2^53 stopped all pay;
   the game open twice numbered both seasons 1; a done contract could be
   swapped away unpaid; Constellation promised pay it could lose; _You
   ROOKIE_ read as the league; the pass hid its contracts below the fold at
   320 px; a season given up through `?seed` was paid without the race on its
   sheet; a reload of a `?seed` address after New season threw the new season
   away; with storage refusing writes, a second profile change undid the
   first; a maxed mod said _Need ◈ 4 more_.

### Measured

- `arena:check`: nothing moved, 59 numbers. Tests 1191 in 64 files.
- `arena-ui-check`: 264 screens on four phones, no failure (pre-season, every
  look, the pass, the profile, three season ends, every shop state).
- Renown (`npm run arena:renown`, 100 seasons a script a league): a player in
  the top four most seasons reaches tier 30 in 17–23 seasons; a first
  mid-table season reaches tier 2–3 in Club, 1–2 in Rookie; the dearest
  contract is under a fifth of the middle Club player's season.
- Weight: main script 177 → 227 kB (gzip 65 → 83), CSS 53 → 74 kB, the stage
  732 kB as it was. three.js loads on the pre-season screen (the turntable),
  not in the garage.
- Opening shops (100,000 windows): at three slots only the nine tier-1 parts
  are dealt, so 25.5% show five different parts and about one in four three
  or fewer; from four slots, 55–64% show five.

### Found, not fixed

- **Contracts cannot be followed in a season**: the pass opens only from the
  pre-season screen; the garage's top bar has no room for its chip at 667 px.
- **Without swaps the contract deck clogs** (other hulls' hours, Works papers):
  0.06 contracts finished a season, tier 30 in 27 seasons against 22 with one
  swap a season. A rule change: the owner's call. _Full ship_ also comes back
  as the second contract dealt.
- Two visits each playing a season: the one that saves last keeps the run, and
  the other's season is paid only if flown to its end there.
- A full bench and too few credits: the card says _Need ◈ N more_ and drops
  the way out, even where the sale would pay for it (as before this change).
- At 640x340 (the size `tokens.css` designs for, not one of the check's
  phones) the fullest card is cut by 13–26 px.
- On the turntable the Lantern nearly meets the top bar at 740x320, the ship
  sits over the back of the disc, and the ring shows between the hull cards.
- The league lines are terse for a first season (_◆ 4 UNSPENT_, _PET PARTS_).
- A big season's sheet scrolls about 1,000 px; matte and gloss are hard to
  tell apart at 76 px; the garage's _Your ship_ box cuts its number plate.
- Two money fields remain (`salvage` from parts, `income` from augments);
  `effect.ts` says so and a test holds the tables to it.
- Software GL cannot judge the turntable under a finger, the bar's fill, or
  bloom on a real GPU; nobody has played the Pass but scripts.

## A22 — two new factions and six-piece sets; a pool of rivals; a sprint; contracts in the season; settings, a codex, a first season that teaches; a home screen on every load

_Landed 2026-12-16._ Four lanes in two rounds, each reviewed adversarially, merged and checked together.

What landed:

1. **Vault and Tempo**: six factions, 36 parts, one in every type-by-faction
   square, every faction three tier-1, two tier-2, one tier-3 (Gyro, Salvage
   Rig and Prospector moved to tier 1, Reactive Armor to tier 2, numbers
   kept). Vault locks part of a race's pay in a vault paid back at the stage
   end and turns money held into pace; Tempo builds momentum on clean running
   and loses it to a wide or a wreck. Both are film flags with a ring on the
   stage and a debrief line. Every faction has a **six-piece set** on top of
   the four.
2. **Augments 15 → 23** (Keystone, Reserves, Supply Line, Scholar, Strongroom,
   Cadence, Hot Restart, Underdog), all valued over whole seasons
   (`arena:worth -- --season`); Downforce, Launch Control, Reinforced and
   Second Wind cut to under about twice the median.
3. **A pool of twelve rivals**, nine drawn a season by the seed, three a hull
   (Pell Garrow, Lio Sendra, Wren Halloway are new); the pre-season screen
   shows the season's nine.
4. **A sprint**: 9 races, one cut, one dash, chosen beside the league and kept
   in the profile; a contract a sprint seldom finishes says so.
5. **Balance**: a hull hit slows its target 20% and speeds its shooter 30% for
   1 s (every weapon card says so); weapons do a quarter less damage; Forge's
   set is plating; Helix surges with no ability aboard; hulls re-levelled;
   experience 6 credits for 4. Wrecks in Club 0.99 → 0.62 a race.
6. **Documents that cannot drift**: `npm run design-tables` writes eleven
   DESIGN.md tables from the code and `design-tables.test.ts` fails on a
   difference. CLAUDE.md corrected; README.md new.
7. **Contracts in the season**: on the garage's _Your ship_ button (_Contracts
   1/3_, a bar each) and one line on every sheet; a contract only one hull or
   league can finish waits for a season that can; one not done in two
   seasons goes back in the deck; the swap is between seasons only.
8. **Settings** (a gear on the home screen and in the garage), **a codex** (30
   entries, numbers from the code), **five coach marks** in a first season,
   and **Race asks first** when money is unspent and the shop was not opened.
9. **A home screen on every load** (the owner's note): the screen a season
   starts from, with **Continue · Race 6 of 16 · Needle · Club** when a season
   is in progress and **New season** beside it, which asks first and says in
   numbers what is given up and paid. A **Home** button in the garage bar.
   `?seed=` still goes straight in. **Locked looks can be previewed** (the
   owner's note): a tap puts it on the turntable ship with its name, a padlock
   and its tier, and _Back to yours_; never saved, never raced. A tier on the
   pass sheet previews its reward from the home screen.
10. From the reviews, fixed: the game open twice could bring back a season
   already given up and paid, or start one over a season begun in the other
   visit, unpaid; a reset numbered seasons from one again and lost a season's
   pay; Picture _High_ fell back to _Low_; a coach mark's button sat over the
   field's rows; the Tempo card said _halves_ where the race keeps 70%; a
   sprint's final said _Race_; carried momentum outlived a sold-down six; the
   shop's set rule was false for the six and for Reserves; the home screen
   re-ran a whole race on every tap.

### Measured

- Tests 1295 in 70 files. `arena:digest` lean `41b8b6a1…4430`.
- Club, 200 seasons, seeds 0–199 / 200–399 (out of sample 600–799 in
  brackets): rerolling casual reaches race 9 47 / 45% (45%), was 16%; regular
  56 / 61% (64%), was 39%; searcher titles 26 / 31% (22%); rivals' rank
  spread 2.00 / 2.47 (1.81); no style over 18% of titles; every weapon over a
  quarter of the best part per credit (Bounty Hook on the bar out of sample).
- The pass: tier 30 in 19–23 seasons for a player in the top four about half
  the time; a Club player who never swaps 23.0 ±1.6 seasons, careers started
  at every one of 200 seasons. `pacing.test.ts` sits on its edge (24).
- Six-piece sets: no six completed by any script in any season; the best six
  and a two (1.99 places a race) is below four and four (2.37).

### Found, not fixed

- **Rookie is still a walkover for a player who rerolls**: 62–69% of titles
  against 50%. Six levers tried.
- **Forge's, Aegis's and Drift's sixes are near worthless** (0.05–0.08 places a
  race, Helix's 0.80); nobody completes a six.
- **Vault and Tempo fours on 5% of ships** at the last race, against 8%; the
  Vault and Tempo works rivals sit at the bottom of the field; Strongroom and
  the Vault emblem measure about nothing; Overclock is never taken.
- The player's ship in Club is wrecked about twice as often as the rivals
  around it (0.84–1.17 against 0.42–0.53): pace builds carry less armour.
- Sprints pay more Renown a race, and some contracts are easier in a sprint.
- With 36 parts a shop is thinner: Constellation (15 stars) fell from 44% to
  23% of seasons for the middle of Club; _two fours_ is nearly out of reach.
- The game open twice: a visit mid-season still saves over the store after
  the other gave its season up (last to save keeps the run). A reload during
  the dash lets it be flown again. A lost save is said only in the garage.
- Each load fetches the 3D stage for the home screen's turntable, even to
  Continue into the garage; not measured on a phone.
- A coach mark hides what is under it until dismissed; on a 320 px tall phone
  the contracts strip scrolls to the hull and league lines.
- Software GL cannot judge the momentum and vault rings in motion, the
  turntable with a preview up, frame rate or feel.
