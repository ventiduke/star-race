import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { STYLES } from '../../src/arena/sim/bots';
import { builtOf, costOf, newGarage, waitingOf, type Garage } from '../../src/arena/sim/garage';
import { PARTS as PART_LIST } from '../../src/arena/sim/parts';
import { newSeason, RIVALS } from '../../src/arena/sim/season';
import { COPIES_FOR, FIELD, RIVAL_WEIGHTS, WIDE_CHANCE } from '../../src/arena/sim/tuning';
import { BASELINE_FILE, PAGE_FILE, baselineText, compare, readBaseline } from '../../scripts/arena/baseline';
import { censusSeason, summariseCensus } from '../../scripts/arena/census';
import { LADDER, ladderAugment, ladderSeason, ladderShop, saysPace, summariseLadder, type LadderRecord } from '../../scripts/arena/ladder';
import { mirrorWith, patchedNumbers, ROOT } from '../../scripts/arena/mirror';
import { armsOf, NUMBER_FILES, parseOverride, parseSweep, patchAll, patchSource } from '../../scripts/arena/overrides';
import { renderPage } from '../../scripts/arena/page';
import { runSeasons } from '../../scripts/arena/pool';
import { addInto, foldSums, inOrder, meanSe, paired, seedOf, share, shareSigmas, sigmas, table, type Sums } from '../../scripts/arena/stats';

const TUNING = readFileSync(join(ROOT, 'src/arena/sim/tuning.ts'), 'utf8');
const PARTS = readFileSync(join(ROOT, 'src/arena/sim/parts.ts'), 'utf8');

