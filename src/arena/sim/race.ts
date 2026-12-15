// One race, start to finish, as a pure function of who is in it and a seed.
//
// Everything a player has to be able to read is a rule in here that fits in a
// sentence:
//
//   - A ship goes as fast as its Speed on the straights and as fast as its
//     Grip through the corners, and gets from one to the other with its Accel.
//   - At a tight corner it may run wide, and lose speed until the corner ends.
//   - Close behind another ship on a straight, it is towed.
//   - Damage takes the shield first, then the hull. Hull gone, it is wrecked:
//     dead in space for a couple of seconds, then whole again.
//   - An ability charges, then fires by itself when it has something to do.
//   - A faction's set ties those together: an ability firing is a surge of
//     speed, a hit is a slowed rival, a shield up is pace, a pass is a slingshot,
//     money held is pace, and clean running builds momentum.
//
// The race is computed whole before any of it is shown, so the result is a
// film — every ship at every tick — plus the events that happened and a report
// of what each ship's race was made of.

import { makeRng } from '../../sim/rng';
import { statsOf, type Owned, type ShipStats } from './build';
import {
  apart,
  legalPlan,
  readingOf,
  ringPlan,
  withArm,
  type Layout,
  type Plan,
  type Reading,
} from './circuit';
import {
  ACCEL_PER_POINT,
  BASE_ACCEL,
  BASE_BRAKE,
  BASE_GRIP,
  BASE_TOP_SPEED,
  BOOST_ACCEL,
  BOOST_CLEAR,
  BOOST_SPEED,
  COMPANY,
  DEBRIS_DAMAGE,
  DOCK_MEND,
  DT,
  EMP_DRAIN,
  FILM_TAIL,
  HIT_GAIN,
  HIT_SLOW,
  HIT_SLOW_TIME,
  HOARD_MOST,
  GRID_GAP,
  GRID_RUN,
  GRID_STAGGER,
  GRIP_PER_POINT,
  LANES,
  LANE_ALONE,
  LANE_EASE_TIME,
  LANE_WIDE,
  LAPS,
  LIMP_SPEED,
  MINE_ARM,
  MINE_LIFE,
  MINE_TRIGGER,
  MISSILE_FLIGHT,
  PASS_FROM,
  RACE_LIMIT,
  REACTOR_PER_POINT,
  RECOVERED_AT,
  REPAIR_FROM,
  ROLL_ON_BRAKE,
  ROLL_ON_SPEED,
  SALVAGE_PAY,
  SCOOP_REACH,
  SHIELD_REGEN,
  SHIELD_REST,
  SPARK_EVERY,
  SPEED_PER_POINT,
  SPIN_EASE_TIME,
  START_HOLD,
  STORM_CHARGE,
  TEMPO_BUILD,
  TEMPO_FULL,
  TEMPO_HIT_KEEP,
  TICK_HZ,
  TOW_ACCEL,
  TOW_NEAREST,
  TOW_RANGE,
  TOW_SPEED,
  WELL_WHIP,
  WELL_WHIP_TIME,
  WIDE_CHANCE,
  WIDE_REACH,
  WIDE_SPEED,
  WRECK_BRAKE,
  WRECK_GRACE,
  WRECK_SPIN,
  WRECK_SPIN_FRESH,
  WRECK_STALL,
} from './tuning';

export interface Entrant {
  readonly id: string;
  readonly name: string;
  readonly parts: readonly Owned[];
  /** The augments its racer has taken. None, if left out. */
  readonly augments?: readonly string[];
  /**
   * A share of its speed, acceleration and grip that it is held to. For the
   * pace ships of a pacing lap, which are there to be beaten; nobody else has one.
   */
  readonly handicap?: number;
  /** Which way it means to go at each fork. Only a ship with a navigation part fitted can keep to one. */
  readonly plan?: Plan;
  /**
   * Whether it takes a road at random at each fork — the same one every lap, a
   * different one every race — and whatever plan it was given is not looked
   * at. Left out, that is decided by the ship: one with no navigation part
   * fitted wanders. Said outright only to measure a road with a ship that
   * could not otherwise be sent down it.
   */
  readonly wander?: boolean;
  /** Credits its racer holds as the race starts, in hand and in the vault: what a hoard is paid on. None, if left out. */
  readonly purse?: number;
  /** The momentum, 0 to 1, it carries in from the race before (a Tempo six). None, if left out. */
  readonly momentum?: number;
  /** The mods on its racer's bench: they count toward a set with Reserves, and do nothing else. None, if left out. */
  readonly bench?: readonly Owned[];
}

/** What a ship is doing, as bits, so a frame stays small. */
export const FLAG = {
  boost: 1,
  tow: 2,
  wide: 4,
  wrecked: 8,
  braking: 16,
  debris: 32,
  done: 64,
  safe: 128,
  /** The three things a faction can do to a ship's pace. */
  surge: 256,
  sling: 512,
  slowed: 1024,
  /** In an ion storm, charging. */
  storm: 2048,
  /** In a dock, being mended. */
  dock: 4096,
  /** Tempo: at full momentum. */
  tempo: 8192,
  /** Vault: running on money — what it holds, or the reserve it kept for the last lap. */
  vault: 16384,
} as const;

/** One ship at one tick. */
export interface ShipFrame {
  /** Distance from the line since the start; negative on the grid. */
  readonly d: number;
  /** Units a second. */
  readonly v: number;
  /** Off the middle of the road, positive to the left. Drawing only. */
  readonly off: number;
  /** How far round it has spun, wrecked. Drawing only. */
  readonly spin: number;
  readonly hull: number;
  readonly shield: number;
  readonly flags: number;
  /** Each ability's charge, 0 to 1, in the order `statsOf` lists them. */
  readonly charge: readonly number[];
}

export type Weapon = 'laser' | 'missile' | 'mine' | 'emp' | 'shock';
export type Cause = Weapon | 'debris' | 'reflect';

export type RaceEvent =
  | { readonly tick: number; readonly kind: 'go' }
  | { readonly tick: number; readonly kind: 'boost' | 'repair'; readonly ship: number; readonly amount: number }
  /** A weapon leaves `ship`. `other` is who it is aimed at, or -1. */
  | { readonly tick: number; readonly kind: 'fire'; readonly ship: number; readonly other: number; readonly what: Weapon }
  /** Something lands on `ship`. `other` is who sent it, or -1 for the track. */
  | { readonly tick: number; readonly kind: 'hit'; readonly ship: number; readonly other: number; readonly what: Cause; readonly amount: number }
  | { readonly tick: number; readonly kind: 'miss'; readonly ship: number; readonly other: number; readonly what: Weapon }
  /** A ship finds a way through a debris field and is not touched by it. */
  | { readonly tick: number; readonly kind: 'thread'; readonly ship: number }
  | { readonly tick: number; readonly kind: 'wide'; readonly ship: number }
  | { readonly tick: number; readonly kind: 'wreck'; readonly ship: number; readonly other: number; readonly what: Cause }
  | { readonly tick: number; readonly kind: 'restart'; readonly ship: number }
  | { readonly tick: number; readonly kind: 'pass'; readonly ship: number; readonly other: number }
  /** A ship flies a stretch of salvage, and is that many credits better off. */
  | { readonly tick: number; readonly kind: 'salvage'; readonly ship: number; readonly amount: number }
  | { readonly tick: number; readonly kind: 'lap'; readonly ship: number; readonly amount: number }
  | { readonly tick: number; readonly kind: 'finish'; readonly ship: number; readonly amount: number };

