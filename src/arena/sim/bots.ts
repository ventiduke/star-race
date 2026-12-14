// The rivals: nine racers who shop by the same rules the player does.
//
// Each has a style — a type it leans toward, or a faction it builds, and a way
// with money — because a field of identical shoppers is a field with nothing
// to read. A player
// who sees the gunner two places behind them on the grid should be able to
// guess what is coming, and be right.
//
// A style is weights, not a script. The shop is random, so what a rival ends
// up with is its leaning applied to what it was offered: the gunner usually
// has guns, and sometimes has to make do.

import { augmentById } from './augments';
import { tally } from './build';
import {
  benchPrice,
  benchUsed,
  builtOf,
  buy,
  buyBench,
  buyXp,
  completes,
  costOf,
  fit,
  reroll,
  sellLoose,
  unlockBench,
  unlockSlot,
  waitingOf,
  whyNot,
  xpNeeded,
  type Garage,
} from './garage';
import { partById, type Faction, type PartClass, type StatKey } from './parts';
import {
  BENCH_MOST,
  COPIES_FOR,
  INTEREST_PER,
  MOST_SLOTS,
  REROLL_COST,
  ROUNDS,
  SET_SIZES,
  STAGE_END,
  XP_COST,
} from './tuning';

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
    lean: { drive: 2.5, aero: 1.7, bulwark: 0.9, arms: 0.6, tech: 1, nav: 0.8 },
    bank: early,
    rerolls: 1,
    greed: 0.5,
  },
  cornerer: {
    label: 'Late braker',
    lean: { drive: 1.7, aero: 2.5, bulwark: 0.9, arms: 0.6, tech: 1, nav: 0.8 },
    bank: early,
    rerolls: 1,
  },
  tank: {
    label: 'Unbreakable',
    // Armour first, but it still has to get round: defence is what it adds to
    // a ship that goes, not what it has instead of one.
    lean: { drive: 2, aero: 1.8, bulwark: 1.5, arms: 0.8, tech: 0.8, nav: 0.8 },
    bank: early,
    rerolls: 1,
  },
  gunner: {
    label: 'Gunship',
    lean: { drive: 1.9, aero: 1.7, bulwark: 1, arms: 1.9, tech: 1, nav: 1 },
    bank: early,
    rerolls: 2,
  },
  engineer: {
    label: 'Reactor build',
    // Abilities, and the reactor to fire them often: whatever charges, it wants.
    lean: { drive: 1.9, aero: 1.7, bulwark: 1, arms: 1.5, tech: 1.25, nav: 1.2 },
    // And the one who plays for interest: thinner early, richer late, if it survives.
    bank: (round) => (round < 1 ? 0 : round < 4 ? INTEREST_PER : 0),
    rerolls: 1,
    loves: ['afterburner', 'repair-drone', 'missile-rack', 'salvage-rig'],
    greed: 1.5,
  },
  allrounder: {
    label: 'A bit of everything',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.1, tech: 1.1, nav: 1 },
    bank: early,
    rerolls: 1,
  },
  // The four who build a faction on purpose. Their lean is the all-rounder's,
  // near enough: what makes them different is whose badge they collect.
  helix: {
    label: 'Helix works',
    lean: { drive: 1.8, aero: 1.7, bulwark: 1.2, arms: 1.4, tech: 1.3, nav: 1 },
    bank: early,
    rerolls: 2,
    house: 'helix',
  },
  forge: {
    label: 'Forge works',
    lean: { drive: 1.8, aero: 1.7, bulwark: 1.2, arms: 1.5, tech: 1, nav: 1 },
    bank: early,
    rerolls: 2,
    house: 'forge',
  },
  aegis: {
    label: 'Aegis works',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.5, arms: 1, tech: 1.2, nav: 1 },
    bank: early,
    rerolls: 2,
    house: 'aegis',
  },
  drift: {
    label: 'Drift works',
    lean: { drive: 1.8, aero: 1.8, bulwark: 1.3, arms: 1.2, tech: 1.2, nav: 1 },
    bank: early,
    rerolls: 2,
    house: 'drift',
  },
};

