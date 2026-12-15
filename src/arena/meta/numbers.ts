// Every number of the Pass, in one place: what Renown is paid for, and what a
// tier costs. (What a league multiplies it by is the league's own number,
// `LEAGUES[league].renown` in `sim/tuning.ts`; what a contract pays is beside
// the contract, in `contracts.ts`.)
//
// None of it reaches a race. The pass gives looks and records, never power.

/**
 * RENOWN: what a season pays, before the league multiplies it.
 *
 * `race` by finishing place, first to tenth; `solo` by place in a solo run,
 * first to fifth, and nothing below; `dash` for a reward reached in a dash, as
 * against a leftover; `cut` for each cut survived; `final` by place in the
 * championship, paid once the season has been run to its end (a season that
 * is abandoned has no final place, and is paid for everything else); `hull`
 * the first time a season is flown on each hull.
 *
 * **Measured, 2026-12-15**: 100 seasons a row, seeds 1000 on, a ladder script
 * in the seat (`npm run arena:renown`; the leagues multiply by 1 / 1.4 / 1.7).
 * "Pays" is a season before the first-hull bonus and before contracts; "with
 * two" adds two contracts of the deck's mean pay (50); "seasons" is the pass
 * at that rate.
 *
 *                               top four   pays   with two   seasons
 *   Rookie  casual, rerolls        57%      315      414        32
 *   Rookie  the old All-rounder    97%      512      611        22
 *   Rookie  searcher              100%      543      642        21
 *   Club    casual, rerolls         1%      142      281        47
 *   Club    the old All-rounder    33%      353      492        27
 *   Club    a rival's brain        62%      463      602        22
 *   Club    searcher               63%      485      624        21
 *   Works   a rival's brain        58%      558      727        18
 *   Works   searcher               58%      549      718        19
 *
 * The targets these were moved to meet:
 *   - a player in the top four most seasons, doing two contracts a season,
 *     reaches tier 30 in 16 to 24 seasons: 18 to 22 above, in every league;
 *   - a first season in Club that ends mid-table (4th to 7th) reaches tier 2
 *     or 3: all 114 such seasons of the three Club rows that have them (70
 *     reach tier 2, 44 tier 3). **In Rookie, where a first season really is,
 *     it reaches tier 1 or 2** (17 and 10 of the casual's 27);
 *   - a strong player is not paid more for winning Rookie from the front than
 *     for holding their own in Works: 543, 485 and 549 for the searcher.
 *
 * What they were before: the spec's table (a race 30 24 20 16 13 10 8 6 4 3, a
 * solo run 20 15 12 9 6, a cut 40, the final place 200 140 110 90 50 50 50 20
 * 20 20, a hull 60, leagues 1 / 1.5 / 2). On the same seasons it paid the
 * Rookie searcher 842 a season — the pass in 13 with two contracts — and the
 * Works rival 886, the pass in 11. The places were too far apart: winning
 * everything in Rookie out-earned mid-table in Works. So the tables are
 * flatter, the bottom of the final table is a floor, and the leagues are
 * closer together.
 */
export const RENOWN = {
  race: [18, 15, 13, 11, 9, 8, 7, 6, 5, 4],
  solo: [15, 12, 10, 8, 6],
  dash: 10,
  cut: 30,
  final: [120, 100, 85, 70, 55, 55, 55, 40, 40, 40],
  hull: 100,
} as const;

/**
 * THE PASS: thirty tiers, tier `n` (from 1) costing `base + step × n` Renown,
 * 12,975 in all at 200 and 15. After the last tier the bar keeps counting,
 * `lap` Renown to a lap of the pass: a number on the profile and nothing else.
 */
export const PASS = { tiers: 30, base: 200, step: 15, lap: 600 } as const;
