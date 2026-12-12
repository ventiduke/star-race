// The parts that widened the catalogue.
//
// A part is stocked only when the race honours what it says, so each of these
// is tested as a thing that happens in a race rather than as a row in a table:
// thrusters that get a ship back to the line and brace it against a shove,
// dampeners that keep a crew flying, a deflector that sends a hit on to
// somebody else a tick later, an afterburner that is faster than any engine
// and cooks the one it is bolted to, and a plain engine that is merely cheap.
//
// The numbers on the parts are tuning. What is pinned is what each one is.

import { describe, expect, it } from 'vitest';
import { startField, stepField, type Entrant } from '../../src/sim/field';
import {
  breakDown,
  buy,
  buyProgress,
  fit as fitFromShelf,
  newGarage,
  progressPrice,
  researchRefund,
  roomFor,
  type Garage,
} from '../../src/sim/garage';
import { botShop } from '../../src/sim/bot';
import { startRace, stepRace, type RaceConfig, type RaceState } from '../../src/sim/race';
import { seedFrom } from '../../src/sim/rng';
import { recordSegment } from '../../src/sim/segment';
import {
  COMPONENTS,
  NOT_STOCKED,
  bareShip,
  componentById,
  resolveBuild,
  type Fitted,
} from '../../src/sim/ship';
import { CINDER_COIL, KESTREL_LOOP, MERIDIAN_RUN, TRACKS } from '../../src/sim/track';
import {
  BRACE_MOST,
  DEFLECT_COST,
  DEFLECT_KEEP,
  DEFLECT_NEEDS,
  DEFLECT_RANGE,
  FIT_LIMIT,
  PROGRESS_PRICE,
  STAT_MAX,
} from '../../src/sim/tuning';
import {
  nearestRival,
  resolveEmissions,
  type Emission,
  type Impulse,
  type World,
} from '../../src/sim/world';

const fit = (componentId: string, level: number, n = 1): Fitted => ({
  uid: `${componentId}-${n}`,
  componentId,
  level,
});

const NEW = [
  'standard-engine',
  'vector-thrusters',
  'inertia-dampeners',
  'deflector-shields',
  'afterburner',
] as const;

/** Fly a build for a while and hand back every state it passed through. */
function flown(
  build: readonly Fitted[],
  ticks: number,
  track = KESTREL_LOOP,
  seed = 'parts',
): RaceState[] {
  const stats = resolveBuild(build);
  const config: RaceConfig = { track, stats, build, seed: seedFrom(seed) };
  let state = startRace(stats, build);
  const states: RaceState[] = [];
  for (let i = 0; i < ticks; i += 1) {
    state = stepRace(state, config);
    states.push(state);
  }
  return states;
}

describe('the catalogue', () => {
  it('stocks every new part, three levels deep, with a price and a size on each', () => {
    for (const id of NEW) {
      const component = componentById(id);
      expect(component, id).toBeDefined();
      expect(component?.levels).toHaveLength(3);
      for (const level of component?.levels ?? []) {
        expect(level.cost, id).toBeGreaterThan(0);
        expect(level.slots, id).toBeGreaterThan(0);
      }
      expect(NOT_STOCKED.some((waiting) => waiting.name === component?.name)).toBe(false);
    }
  });

  it('has thrusters and utility as categories of their own', () => {
    expect(componentById('vector-thrusters')?.category).toBe('thrusters');
    expect(componentById('inertia-dampeners')?.category).toBe('utility');
    expect(componentById('afterburner')?.category).toBe('utility');
    expect(componentById('deflector-shields')?.category).toBe('shields');
    expect(componentById('standard-engine')?.category).toBe('engine');
  });
});

