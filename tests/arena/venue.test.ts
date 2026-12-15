import { describe, expect, it } from 'vitest';
import { STAGE_COUNT, VENUES, venueOf } from '../../src/arena/app/venue';
import { stageOf, TESSALY_RING } from '../../src/arena/sim/circuit';
import { stripFor } from '../../src/arena/sim/strip';
import { ROUNDS, STAGE_END } from '../../src/arena/sim/tuning';
import { hasSky } from '../../src/render3d/sky';

/**
 * Where a race is flown is only a picture, so little of it can be held by a
 * number. What can: that every race of a season is somewhere, that the place
 * changes when the stage does and at no other time, and that every place named
 * is one the renderer has a sky written for — a name it does not know is drawn
 * as a sky made up from the letters, and nothing would say so.
 */
describe('where a season is flown', () => {
  it('has a venue for each stage, no two the same', () => {
    expect(VENUES.length).toBe(STAGE_COUNT);
    expect(STAGE_COUNT).toBe(STAGE_END.length + 1);
    expect(new Set(VENUES).size).toBe(VENUES.length);
  });

  it('names one for every race, and changes it when the stage ends and at no other time', () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      expect(venueOf(round)).toBe(VENUES[stageOf(round)]);
      if (round === 0) continue;
      const moved = venueOf(round) !== venueOf(round - 1);
      expect(moved, `race ${round + 1}`).toBe((STAGE_END as readonly number[]).includes(round));
    }
  });

  it('starts where the ring is from, and flies the final at the last of them', () => {
    expect(venueOf(0)).toBe(TESSALY_RING.name);
    expect(venueOf(ROUNDS - 1)).toBe(VENUES[VENUES.length - 1]);
    // A round that is not a race of the season is still somewhere.
    expect(venueOf(-1)).toBe(VENUES[0]);
    expect(venueOf(ROUNDS + 3)).toBe(VENUES[VENUES.length - 1]);
  });

  it('names only places the renderer has a sky written for, and the strip has one of its own', () => {
    for (const venue of VENUES) expect(hasSky(venue), venue).toBe(true);
    expect(hasSky(stripFor(1, 0).layout.track.name)).toBe(true);
    expect((VENUES as readonly string[]).includes(stripFor(1, 0).layout.track.name)).toBe(false);
    expect(hasSky('Nowhere At All')).toBe(false);
  });
});
