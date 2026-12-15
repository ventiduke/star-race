import { describe, expect, it } from 'vitest';

import { contrast, distance, luminance, oklab } from '../../src/arena/meta/colour';
import {
  ACTIVE,
  CONTRACTS,
  NEW_CONTRACTS,
  STARTERS,
  canFinish,
  contractOf,
  contractsFrom,
  drawContract,
  fitFor,
  progressOf,
  replaceDone,
  swapContract,
  winRun,
  type ContractState,
} from '../../src/arena/meta/contracts';
import {
  CATALOGUE,
  DEFAULT_LOOK,
  EMBLEM_BOX,
  EMBLEMS,
  FINISHES,
  KINDS,
  PAGE,
  PAINT_APART,
  PAINT_CLEAR,
  PAINT_CONTRAST,
  PAINTS,
  PASS_TIERS,
  PATTERNS,
  PLATES,
  RENDERER_EMBLEMS,
  TIER_KINDS,
  TITLES,
  TRIMS,
  itemOf,
  itemsOf,
  liveryOf,
  numberFrom,
  stepNumber,
  tierOf,
  trimShows,
  type Look,
} from '../../src/arena/meta/cosmetics';
import { CONTRACT, PASS, RENOWN } from '../../src/arena/meta/numbers';
import { PASS_TOTAL, nextReward, passOf, renownFor, rewardsBetween, tierCost } from '../../src/arena/meta/pass';
import {
  ALL_OPEN,
  COACH,
  PAID_KEPT,
  PROFILE_VERSION,
  TYCOON_CREDITS,
  applySeason,
  beginSeason,
  cleanLook,
  contractsAside,
  contractsFinishedBy,
  contractsNow,
  defaultProfile,
  favouriteFaction,
  hasBegun,
  isPaid,
  migrateProfile,
  newRecords,
  recordSeason,
  resetProfile,
  titlesEarned,
  unlocksFor,
  unlocksOf,
  withLook,
  withSeen,
  withSettings,
  withSetup,
  withSwap,
  withTipsAgain,
  type Profile,
} from '../../src/arena/meta/profile';
import { earnedSoFar, leagueTimes, renownGain, renownOf } from '../../src/arena/meta/renown';
import { makeRng } from '../../src/sim/rng';
import { LEAGUE_IDS } from '../../src/arena/sim/brain';
import { HULL_IDS } from '../../src/arena/sim/hulls';
import { RIVALS, newSeason, playRound, type Season } from '../../src/arena/sim/season';
import { summaryOf, type SeasonSummary } from '../../src/arena/sim/summary';
import { CUT_AFTER, LEAGUES, MOST_SLOTS, ROUNDS, STAGE_END, START_SLOTS } from '../../src/arena/sim/tuning';
import { EMBLEMS as RENDERER_GLYPHS, FINISHES as RENDERER_FINISHES, PATTERNS as RENDERER_PATTERNS, PLAYER_LOOK, lookOf, type ShipLook } from '../../src/render3d/livery';
import { lookFor } from '../../src/arena/ui/looks';

/** A summary with nothing in it, and whatever is said on top: the pass reads a summary and nothing else. */
function summary(over: Partial<SeasonSummary> = {}): SeasonSummary {
  return {
    seed: 1,
    league: 'rookie',
    length: 'full',
    rounds: ROUNDS,
    cuts: CUT_AFTER.length,
    dashCount: STAGE_END.length,
    firstCut: CUT_AFTER[0] ?? ROUNDS,
    hull: 'needle',
    complete: false,
    rank: 10,
    field: 10,
    points: 0,
    champion: false,
    championId: undefined,
    championName: undefined,
    finalFour: false,
    cutAfter: 0,
    cutsSurvived: 0,
    bankedAtCuts: [],
    races: 0,
    places: [],
    wins: 0,
    podiums: 0,
    bestPlace: 0,
    times: [],
    fastest: 0,
    wrecksDealt: 0,
    wrecksTaken: 0,
    cleanRaces: 0,
    passes: 0,
    soloRuns: 0,
    soloPlaces: [],
    soloTopFive: 0,
    dashes: [],
    dashRewards: 0,
    dashKinds: { points: 0, credits: 0, xp: 0, part: 0 },
    modsBuilt: 0,
    stars: 0,
    threeStarMods: 0,
    modsRaced: 0,
    threeStarsRaced: 0,
    sets: [],
    augments: [],
    slots: START_SLOTS,
    creditsEarned: 0,
    creditsLeft: 0,
    table: [],
    ...over,
  };
}

/** A whole season, every race flown and won. */
const sweep = (over: Partial<SeasonSummary> = {}): SeasonSummary =>
  summary({
    complete: true,
    rank: 1,
    champion: true,
    finalFour: true,
    races: ROUNDS,
    places: Array.from({ length: ROUNDS }, () => 1),
    wins: ROUNDS,
    podiums: ROUNDS,
    bestPlace: 1,
    times: Array.from({ length: ROUNDS }, (_, i) => 60 + i),
    cutsSurvived: CUT_AFTER.length,
    bankedAtCuts: CUT_AFTER.map(() => 5),
    cleanRaces: ROUNDS,
    ...over,
  });

describe('the pass', () => {
  it('costs 200 + 15n a tier, thirty tiers, 12,975 in all', () => {
    expect(PASS.tiers).toBe(30);
    expect(tierCost(1)).toBe(215);
    expect(tierCost(30)).toBe(650);
    expect(PASS_TOTAL).toBe(12975);
    let total = 0;
    for (let n = 1; n <= PASS.tiers; n += 1) {
      total += tierCost(n);
      expect(renownFor(n)).toBe(total);
    }
  });

  it('stands where the Renown says, at every boundary', () => {
    expect(passOf(0)).toEqual({ tier: 0, into: 0, need: 215, laps: 0, full: false });
    for (let n = 1; n <= PASS.tiers; n += 1) {
      const at = renownFor(n);
      // One short of a tier is the tier before it, all but full.
      expect(passOf(at - 1)).toEqual({ tier: n - 1, into: tierCost(n) - 1, need: tierCost(n), laps: 0, full: false });
      const on = passOf(at);
      expect(on.tier).toBe(n);
      expect(on.into).toBe(0);
      expect(on.full).toBe(n === PASS.tiers);
      expect(on.need).toBe(n === PASS.tiers ? PASS.lap : tierCost(n + 1));
      expect(passOf(at + 1).into).toBe(1);
    }
  });

  it('counts laps after the last tier', () => {
    expect(passOf(PASS_TOTAL + PASS.lap - 1)).toEqual({ tier: 30, into: PASS.lap - 1, need: PASS.lap, laps: 0, full: true });
    expect(passOf(PASS_TOTAL + PASS.lap)).toEqual({ tier: 30, into: 0, need: PASS.lap, laps: 1, full: true });
    expect(passOf(PASS_TOTAL + PASS.lap * 7 + 13)).toEqual({ tier: 30, into: 13, need: PASS.lap, laps: 7, full: true });
  });

  it('takes anything for Renown without falling over', () => {
    for (const junk of [NaN, -5, Infinity, -Infinity, 12.7]) {
      const state = passOf(junk);
      expect(state.tier).toBeGreaterThanOrEqual(0);
      expect(state.into).toBeGreaterThanOrEqual(0);
    }
    expect(passOf(215.9).tier).toBe(1);
    expect(passOf(-5).tier).toBe(0);
  });

  it('gives every tier passed on the way, once and in order', () => {
    expect(rewardsBetween(0, 0)).toEqual([]);
    expect(rewardsBetween(0, 214)).toEqual([]);
    expect(rewardsBetween(0, 215)).toEqual([PASS_TIERS[0]]);
    expect(rewardsBetween(214, 215 + 230)).toEqual([PASS_TIERS[0], PASS_TIERS[1]]);
    expect(rewardsBetween(215, 215)).toEqual([]);
    expect(rewardsBetween(0, PASS_TOTAL * 3)).toEqual(PASS_TIERS);
    expect(rewardsBetween(PASS_TOTAL, PASS_TOTAL + 5000)).toEqual([]);
    expect(nextReward(0)).toEqual(PASS_TIERS[0]);
    expect(nextReward(renownFor(29))).toEqual(PASS_TIERS[29]);
    expect(nextReward(PASS_TOTAL)).toBeUndefined();
    // Walking it in any steps gives what walking it in one does.
    const rng = makeRng(5);
    let at = 0;
    const got = [];
    while (at < PASS_TOTAL) {
      const next = at + Math.floor(rng.unitInterval() * 900);
      got.push(...rewardsBetween(at, next));
      at = next;
    }
    expect(got).toEqual(PASS_TIERS);
  });
});