/** A mine on the road, for as long as it is there. */
export interface MineRecord {
  readonly owner: number;
  /** Where on the lap, in units from the line. */
  readonly at: number;
  readonly off: number;
  readonly from: number;
  /** The tick it went off or expired. */
  readonly until: number;
  /** Which road it lies on: the sector times eight, plus the way through it. */
  readonly road: number;
}

/** What one ship's race was made of. Seconds and hull, never ticks. */
export interface ShipReport {
  readonly ship: number;
  readonly place: number;
  /** Race time in seconds; for a ship that never finished, the limit. */
  readonly time: number;
  readonly finished: boolean;
  readonly laps: readonly number[];
  /** Seconds spent on straights and in corners while running, not wrecked. */
  readonly straightTime: number;
  readonly cornerTime: number;
  readonly wide: number;
  /** Seconds lost running wide, and to wrecks: distance not covered, as time. */
  readonly wideLost: number;
  readonly wrecks: number;
  readonly wreckLost: number;
  /** Hull and shield lost, by what did it. */
  readonly taken: Readonly<Record<Cause, number>>;
  readonly absorbed: number;
  readonly healed: number;
  readonly dealt: number;
  readonly wrecksCaused: number;
  readonly towTime: number;
  readonly boostTime: number;
  /** Per ability, in `statsOf` order: times fired, and total damage or healing. */
  readonly uses: readonly number[];
  readonly worth: readonly number[];
  readonly passes: number;
  readonly passed: number;
  /** Credits picked up on the road. */
  readonly salvaged: number;
  /** Hull a dock put back. */
  readonly mended: number;
  /** Shots, mines and pulses that missed it, and debris fields it threaded. */
  readonly evaded: number;
  readonly threaded: number;
  /** Tempo: the lap (from 1) on which it first reached full momentum, or 0; how often it lost a quarter or more of it at once; its momentum at the end, 0 to 1. */
  readonly fullOn: number;
  readonly momentumLost: number;
  readonly momentum: number;
  /** Vault: top speed its hoard gave it all race, as a share; and whether it had a reserve to run on the last lap. */
  readonly hoarded: number;
  readonly reserved: boolean;
}

export interface Race {
  readonly laps: number;
  readonly ticks: number;
  /** `frames[tick][ship]`. */
  readonly frames: readonly (readonly ShipFrame[])[];
  readonly events: readonly RaceEvent[];
  readonly mines: readonly MineRecord[];
  /** Ship indices, winner first. */
  readonly order: readonly number[];
  readonly reports: readonly ShipReport[];
  readonly stats: readonly ShipStats[];
  /** The way each ship went: a road for every sector, as it was allowed to fly it. */
  readonly plans: readonly Plan[];
}

/** What a build turns into on the road. */
export interface Pace {
  readonly top: number;
  readonly accel: number;
  readonly grip: number;
  readonly brake: number;
}

export function paceOf(stats: ShipStats): Pace {
  return {
    top: BASE_TOP_SPEED * (1 + SPEED_PER_POINT * stats.speed),
    accel: BASE_ACCEL * (1 + ACCEL_PER_POINT * stats.accel),
    grip: BASE_GRIP * (1 + GRIP_PER_POINT * stats.grip),
    brake: BASE_BRAKE * (1 + stats.brake),
  };
}

/** The chance this build runs wide at a tight corner. */
export const wideChance = (stats: ShipStats): number => WIDE_CHANCE * stats.steady;

/** Speed limits already worked out, per lap as flown, by the two numbers they are read from. */
const LIMITS = new WeakMap<Reading, Map<string, Float32Array>>();
/** How many builds' limits are kept for one lap before the oldest are let go. */
const LIMITS_KEPT = 64;

/**
 * The fastest a ship may be going at each unit of the lap and still make every
 * corner ahead of it: the corner speeds, walked backwards through the braking.
 *
 * It reads two numbers off a build — grip and braking — and ships share them,
 * so the answer is kept by exactly those two (never rounded: two ships that
 * differ at all get an array each) and handed to every ship that asks. Nobody
 * may write to what comes back.
 */
export function speedLimit(reading: Reading, pace: Pace): Float32Array {
  let kept = LIMITS.get(reading);
  if (kept === undefined) {
    kept = new Map();
    LIMITS.set(reading, kept);
  }
  const key = `${pace.grip}|${pace.brake}`;
  const known = kept.get(key);
  if (known !== undefined) return known;
  if (kept.size >= LIMITS_KEPT) kept.clear();
  const made = speedLimitOf(reading, pace);
  kept.set(key, made);
  return made;
}

function speedLimitOf(reading: Reading, pace: Pace): Float32Array {
  const n = reading.radius.length;
  const limit = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = reading.radius[i] as number;
    // A well, or a lane, holds a ship in the turn: the corner is taken as if with that much more grip.
    limit[i] = r > 0 ? Math.sqrt(pace.grip * (reading.hold[i] as number) * r) : 1e6;
  }
  // Twice round, so the braking for the first corner reaches back over the line.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = n - 1; i >= 0; i -= 1) {
      const next = limit[(i + 1) % n] as number;
      // A unit of the ring is more road than that on an arm: more room to brake in.
      const reach = Math.sqrt(next * next + (2 * pace.brake) / (reading.rate[i] as number));
      if (reach < (limit[i] as number)) limit[i] = reach;
    }
  }
  return limit;
}

