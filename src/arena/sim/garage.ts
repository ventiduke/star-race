// The shop and the money: the decisions between races.
//
// What the shop sells is a copy of a part. **One copy is a mod**: the first of
// anything goes straight onto the ship, into the first free slot, and races.
// **A star takes three spares**: a copy of a mod the racer already has waits
// on the bench, a place each, doing nothing, and the third folds all three
// into the mod, wherever it is. So the bench is where an upgrade is held
// while it is collected, and how long it is says how many can be held at once.
//
// The numbers are small on purpose. A copy costs two, three or four; a reroll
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
import { effectOf, statsOf, type Owned, type ShipStats } from './build';
import { augmentGrant, type Grant } from './grant';
import { traitOf, type HullId } from './hulls';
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
  /** Mods not fitted. They race for nothing, and take a place on the bench each. */
  readonly bench: readonly Owned[];
  /**
   * Spares: copies of mods the racer already has, waiting to be a star, by
   * part id, alike together. Each takes a place on the bench and does nothing
   * until there are `KIT` of it — so there are never that many of one here,
   * and never one of a part that is not in `parts` or `bench`.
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
  /**
   * Credits locked in the vault (a Vault set): not to be spent, paid back with
   * more when the stage ends. Absent is none.
   */
  readonly vault?: number;
  /** The momentum, 0 to 1, a Tempo six carries into the next race. Absent is none. */
  readonly momentum?: number;
}

/** The ship this garage adds up to: its parts, and its racer's augments. */
export const garageStats = (garage: Garage): ShipStats => statsOf(garage.parts, garage.augments, garage.bench);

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
 * mods that already have every star: another copy of one could not be bought,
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

