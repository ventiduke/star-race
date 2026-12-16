/**
 * The ladder: scripted players of rising skill in the player's seat, against
 * the nine rivals as they ship. How far each gets is how hard the game is for
 * somebody who plays like that.
 *
 * Each script is a person as far as the season is concerned — it shops through
 * the garage from outside, the season stops when it is cut, and it takes an
 * augment when one is offered — so none of them can do anything a player
 * could not.
 *
 *   novice          buys the leftmost thing it can afford. Never rerolls.
 *                   It reads nothing: the floor.
 *   casual          has understood "a part fits, three spares add a star",
 *                   and **reads the cards**: the spare that adds a star,
 *                   then something new while it has a slot for it, then a
 *                   second spare, then a first while two bench places are
 *                   free — and of two things it would buy as soon, the one
 *                   whose card says Speed, Accel or Grip (`saysPace`) — and
 *                   of two such, the bigger number (`paceSize`) — as of
 *                   the augments it is offered. Never rerolls, never buys
 *                   experience.
 *   casual-rerolls  the same, and rerolls up to six times a visit.
 *   regular         the same again, and has found the other button: with its
 *                   ship full it buys experience before it rerolls. Since
 *                   one copy became a mod, a slot is the best thing a credit
 *                   buys, and this is the step between a player who never
 *                   levels and one who values everything.
 *   stock           the All-rounder's judgement as the rivals had it until
 *                   2026-12-14 (`shopAs`: weights and counts), in the seat.
 *   stock-flatout   Flat out's, of the same vintage.
 *   rival           Flat out's brain as it is today, in the league being
 *                   flown: one of the field, in the seat.
 *   reader          the regular, who also reads the line every weapon card
 *                   now carries — "Hull hit: it −20%, you +30% for 1s" (it read −15% and +20% until 2026-12-16) —
 *                   and the shield and hull chips: a weapon while it has
 *                   none, and one thing that keeps hits off the hull (a
 *                   Shield, Hull, Jam or Dodge chip) while it has none, come
 *                   before a pace part when one is offered at a fair price
 *                   (`answerOf`). Otherwise the regular.
 *   searcher        values every offer by the seconds a lap it buys per
 *                   credit (`estimateLap`), rerolls while it has money, sells
 *                   and swaps. Never buys a weapon: nothing in a lap estimate
 *                   says to.
 *
 * **Why the casual reads the cards.** Until 2026-12-14 it took the leftmost of
 * whatever its rule allowed, and so did the two scripts built on it: a
 * Capacitor for a ship with no ability as soon as an Ion Thruster. Nobody
 * shown five cards does that, and it was most of what the ladder measured:
 * on the same 40 seasons (seeds 1000 on, against the Club rivals of that day)
 * the `regular` went to race eight with as many slots, mods and stars as a
 * rival and a ship 4.0 s slower over the three laps by the sim's own
 * estimate; reading the parts' cards, 1.9 s. It reached race nine 16% of the
 * time reading nothing, 40% reading the parts and 46% reading the augments
 * too (100 seasons each, ±5). What it still does not do is what the searcher
 * does: weigh a price, sell, swap, or look at the circuit.
 */

import { augmentById } from '../../src/arena/sim/augments';
import { pickAugment, shopAs, type Style } from '../../src/arena/sim/bots';
import { brainOf } from '../../src/arena/sim/brain';
import { starsOf, statsOf, type Owned } from '../../src/arena/sim/build';
import { ringPlan, type Layout } from '../../src/arena/sim/circuit';
import {
  benchUsed,
  builtOf,
  buy,
  buyXp,
  costOf,
  fit,
  reroll,
  sellBench,
  sellLoose,
  unlockBench,
  unlockSlot,
  waitingOf,
  whyNot,
  xpNeeded,
  type Garage,
} from '../../src/arena/sim/garage';
import { partById } from '../../src/arena/sim/parts';
import { bestPlan, estimateLap, lapCostOf as lapCost } from '../../src/arena/sim/route';
import {
  atRisk,
  chooseAugment,
  circuitOf,
  newSeason,
  playRound,
  playerOf,
  rivalPlan,
  shapeOf,
  standings,
  withPlayerGarage,
  type Season,
} from '../../src/arena/sim/season';
import { BENCH_MOST, COPIES_FOR, KIT, MOST_SLOTS, REROLL_COST, SEASON_SHAPES, TIER_COST, XP_COST, type SeasonLength } from '../../src/arena/sim/tuning';
import { hullAsked, leagueAsked, lengthAsked } from './census';
import { meanSe, share, type Est } from './stats';

