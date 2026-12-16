import { describe, expect, it } from 'vitest';
import { AUGMENTS } from '../../src/arena/sim/augments';
import { STYLES } from '../../src/arena/sim/bots';
import { LEAVES } from '../../src/arena/sim/dash';
import { CLASSES, FACTIONS, PARTS, partsOfTier } from '../../src/arena/sim/parts';
import { RIVALS } from '../../src/arena/sim/season';
import {
  AUGMENT_CHOICES,
  BENCH_COST,
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  CUT_AFTER,
  CUT_COUNT,
  DASH_AFTER,
  DASH_FORKS,
  DASH_REWARDS,
  DASH_RISE,
  FACTION_SETS,
  FIELD,
  FINAL_WEIGHT,
  FORKS_BY_STAGE,
  GROW_STAGES,
  GROWING,
  KIT,
  LANES,
  MOST_SLOTS,
  PLACE_INCOME,
  POINTS,
  ROUNDS,
  SET_SIZES,
  SHOP_ODDS,
  SOLO_AFTER,
  SOLO_PRIZE,
  STAGE_END,
  STAGE_RACES,
  STAGES,
  START_SLOTS,
  TIER_COST,
  XP_FOR,
} from '../../src/arena/sim/tuning';

/**
 * The numbers in `tuning.ts` are written one beside another, and some of them
 * have to agree: a table with a row for every slot, a price for every bench
 * place, a prize for every place on the grid. Where they do not, the code
 * does not fall over — it falls back, quietly, to something nobody chose. So
 * the agreements are held here, where changing one number and forgetting its
 * neighbour is a red test and not a season that plays a little wrong.
 */
