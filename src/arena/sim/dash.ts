// The dash: half a minute of a different game, at the end of a stage.
//
// Seen from above: a road that forks, and each branch forks again, until there
// are sixteen roads and a reward at the end of each. Everybody sets off up it
// one at a time, the bottom of the table first. A reward belongs to the first
// ship to reach it, and to nobody after. A ship that gets to one too late, or
// is still on the road when the clock runs out, is given one at random from
// what is left.
//
// Everything else in this game is computed whole and then watched. This is the
// one thing that is not: the player says left or right at each fork, and
// brakes for the bends. It is still a pure function of what it is given — the
// state, and which of two buttons are down this tick — so the same presses are
// the same dash, and the tests fly it with an autopilot.
//
// It is meant to be easy. The one thing to work out is where to go.

import type { ShipStats } from './build';
import { makeRng } from '../../sim/rng';
import { partsOfTier } from './parts';
import { paceOf, type Pace } from './race';
import {
  DASH_BRAKE_FLOOR,
  DASH_EASE,
  DASH_FORKS,
  DASH_GRACE,
  DASH_HOLD,
  DASH_PACE,
  DASH_QUEUE_GAP,
  DASH_REWARDS,
  DASH_RISE,
  DASH_RIVAL,
  DASH_SLIP,
  DASH_STAGGER,
  DASH_STUN,
  DASH_TIMER,
  DASH_WIDTH,
  DT,
  TICK_HZ,
  TIER_COST,
} from './tuning';

export type PrizeKind = 'points' | 'credits' | 'xp' | 'part';

/** What is at the end of a road. */
export interface Reward {
  readonly kind: PrizeKind;
  /** How much of it; for a part, what one copy would have cost. */
  readonly amount: number;
  /** The part, when that is what it is: one copy of it. */
  readonly part?: string;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** One road from a fork to the next: a line of points, how far along each is, and how tight the bend is there. */
export interface Edge {
  /** Which fork it leaves, counted from the start: 0 is the first. */
  readonly level: number;
  /** Which of the places at its far end it goes to, counted from the left. */
  readonly to: number;
  readonly points: readonly Point[];
  /** Distance from the fork to each point. */
  readonly along: Float32Array;
  /** Radius of the bend at each point. Very large where it is straight. */
  readonly radius: Float32Array;
  readonly length: number;
}

// ---------------------------------------------------------------------------
// The shape of it. The same every time: what changes is what is at the ends.
// ---------------------------------------------------------------------------

export const LEAVES = 1 << DASH_FORKS;
const SAMPLES = 32;

/** Where a place is: how many forks along, and which of the places at that distance, from the left. */
export function nodeAt(level: number, index: number): Point {
  let y = 0;
  for (let l = 0; l < level; l += 1) y += DASH_RISE[l] ?? DASH_RISE[DASH_RISE.length - 1] ?? 0;
  return { x: ((index + 0.5) / (1 << level) - 0.5) * DASH_WIDTH, y };
}

/**
 * A road from one place to the next: straight on out of the fork, across, and
 * straight on into the next. So it is tightest as it leaves a fork and as it
 * arrives at one, and that is where a ship has to be slow.
 */
function edgeTo(level: number, to: number): Edge {
  const from = nodeAt(level, to >> 1);
  const end = nodeAt(level + 1, to);
  const mid = (from.y + end.y) / 2;
  const points: Point[] = [];
  for (let i = 0; i <= SAMPLES; i += 1) {
    const t = i / SAMPLES;
    const u = 1 - t;
    // A cubic through two points half way up, one over each end.
    const x = u * u * u * from.x + 3 * u * u * t * from.x + 3 * u * t * t * end.x + t * t * t * end.x;
    const y = u * u * u * from.y + 3 * u * u * t * mid + 3 * u * t * t * mid + t * t * t * end.y;
    points.push({ x, y });
  }
  const along = new Float32Array(points.length);
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    along[i] = (along[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y);
  }
  // The circle through each point and its neighbours: how tight the road is there.
  const radius = new Float32Array(points.length).fill(1e6);
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const c = points[i + 1] as Point;
    const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    if (cross < 1e-6) continue;
    const sides = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(c.x - b.x, c.y - b.y) * Math.hypot(c.x - a.x, c.y - a.y);
    radius[i] = sides / (2 * cross);
  }
  radius[0] = radius[1] as number;
  radius[points.length - 1] = radius[points.length - 2] as number;
  return { level, to, points, along, radius, length: along[points.length - 1] as number };
}

