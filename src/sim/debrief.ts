// The debrief: what a build did, read back off the film.
//
// The player does not drive. They build a ship and then watch it race, so the
// only way they learn anything is if the race *says* what the build was doing —
// which bend it was too fast for, how long the crew was spent, which part was
// along for the ride. Nothing here is new simulation. It is three readings of a
// race that has already been flown:
//
//   - **moments**: timed things that happened to a ship, for the radio. A
//     moment at tick T is worked out from frames at or before T and nothing
//     else, because the film is computed before it is watched and a callout
//     must not know how the lap ends.
//   - **a report**: one ship's numbers over the whole heat.
//   - **worth**: what each fitted part was worth, found by flying the heat
//     again without it. The sim is deterministic, so that is exact — not an
//     estimate, and not a model of the sim that could disagree with it.
//
// and then the **findings**, which are the handful of sentences a player can
// act on. Every one of them is made of numbers measured off the film it came
// from; the thresholds that decide which are worth saying live in `tuning.ts`.
//
// Pure like everything in `src/sim`. It reads a race and never changes one.

import type { AbilityId } from './ability';
import {
  leavePit,
  standings,
  startField,
  stepField,
  TRACK_OWNER,
  type Command,
  type Entrant,
  type FieldConfig,
  type FieldState,
} from './field';
import { crewShare, paceBelief, skillOf } from './flight';
import { burnerWear, isDrive, type ShipStats } from './race';
import { collectedBy } from './season';
import type { Frame, Segment } from './segment';
import { componentById, levelOf, resolveBuild, type Fitted } from './ship';
import {
  alongOf,
  bandIn,
  bendOn,
  effectOf,
  holdingSpeed,
  nextBendOn,
  routeOf,
  sampleOn,
  sectorOf,
  type Bend,
  type Route,
  type Sector,
  type Track,
} from './track';
import {
  ABILITY_WORKS,
  BOOST_SPEED,
  BOOST_WANTS_CLEAR,
  BRAKE_PER_HANDLING,
  BRAKE_PER_TICK,
  CONDITION_PER_DAMAGE,
  DARK_MATTER_VALUE,
  DEBRIEF_BEND_WINDOW,
  DEBRIEF_CHARGE_SHARE,
  DEBRIEF_CHARGE_WEIGHT,
  DEBRIEF_CLEAN_EXCURSIONS,
  DEBRIEF_CREDIT_WEIGHT,
  DEBRIEF_CREW_BACK,
  DEBRIEF_CREW_FLYING,
  DEBRIEF_CREW_SHARE,
  DEBRIEF_CREW_SPENT,
  DEBRIEF_HIT_WEIGHT,
  DEBRIEF_HOT_EXCESS,
  DEBRIEF_IDLE_WEIGHT,
  DEBRIEF_HELD_SHARE,
  DEBRIEF_LIFT_THROTTLE,
  DEBRIEF_LOSS_TICKS,
  DEBRIEF_MOST_FINDINGS,
  DEBRIEF_MOST_PARTS,
  DEBRIEF_PASS_MARGIN,
  DEBRIEF_PLACE_WEIGHT,
  DEBRIEF_PRAISE_WEIGHT,
  DEBRIEF_PUSH_WINDOW,
  DEBRIEF_SHIELDS_BACK,
  DEBRIEF_SOAK_WEIGHT,
  DEBRIEF_SOAK_WORTH,
  DEBRIEF_WIDE_BENDS,
  DEBRIEF_WORTH_TICKS,
  MIN_ROLLING_SPEED,
  PERFECT_WANTS_BENDS,
  PILOT_SIGHT,
  PILOT_SOFT,
  REPAIR_PER_TICK,
  SPEED_PER_THRUST,
  STAT_MAX,
  STAT_MIN,
  TICK_HZ,
  TRACK_HALF_WIDTH,
  TRACTOR_TOW,
  WALL_CLEAR,
} from './tuning';

// ---------------------------------------------------------------------------
// Words. A debrief is read, so the numbers are turned into text here and
// nowhere else — the screen lays a finding out, it does not compose one.
// ---------------------------------------------------------------------------

const secs = (ticks: number): string => `${(ticks / TICK_HZ).toFixed(1)}s`;
const percent = (share: number): string => `${Math.round(share * 100)}%`;
const times = (ratio: number): string => `${ratio.toFixed(2)}x`;
const ordinal = (place: number): string =>
  place === 1 ? '1st' : place === 2 ? '2nd' : place === 3 ? '3rd' : `${place}th`;
const count = (n: number, one: string, many = `${one}s`): string =>
  `${n} ${n === 1 ? one : many}`;
const credits = (n: number): string => count(Math.round(n), 'credit');

const ABILITY_NAME: Readonly<Record<AbilityId, string>> = {
  boost: 'Boost',
  'dark-boost': 'Dark boost',
  'three-bends': 'Perfect bends',
  missile: 'Missile',
  tractor: 'Tractor beam',
  mine: 'Mine',
};

/** The moment each ability is waiting for, in the words the design uses. */
const ABILITY_WAITS: Readonly<Record<AbilityId, string>> = {
  boost: `a straight with ${BOOST_WANTS_CLEAR} units of clear road`,
  'dark-boost': `a straight with ${BOOST_WANTS_CLEAR} units of clear road`,
  'three-bends': `${PERFECT_WANTS_BENDS} bends close together ahead`,
  missile: 'a rival within reach up the road',
  tractor: 'a rival within reach up the road',
  mine: 'somebody close behind',
};

/** A fitted part by the name the shop sells it under. */
function partName(item: Fitted | undefined): string {
  if (item === undefined) return 'A part';
  return `${componentById(item.componentId)?.name ?? item.componentId} L${item.level}`;
}

// What the race writes into `Frame.hit`. Matched here rather than exported from
// `race.ts` because they are prose the readout already shows; the three that
// are not a blow are told apart by how they begin.
const CAPTURED = 'captured';
const THROUGH_A_HOLE = 'through a black hole';
const A_TRACTOR_BEAM = 'a tractor beam';

/** Something reached the ship and did it harm. A capture and a slingshot are not that. */
const harmed = (frame: Frame): boolean =>
  frame.hit !== undefined &&
  !frame.hit.startsWith(CAPTURED) &&
  frame.hit !== THROUGH_A_HOLE;

/** Something shoved the ship sideways. A tractor beam takes speed, not the line. */
const shoved = (frame: Frame): boolean => harmed(frame) && frame.hit !== A_TRACTOR_BEAM;

/** Who a hit came from, as the tail of a sentence. */
function sender(frame: Frame, nameOf: (id: string) => string | undefined): string {
  if (frame.hitBy === undefined) return '';
  if (frame.hitBy === TRACK_OWNER) return ' left on the track';
  const name = nameOf(frame.hitBy);
  return name === undefined ? '' : ` from ${name}`;
}

// ---------------------------------------------------------------------------
// Reading a frame. The film holds where a ship was; what the road was doing
// there is the track's to say.
// ---------------------------------------------------------------------------

const clampStat = (value: number): number =>
  Math.min(STAT_MAX, Math.max(STAT_MIN, value));

/**
 * What a ship was worth at a frame: its build, less whatever was broken by
 * then. An undamaged ship is worth what it went to the line with, which is
 * most frames of most races and saves adding the build up again for each.
 */
const statsAt = (entrant: Entrant, parts: readonly number[]): ShipStats =>
  entrant.build === undefined || parts.every((condition) => condition >= 1)
    ? entrant.stats
    : resolveBuild(entrant.build, { parts });

interface Spot {
  readonly sector: Sector;
  readonly route: Route;
  readonly along: number;
  /** The radius of the road underfoot, or 0 on a straight. */
  readonly radius: number;
  /** The bend it is in, by the same test the race uses to say it is in one. */
  readonly bend: Bend | undefined;
}

function spotOf(track: Track, frame: Frame): Spot {
  const sector = sectorOf(track, frame.distance);
  const route = routeOf(sector, frame.route);
  const along = alongOf(track, sector, route, frame.distance);
  const radius = sampleOn(route, along).radius;
  const bend = radius > 0 ? bendOn(route, along) : undefined;
  return { sector, route, along, radius, bend };
}

/**
 * The fastest the road allowed a ship on one tick, worked out the way the race
 * works it out for the pilot: its top speed, the holding speed of the bend
 * underfoot, and the most it can carry toward the next bend it can see and
 * still brake for it.
 *
 * This is the ceiling *before* the pilot has its say. What the pilot believed
 * of it is this times `paceBelief`, and the gap between the two is how a ship
 * held back by whoever is flying it is told from one held back by its engine.
 */
