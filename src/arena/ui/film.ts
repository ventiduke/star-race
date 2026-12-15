// Reading a finished race back as something to draw.
//
// The race is a list of frames and a list of events. The stage wants, for one
// instant, where every ship is and what it is giving off; the screen wants the
// running order and the gaps. Both are worked out here, from a cursor into the
// film, so that nothing downstream has to know what a tick is.

import type { FixtureNow, ShipNow } from '../../render3d/stage';
import { STATUS, type Burst, type BurstKind } from '../../render3d/status';
import type { KitItem } from '../../render3d/ships';
import { starsOf, type Owned } from '../sim/build';
import type { Layout } from '../sim/circuit';
import { partById, type PartClass } from '../sim/parts';
import { FLAG, type Race, type RaceEvent, type ShipFrame } from '../sim/race';
import { BASE_TOP_SPEED, MISSILE_FLIGHT, TICK_HZ } from '../sim/tuning';

/** How long a hit shows on the ship that took it, in ticks. */
const STRUCK = 28;
const LASER_SHOWN = 9;
const MISSILE_SHOWN = Math.round(MISSILE_FLIGHT * TICK_HZ);
/** How many frames of wake trail a ship. */
const WAKE = 26;

/** How long each thing that goes off at a ship is drawn for, in ticks. */
const BURST_TICKS: Record<BurstKind, number> = {
  wreck: 54,
  laser: 16,
  missile: 26,
  mine: 30,
  emp: 22,
  debris: 14,
  'fire-laser': 9,
  'fire-missile': 12,
  'fire-mine': 14,
  'fire-emp': 30,
  restart: 24,
};

/** What the film's flags are to the stage: each is drawn on or under the ship. */
const DRAWN: readonly (readonly [number, number])[] = [
  [FLAG.wrecked, STATUS.wrecked],
  [FLAG.surge, STATUS.surge],
  [FLAG.sling, STATUS.sling],
  [FLAG.slowed, STATUS.slowed],
  [FLAG.safe, STATUS.safe],
  [FLAG.storm, STATUS.storm],
  [FLAG.dock, STATUS.dock],
  [FLAG.debris, STATUS.debris],
  [FLAG.tempo, STATUS.tempo],
  [FLAG.vault, STATUS.vault],
];

/** A frame's flags as the stage's status bits. */
export function statusOf(flags: number): number {
  let status = 0;
  for (const [flag, bit] of DRAWN) if ((flags & flag) !== 0) status |= bit;
  return status;
}

interface Went {
  readonly tick: number;
  readonly until: number;
  readonly kind: BurstKind;
  readonly size?: number;
}

/**
 * What each part looks like on the hull: the name of a silhouette the model
 * builder knows (`src/render3d/shapes.ts`). A part that is not here — one a
 * later faction brings — is drawn as its type's plain shape, in its type's
 * colour, where that type goes; so a new part is on the ship the day it is in
 * the table, and gets a shape of its own when somebody draws one.
 */
export const PART_SHAPE: Readonly<Record<string, string>> = {
  'ion-thruster': 'ion-thruster',
  'torque-coil': 'torque-coil',
  afterburner: 'afterburner',
  'fusion-drive': 'fusion-drive',
  winglets: 'winglets',
  'air-brake': 'air-brake',
  gyro: 'gyro',
  'ground-effect': 'ground-effect',
  'hull-plating': 'hull-plating',
  'shield-cell': 'shield-cell',
  'repair-drone': 'repair-drone',
  'reactive-armor': 'reactive-armor',
  'pulse-laser': 'pulse-laser',
  'mine-layer': 'mine-layer',
  'missile-rack': 'missile-rack',
  emp: 'emp',
  capacitor: 'capacitor',
  'tow-scoop': 'tow-scoop',
  jammer: 'jammer',
  'salvage-rig': 'salvage-rig',
  'debris-scanner': 'debris-scanner',
  'race-uplink': 'race-uplink',
  'evasion-plotter': 'evasion-plotter',
  prospector: 'prospector',
  governor: 'governor',
  keel: 'keel',
  strongbox: 'strongbox',
  'bounty-hook': 'bounty-hook',
  ledger: 'ledger',
  tollgate: 'tollgate',
  flywheel: 'flywheel',
  'trim-vanes': 'trim-vanes',
  'crash-cage': 'crash-cage',
  'shock-lance': 'shock-lance',
  'pace-clock': 'pace-clock',
  'racing-line': 'racing-line',
};

/** What each type glows in on the model: the colour the garage gives it (`--drive` and the rest, in tokens.css). */
export const CLASS_GLOW: Readonly<Record<PartClass, number>> = {
  drive: 0xf5a623,
  aero: 0x38d9ff,
  bulwark: 0x5bd38c,
  arms: 0xff5a5a,
  tech: 0xb48cff,
  nav: 0xf2e86d,
};

