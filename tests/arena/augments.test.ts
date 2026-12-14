import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/sim/rng';
import { AUGMENTS, augmentById, dealAugments, perksOf } from '../../src/arena/sim/augments';
import { pickAugment, STYLES, type Style } from '../../src/arena/sim/bots';
import { statsOf } from '../../src/arena/sim/build';
import { ARENA } from '../../src/arena/sim/circuit';
import { FACTIONS } from '../../src/arena/sim/parts';
import {
  garageStats,
  interestOn,
  newGarage,
  payoutFor,
  reroll,
  rerollPrice,
  sureIncome,
  takeAugment,
  type Garage,
} from '../../src/arena/sim/garage';
import { runRace } from '../../src/arena/sim/race';
import {
  chooseAugment,
  newSeason,
  playerOf,
  playRound,
  type Season,
} from '../../src/arena/sim/season';
import {
  AUGMENT_CHOICES,
  BASE_INCOME,
  STAGE_END,
  INTEREST_MOST,
  INTEREST_PER,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  FACTION_SETS,
} from '../../src/arena/sim/tuning';

/**
 * An augment is taken once and kept all season, so each one is pinned to do
 * what its one line says — and the offer is pinned to be a real choice.
 */

const SEEDS = [3, 17, 101, 2024, 9001];

describe('the catalogue', () => {
  it('gives every augment a name, a line, and something it actually does', () => {
    expect(new Set(AUGMENTS.map((a) => a.id)).size).toBe(AUGMENTS.length);
    for (const augment of AUGMENTS) {
      expect(augment.blurb.length).toBeGreaterThan(5);
      const does =
        augment.bonus !== undefined ||
        augment.emblem !== undefined ||
        augment.income !== undefined ||
        augment.credits !== undefined ||
        augment.slot === true ||
        augment.interest !== undefined ||
        augment.rerolls !== undefined;
      expect(does).toBe(true);
    }
  });

  it('deals distinct augments, never one already held, the same for the same seed', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const held = ['sponsor', 'overtuned'];
      const offer = dealAugments(held, true, makeRng(seed), AUGMENT_CHOICES);
      expect(offer).toHaveLength(AUGMENT_CHOICES);
      expect(new Set(offer).size).toBe(AUGMENT_CHOICES);
      for (const id of offer) expect(held).not.toContain(id);
      expect(dealAugments(held, true, makeRng(seed), AUGMENT_CHOICES)).toEqual(offer);
    }
  });

  it('does not offer a slot to a ship that cannot grow', () => {
    for (let seed = 0; seed < 200; seed += 1) {
      expect(dealAugments([], false, makeRng(seed), AUGMENT_CHOICES)).not.toContain('extra-bay');
    }
  });
});

describe('what an augment does', () => {
  it('adds its stat to the ship', () => {
    expect(statsOf([], ['overtuned']).speed).toBe(18);
    expect(statsOf([], ['reinforced']).hull).toBe(statsOf([]).hull + 70);
    expect(statsOf([], ['steady-hands']).steady).toBe(0);
    expect(statsOf([], ['second-wind']).stall).toBe(0.5);
  });

  it('counts an emblem as a part toward its faction, and there is one for each faction and no other', () => {
    const one = [{ id: 'ion-thruster', copies: 3 }];
    expect(statsOf(one).leagues.find((l) => l.key === 'aegis')?.level).toBe(0);
    // Ion Thruster is Aegis: an Aegis emblem makes two of those.
    const withEmblem = statsOf(one, ['emblem-aegis']);
    expect(withEmblem.leagues.find((l) => l.key === 'aegis')?.level).toBe(1);
    expect(withEmblem.shield - statsOf(one).shield).toBe(FACTION_SETS.aegis[0].shield);
    // It is not a part of any type.
    expect(withEmblem.types).toEqual(statsOf(one).types);
    expect(AUGMENTS.filter((a) => a.kind === 'emblem').map((a) => a.emblem).sort()).toEqual([...FACTIONS].sort());
  });

  it('keeps a ship out of the debris with Clean Air', () => {
    for (const seed of SEEDS) {
      const clean = runRace(ARENA, [{ id: 'a', name: 'a', parts: [], augments: ['clean-air'] }], seed);
      expect(clean.reports[0]?.taken.debris).toBe(0);
      const plain = runRace(ARENA, [{ id: 'a', name: 'a', parts: [] }], seed);
      expect(plain.reports[0]?.taken.debris).toBeGreaterThan(0);
    }
  });

  it('never runs wide with Steady Hands', () => {
    for (const seed of SEEDS) {
      const race = runRace(ARENA, [{ id: 'a', name: 'a', parts: [], augments: ['steady-hands'] }], seed);
      expect(race.reports[0]?.wide).toBe(0);
    }
  });

  it('hands over what it hands over the moment it is taken, and only once', () => {
    const garage = newGarage(1);
    const rich = takeAugment(garage, 'windfall');
    expect(rich.credits).toBe(garage.credits + 10);
    expect(takeAugment(rich, 'windfall')).toBe(rich);
    expect(takeAugment(garage, 'extra-bay').slots).toBe(garage.slots + 1);
    expect(takeAugment({ ...garage, slots: MOST_SLOTS }, 'extra-bay').slots).toBe(MOST_SLOTS);
  });

  it('pays the money ones: a sponsor every race, a banker more interest', () => {
    const garage: Garage = { ...newGarage(1), credits: INTEREST_PER * 10 };
    expect(payoutFor(garage, 6).total).toBe(BASE_INCOME + INTEREST_MOST);
    expect(payoutFor(takeAugment(garage, 'sponsor'), 6).total).toBe(BASE_INCOME + INTEREST_MOST + 2);
    expect(payoutFor(takeAugment(garage, 'banker'), 6).interest).toBe(INTEREST_MOST + 3);
    expect(interestOn(INTEREST_PER * 10, 3)).toBe(INTEREST_MOST + 3);
    expect(perksOf(['sponsor', 'dealer'])).toEqual({ income: 2, interest: 0, rerolls: 1 });
  });

  it('makes the first reroll of every shop free with a Dealer', () => {
    const garage = takeAugment(newGarage(3), 'dealer');
    expect(rerollPrice(garage)).toBe(0);
    const once = reroll(garage, 3);
    expect(once.credits).toBe(garage.credits);
    expect(rerollPrice(once)).toBe(REROLL_COST);
    expect(reroll(once, 3).credits).toBe(once.credits - REROLL_COST);
    // A new shop after a race gives the free one back.
    expect(rerollPrice(reroll(reroll(once, 3), 3, true))).toBe(0);
  });
});

