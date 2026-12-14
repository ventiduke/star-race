// What a ship adds up to.
//
// A ship is a short list of parts, each owned in some number of copies, and
// whatever augments its racer has taken. This file turns that into the
// numbers the race reads, and into the sets it has completed — which is
// everything the garage needs to show and everything the race needs to know.
//
// There are two places a bonus comes from — a faction's set and an augment —
// and they speak one language, `Bonus`, so that nothing downstream has to care
// which it was.

import { augmentById } from './augments';
import {
  FACTIONS,
  partById,
  type Ability,
  type Faction,
  type PartClass,
  type PartDef,
  type PassiveId,
  type StatKey,
} from './parts';
import { BASE_HULL, COPIES_FOR, FACTION_SETS, SET_SIZES } from './tuning';

/** A mod, and how many copies have gone into it: one for one star, and three more — its spares — for each star after. */
export interface Owned {
  readonly id: string;
  readonly copies: number;
}

/** One, two or three stars, from the copies in it. A mod is never less than one star. */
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

/**
 * Something a set or an augment adds. Stats add. The rest each have their own
 * way of combining, which `statsOf` knows: a multiplier multiplies, a strength
 * takes the strongest, a switch stays on.
 */
export interface Bonus {
  readonly speed?: number;
  readonly accel?: number;
  readonly grip?: number;
  readonly hull?: number;
  readonly shield?: number;
  readonly reactor?: number;
  /** Extra braking, as a share. */
  readonly brake?: number;
  /** Weapon damage and reach, as shares on top. */
  readonly damage?: number;
  readonly range?: number;
  /** What a wreck's stall is multiplied by. */
  readonly stall?: number;
  readonly primed?: boolean;
  /** Helix: top speed after any ability fires, and for how long. */
  readonly surge?: number;
  readonly surgeTime?: number;
  /** Abilities charge this much faster, as a share. */
  readonly hasten?: number;
  /** Forge: how much a weapon hit slows its target, and for how long. */
  readonly scorch?: number;
  readonly scorchTime?: number;
  /** Aegis: what shield regeneration is multiplied by, and pace while shielded. */
  readonly regen?: number;
  readonly shieldPace?: number;
  /** Drift: top speed after a pass, for how long, and a stronger tow. */
  readonly sling?: number;
  readonly slingTime?: number;
  readonly tow?: number;
  /** What the chance of running wide, and debris damage, are multiplied by. */
  readonly steady?: number;
  readonly debris?: number;
}

export interface FittedAbility {
  /** Which slot it came from, so a readout can point at the part. */
  readonly slot: number;
  readonly part: PartDef;
  readonly ability: Ability;
  readonly stars: 1 | 2 | 3;
  readonly power: number;
}

/** A set — a faction — and how far along it is. */
export interface SetState<K extends string = string> {
  readonly key: K;
  /** Parts aboard, plus any emblem. */
  readonly count: number;
  /** 0 for none, 1 for the two-piece bonus, 2 for the four-piece. */
  readonly level: 0 | 1 | 2;
  /** What the level it has reached pays, or what the first one would. */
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
  readonly brake: number;
  /** What its chance of running wide is multiplied by. 0 is never. */
  readonly steady: number;
  /** Share of weapon damage thrown back. */
  readonly reflect: number;
  /** How much stronger and longer its tow is: 0 is the ordinary one. */
  readonly scoop: number;
  /** Chance a laser or missile aimed at it misses. */
  readonly jam: number;
  /** Credits after every race, from parts. */
  readonly salvage: number;
  /** Navigation parts fitted. With one or more, the ship goes where it is told at a fork. */
  readonly nav: number;
  /** Chance that it finds a way through a debris field without touching it. */
  readonly thread: number;
  /** Chance that enemy fire of any kind misses it. */
  readonly dodge: number;
  /** What an outing's gifts are multiplied by: 1, unless something surveys. */
  readonly keen: number;
  /** Whether its racer is shown where every rival means to go. */
  readonly scout: boolean;
  readonly damage: number;
  readonly range: number;
  readonly stall: number;
  readonly primed: boolean;
  readonly surge: number;
  readonly surgeTime: number;
  readonly hasten: number;
  readonly scorch: number;
  readonly scorchTime: number;
  readonly regen: number;
  readonly shieldPace: number;
  readonly sling: number;
  readonly slingTime: number;
  readonly debris: number;
  readonly abilities: readonly FittedAbility[];
  /** How many parts of each type are aboard. A type is what a part does; it pays nothing by itself. */
  readonly types: Readonly<Record<PartClass, number>>;
  /** The four factions, in order: the sets. */
  readonly leagues: readonly SetState<Faction>[];
}

const at = (values: readonly [number, number, number], stars: 1 | 2 | 3): number =>
  values[stars - 1] as number;

