// What stands beside the road: where each stretch that is something is, and
// where the thing pulling at a gravity well goes.
//
// The race does not read any of this — a well pulls the same wherever its hole
// is drawn. But a hole drawn on a road that ships fly is a lie about the
// circuit, so where it stands is worked out from the circuit and held by a
// test (`tests/arena/roadside.test.ts`), not left to the eye.
//
// Pure: no page, no renderer.

import { placeSmooth } from '../../sim/track';
import { stretchOf, type Layout, type Stretch } from '../sim/circuit';

/** One stretch of one road that is something: rock, a storm, a well, a dock, salvage. */
export interface StretchAt {
  readonly kind: Stretch;
  /** The middle of it, as a distance round the circuit. */
  readonly at: number;
  readonly route: number;
  readonly sector: number;
  /** Which side its road turns toward along it, 1 left and -1 right; left, on a straight. */
  readonly inside: 1 | -1;
}

/**
 * Every stretch of every road that is something. A road in several pieces of
 * the same thing is one stretch, with its middle in the middle of all of it.
 */
export const stretchesOf = (layout: Layout): StretchAt[] =>
  layout.track.sectors.flatMap((sector) =>
    sector.routes.flatMap((route, index) => {
      const spans = new Map<Stretch, { from: number; to: number }>();
      for (const band of route.bands) {
        const kind = stretchOf(band.properties);
        if (kind === undefined) continue;
        const span = spans.get(kind);
        if (span === undefined) spans.set(kind, { from: band.start, to: band.end });
        else spans.set(kind, { from: Math.min(span.from, band.start), to: Math.max(span.to, band.end) });
      }
      return [...spans].map(([kind, span]) => {
        // Which way the road turns under it, added up along it.
        let turned = 0;
        route.samples.forEach((sample, i) => {
          const along = route.cum[i] ?? 0;
          if (along >= span.from && along <= span.to) turned += sample.turn;
        });
        return {
          kind,
          at: sector.start + ((span.from + span.to) / 2 / route.length) * (sector.end - sector.start),
          route: index,
          sector: sector.index,
          inside: turned < 0 ? (-1 as const) : (1 as const),
        };
      });
    }),
  );

/** How far off the edge of its road what is pulling at a well stands. */
export const WELL_CLEAR = 30;
/** How far its middle keeps from the edge of any road: its own radius as it is drawn, and no more. */
export const WELL_ROOM = 11.5;

/**
 * How near the middle of any road is to a place: `offset` off the middle of
 * one road (positive to its left) at a distance round the circuit.
 */
export function roomAt(layout: Layout, distance: number, route: number, offset: number): number {
  const here = placeSmooth(layout.track, distance, route);
  const x = here.pos.x - Math.sin(here.heading) * offset;
  const y = here.pos.y + Math.cos(here.heading) * offset;
  let least = Infinity;
  for (const sector of layout.track.sectors) {
    for (const road of sector.routes) {
      for (const sample of road.samples) least = Math.min(least, Math.hypot(sample.pos.x - x, sample.pos.y - y));
    }
  }
  return least;
}

/**
 * Where what is pulling at a well stands, as a distance off the middle of its
 * road: positive to the left. On the inside of the bend the well holds a ship
 * in, just off the edge of the road (`edge` is the road's half width) — unless
 * a road is there, this one come back round or the other arm of a fork; then
 * on the outside, and then further off either way. It is never stood on a
 * road while there is anywhere else to stand it.
 */
export function wellOffset(layout: Layout, well: StretchAt, edge: number): number {
  const off = edge + WELL_CLEAR;
  const tries = [well.inside * off, -well.inside * off, well.inside * (off + WELL_CLEAR), -well.inside * (off + WELL_CLEAR)];
  let best = tries[0] as number;
  let most = -Infinity;
  for (const offset of tries) {
    const room = roomAt(layout, well.at, well.route, offset);
    if (room >= edge + WELL_ROOM) return offset;
    if (room > most) {
      most = room;
      best = offset;
    }
  }
  return best;
}
