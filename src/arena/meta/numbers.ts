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
 * **Measured, 2026-12-15, again on the game as released** (Club's rivals
 * with favourites): 100 seasons a row, seeds 1000 on, a ladder script in the
 * seat (`npm run arena:renown -- --seasons 100`; the leagues multiply by
 * 1 / 1.4 / 1.7). "Pays" is a season before the first-hull bonus and before
 * contracts; "with two" adds two contracts of the deck's mean pay (49.6);
 * "seasons" is the pass at that rate.
 *
 *                               top four   pays   with two   seasons
 *   Rookie  casual, rerolls        86%      473      572        23
 *   Rookie  the old All-rounder    96%      546      645        21
 *   Rookie  searcher              100%      577      676        20
 *   Club    casual, rerolls        23%      328      467        28
 *   Club    the old All-rounder    47%      471      610        22
 *   Club    a rival's brain        45%      445      584        23
 *   Club    searcher               78%      600      739        18
 *   Works   a rival's brain        57%      601      769        17
 *   Works   searcher               58%      594      763        18
 *
 * The targets these were moved to meet:
 *   - a player in the top four most seasons, doing two contracts a season,
 *     reaches tier 30 in 16 to 24 seasons: 17 to 21 above, in every league;
 *     and the middle of a Club field (a rival's brain, top four 45 seasons in
 *     a hundred, mean rank 5.2) in 23;
 *   - a first season in Club that ends mid-table (4th to 7th) reaches tier 2
 *     or 3: all 138 such seasons of the four Club rows (67 reach tier 2, 71
 *     tier 3, none tier 4). **In Rookie, where a first season really is, it
 *     reaches tier 1 or 2** (3 and 10 of the casual's 13);
 *   - no contract is worth more than a fifth of a typical season: the dearest
 *     is 55 (60 until there were six factions, when the twelve seasons the
 *     test flies paid 294), and the middle of the Club field is paid 318
 *     before the league (a fifth is 64);
 *   - a strong player is not paid more for winning Rookie from the front than
 *     for holding their own in Works: 577, 600 and 594 for the searcher.
 *
 * Moved on 2026-12-15 from a race 18 15 13 11 9 8 7 6 5 4 and a cut 30, when
 * Club's rivals were given favourites and the middle of the field fell from
 * the top four in 62 seasons of a hundred to 45: it was then paid 293 before
 * the league (a fifth of that, 59, is less than the dearest contract) and walked the pass in
 * 24 to 25 seasons. A point more for every place and the spec's own 40 for a
 * cut put it back inside, and moved the strong players by two seasons at most.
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
  race: [19, 16, 14, 12, 10, 9, 8, 7, 6, 5],
  solo: [15, 12, 10, 8, 6],
  dash: 10,
  cut: 40,
  final: [120, 100, 85, 70, 55, 55, 55, 40, 40, 40],
  hull: 100,
} as const;

/**
 * THE PASS: thirty tiers, tier `n` (from 1) costing `base + step × n` Renown,
 * 12,975 in all at 200 and 15. After the last tier the bar keeps counting,
 * `lap` Renown to a lap of the pass: a number on the profile and nothing else.
 */
export const PASS = { tiers: 30, base: 200, step: 15, lap: 600 } as const;

/**
 * CONTRACTS: how many seasons a contract is given. One that is not done in
 * that many goes back in the deck — it comes round again — and the next takes
 * its place. With no limit, a player who never swaps ends with three
 * contracts nobody finishes on the board for good. With two (and the hulls'
 * and leagues' contracts set aside, `contracts.ts`), a career that never
 * swaps finishes 1.54 a season in the middle of a Club field and walks the
 * pass in 23 seasons (`npm run arena:renown`, 2026-12-15); with one it was
 * about a season quicker, with three about the same as two.
 */
export const CONTRACT = { seasons: 2 } as const;
