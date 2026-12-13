// The rivals: five racers who shop by the same rules the player does.
//
// Each has a style — a class it leans toward and a way with money — because a
// field of five identical shoppers is a field with nothing to read. A player
// who sees the gunner two places behind them on the grid should be able to
// guess what is coming, and be right.
//
// A style is weights, not a script. The shop is random, so what a rival ends
// up with is its leaning applied to what it was offered: the gunner usually
// has guns, and sometimes has to make do.

import { augmentById } from './augments';
import { tally } from './build';
import {
  buy,
  buyNav,
  buyXp,
  costOf,
  navPrice,
  reroll,
  unlockBench,
  unlockSlot,
  whyNot,
  xpNeeded,
  type Garage,
} from './garage';
import { partById, type Faction, type PartClass, type StatKey } from './parts';
import { CUT_AFTER, INTEREST_PER, MOST_SLOTS, REROLL_COST, ROUNDS, SET_SIZES, XP_COST } from './tuning';

export type Style =
  | 'racer'
  | 'cornerer'
  | 'tank'
  | 'gunner'
  | 'engineer'
  | 'allrounder'
  | 'helix'
  | 'forge'
  | 'aegis'
  | 'drift';

export interface StyleDef {
  readonly label: string;
  /** How much it wants each class. 1 is indifferent. */
  readonly lean: Record<PartClass, number>;
  /** Credits it tries to keep banked, by round (from 0). */
  readonly bank: (round: number) => number;
  /** Rerolls it will pay for in one visit. */
  readonly rerolls: number;
  /** Parts it wants more than its lean alone says. */
  readonly loves?: readonly string[];
  /** A faction it builds toward on purpose, rather than only finishing by accident. */
  readonly house?: Faction;
  /**
   * The round (from 0) from which it will pay for each of the three steps of
   * navigation. Left out, it buys the first when the circuit first forks and
   * no more.
   */
  readonly nav?: readonly [number, number, number];
  /**
   * How much it will give up on the track for money: 1 is the ordinary amount.
   * It is what sends one rival down the Salvage Lane and another past it.
   */
  readonly greed?: number;
}

/** Everybody banks a little early: a racer who never does is simply poorer by race four. */
// Not before the first race, though: six credits banked is a bare hull on the grid.
const early = (round: number): number => (round > 0 && round < 4 ? INTEREST_PER : 0);

export const STYLES: Record<Style, StyleDef> = {
  racer: {
    label: 'Flat out',
    lean: { drive: 2.5, aero: 1.7, bulwark: 0.9, arms: 0.6, tech: 1 },
    bank: early,
    rerolls: 1,
    // The Sling is a road for an engine, and this is the racer who has one.
    nav: [3, 5, 7],
    greed: 0.5,
  },
  cornerer: {
    label: 'Late braker',
    lean: { drive: 1.7, aero: 2.5, bulwark: 0.9, arms: 0.6, tech: 1 },
    bank: early,
    rerolls: 1,
  },
  tank: {
    label: 'Unbreakable',
    // Armour first, but it still has to get round: defence is what it adds to
    // a ship that goes, not what it has instead of one.
    lean: { drive: 2, aero: 1.8, bulwark: 1.5, arms: 0.8, tech: 0.8 },
    bank: early,
    rerolls: 1,
  },
  gunner: {
    label: 'Gunship',
    lean: { drive: 1.9, aero: 1.7, bulwark: 1, arms: 1.9, tech: 1 },
    bank: early,
    rerolls: 2,
    // Guns that charge in the storm.
    nav: [3, 5, 99],
  },
  engineer: {
    label: 'Reactor build',
    // Abilities, and the reactor to fire them often: whatever charges, it wants.
    lean: { drive: 1.9, aero: 1.7, bulwark: 1, arms: 1.5, tech: 1.25 },
    // And the one who plays for interest: thinner early, richer late, if it survives.
    bank: (round) => (round < 1 ? 0 : round < 4 ? INTEREST_PER : 0),
    rerolls: 1,
    loves: ['afterburner', 'repair-drone', 'missile-rack', 'salvage-rig'],
    nav: [2, 4, 6],
    greed: 1.5,
  },
  allrounder: {
    label: 'A bit of everything',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.1, tech: 1.1 },
    bank: early,
    rerolls: 1,
  },
  // The four who build a faction on purpose. Their lean is the all-rounder's,
  // near enough: what makes them different is whose badge they collect.
  helix: {
    label: 'Helix works',
    lean: { drive: 1.8, aero: 1.7, bulwark: 1.2, arms: 1.4, tech: 1.3 },
    bank: early,
    rerolls: 2,
    house: 'helix',
    nav: [2, 5, 99],
  },
  forge: {
    label: 'Forge works',
    lean: { drive: 1.8, aero: 1.7, bulwark: 1.2, arms: 1.5, tech: 1 },
    bank: early,
    rerolls: 2,
    house: 'forge',
    nav: [3, 6, 99],
  },
  aegis: {
    label: 'Aegis works',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.5, arms: 1, tech: 1.2 },
    bank: early,
    rerolls: 2,
    house: 'aegis',
  },
  drift: {
    label: 'Drift works',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.2, tech: 1.2 },
    bank: early,
    rerolls: 2,
    house: 'drift',
    nav: [4, 6, 99],
  },
};

