// A track is a closed loop walked out from an ordered list of pieces. Walking
// them produces the centreline — the golden path — as evenly spaced samples,
// and fixes where every bend begins and ends.
//
// The pieces are level data, not tuning: the shape of a track is content.

import {
  ORIGIN,
  checkpointsOf,
  closureOf,
  connector,
  poseAfter,
  spanOf,
  wrapAngle,
  type Pose,
  type Section,
} from './section';
import {
  ENVIRONMENTS,
  HOLD_GRIP,
  NAV_FOR_DARK,
  NAV_FOR_DIM,
  TRACK_HOLE_POWER,
  WIDE_LINE_POCKET,
} from './tuning';
import type { FixtureKind } from './world';

export interface Vec {
  readonly x: number;
  readonly y: number;
}

/**
 * What a stretch of track is **like**, beyond its shape.
 *
 * Everything here is optional and additive, and a piece's own properties beat
 * the sector's.
 *
 * This is the thing the track model has never had. Until now a stretch of track
 * could say nothing about itself except how long it was and how hard it turned,
 * which is exactly why every split has had to be balanced on the clock: "worth
 * taking because it is safer, or because it holds something" had no way to be
 * written down. It does now — see `Effect` for what each of these costs.
 */
export interface Properties {
  /** What surrounds it. Drawn, and a named bundle of what it does — see `Effect`. */
  readonly environment?: Environment;
  /** Pays a ship that flies it: dark matter, salvage. */
  readonly pocket?: number;
  /** Danger **on** the path, rather than only off it. */
  readonly hazard?: number;
}

export type Environment = keyof typeof ENVIRONMENTS;

/** Every environment there is, in the order a builder should offer them. */
export const ENVIRONMENT_NAMES = Object.keys(ENVIRONMENTS) as readonly Environment[];

/**
 * What a stretch **does** to a ship flying it.
 *
 * Properties are what an author writes; this is what the simulation reads, and
 * the two are deliberately not the same shape. An author says "nebula" once; the
 * sim wants four numbers, every tick, with no lookups and no special cases.
 *
 * All four are paid in currency the game already has. There is nothing new here
 * for a player to learn — a nebula is simply a place where the bend lets go
 * sooner, and shadow is a place where you find out about it later.
 */
export interface Effect {
  /** Multiplies the speed a bend here can be held at. Under 1 swings you wider. */
  readonly grip: number;
  /** Multiplies how far ahead a bend can be read. Under 1 brakes you late. */
  readonly sight: number;
  /** Damage on entering the stretch, per point, at top speed. */
  readonly hazard: number;
  /** Salvage for flying it, per point, per `POCKET_PER` units. */
  readonly pocket: number;
}

/** Clear road: the effect of a stretch that says nothing about itself. */
export const OPEN_ROAD: Effect = { grip: 1, sight: 1, hazard: 0, pocket: 0 };

/**
 * What a set of properties comes to.
 *
 * The environment is a preset and the explicit numbers are additive on top of
 * it, so `{ environment: 'debris', hazard: 4 }` is a debris field that is worse
 * than most — which is the thing an author actually wants to say.
 */
export function effectOf(properties: Properties | undefined): Effect {
  if (properties === undefined) return OPEN_ROAD;
  const env = ENVIRONMENTS[properties.environment ?? 'open'];
  return {
    grip: env.grip,
    sight: env.sight,
    hazard: env.hazard + (properties.hazard ?? 0),
    pocket: properties.pocket ?? 0,
  };
}

/** True when a set of properties is indistinguishable from saying nothing. */
export const saysNothing = (properties: Properties | undefined): boolean =>
  properties === undefined ||
  ((properties.environment === undefined || properties.environment === 'open') &&
    (properties.pocket ?? 0) === 0 &&
    (properties.hazard ?? 0) === 0);

/** Whether two sets of properties would read the same. */
export const sameProperties = (
  a: Properties | undefined,
  b: Properties | undefined,
): boolean =>
  (a?.environment ?? 'open') === (b?.environment ?? 'open') &&
  (a?.pocket ?? 0) === (b?.pocket ?? 0) &&
  (a?.hazard ?? 0) === (b?.hazard ?? 0);

/**
 * A sector's properties with a piece's laid over them, field by field.
 *
 * Field by field rather than whole-object, because a sector saying "this whole
 * stretch is a nebula" and a piece saying "and this bit of it pays" should give
 * a piece that is both. Replacing the object wholesale would have let the piece
 * silently cancel the sector, which is not what "override" means to an author
 * looking at two panels in a builder.
 */
export function mergeProperties(
  base: Properties | undefined,
  over: Properties | undefined,
): Properties | undefined {
  if (base === undefined) return over;
  if (over === undefined) return base;
  const environment = over.environment ?? base.environment;
  const pocket = over.pocket ?? base.pocket;
  const hazard = over.hazard ?? base.hazard;
  return {
    ...(environment === undefined ? {} : { environment }),
    ...(pocket === undefined ? {} : { pocket }),
    ...(hazard === undefined ? {} : { hazard }),
  };
}

/**
 * A run of one line over which the same properties hold.
 *
 * Bands are to properties what `bends` are to curvature: a small table in the
 * line's own distances, rather than a field on every one of the hundreds of
 * samples. Which matters for the same reason it matters there — a property is a
 * fact about a stretch, and smearing it across sample boundaries would make a
 * short debris field read as a long faint one.
 *
 * A piece that says nothing contributes no band, so a track that uses none of
 * this carries an empty table and pays nothing for the feature existing.
 */
export interface Band {
  readonly start: number;
  readonly end: number;
  readonly properties: Properties;
}

/** The stretch a distance along a line falls in, if that stretch says anything. */
export function bandIn(bands: readonly Band[], along: number): Band | undefined {
  for (const band of bands) {
    if (along >= band.start && along < band.end) return band;
  }
  return undefined;
}

/** What the road does to a ship at a distance along a route. */
export const effectOn = (route: Route, along: number): Effect =>
  effectOf(bandIn(route.bands, along)?.properties);

/**
 * The stretch a ship is standing in, given where it is round the lap and which
 * way it went. The same question the race tick asks, for anything that has a
 * canonical distance and wants to know what the road there is like.
 */
export function bandAt(
  track: Track,
  distance: number,
  routeIndex: number,
): Band | undefined {
  const sector = sectorOf(track, distance);
  const route = routeOf(sector, routeIndex);
  return bandIn(route.bands, alongOf(track, sector, route, distance));
}

/**
 * The smallest unit of track: a shape, and what that stretch is like.
 *
 * The shape stays parametric — a length, a radius, an angle — which is what
 * lets a builder offer a slider rather than a text box, and what lets the
 * connector invent a piece of exactly the size a gap needs.
 *
 * Properties sit alongside the shape rather than nested under it. Nesting reads
 * better on paper and would have cost a rewrite of every piece in the game and
 * every `piece.kind` that reads one, for no gain in what can be expressed.
 */
export type Piece = (
  | { readonly kind: 'straight'; readonly length: number }
  /** `sweep` is in degrees: positive turns left, negative turns right. */
  | { readonly kind: 'bend'; readonly radius: number; readonly sweep: number }
) & {
  /** Half-width of the golden path here. The track's own when unset. */
  readonly halfWidth?: number;
  readonly properties?: Properties;
};

