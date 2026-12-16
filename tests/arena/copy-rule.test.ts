import { describe, expect, it } from 'vitest';

import { makeRng } from '../../src/sim/rng';
import { AUGMENTS, augmentById } from '../../src/arena/sim/augments';
import { shopAs, STYLES, type Style } from '../../src/arena/sim/bots';
import { LEAGUE_IDS, stockBrain, type Brain, type League } from '../../src/arena/sim/brain';
import type { Owned } from '../../src/arena/sim/build';
import { finishDash, takesOf, type DashTake } from '../../src/arena/sim/dash';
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
  gain,
  gainXp,
  landsOn,
  newGarage,
  reroll,
  sell,
  sellBench,
  sellLoose,
  sellsFor,
  stow,
  supplyOf,
  takeAugment,
  takesMod,
  unlockBench,
  unlockSlot,
  waitingOf,
  whyNot,
  worthOf,
  xpNeeded,
  type Garage,
} from '../../src/arena/sim/garage';
import { PARTS, partById } from '../../src/arena/sim/parts';
import {
  chooseAugment,
  dashDue,
  endStage,
  newDash,
  newSeason,
  playRound,
  playerOf,
  stockBrains,
  withPlayerGarage,
  type Brains,
  type Season,
} from '../../src/arena/sim/season';
import {
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  KIT,
  MOST_SLOTS,
  REROLL_COST,
  ROUNDS,
  SELL_LOSS,
  SHOP_ODDS,
  SHOP_SIZE,
  START_CREDITS,
  START_SLOTS,
  TIER_COST,
  XP_COST,
} from '../../src/arena/sim/tuning';

/**
 * The copy rule, tried to destruction. `economy.test.ts` is the rule as
 * examples and `invariants.test.ts` is what must hold of any garage; this is
 * the rule **written out a second time**, from the owner's notes and nothing
 * else, and the garage held to it action by action — with a set of books kept
 * beside every walk, so that a copy or a credit that goes missing, or turns up
 * from nowhere, is caught on the step it happens.
 *
 *   One copy is a mod, and it fits the first free slot at once (the bench if
 *   the ship is full; refused if there is no place there either). A further
 *   copy of a mod already held is a spare: it waits on the bench, a place
 *   each, and the `KIT`-th folds all of them into the mod for a star, needing
 *   no free place. A spare sells for what it cost; selling a mod takes its
 *   spares with it. A part given is one copy by the same rule, and with
 *   nowhere to go it is paid out.
 */

type Lands = 'ship' | 'bench' | 'wait' | 'star' | undefined;

/** Copies in a mod with every star, from the rule and not from the table: one, and `KIT` for each star after. */
const TOP = 1 + 2 * KIT;

/** What one copy costs: the tier's price, read from the table and not from the garage. */
const priceOf = (id: string): number => TIER_COST[partById(id).tier - 1] as number;

const modsOf = (g: Garage): readonly Owned[] => [...g.parts, ...g.bench];
const sparesOf = (g: Garage, id: string): number => g.loose.filter((held) => held === id).length;
const placesTaken = (g: Garage): number => g.bench.length + g.loose.length;

/** The rule, written out again: where one copy of this part would go in this garage. */
function ruleSays(g: Garage, id: string): Lands {
  const mod = modsOf(g).find((held) => held.id === id);
  const place = placesTaken(g) < g.benchSlots;
  if (mod === undefined) return g.parts.length < g.slots ? 'ship' : place ? 'bench' : undefined;
  if (mod.copies >= TOP) return undefined;
  if (sparesOf(g, id) === KIT - 1) return 'star';
  return place ? 'wait' : undefined;
}

/** What is wrong with where a copy went, if anything: `before` took one copy of `id`, and the rule said `lands`. */
function wrongLanding(before: Garage, after: Garage, id: string, lands: Exclude<Lands, undefined>): string | undefined {
  const others = (list: readonly string[]): string[] => list.filter((held) => held !== id);
  if (JSON.stringify(others(after.loose)) !== JSON.stringify(others(before.loose))) return 'the other spares moved';
  if (lands === 'ship') {
    if (JSON.stringify(after.parts) !== JSON.stringify([...before.parts, { id, copies: 1 }])) return 'it is not in the first free slot';
    if (after.bench !== before.bench && JSON.stringify(after.bench) !== JSON.stringify(before.bench)) return 'the bench changed';
    return after.loose.length === before.loose.length ? undefined : 'a spare appeared';
  }
  if (lands === 'bench') {
    if (JSON.stringify(after.bench) !== JSON.stringify([...before.bench, { id, copies: 1 }])) return 'it is not on the bench';
    if (JSON.stringify(after.parts) !== JSON.stringify(before.parts)) return 'the ship changed';
    return after.loose.length === before.loose.length ? undefined : 'a spare appeared';
  }
  if (lands === 'wait') {
    if (JSON.stringify(after.parts) !== JSON.stringify(before.parts)) return 'the ship changed';
    if (JSON.stringify(after.bench) !== JSON.stringify(before.bench)) return 'the mods on the bench changed';
    return sparesOf(after, id) === sparesOf(before, id) + 1 ? undefined : 'there is not one more spare of it';
  }
  // The star: the mod where it was, `KIT` copies better, and every spare of it gone.
  const star = (list: readonly Owned[]): Owned[] => list.map((mod) => (mod.id === id ? { id, copies: mod.copies + KIT } : mod));
  if (JSON.stringify(after.parts) !== JSON.stringify(star(before.parts))) return 'the ship is not the ship with a star on it';
  if (JSON.stringify(after.bench) !== JSON.stringify(star(before.bench))) return 'the bench is not the bench with a star on it';
  if (sparesOf(after, id) !== 0) return 'spares were left over';
  return placesTaken(after) === placesTaken(before) - (KIT - 1) ? undefined : 'the places did not come back';
}

