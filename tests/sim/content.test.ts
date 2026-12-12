// What the tracks are made of, and what each fork on them is for.
//
// Until 2026-12-12 a split was a shape and nothing else, so the only thing that
// could be said for one was the clock — and measured, the clock said no to most
// of them. These are the other reasons, pinned: a wide line that pays, a short
// one that scrapes, a hole a ship either reads or is bitten by. The numbers
// behind them are in BACKLOG.md and come from `npx tsx scripts/routes.ts`;
// what is here is only that each trade is *real* — that the road does the thing
// its name says, in the race rather than in the level data.
//
// Everything is flown through the field, not the bare race. A track's own
// fixtures exist only there, and so does the pit stop.

import { describe, expect, it } from 'vitest';
import { leavePit, startField, stepField, type Entrant } from '../../src/sim/field';
import { seedFrom } from '../../src/sim/rng';
import { resolveBuild, type Fitted } from '../../src/sim/ship';
import {
  EVENT_HORIZON,
  HALO_RINGWAY,
  MERIDIAN_RUN,
  PROVING_GROUND,
  TRACKS,
  UMBRA_CROSSING,
  type Track,
} from '../../src/sim/track';
import {
  LAPS_PER_HEAT,
  NAV_FOR_REPLAN,
  POCKET_PER,
  WIDE_LINE_POCKET,
} from '../../src/sim/tuning';

const fit = (componentId: string, level = 1, uid = componentId): Fitted => ({
  uid,
  componentId,
  level,
});

interface Flown {
  /** False if the ship never came home, which nothing here should allow. */
  readonly home: boolean;
  readonly ticks: number;
  /** Condition lost on the way round, summed over every part. */
  readonly broke: number;
  readonly salvage: number;
}

/** One ship alone, for `laps` laps, pit stops and all. */
function fly(
  track: Track,
  build: readonly Fitted[],
  routes: readonly number[],
  seed: string,
  laps = 1,
): Flown {
  const entrant: Entrant = {
    id: 'probe',
    name: 'probe',
    // Reads every road, so the field refuses none of them. The ship is still
    // flown by what its build can do: the race resolves that from the build.
    stats: { ...resolveBuild(build), nav: NAV_FOR_REPLAN },
    build,
    isPlayer: false,
  };
  const orders = [{ routes }];
  const config = { track, laps, seed: seedFrom(seed) };
  let field = startField([entrant], orders, track);
  let broke = 0;
  for (let lap = 0; lap < laps; lap += 1) {
    for (let i = 0; i < 20_000 && field.phase === 'racing'; i += 1) {
      const before = field.ships[0]?.state.condition.parts ?? [];
      field = stepField(field, config);
      const after = field.ships[0]?.state.condition.parts ?? [];
      after.forEach((now, part) => {
        broke += Math.max(0, (before[part] ?? now) - now);
      });
    }
    if (field.phase === 'pit') field = leavePit(field, orders, track);
  }
  const ship = field.ships[0];
  return {
    home: field.phase === 'done',
    ticks: ship?.totalTicks ?? 0,
    broke,
    salvage: ship?.state.salvage ?? 0,
  };
}

const SEEDS = Array.from({ length: 6 }, (_, i) => `content${i}`);
const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const mainLine = (track: Track): number[] => track.sectors.map(() => 0);

/** The main line everywhere but one sector, where it takes the road called `name`. */
function through(track: Track, name: string): number[] {
  for (const sector of track.sectors) {
    const index = sector.routes.findIndex((route) => route.name === name);
    if (index > 0) return track.sectors.map((s) => (s === sector ? index : 0));
  }
  throw new Error(`${track.name} has no road called ${name}`);
}

