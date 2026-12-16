// @vitest-environment jsdom
// The pass on the sheets: what each round says it added, what the season's
// own sheet says it paid, the pass sheet and the profile sheet.
import { describe, expect, it } from 'vitest';
import { CONTRACTS, NEW_CONTRACTS, contractOf, progressOf } from '../../src/arena/meta/contracts';
import { DEFAULT_LOOK, itemOf, PASS_TIERS, TITLES } from '../../src/arena/meta/cosmetics';
import { renownFor } from '../../src/arena/meta/pass';
import { applySeason, contractsNow, defaultProfile, withLook, withSwap, type Profile } from '../../src/arena/meta/profile';
import { earnedSoFar } from '../../src/arena/meta/renown';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { chooseFor, dashDue, endStage, finishSeason, newDash, newSeason, playRound, type Season } from '../../src/arena/sim/season';
import { summaryOf } from '../../src/arena/sim/summary';
import { dashDoneSheet } from '../../src/arena/ui/dash';
import { contractLine, contractsDoneHtml, contractsStrip, passSheet, profileSheet, roundRenown, type RoundRenown } from '../../src/arena/ui/pass';
import { resultSheet } from '../../src/arena/ui/results';
import { sheetHtml } from '../../src/arena/ui/sheet';
import { seasonSheet } from '../../src/arena/ui/summary';
import { titleShown } from '../../src/arena/ui/looks';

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

