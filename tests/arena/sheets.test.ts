// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { hullText } from '../../src/arena/sim/describe';
import { runRound } from '../../src/arena/app/run';
import type { DashTake } from '../../src/arena/sim/dash';
import { debriefOf } from '../../src/arena/sim/debrief';
import { handicapOf, LEAGUE_IDS, type League } from '../../src/arena/sim/brain';
import { benchUsed, gain, newGarage, type Garage } from '../../src/arena/sim/garage';
import { HULL_IDS, HULL_NAME, type HullId } from '../../src/arena/sim/hulls';
import {
  dashDue,
  endStage,
  newSeason,
  playerOf,
  playRound,
  soloDue,
  withPlayerGarage,
  type RoundResult,
  type Season,
} from '../../src/arena/sim/season';
import { COPIES_FOR, KIT, LEAGUES, PACING_LAPS, SOLO_PRIZE } from '../../src/arena/sim/tuning';
import { dashDoneSheet, prizeLanding } from '../../src/arena/ui/dash';
import { augmentSheet, count, ordinal, overSheet, resultSheet, shipNote } from '../../src/arena/ui/results';
import { handicapLine, handicapText, leagueLine, setupSheet } from '../../src/arena/ui/setup';
import { sheetHtml } from '../../src/arena/ui/sheet';

/** Play a season on from where it is — a person who never buys anything — until `stop` says to. */
function playUntil(start: Season, stop: (season: Season, last: RoundResult | undefined) => boolean): { season: Season; last: RoundResult | undefined } {
  let season = start;
  let last: RoundResult | undefined;
  for (let guard = 0; guard < 60 && !season.over; guard += 1) {
    if (stop(season, last)) return { season, last };
    // The dash, where one is due, is flown by nobody: everybody is given what is left.
    if (dashDue(season)) {
      season = endStage(season, []).season;
      continue;
    }
    if (season.offer !== undefined) {
      season = { ...season, offer: undefined };
      continue;
    }
    last = runRound(season);
    season = last.season;
  }
  return { season, last };
}

const words = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

describe('a sheet', () => {
  it('has a header, a middle and a footer, and marks the way on', () => {
    const html = sheetHtml({
      kind: 'result',
      title: '3rd',
      label: 'Race 6 of 16',
      detail: '2.7s behind',
      aside: '<b>+◈ 12</b>',
      body: '<p>the middle</p>',
      actions: [
        { act: 'replay', label: 'Watch again', quiet: true },
        { act: 'continue', label: 'Continue' },
      ],
    });
    // The payout is in the header, which does not scroll; only the body does.
    const head = html.slice(html.indexOf('sh-head'), html.indexOf('sh-body'));
    expect(head).toContain('+◈ 12');
    expect(html.indexOf('sh-head')).toBeLessThan(html.indexOf('sh-body'));
    expect(html.indexOf('sh-body')).toBeLessThan(html.indexOf('sh-foot'));
    expect(html).toMatch(/<button data-do="continue" class=""\s+data-primary>Continue<\/button>/);
    expect(html).toMatch(/<button data-do="replay" class="quiet">Watch again<\/button>/);
  });

  it('has no footer when it has no buttons, and no band when there is nothing to warn of', () => {
    const html = sheetHtml({ kind: 'augment', title: 'New stage', body: '', actions: [] });
    expect(html).not.toContain('sh-foot');
    expect(html).not.toContain('sh-band');
  });

  it('escapes a title', () => {
    expect(sheetHtml({ kind: 'x', title: 'Cut — <9th>', body: '', actions: [] })).toContain('Cut — &lt;9th&gt;');
  });
});

