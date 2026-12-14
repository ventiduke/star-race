// The shop and the money: the decisions between races.
//
// What the shop sells is a component, and a component does nothing: it waits
// on the bench until there are three alike, and then the three are the mod.
// So the bench is where a ship is collected, and how long it is says how many
// things can be collected at once.
//
// The numbers are small on purpose. A component costs one, two or three; a reroll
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
import { partById, partsOfTier, type PartDef } from './parts';
import {
  BASE_INCOME,
  COPIES_FOR,
  INTEREST_MOST,
  INTEREST_PER,
  KIT,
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
  /** Mods built and not fitted. They race for nothing, and take a place on the bench each. */
  readonly bench: readonly Owned[];
  /**
   * Components bought and not yet three alike, by part id, alike together.
   * Each takes a place on the bench, and does nothing at all until it is built.
   */
  readonly loose: readonly string[];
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

/**
 * What may be dealt at a tier: its parts, less the ones in `done`. When that
 * leaves nothing, the nearest tier that has something — the cheaper one first
 * — and when nothing is left anywhere, the tier as it stands: a window is
 * never short.
 */
function dealable(tier: 1 | 2 | 3, done: readonly string[]): readonly PartDef[] {
  if (done.length === 0) return partsOfTier(tier);
  const near: (1 | 2 | 3)[] = tier === 1 ? [1, 2, 3] : tier === 2 ? [2, 1, 3] : [3, 2, 1];
  for (const from of near) {
    const pool = partsOfTier(from).filter((part) => !done.includes(part.id));
    if (pool.length > 0) return pool;
  }
  return partsOfTier(tier);
}

/**
 * A fresh window of offers, weighted by how big the ship is. `done` is the
 * mods that already have every star: a component of one could not be bought,
 * so it is not dealt — the same two throws of the dice an offer, from a pool
 * without it. With nothing in `done` the deal is the deal it always was.
 */
export function rollShop(slots: number, rng: Rng, done: readonly string[] = []): string[] {
  const odds = SHOP_ODDS[Math.max(START_SLOTS, Math.min(MOST_SLOTS, slots))] ?? [1, 0, 0];
  const offers: string[] = [];
  for (let i = 0; i < SHOP_SIZE; i += 1) {
    const draw = rng.unitInterval();
    const tier = draw < odds[0] ? 1 : draw < odds[0] + odds[1] ? 2 : 3;
    const pool = dealable(tier, done);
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
    loose: [],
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

/** Slots and bench places not yet unlocked. */
const locked = (garage: Garage): number => MOST_SLOTS - garage.slots + (BENCH_MOST - garage.benchSlots);

/** How many more things this garage could still unlock: slots and bench places, less what is waiting to be spent. */
const stillLocked = (garage: Garage): number => locked(garage) - garage.unlocks;

/**
 * A level is something to unlock, and experience is the way to a level: when
 * a slot or a place is had some other way — bought, or given — neither may be
 * left with nothing to be spent on. A level that has outlived everything it
 * could open goes, and so does experience toward a level that cannot come.
 * The same garage back when there was nothing to put right.
 */
function settled(garage: Garage): Garage {
  const unlocks = Math.min(garage.unlocks, locked(garage));
  const xp = locked(garage) - unlocks <= 0 ? 0 : garage.xp;
  return unlocks === garage.unlocks && xp === garage.xp ? garage : { ...garage, unlocks, xp };
}

/**
 * Whether a slot given outright would be a slot the ship would not have had
 * anyway: it has one still locked, and not every locked thing is already
 * spoken for by a level waiting to be spent.
 */
export const slotWouldCount = (garage: Garage): boolean => garage.slots < MOST_SLOTS && stillLocked(garage) > 0;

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

/** Whether every level waiting is needed for what is still locked: buying any of it outright would strand one. */
const levelMustPay = (garage: Garage): boolean => garage.unlocks > 0 && stillLocked(garage) <= 0;

/**
 * What another place on the bench costs outright, or undefined when it is as
 * long as it gets. Nothing, when a level is waiting that has nowhere else to
 * go: the level is what pays.
 */
export function benchPrice(garage: Garage): number | undefined {
  if (garage.benchSlots >= BENCH_MOST) return undefined;
  return levelMustPay(garage) ? 0 : BENCH_COST[garage.benchSlots - BENCH_START];
}

/**
 * Buy a place on the bench with credits rather than with a level — unless a
 * level is waiting that could open nothing else afterwards, and then the
 * level is spent on it and the credits are kept.
 */
export function buyBench(garage: Garage): Garage {
  const price = benchPrice(garage);
  if (price === undefined || price > garage.credits) return garage;
  if (levelMustPay(garage)) return unlockBench(garage);
  return settled({ ...garage, credits: garage.credits - price, benchSlots: garage.benchSlots + 1 });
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

/** Where a mod the racer has built is: on the ship, on the bench, or nowhere. */
export function whereIs(garage: Garage, id: string): 'ship' | 'bench' | undefined {
  if (garage.parts.some((part) => part.id === id)) return 'ship';
  if (garage.bench.some((part) => part.id === id)) return 'bench';
  return undefined;
}

/** The mod of this part the racer has built, wherever it is. */
export const builtOf = (garage: Garage, id: string): Owned | undefined =>
  [...garage.parts, ...garage.bench].find((part) => part.id === id);

/** How many components of this part are waiting on the bench: none, one or two. */
export const waitingOf = (garage: Garage, id: string): number =>
  garage.loose.filter((held) => held === id).length;

/** How many places on the bench are taken: by mods not fitted, and by components waiting. */
export const benchUsed = (garage: Garage): number => garage.bench.length + garage.loose.length;

/** Whether one more component of this part would make up the kit. */
export const completes = (garage: Garage, id: string): boolean => waitingOf(garage, id) + 1 >= KIT;

/**
 * Where a component bought now would end up: `wait`, on the bench, until
 * there are three; or, when it is the third — `star`, another star on the mod
 * already built; `ship`, a new mod into a free slot; `bench`, a new mod with
 * no slot to go to. Nowhere at all when it is not the third and the bench is
 * full.
 */
export function landsOn(garage: Garage, id: string): 'wait' | 'star' | 'ship' | 'bench' | undefined {
  if (!completes(garage, id)) return benchUsed(garage) < garage.benchSlots ? 'wait' : undefined;
  if (whereIs(garage, id) !== undefined) return 'star';
  return garage.parts.length < garage.slots ? 'ship' : 'bench';
}

/** Why an offer cannot be bought, or undefined if it can. */
export function whyNot(garage: Garage, offer: number): string | undefined {
  const id = garage.shop[offer];
  if (id === null || id === undefined) return 'Sold';
  if (costOf(id) > garage.credits) return 'Not enough credits';
  if ((builtOf(garage, id)?.copies ?? 0) >= COPIES_FOR[2]) return 'Already at three stars';
  if (landsOn(garage, id) === undefined) return 'Bench is full';
  return undefined;
}

/** A mod the racer already has, a star better: the kit goes onto it wherever it is. */
const plusKit = (list: readonly Owned[], id: string): Owned[] =>
  list.map((part) => (part.id === id ? { ...part, copies: Math.min(COPIES_FOR[2], part.copies + KIT) } : part));

/**
 * A whole kit of one part, built: a star onto the mod if there is one, a new
 * mod into a free slot if there is one, and onto the bench if not. Undefined
 * when there is nowhere for it — the mod has every star, or the ship and the
 * bench are both full.
 */
function built(garage: Garage, id: string): Garage | undefined {
  const held = builtOf(garage, id);
  if (held !== undefined) {
    if (held.copies >= COPIES_FOR[2]) return undefined;
    return { ...garage, parts: plusKit(garage.parts, id), bench: plusKit(garage.bench, id) };
  }
  const mod: Owned = { id, copies: KIT };
  if (garage.parts.length < garage.slots) return { ...garage, parts: [...garage.parts, mod] };
  if (benchUsed(garage) < garage.benchSlots) return { ...garage, bench: [...garage.bench, mod] };
  return undefined;
}

/** One more component of a part on the bench, beside any others like it. */
function withLoose(loose: readonly string[], id: string): string[] {
  const last = loose.lastIndexOf(id);
  return last < 0 ? [...loose, id] : [...loose.slice(0, last + 1), id, ...loose.slice(last + 1)];
}

/**
 * Buy an offer: one component. It goes onto the bench and waits. When it is
 * the third alike, the three leave the bench as one mod — onto the mod
 * already built, for another star; into a free slot; or, with no slot free,
 * back onto the bench as one thing where there were two.
 */
export function buy(garage: Garage, offer: number): Garage {
  if (whyNot(garage, offer) !== undefined) return garage;
  const id = garage.shop[offer] as string;
  const paid: Garage = {
    ...garage,
    credits: garage.credits - costOf(id),
    shop: garage.shop.map((item, i) => (i === offer ? null : item)),
  };
  if (!completes(garage, id)) return { ...paid, loose: withLoose(garage.loose, id) };
  return built({ ...paid, loose: garage.loose.filter((held) => held !== id) }, id) ?? garage;
}

/**
 * Be given a mod, whole and built, for nothing: a star onto it if it is
 * owned, a free slot if there is one, the bench if not — and what it would
 * have cost, in credits, if there is nowhere to put it or it has every star.
 */
export function gain(garage: Garage, id: string): Garage {
  return built(garage, id) ?? { ...garage, credits: garage.credits + KIT * costOf(id) };
}

/**
 * Whether a mod handed over would be kept as a mod: there is a star left to
 * put it on, or somewhere to stand it. When not, `gain` pays its price.
 */
export const takesMod = (garage: Garage, id: string): boolean => built(garage, id) !== undefined;

/** What selling a mod gives back: what its components cost, less a little. */
export const sellValue = (owned: Owned): number =>
  Math.max(0, owned.copies * costOf(owned.id) - SELL_LOSS);

/**
 * Sell a component off the bench, for what it cost. Nothing is lost by having
 * waited for a third that never came but the place it stood in.
 */
export function sellLoose(garage: Garage, index: number): Garage {
  const id = garage.loose[index];
  if (id === undefined) return garage;
  return {
    ...garage,
    credits: garage.credits + costOf(id),
    loose: garage.loose.filter((_, i) => i !== index),
  };
}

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
  if (owned === undefined || benchUsed(garage) >= garage.benchSlots) return garage;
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

/** The mods this garage has taken as far as they go: three stars, on the ship or on the bench. */
const finished = (garage: Garage): string[] =>
  [...garage.parts, ...garage.bench].filter((owned) => owned.copies >= COPIES_FOR[2]).map((owned) => owned.id);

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
    shop: rollShop(garage.slots, makeRng(seed).fork(garage.rolls), finished(garage)),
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
  // A slot handed over may be the one a level was waiting to open: see `settled`.
  return settled({
    ...garage,
    augments: [...garage.augments, id],
    credits: garage.credits + (augment.credits ?? 0),
    slots: Math.min(MOST_SLOTS, garage.slots + (augment.slot === true ? 1 : 0)),
    freeRolls: garage.freeRolls + (augment.rerolls ?? 0),
  });
}

/** The interest the bank will pay on what is held right now. `more` raises the cap. */
export const interestOn = (credits: number, more = 0): number =>
  Math.min(INTEREST_MOST + more, Math.floor(Math.max(0, credits) / INTEREST_PER));

/** What a line of a payout is for. `prize` is a solo run's, which pays by place and nothing else. */
export type PayKind = 'race' | 'place' | 'interest' | 'salvage' | 'augment' | 'road' | 'prize';

/** One thing that paid, and what it paid: a line of the results sheet. */
export interface PayLine {
  readonly kind: PayKind;
  /** What paid it, as it would be said: "race", "interest", or the part or augment by name. */
  readonly label: string;
  readonly amount: number;
}

export interface Payout {
  readonly base: number;
  readonly place: number;
  readonly interest: number;
  /**
   * From parts that pay, and from augments that do, together — as it has
   * always been. It is not all salvage: `lines` tells a Salvage Rig from a
   * Sponsor, and is what to show.
   */
  readonly salvage: number;
  /** Picked up on the road during the race. */
  readonly road: number;
  readonly total: number;
  /**
   * The same money, itemised: one line for each thing that paid, named for
   * what it was, in the order it is said, and nothing that paid nothing. The
   * lines add up to `total`.
   */
  readonly lines: readonly PayLine[];
}

/** A payout from its lines: the old fields are the lines of each kind, added up. */
export function payoutOf(lines: readonly PayLine[]): Payout {
  const paid = lines.filter((line) => line.amount !== 0);
  const of = (...kinds: PayKind[]): number =>
    paid.reduce((sum, line) => sum + (kinds.includes(line.kind) ? line.amount : 0), 0);
  return {
    base: of('race'),
    place: of('place', 'prize'),
    interest: of('interest'),
    salvage: of('salvage', 'augment'),
    road: of('road'),
    total: paid.reduce((sum, line) => sum + line.amount, 0),
    lines: paid,
  };
}

/** Nothing paid: a pace ship's, and anybody's who was not there. */
export const NO_PAYOUT: Payout = payoutOf([]);

/**
 * What a race pays a racer who finished in `place` (from 1) holding this
 * garage. `road` is what it picked up on the way round.
 */
export function payoutFor(garage: Garage, place: number, road = 0): Payout {
  const perks = perksOf(garage.augments);
  const lines: PayLine[] = [
    { kind: 'race', label: 'race', amount: BASE_INCOME },
    { kind: 'place', label: 'place', amount: PLACE_INCOME[place - 1] ?? 0 },
    { kind: 'interest', label: 'interest', amount: interestOn(garage.credits, perks.interest) },
  ];
  // Each part that pays, and each augment that does, by its own name: a Sponsor is not salvage.
  for (const owned of garage.parts) {
    const part = partById(owned.id);
    if (part.passive?.id !== 'salvage') continue;
    lines.push({ kind: 'salvage', label: part.name, amount: part.passive.value[starsOf(owned.copies) - 1] as number });
  }
  for (const id of garage.augments) {
    const augment = augmentById(id);
    if (augment.income !== undefined) lines.push({ kind: 'augment', label: augment.name, amount: augment.income });
  }
  lines.push({ kind: 'road', label: 'off the road', amount: road });
  return payoutOf(lines);
}

/** What the next race pays before anybody has finished it: everything but the prize. */
export function sureIncome(garage: Garage): number {
  return payoutFor(garage, 99).total;
}

/** Everything the ship is worth if it were all sold: for comparing racers. */
export const worthOf = (garage: Garage): number =>
  garage.credits +
  [...garage.parts, ...garage.bench].reduce((sum, part) => sum + part.copies * costOf(part.id), 0) +
  garage.loose.reduce((sum, id) => sum + costOf(id), 0);

/** Stars across the ship, for a one-number read of how developed a build is. */
export const starTotal = (garage: Garage): number =>
  garage.parts.reduce((sum, part) => sum + starsOf(part.copies), 0);
