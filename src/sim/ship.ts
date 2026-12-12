// Components, and what a build adds up to.
//
// The catalogue in design/catalogue/ship-parts.md holds the components as
// arrows — `Thrust↑ Handling↓` — because the numbers are decided at build
// time, which is here. Each entry below cites the row it comes from; the
// values are this file's to choose, the mechanics are not.
//
// A component is stocked only when the race can honour what it does. Since S6
// that is nearly all of them: weapons have ships to reach, and collection has
// an economy to collect into. What is left in `NOT_STOCKED` says what it is
// still waiting for rather than quietly doing nothing.
//
// **Levels must be worth more than copies.** Engines and shields are the only
// two categories whose numbers *add up* — a crew, a navigation system and a
// weapon are each the best one aboard and stacking them does nothing. So those
// two are the only places where "buy another" competes with "buy deeper", and
// until S7 they got it backwards: 106 credits bought a level 3 balanced engine
// for +0.30, or three level 1s for +0.45. Upgrading was a strictly worse deal
// than bolting on another, slots arrived free at a rate of one a race, and so
// the only strategy in the game was to own more parts. Every level below is now
// priced so that a maxed part beats the copies the same credits would buy, in
// one slot instead of three — which is what makes the framework's "one maxed
// part is most of a ship" true rather than aspirational.

import type { AbilityId } from './ability';
import type { ShipStats } from './race';
import {
  AUTOPILOT_BY_NAV,
  BASE_ENDURANCE,
  BASE_NAV,
  BASE_HANDLING,
  BASE_REPAIR,
  BASE_SHIELDS,
  BASE_THRUST,
  BRACE_MOST,
  ABILITY_WORKS,
  STACK_FALLOFF,
  STAT_MAX,
  STAT_MIN,
} from './tuning';

export type Category =
  | 'engine'
  /** Auxiliary thrusters: grip and recovery that do not come from the engine. */
  | 'thrusters'
  | 'shields'
  | 'crew'
  | 'navigation'
  | 'weapons'
  | 'collection'
  /** Modules that change how the ship is run rather than what it is. */
  | 'utility';

export interface Level {
  /** What this level adds to the ship's stats. Anything unset adds nothing. */
  readonly thrust?: number;
  readonly handling?: number;
  readonly shields?: number;
  readonly endurance?: number;
  /** A multiplier on shield regeneration, not an addition. */
  readonly shieldRegen?: number;
  /** How fast this crew patches damage back up mid-race. */
  readonly repair?: number;
  /**
   * How well this crew flies the ship, 0 to 1. The crew is the pilot; the
   * navigation system is what flies it when they are worn out or not there.
   */
  readonly pilot?: number;
  /** The share of gravity taken off the crew, and off whatever the ship feels. */
  readonly dampening?: number;
  /** Steering beyond grip, as a share of full lock. Spent on getting back to the line. */
  readonly recover?: number;
  /** The share of a weapon's shove the thrusters cancel. */
  readonly brace?: number;
  /** The chance a hit that reaches the ship is turned away, onto the nearest rival. */
  readonly deflect?: number;
  /** Thrust the afterburner is worth while it is lit, over and above the stat cap. */
  readonly afterburn?: number;
  /** Navigation: which grades of split this can plan, and whether it can re-plan. */
  readonly nav?: number;
  /** A crew that makes a navigation system better. Worth nothing without one. */
  readonly navBonus?: number;
  /** A share off the price of upgrades, or of buying a slot. */
  readonly upgradeDiscount?: number;
  readonly slotDiscount?: number;
  /** An ability this level grants. Abilities fire themselves; see ability.ts. */
  readonly grants?: AbilityId;
  /** A multiplier on what this ship's weapons carry, and how far they reach. */
  readonly weaponPower?: number;
  /** Keeps the weapon that hits it at full shields, to sell when the race ends. */
  readonly captures?: boolean;
  /** Reads a black hole as a corner rather than a hazard, and takes no damage. */
  readonly readsHoles?: boolean;
  /** Gathers dark matter. At 3 it can cash it in for credits. */
  readonly collects?: number;
  /** Slots it occupies at this level. */
  readonly slots: number;
  /** Credits to reach this level from the one below. */
  readonly cost: number;
  /** One line for the shop. */
  readonly note: string;
}