function roadCeiling(
  track: Track,
  spot: Spot,
  pre: Frame,
  cur: Frame,
  stats: ShipStats,
  planned: readonly number[],
): number {
  // A worn crew no longer costs the ship its grip: what it costs is the
  // flying, which is `paceBelief`'s half of this and not the road's.
  const handling = clampStat(stats.handling);
  const effect = effectOf(bandIn(spot.route.bands, spot.along)?.properties);
  let ceiling =
    SPEED_PER_THRUST * (clampStat(stats.thrust) + stats.afterburn) +
    (cur.boosting ? BOOST_SPEED : 0) +
    (cur.towing ? TRACTOR_TOW : 0);
  if (spot.radius > 0) {
    ceiling = Math.min(ceiling, holdingSpeed(spot.radius, handling) * effect.grip);
  }

  // The next bend, looking past the end of this line into the sector after it,
  // on the line the ship planned there.
  let ahead = nextBendOn(spot.route, spot.along);
  if (ahead === undefined) {
    const after = track.sectors[(spot.sector.index + 1) % track.sectors.length] as Sector;
    const next = nextBendOn(routeOf(after, planned[after.index] ?? 0), 0);
    if (next !== undefined) {
      ahead = { bend: next.bend, gap: spot.route.length - spot.along + next.gap };
    }
  }
  const warning = Math.max(pre.speed, MIN_ROLLING_SPEED) * PILOT_SIGHT * effect.sight;
  if (ahead !== undefined && ahead.gap <= warning) {
    const brake = BRAKE_PER_TICK * (1 + (handling - 1) * BRAKE_PER_HANDLING);
    const limit = holdingSpeed(ahead.bend.radius, handling) * effect.grip;
    ceiling = Math.min(ceiling, Math.sqrt(limit * limit + 2 * brake * ahead.gap));
  }
  return ceiling;
}

const clampThrottle = (value: number): number => Math.min(1, Math.max(-1, value));

/**
 * Where a ship's lap ends in its film. A ship that crosses the line stops
 * there and its last frame is repeated until the field is in, so everything
 * below counts ticks 1 to `last` and ignores the rest.
 *
 * Found from the frames rather than from `segment.end`, because a moment may
 * not know anything the film has not shown yet.
 */
function finishOf(
  film: readonly Frame[],
  lapLength: number,
): { readonly last: number; readonly home: boolean } {
  for (let k = 0; k < film.length; k += 1) {
    if ((film[k] as Frame).distance >= lapLength) return { last: k, home: true };
  }
  return { last: film.length - 1, home: false };
}

interface Split {
  readonly sector: number;
  readonly enter: number;
  readonly exit: number;
}

/** Each sector a ship has completed, with the ticks it entered and left on. */
function splitsOf(film: readonly Frame[], track: Track): readonly Split[] {
  const { last, home } = finishOf(film, track.length);
  const sectors = track.sectors.length;
  const splits: Split[] = [];
  let at = 0;
  let enter = 0;
  for (let k = 1; k <= last; k += 1) {
    // Across the line the distance wraps and the frame says sector 0 again.
    const now = home && k === last ? sectors : (film[k] as Frame).sector;
    while (now > at) {
      splits.push({ sector: at, enter, exit: k });
      at += 1;
      enter = k;
    }
  }
  return splits;
}

// ---------------------------------------------------------------------------
// Excursions, and why. This is the cause the whole game rests on, so it is
// worked out once and both the radio and the report read it.
// ---------------------------------------------------------------------------

/**
 * Why a ship left the path.
 *
 * - `pushed`: a weapon or a fixture landed on it just before.
 * - `too-fast`: over the bend's holding speed. This one is the build.
 * - `crew`: inside the holding speed and off the path anyway, with the crew
 *   so worn that the autopilot was doing most of the flying. A worn crew does
 *   not cost a ship its grip any more; it costs it the pilot.
 * - `line`: inside the holding speed and off the path anyway, with whoever
 *   flies the ship still flying it. The bend could be held; it was not flown
 *   well.
 * - `straight`: nowhere near a bend.
 */
export type WideCause = 'pushed' | 'too-fast' | 'crew' | 'line' | 'straight';

interface Excursion {
  /** The tick it crossed the edge of the path. */
  readonly tick: number;
  /** The tick it was back, or undefined while it is still out. */
  end: number | undefined;
  readonly sector: number;
  readonly cause: WideCause;
  readonly radius: number | undefined;
  /** Its speed as a multiple of the bend's holding speed, worst so far. */
  readonly over: number | undefined;
  /** It was already over the holding speed when it arrived. */
  readonly arrived: boolean;
  /** Which bend, named by the tick it was entered on. */
  readonly bend: number | undefined;
  /** What landed, when it was pushed. */
  readonly what: string | undefined;
  readonly by: string | undefined;
}

/** The bend a ship is taking, or the one it took last. */
interface Taken {
  readonly key: string;
  readonly enter: number;
  readonly radius: number;
  /** It was over the holding speed on the tick it arrived. */
  readonly arrived: boolean;
  /** Its speed over the holding speed, worst so far. */
  over: number;
  /** How much of the flying was still the crew's, at its least. 1 with nobody aboard. */
  fresh: number;
  left: number | undefined;
}

/** A drop in a part's condition smaller than this is arithmetic, not a hit. */
const HIT_FLOOR = 1e-9;

/**
 * What each part would be on this tick had nothing hit the ship: cooked by
 * the burner if it is a drive part and the burner was lit, then patched by
 * the crew, in the order the race does both.
 *
 * A part below this was hit. A part merely below what it was a tick ago may
 * only have been cooked, which is the afterburner's price and not something a
 * shield would have stopped — and an afterburner lit for a whole lap would
 * otherwise be read as a thousand hits.
 */
function unhit(
  pre: Frame,
  cur: Frame,
  build: readonly Fitted[],
  stats: ShipStats,
): readonly number[] {
  const wear = cur.burning > 0 ? burnerWear(stats, cur.burning) : 0;
  const patch = REPAIR_PER_TICK * stats.repair;
  return pre.parts.map((condition, i) => {
    const item = build[i];
    const cooked =
      wear > 0 && item !== undefined && isDrive(item) ? condition - wear * condition : condition;
    return Math.min(1, Math.max(0, cooked) + patch);
  });
}

function excursionsOf(
  film: readonly Frame[],
  track: Track,
  entrant: Entrant,
): readonly Excursion[] {
  const { last } = finishOf(film, track.length);
  const hot = 1 + DEBRIEF_HOT_EXCESS;
  const found: Excursion[] = [];
  let taken: Taken | undefined;
  let open: Excursion | undefined;
  let blow: { tick: number; frame: Frame } | undefined;

  for (let k = 1; k <= last; k += 1) {
    // The race works a tick out from where the ship stood before it, so the
    // road is read at the frame before and the result at this one.
    const pre = film[k - 1] as Frame;
    const cur = film[k] as Frame;
    const spot = spotOf(track, pre);

    if (spot.bend !== undefined) {
      // The holding speed, worked out the way the race does: the handling left
      // after damage, and the grip of the road underfoot. The crew is not in
      // it. What a worn crew changes is who is flying, so that is what is
      // kept beside it: how much of the flying was still theirs, at its least.
      const now = statsAt(entrant, pre.parts);
      const handling = clampStat(now.handling);
      const grip = effectOf(bandIn(spot.route.bands, spot.along)?.properties).grip;
      const radius = spot.bend.radius;
      const over = cur.speed / (holdingSpeed(radius, handling) * grip);
      // Nobody aboard is not a worn crew: there was never a crew to wear.
      const fresh = now.pilot > now.autopilot ? crewShare(now.pilot, now.autopilot, pre.worn) : 1;
      const key = `${spot.sector.index}:${pre.route}:${Math.round(spot.bend.start)}`;
      if (taken === undefined || taken.key !== key) {
        taken = {
          key,
          enter: k,
          radius,
          arrived: over > hot,
          over,
          fresh,
          left: undefined,
        };
      } else {
        taken.over = Math.max(taken.over, over);
        taken.fresh = Math.min(taken.fresh, fresh);
        taken.left = undefined;
      }
    } else if (taken !== undefined && taken.left === undefined) {
      taken.left = k;
    }

    if (shoved(cur)) blow = { tick: k, frame: cur };

    if (cur.outside && !pre.outside) {
      const pushed = blow !== undefined && k - blow.tick <= DEBRIEF_PUSH_WINDOW;
      const near =
        taken !== undefined &&
        (taken.left === undefined || k - taken.left <= DEBRIEF_BEND_WINDOW)
          ? taken
          : undefined;
      let cause: WideCause = 'straight';
      if (pushed) cause = 'pushed';
      else if (near !== undefined) {
        cause =
          near.over > hot ? 'too-fast' : near.fresh < DEBRIEF_CREW_FLYING ? 'crew' : 'line';
      }
      open = {
        tick: k,
        end: undefined,
        sector: pre.sector,
        cause,
        radius: near?.radius,
        over: near?.over,
        arrived: near?.arrived ?? false,
        bend: near?.enter,
        what: pushed ? blow?.frame.hit : undefined,
        by: pushed ? blow?.frame.hitBy : undefined,
      };
      found.push(open);
    } else if (!cur.outside && pre.outside && open !== undefined) {
      open.end = k;
      open = undefined;
    }
  }
  return found;
}

