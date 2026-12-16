import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/sim/rng';
import { AUGMENTS, augmentById, dealAugments, perksOf } from '../../src/arena/sim/augments';
import { pickAugment, STYLES, type Style } from '../../src/arena/sim/bots';
import { statsOf } from '../../src/arena/sim/build';
import { ARENA } from '../../src/arena/sim/circuit';
import { augmentText } from '../../src/arena/sim/describe';
import { FACTIONS } from '../../src/arena/sim/parts';
import {
  garageStats,
  interestOn,
  newGarage,
  supplyOf,
  payoutFor,
  reroll,
  rerollPrice,
  sureIncome,
  takeAugment,
  type Garage,
} from '../../src/arena/sim/garage';
import { runRace, type Entrant } from '../../src/arena/sim/race';
import {
  activeRacers,
  chooseAugment,
  circuitOf,
  dashDue,
  endStage,
  entrantOf,
  gridOf,
  newSeason,
  playerOf,
  playRound,
  withPlayerGarage,
  type Season,
} from '../../src/arena/sim/season';
import {
  AUGMENT_CHOICES,
  BASE_INCOME,
  STAGE_END,
  INTEREST_MOST,
  INTEREST_PER,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  FACTION_SETS,
  KIT,
  XP_FOR,
} from '../../src/arena/sim/tuning';

/**
 * An augment is taken once and kept all season, so each one is pinned to do
 * what its one line says — and the offer is pinned to be a real choice.
 */

const SEEDS = [3, 17, 101, 2024, 9001];

describe('the catalogue', () => {
  it('gives every augment a name, a line, and something it actually does', () => {
    expect(new Set(AUGMENTS.map((a) => a.id)).size).toBe(AUGMENTS.length);
    for (const augment of AUGMENTS) {
      expect(augmentText(augment).length).toBeGreaterThan(5);
      const does =
        (augment.gives !== undefined && Object.keys(augment.gives).length > 0) ||
        augment.emblem !== undefined ||
        augment.credits !== undefined ||
        augment.slot === true ||
        augment.keystone !== undefined ||
        augment.reserves === true ||
        augment.supply === true;
      expect(does).toBe(true);
    }
  });

  it('deals distinct augments, never one already held, the same for the same seed', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      const held = ['sponsor', 'overtuned'];
      const offer = dealAugments(held, true, makeRng(seed), AUGMENT_CHOICES);
      expect(offer).toHaveLength(AUGMENT_CHOICES);
      expect(new Set(offer).size).toBe(AUGMENT_CHOICES);
      for (const id of offer) expect(held).not.toContain(id);
      expect(dealAugments(held, true, makeRng(seed), AUGMENT_CHOICES)).toEqual(offer);
    }
  });

  it('does not offer a slot to a ship that cannot grow', () => {
    for (let seed = 0; seed < 200; seed += 1) {
      expect(dealAugments([], false, makeRng(seed), AUGMENT_CHOICES)).not.toContain('extra-bay');
    }
  });
});

