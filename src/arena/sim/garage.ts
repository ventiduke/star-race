// The shop and the money: the decisions between races.
//
// The numbers are small on purpose. A part costs two, three or five; a reroll
// costs one; a race pays five and a win four more. Small numbers can be held
// in the head, which is the whole point of an economy a player is meant to
// plan with: "two short of the slot" is a thought, "37 short" is a lookup.
//
// Three things pull on every credit, and they are the game between races:
// **spend it now** on a part that makes the next race better, **bank it** for
// the interest, or **buy a slot** so the ship can be bigger later. A racer who
// banks too long is cut before the interest pays.

import { makeRng, type Rng } from '../../sim/rng';
import { augmentById, perksOf } from './augments';
import { starsOf, statsOf, type Owned, type ShipStats } from './build';
import { partById, partsOfTier } from './parts';
import {
  BASE_INCOME,
  COPIES_FOR,
  INTEREST_MOST,
  INTEREST_PER,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  SELL_LOSS,
  SHOP_ODDS,
  SHOP_SIZE,
  SLOT_COST,
  START_CREDITS,
  START_SLOTS,
  TIER_COST,
} from './tuning';

export interface Garage {
  readonly credits: number;
  readonly slots: number;
  readonly parts: readonly Owned[];
  /** What is on offer. A null is an offer already taken. */
  readonly shop: readonly (string | null)[];
  /** How many shops this garage has been dealt: what makes the next one different. */
  readonly rolls: number;
  /** The augments taken so far this season. */
  readonly augments: readonly string[];
  /** Rerolls left in this shop that cost nothing. */
  readonly freeRolls: number;
}

/** The ship this garage adds up to: its parts, and its racer's augments. */
export const garageStats = (garage: Garage): ShipStats => statsOf(garage.parts, garage.augments);

export const costOf = (id: string): number => TIER_COST[partById(id).tier - 1] as number;

/** A fresh window of offers, weighted by how big the ship is. */
export function rollShop(slots: number, rng: Rng): string[] {
  const odds = SHOP_ODDS[Math.max(START_SLOTS, Math.min(MOST_SLOTS, slots))] ?? [1, 0, 0];
  const offers: string[] = [];
  for (let i = 0; i < SHOP_SIZE; i += 1) {
    const draw = rng.unitInterval();
    const tier = draw < odds[0] ? 1 : draw < odds[0] + odds[1] ? 2 : 3;
    const pool = partsOfTier(tier);
    const pick = pool[Math.floor(rng.unitInterval() * pool.length)] ?? pool[0];
    if (pick !== undefined) offers.push(pick.id);
  }
  return offers;
}

export function newGarage(seed: number): Garage {
  return {
    credits: START_CREDITS,
    slots: START_SLOTS,
    parts: [],
    shop: rollShop(START_SLOTS, makeRng(seed)),
    rolls: 1,
    augments: [],
    freeRolls: 0,
  };
}

/** What the next slot costs, or undefined when the ship is as big as it gets. */
export function slotPrice(garage: Garage): number | undefined {
  return garage.slots >= MOST_SLOTS ? undefined : SLOT_COST[garage.slots - START_SLOTS];
}

/** Why an offer cannot be bought, or undefined if it can. */
export function whyNot(garage: Garage, offer: number): string | undefined {
  const id = garage.shop[offer];
  if (id === null || id === undefined) return 'Sold';
  if (costOf(id) > garage.credits) return 'Not enough credits';
  const held = garage.parts.find((part) => part.id === id);
  if (held !== undefined) return held.copies >= COPIES_FOR[2] ? 'Already at three stars' : undefined;
  if (garage.parts.length >= garage.slots) return 'No free slot — sell a part or add a slot';
  return undefined;
}