describe('the balance tools: the arithmetic', () => {
  it('gives a mean and the standard error of it', () => {
    const est = meanSe([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(est.mean).toBe(5);
    // Sample standard deviation sqrt(32/7), over sqrt(8).
    expect(est.se).toBeCloseTo(Math.sqrt(32 / 7 / 8), 12);
    expect(est.n).toBe(8);
  });

  it('does not pretend to know the error of one number, or the mean of none', () => {
    expect(meanSe([3]).mean).toBe(3);
    expect(meanSe([3]).se).toBeNaN();
    expect(meanSe([]).mean).toBeNaN();
  });

  it('gives a share its binomial error', () => {
    const est = share(20, 200);
    expect(est.mean).toBe(0.1);
    expect(est.se).toBeCloseTo(Math.sqrt((0.1 * 0.9) / 200), 12);
    expect(share(0, 0).mean).toBeNaN();
  });

  it('measures a difference season against the same season, where the luck of the seeds cancels', () => {
    const base = [1, 9, 3, 7, 5, 2, 8, 4];
    const now = base.map((x, i) => x + 0.5 + (i % 2 === 0 ? 0.1 : -0.1));
    const together = paired(base, now);
    expect(together.mean).toBeCloseTo(0.5, 12);
    // The two means are each uncertain by about one; their paired difference by a small fraction of that.
    expect(together.se).toBeLessThan(meanSe(base).se / 10);
    expect(() => paired([1, 2], [1])).toThrow(/2 seasons against 1/);
  });

  it('counts how far apart two estimates are in standard errors of the difference', () => {
    expect(sigmas({ mean: 1, se: 3, n: 9 }, { mean: 6, se: 4, n: 9 })).toBe(1);
    expect(sigmas({ mean: 1, se: 0, n: 9 }, { mean: 1, se: 0, n: 9 })).toBe(0);
    expect(sigmas({ mean: 1, se: NaN, n: 1 }, { mean: 2, se: NaN, n: 1 })).toBe(Infinity);
    expect(sigmas({ mean: NaN, se: NaN, n: 0 }, { mean: 2, se: 1, n: 4 })).toBe(0);
  });

  it('adds one season into the total leaf by leaf, and leaves what it added alone', () => {
    const season: Sums = { races: 2, stage: [1, 2], by: { a: { n: 1 } } };
    const total = addInto(addInto(undefined, season), { races: 3, stage: [10, 20, 30], by: { a: { n: 4 }, b: { n: 5 } } });
    expect(total).toEqual({ races: 5, stage: [11, 22, 30], by: { a: { n: 5 }, b: { n: 5 } } });
    expect(season).toEqual({ races: 2, stage: [1, 2], by: { a: { n: 1 } } });
    expect(foldSums([])).toBeUndefined();
  });

  it('adds floats up in the order given, which is why the order is fixed', () => {
    const seasons = [{ x: 0.1 }, { x: 0.2 }, { x: 0.3 }];
    expect(foldSums(seasons)?.x).toBe(0.1 + 0.2 + 0.3);
    expect(foldSums([...seasons].reverse())?.x).toBe(0.3 + 0.2 + 0.1);
    // The two are not the same number: 0.6000000000000001 and 0.6.
    expect(0.1 + 0.2 + 0.3).not.toBe(0.3 + 0.2 + 0.1);
  });

  it('hands records on in season order whatever order they arrive in', () => {
    const taken: string[] = [];
    const put = inOrder<string>(5, (record, index) => taken.push(`${index}:${record}`));
    put(7, 'c');
    put(6, 'b');
    expect(taken).toEqual([]);
    put(5, 'a');
    expect(taken).toEqual(['5:a', '6:b', '7:c']);
    put(9, 'e');
    put(8, 'd');
    expect(taken).toEqual(['5:a', '6:b', '7:c', '8:d', '9:e']);
  });

  it('plays the same seeds as arena:balance and arena:digest', () => {
    expect([seedOf(0), seedOf(1), seedOf(10)]).toEqual([1000, 8919, 80190]);
  });

  it('lays a table out with every column as wide as what is in it', () => {
    expect(table(['who', 'n'], [['a', '10'], ['long name', '5']])).toBe('who         n\n---------  --\na          10\nlong name   5');
  });
});

describe('the balance tools: changing a number without editing a file', () => {
  it('reads NAME=value, and a path into a table', () => {
    expect(parseOverride('WIDE_CHANCE=0.1')).toEqual({ path: 'WIDE_CHANCE', value: 0.1 });
    expect(parseOverride('SOLO_PRIZE=[0,0,0,0,0]')).toEqual({ path: 'SOLO_PRIZE', value: [0, 0, 0, 0, 0] });
    expect(parseOverride('RIVAL_WEIGHTS.styles.racer.rerolls=3').path).toBe('RIVAL_WEIGHTS.styles.racer.rerolls');
    expect(() => parseOverride('WIDE_CHANCE')).toThrow(/not NAME=value/);
    expect(() => parseOverride('wide=1')).toThrow(/not the name of a number/);
    expect(() => parseOverride('WIDE_CHANCE=lots')).toThrow(/not JSON/);
  });

  it('reads the values of a sweep, keeping a list in one piece', () => {
    expect(parseSweep('WIDE_CHANCE=0.08,0.12,0.16')).toEqual({ path: 'WIDE_CHANCE', values: [0.08, 0.12, 0.16] });
    expect(parseSweep('SOLO_PRIZE=[5,4,3,2,1],[0,0,0,0,0]').values).toEqual([[5, 4, 3, 2, 1], [0, 0, 0, 0, 0]]);
    expect(() => parseSweep('WIDE_CHANCE=')).toThrow(/no values/);
  });

  it('crosses two sweeps into every pair, the first name slowest', () => {
    const arms = armsOf([parseSweep('A=1,2'), parseSweep('B=10,20,30')]);
    expect(arms.map((arm) => arm.map((o) => o.value))).toEqual([[1, 10], [1, 20], [1, 30], [2, 10], [2, 20], [2, 30]]);
  });

  it('changes the one number named and nothing else, and putting it back restores the file', () => {
    const patched = patchSource(TUNING, { path: 'WIDE_CHANCE', value: 0.3 });
    expect(patched?.was).toBe(String(WIDE_CHANCE));
    expect(patched?.source).toContain('export const WIDE_CHANCE = 0.3;');
    expect(patched?.source).not.toBe(TUNING);
    // Everything but that one initialiser is as it was: put the old text back and the file is the file.
    expect(patched?.source.replace('export const WIDE_CHANCE = 0.3;', `export const WIDE_CHANCE = ${patched.was};`)).toBe(TUNING);
  });

  it('reaches into a table by key, by index, and by the id of a thing in a list', () => {
    const rerolls = patchSource(TUNING, { path: 'RIVAL_WEIGHTS.styles.racer.rerolls', value: 7 });
    expect(rerolls?.was).toBe(String(RIVAL_WEIGHTS.styles.racer.rerolls));
    expect(rerolls?.source).toContain('aero: 1.7, bulwark: 0.9, arms: 0.6, tech: 1, nav: 0.8 }, rerolls: 7, greed: 0.5 }');
    expect(patchSource(TUNING, { path: 'SHOP_ODDS.3', value: [0.8, 0.2, 0] })?.was).toBe('[1, 0, 0]');
    expect(patchSource(TUNING, { path: 'RIVAL_WEIGHTS.kitPull.2', value: 3 })?.was).toBe('2.6');
    expect(patchSource(TUNING, { path: 'DASH_REWARDS.0.amount', value: 9 })?.was).toBe('8');
    // A derived number is an expression, and may be replaced by a number.
    expect(patchSource(TUNING, { path: 'DT', value: 0.02 })?.was).toBe('1 / TICK_HZ');
    const part = patchSource(PARTS, { path: 'PARTS.ion-thruster.tier', value: 2 });
    expect(part?.was).toBe('1');
  });

  it("refuses a name worked out from the season's table, and takes the table", () => {
    for (const path of ['ROUNDS', 'CUT_COUNT', 'CUT_AFTER', 'FORKS_BY_STAGE', 'GROW_STAGES', 'SOLO_AFTER', 'FINAL_WEIGHT', 'STAGE_RACES']) {
      expect(() => patchSource(TUNING, { path, value: 2 }), path).toThrow(/worked out from STAGES/);
    }
    expect(patchSource(TUNING, { path: 'STAGES.1.cut', value: 2 })?.was).toBe('3');
    // The sprint's table is a table too, and is set the same way.
    expect(patchSource(TUNING, { path: 'SPRINT_STAGES.1.cut', value: 2 })?.was).toBe('3');
  });

  it('refuses a name that is not there, a path that leads nowhere, and a value of the wrong shape', () => {
    expect(patchSource(TUNING, { path: 'NOT_A_NUMBER', value: 1 })).toBeUndefined();
    const sources = { 'tuning.ts': TUNING, 'parts.ts': PARTS };
    expect(() => patchAll(sources, [{ path: 'NOT_A_NUMBER', value: 1 }])).toThrow(/Nothing called NOT_A_NUMBER/);
    expect(() => patchSource(TUNING, { path: 'RIVAL_WEIGHTS.styles.nobody.rerolls', value: 1 })).toThrow(/has no "nobody"/);
    expect(() => patchSource(TUNING, { path: 'SOLO_PRIZE', value: [1, 2] })).toThrow(/has 5 entries/);
    expect(() => patchSource(TUNING, { path: 'WIDE_CHANCE', value: [1] })).toThrow(/is a number/);
    expect(() => patchSource(TUNING, { path: 'SOLO_PRIZE', value: 3 })).toThrow(/is a list/);
  });

  it('applies several in order, each to the file its name is in, and no override at all is the files as they are', () => {
    const none = patchedNumbers([]);
    for (const name of NUMBER_FILES) expect(none.sources[name]).toBe(readFileSync(join(ROOT, name), 'utf8'));
    const both = patchedNumbers([
      { path: 'WIDE_CHANCE', value: 0.3 },
      { path: 'PARTS.ion-thruster.tier', value: 2 },
    ]);
    expect(both.was).toEqual([String(WIDE_CHANCE), '1']);
    expect(both.sources['src/arena/sim/tuning.ts']).not.toBe(TUNING);
    expect(both.sources['src/arena/sim/parts.ts']).not.toBe(PARTS);
    expect(both.sources['src/arena/sim/augments.ts']).toBe(none.sources['src/arena/sim/augments.ts']);
  });

  it('writes its changes to a copy that it takes away again, and never to the repository', () => {
    const mirror = mirrorWith([{ path: 'WIDE_CHANCE', value: 0.3 }]);
    try {
      expect(mirror.root).not.toBe(ROOT);
      expect(readFileSync(join(mirror.root, 'src/arena/sim/tuning.ts'), 'utf8')).toContain('export const WIDE_CHANCE = 0.3;');
      expect(readFileSync(join(mirror.root, 'src/arena/sim/race.ts'), 'utf8')).toBe(readFileSync(join(ROOT, 'src/arena/sim/race.ts'), 'utf8'));
      expect(readFileSync(join(ROOT, 'src/arena/sim/tuning.ts'), 'utf8')).toBe(TUNING);
    } finally {
      mirror.remove();
    }
    expect(existsSync(mirror.root)).toBe(false);
    expect(existsSync(join(ROOT, 'node_modules'))).toBe(true);
    expect(() => mirrorWith([{ path: 'NOT_A_NUMBER', value: 1 }])).toThrow(/Nothing called/);
  });
});

describe('the balance tools: seasons across the cores', () => {
  const run = { task: 'ladder', params: { script: 'novice' }, from: 3, seasons: 3 } as const;

  it('flies the same seasons in two processes as in one, and adds them up in the same order', async () => {
    const one = await runSeasons<LadderRecord>({ ...run, jobs: 1 });
    const two = await runSeasons<LadderRecord>({ ...run, jobs: 2 });
    expect(two).toEqual(one);
    expect(one).toHaveLength(3);
    // A different window of seasons is different seasons: the records are not all alike.
    const later = await runSeasons<LadderRecord>({ ...run, from: 4, seasons: 2, jobs: 1 });
    expect(later).toEqual(one.slice(1));
  });

  it('flies the stock game from a mirror when a number is set to what it already is, and another game when it is not', async () => {
    const stock = await runSeasons<LadderRecord>({ ...run, jobs: 1 });
    const same = await runSeasons<LadderRecord>({ ...run, jobs: 2, overrides: [{ path: 'START_CREDITS', value: 6 }] });
    expect(same).toEqual(stock);
    const rich = await runSeasons<LadderRecord>({ ...run, jobs: 2, overrides: [{ path: 'START_CREDITS', value: 30 }] });
    expect(rich).not.toEqual(stock);
    // The novice buys whatever is leftmost and keeps the rest: twenty-four more credits to start with are still there at the end.
    expect(rich[0]?.endCredits).toBeGreaterThan(stock[0]?.endCredits ?? Infinity);
  });

  it('summarises a census the same whether its seasons were counted here or anywhere', () => {
    const records = [0, 1].map((index) => censusSeason(seedOf(index), index, { seat: 'allrounder' }));
    const summary = summariseCensus(records, 0, 'allrounder');
    // The seat and whichever rivals either season drew: nine of twelve each.
    expect(summary.styles.length).toBeGreaterThanOrEqual(FIELD);
    expect(summary.styles.length).toBeLessThanOrEqual(RIVALS.length + 1);
    for (const style of summary.styles) expect(style.flew * 2).toBe(records.filter((r) => r.who[style.id] !== undefined).length);
    // A title a season, counted over the seasons each was drawn for.
    expect(summary.styles.reduce((sum, style) => sum + style.titles.mean * style.flew, 0)).toBeCloseTo(1, 12);
    // Every pair of racers that flew both seasons: one finished above the other, every season.
    const always = summary.styles.filter((style) => style.flew === 1);
    const [a, b] = [always[0]?.id ?? '', always[1]?.id ?? ''];
    expect((summary.matrix[a]?.[b] ?? 0) + (summary.matrix[b]?.[a] ?? 0)).toBe(1);
    // Through a process boundary and a JSON file, the summary is the same summary.
    expect(summariseCensus(structuredClone(records), 0, 'allrounder')).toEqual(summary);
  });
});

describe('the balance tools: the rivals’ weights', () => {
  it('builds every style from RIVAL_WEIGHTS and from nowhere else', () => {
    expect(Object.keys(STYLES).sort()).toEqual(Object.keys(RIVAL_WEIGHTS.styles).sort());
    for (const [id, style] of Object.entries(STYLES)) {
      const weighed = RIVAL_WEIGHTS.styles[id as keyof typeof RIVAL_WEIGHTS.styles];
      expect(style.lean).toEqual(weighed.lean);
      expect(style.rerolls).toBe(weighed.rerolls);
      expect(style.greed).toBe(weighed.greed);
      expect(style.bank(0)).toBe(0);
      expect(style.bank(RIVAL_WEIGHTS.bank.from)).toBe(RIVAL_WEIGHTS.bank.credits);
      expect(style.bank(RIVAL_WEIGHTS.bank.until)).toBe(0);
    }
  });
});

describe('the balance tools: the ladder’s scripted players', () => {
  const season = newSeason(1000, { league: 'rookie' });
  const mod = (id: string, stars = 1): { id: string; copies: number } => ({ id, copies: COPIES_FOR[stars - 1] as number });
  const garage = (change: Partial<Garage>): Garage => ({ ...newGarage(1), credits: 40, ...change });

  it('play by the rule as it is: a new part fits at once, and three spares are a star', () => {
    for (const script of ['novice', 'casual', 'casual-rerolls', 'searcher'] as const) {
      // Three slots, nothing fitted, three different parts in the window: all three are on the ship.
      const fresh = ladderShop(script, season, garage({ credits: 6, shop: ['ion-thruster', 'winglets', 'torque-coil', null, null] }));
      expect(fresh.parts.map((part) => part.id).sort(), script).toEqual(['ion-thruster', 'torque-coil', 'winglets']);
      expect(fresh.loose, script).toEqual([]);
      // A full ship, and three more of what it flies: three spares, which are a star.
      const flown = garage({ parts: [mod('ion-thruster'), mod('winglets'), mod('torque-coil')], shop: ['winglets', 'winglets', 'winglets', null, null] });
      const starred = ladderShop(script, season, flown);
      // (At the least: one that rerolls may find more.)
      expect(builtOf(starred, 'winglets')?.copies, script).toBeGreaterThanOrEqual(COPIES_FOR[1]);
    }
  });

  it('seat a casual who finishes a star before starting another, and keeps two bench places to do it in', () => {
    const flown = [mod('ion-thruster'), mod('winglets'), mod('torque-coil')];
    // The spare that adds the star is taken before anything else in the window, even with money for one copy only.
    const third = garage({ credits: costOf('winglets'), parts: flown, loose: ['winglets', 'winglets'], shop: ['ion-thruster', 'torque-coil', 'winglets', null, null] });
    expect(builtOf(ladderShop('casual', season, third), 'winglets')?.copies).toBe(COPIES_FOR[1]);
    // With one bench place left, it does not start a star it has not the room to collect.
    const tight = garage({ parts: flown, benchSlots: 5, loose: ['winglets', 'winglets', 'ion-thruster', 'ion-thruster'], shop: ['torque-coil', null, null, null, null] });
    expect(waitingOf(ladderShop('casual', season, tight), 'torque-coil')).toBe(0);
    // It never rerolls; the one that does, does — and neither buys experience.
    const nothing = garage({ parts: flown, shop: [null, null, null, null, null] });
    expect(ladderShop('casual', season, nothing)).toEqual(nothing);
    const rolled = ladderShop('casual-rerolls', season, nothing);
    expect(rolled.rolls).toBeGreaterThan(nothing.rolls);
    expect([rolled.xp, rolled.level]).toEqual([nothing.xp, nothing.level]);
  });

  it('seat a casual who reads the cards: of two things it would buy as soon, the one that says Speed, Accel or Grip', () => {
    // What a card says: a stat chip of the three that are pace, and nothing cleverer than that.
    expect(PART_LIST.filter((part) => saysPace(part.id)).map((part) => part.id).sort()).toEqual(
      [
        'afterburner', 'air-brake', 'capacitor', 'debris-scanner', 'flywheel', 'fusion-drive', 'governor', 'ground-effect', 'gyro',
        'ion-thruster', 'keel', 'ledger', 'mine-layer', 'pace-clock', 'race-uplink', 'racing-line', 'salvage-rig', 'tollgate',
        'torque-coil', 'tow-scoop', 'trim-vanes', 'winglets',
      ],
    );
    const cheap = costOf('hull-plating');
    expect([costOf('ion-thruster'), costOf('strongbox'), costOf('winglets'), costOf('pulse-laser')]).toEqual([cheap, cheap, cheap, cheap]);
    for (const script of ['casual', 'casual-rerolls', 'regular'] as const) {
      // One slot free and the money for one copy: the thruster, though it is the last card of the five.
      const one = garage({ credits: cheap, slots: 1, shop: ['hull-plating', 'strongbox', 'pulse-laser', 'shield-cell', 'ion-thruster'] });
      expect(ladderShop(script, season, one).parts.map((part) => part.id), script).toEqual(['ion-thruster']);
      // It is a preference between equals and not a refusal: with nothing of the kind in the window, the slot is filled.
      const none = garage({ credits: cheap, slots: 1, shop: ['hull-plating', 'strongbox', null, null, null] });
      expect(ladderShop(script, season, none).parts.map((part) => part.id), script).toEqual(['hull-plating']);
      // The spare that adds a star still comes before anything new, whatever either card says.
      const star = garage({ credits: cheap, slots: 2, parts: [mod('hull-plating')], loose: ['hull-plating', 'hull-plating'], shop: ['ion-thruster', 'hull-plating', null, null, null] });
      expect(builtOf(ladderShop(script, season, star), 'hull-plating')?.copies, script).toBe(COPIES_FOR[1]);
      // And something new for a free slot still comes before a spare that only waits.
      const fresh = garage({ credits: cheap, slots: 2, parts: [mod('winglets')], loose: ['winglets'], shop: ['winglets', 'hull-plating', null, null, null] });
      expect(ladderShop(script, season, fresh).parts.map((part) => part.id), script).toEqual(['winglets', 'hull-plating']);
      // Of two spares of the same standing, the one that is pace.
      const flown = [mod('hull-plating'), mod('winglets')];
      const spare = garage({ credits: cheap, slots: 2, parts: flown, loose: ['hull-plating', 'winglets'], shop: ['hull-plating', 'winglets', null, null, null] });
      expect(waitingOf(ladderShop(script, season, spare), 'winglets'), script).toBe(2);
      // Of two pace cards, the bigger number: Winglets' +13 Grip before the Debris Scanner's +6, wherever they lie.
      const sized = garage({ credits: cheap, slots: 1, shop: ['debris-scanner', 'winglets', null, null, null] });
      expect(ladderShop(script, season, sized).parts.map((part) => part.id), script).toEqual(['winglets']);
      // An augment: the first that says one of the three, and the leftmost when none does.
      expect(ladderAugment(script, season, one, ['sponsor', 'reinforced', 'downforce']), script).toBe('downforce');
      expect(ladderAugment(script, season, one, ['overclock', 'launch-control', 'overtuned']), script).toBe('launch-control');
      expect(ladderAugment(script, season, one, ['sponsor', 'reinforced', 'emblem-helix']), script).toBe('sponsor');
    }
    // The reader reads the hull-hit line: a weapon before a pace part while it has none, and one part
    // that keeps hits off the hull while it has none; then it is the regular again.
    const slot = garage({ credits: cheap, slots: 1, shop: ['ion-thruster', 'pulse-laser', null, null, null] });
    expect(ladderShop('reader', season, slot).parts.map((part) => part.id)).toEqual(['pulse-laser']);
    const armed = garage({ credits: cheap, slots: 2, parts: [mod('pulse-laser')], shop: ['ion-thruster', 'missile-rack', null, null, null] });
    expect(ladderShop('reader', season, armed).parts.map((part) => part.id)).toContain('ion-thruster');
    const bare = garage({ credits: cheap, slots: 1, shop: ['winglets', 'shield-cell', null, null, null] });
    expect(ladderShop('reader', season, bare).parts.map((part) => part.id)).toEqual(['shield-cell']);
    const guarded = garage({ credits: cheap, slots: 2, parts: [mod('hull-plating')], shop: ['shield-cell', 'winglets', null, null, null] });
    expect(ladderShop('reader', season, guarded).parts.map((part) => part.id)).toEqual(['hull-plating', 'winglets']);
    // At a fair price only: a third-tier weapon comes first when it leaves as much again, and not when it would
    // take every credit (then the thruster, the pace card, does).
    const dear = costOf('emp');
    expect(dear).toBeGreaterThan(costOf('ion-thruster'));
    const short = garage({ credits: dear, slots: 1, shop: ['ion-thruster', 'emp', null, null, null] });
    expect(ladderShop('reader', season, short).parts.map((part) => part.id)).toEqual(['ion-thruster']);
    const flush = garage({ credits: 2 * dear, slots: 1, shop: ['ion-thruster', 'emp', null, null, null] });
    expect(ladderShop('reader', season, flush).parts.map((part) => part.id)).toEqual(['emp']);
    // And it buys experience when its ship is full, as the regular does.
    const full = garage({ credits: 40, slots: 1, parts: [mod('winglets')], shop: [null, null, null, null, null] });
    expect(ladderShop('reader', season, full).xp).toBeGreaterThan(full.xp);
    // The novice reads nothing: the leftmost it can pay for, of parts and of augments.
    const one = garage({ credits: cheap, slots: 1, shop: ['hull-plating', 'strongbox', 'pulse-laser', 'shield-cell', 'ion-thruster'] });
    expect(ladderShop('novice', season, one).parts.map((part) => part.id)).toEqual(['hull-plating']);
    expect(ladderAugment('novice', season, one, ['sponsor', 'reinforced', 'downforce'])).toBe('sponsor');
  });

  it("says where the seat's races went, the same every time, and adds up with the race's own reports", () => {
    for (const script of ['reader', 'regular'] as const) {
      const a = ladderSeason(1000, 0, { script });
      const b = ladderSeason(1000, 0, { script });
      expect(b, script).toEqual(a);
      const t = a.tally;
      // Every race the seat flew is counted once, and no pacing lap or solo run is.
      expect(t.races, script).toBe(a.places.length);
      // A wreck the report counts is one the events tell the cause of: a weapon's, or the debris'.
      expect(t.wreckedByWeapon + t.wreckedByDebris, script).toBe(t.wrecks);
      expect(t.fieldByWeapon, script).toBeLessThanOrEqual(t.fieldWrecks);
      // The field around it is nine ships until a cut and fewer after.
      expect(t.fieldRaces, script).toBeLessThanOrEqual(t.races * (FIELD - 1));
      expect(t.fieldRaces, script).toBeGreaterThan(t.races * (FIELD - 1) / 2);
      expect(t.wideLost + t.wreckLost, script).toBeGreaterThan(0);
      const row = summariseLadder(script, [a, b]);
      expect(row.perRace?.wrecks.mean, script).toBeCloseTo(t.wrecks / t.races, 9);
      expect(row.perRace?.fieldWrecks.mean, script).toBeCloseTo(t.fieldWrecks / t.fieldRaces, 9);
    }
    // The reader, who reads the hull-hit line, flies a weapon.
    expect(ladderSeason(1000, 0, { script: 'reader' }).tally.armed).toBeGreaterThan(0);
  });
});

describe('the balance tools: the baseline', () => {
  const baseline = readBaseline(join(ROOT, BASELINE_FILE));

  it('is committed, and holds every style and every script of the ladder', () => {
    expect(baseline.v).toBe(1);
    // The seat and all twelve rivals, each of whom is drawn for some of the seasons.
    expect(baseline.census.styles).toHaveLength(RIVALS.length + 1);
    expect(baseline.ladder.map((row) => row.script)).toEqual([...LADDER]);
    // It is written one way, so writing it again changes nothing.
    expect(baselineText(baseline)).toBe(readFileSync(join(ROOT, BASELINE_FILE), 'utf8'));
  });

  it('is what the committed page was rendered from', () => {
    expect(renderPage(baseline)).toBe(readFileSync(join(ROOT, PAGE_FILE), 'utf8'));
  });

  it('is not said to have moved when held against itself', () => {
    const rows = compare(baseline, baseline, 3);
    expect(rows.length).toBeGreaterThan(40);
    expect(rows.filter((row) => row.moved)).toEqual([]);
  });

  it('is said to have moved when a number is further off than the noise in both runs allows', () => {
    const first = baseline.census.styles[0];
    if (first === undefined) throw new Error('no styles');
    const shifted = {
      ...baseline.census,
      styles: baseline.census.styles.map((style, i) =>
        i === 0 ? { ...style, rank: { ...style.rank, mean: style.rank.mean + 10 * style.rank.se } } : style,
      ),
    };
    const moved = compare(baseline, { census: shifted }, 3).filter((row) => row.moved);
    expect(moved.map((row) => row.what)).toEqual([`${first.label}: average rank`]);
    // And a nudge inside the band is not.
    const nudged = {
      ...baseline.census,
      styles: baseline.census.styles.map((style, i) =>
        i === 0 ? { ...style, rank: { ...style.rank, mean: style.rank.mean + 2 * style.rank.se } } : style,
      ),
    };
    expect(compare(baseline, { census: nudged }, 3).filter((row) => row.moved)).toEqual([]);
  });

  it('does not take a share that came out at none in a small run for a share that has moved', () => {
    // 14 titles in 200 seasons, and none in the first 40 of them: it happens one time in twenty, and by its own
    // error — nothing — the small run would be sure of it.
    const was = share(14, 200);
    const now = share(0, 40);
    expect(now.se).toBe(0);
    expect(sigmas(was, now)).toBeGreaterThan(3);
    expect(shareSigmas(was, now)).toBeGreaterThan(1.5);
    expect(shareSigmas(was, now)).toBeLessThan(2);
    // A share that really has gone is still seen to have: half the titles, and then none of forty.
    expect(shareSigmas(share(100, 200), now)).toBeGreaterThan(5);
    // The same either way round, nothing apart from itself, and where both runs are large it agrees with the plain sum of errors.
    expect(shareSigmas(now, was)).toBe(shareSigmas(was, now));
    expect(shareSigmas(was, was)).toBe(0);
    expect(shareSigmas(share(0, 40), share(0, 200))).toBe(0);
    expect(shareSigmas(share(60, 200), share(80, 200))).toBeCloseTo(sigmas(share(60, 200), share(80, 200)), 1);
    // And the check uses it: a style's titles gone to none in a fifth of the seasons is not a balance that moved.
    const style = baseline.census.styles.find((s) => s.titles.mean > 0.03 && s.titles.mean < 0.1);
    if (style === undefined) throw new Error('no style with a small share of titles');
    const fewer = {
      ...baseline.census,
      styles: baseline.census.styles.map((s) => (s.id === style.id ? { ...s, titles: share(0, 40) } : s)),
    };
    expect(compare(baseline, { census: fewer }, 3).filter((row) => row.moved)).toEqual([]);
  });
});