/** A cause as the radio says it: short, with the numbers. */
function whyWide(
  excursion: Excursion,
  nameOf: (id: string) => string | undefined,
): string {
  const bend = `bend r${Math.round(excursion.radius ?? 0)}`;
  const over = times(excursion.over ?? 1);
  switch (excursion.cause) {
    case 'pushed': {
      const from =
        excursion.by === undefined || excursion.by === TRACK_OWNER
          ? undefined
          : nameOf(excursion.by);
      return `knocked off the line by ${excursion.what ?? 'a hit'}${from === undefined ? '' : ` from ${from}`}`;
    }
    case 'too-fast':
      return excursion.arrived
        ? `too fast for ${bend}: ${over} holding speed`
        : `ran over holding speed in ${bend}: ${over}`;
    case 'crew':
      return `crew too worn to fly ${bend}: off the line at ${over} holding speed`;
    case 'line':
      return `off the line in ${bend} at ${over} holding speed`;
    case 'straight':
      return 'drifted off the path on a straight';
  }
}

// ---------------------------------------------------------------------------
// Passes. On the road, within one lap — which is not the same as leading the
// heat, because the clock never resets and every lap restarts level.
// ---------------------------------------------------------------------------

interface Pass {
  readonly tick: number;
  readonly by: number;
  readonly of: number;
}

function passesOf(segment: Segment): readonly Pass[] {
  const passes: Pass[] = [];
  const ends = segment.frames.map((film) => finishOf(film, segment.lapLength).last);
  for (let a = 0; a < segment.frames.length; a += 1) {
    for (let b = a + 1; b < segment.frames.length; b += 1) {
      const first = segment.frames[a] as readonly Frame[];
      const second = segment.frames[b] as readonly Frame[];
      // A ship that is home is out of the race: nobody passes it afterwards.
      const until = Math.min(ends[a] ?? 0, ends[b] ?? 0);
      // Who is clear ahead. Nobody is off the line, so pulling away from the
      // start is not a pass; only taking a lead somebody else held is.
      let lead = 0;
      for (let k = 1; k <= until; k += 1) {
        const gap = (first[k] as Frame).distance - (second[k] as Frame).distance;
        const now = gap > DEBRIEF_PASS_MARGIN ? 1 : gap < -DEBRIEF_PASS_MARGIN ? -1 : 0;
        if (now === 0) continue;
        if (lead !== 0 && now !== lead) {
          passes.push(now > 0 ? { tick: k, by: a, of: b } : { tick: k, by: b, of: a });
        }
        lead = now;
      }
    }
  }
  return passes.sort((x, y) => x.tick - y.tick);
}

// ---------------------------------------------------------------------------
// Moments.
// ---------------------------------------------------------------------------

export type MomentKind =
  | 'wide'
  | 'wall'
  | 'recovered'
  | 'crew-spent'
  | 'crew-back'
  | 'shields-down'
  | 'shields-back'
  | 'part-hit'
  | 'fired'
  | 'hit'
  | 'boost'
  | 'overtake'
  | 'overtaken'
  | 'sector'
  | 'salvage'
  | 'charge-full';

/**
 * A timed thing that happened to one ship, for live radio and ticker callouts.
 *
 * `text` has no subject — "Ran wide", not "You ran wide" — so the screen can
 * put a name in front of it or not. `tick` counts from the start of the
 * segment, the same as an index into its frames.
 */
export interface Moment {
  readonly tick: number;
  /** Index into `segment.frames`, and into the entrants. */
  readonly ship: number;
  readonly kind: MomentKind;
  readonly tone: 'good' | 'bad' | 'info';
  readonly text: string;
  /** A short cause, e.g. `too fast for bend r42: 1.31x holding speed`. */
  readonly why?: string;
  /** The sector it happened in, counting from 0. */
  readonly sector?: number;
  /** The part concerned, as an index into the ship's build. */
  readonly part?: number;
  /** For a `wide` moment, which kind of cause it was. */
  readonly cause?: WideCause;
  /** For a `wide` moment at a bend: its radius, and the ship's speed over its holding speed. */
  readonly radius?: number;
  readonly over?: number;
}

/**
 * Everything that happened in a segment, to every ship, in the order it
 * happened.
 *
 * **Nothing here reads ahead.** A moment at tick T is derived from frames at or
 * before T, the track, and the entrants as they went to the line — never from
 * `segment.end`, which knows who won, and never from `segment.swings`, which
 * holds marks the film has not reached yet. Cut the film short at any tick and
 * the moments up to there are the same moments.
 *
 * And nothing is said twice: an excursion is one moment when it starts and one
 * when it ends, not one per tick.
 */