/** Everything that must be true of a garage under the rule, whatever was done to get it. */
function wrongWith(g: Garage): string[] {
  const wrong: string[] = [];
  const say = (ok: boolean, what: string): void => {
    if (!ok) wrong.push(what);
  };
  const mods = modsOf(g);
  say(Number.isInteger(g.credits) && g.credits >= 0, `credits ${g.credits}`);
  say(g.parts.length <= g.slots, `${g.parts.length} mods in ${g.slots} slots`);
  say(g.slots >= START_SLOTS && g.slots <= MOST_SLOTS, `${g.slots} slots`);
  say(g.benchSlots >= BENCH_START && g.benchSlots <= BENCH_MOST, `a bench of ${g.benchSlots}`);
  say(placesTaken(g) <= g.benchSlots, `${placesTaken(g)} on a bench of ${g.benchSlots}`);
  say(benchUsed(g) === placesTaken(g), 'benchUsed is not the mods and the spares on the bench');
  say(new Set(mods.map((mod) => mod.id)).size === mods.length, 'a mod held twice');
  for (const mod of mods) {
    say(mod.copies >= 1 && mod.copies <= TOP && (mod.copies - 1) % KIT === 0, `${mod.id} holds ${mod.copies} copies`);
  }
  for (const id of new Set(g.loose)) {
    const mod = mods.find((held) => held.id === id);
    say(mod !== undefined, `a spare of ${id} and no mod`);
    say(sparesOf(g, id) < KIT, `${sparesOf(g, id)} spares of ${id} waiting`);
    say(mod === undefined || mod.copies < TOP, `a spare of ${id}, which has every star`);
  }
  say(g.shop.length === SHOP_SIZE, `a window of ${g.shop.length}`);
  return wrong;
}

/** The copies a garage holds, by part: in the mod, and waiting. */
function heldIn(g: Garage): Map<string, number> {
  const held = new Map<string, number>();
  for (const mod of modsOf(g)) held.set(mod.id, (held.get(mod.id) ?? 0) + mod.copies);
  for (const id of g.loose) held.set(id, (held.get(id) ?? 0) + 1);
  return held;
}

/** The books kept beside a walk: what the credits should be, and the copies that should be held, to the last one. */
interface Books {
  credits: number;
  readonly held: Map<string, number>;
  /** Copies taken in — bought or given and kept — and copies let go for money. */
  taken: number;
  sold: number;
  /** Given, with nowhere to go, and paid out. */
  paidOut: number;
}

const samePlaces = (a: Garage, b: Garage): boolean =>
  JSON.stringify([a.parts, a.bench, a.loose]) === JSON.stringify([b.parts, b.bench, b.loose]);

interface Tally {
  [what: string]: number;
}

const WALKS = 120;
const STEPS = 260;

/**
 * One walk: every action a player or a rival has, in any order, with now and
 * then what a season hands over. After every step the garage is held to the
 * books, to the invariants, and — for every part in the catalogue — to what
 * the rule says buying or being given a copy of it would do right there.
 */
