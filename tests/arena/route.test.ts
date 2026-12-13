import { describe, expect, it } from 'vitest';
import { statsOf, type Owned } from '../../src/arena/sim/build';
import {
  apart,
  ARENA,
  legalPlan,
  readingOf,
  ringPlan,
  TESSALY_RING,
  withArm,
  type Plan,
} from '../../src/arena/sim/circuit';
import { buyNav, navPrice, newGarage, planArm } from '../../src/arena/sim/garage';
import { makeRng } from '../../src/sim/rng';
import { FLAG, paceOf, runRace, speedLimit, type Entrant, type Race } from '../../src/arena/sim/race';
import { bestPlan, estimateLap, readArms } from '../../src/arena/sim/route';
import {
  newSeason,
  PACE_SHIPS,
  keenOf,
  playRound,
  reachOf,
  rivalPlan,
  stagesOpen,
  wanders,
  type Season,
} from '../../src/arena/sim/season';
import {
  CUT_AFTER,
  DOCK_MEND,
  KEEN,
  KEEN_PAY,
  LANE_HOLD,
  NAV_COST,
  NAV_KEEN,
  NAV_OPENS,
  PACING_LAPS,
  ROUNDS,
  SALVAGE_PAY,
  STORM_CHARGE,
  WELL_GRIP,
} from '../../src/arena/sim/tuning';

/**
 * The route: every side of the circuit has the ring through it and outings off
 * it, and the outings open as the season goes. What is pinned here is that an
 * outing is a real road — it starts and ends where the ring does, it is as
 * long as it was drawn and no ship reaches across from another — that the cuts
 * and a navigation system decide which of them a ship may plan, and that each
 * does the one thing a player is told it does.
 */

const ship = (
  name: string,
  parts: readonly (readonly [string, number])[] = [],
  plan?: Plan,
  reach = 3,
): Entrant => ({
  id: name,
  name,
  parts: parts.map(([id, copies]): Owned => ({ id, copies })),
  ...(plan === undefined ? {} : { plan, reach }),
});

const RING = ringPlan(ARENA);
const fork = (name: string) => {
  const found = ARENA.forks.find((f) => f.id === name);
  if (found === undefined) throw new Error(`no fork ${name}`);
  return found;
};
const arm = (forkName: string, armName: string) => {
  const found = fork(forkName).arms.find((a) => a.name === armName);
  if (found === undefined) throw new Error(`no arm ${armName}`);
  return found;
};
const way = (forkName: string, armName: string, from: Plan = RING): Plan =>
  withArm(from, fork(forkName).sector, arm(forkName, armName).route);

const BOW = way('east', 'The Long Bow');
const SLING = way('east', 'The Sling');
const BREAKERS = way('west', 'The Breakers');
const ION = way('west', 'The Ion Lane');
const PIT = way('north', 'The Pit Lane');
const SALVAGE = way('south', 'The Salvage Lane');
const ALL = [BOW, SLING, BREAKERS, ION, PIT, SALVAGE];
const LOOPS = ['east', 'west'];
const LANES = ['north', 'south'];

/** Which road a ship is on at a tick of a race, by the plan it flew. */
const roadAt = (race: Race, s: number, tick: number): number => {
  const d = race.frames[tick]?.[s]?.d ?? 0;
  if (d < 0) return ARENA.road[(((Math.floor(d) % ARENA.length) + ARENA.length) % ARENA.length)] as number;
  return readingOf(ARENA, race.plans[s] as Plan).road[Math.floor(d) % ARENA.length] as number;
};

const count = (plan: Plan, key: 'debris' | 'storm' | 'well' | 'dock' | 'salvage'): number => {
  const reading = readingOf(ARENA, plan);
  let n = 0;
  for (let u = 0; u < ARENA.length; u += 1) n += reading[key][u] as number;
  return n;
};