export const LADDER = ['novice', 'casual', 'casual-rerolls', 'regular', 'reader', 'stock', 'stock-flatout', 'rival', 'searcher'] as const;
export type Script = (typeof LADDER)[number];

export const SCRIPT_SAYS: Record<Script, string> = {
  novice: 'Buys the leftmost thing it can afford, never rerolls',
  casual: 'Fits what is new — what says Speed, Accel or Grip first, the bigger number first — collects spares for stars (a third, a second, then a first), never rerolls',
  'casual-rerolls': 'The same, and rerolls up to six times a visit',
  regular: 'The same again, and buys experience whenever its ship is full',
  reader: 'The regular, who reads the hull-hit line: a weapon and a shield or hull part before pace, at a fair price',
  stock: 'The All-rounder as the rivals shopped until 2026-12-14, in the seat',
  'stock-flatout': 'Flat out, of the same vintage',
  rival: "Flat out's brain as it is today, in this league",
  searcher: 'Values every offer by lap seconds per credit',
};

interface Policy {
  shop(season: Season, garage: Garage, round: number, seed: number): Garage;
  augment(season: Season, garage: Garage, offer: readonly string[], round: number): string;
  /** Whose greed its way round is chosen with. */
  readonly planStyle: Style;
}

/** Levels onto the ship while there is ship to add, and whatever is built onto it while there is room. */
function settle(garage: Garage): Garage {
  let g = garage;
  while (g.unlocks > 0) {
    const next = g.slots < MOST_SLOTS ? unlockSlot(g) : unlockBench(g);
    if (next === g) break;
    g = next;
  }
  while (g.bench.length > 0 && g.parts.length < g.slots) g = fit(g, 0);
  return g;
}

const novice: Policy = {
  shop: (_season, garage) => {
    let g = settle(garage);
    for (let guard = 0; guard < 40; guard += 1) {
      const offer = g.shop.findIndex((id, i) => id !== null && whyNot(g, i) === undefined);
      if (offer < 0) break;
      g = settle(buy(g, offer));
    }
    return g;
  },
  augment: (_season, _garage, offer) => offer[0] as string,
  planStyle: 'allrounder',
};

/** What a card says in so many words makes a ship quicker round a lap. */
const PACE_STATS = ['speed', 'accel', 'grip'] as const;

/** Whether a part's card shows Speed, Accel or Grip: all the judgement a casual has. */
export const saysPace = (id: string): boolean => PACE_STATS.some((stat) => partById(id).gives[stat] !== undefined);

/** How much Speed, Accel and Grip a card shows at one star, added up as the numbers read. */
export const paceSize = (id: string): number => PACE_STATS.reduce((sum, stat) => sum + ((partById(id).gives[stat]?.[0] as number | undefined) ?? 0), 0);

/** And an augment's. */
const augmentSaysPace = (id: string): boolean => PACE_STATS.some((stat) => augmentById(id).gives?.[stat] !== undefined);

/**
 * How far that preference goes: it settles between two things the casual would buy as soon — two new
 * parts, two spares of the same standing — and never puts a new part ahead of the spare that adds a
 * star, or a spare ahead of a new part. Less than one step of its ranks, and less again between spares.
 */