describe('the tiers', () => {
  it('are thirty, one reward each, none twice, none free, none a title', () => {
    expect(PASS_TIERS).toHaveLength(PASS.tiers);
    expect(PASS_TIERS.map((reward) => reward.tier)).toEqual(Array.from({ length: PASS.tiers }, (_, i) => i + 1));
    expect(new Set(PASS_TIERS.map((reward) => reward.id)).size).toBe(PASS_TIERS.length);
    for (const reward of PASS_TIERS) {
      const item = itemOf(reward.id);
      expect(item, reward.id).toBeDefined();
      expect(item?.free, reward.id).toBe(false);
      expect(item?.kind, reward.id).not.toBe('title');
      expect(tierOf(reward.id)).toBe(reward.tier);
    }
  });

  it('give everything that is not free and not a title, exactly once', () => {
    const wanted = CATALOGUE.filter((item) => !item.free && item.kind !== 'title').map((item) => item.id).sort();
    expect(PASS_TIERS.map((reward) => reward.id).sort()).toEqual(wanted);
    // And nothing free, and no title, has a tier.
    for (const item of CATALOGUE) if (item.free || item.kind === 'title') expect(tierOf(item.id), item.id).toBeUndefined();
  });

  it('open on three different kinds, never give the same kind twice running, and show every kind early', () => {
    const kinds = PASS_TIERS.map((reward) => itemOf(reward.id)?.kind);
    expect(kinds.slice(0, 3)).toEqual(['paint', 'pattern', 'emblem']);
    for (let i = 1; i < kinds.length; i += 1) expect(kinds[i], `tier ${i + 1}`).not.toBe(kinds[i - 1]);
    // Each kind's first tier is no more than four after the first tier of the kind before it.
    const firsts = TIER_KINDS.map((kind) => kinds.indexOf(kind) + 1).sort((a, b) => a - b);
    expect(firsts[0]).toBe(1);
    for (let i = 1; i < firsts.length; i += 1) expect((firsts[i] as number) - (firsts[i - 1] as number)).toBeLessThanOrEqual(4);
    expect(PASS_TIERS[PASS.tiers - 1]?.id).toBe('finish:metal');
  });
});

describe('the catalogue', () => {
  it('has every kind, each with something free, and no id twice', () => {
    expect(new Set(CATALOGUE.map((item) => item.id)).size).toBe(CATALOGUE.length);
    for (const kind of KINDS) {
      expect(itemsOf(kind).length, kind).toBeGreaterThan(0);
      expect(itemsOf(kind).some((item) => item.free), kind).toBe(true);
    }
    expect(new Set(CATALOGUE.map((item) => `${item.kind}/${item.name}`)).size).toBe(CATALOGUE.length);
    expect(PAINTS.filter((paint) => paint.free).map((paint) => paint.key)).toEqual(['cobalt', 'sky', 'heather']);
    expect(PAINTS).toHaveLength(12);
  });

  it('starts everybody in the livery the game already had, and all of it free', () => {
    const livery = liveryOf(DEFAULT_LOOK);
    expect(livery.primary).toBe(PLAYER_LOOK.primary);
    expect(livery.accent).toBe(PLAYER_LOOK.accent);
    expect(livery.pattern).toBe(PLAYER_LOOK.pattern);
    expect(livery.emblem).toBe(PLAYER_LOOK.emblem);
    expect(livery.number).toBe(PLAYER_LOOK.number);
    for (const kind of KINDS) expect(itemOf(`${kind}:${DEFAULT_LOOK[kind]}`)?.free, kind).toBe(true);
  });

  it('uses only finishes and patterns the renderer has, and all of them', () => {
    expect(FINISHES.map((finish) => finish.key).sort()).toEqual([...RENDERER_FINISHES].sort());
    expect(PATTERNS.map((pattern) => pattern.key).sort()).toEqual([...RENDERER_PATTERNS].sort());
    for (const key of RENDERER_EMBLEMS) expect(RENDERER_GLYPHS as readonly string[]).toContain(key);
  });

  it('makes a look the renderer takes as it is', () => {
    for (const hull of HULL_IDS) {
      for (const paint of PAINTS) {
        const look: Look = { ...DEFAULT_LOOK, paint: paint.key, finish: 'metal', pattern: 'band', emblem: 'nova', plate: 'outline' };
        const ship: ShipLook = lookFor(hull, liveryOf(look));
        expect(ship.primary).toBe(paint.colour);
        expect(ship.body).toBe('metal');
        expect(ship.pattern).toBe('band');
        // A badge the renderer has no glyph for is not named to it: the path is beside it, for when it can draw one.
        expect(ship.emblem).toBe(PLAYER_LOOK.emblem);
        expect(liveryOf(look).mark).toBe(itemOf('emblem:nova')?.path);
      }
    }
    expect(liveryOf({ ...DEFAULT_LOOK, emblem: 'none' }).emblem).toBe('none');
    expect(liveryOf({ ...DEFAULT_LOOK, emblem: 'none' }).mark).toBe('');
  });

  it('keeps every paint clear of every rival, of every other paint, and readable on the page', () => {
    // The real table: whoever is in the field today, however many they are.
    const rivals = RIVALS.map((rival) => ({ name: rival.name, colour: lookOf(rival.id).primary }));
    expect(rivals.length).toBeGreaterThanOrEqual(9);
    for (const paint of PAINTS) {
      for (const rival of rivals) {
        expect(distance(paint.colour, rival.colour), `${paint.name} against ${rival.name}`).toBeGreaterThanOrEqual(PAINT_CLEAR);
      }
      for (const other of PAINTS) {
        if (other !== paint) expect(distance(paint.colour, other.colour), `${paint.name} against ${other.name}`).toBeGreaterThanOrEqual(PAINT_APART);
      }
      expect(contrast(paint.colour, PAGE), paint.name).toBeGreaterThanOrEqual(PAINT_CONTRAST);
    }
    // The bar is above what already tells two rivals apart.
    let nearest = Infinity;
    for (const a of rivals) for (const b of rivals) if (a !== b) nearest = Math.min(nearest, distance(a.colour, b.colour));
    expect(PAINT_CLEAR).toBeGreaterThan(nearest);
  });

  it('measures colour as OKLab does', () => {
    expect(oklab(0xffffff)[0]).toBeCloseTo(1, 3);
    expect(oklab(0x000000)[0]).toBeCloseTo(0, 6);
    expect(oklab(0xff0000)[0]).toBeCloseTo(0.628, 3);
    expect(oklab(0xff0000)[1]).toBeCloseTo(0.2249, 3);
    expect(oklab(0xff0000)[2]).toBeCloseTo(0.1258, 3);
    expect(distance(0x123456, 0x123456)).toBe(0);
    expect(distance(0x000000, 0xffffff)).toBeCloseTo(1, 3);
    expect(contrast(0xffffff, 0x000000)).toBeCloseTo(21, 5);
    expect(luminance(0xffffff)).toBeCloseTo(1, 6);
  });

  it('says when a trim cannot be seen on a paint', () => {
    expect(trimShows('cobalt', 'ice')).toBe(true);
    expect(trimShows('cobalt', 'white')).toBe(true);
    // Every paint has at least two trims that show on it, one of them free.
    for (const paint of PAINTS) {
      const shown = TRIMS.filter((trim) => trimShows(paint.key, trim.key));
      expect(shown.length, paint.name).toBeGreaterThanOrEqual(2);
      expect(shown.some((trim) => trim.free), paint.name).toBe(true);
    }
  });

  it('draws every badge as closed shapes inside its box', () => {
    expect(EMBLEMS.filter((emblem) => emblem.free).map((emblem) => emblem.key)).toEqual(['none', 'star', 'chevron']);
    expect(new Set(EMBLEMS.map((emblem) => emblem.path)).size).toBe(EMBLEMS.length);
    for (const emblem of EMBLEMS) {
      if (emblem.key === 'none') {
        expect(emblem.path).toBe('');
        continue;
      }
      // Nothing but M, L, A and Z, and numbers.
      expect(emblem.path, emblem.key).toMatch(/^[MLAZ0-9 .-]+$/);
      const shapes = emblem.path.split('Z').filter((part) => part.length > 0);
      expect(shapes.length, emblem.key).toBeGreaterThan(0);
      expect(emblem.path.endsWith('Z'), emblem.key).toBe(true);
      for (const shape of shapes) {
        expect(shape.startsWith('M'), emblem.key).toBe(true);
        // Every point a line or an arc goes to is in the box.
        const segments = shape.match(/[MLA][^MLA]*/g) ?? [];
        for (const segment of segments) {
          const numbers = segment.slice(1).trim().split(/\s+/).map(Number);
          expect(numbers.every((value) => Number.isFinite(value)), `${emblem.key}: ${segment}`).toBe(true);
          expect(numbers.length, `${emblem.key}: ${segment}`).toBe(segment[0] === 'A' ? 7 : 2);
          const [x, y] = numbers.slice(-2) as [number, number];
          expect(x, `${emblem.key}: ${segment}`).toBeGreaterThanOrEqual(0);
          expect(x, `${emblem.key}: ${segment}`).toBeLessThanOrEqual(EMBLEM_BOX);
          expect(y, `${emblem.key}: ${segment}`).toBeGreaterThanOrEqual(0);
          expect(y, `${emblem.key}: ${segment}`).toBeLessThanOrEqual(EMBLEM_BOX);
        }
      }
    }
  });

  it('reads a number out of anything, and steps past the rivals', () => {
    expect(numberFrom('7')).toBe('07');
    expect(numberFrom(42)).toBe('42');
    expect(numberFrom('100')).toBe('07');
    expect(numberFrom('ab')).toBe('07');
    expect(numberFrom(undefined)).toBe('07');
    expect(numberFrom(-3)).toBe('07');
    const taken = RIVALS.map((rival) => lookOf(rival.id).number);
    expect(stepNumber('07', 1)).toBe('08');
    expect(stepNumber('99', 1)).toBe('00');
    expect(stepNumber('00', -1)).toBe('99');
    expect(stepNumber('04', 1, ['05'])).toBe('06');
    expect(stepNumber('06', -1, ['05'])).toBe('04');
    // Round the whole dial both ways: never a rival's number, and every other number once.
    for (const by of [1, -1, 10, -10]) {
      let at = '07';
      const seen = new Set<string>();
      for (let i = 0; i < 100 - taken.length; i += 1) {
        at = stepNumber(at, Math.sign(by), taken);
        expect(taken).not.toContain(at);
        seen.add(at);
      }
      expect(seen.size).toBe(100 - new Set(taken).size);
      expect(taken).not.toContain(stepNumber('07', by, taken));
    }
  });

  it('names nothing after an augment: a badge is a Badge on screen', () => {
    expect(PLATES.filter((plate) => plate.free)).toHaveLength(1);
    expect(TITLES[0]?.key).toBe('rookie');
    expect(TITLES.filter((title) => !title.free).every((title) => title.how.length > 0)).toBe(true);
  });
});

