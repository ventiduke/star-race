// The catalogue: every part a ship can carry, and what each one is for.
//
// A part does one of three things — moves a stat, fires an ability, or bends a
// rule. It has a type, which is what it does, and a faction, which is who
// built it; the faction is the set (`FACTION_SETS` in tuning.ts). One part of
// each type from each faction, so a set is always a mix of types.
//
// What a part gives is an `Effect` at each star (effect.ts): the same fields a
// set, an augment and a hull give in, so a part can give anything they can.
// Its words are written from those numbers (describe.ts); a part carries none.
//
// The sixth type is navigation. A ship with a navigation part fitted goes the
// way its racer chooses at a fork, and its racer is shown what each road
// would do for it; a ship with none takes whatever road it comes to. And each
// of the four does one more thing, because a slot is a lot to pay for a map.

import type { ByStar, PartEffect } from './effect';

export type PartClass = 'drive' | 'aero' | 'bulwark' | 'arms' | 'tech' | 'nav';
export type Faction = 'helix' | 'forge' | 'aegis' | 'drift';
export type StatKey = 'speed' | 'accel' | 'grip' | 'hull' | 'shield' | 'reactor';
export type AbilityId = 'boost' | 'repair' | 'laser' | 'missile' | 'mine' | 'emp';

export interface Ability {
  readonly id: AbilityId;
  /** Seconds to charge at no Reactor. */
  readonly charge: number;
  /** Damage, healing or seconds of burn, depending on which ability. */
  readonly power: ByStar;
  /** How far it reaches along the road, for the ones that reach. */
  readonly range?: number;
}

export interface PartDef {
  readonly id: string;
  readonly name: string;
  readonly cls: PartClass;
  /** Who built it. One part of each class per faction. */
  readonly faction: Faction;
  readonly tier: 1 | 2 | 3;
  /** What it gives the ship, field by field, at one, two and three stars. */
  readonly gives: PartEffect;
  readonly ability?: Ability;
}

export const CLASSES: readonly PartClass[] = ['drive', 'aero', 'bulwark', 'arms', 'tech', 'nav'];

export const FACTIONS: readonly Faction[] = ['helix', 'forge', 'aegis', 'drift'];

export const FACTION_NAME: Record<Faction, string> = {
  helix: 'Helix',
  forge: 'Forge',
  aegis: 'Aegis',
  drift: 'Drift',
};

/** What each faction's parts do together, in a few words. */
export const FACTION_ROLE: Record<Faction, string> = {
  helix: 'Abilities feed speed',
  forge: 'Hits that slow',
  aegis: 'Shields that pay',
  drift: 'Passing and the tow',
};

export const CLASS_NAME: Record<PartClass, string> = {
  drive: 'Drive',
  aero: 'Aero',
  bulwark: 'Bulwark',
  arms: 'Arms',
  tech: 'Tech',
  nav: 'Nav',
};

/** What each class is for, in a few words: the line under a set chip. */
export const CLASS_ROLE: Record<PartClass, string> = {
  drive: 'Straight-line pace',
  aero: 'Corner pace',
  bulwark: 'Staying in one piece',
  arms: 'Hurting the ship ahead',
  tech: 'Faster abilities, and tricks',
  nav: 'Choosing your road, and one thing more',
};

export const STAT_NAME: Record<StatKey, string> = {
  speed: 'Speed',
  accel: 'Accel',
  grip: 'Grip',
  hull: 'Hull',
  shield: 'Shield',
  reactor: 'Reactor',
};

/** What each stat does, for the tap-to-explain line. */
export const STAT_HELP: Record<StatKey, string> = {
  speed: 'Top speed on the straights.',
  accel: 'How fast it gets back up to speed — out of corners, and after a wreck.',
  grip: 'Speed through corners.',
  hull: 'Damage it takes before it is wrecked. A wreck is seconds lost, then it restarts whole.',
  shield: 'Soaks damage before the hull, and grows back when left alone.',
  reactor: 'How fast abilities charge.',
};