const PACE_FIRST = { fresh: 0.5, spare: 0.25 } as const;
/**
 * And between two pace cards, the bigger number: what the chips add up to at one star, read as they
 * are printed. Since 2026-12-15 six parts that are something else first carry a small pace chip as a
 * second job (Mine Layer +8 Speed, Salvage Rig +8 Accel, Debris Scanner +6 Grip…), so 22 of the 36
 * cards say Speed, Accel or Grip; a casual who took the leftmost of them reached race nine in 17% of
 * Club seasons, and one who reads the number 23% (and the regular 40% and 47%; 100 seasons each,
 * seeds 1000 on). A tie-break only: it never lifts a card past the next step of the ranks.
 */
const PACE_SIZE = 0.001;

/**
 * What the reader looks for besides pace, and how many of each it wants on the ship: a weapon (every
 * arms card says a hull hit slows its target and speeds its shooter), and something that keeps hits
 * off the hull — a card with a Shield, Hull, Jam or Dodge chip.
 */
const ANSWERS = { arms: 1, guard: 1 } as const;
const GUARD_STATS = ['shield', 'hull', 'jam', 'dodge'] as const;
export const saysGuard = (id: string): boolean => {
  const part = partById(id);
  return part.cls !== 'arms' && GUARD_STATS.some((stat) => part.gives[stat] !== undefined);
};
/**
 * A fair price, to somebody who reads the price on the card: the cheap two tiers always, and the dear
 * one when it leaves as much again.
 */
const fairPrice = (g: Garage, id: string): boolean => costOf(id) <= (TIER_COST[1] as number) || g.credits >= 2 * costOf(id);
/** Whether a new part is an answer the reader is still short of: ranked above a pace part, below the star. */
export function answerOf(g: Garage, id: string): boolean {
  if (!fairPrice(g, id)) return false;
  const mine = [...g.parts, ...g.bench].map((p) => p.id);
  if (partById(id).cls === 'arms') return mine.filter((held) => partById(held).cls === 'arms').length < ANSWERS.arms;
  if (saysGuard(id)) return mine.filter(saysGuard).length < ANSWERS.guard;
  return false;
}
const ANSWER_FIRST = 0.75;

const casual = (rolls: number, levels = false, answers = false): Policy => ({
  shop: (_season, garage, _round, seed) => {
    let g = settle(garage);
    let rolled = 0;
    for (let guard = 0; guard < 60; guard += 1) {
      let best = -1;
      let rank = 0;
      g.shop.forEach((id, i) => {
        if (id === null || costOf(id) > g.credits) return;
        const no = whyNot(g, i);
        const waiting = waitingOf(g, id);
        const owned = builtOf(g, id) !== undefined;
        if (no !== undefined && !(no === 'Bench is full' && owned && waiting > 0)) return;
        // The spare that adds a star; something new while there is a slot for it; a second spare; and
        // the first spare of a star while there is room on the bench to collect it. Between two of a
        // kind, the one whose card says it makes the ship quicker.
        const pace = saysPace(id);
        const r = (pace ? paceSize(id) * PACE_SIZE : 0) + (!owned
          ? g.parts.length < g.slots ? 3 + (answers && answerOf(g, id) ? ANSWER_FIRST : pace ? PACE_FIRST.fresh : 0) : 0
          : waiting === KIT - 1 ? 4 : waiting > 0 ? 2 + (pace ? PACE_FIRST.spare : 0) : benchUsed(g) + 2 <= g.benchSlots ? 1 + (pace ? PACE_FIRST.spare : 0) : 0);
        if (r > rank && r >= 1) {
          rank = r;
          best = i;
        }
      });
      if (best < 0) {
        // Nothing it wants. A full ship and the price of some experience: that, for one that levels.
        if (levels && g.parts.length >= g.slots && g.slots < MOST_SLOTS && xpNeeded(g) !== undefined && g.credits >= XP_COST) {
          g = settle(buyXp(g));
          continue;
        }
        if (rolled < rolls && g.credits >= 4) {
          g = reroll(g, seed);
          rolled += 1;
          continue;
        }
        break;
      }
      if (whyNot(g, best) === 'Bench is full') {
        const id = g.shop[best] as string;
        const odd = g.loose.findIndex((held) => held !== id && waitingOf(g, held) === 1);
        if (odd < 0) break;
        g = sellLoose(g, odd);
        continue;
      }
      g = settle(buy(g, best));
    }
    return g;
  },
  // The first that says Speed, Accel or Grip; the leftmost, when none does.
  augment: (_season, _garage, offer) => offer.find(augmentSaysPace) ?? (offer[0] as string),
  planStyle: 'allrounder',
});

