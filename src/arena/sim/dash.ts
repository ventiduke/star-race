// The dash: one lap flown by hand, at the end of a stage.
//
// Everything else in this game is computed whole and then watched. This is the
// one thing that is not: a ship that goes where it is steered. It is still a
// pure function of what it is given — the state, and which of two buttons are
// down this tick — so the same presses are the same dash, and the tests fly it
// with an autopilot.
//
// The rules fit in a breath. Every fork has a prize on the road that leaves
// the ring. A ship takes one prize: the first it flies through — and then it
// is done, and stops where it is. A prize is worth less to every ship after
// the first. The racers at the bottom of the
// table are let go first. Left and right move the ship across the road; both
// together is the brake; and which side of the road it is on at a fork is the
// road it takes.

import type { ShipStats } from './build';
import { buildCircuit, readingOf, ringPlan, withArm, type Layout, type Plan, type Reading, type Side } from './circuit';
import { makeRng } from '../../sim/rng';
import { partsOfTier } from './parts';
import { paceOf, speedLimit, type Pace } from './race';
import {
  DASH_AIM,
  DASH_FOURTH,
  DASH_EASE,
  DASH_EDGE,
  DASH_GATE,
  DASH_GRACE,
  DASH_HOLD,
  DASH_LIMIT,
  DASH_LOOK,
  DASH_PACE,
  DASH_PRIZES,
  DASH_QUEUE,
  DASH_RIVAL,
  DASH_ROUGH,
  DASH_SCRAPE,
  DASH_SCRUB,
  DASH_SLIDE,
  DASH_STAGGER,
  DASH_STEER,
  DASH_STUN,
  DASH_STUN_MORE,
  DASH_STUN_MOST,
  DT,
  INSIDE_CHANCE,
  TICK_HZ,
  TIER_COST,
} from './tuning';

export type PrizeKind = 'points' | 'credits' | 'xp' | 'part';

/** A prize, and the road it is on. */
export interface Prize {
  /** The fork it is at, and the road through that fork it is on. */
  readonly sector: number;
  readonly route: number;
  readonly side: Side;
  /** Which way that road leaves the ring: +1 to the left of travel, -1 to the right. */
  readonly turn: number;
  readonly kind: PrizeKind;
  /** The component, when that is what it is. The first ship to it has the part; the ships after are paid. */
  readonly part?: string;
  /**
   * What it is worth to the first ship to reach it, and how much less to each
   * one after. For a component: what the part costs, which is what the ships
   * after the first are paid, less a step each.
   */
  readonly amount: number;
  readonly step: number;
  /** Where it is, in units from the line. */
  readonly at: number;
  /** Where the fork it is at begins. */
  readonly gate: number;
}

/** Which of the two buttons are down. */
export interface DashInput {
  readonly left: boolean;
  readonly right: boolean;
}

export const NO_INPUT: DashInput = { left: false, right: false };

export interface DashShip {
  readonly id: string;
  readonly pace: Pace;
  /** Flown by hand until it is done; everything else flies itself. */
  readonly human: boolean;
  /** The tick it is let go. */
  readonly start: number;
  /** The prize it means to take, as an index, or -1 for none. */
  readonly target: number;
  /** The road it has taken through each sector so far, and means to take through the rest. */
  readonly plan: Plan;
  readonly d: number;
  readonly v: number;
  /** Off the middle of the road, positive to the left. */
  readonly off: number;
  /** What it is doing this tick: for drawing, and for the cues. */
  readonly steer: number;
  readonly braking: boolean;
  readonly sliding: boolean;
  /** It has scraped the edge of the road, and cannot pick speed up again before this tick. */
  readonly stun: number;
  /**
   * The prize it took, what it was worth when it did, and the tick it was
   * done — or -1, 0, -1. A ship that is done takes nothing more: it brakes to
   * a stop where it is and stays there.
   */
  readonly took: number;
  readonly got: number;
  readonly done: number;
  /** Whether it was the first ship to the prize it took: for a component, the one that has the part. */
  readonly first: boolean;
}

export interface Dash {
  readonly layout: Layout;
  readonly prizes: readonly Prize[];
  /** How many ships have reached each prize. */
  readonly taken: readonly number[];
  /** In the order they are let go: the racer at the bottom of the table first. */
  readonly ships: readonly DashShip[];
  readonly tick: number;
  readonly over: boolean;
}