describe('the four sides', () => {
  it('leaves the lap exactly as long as it was: a fork in the middle of each side, and plain ring between', () => {
    expect(ARENA.length).toBe(1663);
    expect(TESSALY_RING.sectors).toHaveLength(9);
    expect(ARENA.sectors).toBe(9);
    // Every other sector is a fork, and the ones between have one road.
    expect(TESSALY_RING.sectors.map((sector) => sector.routes.length > 1)).toEqual([
      false, true, false, true, false, true, false, true, false,
    ]);
  });

  it('forks in the middle of a side, not at its corners', () => {
    // A straight is 380 long: its fork starts and ends well inside it.
    const south = fork('south');
    expect(south.start).toBeGreaterThan(40);
    expect(south.end).toBeLessThan(380 - 40);
    // An end's fork is the chicane and the straights either side of it: the
    // sweep before and the hairpin after are plain ring, where everybody is together.
    for (const id of ['east', 'west']) {
      const f = fork(id);
      const before = ARENA.corners.filter((c) => c.end <= Math.ceil(f.start) && c.end > f.start - 140);
      const after = ARENA.corners.filter((c) => c.start >= Math.floor(f.end) && c.start < f.end + 10);
      expect(before.map((c) => c.radius)).toEqual([84]);
      expect(after.map((c) => c.radius)).toEqual([40]);
    }
  });

  it('are south, east, north and west, in the order they are flown, the ring first on each', () => {
    expect(ARENA.forks.map((f) => f.id)).toEqual(['south', 'east', 'north', 'west']);
    for (const f of ARENA.forks) {
      expect(f.arms.length).toBeGreaterThanOrEqual(2);
      expect(f.arms[0]?.route).toBe(0);
      expect(f.arms[0]?.stage).toBe(0);
    }
    expect(fork('east').arms).toHaveLength(3);
    expect(fork('west').arms).toHaveLength(3);
    expect(fork('north').arms).toHaveLength(2);
    expect(fork('south').arms).toHaveLength(2);
  });

  it('gives an end a loop much longer than the ring, and a straight a lane a little longer', () => {
    for (const id of LOOPS) {
      const ring = fork(id).arms[0]?.length ?? 0;
      for (const a of fork(id).arms.slice(1)) expect(a.length).toBeGreaterThan(ring * 1.4);
    }
    for (const id of LANES) {
      const ring = fork(id).arms[0]?.length ?? 0;
      for (const a of fork(id).arms.slice(1)) {
        expect(a.length).toBeGreaterThan(ring);
        expect(a.length).toBeLessThan(ring * 1.25);
      }
    }
  });

  it('opens one outing on every side at the first cut, and a longer one at each cut after', () => {
    const stage = (id: string, name: string): number => arm(id, name).stage;
    expect(stage('south', 'The Salvage Lane')).toBe(1);
    expect(stage('east', 'The Long Bow')).toBe(1);
    expect(stage('north', 'The Pit Lane')).toBe(1);
    expect(stage('west', 'The Breakers')).toBe(1);
    expect(stage('west', 'The Ion Lane')).toBe(2);
    expect(stage('east', 'The Sling')).toBe(3);
    // Every side has something at the first cut, and each cut after it adds a road longer than the last.
    for (const f of ARENA.forks) expect(f.arms.some((a) => a.stage === 1)).toBe(true);
    const longest = (s: number): number =>
      Math.max(...ARENA.forks.flatMap((f) => f.arms.filter((a) => a.stage === s).map((a) => a.length)));
    expect(longest(2)).toBeGreaterThan(longest(1));
    expect(longest(3)).toBeGreaterThan(longest(2));
  });

  it('counts the cuts as the season goes', () => {
    expect(CUT_AFTER).toEqual([4, 6, 8]);
    expect(Array.from({ length: ROUNDS }, (_, round) => stagesOpen(round))).toEqual([0, 0, 0, 0, 1, 1, 2, 2, 3, 3]);
  });
});

describe('a plan, read as a lap', () => {
  it('is the ring itself when it never leaves it', () => {
    expect(readingOf(ARENA, RING)).toBe(ARENA);
  });

  it('changes nothing outside the sector its outing is in', () => {
    for (const plan of ALL) {
      const reading = readingOf(ARENA, plan);
      const sector = plan.findIndex((route) => route !== 0);
      for (let u = 0; u < ARENA.length; u += 1) {
        if ((ARENA.road[u] as number) >> 3 === sector) continue;
        expect(reading.radius[u]).toBe(ARENA.radius[u]);
        expect(reading.rate[u]).toBe(1);
        expect(reading.debris[u]).toBe(ARENA.debris[u]);
        expect(reading.road[u]).toBe(ARENA.road[u]);
      }
    }
  });

  it('covers the ring slower on an outing, by exactly how much longer the outing is', () => {
    for (const f of ARENA.forks) {
      for (const a of f.arms.slice(1)) {
        const reading = readingOf(ARENA, withArm(RING, f.sector, a.route));
        const u = Math.ceil(f.start) + 5;
        expect(reading.rate[u]).toBeCloseTo((f.end - f.start) / a.length, 5);
        expect(reading.rate[u] as number).toBeLessThan(1);
        // Flown at one unit of road a unit, the outing is as long as it was drawn.
        let road = 0;
        for (let i = Math.ceil(f.start); i < Math.ceil(f.end); i += 1) road += 1 / (reading.rate[i] as number);
        expect(road).toBeGreaterThan(a.length - 3);
        expect(road).toBeLessThan(a.length + 3);
      }
    }
  });

  it('has no corner to run wide in on any outing — they are banked — and two on the ring through each end', () => {
    const tightIn = (plan: Plan, f: { start: number; end: number }): number =>
      readingOf(ARENA, plan).corners.filter((c) => c.tight && c.start >= Math.floor(f.start) && c.start < f.end)
        .length;
    for (const f of ARENA.forks) {
      expect(tightIn(RING, f)).toBe(LOOPS.includes(f.id) ? 2 : 0);
      for (const a of f.arms.slice(1)) expect(tightIn(withArm(RING, f.sector, a.route), f)).toBe(0);
    }
  });

  it('makes each outing of the one thing it is said to be made of', () => {
    const ringDebris = count(RING, 'debris');
    expect(ringDebris).toBeGreaterThan(100);
    expect(count(BREAKERS, 'debris')).toBeGreaterThan(ringDebris + 50);
    expect(count(ION, 'storm')).toBeGreaterThan(100);
    expect(count(SLING, 'well')).toBeGreaterThan(100);
    expect(count(PIT, 'dock')).toBeGreaterThan(200);
    expect(count(SALVAGE, 'salvage')).toBeGreaterThan(200);
    // The Pit Lane goes round the Field: the only debris on the ring is not on it.
    expect(count(PIT, 'debris')).toBe(0);
    // The Bow is made of nothing, and neither is the ring but for its one field.
    expect(count(BOW, 'debris')).toBe(ringDebris);
    for (const key of ['storm', 'well', 'dock', 'salvage'] as const) {
      expect(count(BOW, key)).toBe(0);
      expect(count(RING, key)).toBe(0);
    }
    for (const f of ARENA.forks) {
      for (const a of f.arms) {
        const want: Record<string, string | undefined> = {
          'The Breakers': 'debris',
          'The Ion Lane': 'storm',
          'The Sling': 'well',
          'The Pit Lane': 'dock',
          'The Salvage Lane': 'salvage',
        };
        expect(a.stretch).toBe(want[a.name]);
      }
    }
  });

  it('lets a well hold a ship in the turn', () => {
    const pace = paceOf(statsOf([]));
    const sling = readingOf(ARENA, SLING);
    const u = sling.well.findIndex((w, i) => w === 1 && (sling.radius[i] as number) > 0);
    const r = sling.radius[u] as number;
    expect(r).toBeGreaterThan(0);
    expect(sling.hold[u]).toBe(WELL_GRIP);
    // Braking for the hairpin after it may hold the ship back further; the bend itself does not.
    expect(Math.sqrt(pace.grip * WELL_GRIP * r)).toBeGreaterThan(pace.top);
    expect(speedLimit(sling, pace)[u] as number).toBeLessThanOrEqual(Math.sqrt(pace.grip * WELL_GRIP * r) + 1e-3);
  });

  it('splits the second road at an end off the first, further out, and brings it back to it', () => {
    for (const [first, second, id] of [
      [BOW, SLING, 'east'],
      [BREAKERS, ION, 'west'],
    ] as const) {
      const f = fork(id);
      const a = readingOf(ARENA, first);
      const b = readingOf(ARENA, second);
      const from = Math.ceil(f.start);
      const to = Math.ceil(f.end);
      const own = (f.sector << 3) + 2;
      const trunk = (f.sector << 3) + 1;
      // It leaves the ring by the first road, is its own road in the middle, and is the first again at the end.
      expect(b.road[from + 2]).toBe(trunk);
      expect(b.road[to - 2]).toBe(trunk);
      expect(b.road[Math.floor((from + to) / 2)]).toBe(own);
      // And never the ring, and the first road is itself all the way.
      for (let u = from; u < to; u += 1) {
        expect([own, trunk]).toContain(b.road[u]);
        expect(a.road[u]).toBe(trunk);
      }
      // On the shared stretch a ship on one is with the ships on the other; past the split it is not.
      expect(apart(b.road[from + 2] as number, a.road[from + 2] as number)).toBe(false);
      expect(apart(own, trunk)).toBe(true);
    }
  });
});

