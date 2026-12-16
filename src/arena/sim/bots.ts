// The rivals: nine racers who shop by the same rules the player does.
// (Twelve styles: the Vault and Tempo works are there for a seat to be given, and for the pool to come.)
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
  costOf,
  fit,
  landsOn,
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
import { COPIES_FOR, KIT, MOST_SLOTS, REROLL_COST, RIVAL_WEIGHTS, ROUNDS, SET_SIZES, XP_COST } from './tuning';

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
  | 'drift'
  | 'vault'
  | 'tempo';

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

// Every number a rival weighs is `RIVAL_WEIGHTS` in tuning.ts: the leans, the
// rerolls and the greed of each style, and everything `want` and `pickAugment`
// multiply by. What is here is who each one is.
const W = RIVAL_WEIGHTS;

/** Everybody banks a little early: see `RIVAL_WEIGHTS.bank`. */
const early = (round: number): number => (round >= W.bank.from && round < W.bank.until ? W.bank.credits : 0);

const WHO: Record<Style, Pick<StyleDef, 'label' | 'loves' | 'house'>> = {
  racer: { label: 'Flat out' },
  cornerer: { label: 'Late braker' },
  tank: { label: 'Unbreakable' },
  gunner: { label: 'Gunship' },
  engineer: { label: 'Reactor build', loves: ['afterburner', 'repair-drone', 'missile-rack', 'salvage-rig'] },
  allrounder: { label: 'A bit of everything' },
  // The four who build a faction on purpose: what makes them different is whose badge they collect.
  helix: { label: 'Helix works', house: 'helix' },
  forge: { label: 'Forge works', house: 'forge' },
  aegis: { label: 'Aegis works', house: 'aegis' },
  drift: { label: 'Drift works', house: 'drift' },
  vault: { label: 'Vault works', house: 'vault' },
  tempo: { label: 'Tempo works', house: 'tempo' },
};

const WEIGHED: Record<Style, { lean: Record<PartClass, number>; rerolls: number; greed: number }> = W.styles;

export const STYLES: Record<Style, StyleDef> = Object.fromEntries(
  (Object.keys(WHO) as Style[]).map((id) => [id, { ...WHO[id], ...WEIGHED[id], bank: early }]),
) as Record<Style, StyleDef>;

const isNav = (id: string): boolean => partById(id).cls === 'nav';

/** Whatever is built and standing on the bench goes onto the ship while there is a slot for it. */
function fitAll(garage: Garage): Garage {
  let now = garage;
  while (now.bench.length > 0 && now.parts.length < now.slots) now = fit(now, 0);
  return now;
}

/**
 * A rival spends a level where it is short. A slot, while there are slots:
 * a new mod races the moment there is one for it. The bench place when the
 * slots are all had.
 */
function spend(garage: Garage): Garage {
  let now = garage;
  while (now.unlocks > 0) {
    const next = now.slots < MOST_SLOTS ? unlockSlot(now) : unlockBench(now);
    if (next === now) break;
    now = fitAll(next);
  }
  return now;
}

/**
 * How much this racer wants one more copy of this part right now. 0 is not at
 * all. Whether there is room on the bench for it is not asked here.
 */
function want(garage: Garage, style: StyleDef, id: string, round: number): number {
  const part = partById(id);
  let score = style.lean[part.cls] * (W.tierWorth[part.tier - 1] as number);
  if (part.cls === 'nav') {
    const fitted = garage.parts.some((owned) => owned.id !== id && isNav(owned.id));
    const owned = garage.parts.some((held) => held.id === id);
    // One is the map; another is only the one thing more it does.
    if (fitted && !owned) score *= W.nav.spare;
    else if (!fitted && !owned && round >= W.nav.from) score *= W.nav.need;
  }
  if (style.loves?.includes(id) === true) score *= W.lovedPull;
  if (style.house === part.faction) score *= W.housePull;
  // Money that pays later is worth less the less later there is.
  if (id === 'salvage-rig') score *= Math.max(0, (ROUNDS - W.salvage.tail - round) / ROUNDS) * W.salvage.pull;

  const held = builtOf(garage, id);
  // A spare toward a star on a mod it has: the nearer the star, the more the next spare is worth.
  if (held !== undefined) {
    if (held.copies >= COPIES_FOR[2]) return 0;
    return score * W.starPull * (W.kitPull[Math.min(waitingOf(garage, id), W.kitPull.length - 1)] as number);
  }
  // A new mod wants a slot: one that is free, or one that can still be unlocked.
  if (garage.parts.length + garage.bench.length + 1 > garage.slots) {
    if (garage.slots >= MOST_SLOTS) return 0;
    score *= W.benchedPull;
  }
  // One short of a set is worth reaching for.
  const counts = tally(garage.parts, garage.augments, garage.bench);
  if (SET_SIZES.some((size) => counts.factions[part.faction] + 1 === size)) score *= W.setReach;
  return score;
}

