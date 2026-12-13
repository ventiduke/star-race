// The circuit the arena game is raced on, and what the race reads off it.
//
// One circuit, on purpose. A build is easier to judge when the question it is
// answering does not change every race; more circuits come back when the rules
// they would vary are known to be fun.
//
// The shape is authored in the same pieces every track in this repo is — a
// straight is `S`, a bend is `B` — because the renderer already knows how to
// draw those. What this file adds is the *reading*: unit by unit, is this a
// straight, a corner (and how tight), or a debris field.

import {
  assemblePlan,
  B,
  bandIn,
  bendOn,
  P,
  S,
  sector,
  type Grade,
  type Piece,
  type Properties,
  type Route,
  type Sector,
  type Track,
} from '../../sim/track';
import { LANE_HOLD, TIGHT_RADIUS, WELL_GRIP } from './tuning';

// A half, walked twice. Half a lap that turns through exactly 180° closes on
// itself when repeated, so the loop cannot fail to shut. Each half is the four
// things a build can be good at, in order: a straight to be fast on, a sweep to
// carry speed through, a chicane and a hairpin to have grip for — and the run
// out of the hairpin to have acceleration for.
const SWEEP = [B(84, 90), S(72)];
const CHICANE = [B(48, -60), S(24), B(48, 60), S(60)];
const HAIRPIN = [B(40, 90)];

/** The Long Bow: how far on along the straight before it turns, and how wide its turns. */
const BOW = [212, 120] as const;
/** The Sling: how far on. Its turn is as wide as an end allows. */
const SLING_OUT = 270;
/** The Breakers: how far on, how wide, and how many degrees of each turn are in the rock. */
const BREAKERS = [175, 150, 30] as const;
/** The Ion Lane: how far on, and how wide. Both its turns are storm. */
const ION = [222, 175] as const;
/**
 * A lane beside a straight: the radius of its four bends, how many degrees each
 * swings through, and the ramp between a pair. Chosen so the lane stands a
 * road's width and a bit clear of the ring and still fits the straight.
 */
const LANE = [130, 32, 60] as const;

// The ring is cut into four at the places a road can leave it and come back:
// the two straights, and the two ends — south, east, north and west, as they
// lie on the map. A lap is exactly the lap it always was; the cuts are only
// where a gate stands.
const STRAIGHT = 380;
const RING = [
  sector('south', 'South', [S(STRAIGHT)]),
  sector('east', 'East', [...SWEEP, ...CHICANE, ...HAIRPIN]),
  sector('north', 'North', [
    S(131),
    // The one stretch of the ring that hurts.
    P(S(118), { environment: 'debris' }),
    S(131),
  ]),
  sector('west', 'West', [...SWEEP, ...CHICANE, ...HAIRPIN]),
];

// ---------------------------------------------------------------------------
// THE OUTINGS
//
// Every side of the circuit has the ring through it, and roads that leave the
// ring at the gate into that side and are back on it at the gate out — so a
// ship on any of them is in the same place at both ends. What differs in
// between is how far it is, how hard it turns and what it flies through.
//
// **They are not all there from the start.** A season begins on the ring alone
// and the circuit grows: after the first cut one outing opens on each side;
// after the second and the third, a longer one. The lap a fast ship flies in
// race nine is half as long again as the one everybody flew in race one.
//
// Every outing goes round the *outside*. The infield is right there and a road
// across it would be forty per cent shorter than the lap it skips — there is
// no price that makes that a choice rather than the answer.
//
// Round an end, the ring is short and slow: a sweep, a chicane and a hairpin,
// three of them tight enough to run wide in. An outing there is a loop, much
// longer and much faster, and comes out about even — which leaves room for
// each to be *for* something:
//   - The Long Bow is clean and never tightens. Nobody has run wide on it.
//   - The Breakers is the quick way and it is full of rock.
//   - The Ion Lane is the slow way, through a storm that charges every ability.
//   - The Sling goes round a gravity well that holds the ship in the turn, so
//     the only limit on it is the engine. It is the longest road there is.
//
// Beside a straight nothing is quicker than the straight, so an outing there
// is a lane — on rails, so its bends cost next to nothing — that is a little
// further, out of everybody's tow, and pays in something that is not time:
//   - The Pit Lane, north, goes round the debris and mends the hull.
//   - The Salvage Lane, south, pays a credit every time it is flown.
// ---------------------------------------------------------------------------

