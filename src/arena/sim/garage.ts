// The shop and the money: the decisions between races.
//
// The numbers are small on purpose. A part costs two, three or five; a reroll
// costs one; a race pays six and a win two more. Small numbers can be held
// in the head, which is the whole point of an economy a player is meant to
// plan with: "two short of the slot" is a thought, "37 short" is a lookup.
//
// Three things pull on every credit, and they are the game between races:
// **spend it now** on a part that makes the next race better, **bank it** for
// the interest, or **buy experience** so the ship is bigger sooner. A racer
// who banks too long is cut before the interest pays.

import { makeRng, type Rng } from '../../sim/rng';
import { augmentById, perksOf } from './augments';
import { starsOf, statsOf, type Owned, type ShipStats } from './build';
import { partById, partsOfTier } from './parts';
import {
  BASE_INCOME,
  COPIES_FOR,
  INTEREST_MOST,
  INTEREST_PER,
  BENCH_COST,
  BENCH_MOST,
  BENCH_START,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  SELL_LOSS,
  SHOP_ODDS,
  SHOP_SIZE,
  SIM_COST,
  START_CREDITS,
  START_SLOTS,
  TIER_COST,
  XP_BUY,
  XP_COST,
  XP_FOR,
} from './tuning';

export interface Garage {
  readonly credits: number;
  readonly slots: number;
  /** What is fitted, slot by slot. This is the ship. */
  readonly parts: readonly Owned[];
  /** What is owned and not fitted. It races for nothing. */
  readonly bench: readonly Owned[];
  /** What is on offer. A null is an offer already taken. */
  readonly shop: readonly (string | null)[];
  /** How many shops this garage has been dealt: what makes the next one different. */
  readonly rolls: number;
  /** The augments taken so far this season. */
  readonly augments: readonly string[];
  /** Rerolls left in this shop that cost nothing. */
  readonly freeRolls: number;
  /** How many parts the bench holds. */
  readonly benchSlots: number;
  /** Experience toward the next level, how many levels have been reached, and how many are not yet spent. */
  readonly xp: number;
  readonly level: number;
  readonly unlocks: number;
  /** Which way it means to go at each fork: a road for every sector, 0 for the ring. */
  readonly plan: readonly number[];
  /** How many simulations it has paid for this season: what makes the next one different dice. */
  readonly sims: number;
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
    bench: [],
    shop: rollShop(START_SLOTS, makeRng(seed)),
    rolls: 1,
    augments: [],
    freeRolls: 0,
    plan: [],
    sims: 0,
    benchSlots: BENCH_START,
    xp: 0,
    level: 0,
    unlocks: 0,
  };
}

// ---------------------------------------------------------------------------
// Experience: what makes the ship, and the bench, bigger
// ---------------------------------------------------------------------------

/** How many more things this garage could still unlock: slots and bench places, less what is waiting to be spent. */
const stillLocked = (garage: Garage): number =>
  MOST_SLOTS - garage.slots + (BENCH_MOST - garage.benchSlots) - garage.unlocks;

/** What the next level takes, or undefined when there is nothing left for a level to unlock. */
export function xpNeeded(garage: Garage): number | undefined {
  if (stillLocked(garage) <= 0) return undefined;
  return XP_FOR[Math.min(garage.level, XP_FOR.length - 1)];
}

/** Add experience. Enough of it is a level, and a level is something to unlock. */
export function gainXp(garage: Garage, amount: number): Garage {
  let now = garage;
  let left = amount;
  for (;;) {
    const need = xpNeeded(now);
    if (need === undefined) return { ...now, xp: 0 };
    if (now.xp + left < need) return { ...now, xp: now.xp + left };
    left -= need - now.xp;
    now = { ...now, xp: 0, level: now.level + 1, unlocks: now.unlocks + 1 };
  }
}

/** Buy experience, if there is anything left for it to unlock. */
export function buyXp(garage: Garage): Garage {
  if (xpNeeded(garage) === undefined || garage.credits < XP_COST) return garage;
  return gainXp({ ...garage, credits: garage.credits - XP_COST }, XP_BUY);
}

/** Spend a level on another slot for the ship. */
export function unlockSlot(garage: Garage): Garage {
  if (garage.unlocks <= 0 || garage.slots >= MOST_SLOTS) return garage;
  return { ...garage, unlocks: garage.unlocks - 1, slots: garage.slots + 1 };
}

