// A season begins — it is given a number — and ends: run to its end, and paid into the profile, once.
//
// The one place the shell turns a season that is over — or given up — into
// what its sheet says. A season the player was cut from is run on to its last
// race without them (`finishSeason`, no film), so that it has a champion and a
// final table, and so that it is paid for a final place. The pass pays a
// season by its number and only once (`applySeason`): handed the same number
// again — the sheet opened again after a reload — it pays nothing and gives
// back what it paid the first time.
//
// The storage is the store's, handed in, so this runs under Node in a test.

import { applySeason, beginSeason, type Applied, type Profile } from '../meta/profile';
import { finishSeason, type Season } from '../sim/season';
import { summaryOf } from '../sim/summary';
import { reachedOf } from './run';
import type { Run, Store } from './store';

export interface SeasonEnd {
  /** The season run to its last race: the same season if it got there with the player in it. */
  readonly final: Season;
  /** What the pass paid for it, or paid the first time; nothing for a season with no number. */
  readonly applied: Applied | undefined;
}

export function endSeason(store: Store, season: Season, id: number): SeasonEnd {
  const final = finishSeason(season, { film: false });
  if (id <= 0) return { final, applied: undefined };
  // Paid into the profile as it is stored now, not as this visit last saw it (`Store.update`).
  let applied: Applied | undefined;
  store.update((profile) => {
    applied = applySeason(profile, summaryOf(final), id);
    return applied.profile;
  });
  return { final, applied };
}

/**
 * What `endSeason` would pay a season, said before it is paid and changing nothing: the sheet that asks before a
 * season in progress is given up says it in numbers. The same calls in the same order, on the profile as it is now.
 */
export function previewEnd(profile: Profile, season: Season, id: number): Applied {
  return applySeason(profile, summaryOf(finishSeason(season, { film: false })), id);
}

/**
 * A season in progress given up for a new one, after the sheet that asked: paid for what was done — as far as it has
 * really got (`reachedOf`), once, by its number, exactly what `previewEnd` said — and let go. What it paid comes back.
 */
export function giveUp(store: Store, run: Run, id: number): SeasonEnd {
  const end = endSeason(store, reachedOf(run), id);
  store.clearRun();
  return end;
}

/** A season is begun: the next number, counted in the profile as it is stored now. Keep it beside the season. */
export function numberSeason(store: Store): number {
  let id = 0;
  store.update((profile) => {
    const begun = beginSeason(profile);
    id = begun.id;
    return begun.profile;
  });
  return id;
}