/** What the chicane does to the road: how far across it carries it, and how far on. */
const CHICANE_ACROSS = 2 * 48 * (1 - Math.cos(Math.PI / 3)) + 24 * Math.sin(Math.PI / 3);
const CHICANE_ALONG = 2 * 48 * Math.sin(Math.PI / 3) + 24 * Math.cos(Math.PI / 3);
/** From the gate into an end to the gate out of it: along the straight, and across to the other one. */
const END_OVER = 84 + CHICANE_ACROSS - 40;
const END_UP = 84 + 72 + CHICANE_ALONG + 60 + 40;

/**
 * A road round the outside of an end is: on along the straight it was on, a
 * quarter turn, across, a quarter turn, and back. Given how far on and how
 * wide the turns, this is the rest — worked out, so a road cannot miss its gate.
 */
function legs(out: number, radius: number): { up: number; back: number } {
  const up = END_UP - 2 * radius;
  const back = out - END_OVER;
  if (up < -1e-9 || back < 0) throw new Error('an arm round the end does not fit');
  return { up: Math.max(0, up), back };
}

/** Only pieces with some road in them: a straight of no length is not a piece. */
const laid = (pieces: readonly Piece[]): Piece[] =>
  pieces.filter((piece) => piece.kind !== 'straight' || piece.length > 1e-6);

/** The widest a quarter turn can be and still fit between the straights. */
const HALF_ROUND = END_UP / 2;

// What a stretch is made of, in the track module's words. It has no words for
// a well, a dock or salvage, so those borrow the nearest it has: a shadow for
// a well, and a pocket of one size or another for the two that give something.
const DEBRIS = { environment: 'debris' } as const;
const STORM = { environment: 'nebula' } as const;
const WELL = { environment: 'shadow' } as const;
const SALVAGE = { pocket: 1 } as const;
const DOCK = { pocket: 2 } as const;

/** What a stretch of road is, read back off what it was written as. */
export type Stretch = 'debris' | 'storm' | 'well' | 'dock' | 'salvage';
export const STRETCHES: readonly Stretch[] = ['debris', 'storm', 'well', 'dock', 'salvage'];

export function stretchOf(properties: Properties | undefined): Stretch | undefined {
  if (properties === undefined) return undefined;
  if (properties.environment === 'debris') return 'debris';
  if (properties.environment === 'nebula') return 'storm';
  if (properties.environment === 'shadow') return 'well';
  if (properties.pocket === 2) return 'dock';
  if ((properties.pocket ?? 0) > 0) return 'salvage';
  return undefined;
}

/**
 * A lane beside a straight: swing out to the right of travel — the outside of
 * the circuit — run alongside, swing back. The four bends are the same, so it
 * arrives pointing the way it left. All of it is `what`, from the gate in to
 * the gate out.
 */
function lane(what: Properties): Piece[] {
  const [radius, swing, ramp] = LANE;
  const a = (swing * Math.PI) / 180;
  // What one swing covers along the straight: two bends and the ramp between.
  const along = 2 * radius * Math.sin(a) + ramp * Math.cos(a);
  const run = STRAIGHT - 2 * along;
  if (run < 0) throw new Error('a lane does not fit beside the straight');
  return laid([
    P(B(radius, -swing), what),
    P(S(ramp), what),
    P(B(radius, swing), what),
    P(S(run), what),
    P(B(radius, swing), what),
    P(S(ramp), what),
    P(B(radius, -swing), what),
  ]);
}