export interface Component {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  readonly arrows: string;
  readonly levels: readonly [Level, Level, Level];
  /** Anything the catalogue gives this part that the race cannot do yet. */
  readonly waiting?: string;
}

/** A component as owned: which one, and how far it has been upgraded. */
export interface Fitted {
  /**
   * This particular part, as opposed to another of the same kind. Damage
   * follows the uid, so swapping your build at a pit stop does not hand you a
   * repaired ship — what you kept keeps its dents.
   */
  readonly uid: string;
  readonly componentId: string;
  /** 1, 2 or 3. */
  readonly level: number;
}

/**
 * Carry condition across a change of build: a part you kept keeps what it
 * had, a part you just fitted arrives whole.
 */
export function carryCondition(
  before: readonly Fitted[],
  condition: Condition,
  after: readonly Fitted[],
): Condition {
  const held = new Map(before.map((item, i) => [item.uid, condition.parts[i] ?? 1]));
  return { parts: after.map((item) => held.get(item.uid) ?? 1) };
}

export const COMPONENTS: readonly Component[] = [
  {
    id: 'speed-engine',
    name: 'Speed-focused engine',
    category: 'engine',
    arrows: 'Thrust↑ Handling↓',
    levels: [
      {
        thrust: 0.24,
        handling: 0,
        slots: 1,
        cost: 30,
        note: 'Moderate acceleration, and no grip at all beyond the hull\'s own.',
      },
      {
        thrust: 0.5,
        handling: 0.03,
        slots: 1,
        cost: 28,
        note: 'Twice the engine, and next to nothing for the bends.',
      },
      {
        thrust: 0.78,
        handling: 0.06,
        grants: 'boost',
        slots: 1,
        cost: 45,
        note: 'Nearly all the thrust there is — and it boosts down a straight.',
      },
    ],
  },
  {
    id: 'handling-engine',
    name: 'Handling-focused engine',
    category: 'engine',
    arrows: 'Handling↑ Thrust↓',
    levels: [
      {
        thrust: 0.03,
        handling: 0.24,
        slots: 1,
        cost: 30,
        note: 'Moderate handling, low acceleration.',
      },
      {
        thrust: 0.08,
        handling: 0.5,
        slots: 1,
        cost: 28,
        note: 'Twice the grip, and a little acceleration back.',
      },
      {
        thrust: 0.14,
        handling: 0.78,
        grants: 'three-bends',
        slots: 2,
        cost: 45,
        note: 'Nearly all the grip there is. Takes a run of bends perfectly, and a second slot.',
      },
    ],
  },
  {
    id: 'balanced-engine',
    name: 'Balanced engine',
    category: 'engine',
    arrows: 'Thrust↑ Handling↑',
    levels: [
      {
        thrust: 0.15,
        handling: 0.14,
        slots: 1,
        cost: 34,
        note: 'Moderate acceleration and handling.',
      },
      {
        thrust: 0.3,
        handling: 0.28,
        slots: 1,
        cost: 30,
        note: 'Twice as much of both.',
      },
      {
        thrust: 0.46,
        handling: 0.42,
        dampening: 0.2,
        slots: 1,
        cost: 48,
        note: 'More again, with basic inertia dampeners — and it all fits in one slot.',
      },
    ],
  },
  {
    id: 'general-shields',
    name: 'General shields',
    category: 'shields',
    arrows: 'Shields↑',
    levels: [
      {
        shields: 22,
        slots: 1,
        cost: 26,
        note: 'General defence. Soaks the ground off the path.',
      },
      { shields: 48, slots: 1, cost: 26, note: 'Twice the shielding.' },
      { shields: 85, slots: 1, cost: 42, note: 'More than three of the first, in one slot.' },
    ],
  },
  {
    id: 'crew-engineers',
    name: 'Engineers',
    category: 'crew',
    arrows: 'pilot · endurance · Shields and abilities recharge↑',
    levels: [
      {
        endurance: 0.55,
        pilot: 0.6,
        shieldRegen: 1.8,
        repair: 2.2,
        slots: 1,
        cost: 28,
        note: 'Decent pilots of regular endurance; shields recharge faster, and they patch damage well.',
      },
      {
        endurance: 0.7,
        pilot: 0.71,
        shieldRegen: 2.3,
        repair: 2.8,
        slots: 1,
        cost: 24,
        note: 'Steadier, and faster again.',
      },
      {
        endurance: 0.85,
        pilot: 0.82,
        shieldRegen: 3,
        repair: 3.4,
        slots: 1,
        cost: 36,
        note: 'Steadier still.',
      },
    ],
  },
  {
    id: 'crew-androids',
    name: 'Androids',
    category: 'crew',
    arrows: 'pilot↑↑ · endurance↑↑↑ · Nav↑',
    levels: [
      {
        endurance: 0.95,
        pilot: 0.62,
        repair: 1,
        navBonus: 1,
        slots: 1,
        cost: 32,
        note: 'The most precise pilots there are, and very hard to wear out. They read a navigation system a grade deeper. No mechanics, though.',
      },
      {
        endurance: 1.15,
        pilot: 0.74,
        repair: 1.2,
        navBonus: 1,
        slots: 1,
        cost: 26,
        note: 'Stronger again.',
      },
      {
        endurance: 1.4,
        pilot: 0.86,
        repair: 1.4,
        navBonus: 1,
        slots: 1,
        cost: 40,
        note: 'Unbothered.',
      },
    ],
  },
  {
    id: 'crew-scientists',
    name: 'Human scientists',
    category: 'crew',
    arrows: 'pilot↓ · endurance↓ · upgrades cost less',
    levels: [
      {
        endurance: 0.4,
        pilot: 0.48,
        repair: 1.3,
        upgradeDiscount: 0.25,
        slots: 1,
        cost: 24,
        note: 'Poor pilots who tire quickly — fit a navigation system and let it fly. Upgrades cost a quarter less.',
      },
      {
        endurance: 0.5,
        pilot: 0.56,
        repair: 1.5,
        upgradeDiscount: 0.35,
        slots: 1,
        cost: 22,
        note: 'A little hardier, and cheaper still.',
      },
      {
        endurance: 0.6,
        pilot: 0.64,
        repair: 1.7,
        upgradeDiscount: 0.45,
        slots: 1,
        cost: 34,
        note: 'Nearly half off every upgrade.',
      },
    ],
  },
  {
    id: 'crew-nanites',
    name: 'Nanites',
    category: 'crew',
    arrows: 'pilot · endurance↑ · slots cost less',
    levels: [
      {
        endurance: 0.75,
        pilot: 0.56,
        repair: 4,
        slotDiscount: 0.25,
        slots: 1,
        cost: 30,
        note: 'Middling pilots of strong endurance. Slots cost less — and they rebuild damage as you fly.',
      },
      {
        endurance: 0.85,
        pilot: 0.67,
        repair: 5,
        slotDiscount: 0.35,
        slots: 1,
        cost: 26,
        note: 'Hardier, cheaper expansion, faster rebuilding.',
      },
      {
        endurance: 1,
        pilot: 0.78,
        repair: 6.5,
        slotDiscount: 0.5,
        slots: 1,
        cost: 38,
        note: 'Slots at half price, and damage barely sticks.',
      },
    ],
  },

  {
    id: 'nav-system',
    name: 'Navigation system',
    category: 'navigation',
    arrows: 'Nav↑',
    levels: [
      {
        nav: 1,
        slots: 1,
        cost: 26,
        note: 'Reads the dim splits, so you can plan a way through them — and flies the ship, after a fashion, when the crew cannot.',
      },
      {
        nav: 2,
        slots: 1,
        cost: 30,
        note: 'Reads the dark ones too: every split on the track is yours to plan. A steadier autopilot.',
      },
      {
        nav: 3,
        slots: 2,
        cost: 44,
        note: 'Takes a second slot, lets you re-plan the route at a pit stop, and is the best autopilot there is.',
      },
    ],
  },
{
    id: 'dark-matter-engine',
    name: 'Dark matter engine',
    category: 'engine',
    arrows: 'Thrust↑ · reads black holes',
    levels: [
      {
        thrust: 0.22,
        handling: 0.04,
        readsHoles: true,
        slots: 1,
        cost: 36,
        note: 'Reads a black hole as a corner: through one faster, and unharmed.',
      },
      {
        thrust: 0.48,
        handling: 0.08,
        readsHoles: true,
        grants: 'dark-boost',
        slots: 1,
        cost: 30,
        note: 'Twice the engine — and it leaves a small black hole behind its boost.',
      },
      {
        thrust: 0.74,
        handling: 0.12,
        readsHoles: true,
        grants: 'dark-boost',
        slots: 2,
        cost: 46,
        note: 'More again, and takes a second slot.',
      },
    ],
  },
  {
    id: 'collector-shield',
    name: 'Collector shield',
    category: 'shields',
    arrows: 'Shields↑ · collects',
    levels: [
      {
        shields: 18,
        collects: 1,
        slots: 1,
        cost: 28,
        note: 'Lighter than general shields, and gathers dark matter off a black hole.',
      },
      {
        shields: 40,
        collects: 2,
        slots: 1,
        cost: 26,
        note: 'Twice the shielding, and gathers more.',
      },
      {
        shields: 72,
        collects: 3,
        captures: true,
        slots: 1,
        cost: 42,
        note: 'Keeps a weapon that hits it at full shields, and cashes dark matter in.',
      },
    ],
  },
  {
    id: 'missile-rack',
    name: 'Missile rack',
    category: 'weapons',
    arrows: 'reach↑ · Thrust↓',
    levels: [
      {
        thrust: -0.06,
        grants: 'missile',
        slots: 1,
        cost: 30,
        note: 'Fires at the ship ahead when it has the charge, pushing it off its line.',
      },
      {
        thrust: -0.06,
        grants: 'missile',
        slots: 1,
        cost: 26,
        note: 'Reaches further, and shoves harder.',
      },
      {
        thrust: -0.07,
        grants: 'missile',
        slots: 2,
        cost: 42,
        note: 'Further and harder again, and takes a second slot.',
      },
    ],
  },
  {
    id: 'gravity-mine',
    name: 'Gravity mines',
    category: 'weapons',
    arrows: 'leaves something behind',
    levels: [
      {
        thrust: -0.04,
        grants: 'mine',
        slots: 1,
        cost: 26,
        note: 'Drops a mine behind you when somebody is chasing. It drags them wide.',
      },
      { thrust: -0.04, grants: 'mine', slots: 1, cost: 24, note: 'Drags harder.' },
      {
        thrust: -0.05,
        grants: 'mine',
        slots: 1,
        cost: 38,
        note: 'Harder again — enough to cost a ship its split.',
      },
    ],
  },
  {
    id: 'tractor-beam',
    name: 'Tractor beam',
    category: 'weapons',
    arrows: 'holds the ship ahead back',
    levels: [
      {
        thrust: -0.05,
        grants: 'tractor',
        slots: 1,
        cost: 28,
        note: 'Pulls back on the ship ahead. It costs them speed, not their line.',
      },
      { thrust: -0.05, grants: 'tractor', slots: 1, cost: 24, note: 'Pulls harder.' },
      {
        thrust: -0.06,
        grants: 'tractor',
        slots: 2,
        cost: 40,
        note: 'Harder and further, and takes a second slot.',
      },
    ],
  },
  {
    id: 'crew-mercenaries',
    name: 'Mercenaries',
    category: 'crew',
    arrows: 'pilot↑ · endurance · weapons↑',
    levels: [
      {
        endurance: 0.6,
        pilot: 0.64,
        repair: 1.1,
        weaponPower: 1.3,
        slots: 1,
        cost: 30,
        note: 'They fly it hard and well, while they last. Every weapon aboard reaches further and hits harder.',
      },
      {
        endurance: 0.7,
        pilot: 0.75,
        repair: 1.2,
        weaponPower: 1.55,
        slots: 1,
        cost: 26,
        note: 'Better with them again.',
      },
      {
        endurance: 0.8,
        pilot: 0.86,
        repair: 1.3,
        weaponPower: 1.85,
        slots: 1,
        cost: 38,
        note: 'Nobody gets more out of a weapon.',
      },
    ],
  },
  {
    id: 'standard-engine',
    name: 'Standard engine',
    category: 'engine',
    arrows: 'Thrust↑ Handling↑ · cheap',
    levels: [
      {
        thrust: 0.12,
        handling: 0.09,
        slots: 1,
        cost: 18,
        note: 'The plain one. A little of both, for not very much.',
      },
      {
        thrust: 0.24,
        handling: 0.19,
        slots: 1,
        cost: 16,
        note: 'A little more of both.',
      },
      {
        thrust: 0.36,
        handling: 0.3,
        slots: 1,
        cost: 26,
        note: 'As far as a plain engine goes, which is not as far as the others.',
      },
    ],
  },
  {
    id: 'vector-thrusters',
    name: 'Vector thrusters',
    category: 'thrusters',
    arrows: 'Handling↑ · recovers the line',
    levels: [
      {
        handling: 0.06,
        recover: 0.25,
        slots: 1,
        cost: 28,
        note: 'Grip the engine did not have to give, and a quicker way back to the line.',
      },
      {
        handling: 0.12,
        recover: 0.4,
        slots: 1,
        cost: 26,
        note: 'More of both.',
      },
      {
        handling: 0.18,
        recover: 0.55,
        brace: 0.5,
        slots: 1,
        cost: 40,
        note: 'More again — and they brace against a shove, so a weapon moves you half as far.',
      },
    ],
  },
  {
    id: 'inertia-dampeners',
    name: 'Inertia dampeners',
    category: 'utility',
    arrows: 'gravity↓',
    levels: [
      {
        dampening: 0.3,
        slots: 1,
        cost: 24,
        note: 'Takes a third of the gravity off the crew, so they fly the ship for longer.',
      },
      {
        dampening: 0.45,
        slots: 1,
        cost: 22,
        note: 'Nearly half of it.',
      },
      {
        dampening: 0.6,
        slots: 1,
        cost: 34,
        note: 'Most of it. A crew behind these is hard to wear out, and an afterburner cooks far less.',
      },
    ],
  },
  {
    id: 'deflector-shields',
    name: 'Deflector shields',
    category: 'shields',
    arrows: 'Shields↑ · turns a hit onto a rival',
    levels: [
      {
        shields: 14,
        deflect: 0.35,
        slots: 1,
        cost: 30,
        note: 'Thin shielding with a chance to turn a missile or a mine onto the nearest rival, while it is over half up.',
      },
      {
        shields: 30,
        deflect: 0.5,
        slots: 1,
        cost: 26,
        note: 'Thicker, and it turns away one hit in two.',
      },
      {
        shields: 50,
        deflect: 0.65,
        slots: 1,
        cost: 40,
        note: 'Two hits in three go to somebody else.',
      },
    ],
  },
  {
    id: 'afterburner',
    name: 'Afterburner',
    category: 'utility',
    arrows: 'Thrust↑↑ past the cap · cooks the engine · gravity↑',
    levels: [
      {
        afterburn: 0.09,
        slots: 1,
        cost: 30,
        note: 'More speed than the engine has, whenever it is on the power. It cooks the engine and presses the crew while it burns.',
      },
      {
        afterburn: 0.15,
        slots: 1,
        cost: 26,
        note: 'Burns hotter. Bring somebody who can rebuild an engine as it flies.',
      },
      {
        afterburn: 0.22,
        slots: 1,
        cost: 40,
        note: 'Hotter again: faster than any engine alone, for as long as the engine lasts.',
      },
    ],
  },
];

