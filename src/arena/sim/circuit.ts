// The circuit the arena game is raced on, and what the race reads off it.
//
// One circuit, on purpose. A build is easier to judge when the question it is
// answering does not change every race; more circuits come back when the rules
// they would vary are known to be fun. It does grow, though: see the outings.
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
import { makeRng } from '../../sim/rng';
import {
  BRANCH_CHANCE,
  BRANCH_FROM,
  BRANCH_HOLD,
  DEBRIS_FIELD,
  FULL_SEASON,
  GROW_END,
  GROW_ROUGH,
  GROW_STRAIGHT,
  INSIDE_CHANCE,
  LANE_HOLD,
  LOOP_HOLD,
  TIGHT_RADIUS,
  type SeasonShape,
} from './tuning';

// The ring is two halves the same, so that it closes: a straight to be fast
// on, a sweep to carry speed through, a chicane and a hairpin to have grip
// for — and the run out of the hairpin to have acceleration for.
const STRAIGHT = 380;
const SWEEP = B(84, 90);
/** The straight up to the chicane, the chicane, and the straight away from it. */
const ESSES = [S(72), B(48, -60), S(24), B(48, 60), S(60)];
const HAIRPIN = B(40, 90);

// ---------------------------------------------------------------------------
// WHERE THE ROADS PART
//
// The circuit has four sides, as it lies on the map: the south straight, the
// east end, the north straight and the west end. **In the middle of each side
// the road forks, and comes back together before the corner.** The corners
// themselves — the sweeps, the hairpins, the ends of the straights — are one
// road, where everybody is together again.
//
// So the ring is cut into nine: a fork in the middle of each side, and the
// stretch of plain ring between one fork and the next.
// ---------------------------------------------------------------------------

/** How much straight is left plain at each end of one, either side of its fork. */
const APRON = 60;
const LANE_SPAN = STRAIGHT - 2 * APRON;
/** The debris on the north straight (`DEBRIS_FIELD`), and the clear road either side of it inside the fork. */
const FIELD = DEBRIS_FIELD;
const FIELD_APRON = (LANE_SPAN - FIELD) / 2;

/**
 * The ring, with whatever has been added to it. What is added to a straight
 * goes on the end of it, before the sweep; what is added to an end goes after
 * the sweep, before the chicane. Never inside a fork: a fork is the same
 * place on every circuit.
 */
const ringOf = (more: Record<Side, readonly Piece[]>) => [
  sector('south-in', 'The line', [S(APRON)]),
  sector('south', 'South', [S(LANE_SPAN)]),
  sector('south-east', 'The first sweep', [S(APRON), ...more.south, SWEEP, ...more.east]),
  sector('east', 'East', ESSES),
  sector('north-east', 'The east hairpin', [HAIRPIN, S(APRON)]),
  sector('north', 'North', [
    S(FIELD_APRON),
    // The one stretch of the ring that hurts, to begin with.
    P(S(FIELD), { environment: 'debris' }),
    S(FIELD_APRON),
  ]),
  sector('north-west', 'The second sweep', [S(APRON), ...more.north, SWEEP, ...more.west]),
  sector('west', 'West', ESSES),
  sector('south-west', 'The west hairpin', [HAIRPIN]),
];

// ---------------------------------------------------------------------------
// THE OUTINGS
//
// An outing leaves the ring at the gate into a fork and is back on it at the
// gate out, so a ship on any road through a fork is in the same place at both
// ends. What differs in between is how far it is and what it flies through.
//
// **Which forks there are, and what is on them, changes with every stage.** A
// season starts on the ring alone. In the second stage two sides have a fork,
// in the third three, and in the last all four — and each time they are dealt
// again: which sides, what shape the road is, and what it is made of. A racer
// chooses a way round a circuit they have not flown, three times a season,
// and flies it for the four races of the stage.
//
// Every outing is banked: its bends hold a ship harder than open road does,
// by an amount that goes with what it is made of. That is what lets a road
// with four corners in it be as quick as the chicane it goes round.
//
// Beside a straight, an outing is a lane: nothing is quicker than a straight,
// so it costs a little and pays in something that is not time. Round the
// chicane, an outing is a loop out and back — outward, or into the infield —
// longer than the chicane and faster through it. And late in a season a loop
// may have a second road that splits off it, further out, and comes back to
// it before it comes back to the ring.
// ---------------------------------------------------------------------------

