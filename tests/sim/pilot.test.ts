// Who is flying.
//
// The navigation system used to be the pilot, and a navigation build won 69
// seasons in 72 because of it: one part decided how well every other part was
// flown. The crew flies the ship now, the system is the autopilot underneath,
// and gravity is what moves a ship from one to the other over a lap.
//
// What is pinned here is the shape of that hand-over and what feeds it. The
// grades themselves are tuning and will move.

import { describe, expect, it } from 'vitest';
import { crewShare, flyingOf, skillOf } from '../../src/sim/flight';
import { simulate, startRace, stepRace, whoFlies } from '../../src/sim/race';
import { seedFrom } from '../../src/sim/rng';
import {
  COMPONENTS,
  autopilotOf,
  bareShip,
  resolveBuild,
  type Fitted,
} from '../../src/sim/ship';
import { CINDER_COIL, KESTREL_LOOP, MERIDIAN_RUN } from '../../src/sim/track';
import { AUTOPILOT_BY_NAV, WORN_HOLDS } from '../../src/sim/tuning';

const fit = (componentId: string, level: number, n = 1): Fitted => ({
  uid: `${componentId}-${n}`,
  componentId,
  level,
});

const CREWS = COMPONENTS.filter((c) => c.category === 'crew');

describe('who is flying', () => {
  it('is the crew, at their own grade, while they are fresh', () => {
    expect(flyingOf(0.8, 0.34, 0)).toBe(0.8);
    expect(crewShare(0.8, 0.34, 0)).toBe(1);
  });

  it('is still the crew for the first part of their wear', () => {
    // The grace band: a grade that started falling at the first bend would be
    // a grade the part never actually flew at.
    expect(flyingOf(0.8, 0.34, WORN_HOLDS)).toBe(0.8);
    expect(flyingOf(0.8, 0.34, WORN_HOLDS / 2)).toBe(0.8);
  });

  it('slides toward the autopilot as they wear, and is the autopilot alone when they are spent', () => {
    const halfway = WORN_HOLDS + (1 - WORN_HOLDS) / 2;
    expect(flyingOf(0.8, 0.34, halfway)).toBeCloseTo((0.8 + 0.34) / 2, 10);
    expect(crewShare(0.8, 0.34, halfway)).toBeCloseTo(0.5, 10);
    expect(flyingOf(0.8, 0.34, 1)).toBeCloseTo(0.34, 10);
    expect(crewShare(0.8, 0.34, 1)).toBe(0);
  });

  it('never gets better as a crew gets more tired', () => {
    let was = Infinity;
    for (let worn = 0; worn <= 1.0001; worn += 0.05) {
      const now = flyingOf(0.74, 0.5, worn);
      expect(now).toBeLessThanOrEqual(was + 1e-12);
      expect(now).toBeGreaterThanOrEqual(0.5 - 1e-12);
      expect(now).toBeLessThanOrEqual(0.74 + 1e-12);
      was = now;
    }
  });

  it('is the autopilot from the start when nobody is aboard', () => {
    for (const worn of [0, 0.5, 1]) {
      expect(flyingOf(0, 0.5, worn)).toBe(0.5);
      expect(crewShare(0, 0.5, worn)).toBe(0);
    }
  });

  it('leaves it to the system when the system is the better pilot', () => {
    // A crew that flies worse than the box it is sat beside does not make the
    // ship worse by being fresh and better by being exhausted.
    for (const worn of [0, 0.5, 1]) expect(flyingOf(0.48, 0.66, worn)).toBe(0.66);
  });

  it('says how much of it is the crew, for a readout', () => {
    const stats = { ...bareShip(1, 1), pilot: 0.8, autopilot: 0.34 };
    expect(whoFlies(stats, 0)).toEqual({ rating: 0.8, crew: 1 });
    expect(whoFlies(stats, 1).crew).toBe(0);
    expect(whoFlies(stats, 1).rating).toBeCloseTo(0.34, 10);
  });
});