describe('what is open, and to whom', () => {
  it('cuts a plan down to the stages a ship can reach', () => {
    const lots = way('south', 'The Salvage Lane', way('west', 'The Ion Lane', SLING));
    expect(legalPlan(ARENA, lots, 0)).toEqual(RING);
    expect(legalPlan(ARENA, lots, 1)).toEqual(SALVAGE);
    expect(legalPlan(ARENA, lots, 2)).toEqual(way('south', 'The Salvage Lane', ION));
    expect(legalPlan(ARENA, lots, 3)).toEqual(lots);
    // No plan at all, or one too short, is the ring.
    expect(legalPlan(ARENA, undefined, 3)).toEqual(RING);
    expect(legalPlan(ARENA, [], 3)).toEqual(RING);
  });

  it('is enforced by the race, not by the screen', () => {
    const early = runRace(ARENA, [ship('a', [], SLING, 2)], 5, undefined, 1);
    expect(early.plans[0]).toEqual(RING);
    const late = runRace(ARENA, [ship('a', [], SLING, 3)], 5, undefined, 1);
    expect(late.plans[0]).toEqual(SLING);
    // And a ship that is told nothing about reach reaches nothing.
    const none = runRace(ARENA, [{ id: 'a', name: 'a', parts: [], plan: BOW }], 5, undefined, 1);
    expect(none.plans[0]).toEqual(RING);
  });

  it('sells navigation in three steps: choose, open, enhance', () => {
    let garage = { ...newGarage(1), credits: 50 };
    expect(NAV_COST).toHaveLength(3);
    // None: the ship wanders, and nothing opens early or gives more.
    expect(wanders(garage)).toBe(true);
    expect(reachOf(garage, 0)).toBe(0);
    expect(keenOf(garage)).toBe(1);
    // One: it goes where it is told. Nothing else.
    garage = buyNav(garage);
    expect(garage.credits).toBe(50 - NAV_COST[0]);
    expect(wanders(garage)).toBe(false);
    expect(reachOf(garage, 0)).toBe(0);
    expect(reachOf(garage, CUT_AFTER[0])).toBe(1);
    // Two: the outings a cut early.
    garage = buyNav(garage);
    expect(garage.nav).toBe(NAV_OPENS);
    expect(reachOf(garage, 0)).toBe(1);
    expect(reachOf(garage, CUT_AFTER[0])).toBe(2);
    expect(keenOf(garage)).toBe(1);
    // Three: every outing gives more.
    garage = buyNav(garage);
    expect(garage.nav).toBe(NAV_KEEN);
    expect(keenOf(garage)).toBe(KEEN);
    expect(reachOf(garage, 0)).toBe(1);
    expect(garage.credits).toBe(50 - NAV_COST[0] - NAV_COST[1] - NAV_COST[2]);
    expect(navPrice(garage)).toBeUndefined();
    expect(buyNav(garage)).toBe(garage);
    // And not on credit.
    const poor = { ...newGarage(1), credits: NAV_COST[0] - 1 };
    expect(buyNav(poor)).toBe(poor);
  });

  it('keeps a plan in the garage, a road for each sector', () => {
    let garage = newGarage(1);
    expect(garage.plan).toEqual([]);
    garage = planArm(garage, 3, 1);
    expect(garage.plan).toEqual([0, 0, 0, 1]);
    garage = planArm(garage, 1, 2);
    expect(garage.plan).toEqual([0, 2, 0, 1]);
    garage = planArm(garage, 3, 0);
    expect(garage.plan).toEqual([0, 2, 0, 0]);
  });
});