function longBow(): Piece[] {
  const [out, radius] = BOW;
  const { up, back } = legs(out, radius);
  return laid([S(out), B(radius, 90), S(up), B(radius, 90), S(back)]);
}

function sling(): Piece[] {
  const out = SLING_OUT;
  const { back } = legs(out, HALF_ROUND);
  return laid([S(out), P(B(HALF_ROUND, 90), WELL), P(B(HALF_ROUND, 90), WELL), S(back)]);
}

function breakers(): Piece[] {
  const [out, radius, rough] = BREAKERS;
  const { up, back } = legs(out, radius);
  return laid([
    S(out),
    B(radius, 90 - rough),
    P(B(radius, rough), DEBRIS),
    P(S(up), DEBRIS),
    P(B(radius, rough), DEBRIS),
    B(radius, 90 - rough),
    S(back),
  ]);
}

function ionLane(): Piece[] {
  const [out, radius] = ION;
  const { up, back } = legs(out, radius);
  return laid([S(out), P(B(radius, 90), STORM), S(up), P(B(radius, 90), STORM), S(back)]);
}

/** What each outing trades, in one line, by its name. */
const ARM_NOTES: Record<string, string> = {
  'The Long Bow': 'Longer, and one wide curve all the way round. No tight corners: nobody runs wide here.',
  'The Sling': 'The longest way, round a gravity well that holds the ship in the turn: as fast as the engine goes.',
  'The Breakers': 'The quick way round, through a debris field. It costs hull every lap.',
  'The Ion Lane': 'Slower, through an ion storm: no ability fires inside it, and all of them charge 4× as fast.',
  'The Pit Lane': 'Round the debris, and the hull is mended on the way. A little slower.',
  'The Salvage Lane': 'Pays a credit every lap it is flown. A little slower, and nothing else.',
};

const MAIN_NOTES: Record<string, string> = {
  south: 'The grid and the line. Nothing is quicker.',
  east: 'The short way: a sweep, a chicane and a hairpin. Three tight corners to run wide in.',
  north: 'Straight through the debris. Quick, and it costs hull.',
  west: 'The short way: a sweep, a chicane and a hairpin. Three tight corners to run wide in.',
};

const MAIN_NAMES: Record<string, string> = {
  south: 'The Straight',
  east: 'The Esses',
  north: 'The Field',
  west: 'The Esses',
};

/**
 * Which cut opens an outing: 1, 2 or 3. The track module grades a split by
 * how hard it is to see, in three steps, and that is borrowed for it.
 */
const STAGE_OF: Record<Grade, number> = { clear: 1, dim: 2, dark: 3 };
const GRADE_OF: readonly Grade[] = ['clear', 'clear', 'dim', 'dark'];
const opens = (stage: 1 | 2 | 3): Grade => GRADE_OF[stage] as Grade;

export const TESSALY_RING: Track = assemblePlan({
  name: 'Tessaly Ring',
  shape: 'short · two straights, two chicanes, two hairpins',
  par: 0,
  ring: RING,
  splits: [
    { from: 0, grade: opens(1), sector: sector('south-salvage', 'The Salvage Lane', lane(SALVAGE)) },
    { from: 1, grade: opens(1), sector: sector('east-bow', 'The Long Bow', longBow()) },
    { from: 1, grade: opens(3), sector: sector('east-sling', 'The Sling', sling()) },
    { from: 2, grade: opens(1), sector: sector('north-pit', 'The Pit Lane', lane(DOCK)) },
    { from: 3, grade: opens(1), sector: sector('west-breakers', 'The Breakers', breakers()) },
    { from: 3, grade: opens(2), sector: sector('west-ion', 'The Ion Lane', ionLane()) },
  ],
});

export interface Corner {
  readonly index: number;
  /** Where it starts and ends, in whole units from the line. */
  readonly start: number;
  readonly end: number;
  readonly radius: number;
  /** +1 turning left, -1 turning right. */
  readonly turn: number;
  /** Tight enough to be run wide in. */
  readonly tight: boolean;
}

