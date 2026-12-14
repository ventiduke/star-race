// Augments: one of three, taken at the end of each stage but the last, kept for the rest of the season.
//
// A part is something you buy and can sell. An augment is something that
// happens to you: three are offered, one is taken, and it bends the season
// from then on. They are where a build gets its odd corner — the emblem that
// finishes a faction the shop would not deal, the perk that makes banking pay,
// the rule that stops applying to one ship.

import type { Rng } from '../../sim/rng';
import type { Bonus } from './build';
import { HULL_IDS, traitOf } from './hulls';
import { FACTION_NAME, type Faction } from './parts';
import { HULL_TRAITS } from './tuning';

/** `hull` is the rule a racer's hull carries: held from before the first race, and never dealt. */
export type AugmentKind = 'ship' | 'money' | 'rule' | 'emblem' | 'hull';

export interface AugmentDef {
  readonly id: string;
  readonly name: string;
  readonly kind: AugmentKind;
  /** One line: what it does. */
  readonly blurb: string;
  /** What it adds to the ship, in the same terms a set does. */
  readonly bonus?: Bonus;
  /** Counts as one more part of a faction, toward its set. */
  readonly emblem?: Faction;
  /** Credits after every race. */
  readonly income?: number;
  /** Credits the moment it is taken. */
  readonly credits?: number;
  /** A slot the moment it is taken. */
  readonly slot?: boolean;
  /** Raises the most interest a race can pay. */
  readonly interest?: number;
  /** Free rerolls in every shop. */
  readonly rerolls?: number;
}

const emblem = (key: Faction): AugmentDef => ({
  id: `emblem-${key}`,
  name: `${FACTION_NAME[key]} Emblem`,
  kind: 'emblem',
  blurb: `Counts as one more ${FACTION_NAME[key]} part toward its set.`,
  emblem: key,
});

export const AUGMENTS: readonly AugmentDef[] = [
  // --- The ship --------------------------------------------------------------
  { id: 'overtuned', name: 'Overtuned', kind: 'ship', blurb: '+18 Speed.', bonus: { speed: 18 } },
  { id: 'launch-control', name: 'Launch Control', kind: 'ship', blurb: '+22 Accel.', bonus: { accel: 22 } },
  { id: 'downforce', name: 'Downforce', kind: 'ship', blurb: '+18 Grip.', bonus: { grip: 18 } },
  { id: 'reinforced', name: 'Reinforced', kind: 'ship', blurb: '+70 Hull.', bonus: { hull: 70 } },
  { id: 'deflectors', name: 'Deflectors', kind: 'ship', blurb: '+50 Shield.', bonus: { shield: 50 } },
  { id: 'overclock', name: 'Overclock', kind: 'ship', blurb: '+35 Reactor.', bonus: { reactor: 35 } },
  // --- The money -------------------------------------------------------------
  { id: 'sponsor', name: 'Sponsor', kind: 'money', blurb: '+2 credits after every race.', income: 2 },
  { id: 'windfall', name: 'Windfall', kind: 'money', blurb: '+10 credits, now.', credits: 10 },
  { id: 'extra-bay', name: 'Extra Bay', kind: 'money', blurb: 'One more slot, now, for nothing.', slot: true },
  { id: 'banker', name: 'Banker', kind: 'money', blurb: 'Interest can pay up to 3 more a race.', interest: 3 },
  { id: 'dealer', name: 'Dealer', kind: 'money', blurb: 'The first reroll in every shop is free.', rerolls: 1 },
  // --- The rules -------------------------------------------------------------
  { id: 'clean-air', name: 'Clean Air', kind: 'rule', blurb: 'The debris field does nothing to you.', bonus: { debris: 0 } },
  { id: 'second-wind', name: 'Second Wind', kind: 'rule', blurb: 'Your wrecks last half as long.', bonus: { stall: 0.5 } },
  { id: 'steady-hands', name: 'Steady Hands', kind: 'rule', blurb: 'You never run wide.', bonus: { steady: 0 } },
  { id: 'slipstreamer', name: 'Slipstreamer', kind: 'rule', blurb: 'Your tow is twice as strong.', bonus: { tow: 1 } },
  // --- Emblems ---------------------------------------------------------------
  emblem('helix'),
  emblem('forge'),
  emblem('aegis'),
  emblem('drift'),
];

/**
 * What each hull does, as the augment its racer starts the season holding.
 * Never dealt: `AUGMENTS` is what an offer is drawn from, and these are not in it.
 */
export const HULL_AUGMENTS: readonly AugmentDef[] = HULL_IDS.map((hull) => {
  const { name, text, ...bonus } = HULL_TRAITS[hull];
  return { id: traitOf(hull), name, kind: 'hull', blurb: text, bonus };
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

/** What a list of augments adds up to off the track: the money ones. */
export function perksOf(augments: readonly string[]): {
  income: number;
  interest: number;
  rerolls: number;
} {
  let income = 0;
  let interest = 0;
  let rerolls = 0;
  for (const id of augments) {
    const augment = augmentById(id);
    income += augment.income ?? 0;
    interest += augment.interest ?? 0;
    rerolls += augment.rerolls ?? 0;
  }
  return { income, interest, rerolls };
}