/** Buy an offer. A copy of a part already aboard goes onto that part. */
export function buy(garage: Garage, offer: number): Garage {
  if (whyNot(garage, offer) !== undefined) return garage;
  const id = garage.shop[offer] as string;
  const held = garage.parts.some((part) => part.id === id);
  return {
    ...garage,
    credits: garage.credits - costOf(id),
    parts: held
      ? garage.parts.map((part) => (part.id === id ? { ...part, copies: part.copies + 1 } : part))
      : [...garage.parts, { id, copies: 1 }],
    shop: garage.shop.map((item, i) => (i === offer ? null : item)),
  };
}

/** What selling a part gives back: what was paid, less a little. */
export const sellValue = (owned: Owned): number =>
  Math.max(0, owned.copies * costOf(owned.id) - SELL_LOSS);

export function sell(garage: Garage, slot: number): Garage {
  const owned = garage.parts[slot];
  if (owned === undefined) return garage;
  return {
    ...garage,
    credits: garage.credits + sellValue(owned),
    parts: garage.parts.filter((_, i) => i !== slot),
  };
}

export function addSlot(garage: Garage): Garage {
  const price = slotPrice(garage);
  if (price === undefined || price > garage.credits) return garage;
  return { ...garage, credits: garage.credits - price, slots: garage.slots + 1 };
}

/** What the next reroll costs: nothing, while there are free ones left. */
export const rerollPrice = (garage: Garage): number => (garage.freeRolls > 0 ? 0 : REROLL_COST);

/**
 * A new window. `seed` is the racer's own, so two racers never share a shop.
 * `fresh` is the shop every racer is dealt after a race: it costs nothing and
 * resets the free rerolls an augment may have given.
 */
export function reroll(garage: Garage, seed: number, fresh = false): Garage {
  const price = fresh ? 0 : rerollPrice(garage);
  if (garage.credits < price) return garage;
  return {
    ...garage,
    credits: garage.credits - price,
    shop: rollShop(garage.slots, makeRng(seed).fork(garage.rolls)),
    rolls: garage.rolls + 1,
    freeRolls: fresh
      ? perksOf(garage.augments).rerolls
      : Math.max(0, garage.freeRolls - (price === 0 ? 1 : 0)),
  };
}

/** Take an augment: it is kept for the season, and anything it hands over is handed over now. */
export function takeAugment(garage: Garage, id: string): Garage {
  if (garage.augments.includes(id)) return garage;
  const augment = augmentById(id);
  return {
    ...garage,
    augments: [...garage.augments, id],
    credits: garage.credits + (augment.credits ?? 0),
    slots: Math.min(MOST_SLOTS, garage.slots + (augment.slot === true ? 1 : 0)),
    freeRolls: garage.freeRolls + (augment.rerolls ?? 0),
  };
}

/** The interest the bank will pay on what is held right now. `more` raises the cap. */
export const interestOn = (credits: number, more = 0): number =>
  Math.min(INTEREST_MOST + more, Math.floor(Math.max(0, credits) / INTEREST_PER));

export interface Payout {
  readonly base: number;
  readonly place: number;
  readonly interest: number;
  /** From parts that pay, and from augments that do. */
  readonly salvage: number;
  readonly total: number;
}

/** What a race pays a racer who finished in `place` (from 1) holding this garage. */
export function payoutFor(garage: Garage, place: number): Payout {
  const perks = perksOf(garage.augments);
  const base = BASE_INCOME;
  const prize = PLACE_INCOME[place - 1] ?? 0;
  const interest = interestOn(garage.credits, perks.interest);
  const salvage = garageStats(garage).salvage + perks.income;
  return { base, place: prize, interest, salvage, total: base + prize + interest + salvage };
}

/** What the next race pays before anybody has finished it: everything but the prize. */
export function sureIncome(garage: Garage): number {
  return payoutFor(garage, 99).total;
}

/** Everything the ship is worth if it were all sold: for comparing racers. */
export const worthOf = (garage: Garage): number =>
  garage.credits + garage.parts.reduce((sum, part) => sum + part.copies * costOf(part.id), 0);

/** Stars across the ship, for a one-number read of how developed a build is. */
export const starTotal = (garage: Garage): number =>
  garage.parts.reduce((sum, part) => sum + starsOf(part.copies), 0);
