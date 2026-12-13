// The catalogue: every part a ship can carry, and what each one is for.
//
// A part does one of three things — moves a stat, fires an ability, or bends a
// rule. It has a type, which is what it does, and a faction, which is who
// built it; the faction is the set (`FACTION_SETS` in tuning.ts). One part of
// each type from each faction, so a set is always a mix of types.
//
// The sixth type is navigation. A ship with a navigation part fitted goes the
// way its racer chooses at a fork, and its racer is shown what each road
// would do for it; a ship with none takes whatever road it comes to. And each
// of the four does one more thing, because a slot is a lot to pay for a map.

export type PartClass = 'drive' | 'aero' | 'bulwark' | 'arms' | 'tech' | 'nav';
export type Faction = 'helix' | 'forge' | 'aegis' | 'drift';
export type StatKey = 'speed' | 'accel' | 'grip' | 'hull' | 'shield' | 'reactor';
export type AbilityId = 'boost' | 'repair' | 'laser' | 'missile' | 'mine' | 'emp';
export type PassiveId =
  | 'brakes'
  | 'steady'
  | 'reflect'
  | 'scoop'
  | 'jam'
  | 'salvage'
  /** Navigation: the chance that it threads a debris field without touching it. */
  | 'scan'
  /** Navigation: the chance that enemy fire of any kind misses it. */
  | 'dodge'
  /** Navigation: what an outing gives it is multiplied by this. */
  | 'survey'
  /** Navigation: its racer is shown where every rival means to go, and may pay to have the race simulated. */
  | 'scout';

