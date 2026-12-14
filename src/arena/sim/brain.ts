// A rival's brain: how it shops, which augment it takes, and how it carries
// itself on the road and in the dash.
//
// **A brain is a thing that is handed in.** The season sends every racer who
// is not a person to the shop through one door (`visitShop` in season.ts) and
// asks whatever brain it was given for that racer — so a balance tool can put
// any judgement it likes in any seat, a field of nine of the same rival can be
// flown, and nobody can be sent to the shop twice.
//
// The brain the rivals ship with **manages a ship**: it values every offer by
// what the finished mod would do for the ship it has, in seconds a race, per
// credit still to pay (`RIVAL_WORTH` — measured by `npm run arena:worth`, not
// guessed); it rerolls while it has money and something to find, spends down
// before the end, swaps a weak mod out for a better one and sells it, lets a
// pair go that will never be three, and wants a navigator in time to steer at
// the first fork. On top of that, each rival is somebody (`RIVAL_MINDS`): the
// parts it reaches for, its way with money, its nerve — and each season its
// own dice make it like some parts a little more than they deserve.
//
// How well it does all that is the league (`LEAGUES`). No race is flown
// inside a visit: everything here is arithmetic on a lap estimate.

import { makeRng } from '../../sim/rng';
import { augmentById } from './augments';
import { pickAugment, shopAs, STYLES, type Style } from './bots';
import { starsOf, statsOf, type Owned } from './build';
import { ringPlan, type Layout, type Plan } from './circuit';
import {
  benchPrice,
  builtOf,
  buy,
  buyBench,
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
} from './garage';
import { PARTS, partById, type Faction } from './parts';
import { bestPlan, costOf as lapCost, estimateLap } from './route';
import {
  BENCH_MOST,
  COPIES_FOR,
  DASH_RIVAL,
  DEFAULT_LEAGUE,
  ECONOMIES,
  KIT,
  LAPS,
  LEAGUES,
  MOST_SLOTS,
  REROLL_COST,
  RIVAL_BRAIN,
  RIVAL_MINDS,
  RIVAL_WORTH,
  ROUNDS,
  XP_COST,
  type Economy,
} from './tuning';

export type League = keyof typeof LEAGUES;

export const LEAGUE_IDS = Object.keys(LEAGUES) as readonly League[];

export const STOCK_LEAGUE: League = DEFAULT_LEAGUE;

/**
 * The share of their pace the rivals of a league are held to, when it is not
 * all of it: something a card has to say out loud, because it is the one
 * thing about a league that is not shopping. Undefined when there is none.
 */
export const handicapOf = (league: League): number | undefined =>
  LEAGUES[league].pace < 1 ? LEAGUES[league].pace : undefined;

/** What a brain is told when it is sent to the shop, or asked to choose. */
export interface Visit {
  /** The race the visit comes before, from 0. */
  readonly round: number;
  /** The racer's own dice: what its shops are dealt from. */
  readonly seed: number;
  /** The circuit that race is flown on. */
  readonly layout: Layout;
  /** Whether it is near enough to the cut that a place matters more than anything a place could be traded for. */
  readonly risk: boolean;
}

export interface Brain {
  /** One visit to the shop: the garage it leaves with. */
  readonly shop: (garage: Garage, visit: Visit) => Garage;
  /** Which of an offer of augments it takes. */
  readonly augment: (garage: Garage, offer: readonly string[], visit: Visit) => string | undefined;
  /** How much it gives up on the road for money right now: 1 is the ordinary amount, 0 nothing. */
  readonly greed: (garage: Garage, visit: Visit) => number;
  /** The chance it goes for the dash reward it wants most although somebody let go before it wants it too. */
  readonly nerve: number;
  /** How late it brakes in the dash: a share of the speed a perfect driver would carry. */
  readonly brakes: number;
}

// --- The judgement the rivals had until 2026-12-14, as a brain ---------------------

/** A style's old judgement — `shopAs` and `pickAugment`, weights and counts — kept to be measured against. */
export function stockBrain(style: Style): Brain {
  return {
    shop: (garage, visit) => shopAs(garage, style, visit.round, visit.seed),
    augment: (garage, offer, visit) => pickAugment(garage, style, offer, visit.round),
    greed: () => STYLES[style].greed ?? 1,
    nerve: 0,
    brakes: DASH_RIVAL,
  };
}