describe('the standard engine', () => {
  const engines = COMPONENTS.filter((c) => c.category === 'engine');
  const standard = componentById('standard-engine');
  const balanced = componentById('balanced-engine');

  it('is the cheapest engine there is, at every level', () => {
    for (let level = 0; level < 3; level += 1) {
      const cheapest = Math.min(...engines.map((e) => e.levels[level]?.cost ?? Infinity));
      expect(standard?.levels[level]?.cost).toBe(cheapest);
    }
  });

  it('is a worse engine than the balanced one it is the plain version of', () => {
    for (let level = 0; level < 3; level += 1) {
      const plain = standard?.levels[level];
      const good = balanced?.levels[level];
      expect(plain?.thrust ?? 0).toBeLessThan(good?.thrust ?? 0);
      expect(plain?.handling ?? 0).toBeLessThan(good?.handling ?? 0);
    }
  });

  it('counts against the one-engine limit like any other', () => {
    let garage: Garage = { ...newGarage(), credits: 500, slots: 6 };
    garage = fitFromShelf(buy(garage, 'standard-engine'), 0);
    expect(roomFor(garage, 'balanced-engine')).toBe(0);
  });
});

describe('vector thrusters', () => {
  it('add grip, and steering beyond it, more at every level', () => {
    const bare = resolveBuild([]);
    let grip = bare.handling;
    let recover = 0;
    for (let level = 1; level <= 3; level += 1) {
      const stats = resolveBuild([fit('vector-thrusters', level)]);
      expect(stats.handling).toBeGreaterThan(grip);
      expect(stats.recover).toBeGreaterThan(recover);
      grip = stats.handling;
      recover = stats.recover;
    }
  });

  it('fit one set to a ship and no more', () => {
    expect(FIT_LIMIT.thrusters).toBe(1);
    let garage: Garage = { ...newGarage(), credits: 500, slots: 6 };
    garage = fitFromShelf(buy(garage, 'vector-thrusters'), 0);
    expect(garage.fitted).toHaveLength(1);
    garage = fitFromShelf(buy(garage, 'vector-thrusters'), 0);
    expect(garage.fitted).toHaveLength(1);
    expect(garage.shelf).toHaveLength(1);
  });

  it('get a loose ship round a tight track sooner, on grip it did not buy', () => {
    // The recovery alone, with the handling held where it was: the same hull
    // and the same pilot, and the only difference is how hard it can steer
    // back once it is off the line. Sixteen seeds, because a lap is a draw.
    const seeds = Array.from({ length: 16 }, (_, i) => `thr${i}`);
    const lap = (recover: number, seed: string): number => {
      const stats = { ...bareShip(1.5, 0.7), pilot: 0, autopilot: 0.6, recover };
      const config = { track: CINDER_COIL, stats, seed: seedFrom(seed) };
      let state = startRace(stats, []);
      while (state.lap < 1 && state.tick < 20000) state = stepRace(state, config);
      return state.tick;
    };
    const mean = (recover: number): number =>
      seeds.reduce((sum, seed) => sum + lap(recover, seed), 0) / seeds.length;
    expect(mean(0.55)).toBeLessThan(mean(0));
  });

  it('brace against a shove at level three, and never against all of it', () => {
    expect(resolveBuild([fit('vector-thrusters', 1)]).brace).toBe(0);
    expect(resolveBuild([fit('vector-thrusters', 2)]).brace).toBe(0);
    const braced = resolveBuild([fit('vector-thrusters', 3)]).brace;
    expect(braced).toBeGreaterThan(0);
    expect(braced).toBeLessThanOrEqual(BRACE_MOST);
    for (const component of COMPONENTS) {
      for (const level of component.levels) {
        expect(level.brace ?? 0).toBeLessThanOrEqual(BRACE_MOST);
      }
    }
  });

  it('move a braced ship less far when a weapon lands', () => {
    const missile: Impulse = { from: 'x', side: 1, power: 30, scrub: 0 };
    const shoved = (brace: number): number => {
      const stats = { ...bareShip(1, 1), brace };
      const config = { track: MERIDIAN_RUN, stats, seed: 4 };
      let state = startRace(stats, []);
      for (let i = 0; i < 40; i += 1) state = stepRace(state, config);
      const quiet = stepRace(state, config);
      const hit = stepRace(state, { ...config, incoming: [missile] });
      return hit.offset - quiet.offset;
    };
    expect(shoved(0)).toBeGreaterThan(0);
    expect(shoved(0.5)).toBeCloseTo(shoved(0) * 0.5, 8);
  });
});