/** Every road there is: `EDGES[level][to]`. */
export const EDGES: readonly (readonly Edge[])[] = Array.from({ length: DASH_FORKS }, (_, level) =>
  Array.from({ length: 1 << (level + 1) }, (_unused, to) => edgeTo(level, to)),
);

/** A way through: left or right at each fork, 0 for left. */
export type Turns = readonly number[];

/** The reward a way through ends at, counted from the left. */
export const leafOf = (turns: Turns): number => turns.reduce((leaf, turn) => (leaf << 1) | (turn & 1), 0);

/** The way through to a reward. */
export const turnsTo = (leaf: number): number[] =>
  Array.from({ length: DASH_FORKS }, (_, level) => (leaf >> (DASH_FORKS - 1 - level)) & 1);

/** The road a way through takes out of the fork at `level`. */
export function edgeOf(turns: Turns, level: number): Edge {
  let to = 0;
  for (let l = 0; l <= level; l += 1) to = (to << 1) | ((turns[l] ?? 0) & 1);
  return (EDGES[level] as readonly Edge[])[to] as Edge;
}

/** Which point of a road a distance along it is at. */
function pointAt(edge: Edge, s: number): number {
  let i = 0;
  while (i < edge.along.length - 1 && (edge.along[i + 1] as number) <= s) i += 1;
  return i;
}

// ---------------------------------------------------------------------------
// The deal
// ---------------------------------------------------------------------------

/** What is at the end of each road, left to right, for one stage of one season. */
export function dealRewards(seed: number, stage: number): Reward[] {
  const rng = makeRng(seed).fork(2311 + stage * 23);
  const deck = DASH_REWARDS.map((dealt): Reward => {
    if (dealt.kind !== 'part') return { kind: dealt.kind, amount: dealt.amount };
    const pool = partsOfTier(dealt.tier);
    const part = pool[Math.floor(rng.unitInterval() * pool.length)] ?? pool[0];
    // One copy, as the shop would sell it: a mod to a ship without one, a spare toward a star to a ship with.
    return { kind: 'part', amount: TIER_COST[dealt.tier - 1] as number, part: part?.id ?? '' };
  });
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.unitInterval() * (i + 1));
    [deck[i], deck[j]] = [deck[j] as Reward, deck[i] as Reward];
  }
  return Array.from({ length: LEAVES }, (_, leaf) => deck[leaf % deck.length] as Reward);
}

// ---------------------------------------------------------------------------
// The dash
// ---------------------------------------------------------------------------

/** Which of the two buttons are down. */
export interface DashInput {
  readonly left: boolean;
  readonly right: boolean;
}

export const NO_INPUT: DashInput = { left: false, right: false };

export interface DashShip {
  readonly id: string;
  readonly pace: Pace;
  /** Steered and braked by hand; everything else does both itself. */
  readonly human: boolean;
  /** The tick it is let go. */
  readonly start: number;
  /**
   * What each reward is worth to it: how a ship that steers itself chooses
   * again when somebody is going to beat it to the one it wanted. Empty, and
   * it never changes its mind.
   */
  readonly worth: readonly number[];
  /**
   * It has the nerve to race for a reward somebody further up the road is
   * heading for: it turns off only when the reward has actually been taken.
   */
  readonly bold?: boolean;
  /** How late it brakes: a share of the speed a perfect driver would carry. `DASH_RIVAL`, if not said. */
  readonly brakes?: number;
  /** The way it means to go: left or right at each fork. What it has passed is what it did. */
  readonly turns: Turns;
  /** How many forks it has passed: -1 on the grid, then 0 on the first road, and so on. */
  readonly level: number;
  /** How far along the road it is on. */
  readonly s: number;
  readonly v: number;
  readonly braking: boolean;
  /** It has run wide, and cannot pick speed up again before this tick. */
  readonly stun: number;
  /** The reward it reached first and has, or -1. */
  readonly got: number;
  /** It reached a reward somebody already had. */
  readonly late: boolean;
  /** The tick it reached the end of its road, or -1. */
  readonly done: number;
}

