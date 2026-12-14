import type { Style } from '../../../src/arena/sim/bots';
import type { Layout } from '../../../src/arena/sim/circuit';
import { newSeason, playRound, type RoundResult, type Season } from '../../../src/arena/sim/season';
import { PACING_LAPS } from '../../../src/arena/sim/tuning';

/**
 * Whole seasons, for the tests that ask questions of one.
 *
 * A season is a second or so of work, and a file of tests asks its questions
 * of the same few seeds over and over: who was cut, who was paid, where the
 * leader started. So a season is played once and kept — it is a pure function
 * of what it is given, and nothing in it can be written to — and every test
 * that wants seed 2 reads the same seed 2.
 *
 * No film is kept of them. A test that reads `race.frames` wants a race of
 * its own: `playRound` or `runRace`, straight.
 *
 * `freshSeason` plays one that is never kept, which is what a test about a
 * season coming out the same twice has to compare.
 */

export interface PlayedSeason {
  /** The season before each round, and after the last: one more than there are rounds. */
  readonly seasons: readonly Season[];
  readonly results: readonly RoundResult[];
}

export interface SeasonAsk {
  /** Who shops for the player's seat. Left out, the All-rounder. */
  readonly style?: Style;
  /** Pacing laps before the first race. Left out, the three a season has. */
  readonly pacing?: number;
  /** A circuit every race is flown on, in place of the one the season deals. */
  readonly layout?: Layout;
}

/** A bot's season, every round of it, played now and not kept. */
export function freshSeason(seed: number, ask: SeasonAsk = {}): PlayedSeason {
  const seasons: Season[] = [newSeason(seed, ask.style ?? 'allrounder', ask.pacing ?? PACING_LAPS)];
  const results: RoundResult[] = [];
  for (;;) {
    const season = seasons[seasons.length - 1] as Season;
    if (season.over) break;
    const result = playRound(season, ask.layout, false, { film: false });
    results.push(result);
    seasons.push(result.season);
  }
  return { seasons, results };
}

const KEPT = new Map<string, PlayedSeason>();
/** Circuits are told apart by which they are, not by what is in them: a number each, the first time it is seen. */
const LAYOUT_IDS = new Map<Layout, number>();
const layoutId = (layout: Layout | undefined): number => {
  if (layout === undefined) return 0;
  const known = LAYOUT_IDS.get(layout);
  if (known !== undefined) return known;
  LAYOUT_IDS.set(layout, LAYOUT_IDS.size + 1);
  return LAYOUT_IDS.size;
};

/** A bot's season, every round of it: played the first time it is asked for, and the same one handed back after. */
export function playedSeason(seed: number, ask: SeasonAsk = {}): PlayedSeason {
  const key = `${seed}|${ask.style ?? 'allrounder'}|${ask.pacing ?? PACING_LAPS}|${layoutId(ask.layout)}`;
  const known = KEPT.get(key);
  if (known !== undefined) return known;
  const played = freshSeason(seed, ask);
  KEPT.set(key, played);
  return played;
}
