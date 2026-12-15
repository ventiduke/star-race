// @vitest-environment jsdom
// The pass on the sheets: what each round says it added, what the season's
// own sheet says it paid, the pass sheet and the profile sheet.
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, itemOf } from '../../src/arena/meta/cosmetics';
import { renownFor } from '../../src/arena/meta/pass';
import { applySeason, defaultProfile, type Profile } from '../../src/arena/meta/profile';
import { earnedSoFar } from '../../src/arena/meta/renown';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { chooseFor, dashDue, endStage, finishSeason, newDash, newSeason, playRound, type Season } from '../../src/arena/sim/season';
import { summaryOf } from '../../src/arena/sim/summary';
import { dashDoneSheet } from '../../src/arena/ui/dash';
import { roundRenown, type RoundRenown } from '../../src/arena/ui/pass';
import { resultSheet } from '../../src/arena/ui/results';
import { sheetHtml } from '../../src/arena/ui/sheet';
import { seasonSheet } from '../../src/arena/ui/summary';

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

describe("the season's own sheet", () => {
  /** A Club season the player is cut from at the first cut: nothing bought, nobody in the seat. */
  const cutSeason = (): Season => {
    const { season } = played(34, 'club', true);
    return season;
  };

  it('names the champion to a player who was cut, from a season flown to its end without them', () => {
    const season = cutSeason();
    expect(season.racers.find((racer) => racer.isPlayer)?.out).toBe(true);
    const final = finishSeason(season, { film: false });
    const summary = summaryOf(final);
    expect(summary.complete).toBe(true);
    const applied = applySeason(defaultProfile(), summary, 1);
    const sheet = seasonSheet({ final, applied, look: DEFAULT_LOOK, animate: true });
    expect(sheet.title).toMatch(/^Cut · /);
    expect(sheet.tone).toBe('lost');
    expect(sheet.detail).toContain(`${summary.championName} won it`);
    const page = document.createElement('div');
    page.innerHTML = sheetHtml(sheet);
    // The champion's row is crowned, and it is not the player's.
    const crowned = [...page.querySelectorAll('.ss-table li.champ')];
    expect(crowned).toHaveLength(1);
    expect(crowned[0]?.textContent).toContain(summary.championName as string);
    expect(crowned[0]?.classList.contains('me')).toBe(false);
    // The player's row is there, marked as cut.
    expect(page.querySelector('.ss-table li.me')?.classList.contains('out')).toBe(true);
    expect(sheet.actions).toEqual([{ act: 'new', label: 'New season' }]);
  });

  it('itemises what it paid, the league on a line of its own, and pictures every tier it reached with one tap to wear it', () => {
    const { season } = played(32, 'club');
    const final = finishSeason(season, { film: false });
    // Twenty short of tier two: a season of any size reaches it.
    const applied = applySeason({ ...defaultProfile(), renown: renownFor(2) - 20 }, summaryOf(final), 1);
    expect(applied.unlocked.length).toBeGreaterThanOrEqual(1);
    const page = document.createElement('div');
    page.innerHTML = sheetHtml(seasonSheet({ final, applied, look: DEFAULT_LOOK, animate: true }));
    const lines = [...page.querySelectorAll('.ss-paid li')].map((li) => [...li.children].map((part) => part.textContent?.trim()).join(' '));
    expect(lines.some((line) => /^Club league ×1\.4 \+\d+$/.test(line))).toBe(true);
    expect(lines[lines.length - 1]).toBe(`Renown ${applied.earned.total}`);
    // Every line adds up to the total, the league's share with them.
    const amounts = [...page.querySelectorAll('.ss-paid li:not(.tot) b')].map((b) => Number((b.textContent ?? '').replace('+', '')));
    expect(sum(amounts)).toBe(applied.earned.total);
    // The bar has a cell for each tier reached, done, and one for the tier under way.
    expect(page.querySelectorAll('.pf-cell.done')).toHaveLength(applied.after.tier - applied.before.tier);
    expect(page.querySelectorAll('.pf-cell:not(.done)')).toHaveLength(1);
    // Each thing the pass gave is a card with its picture and a button to wear it.
    const cards = [...page.querySelectorAll('.pr-card')].filter((card) => card.querySelector('.pr-name i')?.textContent?.startsWith('Tier'));
    expect(cards.map((card) => card.querySelector('[data-do="wearit"]')?.getAttribute('data-k'))).toEqual(applied.unlocked.map((reward) => reward.id));
    for (const card of cards) expect(card.querySelector('.pr-pic')?.innerHTML).not.toBe('');
    // Worn, it says so.
    const first = applied.unlocked[0];
    const item = first === undefined ? undefined : itemOf(first.id);
    if (item !== undefined) {
      page.innerHTML = sheetHtml(seasonSheet({ final, applied, look: { ...DEFAULT_LOOK, [item.kind]: item.key }, animate: false }));
      expect(page.querySelector(`[data-k="${item.id}"]`)?.textContent).toBe('Worn');
      expect(page.querySelector('.pf.go')).toBeNull();
    }
  });
});