/** One sample of the centreline, every SAMPLE_STEP units of arc. */
export interface Sample {
  readonly pos: Vec;
  /** Direction of travel, in radians. */
  readonly heading: number;
  /** The radius of the bend here, or 0 on a straight. */
  readonly radius: number;
  /** +1 turning left, -1 turning right, 0 on a straight. */
  readonly turn: number;
}

export interface Bend {
  readonly start: number;
  readonly end: number;
  readonly radius: number;
  readonly turn: number;
}

/**
 * How easy a split is to see. Navigation is the thing that sees through it: a
 * better system turns a dark split dim and a dim split clear.
 */
export type Grade = 'clear' | 'dim' | 'dark';

/**
 * One way through a sector. Every route of a sector leaves its checkpoint and
 * arrives at the next one, so a ship on any of them is at the same place at
 * both ends — what differs in between is how long the line is and how tight
 * its bends are.
 */
export interface Route {
  readonly id: string;
  readonly name: string;
  readonly grade: Grade;
  /** Its own centreline. Not evenly spaced, so `cum` says where each sample is. */
  readonly samples: readonly Sample[];
  /** Arc length at each sample, from the start of the route. */
  readonly cum: readonly number[];
  readonly length: number;
  /** The bends on it, measured in this route's own distances. */
  readonly bends: readonly Bend[];
  /** What this road is like, stretch by stretch, in its own distances. */
  readonly bands: readonly Band[];
  /**
   * How far off the main line this route commits to, positive left of travel.
   * A ship arriving at the fork carrying this much offset is already on it.
   */
  readonly entryOffset: number;
}

/** The stretch between two checkpoints, and every way through it. */
export interface Sector {
  readonly index: number;
  /** Where its checkpoint is on the main line. */
  readonly start: number;
  readonly end: number;
  /** The main line first, splits after it. */
  readonly routes: readonly Route[];
}

export interface Track {
  readonly name: string;
  /** A few words for the player: how long it is and what kind of bends it has. */
  readonly shape: string;
  /**
   * The benchmark lap, in ticks — what the pacing lap is paid against. Level
   * data, measured: a ship that spends its opening budget well and carries
   * speed through the bends beats it, and one that does neither does not.
   *
   * It is **the reference lap plus the whole pacing bonus**, so spending the
   * opening budget well takes all of it. `npm run pars` measures the reference
   * lap on every track and prints what each par should be; run it after
   * anything that changes how a ship flies, because a par authored against a
   * different model is a number nobody can read.
   */
  readonly par: number;
  readonly samples: readonly Sample[];
  readonly bends: readonly Bend[];
  /** What the golden path is like, stretch by stretch, in canonical distances. */
  readonly bands: readonly Band[];
  /** Distance of each checkpoint from the start line; the first is 0. */
  readonly checkpoints: readonly number[];
  readonly sectors: readonly Sector[];
  /** What the author left lying on the road. Nothing a ship did is in here. */
  readonly fixtures: readonly Placement[];
  readonly length: number;
  readonly bounds: { readonly min: Vec; readonly max: Vec };
}

/**
 * Something the **author** put on the road, as opposed to something a ship left
 * there mid-race.
 *
 * It is authored where a builder can point at it — a sector, a road through it,
 * and a fraction of the way along — rather than as a canonical distance, so that
 * moving a checkpoint or re-cutting a sector carries it along instead of leaving
 * it stranded. That is the same reason checkpoint poses are derived and never
 * authored: two numbers that can disagree eventually do, silently.
 *
 * It becomes an ordinary `Fixture` at the start of a heat, so everything that
 * already knows how to meet a mine meets these too, and nothing in the race tick
 * had to learn a second kind of thing on the road.
 */
export interface Placement {
  readonly id: string;
  readonly kind: FixtureKind;
  readonly sector: number;
  /** Which road it sits on: 0 is the golden path, 1 and up are the splits. */
  readonly route: number;
  /** How far through the sector it sits, as a fraction from 0 to 1. */
  readonly at: number;
  /** How far off that road's line, positive to the left of travel. */
  readonly offset: number;
  readonly power: number;
}

/** Arc length between centreline samples. Structural: the resolution of the polyline. */
const SAMPLE_STEP = 3;

/** The fastest a ship can take this bend and stay on the path. */
export function holdingSpeed(radius: number, handling: number): number {
  return Math.sqrt(HOLD_GRIP * handling * radius);
}

/** Where the ship is at a distance around the loop, wrapping at the lap. */
export function sampleAt(track: Track, distance: number): Sample {
  const samples = track.samples;
  const wrapped = ((distance % track.length) + track.length) % track.length;
  const index = Math.floor(wrapped / SAMPLE_STEP) % samples.length;
  return samples[index] as Sample;
}

/** The unit vector pointing left of travel. Offsets are measured along it. */
export function normalOf(sample: Sample): Vec {
  return { x: -Math.sin(sample.heading), y: Math.cos(sample.heading) };
}

/** Which sector a distance falls in, counting from 0 at the start line. */
export function sectorAt(track: Track, distance: number): number {
  const wrapped = ((distance % track.length) + track.length) % track.length;
  let sector = 0;
  for (let i = 0; i < track.checkpoints.length; i += 1) {
    if (wrapped >= (track.checkpoints[i] as number)) sector = i;
  }
  return sector;
}

/**
 * Walk the pieces into samples. A piece list whose sweeps total 180° and which
 * is then repeated twice closes exactly: the second copy is the first rotated
 * half a turn, so its displacement cancels the first's.
 */
/** What walking a run of pieces produces: the line, its bends, and its length. */
export interface Walk {
  readonly samples: readonly Sample[];
  readonly bends: readonly Bend[];
  /** Where each stretch of properties begins and ends. Empty when nothing says anything. */
  readonly bands: readonly Band[];
  readonly length: number;
}

/**
 * Walk pieces from a pose, emitting the centreline every `SAMPLE_STEP` units
 * and recording where each bend begins and ends.
 *
 * Used for the golden path and for every split alike, which is the point: a
 * split is a road walked from its own pieces now, not the golden path pushed
 * sideways, so there is one way of turning pieces into a line and everything
 * uses it.
 */
