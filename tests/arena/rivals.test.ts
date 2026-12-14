import { beforeEach, describe, expect, it } from 'vitest';

import { shopAs } from '../../src/arena/sim/bots';
import type { Brain } from '../../src/arena/sim/brain';
import { builtOf, newGarage, waitingOf } from '../../src/arena/sim/garage';
import { dashWorth, newSeason, playerOf, playRound, stockBrains, type Brains } from '../../src/arena/sim/season';
import { COPIES_FOR, DASH_WORTH, MOST_SLOTS } from '../../src/arena/sim/tuning';

// Every visit to the shop is counted, by whose dice it was made on: the season
// gives each racer a seed of its own, so a seed is a racer. The brains are
// handed in — which is the door a balance tool uses too.
const visits = new Map<number, number>();
const counted: Brains = (racer, season) => {
  const brain = stockBrains(racer, season);
  if (brain === undefined) return undefined;
  const watched: Brain = {
    ...brain,
    shop: (garage, visit) => {
      visits.set(visit.seed, (visits.get(visit.seed) ?? 0) + 1);
      return brain.shop(garage, visit);
    },
  };
  return watched;
};

type Garage = ReturnType<typeof newGarage>;
const mod = (id: string, stars = 1): { id: string; copies: number } => ({ id, copies: stars * 3 });

/**
 * What the rivals do between races, as far as it can be counted. The balance
 * harness measures a style by putting it in the player's seat, so the seat has
 * to be a rival like the other nine — or every table it prints has one row
 * that is about a different game.
 */
describe('a bot in the player\'s seat', () => {
  beforeEach(() => visits.clear());

  it('visits the shop as often as every rival does, round by round', () => {
    for (const seed of [3, 77]) {
      visits.clear();
      let season = newSeason(seed, { style: 'racer', brains: counted });
      const counts = (): number[] => [...visits.values()];
      // Before the first lap: everybody has been once.
      expect(counts()).toHaveLength(season.racers.length);
      expect(new Set(counts())).toEqual(new Set([1]));
      // The pacing laps, the first two races and the first solo run: nobody is out yet, so nobody misses a visit.
      for (let step = 0; step < 6; step += 1) {
        season = playRound(season, undefined, false, { film: false, brains: counted }).season;
        expect(season.racers.every((racer) => !racer.out)).toBe(true);
        expect(new Set(counts()), `after step ${step + 1}, seed ${seed}`).toEqual(new Set([step + 2]));
      }
    }
  });
});

describe('a rival with one slot left', () => {
  const eight = ['ion-thruster', 'torque-coil', 'winglets', 'air-brake', 'hull-plating', 'shield-cell', 'pulse-laser', 'capacitor'];
  /** Every slot unlocked and all but one filled, money to spend, and a whole kit of something new in the window. */
  const nearlyFull: Garage = {
    ...newGarage(1),
    slots: MOST_SLOTS,
    benchSlots: 6,
    parts: eight.map((id) => mod(id)),
    credits: 30,
    level: 9,
    shop: ['fusion-drive', 'fusion-drive', 'fusion-drive', null, null],
  };

  it('buys the kit that fills it', () => {
    const after = shopAs(nearlyFull, 'racer', 5, 1);
    expect(builtOf(after, 'fusion-drive')).toBeDefined();
    expect(after.parts).toHaveLength(MOST_SLOTS);
  });

  it('still does when it is also collecting a star for a mod it already flies', () => {
    // Two Ion Thrusters waiting are a star for the one fitted: they will never want a slot of their own.
    const collecting: Garage = { ...nearlyFull, loose: ['ion-thruster', 'ion-thruster'] };
    const after = shopAs(collecting, 'racer', 5, 1);
    expect(builtOf(after, 'fusion-drive')).toBeDefined();
    expect(after.parts).toHaveLength(MOST_SLOTS);
  });
});

describe('a rival and a mod it cannot use', () => {
  it('values a dash mod it already has at three stars as the credits it would be paid for it', () => {
    const season = newSeason(3, 'allrounder', 0);
    const me = playerOf(season);
    const maxed = { ...me, garage: { ...me.garage, parts: [mod('fusion-drive', 3)] } };
    const rewards = [
      { kind: 'part' as const, amount: 9, part: 'fusion-drive' },
      { kind: 'credits' as const, amount: 9 },
      { kind: 'part' as const, amount: 6, part: 'afterburner' },
    ];
    const [won, credits, fresh] = dashWorth(season, maxed, rewards);
    // A fourth star does not exist: the mod is handed over as nine credits, and is worth nine credits.
    expect(won).toBe(credits);
    // A mod it could fit is still worth more than its price.
    expect(fresh).toBe(6 * DASH_WORTH.part);
    // And one more star on a mod it flies, more again.
    const [star] = dashWorth(season, { ...maxed, garage: { ...maxed.garage, parts: [mod('fusion-drive', 2)] } }, rewards);
    expect(star).toBeGreaterThan(9 * DASH_WORTH.part);
  });

  it('values a dash mod it has nowhere to put as the credits it would be paid for it', () => {
    const season = newSeason(3, 'allrounder', 0);
    const me = playerOf(season);
    const full = {
      ...me,
      garage: {
        ...me.garage,
        slots: 3,
        benchSlots: 3,
        parts: [mod('ion-thruster'), mod('winglets'), mod('hull-plating')],
        bench: [mod('torque-coil'), mod('air-brake'), mod('shield-cell')],
        loose: [],
      },
    };
    const [won] = dashWorth(season, full, [{ kind: 'part' as const, amount: 9, part: 'fusion-drive' }]);
    expect(won).toBe(9 * DASH_WORTH.credits);
  });

  it('sells components waiting on a star that a three-star mod will never take', () => {
    const stranded: Garage = {
      ...newGarage(1),
      slots: 4,
      benchSlots: 3,
      credits: 0,
      parts: [mod('ion-thruster', 3)],
      loose: ['ion-thruster', 'ion-thruster'],
      shop: [null, null, null, null, null],
    };
    expect(builtOf(stranded, 'ion-thruster')?.copies).toBe(COPIES_FOR[2]);
    const after = shopAs(stranded, 'racer', 5, 1);
    expect(waitingOf(after, 'ion-thruster')).toBe(0);
  });
});
