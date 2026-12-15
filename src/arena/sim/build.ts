// What a ship adds up to.
//
// A ship is a short list of parts, each owned in some number of copies, and
// whatever augments its racer has taken. This file turns that into the
// numbers the race reads, and into the sets it has completed — which is
// everything the garage needs to show and everything the race needs to know.
//
// Everything aboard gives in one language, `Effect` (effect.ts): a part at its
// stars, each set at its level, every augment, the hull. `statsOf` lists them
// and folds them once, by the one table of how each field combines.

import { augmentById } from './augments';
import { effectAt, foldEffects, type Effect } from './effect';
import { FACTIONS, partById, type Ability, type Faction, type PartClass, type PartDef } from './parts';
import { COPIES_FOR, FACTION_SETS, SET_ADDS, SET_SIZES } from './tuning';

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

/** What a part gives at the stars this mod stands at. */
export const effectOf = (owned: Owned): Effect => effectAt(partById(owned.id).gives, starsOf(owned.copies));

export interface FittedAbility {
  /** Which slot it came from, so a readout can point at the part. */
  readonly slot: number;
  readonly part: PartDef;
  readonly ability: Ability;
  readonly stars: 1 | 2 | 3;
  readonly power: number;
}

/** A set — a faction — and how far along it is. Its words are `setText` (describe.ts), from its numbers. */
export interface SetState<K extends string = string> {
  readonly key: K;
  /** Parts aboard, plus any emblem. */
  readonly count: number;
  /** 0 for none; otherwise how many of `SET_SIZES` it has reached — 1 for the two-piece, 2 for the four, 3 for the six. */
  readonly level: number;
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
  readonly chain: number;
  readonly pierce: boolean;
  readonly ward: boolean;
  readonly slipstream: boolean;
  readonly tempo: number;
  readonly build: number;
  readonly keep: number;
  readonly launch: number;
  readonly brace: number;
  readonly carry: boolean;
  readonly reserve: number;
  readonly hoard: number;
  readonly insure: number;
  readonly bounty: number;
  readonly climb: number;
  readonly study: number;
  readonly bank: number;
  readonly bankBack: number;
  readonly uncapped: boolean;
  /** Whether a wreck restarts at full speed (Hot Restart). */
  readonly relaunch: boolean;
  /** Top speed, as a share, while running in the back half of the field (Underdog). */
  readonly chase: number;
  /** Helix: surges anyway after `SPARK_EVERY` seconds without one. */
  readonly spark: boolean;
  /** Forge: a ship it passes is scorched. */
  readonly ram: boolean;
  readonly abilities: readonly FittedAbility[];
  /** How many parts of each type are aboard. A type is what a part does; it pays nothing by itself. */
  readonly types: Readonly<Record<PartClass, number>>;
  /** The factions, in order: the sets. */
  readonly leagues: readonly SetState<Faction>[];
}

/**
 * How many of each type and faction are aboard. Each part counts once, whatever its stars.
 *
 * Toward a set, besides the parts: an emblem counts as one more of its
 * faction; with Reserves, every mod on the bench counts toward its faction
 * (`bench`; its stats stay on the bench, and so does its type); and with a
 * Keystone, whichever set the ship then holds most of counts `keystone` more —
 * the first in `FACTIONS` order, if two are level.
 */
export function tally(
  parts: readonly Owned[],
  augments: readonly string[] = [],
  bench: readonly Owned[] = [],
): { types: Record<PartClass, number>; factions: Record<Faction, number> } {
  const types: Record<PartClass, number> = { drive: 0, aero: 0, bulwark: 0, arms: 0, tech: 0, nav: 0 };
  const factions = Object.fromEntries(FACTIONS.map((faction) => [faction, 0])) as Record<Faction, number>;
  for (const owned of parts) {
    const part = partById(owned.id);
    types[part.cls] += 1;
    factions[part.faction] += 1;
  }
  const held = augments.map(augmentById);
  for (const augment of held) {
    if (augment.emblem !== undefined) factions[augment.emblem] += 1;
  }
  if (held.some((augment) => augment.reserves === true)) {
    for (const owned of bench) factions[partById(owned.id).faction] += 1;
  }
  const keystone = held.reduce((sum, augment) => sum + (augment.keystone ?? 0), 0);
  if (keystone > 0) {
    const most = FACTIONS.reduce((best, faction) => (factions[faction] > factions[best] ? faction : best), FACTIONS[0] as Faction);
    if (factions[most] > 0) factions[most] += keystone;
  }
  return { types, factions };
}