describe('Event Horizon, and the holes on it', () => {
  const reads = [fit('dark-matter-engine', 2), fit('nav-system', 2)];
  const plain = [fit('balanced-engine', 2), fit('nav-system', 2)];
  // The same two with a good crew flying them. A navigation system was the
  // pilot when this was written; alone it is an autopilot now, and a ship
  // flown by one scuffs itself on a bend often enough (one lap in six, here)
  // to be mistaken for a ship bitten by a hole.
  const crew = fit('crew-androids', 3);
  /** The same road with the holes taken off it: what the corners cost on their own. */
  const empty: Track = { ...EVENT_HORIZON, fixtures: [] };

  it('has a hole at each of its two tightest corners, on the golden path', () => {
    const holes = EVENT_HORIZON.fixtures.filter((f) => f.kind === 'black-hole');
    expect(holes).toHaveLength(2);
    for (const hole of holes) expect(hole.route).toBe(0);
    // The two tightest bends on the main line are in the sectors the holes are in.
    const tightest = [...EVENT_HORIZON.bends].sort((a, b) => a.radius - b.radius).slice(0, 2);
    const sectorsOf = tightest.map(
      (bend) => EVENT_HORIZON.sectors.find((s) => bend.start >= s.start && bend.start < s.end)?.index,
    );
    expect(holes.map((hole) => hole.sector).sort()).toEqual([...sectorsOf].sort());
  });

  it('bites a ship that cannot read them, and not one that can', () => {
    for (const seed of SEEDS) {
      const main = mainLine(EVENT_HORIZON);
      expect(fly(EVENT_HORIZON, [...reads, crew], main, seed).broke, seed).toBe(0);
      expect(fly(EVENT_HORIZON, [...plain, crew], main, seed).broke, seed).toBeGreaterThan(0);
    }
  });

  it('costs the ship built for them nothing, and every other ship a great deal', () => {
    // A hole read as a corner is a corner left faster than it was entered, and
    // the ship that cannot read it is bitten and slowed.
    //
    // **This used to claim the reader lapped the real track quicker than the
    // empty one, and it does not, reliably.** Measured over 24 seeds the gain
    // is between 6 ticks quicker and 6 slower in 4000, whoever is flying — the
    // system alone, level one engineers or level three androids — and which
    // side of nothing it lands on moved with every tuning pass this suite has
    // been through. A ship that is flown well is already taking those corners
    // at what they hold, and the speed a hole hands it is speed it cannot use.
    // So what is pinned is what is true: the reader loses nothing to the
    // holes, and the ship that cannot read them loses several seconds. If a
    // hole is meant to be a *gain*, `BLACK_HOLE_CARRY` is the number, and it
    // is recorded in BACKLOG.md as owed.
    const over = (track: Track, build: readonly Fitted[]): number =>
      mean(SEEDS.map((seed) => fly(track, build, mainLine(track), seed).ticks));
    const reader = over(EVENT_HORIZON, reads) - over(empty, reads);
    const bitten = over(EVENT_HORIZON, plain) - over(empty, plain);
    expect(Math.abs(reader)).toBeLessThan(20);
    expect(bitten).toBeGreaterThan(100);
  });

  it('can be skirted: neither split goes past a hole', () => {
    for (const name of ['The inner orbit', 'The skirt']) {
      const routes = through(EVENT_HORIZON, name);
      const sector = routes.findIndex((route) => route > 0);
      const met = EVENT_HORIZON.fixtures.filter(
        (f) => f.sector === sector && f.route === routes[sector],
      );
      expect(met, name).toHaveLength(0);
    }
    // And skirting both, a ship that cannot read them finishes whole in the
    // two sectors the holes are in. (It still meets neither: there are no more.)
    const both = through(EVENT_HORIZON, 'The inner orbit').map(
      (route, i) => route || (through(EVENT_HORIZON, 'The skirt')[i] ?? 0),
    );
    for (const seed of SEEDS) {
      expect(fly(EVENT_HORIZON, plain, both, seed).broke, seed).toBe(0);
    }
  });

  it('makes the dark road the best one', () => {
    const skirt = through(EVENT_HORIZON, 'The skirt');
    for (const build of [reads, plain]) {
      const main = mean(SEEDS.map((s) => fly(EVENT_HORIZON, build, mainLine(EVENT_HORIZON), s).ticks));
      const dark = mean(SEEDS.map((s) => fly(EVENT_HORIZON, build, skirt, s).ticks));
      expect(dark).toBeLessThan(main);
    }
  });
});