export type Side = 'south' | 'east' | 'north' | 'west';
/** What an outing is made of. Plain is nothing: a road that is only a road. */
export type Effect = Stretch | 'plain';

/**
 * One piece of growing: the side whose new road has something on it, and what.
 * The side across from it grows by as much, and has nothing on it — that is
 * what closes the ring.
 */
export interface GrowSpec {
  readonly side: Side;
  readonly effect: 'plain' | 'debris' | 'storm' | 'well';
}

/** One fork of one race's circuit, as it is dealt. */
export interface SplitSpec {
  readonly side: Side;
  readonly effect: Effect;
  /** A loop that goes into the infield rather than out. For the ends; a lane is always outside. */
  readonly inside?: boolean;
  /** A second road that splits off this one, further out: what it is made of. Outward loops only. */
  readonly branch?: Effect;
}

/**
 * A lane beside a straight: the radius of its four bends, how many degrees each
 * swings through, and the ramp between a pair. Chosen so the lane stands a
 * road's width and a bit clear of the ring and still fits its fork.
 */
const LANE = [60, 45, 50] as const;
/** A loop round the chicane: the radius it leaves and rejoins the ring on, and the radius of its two far corners. */
const LOOP = [40, 70] as const;
/** How far out a loop runs before it turns for home: outward, and into the infield, where the way back is the long one. */
const LOOP_OUT = 72;
const LOOP_IN = 8;
/** How much further the road that splits off a loop goes. */
const BRANCH_ON = 60;
/** How many degrees of each far corner of a loop made of rock are in the rock. */
const ROUGH = 60;

/** What the chicane does to the road: how far across it carries it, and how far on. */
const CHICANE_ACROSS = 2 * 48 * (1 - Math.cos(Math.PI / 3)) + 24 * Math.sin(Math.PI / 3);
const CHICANE_ALONG = 2 * 48 * Math.sin(Math.PI / 3) + 24 * Math.cos(Math.PI / 3);
/** From the gate into an end's fork to the gate out of it: on the way it was going, and across. */
const ESSES_ON = 72 + CHICANE_ALONG + 60;

/** Only pieces with some road in them: a straight of no length is not a piece. */
const laid = (pieces: readonly Piece[]): Piece[] =>
  pieces.filter((piece) => piece.kind !== 'straight' || piece.length > 1e-6);

/** What a stretch of road is, read back off what it was written as. */
export type Stretch = 'debris' | 'storm' | 'well' | 'dock' | 'salvage';

// What a stretch is made of, in the track module's words. It has no words for
// a well, a dock or salvage, so those borrow the nearest it has: a shadow for
// a well, and a pocket of one size or another for the two that give something.
const WRITTEN: Record<Stretch, Properties> = {
  debris: { environment: 'debris' },
  storm: { environment: 'nebula' },
  well: { environment: 'shadow' },
  salvage: { pocket: 1 },
  dock: { pocket: 2 },
};

export function stretchOf(properties: Properties | undefined): Stretch | undefined {
  if (properties === undefined) return undefined;
  if (properties.environment === 'debris') return 'debris';
  if (properties.environment === 'nebula') return 'storm';
  if (properties.environment === 'shadow') return 'well';
  if (properties.pocket === 2) return 'dock';
  if ((properties.pocket ?? 0) > 0) return 'salvage';
  return undefined;
}