export function walkPieces(pieces: readonly Piece[], from: Pose = ORIGIN): Walk {
  const samples: Sample[] = [];
  const bends: Bend[] = [];
  const bands: Band[] = [];
  let pos: Vec = { x: from.x, y: from.y };
  let heading = from.heading;
  /** Arc length already emitted, so samples stay evenly spaced across pieces. */
  let emitted = 0;
  let travelled = 0;

  const emitUpTo = (
    endOfPiece: number,
    at: (distanceIntoPiece: number) => Sample,
    pieceStart: number,
  ): void => {
    while (emitted <= endOfPiece - 1e-9) {
      samples.push(at(emitted - pieceStart));
      emitted += SAMPLE_STEP;
    }
  };

  // One band per stretch, not one per piece: three straights of the same nebula
  // are one nebula, and a drawer that got three would seam it twice.
  const band = (start: number, end: number, properties: Properties | undefined): void => {
    if (properties === undefined || saysNothing(properties) || end <= start) return;
    const last = bands[bands.length - 1];
    if (
      last !== undefined &&
      last.end >= start - 1e-9 &&
      sameProperties(last.properties, properties)
    ) {
      bands[bands.length - 1] = { ...last, end };
      return;
    }
    bands.push({ start, end, properties });
  };

  for (const piece of pieces) {
    const pieceStart = travelled;
    if (piece.kind === 'straight') {
      const dir = { x: Math.cos(heading), y: Math.sin(heading) };
      const start = pos;
      const held = heading;
      emitUpTo(
        pieceStart + piece.length,
        (into) => ({
          pos: { x: start.x + dir.x * into, y: start.y + dir.y * into },
          heading: held,
          radius: 0,
          turn: 0,
        }),
        pieceStart,
      );
      pos = { x: start.x + dir.x * piece.length, y: start.y + dir.y * piece.length };
      travelled += piece.length;
      band(pieceStart, travelled, piece.properties);
      continue;
    }
    const turn = Math.sign(piece.sweep);
    const sweepRad = (piece.sweep * Math.PI) / 180;
    const arc = Math.abs(sweepRad) * piece.radius;
    // Centre of the arc sits perpendicular to travel, on the inside: to the
    // left of travel for a left turn, to the right for a right one.
    const centre: Vec = {
      x: pos.x - Math.sin(heading) * piece.radius * turn,
      y: pos.y + Math.cos(heading) * piece.radius * turn,
    };
    const startAngle = Math.atan2(pos.y - centre.y, pos.x - centre.x);
    const held = heading;
    emitUpTo(
      pieceStart + arc,
      (into) => {
        const t = into / piece.radius;
        const angle = startAngle + t * turn;
        return {
          pos: {
            x: centre.x + Math.cos(angle) * piece.radius,
            y: centre.y + Math.sin(angle) * piece.radius,
          },
          heading: held + t * turn,
          radius: piece.radius,
          turn,
        };
      },
      pieceStart,
    );
    bends.push({ start: pieceStart, end: pieceStart + arc, radius: piece.radius, turn });
    const endAngle = startAngle + Math.abs(sweepRad) * turn;
    pos = {
      x: centre.x + Math.cos(endAngle) * piece.radius,
      y: centre.y + Math.sin(endAngle) * piece.radius,
    };
    heading = held + Math.abs(sweepRad) * turn;
    travelled += arc;
    band(pieceStart, travelled, piece.properties);
  }
  return { samples, bends, bands, length: travelled };
}

export function buildTrack(
  name: string,
  pieces: readonly Piece[],
  /**
   * Either how many sectors to cut the lap into evenly, or exactly where the
   * checkpoints go. A count was all there was when a track was one continuous
   * walk; a list is what an assembled set of sections hands over, so that a
   * checkpoint sits at every join rather than at an arbitrary fraction.
   */
  sectors: number | readonly number[],
): Track {
  const { samples, bends, bands, length: travelled } = walkPieces(pieces);

  let min = { x: Infinity, y: Infinity };
  let max = { x: -Infinity, y: -Infinity };
  for (const s of samples) {
    min = { x: Math.min(min.x, s.pos.x), y: Math.min(min.y, s.pos.y) };
    max = { x: Math.max(max.x, s.pos.x), y: Math.max(max.y, s.pos.y) };
  }

  let checkpoints: number[];
  if (typeof sectors === 'number') {
    checkpoints = [];
    for (let i = 0; i < sectors; i += 1) {
      checkpoints.push((travelled * i) / sectors);
    }
  } else {
    checkpoints = [...sectors];
  }

  // The bare line and where its checkpoints fall. Sectors and their roads are
  // `assemblePlan`'s job, because a road is walked from its own pieces and this
  // function has not been given any.
  return {
    name,
    shape: '',
    par: 0,
    samples,
    bends,
    bands,
    checkpoints,
    sectors: [],
    fixtures: [],
    length: travelled,
    bounds: { min, max },
  };
}

/**
 * The splits on a track: for each sector, the ways through it besides the
 * golden path. A bulge is a lateral push on the sector's own line, positive to
 * the left of travel — everything else about the split falls out of that.
 *
 * `loopFromHalf` used to live here: a half that swept exactly 180°, walked
 * twice so the circuit closed. It is gone, and with it the rule that closure is
 * something the author gets right by hand. Sections carry their own ends and
 * `assemble` checks the set; `closingSection` builds the run home for any
 * arrangement that does not already close.
 */

/**
 * The three tracks, as plans: a ring of sectors, and the roads beside it.
 *
 * Each ring is the same shape it has always been, piece for piece. What has
 * changed is the splits. They used to be a single number each — a lateral shove
 * applied to the golden path — and they are roads now, authored by peeling off
 * the checkpoint and letting the connector find the way back to the next one.
 *
 * The rings are still a half walked twice, which is why the sections repeat.
 * That is a property of these three tracks rather than a rule anybody obeys.
 */
// The words a track is authored in. Exported because the builder's export
// writes tracks in them, and a paste that does not compile is not an export.
export const S = (length: number): Piece => ({ kind: 'straight', length });
export const B = (radius: number, sweep: number): Piece => ({
  kind: 'bend',
  radius,
  sweep,
});
/** One piece, with something to say about the stretch it covers. */
export const P = (piece: Piece, properties: Properties): Piece => ({
  ...piece,
  properties,
});
export const sector = (
  id: string,
  name: string,
  pieces: readonly Piece[],
  properties?: Properties,
): Section => ({
  id,
  name,
  pieces,
  ...(properties === undefined ? {} : { properties }),
});

const KESTREL_RING: readonly Section[] = [
  sector('kestrel-main', 'The long straight', [S(260), B(70, -70), S(90)]),
  sector('kestrel-esses', 'The esses', [B(42, 55), S(70), B(55, -165)]),
  sector('kestrel-main-2', 'The long straight again', [S(260), B(70, -70), S(90)]),
  sector('kestrel-esses-2', 'The esses again', [B(42, 55), S(70), B(55, -165)]),
];

/** A medium loop of mixed bends: the one that asks for a bit of everything. */
export const KESTREL_LOOP = assemblePlan({
  name: 'Kestrel Loop',
  shape: 'medium · mixed bends',
  // `npm run pars`. A par is the reference lap plus 393 ticks, which is the
  // whole pacing bonus: a ship that spends its opening budget well takes all
  // of it, and one that does not takes part of it or none. The reference is an
  // engine and a navigation system, one level each — 60 of the 100 a season
  // opens with.
  par: 3724,
  ring: KESTREL_RING,
  splits: [
    {
      from: 0,
      grade: 'clear',
      // Longer, and it pays for the distance: the one fork on the Kestrel a
      // ship takes for the credits rather than the place.
      sector: {
        ...splitThrough(KESTREL_RING, 0, 'kestrel-wide', 'The long way round', [B(90, 60)], 85),
        properties: { pocket: WIDE_LINE_POCKET },
      },
    },
    {
      from: 1,
      grade: 'dim',
      // Shorter and slower: two corners of 26 where the esses have one of 42.
      // What it has instead is a pocket.
      sector: {
        ...splitThrough(KESTREL_RING, 1, 'kestrel-cut', 'The cut', [B(26, -22), S(60)], 26),
        properties: { pocket: WIDE_LINE_POCKET * 2 },
      },
    },
    {
      from: 3,
      grade: 'dark',
      // Straight on where the esses jink left, and round at 38 instead of 55.
      // It used to turn in at 26 and was a hundred ticks a heat *slower* than
      // the road it left — a dark split that was a trap. Re-searched: an eighth
      // shorter and quicker for every ship measured.
      sector: splitThrough(KESTREL_RING, 3, 'kestrel-needle', 'The needle', [S(30)], 38),
    },
  ],
});

