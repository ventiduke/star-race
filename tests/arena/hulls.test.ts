import { describe, expect, it } from 'vitest';
import { hullText } from '../../src/arena/sim/describe';

import { makeRng } from '../../src/sim/rng';
import { AUGMENTS, HULL_AUGMENTS, augmentById, dealAugments } from '../../src/arena/sim/augments';
import { statsOf } from '../../src/arena/sim/build';
import { newGarage } from '../../src/arena/sim/garage';
import { DEFAULT_HULL, HULL_IDS, HULL_NAME, hullFrom, traitOf, type HullId } from '../../src/arena/sim/hulls';
import { RIVALS, newSeason, playRound, playerOf, standings, type Season } from '../../src/arena/sim/season';
import { AUGMENT_CHOICES, BASE_HULL, FIELD, HULL_TRAITS, STAGE_END } from '../../src/arena/sim/tuning';

/** A season nobody watches, played to the end. */
function played(seed: number, hull: HullId): Season {
  let season = newSeason(seed, { hull, style: 'allrounder' });
  while (!season.over) season = playRound(season, undefined, false, { film: false }).season;
  return season;
}

describe('the hull', () => {
  it('has a name, a short line, and a rule that changes a bare ship in exactly the field the line names', () => {
    const bare = statsOf([], []);
    const changed = (hull: HullId): string[] => {
      const with_ = statsOf([], [traitOf(hull)]);
      return (Object.keys(bare) as (keyof typeof bare)[])
        .filter((key) => typeof bare[key] === 'number' && bare[key] !== with_[key])
        .map(String);
    };
    expect(HULL_IDS).toEqual(['needle', 'lantern', 'anvil']);
    for (const hull of HULL_IDS) {
      expect(HULL_NAME[hull].length).toBeGreaterThan(0);
      expect(HULL_TRAITS[hull].name.length).toBeGreaterThan(0);
      expect(hullText(hull).length).toBeLessThanOrEqual(40);
      expect(augmentById(traitOf(hull)).kind).toBe('hull');
    }
    expect(changed('needle')).toEqual(['scoop']);
    expect(statsOf([], [traitOf('needle')]).scoop).toBe(HULL_TRAITS.needle.gives.scoop);
    expect(changed('lantern')).toEqual(['shield']);
    expect(statsOf([], [traitOf('lantern')]).shield).toBe(HULL_TRAITS.lantern.gives.shield);
    expect(changed('anvil')).toEqual(['hull']);
    expect(statsOf([], [traitOf('anvil')]).hull).toBe(BASE_HULL + HULL_TRAITS.anvil.gives.hull);
  });

  it('is what a garage starts with, and can be read back off it', () => {
    for (const hull of HULL_IDS) {
      const garage = newGarage(7, hull);
      expect(garage.augments).toEqual([traitOf(hull)]);
      expect(hullFrom(garage.augments)).toBe(hull);
    }
    expect(newGarage(7).augments).toEqual([]);
    expect(hullFrom([])).toBeUndefined();
    expect(hullFrom(['banker', 'hull-anvil'])).toBe('anvil');
  });

  it('is never dealt: no offer of augments holds a hull rule', () => {
    expect(AUGMENTS.some((augment) => augment.kind === 'hull')).toBe(false);
    expect(HULL_AUGMENTS).toHaveLength(HULL_IDS.length);
    for (const seed of [1, 2, 3, 4, 5]) {
      const rng = makeRng(seed);
      for (let i = 0; i < 1000; i += 1) {
        const offer = dealAugments(i % 2 === 0 ? [] : ['hull-needle'], true, rng, AUGMENT_CHOICES);
        expect(offer.some((id) => id.startsWith('hull-'))).toBe(false);
      }
    }
  });

  it('is the player’s choice, and the nine rivals fly three of each', () => {
    for (const hull of HULL_IDS) {
      const season = newSeason(11, { hull });
      expect(hullFrom(playerOf(season).garage.augments)).toBe(hull);
      const rivals = season.racers.filter((racer) => !racer.isPlayer);
      expect(rivals).toHaveLength(FIELD - 1);
      for (const each of HULL_IDS) {
        expect(rivals.filter((racer) => hullFrom(racer.garage.augments) === each)).toHaveLength(3);
      }
      for (const rival of rivals) {
        expect(hullFrom(rival.garage.augments)).toBe(RIVALS.find((r) => r.id === rival.id)?.hull);
      }
    }
    expect(hullFrom(playerOf(newSeason(11)).garage.augments)).toBe(DEFAULT_HULL);
  });

  it('changes no dice: every racer is dealt the same first shop whichever hull the player took', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const shops = HULL_IDS.map((hull) => newSeason(seed, { hull }).racers.map((racer) => racer.garage));
      for (const dealt of shops) {
        // The player has not shopped: the window is the one the seed dealt.
        expect(dealt[0]?.shop).toEqual(shops[0]?.[0]?.shop);
        // The rivals have, and their garages are the same garages: the player's hull is nothing to them.
        expect(dealt.slice(1)).toEqual(shops[0]?.slice(1));
      }
    }
  });

  it('is deterministic: the same seed and hull, played to the end twice, is the same season', () => {
    for (const hull of HULL_IDS) expect(played(21, hull)).toEqual(played(21, hull));
  });

  it('keeps the old way of asking for a season: a style and the pacing laps', () => {
    expect(newSeason(5, 'allrounder', 0)).toEqual(newSeason(5, { style: 'allrounder', pacing: 0 }));
    expect(newSeason(5, 'racer')).toEqual(newSeason(5, { style: 'racer' }));
    expect(newSeason(5)).toEqual(newSeason(5, {}));
    expect(newSeason(5)).toEqual(newSeason(5, { hull: DEFAULT_HULL }));
  });

  it('lasts: after a whole season the hull is unchanged, and the augments are one for it plus one a stage ended', () => {
    for (const hull of HULL_IDS) {
      const season = played(31, hull);
      for (const racer of season.racers) {
        const flown = racer.isPlayer ? hull : RIVALS.find((r) => r.id === racer.id)?.hull;
        expect(hullFrom(racer.garage.augments), racer.id).toBe(flown);
        expect(racer.garage.augments[0], racer.id).toBe(traitOf(flown as HullId));
        const stages = STAGE_END.filter((end) => end <= racer.places.length && !(racer.out && racer.places.length === end)).length;
        expect(racer.garage.augments.length, racer.id).toBe(1 + stages);
      }
    }
  });

  it('is level: the same shopper finishes about as well on any of the three', () => {
    // A guard, not the measurement: `npm run arena:census -- --hull anvil` on 200 seasons is that, and
    // DESIGN.md carries its table. Over 16 seeds a paired difference in final rank has a standard error of
    // about half a rank, so this fails a hull that is a place and a half better than another and nothing
    // finer: it is here to catch a rule that breaks a hull, not to tune one.
    const seeds = Array.from({ length: 16 }, (_, i) => 1000 + 7919 * i);
    const rank = (hull: HullId): number =>
      seeds.reduce((sum, seed) => sum + standings(played(seed, hull)).findIndex((racer) => racer.isPlayer) + 1, 0) / seeds.length;
    const ranks = HULL_IDS.map(rank);
    expect(Math.max(...ranks) - Math.min(...ranks)).toBeLessThan(1.5);
  }, 300_000);
});