describe('inertia dampeners', () => {
  const crewed = [fit('balanced-engine', 2), fit('crew-engineers', 1, 2)];

  it('take a bigger share of the gravity at every level', () => {
    let was = 0;
    for (let level = 1; level <= 3; level += 1) {
      const now = resolveBuild([fit('inertia-dampeners', level)]).dampening;
      expect(now).toBeGreaterThan(was);
      expect(now).toBeLessThan(1);
      was = now;
    }
  });

  it('do not stack: the best set aboard is the one that works', () => {
    const one = resolveBuild([fit('inertia-dampeners', 3)]).dampening;
    const two = resolveBuild([fit('inertia-dampeners', 3), fit('inertia-dampeners', 2, 2)]);
    expect(two.dampening).toBe(one);
  });

  it('leave the same crew less worn by the same stretch of track', () => {
    const plain = flown(crewed, 1500, CINDER_COIL).at(-1) as RaceState;
    const damped = flown([...crewed, fit('inertia-dampeners', 3, 3)], 1500, CINDER_COIL).at(
      -1,
    ) as RaceState;
    expect(plain.worn).toBeGreaterThan(0.3);
    expect(damped.worn).toBeLessThan(plain.worn * 0.6);
  });

  it('so the crew is still the one flying later in the lap', () => {
    const plain = flown(crewed, 1800, CINDER_COIL).at(-1) as RaceState;
    const damped = flown([...crewed, fit('inertia-dampeners', 3, 3)], 1800, CINDER_COIL).at(
      -1,
    ) as RaceState;
    expect(damped.flying).toBeGreaterThan(plain.flying);
  });

  it('come built into the balanced engine at level three, as the basic kind', () => {
    expect(resolveBuild([fit('balanced-engine', 1)]).dampening).toBe(0);
    expect(resolveBuild([fit('balanced-engine', 2)]).dampening).toBe(0);
    const basic = resolveBuild([fit('balanced-engine', 3)]).dampening;
    expect(basic).toBeGreaterThan(0);
    expect(basic).toBeLessThan(resolveBuild([fit('inertia-dampeners', 1)]).dampening);
    expect(NOT_STOCKED.some((w) => w.waiting.includes('dampener'))).toBe(false);
  });
});

describe('an afterburner', () => {
  const ship = [fit('balanced-engine', 2), fit('general-shields', 1, 2)];
  const burner = fit('afterburner', 3, 3);

  it('is faster down a straight than the engine it is bolted to', () => {
    const top = (build: readonly Fitted[]): number =>
      Math.max(...flown(build, 1500, MERIDIAN_RUN).map((s) => s.speed));
    expect(top([...ship, burner])).toBeGreaterThan(top(ship));
  });

  it('goes past the cap a stat is held to', () => {
    const top = (afterburn: number): number => {
      const stats = { ...bareShip(STAT_MAX, 1), pilot: 0, autopilot: 1, afterburn };
      const config = { track: MERIDIAN_RUN, stats, seed: 9 };
      let state = startRace(stats, []);
      let fastest = 0;
      for (let i = 0; i < 1500; i += 1) {
        state = stepRace(state, config);
        fastest = Math.max(fastest, state.speed);
      }
      return fastest;
    };
    expect(top(0.22)).toBeGreaterThan(top(0));
  });

  it('says how hard it is burning, and says nothing on a ship without one', () => {
    const lit = flown([...ship, burner], 600, MERIDIAN_RUN).map((s) => s.burning);
    expect(Math.max(...lit)).toBeGreaterThan(0);
    expect(Math.max(...lit)).toBeLessThanOrEqual(1);
    expect(Math.min(...lit)).toBeGreaterThanOrEqual(0);
    expect(flown(ship, 600, MERIDIAN_RUN).every((s) => s.burning === 0)).toBe(true);
  });

  it('cooks the engine and itself, and nothing else aboard', () => {
    const states = flown([...ship, burner], 1500, MERIDIAN_RUN);
    const least = (part: number): number =>
      Math.min(...states.map((s) => s.condition.parts[part] ?? 1));
    expect(least(0)).toBeLessThan(1); // the engine
    expect(least(2)).toBeLessThan(1); // the burner
    expect(least(1)).toBe(1); // the shield
    // And a ship without one is not cooked at all.
    const cold = flown(ship, 1500, MERIDIAN_RUN);
    expect(cold.every((s) => s.condition.parts.every((p) => p === 1))).toBe(true);
  });

  it('costs the ship thrust as the race goes on, which is the trade', () => {
    const states = flown([...ship, burner], 1500, MERIDIAN_RUN);
    expect((states.at(-1) as RaceState).stats.thrust).toBeLessThan(
      resolveBuild([...ship, burner]).thrust,
    );
  });

  it('presses the crew harder than the same lap without it', () => {
    const crewed = [...ship, fit('crew-engineers', 1, 4)];
    const cold = flown(crewed, 1200, MERIDIAN_RUN).at(-1) as RaceState;
    const hot = flown([...crewed, burner], 1200, MERIDIAN_RUN).at(-1) as RaceState;
    expect(hot.worn).toBeGreaterThan(cold.worn);
  });

  it('is answered by a crew that rebuilds as it flies, and by dampeners', () => {
    const worst = (extra: readonly Fitted[]): number =>
      Math.min(
        ...flown([...ship, burner, ...extra], 2500, MERIDIAN_RUN).map(
          (s) => s.condition.parts[0] ?? 1,
        ),
      );
    const alone = worst([fit('crew-androids', 1, 4)]);
    expect(worst([fit('crew-nanites', 3, 4)])).toBeGreaterThan(alone);
    expect(
      worst([fit('crew-androids', 1, 4), fit('inertia-dampeners', 3, 5)]),
    ).toBeGreaterThan(alone);
  });
});