export interface Dash {
  readonly seed: number;
  readonly rewards: readonly Reward[];
  /** Who has each reward: a ship's place in the queue, or -1. */
  readonly claimed: readonly number[];
  /** In the order they are let go: the racer at the bottom of the table first. */
  readonly ships: readonly DashShip[];
  readonly tick: number;
  readonly over: boolean;
}

/**
 * A ship's pace in a dash: everything it does in a race, slower. Speed by the
 * share, and what speed is the square of — acceleration, braking, what a bend
 * holds — by the square of it, so that every bend is the same bend and only
 * the clock is different.
 */
export const slowed = (pace: Pace): Pace => ({
  top: pace.top * DASH_PACE,
  accel: pace.accel * DASH_PACE * DASH_PACE,
  grip: pace.grip * DASH_PACE * DASH_PACE,
  brake: pace.brake * DASH_PACE * DASH_PACE,
});

export interface DashEntry {
  readonly id: string;
  readonly stats: ShipStats;
  /** The reward it is going for. */
  readonly target: number;
  /** What each reward is worth to it. Nothing, if not said: then it never changes its mind. */
  readonly worth?: readonly number[];
  readonly human?: boolean;
  /** It goes for its reward although somebody ahead wants it too: see `DashShip.bold`. */
  readonly bold?: boolean;
  /** How late it brakes. `DASH_RIVAL`, if not said. */
  readonly brakes?: number;
}

/** Line them up. `entries` is the order they are let go in: the first is the first away. */
export function startDash(rewards: readonly Reward[], entries: readonly DashEntry[], seed = 0): Dash {
  return {
    seed,
    rewards,
    claimed: rewards.map(() => -1),
    ships: entries.map((entry, k): DashShip => ({
      id: entry.id,
      pace: slowed(paceOf(entry.stats)),
      human: entry.human === true,
      start: Math.round((DASH_HOLD + k * DASH_STAGGER) * TICK_HZ),
      worth: entry.worth ?? [],
      ...(entry.bold === true ? { bold: true } : {}),
      ...(entry.brakes === undefined ? {} : { brakes: entry.brakes }),
      turns: turnsTo(Math.max(0, Math.min(rewards.length - 1, entry.target))),
      level: -1,
      s: 0,
      v: 0,
      braking: false,
      stun: -1,
      got: -1,
      late: false,
      done: -1,
    })),
    tick: 0,
    over: false,
  };
}

/** The reward a ship is heading for. */
export const targetOf = (ship: DashShip): number => leafOf(ship.turns);

/**
 * Send a ship somewhere else: to this reward, as far as it still can. The
 * forks it has passed are passed; the turns still ahead of it become the ones
 * that lead there.
 */
export function aimAt(dash: Dash, ship: number, leaf: number): Dash {
  const want = turnsTo(leaf);
  return {
    ...dash,
    ships: dash.ships.map((s, i) =>
      i === ship && s.done < 0 ? { ...s, turns: s.turns.map((turn, level) => (level > s.level ? (want[level] ?? turn) : turn)) } : s,
    ),
  };
}

/** Whether a reward can still be reached by a ship: it is beyond the forks the ship has already passed, the way it went. */
export function reachable(ship: DashShip, leaf: number): boolean {
  const want = turnsTo(leaf);
  for (let level = 0; level <= ship.level; level += 1) if (want[level] !== ship.turns[level]) return false;
  return true;
}

const LIMITS = new Map<string, Float32Array[]>();

/**
 * The fastest a ship may be going at each point of the rest of its way and
 * still make every bend ahead of it: what each bend holds, walked backwards
 * through the braking. One array for each road still to come.
 */
function limitsOf(ship: DashShip, from: number): Float32Array[] {
  const { pace } = ship;
  // By exactly what is read below — grip and braking, and the roads to come — and never rounded.
  const key = `${pace.grip}|${pace.brake}|${from}|${ship.turns.join('')}`;
  const kept = LIMITS.get(key);
  if (kept !== undefined) return kept;
  if (LIMITS.size > 400) LIMITS.clear();
  const out: Float32Array[] = [];
  let next = 1e6;
  for (let level = DASH_FORKS - 1; level >= from; level -= 1) {
    const edge = edgeOf(ship.turns, level);
    const limit = new Float32Array(edge.points.length);
    for (let i = edge.points.length - 1; i >= 0; i -= 1) {
      const holds = Math.sqrt(pace.grip * (edge.radius[i] as number));
      const gap = i === edge.points.length - 1 ? 0 : (edge.along[i + 1] as number) - (edge.along[i] as number);
      next = Math.min(holds, Math.sqrt(next * next + 2 * pace.brake * gap));
      limit[i] = next;
    }
    out[level] = limit;
  }
  LIMITS.set(key, out);
  return out;
}