// --- Worth ---------------------------------------------------------------------

const RW = RIVAL_WORTH;
const RB = RIVAL_BRAIN;

interface Mind {
  readonly signature: readonly string[];
  readonly economy: Economy;
  readonly greed: number;
  readonly nerve: number;
  readonly brakes: number;
  readonly house: Faction | undefined;
}

const mindOf = (style: Style): Mind => ({ ...RIVAL_MINDS[style], house: STYLES[style].house });

const WEAPONS: readonly string[] = ['laser', 'missile', 'mine', 'emp'];

/**
 * What a ship is worth to this rival on this circuit, in seconds a race:
 * bigger is better, and only differences mean anything. The lap it would fly,
 * what its mods do that a lap does not show, the sets it can use, and what the
 * rival itself adds for the parts it is known by.
 */
function shipWorth(
  parts: readonly Owned[],
  augments: readonly string[],
  layout: Layout,
  mind: Mind,
  roads: { readonly steered: Plan; readonly ring: Plan },
  spread: number,
  pride: number,
): number {
  const stats = statsOf(parts, augments);
  const steers = stats.nav > 0;
  // The way round is the one chosen for the ship as it came in: what a mod is worth is not asked road by road.
  const plan = steers ? roads.steered : roads.ring;
  let worth = -LAPS * lapCost(estimateLap(layout, stats, plan), stats, 0);
  if (steers && layout.forks.length > 0) worth += RW.steer;
  for (const part of parts) {
    const stars = starsOf(part.copies);
    worth += (RW.parts[part.id]?.[stars - 1] ?? 0) * spread;
    if (mind.signature.includes(part.id)) worth += pride * stars;
    else if (mind.house !== undefined && partById(part.id).faction === mind.house) worth += pride * RB.housePride * stars;
  }
  const able = stats.abilities.length > 0;
  const armed = stats.abilities.some((fitted) => WEAPONS.includes(fitted.ability.id));
  for (const set of stats.leagues) {
    if (set.level === 0) continue;
    if ((set.key === 'forge' && !armed) || (set.key === 'helix' && !able)) continue;
    worth += (RW.sets[set.key][set.level - 1] as number) * spread * (set.key === mind.house ? RB.houseSet : 1);
  }
  return worth;
}