/**
 * Navigation is a part like any other until the circuit is about to fork.
 * From the visit before the last race of the first stage — race four; the
 * forks come at race five — a rival with none fitted wants its first this
 * much; and a second, when it has one, hardly at all.
 *
 * A navigation part is three components like any other mod, so wanting one
 * from race four is not having one at race five: over 200 seasons 27% of
 * rivals steer at race five, 45% at six, 65% at seven, 75% at eight, and 84%
 * to 99% from then on. `NAV_FROM` was set when a part was bought whole.
 */
const NAV_FROM = STAGE_END[0] - 1;
const NAV_NEED = 2.6;
const NAV_SPARE = 0.5;

const isNav = (id: string): boolean => partById(id).cls === 'nav';

/** Whatever is built and standing on the bench goes onto the ship while there is a slot for it. */
function fitAll(garage: Garage): Garage {
  let now = garage;
  while (now.bench.length > 0 && now.parts.length < now.slots) now = fit(now, 0);
  return now;
}

/**
 * A rival spends a level where it is short. A ship with every slot filled
 * wants a slot; a ship with slots to spare is short of things to put in them,
 * and that is the bench's doing — a longer bench collects two kits at once.
 */
function spend(garage: Garage): Garage {
  let now = garage;
  while (now.unlocks > 0) {
    const slot = now.slots < MOST_SLOTS;
    const bench = now.benchSlots < BENCH_MOST;
    const full = now.parts.length + now.bench.length >= now.slots;
    const next = slot && (full || !bench) ? unlockSlot(now) : unlockBench(now);
    if (next === now) break;
    now = fitAll(next);
  }
  return now;
}

/** What an offer has to be worth to be bought at all. */
const BUY_BAR = 1.2;
/** The last free place on the bench, to the first of something new: mostly it is kept for a second of something. */
const LAST_PLACE = 0.5;
/** Rerolls a rival will pay for on top of its own, while it has a pair waiting on a third. */
const HUNT_ROLLS = 2;

/** How much more a racer wants a part of its own faction. */
const HOUSE_PULL = 1.35;

const TIER_WORTH = [1, 1.45, 2.1] as const;

/** A third component is the one that does something; a second is most of the way to it. */
const KIT_PULL = [1, 1.6, 2.6] as const;
/** A star on a mod already racing, against a mod there is a slot for. */
const STAR_PULL = 0.85;
/** A mod there is no slot for yet, while there are still slots to be had. */
const BENCHED_PULL = 0.45;

/**
 * How much this racer wants one more component of this part right now. 0 is
 * not at all. Whether there is room on the bench for it is not asked here.
 */
function want(garage: Garage, style: StyleDef, id: string, round: number): number {
  const part = partById(id);
  let score = style.lean[part.cls] * (TIER_WORTH[part.tier - 1] as number);
  if (part.cls === 'nav') {
    const fitted = garage.parts.some((owned) => owned.id !== id && isNav(owned.id));
    const owned = garage.parts.some((held) => held.id === id);
    // One is the map; another is only the one thing more it does.
    if (fitted && !owned) score *= NAV_SPARE;
    else if (!fitted && !owned && round >= NAV_FROM) score *= NAV_NEED;
  }
  if (style.loves?.includes(id) === true) score *= 1.8;
  if (style.house === part.faction) score *= HOUSE_PULL;
  // Money that pays later is worth less the less later there is.
  if (id === 'salvage-rig') score *= Math.max(0, (ROUNDS - 2 - round) / ROUNDS) * 1.6;

  // The nearer a kit is to built, the more its next component is worth.
  score *= KIT_PULL[Math.min(waitingOf(garage, id), KIT_PULL.length - 1)] as number;
  const held = builtOf(garage, id);
  if (held !== undefined) return held.copies >= COPIES_FOR[2] ? 0 : score * STAR_PULL;
  // A new mod wants a slot: one that is free, or one that can still be unlocked.
  // Components waiting to be a star on a mod already built want none: only a kit of something new does.
  const kits = new Set(garage.loose.filter((held) => builtOf(garage, held) === undefined)).size;
  const building = kits + garage.parts.length + garage.bench.length;
  const starting = waitingOf(garage, id) === 0;
  if (building + (starting ? 1 : 0) > garage.slots) {
    if (garage.slots >= MOST_SLOTS) return 0;
    score *= BENCHED_PULL;
  }
  // One short of a set is worth reaching for.
  const counts = tally(garage.parts, garage.augments);
  if (SET_SIZES.some((size) => counts.factions[part.faction] + 1 === size)) score *= 1.3;
  return score;
}