describe('what a rating is worth', () => {
  it('fails at all three things less the higher it is', () => {
    const grades = [0, AUTOPILOT_BY_NAV[0], 0.34, 0.5, 0.66, 0.86, 1];
    for (let i = 1; i < grades.length; i += 1) {
      const worse = skillOf(grades[i - 1] as number);
      const better = skillOf(grades[i] as number);
      expect(better.reads).toBeGreaterThan(worse.reads);
      expect(better.line).toBeLessThan(worse.line);
      expect(better.pace).toBeLessThan(worse.pace);
    }
    expect(skillOf(1)).toEqual({ reads: 1, line: 0, pace: 0 });
  });
});

describe('where the rating comes from', () => {
  it('gives every crew a piloting grade at every level, rising', () => {
    expect(CREWS.length).toBeGreaterThanOrEqual(5);
    for (const crew of CREWS) {
      const grades = crew.levels.map((level) => level.pilot ?? 0);
      expect(grades[0], crew.id).toBeGreaterThan(0);
      for (let i = 1; i < grades.length; i += 1) {
        expect(grades[i], crew.id).toBeGreaterThan(grades[i - 1] as number);
      }
    }
  });

  it('does not grade them all alike', () => {
    const top = CREWS.map((crew) => crew.levels.at(-1)?.pilot ?? 0);
    expect(new Set(top).size).toBeGreaterThan(2);
  });

  it('puts the crew aboard in the pilot seat, and the best of them if there are two', () => {
    const one = resolveBuild([fit('crew-engineers', 1)]);
    const engineers = COMPONENTS.find((c) => c.id === 'crew-engineers');
    expect(one.pilot).toBe(engineers?.levels[0]?.pilot);
    const two = resolveBuild([fit('crew-scientists', 1), fit('crew-mercenaries', 2, 2)]);
    const mercenaries = COMPONENTS.find((c) => c.id === 'crew-mercenaries');
    expect(two.pilot).toBe(mercenaries?.levels[1]?.pilot);
  });

  it('has nobody in it with no crew aboard', () => {
    expect(resolveBuild([fit('balanced-engine', 3)]).pilot).toBe(0);
    expect(bareShip(1, 1).pilot).toBe(0);
    expect(bareShip(1, 1).autopilot).toBe(AUTOPILOT_BY_NAV[0]);
  });

  it('flies a hurt crew worse, as it does everything worse', () => {
    const build = [fit('crew-androids', 2)];
    expect(resolveBuild(build, { parts: [0.5] }).pilot).toBeCloseTo(
      resolveBuild(build).pilot * 0.5,
      10,
    );
  });

  it('makes the navigation system a better autopilot the better it reads', () => {
    const levels = AUTOPILOT_BY_NAV.map((_, nav) => autopilotOf(nav));
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i]).toBeGreaterThan(levels[i - 1] as number);
    }
    expect(resolveBuild([fit('nav-system', 1)]).autopilot).toBe(autopilotOf(1));
    expect(resolveBuild([fit('nav-system', 3)]).autopilot).toBe(autopilotOf(3));
    // Past the best there is, it is the best there is.
    expect(autopilotOf(9)).toBe(AUTOPILOT_BY_NAV.at(-1));
  });

  it('keeps the autopilot under the crew: a system is a floor, not a pilot', () => {
    // Level for level, the best crew to hire outflies the system — and the
    // best system there is flies worse than the best crew at level one does
    // by less than a level's worth, so buying it instead of a crew is a real
    // decision and the wrong one for a ship that wants flying.
    for (let level = 1; level <= 3; level += 1) {
      const best = Math.max(...CREWS.map((crew) => crew.levels[level - 1]?.pilot ?? 0));
      expect(autopilotOf(level)).toBeLessThan(best);
    }
    const bestCrew = Math.max(...CREWS.map((crew) => crew.levels.at(-1)?.pilot ?? 0));
    expect(bestCrew - autopilotOf(3)).toBeGreaterThan(0.15);
  });

  it('leaves what navigation reads on a route exactly as it was', () => {
    // The route gate is `nav`, and the split from flying must not have moved
    // it: a system reads as far as its level, and androids read one further
    // only when there is a system for them to read.
    expect(resolveBuild([fit('nav-system', 1)]).nav).toBe(1);
    expect(resolveBuild([fit('nav-system', 3)]).nav).toBe(3);
    expect(resolveBuild([fit('crew-androids', 1)]).nav).toBe(0);
    expect(resolveBuild([fit('crew-androids', 1), fit('nav-system', 1)]).nav).toBe(2);
  });
});

