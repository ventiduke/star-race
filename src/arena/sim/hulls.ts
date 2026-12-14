// The hull: what a ship is before anything is bolted to it.
//
// Chosen once, before the season, and kept. A hull is a shape — the one thing
// about a ship that can be told from forty pixels away — and one line of
// rule, so that the shape says something: the winged one is the one that
// comes past on the tow. Its rule is carried as the racer's first augment, in
// the terms every other bonus is in, so nothing downstream learns a new word:
// the race, the solo run, the dash and the garage's what-ifs all read a ship
// from its parts and its augments, and a rule that rides there cannot be
// forgotten by any of them.

import { HULL_TRAITS } from './tuning';

export type HullId = keyof typeof HULL_TRAITS;

export const HULL_IDS = Object.keys(HULL_TRAITS) as readonly HullId[];

export const HULL_NAME: Record<HullId, string> = { needle: 'Needle', lantern: 'Lantern', anvil: 'Anvil' };

/** The hull a racer flies when nobody has said. */
export const DEFAULT_HULL: HullId = 'needle';

/** The id a hull's rule goes by among a racer's augments. */
export const traitOf = (hull: HullId): string => `hull-${hull}`;

/** The hull a list of augments was started with, if it was started with one. */
export function hullFrom(augments: readonly string[]): HullId | undefined {
  return HULL_IDS.find((hull) => augments.includes(traitOf(hull)));
}