const stock = (style: Style): Policy => ({
  shop: (season, garage, round, seed) => shopAs(garage, style, round, seed, shapeOf(season).rounds),
  augment: (season, garage, offer, round) => pickAugment(garage, style, offer, round, shapeOf(season).rounds) ?? (offer[0] as string),
  planStyle: style,
});

/** One of today's rivals in the seat: its brain, in the league the season is in. */
const rival = (style: Style): Policy => ({
  shop: (season, garage, round, seed) =>
    brainOf(style, season.league).shop(garage, {
      round,
      seed,
      layout: circuitOf(season),
      risk: atRisk(season, playerOf(season)),
      rounds: shapeOf(season).rounds,
    }),
  augment: (season, garage, offer, round) =>
    brainOf(style, season.league).augment(garage, offer, {
      round,
      seed: seatSeed(season.seed),
      layout: circuitOf(season),
      risk: atRisk(season, playerOf(season)),
      rounds: shapeOf(season).rounds,
    }) ?? (offer[0] as string),
  planStyle: style,
});

// --- The searcher -------------------------------------------------------------

/** What a lap of this circuit costs a ship of these parts, by the sim's own estimate, on its best way round. */
function lapOf(layout: Layout, parts: readonly Owned[], augments: readonly string[]): number {
  const stats = statsOf(parts, augments);
  const plan = stats.nav > 0 ? bestPlan(layout, stats, 0) : ringPlan(layout);
  return lapCost(estimateLap(layout, stats, plan), stats, 0);
}

/** A slot still to come is counted as free, discounted by this. */
const SLOT_TO_COME = 0.7;
/**
 * Seconds a lap per credit an offer must be worth, and what the first spare toward a star is marked down to.
 * The bar was 0.025 when a mod was three components. A star is the dear thing now, and at 0.025 the searcher
 * hardly started one: in Works it took 15% ±3.6 of titles at 0.025 and 21% ±4.1 at 0.017 (100 seasons each,
 * seeds 1000 on). The yardstick is the better of the two — the same bar the rivals were moved to, a lap for a race.
 */
const SEARCH_BAR = 0.017;
const FIRST_SPARE = 0.8;

/** Seconds a lap a mod not on the ship would be worth to it, and the slot it would take if it must take one. */
function fitGain(layout: Layout, g: Garage, mod: Owned): { gain: number; slot: number } {
  const now = lapOf(layout, g.parts, g.augments);
  if (g.parts.length < g.slots) return { gain: now - lapOf(layout, [...g.parts, mod], g.augments), slot: -1 };
  let best = 0;
  let slot = -1;
  g.parts.forEach((_, i) => {
    const gain = now - lapOf(layout, g.parts.map((p, j) => (j === i ? mod : p)), g.augments);
    if (gain > best) {
      best = gain;
      slot = i;
    }
  });
  if (g.slots < MOST_SLOTS) {
    const free = (now - lapOf(layout, [...g.parts, mod], g.augments)) * SLOT_TO_COME;
    if (free > best) return { gain: free, slot: -1 };
  }
  return { gain: best, slot };
}

/** Seconds a lap the next thing this part could be is worth to the ship: the mod, or the next star on it. */
function gainOf(layout: Layout, g: Garage, id: string): number {
  const fitted = g.parts.find((p) => p.id === id);
  if (fitted !== undefined) {
    if (fitted.copies >= COPIES_FOR[2]) return 0;
    const after = g.parts.map((p) => (p.id === id ? { ...p, copies: p.copies + KIT } : p));
    return lapOf(layout, g.parts, g.augments) - lapOf(layout, after, g.augments);
  }
  const benched = builtOf(g, id);
  if (benched === undefined) return fitGain(layout, g, { id, copies: COPIES_FOR[0] }).gain;
  if (benched.copies >= COPIES_FOR[2]) return 0;
  return Math.max(0, fitGain(layout, g, { id, copies: benched.copies + KIT }).gain - fitGain(layout, g, benched).gain);
}