function walk(seed: number, tally: Tally, probe = true, reload = false): Garage {
  const rng = makeRng(seed * 7717 + 11);
  const pick = (n: number): number => Math.floor(rng.unitInterval() * n);
  const count = (what: string): void => {
    tally[what] = (tally[what] ?? 0) + 1;
  };
  let g: Garage = { ...newGarage(seed), credits: [START_CREDITS, 30, 120][seed % 3] as number };
  const books: Books = { credits: g.credits, held: new Map(), taken: 0, sold: 0, paidOut: 0 };
  const start = g.credits;
  let given = 0;
  let spent = 0;
  let back = 0;

  const fail = (step: number, what: string): never => {
    throw new Error(`walk ${seed}, step ${step}: ${what}\n${JSON.stringify(g)}`);
  };

  /** One copy, bought (`offer` is where in the window) or given: the garage after, checked against the rule. */
  const takeCopy = (step: number, id: string, offer: number | undefined): void => {
    const before = g;
    const lands = ruleSays(before, id);
    const price = priceOf(id);
    if (landsOn(before, id) !== lands) fail(step, `landsOn says ${String(landsOn(before, id))} for ${id}, the rule says ${String(lands)}`);
    if (takesMod(before, id) !== (lands !== undefined)) fail(step, `takesMod is wrong about ${id}`);
    if (offer === undefined) {
      g = gain(before, id);
      if (lands === undefined) {
        // Nowhere to go: paid out, and nothing else moves.
        if (!samePlaces(g, before)) fail(step, `${id} was given with nowhere to go and something moved`);
        books.credits += price;
        books.paidOut += 1;
        given += price;
        count('given: paid out');
        return;
      }
      count(`given: ${lands}`);
    } else {
      const can = lands !== undefined && price <= before.credits;
      if ((whyNot(before, offer) === undefined) !== can) fail(step, `whyNot says "${String(whyNot(before, offer))}" of ${id}, which ${can ? 'can' : 'cannot'} be bought`);
      g = buy(before, offer);
      if (!can) {
        if (g !== before) fail(step, `${id} was refused and the garage changed`);
        count(`refused: ${whyNot(before, offer)}`);
        return;
      }
      if (g.shop[offer] !== null || g.shop.some((item, i) => i !== offer && item !== before.shop[i])) fail(step, 'the window is not the window less the offer taken');
      books.credits -= price;
      spent += price;
      count(`bought: ${lands}`);
    }
    if (lands === undefined) return;
    const wrong = wrongLanding(before, g, id, lands);
    if (wrong !== undefined) fail(step, `${id} should land on ${lands}: ${wrong}`);
    books.held.set(id, (books.held.get(id) ?? 0) + 1);
    books.taken += 1;
  };

  /** A mod sold, from the ship or the bench: what the rule says it fetches, and its spares with it. */
  const sellMod = (step: number, from: 'ship' | 'bench', index: number): void => {
    const before = g;
    const owned = (from === 'ship' ? before.parts : before.bench)[index];
    g = from === 'ship' ? sell(before, index) : sellBench(before, index);
    if (owned === undefined) {
      if (g !== before) fail(step, 'sold nothing and the garage changed');
      return;
    }
    const spares = sparesOf(before, owned.id);
    const fetches = Math.max(0, owned.copies * priceOf(owned.id) - SELL_LOSS) + spares * priceOf(owned.id);
    if (sellsFor(before, owned) !== fetches) fail(step, `sellsFor says ${sellsFor(before, owned)}, the rule ${fetches}`);
    if (builtOf(g, owned.id) !== undefined || sparesOf(g, owned.id) !== 0) fail(step, `${owned.id} was sold and some of it is still here`);
    const rest = (list: readonly Owned[]): Owned[] => list.filter((mod) => mod.id !== owned.id);
    if (JSON.stringify([g.parts, g.bench]) !== JSON.stringify([rest(before.parts), rest(before.bench)])) fail(step, 'selling one mod moved another');
    if (JSON.stringify(g.loose) !== JSON.stringify(before.loose.filter((id) => id !== owned.id))) fail(step, 'selling one mod moved the spares of another');
    books.credits += fetches;
    back += fetches;
    books.sold += owned.copies + spares;
    books.held.delete(owned.id);
    count(spares > 0 ? 'sold: a mod and its spares' : 'sold: a mod');
  };

  for (let step = 0; step < STEPS; step += 1) {
    if (reload) g = JSON.parse(JSON.stringify(g)) as Garage;
    const before = g;
    const act = pick(20);
    if (act <= 5) {
      const offer = pick(SHOP_SIZE);
      const id = before.shop[offer];
      if (id === null || id === undefined) {
        if (whyNot(before, offer) === undefined || buy(before, offer) !== before) fail(step, 'an offer already taken was bought');
      } else takeCopy(step, id, offer);
    } else if (act === 6 || act === 7) {
      g = reroll(before, seed);
      const price = before.freeRolls > 0 ? 0 : REROLL_COST;
      if (before.credits >= price) {
        books.credits -= price;
        spent += price;
      } else if (g !== before) fail(step, 'a reroll it could not pay for changed the garage');
      if (!samePlaces(g, before)) fail(step, 'a reroll moved a mod or a spare');
    } else if (act === 8) sellMod(step, 'ship', pick(MOST_SLOTS));
    else if (act === 9) sellMod(step, 'bench', pick(BENCH_MOST));
    else if (act === 10) {
      const index = pick(BENCH_MOST);
      const id = before.loose[index];
      g = sellLoose(before, index);
      if (id === undefined) {
        if (g !== before) fail(step, 'sold no spare and the garage changed');
      } else {
        if (sparesOf(g, id) !== sparesOf(before, id) - 1 || g.loose.length !== before.loose.length - 1) fail(step, 'a spare sold is not one spare fewer');
        if (JSON.stringify([g.parts, g.bench]) !== JSON.stringify([before.parts, before.bench])) fail(step, 'selling a spare touched a mod');
        books.credits += priceOf(id);
        back += priceOf(id);
        books.sold += 1;
        books.held.set(id, (books.held.get(id) ?? 0) - 1);
        count('sold: a spare');
      }
    } else if (act === 11) {
      const slot = pick(MOST_SLOTS);
      const owned = before.parts[slot];
      g = stow(before, slot);
      const can = owned !== undefined && placesTaken(before) < before.benchSlots;
      if (!can && g !== before) fail(step, 'a mod went to a bench with no place for it');
      if (can && (g.bench[g.bench.length - 1] !== owned || g.parts.length !== before.parts.length - 1)) fail(step, 'a mod sent to the bench is not on it');
      if (g.loose !== before.loose) fail(step, 'moving a mod moved its spares');
    } else if (act === 12 || act === 13) {
      const index = pick(BENCH_MOST);
      const slot = rng.unitInterval() < 0.5 ? pick(MOST_SLOTS) : undefined;
      const owned = before.bench[index];
      const there = slot === undefined ? undefined : before.parts[slot];
      g = fit(before, index, slot);
      if (owned === undefined) {
        if (g !== before) fail(step, 'fitted nothing and the garage changed');
      } else if (there !== undefined) {
        if (g.parts[slot as number] !== owned || g.bench[index] !== there) fail(step, 'a swap is not the two changing places');
        if (g.parts.length !== before.parts.length || g.bench.length !== before.bench.length) fail(step, 'a swap changed how many there are');
      } else if (before.parts.length < before.slots) {
        if (g.parts[g.parts.length - 1] !== owned || g.bench.length !== before.bench.length - 1) fail(step, 'a mod fitted is not on the ship');
      } else if (g !== before) fail(step, 'a mod was fitted to a full ship');
      if (g.loose !== before.loose) fail(step, 'moving a mod moved its spares');
    } else if (act === 14) {
      g = buyXp(before);
      if (xpNeeded(before) !== undefined && before.credits >= XP_COST) {
        books.credits -= XP_COST;
        spent += XP_COST;
      } else if (g !== before) fail(step, 'experience it could not buy changed the garage');
    } else if (act === 15) {
      // A level, spent: the slot it adds is a free slot, and nothing on the bench moves into it by itself.
      g = rng.unitInterval() < 0.7 ? unlockSlot(before) : unlockBench(before);
      if (!samePlaces(g, before)) fail(step, 'a level moved a mod or a spare');
    } else if (act === 16) {
      const price = benchPrice(before);
      g = buyBench(before);
      if (price !== undefined && price <= before.credits) {
        if (g.benchSlots !== before.benchSlots + 1) fail(step, 'a bench place paid for is not there');
        books.credits -= price;
        spent += price;
      } else if (g !== before) fail(step, 'a bench place it could not buy changed the garage');
    } else if (act === 17 || act === 18) {
      // A copy given, as a dash gives one: of anything — and, half the time, of something it already has.
      const owned = modsOf(before);
      const id =
        owned.length > 0 && rng.unitInterval() < 0.5
          ? (owned[pick(owned.length)] as Owned).id
          : (PARTS[pick(PARTS.length)] as (typeof PARTS)[number]).id;
      takeCopy(step, id, undefined);
    } else {
      // What a season hands over between visits: pay, experience, an augment now and then, and a fresh shop.
      const pay = 6 + pick(4);
      g = { ...before, credits: before.credits + pay };
      books.credits += pay;
      given += pay;
      g = gainXp(g, 2);
      // The one payout that moves a copy: a Supply Line, taken, hands over a copy of the mod nearest its next
      // star (`supplyOf`) — by the rule, like any copy given — and nothing else moves.
      let places = before;
      if (rng.unitInterval() < 0.15) {
        const id = (AUGMENTS[pick(AUGMENTS.length)] as (typeof AUGMENTS)[number]).id;
        const sent = !g.augments.includes(id) && augmentById(id).supply === true ? supplyOf(g) : undefined;
        if (!g.augments.includes(id)) {
          books.credits += augmentById(id).credits ?? 0;
          given += augmentById(id).credits ?? 0;
        }
        const pre = g;
        g = takeAugment(g, id);
        if (sent !== undefined) {
          const lands = ruleSays(pre, sent);
          if (lands === undefined) fail(step, `a Supply Line sent ${sent}, which has nowhere to go`);
          const wrong = wrongLanding(pre, g, sent, lands as Exclude<Lands, undefined>);
          if (wrong !== undefined) fail(step, `a Supply Line's ${sent} should land on ${String(lands)}: ${wrong}`);
          books.held.set(sent, (books.held.get(sent) ?? 0) + 1);
          books.taken += 1;
          places = g;
          count(`supplied: ${String(lands)}`);
        }
      }
      g = reroll(g, seed, true);
      if (!samePlaces(g, places)) fail(step, 'a payout moved a mod or a spare');
    }

    // The books, to the credit and to the copy.
    if (g.credits !== books.credits) fail(step, `${g.credits} credits, and the books say ${books.credits}`);
    const held = heldIn(g);
    for (const id of new Set([...held.keys(), ...books.held.keys()])) {
      if ((held.get(id) ?? 0) !== (books.held.get(id) ?? 0)) fail(step, `${held.get(id) ?? 0} copies of ${id}, and the books say ${books.held.get(id) ?? 0}`);
    }
    const wrong = wrongWith(g);
    if (wrong.length > 0) fail(step, wrong.join('; '));
    // A garage is plain data: saved and loaded, it is the same garage.
    expect(JSON.parse(JSON.stringify(g))).toStrictEqual(g);

    if (!probe) continue;
    // Every part there is, offered here and now, with the money it has and with money to spare: what
    // `landsOn` says is what the rule says, `whyNot` is silent exactly when `buy` does something, and
    // what `buy` does is what was said.
    const shipFull = g.parts.length >= g.slots;
    const benchFull = placesTaken(g) >= g.benchSlots;
    for (const part of PARTS) {
      const lands = ruleSays(g, part.id);
      if (landsOn(g, part.id) !== lands) fail(step, `landsOn says ${String(landsOn(g, part.id))} for ${part.id}, the rule says ${String(lands)}`);
      if (completes(g, part.id) !== (lands === 'star')) fail(step, `completes is wrong about ${part.id}`);
      for (const credits of [g.credits, 99]) {
        const shop: Garage = { ...g, credits, shop: [part.id, null, null, null, null] };
        const can = lands !== undefined && priceOf(part.id) <= credits;
        const no = whyNot(shop, 0);
        const after = buy(shop, 0);
        if ((no === undefined) !== can || (after !== shop) !== can) fail(step, `${part.id} ${can ? 'can' : 'cannot'} be bought with ${credits}: whyNot says "${String(no)}" and buy ${after === shop ? 'did nothing' : 'did something'}`);
        if (!can) continue;
        const wrongPlace = wrongLanding(shop, after, part.id, lands as Exclude<Lands, undefined>);
        if (wrongPlace !== undefined) fail(step, `${part.id} should land on ${String(lands)}: ${wrongPlace}`);
        if (after.credits !== credits - priceOf(part.id)) fail(step, `${part.id} cost ${credits - after.credits}`);
        if (wrongWith(after).length > 0) fail(step, `after buying ${part.id}: ${wrongWith(after).join('; ')}`);
      }
      count(`${String(lands)}${shipFull ? ', ship full' : ''}${benchFull ? ', bench full' : ''}`);
      if (lands !== undefined) continue;
      const rich: Garage = { ...g, credits: 99, shop: [part.id, null, null, null, null] };
      // Every star already: said, and it is the one refusal nothing can be done about.
      if ((builtOf(g, part.id)?.copies ?? 0) >= TOP) {
        if (whyNot(rich, 0) !== 'Already at three stars') fail(step, `${part.id} has every star and whyNot says "${String(whyNot(rich, 0))}"`);
        count('every star, and said so');
        continue;
      }
      // Refused for room, and never for good: letting go of one thing on the bench — which costs
      // nothing, and a spare not even a credit — is always enough to take it.
      if (whyNot(rich, 0) !== 'Bench is full') fail(step, `${part.id} has nowhere to go and whyNot says "${String(whyNot(rich, 0))}"`);
      const ways = [
        ...rich.loose.map((_, i) => sellLoose(rich, i)),
        ...rich.bench.map((_, i) => sellBench(rich, i)),
      ];
      if (ways.length === 0) fail(step, 'no room, and nothing on the bench to let go of');
      if (!ways.every((way) => whyNot(way, 0) === undefined)) fail(step, `letting one thing go off the bench did not make room for ${part.id}`);
      count('no room, and a way out');
    }
  }

  // And the books balance at the end: every copy taken in is held or was sold, every credit is accounted for.
  const holding = [...heldIn(g).values()].reduce((sum, n) => sum + n, 0);
  if (books.taken !== holding + books.sold) throw new Error(`walk ${seed}: ${books.taken} copies taken, ${holding} held and ${books.sold} sold`);
  if (g.credits !== start + given - spent + back) throw new Error(`walk ${seed}: the credits do not add up`);
  return g;
}