/** How far a set of `count` parts stands: as many levels as `SET_SIZES` has, and what the next one wants. */
export function setLevel(count: number): { level: number; toNext: number } {
  let level = 0;
  while (level < SET_SIZES.length && count >= (SET_SIZES[level] as number)) level += 1;
  return { level, toNext: level >= SET_SIZES.length ? 0 : (SET_SIZES[level] as number) - count };
}

function stateOf<K extends string>(key: K, count: number): SetState<K> {
  const { level, toNext } = setLevel(count);
  return { key, count, level, toNext };
}

export function setsOf(
  parts: readonly Owned[],
  augments: readonly string[] = [],
  bench: readonly Owned[] = [],
): { leagues: SetState<Faction>[] } {
  const { factions } = tally(parts, augments, bench);
  return { leagues: FACTIONS.map((faction) => stateOf(faction, factions[faction])) };
}

/**
 * What a set gives at a level, from 1; nothing at 0. A level replaces the one
 * below it — except one that `SET_ADDS` says comes on top of it, the six,
 * which is given with the level below it, that first.
 */
export function setEffects(faction: Faction, level: number): Effect[] {
  const levels: readonly Effect[] = FACTION_SETS[faction];
  if (level <= 0 || level > levels.length) return [];
  let k = level - 1;
  const effects: Effect[] = [levels[k] as Effect];
  while (k > 0 && SET_ADDS[k] === true) {
    k -= 1;
    effects.unshift(levels[k] as Effect);
  }
  return effects;
}

/**
 * Everything aboard that gives, in the order it is folded: each part at its
 * stars, slot by slot; each set at the level it has reached; each augment,
 * the hull's among them, in the order taken.
 */
export function effectsAboard(parts: readonly Owned[], augments: readonly string[], leagues: readonly SetState<Faction>[]): Effect[] {
  const effects: Effect[] = parts.map(effectOf);
  for (const league of leagues) effects.push(...setEffects(league.key, league.level));
  for (const id of augments) {
    const gives = augmentById(id).gives;
    if (gives !== undefined) effects.push(gives);
  }
  return effects;
}

/** A ship: what its parts, its sets and its augments come to. `bench` counts toward a set only with Reserves (`tally`). */
export function statsOf(parts: readonly Owned[], augments: readonly string[] = [], bench: readonly Owned[] = []): ShipStats {
  const abilities: FittedAbility[] = [];
  parts.forEach((owned, slot) => {
    const part = partById(owned.id);
    if (part.ability === undefined) return;
    const stars = starsOf(owned.copies);
    abilities.push({ slot, part, ability: part.ability, stars, power: part.ability.power[stars - 1] as number });
  });

  const { leagues } = setsOf(parts, augments, bench);
  const { types } = tally(parts);
  const t = foldEffects(effectsAboard(parts, augments, leagues));

  // Spelt out, field by field, so the ship is the same shape whatever gives what.
  return {
    speed: t.speed,
    accel: t.accel,
    grip: t.grip,
    hull: t.hull,
    shield: t.shield,
    reactor: t.reactor,
    brake: t.brake,
    steady: t.steady,
    reflect: t.reflect,
    scoop: t.scoop,
    jam: t.jam,
    salvage: t.salvage,
    nav: types.nav,
    thread: t.thread,
    dodge: t.dodge,
    keen: t.keen,
    scout: t.scout,
    damage: t.damage,
    range: t.range,
    stall: t.stall,
    primed: t.primed,
    surge: t.surge,
    surgeTime: t.surgeTime,
    hasten: t.hasten,
    scorch: t.scorch,
    scorchTime: t.scorchTime,
    regen: t.regen,
    shieldPace: t.shieldPace,
    sling: t.sling,
    slingTime: t.slingTime,
    debris: t.debris,
    chain: t.chain,
    pierce: t.pierce,
    ward: t.ward,
    slipstream: t.slipstream,
    tempo: t.tempo,
    build: t.build,
    keep: t.keep,
    launch: t.launch,
    brace: t.brace,
    carry: t.carry,
    reserve: t.reserve,
    hoard: t.hoard,
    insure: t.insure,
    bounty: t.bounty,
    climb: t.climb,
    study: t.study,
    bank: t.bank,
    bankBack: t.bankBack,
    uncapped: t.uncapped,
    relaunch: t.relaunch,
    chase: t.chase,
    spark: t.spark,
    ram: t.ram,
    abilities,
    types,
    leagues,
  };
}