/**
 * The spare on the bench a rival would soonest be without: one on its own,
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
 * One visit to the shop, by the weights the rivals shopped by until
 * 2026-12-14, under the rule as it is now: buy the copies it wants — a new
 * mod, or a spare toward a star — make room on the bench for a second spare
 * by letting a lone one go, grow the ship when it is full, reroll — more
 * while there is a pair waiting on a third — and stop when the money it means
 * to keep is all that is left.
 */
export function shopAs(garage: Garage, styleId: Style, round: number, seed: number, rounds = ROUNDS): Garage {
  const style = STYLES[styleId];
  let now = garage;
  let rerolled = 0;
  // The last race is the last chance to spend: nothing is worth keeping.
  const keep = round >= rounds - 1 ? 0 : style.bank(round);

  // A level waiting to be spent is spent before anything is bought.
  now = fitAll(spend(now));

  for (let step = 0; step < 60; step += 1) {
    const left = now.credits - keep;
    const room = benchUsed(now) < now.benchSlots;

    let best = -1;
    let bestScore: number = W.buyBar;
    now.shop.forEach((id, offer) => {
      if (id === null || costOf(id) > left) return;
      const no = whyNot(now, offer);
      // A bench with no room is not the end of it: room can be made for a second spare of something.
      const squeeze = no === 'Bench is full' && waitingOf(now, id) > 0;
      if (no !== undefined && !squeeze) return;
      // The last place on the bench is not for the first spare of a star.
      const last =
        room && benchUsed(now) + 1 >= now.benchSlots && landsOn(now, id) === 'wait' && waitingOf(now, id) === 0;
      const score = (want(now, style, id, round) / Math.sqrt(costOf(id))) * (last && now.loose.length > 0 ? W.lastPlace : 1);
      if (score > bestScore) {
        bestScore = score;
        best = offer;
      }
    });
    if (best >= 0) {
      const id = now.shop[best] as string;
      if (whyNot(now, best) === 'Bench is full') {
        // Make the room: a lone spare sold, or another place if it can be afforded with the copy.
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

    // One spare short of a star is a reason to look again: the last is the one that counts.
    const pairs = now.loose.some((id) => waitingOf(now, id) === KIT - 1);
    if (rerolled < style.rerolls + (pairs ? W.huntRolls : 0) && left >= REROLL_COST + W.rerollFloor) {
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
  rounds = ROUNDS,
): string | undefined {
  const style = STYLES[styleId];
  const counts = tally(garage.parts, garage.augments, garage.bench);
  const left = Math.max(0, rounds - round) / rounds;
  let best: string | undefined;
  let bestScore = -1;
  for (const id of offer) {
    const augment = augmentById(id);
    let score: number = W.augment.plain;
    if (augment.gives !== undefined) {
      const stat = (Object.keys(STAT_CLASS) as StatKey[]).find((key) => augment.gives?.[key] !== undefined);
      score = stat === undefined ? W.augment.rule : style.lean[STAT_CLASS[stat]];
    }
    if (augment.emblem !== undefined) {
      const count = counts.factions[augment.emblem];
      score = SET_SIZES.some((size) => count + 1 === size) ? W.augment.finishes : W.augment.idle;
      if (style.house === augment.emblem) score *= W.housePull;
    }
    if (augment.kind === 'money') score = W.augment.moneyFloor + W.augment.moneySeason * left;
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}
