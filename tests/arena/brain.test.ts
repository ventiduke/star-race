import { describe, expect, it } from 'vitest';

import { AUGMENTS } from '../../src/arena/sim/augments';
import { STYLES, type Style } from '../../src/arena/sim/bots';
import {
  LEAGUE_IDS,
  SIGNATURES_OK,
  brainOf,
  handicapOf,
  mindBrain,
  personaOf,
  signatureOf,
  stockBrain,
  type Brain,
  type Visit,
} from '../../src/arena/sim/brain';
import { ARENA, circuitFor } from '../../src/arena/sim/circuit';
import { benchUsed, builtOf, costOf, newGarage, waitingOf, type Garage } from '../../src/arena/sim/garage';
import { PARTS } from '../../src/arena/sim/parts';
import {
  RIVALS,
  dashAims,
  dashOf,
  entrantOf,
  newSeason,
  playRound,
  stockBrains,
  type Brains,
  type Season,
} from '../../src/arena/sim/season';
import {
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  DEFAULT_LEAGUE,
  ECONOMIES,
  LEAGUES,
  MOST_SLOTS,
  RIVAL_MINDS,
  RIVAL_WORTH,
  ROUNDS,
} from '../../src/arena/sim/tuning';

/** The rivals with a style of their own: every one but the wildcard, whose style is the season's to deal. */
const TAME = RIVALS.flatMap((rival) => (rival.style === 'wild' ? [] : [{ ...rival, style: rival.style }]));

const mod = (id: string, stars = 1): { id: string; copies: number } => ({ id, copies: COPIES_FOR[stars - 1] as number });
const visit = (round: number, more: Partial<Visit> = {}): Visit => ({ round, seed: 1, layout: ARENA, risk: false, ...more });
const works = (style: Style): Brain => mindBrain(style, 'works');

/** Every slot unlocked, money to spend, nothing in the window unless said. */
const big = (more: Partial<Garage>): Garage => ({
  ...newGarage(1),
  slots: MOST_SLOTS,
  benchSlots: 6,
  credits: 30,
  level: 9,
  shop: [null, null, null, null, null],
  ...more,
});

describe('the tables a rival thinks with', () => {
  it('names real parts, real augments, and a mind and a way with money for every style', () => {
    const ids = PARTS.map((part) => part.id);
    for (const id of Object.keys(RIVAL_WORTH.parts)) expect(ids, id).toContain(id);
    for (const id of Object.keys(RIVAL_WORTH.augments)) expect(AUGMENTS.map((augment) => augment.id), id).toContain(id);
    expect(SIGNATURES_OK).toBe(true);
    expect(Object.keys(RIVAL_MINDS).sort()).toEqual(Object.keys(STYLES).sort());
    for (const style of Object.keys(RIVAL_MINDS) as Style[]) {
      expect(ECONOMIES[RIVAL_MINDS[style].economy]).toBeDefined();
      expect(RIVAL_MINDS[style].nerve).toBeGreaterThanOrEqual(0);
      expect(RIVAL_MINDS[style].nerve).toBeLessThanOrEqual(1);
    }
    // Each can be said in words: its parts by name, and its way with money.
    expect(personaOf('gunner')).toEqual({
      signature: ['Pulse Laser', 'Missile Rack', 'EMP'],
      economy: 'roller',
      money: 'Rerolls for three stars',
      bold: true,
    });
    expect(personaOf('tank').bold).toBe(false);
    // Every rival is known by something, and no two by the same things.
    // (The wildcard is known by the house the season deals it, which is somebody else's.)
    const known = TAME.map((rival) => [...signatureOf(rival.style)].sort().join('+'));
    for (const signature of known) expect(signature.split('+').length).toBeGreaterThanOrEqual(2);
    expect(new Set(known).size).toBe(TAME.length);
  });

  it('has three leagues, the default among them, that differ in how the rivals shop and never in what they are paid', () => {
    expect(LEAGUE_IDS).toEqual(['rookie', 'club', 'works']);
    expect(LEAGUE_IDS).toContain(DEFAULT_LEAGUE);
    expect(LEAGUES.rookie.rerolls).toBeLessThan(LEAGUES.club.rerolls);
    expect(LEAGUES.club.rerolls).toBeLessThan(LEAGUES.works.rerolls);
    expect(LEAGUES.rookie.misjudge).toBeGreaterThan(LEAGUES.club.misjudge);
    expect(LEAGUES.club.misjudge).toBeGreaterThan(LEAGUES.works.misjudge);
    for (const league of LEAGUE_IDS) {
      expect(LEAGUES[league].pace).toBeGreaterThan(0.9);
      expect(LEAGUES[league].pace).toBeLessThanOrEqual(1);
      // A league that holds its rivals back says by how much; one that does not, says nothing.
      expect(handicapOf(league)).toBe(LEAGUES[league].pace < 1 ? LEAGUES[league].pace : undefined);
      // The same garage on the same dice in every league: a league is not money.
      expect(newSeason(9, { league, brains: () => undefined }).racers.map((racer) => racer.garage)).toEqual(
        newSeason(9, { league: 'club', brains: () => undefined }).racers.map((racer) => racer.garage),
      );
    }
  });
});