/** `hull` is the hull it is built on; left out, it is a bare bench with no hull's rule on it. */
export function newGarage(seed: number, hull?: HullId): Garage {
  return {
    credits: START_CREDITS,
    slots: START_SLOTS,
    parts: [],
    bench: [],
    loose: [],
    shop: rollShop(START_SLOTS, makeRng(seed)),
    rolls: 1,
    augments: hull === undefined ? [] : [traitOf(hull)],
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

/** The mod of this part the racer has, fitted or on the bench. */
export const builtOf = (garage: Garage, id: string): Owned | undefined =>
  [...garage.parts, ...garage.bench].find((part) => part.id === id);

/** How many spares of this part are waiting on the bench: none, up to one short of a star. */
export const waitingOf = (garage: Garage, id: string): number =>
  garage.loose.filter((held) => held === id).length;

/** How many places on the bench are taken: by mods not fitted, and by spares waiting. */
export const benchUsed = (garage: Garage): number => garage.bench.length + garage.loose.length;

/** Whether a mod has every star there is. */
const finishedMod = (owned: Owned | undefined): boolean => owned !== undefined && owned.copies >= COPIES_FOR[2];

/** Whether one more copy of this part would add a star: it is owned, short of three, and this is the last spare. */
export function completes(garage: Garage, id: string): boolean {
  const held = builtOf(garage, id);
  return held !== undefined && !finishedMod(held) && waitingOf(garage, id) + 1 >= KIT;
}

/**
 * Where one copy bought now would end up. Of a part the racer does not have:
 * `ship`, a new mod into a free slot, or `bench`, a new mod with no slot to
 * go to. Of one it has: `wait`, a spare on the bench, or `star`, the spare
 * that adds the star — which needs no place, because it gives places back.
 * Nowhere at all when it would want a place on a full bench, or the mod has
 * every star already.
 */
export function landsOn(garage: Garage, id: string): 'wait' | 'star' | 'ship' | 'bench' | undefined {
  const held = builtOf(garage, id);
  const room = benchUsed(garage) < garage.benchSlots;
  if (held === undefined) return garage.parts.length < garage.slots ? 'ship' : room ? 'bench' : undefined;
  if (finishedMod(held)) return undefined;
  if (completes(garage, id)) return 'star';
  return room ? 'wait' : undefined;
}

/**
 * Why an offer cannot be bought, or undefined if it can. "Bench is full" is
 * "no room": a spare, or a new mod with every slot taken, has nowhere to go.
 * A mod with every star is said first, whatever the money: it is the one
 * refusal that neither saving up nor making room would change.
 */
export function whyNot(garage: Garage, offer: number): string | undefined {
  const id = garage.shop[offer];
  if (id === null || id === undefined) return 'Sold';
  if (finishedMod(builtOf(garage, id))) return 'Already at three stars';
  if (costOf(id) > garage.credits) return 'Not enough credits';
  if (landsOn(garage, id) === undefined) return 'Bench is full';
  return undefined;
}

/** One more spare of a part on the bench, beside any others like it. */
function withLoose(loose: readonly string[], id: string): string[] {
  const last = loose.lastIndexOf(id);
  return last < 0 ? [...loose, id] : [...loose.slice(0, last + 1), id, ...loose.slice(last + 1)];
}

/** The mod a star better: the spares have gone into it, wherever it is. */
const plusStar = (list: readonly Owned[], id: string): Owned[] =>
  list.map((part) => (part.id === id ? { ...part, copies: Math.min(COPIES_FOR[2], part.copies + KIT) } : part));

/**
 * One copy of a part, by the one rule there is — bought or given, it is the
 * same. The first of something is the mod: into the first free slot, or onto
 * the bench when the ship is full. A copy of a mod already had is a spare: it
 * waits on the bench, and the one that makes up `KIT` folds them into a star.
 * Undefined when there is nowhere for it.
 */
function taken(garage: Garage, id: string): Garage | undefined {
  switch (landsOn(garage, id)) {
    case 'ship':
      return { ...garage, parts: [...garage.parts, { id, copies: COPIES_FOR[0] }] };
    case 'bench':
      return { ...garage, bench: [...garage.bench, { id, copies: COPIES_FOR[0] }] };
    case 'wait':
      return { ...garage, loose: withLoose(garage.loose, id) };
    case 'star':
      return {
        ...garage,
        parts: plusStar(garage.parts, id),
        bench: plusStar(garage.bench, id),
        loose: garage.loose.filter((held) => held !== id),
      };
    default:
      return undefined;
  }
}

/**
 * Buy an offer: one copy. Of something new it is the mod, on the ship at once
 * if there is a free slot and on the bench if not. Of something already had
 * it is a spare, which waits — and the third spare is the star, and takes no
 * place to buy.
 */
export function buy(garage: Garage, offer: number): Garage {
  if (whyNot(garage, offer) !== undefined) return garage;
  const id = garage.shop[offer] as string;
  const paid: Garage = {
    ...garage,
    credits: garage.credits - costOf(id),
    shop: garage.shop.map((item, i) => (i === offer ? null : item)),
  };
  return taken(paid, id) ?? garage;
}

/**
 * Be given one copy for nothing — a dash reward — by the same rule as one
 * bought: it fits, or waits as a spare, or adds the star. And what it would
 * have cost, in credits, when there is no room for it or the mod has every
 * star.
 */
export function gain(garage: Garage, id: string): Garage {
  return taken(garage, id) ?? { ...garage, credits: garage.credits + costOf(id) };
}

/**
 * Whether a copy handed over would be kept as a copy: there is somewhere to
 * put it. When not, `gain` pays its price.
 */
export const takesMod = (garage: Garage, id: string): boolean => landsOn(garage, id) !== undefined;

/** What selling a mod gives back: what its copies cost, less a little. */
export const sellValue = (owned: Owned): number =>
  Math.max(0, owned.copies * costOf(owned.id) - SELL_LOSS);

/**
 * What selling this mod puts in the pocket: the mod (`sellValue`), and every
 * spare of it that is waiting, each for what it cost — a spare is a spare of
 * something, and goes when its mod does.
 */
export const sellsFor = (garage: Garage, owned: Owned): number =>
  sellValue(owned) + waitingOf(garage, owned.id) * costOf(owned.id);

/**
 * Sell a spare off the bench, for what it cost. Nothing is lost by having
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

/** A mod gone, and its spares with it, and the money for all of them. */
const sold = (garage: Garage, owned: Owned): Garage => ({
  ...garage,
  credits: garage.credits + sellsFor(garage, owned),
  loose: garage.loose.filter((held) => held !== owned.id),
});

/** Sell a fitted mod, and any spares of it that were waiting. */
export function sell(garage: Garage, slot: number): Garage {
  const owned = garage.parts[slot];
  if (owned === undefined) return garage;
  return { ...sold(garage, owned), parts: garage.parts.filter((_, i) => i !== slot) };
}

/** Sell a mod off the bench, and any spares of it that were waiting. */
export function sellBench(garage: Garage, index: number): Garage {
  const owned = garage.bench[index];
  if (owned === undefined) return garage;
  return { ...sold(garage, owned), bench: garage.bench.filter((_, i) => i !== index) };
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
  [...garage.parts, ...garage.bench].filter(finishedMod).map((owned) => owned.id);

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
  // What it hands over now, by the one rule for handing things over; a slot may be the one a level was waiting to open: see `settled`.
  const holding = { ...garage, augments: [...garage.augments, id] };
  return settled(applyGrant(holding, [...augmentGrant(augmentById(id)), ...supplyGrant(holding, id)]).garage);
}

/**
 * The mod a Supply Line sends a copy of: of the mods held, fitted or on the
 * bench, short of every star, the one with the most spares already waiting —
 * the one nearest its next star — and of those the dearest, then the first.
 * None, when no mod could take a copy.
 */
export function supplyOf(garage: Garage): string | undefined {
  let best: Owned | undefined;
  for (const owned of [...garage.parts, ...garage.bench]) {
    if (finishedMod(owned) || !takesMod(garage, owned.id)) continue;
    if (
      best === undefined ||
      waitingOf(garage, owned.id) > waitingOf(garage, best.id) ||
      (waitingOf(garage, owned.id) === waitingOf(garage, best.id) && costOf(owned.id) > costOf(best.id))
    ) {
      best = owned;
    }
  }
  return best?.id;
}

/**
 * What a Supply Line hands over: a copy of `supplyOf`, if the garage holds one
 * and there is a mod to send. `only` is the augment just taken, when it is
 * being taken: a Supply Line delivers the moment it is taken, and not again
 * because something else was.
 */
export function supplyGrant(garage: Garage, only?: string): Grant {
  const line = (only === undefined ? garage.augments : [only]).map(augmentById).find((augment) => augment.supply === true);
  const mod = line === undefined ? undefined : supplyOf(garage);
  return line === undefined || mod === undefined ? [] : [{ gives: 'mod', from: 'augment', label: line.name, amount: 1, mod }];
}

/**
 * Hand a grant over, line by line in order: the one function everything a
 * racer is given goes through (grant.ts). Points are not the garage's and are
 * handed back to be added to the racer; so are the credits it came to — paid
 * as credits, or a copy of a part with nowhere to go, paid out instead (`gain`).
 */
export function applyGrant(garage: Garage, grant: Grant): { garage: Garage; points: number; earned: number } {
  let now = garage;
  let points = 0;
  let earned = 0;
  for (const line of grant) {
    switch (line.gives) {
      case 'credits':
        now = { ...now, credits: now.credits + line.amount };
        earned += line.amount;
        // The vault's own lines: what goes in is held there, and when it opens it is emptied.
        if (line.from === 'vault') now = { ...now, vault: line.amount < 0 ? (now.vault ?? 0) - line.amount : 0 };
        break;
      case 'points':
        points += line.amount;
        break;
      case 'xp':
        now = gainXp(now, line.amount);
        break;
      case 'mod': {
        if (line.mod === undefined) break;
        const before = now.credits;
        now = gain(now, line.mod);
        earned += now.credits - before;
        break;
      }
      case 'slot':
        now = { ...now, slots: Math.min(MOST_SLOTS, now.slots + line.amount) };
        break;
      case 'rerolls':
        now = { ...now, freeRolls: now.freeRolls + line.amount };
        break;
    }
  }
  return { garage: now, points, earned };
}

/** The interest the bank will pay on what is held right now. `more` raises the cap. */
export const interestOn = (credits: number, more = 0, uncapped = false): number =>
  Math.min(uncapped ? Infinity : INTEREST_MOST + more, Math.floor(Math.max(0, credits) / INTEREST_PER));

/** What a line of a payout is for. `prize` is a solo run's, which pays by place and nothing else. */
export type PayKind = 'race' | 'place' | 'interest' | 'salvage' | 'augment' | 'road' | 'prize' | 'insure' | 'bounty' | 'climb' | 'vault';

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
  /** Into the vault (less than nothing) and out of it when it opens: what the vault did to this race's pay. */
  readonly vault: number;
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
    salvage: of('salvage', 'augment', 'insure', 'bounty', 'climb'),
    road: of('road'),
    vault: of('vault'),
    total: paid.reduce((sum, line) => sum + line.amount, 0),
    lines: paid,
  };
}

