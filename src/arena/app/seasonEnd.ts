// A season ends: run to its end, and paid into the profile, once.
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

import { applySeason, type Applied } from '../meta/profile';
import { finishSeason, type Season } from '../sim/season';
import { summaryOf } from '../sim/summary';
import type { Store } from './store';

export interface SeasonEnd {
  /** The season run to its last race: the same season if it got there with the player in it. */
  readonly final: Season;
  /** What the pass paid for it, or paid the first time; nothing for a season with no number. */
  readonly applied: Applied | undefined;
}

export function endSeason(store: Store, season: Season, id: number): SeasonEnd {
  const final = finishSeason(season, { film: false });
  if (id <= 0) return { final, applied: undefined };
  const applied = applySeason(store.profile, summaryOf(final), id);
  store.update(() => applied.profile);
  return { final, applied };
}
