// Renown: what a season was worth, read off what the season did.
//
// It is counted from the sim's own record of the season (`summaryOf`) and
// from nothing else, so it cannot be earned by anything but playing, and it
// never reaches a race. `renownOf` is the whole of it, itemised; `earnedSoFar`
// is the part a results sheet can show growing, race by race.
//
// **How the parts add up.** A season's Renown is one sum, multiplied by its
// league and rounded once: `total = round(raw × times)`. The part earned on
// the track — races, solo runs, the dash, cuts survived — is known as the
// season goes; `earnedSoFar` is that part, multiplied and rounded the same
// way. So the "+N Renown" of a round is `earnedSoFar(after) − earnedSoFar(before)`,
// those add up to `earnedSoFar` of the finished season exactly, and the
// season's own sheet pays the rest: `total − earnedSoFar`, which is the
// championship place, a first season on a hull and the contracts, with
// their share of the league's multiplier.

import type { League } from '../sim/brain';
import { HULL_NAME } from '../sim/hulls';
import type { SeasonSummary } from '../sim/summary';
import { LEAGUES } from '../sim/tuning';
import { RENOWN } from './numbers';

export type RenownKey = 'races' | 'solos' | 'dash' | 'cuts' | 'final' | 'hull' | `contract:${string}`;

/** One line of what a season paid. Amounts are before the league multiplies them. */
export interface RenownItem {
  readonly key: RenownKey;
  readonly label: string;
  /** How many of the thing there were: races flown, cuts survived. 1 for a thing there is one of. */
  readonly count: number;
  readonly amount: number;
}

/** What a season pays beyond what its summary says: these come from the profile. */
export interface RenownExtras {
  /** Nobody has flown a season on this hull before. */
  readonly firstOnHull?: boolean;
  /** The contracts the season completed, and what each pays. */
  readonly contracts?: readonly { readonly id: string; readonly name: string; readonly renown: number }[];
}

export interface Renown {
  /** Every line that paid something, in the order a sheet would say them. */
  readonly items: readonly RenownItem[];
  /** The lines added up. */
  readonly raw: number;
  readonly league: League;
  /** What the league multiplies by. */
  readonly times: number;
  /** What the league added: `total − raw`. */
  readonly bonus: number;
  /** What is paid: `round(raw × times)`. */
  readonly total: number;
}

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const at = (table: readonly number[], place: number): number => table[place - 1] ?? 0;
const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

/** What the league multiplies a season's Renown by. */
export const leagueTimes = (league: League): number => LEAGUES[league]?.renown ?? 1;

/** The lines a season earns on the track: known as it goes, and never taken back. */
function trackItems(summary: SeasonSummary): RenownItem[] {
  const items: RenownItem[] = [
    { key: 'races', label: 'Races', count: summary.places.length, amount: sum(summary.places.map((place) => at(RENOWN.race, place))) },
    { key: 'solos', label: 'Solo runs', count: summary.soloPlaces.length, amount: sum(summary.soloPlaces.map((place) => at(RENOWN.solo, place))) },
    { key: 'dash', label: 'Dash rewards', count: summary.dashRewards, amount: summary.dashRewards * RENOWN.dash },
    { key: 'cuts', label: 'Cuts survived', count: summary.cutsSurvived, amount: summary.cutsSurvived * RENOWN.cut },
  ];
  return items.filter((item) => item.amount > 0);
}

const paid = (raw: number, league: League): number => Math.round(raw * leagueTimes(league));

/**
 * What the season has earned on the track so far, as it will be paid: the
 * running figure behind a results sheet's "+N Renown".
 */
export const earnedSoFar = (summary: SeasonSummary): number => paid(sum(trackItems(summary).map((item) => item.amount)), summary.league);

/** What one round added: the season's summary before it and after it. Never below nothing. */
export const renownGain = (before: SeasonSummary, after: SeasonSummary): number => Math.max(0, earnedSoFar(after) - earnedSoFar(before));

/**
 * Everything a season pays, itemised and totalled. A season that was
 * abandoned, or has not been run to its end, has no championship place and
 * is paid for everything else it did.
 */
export function renownOf(summary: SeasonSummary, extras: RenownExtras = {}): Renown {
  const items = trackItems(summary);
  if (summary.complete && summary.rank >= 1) {
    const amount = at(RENOWN.final, summary.rank);
    if (amount > 0) items.push({ key: 'final', label: `Championship: ${ORDINAL[summary.rank - 1] ?? summary.rank}`, count: 1, amount });
  }
  if (extras.firstOnHull === true && summary.races > 0) {
    items.push({ key: 'hull', label: `First season on the ${HULL_NAME[summary.hull]}`, count: 1, amount: RENOWN.hull });
  }
  for (const contract of extras.contracts ?? []) {
    items.push({ key: `contract:${contract.id}`, label: `Contract: ${contract.name}`, count: 1, amount: contract.renown });
  }
  const raw = sum(items.map((item) => item.amount));
  const total = paid(raw, summary.league);
  return { items, raw, league: summary.league, times: leagueTimes(summary.league), bonus: total - raw, total };
}