describe('a rival that is wrong about a part', () => {
  // One slot, the money for one copy, and two cards: a thruster worth a second a race, and a Pulse Laser worth a tenth of
  // one to a rival. (It was a Capacitor worth nothing; since 2026-12-15 no part is worth nothing, and the laser is the
  // least a rival thinks a two-credit part is worth. The nearer the two, the more rivals a fancy tips: a quarter and a bit
  // now, two in nine with the Capacitor.)
  const cost = costOf('ion-thruster');
  const one: Garage = { ...newGarage(1), credits: cost, slots: 1, shop: ['pulse-laser', 'ion-thruster', null, null, null] };
  const seeds = Array.from({ length: 200 }, (_, i) => 1 + i * 7919);
  const flies = (league: 'rookie' | 'club' | 'works', garage: Garage, round: number): number[] =>
    seeds.filter((seed) => mindBrain('allrounder', league).shop(garage, visit(round, { seed })).parts[0]?.id === 'pulse-laser');

  it('believes it all season in a league with a fancy, and in one without is never fond of the wrong one', () => {
    expect(costOf('pulse-laser')).toBe(cost);
    expect(LEAGUES.works.fancy).toBe(0);
    expect(LEAGUES.club.fancy).toBeGreaterThan(0);
    expect(flies('works', one, 0)).toEqual([]);
    // Some Club rivals, some seasons, take the laser — and most do not.
    const fond = flies('club', one, 0);
    expect(fond.length).toBeGreaterThan(0);
    expect(fond.length).toBeLessThan(seeds.length * 0.3);
    // The same rival is fond of the same part at every visit: it is its temperament, not a throw of the dice a shop.
    expect(flies('club', one, 1)).toEqual(fond);
    expect(flies('club', one, 2)).toEqual(fond);
  });

  it('keeps what it is fond of: the laser it flies is not swapped out for the thruster a Works rival would fit', () => {
    const flown: Garage = { ...one, parts: [mod('pulse-laser')], shop: ['ion-thruster', null, null, null, null] };
    expect(flies('works', flown, 5)).toEqual([]);
    // (More keep it than would have bought it: a rival that thinks it is worth a little benches the thruster for its next slot.)
    const kept = flies('club', flown, 5);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeGreaterThan(flies('club', one, 0).length);
    expect(kept.length).toBeLessThan(seeds.length * 0.6);
  });
});