export function momentsOf(
  segment: Segment,
  track: Track,
  entrants: readonly Entrant[],
): readonly Moment[] {
  const nameOf = (id: string): string | undefined =>
    entrants.find((entrant) => entrant.id === id)?.name;
  const splits = segment.frames.map((film) => splitsOf(film, track));
  const moments: Moment[] = [];

  segment.frames.forEach((film, ship) => {
    const entrant = entrants[ship];
    if (entrant === undefined) return;
    const say = (moment: Omit<Moment, 'ship'>): void => {
      moments.push({ ...moment, ship });
    };
    const { last, home } = finishOf(film, track.length);
    const build = entrant.build ?? [];
    const armed = build.some((item) => levelOf(item)?.grants !== undefined);

    for (const excursion of excursionsOf(film, track, entrant)) {
      say({
        tick: excursion.tick,
        kind: 'wide',
        tone: 'bad',
        text: 'Ran wide',
        why: whyWide(excursion, nameOf),
        sector: excursion.sector,
        cause: excursion.cause,
        ...(excursion.radius === undefined ? {} : { radius: excursion.radius }),
        ...(excursion.over === undefined ? {} : { over: excursion.over }),
      });
      if (excursion.end !== undefined) {
        say({
          tick: excursion.end,
          kind: 'recovered',
          tone: 'good',
          text: 'Back on the path',
          why: `${secs(excursion.end - excursion.tick)} off it`,
          sector: (film[excursion.end] as Frame).sector,
        });
      }
    }

    for (const split of splits[ship] ?? []) {
      const took = split.exit - split.enter;
      // Only rivals already through it: the film has not shown the rest.
      let best: { ticks: number; name: string } | undefined;
      splits.forEach((theirs, other) => {
        if (other === ship) return;
        const same = theirs.find((s) => s.sector === split.sector);
        if (same === undefined || same.exit > split.exit) return;
        const ticks = same.exit - same.enter;
        if (best === undefined || ticks < best.ticks) {
          best = { ticks, name: entrants[other]?.name ?? 'a rival' };
        }
      });
      say({
        tick: split.exit,
        kind: 'sector',
        tone: best === undefined ? 'info' : took <= best.ticks ? 'good' : 'bad',
        text: `Sector ${split.sector + 1} in ${secs(took)}`,
        ...(best === undefined
          ? {}
          : {
              why:
                took <= best.ticks
                  ? 'quickest through it so far'
                  : `${secs(took - best.ticks)} slower than ${best.name}`,
            }),
        sector: split.sector,
      });
    }

    let touching = false;
    let spent = false;
    let down = false;
    let pocket = 0;

    for (let k = 1; k <= last; k += 1) {
      const pre = film[k - 1] as Frame;
      const cur = film[k] as Frame;

      // The wall. `onWall` goes up a little short of it, so the offset is what
      // says the ship actually got there.
      const reach = Math.abs(cur.offset);
      if (!touching && reach >= TRACK_HALF_WIDTH - 1e-9) {
        touching = true;
        say({
          tick: k,
          kind: 'wall',
          tone: 'bad',
          text: 'Hit the wall',
          sector: pre.sector,
        });
      } else if (touching && reach <= TRACK_HALF_WIDTH * WALL_CLEAR) {
        touching = false;
      }

      // Only a ship with a crew has one to be spent: empty seats wear too,
      // and nobody needs telling.
      if (!spent && cur.worn >= DEBRIEF_CREW_SPENT && entrant.stats.pilot > 0) {
        spent = true;
        say({
          tick: k,
          kind: 'crew-spent',
          tone: 'bad',
          text: 'Crew spent',
          why: `the autopilot has the ship: flown at ${percent(cur.flying)}`,
          sector: pre.sector,
        });
      } else if (spent && cur.worn <= DEBRIEF_CREW_BACK) {
        spent = false;
        say({
          tick: k,
          kind: 'crew-back',
          tone: 'good',
          text: 'Crew recovered',
          sector: pre.sector,
        });
      }

      const crossed = cur.outside && !pre.outside;
      const blow = harmed(cur) ? `${cur.hit ?? ''}${sender(cur, nameOf)}` : undefined;

      if (!down && cur.shields <= 0 && pre.shields > 0) {
        down = true;
        const cause =
          blow !== undefined
            ? `spent on ${blow}`
            : crossed
              ? 'spent on the ground off the path'
              : undefined;
        say({
          tick: k,
          kind: 'shields-down',
          tone: 'bad',
          text: 'Shields down',
          ...(cause === undefined ? {} : { why: cause }),
          sector: pre.sector,
        });
      } else if (down && cur.shields > 0) {
        const full = statsAt(entrant, cur.parts).shields;
        if (cur.shields >= full * DEBRIEF_SHIELDS_BACK) {
          down = false;
          say({
            tick: k,
            kind: 'shields-back',
            tone: 'good',
            text: 'Shields back',
            why: `${Math.round(cur.shields)} of ${Math.round(full)}`,
            sector: pre.sector,
          });
        }
      }

      // A hit that got through. One moment a hit, naming the part it cost most.
      // What an afterburner cooks off its own drive is not a hit, and is taken
      // out first: see `unhit`.
      let worst = -1;
      let lost = 0;
      let others = 0;
      const whole = unhit(pre, cur, build, statsAt(entrant, pre.parts));
      cur.parts.forEach((condition, i) => {
        const fell = Math.min(pre.parts[i] ?? condition, whole[i] ?? condition) - condition;
        if (fell <= HIT_FLOOR) return;
        others += 1;
        if (fell > lost) {
          lost = fell;
          worst = i;
        }
      });
      if (worst >= 0) {
        say({
          tick: k,
          kind: 'part-hit',
          tone: 'bad',
          text:
            `${partName(build[worst])} hit: ${percent(cur.parts[worst] ?? 0)} left` +
            (others > 1 ? `, and ${count(others - 1, 'more part')}` : ''),
          // Damage has three sources and this tick's frame says which: the
          // edge of the path, a hazard that reached the ship, or the road
          // itself. A weapon never damages — but it can throw a ship over the
          // edge, and then the edge does.
          why: crossed
            ? blow === undefined
              ? 'thrown off the path at speed'
              : `thrown off the path by ${blow}`
            : (blow ?? 'debris on the road'),
          sector: pre.sector,
          part: worst,
        });
      }

      if (cur.fired !== undefined) {
        const at = cur.firedAt === undefined ? undefined : nameOf(cur.firedAt);
        const boost = cur.fired === 'boost' || cur.fired === 'dark-boost';
        const text: Readonly<Record<AbilityId, string>> = {
          boost: 'Boost fired',
          'dark-boost': 'Dark boost fired, and left a black hole',
          'three-bends': 'Perfect-bend chain started',
          missile: at === undefined ? 'Missile away' : `Missile away at ${at}`,
          tractor: at === undefined ? 'Tractor beam on' : `Tractor beam on ${at}`,
          mine: 'Mine dropped',
        };
        say({
          tick: k,
          kind: boost ? 'boost' : 'fired',
          tone: 'good',
          text: text[cur.fired],
          sector: pre.sector,
        });
      }

      const gained = cur.salvage - pre.salvage;
      if (cur.hit !== undefined) {
        if (cur.hit.startsWith(CAPTURED)) {
          say({
            tick: k,
            kind: 'salvage',
            tone: 'good',
            text: `C${cur.hit.slice(1)}${sender(cur, nameOf)}`,
            why: `+${gained.toFixed(1)} salvage`,
            sector: pre.sector,
          });
        } else if (cur.hit === THROUGH_A_HOLE) {
          say({
            tick: k,
            kind: 'hit',
            tone: 'good',
            text: 'Slingshot through a black hole',
            sector: pre.sector,
          });
        } else {
          say({
            tick: k,
            kind: 'hit',
            tone: 'bad',
            text: `Hit by ${blow ?? cur.hit}`,
            sector: pre.sector,
          });
          if (gained > 0) {
            say({
              tick: k,
              kind: 'salvage',
              tone: 'good',
              text: `Kept ${gained.toFixed(1)} salvage from it`,
              sector: pre.sector,
            });
          }
        }
      } else if (gained > 0) {
        // A pocket pays by the tick. It is one moment, said on the way out.
        pocket += gained;
      }
      // Said when the pocket is behind it, or the lap is — but not merely
      // because the film stops here, which is not something that happened.
      if (pocket > 0 && (gained <= 0 || cur.hit !== undefined || (home && k === last))) {
        say({
          tick: k,
          kind: 'salvage',
          tone: 'good',
          text: `Pocket flown: +${pocket.toFixed(1)} salvage`,
          sector: pre.sector,
        });
        pocket = 0;
      }

      const dark = cur.darkMatter - pre.darkMatter;
      if (dark > 0) {
        say({
          tick: k,
          kind: 'salvage',
          tone: 'good',
          text: `Gathered ${Math.round(dark)} dark matter`,
          why:
            statsAt(entrant, cur.parts).collects >= 3
              ? `worth ${credits(dark * DARK_MATTER_VALUE)}`
              : 'fuel only: a level 3 collector cashes it in',
          sector: pre.sector,
        });
      }

      // A ship with nothing to spend charge on is full all race, and saying so
      // would be noise. One that has an ability and is full has not found its
      // moment yet, which is worth a word.
      if (armed && cur.charge >= 1 && pre.charge < 1) {
        const working = build
          .map((item, i) =>
            (cur.parts[i] ?? 1) >= ABILITY_WORKS ? levelOf(item)?.grants : undefined,
          )
          .filter((id): id is AbilityId => id !== undefined);
        say({
          tick: k,
          kind: 'charge-full',
          tone: 'info',
          text: 'Charge full',
          why:
            working.length === 0
              ? 'nothing aboard is whole enough to spend it'
              : `waiting for ${working.map((id) => ABILITY_WAITS[id]).join(', or ')}`,
          sector: pre.sector,
        });
      }
    }
  });

  for (const pass of passesOf(segment)) {
    const by = entrants[pass.by]?.name ?? 'a rival';
    const of = entrants[pass.of]?.name ?? 'a rival';
    const sector = (segment.frames[pass.by]?.[pass.tick] as Frame).sector;
    moments.push({
      tick: pass.tick,
      ship: pass.by,
      kind: 'overtake',
      tone: 'good',
      text: `Passed ${of} on the road`,
      sector,
    });
    moments.push({
      tick: pass.tick,
      ship: pass.of,
      kind: 'overtaken',
      tone: 'bad',
      text: `Passed by ${by} on the road`,
      sector,
    });
  }

  // Sorted by when, then by whom; a stable sort keeps one ship's own moments
  // on a tick in the order they were worked out.
  return moments.sort((a, b) => a.tick - b.tick || a.ship - b.ship);
}

// ---------------------------------------------------------------------------
// The report.
// ---------------------------------------------------------------------------

/** Numbers for one ship over a whole heat: every lap handed in, added up. */
export interface ShipReport {
  /** Index into the field, the same one `segment.frames` uses. */
  readonly ship: number;
  readonly id: string;
  readonly name: string;
  readonly place: number;
  readonly totalTicks: number;
  readonly lapTicks: readonly number[];
  /** `[lap][sector]`, in ticks. */
  readonly sectorTicks: readonly (readonly number[])[];
  readonly topSpeed: number;
  readonly meanSpeed: number;

  /** Ticks spent on straights and in bends, which add up to `totalTicks`. */
  readonly straightTicks: number;
  readonly bendTicks: number;
  /** Mean speed over the straight ticks alone. */
  readonly straightSpeed: number;

  /** Times it crossed the edge of the path, and the ticks it spent out there. */
  readonly excursions: number;
  readonly ticksOutside: number;
  /** Those excursions by cause. They add up to `excursions`. */
  readonly wide: Readonly<Record<WideCause, number>>;
  /** Bends entered, and how many of them it ran wide at. */
  readonly bends: number;
  readonly bendsWide: number;
  /** The worst multiple of a bend's holding speed it ran wide at, or 0 if it never did. */
  readonly worstOver: number;
  readonly wallHits: number;

  /**
   * Ticks the ship was held back by its own pilot: on the path, asking for
   * less throttle than the road allowed because it believed the road slower
   * than it was. Only a ship flown perfectly never is.
   */
  readonly ticksLifting: number;
  /**
   * What that gave away, in ticks: over those ticks, the share of the speed
   * the road allowed that the ship was not carrying. An estimate, and the only
   * one in the report — the rest is counted.
   */
  readonly liftCost: number;
  /** The part of `liftCost` given away in bends rather than on straights. */
  readonly liftCostBends: number;
  /** Ticks the crew was at or past `DEBRIEF_CREW_SPENT`. */
  readonly crewSpentTicks: number;
  readonly wornPeak: number;
  readonly wornMean: number;
  /** How well it was flown, 0 to 1, averaged over the ticks it was racing. */
  readonly flyingMean: number;

  /** Damage the shields took instead of the ship. */
  readonly shieldSoaked: number;
  /** Ticks with the shields empty. Zero for a ship that fitted none. */
  readonly shieldsDownTicks: number;
  /** Damage that got through to parts, and how many separate hits it came in. */
  readonly damageTaken: number;
  readonly partHits: number;
  /** The lowest condition each part reached, in build order. */
  readonly partLow: readonly number[];

  /** Ticks sat on a full charge with an ability aboard and nothing firing. */
  readonly chargeFullTicks: number;
  readonly fires: Partial<Record<AbilityId, number>>;
  /** Weapons and fixtures that landed on it, and that it landed on others. */
  readonly hitsTaken: number;
  readonly hitsDealt: number;

  /** Gathered over every lap. */
  readonly salvage: number;
  readonly darkMatter: number;
  /** Credits the heat pays for collecting, as the season counts them. */
  readonly collected: number;

  /** Passes on the road, within a lap. */
  readonly overtakesMade: number;
  readonly overtakesLost: number;
}

/**
 * One ship's heat, in numbers. Hand it every segment of the heat in order.
 *
 * Unlike a moment this is read after the race, so it may use where the
 * segment ended.
 */
