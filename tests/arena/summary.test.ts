import { describe, expect, it } from 'vitest';

import { LEAGUE_IDS } from '../../src/arena/sim/brain';
import { starsOf } from '../../src/arena/sim/build';
import { HULL_IDS } from '../../src/arena/sim/hulls';
import {
  NEW_LEDGER,
  championOf,
  chooseFor,
  endStage,
  finishSeason,
  newDash,
  newSeason,
  playRound,
  playerOf,
  standings,
  withPlayerGarage,
  type RoundResult,
  type Season,
  type SeasonSetup,
} from '../../src/arena/sim/season';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { summaryOf } from '../../src/arena/sim/summary';
import { CUT_AFTER, CUT_COUNT, FIELD, ROUNDS, SET_SIZES, SOLO_PRIZE, STAGE_END } from '../../src/arena/sim/tuning';

/** A person who never opens the shop: they are cut at the first cut, every time. */
function cutPerson(seed: number): { season: Season; results: RoundResult[] } {
  let season = newSeason(seed);
  const results: RoundResult[] = [];
  for (let guard = 0; guard < 60 && !season.over; guard += 1) {
    const result = playRound(season, undefined, false, { film: false });
    results.push(result);
    season = result.season;
  }
  return { season, results };
}

/** A bot's whole season, and everything that happened in it. */
function botSeason(seed: number, setup: SeasonSetup = {}): { season: Season; results: RoundResult[] } {
  let season = newSeason(seed, { style: 'racer', ...setup });
  const results: RoundResult[] = [];
  while (!season.over) {
    const result = playRound(season, undefined, false, { film: false });
    results.push(result);
    season = result.season;
  }
  return { season, results };
}

describe('a person who is cut', () => {
  const { season: cut } = cutPerson(12);
  const finished = finishSeason(cut);

  it('has their season stop at the cut, with races still to run', () => {
    expect(cut.over).toBe(true);
    expect(cut.round).toBe(CUT_AFTER[0]);
    expect(playerOf(cut).out).toBe(true);
    expect(championOf(cut)).toBeUndefined();
    expect(summaryOf(cut).complete).toBe(false);
    expect(summaryOf(cut).championId).toBeUndefined();
  });

  it('can have the rest of it run without them: a champion, a final table, and their own row untouched', () => {
    expect(finished.over).toBe(true);
    expect(finished.round).toBe(ROUNDS);
    expect(finished.offer).toBeUndefined();
    expect(finished.dash).toBeUndefined();
    // Ten, seven, four: the cuts fell as they always do.
    expect(finished.racers.filter((racer) => !racer.out)).toHaveLength(FIELD - CUT_COUNT * CUT_AFTER.length);
    const champion = championOf(finished);
    expect(champion).toBeDefined();
    expect(champion?.isPlayer).toBe(false);
    expect(champion?.places).toHaveLength(ROUNDS);
    // The person is exactly who they were when the cut fell.
    expect(playerOf(finished)).toEqual(playerOf(cut));
    // And their rank is where the cut left them: nobody who was behind them is in front, and nobody passed them.
    const rankIn = (season: Season): number => standings(season).findIndex((racer) => racer.isPlayer) + 1;
    expect(rankIn(finished)).toBe(rankIn(cut));
    expect(rankIn(finished)).toBeGreaterThan(FIELD - CUT_COUNT);
  });

  it('gives the others the stage end they were owed: the dash, an augment each, and the forks of the next stage', () => {
    // Everybody who stayed in took an augment at the stage end the cut fell on, and again at the next.
    for (const racer of finished.racers) {
      if (racer.out) continue;
      expect(racer.garage.augments).toHaveLength(1 + STAGE_END.length);
      expect(racer.ledger.dashes).toHaveLength(STAGE_END.length);
      expect(racer.ledger.cutsSurvived).toBe(CUT_AFTER.length);
    }
  });

  it('is the same season every time, and is left alone when there is nothing to finish', () => {
    expect(finishSeason(cut)).toEqual(finished);
    expect(finishSeason(finished)).toBe(finished);
    const playing = newSeason(12);
    expect(finishSeason(playing)).toBe(playing);
    const whole = botSeason(12).season;
    expect(finishSeason(whole)).toBe(whole);
  });

  it('is cut the same way at the second cut, and is finished from there too', () => {
    // A bot's season handed to a person just before the second cut, at the bottom of the table.
    let season = newSeason(31, { style: 'racer', pacing: 0 });
    while (season.round < (CUT_AFTER[1] as number) - 1) season = playRound(season, undefined, false, { film: false }).season;
    const last = [...standings(season)].filter((racer) => !racer.out).pop();
    const swapped: Season = {
      ...season,
      racers: season.racers.map((racer) =>
        racer.isPlayer ? { ...racer, style: undefined, out: false, points: 0, garage: { ...racer.garage, parts: [] } } : racer,
      ),
    };
    expect(last).toBeDefined();
    const result = playRound(swapped, undefined, true, { film: false });
    expect(result.cuts).toContain('player');
    expect(result.season.over).toBe(true);
    const done = finishSeason(result.season);
    expect(done.round).toBe(ROUNDS);
    expect(championOf(done)?.isPlayer).toBe(false);
    expect(summaryOf(done).cutAfter).toBe(CUT_AFTER[1]);
    expect(summaryOf(done).complete).toBe(true);
  });
});

