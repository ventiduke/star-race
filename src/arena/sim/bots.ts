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

import { classCounts } from './build';
import {
  addSlot,
  buy,
  costOf,
  reroll,
  slotPrice,
  whyNot,
  type Garage,
} from './garage';
import { partById, type PartClass } from './parts';
import { INTEREST_PER, REROLL_COST, ROUNDS, SET_SIZES } from './tuning';

export type Style = 'racer' | 'cornerer' | 'tank' | 'gunner' | 'engineer' | 'allrounder';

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
}

export const STYLES: Record<Style, StyleDef> = {
  racer: {
    label: 'Flat out',
    lean: { drive: 3, aero: 1.3, bulwark: 0.8, arms: 0.5, tech: 1 },
    bank: () => 0,
    rerolls: 1,
  },
  cornerer: {
    label: 'Late braker',
    lean: { drive: 1.3, aero: 3, bulwark: 0.9, arms: 0.5, tech: 1 },
    bank: (round) => (round < 3 ? INTEREST_PER : 0),
    rerolls: 1,
  },
  tank: {
    label: 'Unbreakable',
    // Armour first, but it still has to get round: defence is what it adds to
    // a ship that goes, not what it has instead of one.
    lean: { drive: 1.7, aero: 1.6, bulwark: 2, arms: 0.8, tech: 0.8 },
    bank: () => 0,
    rerolls: 1,
  },
  gunner: {
    label: 'Gunship',
    lean: { drive: 1.5, aero: 1, bulwark: 0.9, arms: 2.8, tech: 1.1 },
    bank: () => 0,
    rerolls: 2,
  },
  engineer: {
    label: 'Reactor build',
    // Abilities, and the reactor to fire them often: whatever charges, it wants.
    lean: { drive: 1.6, aero: 1.4, bulwark: 1, arms: 1.5, tech: 1.7 },
    // And the one who plays for interest: thinner early, richer late, if it survives.
    bank: (round) => (round < 1 ? 0 : round < 4 ? INTEREST_PER : 0),
    rerolls: 1,
    loves: ['afterburner', 'repair-drone', 'missile-rack', 'salvage-rig'],
  },
  allrounder: {
    label: 'A bit of everything',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.1, tech: 1.1 },
    bank: (round) => (round < 3 ? INTEREST_PER : 0),
    rerolls: 1,
  },
};

const TIER_WORTH = [1, 1.45, 2.1] as const;

/** How much this racer wants this offer right now. 0 is not at all. */
function want(garage: Garage, style: StyleDef, id: string, round: number): number {
  const part = partById(id);
  let score = style.lean[part.cls] * (TIER_WORTH[part.tier - 1] as number);
  if (style.loves?.includes(id) === true) score *= 1.8;
  // Money that pays later is worth less the less later there is.
  if (id === 'salvage-rig') score *= Math.max(0, (ROUNDS - 2 - round) / ROUNDS) * 1.6;

  const held = garage.parts.find((owned) => owned.id === id);
  if (held !== undefined) {
    // A copy toward a star is the best thing a credit buys.
    return score * 1.7;
  }
  if (garage.parts.length >= garage.slots) return 0;
  // One short of a set is worth reaching for.
  const count = classCounts(garage.parts)[part.cls];
  if (SET_SIZES.some((size) => count + 1 === size)) score *= 1.35;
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

    const price = slotPrice(now);
    if (now.parts.length >= now.slots && price !== undefined && price <= spare) {
      now = addSlot(now);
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