/** A piece made of something, or left as it is when the something is nothing. */
export const made = (piece: Piece, effect: Effect): Piece => (effect === 'plain' ? piece : P(piece, WRITTEN[effect]));

/**
 * A lane beside a straight: swing out to the right of travel — the outside of
 * the circuit — run alongside, swing back. The four bends are the same, so it
 * arrives pointing the way it left. All of it is the one thing, from the gate
 * in to the gate out.
 */
function lane(effect: Effect): Piece[] {
  const [radius, swing, ramp] = LANE;
  const a = (swing * Math.PI) / 180;
  // What one swing covers along the straight: two bends and the ramp between.
  const along = 2 * radius * Math.sin(a) + ramp * Math.cos(a);
  const run = LANE_SPAN - 2 * along;
  if (run < 0) throw new Error('a lane does not fit in its fork');
  return laid(
    [B(radius, -swing), S(ramp), B(radius, swing), S(run), B(radius, swing), S(ramp), B(radius, -swing)].map(
      (piece) => made(piece, effect),
    ),
  );
}

/** A corner cut in two, so that part of it can be something the rest is not. */
const split = (corner: Piece, degrees: number): [Piece, Piece] => {
  if (corner.kind !== 'bend') throw new Error('only a bend can be split');
  const sign = Math.sign(corner.sweep);
  return [B(corner.radius, sign * (Math.abs(corner.sweep) - degrees)), B(corner.radius, sign * degrees)];
};

/**
 * A loop round the chicane, in three parts: the way out from the ring, the far
 * end, and the way back. Out to one side, round two corners and home — and the
 * ring has moved across by the chicane's width while it was away, which the
 * way back is that much shorter for going outward and that much longer for
 * going in.
 *
 * In three parts because a second road can share the first and the last with
 * it: it leaves the ring by the same road, splits off further out, and is back
 * on that road before the ring.
 */
function loop(effect: Effect, inside: boolean, on = 0): { lead: Piece[]; far: Piece[]; tail: Piece[] } {
  const [join, corner] = LOOP;
  // Outward is to the right of travel, the infield to the left.
  const side = inside ? 1 : -1;
  const out = inside ? LOOP_IN : LOOP_OUT;
  const across = ESSES_ON - 2 * join - 2 * corner;
  const back = inside ? out + CHICANE_ACROSS : out - CHICANE_ACROSS;
  if (across < 0 || back < 0) throw new Error('a loop round the chicane does not fit');
  const first = B(corner, -side * 90);
  const second = B(corner, -side * 90);
  let far: Piece[];
  if (effect === 'debris') {
    // Rock in the middle of it, and clear road in and out.
    const [clean, rough] = split(first, ROUGH);
    const [rough2, clean2] = split(second, 90 - ROUGH);
    far = [clean, made(rough, effect), made(S(across), effect), made(rough2, effect), clean2];
  } else {
    far = [S(on), first, S(across), second, S(on)].map((piece) => made(piece, effect));
  }
  return {
    lead: laid([B(join, side * 90), S(out)]),
    far: laid(far),
    tail: laid([S(back), B(join, side * 90)]),
  };
}

const lengthOf = (pieces: readonly Piece[]): number =>
  pieces.reduce(
    (sum, piece) => sum + (piece.kind === 'straight' ? piece.length : (Math.abs(piece.sweep) * Math.PI * piece.radius) / 180),
    0,
  );

/**
 * What a road is called, by its shape and what it is made of. A lane is only
 * ever dealt salvage, a dock or a storm (`LANE_EFFECTS`): the Bypass, the
 * Slipway and the Gauntlet are what a lane of the other three kinds is called
 * when a circuit is built by hand with one, and the deal never makes one.
 */
const LANE_NAME: Record<Effect, string> = {
  plain: 'The Bypass',
  salvage: 'The Salvage Lane',
  dock: 'The Pit Lane',
  storm: 'The Ion Lane',
  well: 'The Slipway',
  debris: 'The Gauntlet',
};
const LOOP_NAME: Record<Effect, string> = {
  plain: 'The Long Bow',
  debris: 'The Breakers',
  storm: 'The Ion Loop',
  well: 'The Sling',
  dock: 'The Pit Loop',
  salvage: 'The Salvage Run',
};

