// Where a race is flown.
//
// The ring is the same ring all season; what is under it is not. Each stage of
// a season is somewhere else, so a player four races in can see that they are,
// and the final looks like one. Only the picture changes: nothing here is read
// by the simulation, and a race is the same race under any sky.
//
// Pure: no page, no renderer. The names are the ones `render3d/sky.ts` has a
// sky written for, and `tests/arena/stage.test.ts` holds the two lists together.

import { STAGE_END } from '../sim/tuning';
import { stageOf } from '../sim/circuit';

/** One for each stage of a season, in order. The last is where the final is flown. */
export const VENUES = ['Tessaly Ring', 'Halo Deep', 'Cinder Reach', 'Umbra Gate'] as const;
export type VenueName = (typeof VENUES)[number];

/** How many stages a season has: one after each stage end, and the first. */
export const STAGES = STAGE_END.length + 1;

/** Where a race is flown, by the round it is (from 0). A round past the end is flown where the final is. */
export const venueOf = (round: number): VenueName =>
  VENUES[Math.max(0, Math.min(VENUES.length - 1, stageOf(round)))] as VenueName;