const MERIDIAN_RING: readonly Section[] = [
  sector('meridian-drag', 'The drag', [S(420), B(85, -60), S(300)]),
  // Cloud on the tight end of the first sweep, shadow over the second. The
  // two are the same shape and ask different things: hold it, and see it.
  sector('meridian-sweep', 'The sweep', [
    B(110, -55),
    S(200),
    P(B(62, -65), { environment: 'nebula' }),
  ]),
  sector('meridian-drag-2', 'The drag again', [S(420), B(85, -60), S(300)]),
  sector('meridian-sweep-2', 'The sweep again', [
    B(110, -55),
    P(S(200), { environment: 'shadow' }),
    P(B(62, -65), { environment: 'shadow' }),
  ]),
];

/** Long straights and open sweepers: a track that pays for top speed. */
export const MERIDIAN_RUN = assemblePlan({
  name: 'Meridian Run',
  shape: 'long · open sweepers',
  // `npm run pars`, as above. The only track a ship with two speed engines and
  // no navigation system beats — which is the track doing its job rather than
  // the par being soft: it is the one that pays for top speed.
  par: 5370,
  ring: MERIDIAN_RING,
  splits: [
    {
      from: 0,
      grade: 'clear',
      // The longest detour on any track, so it pays at half the rate: what
      // matters is what a lap of it earns, and it is a long lap.
      sector: {
        ...splitThrough(MERIDIAN_RING, 0, 'meridian-outer', 'The outer arc', [B(90, 60), S(60)], 85),
        properties: { pocket: WIDE_LINE_POCKET / 2 },
      },
    },
    {
      from: 1,
      grade: 'dim',
      sector: splitThrough(
        MERIDIAN_RING,
        1,
        'meridian-wide',
        'The wide line',
        [B(70, 14)],
        160,
      ),
    },
    {
      from: 2,
      grade: 'clear',
      // The chord of the second drag, through the debris that lines it. It
      // used to come back at 34 and lose to the road it cut; it comes back at 70
      // now and is a ninth shorter, so what it costs is hull.
      sector: {
        ...splitThrough(
          MERIDIAN_RING,
          2,
          'meridian-inside',
          'The inside line',
          [B(150, -30), S(400)],
          70,
        ),
        properties: { environment: 'debris' },
      },
    },
    {
      from: 3,
      grade: 'dark',
      // No shape of road through this sector beats the golden path — searched,
      // and the sweep is already the short way. So the dark road here is worth
      // finding for another reason: it is the richest pocket on any track.
      sector: {
        ...splitThrough(MERIDIAN_RING, 3, 'meridian-far', 'The far side', [B(120, 14)], 160),
        properties: { pocket: WIDE_LINE_POCKET * 2 },
      },
    },
  ],
});

const CINDER_RING: readonly Section[] = [
  sector('cinder-hook', 'The hook', [S(80), B(30, -90), S(50), B(26, 70)]),
  // The hairpin the track is named for, in shadow: the corner that most needs
  // reading is the one a ship cannot see.
  sector('cinder-coil', 'The coil', [
    P(S(40), { environment: 'shadow' }),
    P(B(34, -160), { environment: 'shadow' }),
    S(80),
    B(30, -90),
  ]),
  sector('cinder-whip', 'The whip', [S(50), B(26, 70), S(40), B(34, -160)]),
];

/** Short and tight, barely a straight on it: a track that punishes carrying speed. */
export const CINDER_COIL = assemblePlan({
  name: 'Cinder Coil',
  shape: 'short · tight and busy',
  // `npm run pars`, as above.
  par: 2529,
  ring: CINDER_RING,
  splits: [
    {
      from: 0,
      grade: 'dark',
      // The Cinder is 687 units of curl, and it folds back on itself hard
      // enough that no road beside this sector clears the *rest* of the
      // circuit by two corridors — searched exhaustively; the best available is
      // 36 units against a corridor of 26. So the roads do not cross and their
      // corridors do overlap, which means a ship thrown badly wide here could
      // reach the other road. That is a property of a track this small rather
      // than a mistake in this split, and it is the kind of thing a builder
      // will have to say out loud.
      sector: splitThrough(
        CINDER_RING,
        0,
        'cinder-tight',
        'The tight line',
        [B(30, -55), S(40)],
        52,
      ),
    },
    {
      from: 1,
      grade: 'dim',
      sector: splitThrough(
        CINDER_RING,
        1,
        'cinder-outside',
        'The outside',
        [B(45, -60), S(30)],
        60,
      ),
    },
    {
      from: 2,
      grade: 'clear',
      // No quicker than the road it leaves. It runs through the scrap, which
      // scrapes and can be gathered: hull for credits, and the clock not in it.
      sector: {
        ...splitThrough(CINDER_RING, 2, 'cinder-sling', 'The slingshot', [B(55, 46), S(100)], 26),
        properties: { environment: 'debris', pocket: WIDE_LINE_POCKET * 2 },
      },
    },
  ],
});

/**
 * A ring that says something about itself on every stretch.
 *
 * This track exists so that properties and fixtures can be *seen* — from the
 * chase camera, on the map, and from inside the game rather than only in a
 * test. Its shape is deliberately plain, four near-identical stretches, because
 * the shape is not what is being shown: what differs between one sector and the
 * next is only what the road is made of.
 *
 * It is a fourth track rather than a nebula bolted onto the Kestrel because the
 * three that ship carry every balance measurement taken so far, and a property
 * cannot be cosmetic — grip, sight, hazard and pocket all move a lap. Adding
 * one track disturbs none of it; editing one would have quietly re-tuned the
 * lot. Delete this and its entry in `TRACKS` when real content replaces it.
 *
 * **Its golden path crosses itself**, which no other track's does, so this is
 * also the only place a player on the main line goes over a hill. That is the
 * same argument again: a bridge is worth seeing, the three race tracks are not
 * free to reshape, and this one is here to be looked at. It is why the season
 * always opens here — see `trackAt`.
 *
 * The shape was searched rather than drawn. Both straights are exactly what
 * they were, because they are the property stretches and the whole comparison
 * runs along them; only the bends changed, curling the loop back through itself
 * instead of round a rectangle. The constraint that decided it is not obvious:
 * a crossing within a taper of a checkpoint cannot be lifted clear, so it has
 * to land in the middle of a sector. Of 180,320 shapes that close, 80,426 cross
 * somewhere and only 127 cross with room to build the bridge.
 */
const PROVING_RING: readonly Section[] = [
  // The hook that folds the lap back through itself. Its pair, the scrapyard,
  // is the same shape, and the two of them are what cross. Written as two
  // corners rather than one 230° bend because the builder's shelf has no family
  // that wide — a hairpin stops at 180 — and a track that ships has to be one
  // the builder can describe. Same curve either way: consecutive arcs of one
  // radius turning one way share a centre.
  sector('proving-clear', 'The clear run', [S(220), B(50, -115), B(50, -115)]),
  // Thick: the same entry throws you wider here than it did on the stretch
  // before, which is the one comparison the whole track exists to make. Its
  // pair is the dark, and those two are the same shape as each other.
  sector('proving-nebula', 'The nebula', [S(140), B(75, 50)], {
    environment: 'nebula',
  }),
  // It scrapes, and the straight through it is worth flying.
  sector('proving-debris', 'The scrapyard', [P(S(220), { pocket: 9 }), B(50, -115), B(50, -115)], {
    environment: 'debris',
  }),
  sector('proving-shadow', 'The dark', [S(140), B(75, 50)], { environment: 'shadow' }),
];