describe('a rival managing its ship', () => {
  it('buys the mod that fills its last slot', () => {
    const eight = ['ion-thruster', 'torque-coil', 'winglets', 'air-brake', 'hull-plating', 'shield-cell', 'pulse-laser', 'capacitor'];
    const garage = big({ parts: eight.map((id) => mod(id)), shop: ['fusion-drive', 'fusion-drive', 'fusion-drive', null, null] });
    const after = works('racer').shop(garage, visit(5));
    expect(builtOf(after, 'fusion-drive')).toBeDefined();
    expect(after.parts).toHaveLength(MOST_SLOTS);
  });

  it('swaps a weak mod out of a full ship for a better one and sells it; a Rookie rival keeps what it has', () => {
    const nine = ['ion-thruster', 'torque-coil', 'winglets', 'air-brake', 'ground-effect', 'gyro', 'debris-scanner', 'afterburner', 'capacitor'];
    const garage = big({ parts: nine.map((id) => mod(id)), credits: 12, shop: ['fusion-drive', 'fusion-drive', 'fusion-drive', null, null] });
    const after = works('cornerer').shop(garage, visit(10));
    expect(after.parts.map((part) => part.id)).toContain('fusion-drive');
    expect(after.parts.map((part) => part.id)).not.toContain('capacitor');
    expect(after.bench).toHaveLength(0);
    expect(after.parts).toHaveLength(MOST_SLOTS);
    const rookie = mindBrain('cornerer', 'rookie').shop(garage, visit(10));
    expect(rookie.parts.map((part) => part.id)).toEqual(nine);
  });

  it('never gives up a mod it is known by for one it is not', () => {
    // The Gunship's ship is full and a third of it is guns: a drive is on offer, and the guns stay.
    const nine = ['pulse-laser', 'missile-rack', 'emp', 'ion-thruster', 'torque-coil', 'winglets', 'air-brake', 'ground-effect', 'gyro'];
    const garage = big({ parts: nine.map((id) => mod(id)), credits: 12, shop: ['fusion-drive', 'fusion-drive', 'fusion-drive', null, null] });
    const after = works('gunner').shop(garage, visit(10));
    for (const id of signatureOf('gunner')) expect(after.parts.map((part) => part.id)).toContain(id);
  });

  it('sells spares that will never be a star: a pair it thinks nothing of, and on the last visit one short of a third', () => {
    // A pair of Pulse Laser spares on a ship that is not known by its guns. Since 2026-12-15 a hit speeds the
    // shooter, so a star on a laser is worth a little to any ship, and a Works racer keeps them for it.
    const pair = big({ credits: 0, parts: [mod('ion-thruster'), mod('pulse-laser')], loose: ['pulse-laser', 'pulse-laser'] });
    expect(waitingOf(works('racer').shop(pair, visit(5)), 'pulse-laser')).toBe(2);
    // A Club rival that believes the laser worth less than nothing this season (its fancy) sees a star on it as
    // worth nothing at all, and lets the pair go; one that does not, keeps them.
    const club = mindBrain('racer', 'club');
    const tries = Array.from({ length: 40 }, (_, i) => i + 1);
    const sold = tries.filter((seed) => waitingOf(club.shop(pair, visit(5, { seed })), 'pulse-laser') === 0);
    expect(sold.length).toBeGreaterThan(0);
    expect(sold.length).toBeLessThan(tries.length);
    for (const seed of sold) {
      const after = club.shop(pair, visit(5, { seed }));
      // The mod itself it keeps: it was only the spares that were for nothing.
      expect(builtOf(after, 'pulse-laser')).toBeDefined();
    }
    // The Gunship is known by that laser, and keeps them.
    expect(waitingOf(works('gunner').shop(pair, visit(5)), 'pulse-laser')).toBe(2);
    // The last visit, a pair with no third in the window: sold for what they cost, because tomorrow there is no shop.
    const waiting = big({ credits: 0, parts: [mod('ion-thruster')], loose: ['ion-thruster', 'ion-thruster'] });
    expect(waitingOf(works('racer').shop(waiting, visit(ROUNDS - 1)), 'ion-thruster')).toBe(0);
    // Any earlier, a pair toward a star on what it flies is kept.
    expect(waitingOf(works('racer').shop(waiting, visit(5)), 'ion-thruster')).toBe(2);
    // And a Rookie rival never sells: what it has bought, it has.
    expect(waitingOf(mindBrain('racer', 'rookie').shop(pair, visit(5)), 'pulse-laser')).toBe(2);
  });

  it('fits the first copy of a part at once, and makes a star of the third spare', () => {
    const fresh: Garage = { ...newGarage(1), credits: 6, shop: ['ion-thruster', 'winglets', 'torque-coil', null, null] };
    const first = works('racer').shop(fresh, visit(0));
    expect(first.parts.length).toBeGreaterThanOrEqual(2);
    expect(first.loose).toEqual([]);
    // Two spares waiting and the third in the window: it is bought, and it is the star.
    const hunting = big({ credits: costOf('ion-thruster'), parts: [mod('ion-thruster')], loose: ['ion-thruster', 'ion-thruster'], shop: [null, 'ion-thruster', null, null, null] });
    const starred = works('racer').shop(hunting, visit(5));
    expect(builtOf(starred, 'ion-thruster')?.copies).toBe(COPIES_FOR[1]);
    expect(starred.loose).toEqual([]);
  });

  it('starts a star only while there is season enough to finish it', () => {
    // Nine mods, money, and one spare for one of them in the window: the first of the three it would take.
    const nine = ['ion-thruster', 'torque-coil', 'winglets', 'air-brake', 'fusion-drive', 'ground-effect', 'gyro', 'debris-scanner', 'afterburner'];
    const garage = big({ parts: nine.map((id) => mod(id)), credits: 12, shop: ['winglets', null, null, null, null] });
    const brain = works('racer');
    // Early on there are forty shops to come, and two more Winglets among them nearly for certain. With six
    // factions a part is a third rarer in a shop than with four, and this ship starts the star up to visit 3
    // (it was visit 4 and later with four factions).
    expect(waitingOf(brain.shop({ ...garage, shop: ['winglets', null, null, null, null] }, visit(1)), 'winglets')).toBeGreaterThan(0);
    // Three visits from the end there are not: the spare would hold its place for nothing, and is left.
    const late = brain.shop(garage, visit(ROUNDS - 3));
    expect(builtOf(late, 'winglets')?.copies).toBe(COPIES_FOR[0]);
    expect(waitingOf(late, 'winglets')).toBe(0);
  });

  it('buys experience when its ship is full, unless its league never does', () => {
    const flown = [mod('ion-thruster'), mod('winglets'), mod('torque-coil')];
    const full: Garage = { ...newGarage(1), credits: 12, parts: flown, shop: [null, null, null, null, null] };
    expect(LEAGUES.rookie.levels).toBe(0);
    const rookie = mindBrain('racer', 'rookie').shop(full, visit(1));
    expect([rookie.slots, rookie.xp, rookie.level, rookie.credits]).toEqual([full.slots, 0, 0, full.credits]);
    for (const league of ['club', 'works'] as const) {
      expect(LEAGUES[league].levels).toBe(1);
      expect(mindBrain('racer', league).shop(full, visit(1)).slots, league).toBeGreaterThan(full.slots);
    }
  });

  it('spends a level on a slot while there is a slot to have, in every league: the bench place is the last thing a level opens', () => {
    // A level waiting, one mod on a ship of three, nothing to buy and no money. While three alike made a mod
    // a ship with slots to spare was short of bench, to collect on, and the level went there. One copy is a
    // mod now: the sixth bench place is three credits, and a slot is only ever a level.
    const waiting: Garage = { ...newGarage(1), credits: 0, unlocks: 1, level: 1, parts: [mod('ion-thruster')], shop: [null, null, null, null, null] };
    for (const league of LEAGUE_IDS) {
      const after = mindBrain('racer', league).shop(waiting, visit(1));
      expect([after.slots, after.benchSlots, after.unlocks], league).toEqual([waiting.slots + 1, BENCH_START, 0]);
    }
    // With every slot had, the bench place is what is left for it.
    const grown = works('racer').shop({ ...waiting, slots: MOST_SLOTS }, visit(1));
    expect([grown.slots, grown.benchSlots, grown.unlocks]).toEqual([MOST_SLOTS, BENCH_MOST, 0]);
  });

  it('spends down before the end: in the last visit it keeps nothing back that would build something', () => {
    const garage = big({ parts: [mod('ion-thruster')], credits: 20, shop: ['torque-coil', 'torque-coil', 'torque-coil', 'winglets', 'winglets'] });
    // The Unbreakable is a saver: early on it holds some back for the interest, and in the last visit nothing.
    const saver = works('tank');
    expect(ECONOMIES.saver.keep).toBeGreaterThan(0);
    expect(saver.shop(garage, visit(3)).credits).toBeGreaterThanOrEqual(ECONOMIES.saver.keep);
    const last = saver.shop(garage, visit(ROUNDS - 1));
    expect(builtOf(last, 'torque-coil')).toBeDefined();
    // And a first spare that could never be a star today is not bought with the last of the money.
    expect(waitingOf(last, 'winglets')).toBe(0);
    // Near the cut, a saver is a spender.
    expect(builtOf(saver.shop(garage, visit(3, { risk: true })), 'torque-coil')).toBeDefined();
  });

  it('wants a navigator in time to steer at the first fork, and a Rookie rival not until later', () => {
    // Stage one: the ring has no fork yet. Money for one copy, and a choice: the Prospector, or armour. (It was the
    // Debris Scanner; that has grip as well now, and is bought for the grip whenever it is shown.)
    const choice = (seed: number, idle: number): Garage => ({
      ...newGarage(seed),
      slots: 4,
      // One copy's worth to spend, over what its league leaves in its pocket.
      credits: costOf('prospector') + idle,
      parts: [mod('ion-thruster')],
      shop: ['prospector', 'hull-plating', null, null, null],
    });
    const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
    const scanners = (brain: Brain, round: number, idle = 0): number =>
      seeds.filter((seed) => builtOf(brain.shop(choice(seed, idle), visit(round, { seed })), 'prospector') !== undefined).length;
    // A Works rival wants it from the first visit: every time.
    expect(LEAGUES.works.navFrom).toBeLessThan(4);
    expect(scanners(works('racer'), LEAGUES.works.navFrom)).toBe(seeds.length);
    // A Rookie rival buys one early only when it happens to like it — and wants it for steering only later.
    expect(LEAGUES.rookie.navFrom).toBeGreaterThan(4);
    const rookie = mindBrain('racer', 'rookie');
    const early = scanners(rookie, 2, LEAGUES.rookie.idle);
    const late = scanners(rookie, LEAGUES.rookie.navFrom, LEAGUES.rookie.idle);
    expect(early).toBeLessThan(seeds.length * 0.6);
    expect(late).toBeGreaterThan(early);
  });

  it('is the same visit twice, changes nothing it was handed, and never overspends or overfills', () => {
    for (const league of LEAGUE_IDS) {
      for (const rival of TAME) {
        const brain = brainOf(rival.style, league);
        let garage = newGarage(77, rival.hull);
        for (let round = 0; round < 6; round += 1) {
          const before = JSON.stringify(garage);
          const layout = circuitFor(77, round);
          const after = brain.shop(garage, visit(round, { seed: 77, layout }));
          expect(JSON.stringify(garage)).toBe(before);
          expect(brain.shop(garage, visit(round, { seed: 77, layout }))).toEqual(after);
          expect(after.credits).toBeGreaterThanOrEqual(0);
          expect(after.parts.length).toBeLessThanOrEqual(after.slots);
          expect(benchUsed(after)).toBeLessThanOrEqual(after.benchSlots);
          // Paid as a race would pay it, and a level's worth of experience, before the next visit.
          garage = { ...after, credits: after.credits + 7 };
        }
      }
    }
  });
});