describe('one copy is a mod and a star takes three spares, whatever is pressed', () => {
  it('has the copies the rule says a mod of each star holds', () => {
    expect([...COPIES_FOR]).toEqual([1, 1 + KIT, 1 + 2 * KIT]);
    expect(BENCH_START).toBe(5);
    expect(newGarage(1).benchSlots).toBe(BENCH_START);
  });

  it(`keeps the books to the credit and the copy, and does what the rule says, over ${WALKS * STEPS} random actions`, () => {
    const tally: Tally = {};
    for (let seed = 1; seed <= WALKS; seed += 1) walk(seed, tally);

    // Every way a copy can land was met, bought and given, and every refusal; and the edges were reached.
    for (const what of [
      'bought: ship',
      'bought: bench',
      'bought: wait',
      'bought: star',
      'given: ship',
      'given: bench',
      'given: wait',
      'given: star',
      'given: paid out',
      'refused: Not enough credits',
      'refused: Bench is full',
      'sold: a mod',
      'sold: a mod and its spares',
      'sold: a spare',
      // The star that needs no free place: every slot taken and every place on the bench, and it is still the star.
      'star, ship full, bench full',
      'undefined, ship full, bench full',
      // A spare is refused by a full bench even with a slot free: a spare does not go on the ship.
      'undefined, bench full',
      'ship, bench full',
      'no room, and a way out',
    ]) {
      expect(tally[what] ?? 0, what).toBeGreaterThan(20);
    }
    // And a mod with every star was met, many times: it takes nothing more, and the garage says why.
    expect(tally['every star, and said so'] ?? 0).toBeGreaterThan(20);
  }, 120_000);

  it('is the same walk for the same seed, and the same walk when the garage is saved and loaded at every step', () => {
    for (const seed of [2, 51, 97]) {
      const end = walk(seed, {}, false);
      expect(walk(seed, {}, false)).toStrictEqual(end);
      expect(walk(seed, {}, false, true)).toStrictEqual(end);
    }
  });

  it('takes the third spare with every slot and every bench place taken — reached by buying, nothing planted but the window', () => {
    const offering = (g: Garage, id: string): Garage => ({ ...g, credits: 99, shop: [id, id, id, id, id] });
    const [a, b, c, d] = PARTS.map((part) => part.id) as [string, string, string, string];
    let g = newGarage(9);
    // Three mods for three slots: each fits at once, in order.
    for (const id of [a, b, c]) g = buy(offering(g, id), 0);
    expect(g.parts.map((mod) => mod.id)).toEqual([a, b, c]);
    expect(benchUsed(g)).toBe(0);
    // A fourth has no slot, and stands on the bench; then spares, until every place is taken.
    g = buy(offering(g, d), 0);
    expect(landsOn(g, a)).toBe('wait');
    g = buy(buy(offering(g, a), 0), 1);
    g = buy(buy(offering(g, b), 0), 1);
    expect(g.bench).toEqual([{ id: d, copies: 1 }]);
    expect(g.loose).toEqual([a, a, b, b]);
    expect(benchUsed(g)).toBe(g.benchSlots);
    // Full, and full: a new mod is refused, a first spare is refused, and the third spare is the star.
    expect(whyNot(offering(g, PARTS[5]?.id as string), 0)).toBe('Bench is full');
    expect(whyNot(offering(g, c), 0)).toBe('Bench is full');
    expect(whyNot(offering(g, d), 0)).toBe('Bench is full');
    expect(landsOn(g, a)).toBe('star');
    const starred = buy(offering(g, a), 0);
    expect(starred.parts[0]).toEqual({ id: a, copies: COPIES_FOR[1] });
    expect(starred.loose).toEqual([b, b]);
    expect(benchUsed(starred)).toBe(g.benchSlots - (KIT - 1));
    // And given, it is the same star.
    expect(gain(g, b).parts[1]).toEqual({ id: b, copies: COPIES_FOR[1] });
    // A mod on the bench takes its star there, and is the same mod when it is fitted afterwards.
    const benched = buy(buy(offering(starred, d), 0), 1);
    expect(benchUsed(benched)).toBe(benched.benchSlots);
    const there = buy(offering(benched, d), 0);
    expect(there.bench).toEqual([{ id: d, copies: COPIES_FOR[1] }]);
    expect(fit(there, 0, 2).parts[2]).toEqual({ id: d, copies: COPIES_FOR[1] });
  });

  it('says a mod has every star before it says anything about money: saving up would not help', () => {
    // The one refusal nothing can be done about is the one to say. A copy of a mod at three stars is only
    // ever in a window dealt before the last star was made, and "not enough credits" on it is a wrong turn.
    const id = PARTS[0]?.id as string;
    const maxed: Garage = { ...newGarage(3), parts: [{ id, copies: COPIES_FOR[2] }], shop: [id, null, null, null, null] };
    expect(whyNot({ ...maxed, credits: 99 }, 0)).toBe('Already at three stars');
    expect(whyNot({ ...maxed, credits: 0 }, 0)).toBe('Already at three stars');
    expect(buy({ ...maxed, credits: 99 }, 0).credits).toBe(99);
    // Short of the money for something there is room for, it is the money; and for something already taken, that.
    const other = PARTS[1]?.id as string;
    expect(whyNot({ ...maxed, credits: 0, shop: [other, null, null, null, null] }, 0)).toBe('Not enough credits');
    expect(whyNot({ ...maxed, credits: 0 }, 1)).toBe('Sold');
  });

  it('strands no spare: a ship of four slots or more is dealt every part there is, sooner or later', () => {
    // A spare waits for copies the shop has to deal. Every tier is in the window of every ship past the
    // first size, so there is no part a spare of which can never be matched...
    for (let slots = START_SLOTS + 1; slots <= MOST_SLOTS; slots += 1) {
      for (const odds of SHOP_ODDS[slots] ?? [0, 0, 0]) expect(odds, `${slots} slots`).toBeGreaterThan(0);
    }
    // ...and a ship of three is shown the first tier and nothing else: a dearer copy won in a dash is a
    // spare its shop will not match until the fourth slot — which a level opens, and levels come of racing.
    expect(SHOP_ODDS[START_SLOTS]).toEqual([1, 0, 0]);
    // Dealt, and not only allowed: holding a star's worth of spares of a part does not take it out of the window.
    for (let slots = START_SLOTS; slots <= MOST_SLOTS; slots += 1) {
      const seen = new Set<string>();
      const held = PARTS.slice(0, 2).map((part) => part.id);
      let g: Garage = {
        ...newGarage(slots),
        slots,
        credits: 999,
        parts: held.map((id) => ({ id, copies: COPIES_FOR[1] })),
        loose: held.flatMap((id) => Array.from({ length: KIT - 1 }, () => id)),
      };
      for (let roll = 0; roll < 400; roll += 1) {
        g = reroll(g, 31 + slots);
        for (const id of g.shop) if (id !== null) seen.add(id);
      }
      const dealt = PARTS.filter((part) => slots > START_SLOTS || part.tier === 1);
      expect([...seen].sort(), `${slots} slots`).toEqual(dealt.map((part) => part.id).sort());
    }
  });

  it('does the same whichever way round a mod is moved and its spares are bought', () => {
    // The spares belong to the mod, not to where it stands: collected with it on the ship, on the bench, or
    // moved between the two in the middle, it is the same mod with the same star for the same money.
    const id = PARTS[0]?.id as string;
    const other = PARTS[1]?.id as string;
    const base: Garage = { ...newGarage(4), credits: 99, parts: [{ id, copies: 1 }, { id: other, copies: 1 }] };
    const more = (g: Garage): Garage => buy({ ...g, shop: [id, null, null, null, null] }, 0);
    const copiesOf = (g: Garage): number => builtOf(g, id)?.copies ?? 0;
    const onShip = more(more(more(base)));
    const onBench = more(more(more(stow(base, 0))));
    const moved = more(stow(more(more(base)), 0));
    const movedBack = more(fit(more(stow(more(base), 0)), 0));
    for (const g of [onShip, onBench, moved, movedBack]) {
      expect(copiesOf(g)).toBe(COPIES_FOR[1]);
      expect(g.loose).toEqual([]);
      expect(g.credits).toBe(99 - KIT * costOf(id));
      expect(worthOf(g)).toBe(worthOf(base));
    }
    expect(onBench.bench).toEqual([{ id, copies: COPIES_FOR[1] }]);
    expect(moved.bench).toEqual([{ id, copies: COPIES_FOR[1] }]);
    expect(movedBack.parts.find((mod) => mod.id === id)).toEqual({ id, copies: COPIES_FOR[1] });
  });
});