describe('what a race said', () => {
  it('counts in words that agree', () => {
    expect(count(1, 'point')).toBe('1 point');
    expect(count(0, 'point')).toBe('0 points');
    expect(count(32, 'point')).toBe('32 points');
    expect([1, 2, 3, 4, 10, 11, 12, 13, 21].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '21st']);
  });

  it('does not praise an empty ship for beating the pace ships', () => {
    const result = runRound(newSeason(7));
    expect(result.pacing).toBe(1);
    // The rules' own debrief does say it: that is the praise this sheet leaves out.
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    const debrief = debriefOf(result.race, me, result.entrants.map((entrant) => entrant.name), 0);
    expect(debrief.findings.some((finding) => finding.tone === 'good')).toBe(true);

    const sheet = resultSheet(result);
    expect(sheet.title).toBe('Warm-up');
    expect(sheet.tone).toBeUndefined();
    expect(sheet.body).not.toContain('Quickest');
    expect(sheet.body).not.toContain('f-good');
    expect(sheet.label).toContain(`Pacing lap 1 of ${PACING_LAPS}`);
    expect(sheet.detail).toMatch(/slow on purpose/);
    // What it paid is still said, in the header.
    expect(words(sheet.aside ?? '')).toMatch(/^\+◈ \d+/);
    // And in place of the praise, what is true: the ship is empty, and there is money to fill it.
    const credits = playerOf(result.season).garage.credits;
    expect(words(sheet.body)).toContain(`Nothing fitted yet ${PACING_LAPS - 1} warm-up laps left before race 1. ◈ ${credits} to spend: a part bought in the Shop fits at once.`);
  });

  it('says of a warm-up what is on the ship, what is waiting and what is left to spend', () => {
    const season = newSeason(7);
    const built: Season = withPlayerGarage({ ...season, pacing: 0 }, {
      ...playerOf(season).garage,
      credits: 4,
      parts: [{ id: 'gyro', copies: COPIES_FOR[0] }],
      loose: ['emp'],
    });
    expect(shipNote(built)).toEqual({
      tone: 'note',
      title: `1 of ${playerOf(season).garage.slots} slots filled`,
      detail: 'Race 1 is next, and it scores. 1 on the bench, not racing. ◈ 4 to spend: a part bought in the Shop fits at once.',
    });
    const one: Season = { ...built, pacing: 1 };
    expect(shipNote(one).detail).toMatch(/^1 warm-up lap left before race 1\. /);
  });

  it('says a solo run that paid nothing paid nothing, and why', () => {
    const { season } = playUntil(newSeason(7), (now) => soloDue(now));
    expect(soloDue(season)).toBe(true);
    const result = runRound(season);
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    // A ship with nothing on it is not among the fastest three.
    expect(result.payouts[me]?.total).toBe(0);
    const aside = words(resultSheet(result).aside ?? '');
    expect(aside).not.toContain('+');
    expect(aside).toContain(`only the fastest ${SOLO_PRIZE.length} are paid`);
  });

  it('says the cut in words, in a band of its own, whichever side of it the player is on', () => {
    // An empty ship is cut when the cut falls.
    const out = playUntil(newSeason(7), (_, last) => (last?.cuts.length ?? 0) > 0).last as RoundResult;
    expect(out.cuts).toContain('player');
    const lost = resultSheet(out);
    expect(lost.tone).toBe('lost');
    expect(words(lost.band ?? '')).toMatch(/^The cut — you are out\. The bottom \d of the table leave the season after this race/);

    // A ship that is bought for survives it.
    let season = newSeason(1, 'allrounder');
    let through: RoundResult | undefined;
    for (let guard = 0; guard < 60 && !season.over && through === undefined; guard += 1) {
      const result = playRound(season);
      if (result.cuts.length > 0 && !result.cuts.includes('player')) through = result;
      season = result.season;
    }
    expect(through).toBeDefined();
    const kept = resultSheet(through as RoundResult);
    expect(kept.tone).not.toBe('lost');
    expect(words(kept.band ?? '')).toMatch(/^The cut — you are through\. .+ are out: the bottom \d of the table after this race\. You go on, \d+(st|nd|rd|th)\.$/);
    // And a race with no cut has no band.
    expect(resultSheet(runRound(newSeason(7))).band).toBe('');
  });

  it('never writes the bar\'s class on a finding', () => {
    // A ship with no Nav part on a circuit with forks gets a finding of tone "note".
    const { last } = playUntil(newSeason(7), (_, result) => (result?.layout.forks.length ?? 0) > 0 && result?.pacing === undefined && result?.solo === undefined);
    const body = resultSheet(last as RoundResult).body;
    expect(body).toContain('res-find f-note');
    expect(body).not.toMatch(/class="(?:[^"]* )?note(?: [^"]*)?"/);
  });

  it('says one point as one point when the season ends', () => {
    const season = newSeason(7);
    const one: Season = { ...season, over: true, racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, points: 1, out: true } : { ...racer, points: 5 })) };
    const sheet = overSheet(one);
    expect(sheet.detail).toBe('1 point');
    expect(sheet.title).toMatch(/^Cut — /);
    expect(sheet.actions).toEqual([{ act: 'new', label: 'New season' }]);
  });

  it('offers the augments as three buttons and no footer', () => {
    const sheet = augmentSheet(['reinforced', 'sponsor', 'launch-control']);
    expect(sheet.actions).toEqual([]);
    expect(sheet.body.match(/data-do="augment"/g)).toHaveLength(3);
  });
});