export function reportOf(
  segments: readonly Segment[],
  ship: number,
  track: Track,
): ShipReport {
  const final = segments[segments.length - 1];
  const standing = final?.end.ships[ship];
  const entrant = standing?.entrant;
  const build = entrant?.build ?? [];

  let racing = 0;
  let speedSum = 0;
  let topSpeed = 0;
  let straightTicks = 0;
  let bendTicks = 0;
  let straightSum = 0;
  let excursions = 0;
  let ticksOutside = 0;
  const wide: Record<WideCause, number> = {
    pushed: 0,
    'too-fast': 0,
    crew: 0,
    line: 0,
    straight: 0,
  };
  let bends = 0;
  let bendsWide = 0;
  let worstOver = 0;
  let wallHits = 0;
  let ticksLifting = 0;
  let liftCost = 0;
  let liftCostBends = 0;
  let crewSpentTicks = 0;
  let wornPeak = 0;
  let wornSum = 0;
  let flyingSum = 0;
  let shieldSoaked = 0;
  let shieldsDownTicks = 0;
  let damageTaken = 0;
  let partHits = 0;
  const partLow = build.map(() => 1);
  let chargeFullTicks = 0;
  const fires: Partial<Record<AbilityId, number>> = {};
  let hitsTaken = 0;
  let hitsDealt = 0;
  let salvage = 0;
  let darkMatter = 0;
  let overtakesMade = 0;
  let overtakesLost = 0;
  const sectorTicks: number[][] = [];

  for (const segment of segments) {
    const film = segment.frames[ship];
    const flown = segment.end.ships[ship];
    if (film === undefined || flown === undefined) continue;
    const { last } = finishOf(film, track.length);
    const flier = flown.entrant;
    const fitted = flier.build ?? [];
    // A part is followed by the id it was bought under, so a build changed at
    // the pit stop still reports each part against the one it is now.
    const slot = fitted.map((item) => build.findIndex((mine) => mine.uid === item.uid));
    const armed = fitted.some((item) => levelOf(item)?.grants !== undefined);
    const shielded = flier.stats.shields > 0;

    const row = track.sectors.map(() => 0);
    for (const split of splitsOf(film, track))
      row[split.sector] = split.exit - split.enter;
    sectorTicks.push(row);

    const out = excursionsOf(film, track, flier);
    excursions += out.length;
    // A bend is only blamed for an excursion it caused: a ship shoved wide in
    // the middle of one was not thrown by it.
    const thrown = new Set<number>();
    for (const excursion of out) {
      wide[excursion.cause] += 1;
      if (excursion.cause === 'pushed' || excursion.cause === 'straight') continue;
      if (excursion.bend !== undefined) thrown.add(excursion.bend);
      if (excursion.cause !== 'line')
        worstOver = Math.max(worstOver, excursion.over ?? 0);
    }
    bendsWide += thrown.size;

    let touching = false;
    let bendKey: string | undefined;

    for (let k = 1; k <= last; k += 1) {
      const pre = film[k - 1] as Frame;
      const cur = film[k] as Frame;
      const spot = spotOf(track, pre);

      racing += 1;
      speedSum += cur.speed;
      topSpeed = Math.max(topSpeed, cur.speed);

      if (spot.bend !== undefined) {
        bendTicks += 1;
        const key = `${spot.sector.index}:${pre.route}:${Math.round(spot.bend.start)}`;
        if (key !== bendKey) bends += 1;
        bendKey = key;
      } else {
        straightTicks += 1;
        straightSum += cur.speed;
      }

      // Held back. The pilot's throttle is a closed form of its speed and the
      // ceiling it believes in, so what it asked for and what it would have
      // asked for had it believed the road are both known exactly. Only on the
      // path: off it, a ship is slow because it is getting back.
      if (!pre.outside && !cur.outside) {
        const stats = statsAt(flier, pre.parts);
        // A chained bend is flown perfectly, which is what the chain buys.
        const chained = pre.perfect > 0 || cur.fired === 'three-bends';
        // Whoever flew this tick: the crew, or the autopilot under them.
        const belief = chained ? 1 : paceBelief(cur.wanderPace, skillOf(cur.flying).pace);
        if (belief < 1) {
          const ceiling = roadCeiling(track, spot, pre, cur, stats, flown.routes);
          const could = clampThrottle((ceiling - pre.speed) / PILOT_SOFT);
          const asked = clampThrottle((ceiling * belief - pre.speed) / PILOT_SOFT);
          if (could - asked > DEBRIEF_LIFT_THROTTLE) {
            const given = Math.max(0, 1 - cur.speed / ceiling);
            ticksLifting += 1;
            liftCost += given;
            if (spot.bend !== undefined) liftCostBends += given;
          }
        }
      }

      if (cur.outside) ticksOutside += 1;
      const reach = Math.abs(cur.offset);
      if (!touching && reach >= TRACK_HALF_WIDTH - 1e-9) {
        touching = true;
        wallHits += 1;
      } else if (touching && reach <= TRACK_HALF_WIDTH * WALL_CLEAR) {
        touching = false;
      }

      if (cur.worn >= DEBRIEF_CREW_SPENT && flier.stats.pilot > 0) crewSpentTicks += 1;
      wornPeak = Math.max(wornPeak, cur.worn);
      wornSum += cur.worn;
      flyingSum += cur.flying;

      // Shields only ever fall by what they soaked: they regrow in a tick
      // where nothing reached the ship, and never in one where something did.
      shieldSoaked += Math.max(0, pre.shields - cur.shields);
      if (shielded && cur.shields <= 0) shieldsDownTicks += 1;

      // Damage, read back off the parts. The burner cooks and the crew patches
      // before the hit lands, so both are worked forward to get what the part
      // would have been, and the hit is what is missing from that.
      const whole = unhit(pre, cur, fitted, statsAt(flier, pre.parts));
      const struck = (condition: number, i: number): boolean =>
        condition < Math.min(pre.parts[i] ?? condition, whole[i] ?? condition) - HIT_FLOOR;
      if (cur.parts.some(struck)) {
        partHits += 1;
        cur.parts.forEach((condition, i) => {
          if (struck(condition, i)) {
            damageTaken += ((whole[i] ?? condition) - condition) / CONDITION_PER_DAMAGE;
          }
        });
      }
      cur.parts.forEach((condition, i) => {
        const mine = slot[i] ?? -1;
        if (mine >= 0) partLow[mine] = Math.min(partLow[mine] ?? 1, condition);
      });

      if (armed && cur.charge >= 1) chargeFullTicks += 1;
      if (cur.fired !== undefined) fires[cur.fired] = (fires[cur.fired] ?? 0) + 1;
      if (harmed(cur)) hitsTaken += 1;
    }

    segment.frames.forEach((theirs, other) => {
      if (other === ship) return;
      const until = finishOf(theirs, track.length).last;
      for (let k = 1; k <= until; k += 1) {
        const frame = theirs[k] as Frame;
        if (harmed(frame) && frame.hitBy === flier.id) hitsDealt += 1;
      }
    });

    for (const pass of passesOf(segment)) {
      if (pass.by === ship) overtakesMade += 1;
      if (pass.of === ship) overtakesLost += 1;
    }

    // What a ship banked is reset at every pit stop, so each lap's last frame
    // is that lap's haul.
    salvage += (film[last] as Frame).salvage;
    darkMatter += (film[last] as Frame).darkMatter;
  }

  const place =
    final === undefined
      ? 0
      : (standings(final.end).find((row) => row.ship === standing)?.place ?? 0);

  return {
    ship,
    id: entrant?.id ?? '',
    name: entrant?.name ?? '',
    place,
    totalTicks: standing?.totalTicks ?? 0,
    lapTicks: standing?.lapTicks ?? [],
    sectorTicks,
    topSpeed,
    meanSpeed: racing === 0 ? 0 : speedSum / racing,
    straightTicks,
    bendTicks,
    straightSpeed: straightTicks === 0 ? 0 : straightSum / straightTicks,
    excursions,
    ticksOutside,
    wide,
    bends,
    bendsWide,
    worstOver,
    wallHits,
    ticksLifting,
    liftCost,
    liftCostBends,
    crewSpentTicks,
    wornPeak,
    wornMean: racing === 0 ? 0 : wornSum / racing,
    flyingMean: racing === 0 ? 0 : flyingSum / racing,
    shieldSoaked,
    shieldsDownTicks,
    damageTaken,
    partHits,
    partLow,
    chargeFullTicks,
    fires,
    hitsTaken,
    hitsDealt,
    salvage,
    darkMatter,
    collected:
      standing === undefined ? 0 : collectedBy(standing.state, standing.entrant.stats),
    overtakesMade,
    overtakesLost,
  };
}

// ---------------------------------------------------------------------------
// Worth.
// ---------------------------------------------------------------------------

/** How long a lap is allowed to run before we call it stuck. As `recordSegment` has it. */
const RUNAWAY = 40000;

/** The orders one entrant gives for one lap. */
export type OrdersFor = (entrant: Entrant, lap: number) => Command;

