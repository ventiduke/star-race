/**
 * The baseline: what the balance tools measured, kept in the repository, so
 * that the next change has something to be measured against.
 *
 * `balance/baseline.json` is written by `npm run arena:report` and read by
 * `npm run arena:check`, which flies a fresh, smaller run and says what has
 * moved by more than the noise allows. The diff of that file in a pull
 * request is the balance review.
 */

import { readFileSync } from 'node:fs';

import type { CensusSummary } from './census';
import type { LadderRow } from './ladder';
import { missing, shareSigmas, sigmas, type Est } from './stats';
import type { WorthSummary } from './worth';

export const BASELINE_FILE = 'balance/baseline.json';
export const PAGE_FILE = 'public/design/balance.html';

export interface Baseline {
  readonly v: 1;
  readonly census: CensusSummary;
  readonly ladder: readonly LadderRow[];
  /** Left out when the report was made without it: it is the slow one. */
  readonly worth?: WorthSummary;
}

export const readBaseline = (file: string = BASELINE_FILE): Baseline => JSON.parse(readFileSync(file, 'utf8')) as Baseline;
/** The baseline as it is written: one form, so that writing it twice changes nothing. */
export const baselineText = (baseline: Baseline): string => `${JSON.stringify(baseline, null, 1)}\n`;

export interface Checked {
  readonly what: string;
  readonly base: Est;
  readonly now: Est;
  /** How far apart the two are, in standard errors of their difference. */
  readonly sigmas: number;
  readonly moved: boolean;
}

/**
 * A fresh run against the baseline, number by number. Something has **moved**
 * when the two are more than `z` standard errors of their difference apart —
 * the band is as wide as the noise in both runs, not a fixed tolerance, so a
 * small fresh run is forgiven more than a large one.
 *
 * It is on the safe side: a fresh run over the first seasons of the
 * baseline's own is not independent of it, and the true error of the
 * difference is smaller than the one used here.
 *
 * A **share** — of titles, of the final four, of seasons cut — is held to the
 * error of the two runs taken together (`shareSigmas`), because a small run's
 * own error is nothing when the share came out at none: a style that takes 7%
 * of 200 titles takes none of the first 40 one time in twenty, and that is
 * not the balance moving.
 */
export function compare(
  base: Pick<Baseline, 'census' | 'ladder'>,
  now: { readonly census?: CensusSummary | undefined; readonly ladder?: readonly LadderRow[] | undefined },
  z: number,
): Checked[] {
  const rows: Checked[] = [];
  const add = (what: string, was: Est | undefined, is: Est | undefined, share = false): void => {
    if (was === undefined || is === undefined || missing(was.mean) || missing(is.mean)) return;
    const apart = share ? shareSigmas(was, is) : sigmas(was, is);
    rows.push({ what, base: was, now: is, sigmas: apart, moved: apart > z });
  };
  if (now.census !== undefined) {
    for (const style of base.census.styles) {
      const fresh = now.census.styles.find((s) => s.id === style.id);
      add(`${style.label}: titles`, style.titles, fresh?.titles, true);
      add(`${style.label}: final four`, style.finalFour, fresh?.finalFour, true);
      add(`${style.label}: average rank`, style.rank, fresh?.rank);
    }
    const was = base.census.health;
    const is = now.census.health;
    add('the race-1 winner takes the title', was.firstWinnerTitle, is.firstWinnerTitle, true);
    add('the leader after stage one takes the title', was.stageLeaderTitle, is.stageLeaderTitle, true);
    add('credits the final four end holding', was.unspent, is.unspent);
    add("the winner's race time, s", was.winnerTime, is.winnerTime);
    add('first to last, s', was.spread, is.spread);
  }
  for (const row of now.ladder ?? []) {
    const was = base.ladder.find((r) => r.script === row.script);
    add(`in the seat, ${row.script}: final four`, was?.finalFour, row.finalFour, true);
    add(`in the seat, ${row.script}: cut at the first cut`, was?.cut[0], row.cut[0], true);
    add(`in the seat, ${row.script}: average rank`, was?.rank, row.rank);
  }
  return rows;
}
