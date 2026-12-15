import { describe, expect, it } from 'vitest';
import { statsOf, type Owned } from '../../src/arena/sim/build';
import {
  apart,
  ARENA,
  buildCircuit,
  circuitFor,
  dealSplits,
  legalPlan,
  readingOf,
  ringPlan,
  stageOf,
  TESSALY_RING,
  withArm,
  type Layout,
  type Plan,
} from '../../src/arena/sim/circuit';
import { buy, canNavigate, fit, newGarage, planArm, stow, type Garage } from '../../src/arena/sim/garage';
import { PARTS } from '../../src/arena/sim/parts';
import { FLAG, paceOf, runRace, type Entrant, type Race } from '../../src/arena/sim/race';
import { bestPlan, estimateLap, readArms } from '../../src/arena/sim/route';
import {
  circuitOf,
  newSeason,
  PACE_SHIPS,
  playRound,
  rivalPlan,
  wanders,
  type Season,
} from '../../src/arena/sim/season';
import {
  BRANCH_FROM,
  BRANCH_HOLD,
  STAGE_END,
  FORKS_BY_STAGE,
  LANE_HOLD,
  LOOP_HOLD,
  PACING_LAPS,
  ROUNDS,
  SALVAGE_PAY,
  STORM_CHARGE,
} from '../../src/arena/sim/tuning';

/**
 * The route. A season starts on the ring; after every cut the circuit is dealt
 * forks — more each time, and different ones — and a ship needs a navigation
 * part fitted to choose its road at them. What is pinned here is that an
 * outing is a real road — it starts and ends where the ring does, it is as
 * long as it was drawn and no ship reaches across from another — that the deal
 * is the season's and changes only at a cut, that navigation is a part and
 * does what each one says, and that each kind of road does the one thing a
 * player is told it does.
 */

/**
 * One circuit to pin the roads on: a fork on every side, one of everything a
 * road can be made of, and a second road off each loop.
 */
const FULL: Layout = buildCircuit([
  { side: 'south', effect: 'salvage' },
  { side: 'east', effect: 'plain', branch: 'well' },
  { side: 'north', effect: 'dock' },
  { side: 'west', effect: 'debris', branch: 'storm' },
]);

type Kit = readonly (readonly [string, number])[];

/** A ship that goes where it is told: these tests are about the roads, and say which. */
const ship = (name: string, parts: Kit = [], plan?: Plan): Entrant => ({
  id: name,
  name,
  parts: parts.map(([id, copies]): Owned => ({ id, copies })),
  plan: plan ?? ringPlan(FULL),
  wander: false,
});