interface Ship {
  readonly index: number;
  readonly stats: ShipStats;
  readonly pace: Pace;
  /** What an outing's gifts are multiplied by for this ship: 1, unless it surveys. */
  readonly keen: number;
  /** The lap as this ship's plan flies it, and how fast it may be going at each unit of it. */
  readonly reading: Reading;
  readonly limit: Float32Array;
  /** The same for the ring, which is what the grid stands on whatever the plan. */
  readonly gridLimit: Float32Array;
  readonly wideOdds: number;
  readonly lane: number;
  d: number;
  /** Where on the lap it is, in whole units, and which road that is: kept in step with `d`. */
  at: number;
  road: number;
  v: number;
  off: number;
  spin: number;
  hull: number;
  shield: number;
  lastHit: number;
  wreckedUntil: number;
  safeUntil: number;
  recovering: boolean;
  boostUntil: number;
  surgeUntil: number;
  /** The tick it last surged, or the race began: a Helix spark comes `SPARK_EVERY` seconds after. */
  surgedAt: number;
  slingUntil: number;
  /** A hit it landed on the hull: top speed until this tick. */
  gainUntil: number;
  slowUntil: number;
  slowBy: number;
  /** Slung out of a gravity well until this tick, and whether it was in one last tick. */
  whipUntil: number;
  inWell: boolean;
  wideIn: number;
  corner: number;
  lap: number;
  lapStart: number;
  finished: number | undefined;
  inDebris: number;
  /** In a debris field this tick, and whether it found a way through this one. */
  onDebris: boolean;
  threading: boolean;
  evaded: number;
  threaded: number;
  inSalvage: boolean;
  salvaged: number;
  mended: number;
  charge: number[];
  /** Two facts about this tick that only the frame wants. */
  towed: boolean;
  slowing: boolean;
  /** Tempo: momentum, 0 to 1; wrecks still to come that keep it. */
  momentum: number;
  braced: number;
  fullOn: number;
  momentumLost: number;
  /** A shock landed on it: it runs wide at its next tight corner. */
  shocked: boolean;
  /** Vault: the top speed its money gives it, as a share; whether its reserve is running. */
  readonly hoarded: number;
  onReserve: boolean;
  // The report, as it accumulates.
  laps: number[];
  straight: number;
  bent: number;
  wide: number;
  wideLost: number;
  wrecks: number;
  wreckLost: number;
  taken: Record<Cause, number>;
  absorbed: number;
  healed: number;
  dealt: number;
  wrecksCaused: number;
  tow: number;
  boost: number;
  uses: number[];
  worth: number[];
  passes: number;
  passed: number;
}

const WEAPONS: readonly Cause[] = ['laser', 'missile', 'mine', 'emp', 'shock'];
const SPARK_TICKS = Math.round(SPARK_EVERY * TICK_HZ);

// How quickly a ship eases across to where it is drawn, and a spin dies away: the same every tick.
const LANE_EASE = 1 - Math.exp(-DT / LANE_EASE_TIME);
const SPIN_EASE = Math.exp(-DT / SPIN_EASE_TIME);

/** What a race may be told beyond who is in it. Everything here has an answer when left out. */
export interface RaceOptions {
  /** Who starts where: entrant indices, pole first. Left out, they start in the order given. */
  readonly grid?: readonly number[] | undefined;
  /** How many laps. Left out, `LAPS`. */
  readonly laps?: number | undefined;
  /** How far the race is, when it is not a whole number of laps: a solo run ends at a gate part-way round. */
  readonly distance?: number | undefined;
  /**
   * Whether the film is kept: every ship at every tick. A race nobody will
   * watch — a rehearsal, a season in a balance run — is the same race without
   * one, in every result it gives, and `frames` is empty. Left out, it is kept.
   */
  readonly film?: boolean | undefined;
}

