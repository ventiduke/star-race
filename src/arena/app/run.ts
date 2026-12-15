// A stored run, turned back into the moment it was stored at.
//
// A race is committed when it is run: from then on the save says "this race
// has been run" beside the season it was run from. Coming back, the race is
// computed again from that season — the rules are pure, so it is the same race
// to the last tick — and the player is put where they were: on its results,
// not back in the garage with the dice known.
//
// Pure: no page, no storage.

import { endStage, playRound, type RoundResult, type Season, type StageEnd } from '../sim/season';
import type { DashTake } from '../sim/dash';
import type { Run } from './store';

export type Moment =
  /** Between races: the garage, or whatever the season itself is waiting on. */
  | { readonly at: 'garage'; readonly season: Season }
  /** A race has been run and its sheet has not been left. */
  | { readonly at: 'results'; readonly season: Season; readonly result: RoundResult }
  /** The dash has been flown and its sheet has not been left. */
  | { readonly at: 'dashdone'; readonly season: Season; readonly takes: readonly DashTake[]; readonly end: StageEnd };

/** The race a season is about to run, run: the same call the Race button makes. */
export const runRound = (season: Season): RoundResult => playRound(season, undefined, true);

export function momentOf(run: Run): Moment {
  const { season, stand } = run;
  if (stand?.kind === 'results') return { at: 'results', season, result: runRound(season) };
  if (stand?.kind === 'dashdone') return { at: 'dashdone', season, takes: stand.takes, end: endStage(season, stand.takes) };
  return { at: 'garage', season };
}

/**
 * The season as far as a saved run has really got: a race whose results are up,
 * or a dash whose sheet is up, has been flown and paid on the sheet, though the
 * run keeps the season from before it (the sheet is made again on a reload).
 * What a season given up is paid for.
 */
export function reachedOf(run: Run): Season {
  const moment = momentOf(run);
  return moment.at === 'results' ? moment.result.season : moment.at === 'dashdone' ? moment.end.season : moment.season;
}