/** The rest of the catalogue, and what each is waiting for. Shown, not sold. */
export const NOT_STOCKED: readonly { name: string; waiting: string }[] = [
  { name: 'Augments', waiting: 'a track that can be built from pieces' },
];

/** How well a navigation system of this reading flies the ship by itself. */
export function autopilotOf(nav: number): number {
  const level = Math.max(0, Math.min(AUTOPILOT_BY_NAV.length - 1, Math.floor(nav)));
  return AUTOPILOT_BY_NAV[level] as number;
}

export function componentById(id: string): Component | undefined {
  return COMPONENTS.find((c) => c.id === id);
}

export function levelOf(fitted: Fitted): Level | undefined {
  return componentById(fitted.componentId)?.levels[fitted.level - 1];
}

/** What it costs to take a fitted component up one level, if it can go up. */
export function upgradeCost(fitted: Fitted): number | undefined {
  const component = componentById(fitted.componentId);
  if (component === undefined || fitted.level >= component.levels.length)
    return undefined;
  return component.levels[fitted.level]?.cost;
}

/** How many slots a fitted component takes at its current level. */
export function slotsOf(fitted: Fitted): number {
  return levelOf(fitted)?.slots ?? 0;
}

/**
 * A build, added up. Components stack: two engines is a build, not a mistake,
 * and an empty ship still flies — slowly.
 */