/** One way through a fork. */
export interface Arm {
  /** Which of the sector's roads it is: 0 is the ring. */
  readonly route: number;
  readonly id: string;
  readonly name: string;
  readonly what: string;
  /** The cut that opens it: 1, 2 or 3. The ring is 0: it is always there. */
  readonly stage: number;
  /** What it is made of, if it is made of anything. */
  readonly stretch: Stretch | undefined;
  /** How long it is, in units actually flown. */
  readonly length: number;
}

/** A stretch of the lap with more than one way through it. */
export interface Fork {
  /** Which sector of the track it is. */
  readonly sector: number;
  readonly id: string;
  readonly name: string;
  readonly start: number;
  readonly end: number;
  /** The ring first. */
  readonly arms: readonly Arm[];
}

/**
 * Which way a ship means to go: a road for every sector of the track, 0 for
 * the ring. Sectors with one road are in it too, so it lines up with the track.
 */
export type Plan = readonly number[];

/**
 * The lap as one ship flies it: one entry per unit of the ring, read off
 * whichever road its plan takes there.
 *
 * Distance is always the ring's. A ship on an arm that is a third longer than
 * the stretch of ring it replaces covers the ring's units at three quarters
 * of its speed — `rate` — and that is the whole of how an arm is longer. Laps,
 * gaps and the order never have to know which way anybody went.
 */
export interface Reading {
  /** Radius of the bend at each unit, 0 on a straight. */
  readonly radius: Float32Array;
  /** Which corner each unit is in, or -1. */
  readonly cornerAt: Int16Array;
  readonly corners: readonly Corner[];
  readonly debris: Uint8Array;
  /** An ion storm: abilities charge faster in it. */
  readonly storm: Uint8Array;
  /** A gravity well: it holds a ship in the turn. */
  readonly well: Uint8Array;
  /**
   * How much a bend here holds a ship: what its grip is multiplied by. 1 on
   * open road, more in a well, and more again in a lane, which is on rails.
   */
  readonly hold: Float32Array;
  /** A dock: the hull is mended in it. */
  readonly dock: Uint8Array;
  /** Salvage: flying it pays. */
  readonly salvage: Uint8Array;
  /** Units of the ring covered for each unit flown here. 1 on the ring. */
  readonly rate: Float32Array;
  /** Which road this is: the sector times eight, plus the road through it. */
  readonly road: Int16Array;
}

/** The circuit as the race reads it. Its own arrays are the ring's. */
export interface Layout extends Reading {
  readonly track: Track;
  /** Whole units in a lap. */
  readonly length: number;
  readonly forks: readonly Fork[];
  /** How many sectors a plan has to speak for. */
  readonly sectors: number;
  /** Share of the lap that is straight, corner and debris: what the ring asks for. */
  readonly makeup: { readonly straight: number; readonly corner: number; readonly debris: number };
}

/** Two roads a ship cannot reach across: the same stretch of lap, a different way through. */
export const apart = (a: number, b: number): boolean => a !== b && a >> 3 === b >> 3;

/** Find the corners in a lap's worth of radii, and say which unit is in which. */
function cornersOf(
  length: number,
  radius: Float32Array,
  turn: Int8Array,
): { corners: Corner[]; cornerAt: Int16Array } {
  const cornerAt = new Int16Array(length).fill(-1);
  const corners: Corner[] = [];
  let u = 0;
  while (u < length) {
    if ((radius[u] as number) === 0) {
      u += 1;
      continue;
    }
    const start = u;
    const r = radius[u] as number;
    const t = turn[u] as number;
    while (u < length && radius[u] === r && turn[u] === t) u += 1;
    const index = corners.length;
    corners.push({ index, start, end: u, radius: r, turn: t, tight: r <= TIGHT_RADIUS });
    for (let i = start; i < u; i += 1) cornerAt[i] = index;
  }

  // A corner that straddles the line is one corner, not two: without this the
  // last hairpin of the lap would be entered twice and could be run wide twice.
  const first = corners[0];
  const last = corners[corners.length - 1];
  if (
    first !== undefined &&
    last !== undefined &&
    first !== last &&
    first.start === 0 &&
    last.end === length &&
    first.radius === last.radius &&
    first.turn === last.turn
  ) {
    corners.shift();
    for (let i = 0; i < length; i += 1) {
      const c = cornerAt[i] as number;
      if (c === 0) cornerAt[i] = corners.length - 1;
      else if (c > 0) cornerAt[i] = c - 1;
    }
    corners.forEach((corner, index) => {
      corners[index] = { ...corner, index };
    });
  }
  return { corners, cornerAt };
}