/** A value at one, two and three stars. */
export type ByStar = readonly [number, number, number];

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
  readonly stats?: Partial<Record<StatKey, ByStar>>;
  readonly ability?: Ability;
  readonly passive?: { readonly id: PassiveId; readonly value: ByStar };
  /** One line, for the card. What it does, not what it is. */
  readonly blurb: string;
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
    stats: { speed: [15, 28, 50] },
    blurb: 'Top speed.',
  },
  {
    id: 'torque-coil',
    name: 'Torque Coil',
    cls: 'drive',
    faction: 'drift',
    tier: 1,
    stats: { accel: [15, 28, 50] },
    blurb: 'Punch out of every corner.',
  },
  {
    id: 'afterburner',
    name: 'Afterburner',
    cls: 'drive',
    faction: 'helix',
    tier: 2,
    stats: { speed: [6, 11, 20] },
    ability: { id: 'boost', charge: 8, power: [1.2, 1.8, 2.8] },
    blurb: 'Charges, then burns for a burst of speed on a straight.',
  },
  {
    id: 'fusion-drive',
    name: 'Fusion Drive',
    cls: 'drive',
    faction: 'forge',
    tier: 3,
    stats: { speed: [22, 40, 72], accel: [16, 28, 50] },
    blurb: 'A lot of speed and the shove to reach it.',
  },
  // --- Aero ----------------------------------------------------------------
  {
    id: 'winglets',
    name: 'Winglets',
    cls: 'aero',
    faction: 'aegis',
    tier: 1,
    stats: { grip: [13, 24, 45] },
    blurb: 'Corner speed.',
  },
  {
    id: 'air-brake',
    name: 'Air Brake',
    cls: 'aero',
    faction: 'forge',
    tier: 1,
    stats: { grip: [6, 11, 20] },
    passive: { id: 'brakes', value: [0.45, 0.8, 1.3] },
    blurb: 'Brakes later into every corner.',
  },
  {
    id: 'gyro',
    name: 'Gyro',
    cls: 'aero',
    faction: 'helix',
    tier: 2,
    stats: { grip: [6, 12, 24] },
    passive: { id: 'steady', value: [0.5, 0.25, 0] },
    blurb: 'Halves how often it runs wide. Never, at three stars.',
  },
  {
    id: 'ground-effect',
    name: 'Ground Effect',
    cls: 'aero',
    faction: 'drift',
    tier: 3,
    stats: { grip: [20, 36, 66], speed: [8, 14, 26] },
    blurb: 'A lot of grip, and some speed with it.',
  },
  // --- Bulwark -------------------------------------------------------------
  {
    id: 'hull-plating',
    name: 'Hull Plating',
    cls: 'bulwark',
    faction: 'drift',
    tier: 1,
    stats: { hull: [55, 100, 180] },
    blurb: 'More hull to lose before a wreck.',
  },
  {
    id: 'shield-cell',
    name: 'Shield Cell',
    cls: 'bulwark',
    faction: 'aegis',
    tier: 1,
    stats: { shield: [40, 72, 130] },
    blurb: 'A shield that soaks hits and grows back.',
  },
  {
    id: 'repair-drone',
    name: 'Repair Drone',
    cls: 'bulwark',
    faction: 'helix',
    tier: 2,
    stats: { hull: [20, 36, 66] },
    ability: { id: 'repair', charge: 6, power: [28, 50, 90] },
    blurb: 'Charges, then patches the hull mid-race.',
  },
  {
    id: 'reactive-armor',
    name: 'Reactive Armor',
    cls: 'bulwark',
    faction: 'forge',
    tier: 3,
    stats: { hull: [60, 110, 200] },
    passive: { id: 'reflect', value: [0.4, 0.6, 0.9] },
    blurb: 'Heavy hull that throws weapon damage back at whoever fired.',
  },
  // --- Arms ----------------------------------------------------------------
  {
    id: 'pulse-laser',
    name: 'Pulse Laser',
    cls: 'arms',
    faction: 'helix',
    tier: 1,
    ability: { id: 'laser', charge: 2.2, power: [14, 25, 44], range: 110 },
    blurb: 'Quick, light shots at the ship just ahead.',
  },
  {
    id: 'mine-layer',
    name: 'Mine Layer',
    cls: 'arms',
    faction: 'drift',
    tier: 2,
    ability: { id: 'mine', charge: 6.5, power: [46, 82, 145] },
    blurb: 'Drops a mine when somebody is chasing. Good for a leader.',
  },
  {
    id: 'missile-rack',
    name: 'Missile Rack',
    cls: 'arms',
    faction: 'forge',
    tier: 2,
    ability: { id: 'missile', charge: 8, power: [56, 100, 175], range: 238 },
    blurb: 'Slow to charge, long reach, one heavy hit on the ship ahead.',
  },
  {
    id: 'emp',
    name: 'EMP',
    cls: 'arms',
    faction: 'aegis',
    tier: 3,
    ability: { id: 'emp', charge: 9, power: [28, 50, 88], range: 100 },
    blurb: 'Hits everyone nearby, strips their shields and drains their abilities.',
  },
  // --- Tech ----------------------------------------------------------------
  {
    id: 'capacitor',
    name: 'Capacitor',
    cls: 'tech',
    faction: 'helix',
    tier: 1,
    stats: { reactor: [25, 45, 80] },
    blurb: 'Every ability charges faster.',
  },
  {
    id: 'tow-scoop',
    name: 'Tow Scoop',
    cls: 'tech',
    faction: 'drift',
    tier: 2,
    stats: { accel: [8, 14, 26] },
    passive: { id: 'scoop', value: [1, 1.6, 2.4] },
    blurb: 'A stronger tow from further back. Good for a chaser.',
  },
  {
    id: 'jammer',
    name: 'Jammer',
    cls: 'tech',
    faction: 'aegis',
    tier: 2,
    stats: { reactor: [12, 22, 40] },
    passive: { id: 'jam', value: [0.35, 0.5, 0.7] },
    blurb: 'Lasers and missiles aimed at it often miss.',
  },
  {
    id: 'salvage-rig',
    name: 'Salvage Rig',
    cls: 'tech',
    faction: 'forge',
    tier: 2,
    passive: { id: 'salvage', value: [1, 2, 3] },
    blurb: 'Pays credits after every race. Does nothing on the track.',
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
    passive: { id: 'scan', value: [0.4, 0.6, 0.8] },
    blurb: 'Finds a way through debris fields.',
  },
  {
    id: 'race-uplink',
    name: 'Race Uplink',
    cls: 'nav',
    faction: 'helix',
    // The dear one: it is the only navigation that knows anything about anybody else.
    tier: 3,
    stats: { reactor: [20, 36, 64] },
    passive: { id: 'scout', value: [1, 1, 1] },
    blurb: 'Listens in on every rival, and can run the race before it is run.',
  },
  {
    id: 'evasion-plotter',
    name: 'Evasion Plotter',
    cls: 'nav',
    faction: 'aegis',
    tier: 2,
    passive: { id: 'dodge', value: [0.18, 0.28, 0.42] },
    blurb: 'Plots round enemy fire: some of it misses.',
  },
  {
    id: 'prospector',
    name: 'Prospector',
    cls: 'nav',
    faction: 'forge',
    tier: 2,
    passive: { id: 'survey', value: [1.5, 1.75, 2] },
    blurb: 'Gets more out of every outing.',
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
