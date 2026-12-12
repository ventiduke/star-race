// What a set of parts adds up to.
//
// A ship is a short list of parts, each owned in some number of copies. This
// file turns that list into the handful of numbers the race reads, and into
// the list of sets it has completed — which is everything the garage needs to
// show and everything the race needs to know.

import {
  CLASSES,
  partById,
  type Ability,
  type PartClass,
  type PartDef,
  type PassiveId,
  type StatKey,
} from './parts';
import { BASE_HULL, COPIES_FOR, SET_SIZES, SETS } from './tuning';

/** A part on a ship, and how many copies of it have been bought. */
export interface Owned {
  readonly id: string;
  readonly copies: number;
}

/** One, two or three stars, from the copies held. */
export function starsOf(copies: number): 1 | 2 | 3 {
  if (copies >= COPIES_FOR[2]) return 3;
  if (copies >= COPIES_FOR[1]) return 2;
  return 1;
}

/** Copies still wanted for the next star, or 0 at three. */
export function copiesToNext(copies: number): number {
  const stars = starsOf(copies);
  return stars === 3 ? 0 : COPIES_FOR[stars] - copies;
}

export interface FittedAbility {
  /** Which slot it came from, so a readout can point at the part. */
  readonly slot: number;
  readonly part: PartDef;
  readonly ability: Ability;
  readonly stars: 1 | 2 | 3;
  readonly power: number;
}

export interface SetState {
  readonly cls: PartClass;
  readonly count: number;
  /** 0 for none, 1 for the two-piece bonus, 2 for the four-piece. */
  readonly level: 0 | 1 | 2;
  /** What the level it has reached pays, or what the next one would. */
  readonly text: string;
  /** Parts still wanted for the next level, or 0 at the top. */
  readonly toNext: number;
}

/** Everything the race reads off a ship. */
export interface ShipStats {
  readonly speed: number;
  readonly accel: number;
  readonly grip: number;
  readonly hull: number;
  readonly shield: number;
  readonly reactor: number;
  /** Extra braking, as a share. */
  readonly brake: number;
  /** What its chance of running wide is multiplied by. 0 is never. */
  readonly steady: number;
  /** Share of weapon damage thrown back. */
  readonly reflect: number;
  /** How much stronger and longer its tow is: 0 is the ordinary one. */
  readonly scoop: number;
  /** Chance a laser or missile aimed at it misses. */
  readonly jam: number;
  /** Credits after every race. */
  readonly salvage: number;
  /** Weapon damage and reach, as a share on top. */
  readonly damage: number;
  readonly range: number;
  /** What a wreck's stall is multiplied by. */
  readonly stall: number;
  /** Abilities begin the race charged. */
  readonly primed: boolean;
  readonly abilities: readonly FittedAbility[];
  readonly sets: readonly SetState[];
}

const at = (values: readonly [number, number, number], stars: 1 | 2 | 3): number =>
  values[stars - 1] as number;

/** How many of each class are aboard. Each part counts once, whatever its stars. */
export function classCounts(parts: readonly Owned[]): Record<PartClass, number> {
  const counts: Record<PartClass, number> = { drive: 0, aero: 0, bulwark: 0, arms: 0, tech: 0 };
  for (const owned of parts) counts[partById(owned.id).cls] += 1;
  return counts;
}

export function setsOf(parts: readonly Owned[]): readonly SetState[] {
  const counts = classCounts(parts);
  return CLASSES.map((cls) => {
    const count = counts[cls];
    const level = count >= SET_SIZES[1] ? 2 : count >= SET_SIZES[0] ? 1 : 0;
    const shown = SETS[cls][Math.max(0, level === 2 ? 1 : level)] ?? SETS[cls][0];
    return {
      cls,
      count,
      level,
      text: level === 0 ? SETS[cls][0].text : shown.text,
      toNext: level === 2 ? 0 : SET_SIZES[level] - count,
    };
  });
}

export function statsOf(parts: readonly Owned[]): ShipStats {
  const total: Record<StatKey, number> = {
    speed: 0,
    accel: 0,
    grip: 0,
    hull: BASE_HULL,
    shield: 0,
    reactor: 0,
  };
  const passive: Record<PassiveId, number> = {
    brakes: 0,
    // A multiplier, so it starts at one and the best part aboard wins.
    steady: 1,
    reflect: 0,
    scoop: 0,
    jam: 0,
    salvage: 0,
  };
  const abilities: FittedAbility[] = [];

  parts.forEach((owned, slot) => {
    const part = partById(owned.id);
    const stars = starsOf(owned.copies);
    for (const key of Object.keys(part.stats ?? {}) as StatKey[]) {
      const values = part.stats?.[key];
      if (values !== undefined) total[key] += at(values, stars);
    }
    if (part.passive !== undefined) {
      const value = at(part.passive.value, stars);
      if (part.passive.id === 'steady') passive.steady = Math.min(passive.steady, value);
      else if (part.passive.id === 'salvage' || part.passive.id === 'brakes') {
        passive[part.passive.id] += value;
      } else passive[part.passive.id] = Math.max(passive[part.passive.id], value);
    }
    if (part.ability !== undefined) {
      abilities.push({
        slot,
        part,
        ability: part.ability,
        stars,
        power: at(part.ability.power, stars),
      });
    }
  });

  const sets = setsOf(parts);
  let damage = 0;
  let range = 0;
  let stall = 1;
  let primed = false;
  let brake = passive.brakes;
  for (const set of sets) {
    if (set.level === 0) continue;
    // The four-piece bonus replaces the two-piece one; it does not stack on it.
    const bonus = SETS[set.cls][set.level - 1] as {
      speed?: number;
      accel?: number;
      grip?: number;
      hull?: number;
      reactor?: number;
      brake?: number;
      damage?: number;
      range?: number;
      stall?: number;
      primed?: boolean;
    };
    total.speed += bonus.speed ?? 0;
    total.accel += bonus.accel ?? 0;
    total.grip += bonus.grip ?? 0;
    total.hull += bonus.hull ?? 0;
    total.reactor += bonus.reactor ?? 0;
    brake += bonus.brake ?? 0;
    damage += bonus.damage ?? 0;
    range += bonus.range ?? 0;
    stall *= bonus.stall ?? 1;
    primed = primed || (bonus.primed ?? false);
  }

  return {
    ...total,
    brake,
    steady: passive.steady,
    reflect: passive.reflect,
    scoop: passive.scoop,
    jam: passive.jam,
    salvage: passive.salvage,
    damage,
    range,
    stall,
    primed,
    abilities,
    sets,
  };
}