describe('a ship with no navigation', () => {
  const lost = (seed: number, reach: number, plan?: Plan): Plan =>
    runRace(ARENA, [{ id: 'a', name: 'a', parts: [], wander: true, reach, ...(plan === undefined ? {} : { plan }) }], seed, undefined, 1)
      .plans[0] as Plan;

  it('takes a road at random at every fork, from the ones that are open', () => {
    const seen = ARENA.forks.map(() => new Set<number>());
    for (let seed = 1; seed <= 60; seed += 1) {
      const plan = lost(seed, 1);
      expect(legalPlan(ARENA, plan, 1)).toEqual(plan);
      ARENA.forks.forEach((f, i) => seen[i]?.add(plan[f.sector] ?? 0));
    }
    // Over enough races it has been down every road that was open, the ring included.
    ARENA.forks.forEach((f, i) => {
      const open = f.arms.filter((a) => a.stage <= 1).map((a) => a.route);
      expect([...(seen[i] ?? [])].sort()).toEqual(open.sort());
    });
  });

  it('is on the ring while there is nothing but the ring, and never looks at a plan', () => {
    for (let seed = 1; seed <= 10; seed += 1) expect(lost(seed, 0, SLING)).toEqual(RING);
    // Told to take the Bow, it takes whatever it comes to: the plan is not what decides.
    const ways = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) ways.add(lost(seed, 1, BOW).join(''));
    expect(ways.size).toBeGreaterThan(4);
  });

  it('goes the same way given the same race, and flies it every lap', () => {
    expect(lost(7, 3)).toEqual(lost(7, 3));
    const race = runRace(ARENA, [{ id: 'a', name: 'a', parts: [], wander: true, reach: 3 }], 12);
    expect(race.reports[0]?.finished).toBe(true);
    expect(race.plans).toHaveLength(1);
  });

  it('leaves the other dice alone: one ship wandering does not change the race another ship has', () => {
    const one = runRace(ARENA, [ship('a', [], RING), { id: 'b', name: 'b', parts: [], wander: true, reach: 3 }], 4);
    const two = runRace(ARENA, [ship('a', [], RING), { id: 'b', name: 'b', parts: [], plan: one.plans[1] as Plan, reach: 3 }], 4);
    expect(two.reports[0]?.time).toBe(one.reports[0]?.time);
    expect(makeRng(4).unitInterval()).toBe(makeRng(4).unitInterval());
  });
});

describe('the best navigation there is', () => {
  const keen = (plan: Plan, parts: readonly (readonly [string, number])[] = []): Entrant => ({
    ...ship('a', parts, plan),
    keen: true,
  });

  it('doubles what the Salvage Lane pays', () => {
    const plain = runRace(ARENA, [ship('a', [], SALVAGE)], 5);
    const better = runRace(ARENA, [keen(SALVAGE)], 5);
    expect(plain.reports[0]?.salvaged).toBe(plain.laps * SALVAGE_PAY);
    expect(better.reports[0]?.salvaged).toBe(better.laps * SALVAGE_PAY * KEEN_PAY);
  });

  it('mends more in the pits, charges more in the storm, and says so in the sum', () => {
    const tough: readonly (readonly [string, number])[] = [['hull-plating', 3]];
    const both = way('north', 'The Pit Lane', BREAKERS);
    const plain = runRace(ARENA, [ship('a', tough, both)], 5).reports[0]?.mended ?? 0;
    const better = runRace(ARENA, [keen(both, tough)], 5).reports[0]?.mended ?? 0;
    expect(plain).toBeGreaterThan(10);
    expect(better).toBeGreaterThan(plain * 1.2);
    const bare = statsOf([]);
    expect(estimateLap(ARENA, bare, PIT, KEEN).mend).toBeCloseTo(estimateLap(ARENA, bare, PIT).mend * KEEN, 4);
    expect(estimateLap(ARENA, bare, ION, KEEN).charge).toBeGreaterThan(estimateLap(ARENA, bare, ION).charge * 1.3);
    expect(estimateLap(ARENA, bare, SALVAGE, KEEN).pay).toBe(SALVAGE_PAY * KEEN_PAY);
    expect(DOCK_MEND).toBeGreaterThan(0);
  });
});

