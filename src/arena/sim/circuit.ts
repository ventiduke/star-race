// The circuit the arena game is raced on, and what the race reads off it.
//
// One circuit, on purpose. A build is easier to judge when the question it is
// answering does not change every race; more circuits come back when the rules
// they would vary are known to be fun.
//
// The shape is authored in the same pieces every track in this repo is — a
// straight is `S`, a bend is `B` — because the renderer already knows how to
// draw those. What this file adds is the *reading*: unit by unit, is this a
// straight, a corner (and how tight), or a debris field.

import { assemblePlan, B, P, S, sector, type Track } from '../../sim/track';
import { TIGHT_RADIUS } from './tuning';

// A half, walked twice. Half a lap that turns through exactly 180° closes on
// itself when repeated, so the loop cannot fail to shut. Each half is the four
// things a build can be good at, in order: a straight to be fast on, a sweep to
// carry speed through, a chicane and a hairpin to have grip for — and the run
// out of the hairpin to have acceleration for.
const SWEEP = [B(84, 90), S(72)];
const CHICANE = [B(48, -60), S(24), B(48, 60), S(60)];
const HAIRPIN = [B(40, 90)];

export const TESSALY_RING: Track = assemblePlan({
  name: 'Tessaly Ring',
  shape: 'short · two straights, two chicanes, two hairpins',
  par: 0,
  ring: [
    sector('front', 'The front straight', [S(380), ...SWEEP, ...CHICANE, ...HAIRPIN]),
    sector('back', 'The back straight', [
      S(131),
      // The one stretch that hurts. On the fast line, so nobody avoids it:
      // what a ship brings to it is hull and shields.
      P(S(118), { environment: 'debris' }),
      S(131),
      ...SWEEP,
      ...CHICANE,
      ...HAIRPIN,
    ]),
  ],
});

export interface Corner {
  readonly index: number;
  /** Where it starts and ends, in whole units from the line. */
  readonly start: number;
  readonly end: number;
  readonly radius: number;
  /** +1 turning left, -1 turning right. */
  readonly turn: number;
  /** Tight enough to be run wide in. */
  readonly tight: boolean;
}

/** The circuit as the race reads it: one entry per unit of road. */
export interface Layout {
  readonly track: Track;
  /** Whole units in a lap. */
  readonly length: number;
  /** Radius of the bend at each unit, 0 on a straight. */
  readonly radius: Float32Array;
  /** Which corner each unit is in, or -1. */
  readonly cornerAt: Int16Array;
  readonly debris: Uint8Array;
  readonly corners: readonly Corner[];
  /** Share of the lap that is straight, corner and debris: what the track asks for. */
  readonly makeup: { readonly straight: number; readonly corner: number; readonly debris: number };
}

export function layoutOf(track: Track): Layout {
  const length = Math.round(track.length);
  const radius = new Float32Array(length);
  const turn = new Int8Array(length);
  const debris = new Uint8Array(length);
  const cornerAt = new Int16Array(length).fill(-1);

  // Straight from the bends the track was built with, not from sampling: a
  // sample every three units would smear a corner's edge across three of ours.
  for (const bend of track.bends) {
    for (let u = Math.ceil(bend.start); u < bend.end; u += 1) {
      const i = ((u % length) + length) % length;
      radius[i] = bend.radius;
      turn[i] = bend.turn;
    }
  }
  for (const band of track.bands) {
    if (band.properties.environment !== 'debris') continue;
    for (let u = Math.ceil(band.start); u < band.end; u += 1) {
      debris[((u % length) + length) % length] = 1;
    }
  }

  const corners: Corner[] = [];
  let u = 0;
  while (u < length) {
    if ((radius[u] as number) === 0) {
      u += 1;
      continue;
    }
    const start = u;
    const r = radius[u] as number;
    const t = turn[u] as number;
    while (u < length && radius[u] === r && turn[u] === t) u += 1;
    const index = corners.length;
    corners.push({ index, start, end: u, radius: r, turn: t, tight: r <= TIGHT_RADIUS });
    for (let i = start; i < u; i += 1) cornerAt[i] = index;
  }

  // A corner that straddles the line is one corner, not two: without this the
  // last hairpin of the lap would be entered twice and could be run wide twice.
  const first = corners[0];
  const last = corners[corners.length - 1];
  if (
    first !== undefined &&
    last !== undefined &&
    first !== last &&
    first.start === 0 &&
    last.end === length &&
    first.radius === last.radius &&
    first.turn === last.turn
  ) {
    corners.shift();
    for (let i = 0; i < length; i += 1) {
      const c = cornerAt[i] as number;
      if (c === 0) cornerAt[i] = corners.length - 1;
      else if (c > 0) cornerAt[i] = c - 1;
    }
    corners.forEach((corner, index) => {
      corners[index] = { ...corner, index };
    });
  }

  let bent = 0;
  let rough = 0;
  for (let i = 0; i < length; i += 1) {
    if ((radius[i] as number) > 0) bent += 1;
    if (debris[i] === 1) rough += 1;
  }
  return {
    track,
    length,
    radius,
    cornerAt,
    debris,
    corners,
    makeup: {
      straight: (length - bent) / length,
      corner: bent / length,
      debris: rough / length,
    },
  };
}

export const ARENA: Layout = layoutOf(TESSALY_RING);