// ---------------------------------------------------------------------------
// The rivals, and whole seasons
// ---------------------------------------------------------------------------

/** What happened in the seasons flown below, counted: so that a check that never ran is a failure too. */
interface Seen {
  visits: number;
  spares: number;
  stars: number;
  gifts: number;
  paidOut: number;
}

/**
 * The brains a season is flown with, watched: every garage a rival walks into
 * the shop with and every one it walks out with is held to the rule, and no
 * visit leaves a rival worth more than it came in — it shops with its own
 * money, through the same door.
 */
function watching(inner: Brains, seen: Seen, tag: string, gifted?: Map<string, Garage>): Brains {
  const kept = new Map<Brain, Brain>();
  return (racer, season) => {
    const brain = inner(racer, season);
    if (brain === undefined) return undefined;
    let watched = kept.get(brain);
    if (watched === undefined) {
      watched = {
        ...brain,
        shop: (garage, visit) => {
          const at = `${tag}, race ${visit.round + 1}, shopper ${visit.seed}`;
          const came = wrongWith(garage);
          if (came.length > 0) throw new Error(`${at}: came to the shop with ${came.join('; ')}`);
          const after = brain.shop(garage, visit);
          const wrong = wrongWith(after);
          if (wrong.length > 0) throw new Error(`${at}: left the shop with ${wrong.join('; ')}\n${JSON.stringify(after)}`);
          if (worthOf(after) > worthOf(garage)) throw new Error(`${at}: worth ${worthOf(garage)} going in and ${worthOf(after)} coming out`);
          // What it had it still has, or sold: a visit takes no augment, no slot and no level away.
          if (after.slots < garage.slots || after.benchSlots < garage.benchSlots || after.level < garage.level) throw new Error(`${at}: the ship shrank`);
          // A rival leaves nothing standing on the bench that a free slot would take: a mod it has races.
          if (after.bench.length > 0 && after.parts.length < after.slots) throw new Error(`${at}: a mod left on the bench beside a free slot`);
          seen.visits += 1;
          seen.spares += after.loose.length;
          seen.stars += modsOf(after).filter((mod) => mod.copies > 1).length;
          return after;
        },
        augment: (garage, offer, visit) => {
          // Asked after the dash's prizes are handed over and before anybody shops: the garage as the gift left it.
          gifted?.set(`${visit.seed}`, garage);
          return brain.augment(garage, offer, visit);
        },
      };
      kept.set(brain, watched);
    }
    return watched;
  };
}