/** Four stretches of plain road, each made of something different, over a bridge. */
export const PROVING_GROUND = assemblePlan({
  name: 'The Proving Ground',
  shape: 'crossed · every property there is',
  // `npm run pars`, as above. This one already obeyed that rule under the old
  // model — a reference build flew it in 1476 and par sat at 1875, which is
  // the full bonus to the tick — and the rule is what carries across the
  // change of model, not the number.
  par: 3633,
  ring: PROVING_RING,
  splits: [
    {
      from: 0,
      grade: 'dim',
      // Searched, not guessed: 15 units clear of the main line at its closest
      // and 57 from the rest of the circuit, at 21% longer. Wide enough to be a
      // different road, short enough to be a choice.
      sector: splitThrough(
        PROVING_RING,
        0,
        'proving-wide',
        'The long way round',
        [B(90, 50)],
        120,
      ),
    },
  ],
  fixtures: [
    { id: 'mine', kind: 'mine', sector: 1, route: 0, at: 0.45, offset: 0, power: 26 },
    { id: 'hole', kind: 'black-hole', sector: 3, route: 0, at: 0.5, offset: -4, power: 22 },
  ],
});

/**
 * The rings of a gas giant: long, fast sweepers, and a question asked three
 * times — thrust or greed?
 *
 * Every split here is a trade a navigation system cannot settle for you. The
 * short lines run through the ring itself, which is debris and scrapes; the
 * wide line runs outside it, where what the ring sheds can be gathered. None
 * of the three is simply faster, which is the point of the track.
 *
 * Closed by solving two straights rather than with `closingSection`: a shipped
 * ring has to be one the builder's shelf can describe, and the connector's
 * closing bends are whatever radius the gap happened to need.
 */
const HALO_RING: readonly Section[] = [
  sector('halo-launch', 'The launch', [S(126), B(180, -60), S(60)]),
  sector('halo-gap', 'The Cassini gap', [B(110, 55), S(80), B(90, -95), S(60)]),
  sector('halo-plane', 'The ring plane', [S(109.12), B(200, -80), S(246.04)]),
  sector('halo-far', 'The far side', [S(230), B(190, -60), S(80)]),
  sector('halo-shepherd', 'The shepherd', [B(100, -75), S(100), B(160, 35)]),
  sector('halo-home', 'The home sweep', [S(60), B(170, -80), S(40)]),
];

/** Long sweepers round a ringed planet: debris on the short lines, salvage on the wide one. */
export const HALO_RINGWAY = assemblePlan({
  name: 'Halo Ringway',
  shape: 'long · fast sweepers, debris and pockets',
  // `npm run pars`, as above.
  par: 5618,
  ring: HALO_RING,
  splits: [
    {
      from: 1,
      grade: 'dark',
      // Straight across the gap instead of round it. Shorter and no tighter
      // than the road it leaves, which is what a dark split is for: a road
      // worth the navigation system that shows it.
      sector: sector('halo-thread', 'The thread', [
        B(160, 38),
        S(105.18),
        B(100, -78),
        S(8.22),
      ]),
    },
    {
      from: 2,
      grade: 'dim',
      // The chord of the big sweeper, through the ring. The clock likes it and
      // the hull does not.
      sector: sector(
        'halo-debris',
        'The debris lane',
        [B(150, -52), S(316.91), B(150, -28), S(34.41)],
        { environment: 'debris' },
      ),
    },
    {
      from: 2,
      grade: 'clear',
      // Outside the ring, where what it sheds drifts. Longer, and it pays for
      // every unit of the arc — the pocket is on the sweep and the run out of
      // it, not on the swing out to reach them.
      sector: sector('halo-outer', 'The outer ring', [
        B(100, 30),
        S(20),
        B(100, -30),
        S(12.52),
        P(B(230, -95), { pocket: WIDE_LINE_POCKET }),
        P(S(142.7), { pocket: WIDE_LINE_POCKET }),
        B(200, 15),
      ]),
    },
  ],
});

/**
 * Round a black hole and back out: a spiral that tightens to the horizon.
 *
 * The golden path winds in — 200, 150, 110, 95, 60, 64 and a hairpin of 32 —
 * crosses under its own way out, and is flung back round the outside. It turns
 * through two whole circles on the way, which no other track does: the inner
 * loop is a second lap of the hole, and a curve that crosses itself once cannot
 * sweep one turn however it is drawn.
 *
 * The two tightest corners each have a hole at the exit, authored rather than
 * laid. A ship with a dark matter engine reads them as corners and leaves
 * faster than it arrived; every other ship is bitten. The two splits are the
 * ways round: a dim line inside the photon ring, tight and slow and safe, and
 * a dark one that cuts the hairpin off altogether.
 *
 * Its crossing is under the sector before the photon ring and over the one
 * after the horizon, both of them without a split, so there is one bridge
 * whichever roads are flown.
 */
const HORIZON_RING: readonly Section[] = [
  sector('horizon-approach', 'The approach', [S(120), B(200, -74), S(110)]),
  sector('horizon-disc', 'The accretion disc', [B(150, -80), S(40), B(110, -80), S(170)]),
  sector('horizon-ring', 'The photon ring', [B(95, -85), B(60, -85), S(110)]),
  // The hairpin is two corners, 64 into 32. As one bend of 32 off the end of a
  // 230-unit plunge it threw a blind ship into the wall, which nothing else on
  // any track does; a corner that tightens bleeds the speed off first, and is
  // the shape the whole track is making anyway.
  sector('horizon-eye', 'The horizon', [S(120), B(64, -50), B(32, -90), S(85)]),
  sector('horizon-sling', 'The slingshot', [S(240), B(150, -88)]),
  sector('horizon-escape', 'The escape', [S(84.16), B(130, -88), S(93.49)]),
];

/** A tightening spiral round a black hole, with holes of its own at the tightest corners. */
export const EVENT_HORIZON = assemblePlan({
  name: 'Event Horizon',
  shape: 'spiral · tightens to a hairpin, holes at the apex',
  // `npm run pars`, as above.
  par: 6094,
  ring: HORIZON_RING,
  splits: [
    {
      from: 2,
      grade: 'dim',
      // Inside the ring: two corners of 44 and 40 against a sweep of 95 into
      // 60. A quarter shorter and nothing on it bites, but it is the slower
      // way round for anything that could have held the ring.
      sector: sector('horizon-inner', 'The inner orbit', [
        B(44, -85),
        S(40.54),
        B(40, -63),
        S(82.99),
        B(60, -22),
      ]),
    },
    {
      from: 3,
      grade: 'dark',
      // The best road on the track and the hardest to find: the hairpin cut
      // off at the root, a quarter shorter, half again as wide, and clear of the
      // hole. It has to leave the plunge early to do it, which is why the
      // sector runs 85 units past the hairpin before it ends.
      sector: sector('horizon-skirt', 'The skirt', [
        B(50, -15),
        S(87.14),
        B(46, -110),
        S(17.91),
        B(50, -15),
        S(5),
      ]),
    },
  ],
  fixtures: [
    // At the exit of each of the two tightest corners, on the line a ship
    // holding the corner is on.
    {
      id: 'ring-hole',
      kind: 'black-hole',
      sector: 2,
      route: 0,
      at: 0.66,
      offset: 0,
      power: TRACK_HOLE_POWER,
    },
    {
      id: 'eye-hole',
      kind: 'black-hole',
      sector: 3,
      route: 0,
      at: 0.7,
      offset: 0,
      power: TRACK_HOLE_POWER,
    },
  ],
});

