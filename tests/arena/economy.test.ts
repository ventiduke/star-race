import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/sim/rng';
import { copiesToNext, setsOf, starsOf, statsOf, type Owned } from '../../src/arena/sim/build';
import {
  benchPrice,
  benchUsed,
  buy,
  buyBench,
  buyXp,
  builtOf,
  completes,
  gain,
  gainXp,
  costOf,
  fit,
  garageStats,
  interestOn,
  landsOn,
  newGarage,
  payoutFor,
  reroll,
  rollShop,
  sell,
  sellBench,
  sellLoose,
  sellValue,
  sellsFor,
  slotWouldCount,
  stow,
  takeAugment,
  takesMod,
  unlockBench,
  unlockSlot,
  waitingOf,
  whyNot,
  xpNeeded,
  type Garage,
} from '../../src/arena/sim/garage';
import { partText } from '../../src/arena/sim/describe';
import { CLASSES, FACTIONS, PARTS, partById, type StatKey } from '../../src/arena/sim/parts';
import {
  FIELD,
  BASE_HULL,
  BASE_INCOME,
  BENCH_COST,
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  INTEREST_MOST,
  INTEREST_PER,
  KIT,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  SELL_LOSS,
  FACTION_SETS,
  SHOP_ODDS,
  SHOP_SIZE,
  XP_BUY,
  XP_COST,
  XP_FOR,
  START_CREDITS,
  START_SLOTS,
  TIER_COST,
} from '../../src/arena/sim/tuning';

/**
 * The shop is where the decisions are, so its rules are pinned exactly: what a
 * thing costs, what it gives back, and every reason a purchase can be refused.
 */

const STAT_KEYS: readonly StatKey[] = ['speed', 'accel', 'grip', 'hull', 'shield', 'reactor'];
const rich = (garage: Garage, credits = 99): Garage => ({ ...garage, credits });
const offering = (garage: Garage, ...ids: string[]): Garage => ({ ...garage, shop: ids });
/** A mod at one, two or three stars: one copy, and `KIT` spares for each star after. */
const mod = (id: string, stars = 1): Owned => ({ id, copies: COPIES_FOR[stars - 1] as number });

describe('the catalogue', () => {
  it('has six parts in each of six classes, every one with something to say', () => {
    const byClass = new Map<string, number>();
    for (const part of PARTS) {
      byClass.set(part.cls, (byClass.get(part.cls) ?? 0) + 1);
      expect(partText(part, 1).length).toBeGreaterThan(5);
      expect(Object.keys(part.gives).length > 0 || part.ability !== undefined).toBe(true);
    }
    expect([...byClass.values()]).toEqual([6, 6, 6, 6, 6, 6]);
    expect(new Set(PARTS.map((part) => part.id)).size).toBe(PARTS.length);
  });

  it('never makes a part worse at more stars', () => {
    for (const part of PARTS) {
      for (const values of STAT_KEYS.map((key) => part.gives[key]).filter((v) => v !== undefined)) {
        expect(values[1]).toBeGreaterThan(values[0]);
        expect(values[2]).toBeGreaterThan(values[1]);
      }
      if (part.ability !== undefined) {
        expect(part.ability.power[2]).toBeGreaterThan(part.ability.power[0]);
      }
    }
  });

  it('has shop odds that add up for every size of ship', () => {
    for (let slots = START_SLOTS; slots <= MOST_SLOTS; slots += 1) {
      const odds = SHOP_ODDS[slots];
      expect(odds).toBeDefined();
      expect((odds?.[0] ?? 0) + (odds?.[1] ?? 0) + (odds?.[2] ?? 0)).toBeCloseTo(1, 6);
    }
  });
});