/**
 * Fly a whole heat with nobody watching and hand back the field as it
 * finished. The same loop `resolveHeat` runs, with the orders passed in so the
 * player's can be replayed alongside the rivals'.
 */
export function flyHeat(
  entrants: readonly Entrant[],
  config: FieldConfig,
  ordersFor: OrdersFor,
): FieldState {
  const orders = (lap: number): Command[] =>
    entrants.map((entrant) => ordersFor(entrant, lap));

  let field = startField(entrants, orders(0), config.track);
  for (let lap = 0; lap < config.laps; lap += 1) {
    for (let i = 0; i < RUNAWAY && field.phase === 'racing'; i += 1) {
      field = stepField(field, config);
    }
    if (field.phase === 'pit')
      field = leavePit(field, orders(field.lap + 1), config.track);
  }
  return field;
}

/**
 * What one fitted part was worth over the heat, found by flying the heat again
 * without it. The sim is deterministic, so this is exact rather than an
 * estimate.
 */
export interface PartWorth {
  /** Index into the player's build. */
  readonly index: number;
  readonly uid: string;
  readonly componentId: string;
  readonly level: number;
  /** Ticks the player would have lost without it. Negative: the part cost time. */
  readonly ticks: number;
  /** Finishing places it was worth: the place without it, minus the place with. */
  readonly places: number;
  /** The place the player finishes without it. */
  readonly placeWithout: number;
  /** Credits collected with it, minus without — salvage and dark matter. */
  readonly collected: number;
  /** Nothing at all changed without it: every ship's time, and what each collected. */
  readonly idle: boolean;
}

/** One ship's finish, cut down to what worth compares. */
interface Result {
  readonly ticks: number;
  readonly place: number;
  readonly collected: number;
}

function resultsOf(field: FieldState): readonly Result[] {
  const order = standings(field);
  return field.ships.map((ship) => ({
    ticks: ship.totalTicks,
    place: order.find((row) => row.ship === ship)?.place ?? 0,
    collected: collectedBy(ship.state, ship.entrant.stats),
  }));
}

function worthAgainst(
  baseline: readonly Result[],
  entrants: readonly Entrant[],
  config: FieldConfig,
  ordersFor: OrdersFor,
  playerId: string,
): readonly PartWorth[] {
  const me = entrants.findIndex((entrant) => entrant.id === playerId);
  const player = entrants[me];
  const mine = baseline[me];
  if (player === undefined || mine === undefined) return [];
  const build = player.build ?? [];

  return build.map((item, index) => {
    const without = build.filter((_, i) => i !== index);
    // The ship as the garage would hand it over with that part left on the shelf.
    const stripped: Entrant = { ...player, build: without, stats: resolveBuild(without) };
    const field = flyHeat(
      entrants.map((entrant, i) => (i === me ? stripped : entrant)),
      config,
      ordersFor,
    );
    const results = resultsOf(field);
    const theirs = results[me] as Result;
    return {
      index,
      uid: item.uid,
      componentId: item.componentId,
      level: item.level,
      ticks: theirs.ticks - mine.ticks,
      places: theirs.place - mine.place,
      placeWithout: theirs.place,
      collected: mine.collected - theirs.collected,
      idle: results.every(
        (result, i) =>
          result.ticks === baseline[i]?.ticks &&
          result.collected === baseline[i]?.collected,
      ),
    };
  });
}

/**
 * What each part the player fitted was worth: one heat flown as it was, and one
 * more for each part with that part left off.
 *
 * `entrants` are the ships as they went to the line and `ordersFor` is what
 * each was told before each lap — the same two things the heat itself was run
 * from, so the first of those flights *is* the heat. A build changed at the pit
 * stop is the one case it is not: this flies one build for the whole heat.
 */
export function worthOf(
  entrants: readonly Entrant[],
  config: FieldConfig,
  ordersFor: OrdersFor,
  playerId: string,
): readonly PartWorth[] {
  const baseline = resultsOf(flyHeat(entrants, config, ordersFor));
  return worthAgainst(baseline, entrants, config, ordersFor, playerId);
}

// ---------------------------------------------------------------------------
// Findings.
// ---------------------------------------------------------------------------

export type Reach =
  'thrust' | 'handling' | 'shields' | 'crew' | 'navigation' | 'weapons' | 'collection';

/** One thing the heat said about the build, in a sentence the player can act on. */
export interface Finding {
  /** `working` and `costing` are what it sounds like; `idle` is a part along for the ride. */
  readonly tone: 'working' | 'costing' | 'idle' | 'tip';
  /** Plain words, about forty characters. */
  readonly title: string;
  /** One or two sentences, with the numbers. */
  readonly detail: string;
  /** What to reach for in the shop. */
  readonly reach?: Reach;
  /** The part it is about, as an index into the player's build. */
  readonly part?: number;
  /** The ticks at stake, where the finding is a number of them. */
  readonly ticks?: number;
  /** What the list is sorted by, biggest first. */
  readonly weight: number;
}

export interface SectorPace {
  readonly sector: number;
  /** The player's best time through it, in ticks. */
  readonly mine: number;
  /** The fastest rival's best, and whose it was. The player's own when it raced alone. */
  readonly best: number;
  readonly bestBy: string;
  readonly bestByName: string;
}

export interface Debrief {
  readonly player: ShipReport;
  readonly field: readonly ShipReport[];
  readonly worth: readonly PartWorth[];
  /** Most important first, and at most `DEBRIEF_MOST_FINDINGS` of them. */
  readonly findings: readonly Finding[];
  /** Sector by sector, so a readout can say where the time goes. */
  readonly sectors: readonly SectorPace[];
  /**
   * The heat flown again came out exactly as the film did, so `worth` is
   * measured against the race the player watched. False when it did not — a
   * build changed at the pit stop, or orders that were not the ones flown — and
   * `worth` is then about the heat these entrants *would* have flown.
   */
  readonly replayed: boolean;
}

/** The longest run of road with no bend on it, on the lines a ship planned. */
function longestClear(track: Track, planned: readonly number[]): number {
  const bends: { start: number; end: number }[] = [];
  let lap = 0;
  for (const sector of track.sectors) {
    const route = routeOf(sector, planned[sector.index] ?? 0);
    for (const bend of route.bends) {
      bends.push({ start: lap + bend.start, end: lap + bend.end });
    }
    lap += route.length;
  }
  if (bends.length === 0) return lap;
  let longest = 0;
  bends.forEach((bend, i) => {
    const next = bends[(i + 1) % bends.length] as { start: number; end: number };
    // The last bend's straight runs across the line into the first.
    const gap =
      i + 1 < bends.length ? next.start - bend.end : lap - bend.end + next.start;
    longest = Math.max(longest, gap);
  });
  return longest;
}

/** Why taking a part off changed nothing, as far as the film can say. */
function idleBecause(
  item: Fitted,
  build: readonly Fitted[],
  report: ShipReport,
  track: Track,
  planned: readonly number[],
): string {
  const component = componentById(item.componentId);
  const level = levelOf(item);
  let because = 'every ship finishes on the same tick without it';

  if (component?.category === 'shields' && report.shieldSoaked === 0) {
    const reasons: string[] = [];
    if (report.excursions === 0) reasons.push('you never left the path');
    if (report.hitsTaken === 0) reasons.push('nothing was landed on you');
    if (reasons.length > 0) because = reasons.join(' and ');
  } else if (level?.grants !== undefined && (report.fires[level.grants] ?? 0) === 0) {
    because = `it never fired: it wants ${waitsFor(level.grants, track, planned)}`;
  } else if (
    component?.category === 'crew' &&
    build.filter((other) => componentById(other.componentId)?.category === 'crew')
      .length > 1
  ) {
    because = 'only the best crew aboard flies the ship';
  }

  const shop =
    level?.upgradeDiscount !== undefined || level?.slotDiscount !== undefined
      ? ' Its discount in the shop is separate, and still yours.'
      : '';
  return `Removing it changes nothing: ${because}.${shop}`;
}

/** What an ability is waiting for, and how short of it this track is when it is. */
function waitsFor(id: AbilityId, track: Track, planned: readonly number[]): string {
  if (id === 'boost' || id === 'dark-boost') {
    const longest = Math.round(longestClear(track, planned));
    if (longest < BOOST_WANTS_CLEAR) {
      return `${ABILITY_WAITS[id]}, and the longest straight on your line is ${longest}`;
    }
  }
  return ABILITY_WAITS[id];
}