const searcher: Policy = {
  shop: (season, garage, round, seed) => {
    const layout = circuitOf(season);
    let g = garage;
    const keep = round >= shapeOf(season).rounds - 1 ? 0 : round > 0 && round < 4 ? 5 : 0;
    let rerolled = 0;
    const tidy = (): void => {
      // A level: a slot when a mod is waiting for one or the bench is as long as it gets, else the bench.
      while (g.unlocks > 0) {
        const wantSlot = g.slots < MOST_SLOTS && (g.parts.length + g.bench.length >= g.slots || g.benchSlots >= BENCH_MOST);
        const next = wantSlot ? unlockSlot(g) : unlockBench(g);
        if (next !== g) {
          g = next;
          continue;
        }
        const other = wantSlot ? unlockBench(g) : unlockSlot(g);
        if (other === g) break;
        g = other;
      }
      // Fit what is built; swap a benched mod in where it is quicker; sell one that will never race.
      for (let guard = 0; guard < 12 && g.bench.length > 0; guard += 1) {
        if (g.parts.length < g.slots) {
          g = fit(g, 0);
          continue;
        }
        let swapped = false;
        for (let b = 0; b < g.bench.length && !swapped; b += 1) {
          const { gain, slot } = fitGain(layout, g, g.bench[b] as Owned);
          if (slot >= 0 && gain > 0.01) {
            g = fit(g, b, slot);
            swapped = true;
          }
        }
        if (swapped) continue;
        if (g.slots < MOST_SLOTS) break;
        g = sellBench(g, 0);
      }
    };
    // A new mod for what it costs; a spare for what the whole star still costs, the first of one marked down.
    const worthOf = (now: Garage, id: string): number => {
      if (builtOf(now, id) === undefined) return gainOf(layout, now, id) / costOf(id);
      const need = KIT - waitingOf(now, id);
      return (gainOf(layout, now, id) / (need * costOf(id))) * (need === KIT ? FIRST_SPARE : 1);
    };
    tidy();
    for (let step = 0; step < 120; step += 1) {
      const left = g.credits - keep;
      let best = -1;
      let bestScore = SEARCH_BAR;
      g.shop.forEach((id, offer) => {
        if (id === null || costOf(id) > left) return;
        const no = whyNot(g, offer);
        if (no !== undefined && no !== 'Bench is full') return;
        const score = worthOf(g, id);
        if (score > bestScore) {
          bestScore = score;
          best = offer;
        }
      });
      if (best >= 0) {
        const id = g.shop[best] as string;
        if (whyNot(g, best) !== 'Bench is full') {
          g = buy(g, best);
          tidy();
          continue;
        }
        // No room: sell the lone spare worth least, if it is worth less than this one.
        let worst = -1;
        let least = bestScore;
        g.loose.forEach((held, i) => {
          if (held === id || waitingOf(g, held) !== 1) return;
          const score = gainOf(layout, g, held) / ((KIT - 1) * costOf(held));
          if (score < least) {
            least = score;
            worst = i;
          }
        });
        if (worst < 0 && waitingOf(g, id) > 0) worst = g.loose.findIndex((held) => held !== id && waitingOf(g, held) === 1);
        if (worst >= 0) {
          g = sellLoose(g, worst);
          continue;
        }
        // Nothing to sell for it: is there anything else worth having that does fit?
        const without: Garage = { ...g, shop: g.shop.map((item, i) => (i === best ? null : item)) };
        const other = without.shop.findIndex(
          (x, i) => x !== null && costOf(x) <= left && whyNot(without, i) === undefined && worthOf(without, x) > SEARCH_BAR,
        );
        if (other >= 0) {
          g = buy(g, other);
          tidy();
          continue;
        }
      }
      const full = g.parts.length + g.bench.length >= g.slots;
      if (full && g.slots < MOST_SLOTS && xpNeeded(g) !== undefined && XP_COST <= left) {
        g = buyXp(g);
        tidy();
        continue;
      }
      if (rerolled < 30 && left >= REROLL_COST + 2 && (round >= 3 || g.loose.some((id) => waitingOf(g, id) === KIT - 1))) {
        g = reroll(g, seed);
        rerolled += 1;
        continue;
      }
      // Money, and nothing to buy with it: experience, while there is anything left to unlock.
      if (left >= XP_COST + 6 && g.slots < MOST_SLOTS && xpNeeded(g) !== undefined) {
        g = buyXp(g);
        tidy();
        continue;
      }
      break;
    }
    return g;
  },
  augment: (season, g, offer, round) => {
    const layout = circuitOf(season);
    const now = lapOf(layout, g.parts, g.augments);
    let best = offer[0] as string;
    let most = -Infinity;
    for (const id of offer) {
      const augment = augmentById(id);
      let score = now - lapOf(layout, g.parts, [...g.augments, id]);
      if (augment.slot === true) score += 0.3;
      if (augment.gives?.income !== undefined) score += 0.02 * augment.gives.income * (shapeOf(season).rounds - round);
      if (augment.credits !== undefined) score += 0.02 * augment.credits;
      if (augment.gives?.rerolls !== undefined) score += 0.01 * (shapeOf(season).rounds - round);
      if (augment.gives?.scoop !== undefined) score += 0.15;
      if (score > most) {
        most = score;
        best = id;
      }
    }
    return best;
  },
  planStyle: 'racer',
};