describe('the pass sheet', () => {
  const sheetFor = (profile: Profile, running = false) => {
    const page = document.createElement('div');
    const sheet = passSheet({ profile, hull: 'needle', league: 'club', progress: summaryOf(newSeason(1, { league: 'club' })), running });
    page.innerHTML = sheetHtml(sheet);
    return { sheet, page };
  };

  it('lays out all thirty tiers, those reached as yours and exactly one as next', () => {
    for (const tier of [0, 1, 7, 29]) {
      const { page, sheet } = sheetFor({ ...defaultProfile(), renown: renownFor(tier) + 5 });
      const tiles = [...page.querySelectorAll('.pt-strip .pt')];
      expect(tiles).toHaveLength(PASS_TIERS.length);
      expect(page.querySelectorAll('.pt.claimed')).toHaveLength(tier);
      const next = [...page.querySelectorAll('.pt.next')];
      expect(next).toHaveLength(1);
      expect(next[0]?.textContent).toContain(`Tier ${tier + 1}`);
      // The strip opens on it.
      expect(next[0]?.hasAttribute('data-into-view')).toBe(true);
      expect(page.querySelectorAll('[data-into-view]')).toHaveLength(1);
      expect(sheet.title).toBe(`Tier ${tier}`);
      // Every tile has its reward's picture and name.
      for (const [i, tile] of tiles.entries()) {
        const item = itemOf(PASS_TIERS[i]?.id ?? '');
        expect(tile.querySelector('.pr-pic')).not.toBeNull();
        expect(tile.textContent).toContain(item?.name ?? '?');
      }
    }
    // Walked to the end: every tier is yours, none is next, and the laps count on.
    const { page, sheet } = sheetFor({ ...defaultProfile(), renown: renownFor(PASS_TIERS.length) + 700 });
    expect(page.querySelectorAll('.pt.claimed')).toHaveLength(PASS_TIERS.length);
    expect(page.querySelectorAll('.pt.next')).toHaveLength(0);
    expect(sheet.title).toBe('Lap 2');
  });

  it('lists the three contracts with what each pays in this league, a swap on each until it is used, and says once that none of it is power', () => {
    const profile = defaultProfile();
    const { page } = sheetFor(profile);
    const rows = [...page.querySelectorAll('.pc')];
    expect(rows).toHaveLength(3);
    for (const [i, row] of rows.entries()) {
      const contract = contractOf(profile.contracts.active[i] ?? '');
      expect(row.querySelector('.pc-pay b')?.textContent).toBe(String(Math.round((contract?.renown ?? 0) * 1.4)));
      expect(row.querySelector('.pc-far em')?.textContent).toMatch(/^0 \/ \d+$/);
      expect(row.querySelector('[data-do="swap"]')?.getAttribute('data-k')).toBe(String(i));
      // And how long it has: a new profile's three are each in their first season of two.
      expect(row.querySelector('.pc-when')?.textContent).toBe('season 1 of 2');
    }
    const said = textOf(page.innerHTML);
    expect(said.match(/Nothing here is power, nothing has a timer, nothing is bought\./g)).toHaveLength(1);
    expect(said).toContain('Each contract has 2 seasons: one not done goes back in the deck');
    // The swap used: another contract in its place, and no more swaps this season.
    const swapped = withSwap(profile, 1, summaryOf(newSeason(1, { league: 'club' })));
    expect(swapped.contracts.active[1]).not.toBe(profile.contracts.active[1]);
    const after = sheetFor(swapped).page;
    expect(after.querySelectorAll('[data-do="swap"]')).toHaveLength(0);
    expect(textOf(after.innerHTML)).toContain('free swap is used');
  });

  it('during a season, follows the contracts and offers no swap: swaps are made between seasons', () => {
    // A swap mid-season deals the next contract blind, and it can be one the season has done already.
    const profile = defaultProfile();
    let season: Season = newSeason(1004, { league: 'rookie', style: 'racer' });
    for (let guard = 0; guard < 60 && summaryOf(season).cutsSurvived < 1 && !season.over; guard += 1) {
      if (dashDue(season)) season = endStage(season, takesOf(finishDash(newDash(season)))).season;
      else if (season.offer !== undefined) season = chooseFor(season);
      else season = playRound(season, undefined, true).season;
    }
    const progress = summaryOf(season);
    const slot = profile.contracts.active.indexOf('first-cut');
    expect(progress.cutsSurvived, 'this season survives the first cut').toBeGreaterThanOrEqual(1);
    expect(slot).toBeGreaterThanOrEqual(0);
    const page = document.createElement('div');
    page.innerHTML = sheetHtml(passSheet({ profile, hull: 'needle', league: 'rookie', progress, running: true }));
    const rows = [...page.querySelectorAll('.pc')];
    expect(rows[slot]?.classList.contains('done')).toBe(true);
    expect(rows[slot]?.textContent).toContain('paid when the season ends');
    expect(page.querySelectorAll('[data-do="swap"]')).toHaveLength(0);
    expect(textOf(page.innerHTML)).toContain('Swaps are made between seasons');
    // And the profile will not swap any of them, asked with the season under way.
    for (let i = 0; i < 3; i += 1) expect(withSwap(profile, i, progress)).toBe(profile);
  });

  it('says which contracts are set aside for a season that can finish them, and what each wants', () => {
    const profile: Profile = { ...defaultProfile(), contracts: { ...NEW_CONTRACTS, active: ['win', 'hull-lantern', 'works-four'] } };
    const { page } = sheetFor(profile);
    const said = textOf(page.innerHTML);
    expect(said).toContain('Set aside till a season can do them:');
    expect(said).toContain('Lantern hours (fly the Lantern)');
    expect(said).toContain('Works papers (race in Works)');
    // The three on the board are ones this season — the Needle, in Club — can finish.
    const names = [...page.querySelectorAll('.pc-what b')].map((b) => b.textContent);
    expect(names).not.toContain('Lantern hours');
    expect(names).not.toContain('Works papers');
    expect(names).toContain('First past the line');
  });

  it('says the three on every round, with how far each has got, the one the round finished lit', () => {
    const profile = defaultProfile();
    const before = summaryOf(newSeason(1, { league: 'club' }));
    const after = { ...before, races: 8, places: [5, 5, 5, 5, 5, 5, 5, 5], cutsSurvived: 1, soloTopFive: 1, modsRaced: 6 };
    const round = roundRenown(profile, before, after);
    const box = document.createElement('div');
    box.innerHTML = contractLine(round);
    const items = [...box.querySelectorAll('.res-pacts span')].map((span) => [span.textContent?.replace(/\s+/g, ' ').trim(), span.className.trim()]);
    expect(items).toEqual([
      ['✓ Still here', 'done now'],
      ['Clear road 1/2', ''],
      ['Full ship 6/8', ''],
    ]);
    // And the sheets that carry it: a race's results.
    expect(textOf(contractsDoneHtml(round))).toContain('Contracts');
    expect(contractLine(undefined)).toBe('');
  });

  it('lists the three in the garage’s strip, with what each wants, how far it has got, and the way to the pass', () => {
    const profile = defaultProfile();
    const progress = { ...summaryOf(newSeason(1, { league: 'club' })), races: 3, places: [2, 2, 2], soloTopFive: 2, modsRaced: 5 };
    const box = document.createElement('div');
    box.innerHTML = contractsStrip(contractsNow(profile, progress), 'club');
    const rows = [...box.querySelectorAll('.gp-list li')];
    expect(rows.map((li) => li.querySelector('em')?.textContent)).toEqual(['0/1', '✓', '5/8']);
    // Found in review: the strip said what a contract paid only once it was done; what it is worth is what decides
    // whether to go after it, and the pass says it for every one. Club pays ×1.4.
    expect(rows.map((li) => li.querySelector('.gp-pay')?.textContent)).toEqual(['+56', '+56', '+56']);
    expect(rows[1]?.classList.contains('done')).toBe(true);
    expect(rows[0]?.textContent).toContain('Survive the first cut');
    expect(box.querySelector('[data-do="pass"]')).not.toBeNull();
  });
});