/** Nothing paid: a pace ship's, and anybody's who was not there. */
export const NO_PAYOUT: Payout = payoutOf([]);

/**
 * What a championship race was, for what pays by it: wrecks suffered and
 * caused, places made up from the grid, and where the race stands in the
 * season — whether a stage ends with it, and whether a stage end is still to
 * come at all (the vault takes nothing in the final stage).
 */
export interface RaceFacts {
  readonly wrecks: number;
  readonly caused: number;
  readonly gained: number;
  readonly stageEnds: boolean;
  readonly banking: boolean;
  /** What the stage pays every racer on top (`StageDef.purse`): a sprint's. Absent is nothing. */
  readonly purse?: number;
}

/**
 * What a race pays a racer who finished in `place` (from 1) holding this
 * garage. `road` is what it picked up on the way round; `facts`, for a
 * championship race, what pays by what happened in it and the vault.
 */
export function payoutFor(garage: Garage, place: number, road = 0, facts?: RaceFacts): Payout {
  const perks = perksOf(garage.augments);
  const stats = garageStats(garage);
  const lines: PayLine[] = [
    { kind: 'race', label: 'race', amount: BASE_INCOME },
    { kind: 'race', label: 'sprint purse', amount: facts?.purse ?? 0 },
    { kind: 'place', label: 'place', amount: PLACE_INCOME[place - 1] ?? 0 },
    { kind: 'interest', label: 'interest', amount: interestOn(garage.credits, perks.interest, stats.uncapped) },
  ];
  // Each part that pays, and each augment that does, by its own name: a Sponsor is not salvage.
  for (const owned of garage.parts) {
    const gives = effectOf(owned);
    const label = partById(owned.id).name;
    if (gives.salvage !== undefined) lines.push({ kind: 'salvage', label, amount: gives.salvage });
    if (facts === undefined) continue;
    if (gives.insure !== undefined) lines.push({ kind: 'insure', label, amount: gives.insure * facts.wrecks });
    if (gives.bounty !== undefined) lines.push({ kind: 'bounty', label, amount: gives.bounty * facts.caused });
    if (gives.climb !== undefined) lines.push({ kind: 'climb', label, amount: Math.floor(gives.climb * facts.gained + 1e-9) });
  }
  // The vault: some of this race's pay locked away, and all of it back with more when the stage ends.
  if (facts !== undefined) {
    const into = facts.banking ? stats.bank : 0;
    if (into > 0) lines.push({ kind: 'vault', label: 'into the vault', amount: -into });
    const held = (garage.vault ?? 0) + into;
    if (facts.stageEnds && held > 0) lines.push({ kind: 'vault', label: 'the vault opens', amount: Math.floor(held * stats.bankBack) });
  }
  for (const id of garage.augments) {
    const augment = augmentById(id);
    const income = augment.gives?.income;
    if (income !== undefined) lines.push({ kind: 'augment', label: augment.name, amount: income });
  }
  lines.push({ kind: 'road', label: 'off the road', amount: road });
  return payoutOf(lines);
}

/** What the next race pays before anybody has finished it: everything but the prize — and the stage's purse, when it has one. */
export function sureIncome(garage: Garage, purse = 0): number {
  return payoutFor(garage, 99).total + purse;
}

/** Everything the ship is worth if it were all sold: for comparing racers. */
export const worthOf = (garage: Garage): number =>
  garage.credits +
  [...garage.parts, ...garage.bench].reduce((sum, part) => sum + part.copies * costOf(part.id), 0) +
  garage.loose.reduce((sum, id) => sum + costOf(id), 0);