describe('Renown', () => {
  it('pays nothing for a season in which nothing was done', () => {
    expect(renownOf(summary())).toEqual({ items: [], raw: 0, league: 'rookie', times: LEAGUES.rookie.renown, bonus: 0, total: 0 });
    expect(earnedSoFar(summary())).toBe(0);
    // Not even the hull's first season: nothing was flown on it.
    expect(renownOf(summary(), { firstOnHull: true }).total).toBe(0);
  });

  it('itemises a season as the table says, and totals it', () => {
    const season = summary({
      league: 'rookie',
      complete: true,
      rank: 3,
      races: 4,
      places: [1, 4, 10, 2],
      soloRuns: 3,
      soloPlaces: [1, 5, 6],
      dashRewards: 2,
      cutsSurvived: 2,
    });
    const renown = renownOf(season, { firstOnHull: true, contracts: [{ id: 'win', name: 'First past the line', renown: 80 }] });
    const amounts = Object.fromEntries(renown.items.map((item) => [item.key, item.amount]));
    expect(amounts).toEqual({
      races: RENOWN.race[0] + RENOWN.race[3] + RENOWN.race[9] + RENOWN.race[1],
      solos: RENOWN.solo[0] + RENOWN.solo[4],
      dash: 2 * RENOWN.dash,
      cuts: 2 * RENOWN.cut,
      final: RENOWN.final[2],
      hull: RENOWN.hull,
      'contract:win': 80,
    });
    expect(renown.items.find((item) => item.key === 'races')?.count).toBe(4);
    expect(renown.items.find((item) => item.key === 'final')?.label).toBe('Championship: 3rd');
    expect(renown.items.find((item) => item.key === 'hull')?.label).toBe('First season on the Needle');
    expect(renown.raw).toBe(renown.items.reduce((sum, item) => sum + item.amount, 0));
    expect(renown.total).toBe(Math.round(renown.raw * LEAGUES.rookie.renown));
    expect(renown.bonus).toBe(renown.total - renown.raw);
  });

  it('pays a final place only to a season run to its end, by the place', () => {
    for (let rank = 1; rank <= 10; rank += 1) {
      const done = renownOf(summary({ complete: true, rank }));
      expect(done.raw, `rank ${rank}`).toBe(RENOWN.final[rank - 1]);
      expect(renownOf(summary({ complete: false, rank })).raw).toBe(0);
    }
    expect([...RENOWN.final]).toEqual([...RENOWN.final].sort((a, b) => b - a));
    expect([...RENOWN.race]).toEqual([...RENOWN.race].sort((a, b) => b - a));
    expect(RENOWN.race).toHaveLength(10);
    expect(RENOWN.final).toHaveLength(10);
  });

  it('multiplies the whole of it by the league, once, and rounds once', () => {
    const base = { complete: true, rank: 2, races: 3, places: [2, 5, 7], soloPlaces: [3], soloRuns: 1, dashRewards: 1, cutsSurvived: 1 } as const;
    const raw = renownOf(summary({ ...base, league: 'rookie' }), { firstOnHull: true }).raw;
    for (const league of LEAGUE_IDS) {
      const renown = renownOf(summary({ ...base, league }), { firstOnHull: true, contracts: [{ id: 'win', name: 'x', renown: 61 }] });
      expect(renown.raw).toBe(raw + 61);
      expect(renown.times).toBe(LEAGUES[league].renown);
      expect(leagueTimes(league)).toBe(LEAGUES[league].renown);
      expect(renown.total).toBe(Math.round((raw + 61) * LEAGUES[league].renown));
      // Never a deduction: a league's line on a sheet is a bonus or nothing.
      expect(renown.bonus).toBeGreaterThanOrEqual(0);
    }
    // A harder league pays more for the same season.
    const totals = LEAGUE_IDS.map((league) => renownOf(summary({ ...base, league })).total);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));
    expect(LEAGUES.works.renown).toBeGreaterThan(LEAGUES.rookie.renown);
  });

  it('pays a real season round by round, and the rounds add up to the season', () => {
    for (const league of LEAGUE_IDS) {
      let season: Season = newSeason(1000, { style: 'racer', league });
      let gained = 0;
      let rounds = 0;
      while (!season.over) {
        const before = summaryOf(season);
        season = playRound(season, undefined, false, { film: false }).season;
        const gain = renownGain(before, summaryOf(season));
        expect(gain).toBeGreaterThanOrEqual(0);
        gained += gain;
        rounds += 1;
      }
      const end = summaryOf(season);
      expect(rounds).toBeGreaterThan(ROUNDS);
      expect(gained).toBe(earnedSoFar(end));
      // What the season's own sheet adds is the rest: never less than nothing.
      const whole = renownOf(end, { firstOnHull: true });
      expect(whole.total - gained).toBeGreaterThanOrEqual(0);
      expect(whole.total).toBe(Math.round(whole.raw * LEAGUES[league].renown));
      expect(whole.items.map((item) => item.key)).toContain('races');
    }
  });
});