/**
 * A crossing in a planet's shadow: can you see what is coming?
 *
 * Two lobes and a tongue. The lap runs round the sunlit limb, turns north in
 * the dark, passes under the long straight, hairpins, comes back under it
 * again, and leaves through cloud round the far limb to the bridge it has just
 * been under twice. Every bend near the crossing is in shadow, so a ship
 * without the sensors for it finds each of them late.
 *
 * It is not a figure of eight, and cannot be. A lap that crosses itself once
 * turns through nothing or through two whole circles — never one — and every
 * track here sweeps one turn clockwise because the handedness tests and the
 * chase camera stand on it. Two crossings is the fewest that keeps a single
 * turn, so the bridge is one long viaduct with the road under it twice.
 *
 * The bridge is the last sector so that it is the one that climbs: a crossing
 * lifts the later road, and a start line on top of a viaduct is worth more
 * than one underneath it.
 */
const UMBRA_SHADOW: Properties = { environment: 'shadow' };
const UMBRA_CLOUD: Properties = { environment: 'nebula' };
const UMBRA_RING: readonly Section[] = [
  sector('umbra-limb', 'The sunlit limb', [S(60), B(150, -55), B(110, -70), B(150, -55)]),
  sector('umbra-dusk', 'The terminator', [
    S(90),
    P(B(60, -85), UMBRA_SHADOW),
    P(S(293), UMBRA_SHADOW),
  ]),
  sector('umbra-night', 'The umbra', [S(60), B(46, 170), S(60)], UMBRA_SHADOW),
  sector('umbra-veil', 'The veil', [
    P(S(244.29), UMBRA_SHADOW),
    P(B(60, -85), UMBRA_CLOUD),
    P(S(71.52), UMBRA_CLOUD),
  ]),
  sector('umbra-dawn', 'The far limb', [P(B(120, -55), UMBRA_CLOUD), B(90, -70), B(120, -55)]),
  sector('umbra-bridge', 'The crossing', [S(370)]),
];

/** Two lobes and a tongue under a bridge, most of it in a planet's shadow. */
export const UMBRA_CROSSING = assemblePlan({
  name: 'Umbra Crossing',
  shape: 'crossed twice · shadow at the bends, cloud on the way out',
  // `npm run pars`, as above.
  par: 5600,
  ring: UMBRA_RING,
  splits: [
    {
      from: 0,
      grade: 'dim',
      // The chord of the limb, a sixth shorter — and in the planet's shadow,
      // so the one long bend on it arrives unannounced.
      sector: sector(
        'umbra-penumbra',
        'The penumbra',
        [B(80, -40), S(115.44), B(80, -105), S(34.71), B(80, -35)],
        UMBRA_SHADOW,
      ),
    },
    {
      from: 2,
      grade: 'dark',
      // Across the root of the tongue, in the light. Tighter than the hairpin
      // it replaces and much shorter, and the only way through this sector
      // where a ship can see the corner it is turning into.
      sector: sector('umbra-cut', 'The sunward cut', [B(44, 80), S(22.39), B(36, 90), S(9.26)]),
    },
  ],
});

/** Every track, in the order the player sees them. */
export const TRACKS: readonly Track[] = [
  KESTREL_LOOP,
  MERIDIAN_RUN,
  CINDER_COIL,
  PROVING_GROUND,
  HALO_RINGWAY,
  EVENT_HORIZON,
  UMBRA_CROSSING,
];

// ---------------------------------------------------------------------------
// Routes: the ways through a sector.
//
// A split is built by pushing the sector's own centreline sideways — out
// through the bends, or in through them — and letting the geometry say what
// that costs. Nothing about a split is authored twice: one lateral bulge
// decides its length, its bends and where it sits on screen, so a line that
// cuts the inside of a bend is shorter *and* tighter because it is the same
// line, not because two numbers were chosen to agree.
// ---------------------------------------------------------------------------

/**
 * One route through a sector, as a lateral bulge on the sector's own line.
 * A bulge of 0 is the golden path itself.
 *
 * The bulge is measured **toward the inside of whatever the line is doing**,
 * not toward one side of the screen: positive hugs the inside of every bend in
 * the sector, negative runs round the outside of every one. Pushing to a fixed
 * side was the first version and it made nonsense of any sector that turns
 * both ways — it tightened one corner and opened the next, so half the splits
 * came out longer *and* tighter, which is nobody's choice. Following the turn
 * makes the trade the same everywhere: **inside is shorter and tighter,
 * outside is longer and opens up.**
 *
 * The line is measured off the offset polyline, but its **bends are not**:
 * they come from the track's authored bends, moved sideways. Reading curvature
 * back off a polyline was an earlier version and it lied about exactly the
 * corners that matter — a 40-unit r42 hairpin came back as r60, because a
 * short bend is smeared by the samples either side of it. The arithmetic is
 * exact anyway: hugging the inside of a bend of radius `r` by `b` leaves `r-b`.
 */
/** Where a route is at a distance along it, clamped to its ends. */
export function sampleOn(route: Route, along: number): Sample {
  const cum = route.cum;
  if (along <= 0) return route.samples[0] as Sample;
  if (along >= route.length) return route.samples[route.samples.length - 1] as Sample;
  let low = 0;
  let high = cum.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((cum[mid] as number) <= along) low = mid;
    else high = mid - 1;
  }
  return route.samples[low] as Sample;
}

/**
 * Where a route is at a distance along it, **between** samples.
 *
 * `sampleOn` snaps to the sample it lands in, which is what the simulation
 * wants — a bend's radius is a fact about the bend, not something to average
 * across its edge. It is not what a camera wants. Samples are 3 units apart and
 * a ship covers 0.85 in a tick, so a snapped position holds still for three
 * ticks and then jumps the whole 3 units, and a snapped heading does not turn
 * at all and then snaps 0.043 radians. Followed by a camera that is a visible
 * shake.
 *
 * So this exists alongside `sampleOn` rather than replacing it: position and
 * heading are the only things any view needs, and they are the only things
 * here. Nothing in `src/sim` outside this file calls it.
 */
export function placeSmooth(track: Track, distance: number, routeIndex: number): Place {
  const sector = sectorOf(track, distance);
  const route = routeOf(sector, routeIndex);
  const along = alongOf(track, sector, route, distance);
  const cum = route.cum;
  const samples = route.samples;

  let low = 0;
  let high = cum.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((cum[mid] as number) <= along) low = mid;
    else high = mid - 1;
  }
  const here = samples[low] as Sample;
  const next = samples[low + 1];
  if (next === undefined) return { pos: here.pos, heading: here.heading };

  const span = (cum[low + 1] as number) - (cum[low] as number);
  const t =
    span <= 0 ? 0 : Math.min(1, Math.max(0, (along - (cum[low] as number)) / span));
  return {
    pos: {
      x: here.pos.x + (next.pos.x - here.pos.x) * t,
      y: here.pos.y + (next.pos.y - here.pos.y) * t,
    },
    heading: here.heading + shortestTurn(here.heading, next.heading) * t,
  };
}