/**
 * When a rival that says nothing about navigation buys the first step: for
 * the race the circuit first has a fork in it. Without it, it would take
 * whatever road it came to. It never buys more.
 */
const NAV_BY_DEFAULT: readonly number[] = [CUT_AFTER[0], 99, 99];

/** A rival spends a level on a slot while there is one to unlock, and on the bench after that. */
function spend(garage: Garage): Garage {
  let now = garage;
  while (now.unlocks > 0) {
    const next = now.slots < MOST_SLOTS ? unlockSlot(now) : unlockBench(now);
    if (next === now) break;
    now = next;
  }
  return now;
}

/** How much more a racer wants a part of its own faction. */
const HOUSE_PULL = 1.35;

const TIER_WORTH = [1, 1.45, 2.1] as const;

/** How much this racer wants this offer right now. 0 is not at all. */
function want(garage: Garage, style: StyleDef, id: string, round: number): number {
  const part = partById(id);
  let score = style.lean[part.cls] * (TIER_WORTH[part.tier - 1] as number);
  if (style.loves?.includes(id) === true) score *= 1.8;
  if (style.house === part.faction) score *= HOUSE_PULL;
  // Money that pays later is worth less the less later there is.
  if (id === 'salvage-rig') score *= Math.max(0, (ROUNDS - 2 - round) / ROUNDS) * 1.6;

  const held = garage.parts.find((owned) => owned.id === id);
  if (held !== undefined) {
    // A copy toward a star is the best thing a credit buys.
    return score * 1.7;
  }
  if (garage.parts.length >= garage.slots) return 0;
  // One short of a set is worth reaching for.
  const counts = tally(garage.parts, garage.augments);
  if (SET_SIZES.some((size) => counts.factions[part.faction] + 1 === size)) score *= 1.3;
  return score;
}

/**
 * One visit to the shop: buy what it wants, grow the ship when it is full,
 * reroll a little, stop when the money it means to keep is all that is left.
 */
export function shopAs(garage: Garage, styleId: Style, round: number, seed: number): Garage {
  const style = STYLES[styleId];
  let now = garage;
  let rerolled = 0;
  // The last race is the last chance to spend: nothing is worth keeping.
  const keep = round >= ROUNDS - 1 ? 0 : style.bank(round);

  // A level waiting to be spent is spent before anything is bought.
  now = spend(now);

  // Navigation, once it is time: it is bought once and flown every race after.
  // One step a visit, so a rival does not empty itself on it.
  const wanted = (style.nav ?? NAV_BY_DEFAULT)[now.nav];
  const system = navPrice(now);
  if (wanted !== undefined && system !== undefined && round >= wanted && system <= now.credits - keep) {
    now = buyNav(now);
  }

  for (let step = 0; step < 40; step += 1) {
    const spare = now.credits - keep;

    let best = -1;
    let bestScore = 1.2;
    now.shop.forEach((id, offer) => {
      if (id === null || whyNot(now, offer) !== undefined || costOf(id) > spare) return;
      const score = want(now, style, id, round) / Math.sqrt(costOf(id));
      if (score > bestScore) {
        bestScore = score;
        best = offer;
      }
    });
    if (best >= 0) {
      now = buy(now, best);
      continue;
    }

    // A full ship with money left over buys the experience that makes it bigger.
    if (now.parts.length >= now.slots && now.slots < MOST_SLOTS && xpNeeded(now) !== undefined && XP_COST <= spare) {
      now = spend(buyXp(now));
      continue;
    }

    if (rerolled < style.rerolls && spare >= REROLL_COST + 2) {
      now = reroll(now, seed);
      rerolled += 1;
      continue;
    }
    break;
  }
  return now;
}

/** Which class a stat belongs to, for a racer deciding what it wants more of. */
const STAT_CLASS: Record<StatKey, PartClass> = {
  speed: 'drive',
  accel: 'drive',
  grip: 'aero',
  hull: 'bulwark',
  shield: 'bulwark',
  reactor: 'tech',
};

/**
 * Which of an offer a rival takes. The same leaning that picks its parts:
 * more of the stat it builds on, the emblem that finishes a set it is one
 * short of, and money while there is season left to spend it in.
 */
export function pickAugment(
  garage: Garage,
  styleId: Style,
  offer: readonly string[],
  round: number,
): string | undefined {
  const style = STYLES[styleId];
  const counts = tally(garage.parts, garage.augments);
  const left = Math.max(0, ROUNDS - round) / ROUNDS;
  let best: string | undefined;
  let bestScore = -1;
  for (const id of offer) {
    const augment = augmentById(id);
    let score = 1;
    if (augment.bonus !== undefined) {
      const stat = (Object.keys(STAT_CLASS) as StatKey[]).find((key) => augment.bonus?.[key] !== undefined);
      score = stat === undefined ? 1.1 : style.lean[STAT_CLASS[stat]];
    }
    if (augment.emblem !== undefined) {
      const count = counts.factions[augment.emblem];
      score = SET_SIZES.some((size) => count + 1 === size) ? 1.6 : 0.4;
      if (style.house === augment.emblem) score *= HOUSE_PULL;
    }
    if (augment.kind === 'money') score = 0.8 + 1.6 * left;
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}
