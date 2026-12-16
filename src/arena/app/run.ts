// A stored run, turned back into the moment it was stored at.
//
// A race is committed when it is run: from then on the save says "this race
// has been run" beside the season it was run from. Coming back, the race is
// computed again from that season — the rules are pure, so it is the same race
// to the last tick — and the player is put where they were: on its results,
// not back in the garage with the dice known.
//
// It also says what a load of the page opens on (`bootOf`), and where a season in progress stands in words a
// home screen can say (`homeOf`).
//
// Pure: no page, no storage.

import { endStage, lengthOf, phaseOf, playerOf, playRound, shapeOf, standings, type RoundResult, type Season, type StageEnd } from '../sim/season';
import type { DashTake } from '../sim/dash';
import type { League } from '../sim/brain';
import { DEFAULT_HULL, hullFrom, type HullId } from '../sim/hulls';
import { PACING_LAPS, type SeasonLength } from '../sim/tuning';
import type { SeasonChoice } from '../meta/profile';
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

// ---------------------------------------------------------------------------
// The home screen: what a load opens on, and what Continue goes back to
// ---------------------------------------------------------------------------

/**
 * What a load of the page opens on, from what was saved and what the address asks for.
 *
 * - `home`: the screen a season starts from. With `run`, a season in progress that Continue picks up
 *   exactly where it was left (`momentOf`); without, nothing to pick up.
 * - `over`: a season that has ended, on its own sheet (it was paid once; showing it again pays nothing).
 * - `resume`: the address named the season that is saved (`?seed=`): straight back into it, no home screen.
 * - `seed`: the address named another season: begun at once, and the one saved, if any, given up and paid for what
 *   was done in it (`giveUp`).
 */
export type Boot =
  | { readonly at: 'home'; readonly run?: Run }
  | { readonly at: 'over'; readonly run: Run }
  | { readonly at: 'resume'; readonly run: Run }
  | { readonly at: 'seed'; readonly seed: number; readonly giveUp?: Run };

export function bootOf(saved: Run | undefined, wanted: number | undefined): Boot {
  if (wanted !== undefined) {
    if (saved !== undefined && saved.season.seed === wanted) return saved.season.over ? { at: 'over', run: saved } : { at: 'resume', run: saved };
    return saved === undefined ? { at: 'seed', seed: wanted } : { at: 'seed', seed: wanted, giveUp: saved };
  }
  if (saved === undefined) return { at: 'home' };
  return saved.season.over ? { at: 'over', run: saved } : { at: 'home', run: saved };
}

/** Where a season in progress stands, for the home screen's Continue and for the sheet that asks before it is given up. */
export interface Home {
  /**
   * What Continue goes back to: the garage before a race, a pacing lap or a solo run; a stage's augment to pick; the
   * dash to fly; or a sheet that was up — a race's results, the dash's.
   */
  readonly at: 'race' | 'pacing' | 'solo' | 'augment' | 'dash' | 'results' | 'dashdone';
  /** The race the season is at, from 1: the next to be run, or — on `results` — the one whose results are up. */
  readonly race: number;
  readonly rounds: number;
  /** On a pacing lap, which one, from 1. */
  readonly lap: number;
  readonly hull: HullId;
  readonly league: League;
  readonly length: SeasonLength;
  /** The player's place in the table as the season has really got (`reachedOf`), from 1. */
  readonly place: number;
  /** Races not yet run, as far as the season has really got. */
  readonly left: number;
}

export function homeOf(run: Run): Home {
  const { season, stand } = run;
  const reached = reachedOf(run);
  const rounds = shapeOf(season).rounds;
  const phase = phaseOf(season);
  const at: Home['at'] =
    stand?.kind === 'results' ? 'results' : stand?.kind === 'dashdone' ? 'dashdone' : phase === 'over' ? 'race' : phase;
  const place = Math.max(1, standings(reached).findIndex((racer) => racer.isPlayer) + 1);
  return {
    at,
    race: Math.min(rounds, season.round + 1),
    rounds,
    lap: PACING_LAPS - season.pacing + 1,
    hull: hullFrom(playerOf(season).garage.augments) ?? DEFAULT_HULL,
    league: season.league,
    length: lengthOf(season),
    place,
    left: Math.max(0, rounds - reached.round),
  };
}

/** The hull, league and length a season is flown on: what the home screen's pickers show while it is in progress. */
export const choiceOf = (season: Season): SeasonChoice => ({
  hull: hullFrom(playerOf(season).garage.augments) ?? DEFAULT_HULL,
  league: season.league,
  length: lengthOf(season),
});
