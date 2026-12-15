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