/** Spend a level on another place on the bench. */
export function unlockBench(garage: Garage): Garage {
  if (garage.unlocks <= 0 || garage.benchSlots >= BENCH_MOST) return garage;
  return { ...garage, unlocks: garage.unlocks - 1, benchSlots: garage.benchSlots + 1 };
}

/** What another place on the bench costs outright, or undefined when it is as long as it gets. */
export function benchPrice(garage: Garage): number | undefined {
  return garage.benchSlots >= BENCH_MOST ? undefined : BENCH_COST[garage.benchSlots - BENCH_START];
}

/** Buy a place on the bench with credits rather than with a level. */
export function buyBench(garage: Garage): Garage {
  const price = benchPrice(garage);
  if (price === undefined || price > garage.credits) return garage;
  return { ...garage, credits: garage.credits - price, benchSlots: garage.benchSlots + 1 };
}

/** Whether the ship carries a simulator: the Race Uplink, fitted. */
export const canSimulate = (garage: Garage): boolean => garageStats(garage).scout;

/** Pay for a simulation. What it says is the season's to work out: see `rehearse`. */
export function paySim(garage: Garage): Garage {
  if (!canSimulate(garage) || garage.credits < SIM_COST) return garage;
  return { ...garage, credits: garage.credits - SIM_COST, sims: garage.sims + 1 };
}

/** Whether the ship has a navigation part fitted: one on the bench steers nothing. */
export const canNavigate = (garage: Garage): boolean => garageStats(garage).nav > 0;

/** Plan a way through one sector. Whether the ship can keep to it is the race's to say. */
export function planArm(garage: Garage, sector: number, route: number): Garage {
  const plan = Array.from({ length: Math.max(garage.plan.length, sector + 1) }, (_, i) =>
    i === sector ? route : (garage.plan[i] ?? 0),
  );
  return { ...garage, plan };
}

/** Where a part the racer owns is: on the ship, on the bench, or nowhere. */
export function whereIs(garage: Garage, id: string): 'ship' | 'bench' | undefined {
  if (garage.parts.some((part) => part.id === id)) return 'ship';
  if (garage.bench.some((part) => part.id === id)) return 'bench';
  return undefined;
}

/** Where buying an offer would put it: onto a part already owned, a free slot, or the bench. */
export function landsOn(garage: Garage, id: string): 'copy' | 'ship' | 'bench' | undefined {
  if (whereIs(garage, id) !== undefined) return 'copy';
  if (garage.parts.length < garage.slots) return 'ship';
  if (garage.bench.length < garage.benchSlots) return 'bench';
  return undefined;
}

/** Why an offer cannot be bought, or undefined if it can. */
export function whyNot(garage: Garage, offer: number): string | undefined {
  const id = garage.shop[offer];
  if (id === null || id === undefined) return 'Sold';
  if (costOf(id) > garage.credits) return 'Not enough credits';
  const held = [...garage.parts, ...garage.bench].find((part) => part.id === id);
  if (held !== undefined) return held.copies >= COPIES_FOR[2] ? 'Already at three stars' : undefined;
  if (landsOn(garage, id) === undefined) return 'Ship and bench are full';
  return undefined;
}

const plusCopy = (list: readonly Owned[], id: string): Owned[] =>
  list.map((part) => (part.id === id ? { ...part, copies: part.copies + 1 } : part));

/**
 * Buy an offer. A copy of a part already owned goes onto that part, wherever
 * it is. A new part goes into a free slot if there is one, and onto the bench
 * if there is not.
 */
export function buy(garage: Garage, offer: number): Garage {
  if (whyNot(garage, offer) !== undefined) return garage;
  const id = garage.shop[offer] as string;
  const lands = landsOn(garage, id);
  const at = whereIs(garage, id);
  return {
    ...garage,
    credits: garage.credits - costOf(id),
    parts:
      at === 'ship'
        ? plusCopy(garage.parts, id)
        : lands === 'ship'
          ? [...garage.parts, { id, copies: 1 }]
          : garage.parts,
    bench:
      at === 'bench'
        ? plusCopy(garage.bench, id)
        : lands === 'bench'
          ? [...garage.bench, { id, copies: 1 }]
          : garage.bench,
    shop: garage.shop.map((item, i) => (i === offer ? null : item)),
  };
}