/** What each is, in one line: what it is made of, then what shape it is. */
const EFFECT_NOTE: Record<Effect, string> = {
  plain: 'Nothing on it',
  debris: 'Through a debris field: it costs hull every lap',
  storm: 'Through an ion storm: nothing fires inside, every ability charges 5× as fast',
  well: 'Round a gravity well that pulls the ship through and slings it out',
  dock: 'The hull is mended on the way',
  salvage: 'Pays a credit every lap it is flown',
};
const noteOf = (shape: 'lane' | 'loop' | 'branch', effect: Effect, side: Side, inside: boolean): string => {
  if (shape === 'lane') {
    return effect === 'plain'
      ? side === 'north'
        ? 'Round the debris, not through it. A little slower.'
        : 'A lane beside the straight. A little slower, and nothing else.'
      : `${EFFECT_NOTE[effect]}. A little slower${side === 'north' ? ', and round the debris' : ''}.`;
  }
  if (shape === 'branch') return `Splits off further out. ${EFFECT_NOTE[effect]}.`;
  const where = inside ? 'A banked loop into the infield' : 'A banked loop out round the chicane';
  return effect === 'plain'
    ? `${where}. Longer, steadier: nobody runs wide here.`
    : effect === 'debris'
      ? `The quick way round the chicane${inside ? ', through the infield' : ''}, through a debris field. It costs hull.`
      : `${where}. ${EFFECT_NOTE[effect]}.`;
};

const MAIN_NOTES: Record<Side, string> = {
  south: 'Straight on. Nothing is quicker.',
  east: 'The short way: the chicane. Two tight corners to run wide in.',
  north: 'Straight through the debris. Quick, and it costs hull.',
  west: 'The short way: the chicane. Two tight corners to run wide in.',
};

const MAIN_NAMES: Record<Side, string> = {
  south: 'The Straight',
  east: 'The Chicane',
  north: 'The Field',
  west: 'The Chicane',
};

export const SIDES: readonly Side[] = ['south', 'east', 'north', 'west'];
const isSide = (id: string | undefined): id is Side => SIDES.includes(id as Side);
const ACROSS: Record<Side, Side> = { south: 'north', north: 'south', east: 'west', west: 'east' };
const NOTHING: Record<Side, readonly Piece[]> = { south: [], east: [], north: [], west: [] };
/** The ring as a season starts on it. Its sectors are the same on every circuit; only how long they are changes. */
const RING = ringOf(NOTHING);
/** The ring's sector a side's fork is. */
const at = (side: Side): number => RING.findIndex((part) => part.id === side);

/** How much longer one piece of growing makes each of its two sides. */
export const growthOf = (side: Side): number =>
  side === 'south' || side === 'north' ? GROW_STRAIGHT : GROW_END;

/** The ring with everything that has been added to it. */
function grownRing(grown: readonly GrowSpec[]): ReturnType<typeof ringOf> {
  const more: Record<Side, Piece[]> = { south: [], east: [], north: [], west: [] };
  for (const spec of grown) {
    const length = growthOf(spec.side);
    // Rock is the middle of the new road, with clear road into it and out: it is on the way to a corner.
    const rough = Math.round(length * GROW_ROUGH);
    const edge = (length - rough) / 2;
    more[spec.side].push(
      ...(spec.effect === 'debris'
        ? [S(edge), made(S(rough), 'debris'), S(edge)]
        : [made(S(length), spec.effect)]),
    );
    more[ACROSS[spec.side]].push(S(length));
  }
  return ringOf(more);
}