describe('what a season was', () => {
  it('starts as nothing done', () => {
    const season = newSeason(4, { hull: 'anvil', league: 'works' });
    const summary = summaryOf(season);
    expect(playerOf(season).ledger).toEqual(NEW_LEDGER);
    expect(summary).toMatchObject({
      seed: 4, league: 'works', hull: 'anvil', complete: false, champion: false, races: 0, wins: 0, podiums: 0, bestPlace: 0,
      fastest: 0, soloRuns: 0, dashRewards: 0, cutsSurvived: 0, cutAfter: 0, modsBuilt: 0, creditsEarned: 0, field: FIELD,
    });
    expect(summary.augments).toEqual([]);
    expect(summary.table).toHaveLength(FIELD);
  });

  it('adds up to what happened, round by round, for every racer', () => {
    for (const seed of [5, 21]) {
      const { season, results } = botSeason(seed);
      for (const racer of season.racers) {
        const races = results.filter((r) => r.pacing === undefined && r.solo === undefined);
        const reports = races.flatMap((r) => {
          const ship = r.entrants.findIndex((entrant) => entrant.id === racer.id);
          return ship < 0 ? [] : [{ report: r.race.reports[ship], paid: r.payouts[ship]?.total ?? 0, cuts: r.cuts }];
        });
        const { ledger } = racer;
        expect(reports).toHaveLength(racer.places.length);
        expect(ledger.wins).toBe(racer.places.filter((place) => place === 1).length);
        expect(ledger.podiums).toBe(racer.places.filter((place) => place <= 3).length);
        expect(ledger.wrecksDealt).toBe(reports.reduce((sum, r) => sum + (r.report?.wrecksCaused ?? 0), 0));
        expect(ledger.wrecksTaken).toBe(reports.reduce((sum, r) => sum + (r.report?.wrecks ?? 0), 0));
        expect(ledger.passes).toBe(reports.reduce((sum, r) => sum + (r.report?.passes ?? 0), 0));
        expect(ledger.cleanRaces).toBe(reports.filter((r) => (r.report?.wrecksCaused ?? 0) + (r.report?.wrecks ?? 0) === 0).length);
        expect(ledger.times).toEqual(reports.map((r) => r.report?.time));
        expect(ledger.cutsSurvived).toBe(reports.filter((r) => r.cuts.length > 0 && !r.cuts.includes(racer.id)).length);
        expect(ledger.bankedAtCuts).toHaveLength(ledger.cutsSurvived);
        // Solo runs: a place for each flown, and its prize is in what was earned.
        const solos = results.filter((r) => r.solo !== undefined).flatMap((r) => {
          const ship = r.entrants.findIndex((entrant) => entrant.id === racer.id);
          return ship < 0 ? [] : [r.race.reports[ship]?.place ?? 0];
        });
        expect(ledger.solos).toEqual(solos);
        // Dashes: one prize for each it flew.
        const takes = results.flatMap((r) => r.dash?.takes.filter((take) => take.id === racer.id) ?? []);
        expect(ledger.dashes.map((prize) => prize.kind)).toEqual(takes.map((take) => take.kind));
        // Everything it was paid: the three pacing laps, every race, every solo run, credits from a dash, and a Windfall.
        const pacing = results.filter((r) => r.pacing !== undefined).length;
        const raced = reports.reduce((sum, r) => sum + r.paid, 0);
        const soloed = solos.reduce((sum, place) => sum + (SOLO_PRIZE[place - 1] ?? 0), 0);
        const dashed = takes.filter((take) => take.kind === 'credits').reduce((sum, take) => sum + take.amount, 0);
        const windfall = racer.garage.augments.includes('windfall') ? 10 : 0;
        expect(ledger.earned).toBeGreaterThanOrEqual(raced + soloed + dashed + windfall + pacing * 6);
        expect(ledger.earned).toBeLessThanOrEqual(raced + soloed + dashed + windfall + pacing * 12);
        // What it raced with, at most: never more mods than it has slots, and three-stars among them.
        expect(ledger.mods).toBeLessThanOrEqual(racer.garage.slots);
        expect(ledger.threeStars).toBeLessThanOrEqual(ledger.mods);
      }
    }
  });

  it('says what the player did, and who won', () => {
    for (const hull of HULL_IDS) {
      const { season } = botSeason(7, { hull, league: LEAGUE_IDS[HULL_IDS.indexOf(hull)] ?? 'club' });
      const summary = summaryOf(season);
      const me = playerOf(season);
      const table = standings(season);
      expect(summary.hull).toBe(hull);
      expect(summary.league).toBe(season.league);
      expect(summary.complete).toBe(true);
      expect(summary.championId).toBe(table[0]?.id);
      expect(summary.championName).toBe(table[0]?.name);
      expect(summary.champion).toBe(table[0]?.id === 'player');
      expect(summary.rank).toBe(table.findIndex((racer) => racer.isPlayer) + 1);
      expect(summary.table.map((row) => row.id)).toEqual(table.map((racer) => racer.id));
      expect(summary.table.map((row) => row.rank)).toEqual(table.map((_, i) => i + 1));
      expect(summary.table.filter((row) => row.cutAfter === 0)).toHaveLength(FIELD - CUT_COUNT * CUT_AFTER.length);
      for (const cut of CUT_AFTER) expect(summary.table.filter((row) => row.cutAfter === cut)).toHaveLength(CUT_COUNT);
      expect(summary.races).toBe(me.places.length);
      expect(summary.places).toEqual(me.places);
      expect(summary.bestPlace).toBe(Math.min(...me.places));
      expect(summary.fastest).toBe(Math.min(...me.ledger.times));
      expect(summary.finalFour).toBe(!me.out);
      expect(summary.cutAfter).toBe(me.out ? me.places.length : 0);
      expect(summary.soloTopFive).toBe(me.ledger.solos.filter((place) => place <= 5).length);
      expect(summary.dashRewards + summary.dashes.filter((prize) => prize.leftover).length).toBe(summary.dashes.length);
      expect(Object.values(summary.dashKinds).reduce((sum, n) => sum + n, 0)).toBe(summary.dashes.length);
      const held = [...me.garage.parts, ...me.garage.bench];
      expect(summary.modsBuilt).toBe(held.length);
      expect(summary.threeStarMods).toBe(held.filter((part) => starsOf(part.copies) === 3).length);
      expect(summary.stars).toBe(held.reduce((sum, part) => sum + starsOf(part.copies), 0));
      // The hull's rule is the hull, not an augment taken.
      expect(summary.augments).toEqual(me.garage.augments.slice(1));
      expect(summary.augments.some((id) => id.startsWith('hull-'))).toBe(false);
      for (const set of summary.sets) {
        expect(set.level).toBeGreaterThanOrEqual(1);
        // A whole faction is level three: the six (seen in these seasons since a hit became pace).
        expect(set.level).toBeLessThanOrEqual(SET_SIZES.length);
      }
      expect(summary.creditsLeft).toBe(me.garage.credits);
      expect(summary.creditsEarned).toBe(me.ledger.earned);
      // Pure: asked twice, the same; and the season is as it was.
      expect(summaryOf(season)).toEqual(summary);
    }
  });

  it('counts a person’s own season: the dash they flew, the augment they chose, and the cut they survived', () => {
    // A bot's season to the first cut, handed to a person with the points to survive it.
    let season = newSeason(9, { style: 'racer', pacing: 0 });
    while (season.round < (CUT_AFTER[0] as number) - 1) season = playRound(season, undefined, false, { film: false }).season;
    season = { ...season, racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined, points: 999 } : racer)) };
    season = withPlayerGarage(season, { ...playerOf(season).garage, credits: 23 });
    const before = summaryOf(season);
    const held = playRound(season, undefined, true, { film: false }).season;
    expect(held.dash).toBe(true);
    const mid = summaryOf(held);
    expect(mid.cutsSurvived).toBe(before.cutsSurvived + 1);
    expect(mid.bankedAtCuts[mid.bankedAtCuts.length - 1]).toBeGreaterThanOrEqual(23);
    expect(mid.races).toBe(before.races + 1);
    const ended = endStage(held, takesOf(finishDash(newDash(held, 0)))).season;
    expect(summaryOf(ended).dashes).toHaveLength(before.dashes.length + 1);
    expect(ended.offer).toBeDefined();
    const chosen = chooseFor(ended);
    expect(summaryOf(chosen).augments).toHaveLength(before.augments.length + 1);
    expect(summaryOf(chosen).finalFour).toBe(false);
  });
});