describe('contracts', () => {
  it('are at least eighteen, each with a name, a line, a price and a number to reach', () => {
    expect(CONTRACTS.length).toBeGreaterThanOrEqual(18);
    expect(new Set(CONTRACTS.map((contract) => contract.id)).size).toBe(CONTRACTS.length);
    expect(new Set(CONTRACTS.map((contract) => contract.name)).size).toBe(CONTRACTS.length);
    for (const contract of CONTRACTS) {
      expect(contract.text.length, contract.id).toBeGreaterThan(0);
      expect(contract.text.length, contract.id).toBeLessThanOrEqual(48);
      expect(contract.renown, contract.id).toBeGreaterThanOrEqual(40);
      expect(contract.renown, contract.id).toBeLessThanOrEqual(70);
      expect(contractOf(contract.id)).toBe(contract);
    }
    expect(contractOf('no-such')).toBeUndefined();
  });

  it('are not finished by a season in which nothing was done', () => {
    for (const contract of CONTRACTS) {
      const progress = progressOf(contract, summary());
      expect(progress.done, contract.id).toBe(false);
      // Nothing, but for the slots every ship starts with.
      expect(progress.have, contract.id).toBe(contract.id === 'nine-slots' ? START_SLOTS : 0);
      expect(progress.need, contract.id).toBeGreaterThan(progress.have);
    }
  });

  it('can each be finished, and never count past what they want', () => {
    // The best season there could be, on each hull, in Works: every contract is finished by one of them.
    const best = HULL_IDS.map((hull) =>
      sweep({
        hull,
        league: 'works',
        soloRuns: 4,
        soloPlaces: [1, 1, 1, 1],
        soloTopFive: 4,
        dashes: [],
        dashRewards: STAGE_END.length,
        dashKinds: { points: 0, credits: 0, xp: 0, part: 2 },
        threeStarsRaced: 3,
        modsRaced: 9,
        slots: MOST_SLOTS,
        sets: [
          { faction: 'helix', level: 2 },
          { faction: 'drift', level: 2 },
          { faction: 'aegis', level: 1 },
        ],
        wrecksDealt: 12,
        passes: 140,
        stars: 20,
        bankedAtCuts: [45, 50],
      }),
    );
    for (const contract of CONTRACTS) {
      expect(best.some((season) => progressOf(contract, season).done), contract.id).toBe(true);
      for (const season of best) {
        const progress = progressOf(contract, season);
        expect(progress.have).toBeLessThanOrEqual(progress.need);
        expect(progress.done).toBe(progress.have >= progress.need);
      }
    }
  });

  it('count a season part by part', () => {
    const of = (id: string, over: Partial<SeasonSummary>): readonly [number, number, boolean] => {
      const progress = progressOf(contractOf(id) as NonNullable<ReturnType<typeof contractOf>>, summary(over));
      return [progress.have, progress.need, progress.done];
    };
    expect(of('podiums', { podiums: 2 })).toEqual([2, 3, false]);
    expect(of('podiums', { podiums: 5 })).toEqual([3, 3, true]);
    expect(of('distance', { races: 8 })).toEqual([8, ROUNDS, false]);
    expect(of('first-cut', { cutsSurvived: 1 })).toEqual([1, 1, true]);
    expect(of('banker', { bankedAtCuts: [12, 29] })).toEqual([29, 30, false]);
    expect(of('banker', { bankedAtCuts: [31] })).toEqual([30, 30, true]);
    expect(of('back-to-back', { places: [1, 2, 1, 3, 1] })).toEqual([1, 2, false]);
    expect(of('back-to-back', { places: [3, 1, 1] })).toEqual([2, 2, true]);
    expect(of('hull-anvil', { hull: 'anvil', races: 5 })).toEqual([5, CUT_AFTER[0], false]);
    expect(of('hull-anvil', { hull: 'needle', races: 16 })).toEqual([0, CUT_AFTER[0], false]);
    expect(of('works-four', { league: 'club', complete: true, rank: 1 })).toEqual([0, 1, false]);
    expect(of('works-four', { league: 'works', complete: true, rank: 4, races: ROUNDS })).toEqual([1, 1, true]);
    expect(of('works-four', { league: 'works', complete: false, rank: 1 })).toEqual([0, 1, false]);
    expect(of('four-set', { sets: [{ faction: 'forge', level: 1 }] })).toEqual([1, 2, false]);
    expect(of('two-fours', { sets: [{ faction: 'forge', level: 2 }, { faction: 'helix', level: 1 }] })).toEqual([1, 2, false]);
    expect(of('three-sets', { sets: [{ faction: 'forge', level: 2 }, { faction: 'helix', level: 1 }] })).toEqual([2, 3, false]);
    expect(of('top-half', { complete: true, rank: 5, races: 12 })).toEqual([1, 1, true]);
    expect(of('top-half', { complete: false, rank: 1, races: 12 })).toEqual([0, 1, false]);
    expect(of('final-podium', { races: ROUNDS, places: Array.from({ length: ROUNDS }, (_, i) => (i === ROUNDS - 1 ? 3 : 9)) })).toEqual([1, 1, true]);
    expect(of('final-podium', { races: ROUNDS - 1, places: Array.from({ length: ROUNDS - 1 }, () => 1) })).toEqual([0, 1, false]);
    expect(winRun([1, 1, 2, 1, 1, 1])).toBe(3);
    expect(winRun([])).toBe(0);
  });

  it('deal the same contract for the same counter, and every contract once before any twice', () => {
    for (let counter = 0; counter < CONTRACTS.length * 3; counter += 1) {
      expect(drawContract(counter, [])).toEqual(drawContract(counter, []));
      expect(drawContract(counter, []).counter).toBe(counter + 1);
    }
    for (let deck = 0; deck < 3; deck += 1) {
      const dealt = Array.from({ length: CONTRACTS.length }, (_, i) => drawContract(deck * CONTRACTS.length + i, []).id);
      expect([...dealt].sort()).toEqual(CONTRACTS.map((contract) => contract.id).sort());
    }
    // Two decks are not in the same order.
    const order = (deck: number): string => Array.from({ length: CONTRACTS.length }, (_, i) => drawContract(deck * CONTRACTS.length + i, []).id).join();
    expect(order(0)).not.toBe(order(1));
  });

  it('never deal one that is active', () => {
    for (let counter = 0; counter < 80; counter += 1) {
      const first = drawContract(counter, []);
      const next = drawContract(counter, [first.id]);
      expect(next.id).not.toBe(first.id);
      expect(next.counter).toBeGreaterThan(first.counter);
    }
    // A long run of seasons, each finishing whatever it likes: three active, all different, always.
    let state = NEW_CONTRACTS;
    const rng = makeRng(77);
    for (let season = 0; season < 400; season += 1) {
      const done = state.active.filter(() => rng.unitInterval() < 0.5);
      const replaced = replaceDone(state, done);
      expect(replaced.replaced.map((pair) => pair.id)).toEqual(done);
      for (const pair of replaced.replaced) {
        // Not what was there, and not what has just been finished beside it.
        expect(state.active).not.toContain(pair.by);
      }
      state = replaced.state;
      expect(state.active).toHaveLength(ACTIVE);
      expect(new Set(state.active).size).toBe(ACTIVE);
      expect(state.swapped).toBe(false);
      for (const id of state.active) expect(contractOf(id), id).toBeDefined();
    }
    expect(state.drawn).toBeGreaterThan(CONTRACTS.length);
  });

  it('deal none of the three a profile starts on as a fourth: the first deck starts with them, dealt', () => {
    // Found in review: Full ship came straight back as the second contract dealt.
    expect(NEW_CONTRACTS.drawn).toBe(STARTERS.length);
    const firstDeck = Array.from({ length: CONTRACTS.length }, (_, i) => drawContract(i, []).id);
    expect(firstDeck.slice(0, STARTERS.length)).toEqual(STARTERS);
    let state = NEW_CONTRACTS;
    const dealt: string[] = [];
    for (let season = 0; season < 6; season += 1) {
      const paid = replaceDone(state, [...state.active]);
      dealt.push(...paid.replaced.map((pair) => pair.by));
      state = paid.state;
    }
    // Eighteen dealt from the first deck and into the second: no starter among the first deck's twenty-five.
    for (const id of STARTERS) expect(dealt.slice(0, CONTRACTS.length - STARTERS.length), id).not.toContain(id);
  });

  it('are open to any season but a hull’s hours and the Works papers', () => {
    const only = CONTRACTS.filter((contract) => contract.only !== undefined).map((contract) => contract.id);
    expect(only.sort()).toEqual(['hull-anvil', 'hull-lantern', 'hull-needle', 'works-four']);
    const hours = contractOf('hull-lantern') as NonNullable<ReturnType<typeof contractOf>>;
    expect(canFinish(hours, { hull: 'lantern', league: 'rookie' })).toBe(true);
    expect(canFinish(hours, { hull: 'needle', league: 'works' })).toBe(false);
    const papers = contractOf('works-four') as NonNullable<ReturnType<typeof contractOf>>;
    expect(canFinish(papers, { hull: 'anvil', league: 'works' })).toBe(true);
    expect(canFinish(papers, { hull: 'anvil', league: 'club' })).toBe(false);
    // And what `only` says is what the contract measures: no season outside it can finish it, the best there could be.
    for (const contract of CONTRACTS) {
      for (const hull of HULL_IDS) {
        for (const league of LEAGUE_IDS) {
          if (canFinish(contract, { hull, league })) continue;
          expect(progressOf(contract, sweep({ hull, league })).done, `${contract.id} on ${hull} in ${league}`).toBe(false);
        }
      }
    }
  });

  it('set aside, for a season that can finish it, a contract this season cannot: not lost, and first back when one can', () => {
    const state = { ...NEW_CONTRACTS, active: ['win', 'hull-lantern', 'works-four'], held: [1, 1, 0] };
    const needle = { hull: 'needle', league: 'club' } as const;
    const fitted = fitFor(state, needle);
    expect(fitted.active[0]).toBe('win');
    expect(fitted.held).toEqual([1, 0, 0]);
    expect(fitted.aside).toEqual(expect.arrayContaining(['hull-lantern', 'works-four']));
    for (const id of fitted.active) expect(canFinish(contractOf(id) as NonNullable<ReturnType<typeof contractOf>>, needle), id).toBe(true);
    expect(new Set(fitted.active).size).toBe(ACTIVE);
    // The same season, the same three: whoever asks, as often as they ask.
    expect(fitFor(state, needle)).toEqual(fitted);
    expect(fitFor(fitted, needle)).toBe(fitted);
    // A season on the Lantern in Works keeps all three.
    expect(fitFor(state, { hull: 'lantern', league: 'works' })).toBe(state);
    // A place freed when a season is paid is dealt the oldest set aside first; a season that cannot do it sets it aside again.
    const paid = replaceDone(fitted, [fitted.active[1] as string], false).state;
    expect(paid.active[1]).toBe(fitted.aside[0]);
    expect(fitFor(paid, { hull: 'lantern', league: 'works' }).active).toContain(fitted.aside[0]);
  });

  it('give a contract two seasons: one not done in two goes back in the deck, and comes round again', () => {
    expect(CONTRACT.seasons).toBe(2);
    let state: ContractState = { ...NEW_CONTRACTS, active: ['banker', 'win', 'podiums'] };
    const once = replaceDone(state, ['win']);
    expect(once.rested).toEqual([]);
    expect(once.state.held).toEqual([1, 0, 1]);
    // A season in which nothing was flown does not count.
    expect(replaceDone(once.state, [], false).state.held).toEqual([1, 0, 1]);
    const twice = replaceDone(once.state, []);
    expect(twice.rested.map((pair) => pair.id)).toEqual(['banker', 'podiums']);
    expect(twice.state.active).not.toContain('banker');
    expect(twice.state.held).toEqual([0, 1, 0]);
    // Rested, it is dealt again in a later round of the deck.
    state = twice.state;
    let back = -1;
    for (let season = 0; season < 40 && back < 0; season += 1) {
      state = replaceDone(state, [...state.active]).state;
      if (state.active.includes('banker')) back = season;
    }
    expect(back).toBeGreaterThanOrEqual(0);
  });

  it('never clog: a profile that never swaps, playing one hull in one league, always has three it can finish', () => {
    // Before the fix a needle player's board filled with other hulls' hours and Works papers, and stayed full.
    let profile = defaultProfile();
    const finished: number[] = [];
    for (let season = 0; season < 60; season += 1) {
      const begun = beginSeason(profile);
      const middling = summary({ league: 'club', hull: 'needle', races: ROUNDS, complete: true, rank: 5, places: Array.from({ length: ROUNDS }, (_, i) => (i % 5 === 0 ? 2 : 6)), podiums: 4, cutsSurvived: 2, soloTopFive: 1 });
      for (const row of contractsNow(begun.profile, middling)) expect(canFinish(row.contract, middling), row.contract.id).toBe(true);
      const applied = applySeason(begun.profile, middling, begun.id);
      finished.push(applied.contractsDone.length);
      profile = applied.profile;
      expect(profile.contracts.active).toHaveLength(ACTIVE);
      // None is held longer than it is given.
      for (const held of profile.contracts.held) expect(held).toBeLessThan(CONTRACT.seasons);
      expect(new Set([...profile.contracts.active, ...profile.contracts.aside]).size).toBe(ACTIVE + profile.contracts.aside.length);
    }
    // Nothing that can be finished by such a season is ever kept from it for long.
    expect(finished.slice(30).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(8);
    expect(contractsAside(profile, summary({ hull: 'needle', league: 'club' })).map((contract) => contract.id).sort()).toEqual(['hull-anvil', 'hull-lantern', 'works-four']);
  });

  it('start a profile on three it can reach, and swap one a season', () => {
    expect(STARTERS).toHaveLength(ACTIVE);
    for (const id of STARTERS) expect(contractOf(id), id).toBeDefined();
    const swapped = swapContract(NEW_CONTRACTS, 1);
    expect(swapped.swapped).toBe(true);
    expect(swapped.active[0]).toBe(NEW_CONTRACTS.active[0]);
    expect(swapped.active[2]).toBe(NEW_CONTRACTS.active[2]);
    expect(NEW_CONTRACTS.active).not.toContain(swapped.active[1]);
    expect(new Set(swapped.active).size).toBe(ACTIVE);
    // Once: a second swap is the same state back, and so is a swap of a place there is not.
    expect(swapContract(swapped, 0)).toBe(swapped);
    expect(swapContract(NEW_CONTRACTS, 3)).toBe(NEW_CONTRACTS);
    expect(swapContract(NEW_CONTRACTS, -1)).toBe(NEW_CONTRACTS);
    expect(swapContract(NEW_CONTRACTS, 0.5)).toBe(NEW_CONTRACTS);
    // Paying a season gives the swap back.
    expect(replaceDone(swapped, []).state.swapped).toBe(false);
  });

  it('read a stored state out of anything', () => {
    expect(contractsFrom(undefined)).toEqual(NEW_CONTRACTS);
    expect(contractsFrom('x')).toEqual(NEW_CONTRACTS);
    const mended = contractsFrom({ active: ['win', 'win', 'gone', 7], drawn: -4, swapped: 'yes' });
    expect(contractsFrom({ active: ['untouched', 'two-sets'] }).active).toHaveLength(ACTIVE);
    expect(mended.active).toHaveLength(ACTIVE);
    expect(mended.active[0]).toBe('win');
    expect(new Set(mended.active).size).toBe(ACTIVE);
    expect(mended.swapped).toBe(false);
    expect(mended.drawn).toBeGreaterThan(0);
    expect(contractsFrom({ active: ['win', 'podiums', 'distance', 'champion'], drawn: 9, swapped: true })).toEqual({
      active: ['win', 'podiums', 'distance'],
      held: [0, 0, 0],
      aside: [],
      drawn: 9,
      swapped: true,
    });
    // Seasons held and what is set aside are kept, and mended: no more seasons than a contract is given, nothing aside that is on the board.
    expect(contractsFrom({ active: ['win', 'podiums', 'distance'], held: [1, 9, 'x'], aside: ['hull-anvil', 'win', 'gone', 'hull-anvil', 'works-four'], drawn: 9 })).toEqual({
      active: ['win', 'podiums', 'distance'],
      held: [1, CONTRACT.seasons - 1, 0],
      aside: ['hull-anvil', 'works-four'],
      drawn: 9,
      swapped: false,
    });
  });
});

describe('the profile', () => {
  it('starts from nothing, in the game’s own livery, with three contracts', () => {
    const profile = defaultProfile();
    expect(profile.v).toBe(PROFILE_VERSION);
    expect(profile.renown).toBe(0);
    expect(profile.look).toEqual(DEFAULT_LOOK);
    expect(profile.contracts.active).toEqual(STARTERS);
    expect(profile.paid).toEqual([]);
    expect(profile.titles).toEqual([]);
    expect(profile.last).toBeUndefined();
    expect(titlesEarned(profile.records)).toEqual(['rookie']);
    // It is plain data: what is stored is what comes back.
    expect(migrateProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it('gives each season a number of its own', () => {
    const first = beginSeason(defaultProfile());
    const second = beginSeason(first.profile);
    expect(first.id).toBe(1);
    expect(second.id).toBe(2);
    expect(second.profile.counters.seasons).toBe(2);
    expect(isPaid(second.profile, 1)).toBe(false);
  });

  it('pays a season: Renown, tiers, records, titles, contracts', () => {
    const begun = beginSeason(defaultProfile());
    const season = sweep({ league: 'club', hull: 'lantern', soloPlaces: [1, 2, 9, 4], soloRuns: 4, soloTopFive: 3, modsRaced: 8, creditsLeft: TYCOON_CREDITS, sets: [{ faction: 'aegis', level: 2 }, { faction: 'forge', level: 1 }] });
    const applied = applySeason(begun.profile, season, begun.id);
    expect(applied.paid).toBe(true);
    // The three starting contracts, all finished by a season like that.
    expect(applied.contractsDone.map((done) => done.contract.id)).toEqual(STARTERS);
    const want = renownOf(season, { firstOnHull: true, contracts: STARTERS.map((id) => ({ id, name: contractOf(id)?.name ?? '', renown: contractOf(id)?.renown ?? 0 })) });
    expect(applied.earned).toEqual(want);
    expect(applied.profile.renown).toBe(want.total);
    expect(applied.before).toEqual(passOf(0));
    expect(applied.after).toEqual(passOf(want.total));
    expect(applied.unlocked).toEqual(rewardsBetween(0, want.total));
    expect(applied.unlocked.length).toBeGreaterThan(0);
    // Titles: a Club final, a title, a title on the Lantern, unwrecked, and 60 in the bank.
    expect([...applied.titles].sort()).toEqual(['champion', 'club', 'lantern', 'tycoon', 'untouchable'].sort());
    expect(applied.profile.titles).toEqual(applied.titles);
    const records = applied.profile.records;
    expect(records.seasons).toBe(1);
    expect(records.finished).toBe(1);
    expect(records.flownOn).toEqual({ needle: 0, lantern: 1, anvil: 0 });
    expect(records.finals.club).toBe(1);
    expect(records.topFour.club).toBe(1);
    expect(records.titles).toBe(1);
    expect(records.titlesIn.club).toBe(1);
    expect(records.titlesOn.lantern).toBe(1);
    expect(records.bestRank).toBe(1);
    expect(records.races).toBe(ROUNDS);
    expect(records.wins).toBe(ROUNDS);
    expect(records.winRun).toBe(ROUNDS);
    expect(records.soloWins).toBe(1);
    expect(records.fastest).toEqual([60, 64, 68, 72]);
    expect(records.sets).toEqual({ aegis: 1 });
    expect(favouriteFaction(records)).toBe('aegis');
    expect(records.contracts).toBe(3);
    expect(records.contractsBy).toEqual(Object.fromEntries(STARTERS.map((id) => [id, 1])));
    expect(records.cleanSeasons).toBe(1);
    expect(records.richest).toBe(TYCOON_CREDITS);
    // New contracts in their places, none of them one that was just done.
    expect(applied.profile.contracts.active).toHaveLength(ACTIVE);
    for (const id of applied.profile.contracts.active) expect(STARTERS).not.toContain(id);
    expect(applied.contractsDone.map((done) => done.by.id)).toEqual(applied.profile.contracts.active);
    expect(isPaid(applied.profile, begun.id)).toBe(true);
  });

  it('pays a season once: the same profile back, and the same sheet', () => {
    const begun = beginSeason(defaultProfile());
    const season = sweep({ league: 'works' });
    const once = applySeason(begun.profile, season, begun.id);
    const twice = applySeason(once.profile, season, begun.id);
    expect(twice.paid).toBe(false);
    expect(twice.profile).toBe(once.profile);
    expect(twice.earned).toEqual(once.earned);
    expect(twice.unlocked).toEqual(once.unlocked);
    expect(twice.titles).toEqual(once.titles);
    expect(twice.contractsDone).toEqual(once.contractsDone);
    expect(twice.before).toEqual(once.before);
    expect(twice.after).toEqual(once.after);
    // And after a reload: the stored profile says the same.
    const stored = migrateProfile(JSON.parse(JSON.stringify(once.profile)));
    expect(stored).toEqual(once.profile);
    const again = applySeason(stored, season, begun.id);
    expect(again.paid).toBe(false);
    expect(again.profile).toBe(stored);
    expect(again.earned).toEqual(once.earned);
    // Even handed a different season under the same number.
    expect(applySeason(once.profile, sweep({ league: 'club' }), begun.id).profile).toBe(once.profile);
  });

  it('pays the same seed twice when it is two seasons', () => {
    const a = beginSeason(defaultProfile());
    const first = applySeason(a.profile, sweep(), a.id);
    const b = beginSeason(first.profile);
    const second = applySeason(b.profile, sweep(), b.id);
    expect(second.paid).toBe(true);
    expect(second.profile.renown).toBeGreaterThan(first.profile.renown);
    expect(second.profile.records.seasons).toBe(2);
    // The hull's first season is paid for once.
    expect(first.earned.items.some((item) => item.key === 'hull')).toBe(true);
    expect(second.earned.items.some((item) => item.key === 'hull')).toBe(false);
    expect(second.titles).toEqual(['double']);
    // An older season that is not the last one paid: nothing moves, and there is nothing to show.
    const old = applySeason(second.profile, sweep(), a.id);
    expect(old.paid).toBe(false);
    expect(old.profile).toBe(second.profile);
    expect(old.earned.total).toBe(0);
  });

  it('remembers only so many paid seasons, and never forgets the newest', () => {
    let profile = defaultProfile();
    for (let i = 0; i < PAID_KEPT + 5; i += 1) {
      const begun = beginSeason(profile);
      profile = applySeason(begun.profile, summary({ races: 1, places: [5] }), begun.id).profile;
    }
    expect(profile.paid).toHaveLength(PAID_KEPT);
    expect(isPaid(profile, profile.counters.seasons)).toBe(true);
    expect(profile.records.seasons).toBe(PAID_KEPT + 5);
  });

  it('pays a season that was given up for what was done in it, and counts no season in which nothing was', () => {
    const begun = beginSeason(defaultProfile());
    const nothing = applySeason(begun.profile, summary(), begun.id);
    expect(nothing.paid).toBe(true);
    expect(nothing.earned.total).toBe(0);
    expect(nothing.profile.records).toEqual(newRecords());
    expect(nothing.contractsDone).toEqual([]);
    const next = beginSeason(nothing.profile);
    const some = applySeason(next.profile, summary({ races: 2, places: [1, 3], wins: 1, podiums: 2 }), next.id);
    expect(some.earned.raw).toBe(RENOWN.race[0] + RENOWN.race[2] + RENOWN.hull);
    expect(some.profile.records.seasons).toBe(1);
    expect(some.profile.records.finished).toBe(0);
    expect(some.profile.records.bestRank).toBe(0);
  });

  it('says what is owned, and what is not and why', () => {
    const fresh = unlocksOf(defaultProfile());
    for (const item of CATALOGUE) {
      expect(fresh.has(item.id), item.id).toBe(item.free);
      if (item.free) expect(fresh.hint(item.id)).toBe('');
      else if (item.kind === 'title') expect(fresh.hint(item.id)).toBe(item.how);
      else expect(fresh.hint(item.id)).toBe(`Tier ${tierOf(item.id)}`);
      expect(fresh.hint(item.id).length, item.id).toBeLessThanOrEqual(28);
    }
    expect(fresh.has('paint:no-such')).toBe(false);
    expect(fresh.hint('paint:no-such')).toBe('');
    expect(fresh.hint('paint:bronze')).toBe('Tier 1');
    // Tier by tier.
    for (const reward of PASS_TIERS) {
      expect(unlocksFor(renownFor(reward.tier) - 1, []).has(reward.id), reward.id).toBe(false);
      expect(unlocksFor(renownFor(reward.tier), []).has(reward.id), reward.id).toBe(true);
    }
    expect(unlocksFor(0, ['champion']).has('title:champion')).toBe(true);
    expect(unlocksFor(PASS_TOTAL, []).has('title:champion')).toBe(false);
    for (const item of CATALOGUE) expect(ALL_OPEN.has(item.id)).toBe(true);
  });

  it('wears only what is owned', () => {
    const profile = defaultProfile();
    expect(withLook(profile, { paint: 'bronze' })).toBe(profile);
    expect(withLook(profile, { paint: 'sky', number: '42' }).look).toEqual({ ...DEFAULT_LOOK, paint: 'sky', number: '42' });
    // The part of a change that may be made is made.
    expect(withLook(profile, { paint: 'heather', finish: 'metal' }).look).toEqual({ ...DEFAULT_LOOK, paint: 'heather' });
    const rich: Profile = { ...profile, renown: renownFor(1) };
    expect(withLook(rich, { paint: 'bronze' }).look.paint).toBe('bronze');
    expect(withLook(rich, { title: 'champion' })).toBe(rich);
    // What cannot be worn leaves what was worn, not the default: a paint, a badge that is not one, a number that is not one.
    const dressed = withLook(rich, { paint: 'bronze', trim: 'white', emblem: 'chevron', number: '23' });
    expect(dressed.look).toEqual({ ...DEFAULT_LOOK, paint: 'bronze', trim: 'white', emblem: 'chevron', number: '23' });
    expect(withLook(dressed, { paint: 'amethyst' })).toBe(dressed);
    expect(withLook(dressed, { emblem: 'no-such' as never, number: 'x7' })).toBe(dressed);
    expect(withLook(dressed, { paint: 'amethyst', pattern: 'solid' }).look).toEqual({ ...dressed.look, pattern: 'solid' });
    expect(withLook({ ...rich, titles: ['champion'] }, { title: 'champion' }).look.title).toBe('champion');
    expect(cleanLook({ paint: 'bronze', trim: 'white', emblem: 'no-such', number: 3 }, unlocksOf(profile))).toEqual({ ...DEFAULT_LOOK, trim: 'white', number: '03' });
    expect(cleanLook('junk', ALL_OPEN)).toEqual(DEFAULT_LOOK);
    expect(cleanLook({ paint: 'amethyst', finish: 'metal' }, ALL_OPEN)).toEqual({ ...DEFAULT_LOOK, paint: 'amethyst', finish: 'metal' });
  });

  it('swaps a contract through the profile, once a season, between seasons', () => {
    const profile = defaultProfile();
    const swapped = withSwap(profile, 0, summary());
    expect(swapped.contracts.swapped).toBe(true);
    expect(swapped.contracts.active[0]).not.toBe(profile.contracts.active[0]);
    expect(withSwap(swapped, 1, summary())).toBe(swapped);
    // Once a race or a solo run of the season has been flown, it is refused: a swap is a choice of what a season is for.
    expect(withSwap(profile, 0, summary({ races: 1, places: [9] }))).toBe(profile);
    expect(withSwap(profile, 0, summary({ soloRuns: 1, soloPlaces: [9] }))).toBe(profile);
    expect(hasBegun(summary())).toBe(false);
    const begun = beginSeason(swapped);
    expect(applySeason(begun.profile, summary({ races: 1, places: [9] }), begun.id).profile.contracts.swapped).toBe(false);
  });

  it('lists the three contracts with how far the season has got, and says which a round finished', () => {
    const profile = defaultProfile();
    // Between seasons: a season nothing has been flown in says what each wants.
    expect(contractsNow(profile, summary()).map((row) => [row.contract.id, row.slot, row.progress.have, row.progress.need, row.progress.done])).toEqual([
      ['first-cut', 0, 0, 1, false],
      ['solo-five', 1, 0, 2, false],
      ['full-ship', 2, 0, 8, false],
    ]);
    const before = summary({ races: 7, places: [5, 5, 5, 5, 5, 5, 5], soloTopFive: 1, modsRaced: 8 });
    const after = summary({ races: 8, places: [5, 5, 5, 5, 5, 5, 5, 5], soloTopFive: 1, modsRaced: 8, cutsSurvived: 1 });
    expect(contractsNow(profile, before).map((row) => [row.contract.id, row.progress.have, row.progress.need, row.progress.done])).toEqual([
      ['first-cut', 0, 1, false],
      ['solo-five', 1, 2, false],
      ['full-ship', 8, 8, true],
    ]);
    // The race the cut fell on finished one; the one that was already done is not said again.
    expect(contractsFinishedBy(profile, before, after).map((contract) => contract.id)).toEqual(['first-cut']);
    expect(contractsFinishedBy(profile, after, after)).toEqual([]);
  });

  it('counts a title when the records earn it, and only then', () => {
    const records = newRecords();
    expect(titlesEarned(recordSeason(records, sweep({ league: 'rookie' })))).toEqual(['rookie', 'champion', 'untouchable', 'needle']);
    expect(titlesEarned(recordSeason(records, sweep({ league: 'works', champion: false, rank: 4, wrecksTaken: 2 })))).toEqual(['rookie', 'club', 'works']);
    expect(titlesEarned(recordSeason(records, sweep({ league: 'works', hull: 'anvil', wrecksTaken: 1 })))).toEqual(['rookie', 'club', 'works', 'champion', 'works-champion', 'anvil']);
    // Cut at the first cut in Club: no final, so no Club Racer.
    expect(titlesEarned(recordSeason(records, summary({ league: 'club', complete: true, rank: 9, races: 8, cutAfter: 8, places: [9, 9, 9, 9, 9, 9, 9, 9] })))).toEqual(['rookie']);
    // A cut season is not an unwrecked one, and what it banked does not make a Tycoon.
    const cut = recordSeason(records, summary({ complete: true, rank: 8, races: 8, cutAfter: 8, creditsLeft: 90 }));
    expect(cut.cleanSeasons).toBe(0);
    expect(cut.richest).toBe(0);
    expect(cut.bestRank).toBe(8);
  });
});

describe('a stored profile', () => {
  it('keeps a version 1 profile’s settings, hints and setup, and gains the rest from nothing', () => {
    const v1 = { v: 1, settings: { sound: false, rate: 4, camera: 'chase', quality: 'low' }, seen: ['howto', 'install'], setup: { hull: 'anvil', league: 'works' } };
    const now = migrateProfile(v1);
    expect(now).toEqual({
      ...defaultProfile(),
      // Asking before a race with credits unspent came after version 1: it starts on.
      settings: { sound: false, rate: 4, camera: 'chase', quality: 'low', nudge: true },
      seen: ['howto', 'install'],
      // A setup from before a season had a length is a full season's.
      setup: { hull: 'anvil', league: 'works', length: 'full' },
    });
    expect(now.v).toBe(PROFILE_VERSION);
  });

  it('puts the coach marks away for somebody who flew a season before there were any, and not for anybody else', () => {
    const flown = { v: 2, seen: ['howto'], records: { seasons: 4 } };
    expect(migrateProfile(flown).seen).toEqual(['howto', ...COACH]);
    // Nobody new is spared them, and a profile of today that asked for them again keeps asking.
    expect(migrateProfile({ v: 2, seen: [], records: { seasons: 0 } }).seen).toEqual([]);
    expect(migrateProfile({ v: PROFILE_VERSION, seen: ['install'], records: { seasons: 4 } }).seen).toEqual(['install']);
    // And a profile read twice is the same profile: the step is taken once.
    const once = migrateProfile(flown);
    expect(migrateProfile(withTipsAgain(once)).seen).toEqual([]);
  });

  it('says the first season’s teaching again when asked, and keeps everything else', () => {
    let profile = defaultProfile();
    for (const hint of ['install', 'howto', ...COACH] as const) profile = withSeen(profile, hint);
    const again = withTipsAgain(profile);
    expect(again.seen).toEqual(['install']);
    expect(withTipsAgain(again)).toBe(again);
  });

  it('is reset to nothing but its settings, and the hint about the browser', () => {
    let profile = withSeen(withSeen(withSettings(defaultProfile(), { sound: false, nudge: false, rate: 4 }), 'install'), 'shop');
    for (let i = 0; i < 3; i += 1) {
      const begun = beginSeason(profile);
      profile = applySeason(begun.profile, sweep({ league: 'works', hull: 'anvil' }), begun.id).profile;
    }
    profile = withLook(profile, { paint: 'bronze' });
    expect(profile.renown).toBeGreaterThan(0);
    const reset = resetProfile(profile);
    // Everything but the settings is the first time's — and the count of seasons begun, which numbers them and nothing else.
    expect(reset).toEqual({ ...defaultProfile(), settings: profile.settings, seen: ['install'], counters: { seasons: 3 }, paid: [1, 2, 3] });
    // Found in review: the count started again from one, and the first season after a reset took a number a season
    // from before it may still hold in another visit — paid as that one, or never paid. It goes on instead.
    expect(beginSeason(reset).id).toBe(4);
    // A season begun before the reset is not paid into the profile after it: the reset said it would go unpaid.
    const old = applySeason(reset, sweep({ league: 'works', hull: 'anvil' }), 3);
    expect(old.paid).toBe(false);
    expect(old.profile).toBe(reset);
    // And it survives being stored and read back.
    expect(migrateProfile(JSON.parse(JSON.stringify(reset)))).toEqual(reset);
  });

  it('keeps everything a profile of today holds', () => {
    let profile = withSetup(withSeen(withSettings(defaultProfile(), { rate: 2 }), 'howto'), { hull: 'lantern', league: 'club', length: 'full' });
    for (let i = 0; i < 6; i += 1) {
      const begun = beginSeason(profile);
      profile = applySeason(begun.profile, sweep({ league: 'works', hull: HULL_IDS[i % 3] ?? 'needle', sets: [{ faction: 'drift', level: 2 }] }), begun.id).profile;
    }
    profile = withSwap(withLook(profile, { paint: 'bronze', title: 'champion', number: '23' }), 2, summary({ hull: 'anvil' }));
    expect(profile.look.paint).toBe('bronze');
    expect(profile.look.title).toBe('champion');
    expect(migrateProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it('drops what is not owned from a look, and keeps the rest of the look', () => {
    const edited = { ...defaultProfile(), look: { ...DEFAULT_LOOK, paint: 'amethyst', trim: 'white', title: 'champion', number: '88' } };
    expect(migrateProfile(edited).look).toEqual({ ...DEFAULT_LOOK, trim: 'white', number: '88' });
    // With the Renown for it, it is kept.
    expect(migrateProfile({ ...edited, renown: PASS_TOTAL, titles: ['champion'] }).look).toEqual(edited.look);
  });

  it('owns a title the records have earned, even if it was never written down', () => {
    const records = recordSeason(newRecords(), sweep({ league: 'club' }));
    expect(migrateProfile({ records }).titles).toEqual(['club', 'champion', 'untouchable', 'needle']);
    expect(migrateProfile({ titles: ['champion', 'champion', 'rookie', 'no-such', 4] }).titles).toEqual(['champion']);
  });

  it('never gives a season a number that has been paid', () => {
    const odd = migrateProfile({ counters: { seasons: 2 }, paid: [5, 9, 'x', -1, 3.7] });
    expect(odd.paid).toEqual([5, 9, 3]);
    expect(beginSeason(odd).id).toBe(10);
  });

  it('keeps paying seasons after a count written wrong near the edge of what a number holds', () => {
    // Found in review: paid [2^53] made the next number 2^53 + 1, which is 2^53 — already paid — and so on for ever.
    for (const stored of [{ paid: [1e308] }, { paid: [2 ** 53] }, { paid: [Number.MAX_SAFE_INTEGER] }, { counters: { seasons: 1e308 } }, { counters: { seasons: 2 ** 53 }, paid: [3] }]) {
      let profile = migrateProfile(stored);
      const ids: number[] = [];
      for (let i = 0; i < 3; i += 1) {
        const begun = beginSeason(profile);
        ids.push(begun.id);
        const applied = applySeason(begun.profile, sweep(), begun.id);
        expect(applied.paid, JSON.stringify(stored)).toBe(true);
        // And it survives being stored: read back, the season is still paid.
        profile = migrateProfile(JSON.parse(JSON.stringify(applied.profile)));
        expect(isPaid(profile, begun.id), JSON.stringify(stored)).toBe(true);
      }
      expect(new Set(ids).size).toBe(3);
    }
  });

  it('makes a whole profile of anything at all, and never throws', () => {
    const rng = makeRng(20261215);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rng.unitInterval() * list.length)] as T;
    const KEYS = ['v', 'settings', 'seen', 'setup', 'renown', 'look', 'records', 'titles', 'contracts', 'counters', 'paid', 'last', 'sound', 'rate', 'hull', 'league', 'paint', 'trim', 'finish', 'pattern', 'emblem', 'plate', 'number', 'title', 'active', 'drawn', 'swapped', 'seasons', 'flownOn', 'finals', 'fastest', 'sets', 'contractsBy', 'id', 'earned', 'items', 'unlocked', 'key', 'label', 'amount', 'needle', 'club', 'before', 'after', 'by', '__proto__', 'constructor', 'toString', 'length'];
    const LEAVES: readonly unknown[] = [null, undefined, true, false, 0, -1, 1, 7, 2.5, 1e308, -1e308, NaN, Infinity, -Infinity, '', 'x', '07', 'needle', 'club', 'works', 'bronze', 'metal', 'champion', 'win', 'paint:bronze', 'emblem:nova', '\u0000', '9'.repeat(400)];
    const junk = (depth: number): unknown => {
      const roll = rng.unitInterval();
      if (depth <= 0 || roll < 0.4) return pick(LEAVES);
      if (roll < 0.6) return Array.from({ length: Math.floor(rng.unitInterval() * 5) }, () => junk(depth - 1));
      const out: Record<string, unknown> = {};
      const count = Math.floor(rng.unitInterval() * 9);
      for (let i = 0; i < count; i += 1) {
        Object.defineProperty(out, pick(KEYS), { value: junk(depth - 1), enumerable: true, configurable: true, writable: true });
      }
      return out;
    };
    const whole = (profile: Profile): void => {
      expect(profile.v).toBe(PROFILE_VERSION);
      expect(Number.isInteger(profile.renown) && profile.renown >= 0).toBe(true);
      expect(profile.contracts.active).toHaveLength(ACTIVE);
      expect(new Set(profile.contracts.active).size).toBe(ACTIVE);
      for (const id of profile.contracts.active) expect(contractOf(id)).toBeDefined();
      const unlocks = unlocksOf(profile);
      for (const kind of KINDS) {
        expect(unlocks.has(`${kind}:${profile.look[kind]}`), `${kind}:${profile.look[kind]}`).toBe(true);
      }
      expect(profile.look.number).toMatch(/^\d\d$/);
      expect(profile.paid.length).toBeLessThanOrEqual(PAID_KEPT);
      for (const id of profile.paid) expect(Number.isInteger(id) && id <= profile.counters.seasons).toBe(true);
      for (const value of Object.values(profile.records)) {
        if (typeof value === 'number') expect(Number.isFinite(value) && value >= 0).toBe(true);
      }
      expect(profile.records.fastest).toHaveLength(newRecords().fastest.length);
      // Reading it again changes nothing, and it survives being stored.
      expect(migrateProfile(profile)).toEqual(profile);
      expect(migrateProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
      // And it can be played on: a season started, paid, and paid again.
      const begun = beginSeason(profile);
      const applied = applySeason(begun.profile, sweep({ league: 'club' }), begun.id);
      expect(applied.paid).toBe(true);
      expect(applied.profile.renown).toBeGreaterThan(profile.renown);
      expect(applySeason(applied.profile, sweep(), begun.id).profile).toBe(applied.profile);
      passOf(applied.profile.renown);
    };
    for (const leaf of LEAVES) whole(migrateProfile(leaf));
    for (let i = 0; i < 1500; i += 1) {
      const raw = junk(5);
      expect(() => migrateProfile(raw)).not.toThrow();
      whole(migrateProfile(raw));
      // Junk laid over a real profile: whatever it hit is mended, and it is still a profile.
      const over = isObject(raw) ? { ...defaultProfile(), ...raw } : raw;
      whole(migrateProfile(over));
    }
  });
});

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