describe('the profile sheet', () => {
  it('keeps the records, and offers only the titles earned to wear: a locked one cannot be worn', () => {
    const profile = defaultProfile();
    const page = document.createElement('div');
    page.innerHTML = sheetHtml(profileSheet(profile));
    const rows = [...page.querySelectorAll('.pf-title')];
    expect(rows).toHaveLength(TITLES.length);
    // Rookie is everybody's and is worn; every other title is locked, says how it is earned, and has no button.
    expect(page.querySelectorAll('[data-do="wearit"]')).toHaveLength(1);
    expect(page.querySelector('[data-do="wearit"]')?.getAttribute('data-k')).toBe('title:rookie');
    expect(page.querySelector('.pf-title.worn')?.textContent).toContain('Rookie');
    for (const title of TITLES.filter((one) => one.key !== 'rookie')) {
      const shown = rows.find((one) => one.querySelector('b')?.textContent === title.name);
      expect(shown?.classList.contains('locked'), title.key).toBe(true);
      expect(shown?.textContent).toContain(title.how);
    }
    // And the rule under it: a title not earned is not put on, whatever asks.
    expect(withLook(profile, { title: 'champion' })).toBe(profile);
    // Earned, it can be.
    const champion: Profile = { ...profile, titles: ['champion'] };
    page.innerHTML = sheetHtml(profileSheet(champion));
    expect([...page.querySelectorAll('[data-do="wearit"]')].map((button) => button.getAttribute('data-k'))).toEqual(['title:rookie', 'title:champion']);
    const wearing = withLook(champion, { title: 'champion' });
    expect(wearing.look.title).toBe('champion');
    page.innerHTML = sheetHtml(profileSheet(wearing));
    expect(page.querySelector('.sh-title')?.textContent).toBe('Champion');
    expect(page.querySelector('[data-k="title:champion"]')?.textContent).toBe('Worn');
  });

  it('says every record the profile keeps', () => {
    const { season } = played(31, 'rookie');
    const paid = applySeason(defaultProfile(), summaryOf(finishSeason(season, { film: false })), 1).profile;
    const page = document.createElement('div');
    page.innerHTML = sheetHtml(profileSheet(paid));
    // Each record as "what it counts" and its number, as a row reads.
    const said = [...page.querySelectorAll('.pf-recs li')].map((li) => [...li.children].map((part) => part.textContent?.trim()).join(' ')).join(' | ');
    const r = paid.records;
    for (const [label, value] of [
      ['Races', r.races],
      ['Wins', r.wins],
      ['Podiums', r.podiums],
      ['Ships passed', r.passes],
      ['Contracts done', r.contracts],
      ['Dash rewards reached', r.dashRewards],
    ] as const) {
      expect(said).toContain(`${label} ${value.toLocaleString('en-GB')}`);
    }
    expect(said).toContain(`Seasons ${r.finished} to the last race ${r.seasons}`);
    expect(said).toContain('Laps of the pass');
  });
});