const POLICY: Record<Script, Policy> = {
  novice,
  casual: casual(0),
  'casual-rerolls': casual(6),
  regular: casual(6, true),
  reader: casual(6, true, true),
  stock: stock('allrounder'),
  'stock-flatout': stock('racer'),
  rival: rival('racer'),
  searcher,
};

/** One visit to the shop as a script makes it: what a test holds a script's reading of the rules to. */
export function ladderShop(script: Script, season: Season, garage: Garage): Garage {
  return POLICY[script].shop(season, garage, season.round, seatSeed(season.seed));
}

/** Which of an offer of augments a script takes. */
export function ladderAugment(script: Script, season: Season, garage: Garage, offer: readonly string[]): string {
  return POLICY[script].augment(season, garage, offer, season.round);
}

// --- A season in the seat -----------------------------------------------------

export interface LadderParams {
  readonly script: string;
  /** The hull the seat flies. The default hull, if not said. */
  readonly hull?: string;
  /** The league the rivals shop in. The default league, if not said. */
  readonly league?: string;
  /** How long the season is: full or sprint. A full one, if not said. */
  readonly length?: string;
}

export interface LadderRecord {
  readonly rank: number;
  readonly points: number;
  /** The race after which it was cut, or 0 if it reached the final four. */
  readonly cutAt: number;
  /** Where it finished each race it flew. */
  readonly places: readonly number[];
  readonly endCredits: number;
  readonly slots: number;
  readonly mods: number;
  readonly stars: number;
  /** Where its races' time went. */
  readonly tally: SeatTally;
}

/** The seat's own dice: the ones the season deals its shops from. */
const seatSeed = (seed: number): number => (seed ^ Math.imul(1, 0x85ebca6b)) >>> 0;

/**
 * One season with a script in the seat, flown until it is over for the script:
 * to the last race, or to the cut that took it. The season as it then stands,
 * and the race after which the script was cut (0 if it never was).
 */
/**
 * Where a race's time went, for the seat and for the field around it, added up over the races the seat
 * flew. A hit is a weapon's shot, missile, mine, pulse or lance landing on the ship, on its shield or its
 * hull; a wreck is told by what finished it.
 */