describe('stars and sets', () => {
  it('is a mod at one copy, two stars with three spares in it and three stars with six', () => {
    expect(KIT).toBe(3);
    expect(COPIES_FOR).toEqual([1, 1 + KIT, 1 + 2 * KIT]);
    expect([1, 3, 4, 6, 7, 12].map(starsOf)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(COPIES_FOR.map(copiesToNext)).toEqual([KIT, KIT, 0]);
  });

  it('adds up what is fitted, at the star it is at', () => {
    const stats = statsOf([
      mod('ion-thruster', 2),
      mod('hull-plating'),
    ]);
    expect(stats.speed).toBe(partById('ion-thruster').gives.speed?.[1]);
    expect(stats.hull).toBe(BASE_HULL + (partById('hull-plating').gives.hull?.[0] ?? 0));
  });

  it('pays nothing for four of a type: a set is a faction, and a faction is one of each', () => {
    // Four drives used to be a set. They are four parts, and what they add up to is the four parts.
    const drives = ['ion-thruster', 'torque-coil', 'afterburner', 'fusion-drive'];
    const four = statsOf(drives.map((id) => ({ id, copies: 1 })));
    const raw = drives.reduce((sum, id) => sum + (partById(id).gives.speed?.[0] ?? 0), 0);
    expect(four.speed).toBe(raw);
    expect(four.types.drive).toBe(4);
    // One from each of four factions: no faction has two.
    expect(four.leagues.every((league) => league.count <= 1 && league.level === 0)).toBe(true);
    expect(four.leagues.filter((league) => league.count === 1)).toHaveLength(4);
  });

  it('builds every faction out of one part of each type', () => {
    for (const faction of FACTIONS) {
      const mine = PARTS.filter((part) => part.faction === faction);
      expect(mine.map((part) => part.cls).sort()).toEqual([...CLASSES].sort());
    }
  });

  it('pays a faction at two and at four, and the four replaces the two', () => {
    // Aegis: a drive, a wing, armour and a weapon.
    const aegis = ['ion-thruster', 'winglets', 'shield-cell', 'emp'];
    const one = statsOf([{ id: aegis[2] as string, copies: 1 }]);
    const two = statsOf(aegis.slice(1, 3).map((id) => ({ id, copies: 1 })));
    expect(two.shield - one.shield).toBe(FACTION_SETS.aegis[0].shield);
    const four = statsOf(aegis.map((id) => ({ id, copies: 1 })));
    expect(four.shield - one.shield).toBe(FACTION_SETS.aegis[1].shield);
    expect(four.shieldPace).toBe(FACTION_SETS.aegis[1].shieldPace);
    expect(Object.values(four.types).filter((n) => n > 0)).toHaveLength(4);
    // Stars are not parts: nine copies of one part is one part toward its set.
    expect(setsOf([{ id: 'ion-thruster', copies: 9 }]).leagues.find((l) => l.key === 'aegis')?.count).toBe(1);
  });

  it('lets the best steadying part win rather than stacking them to zero', () => {
    expect(statsOf([{ id: 'gyro', copies: 1 }]).steady).toBe(0.5);
    expect(statsOf([]).steady).toBe(1);
  });
});

describe('one copy is a mod, and a star takes three spares', () => {
  it('fits the first copy of a part at once, into the first free slot, and it races', () => {
    const garage = offering(newGarage(1), 'winglets', 'ion-thruster');
    expect(landsOn(garage, 'winglets')).toBe('ship');
    expect(completes(garage, 'winglets')).toBe(false);
    const one = buy(garage, 0);
    expect(one.credits).toBe(garage.credits - TIER_COST[0]);
    expect(one.parts).toEqual([mod('winglets')]);
    expect(one.parts[0]?.copies).toBe(1);
    expect(one.bench).toEqual([]);
    expect(one.loose).toEqual([]);
    expect(benchUsed(one)).toBe(0);
    expect(one.shop[0]).toBeNull();
    expect(whyNot(one, 0)).toBe('Sold');
    // Bought, and the ship is better for it in the same breath.
    expect(garageStats(one).grip).toBeGreaterThan(garageStats(garage).grip);
    // The next new thing takes the next free slot.
    const two = buy(one, 1);
    expect(two.parts).toEqual([mod('winglets'), mod('ion-thruster')]);
    expect(builtOf(two, 'ion-thruster')).toEqual(mod('ion-thruster'));
  });

  it('sends a new mod to the bench when every slot is taken, and refuses it when the bench is full too', () => {
    const full: Garage = { ...rich(newGarage(1)), parts: [mod('winglets'), mod('ion-thruster'), mod('hull-plating')] };
    expect(full.parts).toHaveLength(full.slots);
    const garage = offering(full, 'gyro');
    expect(landsOn(garage, 'gyro')).toBe('bench');
    const benched = buy(garage, 0);
    expect(benched.parts).toEqual(garage.parts);
    expect(benched.bench).toEqual([mod('gyro')]);
    expect(benchUsed(benched)).toBe(1);
    // On the bench it does nothing.
    expect(garageStats(benched)).toEqual(garageStats(garage));

    const crowded = offering({ ...full, bench: Array.from({ length: BENCH_START }, () => mod('capacitor')) }, 'gyro');
    expect(benchUsed(crowded)).toBe(crowded.benchSlots);
    expect(landsOn(crowded, 'gyro')).toBeUndefined();
    expect(whyNot(crowded, 0)).toMatch(/bench is full/i);
    expect(buy(crowded, 0)).toBe(crowded);
  });

  it('holds a copy of a mod already owned as a spare: a place on the bench each, and nothing else', () => {
    const garage = offering({ ...rich(newGarage(1)), parts: [mod('gyro')] }, 'gyro', 'gyro');
    expect(landsOn(garage, 'gyro')).toBe('wait');
    const one = buy(garage, 0);
    expect(one.parts).toEqual([mod('gyro')]);
    expect(one.loose).toEqual(['gyro']);
    expect(waitingOf(one, 'gyro')).toBe(1);
    expect(benchUsed(one)).toBe(1);
    expect(garageStats(one)).toEqual(garageStats(garage));
    const two = buy(one, 1);
    expect(two.loose).toEqual(['gyro', 'gyro']);
    expect(waitingOf(two, 'gyro')).toBe(KIT - 1);
    // An upgrade in progress holds two places: that is what the bench is for.
    expect(benchUsed(two)).toBe(2);
    expect(two.parts).toEqual([mod('gyro')]);
    expect(garageStats(two)).toEqual(garageStats(garage));
    expect(completes(two, 'gyro')).toBe(true);
    expect(landsOn(two, 'gyro')).toBe('star');
  });

  it('refuses a spare the bench has no room for — unless it is the one that adds the star', () => {
    const base: Garage = { ...rich(newGarage(1)), parts: [mod('gyro'), mod('emp')] };
    const crowded = offering(
      { ...base, bench: [mod('capacitor'), mod('winglets')], loose: ['gyro', 'gyro', 'emp'] },
      'emp',
      'gyro',
      'tow-scoop',
    );
    expect(benchUsed(crowded)).toBe(crowded.benchSlots);
    // A second spare wants a place as much as a first does.
    expect(landsOn(crowded, 'emp')).toBeUndefined();
    expect(whyNot(crowded, 0)).toMatch(/bench is full/i);
    expect(buy(crowded, 0)).toBe(crowded);
    // The third takes no place: it gives two back.
    expect(whyNot(crowded, 1)).toBeUndefined();
    const starred = buy(crowded, 1);
    expect(starred.parts[0]).toEqual(mod('gyro', 2));
    expect(starred.loose).toEqual(['emp']);
    expect(benchUsed(starred)).toBe(crowded.benchSlots - 2);
    // Something new still has a slot to go to, whatever the bench holds.
    expect(landsOn(crowded, 'tow-scoop')).toBe('ship');
    expect(buy(crowded, 2).parts.map((p) => p.id)).toEqual(['gyro', 'emp', 'tow-scoop']);
  });

  it('folds the third spare into the mod wherever it is, and COPIES_FOR[2] copies in all make three stars', () => {
    const total = COPIES_FOR[2];
    let garage = offering(rich(newGarage(1)), ...Array.from({ length: total + 1 }, () => 'gyro'));
    for (let i = 0; i < total; i += 1) {
      expect(whyNot(garage, i)).toBeUndefined();
      garage = buy(garage, i);
      const spares = i % KIT;
      expect(garage.parts).toEqual([{ id: 'gyro', copies: 1 + i - spares }]);
      expect(waitingOf(garage, 'gyro')).toBe(spares);
    }
    expect(garage.parts).toEqual([mod('gyro', 3)]);
    expect(garage.loose).toEqual([]);
    expect(garage.credits).toBe(99 - total * costOf('gyro'));
    // And that is as far as it goes.
    expect(whyNot(garage, total)).toMatch(/three stars/i);
    expect(landsOn(garage, 'gyro')).toBeUndefined();
    expect(buy(garage, total)).toBe(garage);

    // A mod on the bench earns its star there.
    let benched = offering({ ...rich(newGarage(1)), bench: [mod('gyro')], loose: ['gyro', 'gyro'] }, 'gyro');
    benched = buy(benched, 0);
    expect(benched.bench).toEqual([mod('gyro', 2)]);
    expect(benched.parts).toEqual([]);
    expect(benchUsed(benched)).toBe(1);
  });

  it('keeps the spares that are alike together', () => {
    let garage = offering({ ...rich(newGarage(1)), parts: [mod('gyro'), mod('emp')] }, 'gyro', 'emp', 'gyro');
    garage = buy(buy(buy(garage, 0), 1), 2);
    expect(garage.loose).toEqual(['gyro', 'gyro', 'emp']);
  });

  it('sells a waiting spare for what it cost, and a mod for all its copies less a little', () => {
    const garage = offering({ ...rich(newGarage(1)), parts: [mod('gyro')] }, 'gyro');
    const one = buy(garage, 0);
    const back = sellLoose(one, 0);
    expect(back.loose).toEqual([]);
    expect(back.credits).toBe(garage.credits);
    expect(sellLoose(one, 5)).toBe(one);
    expect(sellValue(mod('gyro'))).toBe(costOf('gyro') - SELL_LOSS);
    expect(sellValue(mod('gyro', 2))).toBe(COPIES_FOR[1] * costOf('gyro') - SELL_LOSS);
    expect(sellValue(mod('gyro', 3))).toBe(COPIES_FOR[2] * costOf('gyro') - SELL_LOSS);
  });

  it('sells a mod\'s waiting spares with it, each for what it cost: a spare is a spare of something', () => {
    const garage: Garage = { ...rich(newGarage(1)), parts: [mod('gyro', 2), mod('emp')], loose: ['gyro', 'gyro', 'emp'] };
    expect(sellsFor(garage, mod('gyro', 2))).toBe(sellValue(mod('gyro', 2)) + 2 * costOf('gyro'));
    const gone = sell(garage, 0);
    expect(gone.parts).toEqual([mod('emp')]);
    expect(gone.loose).toEqual(['emp']);
    expect(gone.credits).toBe(garage.credits + sellsFor(garage, mod('gyro', 2)));
    // Off the bench the same.
    const benched: Garage = { ...rich(newGarage(1)), bench: [mod('gyro')], loose: ['gyro'] };
    const sold = sellBench(benched, 0);
    expect(sold.bench).toEqual([]);
    expect(sold.loose).toEqual([]);
    expect(sold.credits).toBe(benched.credits + sellValue(mod('gyro')) + costOf('gyro'));
    // Nothing is made by buying and selling: a copy bought and sold as a mod is a credit lost.
    expect(sellValue(mod('gyro'))).toBeLessThan(costOf('gyro'));
  });

  it('gives a copy by the same rule: it fits, or waits as a spare, or adds the star, or is paid in credits', () => {
    const empty = newGarage(1);
    // A new mod, auto-fitted.
    const fitted = gain(empty, 'fusion-drive');
    expect(fitted.parts).toEqual([mod('fusion-drive')]);
    expect(fitted.credits).toBe(empty.credits);
    expect(takesMod(empty, 'fusion-drive')).toBe(true);
    // A spare of a mod already had: it waits.
    const spare = gain(fitted, 'fusion-drive');
    expect(spare.parts).toEqual([mod('fusion-drive')]);
    expect(spare.loose).toEqual(['fusion-drive']);
    // The one that makes three adds the star.
    const starred = gain(gain(spare, 'fusion-drive'), 'fusion-drive');
    expect(starred.parts).toEqual([mod('fusion-drive', 2)]);
    expect(starred.loose).toEqual([]);
    // A full ship: the bench.
    const full: Garage = { ...empty, parts: [mod('winglets'), mod('gyro'), mod('air-brake')] };
    expect(gain(full, 'fusion-drive').bench).toEqual([mod('fusion-drive')]);
    // No room anywhere: what one copy costs, in credits.
    const packed: Garage = { ...full, bench: Array.from({ length: BENCH_START }, () => mod('capacitor')) };
    expect(takesMod(packed, 'fusion-drive')).toBe(false);
    expect(gain(packed, 'fusion-drive')).toEqual({ ...packed, credits: packed.credits + costOf('fusion-drive') });
    // Every star already: the same.
    const done: Garage = { ...empty, parts: [mod('fusion-drive', 3)] };
    expect(takesMod(done, 'fusion-drive')).toBe(false);
    expect(gain(done, 'fusion-drive')).toEqual({ ...done, credits: done.credits + costOf('fusion-drive') });
    // The spare that adds a star needs no place, given as bought.
    const tight: Garage = { ...packed, parts: [mod('winglets'), mod('gyro'), mod('air-brake')], bench: [mod('capacitor'), mod('emp'), mod('jammer')], loose: ['gyro', 'gyro'] };
    expect(benchUsed(tight)).toBe(tight.benchSlots);
    expect(gain(tight, 'gyro').parts[1]).toEqual(mod('gyro', 2));
  });
});

describe('the bench', () => {
  /** A full ship of three, with one more mod built and on the bench. */
  const full = (): Garage => ({
    ...rich(newGarage(1)),
    parts: [mod('winglets'), mod('ion-thruster'), mod('hull-plating')],
    bench: [mod('gyro')],
  });

  it('holds what is built and not fitted, and none of it races', () => {
    const garage = full();
    expect(garage.bench.map((p) => p.id)).toEqual(['gyro']);
    // The Gyro steadies a ship. On the bench it steadies nothing.
    expect(garageStats(garage).steady).toBe(1);
    expect(garageStats(garage).types.aero).toBe(1);
  });

  it('swaps a benched mod with a fitted one, and nothing is lost', () => {
    const garage = full();
    const swapped = fit(garage, 0, 1);
    expect(swapped.parts.map((p) => p.id)).toEqual(['winglets', 'gyro', 'hull-plating']);
    expect(swapped.bench.map((p) => p.id)).toEqual(['ion-thruster']);
    expect(swapped.credits).toBe(garage.credits);
    expect(garageStats(swapped).steady).toBe(0.5);
  });

  it('fits into a free slot when there is one, and stays put when there is not', () => {
    const garage = full();
    expect(fit(garage, 0)).toBe(garage);
    const roomy = fit({ ...garage, slots: garage.slots + 1 }, 0);
    expect(roomy.parts.map((p) => p.id)).toContain('gyro');
    expect(roomy.bench).toHaveLength(0);
  });

  it('takes a mod off the ship onto the bench, until the bench is full — of mods or of spares', () => {
    const garage = full();
    const stowed = stow(garage, 0);
    expect(stowed.parts.map((p) => p.id)).toEqual(['ion-thruster', 'hull-plating']);
    expect(stowed.bench.map((p) => p.id)).toEqual(['gyro', 'winglets']);
    const crowded: Garage = { ...garage, loose: Array.from({ length: BENCH_START - 1 }, (_, i) => (i < 2 ? 'gyro' : 'winglets')) };
    expect(benchUsed(crowded)).toBe(BENCH_START);
    expect(stow(crowded, 0)).toBe(crowded);
    // A longer bench has room again.
    expect(benchUsed(stow({ ...crowded, benchSlots: BENCH_START + 1 }, 0))).toBe(BENCH_START + 1);
  });

  it('sells off the bench for what a fitted mod would fetch', () => {
    const garage = full();
    const sold = sellBench(garage, 0);
    expect(sold.bench).toHaveLength(0);
    expect(sold.credits).toBe(garage.credits + costOf('gyro') - SELL_LOSS);
    expect(sellBench(garage, 5)).toBe(garage);
  });
});

describe('the garage', () => {
  it('opens with credits, three slots, nothing on the bench and a full shop, the same for the same seed', () => {
    const garage = newGarage(5);
    expect(garage.credits).toBe(START_CREDITS);
    expect(garage.slots).toBe(START_SLOTS);
    expect(garage.loose).toEqual([]);
    expect(garage.bench).toEqual([]);
    expect(garage.shop).toHaveLength(SHOP_SIZE);
    expect(newGarage(5).shop).toEqual(garage.shop);
  });

  it('refuses what it cannot afford and changes nothing', () => {
    const garage = offering({ ...newGarage(1), credits: (TIER_COST[0] as number) - 1 }, 'winglets');
    expect(whyNot(garage, 0)).toMatch(/credits/i);
    expect(buy(garage, 0)).toBe(garage);
  });

  it('gives back what a mod cost, less a little, and frees the slot', () => {
    const garage: Garage = { ...rich(newGarage(1)), parts: [mod('gyro', 2)] };
    const sold = sell(garage, 0);
    expect(sold.parts).toHaveLength(0);
    expect(sold.credits).toBe(garage.credits + COPIES_FOR[1] * costOf('gyro') - SELL_LOSS);
  });

  it('has nine slots to grow into, each level dearer than the last', () => {
    expect(MOST_SLOTS).toBe(9);
    // As many levels as there are things to unlock: six slots, three bench places.
    expect(XP_FOR).toHaveLength(MOST_SLOTS - START_SLOTS + (BENCH_MOST - BENCH_START));
    for (let i = 1; i < XP_FOR.length; i += 1) expect(XP_FOR[i] as number).toBeGreaterThan(XP_FOR[i - 1] as number);
  });

  it('turns experience into levels, and a level into one thing unlocked', () => {
    let garage = newGarage(1);
    expect([garage.xp, garage.level, garage.unlocks]).toEqual([0, 0, 0]);
    expect(xpNeeded(garage)).toBe(XP_FOR[0]);
    garage = gainXp(garage, XP_FOR[0] - 1);
    expect([garage.xp, garage.level, garage.unlocks]).toEqual([XP_FOR[0] - 1, 0, 0]);
    // One more is the level, and what was over carries on toward the next.
    garage = gainXp(garage, 2);
    expect([garage.xp, garage.level, garage.unlocks]).toEqual([1, 1, 1]);
    expect(xpNeeded(garage)).toBe(XP_FOR[1]);
    // A level is a slot or a bench place, and it is spent on one of them.
    const bigger = unlockSlot(garage);
    expect([bigger.slots, bigger.benchSlots, bigger.unlocks]).toEqual([START_SLOTS + 1, BENCH_START, 0]);
    const longer = unlockBench(garage);
    expect([longer.slots, longer.benchSlots, longer.unlocks]).toEqual([START_SLOTS, BENCH_START + 1, 0]);
    // With nothing to spend, nothing is unlocked.
    expect(unlockSlot(bigger)).toBe(bigger);
    expect(unlockBench(bigger)).toBe(bigger);
    // Enough at once is more than one level.
    const leap = gainXp(newGarage(1), XP_FOR[0] + XP_FOR[1]);
    expect([leap.level, leap.unlocks, leap.xp]).toEqual([2, 2, 0]);
  });

  it('sells experience, and never a ship slot', () => {
    const garage = rich(newGarage(1));
    const bought = buyXp(garage);
    expect(bought.credits).toBe(garage.credits - XP_COST);
    expect(bought.xp + bought.level * XP_FOR[0]).toBe(XP_BUY);
    expect(bought.slots).toBe(START_SLOTS);
    expect(buyXp({ ...garage, credits: XP_COST - 1 })).toEqual({ ...garage, credits: XP_COST - 1 });
  });

  it('stops counting when there is nothing left to unlock', () => {
    // Every slot and every bench place there is.
    let garage = rich(newGarage(1));
    const all = MOST_SLOTS - START_SLOTS + (BENCH_MOST - BENCH_START);
    for (let i = 0; i < all; i += 1) {
      garage = gainXp(garage, 999);
      garage = unlockSlot(garage);
      garage = unlockBench(garage);
    }
    expect(garage.slots).toBe(MOST_SLOTS);
    expect(garage.benchSlots).toBe(BENCH_MOST);
    expect(garage.unlocks).toBe(0);
    expect(xpNeeded(garage)).toBeUndefined();
    expect(buyXp(garage)).toBe(garage);
    expect(gainXp(garage, 50).level).toBe(garage.level);
    // One level from the end, a level waiting to be spent is the end: no more can be earned.
    const waiting = gainXp({ ...garage, slots: MOST_SLOTS - 1 }, 999);
    expect(waiting.unlocks).toBe(1);
    expect(xpNeeded(waiting)).toBeUndefined();
  });

  it('never leaves a level, or experience, with nothing to spend it on', () => {
    const full = { ...rich(newGarage(1)), slots: MOST_SLOTS, benchSlots: BENCH_MOST - 1, level: 8 };
    // The last place on the bench, and a level waiting that could only ever be that place: the level pays for it.
    const waiting: Garage = { ...full, unlocks: 1 };
    expect(benchPrice(waiting)).toBe(0);
    const bought = buyBench(waiting);
    expect(bought.benchSlots).toBe(BENCH_MOST);
    expect(bought.unlocks).toBe(0);
    expect(bought.credits).toBe(waiting.credits);
    // The same place bought with part of a level earned toward it: the experience has nowhere to go, and goes.
    const partWay: Garage = { ...full, xp: 3 };
    expect(xpNeeded(partWay)).toBeDefined();
    const paid = buyBench(partWay);
    expect(paid.benchSlots).toBe(BENCH_MOST);
    expect(paid.credits).toBe(partWay.credits - (benchPrice(partWay) ?? 0));
    expect(paid.xp).toBe(0);
    expect(xpNeeded(paid)).toBeUndefined();
    // A slot given outright — the Extra Bay — when the level waiting was going to be that slot.
    const lastSlot: Garage = { ...rich(newGarage(1)), slots: MOST_SLOTS - 1, benchSlots: BENCH_MOST, level: 8, unlocks: 1, xp: 0 };
    const given = takeAugment(lastSlot, 'extra-bay');
    expect(given.slots).toBe(MOST_SLOTS);
    expect(given.unlocks).toBe(0);
    // Which is why it is not offered one: the slot is already as good as its own.
    expect(slotWouldCount(lastSlot)).toBe(false);
    expect(slotWouldCount({ ...lastSlot, unlocks: 0 })).toBe(true);
    expect(slotWouldCount({ ...lastSlot, benchSlots: BENCH_MOST - 1 })).toBe(true);
    expect(slotWouldCount({ ...lastSlot, slots: MOST_SLOTS, unlocks: 0 })).toBe(false);
  });

  it('starts the bench at five places, and sells the sixth', () => {
    let garage = rich(newGarage(1));
    expect(garage.benchSlots).toBe(BENCH_START);
    expect(BENCH_START).toBe(5);
    expect(BENCH_MOST).toBe(6);
    expect(BENCH_COST).toEqual([3]);
    for (const price of BENCH_COST) {
      expect(benchPrice(garage)).toBe(price);
      const before = garage.credits;
      garage = buyBench(garage);
      expect(garage.credits).toBe(before - price);
    }
    expect(garage.benchSlots).toBe(BENCH_MOST);
    expect(benchPrice(garage)).toBeUndefined();
    expect(buyBench(garage)).toBe(garage);
    // A bought place is one a level can no longer unlock.
    expect(unlockBench({ ...garage, unlocks: 1 })).toEqual({ ...garage, unlocks: 1 });
  });

  it('deals a different shop on every reroll, for a credit, and a free one when told', () => {
    const garage = newGarage(3);
    const once = reroll(garage, 3);
    const twice = reroll(once, 3);
    expect(once.credits).toBe(garage.credits - REROLL_COST);
    expect(twice.shop).not.toEqual(once.shop);
    expect(reroll(garage, 3, true).credits).toBe(garage.credits);
    expect(reroll({ ...garage, credits: 0 }, 3)).toEqual({ ...garage, credits: 0 });
  });

  it('never deals a copy of a mod that already has three stars', () => {
    const maxed: Garage = { ...rich(newGarage(1)), slots: MOST_SLOTS, parts: [mod('ion-thruster', 3)], bench: [mod('winglets', 3)] };
    const plain: Garage = { ...maxed, parts: [mod('ion-thruster', 2)], bench: [mod('winglets', 1)] };
    let dealt = 0;
    let would = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const shop = reroll(maxed, seed, true).shop;
      expect(shop).toHaveLength(SHOP_SIZE);
      expect(shop.every((id) => id !== null)).toBe(true);
      dealt += shop.filter((id) => id === 'ion-thruster' || id === 'winglets').length;
      // The same garage a star short is dealt them: there is something to leave out.
      would += reroll(plain, seed, true).shop.filter((id) => id === 'ion-thruster' || id === 'winglets').length;
    }
    expect(would).toBeGreaterThan(20);
    expect(dealt).toBe(0);
  });

  it('deals the shop it always did to a garage with nothing at three stars', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const garage: Garage = { ...rich(newGarage(seed)), slots: 7, parts: [mod('ion-thruster', 2), mod('emp', 1)] };
      // Leaving nothing out is leaving the deal alone: the same offers, from the same dice, in the same order.
      expect(reroll(garage, seed).shop).toEqual(rollShop(7, makeRng(seed).fork(garage.rolls)));
    }
  });

  it('still fills the window when a whole tier is at three stars', () => {
    const everyFirst = PARTS.filter((part) => part.tier === 1).map((part) => mod(part.id, 3));
    const garage: Garage = { ...rich(newGarage(1)), slots: START_SLOTS, parts: everyFirst };
    const shop = reroll(garage, 5, true).shop;
    expect(shop).toHaveLength(SHOP_SIZE);
    for (const id of shop) expect(everyFirst.some((owned) => owned.id === id)).toBe(false);
  });

  it('pays interest on what is banked, to a cap', () => {
    expect(interestOn(0)).toBe(0);
    expect(interestOn(INTEREST_PER - 1)).toBe(0);
    expect(interestOn(INTEREST_PER)).toBe(1);
    expect(interestOn(INTEREST_PER * 99)).toBe(INTEREST_MOST);
  });

  it('pays a race: the base, the place, the interest and any salvage', () => {
    const garage: Garage = { ...newGarage(1), credits: INTEREST_PER * 2, parts: [{ id: 'salvage-rig', copies: 1 }] };
    const first = payoutFor(garage, 1);
    expect(first).toMatchObject({
      base: BASE_INCOME,
      place: PLACE_INCOME[0],
      interest: 2,
      salvage: 1,
      road: 0,
      total: BASE_INCOME + PLACE_INCOME[0] + 3,
    });
    expect(payoutFor(garage, 6).place).toBe(0);
    // And whatever was picked up on the road, on top.
    const off = payoutFor(garage, 1, 3);
    expect(off.road).toBe(3);
    expect(off.total).toBe(first.total + 3);
  });

  it('itemises what it paid, each line named for what paid it, and the lines add up', () => {
    const rig: Garage = { ...newGarage(1), credits: INTEREST_PER * 2, parts: [{ id: 'salvage-rig', copies: 3 }] };
    const sponsored = takeAugment({ ...newGarage(1), credits: INTEREST_PER * 2 }, 'sponsor');
    const both = takeAugment(rig, 'sponsor');
    const kinds = (garage: Garage, place = 1, road = 0): string[] => payoutFor(garage, place, road).lines.map((line) => line.kind);
    const sum = (garage: Garage, place = 1, road = 0): number =>
      payoutFor(garage, place, road).lines.reduce((total, line) => total + line.amount, 0);

    expect(kinds(rig, 1, 3)).toEqual(['race', 'place', 'interest', 'salvage', 'road']);
    // A Sponsor is not salvage: a ship with no Salvage Rig is not told it has one.
    expect(kinds(sponsored)).toEqual(['race', 'place', 'interest', 'augment']);
    expect(payoutFor(sponsored, 1).lines.find((line) => line.kind === 'augment')).toMatchObject({ label: 'Sponsor', amount: 2 });
    expect(payoutFor(both, 1).lines.find((line) => line.kind === 'salvage')).toMatchObject({ label: 'Salvage Rig', amount: 1 });
    // Nothing at nought is a line: last place is paid no prize, and a poor racer no interest.
    expect(kinds({ ...newGarage(1), credits: 0 }, FIELD)).toEqual(['race']);
    for (const garage of [rig, sponsored, both]) {
      for (const place of [1, 4, FIELD]) expect(sum(garage, place, 2)).toBe(payoutFor(garage, place, 2).total);
    }
    // The old fields are as they were: `salvage` is still everything that pays after a race.
    expect(payoutFor(both, 1).salvage).toBe(3);
  });
});