/** What the builder knows about a road that the track does not carry: for the arm it becomes. */
interface ArmMeta {
  readonly what: string;
  readonly hold: number;
  readonly effect: Effect;
  /** The road it splits off, and how much of its own length at each end is that road. */
  readonly trunk?: { readonly route: number; readonly lead: number; readonly tail: number };
}

/** A race's circuit as it is authored: the track, and what each outing on it is. */
function author(
  splits: readonly SplitSpec[],
  grown: readonly GrowSpec[],
): { track: Track; meta: Map<number, ArmMeta[]> } {
  const meta = new Map<number, ArmMeta[]>();
  const roads: { from: number; grade: Grade; sector: ReturnType<typeof sector> }[] = [];
  for (const spec of splits) {
    const from = at(spec.side);
    if (from < 0 || meta.has(from)) continue;
    const straight = spec.side === 'south' || spec.side === 'north';
    if (straight) {
      roads.push({ from, grade: 'clear', sector: sector(`${spec.side}-lane`, LANE_NAME[spec.effect], lane(spec.effect)) });
      meta.set(from, [
        { what: noteOf('lane', spec.effect, spec.side, false), hold: LANE_HOLD, effect: spec.effect },
      ]);
      continue;
    }
    const inside = spec.inside === true;
    const first = loop(spec.effect, inside);
    roads.push({
      from,
      grade: 'clear',
      sector: sector(`${spec.side}-loop`, LOOP_NAME[spec.effect], [...first.lead, ...first.far, ...first.tail]),
    });
    const arms: ArmMeta[] = [
      { what: noteOf('loop', spec.effect, spec.side, inside), hold: LOOP_HOLD[spec.effect], effect: spec.effect },
    ];
    // A second road, off the first: outward only — there is not the room for it in the infield.
    if (spec.branch !== undefined && !inside && spec.branch !== 'debris') {
      const second = loop(spec.branch, false, BRANCH_ON);
      roads.push({
        from,
        grade: 'clear',
        sector: sector(`${spec.side}-branch`, LOOP_NAME[spec.branch], [...first.lead, ...second.far, ...first.tail]),
      });
      arms.push({
        what: noteOf('branch', spec.branch, spec.side, false),
        hold: BRANCH_HOLD,
        effect: spec.branch,
        trunk: { route: 1, lead: lengthOf(first.lead), tail: lengthOf(first.tail) },
      });
    }
    meta.set(from, arms);
  }
  const track = assemblePlan({
    name: 'Tessaly Ring',
    shape: 'short · two straights, two chicanes, two hairpins',
    par: 0,
    ring: grownRing(grown),
    splits: roads,
  });
  return { track, meta };
}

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
  /** What it is made of, if it is made of anything. */
  readonly stretch: Stretch | undefined;
  /** How hard its bends hold a ship: what grip is multiplied by. 1 on the ring. */
  readonly hold: number;
  /** The road it splits off, if it does not leave the ring itself, and how much of its length at each end is that road. */
  readonly trunk?: { readonly route: number; readonly lead: number; readonly tail: number };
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
   * the ring, and more on an outing, every one of which is banked.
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
  /** What has been added to the ring: a piece for every stage whose solo run has been flown, for the first few. */
  readonly grown: readonly GrowSpec[];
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
  hold: Float32Array,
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
    // A banked corner is never one to run wide in, however small it is.
    const banked = (hold[start] as number) > 1;
    corners.push({ index, start, end: u, radius: r, turn: t, tight: r <= TIGHT_RADIUS && !banked });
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