export interface SeatTally {
  readonly races: number;
  readonly wrecks: number;
  /** Wrecks finished by a weapon, and by the road's debris (a thrown-back hit counts as a weapon). */
  readonly wreckedByWeapon: number;
  readonly wreckedByDebris: number;
  readonly hits: number;
  /** Times it ran wide, and seconds lost to it; seconds lost to wrecks. */
  readonly wide: number;
  readonly wideLost: number;
  readonly wreckLost: number;
  /** Weapons it had fitted, added up over its races; hits it landed. */
  readonly armed: number;
  readonly landed: number;
  /** The rest of the field in the same races: ship-races, wrecks, those finished by a weapon. */
  readonly fieldRaces: number;
  readonly fieldWrecks: number;
  readonly fieldByWeapon: number;
}

const ARMS: readonly string[] = ['laser', 'missile', 'mine', 'emp', 'shock'];

function tallyRace(was: SeatTally, result: ReturnType<typeof playRound>): SeatTally {
  const seat = result.entrants.findIndex((entrant) => entrant.id === 'player');
  const report = result.race.reports[seat];
  if (seat < 0 || report === undefined) return was;
  let hits = 0;
  let landed = 0;
  let byWeapon = 0;
  let byDebris = 0;
  let fieldWrecks = 0;
  let fieldByWeapon = 0;
  for (const event of result.race.events) {
    if (event.kind === 'hit' && ARMS.includes(event.what)) {
      if (event.ship === seat) hits += 1;
      if (event.other === seat) landed += 1;
    }
    if (event.kind !== 'wreck') continue;
    const weapon = event.what !== 'debris';
    if (event.ship === seat) {
      if (weapon) byWeapon += 1;
      else byDebris += 1;
    } else {
      fieldWrecks += 1;
      if (weapon) fieldByWeapon += 1;
    }
  }
  const armed = (result.entrants[seat]?.parts ?? []).filter((part) => partById(part.id).cls === 'arms').length;
  return {
    races: was.races + 1,
    wrecks: was.wrecks + report.wrecks,
    wreckedByWeapon: was.wreckedByWeapon + byWeapon,
    wreckedByDebris: was.wreckedByDebris + byDebris,
    hits: was.hits + hits,
    wide: was.wide + report.wide,
    wideLost: was.wideLost + report.wideLost,
    wreckLost: was.wreckLost + report.wreckLost,
    armed: was.armed + armed,
    landed: was.landed + landed,
    fieldRaces: was.fieldRaces + result.entrants.length - 1,
    fieldWrecks: was.fieldWrecks + fieldWrecks,
    fieldByWeapon: was.fieldByWeapon + fieldByWeapon,
  };
}

const NO_TALLY: SeatTally = {
  races: 0, wrecks: 0, wreckedByWeapon: 0, wreckedByDebris: 0, hits: 0, wide: 0, wideLost: 0, wreckLost: 0,
  armed: 0, landed: 0, fieldRaces: 0, fieldWrecks: 0, fieldByWeapon: 0,
};

export function ladderFly(seed: number, params: LadderParams): { readonly season: Season; readonly cutAt: number; readonly tally: SeatTally } {
  const policy = POLICY[params.script as Script];
  if (policy === undefined) throw new Error(`No such script: ${params.script}. There are: ${LADDER.join(', ')}`);
  const hull = hullAsked(params.hull);
  const league = leagueAsked(params.league);
  const length = lengthAsked(params.length);
  let season: Season = newSeason(seed, {
    ...(hull === undefined ? {} : { hull }),
    ...(league === undefined ? {} : { league }),
    ...(length === undefined ? {} : { length }),
  });
  let cutAt = 0;
  let tally = NO_TALLY;
  for (let guard = 0; guard < 80 && !season.over; guard += 1) {
    if (season.offer !== undefined) {
      const chosen = policy.augment(season, playerOf(season).garage, season.offer, season.round);
      season = chooseAugment(season, chosen);
    }
    const me = playerOf(season);
    const garage = policy.shop(season, me.garage, season.round, seatSeed(season.seed));
    const plan = rivalPlan(season, { ...me, garage, style: policy.planStyle }, circuitOf(season)) ?? [];
    season = withPlayerGarage(season, { ...garage, plan });
    // The dash is flown for it, as it is for a person who touches nothing.
    const result = playRound(season, undefined, false, { film: false });
    if (result.cuts.includes('player')) cutAt = result.round + 1;
    if (result.pacing === undefined && result.solo === undefined) tally = tallyRace(tally, result);
    season = result.season;
  }
  return { season, cutAt, tally };
}