describe('a contract counted on what is held', () => {
  it('says it must be kept to the end, on the pass and on a round that finished it, and is the only one that can be undone', () => {
    const stars = contractOf('stars');
    expect(stars?.held).toBe(true);
    const profile: Profile = { ...defaultProfile(), contracts: { ...NEW_CONTRACTS, active: ['stars', 'win', 'first-cut'] } };
    const before = summaryOf(newSeason(1, { league: 'club' }));
    const after = { ...before, stars: 15, wins: 1 };
    const page = document.createElement('div');
    page.innerHTML = sheetHtml(passSheet({ profile, hull: 'needle', league: 'club', progress: after, running: true }));
    const rows = [...page.querySelectorAll('.pc')];
    expect(rows[0]?.textContent).toContain('keep it to the end');
    expect(rows[1]?.textContent).toContain('paid when the season ends');
    const round = roundRenown(profile, before, after);
    expect(round.done.map((contract) => contract.id)).toEqual(['stars', 'win']);
    const said = textOf(contractsDoneHtml(round));
    expect(said).toContain('if it is still held when the season ends');
    // Every other contract only ever moves forward, round by round, in real seasons of every league.
    for (const league of ['rookie', 'club', 'works'] as const) {
      for (const seed of [11, 12]) {
        let season: Season = newSeason(seed, { league, style: 'racer' });
        let was = summaryOf(season);
        for (let guard = 0; guard < 80 && !season.over; guard += 1) {
          if (dashDue(season)) season = endStage(season, takesOf(finishDash(newDash(season)))).season;
          else if (season.offer !== undefined) season = chooseFor(season);
          else season = playRound(season, undefined, true).season;
          const now = summaryOf(season.over ? finishSeason(season, { film: false }) : season);
          for (const contract of CONTRACTS.filter((one) => one.held !== true)) {
            expect(progressOf(contract, now).have, `${contract.id} ${league} ${seed}`).toBeGreaterThanOrEqual(progressOf(contract, was).have);
          }
          was = now;
        }
      }
    }
  });
});

describe('the title after You', () => {
  it('is the name of a title earned and worn, and nothing for the Rookie everybody starts with', () => {
    // Found in review: "You ROOKIE" in a Rookie season's table, on every sheet of a first season, read as the league.
    expect(titleShown('rookie')).toBe('');
    expect(titleShown(DEFAULT_LOOK.title)).toBe('');
    expect(titleShown('champion')).toBe(itemOf('title:champion')?.name);
    expect(titleShown('no-such')).toBe('');
    for (const title of TITLES.filter((one) => one.key !== 'rookie')) expect(titleShown(title.key)).toBe(title.name);
  });
});

describe('a contract in a sprint', () => {
  it('is asked of the sprint being flown, and the one a sprint seldom finishes says so — on a sprint, and on nothing else', () => {
    const profile: Profile = { ...defaultProfile(), contracts: { ...defaultProfile().contracts, active: ['stars', 'distance', 'dash-all'], drawn: 0, swapped: false } };
    const sheetOf = (length: 'full' | 'sprint'): Element[] => {
      const progress = summaryOf(newSeason(1, { league: 'club', length }));
      const page = document.createElement('div');
      page.innerHTML = sheetHtml(passSheet({ profile, hull: 'needle', league: 'club', progress, running: true }));
      return [...page.querySelectorAll('.pc')];
    };
    const sprint = sheetOf('sprint');
    const full = sheetOf('full');
    expect(contractOf('stars')?.full).toBe(true);
    expect(sprint[0]?.textContent).toContain('seldom done in a sprint');
    expect(full[0]?.textContent).not.toContain('sprint');
    // Every race of the season it is, and every dash of it: nine and one in a sprint, sixteen and three in a full season.
    expect(sprint[1]?.querySelector('em')?.textContent).toBe('0 / 9');
    expect(full[1]?.querySelector('em')?.textContent).toBe('0 / 16');
    expect(sprint[2]?.querySelector('em')?.textContent).toBe('0 / 1');
    expect(full[2]?.querySelector('em')?.textContent).toBe('0 / 3');
    for (const row of [...sprint.slice(1), ...full]) expect(row.textContent).not.toContain('seldom');
  });
});