describe('a rival taking an augment', () => {
  it('takes the one worth most to the ship, not the one its style leans to', () => {
    const garage = big({ parts: [mod('ion-thruster'), mod('winglets')] });
    // Overclock is worth next to nothing and Downforce the most of all: every rival that judges well knows it.
    for (const rival of TAME) {
      expect(works(rival.style).augment(garage, ['overclock', 'downforce', 'clean-air'], visit(4)), rival.style).toBe('downforce');
    }
    // The old judgement scored a rule flat and a stat by the style's lean.
    expect(stockBrain('racer').augment(garage, ['overtuned', 'downforce', 'second-wind'], visit(4))).toBe('overtuned');
  });

  it('values money by the season left to spend it in', () => {
    const garage = big({ parts: [mod('ion-thruster')] });
    const brain = works('racer');
    // A Sponsor with twelve races to run is worth more than Clean Air; with four, less.
    expect(brain.augment(garage, ['sponsor', 'clean-air'], visit(4))).toBe('sponsor');
    expect(brain.augment(garage, ['sponsor', 'clean-air'], visit(12))).toBe('clean-air');
  });
});

describe('brains are handed in', () => {
  it('lets a tool put any judgement in any seat: a field that buys nothing ends its first visits with nothing', () => {
    const idle: Brains = (racer) => (racer.style === undefined ? undefined : { ...stockBrain(racer.style), shop: (garage) => garage });
    let season: Season = newSeason(5, { style: 'allrounder', brains: idle });
    for (let step = 0; step < 4; step += 1) season = playRound(season, undefined, false, { film: false, brains: idle }).season;
    for (const racer of season.racers) {
      expect(racer.garage.parts).toHaveLength(0);
      expect(racer.garage.loose).toHaveLength(0);
    }
    // And the rivals' own, when nothing is handed in.
    const stock = newSeason(5, { style: 'allrounder' });
    expect(stock.racers.some((racer) => racer.garage.loose.length + racer.garage.parts.length > 0)).toBe(true);
    expect(stockBrains(stock.racers[1] as Season['racers'][number], stock)).toBe(brainOf('gunner', DEFAULT_LEAGUE));
    expect(stockBrains(newSeason(5).racers[0] as Season['racers'][number], stock)).toBeUndefined();
  });

  it('keeps the league a season was started in, and holds nobody back in a league that declares no handicap', () => {
    for (const league of LEAGUE_IDS) {
      let season = newSeason(3, { style: 'allrounder', league, pacing: 0 });
      expect(season.league).toBe(league);
      season = playRound(season, undefined, false, { film: false }).season;
      expect(season.league).toBe(league);
      for (const racer of season.racers) {
        const entrant = entrantOf(season, racer, ARENA);
        expect(entrant.handicap).toBe(racer.isPlayer ? undefined : handicapOf(league));
      }
    }
    expect(newSeason(3).league).toBe(DEFAULT_LEAGUE);
  });
});