export function resolveBuild(
  fitted: readonly Fitted[],
  condition: Condition = { parts: [] },
): ShipStats {
  let thrust = BASE_THRUST;
  let handling = BASE_HANDLING;
  let shields = BASE_SHIELDS;
  let endurance = BASE_ENDURANCE;
  let shieldRegen = 1;
  let repair = BASE_REPAIR;
  let nav = BASE_NAV;
  let navBonus = 0;
  let weaponPower = 1;
  let pilot = 0;
  let dampening = 0;
  let recover = 0;
  let brace = 0;
  let deflect = 0;
  let afterburn = 0;
  let captures = false;
  let readsHoles = false;
  let collects = 0;
  /** How many of each component have been counted, for the stacking falloff. */
  const seen = new Map<string, number>();
  fitted.forEach((item, i) => {
    const level = levelOf(item);
    if (level === undefined) return;
    // A damaged component gives less of whatever it gives.
    const worth = condition.parts[i] ?? 1;
    // And each further copy of the same part is worth less than the last, so
    // that bolting on a twelfth engine is not the whole of the game. Only the
    // categories that add up are affected; the rest take the best aboard.
    const copies = seen.get(item.componentId) ?? 0;
    seen.set(item.componentId, copies + 1);
    const stacked = worth * Math.pow(STACK_FALLOFF, copies);
    thrust += (level.thrust ?? 0) * stacked;
    handling += (level.handling ?? 0) * stacked;
    shields += (level.shields ?? 0) * stacked;
    // Crews do not stack: the ship is flown by the best of them, and a hurt
    // crew is worth less than a whole one.
    endurance = Math.max(endurance, (level.endurance ?? 0) * worth);
    shieldRegen = Math.max(shieldRegen, (level.shieldRegen ?? 1) * worth);
    repair = Math.max(repair, (level.repair ?? 0) * worth);
    // Whoever flies best flies. A hurt crew flies worse, as it does everything.
    pilot = Math.max(pilot, (level.pilot ?? 0) * worth);
    // None of these stack either: one set of thrusters, the best dampener
    // aboard, the best deflector, one burner. Each is worth what is left of it.
    dampening = Math.max(dampening, (level.dampening ?? 0) * worth);
    recover = Math.max(recover, (level.recover ?? 0) * worth);
    brace = Math.max(brace, (level.brace ?? 0) * worth);
    afterburn = Math.max(afterburn, (level.afterburn ?? 0) * worth);
    // Navigation is a gate, not a quantity: the best system aboard flies the
    // ship. A broken one reads less far, so damage can cost you a split.
    nav = Math.max(nav, Math.floor((level.nav ?? 0) * worth));
    navBonus = Math.max(navBonus, (level.navBonus ?? 0) * worth);
    // Weapons crews do not stack either: the best of them works every weapon.
    weaponPower = Math.max(weaponPower, (level.weaponPower ?? 1) * worth);
    // What a part *is* rather than what it adds: a broken one stops being it.
    const working = worth >= ABILITY_WORKS;
    captures = captures || (level.captures === true && working);
    readsHoles = readsHoles || (level.readsHoles === true && working);
    collects = Math.max(collects, working ? (level.collects ?? 0) : 0);
    deflect = Math.max(deflect, working ? (level.deflect ?? 0) : 0);
  });
  // A crew that reads navigation well is worth nothing without one to read.
  const reads = nav > 0 ? nav + Math.floor(navBonus) : 0;
  const clamp = (v: number): number => Math.min(STAT_MAX, Math.max(STAT_MIN, v));
  return {
    thrust: clamp(thrust),
    handling: clamp(handling),
    shields: Math.max(0, shields),
    endurance,
    shieldRegen,
    repair,
    nav: reads,
    pilot,
    // The system flies as well as it reads, up to the best there is. With no
    // system this is the hull's own, which is barely a pilot at all.
    autopilot: autopilotOf(reads),
    dampening,
    recover,
    brace: Math.min(BRACE_MOST, brace),
    deflect,
    afterburn,
    weaponPower,
    captures,
    readsHoles,
    collects,
  };
}