/** Whether a ship should be on the brakes now to make the bend that is coming: what the screen says. */
export function shouldBrake(ship: DashShip, share = 1): boolean {
  if (ship.level < 0 || ship.done >= 0) return false;
  const edge = edgeOf(ship.turns, ship.level);
  const limit = limitsOf(ship, ship.level)[ship.level];
  return limit !== undefined && ship.v > (limit[pointAt(edge, ship.s)] as number) * share;
}

/** Whether one ship is further up the road than another: let go sooner, or further on. */
const leads = (a: DashShip, ia: number, b: DashShip, ib: number): boolean =>
  a.level !== b.level ? a.level > b.level : a.level < 0 ? ia < ib : a.s > b.s;

/**
 * Whether a reward is as good as gone to a ship: somebody has it, or somebody
 * further up the road is heading for it.
 */
export function gone(dash: Dash, ship: DashShip, index: number, leaf: number): boolean {
  if ((dash.claimed[leaf] ?? -1) >= 0) return true;
  return dash.ships.some((other, k) => k !== index && other.done < 0 && leafOf(other.turns) === leaf && leads(other, k, ship, index));
}

/** The best reward a ship can still reach and still be first to, by what each is worth to it; or -1. */
function bestLeft(dash: Dash, ship: DashShip, index: number): number {
  if (ship.worth.length === 0) return -1;
  let best = -1;
  let most = -Infinity;
  dash.rewards.forEach((_, leaf) => {
    if (!reachable(ship, leaf) || gone(dash, ship, index, leaf)) return;
    const worth = ship.worth[leaf] ?? 0;
    if (worth > most) {
      most = worth;
      best = leaf;
    }
  });
  return best;
}

/**
 * One tick. `input` is what the hand-flown ship's two buttons are doing: one
 * of them is the way to go at the next fork, both are the brakes. Every other
 * ship steers and brakes for itself.
 */
export function stepDash(dash: Dash, input: DashInput = NO_INPUT): Dash {
  if (dash.over) return dash;
  const tick = dash.tick + 1;
  const claimed = [...dash.claimed];
  const ships = dash.ships.map((ship, index): DashShip => {
    if (ship.done >= 0) return ship;
    let turns = ship.turns;
    const press = ship.human ? input : NO_INPUT;
    const both = press.left && press.right;
    // One side held is the way to go at the fork that is coming.
    const next = ship.level + 1;
    if (ship.human && !both && (press.left || press.right) && next < DASH_FORKS) {
      const turn = press.right ? 1 : 0;
      if (turns[next] !== turn) turns = turns.map((was, level) => (level === next ? turn : was));
    }
    let now: DashShip = turns === ship.turns ? ship : { ...ship, turns };

    // A ship that steers itself, heading for a reward that somebody has or is going to beat it to, turns off
    // for the best it can still be first to.
    // One with the nerve for it holds on until the reward is actually somebody's.
    const lost =
      now.bold === true ? (claimed[leafOf(now.turns)] ?? -1) >= 0 : gone({ ...dash, claimed }, now, index, leafOf(now.turns));
    if (!now.human && now.worth.length > 0 && lost) {
      const instead = bestLeft({ ...dash, claimed }, now, index);
      if (instead >= 0) {
        const want = turnsTo(instead);
        now = { ...now, turns: now.turns.map((turn, level) => (level > now.level ? (want[level] ?? turn) : turn)) };
      }
    }

    if (tick < now.start) return now;
    // Let go: onto the first road.
    let level = now.level < 0 ? 0 : now.level;
    let s = now.level < 0 ? 0 : now.s;
    let edge = edgeOf(now.turns, level);
    const here = pointAt(edge, s);
    const braking = now.human ? both : shouldBrake({ ...now, level, s }, now.brakes ?? DASH_RIVAL);
    const { pace } = now;
    let v = now.v;
    let stun = now.stun;
    if (braking) v = Math.max(pace.top * DASH_BRAKE_FLOOR, v - pace.brake * DT);
    else if (tick >= stun) v = Math.min(pace.top, v + pace.accel * DT);

    // Too fast for the bend it is in: a little, and it eases back; more, and it runs wide.
    const holds = Math.sqrt(pace.grip * (edge.radius[here] as number));
    if (v > holds) {
      if (v > holds * (1 + DASH_GRACE)) {
        v = holds * DASH_SLIP;
        stun = tick + Math.round(DASH_STUN * TICK_HZ);
      } else {
        v -= (v - holds) * DASH_EASE * DT;
      }
    }

    s += v * DT;
    let got = now.got;
    let late = now.late;
    let done = now.done;
    while (s >= edge.length && done < 0) {
      if (level >= DASH_FORKS - 1) {
        // The end of the road. First there has what is there; anybody after has not.
        const leaf = leafOf(now.turns);
        if ((claimed[leaf] ?? -1) < 0) {
          claimed[leaf] = index;
          got = leaf;
        } else {
          late = true;
        }
        s = edge.length;
        v = 0;
        done = tick;
      } else {
        s -= edge.length;
        level += 1;
        edge = edgeOf(now.turns, level);
      }
    }
    return { ...now, level, s, v, braking, stun, got, late, done };
  });
  const over = ships.every((ship) => ship.done >= 0) || tick >= DASH_TIMER * TICK_HZ;
  return { ...dash, claimed, ships, tick, over };
}