/** How many of each type and faction are aboard. Each part counts once, whatever its stars. */
export function tally(
  parts: readonly Owned[],
  augments: readonly string[] = [],
): { classes: Record<PartClass, number>; factions: Record<Faction, number> } {
  const classes: Record<PartClass, number> = { drive: 0, aero: 0, bulwark: 0, arms: 0, tech: 0, nav: 0 };
  const factions: Record<Faction, number> = { helix: 0, forge: 0, aegis: 0, drift: 0 };
  for (const owned of parts) {
    const part = partById(owned.id);
    classes[part.cls] += 1;
    factions[part.faction] += 1;
  }
  for (const id of augments) {
    const mark = augmentById(id).emblem;
    if (mark !== undefined) factions[mark] += 1;
  }
  return { classes, factions };
}

function stateOf<K extends string>(
  key: K,
  count: number,
  texts: readonly { readonly text: string }[],
): SetState<K> {
  const level = count >= SET_SIZES[1] ? 2 : count >= SET_SIZES[0] ? 1 : 0;
  return {
    key,
    count,
    level,
    text: (texts[Math.max(0, level - 1)] ?? texts[0])?.text ?? '',
    toNext: level === 2 ? 0 : SET_SIZES[level] - count,
  };
}

export function setsOf(
  parts: readonly Owned[],
  augments: readonly string[] = [],
): { leagues: SetState<Faction>[] } {
  const { factions } = tally(parts, augments);
  return {
    leagues: FACTIONS.map((faction) => stateOf(faction, factions[faction], FACTION_SETS[faction])),
  };
}

export function statsOf(parts: readonly Owned[], augments: readonly string[] = []): ShipStats {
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
    // Survey is a multiplier and starts at one; the rest at nothing.
    scan: 0,
    dodge: 0,
    survey: 1,
    scout: 0,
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

  const { leagues } = setsOf(parts, augments);
  const types = tally(parts).classes;

  // Every bonus there is, from wherever it came. A four-piece replaces its
  // two-piece; it does not stack on it.
  const bonuses: Bonus[] = [];
  for (const league of leagues) {
    if (league.level > 0) bonuses.push(FACTION_SETS[league.key][league.level - 1] as Bonus);
  }
  for (const id of augments) {
    const bonus = augmentById(id).bonus;
    if (bonus !== undefined) bonuses.push(bonus);
  }

  let brake = passive.brakes;
  let scoop = passive.scoop;
  let steady = passive.steady;
  let damage = 0;
  let range = 0;
  let stall = 1;
  let primed = false;
  let surge = 0;
  let surgeTime = 0;
  let hasten = 0;
  let scorch = 0;
  let scorchTime = 0;
  let regen = 1;
  let shieldPace = 0;
  let sling = 0;
  let slingTime = 0;
  let debris = 1;
  for (const bonus of bonuses) {
    total.speed += bonus.speed ?? 0;
    total.accel += bonus.accel ?? 0;
    total.grip += bonus.grip ?? 0;
    total.hull += bonus.hull ?? 0;
    total.shield += bonus.shield ?? 0;
    total.reactor += bonus.reactor ?? 0;
    brake += bonus.brake ?? 0;
    damage += bonus.damage ?? 0;
    range += bonus.range ?? 0;
    hasten += bonus.hasten ?? 0;
    scoop += bonus.tow ?? 0;
    shieldPace += bonus.shieldPace ?? 0;
    stall *= bonus.stall ?? 1;
    regen *= bonus.regen ?? 1;
    debris *= bonus.debris ?? 1;
    steady = Math.min(steady, bonus.steady ?? 1);
    primed = primed || (bonus.primed ?? false);
    // A strength and its duration travel together: the strongest one wins both.
    if ((bonus.surge ?? 0) > surge) {
      surge = bonus.surge ?? 0;
      surgeTime = bonus.surgeTime ?? 0;
    }
    if ((bonus.scorch ?? 0) > scorch) {
      scorch = bonus.scorch ?? 0;
      scorchTime = bonus.scorchTime ?? 0;
    }
    if ((bonus.sling ?? 0) > sling) {
      sling = bonus.sling ?? 0;
      slingTime = bonus.slingTime ?? 0;
    }
  }

  return {
    ...total,
    brake,
    steady,
    reflect: passive.reflect,
    scoop,
    jam: passive.jam,
    salvage: passive.salvage,
    nav: types.nav,
    thread: passive.scan,
    dodge: passive.dodge,
    keen: passive.survey,
    scout: passive.scout > 0,
    damage,
    range,
    stall,
    primed,
    surge,
    surgeTime,
    hasten,
    scorch,
    scorchTime,
    regen,
    shieldPace,
    sling,
    slingTime,
    debris,
    abilities,
    types,
    leagues,
  };
}