describe('what an augment does', () => {
  it('adds its stat to the ship', () => {
    expect(statsOf([], ['overtuned']).speed).toBe(18);
    expect(statsOf([], ['reinforced']).hull).toBe(statsOf([]).hull + 45);
    expect(statsOf([], ['steady-hands']).steady).toBe(0);
    expect(statsOf([], ['second-wind']).stall).toBe(0.7);
  });

  it('counts an emblem as a part toward its faction, and there is one for each faction and no other', () => {
    const one = [{ id: 'ion-thruster', copies: 3 }];
    expect(statsOf(one).leagues.find((l) => l.key === 'aegis')?.level).toBe(0);
    // Ion Thruster is Aegis: an Aegis emblem makes two of those.
    const withEmblem = statsOf(one, ['emblem-aegis']);
    expect(withEmblem.leagues.find((l) => l.key === 'aegis')?.level).toBe(1);
    expect(withEmblem.shield - statsOf(one).shield).toBe(FACTION_SETS.aegis[0].shield);
    // It is not a part of any type.
    expect(withEmblem.types).toEqual(statsOf(one).types);
    expect(AUGMENTS.filter((a) => a.kind === 'emblem').map((a) => a.emblem).sort()).toEqual([...FACTIONS].sort());
  });

  it('keeps a ship out of the debris with Clean Air', () => {
    for (const seed of SEEDS) {
      const clean = runRace(ARENA, [{ id: 'a', name: 'a', parts: [], augments: ['clean-air'] }], seed);
      expect(clean.reports[0]?.taken.debris).toBe(0);
      const plain = runRace(ARENA, [{ id: 'a', name: 'a', parts: [] }], seed);
      expect(plain.reports[0]?.taken.debris).toBeGreaterThan(0);
    }
  });

  it('never runs wide with Steady Hands', () => {
    for (const seed of SEEDS) {
      const race = runRace(ARENA, [{ id: 'a', name: 'a', parts: [], augments: ['steady-hands'] }], seed);
      expect(race.reports[0]?.wide).toBe(0);
    }
  });

  it('hands over what it hands over the moment it is taken, and only once', () => {
    const garage = newGarage(1);
    const rich = takeAugment(garage, 'windfall');
    expect(rich.credits).toBe(garage.credits + 10);
    expect(takeAugment(rich, 'windfall')).toBe(rich);
    expect(takeAugment(garage, 'extra-bay').slots).toBe(garage.slots + 1);
    expect(takeAugment({ ...garage, slots: MOST_SLOTS }, 'extra-bay').slots).toBe(MOST_SLOTS);
  });

  it('pays the money ones: a sponsor every race, a banker more interest', () => {
    const garage: Garage = { ...newGarage(1), credits: INTEREST_PER * 10 };
    expect(payoutFor(garage, 6).total).toBe(BASE_INCOME + INTEREST_MOST);
    expect(payoutFor(takeAugment(garage, 'sponsor'), 6).total).toBe(BASE_INCOME + INTEREST_MOST + 2);
    expect(payoutFor(takeAugment(garage, 'banker'), 6).interest).toBe(INTEREST_MOST + 3);
    expect(interestOn(INTEREST_PER * 10, 3)).toBe(INTEREST_MOST + 3);
    expect(perksOf(['sponsor', 'dealer'])).toEqual({ income: 2, interest: 0, rerolls: 1 });
  });

  it('makes the first reroll of every shop free with a Dealer', () => {
    const garage = takeAugment(newGarage(3), 'dealer');
    expect(rerollPrice(garage)).toBe(0);
    const once = reroll(garage, 3);
    expect(once.credits).toBe(garage.credits);
    expect(rerollPrice(once)).toBe(REROLL_COST);
    expect(reroll(once, 3).credits).toBe(once.credits - REROLL_COST);
    // A new shop after a race gives the free one back.
    expect(rerollPrice(reroll(reroll(once, 3), 3, true))).toBe(0);
  });
});

describe('the money, flattened', () => {
  it('pays the winner only a little more than the back of the field', () => {
    const garage = newGarage(1);
    const first = payoutFor(garage, 1).total;
    const last = payoutFor(garage, 6).total;
    expect(first).toBeGreaterThan(last);
    // A third more at most: winning is for points.
    expect(first / last).toBeLessThanOrEqual(4 / 3);
    expect(PLACE_INCOME.slice(3).every((n) => n === 0)).toBe(true);
  });

  it('says what the next race will pay whatever happens in it', () => {
    const garage: Garage = { ...newGarage(1), credits: INTEREST_PER * 2 };
    expect(sureIncome(garage)).toBe(BASE_INCOME + 2);
    expect(sureIncome(takeAugment(garage, 'sponsor'))).toBe(BASE_INCOME + 2 + 2);
  });
});