describe('deflector shields', () => {
  const stats = resolveBuild([fit('deflector-shields', 3)]);
  const missile: Impulse = { from: 'c', side: 1, power: 20, scrub: 0 };
  const presence = (id: string, distance: number) => ({
    id,
    distance,
    offset: 0,
    sector: 0,
    route: 0,
    speed: 0,
  });
  const world = (rivals: readonly [string, number][]): World => ({
    ships: [presence('b', 0), ...rivals.map(([id, at]) => presence(id, at))],
    fixtures: [],
  });

  /** One missile landing on a fresh deflector ship, on a seed. */
  const struck = (seed: number, around: World, shields = stats.shields) => {
    const config: RaceConfig = { track: MERIDIAN_RUN, stats, seed, id: 'b', world: around };
    const before = { ...startRace(stats, []), shields };
    const quiet = stepRace(before, config);
    const after = stepRace(before, { ...config, incoming: [missile] });
    return { before, quiet, after };
  };
  const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
  const field = world([
    ['a', 40],
    ['c', -90],
  ]);
  const turned = (around: World, shields?: number) =>
    SEEDS.map((seed) => struck(seed, around, shields)).filter(
      (one) => one.after.lastHit === 'deflected a missile',
    );

  it('turns away about the share of hits the part says, on a seeded draw', () => {
    const share = turned(field).length / SEEDS.length;
    expect(share).toBeGreaterThan(stats.deflect - 0.12);
    expect(share).toBeLessThan(stats.deflect + 0.12);
    // The same seed, the same answer.
    expect(struck(7, field).after).toEqual(struck(7, field).after);
  });

  it('does not land a hit it turned away, and pays for turning it in shielding', () => {
    for (const one of turned(field).slice(0, 20)) {
      expect(one.after.offset).toBe(one.quiet.offset);
      expect(one.quiet.shields - one.after.shields).toBeCloseTo(
        missile.power * DEFLECT_COST,
        6,
      );
    }
  });

  it('sends it at the nearest rival and never at itself', () => {
    const sent = turned(field).map((one) =>
      one.after.emitted.find((e) => e.kind === 'deflect'),
    );
    expect(sent.length).toBeGreaterThan(0);
    for (const emission of sent) {
      expect(emission).toMatchObject({ kind: 'deflect', from: 'b', target: 'a' });
      if (emission?.kind === 'deflect') {
        expect(emission.power).toBeCloseTo(missile.power * DEFLECT_KEEP, 8);
      }
    }
    // Nearest either way along the road, the firer included, and nobody is
    // nearer to a ship than itself: it is never a candidate.
    const me = presence('b', 0);
    expect(nearestRival(field, me, DEFLECT_RANGE, MERIDIAN_RUN.length)?.id).toBe('a');
    expect(
      nearestRival(world([['c', -30]]), me, DEFLECT_RANGE, MERIDIAN_RUN.length)?.id,
    ).toBe('c');
    expect(nearestRival(world([]), me, DEFLECT_RANGE, MERIDIAN_RUN.length)).toBeUndefined();
  });

  it('loses it altogether when nobody is in reach', () => {
    const far = world([['a', DEFLECT_RANGE + 50]]);
    const alone = turned(far);
    expect(alone.length).toBeGreaterThan(0);
    for (const one of alone) {
      expect(one.after.emitted.some((e) => e.kind === 'deflect')).toBe(false);
      expect(one.after.offset).toBe(one.quiet.offset);
    }
  });

  it('stops working once the shields are under half', () => {
    expect(turned(field, stats.shields * DEFLECT_NEEDS - 1)).toHaveLength(0);
    expect(turned(field, stats.shields * DEFLECT_NEEDS + 1).length).toBeGreaterThan(0);
  });

  it('does nothing on a ship that has none, or whose deflector is broken', () => {
    expect(resolveBuild([fit('general-shields', 3)]).deflect).toBe(0);
    expect(resolveBuild([fit('deflector-shields', 3)], { parts: [0.2] }).deflect).toBe(0);
  });

  it('arrives as a shove that says what it was and whose shield sent it', () => {
    const emissions: Emission[] = [
      { kind: 'deflect', from: 'b', target: 'a', side: 1, power: 16, what: 'a missile' },
      { kind: 'deflect', from: 'a', target: 'c', side: -1, power: 9, what: 'a gravity mine' },
      {
        kind: 'deflect',
        from: 'c',
        target: 'b',
        side: 1,
        power: 4,
        what: 'a deflected missile',
      },
    ];
    const { incoming } = resolveEmissions(emissions);
    expect(incoming.get('a')).toEqual([
      { from: 'b', side: 1, power: 16, scrub: 0, what: 'a deflected missile' },
    ]);
    expect(incoming.get('c')?.[0]?.what).toBe('a deflected gravity mine');
    // Said once, however many shields it has been round.
    expect(incoming.get('b')?.[0]?.what).toBe('a deflected missile');
  });

  it('lands on the tick after it was turned, like everything else', () => {
    // A real field, with a missile put in the post for the deflector ship on
    // each tick until one is turned. The rival has no shields, so whatever
    // reaches it is named on the tick it lands.
    const entrant = (id: string, build: readonly Fitted[]): Entrant => ({
      id,
      name: id,
      stats: resolveBuild(build),
      build,
      isPlayer: id === 'a',
    });
    const entrants = [
      entrant('a', [fit('speed-engine', 1)]),
      entrant('b', [fit('deflector-shields', 3), fit('speed-engine', 1, 2)]),
    ];
    const config = { track: MERIDIAN_RUN, laps: 1, seed: 11 };
    let state = startField(entrants, [{ routes: [] }, { routes: [] }], MERIDIAN_RUN);
    let turnedOn: number | undefined;
    let landedOn: number | undefined;
    for (let i = 0; i < 400 && landedOn === undefined; i += 1) {
      if (turnedOn === undefined) {
        const post: Emission = { kind: 'push', from: 'a', target: 'b', side: 1, power: 6 };
        state = { ...state, emissions: [...state.emissions, post] };
      }
      state = stepField(state, config);
      const [a, b] = state.ships;
      if (turnedOn === undefined && b?.state.emitted.some((e) => e.kind === 'deflect')) {
        turnedOn = state.tick;
        // Not on the tick it was turned.
        expect(a?.state.lastHit).not.toBe('a deflected missile');
      } else if (turnedOn !== undefined && a?.state.lastHit === 'a deflected missile') {
        landedOn = state.tick;
        expect(a.state.lastHitBy).toBe('b');
      }
    }
    expect(turnedOn).toBeDefined();
    expect(landedOn).toBe((turnedOn as number) + 1);
  });

  it('shows in the film who it was turned onto', () => {
    const entrant = (id: string, build: readonly Fitted[]): Entrant => ({
      id,
      name: id,
      stats: resolveBuild(build),
      build,
      isPlayer: id === 'a',
    });
    const entrants = [
      entrant('a', [fit('speed-engine', 1), fit('crew-engineers', 1, 2)]),
      entrant('b', [fit('deflector-shields', 3), fit('afterburner', 1, 2)]),
    ];
    const config = { track: MERIDIAN_RUN, laps: 1, seed: 11 };
    let start = startField(entrants, [{ routes: [] }, { routes: [] }], MERIDIAN_RUN);
    start = {
      ...start,
      emissions: Array.from({ length: 6 }, () => ({
        kind: 'push' as const,
        from: 'a',
        target: 'b',
        side: 1,
        power: 3,
      })),
    };
    const segment = recordSegment(start, config);
    // Frame 0 is the grid; frame 1 is the tick the six of them landed on.
    expect(segment.frames[1]?.[0]?.deflectedAt).toBeUndefined();
    expect(segment.frames[1]?.[1]?.deflectedAt).toBe('a');
    // And the other two things a frame now says about a ship.
    const later = segment.frames[1]?.[200];
    expect(later?.burning).toBeGreaterThan(0);
    expect(segment.frames[0]?.[0]?.flying).toBeCloseTo(entrants[0]?.stats.pilot ?? 0, 10);
    expect(segment.frames[0]?.[0]?.deflectedAt).toBeUndefined();
  });
});

