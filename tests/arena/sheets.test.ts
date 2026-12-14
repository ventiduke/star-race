import { describe, expect, it } from 'vitest';
import { runRound } from '../../src/arena/app/run';
import type { DashTake } from '../../src/arena/sim/dash';
import { debriefOf } from '../../src/arena/sim/debrief';
import { costOf, gain, garageStats, newGarage, type Garage } from '../../src/arena/sim/garage';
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
import { KIT, PACING_LAPS, SOLO_PRIZE } from '../../src/arena/sim/tuning';
import { dashDoneSheet, prizeLanding } from '../../src/arena/ui/dash';
import { augmentSheet, count, ordinal, overSheet, resultSheet, shipNote } from '../../src/arena/ui/results';
import { sheetHtml } from '../../src/arena/ui/sheet';
import { shopHtml, shownOffer, spareComponent } from '../../src/arena/ui/shop';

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
    expect(words(sheet.body)).toContain(`Nothing fitted yet ${PACING_LAPS - 1} warm-up laps left before race 1. ◈ ${credits} to spend: ${KIT} alike from the Shop build a mod.`);
  });

  it('says of a warm-up what is on the ship, what is waiting and what is left to spend', () => {
    const season = newSeason(7);
    const built: Season = withPlayerGarage({ ...season, pacing: 0 }, {
      ...playerOf(season).garage,
      credits: 4,
      parts: [{ id: 'gyro', copies: KIT }],
      loose: ['emp'],
    });
    expect(shipNote(built)).toEqual({
      tone: 'note',
      title: `1 of ${playerOf(season).garage.slots} slots filled`,
      detail: `Race 1 is next, and it scores. 1 on the bench, not racing. ◈ 4 to spend: ${KIT} alike from the Shop build a mod.`,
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

describe('what the dash gave', () => {
  /** A garage with every slot filled and no place left on the bench. */
  const full = (): Garage => {
    const garage = newGarage(3);
    return {
      ...garage,
      parts: ['winglets', 'air-brake', 'gyro'].slice(0, garage.slots).map((id) => ({ id, copies: KIT })),
      bench: [],
      loose: ['emp', 'jammer', 'capacitor'].slice(0, garage.benchSlots),
    };
  };

  it('says a mod with nowhere to go was paid out, because it was', () => {
    const before = full();
    expect(before.parts.length).toBe(before.slots);
    expect(before.loose.length).toBe(before.benchSlots);
    const after = gain(before, 'salvage-rig');
    // The rule: nowhere to put it, so it is credits.
    expect(after.credits - before.credits).toBe(KIT * costOf('salvage-rig'));
    expect([...after.parts, ...after.bench].some((owned) => owned.id === 'salvage-rig')).toBe(false);
    const landing = prizeLanding(before, after, 'salvage-rig');
    expect(landing.cashed).toBe(KIT * costOf('salvage-rig'));
    expect(landing.text).toMatch(/could not be kept: it was paid out instead/);
  });

  it('says where a mod went when there was somewhere for it', () => {
    const empty = newGarage(3);
    expect(prizeLanding(empty, gain(empty, 'gyro'), 'gyro')).toEqual({ cashed: 0, text: 'A mod, built and working: it is on your ship.' });
    const noSlot = { ...full(), loose: [] };
    expect(prizeLanding(noSlot, gain(noSlot, 'emp'), 'emp').text).toMatch(/on the bench, because no slot is free/);
    const held = full();
    expect(prizeLanding(held, gain(held, 'gyro'), 'gyro').text).toBe('A whole mod, added to yours: it is ★★ now.');
    const most = { ...full(), parts: [{ id: 'gyro', copies: 9 }] };
    expect(prizeLanding(most, gain(most, 'gyro'), 'gyro').text).toMatch(/already has three stars/);
  });

  it('puts that on the sheet, from the season before the prizes and the season after', () => {
    const { season: raced } = playUntil(newSeason(7), (now) => dashDue(now));
    expect(dashDue(raced)).toBe(true);
    const before = withPlayerGarage(raced, { ...playerOf(raced).garage, ...(({ parts, bench, loose }) => ({ parts, bench, loose }))(full()) });
    const takes: DashTake[] = [{ id: 'player', kind: 'part', amount: 1, part: 'salvage-rig', leaf: 0, leftover: false }];
    const after = endStage(before, takes).season;
    const sheet = dashDoneSheet(before, after, takes);
    expect(sheet.detail).toMatch(/You were first to it\. .*paid out instead/);
    expect(sheet.detail).not.toMatch(/built and working/);
    expect(words(sheet.aside ?? '')).toBe(`+◈ ${KIT * costOf('salvage-rig')} paid out instead`);
    expect(playerOf(after).garage.credits - playerOf(before).garage.credits).toBe(KIT * costOf('salvage-rig'));
    expect(sheet.actions).toEqual([{ act: 'dashdone', label: 'Continue' }]);
  });
});

describe('the shop', () => {
  const garage = (change: Partial<Garage> = {}): Garage => ({
    ...newGarage(3),
    credits: 20,
    shop: ['jammer', 'fusion-drive', 'afterburner', 'winglets', 'air-brake'],
    ...change,
  });

  it('is five tiles and one panel with a Buy button', () => {
    const g = garage();
    const html = shopHtml(g, garageStats(g), undefined);
    expect(html.match(/class="s-tile /g)).toHaveLength(5);
    expect(html.match(/data-do="offer"/g)).toHaveLength(5);
    expect(html.match(/class="s-detail"/g)).toHaveLength(1);
    // With nothing tapped the panel is about the first offer, and its button buys that one.
    expect(shownOffer(g, undefined)).toBe(0);
    expect(html).toMatch(/<button class="s-buy " data-do="buy" data-i="0" data-primary>Buy/);
    expect(html).toContain('Jammer');
  });

  it('shows the tile that was tapped, armed for a second tap', () => {
    const g = garage();
    const html = shopHtml(g, garageStats(g), 3);
    expect(html).toMatch(/<button class="s-buy armed" data-do="buy" data-i="3"/);
    expect(html).toMatch(/class="s-tile sel armed[^"]*" data-do="offer" data-i="3"/);
  });

  it('skips a tile that is sold, and says so when every one is', () => {
    const g = garage({ shop: [null, 'fusion-drive', null, null, null] });
    expect(shownOffer(g, undefined)).toBe(1);
    expect(shownOffer(g, 0)).toBe(1);
    const none = garage({ shop: [null, null, null, null, null] });
    expect(shownOffer(none, undefined)).toBeUndefined();
    expect(shopHtml(none, garageStats(none), undefined)).toContain('Nothing left on offer');
  });

  it('offers the way out of a full bench: the odd component, sold', () => {
    const g = garage({ benchSlots: 3, loose: ['afterburner', 'emp', 'gyro'] });
    const html = shopHtml(g, garageStats(g), 0);
    expect(html).toContain('Bench is full');
    expect(html).not.toContain('data-do="buy"');
    // Not the Afterburner: there is another of those in this very shop.
    const spare = spareComponent(g, 'jammer');
    expect(spare).toBeDefined();
    expect(spare?.id).not.toBe('afterburner');
    expect(html).toContain(`data-do="sell" data-k="loose" data-i="${spare?.index}"`);
  });

  it('chooses what to let go: nothing like it on offer, then the one that stands alone, then the cheaper', () => {
    // Two of one and one of another: the single goes first.
    const pair = garage({ shop: [null, null, null, null, 'jammer'], loose: ['emp', 'emp', 'gyro'] });
    expect(spareComponent(pair, 'jammer')).toEqual({ index: 2, id: 'gyro' });
    // Never the part being bought, even when it is all there is.
    const same = garage({ shop: ['jammer', null, null, null, null], loose: ['jammer'] });
    expect(spareComponent(same, 'jammer')).toBeUndefined();
    // A bench of built mods has no component to sell.
    const mods = garage({ loose: [], bench: [{ id: 'gyro', copies: 3 }] });
    expect(spareComponent(mods, 'jammer')).toBeUndefined();
    const g = garage({ benchSlots: 1, loose: [], bench: [{ id: 'gyro', copies: 3 }] });
    expect(shopHtml(g, garageStats(g), 0)).toContain('Fit or sell a mod from the bench');
  });

  it('says why when it is the money', () => {
    const g = garage({ credits: 0 });
    const html = shopHtml(g, garageStats(g), 1);
    expect(html).toContain('Not enough credits');
    expect(html).not.toContain('data-do="buy"');
  });
});