describe('augments in a season', () => {
  /** Play as a person would: the player's seat has no style, and takes the first augment offered. */
  function playAsPerson(seed: number): { offers: (readonly string[])[]; season: Season; cutRounds: number[] } {
    let season = newSeason(seed);
    const offers: (readonly string[])[] = [];
    const cutRounds: number[] = [];
    while (!season.over) {
      const result = playRound(season, ARENA);
      season = result.season;
      if (season.offer !== undefined) {
        offers.push(season.offer);
        cutRounds.push(result.round + 1);
        season = chooseAugment(season, season.offer[0] as string);
        expect(season.offer).toBeUndefined();
      }
    }
    return { offers, season, cutRounds };
  }

  it('offers the player three at the end of each stage they survive, and nothing otherwise', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { offers, season, cutRounds } = playAsPerson(seed);
      for (const offer of offers) expect(offer).toHaveLength(AUGMENT_CHOICES);
      for (const round of cutRounds) expect(STAGE_END as readonly number[]).toContain(round);
      // One for the hull, held from the start, and one for each stage ended.
      expect(playerOf(season).garage.augments).toHaveLength(1 + offers.length);
      expect(offers.length).toBeLessThanOrEqual(STAGE_END.length);
    }
  });

  it('gives every rival still in at the end of a stage an augment too', () => {
    let season = newSeason(12, 'allrounder');
    let cuts = 0;
    while (!season.over) {
      const result = playRound(season, ARENA);
      season = result.season;
      // A stage has ended wherever a dash was flown, cut or no cut.
      if (result.dash === undefined || season.over) continue;
      cuts += 1;
      for (const racer of season.racers) {
        // Its hull's rule, and one for each stage ended.
        if (!racer.out) expect(racer.garage.augments).toHaveLength(1 + cuts);
      }
    }
    expect(cuts).toBeGreaterThan(0);
  });

  it('puts the augment on the ship that races', () => {
    let season = newSeason(5);
    while (!season.over && season.offer === undefined) season = playRound(season, ARENA).season;
    if (season.offer === undefined) return;
    const before = garageStats(playerOf(season).garage);
    // Whatever is offered, a stat augment is the easy one to see: take one if there is one.
    const pick = season.offer.find((id) => augmentById(id).gives?.speed !== undefined) ?? season.offer[0];
    season = chooseAugment(season, pick as string);
    const after = garageStats(playerOf(season).garage);
    expect(playerOf(season).garage.augments).toContain(pick);
    if (augmentById(pick as string).gives?.speed !== undefined) {
      expect(after.speed).toBeGreaterThan(before.speed);
    }
    const result = playRound(season, ARENA);
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    expect(result.entrants[me]?.augments).toContain(pick);
  });

  it('will not take an augment that was not offered', () => {
    let season = newSeason(5);
    while (!season.over && season.offer === undefined) season = playRound(season, ARENA).season;
    if (season.offer === undefined) return;
    const stranger = AUGMENTS.find((a) => !season.offer?.includes(a.id))?.id ?? '';
    expect(chooseAugment(season, stranger)).toBe(season);
  });

  it('has every style choose something from any offer', () => {
    for (const style of Object.keys(STYLES) as Style[]) {
      for (let seed = 0; seed < 20; seed += 1) {
        const offer = dealAugments([], true, makeRng(seed), AUGMENT_CHOICES);
        expect(offer).toContain(pickAugment(newGarage(seed), style, offer, 3));
      }
    }
  });
});

