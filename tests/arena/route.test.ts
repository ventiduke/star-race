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
import { FLAG, paceOf, runRace, speedLimit, type Entrant, type Race } from '../../src/arena/sim/race';
import { bestPlan, estimateLap, readArms } from '../../src/arena/sim/route';
import { newSeason, PACE_SHIPS, playRound } from '../../src/arena/sim/season';
import { NAV_COST, PACING_LAPS, STORM_CHARGE, WELL_GRIP } from '../../src/arena/sim/tuning';

/**
 * The route: each end of the circuit can be flown three ways. What is pinned
 * here is that an arm is a real road — it starts and ends where the ring does,
 * it is as long as it was drawn and no ship reaches across from another — that
 * navigation decides which of them a ship may plan, and that each arm does the
 * one thing a player is told it does.
 */

const ship = (
  name: string,
  parts: readonly (readonly [string, number])[] = [],
  plan?: Plan,
  nav = 2,
): Entrant => ({
  id: name,
  name,
  parts: parts.map(([id, copies]): Owned => ({ id, copies })),
  ...(plan === undefined ? {} : { plan, nav }),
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
const way = (forkName: string, armName: string): Plan =>
  withArm(RING, fork(forkName).sector, arm(forkName, armName).route);

const BOW = way('east', 'The Long Bow');
const SLING = way('east', 'The Sling');
const BREAKERS = way('west', 'The Breakers');
const ION = way('west', 'The Ion Lane');
const ALL = [BOW, SLING, BREAKERS, ION];

/** Which road a ship is on at a tick of a race, by the plan it flew. */
const roadAt = (race: Race, s: number, tick: number): number => {
  const d = race.frames[tick]?.[s]?.d ?? 0;
  if (d < 0) return ARENA.road[(((Math.floor(d) % ARENA.length) + ARENA.length) % ARENA.length)] as number;
  return readingOf(ARENA, race.plans[s] as Plan).road[Math.floor(d) % ARENA.length] as number;
};

describe('the forks', () => {
  it('leaves the lap exactly as long as it was, in four sectors', () => {
    expect(ARENA.length).toBe(1663);
    expect(TESSALY_RING.sectors).toHaveLength(4);
    expect(ARENA.sectors).toBe(4);
  });

  it('are the two ends of the circuit, three ways each, the ring first', () => {
    expect(ARENA.forks.map((f) => f.id)).toEqual(['east', 'west']);
    for (const f of ARENA.forks) {
      expect(f.arms).toHaveLength(3);
      expect(f.arms[0]?.route).toBe(0);
      expect(f.arms[0]?.nav).toBe(0);
    }
  });

  it('gives every arm a road longer than the ring it leaves', () => {
    for (const f of ARENA.forks) {
      const ring = f.arms[0]?.length ?? 0;
      for (const a of f.arms.slice(1)) expect(a.length).toBeGreaterThan(ring * 1.4);
    }
  });

  it('charts one arm at each end, hides one behind the first system and one behind the second', () => {
    expect(arm('east', 'The Long Bow').nav).toBe(0);
    expect(arm('west', 'The Breakers').nav).toBe(0);
    expect(arm('west', 'The Ion Lane').nav).toBe(1);
    expect(arm('east', 'The Sling').nav).toBe(2);
  });
});

describe('a plan, read as a lap', () => {
  it('is the ring itself when it never leaves it', () => {
    expect(readingOf(ARENA, RING)).toBe(ARENA);
  });

  it('changes nothing outside the sector its arm is in', () => {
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

  it('covers the ring slower on an arm, by exactly how much longer the arm is', () => {
    for (const f of ARENA.forks) {
      for (const a of f.arms.slice(1)) {
        const reading = readingOf(ARENA, withArm(RING, f.sector, a.route));
        const u = Math.ceil(f.start) + 5;
        expect(reading.rate[u]).toBeCloseTo((f.end - f.start) / a.length, 5);
        expect(reading.rate[u] as number).toBeLessThan(1);
        // Flown at one unit of road a unit, the arm is as long as it was drawn.
        let road = 0;
        for (let i = Math.ceil(f.start); i < Math.ceil(f.end); i += 1) road += 1 / (reading.rate[i] as number);
        expect(road).toBeGreaterThan(a.length - 3);
        expect(road).toBeLessThan(a.length + 3);
      }
    }
  });

  it('has no tight corner on any arm, and three on the ring through each end', () => {
    const tightIn = (plan: Plan, f: { start: number; end: number }): number =>
      readingOf(ARENA, plan).corners.filter((c) => c.tight && c.start >= Math.floor(f.start) && c.start < f.end)
        .length;
    for (const f of ARENA.forks) {
      expect(tightIn(RING, f)).toBe(3);
      for (const a of f.arms.slice(1)) expect(tightIn(withArm(RING, f.sector, a.route), f)).toBe(0);
    }
  });

  it('puts rock on the Breakers, a storm on the Ion Lane and a well on the Sling, and nothing on the Bow', () => {
    const count = (plan: Plan, key: 'debris' | 'storm' | 'well'): number => {
      const reading = readingOf(ARENA, plan);
      let n = 0;
      for (let u = 0; u < ARENA.length; u += 1) n += reading[key][u] as number;
      return n;
    };
    const ringDebris = count(RING, 'debris');
    expect(count(BREAKERS, 'debris')).toBeGreaterThan(ringDebris + 50);
    expect(count(ION, 'storm')).toBeGreaterThan(100);
    expect(count(SLING, 'well')).toBeGreaterThan(100);
    expect(count(BOW, 'debris')).toBe(ringDebris);
    expect(count(BOW, 'storm') + count(BOW, 'well')).toBe(0);
    expect(count(RING, 'storm') + count(RING, 'well')).toBe(0);
  });

  it('lets a well hold a ship in the turn', () => {
    const pace = paceOf(statsOf([]));
    const sling = readingOf(ARENA, SLING);
    const limit = speedLimit(sling, pace);
    const u = sling.well.findIndex((w) => w === 1) + 40;
    const r = sling.radius[u] as number;
    expect(r).toBeGreaterThan(0);
    expect(limit[u] as number).toBeCloseTo(Math.sqrt(pace.grip * WELL_GRIP * r), 3);
  });
});

describe('navigation', () => {
  it('cuts a plan down to the arms a system can read', () => {
    const both = withArm(SLING, fork('west').sector, arm('west', 'The Ion Lane').route);
    expect(legalPlan(ARENA, both, 0)).toEqual(RING);
    expect(legalPlan(ARENA, both, 1)).toEqual(ION);
    expect(legalPlan(ARENA, both, 2)).toEqual(both);
    // The charted arms are anybody's.
    expect(legalPlan(ARENA, BOW, 0)).toEqual(BOW);
    expect(legalPlan(ARENA, BREAKERS, 0)).toEqual(BREAKERS);
    // No plan at all, or one too short, is the ring.
    expect(legalPlan(ARENA, undefined, 2)).toEqual(RING);
    expect(legalPlan(ARENA, [], 2)).toEqual(RING);
  });

  it('is enforced by the race, not by the screen', () => {
    const blind = runRace(ARENA, [ship('a', [], SLING, 0)], 5, undefined, 1);
    expect(blind.plans[0]).toEqual(RING);
    const sighted = runRace(ARENA, [ship('a', [], SLING, 2)], 5, undefined, 1);
    expect(sighted.plans[0]).toEqual(SLING);
  });

  it('is bought twice, for what the table says, and no more', () => {
    let garage = { ...newGarage(1), credits: 20 };
    expect(garage.nav).toBe(0);
    expect(navPrice(garage)).toBe(NAV_COST[0]);
    garage = buyNav(garage);
    expect(garage.nav).toBe(1);
    expect(garage.credits).toBe(20 - NAV_COST[0]);
    garage = buyNav(garage);
    expect(garage.nav).toBe(2);
    expect(garage.credits).toBe(20 - NAV_COST[0] - NAV_COST[1]);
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

describe('a race with arms in it', () => {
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
    ship('e', GUNS, ION),
    ship('f', GUNS, withArm(BOW, fork('west').sector, arm('west', 'The Ion Lane').route)),
    ship('g', [['missile-rack', 2], ['ion-thruster', 1]], RING),
    ship('h', [['missile-rack', 2]], BOW),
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
    const race = runRace(ARENA, [ship('a', [], withArm(BOW, fork('west').sector, 1))], 3);
    const bow = (fork('east').sector << 3) + 1;
    const breakers = (fork('west').sector << 3) + 1;
    const seen = new Set<string>();
    race.frames.forEach((frame, tick) => {
      const d = frame[0]?.d ?? -1;
      if (d < 0 || d >= race.laps * ARENA.length) return;
      const road = roadAt(race, 0, tick);
      if (road === bow || road === breakers) seen.add(`${Math.floor(d / ARENA.length)}:${road}`);
      // Never on the ring through an end it planned an arm at.
      expect([fork('east').sector << 3, fork('west').sector << 3]).not.toContain(road);
    });
    expect(seen.size).toBe(race.laps * 2);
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
    const race = runRace(ARENA, [ship('a', [['afterburner', 1], ['repair-drone', 1]], ION, 1)], 9);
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
    expect(debris(BREAKERS)).toBeGreaterThan(debris(RING) * 2);
    expect(Math.abs(debris(BOW) - debris(RING))).toBeLessThan(3);
  });
});

describe('what an arm is worth to a ship', () => {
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
    for (const plan of [RING, ...ALL]) {
      const race = runRace(ARENA, [ship('a', [], plan)], 11);
      const flying = race.reports[0]?.laps[2] ?? 0;
      expect(Math.abs(flying - lap(bare, plan))).toBeLessThan(0.6);
    }
  });

  it('makes the Bow and the Sling slower than the ring for a bare hull, and quicker for a fast one', () => {
    expect(lap(bare, BOW)).toBeGreaterThan(lap(bare, RING));
    expect(lap(bare, SLING)).toBeGreaterThan(lap(bare, RING));
    expect(lap(fast, BOW)).toBeLessThan(lap(fast, RING));
    expect(lap(fast, SLING)).toBeLessThan(lap(fast, BOW));
  });

  it('keeps the ring the quick way round an end for a ship built for corners', () => {
    expect(lap(grippy, RING)).toBeLessThan(lap(grippy, BOW));
    expect(lap(grippy, RING)).toBeLessThan(lap(grippy, SLING));
    expect(lap(grippy, RING)).toBeLessThan(lap(grippy, ION));
  });

  it('prices the Breakers in hull and the Ion Lane in seconds', () => {
    expect(estimateLap(ARENA, bare, BREAKERS).hull).toBeGreaterThan(estimateLap(ARENA, bare, RING).hull + 25);
    expect(lap(bare, BREAKERS)).toBeLessThan(lap(bare, RING));
    expect(lap(bare, ION)).toBeGreaterThan(lap(bare, RING));
    expect(estimateLap(ARENA, bare, ION).charge).toBeGreaterThan(5);
    expect(estimateLap(ARENA, bare, RING).charge).toBe(0);
  });

  it('reads every arm of every fork, and says which a system can plan', () => {
    const none = readArms(ARENA, bare, RING, 0);
    expect(none).toHaveLength(6);
    expect(none.filter((r) => r.open).map((r) => r.arm.name).sort()).toEqual(
      ['The Breakers', 'The Esses', 'The Esses', 'The Long Bow'].sort(),
    );
    expect(readArms(ARENA, bare, RING, 2).every((r) => r.open)).toBe(true);
    // The ring is what the others are measured against.
    for (const r of none) if (r.arm.route === 0) expect(r.seconds).toBe(0);
    const esses = none.find((r) => r.fork.id === 'east' && r.arm.route === 0);
    expect(esses?.tight).toBe(3);
    expect(none.find((r) => r.arm.name === 'The Long Bow')?.tight).toBe(0);
  });

  it('sends a rival only down roads it can read', () => {
    for (const stats of [bare, fast, grippy]) {
      for (const nav of [0, 1, 2]) {
        const plan = bestPlan(ARENA, stats, nav);
        expect(legalPlan(ARENA, plan, nav)).toEqual(plan);
      }
    }
    // A fast ship with every road open takes the one built for it.
    expect(bestPlan(ARENA, fast, 2)[fork('east').sector]).toBe(arm('east', 'The Sling').route);
    // And a ship built for corners stays where the corners are.
    expect(bestPlan(ARENA, grippy, 2)[fork('east').sector]).toBe(0);
  });
});

describe('the season, with a route in it', () => {
  it('still gives the player every pacing lap, whichever way they go', () => {
    const plans: Plan[] = [RING];
    for (const east of fork('east').arms) {
      for (const west of fork('west').arms) {
        plans.push(withArm(withArm(RING, fork('east').sector, east.route), fork('west').sector, west.route));
      }
    }
    let least = Infinity;
    for (const plan of plans) {
      for (let seed = 1; seed <= 12; seed += 1) {
        const race = runRace(ARENA, [ship('player', [], plan, 2), ...PACE_SHIPS], seed * 977, [0, 1, 2], 1);
        expect(race.reports[0]?.place).toBe(1);
        const times = race.reports.map((r) => r.time);
        least = Math.min(least, Math.min(times[1] ?? 0, times[2] ?? 0) - (times[0] ?? 0));
      }
    }
    expect(least).toBeGreaterThan(0.3);
  });

  it('flies the player the way their garage says, and the rivals the way that suits them', () => {
    let season = newSeason(11, undefined, 0);
    season = {
      ...season,
      racers: season.racers.map((racer) =>
        racer.isPlayer ? { ...racer, garage: planArm(planArm(racer.garage, 1, 1), 3, 2) } : racer,
      ),
    };
    const result = playRound(season, ARENA);
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    // The Bow is charted; the Ion Lane is not, and the player has no system.
    expect(result.race.plans[me]).toEqual(BOW);
    result.entrants.forEach((entrant, s) => {
      if (s === me) return;
      expect(legalPlan(ARENA, result.race.plans[s], entrant.nav ?? 0)).toEqual(result.race.plans[s]);
    });
  });

  it('has rivals who buy a system and rivals who never do', () => {
    let season = newSeason(23, 'allrounder');
    for (let i = 0; i < PACING_LAPS + 7 && !season.over; i += 1) season = playRound(season, ARENA).season;
    const navOf = (style: string): number =>
      season.racers.find((racer) => racer.style === style)?.garage.nav ?? -1;
    expect(navOf('tank')).toBe(0);
    expect(navOf('cornerer')).toBe(0);
    expect(navOf('engineer')).toBeGreaterThan(0);
    expect(navOf('racer')).toBeGreaterThan(0);
  });
});