describe('Halo Ringway, and what the ring is worth', () => {
  const ship = [fit('balanced-engine', 2), fit('nav-system', 2)];

  it('pays a ship that takes the outer ring, and nobody who does not', () => {
    const outer = through(HALO_RINGWAY, 'The outer ring');
    for (const seed of SEEDS.slice(0, 3)) {
      expect(fly(HALO_RINGWAY, ship, mainLine(HALO_RINGWAY), seed).salvage, seed).toBe(0);
      expect(fly(HALO_RINGWAY, ship, outer, seed).salvage, seed).toBeGreaterThan(0);
    }
  });

  it('pays by the unit flown, at the rate the pocket says', () => {
    const outer = through(HALO_RINGWAY, 'The outer ring');
    const sector = HALO_RINGWAY.sectors[outer.findIndex((route) => route > 0)];
    const road = sector?.routes.find((route) => route.name === 'The outer ring');
    const paying = (road?.bands ?? [])
      .filter((band) => (band.properties.pocket ?? 0) > 0)
      .reduce((sum, band) => sum + (band.end - band.start), 0);
    expect(paying).toBeGreaterThan(300);
    const expected = (WIDE_LINE_POCKET * paying) / POCKET_PER;
    const got = fly(HALO_RINGWAY, ship, outer, 'pocket').salvage;
    // To within a unit of road either end of the band.
    expect(Math.abs(got - expected)).toBeLessThan(0.5);
  });

  it('charges for it on the clock, which is the whole trade', () => {
    const outer = through(HALO_RINGWAY, 'The outer ring');
    const main = mean(SEEDS.map((s) => fly(HALO_RINGWAY, ship, mainLine(HALO_RINGWAY), s).ticks));
    const wide = mean(SEEDS.map((s) => fly(HALO_RINGWAY, ship, outer, s).ticks));
    expect(wide).toBeGreaterThan(main);
  });

  it('scrapes a ship with no shields on the debris lane, and is the quick way for one with them', () => {
    // The short line is a trade for a bare hull and a gift to a shielded one:
    // what the debris breaks slows the rest of the heat, and measured that
    // costs an unshielded ship more than the chord saves it.
    const lane = through(HALO_RINGWAY, 'The debris lane');
    const shielded = [...ship, fit('general-shields', 1)];
    const main = SEEDS.map((s) => fly(HALO_RINGWAY, ship, mainLine(HALO_RINGWAY), s));
    const short = SEEDS.map((s) => fly(HALO_RINGWAY, ship, lane, s));
    expect(mean(main.map((f) => f.broke))).toBe(0);
    expect(mean(short.map((f) => f.broke))).toBeGreaterThan(0);

    const guarded = SEEDS.map((s) => fly(HALO_RINGWAY, shielded, lane, s));
    const round = SEEDS.map((s) => fly(HALO_RINGWAY, shielded, mainLine(HALO_RINGWAY), s));
    expect(mean(guarded.map((f) => f.broke))).toBe(0);
    expect(mean(guarded.map((f) => f.ticks))).toBeLessThan(mean(round.map((f) => f.ticks)));
  });
});

describe('what a ship gathers', () => {
  it('comes through the pit stop with it', () => {
    // A heat is two laps with a pit stop between, and what is paid is what the
    // ship is holding at the end. The restart out of the pit used to hand back
    // an empty hold, so a pocket paid for the last lap only.
    const ship = [fit('balanced-engine', 2), fit('nav-system', 2)];
    const outer = through(HALO_RINGWAY, 'The outer ring');
    const one = fly(HALO_RINGWAY, ship, outer, 'pit', 1).salvage;
    const heat = fly(HALO_RINGWAY, ship, outer, 'pit', LAPS_PER_HEAT).salvage;
    expect(one).toBeGreaterThan(0);
    expect(heat / one).toBeGreaterThan(LAPS_PER_HEAT - 0.1);
    expect(heat / one).toBeLessThan(LAPS_PER_HEAT + 0.1);
  });
});

