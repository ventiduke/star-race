import { describe, expect, it } from 'vitest';
import { augmentById } from '../../src/arena/sim/augments';
import { applyGrant, costOf, gain, gainXp, newGarage, payoutFor, takeAugment, type Garage } from '../../src/arena/sim/garage';
import { augmentGrant, creditsIn, creditsOf, dashGrant, type Grant } from '../../src/arena/sim/grant';
import { give, newSeason, playerOf } from '../../src/arena/sim/season';
import { COPIES_FOR, MOST_SLOTS } from '../../src/arena/sim/tuning';

// Everything a racer is given — a race's pay, a solo run's prize, a dash reward, what an augment
// hands over — is one shape, a Grant: lines, each a thing given, how much, and what for. One
// function hands it over (`applyGrant`; `give` adds the points and the ledger).

const fresh = (): Garage => ({ ...newGarage(5), credits: 10 });

describe('a grant', () => {
  it('hands over each kind of thing it can give, by its line, in order', () => {
    const g = fresh();
    const grant: Grant = [
      { gives: 'credits', from: 'race', label: 'race', amount: 6 },
      { gives: 'points', from: 'race', label: 'race', amount: 12 },
      { gives: 'xp', from: 'race', label: 'race', amount: 2 },
      { gives: 'rerolls', from: 'augment', label: 'Dealer', amount: 1 },
      { gives: 'slot', from: 'augment', label: 'Extra Bay', amount: 1 },
    ];
    const { garage, points, earned } = applyGrant(g, grant);
    expect(garage.credits).toBe(g.credits + 6);
    expect(points).toBe(12);
    expect(earned).toBe(6);
    expect(garage.xp).toBe(gainXp(g, 2).xp);
    expect(garage.freeRolls).toBe(g.freeRolls + 1);
    expect(garage.slots).toBe(g.slots + 1);
    expect(applyGrant({ ...g, slots: MOST_SLOTS }, [{ gives: 'slot', from: 'augment', label: 'x', amount: 1 }]).garage.slots).toBe(MOST_SLOTS);
  });

  it('gives a copy of a part by the copy rule, and counts it as earned only when it is paid out', () => {
    const g = fresh();
    const kept = applyGrant(g, [dashGrant({ id: 'p', kind: 'part', amount: 1, part: 'gyro', leaf: 0, leftover: false })]);
    expect(kept.garage).toEqual(gain(g, 'gyro'));
    expect(kept.earned).toBe(0);
    // A mod with every star: the copy has nowhere to go and is paid out.
    const full = { ...g, parts: [{ id: 'gyro', copies: COPIES_FOR[2] as number }] };
    const cashed = applyGrant(full, [dashGrant({ id: 'p', kind: 'part', amount: 1, part: 'gyro', leaf: 0, leftover: false })]);
    expect(cashed.earned).toBe(costOf('gyro'));
    expect(cashed.garage.credits).toBe(full.credits + costOf('gyro'));
  });

  it('is what a payout pays, line for line', () => {
    const payout = payoutFor(fresh(), 1, 2);
    const lines = creditsOf(payout);
    expect(lines.map((line) => line.label)).toEqual(payout.lines.map((line) => line.label));
    expect(creditsIn(lines)).toBe(payout.total);
    expect(lines.every((line) => line.gives === 'credits')).toBe(true);
  });

  it('is what an augment hands over when it is taken: takeAugment goes through it', () => {
    const g = fresh();
    for (const id of ['windfall', 'extra-bay', 'dealer', 'overtuned']) {
      const augment = augmentById(id);
      const grant = augmentGrant(augment);
      for (const line of grant) expect(line.label).toBe(augment.name);
      const taken = takeAugment(g, id);
      const handed = applyGrant({ ...g, augments: [...g.augments, id] }, grant).garage;
      expect(taken.credits).toBe(handed.credits);
      expect(taken.slots).toBe(handed.slots);
      expect(taken.freeRolls).toBe(handed.freeRolls);
    }
    expect(creditsIn(augmentGrant(augmentById('windfall')))).toBe(augmentById('windfall').credits);
    expect(augmentGrant(augmentById('overtuned'))).toEqual([]);
  });

  it('is given to a racer with its points on the table and its credits in the ledger', () => {
    const me = playerOf(newSeason(9));
    const after = give(me, [
      { gives: 'points', from: 'dash', label: 'dash', amount: 5 },
      { gives: 'credits', from: 'dash', label: 'dash', amount: 4 },
    ]);
    expect(after.points).toBe(me.points + 5);
    expect(after.garage.credits).toBe(me.garage.credits + 4);
    expect(after.ledger.earned).toBe(me.ledger.earned + 4);
    expect(give(me, [])).toBe(me);
  });
});