function findingsOf(
  player: ShipReport,
  field: readonly ShipReport[],
  worth: readonly PartWorth[],
  entrant: Entrant,
  entrants: readonly Entrant[],
  track: Track,
  planned: readonly number[],
): readonly Finding[] {
  const findings: Finding[] = [];
  const total = Math.max(1, player.totalTicks);
  const build = entrant.build ?? [];
  const stats = entrant.stats;
  const winner = field.find((report) => report.place === 1);
  const beaten = winner !== undefined && winner.ship !== player.ship;
  const ahead = beaten ? entrants[winner.ship]?.stats : undefined;

  // Who flew it, and so what to say when the flying is what it was short of.
  // Nobody; a crew that had handed most of the lap to the autopilot (flown,
  // on average, nearer the system's grade than their own); or a crew that was
  // simply not good enough.
  const crewed = stats.pilot > stats.autopilot;
  const handedOver = crewed && player.flyingMean < (stats.pilot + stats.autopilot) / 2;
  const pilotFix = !crewed
    ? stats.pilot > 0
      ? 'The navigation system outflies this crew. A better crew.'
      : 'Nobody is flying it but the autopilot. Hire a crew.'
    : handedOver
      ? 'The crew wore out and the autopilot had the ship. A tougher crew, inertia dampeners, or a better navigation system under them.'
      : 'A better crew.';

  // --- The bends. Three different causes go wide, and each wants a different
  // part, so they are counted apart and said apart.
  const tooFast = player.wide['too-fast'];
  const atBends = tooFast + player.wide.crew + player.wide.line;
  const mostly =
    atBends < DEBRIEF_WIDE_BENDS
      ? undefined
      : tooFast >= player.wide.crew && tooFast >= player.wide.line
        ? 'too-fast'
        : player.wide.crew >= player.wide.line
          ? 'crew'
          : 'line';
  if (mostly === 'too-fast') {
    findings.push({
      tone: 'costing',
      title: `Ran wide at ${count(player.bendsWide, 'bend')}`,
      detail:
        `Up to ${times(player.worstOver)} holding speed, and ${secs(player.ticksOutside)} off the path` +
        ` over ${count(player.excursions, 'excursion')}. ` +
        'More handling holds them; a better pilot brakes for them in time.',
      reach: 'handling',
      ticks: player.ticksOutside,
      weight: player.ticksOutside,
    });
  } else if (mostly === 'line') {
    findings.push({
      tone: 'costing',
      title: `Slid wide at ${count(player.wide.line, 'bend')} it could hold`,
      detail:
        `Inside the holding speed each time and off the path anyway; ${secs(player.ticksOutside)} off it` +
        ` in all. The ship had the grip and misread the line. ${pilotFix}`,
      reach: 'crew',
      ticks: player.ticksOutside,
      weight: player.ticksOutside,
    });
  }

  // --- The crew.
  const spentShare = player.crewSpentTicks / total;
  if (spentShare >= DEBRIEF_CREW_SHARE || mostly === 'crew') {
    findings.push({
      tone: 'costing',
      title:
        spentShare >= DEBRIEF_CREW_SHARE
          ? `Crew spent for ${percent(spentShare)} of the heat`
          : `Crew too worn to fly ${count(player.wide.crew, 'bend')}`,
      detail:
        `A spent crew hands the ship to the autopilot, which flies at ${percent(stats.autopilot)} ` +
        `against their ${percent(stats.pilot)}, and this one averaged ` +
        `${percent(player.wornMean)} of the way there` +
        (player.wide.crew > 0
          ? `; ${count(player.wide.crew, 'excursion')} came inside the holding speed with the crew too worn to fly the line.`
          : '.') +
        ' A tougher crew, inertia dampeners, or a better navigation system under them.',
      reach: 'crew',
      ticks: player.crewSpentTicks,
      // What a spent crew gives up is the gap between their grade and the
      // autopilot's, for as long as they are spent.
      weight:
        player.crewSpentTicks * Math.max(0, stats.pilot - stats.autopilot) +
        player.wide.crew * DEBRIEF_HIT_WEIGHT,
    });
  }

  // --- Where the time went against the ship that won. Time on the straights
  // and time in the bends add up to the whole gap. Each is said only when it is
  // real, and each is put down to whichever of three things the numbers
  // support: the pilot holding the ship back, the stat it was short of, or
  // — when it was short of neither — how it was flown.
  if (beaten && ahead !== undefined) {
    const outflown = player.flyingMean < winner.flyingMean;
    const flown =
      `What ${winner.name} has is the pilot: flown at ${percent(winner.flyingMean)} over the heat ` +
      `against ${percent(player.flyingMean)}. ${pilotFix}`;
    // What flying under the speed the road allowed gave away, said against the
    // loss it is being offered as the reason for — which it can exceed, when
    // the ship made some of it back elsewhere.
    const gaveAway = (cost: number, loss: number, where: string): string =>
      `Flying under the speed the ${where} allowed gave away about ${secs(cost)} there` +
      `${cost >= loss ? ', which is the whole of it and more' : ''}. ${pilotFix}`;
    const sorry: string[] = [];
    if (spentShare >= DEBRIEF_CREW_SHARE) {
      sorry.push(`the crew was spent for ${percent(spentShare)} of the heat`);
    }
    if (player.excursions > 0) {
      sorry.push(`it left the path ${count(player.excursions, 'time')}`);
    }
    const otherwise =
      sorry.length === 0 ? '' : ` What the film does show: ${sorry.join(', and ')}.`;

    const onStraights = player.straightTicks - winner.straightTicks;
    if (onStraights >= DEBRIEF_LOSS_TICKS) {
      const mine = player.liftCost - player.liftCostBends;
      const held =
        mine - (winner.liftCost - winner.liftCostBends) >=
        onStraights * DEBRIEF_HELD_SHARE;
      const outgunned = stats.thrust < ahead.thrust;
      const thrust = `thrust ${stats.thrust.toFixed(2)} against ${ahead.thrust.toFixed(2)}`;
      const reach: Reach | undefined = held
        ? 'crew'
        : outgunned
          ? 'thrust'
          : outflown
            ? 'crew'
            : undefined;
      findings.push({
        tone: 'costing',
        title: `Lost ${secs(onStraights)} on the straights`,
        detail:
          `Averaged ${player.straightSpeed.toFixed(2)} a tick there against ${winner.name}'s ` +
          `${winner.straightSpeed.toFixed(2)}. ` +
          (held
            ? gaveAway(mine, onStraights, 'road')
            : outgunned
              ? `It is outgunned: ${thrust}. More thrust.`
              : outflown
                ? `Not for want of thrust (${thrust}). ${flown}`
                : `Not for want of thrust (${thrust}) or of a pilot.${otherwise}`),
        ...(reach === undefined ? {} : { reach }),
        ticks: onStraights,
        weight: onStraights,
      });
    }

    const inBends = player.bendTicks - winner.bendTicks;
    if (inBends >= DEBRIEF_LOSS_TICKS) {
      const held =
        player.liftCostBends - winner.liftCostBends >= inBends * DEBRIEF_HELD_SHARE;
      const outgripped = stats.handling < ahead.handling;
      const handling = `handling ${stats.handling.toFixed(2)} against ${ahead.handling.toFixed(2)}`;
      const reach: Reach | undefined = held
        ? 'crew'
        : outgripped
          ? 'handling'
          : outflown
            ? 'crew'
            : undefined;
      findings.push({
        tone: 'costing',
        title: `Lost ${secs(inBends)} in the bends`,
        detail:
          `Spent ${secs(player.bendTicks)} in them against ${winner.name}'s ${secs(winner.bendTicks)}. ` +
          (held
            ? gaveAway(player.liftCostBends, inBends, 'bends')
            : outgripped
              ? `It is outgripped: ${handling}. More handling.`
              : outflown
                ? `Not for want of handling (${handling}). ${flown}`
                : `Not for want of handling (${handling}) or of a pilot.${otherwise}`),
        ...(reach === undefined ? {} : { reach }),
        ticks: inBends,
        weight: inBends,
      });
    }
  } else if (winner !== undefined && field.length > 1) {
    const second = field.find((report) => report.place === 2);
    if (second !== undefined) {
      const onStraights = second.straightTicks - player.straightTicks;
      const inBends = second.bendTicks - player.bendTicks;
      findings.push({
        tone: 'working',
        title: `Won by ${secs(second.totalTicks - player.totalTicks)}`,
        detail:
          `Against ${second.name}: ${secs(Math.abs(onStraights))} ${onStraights >= 0 ? 'gained' : 'lost'} ` +
          `on the straights and ${secs(Math.abs(inBends))} ${inBends >= 0 ? 'gained' : 'lost'} in the bends.`,
        ticks: second.totalTicks - player.totalTicks,
        weight: DEBRIEF_PRAISE_WEIGHT * 2,
      });
    }
  }

  // --- Held back by its own pilot. Whoever was flying believed the road
  // slower than it was and flew to the belief; only a ship flown perfectly
  // never does, so this is the one loss that no amount of engine buys back.
  if (player.liftCost >= DEBRIEF_LOSS_TICKS) {
    const clean =
      player.excursions <= DEBRIEF_CLEAN_EXCURSIONS && spentShare < DEBRIEF_CREW_SHARE;
    const outbuilt =
      ahead !== undefined &&
      (stats.thrust < ahead.thrust || stats.handling < ahead.handling);
    const outflown = beaten && clean && !outbuilt;
    findings.push({
      tone: outflown ? 'tip' : 'costing',
      title: outflown
        ? 'Outflown, not outbuilt'
        : `Held back for ${secs(player.ticksLifting)}`,
      detail:
        (outflown
          ? `As much thrust and handling as ${winner.name}, on the path and with a fresh crew, and for ` +
            `${secs(player.ticksLifting)} the ship flew under the speed the road allowed. `
          : `For ${secs(player.ticksLifting)} the ship was on the path and flying under the speed the road allowed. `) +
        `Flown at ${percent(player.flyingMean)} of perfect over the heat, the pilot misjudges its own pace` +
        `; that gave away about ${secs(player.liftCost)}. ${pilotFix}`,
      reach: 'crew',
      ticks: Math.round(player.liftCost),
      weight: player.liftCost,
    });
  }

  // --- Shields and damage.
  const lowest = player.partLow.reduce(
    (least, condition, i) => (condition < least.condition ? { condition, i } : least),
    { condition: 1, i: -1 },
  );
  const worstPart =
    lowest.i < 0
      ? ''
      : ` ${partName(build[lowest.i])} fell to ${percent(lowest.condition)}` +
        (lowest.condition < ABILITY_WORKS &&
        levelOf(build[lowest.i] as Fitted)?.grants !== undefined
          ? ', too broken to fire.'
          : '.');
  if (player.partHits > 0) {
    const shielded = stats.shields > 0;
    findings.push({
      tone: 'costing',
      title: shielded
        ? player.shieldsDownTicks > 0
          ? `Shields were down for ${secs(player.shieldsDownTicks)}`
          : `${count(player.partHits, 'hit')} got past the shields`
        : `No shields: ${count(player.partHits, 'hit')} reached parts`,
      detail:
        (shielded
          ? `${count(player.partHits, 'hit')} got through to parts, ${Math.round(player.damageTaken)} damage in all.`
          : `${Math.round(player.damageTaken)} damage went straight into what is fitted.`) +
        worstPart +
        (shielded
          ? ' More shielding, or a crew that recharges it.'
          : ' Any shield at all.'),
      reach: 'shields',
      ...(lowest.i >= 0 ? { part: lowest.i } : {}),
      weight:
        player.partHits * DEBRIEF_HIT_WEIGHT +
        (1 - lowest.condition) * DEBRIEF_IDLE_WEIGHT,
    });
  }
  if (player.shieldSoaked >= DEBRIEF_SOAK_WORTH) {
    findings.push({
      tone: 'working',
      title: `Shields soaked ${Math.round(player.shieldSoaked)} damage`,
      detail:
        player.partHits === 0
          ? 'Nothing got through to a part all heat.'
          : `${Math.round(player.damageTaken)} more got through, in ${count(player.partHits, 'hit')}.`,
      weight: player.shieldSoaked * DEBRIEF_SOAK_WEIGHT,
    });
  }

  // --- Charge with nowhere to go.
  const fired = Object.values(player.fires).reduce((sum, n) => sum + (n ?? 0), 0);
  const granted = build
    .map((item) => levelOf(item)?.grants)
    .filter((id): id is AbilityId => id !== undefined);
  const idleCharge = player.chargeFullTicks / total;
  if (granted.length > 0 && idleCharge >= DEBRIEF_CHARGE_SHARE) {
    const first = granted[0] as AbilityId;
    findings.push({
      tone: 'tip',
      title:
        fired === 0
          ? `${ABILITY_NAME[first]} charged and never fired`
          : `Sat on a full charge for ${secs(player.chargeFullTicks)}`,
      detail:
        `Full and unspent for ${secs(player.chargeFullTicks)}, ${percent(idleCharge)} of the heat` +
        (fired === 0 ? '' : `, having fired ${count(fired, 'time')}`) +
        `. It wants ${granted.map((id) => waitsFor(id, track, planned)).join(', or ')}.`,
      part: build.findIndex((item) => levelOf(item)?.grants === first),
      ticks: player.chargeFullTicks,
      weight: player.chargeFullTicks * DEBRIEF_CHARGE_WEIGHT,
    });
  }

  // --- What each part was worth. The heat flown without it is the evidence, so
  // these are the only findings that are not a reading of the film at all.
  const parts: Finding[] = [];
  for (const row of worth) {
    const item = build[row.index];
    if (item === undefined) continue;
    const name = partName(item);
    const brought =
      row.collected > 0
        ? ` It brought in ${credits(row.collected)}.`
        : row.collected < 0
          ? ` You collect ${credits(-row.collected)} more without it.`
          : '';
    const finish =
      row.places !== 0
        ? `Without it you finish ${ordinal(row.placeWithout)}, not ${ordinal(player.place)}.`
        : `Without it you still finish ${ordinal(player.place)}.`;
    const weight =
      Math.abs(row.ticks) +
      Math.abs(row.places) * DEBRIEF_PLACE_WEIGHT +
      Math.abs(row.collected) * DEBRIEF_CREDIT_WEIGHT;

    // The clock and the place can disagree, and a weapon is how: it costs its
    // owner time and a rival more. The season pays by place, so the place wins.
    const quicker = row.ticks >= DEBRIEF_WORTH_TICKS;
    const slower = row.ticks <= -DEBRIEF_WORTH_TICKS;

    if (row.idle) {
      parts.push({
        tone: 'idle',
        title: `${name} changed nothing`,
        detail: idleBecause(item, build, player, track, planned),
        part: row.index,
        ticks: 0,
        weight: DEBRIEF_IDLE_WEIGHT,
      });
    } else if (row.places > 0 || (row.places === 0 && quicker)) {
      parts.push({
        tone: 'working',
        title: quicker
          ? `${name} was worth ${secs(row.ticks)}`
          : `${name} was worth ${count(row.places, 'place')}`,
        detail:
          finish +
          (slower
            ? ` It cost you ${secs(-row.ticks)} on the clock, and the ship you beat more.`
            : '') +
          brought,
        part: row.index,
        ticks: row.ticks,
        weight,
      });
    } else if (row.places < 0 || slower) {
      parts.push({
        tone: 'costing',
        title: slower
          ? `${name} cost you ${secs(-row.ticks)}`
          : `${name} cost you ${count(-row.places, 'place')}`,
        detail:
          (slower ? 'The heat is quicker with it left off. ' : '') + finish + brought,
        part: row.index,
        ticks: row.ticks,
        weight,
      });
    } else if (row.collected > 0) {
      parts.push({
        tone: 'working',
        title: `${name} brought in ${credits(row.collected)}`,
        detail: `On the clock it moved the finish by ${secs(Math.abs(row.ticks))}; what it earned is what it kept.`,
        reach: 'collection',
        part: row.index,
        ticks: row.ticks,
        weight,
      });
    }
  }
  // The few that mattered most, so six parts do not crowd out everything else.
  parts.sort((a, b) => b.weight - a.weight);
  findings.push(...parts.slice(0, DEBRIEF_MOST_PARTS));

  // --- And when there was nothing to put right, say that too.
  if (player.excursions === 0 && player.bends > 0) {
    findings.push({
      tone: 'working',
      title: 'Held the path at every bend',
      detail: `${count(player.bends, 'bend')} and not one excursion: the charge kept building and nothing off the path got a look at the ship.`,
      weight: DEBRIEF_PRAISE_WEIGHT,
    });
  }

  return findings.sort((a, b) => b.weight - a.weight).slice(0, DEBRIEF_MOST_FINDINGS);
}

