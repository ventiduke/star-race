import { beforeEach, describe, expect, it, vi } from 'vitest';

// Every visit to the shop is counted, by whose dice it was made on: the season
// gives each racer a seed of its own, so a seed is a racer.
const visits = new Map<number, number>();
vi.mock('../../src/arena/sim/bots', async (original) => {
  const real = await original<typeof import('../../src/arena/sim/bots')>();
  return {
    ...real,
    shopAs: (...args: Parameters<typeof real.shopAs>) => {
      visits.set(args[3], (visits.get(args[3]) ?? 0) + 1);
      return real.shopAs(...args);
    },
  };
});

const { shopAs } = await import('../../src/arena/sim/bots');
const { builtOf, newGarage } = await import('../../src/arena/sim/garage');
const { newSeason, playRound } = await import('../../src/arena/sim/season');
const { MOST_SLOTS } = await import('../../src/arena/sim/tuning');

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
      let season = newSeason(seed, 'racer');
      const counts = (): number[] => [...visits.values()];
      // Before the first lap: everybody has been once.
      expect(counts()).toHaveLength(season.racers.length);
      expect(new Set(counts())).toEqual(new Set([1]));
      // The pacing laps, the first two races and the first solo run: nobody is out yet, so nobody misses a visit.
      for (let step = 0; step < 6; step += 1) {
        season = playRound(season, undefined, false, { film: false }).season;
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
