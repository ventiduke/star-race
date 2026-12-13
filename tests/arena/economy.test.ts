import { describe, expect, it } from 'vitest';
import { copiesToNext, setsOf, starsOf, statsOf } from '../../src/arena/sim/build';
import {
  addSlot,
  buy,
  costOf,
  fit,
  garageStats,
  interestOn,
  landsOn,
  newGarage,
  payoutFor,
  reroll,
  sell,
  sellBench,
  sellValue,
  slotPrice,
  stow,
  whyNot,
  type Garage,
} from '../../src/arena/sim/garage';
import { CLASSES, FACTIONS, PARTS, partById } from '../../src/arena/sim/parts';
import {
  BASE_HULL,
  BASE_INCOME,
  BENCH_SIZE,
  INTEREST_MOST,
  INTEREST_PER,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  SELL_LOSS,
  FACTION_SETS,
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

  it('pays nothing for four of a type: a set is a faction, and a faction is one of each', () => {
    // Four drives used to be a set. They are four parts, and what they add up to is the four parts.
    const drives = ['ion-thruster', 'torque-coil', 'afterburner', 'fusion-drive'];
    const four = statsOf(drives.map((id) => ({ id, copies: 1 })));
    const raw = drives.reduce((sum, id) => sum + (partById(id).stats?.speed?.[0] ?? 0), 0);
    expect(four.speed).toBe(raw);
    expect(four.types.drive).toBe(4);
    // One from each of four factions: no faction has two.
    expect(four.leagues.every((league) => league.count === 1 && league.level === 0)).toBe(true);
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

describe('the bench', () => {
  /** A full ship of three, with one part on the bench. */
  const full = (): Garage => {
    let garage = offering(rich(newGarage(1)), 'winglets', 'ion-thruster', 'hull-plating', 'gyro');
    for (let i = 0; i < 4; i += 1) garage = buy(garage, i);
    return garage;
  };

  it('holds what is owned and not fitted, and none of it races', () => {
    const garage = full();
    expect(garage.bench.map((p) => p.id)).toEqual(['gyro']);
    // The Gyro steadies a ship. On the bench it steadies nothing.
    expect(garageStats(garage).steady).toBe(1);
    expect(garageStats(garage).types.aero).toBe(1);
  });

  it('still takes copies, and a star earned on the bench is a star', () => {
    let garage = offering(full(), 'gyro', 'gyro');
    garage = buy(buy(garage, 0), 1);
    expect(garage.bench).toEqual([{ id: 'gyro', copies: 3 }]);
    expect(garage.parts).toHaveLength(START_SLOTS);
  });

  it('swaps a benched part with a fitted one, and nothing is lost', () => {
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
    const roomy = fit(addSlot(garage), 0);
    expect(roomy.parts.map((p) => p.id)).toContain('gyro');
    expect(roomy.bench).toHaveLength(0);
  });

  it('takes a part off the ship onto the bench, until the bench is full', () => {
    const garage = full();
    const stowed = stow(garage, 0);
    expect(stowed.parts.map((p) => p.id)).toEqual(['ion-thruster', 'hull-plating']);
    expect(stowed.bench.map((p) => p.id)).toEqual(['gyro', 'winglets']);
    const crowded: Garage = {
      ...garage,
      bench: Array.from({ length: BENCH_SIZE }, () => ({ id: 'gyro', copies: 1 })),
    };
    expect(stow(crowded, 0)).toBe(crowded);
  });

  it('refuses a new part only when the ship and the bench are both full', () => {
    const crowded: Garage = offering(
      {
        ...full(),
        bench: ['gyro', 'air-brake', 'capacitor', 'jammer', 'emp', 'mine-layer'].map((id) => ({ id, copies: 1 })),
      },
      'tow-scoop',
      'gyro',
    );
    expect(crowded.bench).toHaveLength(BENCH_SIZE);
    expect(whyNot(crowded, 0)).toMatch(/full/i);
    // A copy of something already owned always has somewhere to go.
    expect(whyNot(crowded, 1)).toBeUndefined();
  });

  it('sells off the bench for what a fitted part would fetch', () => {
    const garage = full();
    const sold = sellBench(garage, 0);
    expect(sold.bench).toHaveLength(0);
    expect(sold.credits).toBe(garage.credits + costOf('gyro') - SELL_LOSS);
    expect(sellBench(garage, 5)).toBe(garage);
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

  it('puts a copy of a part already aboard onto that part, and a new part on the bench when the ship is full', () => {
    let garage = offering(rich(newGarage(1)), 'winglets', 'ion-thruster', 'hull-plating', 'winglets', 'gyro');
    garage = buy(buy(buy(garage, 0), 1), 2);
    expect(garage.parts).toHaveLength(START_SLOTS);
    expect(landsOn(garage, 'winglets')).toBe('copy');
    expect(landsOn(garage, 'gyro')).toBe('bench');
    const stacked = buy(garage, 3);
    expect(stacked.parts.find((p) => p.id === 'winglets')?.copies).toBe(2);
    expect(stacked.parts).toHaveLength(START_SLOTS);
    expect(stacked.bench).toHaveLength(0);
    const benched = buy(stacked, 4);
    expect(benched.parts).toHaveLength(START_SLOTS);
    expect(benched.bench).toEqual([{ id: 'gyro', copies: 1 }]);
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
      road: 0,
      total: BASE_INCOME + PLACE_INCOME[0] + 3,
    });
    expect(payoutFor(garage, 6).place).toBe(0);
    // And whatever was picked up on the road, on top.
    const off = payoutFor(garage, 1, 3);
    expect(off.road).toBe(3);
    expect(off.total).toBe(first.total + 3);
  });
});