/**
 * The whole debrief for one heat: every ship's numbers, what each of the
 * player's parts was worth, and the findings.
 *
 * `segments` are the laps as they were watched; `entrants`, `config` and
 * `ordersFor` are what the heat was run from, and are flown again here — once
 * as it was, and once more for each part the player fitted.
 */
export function debriefOf(
  segments: readonly Segment[],
  track: Track,
  entrants: readonly Entrant[],
  config: FieldConfig,
  ordersFor: OrdersFor,
  playerId: string,
): Debrief {
  const field = entrants.map((_, ship) => reportOf(segments, ship, track));
  const me = Math.max(
    0,
    entrants.findIndex((entrant) => entrant.id === playerId),
  );
  const player = field[me] ?? reportOf(segments, me, track);
  const entrant = entrants[me];

  const baseline = resultsOf(flyHeat(entrants, config, ordersFor));
  const worth = worthAgainst(baseline, entrants, config, ordersFor, playerId);
  const replayed = field.every(
    (report, i) =>
      report.totalTicks === baseline[i]?.ticks && report.place === baseline[i]?.place,
  );

  const planned = segments[segments.length - 1]?.end.ships[me]?.routes ?? [];

  const sectors = track.sectors.map((sector): SectorPace => {
    const bestOf = (report: ShipReport): number =>
      report.sectorTicks.reduce((least, lap) => {
        const ticks = lap[sector.index] ?? 0;
        return ticks > 0 && ticks < least ? ticks : least;
      }, Infinity);
    const mine = bestOf(player);
    let best = Infinity;
    let by = player;
    for (const report of field) {
      if (report.ship === player.ship) continue;
      const theirs = bestOf(report);
      if (theirs < best) {
        best = theirs;
        by = report;
      }
    }
    if (!Number.isFinite(best)) best = mine;
    return {
      sector: sector.index,
      mine: Number.isFinite(mine) ? mine : 0,
      best: Number.isFinite(best) ? best : 0,
      bestBy: by.id,
      bestByName: by.name,
    };
  });

  return {
    player,
    field,
    worth,
    findings:
      entrant === undefined
        ? []
        : findingsOf(player, field, worth, entrant, entrants, track, planned),
    sectors,
    replayed,
  };
}