/** Fly it to the end with nobody's hands on anything. */
export function finishDash(dash: Dash): Dash {
  let now: Dash = {
    ...dash,
    ships: dash.ships.map((ship) => (ship.human ? { ...ship, human: false, worth: ship.worth } : ship)),
  };
  while (!now.over) now = stepDash(now);
  return now;
}

/** Where a ship is, seen from above, and which way it is pointing. */
export function placeOf(dash: Dash, ship: DashShip, index: number): { x: number; y: number; heading: number } {
  if (ship.level < 0) {
    // On the grid: nose to tail below the first fork, the first away at the front.
    const waiting = dash.ships.filter((other, k) => other.level < 0 && k < index).length;
    return { x: 0, y: -DASH_QUEUE_GAP * (waiting + 1), heading: Math.PI / 2 };
  }
  const edge = edgeOf(ship.turns, ship.level);
  const i = pointAt(edge, ship.s);
  const a = edge.points[i] as Point;
  const b = edge.points[Math.min(edge.points.length - 1, i + 1)] as Point;
  const gap = (edge.along[Math.min(edge.points.length - 1, i + 1)] as number) - (edge.along[i] as number);
  const t = gap <= 0 ? 0 : Math.max(0, Math.min(1, (ship.s - (edge.along[i] as number)) / gap));
  const before = edge.points[Math.max(0, i - 1)] as Point;
  const heading = a === b ? Math.atan2(a.y - before.y, a.x - before.x) : Math.atan2(b.y - a.y, b.x - a.x);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, heading };
}

/** What each ship came away with. */
export interface DashTake {
  readonly id: string;
  readonly kind: PrizeKind;
  readonly amount: number;
  readonly part?: string;
  /** Which reward it was, counted from the left. */
  readonly leaf: number;
  /** It did not reach one of its own in time: this is one of what was left, at random. */
  readonly leftover: boolean;
}

/**
 * What everybody has when it is over. A ship that reached a reward first has
 * it. Every other ship — too late to the one it went for, or still on the
 * road when the clock ran out — is given one at random from what nobody has,
 * in the order they were let go.
 */
export function takesOf(dash: Dash): DashTake[] {
  const left = dash.rewards.map((_, leaf) => leaf).filter((leaf) => (dash.claimed[leaf] ?? -1) < 0);
  const rng = makeRng(dash.seed).fork(3407);
  return dash.ships.map((ship): DashTake => {
    let leaf = ship.got;
    const leftover = leaf < 0;
    if (leftover) {
      const pick = Math.floor(rng.unitInterval() * left.length);
      leaf = left.splice(Math.min(left.length - 1, pick), 1)[0] ?? 0;
    }
    const reward = dash.rewards[leaf] as Reward;
    return {
      id: ship.id,
      kind: reward.kind,
      amount: reward.amount,
      leaf,
      leftover,
      ...(reward.part === undefined ? {} : { part: reward.part }),
    };
  });
}