/** The ring's units that fall in a sector. */
function unitsOf(sector: Sector, length: number): [number, number] {
  return [Math.ceil(sector.start), Math.min(length, Math.ceil(sector.end))];
}

export function layoutOf(track: Track): Layout {
  const length = Math.round(track.length);
  const radius = new Float32Array(length);
  const turn = new Int8Array(length);
  const debris = new Uint8Array(length);
  const storm = new Uint8Array(length);
  const well = new Uint8Array(length);
  const dock = new Uint8Array(length);
  const salvage = new Uint8Array(length);
  const hold = new Float32Array(length).fill(1);
  const rate = new Float32Array(length).fill(1);
  const road = new Int16Array(length);

  // Straight from the bends the track was built with, not from sampling: a
  // sample every three units would smear a corner's edge across three of ours.
  for (const bend of track.bends) {
    for (let u = Math.ceil(bend.start); u < bend.end; u += 1) {
      const i = ((u % length) + length) % length;
      radius[i] = bend.radius;
      turn[i] = bend.turn;
    }
  }
  for (const band of track.bands) {
    const kind = band.properties.environment;
    if (kind !== 'debris' && kind !== 'nebula') continue;
    for (let u = Math.ceil(band.start); u < band.end; u += 1) {
      (kind === 'debris' ? debris : storm)[((u % length) + length) % length] = 1;
    }
  }
  for (const sector of track.sectors) {
    const [from, to] = unitsOf(sector, length);
    for (let u = from; u < to; u += 1) road[u] = sector.index << 3;
  }

  const { corners, cornerAt } = cornersOf(length, radius, turn);

  const forks: Fork[] = track.sectors
    .filter((sector) => sector.routes.length > 1)
    .map((sector) => {
      const id = sector.routes[0]?.id ?? `s${sector.index}`;
      const key = RING[sector.index]?.id ?? id;
      return {
        sector: sector.index,
        id: key,
        name: RING[sector.index]?.name ?? `Sector ${sector.index + 1}`,
        start: sector.start,
        end: sector.end,
        arms: sector.routes.map((route, index) => ({
          route: index,
          id: index === 0 ? `${key}-ring` : route.id,
          name: index === 0 ? (MAIN_NAMES[key] ?? 'The ring') : route.name,
          what: index === 0 ? (MAIN_NOTES[key] ?? '') : (ARM_NOTES[route.name] ?? ''),
          stage: index === 0 ? 0 : STAGE_OF[route.grade],
          stretch: index === 0 ? undefined : route.bands.map((band) => stretchOf(band.properties)).find((k) => k !== undefined),
          length: route.length,
        })),
      };
    });

  let bent = 0;
  let rough = 0;
  for (let i = 0; i < length; i += 1) {
    if ((radius[i] as number) > 0) bent += 1;
    if (debris[i] === 1) rough += 1;
  }
  return {
    track,
    length,
    radius,
    cornerAt,
    corners,
    debris,
    storm,
    well,
    hold,
    dock,
    salvage,
    rate,
    road,
    forks,
    sectors: track.sectors.length,
    makeup: {
      straight: (length - bent) / length,
      corner: bent / length,
      debris: rough / length,
    },
  };
}

