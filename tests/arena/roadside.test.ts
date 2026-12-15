import { describe, expect, it } from 'vitest';
import { roomAt, stretchesOf, WELL_CLEAR, WELL_ROOM, wellOffset } from '../../src/arena/app/roadside';
import { circuitFor, stretchOf, type Layout } from '../../src/arena/sim/circuit';
import { stripFor } from '../../src/arena/sim/strip';
import { FIELD, ROAD_HALF_WIDTH, SOLO_LANE } from '../../src/arena/sim/tuning';

/**
 * A gravity well is drawn as a thing beside the road, and where it is drawn
 * is worked out, not placed by hand: forty seasons' circuits at every stage,
 * and their strips. The first way this was written stood the hole on the
 * inside of the bend whatever was there. Over these 200 circuits that was
 * another road — the other arm of the fork — for 16 of their 126 wells, and
 * on the strip, where the way back runs down the left, for 136 of 149.
 */
const RING = ROAD_HALF_WIDTH;
const STRIP = (FIELD * SOLO_LANE) / 2;
const roads: { name: string; layout: Layout; edge: number }[] = [];
for (let seed = 1; seed <= 40; seed += 1) {
  for (const round of [1, 3, 5, 9, 13]) roads.push({ name: `season ${seed}, race ${round + 1}`, layout: circuitFor(seed, round), edge: RING });
  for (const stage of [0, 1, 2, 3]) roads.push({ name: `season ${seed}, strip ${stage + 1}`, layout: stripFor(seed, stage).layout, edge: STRIP });
}

describe('what stands beside the road', () => {
  it('finds every stretch that is something once, in the middle of it, on its own road', () => {
    for (const { name, layout } of roads.slice(0, 60)) {
      const found = stretchesOf(layout);
      for (const sector of layout.track.sectors) {
        sector.routes.forEach((route, index) => {
          const kinds = new Set(route.bands.map((band) => stretchOf(band.properties)).filter((kind) => kind !== undefined));
          const here = found.filter((stretch) => stretch.sector === sector.index && stretch.route === index);
          expect(here.map((stretch) => stretch.kind).sort(), name).toEqual([...kinds].sort());
          for (const stretch of here) {
            expect(stretch.at, name).toBeGreaterThanOrEqual(sector.start);
            expect(stretch.at, name).toBeLessThanOrEqual(sector.end);
          }
        });
      }
    }
  });

  it('never stands a well on a road: its own, or the other arm of a fork', () => {
    let wells = 0;
    let moved = 0;
    for (const { name, layout, edge } of roads) {
      for (const well of stretchesOf(layout).filter((stretch) => stretch.kind === 'well')) {
        wells += 1;
        const offset = wellOffset(layout, well, edge);
        expect(roomAt(layout, well.at, well.route, offset), name).toBeGreaterThanOrEqual(edge + WELL_ROOM);
        // Beside its own road, and no further off than it has to be.
        expect(Math.abs(offset), name).toBeGreaterThanOrEqual(edge + WELL_CLEAR);
        expect(Math.abs(offset), name).toBeLessThanOrEqual(edge + 2 * WELL_CLEAR);
        // On the inside of its bend wherever the inside is free.
        const inside = well.inside * (edge + WELL_CLEAR);
        if (roomAt(layout, well.at, well.route, inside) >= edge + WELL_ROOM) expect(offset, name).toBe(inside);
        else moved += 1;
      }
    }
    // Enough of them to mean something, and some of them the case the rule is for.
    expect(wells).toBeGreaterThan(50);
    expect(moved).toBeGreaterThan(0);
  });
});