/** Just the position and heading — what a view needs and nothing else. */
export interface Place {
  readonly pos: Vec;
  readonly heading: number;
}

/** The shortest way round from one heading to another, in (-π, π]. */
export function shortestTurn(from: number, to: number): number {
  const tau = Math.PI * 2;
  let delta = (to - from) % tau;
  if (delta > Math.PI) delta -= tau;
  if (delta <= -Math.PI) delta += tau;
  return delta;
}

/** The bend a route is in at a distance along it, if any. */
export function bendOn(route: Route, along: number): Bend | undefined {
  return route.bends.find((b) => along >= b.start && along < b.end);
}

/** The next bend on a route at or after a distance, and how far ahead it starts. */
export function nextBendOn(
  route: Route,
  along: number,
): { bend: Bend; gap: number } | undefined {
  for (const bend of route.bends) {
    if (bend.start >= along) return { bend, gap: bend.start - along };
  }
  return undefined;
}

/** The sector a canonical distance falls in. */
export function sectorOf(track: Track, distance: number): Sector {
  return track.sectors[sectorAt(track, distance)] as Sector;
}

/** A route by index, falling back to the main line if the index is not one. */
export function routeOf(sector: Sector, index: number): Route {
  return (sector.routes[index] ?? sector.routes[0]) as Route;
}

/**
 * How far along its own line a ship is, given where it is round the lap.
 *
 * Canonical distance is measured on the main line and nowhere else, so laps,
 * checkpoints and standings never have to care which way a ship went. What a
 * route changes is the exchange rate: a short line buys canonical distance
 * faster than a long one, which is exactly why it is worth taking.
 */
export function alongOf(
  track: Track,
  sector: Sector,
  route: Route,
  distance: number,
): number {
  // Canonical distance counts up across laps; a sector does not. Forgetting to
  // wrap here pinned every ship at the end of sector 0 from lap 2 onwards.
  const wrapped = ((distance % track.length) + track.length) % track.length;
  const span = sector.end - sector.start;
  const t = span <= 0 ? 0 : (wrapped - sector.start) / span;
  return Math.min(route.length, Math.max(0, t * route.length));
}

/** Where a ship is, given how far round the lap it is and which way it went. */
export function placeOn(track: Track, distance: number, routeIndex: number): Sample {
  const sector = sectorOf(track, distance);
  const route = routeOf(sector, routeIndex);
  return sampleOn(route, alongOf(track, sector, route, distance));
}

/** The inverse of `alongOf`: where a point on a route sits round the lap. */
export function canonicalOf(sector: Sector, route: Route, along: number): number {
  const t = route.length <= 0 ? 0 : along / route.length;
  return sector.start + t * (sector.end - sector.start);
}

/** Canonical distance bought per unit travelled on a route. */
export function rateOf(sector: Sector, route: Route): number {
  return route.length <= 0 ? 1 : (sector.end - sector.start) / route.length;
}

/** How a split reads next to the main line, for the board. */
export function describeRoute(sector: Sector, route: Route): string {
  const main = sector.routes[0] as Route;
  if (route === main) return 'the golden path';
  const longer = (route.length - main.length) / main.length;
  const tightest = (r: Route): number =>
    r.bends.reduce((least, b) => Math.min(least, b.radius), Infinity);
  const mine = tightest(route);
  const theirs = tightest(main);
  const length =
    Math.abs(longer) < 0.005
      ? 'same length'
      : `${Math.abs(Math.round(longer * 100))}% ${longer < 0 ? 'shorter' : 'longer'}`;
  if (!Number.isFinite(mine) || !Number.isFinite(theirs)) return length;
  const bends =
    mine < theirs * 0.97 ? 'tighter' : mine > theirs * 1.03 ? 'opens up' : 'same bends';
  return `${length} · ${bends}`;
}

/** The lowest navigation that can read a split of each grade. */
export function navFor(grade: Grade): number {
  return grade === 'clear' ? 0 : grade === 'dim' ? NAV_FOR_DIM : NAV_FOR_DARK;
}

/**
 * Which way through each sector a given navigation is allowed to plan. A split
 * it cannot read is not a choice it has — the ship can still be thrown onto
 * one at the fork, which is a different thing from choosing it.
 */
export function legalRoutes(track: Track, nav: number): readonly (readonly number[])[] {
  return track.sectors.map((sector) =>
    sector.routes.flatMap((route, i) => (navFor(route.grade) <= nav ? [i] : [])),
  );
}

/** Give a built track its sectors: the main line, plus whatever splits it has. */
/**
 * A way through a sector that is **its own road**: a sector in its own right,
 * connecting the same two checkpoints as the golden path does.
 *
 * The thing it replaces was a number. A split used to be `{ bulge: 46 }`, and
 * the route was the golden path sampled and shoved sideways — so a split had no
 * pieces, no authored bends, and no meaning independent of whatever shape it
 * happened to be applied to. Move a checkpoint and the road silently became a
 * different road, which is exactly what happened when sections landed and the
 * Kestrel's dark split had to be re-measured to get its character back.
 */
export interface SplitEdge {
  readonly sector: Section;
  /** The checkpoint it leaves, as an index into the ring. */
  readonly from: number;
  readonly grade: Grade;
}

/** A whole track, as it is authored: a ring of sectors, and the roads beside it. */
export interface TrackPlan {
  readonly name: string;
  readonly shape: string;
  readonly par: number;
  /** The golden path in order. A checkpoint falls between consecutive sectors. */
  readonly ring: readonly Section[];
  readonly splits?: readonly SplitEdge[];
  /** What the author left lying on the road, before anybody has raced on it. */
  readonly fixtures?: readonly Placement[];
}

/** Where each checkpoint is and which way it faces. Walked, never authored. */
export function checkpointPoses(ring: readonly Section[]): readonly Pose[] {
  const poses: Pose[] = [];
  let at: Pose = ORIGIN;
  for (const sector of ring) {
    poses.push(at);
    at = poseAfter(sector.pieces, at);
  }
  return poses;
}

/**
 * A route from its own pieces, walked from the checkpoint it leaves.
 *
 * `entryOffset` — how far off the golden path this road commits to — is
 * measured rather than declared: the furthest the road gets from the line,
 * signed, comparing them at the same fraction of the way through the sector,
 * which is the same mapping `alongOf` and `rateOf` use to trade one for the
 * other.
 */
function routeOfPieces(
  track: Track,
  start: number,
  span: number,
  pieces: readonly Piece[],
  from: Pose,
  id: string,
  name: string,
  grade: Grade,
): Route {
  const walked = walkPieces(pieces, from);
  const { bends, length } = walked;
  // A route has to **arrive**. The walk emits every SAMPLE_STEP and stops short
  // of the end, which is right for a closed lap — its last sample is a step
  // before the line it is about to cross — and wrong for a road that must meet
  // the next checkpoint exactly. So the end is added if the walk did not land
  // on it, and `cum` says where each sample really is rather than assuming
  // they are evenly spaced, because that last step is a short one.
  const samples = [...walked.samples];
  const cum = samples.map((_, i) => i * SAMPLE_STEP);
  const lastAt = cum[cum.length - 1] ?? 0;
  if (length - lastAt > 1e-6) {
    const end = poseAfter(pieces, from);
    const tail = bends.find((b) => b.end >= length - 1e-6);
    samples.push({
      pos: { x: end.x, y: end.y },
      heading: end.heading,
      radius: tail?.radius ?? 0,
      turn: tail?.turn ?? 0,
    });
    cum.push(length);
  }

  let entryOffset = 0;
  samples.forEach((sample, i) => {
    const fraction = length === 0 ? 0 : (cum[i] as number) / length;
    const online = sampleAt(track, start + fraction * span);
    const n = normalOf(online);
    const off = (sample.pos.x - online.pos.x) * n.x + (sample.pos.y - online.pos.y) * n.y;
    if (Math.abs(off) > Math.abs(entryOffset)) entryOffset = off;
  });

  return {
    id,
    name,
    grade,
    samples,
    cum,
    length,
    bends,
    bands: walked.bands,
    entryOffset,
  };
}