/** A normal draw, from two of the dice. */
function normal(seed: number, salt: number): number {
  const rng = makeRng(seed).fork(salt);
  const u = Math.max(1e-9, rng.unitInterval());
  const v = rng.unitInterval();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * How much more or less than it should this racer likes each thing, this
 * season: its temperament, from its own dice, and the same all season long.
 */
function tiltOf(seed: number, misjudge: number): (id: string) => number {
  const kept = new Map<string, number>();
  return (id) => {
    let tilt = kept.get(id);
    if (tilt === undefined) {
      let salt = 0;
      for (let i = 0; i < id.length; i += 1) salt = (Math.imul(salt, 31) + id.charCodeAt(i)) >>> 0;
      tilt = Math.exp(misjudge * normal(seed, 8100 + (salt % 100000)));
      kept.set(id, tilt);
    }
    return tilt;
  };
}

/** How many visits to the shop are left, this one counted: one before each race still to run. */
const visitsLeft = (round: number): number => Math.max(1, ROUNDS - round);

/** What the rival holds back this visit: its way with money, unless the cut or the end of the season says spend. */
function keepOf(mind: Mind, league: League, visit: Visit): number {
  const q = LEAGUES[league];
  const { round } = visit;
  if (q.spends === 1 && visitsLeft(round) <= RB.spendFrom) return q.idle;
  if (q.spends === 0 && round >= ROUNDS - 1) return q.idle;
  const habit = ECONOMIES[mind.economy];
  const banked = !visit.risk && round >= habit.from && round < habit.until ? habit.keep : 0;
  return Math.max(q.idle, banked);
}

/**
 * The brain a rival ships with. `style` is who it is, `league` how good it is
 * at being it.
 */
export function mindBrain(style: Style, league: League = STOCK_LEAGUE): Brain {
  const mind = mindOf(style);
  const q = LEAGUES[league];
  const habit = ECONOMIES[mind.economy];

  const shop = (garage: Garage, visit: Visit): Garage => {
    const { layout, round, seed } = visit;
    const tilt = tiltOf(seed, q.misjudge);
    const last = round >= ROUNDS - 1;
    const keep = keepOf(mind, league, visit);
    const sells = q.sells === 1;
    let g = garage;
    let rerolled = 0;
    let levelled = false;

    // The roads are chosen once, for the ship as it came in; and a ship is asked what it is worth many
    // times a visit, most of the askings the same ship.
    const roads = { steered: bestPlan(layout, statsOf(garage.parts, garage.augments), 0), ring: ringPlan(layout) };
    const kept = new Map<string, number>();
    const worth = (parts: readonly Owned[]): number => {
      let key = '';
      for (const part of parts) key += `${part.id}:${part.copies},`;
      let value = kept.get(key);
      if (value === undefined) {
        value = shipWorth(parts, g.augments, layout, mind, roads, q.spread, q.pride);
        kept.set(key, value);
      }
      return value;
    };

    /** Seconds a race the next kit of this part would be worth, and the slot its mod would take if it must take one. */
    const gainOf = (now: Garage, id: string): { gain: number; slot: number } => {
      const base = worth(now.parts);
      const fitted = now.parts.find((part) => part.id === id);
      if (fitted !== undefined) {
        if (fitted.copies >= COPIES_FOR[2]) return { gain: 0, slot: -1 };
        const after = now.parts.map((part) => (part.id === id ? { ...part, copies: part.copies + KIT } : part));
        return { gain: worth(after) - base, slot: -1 };
      }
      const benched = now.bench.find((part) => part.id === id);
      if (benched !== undefined && benched.copies >= COPIES_FOR[2]) return { gain: 0, slot: -1 };
      const mod: Owned = benched ?? { id, copies: KIT };
      // A first navigator is wanted before there is a fork to steer at: by then it has to be built.
      const steer =
        partById(id).cls === 'nav' && round >= q.navFrom && ![...now.parts, ...now.bench].some((part) => partById(part.id).cls === 'nav')
          ? RW.steer
          : 0;
      if (now.parts.length < now.slots) return { gain: Math.max(steer, worth([...now.parts, mod]) - base), slot: -1 };
      let best = 0;
      let slot = -1;
      if (sells) {
        now.parts.forEach((there, i) => {
          // What a rival is known by is not what it gives up.
          if (mind.signature.includes(there.id) && !mind.signature.includes(id)) return;
          const gain = worth(now.parts.map((part, j) => (j === i ? mod : part))) - base;
          if (gain > best) {
            best = gain;
            slot = i;
          }
        });
      }
      if (now.slots < MOST_SLOTS) {
        const free = Math.max(steer, worth([...now.parts, mod]) - base) * RB.slotToCome;
        if (free > best) return { gain: free, slot: -1 };
      }
      return { gain: best, slot };
    };

    /** What one more component of this part is worth, a credit: the bet that the kit gets built is in it. */
    const scoreOf = (now: Garage, id: string): number => {
      const need = KIT - waitingOf(now, id);
      // The last visit: a component that cannot be built into anything today is worth nothing at all.
      const shown = now.shop.filter((item) => item === id).length;
      if (last && need > shown) return 0;
      // And in the visit before it, the first of three is not started on the strength of one in the window.
      if (q.spends === 1 && visitsLeft(round) <= RB.spendFrom && need === KIT && shown < KIT - 1) return 0;
      return ((gainOf(now, id).gain * tilt(id)) / (need * costOf(id))) * (need === KIT ? RB.firstOfKit : 1);
    };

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
      // Fit what is built; swap a benched mod in where the ship is better for it; sell one that will never race.
      for (let guard = 0; guard < 12 && g.bench.length > 0; guard += 1) {
        if (g.parts.length < g.slots) {
          // The best of what is waiting first: with one slot and two mods, it matters which.
          let pick = 0;
          let most = -Infinity;
          g.bench.forEach((mod, b) => {
            const value = worth([...g.parts, mod]);
            if (value > most) {
              most = value;
              pick = b;
            }
          });
          g = fit(g, pick);
          continue;
        }
        if (!sells) break;
        let swapped = false;
        for (let b = 0; b < g.bench.length && !swapped; b += 1) {
          const { gain, slot } = gainOf(g, (g.bench[b] as Owned).id);
          if (slot >= 0 && gain > RB.swapBar) {
            g = fit(g, b, slot);
            swapped = true;
          }
        }
        if (swapped) continue;
        // A ship that can still grow keeps what it has built for the slot that is coming.
        if (g.slots < MOST_SLOTS) break;
        const spare = g.bench.findIndex((mod) => !mind.signature.includes(mod.id));
        if (spare < 0) break;
        g = sellBench(g, spare);
      }
    };

    /** Components that will never be anything: for a mod with every star, or worth nothing to the ship as it is. */
    const cull = (): void => {
      for (const id of [...new Set(g.loose)]) {
        const held = builtOf(g, id);
        const finished = held !== undefined && held.copies >= COPIES_FOR[2];
        const dead = sells && (gainOf(g, id).gain <= 0 || (last && waitingOf(g, id) < KIT - 1));
        if (!finished && !dead) continue;
        for (let index = g.loose.length - 1; index >= 0; index -= 1) {
          if (g.loose[index] === id) g = sellLoose(g, index);
        }
      }
    };

    tidy();
    cull();

    for (let step = 0; step < 140; step += 1) {
      const left = g.credits - keep;
      let best = -1;
      let bestScore: number = RB.bar;
      g.shop.forEach((id, offer) => {
        if (id === null || costOf(id) > left) return;
        const no = whyNot(g, offer);
        if (no !== undefined && no !== 'Bench is full') return;
        const score = scoreOf(g, id);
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
        // No room. Let go of whatever is waiting that is worth least, if it is worth less than this:
        // an odd one — or, for a rival that sells, a pair that the third never came for.
        let worst = '';
        let least = bestScore;
        for (const held of new Set(g.loose)) {
          if (held === id) continue;
          const waiting = waitingOf(g, held);
          if (waiting !== 1 && !sells) continue;
          const without: Garage = { ...g, loose: g.loose.filter((x) => x !== held) };
          const score = (gainOf(without, held).gain * tilt(held)) / (KIT * costOf(held)) / (waiting === 1 ? 1 : 0.5);
          if (score < least) {
            least = score;
            worst = held;
          }
        }
        if (worst !== '') {
          for (let index = g.loose.length - 1; index >= 0; index -= 1) {
            if (g.loose[index] === worst) g = sellLoose(g, index);
          }
          continue;
        }
        // Nothing to let go of for it: another place on the bench, if that and the component can both be paid for.
        const price = benchPrice(g);
        if (price !== undefined && price + costOf(id) <= left) {
          const longer = buyBench(g);
          if (longer !== g) {
            g = longer;
            continue;
          }
        }
        // Or anything else worth having that does fit.
        const without: Garage = { ...g, shop: g.shop.map((item, i) => (i === best ? null : item)) };
        const other = without.shop.findIndex(
          (x, i) => x !== null && costOf(x) <= left && whyNot(without, i) === undefined && scoreOf(without, x) > RB.bar,
        );
        if (other >= 0) {
          g = buy(g, other);
          tidy();
          continue;
        }
      }
      const canLevel = g.slots < MOST_SLOTS && xpNeeded(g) !== undefined;
      // A ship with nowhere to put the next mod, and money: the experience that makes it bigger.
      const full = g.parts.length + g.bench.length >= g.slots;
      if (full && canLevel && XP_COST <= left) {
        g = buyXp(g);
        tidy();
        continue;
      }
      // The leveller's habit: experience a mod early — once a visit, with the ship one short of full.
      const nearly = g.parts.length + g.bench.length >= g.slots - 1;
      const levels = habit.xpFirst > 0 && round >= habit.xpFirst;
      if (levels && !levelled && nearly && canLevel && left >= XP_COST + RB.rerollFloor && !last) {
        levelled = true;
        g = buyXp(g);
        tidy();
        continue;
      }
      // Look again, while there is money for it and for what it might show: early on, only for a third.
      const hunting = g.loose.some((id) => waitingOf(g, id) === KIT - 1);
      // A roller rolls more than its league — but a league that hardly rolls at all has rollers that hardly do.
      const rolls = q.rerolls + Math.min(habit.rolls, q.rerolls + 1) + (hunting && q.rerolls > 0 ? 2 : 0);
      if (rerolled < rolls && left >= REROLL_COST + (last ? 1 : RB.rerollFloor) && (round >= 3 || hunting)) {
        g = reroll(g, seed);
        rerolled += 1;
        if (last) cull();
        continue;
      }
      // Money, and nothing to buy with it: experience, while there is anything left to unlock.
      if (left >= XP_COST + RB.xpSpare && canLevel && !last) {
        g = buyXp(g);
        tidy();
        continue;
      }
      break;
    }
    return g;
  };

  const augment = (garage: Garage, offer: readonly string[], visit: Visit): string | undefined => {
    const tilt = tiltOf(visit.seed, q.misjudge);
    const left = visitsLeft(visit.round);
    const before = statsOf(garage.parts, garage.augments);
    const able = before.abilities.length > 0;
    const armed = before.abilities.some((fitted) => WEAPONS.includes(fitted.ability.id));
    const waiting = garage.bench.length > 0 || garage.parts.length >= garage.slots;
    let best: string | undefined;
    let most = -Infinity;
    for (const id of offer) {
      const def = augmentById(id);
      let value = RW.augments[id] ?? 0;
      if (def.emblem !== undefined) {
        const key = def.emblem;
        const was = before.leagues.find((set) => set.key === key)?.level ?? 0;
        const now = statsOf(garage.parts, [...garage.augments, id]).leagues.find((set) => set.key === key)?.level ?? 0;
        const usable = !((key === 'forge' && !armed) || (key === 'helix' && !able));
        const step = now > was && usable ? (RW.sets[key][now - 1] as number) - (was > 0 ? (RW.sets[key][was - 1] as number) : 0) : 0.05;
        value = step * (key === mind.house ? RB.houseSet : 1);
      }
      // Money is worth what it would be spent on, for as long as there is season left to spend it in.
      if (def.income !== undefined) value += def.income * (left / 2) * RW.creditPace;
      if (def.credits !== undefined) value += def.credits * RW.creditPace * Math.min(1, left / 4);
      if (def.rerolls !== undefined) value += def.rerolls * (left / 2) * RW.creditPace;
      if (def.interest !== undefined) value += def.interest * (left / 2) * RW.creditPace * (mind.economy === 'saver' ? 1 : 0.25);
      if (def.slot === true) value += RW.slot[waiting ? 0 : 1] as number;
      value *= tilt(id);
      if (value > most) {
        most = value;
        best = id;
      }
    }
    return best;
  };

  return {
    shop,
    augment,
    // Money on the road is for a rival that is short of it, with season left to spend it in.
    greed: (garage, visit) =>
      garage.credits >= RB.flush || (q.spends === 1 && visitsLeft(visit.round) <= RB.spendFrom) ? 0 : mind.greed,
    nerve: mind.nerve,
    brakes: mind.brakes,
  };
}

const BRAINS = new Map<string, Brain>();

/** The brain a rival of this style shops by in this league. */
export function brainOf(style: Style, league: League = STOCK_LEAGUE): Brain {
  const key = `${style}/${league}`;
  let brain = BRAINS.get(key);
  if (brain === undefined) {
    brain = RB.values === 1 ? mindBrain(style, league) : stockBrain(style);
    BRAINS.set(key, brain);
  }
  return brain;
}

/** A rival's way with money, in a few words a screen can show beside its name. */
export const ECONOMY_SAYS: Record<Economy, string> = {
  spender: 'Spends everything, every visit',
  saver: 'Banks early for the interest',
  roller: 'Rerolls for three stars',
  leveller: 'Buys experience for a bigger ship',
};

/**
 * Who a rival is, in words: the parts it is known by, by name, its way with
 * money, and whether it is one to race another for a dash reward. For a
 * screen — a personality the player cannot name is not one.
 */
export function personaOf(style: Style): { signature: readonly string[]; economy: Economy; money: string; bold: boolean } {
  const mind = RIVAL_MINDS[style];
  return {
    signature: mind.signature.map((id) => partById(id).name),
    economy: mind.economy,
    money: ECONOMY_SAYS[mind.economy],
    bold: mind.nerve >= 0.2,
  };
}

/** Every part a rival is known by, for something that wants to count them: its signature. */
export const signatureOf = (style: Style): readonly string[] => RIVAL_MINDS[style].signature;

/** Whether every signature names a part: the table is only as good as its spelling. */
export const SIGNATURES_OK: boolean = (Object.keys(RIVAL_MINDS) as Style[]).every((style) =>
  RIVAL_MINDS[style].signature.every((id) => PARTS.some((part) => part.id === id)),
);