describe('what a crew is worth in the garage', () => {
  const withCrew = (crew: string): Garage => {
    const garage = fitFromShelf(buy({ ...newGarage(), credits: 500 }, crew), 0);
    expect(garage.fitted).toHaveLength(1);
    return garage;
  };

  it('sells nanites a slot for less, and nobody else', () => {
    expect(progressPrice(newGarage())).toBe(PROGRESS_PRICE);
    expect(progressPrice(withCrew('crew-engineers'))).toBe(PROGRESS_PRICE);
    const nanites = withCrew('crew-nanites');
    expect(progressPrice(nanites)).toBeLessThan(PROGRESS_PRICE);
    const after = buyProgress(nanites);
    expect(nanites.credits - after.credits).toBe(progressPrice(nanites));
  });

  it('hands scientists back part of a copy they take apart, and nobody else anything', () => {
    const copy = fit('general-shields', 1);
    expect(researchRefund(newGarage(), copy)).toBe(0);
    expect(researchRefund(withCrew('crew-engineers'), copy)).toBe(0);
    const scientists = buy(withCrew('crew-scientists'), 'general-shields');
    const refund = researchRefund(scientists, copy);
    expect(refund).toBeGreaterThan(0);
    expect(refund).toBeLessThan(componentById('general-shields')?.levels[0]?.cost ?? 0);
    expect(breakDown(scientists, 0).credits - scientists.credits).toBe(refund);
  });
});

describe('a rival', () => {
  it('hires somebody to fly its ship, and only one of them', () => {
    // The crew is the pilot now. A rival with nobody aboard is not a rival,
    // and one with two has spent a slot on a crew that does nothing.
    for (const track of TRACKS) {
      for (let index = 0; index < 8; index += 1) {
        let garage = newGarage();
        for (let round = 0; round < 4; round += 1) {
          garage = botShop({ ...garage, credits: garage.credits + 60 }, track, 77, index, round);
        }
        const crews = garage.fitted.filter(
          (item) => componentById(item.componentId)?.category === 'crew',
        );
        expect(crews.length, `${track.name} #${index}`).toBe(1);
        expect(resolveBuild(garage.fitted).pilot).toBeGreaterThan(0);
      }
    }
  });
});