/** The plan that stays on the ring all the way round. */
export const ringPlan = (layout: Layout): Plan => Array.from({ length: layout.sectors }, () => 0);

/** A plan with one fork flown a different way. */
export const withArm = (plan: Plan, sector: number, route: number): Plan =>
  plan.map((was, index) => (index === sector ? route : was));

/**
 * A plan cut down to the roads a ship can reach: `reach` is how many stages of
 * outing are open to it — one for every cut there has been, and one more for
 * each navigation system it carries. A road that is not open yet is not a
 * choice it has, and the ship stays on the ring there. The rule lives here, in
 * the simulation, and not in the screen that drew the buttons.
 */
export function legalPlan(layout: Layout, plan: Plan | undefined, reach: number): Plan {
  const out = Array.from({ length: layout.sectors }, () => 0);
  if (plan === undefined) return out;
  for (const fork of layout.forks) {
    const arm = fork.arms[plan[fork.sector] ?? 0];
    if (arm !== undefined && arm.stage <= reach) out[fork.sector] = arm.route;
  }
  return out;
}

const READINGS = new WeakMap<Layout, Map<string, Reading>>();

/**
 * The lap as a plan flies it. Worked out once for each plan and kept: ten
 * ships have at most a handful of plans between them.
 */
export function readingOf(layout: Layout, plan: Plan): Reading {
  if (plan.every((route) => route === 0)) return layout;
  const key = plan.join(',');
  let kept = READINGS.get(layout);
  if (kept === undefined) {
    kept = new Map();
    READINGS.set(layout, kept);
  }
  const known = kept.get(key);
  if (known !== undefined) return known;

  const { length, track } = layout;
  const radius = Float32Array.from(layout.radius);
  const debris = Uint8Array.from(layout.debris);
  const storm = Uint8Array.from(layout.storm);
  const well = Uint8Array.from(layout.well);
  const dock = Uint8Array.from(layout.dock);
  const salvage = Uint8Array.from(layout.salvage);
  const hold = Float32Array.from(layout.hold);
  const rate = Float32Array.from(layout.rate);
  const road = Int16Array.from(layout.road);
  // Which way each unit turns is not kept on the layout; the corners are.
  const turn = new Int8Array(length);
  for (const corner of layout.corners) {
    for (let u = 0; u < length; u += 1) if (layout.cornerAt[u] === corner.index) turn[u] = corner.turn;
  }

  for (const sector of track.sectors) {
    const index = plan[sector.index] ?? 0;
    const route: Route | undefined = sector.routes[index];
    if (index === 0 || route === undefined) continue;
    const span = sector.end - sector.start;
    const [from, to] = unitsOf(sector, length);
    for (let u = from; u < to; u += 1) {
      // The middle of the unit, so a bend's edge lands on the unit it is mostly in.
      const along = ((u + 0.5 - sector.start) / span) * route.length;
      const bend = bendOn(route, along);
      const kind = stretchOf(bandIn(route.bands, along)?.properties);
      radius[u] = bend?.radius ?? 0;
      turn[u] = bend?.turn ?? 0;
      debris[u] = kind === 'debris' ? 1 : 0;
      storm[u] = kind === 'storm' ? 1 : 0;
      well[u] = kind === 'well' ? 1 : 0;
      dock[u] = kind === 'dock' ? 1 : 0;
      salvage[u] = kind === 'salvage' ? 1 : 0;
      hold[u] = kind === 'well' ? WELL_GRIP : kind === 'dock' || kind === 'salvage' ? LANE_HOLD : 1;
      rate[u] = span / route.length;
      road[u] = (sector.index << 3) + index;
    }
  }

  const { corners, cornerAt } = cornersOf(length, radius, turn);
  const reading: Reading = { radius, cornerAt, corners, debris, storm, well, hold, dock, salvage, rate, road };
  kept.set(key, reading);
  return reading;
}

export const ARENA: Layout = layoutOf(TESSALY_RING);