describe('nerve in the dash', () => {
  it('sends a rival after a reward somebody ahead wants only sometimes, and then only one it wants more than what is left', () => {
    let bolds = 0;
    let dashes = 0;
    for (const seed of [3, 7, 11, 19, 23, 31, 42, 77]) {
      let season = newSeason(seed, { style: 'allrounder', pacing: 0, league: 'works' });
      for (let guard = 0; guard < 40 && !season.over; guard += 1) {
        const result = playRound(season, undefined, true, { film: false });
        season = result.season;
        if (season.dash !== true) continue;
        dashes += 1;
        const rewards = dashOf(season);
        const { targets, bold } = dashAims(season, rewards);
        bolds += bold.size;
        const plain = season.racers.filter((racer) => !racer.out && !bold.has(racer.id));
        const taken = plain.map((racer) => targets.get(racer.id));
        expect(new Set(taken).size).toBe(plain.length);
        for (const id of bold) expect(taken).toContain(targets.get(id));
        // The same question, asked twice, has the same answer.
        expect(dashAims(season, rewards)).toEqual({ targets, bold });
      }
    }
    expect(dashes).toBeGreaterThan(8);
    // It happens, and it is not the rule.
    expect(bolds).toBeGreaterThan(0);
    expect(bolds).toBeLessThan(dashes * 3);
  });
});