describe('a race with outings in it', () => {
  const GUNS: readonly (readonly [string, number])[] = [
    ['pulse-laser', 2],
    ['mine-layer', 1],
    ['emp', 1],
    ['afterburner', 1],
  ];
  const field = (): Entrant[] => [
    ship('a', GUNS, RING),
    ship('b', GUNS, BOW),
    ship('c', GUNS, SLING),
    ship('d', GUNS, BREAKERS),
    ship('e', GUNS, way('north', 'The Pit Lane', ION)),
    ship('f', GUNS, way('south', 'The Salvage Lane', way('west', 'The Ion Lane', BOW))),
    ship('g', [['missile-rack', 2], ['ion-thruster', 1]], PIT),
    ship('h', [['missile-rack', 2]], way('south', 'The Salvage Lane', BOW)),
  ];

  it('is the same race twice', () => {
    const a = runRace(ARENA, field(), 42);
    const b = runRace(ARENA, field(), 42);
    expect(b.order).toEqual(a.order);
    expect(b.events).toEqual(a.events);
    expect(b.frames[b.ticks - 1]).toEqual(a.frames[a.ticks - 1]);
  });

  it('gets every ship round, whichever way it went', () => {
    const race = runRace(ARENA, field(), 7);
    for (const report of race.reports) {
      expect(report.finished).toBe(true);
      expect(report.laps).toHaveLength(race.laps);
    }
  });

  it('flies the plan every lap', () => {
    const plan = way('south', 'The Salvage Lane', way('north', 'The Pit Lane', way('west', 'The Breakers', BOW)));
    const race = runRace(ARENA, [ship('a', [], plan)], 3);
    const seen = new Set<string>();
    race.frames.forEach((frame, tick) => {
      const d = frame[0]?.d ?? -1;
      if (d < 0 || d >= race.laps * ARENA.length) return;
      const road = roadAt(race, 0, tick);
      // Between forks there is only the ring; in one, never: it planned an outing on every side.
      const inFork = ARENA.forks.some((f) => f.sector === road >> 3);
      expect(road & 7).toBe(inFork ? 1 : 0);
      if (inFork) seen.add(`${Math.floor(d / ARENA.length)}:${road}`);
    });
    expect(seen.size).toBe(race.laps * 4);
  });

  it('starts everybody on the ring: a plan begins at the first gate, not behind the line', () => {
    const race = runRace(ARENA, field(), 7);
    race.frames[0]?.forEach((frame, s) => {
      expect(frame.d).toBeLessThan(0);
      expect(roadAt(race, s, 0) & 7).toBe(0);
    });
  });

  it('never lets a laser, an EMP or a mine reach across to another road', () => {
    let lasers = 0;
    let crossings = 0;
    for (const seed of [3, 17, 101, 2024]) {
      const race = runRace(ARENA, field(), seed);
      for (const event of race.events) {
        if (event.kind === 'fire' && event.what === 'laser') {
          lasers += 1;
          expect(apart(roadAt(race, event.ship, event.tick), roadAt(race, event.other, event.tick))).toBe(false);
        }
        if (event.kind === 'hit' && (event.what === 'emp' || event.what === 'laser') && event.other >= 0) {
          expect(apart(roadAt(race, event.ship, event.tick), roadAt(race, event.other, event.tick))).toBe(false);
        }
        if (event.kind === 'hit' && event.what === 'mine') {
          const mine = race.mines.find((m) => m.owner === event.other && m.until === event.tick);
          expect(mine).toBeDefined();
          if (mine !== undefined) expect(apart(mine.road, roadAt(race, event.ship, event.tick))).toBe(false);
        }
        // A missile is the one thing that follows a ship down another road.
        if (event.kind === 'fire' && event.what === 'missile' && event.other >= 0) {
          if (apart(roadAt(race, event.ship, event.tick), roadAt(race, event.other, event.tick))) crossings += 1;
        }
      }
    }
    expect(lasers).toBeGreaterThan(40);
    expect(crossings).toBeGreaterThan(0);
  });

  it('tows nobody across a fork', () => {
    const race = runRace(ARENA, field(), 17);
    let towed = 0;
    race.frames.forEach((frame, tick) => {
      frame.forEach((f, s) => {
        if ((f.flags & FLAG.tow) === 0) return;
        towed += 1;
        // The tow is settled as a ship moves, so the frame it shows in is the
        // one after: look for its company where everybody was, and where they are.
        const company = [tick - 1, tick].some((t) => {
          const then = race.frames[t];
          const me = then?.[s];
          if (then === undefined || me === undefined) return false;
          return then.some(
            (other, o) =>
              o !== s && other.d > me.d && other.d - me.d < 200 && !apart(roadAt(race, s, t), roadAt(race, o, t)),
          );
        });
        expect(company).toBe(true);
      });
    });
    expect(towed).toBeGreaterThan(0);
  });

  it('fires nothing in the storm, and charges everything in it', () => {
    const race = runRace(ARENA, [ship('a', [['afterburner', 1], ['repair-drone', 1]], ION)], 9);
    const storm = readingOf(ARENA, ION).storm;
    const inStorm = (tick: number): boolean => {
      const d = race.frames[tick]?.[0]?.d ?? -1;
      return d >= 0 && storm[Math.floor(d) % ARENA.length] === 1;
    };
    for (const event of race.events) {
      if (event.kind === 'boost' || event.kind === 'repair' || event.kind === 'fire') {
        expect(inStorm(event.tick)).toBe(false);
      }
    }
    // A charge that is still coming comes this many times as fast in the storm as out of it.
    let inside = 0;
    let outside = 0;
    let insideTicks = 0;
    let outsideTicks = 0;
    for (let tick = 120; tick + 1 < race.ticks; tick += 1) {
      const now = race.frames[tick]?.[0];
      const next = race.frames[tick + 1]?.[0];
      if (now === undefined || next === undefined || (now.flags & FLAG.done) !== 0) continue;
      const a = now.charge[0] ?? 0;
      const b = next.charge[0] ?? 0;
      if (b <= a || b >= 1) continue;
      if (inStorm(tick) && inStorm(tick + 1)) {
        inside += b - a;
        insideTicks += 1;
      } else if (!inStorm(tick) && !inStorm(tick + 1)) {
        outside += b - a;
        outsideTicks += 1;
      }
    }
    expect(insideTicks).toBeGreaterThan(10);
    expect(outsideTicks).toBeGreaterThan(10);
    expect(inside / insideTicks / (outside / outsideTicks)).toBeCloseTo(STORM_CHARGE, 1);
    expect(race.frames.some((frame) => ((frame[0]?.flags ?? 0) & FLAG.storm) !== 0)).toBe(true);
  });

  it('costs hull on the Breakers that the ring through that end does not', () => {
    const debris = (plan: Plan): number =>
      runRace(ARENA, [ship('a', [['hull-plating', 3]], plan)], 5).reports[0]?.taken.debris ?? 0;
    expect(debris(BREAKERS)).toBeGreaterThan(debris(RING) * 1.8);
    expect(Math.abs(debris(BOW) - debris(RING))).toBeLessThan(3);
    // Round the Field by the Pit Lane, there is no debris left on the lap at all.
    expect(debris(PIT)).toBe(0);
  });

  it('mends in the Pit Lane what the Breakers broke, and never past whole', () => {
    const tough: readonly (readonly [string, number])[] = [['hull-plating', 3]];
    const both = runRace(ARENA, [ship('a', tough, way('north', 'The Pit Lane', BREAKERS))], 5);
    const rough = runRace(ARENA, [ship('a', tough, BREAKERS)], 5);
    const whole = runRace(ARENA, [ship('a', tough, PIT)], 5);
    expect(both.reports[0]?.mended ?? 0).toBeGreaterThan(20);
    expect(rough.reports[0]?.mended).toBe(0);
    // Nothing broken, nothing to mend.
    expect(whole.reports[0]?.mended).toBe(0);
    const full = statsOf([{ id: 'hull-plating', copies: 3 }]).hull;
    for (const frame of both.frames) expect(frame[0]?.hull ?? 0).toBeLessThanOrEqual(full + 1e-6);
    expect(both.frames.some((frame) => ((frame[0]?.flags ?? 0) & FLAG.dock) !== 0)).toBe(true);
    // It finishes with more hull than the ship that skipped the pits.
    const last = (race: Race): number => race.frames[race.ticks - 1]?.[0]?.hull ?? 0;
    expect(last(both)).toBeGreaterThan(last(rough));
  });

  it('pays a credit for every lap of the Salvage Lane, and nothing for any other road', () => {
    const race = runRace(ARENA, [ship('a', [], SALVAGE), ship('b', [], BOW)], 5);
    expect(race.reports[0]?.salvaged).toBe(race.laps * SALVAGE_PAY);
    expect(race.reports[1]?.salvaged).toBe(0);
    const paid = race.events.filter((event) => event.kind === 'salvage');
    expect(paid).toHaveLength(race.laps);
    expect(paid.every((event) => event.kind === 'salvage' && event.ship === 0)).toBe(true);
  });
});

