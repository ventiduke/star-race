// @vitest-environment jsdom
// The first season's teaching: which coach mark is said when and put away by
// what, the settings sheet, the reset that says what it costs, and the
// question Race asks with credits unspent.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applySeason, beginSeason, COACH, defaultProfile, DEFAULT_SETTINGS, withSeen, type Coach, type Hint } from '../../src/arena/meta/profile';
import { newSeason } from '../../src/arena/sim/season';
import { summaryOf } from '../../src/arena/sim/summary';
import { INTEREST_PER, KIT, SHOP_SIZE } from '../../src/arena/sim/tuning';
import { COACH_TEXT, coachDoneBy, coachDue, mountCoach, placeMark } from '../../src/arena/ui/coach';
import { sheetHtml } from '../../src/arena/ui/sheet';
import { nudgeSheet, resetSheet, settingsSheet } from '../../src/arena/ui/settings';

describe('the coach marks', () => {
  it('come one at a time, each on its own screen, in order', () => {
    expect(coachDue([], 'garage')).toBe('shop');
    // Nothing is said in the shop until the Shop button has been.
    expect(coachDue([], 'shop')).toBeUndefined();
    expect(coachDue(['shop'], 'shop')).toBe('buy');
    expect(coachDue(['shop', 'buy'], 'shop')).toBe('step');
    expect(coachDue(['shop'], 'garage')).toBe('race');
    // Renown waits for nothing but a sheet that says some was earned.
    expect(coachDue([], 'results')).toBe('renown');
    expect(coachDue([...COACH], 'garage')).toBeUndefined();
    expect(coachDue([], undefined)).toBeUndefined();
  });

  it('wait for what they point at to be on the screen', () => {
    // No card that can be bought: the Buy mark waits, and the set step does not jump the queue.
    expect(coachDue(['shop'], 'shop', (mark) => mark !== 'buy')).toBeUndefined();
    expect(coachDue([], 'results', () => false)).toBeUndefined();
  });

  it('are put away by doing their thing, or by leaving the screen they were said on', () => {
    expect(coachDoneBy('openshop', 'shop')).toEqual(['shop']);
    expect(coachDoneBy('buy', 'buy')).toEqual(['buy']);
    expect(coachDoneBy('buy', 'step')).toEqual(['buy', 'step']);
    expect(coachDoneBy('closeshop', 'step')).toEqual(['step']);
    expect(coachDoneBy('closeshop', undefined)).toEqual([]);
    expect(coachDoneBy('race', 'shop')).toEqual(['race', 'shop']);
    expect(coachDoneBy('continue', 'renown')).toEqual(['renown']);
    expect(coachDoneBy('coach-x', 'step')).toEqual(['step']);
    // A tap on anything else puts nothing away: settings, a part, the route.
    expect(coachDoneBy('settings', 'shop')).toEqual([]);
    expect(coachDoneBy('slot', 'race')).toEqual([]);
  });

  it('say the rules’ own numbers', () => {
    expect(COACH_TEXT.shop).toContain(['five'][SHOP_SIZE - 5] ?? String(SHOP_SIZE));
    expect(COACH_TEXT.buy.toLowerCase()).toContain(['', '', '', 'three'][KIT] ?? String(KIT));
    // Found in review: the mark said "Race when it is ready" beside a button that says Pacing lap the first time.
    expect(COACH_TEXT.race).not.toMatch(/\bRace\b/);
    for (const mark of COACH) expect(COACH_TEXT[mark].split(/[.!?](?:\s|$)/).filter((s) => s.trim() !== '').length).toBeLessThanOrEqual(2);
  });

  it('are laid where their Got it stands over nothing else that can be tapped', () => {
    // Found in review (667x375, the Race mark): centred over the Race button and kept on the glass, the bubble's Got it
    // stood over the field's rows 8 to 10, so a tap on a rival put the mark away instead of looking at the rival.
    const glass = { left: 6, top: 6, right: 661, bottom: 369 };
    const race = { left: 539, top: 319, right: 657, bottom: 369 };
    const size = { w: 320, h: 56, x: 70 };
    // Nothing in the way: centred on its thing, above it, as it always was.
    const plain = placeMark(race, size, glass, 'above');
    expect(plain).toEqual({ left: 341, top: 251, side: 'above', x: 'end' });
    // The field's rows are tappable from x 585: a place is found whose Got it is clear of them, the arrow still on the button.
    const rows = (box: { left: number; right: number }): boolean => box.right > 585;
    const clear = placeMark(race, size, glass, 'above', rows);
    const button = clear.x === 'end' ? { left: clear.left + size.w - size.x, right: clear.left + size.w } : { left: clear.left, right: clear.left + size.x };
    expect(rows(button)).toBe(false);
    expect((race.left + race.right) / 2 - clear.left).toBeGreaterThanOrEqual(16);
    expect(clear.left + size.w - (race.left + race.right) / 2).toBeGreaterThanOrEqual(16);
    // Where every place covers something, the first is taken: a mark is never left unsaid.
    expect(placeMark(race, size, glass, 'above', () => true)).toEqual(plain);
  });

  it('point their arrow at their thing from whichever side they are laid', () => {
    // Found in review: a careless edit replaced both side rules, and every mark laid above its thing pointed away from it.
    const css = readFileSync(resolve(process.cwd(), 'src/arena/ui/settings.css'), 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(".coach[data-side='above'] .coach-arrow { bottom: -6px; }");
    expect(css).toContain(".coach[data-side='below'] .coach-arrow { top: -6px; }");
  });

  it('lay a mark beside its thing, put it away when its thing is done, and let a finger through', async () => {
    document.body.innerHTML = '<div id="deck"><button data-do="openshop">Shop</button><button data-do="race">Race</button></div><div id="coach"></div>';
    // jsdom lays nothing out: every box is given a size, so the marks can find what they point at.
    for (const el of document.querySelectorAll<HTMLElement>('#deck button')) {
      el.getBoundingClientRect = () => ({ left: 400, top: 300, right: 480, bottom: 344, width: 80, height: 44, x: 400, y: 300, toJSON: () => ({}) });
      Object.defineProperty(el, 'offsetParent', { get: () => document.body });
    }
    let seen: Hint[] = [];
    const layer = document.getElementById('coach') as HTMLElement;
    const coach = mountCoach(layer, { seen: () => seen, see: (mark: Coach) => void (seen = [...seen, mark]), screen: () => 'garage' });
    coach.refresh();
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));
    expect(coach.showing).toBe('shop');
    expect(layer.querySelector('.coach')?.textContent).toContain(COACH_TEXT.shop);
    (document.querySelector('[data-do=openshop]') as HTMLElement).click();
    expect(seen).toEqual(['shop']);
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));
    expect(coach.showing).toBe('race');
    (layer.querySelector('[data-do=coach-x]') as HTMLElement).click();
    expect(seen).toEqual(['shop', 'race']);
    // Let the layer settle before the page is taken away: a mark is drawn on the next frame.
    await new Promise((done) => requestAnimationFrame(() => done(undefined)));
    await new Promise((done) => setTimeout(done, 20));
    expect(coach.showing).toBeUndefined();
    coach.stop();
  });
});