/** What a prize is worth to the next ship to reach it. */
export const worthNow = (prize: Prize, arrivals: number): number => Math.max(0, prize.amount - prize.step * arrivals);
/** What the next ship to reach a prize comes away with: the component only if it is the first there, credits for it otherwise. */
export const kindNow = (prize: Prize, arrivals: number): PrizeKind =>
  prize.kind === 'part' && arrivals > 0 ? 'credits' : prize.kind;

/**
 * The circuit a dash is flown on, and the prizes on it. The ring as a season
 * starts on it, with a plain road off every side — a lane beside each
 * straight, a loop round each chicane, out or into the infield — and a prize
 * on each of those roads, dealt for the stage.
 */
export function dealDash(seed: number, stage: number): { layout: Layout; prizes: Prize[] } {
  const rng = makeRng(seed).fork(2311 + stage * 23);
  const inside = (): boolean => rng.unitInterval() < INSIDE_CHANCE;
  const east = inside();
  const west = inside();
  const layout = buildCircuit([
    { side: 'south', effect: 'plain' },
    east ? { side: 'east', effect: 'plain', inside: true } : { side: 'east', effect: 'plain' },
    { side: 'north', effect: 'plain' },
    west ? { side: 'west', effect: 'plain', inside: true } : { side: 'west', effect: 'plain' },
  ]);
  // The fourth prize, by its chances; and the components, by their tiers.
  let draw = rng.unitInterval();
  const fourth = DASH_FOURTH.find((option) => (draw -= option.chance) < 0) ?? DASH_FOURTH[0];
  const deck = [...DASH_PRIZES, fourth].map((dealt) => {
    if (dealt.kind !== 'part') return { kind: dealt.kind as PrizeKind, amount: dealt.amount, step: dealt.step };
    const pool = partsOfTier(dealt.tier);
    const part = pool[Math.floor(rng.unitInterval() * pool.length)] ?? pool[0];
    return { kind: 'part' as PrizeKind, amount: TIER_COST[dealt.tier - 1] as number, step: dealt.step, part: part?.id ?? '' };
  });
  // Which prize is at which fork: the deck, shuffled.
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.unitInterval() * (i + 1));
    [deck[i], deck[j]] = [deck[j] as (typeof deck)[number], deck[i] as (typeof deck)[number]];
  }
  const into: Record<string, boolean> = { east, west };
  const prizes = layout.forks.map((fork, i): Prize => {
    const dealt = deck[i % deck.length] as (typeof deck)[number];
    return {
      sector: fork.sector,
      route: 1,
      side: fork.id as Side,
      // A lane and a loop outward leave to the right; a loop into the infield, to the left.
      turn: into[fork.id] === true ? 1 : -1,
      kind: dealt.kind,
      amount: dealt.amount,
      step: dealt.step,
      ...(dealt.part === undefined ? {} : { part: dealt.part }),
      at: (fork.start + fork.end) / 2,
      gate: fork.start,
    };
  });
  return { layout, prizes };
}

/** The way round that takes a prize: the ring, and the one road it is on. */
export const planFor = (layout: Layout, prize: Prize | undefined): Plan =>
  prize === undefined ? ringPlan(layout) : withArm(ringPlan(layout), prize.sector, prize.route);

export interface DashEntry {
  readonly id: string;
  readonly stats: ShipStats;
  /** The prize it is going for, as an index into the prizes, or -1. */
  readonly target: number;
  readonly human?: boolean;
}

/**
 * A ship's pace in a dash: everything it does in a race, slower. Speed by the
 * share, and what speed is the square of — acceleration, braking, what a
 * corner holds — by the square of it, so that every distance is the same
 * distance and only the clock is different.
 */
const slowed = (pace: Pace): Pace => ({
  top: pace.top * DASH_PACE,
  accel: pace.accel * DASH_PACE * DASH_PACE,
  grip: pace.grip * DASH_PACE * DASH_PACE,
  brake: pace.brake * DASH_PACE * DASH_PACE,
});

/** Line them up. `entries` is the order they are let go in: the first is the first away. */
export function startDash(layout: Layout, prizes: readonly Prize[], entries: readonly DashEntry[]): Dash {
  return {
    layout,
    prizes,
    taken: prizes.map(() => 0),
    ships: entries.map((entry, k): DashShip => ({
      id: entry.id,
      pace: slowed(paceOf(entry.stats)),
      human: entry.human === true,
      start: Math.round((DASH_HOLD + k * DASH_STAGGER) * TICK_HZ),
      target: entry.target,
      plan: planFor(layout, prizes[entry.target]),
      // Nose to tail behind the line, the first away at the front.
      d: -(k + 1) * DASH_QUEUE,
      v: 0,
      off: 0,
      steer: 0,
      braking: false,
      sliding: false,
      stun: -1,
      took: -1,
      got: 0,
      done: -1,
      first: false,
    })),
    tick: 0,
    over: false,
  };
}