/**
 * The component on the bench a rival would soonest be without: one of a kind,
 * and the one it wants least. Not `keep`, which is what it is making room for.
 */
function spare(garage: Garage, style: StyleDef, round: number, keep: string): number {
  let worst = -1;
  let least = Infinity;
  garage.loose.forEach((id, index) => {
    if (id === keep || waitingOf(garage, id) !== 1) return;
    const without = { ...garage, loose: garage.loose.filter((_, i) => i !== index) };
    const score = want(without, style, id, round);
    if (score < least) {
      least = score;
      worst = index;
    }
  });
  return worst;
}

/**
 * Components waiting to be a star on a mod that already has all three: a pair
 * bought before the dash handed the mod its last star, say. Nothing will ever
 * make them anything, and they sell for what they cost.
 */
function sellStranded(garage: Garage): Garage {
  let now = garage;
  for (let index = now.loose.length - 1; index >= 0; index -= 1) {
    const held = builtOf(now, now.loose[index] as string);
    if (held !== undefined && held.copies >= COPIES_FOR[2]) now = sellLoose(now, index);
  }
  return now;
}

/**
 * One visit to the shop: buy the components it wants, make room on the bench
 * for a pair by letting an odd one go, grow the ship when it is full, reroll
 * — more while there is a pair waiting on a third — and stop when the money it
 * means to keep is all that is left.
 */
export function shopAs(garage: Garage, styleId: Style, round: number, seed: number): Garage {
  const style = STYLES[styleId];
  let now = garage;
  let rerolled = 0;
  // The last race is the last chance to spend: nothing is worth keeping.
  const keep = round >= ROUNDS - 1 ? 0 : style.bank(round);

  // A level waiting to be spent is spent before anything is bought.
  now = fitAll(spend(now));
  // Components waiting on a star the mod cannot take are places on the bench for nothing: sold, for what they cost.
  now = sellStranded(now);

  for (let step = 0; step < 60; step += 1) {
    const left = now.credits - keep;
    const room = benchUsed(now) < now.benchSlots;

    let best = -1;
    let bestScore = BUY_BAR;
    now.shop.forEach((id, offer) => {
      if (id === null || costOf(id) > left) return;
      const no = whyNot(now, offer);
      // A bench with no room is not the end of it: room can be made for a second of something.
      const squeeze = no === 'Bench is full' && waitingOf(now, id) > 0;
      if (no !== undefined && !squeeze) return;
      // The last place on the bench is not for the first of something new.
      const last = room && benchUsed(now) + 1 >= now.benchSlots && waitingOf(now, id) === 0 && !completes(now, id);
      const score = (want(now, style, id, round) / Math.sqrt(costOf(id))) * (last && now.loose.length > 0 ? LAST_PLACE : 1);
      if (score > bestScore) {
        bestScore = score;
        best = offer;
      }
    });
    if (best >= 0) {
      const id = now.shop[best] as string;
      if (whyNot(now, best) === 'Bench is full') {
        // Make the room: another place if it can be afforded with the component, or an odd one sold.
        const price = benchPrice(now);
        const odd = spare(now, style, round, id);
        if (odd >= 0) now = sellLoose(now, odd);
        else if (price !== undefined && price + costOf(id) <= left) now = buyBench(now);
        else break;
        continue;
      }
      now = fitAll(buy(now, best));
      continue;
    }

    // A ship with nowhere to put the next mod and money left over buys the experience that makes it bigger.
    const full = now.parts.length + now.bench.length >= now.slots;
    if (full && now.slots < MOST_SLOTS && xpNeeded(now) !== undefined && XP_COST <= left) {
      now = spend(buyXp(now));
      continue;
    }

    // A pair on the bench is a reason to look again: the third is the one that counts.
    const pairs = now.loose.some((id) => waitingOf(now, id) === 2);
    if (rerolled < style.rerolls + (pairs ? HUNT_ROLLS : 0) && left >= REROLL_COST + 1) {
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