describe('numbers that have to agree', () => {
  it('has a level for everything there is to unlock, and a price for every bench place', () => {
    const slots = MOST_SLOTS - START_SLOTS;
    const places = BENCH_MOST - BENCH_START;
    // A level unlocks one thing: with fewer levels than things, the last ones cost what the level before did.
    expect(XP_FOR).toHaveLength(slots + places);
    expect(BENCH_COST).toHaveLength(places);
    for (let i = 1; i < XP_FOR.length; i += 1) expect(XP_FOR[i]).toBeGreaterThanOrEqual(XP_FOR[i - 1] as number);
    for (let i = 1; i < BENCH_COST.length; i += 1) expect(BENCH_COST[i]).toBeGreaterThanOrEqual(BENCH_COST[i - 1] as number);
  });

  it('has shop odds for every size of ship there is, and for no other', () => {
    const sizes = Array.from({ length: MOST_SLOTS - START_SLOTS + 1 }, (_, i) => String(START_SLOTS + i));
    // A size with no row is dealt the first tier only, without a word.
    expect(Object.keys(SHOP_ODDS).sort((a, b) => Number(a) - Number(b))).toEqual(sizes);
    for (const odds of Object.values(SHOP_ODDS)) {
      expect(odds).toHaveLength(TIER_COST.length);
      expect(odds[0] + odds[1] + odds[2]).toBeCloseTo(1, 9);
      for (const share of odds) expect(share).toBeGreaterThanOrEqual(0);
    }
    // Every tier that can be dealt has something in it.
    for (const tier of [1, 2, 3] as const) expect(partsOfTier(tier).length).toBeGreaterThan(0);
    expect(new Set(PARTS.map((part) => part.tier))).toEqual(new Set([1, 2, 3]));
  });

  it('has a lane, points and a prize for every place on the grid', () => {
    expect(LANES).toHaveLength(FIELD);
    expect(POINTS).toHaveLength(FIELD);
    expect(PLACE_INCOME).toHaveLength(FIELD);
    expect(new Set(LANES).size).toBe(FIELD);
    for (let i = 1; i < FIELD; i += 1) {
      expect(POINTS[i]).toBeLessThan(POINTS[i - 1] as number);
      expect(PLACE_INCOME[i]).toBeLessThanOrEqual(PLACE_INCOME[i - 1] as number);
    }
    expect(SOLO_PRIZE.length).toBeLessThanOrEqual(FIELD);
    // Rivals enough to fill the grid beside the player, each with a style there is.
    expect(RIVALS.length).toBeGreaterThanOrEqual(FIELD - 1);
    for (const rival of RIVALS) if (rival.style !== 'wild') expect(STYLES[rival.style]).toBeDefined();
    expect(new Set(RIVALS.map((rival) => rival.id)).size).toBe(RIVALS.length);
  });

  it('has one calendar: stages of the same length, a cut only where a stage ends, and somebody left for the final', () => {
    const stages = STAGE_END.length + 1;
    expect(ROUNDS).toBe(STAGE_RACES * stages);
    STAGE_END.forEach((end, i) => expect(end).toBe(STAGE_RACES * (i + 1)));
    for (const cut of CUT_AFTER) expect(STAGE_END as readonly number[]).toContain(cut);
    expect([...CUT_AFTER]).toEqual([...CUT_AFTER].sort((a, b) => a - b));
    expect(FIELD - CUT_COUNT * CUT_AFTER.length).toBeGreaterThanOrEqual(2);
    // The circuit and the strip are dealt by stage: a number for each.
    expect(FORKS_BY_STAGE).toHaveLength(stages);
    expect(GROW_STAGES).toBeLessThanOrEqual(stages);
    // The solo run falls inside its stage, with a race still to come after it.
    expect(SOLO_AFTER).toBeGreaterThan(0);
    expect(SOLO_AFTER).toBeLessThan(STAGE_RACES);
  });

  it('works the season out of one table, to the numbers that were written by hand before it', () => {
    // Each of these was a literal of its own until 2026-12-15; now each is read off STAGES.
    expect(ROUNDS).toBe(16);
    expect(STAGE_RACES).toBe(4);
    expect([...STAGE_END]).toEqual([4, 8, 12]);
    expect([...CUT_AFTER]).toEqual([8, 12]);
    expect(CUT_COUNT).toBe(3);
    expect([...FORKS_BY_STAGE]).toEqual([0, 2, 3, 4]);
    expect(GROW_STAGES).toBe(3);
    expect(SOLO_AFTER).toBe(2);
    expect(FINAL_WEIGHT).toBe(2);
    // A dash after every stage end but the last; and the ring grows in the first stages, one piece each.
    expect([...DASH_AFTER]).toEqual([...STAGE_END]);
    expect([...GROWING]).toEqual([0, 1, 2]);
    for (const stage of STAGES) expect(stage.solo).toBeLessThan(stage.races);
  });

  it('has a dash with a road for every fork, and a reward for every racer who could fly it', () => {
    expect(DASH_RISE).toHaveLength(DASH_FORKS);
    expect(LEAVES).toBe(2 ** DASH_FORKS);
    // Dealt round the leaves in turn: more rewards than leaves and some are never dealt.
    expect(DASH_REWARDS.length).toBeLessThanOrEqual(LEAVES);
    expect(LEAVES).toBeGreaterThanOrEqual(FIELD);
  });

  it('makes a mod of one copy, a star of three spares more, and a set at each of its sizes', () => {
    expect(COPIES_FOR).toEqual([1, 1 + KIT, 1 + 2 * KIT]);
    expect(TIER_COST).toHaveLength(3);
    expect([...SET_SIZES]).toEqual([...SET_SIZES].sort((a, b) => a - b));
    expect(Object.keys(FACTION_SETS).sort()).toEqual([...FACTIONS].sort());
    for (const faction of FACTIONS) {
      // A level of a set for every size it pays at, and parts enough to reach the last.
      expect(FACTION_SETS[faction]).toHaveLength(SET_SIZES.length);
      const made = PARTS.filter((part) => part.faction === faction).length;
      expect(made + 1).toBeGreaterThanOrEqual(SET_SIZES[SET_SIZES.length - 1] as number);
    }
    // One part in every square of types by factions.
    expect(PARTS).toHaveLength(CLASSES.length * FACTIONS.length);
    expect(new Set(PARTS.map((part) => part.id)).size).toBe(PARTS.length);
    expect(new Set(PARTS.map((part) => `${part.cls}/${part.faction}`)).size).toBe(PARTS.length);
  });

  it('can always deal a racer as many augments as it is offered, at every stage end', () => {
    // The worst case: every earlier offer taken, a ship that cannot grow, and still a full offer.
    const growing = AUGMENTS.filter((augment) => augment.slot === true).length;
    expect(AUGMENTS.length - growing - (STAGE_END.length - 1)).toBeGreaterThanOrEqual(AUGMENT_CHOICES);
    expect(new Set(AUGMENTS.map((augment) => augment.id)).size).toBe(AUGMENTS.length);
  });
});