describe('the augments that change a build or a season (since twenty-three)', () => {
  const level = (stats: ReturnType<typeof statsOf>, key: string): number => stats.leagues.find((l) => l.key === key)?.count ?? 0;

  it('counts two more toward the set held most of with a Keystone — the first of two level ones — and nothing toward none', () => {
    // Ion Thruster is Aegis, Debris Scanner and Torque Coil are Drift.
    const ship = [{ id: 'ion-thruster', copies: 1 }, { id: 'debris-scanner', copies: 1 }, { id: 'torque-coil', copies: 1 }];
    expect(level(statsOf(ship, ['keystone']), 'drift')).toBe(level(statsOf(ship), 'drift') + 2);
    expect(level(statsOf(ship, ['keystone']), 'aegis')).toBe(level(statsOf(ship), 'aegis'));
    // Level: the first in FACTIONS order.
    const level2 = [{ id: 'ion-thruster', copies: 1 }, { id: 'torque-coil', copies: 1 }];
    const first = FACTIONS.find((f) => level(statsOf(level2), f) === 1) as string;
    expect(level(statsOf(level2, ['keystone']), first)).toBe(3);
    // An emblem counts first: it can make the set the Keystone adds to.
    expect(level(statsOf(ship, ['emblem-aegis', 'emblem-aegis', 'keystone']), 'aegis')).toBe(5);
    expect(statsOf([], ['keystone']).leagues.every((l) => l.count === 0)).toBe(true);
    // A set, and nothing of a type.
    expect(statsOf(ship, ['keystone']).types).toEqual(statsOf(ship).types);
  });

  it('counts the bench toward its sets with Reserves, and nothing else of it: not its stats, not its type, and nothing at all without', () => {
    const ship = [{ id: 'torque-coil', copies: 1 }];
    const bench = [{ id: 'debris-scanner', copies: 3 }];
    expect(level(statsOf(ship, [], bench), 'drift')).toBe(1);
    const reserved = statsOf(ship, ['reserves'], bench);
    expect(level(reserved, 'drift')).toBe(2);
    expect(reserved.leagues.find((l) => l.key === 'drift')?.level).toBe(1);
    expect(reserved.types).toEqual(statsOf(ship).types);
    // What a set gives is the ship's; what the benched mod gives is not.
    expect(reserved.thread).toBe(statsOf(ship, [], []).thread);
    // A garage is counted with its bench, and a race with the entrant's.
    const garage: Garage = { ...newGarage(1), parts: ship, bench, augments: ['reserves'] };
    expect(garageStats(garage).leagues.find((l) => l.key === 'drift')?.level).toBe(1);
  });

  it('sends a copy of the mod nearest its next star with a Supply Line, the moment it is taken', () => {
    const garage: Garage = {
      ...newGarage(1),
      parts: [{ id: 'ion-thruster', copies: 1 }, { id: 'fusion-drive', copies: 1 }],
      loose: Array.from({ length: KIT - 1 }, () => 'ion-thruster'),
    };
    // Ion Thruster has every spare but one waiting: one more is its star.
    expect(supplyOf(garage)).toBe('ion-thruster');
    const taken = takeAugment(garage, 'supply-line');
    expect(taken.parts.find((p) => p.id === 'ion-thruster')?.copies).toBe(1 + KIT);
    expect(taken.loose).toEqual([]);
    // Level spares: the dearer.
    expect(supplyOf({ ...garage, loose: [] })).toBe('fusion-drive');
    // Nothing held, nothing sent; nothing taken twice.
    expect(supplyOf(newGarage(1))).toBeUndefined();
    expect(takeAugment(taken, 'supply-line')).toBe(taken);
  });

  it('delivers again at every stage end after, and to nobody without one', () => {
    let season = newSeason(7);
    while (!dashDue(season)) {
      // Held at the dash, for a person to fly.
      season = playRound(season, undefined, true).season;
      if (season.offer !== undefined) season = chooseAugment(season, season.offer[0] as string);
    }
    const give = (augments: readonly string[]): Season =>
      withPlayerGarage(season, {
        ...playerOf(season).garage,
        parts: [{ id: 'ion-thruster', copies: 1 }],
        bench: [],
        loose: Array.from({ length: KIT - 1 }, () => 'ion-thruster'),
        augments: [...playerOf(season).garage.augments, ...augments],
      });
    const held = playerOf(endStage(give(['supply-line']), []).season).garage;
    const bare = playerOf(endStage(give([]), []).season).garage;
    expect(held.parts.find((p) => p.id === 'ion-thruster')?.copies).toBe(1 + KIT);
    expect(bare.parts.find((p) => p.id === 'ion-thruster')?.copies).toBe(1);
  });

  it('pays experience after every race with a Scholar, as a Ledger pays it', () => {
    const total = (g: Garage): number => XP_FOR.slice(0, g.level).reduce((a, b) => a + b, 0) + g.xp;
    let season = newSeason(11);
    // Past the pacing laps, to a championship race: what pays experience by the race.
    while (season.pacing > 0) season = playRound(season).season;
    const plain = playRound(season).season;
    const scholar: Season = { ...season, racers: season.racers.map((r) => (r.isPlayer ? { ...r, garage: { ...r.garage, augments: [...r.garage.augments, 'scholar'] } } : r)) };
    const studied = playRound(scholar).season;
    expect(total(playerOf(studied).garage) - total(playerOf(plain).garage)).toBe(2);
  });

  it('keeps a vault with a Strongroom, without a Vault part aboard', () => {
    const garage: Garage = { ...newGarage(1), augments: ['strongroom'] };
    const into = payoutFor(garage, 5, 0, { wrecks: 0, caused: 0, gained: 0, stageEnds: false, banking: true });
    expect(into.lines.find((line) => line.kind === 'vault')?.amount).toBe(-2);
    const opens = payoutFor({ ...garage, vault: 6 }, 5, 0, { wrecks: 0, caused: 0, gained: 0, stageEnds: true, banking: true });
    expect(opens.lines.filter((line) => line.kind === 'vault').map((line) => line.amount)).toEqual([-2, 16]);
  });

  it('gives a little momentum of its own with Cadence, carried from race to race', () => {
    const stats = statsOf([], ['cadence']);
    expect(stats.tempo).toBeCloseTo(0.05, 9);
    expect(stats.carry).toBe(true);
  });

  /** Ten ships of a season part way through it, as entrants, on its circuit and its grid. */
  const midSeason = (() => {
    let season = newSeason(1, 'allrounder', 0);
    while (season.round < 6) {
      season = playRound(season).season;
      if (season.offer !== undefined) season = chooseAugment(season, season.offer[0] as string);
    }
    const layout = circuitOf(season);
    const entrants = activeRacers(season).map((r) => entrantOf(season, r, layout));
    const grid = gridOf(season).map((id) => entrants.findIndex((e) => e.id === id));
    return { entrants, layout, grid };
  })();
  /** The field, the one at `who` holding `extra` too: a race of it, on `dice`. */
  const raceWith = (who: number, extra: readonly string[], dice: number) => {
    const { entrants, layout, grid } = midSeason;
    const field: Entrant[] = entrants.map((e, i) => (i === who ? { ...e, augments: [...(e.augments ?? []), ...extra] } : e));
    return runRace(layout, field, dice, { grid, film: false }).reports[who];
  };

  it('restarts a wreck at full speed with Hot Restart: less lost to it, race for race', () => {
    // A field late in a season, where the guns have stars: since 2026-12-16 the field at race seven above is
    // wrecked too seldom to find five races where a ship wrecks as often either way.
    const late = (() => {
      let season = newSeason(1, 'allrounder', 0);
      while (season.round < 13) {
        season = playRound(season).season;
        if (season.offer !== undefined) season = chooseAugment(season, season.offer[0] as string);
      }
      const layout = circuitOf(season);
      const entrants = activeRacers(season).map((r) => entrantOf(season, r, layout));
      const grid = gridOf(season).map((id) => entrants.findIndex((e) => e.id === id));
      return { entrants, layout, grid };
    })();
    const raceLate = (who: number, extra: readonly string[], dice: number) => {
      const field: Entrant[] = late.entrants.map((e, i) => (i === who ? { ...e, augments: [...(e.augments ?? []), ...extra] } : e));
      return runRace(late.layout, field, dice, { grid: late.grid, film: false }).reports[who];
    };
    let pairs = 0;
    let plain = 0;
    let hot = 0;
    for (let k = 0; k < 80; k += 1) {
      const who = k % late.entrants.length;
      const a = raceLate(who, [], 1000 + k);
      const b = raceLate(who, ['hot-restart'], 1000 + k);
      // The same race until the first restart: where it wrecked as often either way, what each wreck cost.
      if (a === undefined || b === undefined || a.wrecks === 0 || a.wrecks !== b.wrecks) continue;
      pairs += 1;
      plain += a.wreckLost;
      hot += b.wreckLost;
    }
    expect(pairs).toBeGreaterThanOrEqual(5);
    // The stall itself is most of what a wreck costs; the climb back up to speed is the rest, and it is gone.
    expect(hot).toBeLessThan(plain * 0.9);
  });

  it('is quicker in the back half of the field with Underdog, and is no different alone', () => {
    // A race is chaos after the first thing that differs, so this is a count, not a race-by-race rule. Since a hit
    // became pace for the shooter (2026-12-15) it is more chaos than it was: over 40 races Underdog was faster 19
    // times to 12, where it had been more than two to one, and over 160 it gains 0.14 s a race, faster 75 times to 64.
    // So the average over 160 is what is held, to the same bar as before.
    const races = 160;
    let faster = 0;
    let slower = 0;
    let gained = 0;
    for (let k = 0; k < races; k += 1) {
      const who = k % 10;
      const a = raceWith(who, [], 2000 + k);
      const b = raceWith(who, ['underdog'], 2000 + k);
      if ((b?.time ?? 0) < (a?.time ?? 0)) faster += 1;
      if ((b?.time ?? 0) > (a?.time ?? 0)) slower += 1;
      gained += (a?.time ?? 0) - (b?.time ?? 0);
    }
    expect(faster).toBeGreaterThan(slower);
    expect(gained / races).toBeGreaterThan(0.1);
    for (const seed of SEEDS) {
      const alone = runRace(ARENA, [{ id: 'a', name: 'a', parts: [] }], seed).reports[0]?.time;
      expect(runRace(ARENA, [{ id: 'a', name: 'a', parts: [], augments: ['underdog'] }], seed).reports[0]?.time).toBe(alone);
    }
  });
});