/** A season nobody is watching, a style in the seat, flown to its end with every visit watched. */
function flyWatched(seed: number, league: League, style: Style, brains: Brains, tag: string): Season {
  let season = newSeason(seed, { style, league, brains });
  for (let guard = 0; !season.over; guard += 1) {
    if (guard > 60) throw new Error(`${tag}: the season does not end`);
    season = playRound(season, undefined, false, { film: false, brains }).season;
    for (const racer of season.racers) {
      const wrong = wrongWith(racer.garage);
      if (wrong.length > 0) throw new Error(`${tag}, after race ${season.round}, ${racer.id}: ${wrong.join('; ')}`);
    }
  }
  return season;
}

describe('the rivals shop by the copy rule, through the same door', () => {
  const STYLE_IDS = Object.keys(STYLES) as Style[];

  for (const league of LEAGUE_IDS) {
    it(`holds every rival's garage to the rule after every visit of whole ${league} seasons`, () => {
      const seen: Seen = { visits: 0, spares: 0, stars: 0, gifts: 0, paidOut: 0 };
      [1000, 8919, 16838].forEach((seed, i) => {
        const tag = `${league}, seed ${seed}`;
        const season = flyWatched(seed, league, STYLE_IDS[(i * 3 + 1) % STYLE_IDS.length] as Style, watching(stockBrains, seen, tag), tag);
        expect(season.round).toBe(ROUNDS);
        expect(season.league).toBe(league);
      });
      // They did shop, they did hold spares on the bench, and they did make stars of them.
      expect(seen.visits).toBeGreaterThan(3 * 100);
      expect(seen.spares).toBeGreaterThan(0);
      expect(seen.stars).toBeGreaterThan(0);
    }, 120_000);
  }

  it('holds the rivals that shop by the old weights to it too', () => {
    const seen: Seen = { visits: 0, spares: 0, stars: 0, gifts: 0, paidOut: 0 };
    const brains = new Map<Style, Brain>();
    const old: Brains = (racer) => {
      if (racer.style === undefined) return undefined;
      const brain = brains.get(racer.style) ?? stockBrain(racer.style);
      brains.set(racer.style, brain);
      return brain;
    };
    for (const seed of [1000, 8919]) {
      const tag = `old weights, seed ${seed}`;
      const season = flyWatched(seed, 'club', 'allrounder', watching(old, seen, tag), tag);
      expect(season.round).toBe(ROUNDS);
    }
    expect(seen.visits).toBeGreaterThan(2 * 100);
    expect(seen.stars).toBeGreaterThan(0);
  }, 120_000);
});

