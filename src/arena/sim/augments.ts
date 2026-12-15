// Augments: one of three, taken at the end of each stage but the last, kept for the rest of the season.
//
// A part is something you buy and can sell. An augment is something that
// happens to you: three are offered, one is taken, and it bends the season
// from then on. They are where a build gets its odd corner — the emblem that
// finishes a faction the shop would not deal, the perk that makes banking pay,
// the rule that stops applying to one ship.

import type { Rng } from '../../sim/rng';
import { foldEffects, type Effect } from './effect';
import { HULL_IDS, traitOf } from './hulls';
import { FACTION_NAME, type Faction } from './parts';
import { HULL_TRAITS } from './tuning';

/** `hull` is the rule a racer's hull carries: held from before the first race, and never dealt. */
export type AugmentKind = 'ship' | 'money' | 'rule' | 'emblem' | 'hull';

/**
 * An augment: what it gives for the rest of the season, as an `Effect` in the
 * same terms a part or a set gives in, and what it hands over once. Its words
 * are written from these (describe.ts).
 */
export interface AugmentDef {
  readonly id: string;
  readonly name: string;
  readonly kind: AugmentKind;
  /** What it gives from the moment it is taken: the ship's numbers, and the money ones. */
  readonly gives?: Effect;
  /** Counts as one more part of a faction, toward its set. */
  readonly emblem?: Faction;
  /** Credits the moment it is taken. */
  readonly credits?: number;
  /** A slot the moment it is taken. */
  readonly slot?: boolean;
}

const emblem = (key: Faction): AugmentDef => ({
  id: `emblem-${key}`,
  name: `${FACTION_NAME[key]} Emblem`,
  kind: 'emblem',
  emblem: key,
});

export const AUGMENTS: readonly AugmentDef[] = [
  // --- The ship --------------------------------------------------------------
  { id: 'overtuned', name: 'Overtuned', kind: 'ship', gives: { speed: 18 } },
  { id: 'launch-control', name: 'Launch Control', kind: 'ship', gives: { accel: 22 } },
  { id: 'downforce', name: 'Downforce', kind: 'ship', gives: { grip: 18 } },
  { id: 'reinforced', name: 'Reinforced', kind: 'ship', gives: { hull: 70 } },
  { id: 'deflectors', name: 'Deflectors', kind: 'ship', gives: { shield: 50 } },
  { id: 'overclock', name: 'Overclock', kind: 'ship', gives: { reactor: 35 } },
  // --- The money -------------------------------------------------------------
  { id: 'sponsor', name: 'Sponsor', kind: 'money', gives: { income: 2 } },
  { id: 'windfall', name: 'Windfall', kind: 'money', credits: 10 },
  { id: 'extra-bay', name: 'Extra Bay', kind: 'money', slot: true },
  { id: 'banker', name: 'Banker', kind: 'money', gives: { interest: 3 } },
  { id: 'dealer', name: 'Dealer', kind: 'money', gives: { rerolls: 1 } },
  // --- The rules -------------------------------------------------------------
  { id: 'clean-air', name: 'Clean Air', kind: 'rule', gives: { debris: 0 } },
  { id: 'second-wind', name: 'Second Wind', kind: 'rule', gives: { stall: 0.5 } },
  { id: 'steady-hands', name: 'Steady Hands', kind: 'rule', gives: { steady: 0 } },
  { id: 'slipstreamer', name: 'Slipstreamer', kind: 'rule', gives: { scoop: 1 } },
  // --- Emblems ---------------------------------------------------------------
  emblem('helix'),
  emblem('forge'),
  emblem('aegis'),
  emblem('drift'),
  emblem('vault'),
  emblem('tempo'),
];

/**
 * What each hull does, as the augment its racer starts the season holding.
 * Never dealt: `AUGMENTS` is what an offer is drawn from, and these are not in it.
 */
export const HULL_AUGMENTS: readonly AugmentDef[] = HULL_IDS.map((hull) => {
  const { name, gives } = HULL_TRAITS[hull];
  return { id: traitOf(hull), name, kind: 'hull', gives };
});

const BY_ID = new Map([...AUGMENTS, ...HULL_AUGMENTS].map((augment) => [augment.id, augment]));

export function augmentById(id: string): AugmentDef {
  const augment = BY_ID.get(id);
  if (augment === undefined) throw new Error(`No such augment: ${id}`);
  return augment;
}

/**
 * Deal an offer: distinct augments the racer does not already hold. `canGrow`
 * is whether another slot would mean anything — a ship at its limit is not
 * offered one.
 */
export function dealAugments(
  held: readonly string[],
  canGrow: boolean,
  rng: Rng,
  count: number,
): string[] {
  const pool = AUGMENTS.filter(
    (augment) => !held.includes(augment.id) && (augment.slot !== true || canGrow),
  ).map((augment) => augment.id);
  const offer: string[] = [];
  while (offer.length < count && pool.length > 0) {
    const i = Math.floor(rng.unitInterval() * pool.length);
    offer.push(pool.splice(i, 1)[0] as string);
  }
  return offer;
}

/** What a list of augments adds up to off the track: the money ones, folded by the same rule as everything else. */
export function perksOf(augments: readonly string[]): {
  income: number;
  interest: number;
  rerolls: number;
} {
  const { income, interest, rerolls } = foldEffects(
    augments.flatMap((id) => {
      const gives = augmentById(id).gives;
      return gives === undefined ? [] : [gives];
    }),
  );
  return { income, interest, rerolls };
}