describe('the Meridian, re-authored', () => {
  it('costs hull on the inside line and nothing on the drag it cuts', () => {
    const bare = [fit('balanced-engine', 2), fit('nav-system', 2)];
    const inside = through(MERIDIAN_RUN, 'The inside line');
    const main = SEEDS.map((s) => fly(MERIDIAN_RUN, bare, mainLine(MERIDIAN_RUN), s));
    const short = SEEDS.map((s) => fly(MERIDIAN_RUN, bare, inside, s));
    expect(mean(main.map((f) => f.broke))).toBe(0);
    expect(mean(short.map((f) => f.broke))).toBeGreaterThan(0);
  });

  it('keeps its richest pocket on the road only a good navigation system shows', () => {
    const far = through(MERIDIAN_RUN, 'The far side');
    const sector = MERIDIAN_RUN.sectors[far.findIndex((route) => route > 0)];
    expect(sector?.routes.find((route) => route.name === 'The far side')?.grade).toBe('dark');
    const ship = [fit('balanced-engine', 2), fit('nav-system', 2)];
    const dark = fly(MERIDIAN_RUN, ship, far, 'far').salvage;
    const outer = fly(MERIDIAN_RUN, ship, through(MERIDIAN_RUN, 'The outer arc'), 'far').salvage;
    expect(dark).toBeGreaterThan(outer);
  });
});

describe('every split on a race track', () => {
  it('has a reason to exist other than its length', () => {
    // One of: the road itself says something (it pays, scrapes, is clouded or
    // dark); the road it leaves does, or has something sitting on it; or it is
    // a dark split, whose reason is that it is the better road and has to be
    // found. The Proving Ground is left out — it is the demonstration track,
    // and its one split is there to show a fork, not to be a choice.
    const says = (track: Track, sector: number, route: number): boolean => {
      const road = track.sectors[sector]?.routes[route];
      const band = (road?.bands ?? []).some(
        (b) =>
          (b.properties.pocket ?? 0) > 0 ||
          (b.properties.hazard ?? 0) > 0 ||
          (b.properties.environment !== undefined && b.properties.environment !== 'open'),
      );
      const fixture = track.fixtures.some((f) => f.sector === sector && f.route === route);
      return band || fixture;
    };
    for (const track of TRACKS) {
      if (track === PROVING_GROUND) continue;
      for (const sector of track.sectors) {
        sector.routes.forEach((route, index) => {
          if (index === 0) return;
          const reason =
            route.grade === 'dark' || says(track, sector.index, index) || says(track, sector.index, 0);
          expect(reason, `${track.name}: ${route.name}`).toBe(true);
        });
      }
    }
  });
});

describe.each([HALO_RINGWAY, EVENT_HORIZON, UMBRA_CROSSING])('$name can be raced', (track: Track) => {
  // The three ships most likely to find a track that cannot be: nothing at
  // all, the opening budget spent well, and all engine with nothing to hold
  // it. Twenty seeds each, a lap from a standing start.
  const seeds = Array.from({ length: 20 }, (_, i) => `race${i}`);
  const ships: ReadonlyArray<readonly [string, readonly Fitted[]]> = [
    ['a bare hull', []],
    ['the reference build', [fit('balanced-engine'), fit('nav-system')]],
    ['a maxed engine and no handling', [fit('speed-engine', 3)]],
  ];

  it.each(ships)('by %s, in a sane time', (_name, build) => {
    for (const seed of seeds) {
      const flown = fly(track, build, mainLine(track), seed);
      expect(flown.home, seed).toBe(true);
      // Between a minute and a half-ish of the slowest hull and nothing absurd:
      // 20 units a second would be a ship that has stopped.
      expect(flown.ticks, seed).toBeGreaterThan(1500);
      expect(flown.ticks, seed).toBeLessThan(10_000);
    }
  });

  it('has at least two forks, and they are not the same grade', () => {
    const grades = track.sectors.flatMap((sector) => sector.routes.slice(1).map((r) => r.grade));
    expect(grades.length).toBeGreaterThanOrEqual(2);
    expect(new Set(grades).size).toBeGreaterThanOrEqual(2);
  });
});