describe('the settings sheet', () => {
  it('shows every choice of every switch, the one in force lit', () => {
    const html = sheetHtml(settingsSheet({ settings: DEFAULT_SETTINGS, taught: false, canFull: false, full: false }));
    for (const key of ['sound:on', 'sound:off', 'quality:auto', 'quality:low', 'quality:high', 'camera:pack', 'camera:chase', 'rate:1', 'rate:2', 'rate:4', 'nudge:on', 'nudge:off']) {
      expect(html).toContain(`data-k="${key}"`);
    }
    expect(html).toMatch(/class="st-opt on" data-do="set" data-k="sound:on"/);
    expect(html).not.toContain('full:on');
    // Nothing to say again before anything has been said.
    expect(html).toMatch(/data-do="tips" disabled/);
    expect(sheetHtml(settingsSheet({ settings: DEFAULT_SETTINGS, taught: true, canFull: true, full: true }))).toContain('data-k="full:on" aria-pressed="true"');
  });
});

describe('the reset', () => {
  it('says what is lost in numbers, and what is kept', () => {
    let profile = withSeen(defaultProfile(), 'shop');
    const begun = beginSeason(profile);
    const season = newSeason(3);
    profile = applySeason(begun.profile, summaryOf(season), begun.id).profile;
    const html = sheetHtml(resetSheet({ ...profile, renown: 1234 }, { round: 4, over: false }));
    expect(html).toContain('1,234 Renown');
    expect(html).toContain('tier 5 of the pass');
    expect(html).toContain('race 5 of 16');
    expect(html).toContain('Kept: your settings.');
    // Found in review: the Renown the season under way had earned goes with it, and the sheet did not say how much.
    expect(sheetHtml(resetSheet(profile, { round: 4, over: false, earned: 87 }))).toContain('<b>87 Renown</b> it has earned so far');
    expect(html).not.toContain('earned so far');
    // With no season under way, none is said to be lost.
    expect(sheetHtml(resetSheet(defaultProfile()))).not.toContain('season being played');
  });
});

describe('the question before a race', () => {
  it('says what is held, what it buys and what holding it pays', () => {
    const html = sheetHtml(nudgeSheet({ credits: 12, within: 3, interest: 2, cap: 3, solo: false, go: 'Race' }));
    expect(html).toContain('◈ 12 in the bank, and 3 parts you can afford');
    expect(html).toContain(`every ◈ ${INTEREST_PER} held`);
    expect(html).toContain('+2');
    expect(html).toContain('data-do="never"');
    expect(sheetHtml(nudgeSheet({ credits: 12, within: 1, interest: 0, cap: 3, solo: true, go: 'Solo run' }))).toContain('no interest');
  });
});