/** The silhouette a part is drawn as: its own, or its type's when it has none yet. */
export const shapeOf = (id: string, cls: PartClass): string => PART_SHAPE[id] ?? cls;

/**
 * A ruleset's parts, as the model builder knows parts: a shape, the type that
 * decides where on the hull it goes and what colour it is lit in, and a level
 * that decides how big it is drawn.
 */
export function kitOf(parts: readonly Owned[]): KitItem[] {
  return parts.map((owned) => {
    const part = partById(owned.id);
    return {
      componentId: owned.id,
      level: starsOf(owned.copies),
      shape: shapeOf(part.id, part.cls),
      family: part.cls,
      glow: CLASS_GLOW[part.cls],
    };
  });
}

export interface Standing {
  readonly ship: number;
  readonly place: number;
  /** Seconds behind the leader, as it stands. */
  readonly gap: number;
  readonly lap: number;
  readonly done: boolean;
}

export interface Reel {
  readonly race: Race;
  readonly layout: Layout;
  readonly length: number;
  /** Per ship, per tick: 1 on the tick something landed, falling to 0. */
  readonly struck: readonly Float32Array[];
  /** Per ship, the weapons it fired, for drawing the shot. */
  readonly shots: readonly (readonly { tick: number; until: number; target: number; kind: string }[])[];
  /** Per ship, everything that went off at it — landing on it or leaving it — in the order it happened. */
  readonly went: readonly (readonly Went[])[];
}

export function reelOf(race: Race, layout: Layout): Reel {
  const length = layout.length;
  const n = race.stats.length;
  const struck = Array.from({ length: n }, () => new Float32Array(race.ticks));
  const shots: { tick: number; until: number; target: number; kind: string }[][] = Array.from(
    { length: n },
    () => [],
  );
  const mark = (ship: number, tick: number): void => {
    const row = struck[ship];
    if (row === undefined) return;
    for (let t = 0; t < STRUCK && tick + t < race.ticks; t += 1) {
      row[tick + t] = Math.max(row[tick + t] as number, 1 - t / STRUCK);
    }
  };
  const went: Went[][] = Array.from({ length: n }, () => []);
  const burst = (ship: number, tick: number, kind: BurstKind, size?: number): void => {
    went[ship]?.push({ tick, until: tick + BURST_TICKS[kind], kind, ...(size === undefined ? {} : { size }) });
  };
  for (const event of race.events) {
    if (event.kind === 'hit' && event.what !== 'debris') mark(event.ship, event.tick);
    if (event.kind === 'wreck') mark(event.ship, event.tick);
    // What landed, what left, and what it was: each is drawn where it happened.
    // A shock is a laser's flash: what makes it a shock is the wide it sends the ship into, which the film shows as a wide.
    if (event.kind === 'hit') burst(event.ship, event.tick, event.what === 'reflect' || event.what === 'shock' ? 'laser' : event.what);
    if (event.kind === 'wreck') burst(event.ship, event.tick, 'wreck');
    if (event.kind === 'restart') burst(event.ship, event.tick, 'restart');
    if (event.kind === 'fire') {
      // An EMP reaches as far along the road as the part says it does.
      const reach = race.stats[event.ship]?.abilities.find((a) => a.ability.id === 'emp')?.ability.range;
      burst(event.ship, event.tick, event.what === 'shock' ? 'fire-laser' : `fire-${event.what}`, event.what === 'emp' ? reach : undefined);
    }
    if (event.kind === 'fire' && event.other >= 0 && (event.what === 'laser' || event.what === 'missile' || event.what === 'shock')) {
      const shown = event.what === 'missile' ? MISSILE_SHOWN : LASER_SHOWN;
      shots[event.ship]?.push({
        tick: event.tick,
        until: event.tick + shown,
        target: event.other,
        kind: event.what === 'shock' ? 'laser' : event.what,
      });
    }
  }
  return { race, layout, length, struck, shots, went };
}

/**
 * Which road a ship is on at a distance: the one its plan takes through the
 * sector it is in. Behind the line, on the grid, everybody is on the ring.
 */
function roadAt(reel: Reel, ship: number, d: number): number {
  if (d < 0) return 0;
  const unit = Math.floor(d) % reel.length;
  const sector = (reel.layout.road[unit] as number) >> 3;
  return reel.race.plans[ship]?.[sector] ?? 0;
}

const wrap = (d: number, length: number): number => ((d % length) + length) % length;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** One ship at a point between two ticks. */
function frameAt(reel: Reel, ship: number, cursor: number): ShipFrame {
  const { race } = reel;
  const i = Math.max(0, Math.min(race.ticks - 1, Math.floor(cursor)));
  const j = Math.min(race.ticks - 1, i + 1);
  const a = race.frames[i]?.[ship] as ShipFrame;
  const b = race.frames[j]?.[ship] as ShipFrame;
  const t = Math.max(0, Math.min(1, cursor - i));
  return {
    ...a,
    d: lerp(a.d, b.d, t),
    v: lerp(a.v, b.v, t),
    off: lerp(a.off, b.off, t),
    spin: lerp(a.spin, b.spin, t),
  };
}