/** Change what a ship is going for, before it has gone: its plan follows. */
export function aimAt(dash: Dash, ship: number, target: number): Dash {
  return {
    ...dash,
    ships: dash.ships.map((s, i) =>
      i === ship && s.took < 0 ? { ...s, target, plan: planFor(dash.layout, dash.prizes[target]) } : s,
    ),
  };
}

const LIMITS = new WeakMap<Reading, Map<string, Float32Array>>();

/** The fastest a ship may be going at each unit of its lap and still make every corner ahead: kept, per road and pace. */
function limitOf(reading: Reading, pace: Pace): Float32Array {
  let kept = LIMITS.get(reading);
  if (kept === undefined) {
    kept = new Map();
    LIMITS.set(reading, kept);
  }
  const key = `${pace.top.toFixed(2)}|${pace.accel.toFixed(2)}|${pace.grip.toFixed(2)}|${pace.brake.toFixed(2)}`;
  let limit = kept.get(key);
  if (limit === undefined) {
    if (kept.size > 40) kept.clear();
    limit = speedLimit(reading, pace);
    kept.set(key, limit);
  }
  return limit;
}

const unitOf = (layout: Layout, d: number): number => ((Math.floor(d) % layout.length) + layout.length) % layout.length;
/** The lap as a ship is flying it: on the ring until it is over the line, then by its plan. */
const lapOf = (dash: Dash, ship: DashShip): Reading => (ship.d < 0 ? dash.layout : readingOf(dash.layout, ship.plan));

/** Whether a ship should be on the brakes now to make the corner that is coming: what the cue on the screen says. */
export function shouldBrake(dash: Dash, ship: DashShip, share = 1): boolean {
  const limit = limitOf(lapOf(dash, ship), ship.pace);
  return ship.v > (limit[unitOf(dash.layout, ship.d)] as number) * share;
}

/** The fork a ship is coming up to, if it is near one, and which side of the road its plan wants it on: +1 left, -1 right. */
export function forkAhead(dash: Dash, ship: DashShip): { prize: Prize; want: number; wants: boolean } | undefined {
  for (const prize of dash.prizes) {
    const gap = prize.gate - ship.d;
    if (gap <= 0 || gap > DASH_LOOK) continue;
    const wants = ship.took < 0 && (ship.plan[prize.sector] ?? 0) === prize.route;
    return { prize, want: wants ? prize.turn : -prize.turn, wants };
  }
  return undefined;
}

/** What a ship that flies itself presses: across the road for the fork that is coming, and the brakes in good time. */
export function autopilot(dash: Dash, ship: DashShip): DashInput {
  const ahead = forkAhead(dash, ship);
  const aim = ahead === undefined ? 0 : ahead.want * DASH_AIM;
  const gap = aim - ship.off;
  const steer = Math.abs(gap) < 1.5 ? 0 : Math.sign(gap);
  if (shouldBrake(dash, ship, DASH_RIVAL)) return { left: true, right: true };
  return { left: steer > 0, right: steer < 0 };
}

/**
 * One tick. `input` is what the hand-flown ship's two buttons are doing; every
 * other ship flies itself. A ship that is done only stops.
 */