/**
 * Be given a part, for nothing: a copy onto it if it is owned, a free slot
 * if there is one, the bench if not — and what it costs, in credits, if
 * there is nowhere to put it or it already has every star.
 */
export function gain(garage: Garage, id: string): Garage {
  const held = [...garage.parts, ...garage.bench].find((part) => part.id === id);
  const full = held !== undefined && held.copies >= COPIES_FOR[2];
  const lands = landsOn(garage, id);
  if (full || lands === undefined) return { ...garage, credits: garage.credits + costOf(id) };
  const at = whereIs(garage, id);
  return {
    ...garage,
    parts: at === 'ship' ? plusCopy(garage.parts, id) : lands === 'ship' ? [...garage.parts, { id, copies: 1 }] : garage.parts,
    bench: at === 'bench' ? plusCopy(garage.bench, id) : lands === 'bench' ? [...garage.bench, { id, copies: 1 }] : garage.bench,
  };
}

/** What selling a part gives back: what was paid, less a little. */
export const sellValue = (owned: Owned): number =>
  Math.max(0, owned.copies * costOf(owned.id) - SELL_LOSS);

/** Sell a fitted part. */
export function sell(garage: Garage, slot: number): Garage {
  const owned = garage.parts[slot];
  if (owned === undefined) return garage;
  return {
    ...garage,
    credits: garage.credits + sellValue(owned),
    parts: garage.parts.filter((_, i) => i !== slot),
  };
}

/** Sell a part off the bench. */
export function sellBench(garage: Garage, index: number): Garage {
  const owned = garage.bench[index];
  if (owned === undefined) return garage;
  return {
    ...garage,
    credits: garage.credits + sellValue(owned),
    bench: garage.bench.filter((_, i) => i !== index),
  };
}

/** Take a fitted part off the ship and put it on the bench, if the bench has room. */
export function stow(garage: Garage, slot: number): Garage {
  const owned = garage.parts[slot];
  if (owned === undefined || garage.bench.length >= garage.benchSlots) return garage;
  return {
    ...garage,
    parts: garage.parts.filter((_, i) => i !== slot),
    bench: [...garage.bench, owned],
  };
}

/**
 * Fit a part from the bench. Named a slot that is taken, the two change
 * places; otherwise it goes into the next free slot, and if there is none it
 * stays where it is.
 */
export function fit(garage: Garage, index: number, slot?: number): Garage {
  const owned = garage.bench[index];
  if (owned === undefined) return garage;
  const there = slot === undefined ? undefined : garage.parts[slot];
  if (there !== undefined) {
    return {
      ...garage,
      parts: garage.parts.map((part, i) => (i === slot ? owned : part)),
      bench: garage.bench.map((part, i) => (i === index ? there : part)),
    };
  }
  if (garage.parts.length >= garage.slots) return garage;
  return {
    ...garage,
    parts: [...garage.parts, owned],
    bench: garage.bench.filter((_, i) => i !== index),
  };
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
  /** Picked up on the road during the race. */
  readonly road: number;
  readonly total: number;
}

/**
 * What a race pays a racer who finished in `place` (from 1) holding this
 * garage. `road` is what it picked up on the way round.
 */
export function payoutFor(garage: Garage, place: number, road = 0): Payout {
  const perks = perksOf(garage.augments);
  const base = BASE_INCOME;
  const prize = PLACE_INCOME[place - 1] ?? 0;
  const interest = interestOn(garage.credits, perks.interest);
  const salvage = garageStats(garage).salvage + perks.income;
  return { base, place: prize, interest, salvage, road, total: base + prize + interest + salvage + road };
}

/** What the next race pays before anybody has finished it: everything but the prize. */
export function sureIncome(garage: Garage): number {
  return payoutFor(garage, 99).total;
}

/** Everything the ship is worth if it were all sold: for comparing racers. */
export const worthOf = (garage: Garage): number =>
  garage.credits +
  [...garage.parts, ...garage.bench].reduce((sum, part) => sum + part.copies * costOf(part.id), 0);

/** Stars across the ship, for a one-number read of how developed a build is. */
export const starTotal = (garage: Garage): number =>
  garage.parts.reduce((sum, part) => sum + starsOf(part.copies), 0);