describe('a part won in the dash is one copy, by the rule', () => {
  /** A person in the seat who shops like a rival, from outside the season: so that they last, and hold things. */
  const visit = (season: Season): Season =>
    season.over
      ? season
      : withPlayerGarage(season, shopAs(playerOf(season).garage, 'racer', season.round, (season.seed ^ 0x51ed) >>> 0));

  it('hands every prize of every dash over as the rule says, to a person and to every rival, and counts what was paid', () => {
    const seen: Seen = { visits: 0, spares: 0, stars: 0, gifts: 0, paidOut: 0 };
    const kinds: Tally = {};
    // A person in the seat for two seasons they last the whole of; a rival's brain there for the rest, so that
    // nobody's being cut ends the season early — the dash is held either way, and handed over from here.
    // The person's seasons are two they last the whole of, one of them a season in which they win a part with a
    // slot free: a rival never has one (none in a hundred prizes), so "onto the ship" is seen only there. Which
    // seasons those are moves when the rivals are retuned — it was 16838 until Club's rivals had favourites, then
    // 80190 and 96028 until there were six factions — and the closing lines of this test say so when it does.
    // With six, and the rivals valuing the six-piece sets, a person shopping as a racer lasts the season in none of
    // the first thirteen and wins a part with a slot free in a season they last in none of the first sixty: the
    // first two that do both were seasons 69 and 72 (547411, 571168). With nine rivals drawn from twelve each season,
    // a racer lasts the season in about one in four, and the first to win a part with a slot free is season 13
    // (103947); season 72 still lasts. With the eight augments of 2026-12-15 season 72 no longer does; 103947 still
    // lasts and wins one, and so does season 34 (270246), the next that both lasts and wins a part with a slot free.
    // With weapons that slow and a Forge and Helix set for every ship (2026-12-15, later), 103947 is cut at race
    // twelve: of the first hundred seasons the racer lasts seventeen, and four of them win a part with a slot free —
    // seasons 38 and 44 (301922, 349436) are the first two. With Tempo's and Vault's sets raised and the Vault works
    // spending, it lasts nineteen and only season 99 (784981) wins one; 38 still lasts. With the Forge set made plating
    // and Rookie retuned, of the first 160 it lasts 37, and seasons 39 and 69 (309841, 547411) are the first two
    // that also win a part with a slot free. With a quarter off every weapon's damage and experience at six credits
    // (2026-12-16), 547411 is cut at race eight; of the first 200 the racer lasts 39, and seasons 29, 81 and 135
    // (230651, 642439, 1070065) are the first three that also win a part with a slot free; 309841 still lasts. With the
    // Missile Rack's damage back up a little and the Bounty Hook quicker, 230651 is cut at race twelve; of the first
    // 183 the racer lasts 49, and seasons 105, 135 and 182 (832495, 1070065, 1442258) are the first three that also
    // win a part with a slot free; 309841 still lasts.
    for (const [seed, person] of [[309841, true], [1070065, true], [1000, false], [8919, false], [24757, false]] as const) {
      const tag = `seed ${seed}`;
      const gifted = new Map<string, Garage>();
      const brains = watching(stockBrains, seen, tag, gifted);
      let season = person ? newSeason(seed, { brains }) : newSeason(seed, { style: 'allrounder', brains });
      for (let guard = 0; !season.over; guard += 1) {
        if (guard > 60) throw new Error(`${tag}: the season does not end`);
        season = playRound(person ? visit(season) : season, undefined, true, { film: false, brains }).season;
        if (dashDue(season)) {
          const before = season;
          const takes = takesOf(finishDash(newDash(season, undefined, { brains })));
          gifted.clear();
          const ended = endStage(season, takes, { brains });
          season = ended.season;
          before.racers.forEach((was, index) => {
            const take = takes.find((t) => t.id === was.id);
            if (was.out || take === undefined) return;
            // A rival's garage as its brain was shown it for the augment; a person's as the season left it.
            const key = `${(before.seed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0}`;
            const now = was.style === undefined ? playerOf(season).garage : gifted.get(key);
            const after = season.racers[index];
            if (now === undefined || after === undefined) throw new Error(`${tag}: ${was.id} was not seen after the dash`);
            const at = `${tag}, after race ${before.round}, ${was.id} took ${take.kind} ${take.part ?? take.amount}`;
            let credits = was.garage.credits;
            let earned = was.ledger.earned;
            if (take.kind === 'credits') {
              credits += take.amount;
              earned += take.amount;
            }
            // A Supply Line held delivers at the stage end too, after the prize: the prize lands by the rule, then a
            // copy of the mod nearest its next star does, and that is all that moves.
            if (was.garage.augments.some((id) => augmentById(id).supply === true)) {
              const prized = take.kind === 'part' ? gain(was.garage, take.part as string) : was.garage;
              const sent = supplyOf(prized);
              expect(samePlaces(now, sent === undefined ? prized : gain(prized, sent)), at).toBe(true);
              if (take.kind === 'part' && ruleSays(was.garage, take.part as string) === undefined) {
                credits += priceOf(take.part as string);
                earned += priceOf(take.part as string);
              }
            } else if (take.kind === 'part') {
              const id = take.part as string;
              expect(take.amount, at).toBe(priceOf(id));
              const lands = ruleSays(was.garage, id);
              seen.gifts += 1;
              kinds[String(lands)] = (kinds[String(lands)] ?? 0) + 1;
              if (lands === undefined) {
                // Nowhere to go: paid out, and money paid is money earned.
                credits += priceOf(id);
                earned += priceOf(id);
                seen.paidOut += 1;
                expect(samePlaces(now, was.garage), at).toBe(true);
              } else {
                expect(wrongLanding(was.garage, now, id, lands), at).toBeUndefined();
              }
            } else {
              expect(samePlaces(now, was.garage), at).toBe(true);
            }
            expect(now.credits, at).toBe(credits);
            // A rival takes its augment on the spot, and money an augment hands over is money earned as well.
            for (const id of after.garage.augments) {
              if (!was.garage.augments.includes(id)) earned += augmentById(id).credits ?? 0;
            }
            expect(after.ledger.earned, at).toBe(earned);
            expect(after.ledger.dashes.at(-1), at).toMatchObject({ kind: take.kind, amount: take.amount });
          });
        }
        if (season.offer !== undefined) season = chooseAugment(season, season.offer[0] as string);
      }
      expect(season.round, tag).toBe(ROUNDS);
    }
    // Parts were won, as new mods and as spares.
    expect(seen.gifts).toBeGreaterThan(20);
    expect(kinds.ship ?? 0).toBeGreaterThan(0);
    expect((kinds.wait ?? 0) + (kinds.star ?? 0)).toBeGreaterThan(0);
  }, 120_000);

  it('pays a copy out when there is nowhere for it, and the ledger says the dash paid it', () => {
    // The first stage of a season, flown to its dash; then the person's garage made full, and full.
    let season = newSeason(77);
    for (let guard = 0; guard < 20 && !dashDue(season); guard += 1) {
      season = playRound(visit(season), undefined, true, { film: false }).season;
    }
    expect(dashDue(season)).toBe(true);
    const ids = PARTS.map((part) => part.id);
    const me = playerOf(season);
    const slots = me.garage.slots;
    const full: Garage = {
      ...me.garage,
      benchSlots: BENCH_START,
      parts: ids.slice(0, slots).map((id) => ({ id, copies: 1 })),
      bench: ids.slice(slots, slots + 1).map((id) => ({ id, copies: 1 })),
      // One short of a star, for as many of the fitted mods as it takes to fill the bench.
      loose: Array.from({ length: BENCH_START - 1 }, (_, i) => ids[Math.floor(i / (KIT - 1))] as string),
    };
    expect(wrongWith(full)).toEqual([]);
    expect(benchUsed(full)).toBe(full.benchSlots);
    const held = withPlayerGarage(season, full);
    const prize = ids[slots + 3] as string;
    expect(landsOn(full, prize)).toBeUndefined();
    const take: DashTake = { id: 'player', kind: 'part', amount: costOf(prize), part: prize, leaf: 0, leftover: false };
    const after = playerOf(endStage(held, [take]).season);
    expect(samePlaces(after.garage, full)).toBe(true);
    expect(after.garage.credits).toBe(full.credits + costOf(prize));
    // "Credits paid to it: races, pacing laps, solo runs, the dash…" — a prize paid out in credits is the dash paying.
    expect(after.ledger.earned).toBe(playerOf(held).ledger.earned + costOf(prize));
    expect(after.ledger.dashes.at(-1)).toMatchObject({ kind: 'part', part: prize });

    // And a copy there is room for is not money, and is not counted as money.
    const spare = ids[0] as string;
    const roomy: Garage = { ...full, loose: full.loose.slice(1) };
    const kept = playerOf(endStage(withPlayerGarage(season, roomy), [{ ...take, part: spare, amount: costOf(spare) }]).season);
    expect(kept.garage.credits).toBe(roomy.credits);
    expect(kept.ledger.earned).toBe(playerOf(held).ledger.earned);
    expect(waitingOf(kept.garage, spare) + (builtOf(kept.garage, spare)?.copies ?? 0)).toBe(
      waitingOf(roomy, spare) + (builtOf(roomy, spare)?.copies ?? 0) + 1,
    );
  }, 60_000);
});