export function layoutOf(
  track: Track,
  meta: ReadonlyMap<number, readonly ArmMeta[]> = new Map(),
  grown: readonly GrowSpec[] = [],
): Layout {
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
  // What the ring itself is made of: rock, a storm, a well. A dock and salvage are only ever a choice.
  for (const band of track.bands) {
    const kind = stretchOf(band.properties);
    if (kind !== 'debris' && kind !== 'storm' && kind !== 'well') continue;
    const into = kind === 'debris' ? debris : kind === 'storm' ? storm : well;
    for (let u = Math.ceil(band.start); u < band.end; u += 1) into[((u % length) + length) % length] = 1;
  }
  for (const sector of track.sectors) {
    const [from, to] = unitsOf(sector, length);
    for (let u = from; u < to; u += 1) road[u] = sector.index << 3;
  }

  const { corners, cornerAt } = cornersOf(length, radius, turn, hold);

  const forks: Fork[] = track.sectors
    .filter((sector) => sector.routes.length > 1)
    .map((sector) => {
      const id = sector.routes[0]?.id ?? `s${sector.index}`;
      const key = RING[sector.index]?.id ?? id;
      const side = isSide(key) ? key : undefined;
      const about = meta.get(sector.index) ?? [];
      return {
        sector: sector.index,
        id: key,
        name: RING[sector.index]?.name ?? `Sector ${sector.index + 1}`,
        start: sector.start,
        end: sector.end,
        arms: sector.routes.map((route, index): Arm => {
          if (index === 0) {
            return {
              route: 0,
              id: `${key}-ring`,
              name: side === undefined ? 'The ring' : MAIN_NAMES[side],
              what: side === undefined ? '' : MAIN_NOTES[side],
              stretch: undefined,
              hold: 1,
              length: route.length,
            };
          }
          const mine = about[index - 1];
          return {
            route: index,
            id: route.id,
            name: route.name,
            what: mine?.what ?? '',
            stretch: mine === undefined || mine.effect === 'plain' ? undefined : mine.effect,
            hold: mine?.hold ?? 1,
            length: route.length,
            ...(mine?.trunk === undefined ? {} : { trunk: mine.trunk }),
          };
        }),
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
    grown,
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
 * A plan cut down to the roads this circuit has: a road that is not there —
 * because the plan was made for another race's circuit, or for none — is the
 * ring. The rule lives here, in the simulation, and not in the screen that
 * drew the buttons.
 */
export function legalPlan(layout: Layout, plan: Plan | undefined): Plan {
  const out = Array.from({ length: layout.sectors }, () => 0);
  if (plan === undefined) return out;
  for (const fork of layout.forks) {
    const arm = fork.arms[plan[fork.sector] ?? 0];
    if (arm !== undefined) out[fork.sector] = arm.route;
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
    // A road that splits off another is that other road until it does, and again once it is back.
    const arms = layout.forks.find((fork) => fork.sector === sector.index)?.arms ?? [];
    const arm = arms[index];
    const trunk = arm?.trunk;
    const trunkRoute = trunk?.route ?? -1;
    const banked = arm?.hold ?? 1;
    for (let u = from; u < to; u += 1) {
      // The middle of the unit, so a bend's edge lands on the unit it is mostly in.
      const along = ((u + 0.5 - sector.start) / span) * route.length;
      const shared =
        trunk !== undefined && trunkRoute >= 0 && (along < trunk.lead || along > route.length - trunk.tail);
      const bend = bendOn(route, along);
      const kind = stretchOf(bandIn(route.bands, along)?.properties);
      radius[u] = bend?.radius ?? 0;
      turn[u] = bend?.turn ?? 0;
      debris[u] = kind === 'debris' ? 1 : 0;
      storm[u] = kind === 'storm' ? 1 : 0;
      well[u] = kind === 'well' ? 1 : 0;
      dock[u] = kind === 'dock' ? 1 : 0;
      salvage[u] = kind === 'salvage' ? 1 : 0;
      hold[u] = shared ? (arms[trunkRoute]?.hold ?? 1) : banked;
      rate[u] = span / route.length;
      road[u] = (sector.index << 3) + (shared ? trunkRoute : index);
    }
  }

  const { corners, cornerAt } = cornersOf(length, radius, turn, hold);
  const reading: Reading = { radius, cornerAt, corners, debris, storm, well, hold, dock, salvage, rate, road };
  kept.set(key, reading);
  return reading;
}

// ---------------------------------------------------------------------------
// A race's circuit
// ---------------------------------------------------------------------------

const BUILT = new Map<string, Layout>();

/**
 * The circuit with these forks on it, on a ring grown by this much. Built once
 * for each way of dealing it, and kept.
 */
export function buildCircuit(splits: readonly SplitSpec[], grown: readonly GrowSpec[] = []): Layout {
  const key =
    splits.map((s) => `${s.side}:${s.effect}:${s.inside === true ? 'in' : 'out'}:${s.branch ?? ''}`).join('|') +
    (grown.length === 0 ? '' : `+${grown.map((g) => `${g.side}:${g.effect}`).join('|')}`);
  const known = BUILT.get(key);
  if (known !== undefined) return known;
  const { track, meta } = author(splits, grown);
  const layout = layoutOf(track, meta, grown);
  // Kept few: the oldest goes when there are too many. Never the ring, which is the first and is everybody's.
  if (BUILT.size > 200) {
    for (const old of BUILT.keys()) {
      if (old === '') continue;
      BUILT.delete(old);
      break;
    }
  }
  BUILT.set(key, layout);
  return layout;
}

/** What a lane beside each straight may be made of, and a loop round a chicane. */
const LANE_EFFECTS: Record<'south' | 'north', readonly Effect[]> = {
  south: ['salvage', 'dock', 'storm'],
  // On the north any lane is also a way round the Field. A plain one was dealt
  // once and no rival ever took it: a quarter second a lap to save a scratch.
  north: ['salvage', 'dock', 'storm'],
};
const LOOP_EFFECTS: readonly Effect[] = ['plain', 'debris', 'storm', 'well', 'dock', 'salvage'];
/** What a road that splits off a loop may be made of. Not rock: a longer road that also hurts is nobody's choice. */
const BRANCH_EFFECTS: readonly Effect[] = ['storm', 'well', 'dock', 'salvage'];

/** Which stage of the season a race is in, from 0: how many stages have ended before it. */
export const stageOf = (round: number, shape: SeasonShape = FULL_SEASON): number =>
  shape.stageEnd.filter((end) => end <= round).length;

/**
 * Deal the forks for one stage of one season: how many, on which sides, and
 * what each is. None to begin with, and more in every stage; and whatever
 * was there in the stage before, this is dealt afresh.
 */
export function dealSplits(seed: number, stage: number, shape: SeasonShape = FULL_SEASON): SplitSpec[] {
  const forks = shape.forksByStage;
  const count = forks[Math.max(0, Math.min(forks.length - 1, stage))] ?? 0;
  if (count <= 0) return [];
  const rng = makeRng(seed).fork(911 + stage * 13);
  const draw = <T>(from: readonly T[]): T => from[Math.floor(rng.unitInterval() * from.length)] as T;
  // Which sides: the four, shuffled, and as many off the top as there are forks.
  const sides = [...SIDES];
  for (let i = sides.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.unitInterval() * (i + 1));
    [sides[i], sides[j]] = [sides[j] as Side, sides[i] as Side];
  }
  const used = new Set<Effect>();
  // Something not already on the circuit this race, while there is something left that is not.
  const fresh = (from: readonly Effect[]): Effect => {
    const left = from.filter((effect) => !used.has(effect));
    const pick = draw(left.length > 0 ? left : from);
    used.add(pick);
    return pick;
  };
  const chosen = sides.slice(0, count);
  // The lanes first, which have the fewest things they can be: so two lanes are
  // never the same thing. Then the loops, then the roads that split off them.
  const lanes = chosen
    .filter((side): side is 'south' | 'north' => side === 'south' || side === 'north')
    .map((side): SplitSpec => ({ side, effect: fresh(LANE_EFFECTS[side]) }));
  const loops = chosen
    .filter((side) => side === 'east' || side === 'west')
    .map((side) => ({ side, effect: fresh(LOOP_EFFECTS), inside: rng.unitInterval() < INSIDE_CHANCE }));
  const ends = loops.map(({ side, effect, inside }): SplitSpec => {
    const branches = stage >= BRANCH_FROM && !inside && rng.unitInterval() < BRANCH_CHANCE;
    return branches
      ? { side, effect, branch: fresh(BRANCH_EFFECTS.filter((e) => e !== effect)) }
      : inside
        ? { side, effect, inside }
        : { side, effect };
  });
  const dealt = [...lanes, ...ends];
  // In the order they are flown, so that two deals of the same forks are the same circuit.
  return dealt.sort((a, b) => SIDES.indexOf(a.side) - SIDES.indexOf(b.side));
}

const GROW_EFFECTS: readonly GrowSpec['effect'][] = ['plain', 'debris', 'storm', 'well'];

/**
 * The race a stage begins with, from 0. A stage past the last one there is
 * begins when the season ends — never — and not at race one. The one place
 * this is worked out: the season asks here.
 */
export const stageStart = (stage: number, shape: SeasonShape = FULL_SEASON): number =>
  stage <= 0 ? 0 : (shape.stageEnd[stage - 1] ?? shape.rounds);

/** After how many of its races a stage's solo run comes: `STAGES`; a stage past the last has none. */
export const soloAfter = (stage: number, shape: SeasonShape = FULL_SEASON): number | undefined => shape.stages[stage]?.solo;

/**
 * How many pieces the ring has grown by when a race is run: one for every
 * stage that grows (`STAGES`) whose solo run has been flown by then — the
 * ring grows in the middle of a stage, after the solo run.
 */
export const grownBy = (round: number, shape: SeasonShape = FULL_SEASON): number => {
  const stage = stageOf(round, shape);
  const past = round - stageStart(stage, shape) >= (soloAfter(stage, shape) ?? Infinity);
  return shape.growing.filter((grows) => grows < stage || (grows === stage && past)).length;
};

/**
 * The first `pieces` pieces of a season's growing, each of them kept. Piece
 * one is added in the middle of the first stage, piece two in the middle of
 * the second, and so on. Each goes on a side that has no fork in the stage it
 * is added in, while there is one — the forks go on some sides and the new
 * road on another — and what its new road has on it is something the ring has
 * not been given before.
 */
export function dealGrowth(seed: number, pieces: number, shape: SeasonShape = FULL_SEASON): GrowSpec[] {
  const grown: GrowSpec[] = [];
  const used = new Set<GrowSpec['effect']>();
  for (let s = 1; s <= Math.min(pieces, shape.growing.length); s += 1) {
    const rng = makeRng(seed).fork(1213 + s * 17);
    const forked = new Set(dealSplits(seed, shape.growing[s - 1] as number, shape).map((spec) => spec.side));
    const free = SIDES.filter((side) => !forked.has(side));
    const from = free.length > 0 ? free : SIDES;
    const side = from[Math.floor(rng.unitInterval() * from.length)] as Side;
    const left = GROW_EFFECTS.filter((effect) => !used.has(effect));
    const pool = left.length > 0 ? left : GROW_EFFECTS;
    const effect = pool[Math.floor(rng.unitInterval() * pool.length)] as GrowSpec['effect'];
    used.add(effect);
    grown.push({ side, effect });
  }
  return grown;
}

/**
 * The circuit one race of one season is flown on: the forks dealt for the
 * stage that race is in, on the ring as it has grown by then.
 */
export const circuitFor = (seed: number, round: number, shape: SeasonShape = FULL_SEASON): Layout =>
  buildCircuit(dealSplits(seed, stageOf(round, shape), shape), dealGrowth(seed, grownBy(round, shape), shape));

/** The ring alone: the circuit a season starts on, and the one a pacing lap is. */
export const ARENA: Layout = buildCircuit([]);
export const TESSALY_RING: Track = ARENA.track;