describe('what an outing is worth to a ship', () => {
  const bare = statsOf([]);
  const fast = statsOf([
    { id: 'ion-thruster', copies: 3 },
    { id: 'fusion-drive', copies: 3 },
    { id: 'torque-coil', copies: 1 },
  ]);
  const grippy = statsOf([
    { id: 'winglets', copies: 3 },
    { id: 'ground-effect', copies: 3 },
  ]);
  const lap = (stats: typeof bare, plan: Plan): number => estimateLap(ARENA, stats, plan).time;

  it('agrees with the race about a lap flown alone', () => {
    // The sum is a flying lap with running wide averaged in; the race is three
    // laps from a standing start. Close is what it has to be, not equal.
    // Armoured, so that three laps of rock are three laps and not a wreck: armour changes no lap time.
    const tough = statsOf([{ id: 'hull-plating', copies: 3 }]);
    for (const plan of [RING, ...ALL]) {
      const race = runRace(ARENA, [ship('a', [['hull-plating', 3]], plan)], 11);
      expect(race.reports[0]?.wrecks).toBe(0);
      const flying = race.reports[0]?.laps[2] ?? 0;
      expect(Math.abs(flying - lap(tough, plan))).toBeLessThan(0.6);
    }
  });

  it('makes the Bow slower than the chicane for a bare hull, and quicker for a fast one', () => {
    expect(lap(bare, BOW)).toBeGreaterThan(lap(bare, RING));
    expect(lap(fast, BOW)).toBeLessThan(lap(fast, RING));
  });

  it('keeps the chicane the quick way for a ship built for corners', () => {
    expect(lap(grippy, RING)).toBeLessThan(lap(grippy, BOW));
    expect(lap(grippy, RING)).toBeLessThan(lap(grippy, ION));
  });

  it('slings a ship out of the well: quicker down the straight after it than it could go alone', () => {
    const race = runRace(ARENA, [ship('a', [], SLING), ship('b', [], BOW)], 6);
    // Faster than its engine, at some point, and only the one that went through the well.
    const top = paceOf(bare).top;
    const fastest = (s: number): number => Math.max(...race.frames.map((frame) => frame[s]?.v ?? 0));
    expect(fastest(0)).toBeGreaterThan(top * 1.15);
    expect(fastest(1)).toBeLessThanOrEqual(top * 1.08);
    expect(race.frames.some((frame) => ((frame[0]?.flags ?? 0) & FLAG.sling) !== 0)).toBe(true);
  });

  it('makes a lane beside a straight slower than the straight, for every ship', () => {
    // On rails, so it costs little: but it is further, and it is never nothing.
    for (const stats of [bare, fast, grippy]) {
      expect(lap(stats, PIT)).toBeGreaterThan(lap(stats, RING) + 0.1);
      expect(lap(stats, SALVAGE)).toBeGreaterThan(lap(stats, RING) + 0.1);
      expect(lap(stats, PIT)).toBeLessThan(lap(stats, RING) + 0.6);
    }
    // The rails are what make it so: a lane holds a ship harder than a well does.
    const lane = readingOf(ARENA, SALVAGE);
    const u = lane.salvage.findIndex((v) => v === 1) + 10;
    expect(lane.hold[u]).toBe(LANE_HOLD);
    expect(readingOf(ARENA, SLING).hold[readingOf(ARENA, SLING).well.findIndex((v) => v === 1) + 10]).toBe(WELL_GRIP);
    expect(ARENA.hold.every((v) => v === 1)).toBe(true);
  });

  it('prices each outing in what it is made of', () => {
    expect(estimateLap(ARENA, bare, BREAKERS).hull).toBeGreaterThan(estimateLap(ARENA, bare, RING).hull + 20);
    expect(lap(fast, BREAKERS)).toBeLessThan(lap(fast, RING));
    expect(lap(bare, ION)).toBeGreaterThan(lap(bare, RING));
    expect(estimateLap(ARENA, bare, ION).charge).toBeGreaterThan(5);
    expect(estimateLap(ARENA, bare, PIT).hull).toBe(0);
    expect(estimateLap(ARENA, bare, PIT).mend).toBeGreaterThan(15);
    expect(estimateLap(ARENA, bare, SALVAGE).pay).toBe(SALVAGE_PAY);
    const ring = estimateLap(ARENA, bare, RING);
    expect([ring.charge, ring.mend, ring.pay]).toEqual([0, 0, 0]);
  });

  it('reads every road on every side, and says which are open', () => {
    const roads = ARENA.forks.reduce((sum, f) => sum + f.arms.length, 0);
    const none = readArms(ARENA, bare, RING, 0);
    expect(none).toHaveLength(roads);
    expect(none.filter((r) => r.open).every((r) => r.arm.route === 0)).toBe(true);
    expect(readArms(ARENA, bare, RING, 1).filter((r) => r.open && r.arm.route !== 0).map((r) => r.arm.name).sort()).toEqual(
      ['The Breakers', 'The Long Bow', 'The Pit Lane', 'The Salvage Lane'],
    );
    expect(readArms(ARENA, bare, RING, 3).every((r) => r.open)).toBe(true);
    // The ring is what the others are measured against.
    for (const r of none) if (r.arm.route === 0) expect(r.seconds).toBe(0);
    expect(none.find((r) => r.fork.id === 'east' && r.arm.route === 0)?.tight).toBe(2);
    expect(none.find((r) => r.arm.name === 'The Long Bow')?.tight).toBe(0);
    expect(none.find((r) => r.arm.name === 'The Pit Lane')?.mend ?? 0).toBeGreaterThan(15);
    expect(none.find((r) => r.arm.name === 'The Salvage Lane')?.pay).toBe(SALVAGE_PAY);
  });

  it('sends a rival only down roads that are open to it', () => {
    for (const stats of [bare, fast, grippy]) {
      for (const reach of [0, 1, 2, 3]) {
        const plan = bestPlan(ARENA, stats, reach);
        expect(legalPlan(ARENA, plan, reach)).toEqual(plan);
      }
      expect(bestPlan(ARENA, stats, 0)).toEqual(RING);
    }
    // A fast ship with every road open leaves the chicane to the ships with grip.
    expect(bestPlan(ARENA, fast, 3)[fork('east').sector]).not.toBe(0);
    // And a ship built for corners stays where the corners are.
    expect(bestPlan(ARENA, grippy, 1)[fork('east').sector]).toBe(0);
  });

  it('sends a rival down the Salvage Lane when money is worth the time, and not when it is not', () => {
    const south = fork('south').sector;
    expect(bestPlan(ARENA, bare, 1, 0)[south]).toBe(0);
    expect(bestPlan(ARENA, bare, 1, 5)[south]).toBe(arm('south', 'The Salvage Lane').route);
  });
});