const RING = ringPlan(FULL);
const fork = (name: string, layout: Layout = FULL) => {
  const found = layout.forks.find((f) => f.id === name);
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
const ION = way('west', 'The Ion Loop');
const PIT = way('north', 'The Pit Lane');
const SALVAGE = way('south', 'The Salvage Lane');
const ALL = [BOW, SLING, BREAKERS, ION, PIT, SALVAGE];
const LOOPS = ['east', 'west'];
const LANES = ['north', 'south'];

/** Which road a ship is on at a tick of a race, by the plan it flew. */
const roadAt = (race: Race, s: number, tick: number): number => {
  const d = race.frames[tick]?.[s]?.d ?? 0;
  if (d < 0) return FULL.road[(((Math.floor(d) % FULL.length) + FULL.length) % FULL.length)] as number;
  return readingOf(FULL, race.plans[s] as Plan).road[Math.floor(d) % FULL.length] as number;
};

const count = (plan: Plan, key: 'debris' | 'storm' | 'well' | 'dock' | 'salvage'): number => {
  const reading = readingOf(FULL, plan);
  let n = 0;
  for (let u = 0; u < FULL.length; u += 1) n += reading[key][u] as number;
  return n;
};

describe('the ring, and the forks dealt onto it', () => {
  it('starts as the ring alone: nine sectors, one road through each', () => {
    expect(ARENA.length).toBe(1663);
    expect(TESSALY_RING.sectors).toHaveLength(9);
    expect(ARENA.sectors).toBe(9);
    expect(ARENA.forks).toHaveLength(0);
    expect(TESSALY_RING.sectors.every((sector) => sector.routes.length === 1)).toBe(true);
    expect(buildCircuit([])).toBe(ARENA);
  });

  it('leaves the lap exactly as long as it was, whatever is dealt: a fork in the middle of a side, and plain ring between', () => {
    expect(FULL.length).toBe(1663);
    expect(FULL.sectors).toBe(9);
    // Every other sector is a fork, and the ones between have one road.
    expect(FULL.track.sectors.map((sector) => sector.routes.length > 1)).toEqual([
      false, true, false, true, false, true, false, true, false,
    ]);
    // The ring itself is the same road on every circuit.
    for (let u = 0; u < FULL.length; u += 1) {
      expect(FULL.radius[u]).toBe(ARENA.radius[u]);
      expect(FULL.debris[u]).toBe(ARENA.debris[u]);
    }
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
      const before = FULL.corners.filter((c) => c.end <= Math.ceil(f.start) && c.end > f.start - 140);
      const after = FULL.corners.filter((c) => c.start >= Math.floor(f.end) && c.start < f.end + 10);
      expect(before.map((c) => c.radius)).toEqual([84]);
      expect(after.map((c) => c.radius)).toEqual([40]);
    }
  });

  it('are south, east, north and west, in the order they are flown, the ring first on each', () => {
    expect(FULL.forks.map((f) => f.id)).toEqual(['south', 'east', 'north', 'west']);
    for (const f of FULL.forks) {
      expect(f.arms.length).toBeGreaterThanOrEqual(2);
      expect(f.arms[0]?.route).toBe(0);
      expect(f.arms[0]?.stretch).toBeUndefined();
      expect(f.arms[0]?.hold).toBe(1);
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

  it('can turn a loop into the infield instead of out, and it is a different road', () => {
    const out = buildCircuit([{ side: 'east', effect: 'plain' }]);
    const into = buildCircuit([{ side: 'east', effect: 'plain', inside: true }]);
    const loopOf = (layout: Layout) => layout.track.sectors[fork('east', layout).sector]?.routes[1];
    const far = (layout: Layout): { x: number; y: number } => {
      const route = loopOf(layout);
      const mid = route?.samples[Math.floor((route.samples.length ?? 0) / 2)];
      return { x: mid?.pos.x ?? 0, y: mid?.pos.y ?? 0 };
    };
    // The two go opposite ways from the chicane they both go round.
    const ringMid = out.track.sectors[fork('east', out).sector]?.routes[0];
    const centre = ringMid?.samples[Math.floor((ringMid.samples.length ?? 0) / 2)]?.pos ?? { x: 0, y: 0 };
    const a = far(out);
    const b = far(into);
    expect((a.x - centre.x) * (b.x - centre.x) + (a.y - centre.y) * (b.y - centre.y)).toBeLessThan(0);
    // Either way it comes back to the ring where the ring is: a lap is still a lap.
    expect(into.length).toBe(1663);
    const race = runRace(into, [{ ...ship('a'), plan: withArm(ringPlan(into), fork('east', into).sector, 1) }], 3, { laps: 1 });
    expect(race.reports[0]?.finished).toBe(true);
  });
});

describe('the deal', () => {
  it('is nothing in the first stage, and more forks in each stage after', () => {
    expect(STAGE_END).toEqual([4, 8, 12]);
    expect(Array.from({ length: ROUNDS }, (_, round) => stageOf(round))).toEqual([
      0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3,
    ]);
    expect(FORKS_BY_STAGE[0]).toBe(0);
    for (let stage = 1; stage < FORKS_BY_STAGE.length; stage += 1) {
      expect(FORKS_BY_STAGE[stage] as number).toBeGreaterThan(FORKS_BY_STAGE[stage - 1] as number);
    }
    expect(FORKS_BY_STAGE[FORKS_BY_STAGE.length - 1]).toBe(4);
    for (let seed = 1; seed <= 40; seed += 1) {
      for (let round = 0; round < ROUNDS; round += 1) {
        expect(circuitFor(seed, round).forks).toHaveLength(FORKS_BY_STAGE[stageOf(round)] as number);
      }
    }
  });

  it('is the same for a season every time, and the same forks for every race of a stage', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      for (let stage = 0; stage < FORKS_BY_STAGE.length; stage += 1) {
        expect(dealSplits(seed, stage)).toEqual(dealSplits(seed, stage));
      }
      // The same forks for all four races of a stage; the ring under them grows half way through.
      for (const [from, to] of [[4, 7], [8, 11], [12, 15]] as const) {
        expect(circuitFor(seed, from).forks.map((fork) => fork.arms.map((arm) => arm.name))).toEqual(
          circuitFor(seed, to).forks.map((fork) => fork.arms.map((arm) => arm.name)),
        );
      }
      expect(circuitFor(seed, 4)).toBe(circuitFor(seed, 5));
      expect(circuitFor(seed, 12)).toBe(circuitFor(seed, 15));
      expect(circuitFor(seed, 0)).toBe(ARENA);
      expect(circuitFor(seed, 3).forks).toHaveLength(0);
    }
  });

  it('is dealt afresh when a stage ends: what was there before is not what is there after', () => {
    const key = (seed: number, stage: number): string => JSON.stringify(dealSplits(seed, stage));
    let changed = 0;
    let kept = 0;
    // What a side had before a cut, against what it has after, wherever it has a fork both times.
    for (let seed = 1; seed <= 200; seed += 1) {
      for (let stage = 2; stage < FORKS_BY_STAGE.length; stage += 1) {
        const before = dealSplits(seed, stage - 1);
        const after = dealSplits(seed, stage);
        for (const was of before) {
          const now = after.find((spec) => spec.side === was.side);
          if (now === undefined) continue;
          if (JSON.stringify(now) === JSON.stringify(was)) kept += 1;
          else changed += 1;
        }
      }
    }
    expect(changed).toBeGreaterThan(kept * 2);
    // And two seasons are not dealt the same.
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed += 1) seen.add(key(seed, 1));
    expect(seen.size).toBeGreaterThan(20);
  });

  it('deals every kind of road sooner or later, each of a different thing on one circuit', () => {
    const names = new Set<string>();
    let inside = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      for (let stage = 1; stage < FORKS_BY_STAGE.length; stage += 1) {
        const dealt = dealSplits(seed, stage);
        // In the order they are flown, one to a side.
        const sides = dealt.map((spec) => spec.side);
        expect(new Set(sides).size).toBe(sides.length);
        for (const spec of dealt) {
          if (spec.inside === true) inside += 1;
          // A second road only late on, only off a loop that goes outward, and never made of rock.
          if (spec.branch !== undefined) {
            expect(stage).toBeGreaterThanOrEqual(BRANCH_FROM);
            expect(spec.side === 'east' || spec.side === 'west').toBe(true);
            expect(spec.inside).toBeUndefined();
            expect(spec.branch).not.toBe('debris');
            expect(spec.branch).not.toBe(spec.effect);
          }
        }
        for (const f of buildCircuit(dealt).forks) for (const a of f.arms.slice(1)) names.add(a.name);
      }
    }
    expect(inside).toBeGreaterThan(20);
    expect([...names].sort()).toEqual([
      'The Breakers',
      'The Ion Lane',
      'The Ion Loop',
      'The Long Bow',
      'The Pit Lane',
      'The Pit Loop',
      'The Salvage Lane',
      'The Salvage Run',
      'The Sling',
    ]);
  });

  it('builds a circuit a ship can get round, whatever is dealt and whichever way it goes', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      for (let stage = 1; stage < FORKS_BY_STAGE.length; stage += 1) {
        const layout = buildCircuit(dealSplits(seed, stage));
        expect(layout.length).toBe(1663);
        // The furthest road at every fork, and the first: between them every road dealt is flown.
        for (const pick of ['first', 'last'] as const) {
          let plan = ringPlan(layout);
          for (const f of layout.forks) plan = withArm(plan, f.sector, pick === 'first' ? 1 : f.arms.length - 1);
          const race = runRace(layout, [{ id: 'a', name: 'a', parts: [{ id: 'hull-plating', copies: 6 }], plan, wander: false }], seed, { laps: 1 });
          expect(race.reports[0]?.finished).toBe(true);
          expect(race.plans[0]).toEqual(plan);
        }
      }
    }
  });
});