describe('the sheet a season starts from', () => {
  const page = (html: string): HTMLElement => {
    const root = document.createElement('div');
    root.innerHTML = html;
    return root;
  };

  it('offers every hull with its one rule and every league with one honest line, and one Start', () => {
    const sheet = setupSheet({ hull: 'lantern', league: 'rookie' });
    const root = page(sheetHtml(sheet));
    const hulls = [...root.querySelectorAll<HTMLElement>('[data-do="pickhull"]')];
    expect(hulls.map((hull) => hull.dataset['k'])).toEqual([...HULL_IDS]);
    for (const hull of hulls) {
      const id = hull.dataset['k'] as HullId;
      expect(hull.querySelector('b')?.textContent).toBe(HULL_NAME[id]);
      expect(hull.querySelector('em')?.textContent).toBe(hullText(id));
      expect(hull.getAttribute('aria-pressed')).toBe(String(id === 'lantern'));
    }
    const leagues = [...root.querySelectorAll<HTMLElement>('[data-do="pickleague"]')];
    expect(leagues.map((league) => league.dataset['k'])).toEqual([...LEAGUE_IDS]);
    for (const league of leagues) {
      const id = league.dataset['k'] as League;
      expect(league.querySelector('b')?.textContent).toBe(LEAGUES[id].name);
      expect(league.querySelector('em')?.textContent).toContain(leagueLine(id));
      // A league that holds the rivals' pace back says so on its card, and one that does not says nothing of it.
      expect(league.textContent?.includes('held to')).toBe(handicapOf(id) !== undefined);
      expect(handicapLine(id) === '').toBe(handicapOf(id) === undefined);
      expect(league.classList.contains('on')).toBe(id === 'rookie');
    }
    // One way on, and it says what is about to be started.
    expect(sheet.actions).toEqual([{ act: 'start', label: `Start · ${HULL_NAME.lantern} · ${LEAGUES.rookie.name}` }]);
    expect(root.querySelectorAll('[data-primary]')).toHaveLength(1);
    expect(sheet.detail).toMatch(/same pay and the same parts/);
  });

  it('makes a league\'s line from its numbers, so that a league retuned says so', () => {
    for (const id of LEAGUE_IDS) {
      const def = LEAGUES[id];
      const line = leagueLine(id);
      expect(line).toMatch(/^Rivals .+\.$/);
      expect(line.includes('never reroll')).toBe(def.rerolls === 0);
      if (def.rerolls > 0) expect(line).toContain(`reroll up to ${def.rerolls} times a visit`);
      expect(line.includes('swap weak mods out')).toBe(def.sells > 0);
      if (def.idle > 0) expect(line).toContain(`leave ◈ ${def.idle} unspent`);
      // A league whose rivals have favourites says they fly them, and no other league does.
      expect(line.includes('fly parts they overrate')).toBe(def.fancy > 0);
      // Two lines beside the league's name on the narrowest phone.
      expect(line.length).toBeLessThanOrEqual(100);
    }
    // No two leagues are described alike.
    expect(new Set(LEAGUE_IDS.map(leagueLine)).size).toBe(LEAGUE_IDS.length);
    // A pace handicap is printed as what it is.
    expect(handicapText(undefined)).toBe('');
    expect(handicapText(0.95)).toBe('Rivals are also held to 95% of their pace.');
  });
});