export function ladderSeason(seed: number, _index: number, params: LadderParams): LadderRecord {
  const { season, cutAt, tally } = ladderFly(seed, params);
  const me = playerOf(season);
  return {
    rank: standings(season).findIndex((r) => r.isPlayer) + 1,
    points: me.points,
    cutAt,
    places: [...me.places],
    endCredits: me.garage.credits,
    slots: me.garage.slots,
    mods: me.garage.parts.length,
    stars: me.garage.parts.reduce((sum, p) => sum + starsOf(p.copies), 0),
    tally,
  };
}

export interface LadderRow {
  readonly script: string;
  readonly says: string;
  readonly seasons: number;
  readonly titles: Est;
  readonly finalFour: Est;
  /** Cut at each of `CUT_AFTER`, in order. */
  readonly cut: readonly Est[];
  readonly rank: Est;
  readonly points: Est;
  /** Races flown before the season ended for it. */
  readonly races: Est;
  readonly endCredits: Est;
  readonly slots: number;
  readonly mods: number;
  readonly stars: number;
  /** Its average place in each of the first eight races: everybody flies those. */
  readonly early: readonly number[];
  /** A race, on average over its seasons: where the seat's time went, and the field's wrecks beside it (`SeatTally`). */
  readonly perRace?: Readonly<Record<RaceKey, Est>>;
}

export const RACE_KEYS = ['wrecks', 'byWeapon', 'byDebris', 'hits', 'wide', 'wideLost', 'wreckLost', 'armed', 'landed', 'fieldWrecks', 'fieldByWeapon'] as const;
export type RaceKey = (typeof RACE_KEYS)[number];

function perRaceOf(records: readonly LadderRecord[]): Record<RaceKey, Est> {
  const flown = records.filter((r) => r.tally !== undefined && r.tally.races > 0);
  const rate = (f: (t: SeatTally) => number, per: (t: SeatTally) => number = (t) => t.races): Est =>
    meanSe(flown.map((r) => f(r.tally) / Math.max(1, per(r.tally))));
  return {
    wrecks: rate((t) => t.wrecks),
    byWeapon: rate((t) => t.wreckedByWeapon),
    byDebris: rate((t) => t.wreckedByDebris),
    hits: rate((t) => t.hits),
    wide: rate((t) => t.wide),
    wideLost: rate((t) => t.wideLost),
    wreckLost: rate((t) => t.wreckLost),
    armed: rate((t) => t.armed),
    landed: rate((t) => t.landed),
    fieldWrecks: rate((t) => t.fieldWrecks, (t) => t.fieldRaces),
    fieldByWeapon: rate((t) => t.fieldByWeapon, (t) => t.fieldRaces),
  };
}

export function summariseLadder(script: string, records: readonly LadderRecord[], length: SeasonLength = 'full'): LadderRow {
  const cuts = SEASON_SHAPES[length].cutAfter;
  const n = records.length;
  const mean = (f: (r: LadderRecord) => number): number => meanSe(records.map(f)).mean;
  return {
    script,
    says: SCRIPT_SAYS[script as Script] ?? script,
    seasons: n,
    titles: share(records.filter((r) => r.rank === 1).length, n),
    finalFour: share(records.filter((r) => r.cutAt === 0).length, n),
    cut: cuts.map((round) => share(records.filter((r) => r.cutAt === round).length, n)),
    rank: meanSe(records.map((r) => r.rank)),
    points: meanSe(records.map((r) => r.points)),
    races: meanSe(records.map((r) => r.places.length)),
    endCredits: meanSe(records.map((r) => r.endCredits)),
    slots: mean((r) => r.slots),
    mods: mean((r) => r.mods),
    stars: mean((r) => r.stars),
    early: Array.from({ length: (cuts[0] as number) }, (_, i) => mean((r) => r.places[i] ?? NaN)),
    perRace: perRaceOf(records),
  };
}
