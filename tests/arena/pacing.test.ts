import { describe, expect, it } from 'vitest';

import { CONTRACTS, STARTERS, contractOf, progressOf } from '../../src/arena/meta/contracts';
import { PASS } from '../../src/arena/meta/numbers';
import { PASS_TOTAL } from '../../src/arena/meta/pass';
import { applySeason, beginSeason, defaultProfile } from '../../src/arena/meta/profile';
import { earnedSoFar, renownOf } from '../../src/arena/meta/renown';
import { LEAGUES } from '../../src/arena/sim/tuning';
import { MEAN_CONTRACT, asSummary, careerOf, isMidTable, renownSeason, seasonsAt, withTwoContracts } from '../../scripts/arena/renown';
import { seedOf } from '../../scripts/arena/stats';

// How fast the pass goes, from real seasons: twelve of them, flown here, with
// one of the field's own brains in the player's seat in Club — the middle of
// a Club field, in the top four 45 seasons in a hundred and 5 of these twelve
// (seeds 1000 on; `npm run arena:renown` is the same measurement at length,
// and DESIGN.md has its table). These are the seasons the tools call 0 to 11.
//
// It is the slow edge of the target, not the middle of it: the spec's
// competent player is in the top four MOST seasons, and every script that is
// (the searcher in Club, 78 in a hundred; any of them in Rookie; the rival in
// Works) is paid more and walks the pass sooner — 17 to 21 seasons, measured.
// What this player does, such a player does at least as fast.
//
// The numbers these hold are `RENOWN` and `PASS` in `meta/numbers.ts`, the
// leagues' `renown` in `sim/tuning.ts` and what each contract pays. A change
// to how a season goes moves them too: if this fails after one, run the tool
// and move the numbers until the targets hold again.
const SEASONS = 12;
const club = Array.from({ length: SEASONS }, (_, i) => asSummary(renownSeason(seedOf(i), i, { script: 'rival', league: 'club' })));
const mid = club.filter(isMidTable);

describe('the pace of the pass', () => {
  it('is measured on the middle of a Club field: in the top four about as often as not, and in the middle of the table often enough to say', () => {
    const topFour = club.filter((season) => season.rank <= 4).length;
    expect(topFour).toBeGreaterThanOrEqual(SEASONS / 3);
    expect(topFour).toBeLessThanOrEqual((2 * SEASONS) / 3);
    expect(mid.length).toBeGreaterThanOrEqual(4);
  });

  it('takes a first season that ends mid-table in Club to tier 2 or 3', () => {
    for (const season of mid) {
      const begun = beginSeason(defaultProfile());
      const applied = applySeason(begun.profile, season, begun.id);
      // The hull's first season is in it, and whichever of the starting contracts the season finished.
      expect(applied.earned.items.some((item) => item.key === 'hull')).toBe(true);
      expect(applied.contractsDone.every((done) => STARTERS.includes(done.contract.id))).toBe(true);
      expect(applied.after.tier, `seed ${season.seed}, rank ${season.rank}, ${applied.earned.total} Renown`).toBeGreaterThanOrEqual(2);
      expect(applied.after.tier, `seed ${season.seed}, rank ${season.rank}, ${applied.earned.total} Renown`).toBeLessThanOrEqual(3);
    }
  });

  it('takes the middle of a Club field, doing two contracts a season, to tier 30 within 16 to 24 seasons', () => {
    const perSeason = withTwoContracts(club);
    const seasons = seasonsAt(perSeason);
    expect(seasons, `${perSeason.toFixed(0)} Renown a season`).toBeGreaterThanOrEqual(16);
    expect(seasons, `${perSeason.toFixed(0)} Renown a season`).toBeLessThanOrEqual(24);
    // The same player in the other two leagues is paid by the same table: the multipliers keep them in the same range.
    const raw = club.reduce((sum, season) => sum + renownOf(season).raw, 0) / club.length;
    for (const league of ['club', 'works'] as const) {
      const at = seasonsAt((raw + 2 * MEAN_CONTRACT) * LEAGUES[league].renown);
      expect(at, league).toBeGreaterThanOrEqual(16);
      expect(at, league).toBeLessThanOrEqual(24);
    }
    // Nobody walks it in a handful: even every race won, every contract's worth twice over, takes ten seasons.
    expect(PASS_TOTAL / PASS.tiers).toBeGreaterThan(400);
  });

  it('does not take for ever for a player who ignores every contract, nor let contracts be most of a season', () => {
    const career = careerOf(club);
    const perSeason = career.paid.reduce((a, b) => a + b, 0) / career.paid.length;
    expect(seasonsAt(perSeason)).toBeLessThanOrEqual(32);
    // Two contracts are under a third of what such a season then pays.
    const track = club.reduce((sum, season) => sum + earnedSoFar(season), 0) / club.length;
    expect(2 * MEAN_CONTRACT * LEAGUES.club.renown).toBeLessThan((track + 2 * MEAN_CONTRACT * LEAGUES.club.renown) / 2);
  });

  it('takes the middle of a Club field to tier 30 within 24 seasons without ever swapping or chasing a contract', () => {
    // The deck as the game deals it: another hull's hours and the Works papers set aside for a season that can do them,
    // and a contract not done in its two seasons back in the deck. Before that, such a player's board filled with
    // contracts it could not finish and stayed full: 0.06 to 0.11 finished a season, the pass in 27 to 28.
    // These twelve seasons, flown three times over: the slow edge of the target, and on it (24).
    const career = careerOf([...club, ...club, ...club]);
    expect(career.seasonsToFull, 'seasons to tier 30').toBeGreaterThanOrEqual(16);
    expect(career.seasonsToFull, 'seasons to tier 30').toBeLessThanOrEqual(24);
    const perSeason = career.contracts.reduce((a, b) => a + b, 0) / career.contracts.length;
    expect(perSeason, 'contracts finished a season').toBeGreaterThanOrEqual(1.2);
    // And it never goes long without one: no stretch of four seasons finishes none.
    for (let i = 0; i + 4 <= career.contracts.length; i += 1) {
      expect(career.contracts.slice(i, i + 4).reduce((a, b) => a + b, 0), `seasons ${i + 1} to ${i + 4}`).toBeGreaterThan(0);
    }
  });

  it('pays no contract more than a fifth of a typical season', () => {
    // Typical: what a season pays this player on average, before the league and before any contract or
    // first-hull bonus. And, for the seasons that ended fourth to seventh — which pay less — what such
    // a season pays with the two contracts it is assumed to finish.
    const typical = club.reduce((sum, season) => sum + renownOf(season).raw, 0) / club.length;
    const typicalMid = mid.reduce((sum, season) => sum + renownOf(season).raw, 0) / mid.length + 2 * MEAN_CONTRACT;
    for (const contract of CONTRACTS) {
      expect(contract.renown, `${contract.id} against ${typical.toFixed(0)}`).toBeLessThanOrEqual(typical / 5);
      expect(contract.renown, `${contract.id} against ${typicalMid.toFixed(0)} mid-table`).toBeLessThanOrEqual(typicalMid / 5);
    }
  });

  it('starts a profile on contracts a season like these can finish', () => {
    for (const id of STARTERS) {
      const contract = contractOf(id);
      expect(contract, id).toBeDefined();
      const done = club.filter((season) => contract !== undefined && progressOf(contract, season).done).length;
      expect(done, id).toBeGreaterThanOrEqual(SEASONS / 2);
    }
  });
});