describe('what the dash gave', () => {
  // What a gift of a part does is the sim's rule, and the rule has changed once already. The sheet reads
  // what happened off the garage before and after, so these garages are made by hand, one for each thing
  // that can happen — and the ones that go through `gain` say only what is true whatever the rule is.
  const mod = (id: string, star: 1 | 2 | 3 = 1) => ({ id, copies: COPIES_FOR[star - 1] as number });
  const base = (): Garage => ({ ...newGarage(3), parts: [], bench: [], loose: [] });

  const MODS = ['winglets', 'air-brake', 'gyro', 'emp', 'jammer', 'capacitor', 'hull-plating', 'shield-cell', 'ion-thruster'];
  /** A garage with every slot filled and no place left on the bench: spares of what it flies, never enough of one for a star. */
  const full = (garage: Garage = base()): Garage => ({
    ...garage,
    parts: MODS.slice(0, garage.slots).map((id) => mod(id)),
    bench: [],
    loose: Array.from({ length: garage.benchSlots }, (_, i) => MODS[Math.floor(i / (KIT - 1))] as string),
  });

  it('says a mod with nowhere to go was paid out, because it was', () => {
    const before = full();
    expect(before.parts.length).toBe(before.slots);
    expect(before.loose.length).toBe(before.benchSlots);
    const after = gain(before, 'salvage-rig');
    // The rule, whichever it is: nowhere to put it, so it is credits.
    expect(after.credits).toBeGreaterThan(before.credits);
    expect([...after.parts, ...after.bench].some((owned) => owned.id === 'salvage-rig')).toBe(false);
    const landing = prizeLanding(before, after, 'salvage-rig');
    expect(landing.cashed).toBe(after.credits - before.credits);
    expect(landing.text).toMatch(new RegExp(`could not be kept: it was paid out instead, ◈ ${landing.cashed}\\.$`));
  });

  it('says where a mod went when there was somewhere for it', () => {
    const empty = base();
    // Through the sim: a part given to an empty ship is on it, and to a full ship with room on the bench, there.
    expect(prizeLanding(empty, gain(empty, 'gyro'), 'gyro')).toEqual({ cashed: 0, text: 'A mod, working at once: it is on your ship.' });
    const noSlot = { ...full(), loose: [] };
    expect(prizeLanding(noSlot, gain(noSlot, 'emp'), 'emp').text).toMatch(/on the bench, because no slot is free/);
    // By hand: a star onto the one on the ship, and onto one on the bench.
    const one = { ...base(), parts: [mod('gyro')] };
    expect(prizeLanding(one, { ...one, parts: [mod('gyro', 2)] }, 'gyro').text).toBe('It added a star to yours: it is ★★ now.');
    const benched = { ...base(), bench: [mod('gyro', 2)] };
    expect(prizeLanding(benched, { ...benched, bench: [mod('gyro', 3)] }, 'gyro').text).toBe('It added a star to yours: it is ★★★ now, on the bench.');
    // A spare, which waits: how many of the kit there are now, and the star they are for.
    expect(prizeLanding(one, { ...one, loose: ['gyro'] }, 'gyro')).toEqual({
      cashed: 0,
      text: `A spare for yours: 1 of ${KIT} toward ★★, waiting on the bench.`,
    });
    // Every star already: paid out, and said to be.
    const most = { ...base(), parts: [mod('gyro', 3)] };
    const paid = gain(most, 'gyro');
    expect(paid.credits).toBeGreaterThan(most.credits);
    expect(prizeLanding(most, paid, 'gyro').text).toMatch(/already has every star/);
  });

  it('puts that on the sheet, from the season before the prizes and the season after', () => {
    const { season: raced } = playUntil(newSeason(7), (now) => dashDue(now));
    expect(dashDue(raced)).toBe(true);
    const before = withPlayerGarage(raced, full(playerOf(raced).garage));
    expect(playerOf(before).garage.parts.length).toBe(playerOf(before).garage.slots);
    expect(benchUsed(playerOf(before).garage)).toBe(playerOf(before).garage.benchSlots);
    const takes: DashTake[] = [{ id: 'player', kind: 'part', amount: 1, part: 'salvage-rig', leaf: 0, leftover: false }];
    const after = endStage(before, takes).season;
    const paid = playerOf(after).garage.credits - playerOf(before).garage.credits;
    expect(paid).toBeGreaterThan(0);
    const sheet = dashDoneSheet(before, after, takes);
    expect(sheet.detail).toMatch(/You were first to it\. .*paid out instead/);
    expect(sheet.detail).not.toMatch(/working at once/);
    expect(words(sheet.aside ?? '')).toBe(`+◈ ${paid} paid out instead`);
    expect(sheet.actions).toEqual([{ act: 'dashdone', label: 'Continue' }]);
  });
});