export function stepDash(dash: Dash, input: DashInput = NO_INPUT): Dash {
  if (dash.over) return dash;
  const { layout, prizes } = dash;
  const taken = [...dash.taken];
  const tick = dash.tick + 1;
  const ships = dash.ships.map((ship): DashShip => {
    // Done — it has its prize, or has come round with nothing: on the brakes until it has stopped, and that is all.
    if (ship.done >= 0) {
      if (ship.v <= 0) return ship.braking || ship.sliding || ship.steer !== 0 ? { ...ship, steer: 0, braking: false, sliding: false } : ship;
      const lap = lapOf(dash, ship);
      const v = Math.max(0, ship.v - ship.pace.brake * DT);
      const d = ship.d + v * DT * (lap.rate[unitOf(layout, ship.d)] as number);
      return { ...ship, d, v, steer: 0, braking: v > 0, sliding: false };
    }
    const byHand = ship.human;
    const press = byHand ? input : autopilot(dash, ship);
    const braking = press.left && press.right;
    const steer = braking ? 0 : press.left ? 1 : press.right ? -1 : 0;
    // Across the road, whether or not it has been let go: a ship can line itself up on the grid.
    let off = Math.max(-DASH_EDGE, Math.min(DASH_EDGE, ship.off + steer * DASH_STEER * DT));
    if (tick < ship.start) return { ...ship, off, steer, braking: false, sliding: false };

    const lap = lapOf(dash, ship);
    const i = unitOf(layout, ship.d);
    const radius = lap.radius[i] as number;
    const rate = lap.rate[i] as number;
    const top = ship.pace.top * (lap.debris[i] === 1 ? DASH_ROUGH : 1);
    let v = ship.v;
    let stun = ship.stun;
    if (braking) v = Math.max(0, v - ship.pace.brake * DT);
    else if (tick < stun) v = Math.max(0, v);
    else if (v < top) v = Math.min(top, v + ship.pace.accel * DT);
    else v = Math.max(top, v - ship.pace.brake * 0.5 * DT);

    // Too fast for the corner it is in, it slides to the outside of it; at the edge, it scrapes.
    let sliding = tick < stun;
    if (radius > 0) {
      const holds = Math.sqrt(ship.pace.grip * (lap.hold[i] as number) * radius);
      if (v > holds) {
        const over = v / holds - 1;
        const turn = lap.corners[lap.cornerAt[i] as number]?.turn ?? 0;
        sliding = true;
        off = Math.max(-DASH_EDGE, Math.min(DASH_EDGE, off - turn * DASH_SLIDE * over * DT));
        const edge = Math.abs(off) >= DASH_EDGE - 1e-6 && off * turn < 0;
        // A little over is a little wide. More, or into the edge, and the ship has lost it.
        if (over > DASH_GRACE || edge) {
          v = edge ? Math.min(v, holds * DASH_SCRAPE) : Math.max(holds * DASH_SCRAPE, v - DASH_SCRUB * DT);
          const longer = Math.min(DASH_STUN_MOST, 1 + DASH_STUN_MORE * over);
          stun = Math.max(stun, tick + Math.round(DASH_STUN * longer * TICK_HZ));
        } else {
          v -= (v - holds) * DASH_EASE * DT;
        }
      }
    }

    const d = ship.d + v * DT * rate;
    let plan = ship.plan;
    let took = ship.took;
    let got = ship.got;
    let done = ship.done;
    let first = ship.first;
    for (let p = 0; p < prizes.length; p += 1) {
      const prize = prizes[p] as Prize;
      // At the gate, the side of the road it is on is the road it takes.
      if (ship.d < prize.gate && d >= prize.gate) {
        const leaves = off * prize.turn > DASH_GATE;
        plan = withArm(plan, prize.sector, leaves ? prize.route : 0);
      }
      // And the first prize it flies through is the one it has.
      if (took < 0 && ship.d < prize.at && d >= prize.at && (plan[prize.sector] ?? 0) === prize.route) {
        took = p;
        first = (taken[p] as number) === 0;
        got = worthNow(prize, taken[p] as number);
        taken[p] = (taken[p] as number) + 1;
        done = tick;
      }
    }
    // Round the whole lap with nothing: that is that.
    if (done < 0 && d >= layout.length) done = tick;
    return { ...ship, d, v, off, plan, steer, braking, sliding, stun, took, got, done, first };
  });
  // Over when everybody is done and has come to a stop.
  const over = ships.every((ship) => ship.done >= 0 && ship.v <= 0) || tick >= DASH_LIMIT * TICK_HZ;
  return { ...dash, taken, ships, tick, over };
}

/** Fly it to the end with nobody's hands on anything. */
export function finishDash(dash: Dash): Dash {
  let now: Dash = { ...dash, ships: dash.ships.map((ship) => ({ ...ship, human: false })) };
  while (!now.over) now = stepDash(now);
  return now;
}

/** What each ship came away with. */
export interface DashTake {
  readonly id: string;
  /** What it has: a component only if it was the first ship to one. */
  readonly kind: PrizeKind | undefined;
  /** How much of it; for a component, what the part is worth. */
  readonly amount: number;
  readonly part?: string;
  /** The fork it took it at, and how many had been there before it. */
  readonly side: Side | undefined;
}

export const takesOf = (dash: Dash): DashTake[] =>
  dash.ships.map((ship) => {
    const prize = dash.prizes[ship.took];
    if (prize === undefined) return { id: ship.id, kind: undefined, amount: 0, side: undefined };
    const kind = kindNow(prize, ship.first ? 0 : 1);
    return {
      id: ship.id,
      kind,
      amount: ship.got,
      side: prize.side,
      ...(kind === 'part' && prize.part !== undefined ? { part: prize.part } : {}),
    };
  });
