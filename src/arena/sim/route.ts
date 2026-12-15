// Which way to go: what a plan is worth to a particular ship.
//
// A fork is only a choice if the player can tell what the arms would do for the
// ship they have. This is that sum: the lap flown alone, flat out and clean, on
// any plan — how long it takes, what the debris takes off the hull, how many
// corners there are to run wide in. The route screen shows it to a racer whose
// ship has a navigation part fitted, and the rivals with one choose by it.
//
// It is an estimate of a lap with nobody else on the road. It knows nothing
// about the tow, about who is shooting at whom, or about who else is on an arm
// — which is the part a player has to judge.

import type { ShipStats } from './build';
import {
  legalPlan,
  readingOf,
  ringPlan,
  withArm,
  type Arm,
  type Fork,
  type Layout,
  type Plan,
  type Reading,
} from './circuit';
import { paceOf, speedLimit, wideChance } from './race';
import {
  DEBRIS_DAMAGE,
  DEBRIS_DREAD,
  DOCK_MEND,
  DOCK_TRUST,
  FIRING_WORTH,
  SALVAGE_PAY,
  STORM_CHARGE,
  WELL_WHIP,
  WELL_WHIP_TIME,
  WIDE_SPEED,
  WRECK_STALL,
} from './tuning';

export interface LapEstimate {
  /** Seconds for a flying lap, alone, counting what running wide costs on average. */
  readonly time: number;
  /** Hull and shield the debris takes in a lap. */
  readonly hull: number;
  /** Tight corners: the ones a ship can run wide in. */
  readonly tight: number;
  /** Seconds of charge a lap's ion storms are worth, on top of the lap itself. */
  readonly charge: number;
  /** Hull a lap's docks would put back, if there were that much to mend. */
  readonly mend: number;
  /** Credits a lap pays. */
  readonly pay: number;
}

/** A flying lap, unit by unit: the seconds each unit of the ring took. */
interface Flown {
  readonly reading: Reading;
  readonly took: Float32Array;
  /** What running wide costs on average at each tight corner, by the unit it starts at. */
  readonly wide: ReadonlyMap<number, number>;
  /**
   * The whole lap, added up, for each way a ship meets debris: kept, because a
   * rival weighing a visit to the shop asks for the same lap many times over.
   */
  readonly whole: Map<string, LapEstimate>;
}

const FLOWN = new WeakMap<Layout, Map<string, Flown>>();
/** Builds change every shop, so the answers kept are few and recent. */
const KEPT = 400;

function fly(layout: Layout, stats: ShipStats, plan: Plan): Flown {
  const { keen } = stats;
  const pace = paceOf(stats);
  const odds = wideChance(stats);
  // Everything the sum reads off a build, so two ships that fly alike share an answer — and
  // exactly, never rounded: two ships that differ at all must not be handed each other's.
  const key = `${plan.join('')}|${[pace.top, pace.accel, pace.grip, pace.brake, odds, keen].join('|')}`;
  let kept = FLOWN.get(layout);
  if (kept === undefined) {
    kept = new Map();
    FLOWN.set(layout, kept);
  }
  const known = kept.get(key);
  if (known !== undefined) return known;
  if (kept.size >= KEPT) kept.clear();

  const reading = readingOf(layout, plan);
  const limit = speedLimit(reading, pace);
  const n = layout.length;
  const took = new Float32Array(n);
  let v = Math.min(pace.top, limit[0] as number);
  // The clock, for the one thing that lasts: a ship slung out of a well.
  let t = 0;
  let whipUntil = -1;
  // Twice round: the first lap only finds the speed the second one starts at.
  for (let lap = 0; lap < 2; lap += 1) {
    for (let i = 0; i < n; i += 1) {
      const road = 1 / (reading.rate[i] as number);
      if (reading.well[i] !== 1 && reading.well[(i + n - 1) % n] === 1) whipUntil = t + WELL_WHIP_TIME * keen;
      const whip = reading.well[i] === 1 || t < whipUntil ? 1 + WELL_WHIP : 1;
      const cap = Math.min(pace.top * whip, limit[(i + 1) % n] as number);
      const next = Math.min(cap, Math.sqrt(v * v + 2 * pace.accel * whip * road));
      took[i] = (2 * road) / (v + next);
      t += took[i] as number;
      v = next;
    }
  }

  // Running wide, on average: a corner taken at a share of its speed, that often.
  const wide = new Map<number, number>();
  for (const corner of reading.corners) {
    if (!corner.tight) continue;
    let road = 0;
    for (let u = corner.start; u < corner.end; u += 1) road += 1 / (reading.rate[u] as number);
    const through = road / Math.sqrt(pace.grip * corner.radius);
    wide.set(corner.start, odds * through * (1 / WIDE_SPEED - 1));
  }

  const flown: Flown = { reading, took, wide, whole: new Map() };
  kept.set(key, flown);
  return flown;
}

