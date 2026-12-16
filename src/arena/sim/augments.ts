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

/**
 * `hull` is the rule a racer's hull carries: held from before the first race, and never dealt.
 * `build` is one a ship is built around: a set nearer, the bench in the set, a Vault or Tempo of its own.
 */
export type AugmentKind = 'ship' | 'money' | 'rule' | 'build' | 'emblem' | 'hull';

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
  /** Keystone: whichever set the ship holds most of counts this many more toward it (`tally`). */
  readonly keystone?: number;
  /** Reserves: every mod on the bench counts toward its set, though not its stats (`tally`). */
  readonly reserves?: true;
  /** Supply Line: a free copy of the mod nearest its next star, the moment it is taken and at every stage end after (`supplyOf`). */
  readonly supply?: true;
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
  { id: 'launch-control', name: 'Launch Control', kind: 'ship', gives: { accel: 12 } },
  // Until 2026-12-15: Grip 18, Accel 22, Hull 70, and wrecks half as long. Each was worth two and a half to four
  // times the median augment (`arena:worth`, and `arena:worth -- --season`); cut to about twice it at most.
  { id: 'downforce', name: 'Downforce', kind: 'ship', gives: { grip: 10 } },
  { id: 'reinforced', name: 'Reinforced', kind: 'ship', gives: { hull: 45 } },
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
  { id: 'second-wind', name: 'Second Wind', kind: 'rule', gives: { stall: 0.7 } },
  { id: 'steady-hands', name: 'Steady Hands', kind: 'rule', gives: { steady: 0 } },
  { id: 'slipstreamer', name: 'Slipstreamer', kind: 'rule', gives: { scoop: 1 } },
  // --- Since twenty-three (2026-12-15): ones that change how a ship is built, or a season played ---
  // A build: the set you are furthest into is a step nearer, whatever its count — one more was worth 0.10 places a race.
  { id: 'keystone', name: 'Keystone', kind: 'build', keystone: 2 },
  // A build: the bench is where a set is kept, so a ship can be built for speed and still hold one.
  { id: 'reserves', name: 'Reserves', kind: 'build', reserves: true },
  { id: 'hot-restart', name: 'Hot Restart', kind: 'rule', gives: { relaunch: true } },
  // A season: the back of the field is where it is fast, so a bad start is not the end of a race.
  { id: 'underdog', name: 'Underdog', kind: 'rule', gives: { chase: 0.12 } },
  // A season: copies come to you, so it pays to hold mods one short of a star.
  { id: 'supply-line', name: 'Supply Line', kind: 'money', supply: true },
  { id: 'scholar', name: 'Scholar', kind: 'money', gives: { study: 2 } },
  // Vault: a vault of your own, without a part of the set — and on top of a Vault set's. It paid back ×1.5 and cost
  // the ship that took it 0.14 places a race: money locked away is money not spent.
  { id: 'strongroom', name: 'Strongroom', kind: 'build', gives: { bank: 2, bankBack: 2 } },
  // Tempo: a little momentum of your own, and every race ends where the next begins.
  { id: 'cadence', name: 'Cadence', kind: 'build', gives: { tempo: 0.05, carry: true } },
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