/** Everything the stage needs to draw one instant of the race. */
export function shipsAt(reel: Reel, cursor: number): ShipNow[] {
  const { race, length } = reel;
  const tick = Math.max(0, Math.min(race.ticks - 1, Math.floor(cursor)));
  return race.stats.map((_, ship) => {
    const now = frameAt(reel, ship, cursor);
    const has = (flag: number): boolean => (now.flags & flag) !== 0;
    const wake: { distance: number; offset: number; route: number }[] = [];
    for (let back = WAKE; back >= 1; back -= 1) {
      const was = race.frames[tick - back]?.[ship];
      if (was !== undefined) {
        wake.push({ distance: wrap(was.d, length), offset: was.off, route: roadAt(reel, ship, was.d) });
      }
    }
    const shot = reel.shots[ship]?.find((s) => s.tick <= cursor && cursor < s.until);
    const bursts: Burst[] = [];
    for (const one of reel.went[ship] ?? []) {
      if (one.tick > cursor) break;
      if (cursor < one.until) {
        bursts.push({ kind: one.kind, age: (cursor - one.tick) / (one.until - one.tick), ...(one.size === undefined ? {} : { size: one.size }) });
      }
    }
    return {
      distance: wrap(now.d, length),
      route: roadAt(reel, ship, now.d),
      offset: now.off,
      // The hull points where it is going until it is wrecked, and then it does not.
      yaw: now.spin,
      // The stage draws exhaust and wake by a share of flat-out; hand it one.
      speed: (now.v / BASE_TOP_SPEED) * 1.1,
      wide: has(FLAG.wide),
      throttle: has(FLAG.wrecked) ? 0 : has(FLAG.braking) ? 0.15 : has(FLAG.done) ? 0.3 : 1,
      steer: 0,
      boosting: has(FLAG.boost),
      towing: false,
      shields: now.shield,
      parts: [],
      struck: reel.struck[ship]?.[tick] ?? 0,
      wake: has(FLAG.wrecked) ? [] : wake,
      status: statusOf(now.flags),
      bursts,
      shot:
        shot === undefined
          ? undefined
          : {
              target: shot.target,
              age: (cursor - shot.tick) / (shot.until - shot.tick),
              kind: shot.kind,
            },
    };
  });
}

export function minesAt(reel: Reel, cursor: number, player: number): FixtureNow[] {
  return reel.race.mines
    .filter((mine) => mine.from <= cursor && cursor < mine.until)
    .map((mine) => ({
      kind: 'mine' as const,
      distance: mine.at,
      // The low three bits of a road are the way through its sector.
      route: mine.road & 7,
      offset: mine.off,
      mine: mine.owner === player,
    }));
}

/** The running order at this instant, and how far back each ship is. */
export function standingsAt(reel: Reel, cursor: number): Standing[] {
  const { race, length } = reel;
  const tick = Math.max(0, Math.min(race.ticks - 1, Math.floor(cursor)));
  const frames = race.frames[tick] ?? [];
  // A ship over the line is placed by when it crossed, not by how far it has rolled since.
  const finished = new Map<number, number>();
  for (const event of race.events) {
    if (event.kind === 'finish' && event.tick <= tick) finished.set(event.ship, event.amount);
  }
  const order = frames
    .map((frame, ship) => ({ ship, frame }))
    .sort((a, b) => {
      const fa = finished.get(a.ship);
      const fb = finished.get(b.ship);
      if (fa !== undefined && fb !== undefined) return fa - fb;
      if (fa !== undefined) return -1;
      if (fb !== undefined) return 1;
      return b.frame.d - a.frame.d;
    });
  const lead = order[0]?.frame;
  return order.map(({ ship, frame }, i) => ({
    ship,
    place: i + 1,
    gap:
      lead === undefined || i === 0
        ? 0
        : finished.has(ship)
          ? (race.reports[ship]?.time ?? 0) - (race.reports[order[0]?.ship ?? 0]?.time ?? 0)
          : (lead.d - frame.d) / Math.max(30, lead.v),
    lap: Math.max(1, Math.min(race.laps, Math.floor(Math.max(0, frame.d) / length) + 1)),
    done: finished.has(ship),
  }));
}

/** The events between two cursors: what happened since the last frame drawn. */
export function eventsBetween(reel: Reel, from: number, to: number): RaceEvent[] {
  if (to <= from) return [];
  return reel.race.events.filter((event) => event.tick > from && event.tick <= to);
}