/** A stretch of a flown lap, added up: units `from` up to `to`. */
function sum(flown: Flown, stats: ShipStats, from: number, to: number): LapEstimate {
  const { keen } = stats;
  const { reading, took } = flown;
  let time = 0;
  let inDebris = 0;
  let inStorm = 0;
  let inDock = 0;
  let pay = 0;
  for (let i = from; i < to; i += 1) {
    const t = took[i] as number;
    time += t;
    if (reading.debris[i] === 1) inDebris += t;
    if (reading.storm[i] === 1) inStorm += t;
    if (reading.dock[i] === 1) inDock += t;
    // Paid on the way in: once for each stretch.
    if (reading.salvage[i] === 1 && (i === 0 || reading.salvage[i - 1] !== 1)) {
      pay += Math.round(SALVAGE_PAY * keen);
    }
  }
  let tight = 0;
  for (const [start, cost] of flown.wide) {
    if (start < from || start >= to) continue;
    tight += 1;
    time += cost;
  }
  return {
    time,
    // A ship that threads a field some of the time takes, on average, that much less from it.
    hull: inDebris * DEBRIS_DAMAGE * stats.debris * (1 - stats.thread),
    tight,
    charge: inStorm * (STORM_CHARGE * keen - 1),
    mend: inDock * DOCK_MEND * keen,
    pay,
  };
}

/** A lap, for a ship, on a plan. */
export function estimateLap(layout: Layout, stats: ShipStats, plan: Plan): LapEstimate {
  const flown = fly(layout, stats, plan);
  // Everything `sum` reads off the ship that `fly` did not already key the lap by — exactly, never rounded.
  const key = `${stats.debris}|${stats.thread}`;
  let whole = flown.whole.get(key);
  if (whole === undefined) {
    whole = sum(flown, stats, 0, layout.length);
    flown.whole.set(key, whole);
  }
  return whole;
}

/** What one arm of one fork would do for a ship. */
export interface ArmReading {
  readonly fork: Fork;
  readonly arm: Arm;
  /** Seconds a lap against staying on the ring here: negative is quicker. */
  readonly seconds: number;
  /** Hull a lap the debris on it takes. */
  readonly hull: number;
  /** Tight corners on it. */
  readonly tight: number;
  /** Seconds of ability charge a lap it gives. */
  readonly charge: number;
  /** Hull a lap it can mend, and credits a lap it pays. */
  readonly mend: number;
  readonly pay: number;
}

/**
 * Every road on every side, for this ship, with the other sides flown the way
 * the plan has them. The seconds are a whole lap's, because a corner taken
 * slower is paid for on the straight after it, which may be the next sector.
 */
export function readArms(layout: Layout, stats: ShipStats, plan: Plan): ArmReading[] {
  const flown = legalPlan(layout, plan);
  const out: ArmReading[] = [];
  for (const fork of layout.forks) {
    const ring = estimateLap(layout, stats, withArm(flown, fork.sector, 0));
    const from = Math.ceil(fork.start);
    const to = Math.min(layout.length, Math.ceil(fork.end));
    for (const arm of fork.arms) {
      const way = withArm(flown, fork.sector, arm.route);
      const lap = estimateLap(layout, stats, way);
      const here = sum(fly(layout, stats, way), stats, from, to);
      out.push({
        fork,
        arm,
        seconds: lap.time - ring.time,
        hull: here.hull,
        tight: here.tight,
        charge: here.charge,
        mend: here.mend,
        pay: here.pay,
      });
    }
  }
  return out;
}

/**
 * What a lap is worth to a ship, in seconds, for a rival choosing a way round.
 * Time, plus the debris as the share of a wreck it comes to — less what a dock
 * mends, the same way — less the charge a storm gives a ship with abilities to
 * charge, less what the road pays. `credit` is what a credit is worth to this
 * rival right now, in seconds a lap.
 */
export function lapCostOf(estimate: LapEstimate, stats: ShipStats, credit = 0): number {
  const pool = Math.max(1, stats.hull + stats.shield);
  const wreck =
    ((estimate.hull - estimate.mend * DOCK_TRUST) / pool) * WRECK_STALL * stats.stall * DEBRIS_DREAD -
    estimate.pay * credit;
  let saved = 0;
  // A storm is worth one more firing of an ability at most: a charge that is
  // full has nowhere to go until there is something to fire at.
  const firing = FIRING_WORTH + stats.surge * stats.surgeTime;
  for (const fitted of stats.abilities) {
    saved += Math.min(1, estimate.charge / Math.max(1, fitted.ability.charge)) * firing;
  }
  return estimate.time + wreck - saved;
}

/** The plan a rival flies: at each fork, the road that costs it least. */
export function bestPlan(layout: Layout, stats: ShipStats, credit = 0): Plan {
  let plan = ringPlan(layout);
  for (const fork of layout.forks) {
    let best = 0;
    let least = Infinity;
    for (const arm of fork.arms) {
      const cost = lapCostOf(estimateLap(layout, stats, withArm(plan, fork.sector, arm.route)), stats, credit);
      if (cost < least - 1e-9) {
        least = cost;
        best = arm.route;
      }
    }
    plan = withArm(plan, fork.sector, best);
  }
  return plan;
}