describe('a plan, read as a lap', () => {
  it('is the ring itself when it never leaves it', () => {
    expect(readingOf(FULL, RING)).toBe(FULL);
  });

  it('changes nothing outside the sector its outing is in', () => {
    for (const plan of ALL) {
      const reading = readingOf(FULL, plan);
      const sector = plan.findIndex((route) => route !== 0);
      for (let u = 0; u < FULL.length; u += 1) {
        if ((FULL.road[u] as number) >> 3 === sector) continue;
        expect(reading.radius[u]).toBe(FULL.radius[u]);
        expect(reading.rate[u]).toBe(1);
        expect(reading.debris[u]).toBe(FULL.debris[u]);
        expect(reading.road[u]).toBe(FULL.road[u]);
      }
    }
  });

  it('covers the ring slower on an outing, by exactly how much longer the outing is', () => {
    for (const f of FULL.forks) {
      for (const a of f.arms.slice(1)) {
        const reading = readingOf(FULL, withArm(RING, f.sector, a.route));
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
      readingOf(FULL, plan).corners.filter((c) => c.tight && c.start >= Math.floor(f.start) && c.start < f.end)
        .length;
    for (const f of FULL.forks) {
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
    const want: Record<string, string | undefined> = {
      'The Breakers': 'debris',
      'The Ion Loop': 'storm',
      'The Sling': 'well',
      'The Pit Lane': 'dock',
      'The Salvage Lane': 'salvage',
    };
    for (const f of FULL.forks) for (const a of f.arms) expect(a.stretch).toBe(want[a.name]);
  });

  it('banks every outing by what it is: a lane on rails, a loop by what it is made of', () => {
    const holdOn = (plan: Plan, f: { start: number; end: number }): number =>
      readingOf(FULL, plan).hold[Math.floor((f.start + f.end) / 2)] as number;
    expect(holdOn(SALVAGE, fork('south'))).toBeCloseTo(LANE_HOLD, 5);
    expect(holdOn(PIT, fork('north'))).toBeCloseTo(LANE_HOLD, 5);
    expect(holdOn(BOW, fork('east'))).toBeCloseTo(LOOP_HOLD.plain, 5);
    expect(holdOn(BREAKERS, fork('west'))).toBeCloseTo(LOOP_HOLD.debris, 5);
    // The road that splits off a loop is banked as itself in the middle, and as the loop where it shares it.
    expect(holdOn(SLING, fork('east'))).toBeCloseTo(BRANCH_HOLD, 5);
    expect(readingOf(FULL, SLING).hold[Math.ceil(fork('east').start) + 2]).toBeCloseTo(LOOP_HOLD.plain, 5);
    expect(FULL.hold.every((v) => v === 1)).toBe(true);
    // A loop made of something that pays is banked less than one that is only a road: it is meant to cost.
    const pit = buildCircuit([{ side: 'east', effect: 'dock' }]);
    const f = fork('east', pit);
    expect(readingOf(pit, withArm(ringPlan(pit), f.sector, 1)).hold[Math.floor((f.start + f.end) / 2)]).toBeCloseTo(LOOP_HOLD.dock, 5);
    expect(LOOP_HOLD.dock).toBeLessThan(LOOP_HOLD.plain);
  });

  it('splits the second road at an end off the first, further out, and brings it back to it', () => {
    for (const [first, second, id] of [
      [BOW, SLING, 'east'],
      [BREAKERS, ION, 'west'],
    ] as const) {
      const f = fork(id);
      const a = readingOf(FULL, first);
      const b = readingOf(FULL, second);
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

  it('cuts a plan down to the roads there are', () => {
    const lots = way('south', 'The Salvage Lane', way('west', 'The Ion Loop', SLING));
    expect(legalPlan(FULL, lots)).toEqual(lots);
    // On the ring alone, every plan is the ring.
    expect(legalPlan(ARENA, lots)).toEqual(ringPlan(ARENA));
    // A road that is not on this circuit — a second road where there is only one — is the ring.
    const one = buildCircuit([{ side: 'east', effect: 'plain' }]);
    expect(legalPlan(one, lots)).toEqual(ringPlan(one));
    expect(legalPlan(one, BOW)).toEqual(BOW);
    // No plan at all, or one too short, is the ring.
    expect(legalPlan(FULL, undefined)).toEqual(RING);
    expect(legalPlan(FULL, [])).toEqual(RING);
  });
});

describe('navigation is a part', () => {
  const NAV = PARTS.filter((part) => part.cls === 'nav');

  it('comes in six, one from each faction, and each does one thing more', () => {
    expect(NAV.map((part) => part.id).sort()).toEqual(['debris-scanner', 'evasion-plotter', 'prospector', 'race-uplink', 'racing-line', 'tollgate']);
    expect(new Set(NAV.map((part) => part.faction)).size).toBe(6);
    const of = (id: string, copies = 1) => statsOf([{ id, copies }]);
    for (const part of NAV) expect(of(part.id).nav).toBe(1);
    expect(statsOf([]).nav).toBe(0);
    // The one thing more, and only that one's.
    expect(of('debris-scanner').thread).toBeGreaterThan(0);
    expect(of('evasion-plotter').dodge).toBeGreaterThan(0);
    expect(of('prospector').keen).toBeGreaterThan(1);
    expect(of('race-uplink').scout).toBe(true);
    const bare = statsOf([]);
    expect([bare.thread, bare.dodge, bare.keen, bare.scout]).toEqual([0, 0, 1, false]);
    expect(of('debris-scanner').dodge).toBe(0);
    expect(of('evasion-plotter').thread).toBe(0);
    expect(of('prospector').scout).toBe(false);
    // And more of it at more stars.
    expect(of('debris-scanner', 9).thread).toBeGreaterThan(of('debris-scanner', 1).thread);
    expect(of('evasion-plotter', 9).dodge).toBeGreaterThan(of('evasion-plotter', 1).dodge);
    expect(of('prospector', 9).keen).toBeGreaterThan(of('prospector', 1).keen);
  });

  it('is bought in the shop, one copy like any other part, takes a slot, and steers from the moment it is fitted', () => {
    const offering = (garage: Garage, ...ids: string[]): Garage => ({ ...garage, shop: ids });
    let garage = offering({ ...newGarage(1), credits: 20 }, 'debris-scanner', 'debris-scanner');
    expect(canNavigate(garage)).toBe(false);
    expect(wanders(garage)).toBe(true);
    garage = buy(garage, 0);
    expect(garage.parts.map((owned) => owned.id)).toEqual(['debris-scanner']);
    expect(garage.parts.length).toBeLessThanOrEqual(garage.slots);
    expect(canNavigate(garage)).toBe(true);
    expect(wanders(garage)).toBe(false);
    // Another is a spare, on the bench, and takes no slot.
    garage = buy(garage, 1);
    expect(garage.parts.map((owned) => owned.id)).toEqual(['debris-scanner']);
    expect(garage.loose).toEqual(['debris-scanner']);
    // On the bench it steers nothing; fitted again, it does.
    garage = stow(garage, 0);
    expect(garage.bench.map((owned) => owned.id)).toEqual(['debris-scanner']);
    expect(canNavigate(garage)).toBe(false);
    garage = fit(garage, 0);
    expect(canNavigate(garage)).toBe(true);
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

  it('is what lets a ship keep to its plan: with one fitted it goes where it is told, with none it does not', () => {
    const told = (parts: Kit, seed: number): Plan =>
      runRace(FULL, [{ id: 'a', name: 'a', parts: parts.map(([id, copies]) => ({ id, copies })), plan: SLING }], seed, { laps: 1 })
        .plans[0] as Plan;
    for (const part of NAV) {
      for (let seed = 1; seed <= 5; seed += 1) expect(told([[part.id, 1]], seed)).toEqual(SLING);
    }
    // With none, the plan is not what decides.
    const ways = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) ways.add(told([['ion-thruster', 3]], seed).join(''));
    expect(ways.size).toBeGreaterThan(6);
  });
});

describe('a ship with no navigation part', () => {
  const lost = (layout: Layout, seed: number, plan?: Plan): Plan =>
    runRace(layout, [{ id: 'a', name: 'a', parts: [], ...(plan === undefined ? {} : { plan }) }], seed, { laps: 1 })
      .plans[0] as Plan;

  it('takes a road at random at every fork', () => {
    const seen = FULL.forks.map(() => new Set<number>());
    for (let seed = 1; seed <= 80; seed += 1) {
      const plan = lost(FULL, seed);
      expect(legalPlan(FULL, plan)).toEqual(plan);
      FULL.forks.forEach((f, i) => seen[i]?.add(plan[f.sector] ?? 0));
    }
    // Over enough races it has been down every road there is, the ring included.
    FULL.forks.forEach((f, i) => {
      expect([...(seen[i] ?? [])].sort()).toEqual(f.arms.map((a) => a.route).sort());
    });
  });

  it('is on the ring while there is nothing but the ring', () => {
    for (let seed = 1; seed <= 10; seed += 1) expect(lost(ARENA, seed, SLING)).toEqual(ringPlan(ARENA));
  });

  it('goes the same way given the same race, and flies it every lap', () => {
    expect(lost(FULL, 7)).toEqual(lost(FULL, 7));
    const race = runRace(FULL, [{ id: 'a', name: 'a', parts: [{ id: 'hull-plating', copies: 6 }] }], 12);
    expect(race.reports[0]?.finished).toBe(true);
    expect(race.plans).toHaveLength(1);
  });

  it('leaves the other dice alone: one ship wandering does not change the race another ship has', () => {
    const one = runRace(FULL, [ship('a'), { id: 'b', name: 'b', parts: [] }], 4);
    const two = runRace(FULL, [ship('a'), ship('b', [], one.plans[1] as Plan)], 4);
    expect(two.reports[0]?.time).toBe(one.reports[0]?.time);
  });
});

describe('the one thing more each navigation part does', () => {
  it('threads the debris: a scanner finds a way through a field some of the time, and takes nothing when it does', () => {
    const tough: Kit = [['hull-plating', 9]];
    let fields = 0;
    let threaded = 0;
    let taken = 0;
    let bare = 0;
    for (let seed = 1; seed <= 30; seed += 1) {
      const race = runRace(FULL, [ship('a', [...tough, ['debris-scanner', 9]], BREAKERS), ship('b', tough, BREAKERS)], seed);
      const threads = race.events.filter((event) => event.kind === 'thread');
      // Only the ship with the scanner, ever.
      expect(threads.every((event) => event.kind === 'thread' && event.ship === 0)).toBe(true);
      expect(race.reports[0]?.threaded).toBe(threads.length);
      expect(race.reports[1]?.threaded).toBe(0);
      // Two fields a lap this way round: the Field, and the Breakers.
      fields += race.laps * 2;
      threaded += threads.length;
      taken += race.reports[0]?.taken.debris ?? 0;
      bare += race.reports[1]?.taken.debris ?? 0;
    }
    const chance = statsOf([{ id: 'debris-scanner', copies: 9 }]).thread;
    expect(threaded / fields).toBeGreaterThan(chance - 0.12);
    expect(threaded / fields).toBeLessThan(chance + 0.12);
    // What it takes from the rock is what is left: about that share less.
    expect(taken / bare).toBeGreaterThan(1 - chance - 0.15);
    expect(taken / bare).toBeLessThan(1 - chance + 0.15);
    // And the sum says so.
    const plain = estimateLap(FULL, statsOf([]), BREAKERS).hull;
    expect(estimateLap(FULL, statsOf([{ id: 'debris-scanner', copies: 9 }]), BREAKERS).hull).toBeCloseTo(plain * (1 - chance), 4);
  });

  it('plots round enemy fire: a share of everything sent at it misses, a mine and a pulse included', () => {
    const GUNS: Kit = [['pulse-laser', 6], ['mine-layer', 6], ['emp', 6], ['missile-rack', 6], ['capacitor', 6]];
    const missed: Record<string, number> = { laser: 0, missile: 0, mine: 0, emp: 0 };
    const landed: Record<string, number> = { laser: 0, missile: 0, mine: 0, emp: 0 };
    for (let seed = 1; seed <= 40; seed += 1) {
      const race = runRace(
        FULL,
        [
          ship('dodger', [['evasion-plotter', 9], ['hull-plating', 9], ['ion-thruster', 3]]),
          ship('a', GUNS),
          ship('b', GUNS),
          ship('c', GUNS),
          ship('plain', [['hull-plating', 9], ['ion-thruster', 3]]),
        ],
        seed,
      );
      for (const event of race.events) {
        // Nothing ever misses a ship with nothing to make it miss.
        if (event.kind === 'miss') expect(event.ship).toBe(0);
        if (event.kind === 'miss' && event.ship === 0) missed[event.what] = (missed[event.what] ?? 0) + 1;
        if (event.kind === 'hit' && event.ship === 0 && event.what in landed) {
          landed[event.what] = (landed[event.what] ?? 0) + 1;
        }
      }
      expect(race.reports[0]?.evaded).toBe(race.events.filter((event) => event.kind === 'miss').length);
    }
    const chance = statsOf([{ id: 'evasion-plotter', copies: 9 }]).dodge;
    const all = (table: Record<string, number>): number => Object.values(table).reduce((sum, n) => sum + n, 0);
    expect(all(missed)).toBeGreaterThan(30);
    expect(all(missed) / (all(missed) + all(landed))).toBeGreaterThan(chance - 0.12);
    expect(all(missed) / (all(missed) + all(landed))).toBeLessThan(chance + 0.12);
    // Not only what is aimed: the things a jammer does nothing about, too.
    expect(missed['laser']).toBeGreaterThan(0);
    expect((missed['mine'] ?? 0) + (missed['emp'] ?? 0)).toBeGreaterThan(0);
  });

  it('surveys: a prospector makes every outing give more', () => {
    const keen = statsOf([{ id: 'prospector', copies: 9 }]).keen;
    expect(keen).toBe(2);
    const plain = runRace(FULL, [ship('a', [], SALVAGE)], 5);
    const better = runRace(FULL, [ship('a', [['prospector', 9]], SALVAGE)], 5);
    expect(plain.reports[0]?.salvaged).toBe(plain.laps * SALVAGE_PAY);
    expect(better.reports[0]?.salvaged).toBe(better.laps * SALVAGE_PAY * 2);
    // A salvage lane pays in whole credits, so even the first star of it is one more.
    const first = runRace(FULL, [ship('a', [['prospector', 3]], SALVAGE)], 5);
    expect(first.reports[0]?.salvaged).toBe(first.laps * (SALVAGE_PAY + 1));

    const tough: Kit = [['hull-plating', 6]];
    const both = way('north', 'The Pit Lane', BREAKERS);
    const mended = (parts: Kit): number => runRace(FULL, [ship('a', parts, both)], 5).reports[0]?.mended ?? 0;
    expect(mended(tough)).toBeGreaterThan(10);
    expect(mended([...tough, ['prospector', 9]])).toBeGreaterThan(mended(tough) * 1.2);

    const bare = statsOf([]);
    const sure = statsOf([{ id: 'prospector', copies: 9 }]);
    expect(estimateLap(FULL, sure, PIT).mend).toBeCloseTo(estimateLap(FULL, bare, PIT).mend * keen, 4);
    expect(estimateLap(FULL, sure, ION).charge).toBeGreaterThan(estimateLap(FULL, bare, ION).charge * 1.3);
    expect(estimateLap(FULL, sure, SALVAGE).pay).toBe(SALVAGE_PAY * 2);
    // The well slings it for longer: the Sling is quicker for it than for the same ship without.
    expect(estimateLap(FULL, sure, SLING).time).toBeLessThan(estimateLap(FULL, bare, SLING).time);
  });
});

describe('a race with outings in it', () => {
  const GUNS: Kit = [
    ['pulse-laser', 3],
    ['mine-layer', 3],
    ['emp', 3],
    ['afterburner', 3],
  ];
  const field = (): Entrant[] => [
    ship('a', GUNS, RING),
    ship('b', GUNS, BOW),
    ship('c', GUNS, SLING),
    ship('d', GUNS, BREAKERS),
    ship('e', GUNS, way('north', 'The Pit Lane', ION)),
    ship('f', GUNS, way('south', 'The Salvage Lane', way('west', 'The Ion Loop', BOW))),
    ship('g', [['missile-rack', 3], ['ion-thruster', 3]], PIT),
    ship('h', [['missile-rack', 3]], way('south', 'The Salvage Lane', BOW)),
  ];

  it('is the same race twice', () => {
    const a = runRace(FULL, field(), 42);
    const b = runRace(FULL, field(), 42);
    expect(b.order).toEqual(a.order);
    expect(b.events).toEqual(a.events);
    expect(b.frames[b.ticks - 1]).toEqual(a.frames[a.ticks - 1]);
  });

  it('gets every ship round, whichever way it went', () => {
    const race = runRace(FULL, field(), 7);
    for (const report of race.reports) {
      expect(report.finished).toBe(true);
      expect(report.laps).toHaveLength(race.laps);
    }
  });

  it('flies the plan every lap', () => {
    const plan = way('south', 'The Salvage Lane', way('north', 'The Pit Lane', way('west', 'The Breakers', BOW)));
    const race = runRace(FULL, [ship('a', [['hull-plating', 6]], plan)], 3);
    const seen = new Set<string>();
    race.frames.forEach((frame, tick) => {
      const d = frame[0]?.d ?? -1;
      if (d < 0 || d >= race.laps * FULL.length) return;
      const road = roadAt(race, 0, tick);
      // Between forks there is only the ring; in one, never: it planned an outing on every side.
      const inFork = FULL.forks.some((f) => f.sector === road >> 3);
      expect(road & 7).toBe(inFork ? 1 : 0);
      if (inFork) seen.add(`${Math.floor(d / FULL.length)}:${road}`);
    });
    expect(seen.size).toBe(race.laps * 4);
  });

  it('starts everybody on the ring: a plan begins at the first gate, not behind the line', () => {
    const race = runRace(FULL, field(), 7);
    race.frames[0]?.forEach((frame, s) => {
      expect(frame.d).toBeLessThan(0);
      expect(roadAt(race, s, 0) & 7).toBe(0);
    });
  });

  it('never lets a laser, an EMP or a mine reach across to another road', () => {
    let lasers = 0;
    let crossings = 0;
    for (const seed of [3, 17, 101, 2024]) {
      const race = runRace(FULL, field(), seed);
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
    const race = runRace(FULL, field(), 17);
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
    const race = runRace(FULL, [ship('a', [['afterburner', 3], ['repair-drone', 3], ['hull-plating', 6]], ION)], 9);
    const storm = readingOf(FULL, ION).storm;
    const inStorm = (tick: number): boolean => {
      const d = race.frames[tick]?.[0]?.d ?? -1;
      return d >= 0 && storm[Math.floor(d) % FULL.length] === 1;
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
      runRace(FULL, [ship('a', [['hull-plating', 6]], plan)], 5).reports[0]?.taken.debris ?? 0;
    expect(debris(BREAKERS)).toBeGreaterThan(debris(RING) * 1.8);
    expect(Math.abs(debris(BOW) - debris(RING))).toBeLessThan(3);
    // Round the Field by the Pit Lane, there is no debris left on the lap at all.
    expect(debris(PIT)).toBe(0);
  });

  it('mends in the Pit Lane what the Breakers broke, and never past whole', () => {
    const tough: Kit = [['hull-plating', 6]];
    const both = runRace(FULL, [ship('a', tough, way('north', 'The Pit Lane', BREAKERS))], 5);
    const rough = runRace(FULL, [ship('a', tough, BREAKERS)], 5);
    const whole = runRace(FULL, [ship('a', tough, PIT)], 5);
    expect(both.reports[0]?.mended ?? 0).toBeGreaterThan(20);
    expect(rough.reports[0]?.mended).toBe(0);
    // Nothing broken, nothing to mend.
    expect(whole.reports[0]?.mended).toBe(0);
    const full = statsOf([{ id: 'hull-plating', copies: 6 }]).hull;
    for (const frame of both.frames) expect(frame[0]?.hull ?? 0).toBeLessThanOrEqual(full + 1e-6);
    expect(both.frames.some((frame) => ((frame[0]?.flags ?? 0) & FLAG.dock) !== 0)).toBe(true);
    // It finishes with more hull than the ship that skipped the pits.
    const last = (race: Race): number => race.frames[race.ticks - 1]?.[0]?.hull ?? 0;
    expect(last(both)).toBeGreaterThan(last(rough));
  });

  it('pays a credit for every lap of the Salvage Lane, and nothing for any other road', () => {
    const race = runRace(FULL, [ship('a', [], SALVAGE), ship('b', [], BOW)], 5);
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
    { id: 'ion-thruster', copies: 6 },
    { id: 'fusion-drive', copies: 6 },
    { id: 'torque-coil', copies: 3 },
  ]);
  const grippy = statsOf([
    { id: 'winglets', copies: 6 },
    { id: 'ground-effect', copies: 6 },
  ]);
  const lap = (stats: typeof bare, plan: Plan): number => estimateLap(FULL, stats, plan).time;

  it('agrees with the race about a lap flown alone', () => {
    // The sum is a flying lap with running wide averaged in; the race is three
    // laps from a standing start. Close is what it has to be, not equal.
    // Armoured, so that three laps of rock are three laps and not a wreck: armour changes no lap time.
    const tough = statsOf([{ id: 'hull-plating', copies: 6 }]);
    for (const plan of [RING, ...ALL]) {
      const race = runRace(FULL, [ship('a', [['hull-plating', 6]], plan)], 11);
      expect(race.reports[0]?.wrecks).toBe(0);
      const flying = race.reports[0]?.laps[2] ?? 0;
      expect(Math.abs(flying - lap(tough, plan))).toBeLessThan(0.6);
    }
  });

  it('makes the Bow slower than the chicane for a ship built for corners, and quicker for one that is not', () => {
    expect(lap(grippy, RING)).toBeLessThan(lap(grippy, BOW));
    expect(lap(fast, BOW)).toBeLessThan(lap(fast, RING));
  });

  it('slings a ship out of the well: quicker down the straight after it than it could go alone', () => {
    const race = runRace(FULL, [ship('a', [], SLING), ship('b', [], BOW)], 6);
    // Faster than its engine, at some point, and only the one that went through the well.
    const top = paceOf(bare).top;
    const fastest = (s: number): number => Math.max(...race.frames.map((frame) => frame[s]?.v ?? 0));
    expect(fastest(0)).toBeGreaterThan(top * 1.15);
    expect(fastest(1)).toBeLessThanOrEqual(top * 1.08);
    expect(race.frames.some((frame) => ((frame[0]?.flags ?? 0) & FLAG.sling) !== 0)).toBe(true);
  });

  it('makes a lane beside a straight slower than the straight, for every ship, and not by much', () => {
    // On rails, so it costs little: but it is further, and it is never nothing.
    for (const stats of [bare, fast, grippy]) {
      expect(lap(stats, PIT)).toBeGreaterThan(lap(stats, RING) + 0.1);
      expect(lap(stats, SALVAGE)).toBeGreaterThan(lap(stats, RING) + 0.1);
      expect(lap(stats, PIT)).toBeLessThan(lap(stats, RING) + 0.6);
    }
  });

  it('prices each outing in what it is made of', () => {
    expect(estimateLap(FULL, bare, BREAKERS).hull).toBeGreaterThan(estimateLap(FULL, bare, RING).hull + 20);
    expect(lap(fast, BREAKERS)).toBeLessThan(lap(fast, RING));
    expect(lap(bare, ION)).toBeGreaterThan(lap(bare, RING));
    expect(estimateLap(FULL, bare, ION).charge).toBeGreaterThan(5);
    expect(estimateLap(FULL, bare, PIT).hull).toBe(0);
    expect(estimateLap(FULL, bare, PIT).mend).toBeGreaterThan(15);
    expect(estimateLap(FULL, bare, SALVAGE).pay).toBe(SALVAGE_PAY);
    const ring = estimateLap(FULL, bare, RING);
    expect([ring.charge, ring.mend, ring.pay]).toEqual([0, 0, 0]);
  });

  it('reads every road at every fork, against the ring through it', () => {
    const roads = FULL.forks.reduce((sum, f) => sum + f.arms.length, 0);
    const read = readArms(FULL, bare, RING);
    expect(read).toHaveLength(roads);
    // The ring is what the others are measured against.
    for (const r of read) if (r.arm.route === 0) expect(r.seconds).toBe(0);
    expect(read.find((r) => r.fork.id === 'east' && r.arm.route === 0)?.tight).toBe(2);
    expect(read.find((r) => r.arm.name === 'The Long Bow')?.tight).toBe(0);
    expect(read.find((r) => r.arm.name === 'The Pit Lane')?.mend ?? 0).toBeGreaterThan(15);
    expect(read.find((r) => r.arm.name === 'The Salvage Lane')?.pay).toBe(SALVAGE_PAY);
    // On the ring alone there is nothing to read.
    expect(readArms(ARENA, bare, ringPlan(ARENA))).toHaveLength(0);
  });

  it('sends a rival only down roads that are there, and by what its ship is', () => {
    for (const stats of [bare, fast, grippy]) {
      const plan = bestPlan(FULL, stats);
      expect(legalPlan(FULL, plan)).toEqual(plan);
      expect(bestPlan(ARENA, stats)).toEqual(ringPlan(ARENA));
    }
    // A fast ship leaves the chicane to the ships with grip.
    expect(bestPlan(FULL, fast)[fork('east').sector]).not.toBe(0);
    // And a ship built for corners, offered only a plain loop round one, stays where the corners are.
    const bowOnly = buildCircuit([{ side: 'east', effect: 'plain' }]);
    expect(bestPlan(bowOnly, grippy)[fork('east', bowOnly).sector]).toBe(0);
  });

  it('sends a rival down the Salvage Lane when money is worth the time, and not when it is not', () => {
    const south = fork('south').sector;
    expect(bestPlan(FULL, bare, 0)[south]).toBe(0);
    expect(bestPlan(FULL, bare, 5)[south]).toBe(arm('south', 'The Salvage Lane').route);
  });
});

describe('the season, with a route in it', () => {
  const withPlayer = (season: Season, change: (garage: Garage) => Garage): Season => ({
    ...season,
    racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, garage: change(racer.garage) } : racer)),
  });
  const fitted = (id: string) => (garage: Garage): Garage => ({ ...garage, parts: [...garage.parts, { id, copies: 3 }] });
  /** A bot's season, played up to the race `round`, and then handed to a person. */
  const handedOver = (seed: number, round: number): Season => {
    let season = newSeason(seed, 'allrounder', 0);
    while (season.round < round) season = { ...playRound(season).season, over: false };
    return {
      ...season,
      racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined, out: false } : racer)),
    };
  };

  it('still gives the player every pacing lap: it is the ring, and there is one way round it', () => {
    expect(circuitOf(newSeason(5))).toBe(ARENA);
    let least = Infinity;
    for (let seed = 1; seed <= 12; seed += 1) {
      const race = runRace(ARENA, [{ id: 'player', name: 'player', parts: [] }, ...PACE_SHIPS], seed * 977, { grid: [0, 1, 2], laps: 1 });
      expect(race.reports[0]?.place).toBe(1);
      const times = race.reports.map((r) => r.time);
      least = Math.min(least, Math.min(times[1] ?? 0, times[2] ?? 0) - (times[0] ?? 0));
    }
    expect(least).toBeGreaterThan(0.2);
  });

  it('races on the ring for the first stage, and on a circuit with forks after it', () => {
    let season = newSeason(23, 'allrounder', 0);
    let before = 0;
    let after = 0;
    const circuits = new Set<Layout>();
    while (!season.over && season.round < ROUNDS) {
      const result = playRound(season);
      // A solo run is flown on the strip, not the circuit: it is looked at elsewhere.
      if (result.solo !== undefined) {
        season = result.season;
        continue;
      }
      expect(result.layout).toBe(circuitOf(season));
      expect(result.layout.forks).toHaveLength(FORKS_BY_STAGE[stageOf(result.round)] as number);
      circuits.add(result.layout);
      result.entrants.forEach((_, s) => {
        const out = (result.race.plans[s] ?? []).some((route) => route !== 0);
        if (result.round < (STAGE_END[0] as number)) before += out ? 1 : 0;
        else after += out ? 1 : 0;
        // Nobody is on a road that is not there.
        expect(legalPlan(result.layout, result.race.plans[s])).toEqual(result.race.plans[s]);
      });
      season = { ...result.season, over: result.season.round >= ROUNDS };
    }
    expect(before).toBe(0);
    expect(after).toBeGreaterThan(10);
    // The ring, and a new circuit at the end of every stage and in the middle of the first three.
    expect(circuits.size).toBe(STAGE_END.length + 1 + 3);
  });

  it('throws every plan away at the end of a stage: the circuit it was made for is gone', () => {
    const season = withPlayer(handedOver(23, (STAGE_END[0] as number) - 1), (garage) => planArm(garage, 3, 1));
    expect(season.racers.find((racer) => racer.isPlayer)?.garage.plan).toEqual([0, 0, 0, 1]);
    const result = playRound(season);
    expect(result.dash).toBeDefined();
    for (const racer of result.season.racers) if (!racer.out) expect(racer.garage.plan).toEqual([]);
    // Between cuts a plan is kept: the circuit is the same one.
    const later = withPlayer({ ...result.season, over: false }, (garage) => planArm(garage, 3, 1));
    const next = playRound(chosen(later));
    expect(next.cuts).toHaveLength(0);
    expect(next.season.racers.find((racer) => racer.isPlayer)?.garage.plan).toEqual([0, 0, 0, 1]);
  });
  // The season after a cut is waiting on an augment; these tests are not about that.
  const chosen = (season: Season): Season => ({
    seed: season.seed,
    league: season.league,
    round: season.round,
    racers: season.racers,
    over: season.over,
    pacing: season.pacing,
    solos: season.solos,
  });

  it('sends a player with no Nav part wherever the fork sends them, and one with a Nav part where they planned', () => {
    const season = chosen(handedOver(23, (STAGE_END[0] as number)));
    const layout = circuitOf(season);
    expect(layout.forks.length).toBeGreaterThan(0);
    const first = layout.forks[0] as Layout['forks'][number];
    const strip = (garage: Garage): Garage => ({
      ...planArm(garage, first.sector, 1),
      parts: garage.parts.filter((owned) => !PARTS.some((part) => part.id === owned.id && part.cls === 'nav')),
    });
    const none = withPlayer(season, strip);
    const me = playRound(none).entrants.findIndex((entrant) => entrant.id === 'player');
    // With none, the way it goes is the race's: over a few seasons' worth of dice it is not always the plan.
    const ways = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      ways.add(playRound({ ...none, seed: none.seed + seed * 7919 }, layout).race.plans[me]?.[first.sector] ?? 0);
    }
    expect(ways.size).toBeGreaterThan(1);
    // With one fitted, it is the plan, every time.
    const steering = withPlayer(none, fitted('race-uplink'));
    for (let seed = 1; seed <= 8; seed += 1) {
      expect(playRound({ ...steering, seed: steering.seed + seed * 7919 }, layout).race.plans[me]?.[first.sector]).toBe(1);
    }
  });

  it('gives a rival with a Nav part a plan, and one without none that anybody can know', () => {
    const season = chosen(handedOver(31, (STAGE_END[0] as number)));
    const layout = circuitOf(season);
    let withNav = 0;
    let without = 0;
    for (const racer of season.racers) {
      if (racer.isPlayer || racer.out) continue;
      const plan = rivalPlan(season, racer, layout);
      if (wanders(racer.garage)) {
        without += 1;
        expect(plan).toBeUndefined();
      } else {
        withNav += 1;
        expect(plan).toBeDefined();
        expect(legalPlan(layout, plan)).toEqual(plan);
      }
    }
    expect(withNav + without).toBeGreaterThan(4);
  });

  it('has the rivals buying navigation once the circuit is about to fork', () => {
    let steering = 0;
    let all = 0;
    for (const seed of [23, 31, 47, 59]) {
      const season = handedOver(seed, (STAGE_END[1] as number));
      for (const racer of season.racers) {
        if (racer.isPlayer || racer.out) continue;
        all += 1;
        if (!wanders(racer.garage)) steering += 1;
      }
    }
    expect(steering / all).toBeGreaterThan(0.35);
  });

  it('pays the Salvage Lane out with the race', () => {
    // A pacing lap is one lap: one credit off the road, on top of the winner's money.
    const lane = buildCircuit([{ side: 'south', effect: 'salvage' }]);
    const south = fork('south', lane).sector;
    const season = withPlayer(newSeason(11), (garage) => planArm(fitted('race-uplink')(garage), south, 1));
    const result = playRound(season, lane);
    expect(result.pacing).toBe(1);
    expect(result.race.plans[0]).toEqual(withArm(ringPlan(lane), south, 1));
    const pay = result.payouts[0];
    expect(pay?.road).toBe(SALVAGE_PAY);
    expect(pay?.total).toBe((pay?.base ?? 0) + (pay?.place ?? 0) + (pay?.interest ?? 0) + (pay?.salvage ?? 0) + SALVAGE_PAY);
  });

  it('gives everybody experience for every race, and the rivals spend their levels', () => {
    let season = newSeason(23, 'allrounder');
    const before = season.racers.map((racer) => racer.garage.slots);
    for (let i = 0; i < PACING_LAPS + 4 && !season.over; i += 1) season = playRound(season).season;
    season.racers.forEach((racer, i) => {
      // Seven outings is fourteen experience for nothing: two levels at least.
      expect(racer.garage.level).toBeGreaterThanOrEqual(2);
      expect(racer.garage.unlocks).toBe(0);
      expect(racer.garage.slots).toBeGreaterThan(before[i] ?? 0);
    });
  });
});