/**
 * Build a track from a plan: a ring of sectors, and the splits beside them.
 *
 * Every route — the golden path's own included — is walked from its pieces, so
 * there is one way a road becomes a line. A split has to leave its checkpoint
 * and arrive at the next one at the poses the ring has, and this says so rather
 * than assuming it.
 */
/**
 * A sector's pieces with its own properties pushed down into each of them.
 *
 * Properties are resolved **once, here**, rather than looked up at every read.
 * Two reasons. A walk only ever sees pieces, so pushing down is what lets one
 * walk serve the golden path and every split alike; and the alternative — the
 * race tick asking "what sector am I in, and what did it say?" every tick —
 * would put the sector back inside the hot loop that `alongOf` exists to keep
 * it out of.
 */
export function resolvePieces(sector: Section): readonly Piece[] {
  if (sector.properties === undefined) return sector.pieces;
  return sector.pieces.map((piece) => {
    const properties = mergeProperties(sector.properties, piece.properties);
    return properties === undefined ? piece : { ...piece, properties };
  });
}

export function assemblePlan(plan: TrackPlan): Track {
  const closure = closureOf(plan.ring);
  if (closure.length <= 0) {
    // Separate from the message below because it is a different mistake: this
    // ring closes perfectly, it just never goes anywhere. A lap of zero length
    // divides by zero everywhere canonical distance is used.
    throw new Error(`${plan.name}: the ring has no length — there is nothing to race on.`);
  }
  if (!closure.closed) {
    throw new Error(
      `${plan.name}: the ring does not close — ${closure.gap.toFixed(1)} units and ` +
        `${((closure.turn * 180) / Math.PI).toFixed(1)}° out.`,
    );
  }
  // A sector with no road in it is not a sector, it is a checkpoint sitting on
  // top of the next checkpoint. Nothing crashes — but the two compare equal, so
  // `sectorAt` never returns the empty one, and a ship is never *in* it: a
  // fixture placed there can never bite and a split beside it is unreachable.
  // The builder makes empty sectors on purpose (that is what inserting one
  // does), so this is the line between editing a ring and racing on it.
  const hollow = plan.ring.findIndex((sector) => spanOf(resolvePieces(sector)) <= 0);
  if (hollow >= 0) {
    throw new Error(
      `${plan.name}: sector ${hollow + 1} is empty — a sector with no road in it ` +
        `puts two checkpoints in the same place.`,
    );
  }
  // Every road has to arrive. A split that misses its checkpoint is not a
  // slightly-wrong road, it is a road that teleports the ship at one end — and
  // it draws and exports perfectly happily, which is exactly why this refuses
  // rather than warns. `splitFaults` was written for this in stage 3 and then
  // nothing called it, so a bad plan was only ever caught by eye.
  const faults = splitFaults(plan);
  if (faults.length > 0) {
    const worst = faults
      .map((f) => `${f.split.sector.id} misses checkpoint ${(f.split.from + 1) % plan.ring.length} by ${f.gap.toFixed(1)} units and ${((f.turn * 180) / Math.PI).toFixed(1)}°`)
      .join('; ');
    throw new Error(`${plan.name}: ${worst}.`);
  }
  const marks = checkpointsOf(plan.ring);
  const poses = checkpointPoses(plan.ring);
  const base = buildTrack(plan.name, plan.ring.flatMap(resolvePieces), marks);

  const sectors: Sector[] = plan.ring.map((sector, index) => {
    const start = marks[index] as number;
    const end = index + 1 < marks.length ? (marks[index + 1] as number) : base.length;
    const span = end - start;
    const here = poses[index] as Pose;
    const mine = (plan.splits ?? []).filter((split) => split.from === index);
    return {
      index,
      start,
      end,
      routes: [
        routeOfPieces(
          base,
          start,
          span,
          resolvePieces(sector),
          here,
          `s${index}-main`,
          'The golden path',
          'clear',
        ),
        ...mine.map((split, i) =>
          routeOfPieces(
            base,
            start,
            span,
            resolvePieces(split.sector),
            here,
            `s${index}-${i}`,
            split.sector.name,
            split.grade,
          ),
        ),
      ],
    };
  });

  let min = base.bounds.min;
  let max = base.bounds.max;
  for (const sector of sectors) {
    for (const route of sector.routes) {
      for (const sample of route.samples) {
        min = { x: Math.min(min.x, sample.pos.x), y: Math.min(min.y, sample.pos.y) };
        max = { x: Math.max(max.x, sample.pos.x), y: Math.max(max.y, sample.pos.y) };
      }
    }
  }
  return {
    ...base,
    shape: plan.shape,
    par: plan.par,
    sectors,
    fixtures: plan.fixtures ?? [],
    bounds: { min, max },
  };
}

/**
 * A split authored the way a builder authors one: **peel off, then find the way
 * back.** You lay the pieces that give the road its character — swing out, run
 * wide, dive inside — and the connector works out the curve-straight-curve that
 * returns it to the checkpoint the golden path is about to reach.
 *
 * This is why the connector was worth generalising. Closing a ring and closing a
 * split are the same problem: a start pose, a goal pose, and the smallest thing
 * that joins them.
 */
export function splitThrough(
  ring: readonly Section[],
  from: number,
  id: string,
  name: string,
  lead: readonly Piece[],
  radius: number,
): Section {
  const poses = checkpointPoses(ring);
  const here = poses[from];
  const next = poses[(from + 1) % poses.length];
  if (here === undefined || next === undefined) {
    throw new Error(`${id}: no checkpoint ${from}`);
  }
  const tail = connector(poseAfter(lead, here), next, radius);
  if (tail === undefined) {
    throw new Error(
      `${id}: no way back to checkpoint ${(from + 1) % poses.length} at radius ${radius}`,
    );
  }
  return { id, name, pieces: [...lead, ...tail] };
}

/**
 * How far each split is from meeting the checkpoint it should arrive at. Empty
 * when every road in the plan joins up — which is what a builder needs to say.
 */
export function splitFaults(
  plan: TrackPlan,
): readonly { readonly split: SplitEdge; readonly gap: number; readonly turn: number }[] {
  const poses = checkpointPoses(plan.ring);
  const faults = [];
  for (const split of plan.splits ?? []) {
    const here = poses[split.from];
    const next = poses[(split.from + 1) % poses.length];
    if (here === undefined || next === undefined) continue;
    const landed = poseAfter(split.sector.pieces, here);
    const gap = Math.hypot(landed.x - next.x, landed.y - next.y);
    const turn = Math.abs(wrapAngle(landed.heading - next.heading));
    if (gap > 0.5 || turn > 0.01) faults.push({ split, gap, turn });
  }
  return faults;
}
