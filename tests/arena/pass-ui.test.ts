// @vitest-environment jsdom
// The pass on the sheets: what each round says it added, what the season's
// own sheet says it paid, the pass sheet and the profile sheet.
import { describe, expect, it } from 'vitest';
import { applySeason, defaultProfile, type Profile } from '../../src/arena/meta/profile';
import { earnedSoFar } from '../../src/arena/meta/renown';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { chooseFor, dashDue, endStage, finishSeason, newDash, newSeason, playRound, type Season } from '../../src/arena/sim/season';
import { summaryOf } from '../../src/arena/sim/summary';
import { dashDoneSheet } from '../../src/arena/ui/dash';
import { roundRenown, type RoundRenown } from '../../src/arena/ui/pass';
import { resultSheet } from '../../src/arena/ui/results';
import { sheetHtml } from '../../src/arena/ui/sheet';

/** A page's worth of text out of a sheet. */
const textOf = (html: string): string => {
  const box = document.createElement('div');
  box.innerHTML = html;
  return (box.textContent ?? '').replace(/\s+/g, ' ');
};

/** What a round's sheet says it added: the number in "+N Renown", 0 where it says none. */
const said = (html: string): number => {
  const found = /\+(\d+) Renown/.exec(textOf(html));
  return found === null ? 0 : Number(found[1]);
};

/**
 * A whole season played as the shell plays it — a race at a time, the dash
 * flown, the augment taken, the player's shopping done by a scripted racer —
 * with every sheet it would put up, and what each of those sheets says the
 * round added to the pass. `person` leaves the
 * player's garage alone (nothing is ever bought), which in Club is a season
 * cut short.
 */
function played(seed: number, league: 'rookie' | 'club' | 'works', person = false, profile: Profile = defaultProfile()) {
  let season: Season = newSeason(seed, { league, style: 'racer' });
  if (person) season = { ...season, racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined } : racer)) };
  const lines: number[] = [];
  const rounds: RoundRenown[] = [];
  for (let guard = 0; guard < 80 && !season.over; guard += 1) {
    if (dashDue(season)) {
      const takes = takesOf(finishDash(newDash(season)));
      const end = endStage(season, takes);
      const round = roundRenown(profile, summaryOf(season), summaryOf(end.season));
      rounds.push(round);
      lines.push(said(sheetHtml(dashDoneSheet(season, end.season, takes, round))));
      season = end.season;
    } else if (season.offer !== undefined) {
      season = chooseFor(season);
    } else {
      const result = playRound(season, undefined, true);
      const round = roundRenown(profile, summaryOf(season), summaryOf(result.season));
      rounds.push(round);
      lines.push(said(sheetHtml(resultSheet(result, round))));
      season = result.season;
    }
  }
  return { season, lines, rounds };
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

describe('Renown, round by round', () => {
  for (const [seed, league, person] of [
    [31, 'rookie', false],
    [32, 'club', false],
    [33, 'works', false],
    [34, 'club', true],
  ] as const) {
    it(`adds up, sheet by sheet, to what the season pays on the track (${league}${person ? ', cut' : ''})`, () => {
      const { season, lines, rounds } = played(seed, league, person);
      expect(season.over).toBe(true);
      const final = finishSeason(season, { film: false });
      const onTrack = earnedSoFar(summaryOf(final));
      // What the sheets said, read off them as text, is what the rounds added; and those add up exactly.
      expect(lines).toEqual(rounds.map((round) => round.gain));
      expect(sum(lines)).toBe(onTrack);
      expect(onTrack).toBeGreaterThan(0);
      // The season's own sheet pays the rest: the whole total less what the rounds already said.
      const paid = applySeason(defaultProfile(), summaryOf(final), 1);
      expect(paid.earned.total).toBeGreaterThanOrEqual(onTrack);
      const atTheEnd = paid.earned.items.filter((item) => item.key === 'final' || item.key === 'hull' || item.key.startsWith('contract:'));
      // Nothing is paid at the end that is not on one of its own lines.
      if (atTheEnd.length === 0) expect(paid.earned.total).toBe(onTrack);
    });
  }

  it('says a contract the round finished, once, on the round that finished it', () => {
    // Every starter contract is one a played season can finish; whichever does is said where it happened.
    const { rounds } = played(31, 'rookie');
    const told = rounds.flatMap((round) => round.done.map((contract) => contract.id));
    expect(new Set(told).size).toBe(told.length);
    expect(told.length).toBeGreaterThan(0);
  });
});