describe('the money, flattened', () => {
  it('pays the winner only a little more than the back of the field', () => {
    const garage = newGarage(1);
    const first = payoutFor(garage, 1).total;
    const last = payoutFor(garage, 6).total;
    expect(first).toBeGreaterThan(last);
    // A third more at most: winning is for points.
    expect(first / last).toBeLessThanOrEqual(4 / 3);
    expect(PLACE_INCOME.slice(3).every((n) => n === 0)).toBe(true);
  });

  it('says what the next race will pay whatever happens in it', () => {
    const garage: Garage = { ...newGarage(1), credits: INTEREST_PER * 2 };
    expect(sureIncome(garage)).toBe(BASE_INCOME + 2);
    expect(sureIncome(takeAugment(garage, 'sponsor'))).toBe(BASE_INCOME + 2 + 2);
  });
});

describe('augments in a season', () => {
  /** Play as a person would: the player's seat has no style, and takes the first augment offered. */
  function playAsPerson(seed: number): { offers: (readonly string[])[]; season: Season; cutRounds: number[] } {
    let season = newSeason(seed);
    const offers: (readonly string[])[] = [];
    const cutRounds: number[] = [];
    while (!season.over) {
      const result = playRound(season, ARENA);
      season = result.season;
      if (season.offer !== undefined) {
        offers.push(season.offer);
        cutRounds.push(result.round + 1);
        season = chooseAugment(season, season.offer[0] as string);
        expect(season.offer).toBeUndefined();
      }
    }
    return { offers, season, cutRounds };
  }

  it('offers the player three at the end of each stage they survive, and nothing otherwise', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { offers, season, cutRounds } = playAsPerson(seed);
      for (const offer of offers) expect(offer).toHaveLength(AUGMENT_CHOICES);
      for (const round of cutRounds) expect(STAGE_END as readonly number[]).toContain(round);
      // One for the hull, held from the start, and one for each stage ended.
      expect(playerOf(season).garage.augments).toHaveLength(1 + offers.length);
      expect(offers.length).toBeLessThanOrEqual(STAGE_END.length);
    }
  });

  it('gives every rival still in at the end of a stage an augment too', () => {
    let season = newSeason(12, 'allrounder');
    let cuts = 0;
    while (!season.over) {
      const result = playRound(season, ARENA);
      season = result.season;
      // A stage has ended wherever a dash was flown, cut or no cut.
      if (result.dash === undefined || season.over) continue;
      cuts += 1;
      for (const racer of season.racers) {
        // Its hull's rule, and one for each stage ended.
        if (!racer.out) expect(racer.garage.augments).toHaveLength(1 + cuts);
      }
    }
    expect(cuts).toBeGreaterThan(0);
  });

  it('puts the augment on the ship that races', () => {
    let season = newSeason(5);
    while (!season.over && season.offer === undefined) season = playRound(season, ARENA).season;
    if (season.offer === undefined) return;
    const before = garageStats(playerOf(season).garage);
    // Whatever is offered, a stat augment is the easy one to see: take one if there is one.
    const pick = season.offer.find((id) => augmentById(id).bonus?.speed !== undefined) ?? season.offer[0];
    season = chooseAugment(season, pick as string);
    const after = garageStats(playerOf(season).garage);
    expect(playerOf(season).garage.augments).toContain(pick);
    if (augmentById(pick as string).bonus?.speed !== undefined) {
      expect(after.speed).toBeGreaterThan(before.speed);
    }
    const result = playRound(season, ARENA);
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    expect(result.entrants[me]?.augments).toContain(pick);
  });

  it('will not take an augment that was not offered', () => {
    let season = newSeason(5);
    while (!season.over && season.offer === undefined) season = playRound(season, ARENA).season;
    if (season.offer === undefined) return;
    const stranger = AUGMENTS.find((a) => !season.offer?.includes(a.id))?.id ?? '';
    expect(chooseAugment(season, stranger)).toBe(season);
  });

  it('has every style choose something from any offer', () => {
    for (const style of Object.keys(STYLES) as Style[]) {
      for (let seed = 0; seed < 20; seed += 1) {
        const offer = dealAugments([], true, makeRng(seed), AUGMENT_CHOICES);
        expect(offer).toContain(pickAugment(newGarage(seed), style, offer, 3));
      }
    }
  });
});