export const PARTS: readonly PartDef[] = [
  // --- Drive ---------------------------------------------------------------
  {
    id: 'ion-thruster',
    name: 'Ion Thruster',
    cls: 'drive',
    faction: 'aegis',
    tier: 1,
    gives: { speed: [15, 28, 50] },
  },
  {
    id: 'torque-coil',
    name: 'Torque Coil',
    cls: 'drive',
    faction: 'drift',
    tier: 1,
    gives: { accel: [15, 28, 50] },
  },
  {
    id: 'afterburner',
    name: 'Afterburner',
    cls: 'drive',
    faction: 'helix',
    tier: 2,
    gives: { speed: [6, 11, 20] },
    ability: { id: 'boost', charge: 8, power: [1.2, 1.8, 2.8] },
  },
  {
    id: 'fusion-drive',
    name: 'Fusion Drive',
    cls: 'drive',
    faction: 'forge',
    tier: 3,
    gives: { speed: [22, 40, 72], accel: [16, 28, 50] },
  },
  // --- Aero ----------------------------------------------------------------
  {
    id: 'winglets',
    name: 'Winglets',
    cls: 'aero',
    faction: 'aegis',
    tier: 1,
    gives: { grip: [13, 24, 45] },
  },
  {
    id: 'air-brake',
    name: 'Air Brake',
    cls: 'aero',
    faction: 'forge',
    tier: 1,
    gives: { grip: [6, 11, 20], brake: [0.45, 0.8, 1.3] },
  },
  {
    id: 'gyro',
    name: 'Gyro',
    cls: 'aero',
    faction: 'helix',
    tier: 2,
    gives: { grip: [6, 12, 24], steady: [0.5, 0.25, 0] },
  },
  {
    id: 'ground-effect',
    name: 'Ground Effect',
    cls: 'aero',
    faction: 'drift',
    tier: 3,
    gives: { grip: [20, 36, 66], speed: [8, 14, 26] },
  },
  // --- Bulwark -------------------------------------------------------------
  {
    id: 'hull-plating',
    name: 'Hull Plating',
    cls: 'bulwark',
    faction: 'drift',
    tier: 1,
    gives: { hull: [55, 100, 180] },
  },
  {
    id: 'shield-cell',
    name: 'Shield Cell',
    cls: 'bulwark',
    faction: 'aegis',
    tier: 1,
    gives: { shield: [40, 72, 130] },
  },
  {
    id: 'repair-drone',
    name: 'Repair Drone',
    cls: 'bulwark',
    faction: 'helix',
    tier: 2,
    gives: { hull: [20, 36, 66] },
    ability: { id: 'repair', charge: 6, power: [28, 50, 90] },
  },
  {
    id: 'reactive-armor',
    name: 'Reactive Armor',
    cls: 'bulwark',
    faction: 'forge',
    tier: 3,
    gives: { hull: [60, 110, 200], reflect: [0.4, 0.6, 0.9] },
  },
  // --- Arms ----------------------------------------------------------------
  {
    id: 'pulse-laser',
    name: 'Pulse Laser',
    cls: 'arms',
    faction: 'helix',
    tier: 1,
    gives: {},
    ability: { id: 'laser', charge: 2.2, power: [14, 25, 44], range: 110 },
  },
  {
    id: 'mine-layer',
    name: 'Mine Layer',
    cls: 'arms',
    faction: 'drift',
    tier: 2,
    gives: {},
    ability: { id: 'mine', charge: 6.5, power: [46, 82, 145] },
  },
  {
    id: 'missile-rack',
    name: 'Missile Rack',
    cls: 'arms',
    faction: 'forge',
    tier: 2,
    gives: {},
    ability: { id: 'missile', charge: 8, power: [56, 100, 175], range: 238 },
  },
  {
    id: 'emp',
    name: 'EMP',
    cls: 'arms',
    faction: 'aegis',
    tier: 3,
    gives: {},
    ability: { id: 'emp', charge: 9, power: [28, 50, 88], range: 100 },
  },
  // --- Tech ----------------------------------------------------------------
  {
    id: 'capacitor',
    name: 'Capacitor',
    cls: 'tech',
    faction: 'helix',
    tier: 1,
    gives: { reactor: [25, 45, 80] },
  },
  {
    id: 'tow-scoop',
    name: 'Tow Scoop',
    cls: 'tech',
    faction: 'drift',
    tier: 2,
    gives: { accel: [8, 14, 26], scoop: [1, 1.6, 2.4] },
  },
  {
    id: 'jammer',
    name: 'Jammer',
    cls: 'tech',
    faction: 'aegis',
    tier: 2,
    gives: { reactor: [12, 22, 40], jam: [0.35, 0.5, 0.7] },
  },
  {
    id: 'salvage-rig',
    name: 'Salvage Rig',
    cls: 'tech',
    faction: 'forge',
    tier: 2,
    gives: { salvage: [1, 2, 3] },
  },
  // --- Nav -----------------------------------------------------------------
  // Every one of these lets its racer choose a road at each fork and measures
  // the roads for them. What differs is the one thing more.
  {
    id: 'debris-scanner',
    name: 'Debris Scanner',
    cls: 'nav',
    faction: 'drift',
    tier: 1,
    gives: { thread: [0.4, 0.6, 0.8] },
  },
  {
    id: 'race-uplink',
    name: 'Race Uplink',
    cls: 'nav',
    faction: 'helix',
    // The dear one: it is the only navigation that knows anything about anybody else.
    tier: 3,
    gives: { reactor: [20, 36, 64], scout: [true, true, true] },
  },
  {
    id: 'evasion-plotter',
    name: 'Evasion Plotter',
    cls: 'nav',
    faction: 'aegis',
    tier: 2,
    gives: { dodge: [0.18, 0.28, 0.42] },
  },
  {
    id: 'prospector',
    name: 'Prospector',
    cls: 'nav',
    faction: 'forge',
    tier: 2,
    gives: { keen: [1.5, 1.75, 2] },
  },
];

const BY_ID = new Map(PARTS.map((part) => [part.id, part]));

export function partById(id: string): PartDef {
  const part = BY_ID.get(id);
  if (part === undefined) throw new Error(`No such part: ${id}`);
  return part;
}

export const partsOfTier = (tier: 1 | 2 | 3): readonly PartDef[] =>
  PARTS.filter((part) => part.tier === tier);