describe('over a lap', () => {
  const lapOf = (build: readonly Fitted[], track = KESTREL_LOOP, seed = 'lap') => {
    const stats = resolveBuild(build);
    const config = { track, stats, build, seed: seedFrom(seed) };
    let state = startRace(stats, build);
    const flown: number[] = [];
    while (state.lap < 1 && state.tick < 20000) {
      state = stepRace(state, config);
      flown.push(state.flying);
    }
    return { state, flown, stats };
  };

  it('starts at the crew and ends nearer the autopilot, on a track that wears them', () => {
    const { flown, stats, state } = lapOf(
      [fit('balanced-engine', 2), fit('crew-engineers', 1, 2)],
      CINDER_COIL,
    );
    expect(flown[0]).toBeCloseTo(stats.pilot, 10);
    expect(state.worn).toBeGreaterThan(WORN_HOLDS);
    expect(flown.at(-1)).toBeLessThan(stats.pilot);
    expect(flown.at(-1)).toBeGreaterThanOrEqual(stats.autopilot);
    // And it only ever goes one way within a lap that never lets them rest
    // long enough to come back: the worst of it is at or near the end.
    expect(Math.min(...flown)).toBeGreaterThanOrEqual(stats.autopilot);
  });

  it('is caught by a better autopilot when the crew is gone', () => {
    // The same tired crew over the same lap, with and without a system under
    // them. Twelve seeds, because one lap is one draw.
    const seeds = Array.from({ length: 12 }, (_, i) => `under${i}`);
    const mean = (build: readonly Fitted[]): number =>
      seeds.reduce(
        (sum, seed) => sum + lapOf(build, CINDER_COIL, seed).state.tick,
        0,
      ) / seeds.length;
    const alone = [fit('balanced-engine', 3), fit('crew-scientists', 1, 2)];
    const backed = [...alone, fit('nav-system', 3, 3)];
    expect(mean(backed)).toBeLessThan(mean(alone));
  });

  it('wears a crew with more endurance less, so they are still flying at the flag', () => {
    const engineers = lapOf([fit('balanced-engine', 2), fit('crew-engineers', 1, 2)]);
    const androids = lapOf([fit('balanced-engine', 2), fit('crew-androids', 1, 2)]);
    expect(androids.state.worn).toBeLessThan(engineers.state.worn);
    expect(whoFlies(androids.stats, androids.state.worn).crew).toBeGreaterThan(
      whoFlies(engineers.stats, engineers.state.worn).crew,
    );
  });

  it('costs nothing in grip: wear is charged to the flying and only there', () => {
    // It used to come off the handling as well, which billed one tiredness
    // twice. A ship with nobody aboard has no flying to lose, so however worn
    // its empty seats are it laps exactly as it would fresh.
    const stats = { ...bareShip(1.2, 0.9), pilot: 0, autopilot: 0.5 };
    const tired = simulate(
      { track: MERIDIAN_RUN, stats: { ...stats, endurance: 0.05 }, seed: seedFrom('g') },
      6000,
    );
    const tireless = simulate(
      { track: MERIDIAN_RUN, stats: { ...stats, endurance: 50 }, seed: seedFrom('g') },
      6000,
    );
    expect(tired.worn).toBeGreaterThan(0.9);
    expect(tireless.worn).toBeLessThan(0.1);
    expect(tired.distance).toBe(tireless.distance);
  });

  it('is quicker, over a field of seeds, with a crew than with nobody', () => {
    const seeds = Array.from({ length: 12 }, (_, i) => `crewed${i}`);
    const mean = (build: readonly Fitted[]): number =>
      seeds.reduce(
        (sum, seed) => sum + lapOf(build, KESTREL_LOOP, seed).state.tick,
        0,
      ) / seeds.length;
    const engine = [fit('balanced-engine', 2)];
    expect(mean([...engine, fit('crew-engineers', 1, 2)])).toBeLessThan(mean(engine));
  });
});