/**
 * A bare ship with the two stats named and nothing else fitted — no shields,
 * no crew. Tests use it to talk about a build without shopping.
 */
export function bareShip(thrust: number, handling: number): ShipStats {
  return {
    thrust,
    handling,
    shields: BASE_SHIELDS,
    endurance: BASE_ENDURANCE,
    shieldRegen: 1,
    repair: BASE_REPAIR,
    nav: BASE_NAV,
    pilot: 0,
    autopilot: autopilotOf(BASE_NAV),
    dampening: 0,
    recover: 0,
    brace: 0,
    deflect: 0,
    afterburn: 0,
    weaponPower: 1,
    captures: false,
    readsHoles: false,
    collects: 0,
  };
}

/**
 * How intact each fitted part is. Damage is only ever about what a part is
 * still worth — there is no hull and no frame behind it, because a second
 * pool of integrity was bookkeeping that changed nothing the player could
 * see. Everything is repaired between races.
 */
export interface Condition {
  readonly parts: readonly number[];
}

export function fullCondition(fitted: readonly Fitted[]): Condition {
  return { parts: fitted.map(() => 1) };
}

/** The average of every part, for a readout that has to be one number. */
export function integrity(condition: Condition): number {
  if (condition.parts.length === 0) return 1;
  return condition.parts.reduce((sum, c) => sum + c, 0) / condition.parts.length;
}

/** The best discount fitted, as a share off. Discounts do not stack either. */
export function discount(
  fitted: readonly Fitted[],
  kind: 'upgradeDiscount' | 'slotDiscount',
): number {
  return fitted.reduce((best, item) => Math.max(best, levelOf(item)?.[kind] ?? 0), 0);
}