/** Run a race. */
export function runRace(
  layout: Layout,
  entrants: readonly Entrant[],
  seed: number,
  options: RaceOptions = {},
): Race {
  const { grid, distance } = options;
  const laps = options.laps ?? LAPS;
  const film = options.film ?? true;
  const n = entrants.length;
  const length = layout.length;
  const rng = makeRng(seed);
  const order = grid ?? entrants.map((_, i) => i);
  const slotOf = new Map(order.map((entrant, slot) => [entrant, slot]));

  const built = entrants.map((entrant) => statsOf(entrant.parts, entrant.augments ?? [], entrant.bench ?? []));

  // The way each ship goes: what it asked for, cut down to the roads there are
  // — or, with no navigation fitted, whichever road it happens on at each fork.
  const plans: Plan[] = entrants.map((entrant, index) => {
    if (entrant.wander ?? (built[index] as ShipStats).nav === 0) {
      const dice = rng.fork(307 + index);
      let plan = ringPlan(layout);
      for (const fork of layout.forks) {
        const pick = fork.arms[Math.floor(dice.unitInterval() * fork.arms.length)];
        if (pick !== undefined) plan = withArm(plan, fork.sector, pick.route);
      }
      return plan;
    }
    return legalPlan(layout, entrant.plan);
  });

  const ships: Ship[] = entrants.map((entrant, index) => {
    const stats = built[index] as ShipStats;
    const full = paceOf(stats);
    const held = entrant.handicap ?? 1;
    const pace: Pace = {
      top: full.top * held,
      accel: full.accel * held,
      grip: full.grip * held,
      brake: full.brake,
    };
    const slot = slotOf.get(index) ?? index;
    const reading = readingOf(layout, plans[index] as Plan);
    const gridLimit = speedLimit(layout, pace);
    return {
      index,
      stats,
      pace,
      keen: stats.keen,
      reading,
      limit: reading === layout ? gridLimit : speedLimit(reading, pace),
      gridLimit,
      wideOdds: wideChance(stats),
      // A lane of its own, from its grid slot, and the same one all race.
      lane: LANES[slot % LANES.length] ?? 0,
      // Two abreast: pole and second share the front row, and so on back.
      d: -GRID_GAP * (Math.floor(slot / 2) + 1) - (slot % 2) * GRID_GAP * GRID_STAGGER,
      at: 0,
      road: 0,
      v: 0,
      off: 0,
      spin: 0,
      hull: stats.hull,
      shield: stats.shield,
      lastHit: -1e9,
      wreckedUntil: -1,
      safeUntil: -1,
      recovering: false,
      boostUntil: -1,
      surgeUntil: -1,
      surgedAt: 0,
      slingUntil: -1,
      gainUntil: -1,
      slowUntil: -1,
      slowBy: 0,
      whipUntil: -1,
      inWell: false,
      wideIn: -1,
      corner: -1,
      lap: 0,
      // The first lap is timed from the lights, not from the wait for them.
      lapStart: Math.round(START_HOLD * TICK_HZ),
      finished: undefined,
      inDebris: 0,
      onDebris: false,
      threading: false,
      evaded: 0,
      threaded: 0,
      inSalvage: false,
      salvaged: 0,
      mended: 0,
      charge: stats.abilities.map(() => (stats.primed ? 1 : 0)),
      towed: false,
      slowing: false,
      momentum: stats.tempo > 0 ? Math.min(1, Math.max(stats.launch, entrant.momentum ?? 0)) : 0,
      braced: stats.brace,
      // Already at full on the grid, it is full on the first lap.
      fullOn: stats.tempo > 0 && Math.max(stats.launch, entrant.momentum ?? 0) >= TEMPO_FULL ? 1 : 0,
      momentumLost: 0,
      shocked: false,
      hoarded: stats.hoard * Math.min(HOARD_MOST, Math.max(0, entrant.purse ?? 0)),
      onReserve: false,
      laps: [],
      straight: 0,
      bent: 0,
      wide: 0,
      wideLost: 0,
      wrecks: 0,
      wreckLost: 0,
      taken: { laser: 0, missile: 0, mine: 0, emp: 0, shock: 0, debris: 0, reflect: 0 },
      absorbed: 0,
      healed: 0,
      dealt: 0,
      wrecksCaused: 0,
      tow: 0,
      boost: 0,
      uses: stats.abilities.map(() => 0),
      worth: stats.abilities.map(() => 0),
      passes: 0,
      passed: 0,
    };
  });
  for (const ship of ships) ship.off = ship.lane;

  const wideRng = ships.map((ship) => rng.fork(101 + ship.index));
  const jamRng = ships.map((ship) => rng.fork(211 + ship.index));
  const dodgeRng = ships.map((ship) => rng.fork(401 + ship.index));
  const threadRng = ships.map((ship) => rng.fork(503 + ship.index));

  const events: RaceEvent[] = [];
  const frames: ShipFrame[][] = [];
  const mines: {
    owner: number;
    at: number;
    off: number;
    from: number;
    until: number;
    power: number;
    road: number;
  }[] = [];
  const incoming: { land: number; from: number; to: number; power: number }[] = [];

  const before = new Float64Array(n);
  /** Running ships, in the order they were in when the tick began: scratch for the passing check. */
  const byPlace: number[] = ships.map((ship) => ship.index);
  const placeNow = new Int32Array(n);
  const goTick = Math.round(START_HOLD * TICK_HZ);
  const lastTick = Math.round(RACE_LIMIT * TICK_HZ);
  const finishLine = distance ?? laps * length;
  let tick = 0;
  let endAt = lastTick;
  let placed = 0;
  let filmed = 0;

  const along = (d: number): number => ((Math.floor(d) % length) + length) % length;
  // Before the line has been crossed a ship is on the grid, and the grid is on
  // the ring: a plan starts at the first gate, not behind it.
  const lapOf = (ship: Ship): Reading => (ship.d < 0 ? layout : ship.reading);
  const limitOf = (ship: Ship): Float32Array => (ship.d < 0 ? ship.gridLimit : ship.limit);
  /** Called whenever a ship's `d` is written: where that is on the lap, and which road. */
  const seat = (ship: Ship): void => {
    ship.at = along(ship.d);
    ship.road = lapOf(ship).road[ship.at] as number;
  };
  for (const ship of ships) seat(ship);
  const roadOf = (ship: Ship): number => ship.road;
  /** With no forks there is one road, and nobody is ever parted. */
  const forked = layout.forks.length > 0;
  /** Two ships on different ways through the same fork cannot reach each other. */
  const parted = (a: Ship, b: Ship): boolean => forked && apart(a.road, b.road);
  const running = (ship: Ship): boolean => ship.finished === undefined;
  const wrecked = (ship: Ship): boolean => tick < ship.wreckedUntil;

  /** Take `amount` off a ship: shield first, then hull, then a wreck. */
  /** Momentum taken away: kept to `share` of what it was, and counted when a quarter or more went at once. */
  const knock = (ship: Ship, share: number): void => {
    if (ship.momentum <= 0) return;
    const was = ship.momentum;
    ship.momentum = was * share;
    if (was - ship.momentum >= 0.25) ship.momentumLost += 1;
  };

  /** Slowed by `by` for `seconds`, unless it is already slowed more. */
  const slow = (target: Ship, by: number, seconds: number): void => {
    if (by <= 0) return;
    target.slowBy = Math.max(tick < target.slowUntil ? target.slowBy : 0, by);
    target.slowUntil = Math.max(target.slowUntil, tick + Math.round(seconds * TICK_HZ));
  };

  const hurt = (target: Ship, amount: number, from: number, what: Cause, quiet = false): void => {
    if (amount <= 0 || !running(target) || tick < target.safeUntil) return;
    const sender = from >= 0 ? ships[from] : undefined;
    const weapon = WEAPONS.includes(what);
    // Forge six: a breach goes through the shield; Aegis six: a shield that is up lets nothing past it.
    const breach = sender !== undefined && weapon && sender.stats.pierce;
    const soaked = breach ? 0 : Math.min(target.shield, amount);
    const through = !breach && target.stats.ward && target.shield > 0 ? 0 : amount - soaked;
    target.shield -= soaked;
    target.absorbed += soaked;
    target.hull -= through;
    target.lastHit = tick;
    target.taken[what] += amount;
    // Tempo: a hit that reaches the hull costs momentum — one that wrecks it is a wreck, below. Debris
    // grinds, and is the road's, not a hit.
    if (through > 0 && what !== 'debris' && target.hull > 0) knock(target, Math.max(target.stats.keep, TEMPO_HIT_KEEP));
    if (sender !== undefined) sender.dealt += amount;
    if (!quiet) events.push({ tick, kind: 'hit', ship: target.index, other: from, what, amount });

    // A weapon hit that reaches the hull jolts the ship it lands on; Forge's scorch is that, stronger and
    // longer, and lands on a shield too. The stronger of the two is what it gets.
    if (sender !== undefined && weapon) {
      const jolt = through > 0 ? HIT_SLOW : 0;
      const scorched = sender.stats.scorch >= jolt;
      slow(target, scorched ? sender.stats.scorch : jolt, scorched ? sender.stats.scorchTime : HIT_SLOW_TIME);
      // And what it took is the shooter's.
      if (through > 0) sender.gainUntil = Math.max(sender.gainUntil, tick + Math.round(HIT_SLOW_TIME * TICK_HZ));
    }

    // Thrown back, once: a reflection is never itself reflected.
    if (sender !== undefined && what !== 'reflect' && WEAPONS.includes(what) && target.stats.reflect > 0) {
      hurt(sender, amount * target.stats.reflect, target.index, 'reflect');
    }

    if (target.hull <= 0) {
      target.hull = 0;
      const stall = Math.round(WRECK_STALL * target.stats.stall * TICK_HZ);
      target.wreckedUntil = tick + stall;
      target.safeUntil = target.wreckedUntil + Math.round(WRECK_GRACE * TICK_HZ);
      target.recovering = true;
      target.boostUntil = -1;
      target.wrecks += 1;
      // Tempo: a wreck empties it, unless something braced for this one.
      if (target.braced > 0) target.braced -= 1;
      else knock(target, 0);
      if (sender !== undefined) sender.wrecksCaused += 1;
      // Whatever the debris had done so far is told now, not after the ship has restarted.
      if (target.inDebris > 0) {
        events.push({ tick, kind: 'hit', ship: target.index, other: -1, what: 'debris', amount: target.inDebris });
        target.inDebris = 0;
      }
      events.push({ tick, kind: 'wreck', ship: target.index, other: from, what });
    }
  };

  /**
   * Whether something sent at `target` misses it. A jammer throws off what is
   * aimed — a laser, a missile; an evasion plot is a chance against anything
   * at all, a mine and a pulse included. The charge is spent either way.
   */
  const evades = (target: Ship, from: number, what: Weapon): boolean => {
    const aimed = what === 'laser' || what === 'missile';
    const jammed =
      aimed && target.stats.jam > 0 && (jamRng[target.index]?.unitInterval() ?? 1) < target.stats.jam;
    const dodged =
      !jammed && target.stats.dodge > 0 && (dodgeRng[target.index]?.unitInterval() ?? 1) < target.stats.dodge;
    if (!jammed && !dodged) return false;
    target.evaded += 1;
    events.push({ tick, kind: 'miss', ship: target.index, other: from, what });
    return true;
  };

  /**
   * How far ahead of `from` the ship `to` is **on the road**: from nothing up
   * to a lap. Not how far ahead it is in the race — a ship being lapped is a
   * lap behind and right in front, and it is what is in front that a gun, a
   * tow, a mine and a pulse care about. Everything two ships do to each other
   * at a distance is measured with this.
   */
  const roadGap = (from: Ship, to: Ship): number => {
    const gap = to.d - from.d;
    // Nearly always they are on the same lap, and it is what it looks like.
    return gap >= 0 && gap < length ? gap : ((gap % length) + length) % length;
  };
  /** How far apart two ships are on the road, whichever is in front. */
  const roadApart = (a: Ship, b: Ship): number => {
    const gap = roadGap(a, b);
    return Math.min(gap, length - gap);
  };

  /** The nearest running ship ahead of `ship` on the road within `reach`, or undefined. */
  const ahead = (ship: Ship, reach: number, floor = 0, anyRoad = false): Ship | undefined => {
    let best: Ship | undefined;
    let nearest = Infinity;
    const check = forked && !anyRoad;
    for (let k = 0; k < n; k += 1) {
      const other = ships[k] as Ship;
      if (other === ship || other.finished !== undefined) continue;
      if (check && apart(ship.road, other.road)) continue;
      const gap = roadGap(ship, other);
      if (gap <= floor || gap > reach || gap >= nearest) continue;
      nearest = gap;
      best = other;
    }
    return best;
  };

  const fire = (ship: Ship, slot: number): boolean => {
    const fitted = ship.stats.abilities[slot];
    if (fitted === undefined) return false;
    const { ability } = fitted;
    const reach = (ability.range ?? 0) * (1 + ship.stats.range);
    const power = fitted.power * (1 + ship.stats.damage);
    const used = (amount: number): void => {
      ship.uses[slot] = (ship.uses[slot] ?? 0) + 1;
      ship.worth[slot] = (ship.worth[slot] ?? 0) + amount;
    };
    const aimed = (target: Ship, what: Weapon): boolean => !evades(target, ship.index, what);

    switch (ability.id) {
      case 'boost': {
        const i = ship.at;
        // Only where it can be used: on a straight, with room to run.
        const clear =
          (lapOf(ship).radius[i] as number) === 0 && (limitOf(ship)[i] as number) >= ship.pace.top * BOOST_CLEAR;
        if (!clear) return false;
        ship.boostUntil = tick + Math.round(fitted.power * TICK_HZ);
        used(fitted.power);
        events.push({ tick, kind: 'boost', ship: ship.index, amount: fitted.power });
        return true;
      }
      case 'repair': {
        const missing = ship.stats.hull - ship.hull;
        if (missing < fitted.power * REPAIR_FROM) return false;
        const healed = Math.min(missing, fitted.power);
        ship.hull += healed;
        ship.healed += healed;
        used(healed);
        events.push({ tick, kind: 'repair', ship: ship.index, amount: healed });
        return true;
      }
      case 'laser': {
        const target = ahead(ship, reach);
        if (target === undefined || tick < target.safeUntil) return false;
        events.push({ tick, kind: 'fire', ship: ship.index, other: target.index, what: 'laser' });
        if (aimed(target, 'laser')) {
          hurt(target, power, ship.index, 'laser');
          used(power);
        } else used(0);
        return true;
      }
      case 'missile': {
        // A missile finds its own way: the one weapon that follows a ship down another road.
        const target = ahead(ship, reach, 0, true);
        if (target === undefined || tick < target.safeUntil) return false;
        events.push({ tick, kind: 'fire', ship: ship.index, other: target.index, what: 'missile' });
        if (aimed(target, 'missile')) {
          incoming.push({
            land: tick + Math.round(MISSILE_FLIGHT * TICK_HZ),
            from: ship.index,
            to: target.index,
            power,
          });
        }
        used(0);
        return true;
      }
      case 'mine': {
        // Worth dropping only with somebody behind to run into it.
        const chased = ships.some((other) => {
          if (other === ship || !running(other) || parted(ship, other)) return false;
          const back = roadGap(other, ship);
          return back > TOW_NEAREST && back < MINE_TRIGGER;
        });
        if (!chased || ship.d < 0) return false;
        mines.push({
          owner: ship.index,
          at: ship.d,
          off: ship.off,
          from: tick,
          until: tick + Math.round(MINE_LIFE * TICK_HZ),
          power,
          road: roadOf(ship),
        });
        used(0);
        events.push({ tick, kind: 'fire', ship: ship.index, other: -1, what: 'mine' });
        return true;
      }
      case 'shock': {
        const target = ahead(ship, reach);
        if (target === undefined || tick < target.safeUntil) return false;
        events.push({ tick, kind: 'fire', ship: ship.index, other: target.index, what: 'shock' });
        if (aimed(target, 'shock')) {
          hurt(target, power, ship.index, 'shock');
          target.shocked = true;
          used(power);
        } else used(0);
        return true;
      }
      case 'emp': {
        const caught = ships.filter(
          (other) =>
            other !== ship &&
            running(other) &&
            roadApart(ship, other) <= reach &&
            tick >= other.safeUntil &&
            !parted(ship, other),
        );
        if (caught.length === 0) return false;
        events.push({ tick, kind: 'fire', ship: ship.index, other: -1, what: 'emp' });
        let landed = 0;
        for (const other of caught) {
          if (!aimed(other, 'emp')) continue;
          other.shield = 0;
          other.charge = other.charge.map((c) => c * (1 - EMP_DRAIN));
          hurt(other, power, ship.index, 'emp');
          landed += 1;
        }
        // What it did, not what it reached: a ship that dodged the pulse took nothing from it.
        used(power * landed);
        return true;
      }
    }
  };

  const snapshot = (): ShipFrame[] =>
    ships.map((ship) => {
      const i = ship.at;
      let flags = 0;
      if (tick < ship.boostUntil) flags |= FLAG.boost;
      if (tick < ship.surgeUntil) flags |= FLAG.surge;
      if (tick < ship.slingUntil || tick < ship.whipUntil || ship.inWell || tick < ship.gainUntil) flags |= FLAG.sling;
      if (tick < ship.slowUntil) flags |= FLAG.slowed;
      if (ship.wideIn >= 0) flags |= FLAG.wide;
      if (wrecked(ship)) flags |= FLAG.wrecked;
      if (lapOf(ship).debris[i] === 1 && running(ship) && !ship.threading) flags |= FLAG.debris;
      if (lapOf(ship).storm[i] === 1 && running(ship)) flags |= FLAG.storm;
      if (lapOf(ship).dock[i] === 1 && running(ship)) flags |= FLAG.dock;
      if (ship.stats.tempo > 0 && ship.momentum >= TEMPO_FULL && running(ship)) flags |= FLAG.tempo;
      if ((ship.hoarded > 0 || ship.onReserve) && running(ship)) flags |= FLAG.vault;
      if (!running(ship)) flags |= FLAG.done;
      if (tick < ship.safeUntil) flags |= FLAG.safe;
      if (ship.towed) flags |= FLAG.tow;
      if (ship.slowing) flags |= FLAG.braking;
      return {
        d: ship.d,
        v: ship.v,
        off: ship.off,
        spin: ship.spin,
        hull: ship.hull,
        shield: ship.shield,
        flags,
        charge: [...ship.charge],
      };
    });

  for (; tick <= endAt; tick += 1) {
    const racing = tick >= goTick;
    if (tick === goTick) events.push({ tick, kind: 'go' });

    // --- Missiles land, mines go off --------------------------------------
    for (let i = incoming.length - 1; i >= 0; i -= 1) {
      const shot = incoming[i];
      if (shot === undefined || shot.land > tick) continue;
      incoming.splice(i, 1);
      const target = ships[shot.to];
      const sender = ships[shot.from];
      if (target === undefined || sender === undefined) continue;
      const slot = sender.stats.abilities.findIndex((a) => a.ability.id === 'missile');
      if (running(target) && tick >= target.safeUntil && slot >= 0) {
        sender.worth[slot] = (sender.worth[slot] ?? 0) + shot.power;
      }
      hurt(target, shot.power, shot.from, 'missile');
    }

    for (let k = 0; k < n; k += 1) before[k] = (ships[k] as Ship).d;
    // Where each stood as the tick began, from 0 at the front: the order kept from the last tick.
    for (let k = 0; k < n; k += 1) placeNow[byPlace[k] as number] = k;

    // --- Every ship moves --------------------------------------------------
    for (const ship of ships) {
      ship.towed = false;
      ship.slowing = false;
      if (!racing) continue;

      if (!running(ship)) {
        // Over the line: roll on, slowing, out of everybody's way.
        ship.v = Math.max(ship.pace.top * ROLL_ON_SPEED, ship.v - ship.pace.brake * ROLL_ON_BRAKE * DT);
        ship.d += ship.v * DT * (ship.reading.rate[ship.at] as number);
        seat(ship);
        continue;
      }

      const i = ship.at;
      const lap = lapOf(ship);
      const limit = limitOf(ship);
      const rate = lap.rate[i] as number;
      const down = wrecked(ship);
      if (!down && ship.wreckedUntil >= 0 && tick === ship.wreckedUntil) {
        ship.hull = ship.stats.hull;
        // Hot Restart: back up to the speed of the road, not from a standstill.
        if (ship.stats.relaunch) ship.v = Math.max(ship.v, Math.min(ship.pace.top, limit[i] as number));
        events.push({ tick, kind: 'restart', ship: ship.index });
      }

      // Into a new corner: this is where a ship overcooks it.
      const corner = lap.cornerAt[i] as number;
      if (corner !== ship.corner) {
        ship.corner = corner;
        ship.wideIn = -1;
        const entered = corner >= 0 ? lap.corners[corner] : undefined;
        if (entered !== undefined && entered.tight && !down && ship.d > 0) {
          // The dice are thrown whatever else happens, so a shock changes nothing about the rest of the race's luck.
          const unlucky = (wideRng[ship.index]?.unitInterval() ?? 1) < ship.wideOdds;
          // A shock sends it wide here — unless nothing ever does.
          const shaken = ship.shocked && ship.stats.steady > 0;
          ship.shocked = false;
          if (unlucky || shaken) {
            ship.wideIn = corner;
            ship.wide += 1;
            events.push({ tick, kind: 'wide', ship: ship.index });
            knock(ship, ship.stats.keep);
          }
        }
      }

      const boosting = tick < ship.boostUntil;
      const lead = down ? undefined : ahead(ship, TOW_RANGE * (1 + ship.stats.scoop * SCOOP_REACH), TOW_NEAREST);
      // Drift six: the tow holds through the corners too.
      const towed =
        lead !== undefined && !wrecked(lead) && ((lap.radius[i] as number) === 0 || ship.stats.slipstream) && ship.d > 0;
      ship.towed = towed;
      const pull = towed ? 1 + ship.stats.scoop : 0;

      // Aegis: a ship with any shield up is a ship running clean.
      const clean = ship.shield > 0 ? ship.stats.shieldPace : 0;
      const surge = tick < ship.surgeUntil ? ship.stats.surge : 0;
      const sling = tick < ship.slingUntil ? ship.stats.sling : 0;
      const gain = tick < ship.gainUntil ? HIT_GAIN : 0;
      const drag = tick < ship.slowUntil ? 1 - ship.slowBy : 1;
      // A gravity well pulls a ship through it faster than its engine could, and
      // slings it out the other side: the moment it leaves, the clock starts.
      const wellNow = lap.well[i] === 1 && ship.d > 0;
      if (ship.inWell && !wellNow && !down) {
        ship.whipUntil = tick + Math.round(WELL_WHIP_TIME * ship.keen * TICK_HZ);
      }
      ship.inWell = wellNow;
      const whip = (wellNow && !down) || tick < ship.whipUntil ? WELL_WHIP : 0;
      // Tempo: momentum, built by running clean — not wrecked, not wide, over the line.
      if (ship.stats.tempo > 0 && !down && ship.wideIn < 0 && ship.d > 0 && ship.momentum < 1) {
        ship.momentum = Math.min(1, ship.momentum + (DT * (1 + ship.stats.build)) / TEMPO_BUILD);
        if (ship.momentum >= TEMPO_FULL && ship.fullOn === 0) ship.fullOn = ship.lap + 1;
      }
      const tempo = ship.stats.tempo * ship.momentum;
      // Vault: the last lap is when the reserve is spent; a whole race is one last lap when it is one lap long.
      ship.onReserve = ship.stats.reserve > 0 && ship.d >= finishLine - length && !down;
      const reserve = ship.onReserve ? ship.stats.reserve : 0;
      // Underdog: quicker while running in the back half of the field, by where it began the tick.
      const chase = ship.stats.chase > 0 && (placeNow[ship.index] as number) >= n / 2 ? ship.stats.chase : 0;
      const top =
        ship.pace.top *
        (1 + (boosting ? BOOST_SPEED : 0) + TOW_SPEED * pull + surge + sling + gain + clean + whip + tempo + reserve + ship.hoarded + chase) *
        drag;
      const shove = ship.pace.accel * (1 + (boosting ? BOOST_ACCEL : 0) + TOW_ACCEL * pull + clean + whip);
      const open = Math.min(top, limit[i] as number);
      let cap = open;
      if (ship.wideIn >= 0) {
        const r = lap.radius[i] as number;
        if (r > 0) {
          cap = Math.min(cap, Math.sqrt(ship.pace.grip * (lap.hold[i] as number) * r) * WIDE_SPEED);
        }
      }
      if (down) cap = LIMP_SPEED;

      if (ship.v < cap) ship.v = Math.min(cap, ship.v + shove * DT);
      else if (ship.v > cap) {
        ship.v = Math.max(cap, ship.v - ship.pace.brake * (down ? WRECK_BRAKE : 1) * DT);
        ship.slowing = true;
      }
      ship.d += ship.v * DT * rate;
      seat(ship);

      // What it cost, as road not covered. Turned into seconds at the end.
      const short = Math.max(0, open - ship.v) * DT * rate;
      if (down || ship.recovering) {
        ship.wreckLost += short;
        if (!down && ship.v >= open * RECOVERED_AT) ship.recovering = false;
      } else if (ship.wideIn >= 0) ship.wideLost += short;

      if (!down) {
        if ((lap.radius[i] as number) > 0) ship.bent += DT;
        else ship.straight += DT;
      }
      if (towed) ship.tow += DT;
      if (boosting) ship.boost += DT;

      // Debris: a steady grind for as long as it is in there, told once on the way
      // out — unless the ship finds a way through, which it knows on the way in.
      const onDebris = lap.debris[i] === 1 && ship.d > 0;
      if (onDebris && !ship.onDebris) {
        ship.threading =
          ship.stats.thread > 0 && (threadRng[ship.index]?.unitInterval() ?? 1) < ship.stats.thread;
        if (ship.threading) {
          ship.threaded += 1;
          events.push({ tick, kind: 'thread', ship: ship.index });
        }
      }
      if (!onDebris) ship.threading = false;
      ship.onDebris = onDebris;
      if (onDebris && !ship.threading) {
        const amount = DEBRIS_DAMAGE * ship.stats.debris * DT;
        if (amount > 0 && tick >= ship.safeUntil) {
          // Counted before it lands, so a wreck in the field can say what it was.
          ship.inDebris += amount;
          hurt(ship, amount, -1, 'debris', true);
        }
      } else if (ship.inDebris > 0) {
        events.push({ tick, kind: 'hit', ship: ship.index, other: -1, what: 'debris', amount: ship.inDebris });
        ship.inDebris = 0;
      }

      // A dock mends the hull for as long as the ship is in it and not already whole.
      if (lap.dock[i] === 1 && !down && ship.hull < ship.stats.hull) {
        const put = Math.min(ship.stats.hull - ship.hull, DOCK_MEND * ship.keen * DT);
        ship.hull += put;
        ship.healed += put;
        ship.mended += put;
      }

      // Salvage pays once for each stretch of it flown, on the way in.
      const onSalvage = lap.salvage[i] === 1 && ship.d > 0;
      if (onSalvage && !ship.inSalvage && !down) {
        const pay = Math.round(SALVAGE_PAY * ship.keen);
        ship.salvaged += pay;
        events.push({ tick, kind: 'salvage', ship: ship.index, amount: pay });
      }
      ship.inSalvage = onSalvage;

      // Shields grow back when left alone.
      if (ship.stats.shield > 0 && tick - ship.lastHit > SHIELD_REST * TICK_HZ) {
        ship.shield = Math.min(
          ship.stats.shield,
          ship.shield + ship.stats.shield * SHIELD_REGEN * ship.stats.regen * DT,
        );
      }

      // Where it is drawn across the road: its own lane in company, nearer the
      // middle alone, and carried to the outside when it has run wide.
      let want = ship.lane * LANE_ALONE;
      let crowded = false;
      for (let k = 0; k < n; k += 1) {
        const other = ships[k] as Ship;
        if (other !== ship && roadApart(ship, other) < COMPANY && !(forked && apart(ship.road, other.road))) {
          crowded = true;
          break;
        }
      }
      if (crowded || ship.d < GRID_RUN) want = ship.lane;
      if (ship.wideIn >= 0) {
        const turn = lap.corners[ship.wideIn]?.turn ?? 0;
        want = -turn * WIDE_REACH + ship.lane * LANE_WIDE;
      }
      ship.off += (want - ship.off) * LANE_EASE;
      if (down) ship.spin += (WRECK_SPIN + WRECK_SPIN_FRESH * Math.max(0, (ship.wreckedUntil - tick) / (WRECK_STALL * TICK_HZ))) * DT;
      else ship.spin *= SPIN_EASE;

      // Laps, and the line.
      const lapNow = Math.floor(ship.d / length);
      if (ship.d >= 0 && lapNow > ship.lap) {
        const took = (tick - ship.lapStart) * DT;
        ship.lap = lapNow;
        ship.lapStart = tick;
        ship.laps.push(took);
        events.push({ tick, kind: 'lap', ship: ship.index, amount: took });
      }
      if (ship.d >= finishLine) {
        // To the fraction of a tick, so two ships on one tick are still in order.
        const over = (ship.d - finishLine) / Math.max(1, ship.v * DT * rate);
        ship.finished = (tick + 1 - over - goTick) * DT;
        placed += 1;
        events.push({ tick, kind: 'finish', ship: ship.index, amount: placed });
        if (placed === n) endAt = Math.min(endAt, tick + Math.round(FILM_TAIL * TICK_HZ));
      }
    }

    if (racing) {
      // --- Mines -----------------------------------------------------------
      for (const mine of mines) {
        if (mine.until <= tick || tick - mine.from < MINE_ARM * TICK_HZ) continue;
        for (const ship of ships) {
          if (ship.index === mine.owner || !running(ship) || tick < ship.safeUntil) continue;
          const was = before[ship.index] as number;
          // The same spot comes round every lap: find the pass of it nearest the ship.
          const turns = Math.round((ship.d - mine.at) / length);
          const spot = mine.at + turns * length;
          // On another road through the same fork, it flies straight past it.
          if (was < spot && ship.d >= spot && !apart(mine.road, roadOf(ship))) {
            // Plotted round it: the mine is still there for the next ship.
            if (evades(ship, mine.owner, 'mine')) continue;
            mine.until = tick;
            const owner = ships[mine.owner];
            const slot = owner?.stats.abilities.findIndex((a) => a.ability.id === 'mine') ?? -1;
            if (owner !== undefined && slot >= 0) owner.worth[slot] = (owner.worth[slot] ?? 0) + mine.power;
            hurt(ship, mine.power, mine.owner, 'mine');
            break;
          }
        }
      }

      // --- Abilities charge, and fire when there is something to do ---------
      for (const ship of ships) {
        if (!running(ship) || wrecked(ship)) continue;
        // Helix: too long without a surge, and it surges anyway.
        if (ship.stats.spark && ship.stats.surge > 0 && ship.d > 0 && tick - ship.surgedAt >= SPARK_TICKS) {
          ship.surgeUntil = tick + Math.round(ship.stats.surgeTime * TICK_HZ);
          ship.surgedAt = tick;
        }
        const inStorm = lapOf(ship).storm[ship.at] === 1;
        const rate =
          (1 + REACTOR_PER_POINT * ship.stats.reactor) *
          (1 + ship.stats.hasten) *
          // Helix six: a surge charges what fires next.
          (tick < ship.surgeUntil ? 1 + ship.stats.chain : 1) *
          (inStorm ? STORM_CHARGE * ship.keen : 1);
        const fittedAll = ship.stats.abilities;
        for (let slot = 0; slot < fittedAll.length; slot += 1) {
          const fitted = fittedAll[slot] as (typeof fittedAll)[number];
          const charge = Math.min(1, (ship.charge[slot] ?? 0) + (rate * DT) / fitted.ability.charge);
          ship.charge[slot] = charge;
          // Nothing fires in a storm: it comes out the other side with everything full.
          if (charge >= 1 && !inStorm && fire(ship, slot)) {
            ship.charge[slot] = 0;
            // Helix: anything firing is a surge of speed.
            if (ship.stats.surge > 0) {
              ship.surgeUntil = tick + Math.round(ship.stats.surgeTime * TICK_HZ);
              ship.surgedAt = tick;
            }
          }
        }
      }

      // --- Who got past whom -------------------------------------------------
      // Nobody has passed anybody unless the running ships, in the order they
      // began the tick in, are no longer in order. That is nearly every tick.
      // `byPlace` is kept from tick to tick, so putting it back in order is a few swaps at most.
      for (let k = 1; k < n; k += 1) {
        const x = byPlace[k] as number;
        const bx = before[x] as number;
        let j = k - 1;
        while (j >= 0 && (before[byPlace[j] as number] as number) < bx) {
          byPlace[j + 1] = byPlace[j] as number;
          j -= 1;
        }
        byPlace[j + 1] = x;
      }
      let moved = false;
      let prev = -1;
      for (let k = 0; k < n; k += 1) {
        const y = byPlace[k] as number;
        if ((ships[y] as Ship).finished !== undefined) continue;
        if (prev >= 0) {
          const dx = (ships[prev] as Ship).d;
          const dy = (ships[y] as Ship).d;
          // Out of order now; or level before and not level now, which the pairwise rule counts.
          if (dx < dy || (before[prev] === before[y] && dx !== dy)) {
            moved = true;
            break;
          }
        }
        prev = y;
      }
      if (moved) for (const a of ships) {
        if (!running(a)) continue;
        for (const b of ships) {
          if (a === b || !running(b)) continue;
          if ((before[a.index] as number) <= (before[b.index] as number) && a.d > b.d && a.d > PASS_FROM) {
            a.passes += 1;
            // Drift: a pass slings the ship that made it.
            if (a.stats.sling > 0) a.slingUntil = tick + Math.round(a.stats.slingTime * TICK_HZ);
            // Forge: and scorches the ship it was made on.
            if (a.stats.ram && tick >= b.safeUntil) slow(b, HIT_SLOW, HIT_SLOW_TIME);
            b.passed += 1;
            events.push({ tick, kind: 'pass', ship: a.index, other: b.index });
          }
        }
      }
    }

    if (film) frames.push(snapshot());
    filmed += 1;
  }

  // Finishers by time; anyone still out there by how far they got.
  const finalOrder = ships
    .map((ship) => ship.index)
    .sort((a, b) => {
      const A = ships[a] as Ship;
      const B = ships[b] as Ship;
      if (A.finished !== undefined && B.finished !== undefined) return A.finished - B.finished;
      if (A.finished !== undefined) return -1;
      if (B.finished !== undefined) return 1;
      return B.d - A.d;
    });

  const reports: ShipReport[] = ships.map((ship) => {
    // Road not covered, as the time it would have taken at the ship's own pace.
    const covered = Math.max(1, ship.d);
    const racedFor = Math.max(1, ship.finished ?? RACE_LIMIT);
    const pace = covered / racedFor;
    return {
      ship: ship.index,
      place: finalOrder.indexOf(ship.index) + 1,
      time: ship.finished ?? RACE_LIMIT,
      finished: ship.finished !== undefined,
      laps: ship.laps,
      straightTime: ship.straight,
      cornerTime: ship.bent,
      wide: ship.wide,
      wideLost: ship.wideLost / pace,
      wrecks: ship.wrecks,
      wreckLost: ship.wreckLost / pace,
      taken: ship.taken,
      absorbed: ship.absorbed,
      healed: ship.healed,
      dealt: ship.dealt,
      wrecksCaused: ship.wrecksCaused,
      towTime: ship.tow,
      boostTime: ship.boost,
      uses: ship.uses,
      worth: ship.worth,
      passes: ship.passes,
      passed: ship.passed,
      salvaged: ship.salvaged,
      mended: ship.mended,
      evaded: ship.evaded,
      threaded: ship.threaded,
      fullOn: ship.fullOn,
      momentumLost: ship.momentumLost,
      momentum: ship.momentum,
      hoarded: ship.hoarded,
      reserved: ship.stats.reserve > 0,
    };
  });

  return {
    laps,
    ticks: filmed,
    frames,
    events,
    mines: mines.map(({ owner, at, off, from, until, road }) => ({
      owner,
      at: ((at % length) + length) % length,
      off,
      from,
      until,
      road,
    })),
    order: finalOrder,
    reports,
    stats: ships.map((ship) => ship.stats),
    plans,
  };
}