describe('the season, with a route in it', () => {
  it('still gives the player every pacing lap, whichever way they go', () => {
    let plans: Plan[] = [RING];
    for (const f of ARENA.forks) {
      plans = plans.flatMap((plan) => f.arms.map((a) => withArm(plan, f.sector, a.route)));
    }
    let least = Infinity;
    for (const plan of plans) {
      for (let seed = 1; seed <= 4; seed += 1) {
        const race = runRace(ARENA, [ship('player', [], plan), ...PACE_SHIPS], seed * 977, [0, 1, 2], 1);
        expect(race.reports[0]?.place).toBe(1);
        const times = race.reports.map((r) => r.time);
        least = Math.min(least, Math.min(times[1] ?? 0, times[2] ?? 0) - (times[0] ?? 0));
      }
    }
    expect(least).toBeGreaterThan(0.2);
  });

  const withPlayer = (season: Season, change: (garage: ReturnType<typeof newGarage>) => ReturnType<typeof newGarage>): Season => ({
    ...season,
    racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, garage: change(racer.garage) } : racer)),
  });

  it('keeps the player on the ring until the circuit has grown, whatever they planned', () => {
    // The first step: it goes where it is told, and there is nowhere yet to be told to go.
    const planned = withPlayer(newSeason(11, undefined, 0), (garage) => planArm({ ...garage, nav: 1 }, 3, 1));
    const result = playRound(planned, ARENA);
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    expect(result.entrants[me]?.reach).toBe(0);
    expect(result.entrants[me]?.wander).toBe(false);
    expect(result.race.plans[me]).toEqual(RING);
    // The same plan, with the step that opens the outings early, is flown.
    const sighted = withPlayer(planned, (garage) => ({ ...garage, nav: NAV_OPENS }));
    const flown = playRound(sighted, ARENA);
    expect(flown.entrants[me]?.reach).toBe(1);
    expect(flown.race.plans[me]).toEqual(BOW);
    // Nobody is anywhere they cannot reach.
    flown.entrants.forEach((entrant, s) => {
      expect(legalPlan(ARENA, flown.race.plans[s], entrant.reach ?? 0)).toEqual(flown.race.plans[s]);
    });
  });

  it('sends a player with no navigation wherever the fork sends them, once there is a fork', () => {
    let season = newSeason(23, 'allrounder', 0);
    while (season.round < CUT_AFTER[0]) season = playRound(season, ARENA).season;
    // Hand the seat to a person with nothing bought and the Bow planned.
    const mine = (nav: number): Season => ({
      ...withPlayer(season, (garage) => planArm({ ...garage, nav }, 3, 1)),
      over: false,
      racers: withPlayer(season, (garage) => planArm({ ...garage, nav }, 3, 1)).racers.map((racer) =>
        racer.isPlayer ? { ...racer, style: undefined, out: false } : racer,
      ),
    });
    const lost = playRound(mine(0), ARENA);
    const me = lost.entrants.findIndex((entrant) => entrant.id === 'player');
    expect(lost.entrants[me]?.wander).toBe(true);
    expect(lost.entrants[me]?.reach).toBe(1);
    const found = playRound(mine(1), ARENA);
    expect(found.entrants[me]?.wander).toBe(false);
    expect(found.race.plans[me]).toEqual(BOW);
    // A rival with no navigation has no plan anybody can know.
    const wanderer = mine(0).racers.find((racer) => !racer.isPlayer && wanders(racer.garage) && !racer.out);
    if (wanderer !== undefined) expect(rivalPlan(mine(0), wanderer, ARENA)).toBeUndefined();
  });

  it('pays the Salvage Lane out with the race', () => {
    // A pacing lap is one lap: one credit off the road, on top of the winner's money.
    const season = withPlayer(newSeason(11), (garage) => planArm({ ...garage, nav: NAV_OPENS }, fork('south').sector, 1));
    const result = playRound(season, ARENA);
    expect(result.pacing).toBe(1);
    expect(result.race.plans[0]).toEqual(SALVAGE);
    const pay = result.payouts[0];
    expect(pay?.road).toBe(SALVAGE_PAY);
    expect(pay?.total).toBe((pay?.base ?? 0) + (pay?.place ?? 0) + (pay?.interest ?? 0) + (pay?.salvage ?? 0) + SALVAGE_PAY);
  });

  it('grows: nobody without a system leaves the ring before the first cut, and somebody does after it', () => {
    let season = newSeason(23, 'allrounder', 0);
    let before = 0;
    let after = 0;
    while (!season.over && season.round < ROUNDS) {
      const result = playRound(season, ARENA);
      result.entrants.forEach((entrant, s) => {
        const out = (result.race.plans[s] ?? []).some((route) => route !== 0);
        const racer = season.racers.find((r) => r.id === entrant.id);
        if (result.round < CUT_AFTER[0]) {
          if (out) {
            before += 1;
            // Only a ship whose navigation opens the outings early is off the ring this early.
            expect(racer?.garage.nav ?? 0).toBeGreaterThanOrEqual(NAV_OPENS);
          }
        } else if (out) after += 1;
      });
      season = { ...result.season, over: result.season.round >= ROUNDS };
    }
    expect(after).toBeGreaterThan(10);
    expect(before).toBeLessThan(after);
  });

  it('has every rival able to choose its road by the time there is one to choose, and some with more', () => {
    let season = newSeason(23, 'allrounder');
    for (let i = 0; i < PACING_LAPS + 7 && !season.over; i += 1) season = playRound(season, ARENA).season;
    const navOf = (style: string): number =>
      season.racers.find((racer) => racer.style === style)?.garage.nav ?? -1;
    // The plain styles buy the first step and stop.
    expect(navOf('tank')).toBe(1);
    expect(navOf('cornerer')).toBe(1);
    // Nobody still in is without it: there are forks now, and a ship with none would wander.
    for (const racer of season.racers) if (!racer.out && !racer.isPlayer) expect(racer.garage.nav).toBeGreaterThan(0);
    // And some of the ones with a use for the outings have gone on.
    expect(season.racers.some((racer) => racer.garage.nav > 1)).toBe(true);
    expect(navOf('racer')).toBeGreaterThan(1);
  });

  it('gives everybody experience for every race, and the rivals spend their levels', () => {
    let season = newSeason(23, 'allrounder');
    const before = season.racers.map((racer) => racer.garage.slots);
    for (let i = 0; i < PACING_LAPS + 4 && !season.over; i += 1) season = playRound(season, ARENA).season;
    season.racers.forEach((racer, i) => {
      // Seven outings is fourteen experience for nothing: two levels at least.
      expect(racer.garage.level).toBeGreaterThanOrEqual(2);
      expect(racer.garage.unlocks).toBe(0);
      expect(racer.garage.slots).toBeGreaterThan(before[i] ?? 0);
    });
  });
});
