import { describe, expect, it } from 'vitest';
import { copiesToNext, setsOf, starsOf, statsOf } from '../../src/arena/sim/build';
import {
  addSlot,
  buy,
  costOf,
  interestOn,
  newGarage,
  payoutFor,
  reroll,
  sell,
  sellValue,
  slotPrice,
  whyNot,
  type Garage,
} from '../../src/arena/sim/garage';
import { PARTS, partById } from '../../src/arena/sim/parts';
import {
  BASE_HULL,
  BASE_INCOME,
  INTEREST_MOST,
  INTEREST_PER,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  SELL_LOSS,
  SETS,
  SHOP_ODDS,
  SHOP_SIZE,
  SLOT_COST,
  START_CREDITS,
  START_SLOTS,
  TIER_COST,
} from '../../src/arena/sim/tuning';

/**
 * The shop is where the decisions are, so its rules are pinned exactly: what a
 * thing costs, what it gives back, and every reason a purchase can be refused.
 */

const rich = (garage: Garage, credits = 99): Garage => ({ ...garage, credits });
const offering = (garage: Garage, ...ids: string[]): Garage => ({ ...garage, shop: ids });

describe('the catalogue', () => {
  it('has four parts in each of five classes, every one with something to say', () => {
    const byClass = new Map<string, number>();
    for (const part of PARTS) {
      byClass.set(part.cls, (byClass.get(part.cls) ?? 0) + 1);
      expect(part.blurb.length).toBeGreaterThan(5);
      expect(part.stats !== undefined || part.ability !== undefined || part.passive !== undefined).toBe(true);
    }
    expect([...byClass.values()]).toEqual([4, 4, 4, 4, 4]);
    expect(new Set(PARTS.map((part) => part.id)).size).toBe(PARTS.length);
  });

  it('never makes a part worse at more stars', () => {
    for (const part of PARTS) {
      for (const values of Object.values(part.stats ?? {})) {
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
  it('takes three copies for two stars and nine for three', () => {
    expect([1, 2, 3, 8, 9, 12].map(starsOf)).toEqual([1, 1, 2, 2, 3, 3]);
    expect([1, 2, 3, 8, 9].map(copiesToNext)).toEqual([2, 1, 6, 1, 0]);
  });

  it('adds up what is fitted, at the star it is at', () => {
    const stats = statsOf([
      { id: 'ion-thruster', copies: 3 },
      { id: 'hull-plating', copies: 1 },
    ]);
    expect(stats.speed).toBe(partById('ion-thruster').stats?.speed?.[1]);
    expect(stats.hull).toBe(BASE_HULL + (partById('hull-plating').stats?.hull?.[0] ?? 0));
  });

  it('pays a set at two and at four, and the four replaces the two', () => {
    const two = statsOf([{ id: 'ion-thruster', copies: 1 }, { id: 'torque-coil', copies: 1 }]);
    const one = statsOf([{ id: 'ion-thruster', copies: 1 }]);
    expect(two.speed - one.speed).toBe(SETS.drive[0].speed);

    const four = statsOf(
      ['ion-thruster', 'torque-coil', 'afterburner', 'fusion-drive'].map((id) => ({ id, copies: 1 })),
    );
    const raw = ['ion-thruster', 'afterburner', 'fusion-drive'].reduce(
      (sum, id) => sum + (partById(id).stats?.speed?.[0] ?? 0),
      0,
    );
    expect(four.speed).toBe(raw + SETS.drive[1].speed);
    expect(setsOf([{ id: 'ion-thruster', copies: 9 }]).sets.find((s) => s.key === 'drive')?.count).toBe(1);
  });

  it('lets the best steadying part win rather than stacking them to zero', () => {
    expect(statsOf([{ id: 'gyro', copies: 1 }]).steady).toBe(0.5);
    expect(statsOf([]).steady).toBe(1);
  });
});

describe('the garage', () => {
  it('opens with credits, three slots and a full shop, the same for the same seed', () => {
    const garage = newGarage(5);
    expect(garage.credits).toBe(START_CREDITS);
    expect(garage.slots).toBe(START_SLOTS);
    expect(garage.shop).toHaveLength(SHOP_SIZE);
    expect(newGarage(5).shop).toEqual(garage.shop);
  });

  it('buys a part into a free slot and takes it off the shelf', () => {
    const garage = offering(newGarage(1), 'winglets', 'winglets');
    const after = buy(garage, 0);
    expect(after.credits).toBe(garage.credits - TIER_COST[0]);
    expect(after.parts).toEqual([{ id: 'winglets', copies: 1 }]);
    expect(after.shop[0]).toBeNull();
    expect(whyNot(after, 0)).toBe('Sold');
  });

  it('puts a copy of a part already aboard onto that part, even with no slot free', () => {
    let garage = offering(rich(newGarage(1)), 'winglets', 'ion-thruster', 'hull-plating', 'winglets', 'gyro');
    garage = buy(buy(buy(garage, 0), 1), 2);
    expect(garage.parts).toHaveLength(START_SLOTS);
    expect(whyNot(garage, 4)).toMatch(/slot/i);
    expect(whyNot(garage, 3)).toBeUndefined();
    const stacked = buy(garage, 3);
    expect(stacked.parts.find((p) => p.id === 'winglets')?.copies).toBe(2);
    expect(stacked.parts).toHaveLength(START_SLOTS);
  });

  it('refuses what it cannot afford and changes nothing', () => {
    const garage = offering({ ...newGarage(1), credits: 1 }, 'winglets');
    expect(whyNot(garage, 0)).toMatch(/credits/i);
    expect(buy(garage, 0)).toBe(garage);
  });

  it('gives back what was paid, less a little, and frees the slot', () => {
    let garage = offering(rich(newGarage(1)), 'gyro', 'gyro');
    garage = buy(buy(garage, 0), 1);
    const owned = garage.parts[0];
    expect(owned).toEqual({ id: 'gyro', copies: 2 });
    expect(sellValue(owned as { id: string; copies: number })).toBe(2 * costOf('gyro') - SELL_LOSS);
    const sold = sell(garage, 0);
    expect(sold.parts).toHaveLength(0);
    expect(sold.credits).toBe(garage.credits + 2 * costOf('gyro') - SELL_LOSS);
  });

  it('sells slots at a rising price up to seven, and no further', () => {
    let garage = rich(newGarage(1));
    for (const price of SLOT_COST) {
      expect(slotPrice(garage)).toBe(price);
      const before = garage.credits;
      garage = addSlot(garage);
      expect(garage.credits).toBe(before - price);
    }
    expect(garage.slots).toBe(MOST_SLOTS);
    expect(slotPrice(garage)).toBeUndefined();
    expect(addSlot(garage)).toBe(garage);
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

  it('pays interest on what is banked, to a cap', () => {
    expect(interestOn(0)).toBe(0);
    expect(interestOn(INTEREST_PER - 1)).toBe(0);
    expect(interestOn(INTEREST_PER)).toBe(1);
    expect(interestOn(INTEREST_PER * 99)).toBe(INTEREST_MOST);
  });

  it('pays a race: the base, the place, the interest and any salvage', () => {
    const garage: Garage = { ...newGarage(1), credits: INTEREST_PER * 2, parts: [{ id: 'salvage-rig', copies: 1 }] };
    const first = payoutFor(garage, 1);
    expect(first).toEqual({
      base: BASE_INCOME,
      place: PLACE_INCOME[0],
      interest: 2,
      salvage: 1,
      total: BASE_INCOME + PLACE_INCOME[0] + 3,
    });
    expect(payoutFor(garage, 6).place).toBe(0);
  });
});
