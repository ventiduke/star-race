// The debrief reads a race back to the player who built the ship. Every claim
// here is one of two kinds.
//
// The first is that it **reads the film and nothing else**: a moment said at
// tick T comes from frames at or before T, an excursion is counted once, a
// ship's sector times add up to its lap. The film is computed before it is
// watched, so a radio that knew how the lap ended would be announcing it.
//
// The second is that a finding is **true of the heat it came from**. These fly
// real heats on real tracks with real builds, and check the sentence against
// the numbers — a debrief that told a tidy ship it ran wide would be worse than
// no debrief, because the player would go and buy the wrong part.

import { describe, expect, it } from 'vitest';
import { botOrders, makeBot } from '../../src/sim/bot';
import {
  debriefOf,
  flyHeat,
  momentsOf,
  reportOf,
  worthOf,
  type Debrief,
  type Finding,
  type OrdersFor,
} from '../../src/sim/debrief';
import {
  leavePit,
  standings,
  startField,
  type Entrant,
  type FieldConfig,
} from '../../src/sim/field';
import { finishesOf, resolveHeat } from '../../src/sim/season';
import { recordSegment, type Frame, type Segment } from '../../src/sim/segment';
import { bareShip, resolveBuild, type Fitted } from '../../src/sim/ship';
import {
  CINDER_COIL,
  KESTREL_LOOP,
  MERIDIAN_RUN,
  PROVING_GROUND,
  type Track,
} from '../../src/sim/track';
import {
  BOOST_WANTS_CLEAR,
  DEBRIEF_CREW_BACK,
  DEBRIEF_CREW_SPENT,
  DEBRIEF_HOT_EXCESS,
  DEBRIEF_MOST_FINDINGS,
  DEBRIEF_SHIELDS_BACK,
  DEBRIEF_WIDE_BENDS,
  LAPS_PER_HEAT,
  TRACK_HALF_WIDTH,
} from '../../src/sim/tuning';

const SEED = 11;

const fit = (componentId: string, level: number, n = 1): Fitted => ({
  uid: `${componentId}-${n}`,
  componentId,
  level,
});

const entrant = (id: string, build: readonly Fitted[]): Entrant => ({
  id,
  name: id === 'player' ? 'You' : id,
  stats: resolveBuild(build),
  build,
  isPlayer: id === 'player',
});

/** The laps of a heat as they would be watched: recorded, with a pit stop between. */
function film(
  entrants: readonly Entrant[],
  config: FieldConfig,
  ordersFor: OrdersFor,
): Segment[] {
  const orders = (lap: number) => entrants.map((e) => ordersFor(e, lap));
  const laps = [recordSegment(startField(entrants, orders(0), config.track), config)];
  for (;;) {
    const previous = laps[laps.length - 1] as Segment;
    if (previous.end.phase !== 'pit') return laps;
    laps.push(
      recordSegment(
        leavePit(previous.end, orders(previous.end.lap + 1), config.track),
        config,
      ),
    );
  }
}

interface Heat {
  readonly track: Track;
  readonly entrants: readonly Entrant[];
  readonly config: FieldConfig;
  readonly ordersFor: OrdersFor;
  readonly laps: readonly Segment[];
}

/** The player's build against two rivals that shopped for the track, as a season would field. */
function heat(track: Track, player: Entrant, rivals?: readonly Entrant[]): Heat {
  const entrants = [
    player,
    ...(rivals ?? [makeBot(track, SEED, 1), makeBot(track, SEED, 2)]),
  ];
  const config: FieldConfig = { track, laps: LAPS_PER_HEAT, seed: SEED };
  // The player flies the golden path; the rivals plan their own.
  const ordersFor: OrdersFor = (e, lap) =>
    e.isPlayer ? { routes: [] } : botOrders(e, track, SEED, lap);
  return { track, entrants, config, ordersFor, laps: film(entrants, config, ordersFor) };
}

const debrief = (h: Heat): Debrief =>
  debriefOf(h.laps, h.track, h.entrants, h.config, h.ordersFor, 'player');

/** A heat is a few hundred milliseconds, so each is flown once however many claims read it. */
function once<T>(make: () => T): () => T {
  let made: { value: T } | undefined;
  return () => (made ??= { value: make() }).value;
}

// The builds. Each is here because of what it does, and the comments say what
// the film showed when they were chosen — the tests then check it rather than
// trust it.

/**
 * All engine and no grip, flown by a crew that is not good enough to brake
 * for it and tough enough to still be the one flying: arrives hot and goes
 * wide. It was scientists while the navigation was the pilot and a crew was
 * only its endurance; scientists are spent by half distance now, and a ship
 * the autopilot is flying is slow rather than hot.
 */
const HOT = [fit('speed-engine', 3), fit('crew-androids', 1)];
/** Grip, the best system and a crew that lasts: holds every bend it meets. */
const TIDY = [fit('handling-engine', 2), fit('nav-system', 3), fit('crew-androids', 2)];
/** A shield on a ship nothing ever reaches. */
const CAUTIOUS = [
  fit('speed-engine', 2),
  fit('general-shields', 2),
  fit('crew-engineers', 1),
];
/** A weapon and a collector, for a track with things lying on it. */
const ARMED = [
  fit('balanced-engine', 2),
  fit('missile-rack', 2),
  fit('collector-shield', 3),
  fit('crew-mercenaries', 1),
];

/** A shield too thin for what the Proving Ground leaves on its road. */
const THIN_SHIELD = [fit('speed-engine', 3), fit('collector-shield', 1)];

const hotOnKestrel = once(() => heat(KESTREL_LOOP, entrant('player', HOT)));
/**
 * The same with a burner lit behind it, for the one claim that needs a bend
 * the race itself marked as thrown: more speed still, on the long track.
 */
const HOTTER = [...HOT, fit('afterburner', 3)];
const hotOnMeridian = once(() => heat(MERIDIAN_RUN, entrant('player', HOTTER)));
/**
 * The hot ship as it used to be crewed: scientists, who are spent by half
 * distance. On the Coil that is a ship with the engine for the straights it
 * does not have, the least grip in the field, and the autopilot flying it —
 * which loses the heat in the bends, where the androids' ship wins it.
 */
const LOOSE = [fit('speed-engine', 3), fit('crew-scientists', 1)];
const hotOnCinder = once(() => heat(CINDER_COIL, entrant('player', LOOSE)));
const tidyOnCinder = once(() => heat(CINDER_COIL, entrant('player', TIDY)));
const cautiousOnKestrel = once(() => heat(KESTREL_LOOP, entrant('player', CAUTIOUS)));
const armedOnProving = once(() => heat(PROVING_GROUND, entrant('player', ARMED)));
const thinShieldOnProving = once(() =>
  heat(PROVING_GROUND, entrant('player', THIN_SHIELD)),
);
/** With nobody else on the road, so that nothing it does is anybody's doing but its own. */
const hotAlone = once(() => heat(KESTREL_LOOP, entrant('player', HOT), []));

const hotOnKestrelDebrief = once(() => debrief(hotOnKestrel()));
const hotOnCinderDebrief = once(() => debrief(hotOnCinder()));
const tidyOnCinderDebrief = once(() => debrief(tidyOnCinder()));
const cautiousOnKestrelDebrief = once(() => debrief(cautiousOnKestrel()));
const armedOnProvingDebrief = once(() => debrief(armedOnProving()));

const titled = (d: Debrief, pattern: RegExp): Finding | undefined =>
  d.findings.find((finding) => pattern.test(finding.title));

/** How many times a film crosses the edge of the path, counted the slow way. */
function crossings(lap: Segment, ship: number): number {
  const frames = lap.frames[ship] ?? [];
  let n = 0;
  for (let k = 1; k < frames.length; k += 1) {
    if (frames[k]?.outside === true && frames[k - 1]?.outside === false) n += 1;
  }
  return n;
}

describe('moments', () => {
  /** The film as it stood at a tick, with everything later than that taken away. */
  const cut = (lap: Segment, tick: number): Segment => ({
    ...lap,
    ticks: tick + 1,
    frames: lap.frames.map((frames) => frames.slice(0, tick + 1)),
    fixtures: lap.fixtures.slice(0, tick + 1),
    swings: lap.swings.map(() => []),
    // Poisoned on purpose: a moment that reached for how the lap ended would
    // throw here rather than quietly know the result.
    end: undefined as unknown as Segment['end'],
  });

  it('says nothing at a tick that a film cut short there would not', () => {
    // Three heats with a lot going on between them: excursions, damage and a
    // boost; a weapon, a pocket and passes; shields lost to a mine and regrown.
    const kinds = new Set<string>();
    for (const h of [hotOnKestrel(), armedOnProving(), thinShieldOnProving()]) {
      const lap = h.laps[0] as Segment;
      const whole = momentsOf(lap, h.track, h.entrants);
      whole.forEach((moment) => kinds.add(moment.kind));
      // Cut on the tick of each moment and on the tick before it, which is
      // where reading one frame too far would show: the moment must be there
      // in the first film and not yet in the second.
      const ticks = [...new Set(whole.map((moment) => moment.tick))];
      expect(ticks.length).toBeGreaterThan(10);
      for (const tick of ticks) {
        for (const at of [tick - 1, tick]) {
          expect(momentsOf(cut(lap, at), h.track, h.entrants)).toEqual(
            whole.filter((moment) => moment.tick <= at),
          );
        }
      }
    }
    // Every kind of moment but the ones no heat here produces has been
    // through it. A spent crew is one a real heat can produce now, and whether
    // these three do turns on how hard gravity is priced — mercenaries at
    // level one are on the edge of lasting a lap of the Proving Ground — so
    // it is allowed and not required.
    kinds.delete('crew-spent');
    expect([...kinds].sort()).toEqual([
      'boost',
      'charge-full',
      'fired',
      'hit',
      'overtake',
      'overtaken',
      'part-hit',
      'recovered',
      'salvage',
      'sector',
      'shields-back',
      'shields-down',
      'wide',
    ]);
  });

  it('says the shields are down when they empty, and back when half has regrown', () => {
    const h = thinShieldOnProving();
    const lap = h.laps[0] as Segment;
    const frames = lap.frames[0] ?? [];
    const mine = momentsOf(lap, h.track, h.entrants).filter((m) => m.ship === 0);
    const down = mine.filter((m) => m.kind === 'shields-down');
    const back = mine.filter((m) => m.kind === 'shields-back');
    expect(down.length).toBeGreaterThan(0);
    expect(back.length).toBeGreaterThan(0);
    const full = h.entrants[0]?.stats.shields ?? 0;
    down.forEach((moment, i) => {
      expect(frames[moment.tick]?.shields).toBe(0);
      expect(frames[moment.tick - 1]?.shields).toBeGreaterThan(0);
      if (back[i] === undefined) {
        // Only the last may go unanswered, and only because the lap ended
        // before half of it had regrown: this ship is slower round than it
        // was, and the second mine takes them nearer the flag.
        expect(i).toBe(down.length - 1);
        expect(
          frames.slice(moment.tick).every((f) => f.shields < full * DEBRIEF_SHIELDS_BACK),
        ).toBe(true);
        return;
      }
      // Back comes after down, at the first tick half the shielding is there.
      const regrown = back[i]?.tick ?? 0;
      expect(regrown).toBeGreaterThan(moment.tick);
      expect(frames[regrown]?.shields).toBeGreaterThanOrEqual(
        full * DEBRIEF_SHIELDS_BACK,
      );
      expect(frames[regrown - 1]?.shields).toBeLessThan(full * DEBRIEF_SHIELDS_BACK);
    });
    // The track's own mine took them the first time, and the moment says so.
    expect(down[0]?.why).toBe('spent on a gravity mine left on the track');
  });

  it('comes in the order it happened', () => {
    const h = armedOnProving();
    const moments = momentsOf(h.laps[0] as Segment, h.track, h.entrants);
    const ticks = moments.map((moment) => moment.tick);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
  });

  it('makes one moment of an excursion, not one for every tick of it', () => {
    const h = hotOnKestrel();
    let wide = 0;
    let outside = 0;
    h.laps.forEach((lap) => {
      const mine = momentsOf(lap, h.track, h.entrants).filter((m) => m.ship === 0);
      const out = mine.filter((m) => m.kind === 'wide');
      expect(out).toHaveLength(crossings(lap, 0));
      // Each has a cause, and the ship came back from each.
      expect(out.every((m) => m.why !== undefined && m.cause !== undefined)).toBe(true);
      expect(mine.filter((m) => m.kind === 'recovered')).toHaveLength(out.length);
      wide += out.length;
      outside += (lap.frames[0] ?? []).filter((frame) => frame.outside).length;
    });
    // The whole point: a handful of moments for a few hundred ticks off the path.
    expect(wide).toBeGreaterThanOrEqual(DEBRIEF_WIDE_BENDS);
    expect(outside).toBeGreaterThan(wide * 20);
  });

  it('gives a cause that agrees with the mark the race left on the bend', () => {
    // The race records a bend when the ship leaves it. A moment may not read
    // that record — it is from the future — so it works the holding speed out
    // again from the frames. The two must agree about the same bend.
    //
    // Over every hot heat here rather than one. Which bend of which heat the
    // race marks as thrown moves with every tuning pass, and the claim is
    // about any bend it marks.
    let checked = 0;
    const hot = [
      hotOnMeridian(),
      hotOnKestrel(),
      heat(KESTREL_LOOP, entrant('player', LOOSE)),
      heat(KESTREL_LOOP, entrant('player', [fit('speed-engine', 3), fit('crew-engineers', 1)])),
      heat(MERIDIAN_RUN, entrant('player', [fit('speed-engine', 3)])),
      heat(MERIDIAN_RUN, entrant('player', [fit('dark-matter-engine', 3)])),
    ];
    hot.forEach((h) => h.laps.forEach((lap) => {
      const out = momentsOf(lap, h.track, h.entrants).filter(
        (m) => m.ship === 0 && m.kind === 'wide',
      );
      for (const swing of lap.swings[0] ?? []) {
        if (!swing.wentWide) continue;
        const moment = out.find((m) => m.radius === swing.radius && m.tick <= swing.tick);
        expect(moment).toBeDefined();
        expect(moment?.over ?? 0).toBeGreaterThanOrEqual(1 + swing.excess - 0.02);
        expect(moment?.why).toContain(`bend r${Math.round(swing.radius)}`);
        checked += 1;
      }
    }));
    expect(checked).toBeGreaterThan(0);
  });

  it('names who a missile was fired at, and tells them who hit them', () => {
    const shooter = entrant('player', [fit('missile-rack', 3), fit('crew-engineers', 3)]);
    const target: Entrant = {
      ...entrant('target', [fit('speed-engine', 1)]),
      name: 'Vex',
    };
    const h = heat(MERIDIAN_RUN, shooter, [target]);
    const moments = h.laps.flatMap((lap) => momentsOf(lap, h.track, h.entrants));

    const fired = moments.filter((m) => m.ship === 0 && m.kind === 'fired');
    const landed = moments.filter((m) => m.ship === 1 && m.kind === 'hit');
    expect(fired.length).toBeGreaterThan(0);
    expect(fired.every((m) => m.text === 'Missile away at Vex')).toBe(true);
    // The target has no shields, so every one of them lands — on the tick after.
    expect(landed.map((m) => m.tick)).toEqual(fired.map((m) => m.tick + 1));
    expect(landed.every((m) => m.text === 'Hit by a missile from You')).toBe(true);

    // And the two ships' reports are the same events seen from each end.
    expect(reportOf(h.laps, 0, h.track).hitsDealt).toBe(landed.length);
    expect(reportOf(h.laps, 1, h.track).hitsTaken).toBe(landed.length);
    expect(reportOf(h.laps, 0, h.track).fires.missile).toBe(fired.length);
  });

  it('says a ship hit the wall on the tick it got there, and who put it there', () => {
    // The heaviest missile there is, worked by the crew that gets most out of
    // one, at a ship with no shields: enough to carry it clean across the road.
    const shooter = entrant('player', [
      fit('missile-rack', 3),
      fit('crew-mercenaries', 3),
    ]);
    const target: Entrant = {
      ...entrant('target', [fit('speed-engine', 1)]),
      name: 'Vex',
    };
    const h = heat(MERIDIAN_RUN, shooter, [target]);

    let walls = 0;
    h.laps.forEach((lap) => {
      const frames = lap.frames[1] ?? [];
      const theirs = momentsOf(lap, h.track, h.entrants).filter((m) => m.ship === 1);
      for (const wall of theirs.filter((m) => m.kind === 'wall')) {
        walls += 1;
        expect(Math.abs(frames[wall.tick]?.offset ?? 0)).toBe(TRACK_HALF_WIDTH);
        expect(Math.abs(frames[wall.tick - 1]?.offset ?? 0)).toBeLessThan(
          TRACK_HALF_WIDTH,
        );
        // It was shoved there, and the excursion that began on that tick says by whom.
        const wide = theirs.find((m) => m.kind === 'wide' && m.tick === wall.tick);
        expect(wide?.cause).toBe('pushed');
        expect(wide?.why).toBe('knocked off the line by a missile from You');
        // A weapon displaces; it is the edge of the path that breaks things.
        const broke = theirs.find((m) => m.kind === 'part-hit' && m.tick === wall.tick);
        expect(broke?.why).toBe('thrown off the path by a missile from You');
      }
    });
    expect(walls).toBeGreaterThan(0);

    const report = reportOf(h.laps, 1, h.track);
    expect(report.wallHits).toBe(walls);
    expect(report.wide.pushed).toBe(report.excursions);
    // Nothing a bend did, so no bend is blamed for any of it.
    expect(report.bendsWide).toBe(0);
    expect(report.worstOver).toBe(0);
  });

  // The next three are about causes the race, as it is tuned today, does not
  // produce: over two laps nothing in the shop wears a crew out, a spent crew
  // does not recover before the pit stop, and a ship that goes wide is always a
  // long way over the holding speed. The rules are still the rules, and tuning
  // moves — so each is checked against a real film with one thing rewritten.
  const rewritten = (
    lap: Segment,
    change: (frame: Frame, tick: number) => Frame,
  ): Segment => ({
    ...lap,
    frames: lap.frames.map((frames, ship) => (ship === 0 ? frames.map(change) : frames)),
  });

  it('says a crew is spent once, and back once it has shed enough', () => {
    const h = tidyOnCinder();
    // Up to spent over three hundred ticks, then down again over the next three hundred.
    const worn = (tick: number): number =>
      Math.max(0, tick <= 300 ? tick / 300 : 1 - (tick - 300) / 300);
    const lap = rewritten(h.laps[0] as Segment, (frame, tick) => ({
      ...frame,
      worn: worn(tick),
    }));
    const crew = momentsOf(lap, h.track, h.entrants).filter(
      (m) => m.ship === 0 && m.kind.startsWith('crew'),
    );
    const ticks = Array.from({ length: 600 }, (_, tick) => tick);
    const spentAt = ticks.find((tick) => worn(tick) >= DEBRIEF_CREW_SPENT) ?? -1;
    const backAt = ticks.find(
      (tick) => tick > spentAt && worn(tick) <= DEBRIEF_CREW_BACK,
    );
    expect(crew.map((m) => [m.kind, m.tick])).toEqual([
      ['crew-spent', spentAt],
      ['crew-back', backAt],
    ]);
    // Once each: it hovers near the top for thirty ticks and is not said thirty times.
    expect(spentAt).toBeLessThan(300);
    expect(backAt).toBeGreaterThan(300);
    // What a spent crew costs is the flying, and the moment says what the
    // ship was being flown at on that tick. It used to say how much handling
    // was gone, when wear came off the grip.
    const flying = lap.frames[0]?.[crew[0]?.tick ?? 0]?.flying ?? 0;
    expect(crew[0]?.why).toBe(
      `the autopilot has the ship: flown at ${Math.round(flying * 100)}%`,
    );
  });

  it('tells a bend the crew could not hold from one the ship was simply too fast for', () => {
    const h = hotAlone();
    // The lap it went wide on. Which one that is is the film's business.
    const lap = h.laps.find((one) =>
      momentsOf(one, h.track, h.entrants).some((m) => m.kind === 'wide'),
    ) as Segment;
    const real = momentsOf(lap, h.track, h.entrants).filter((m) => m.kind === 'wide');
    // As flown: far too fast, with a crew that was nowhere near spent.
    expect(real.length).toBeGreaterThan(0);
    expect(real.every((m) => m.cause === 'too-fast')).toBe(true);
    const worst = Math.max(...real.map((m) => m.over ?? 0));
    expect(worst).toBeGreaterThan(1.3);

    // The same film, slowed until the worst bend is just inside what the ship
    // holds, and flown by a crew that is spent. A worn crew no longer costs a
    // ship its grip, so this is not "over the speed it can hold now": the
    // bend could be held, and what could not hold it was whoever was left
    // flying. It used to be told apart by the handling the wear took off.
    const spent = rewritten(lap, (frame) => ({
      ...frame,
      worn: 1,
      speed: (frame.speed * 0.98) / worst,
    }));
    const crew = momentsOf(spent, h.track, h.entrants)
      .filter((m) => m.kind === 'wide')
      .reduce((a, b) => ((a.over ?? 0) >= (b.over ?? 0) ? a : b));
    expect(crew.cause).toBe('crew');
    expect(crew.over).toBeLessThanOrEqual(1 + DEBRIEF_HOT_EXCESS);
    expect(crew.why).toMatch(
      /^crew too worn to fly bend r\d+: off the line at 0\.\d\dx holding speed$/,
    );

    // And slowed further, with the crew left as it was: inside the holding
    // speed and off the path anyway, which is the line and not the pace.
    const slow = rewritten(lap, (frame) => ({
      ...frame,
      speed: (frame.speed * 0.9) / worst,
    }));
    const line = momentsOf(slow, h.track, h.entrants).filter((m) => m.kind === 'wide');
    expect(line).toHaveLength(real.length);
    expect(line.every((m) => m.cause === 'line')).toBe(true);
    expect(line[0]?.why).toMatch(/^off the line in bend r\d+ at 0\.\d\dx holding speed$/);
  });

  it('calls out a part that was hit, by name and by its place in the build', () => {
    const h = hotOnKestrel();
    const hits = h.laps.flatMap((lap, i) =>
      momentsOf(lap, h.track, h.entrants)
        .filter((m) => m.ship === 0 && m.kind === 'part-hit')
        .map((m) => ({ lap: i, ...m })),
    );
    expect(hits.length).toBeGreaterThan(0);
    for (const hit of hits) {
      const frames = h.laps[hit.lap]?.frames[0] ?? [];
      const part = hit.part ?? -1;
      // The part it names really did lose condition on that tick.
      expect(frames[hit.tick]?.parts[part]).toBeLessThan(
        frames[hit.tick - 1]?.parts[part] ?? 0,
      );
      expect(hit.text).toMatch(/^(Speed-focused engine L3|Androids L1) hit: \d+% left/);
    }
  });

  it('times every sector for every ship', () => {
    const h = tidyOnCinder();
    const lap = h.laps[0] as Segment;
    const sectors = momentsOf(lap, h.track, h.entrants).filter(
      (m) => m.kind === 'sector',
    );
    expect(sectors).toHaveLength(h.track.sectors.length * h.entrants.length);
    // The last one is said as the ship crosses the line.
    const mine = sectors.filter((m) => m.ship === 0);
    expect(mine[mine.length - 1]?.tick).toBe(lap.end.ships[0]?.lapTicks[0]);
  });
});

describe('a ship report', () => {
  it('adds up: sectors to laps, laps to the heat, straights and bends to all of it', () => {
    for (const h of [hotOnKestrel(), armedOnProving()]) {
      h.entrants.forEach((_, ship) => {
        const report = reportOf(h.laps, ship, h.track);
        const final = (h.laps[h.laps.length - 1] as Segment).end;
        expect(report.totalTicks).toBe(final.ships[ship]?.totalTicks);
        expect(report.lapTicks).toEqual(final.ships[ship]?.lapTicks);
        expect(report.lapTicks.reduce((a, b) => a + b, 0)).toBe(report.totalTicks);
        report.sectorTicks.forEach((sectors, lap) => {
          expect(sectors).toHaveLength(h.track.sectors.length);
          expect(sectors.every((ticks) => ticks > 0)).toBe(true);
          expect(sectors.reduce((a, b) => a + b, 0)).toBe(report.lapTicks[lap]);
        });
        expect(report.straightTicks + report.bendTicks).toBe(report.totalTicks);
        expect(report.place).toBe(
          standings(final).find((row) => row.ship === final.ships[ship])?.place,
        );
      });
    }
  });

  it('counts an excursion once, and sorts every one of them by cause', () => {
    const h = hotOnKestrel();
    const report = reportOf(h.laps, 0, h.track);
    expect(report.excursions).toBe(h.laps.reduce((n, lap) => n + crossings(lap, 0), 0));
    expect(Object.values(report.wide).reduce((a, b) => a + b, 0)).toBe(report.excursions);
    expect(report.bendsWide).toBeLessThanOrEqual(report.bends);
    // Six bends a lap on the Kestrel Loop, two laps.
    expect(report.bends).toBe(h.track.bends.length * LAPS_PER_HEAT);
    // It went wide because it was too fast, and the report says by how much.
    expect(report.wide['too-fast']).toBeGreaterThanOrEqual(DEBRIEF_WIDE_BENDS);
    expect(report.worstOver).toBeGreaterThan(1.3);
  });

  it('never calls a ship flown perfectly held back, and always one flown badly', () => {
    // Nothing the shop sells flies a ship perfectly any more — that was a
    // maxed navigation system, when the system was the pilot — so the ship
    // that is never held back is made of stats: grip, and an autopilot at 1.
    const perfect: Entrant = {
      id: 'player',
      name: 'You',
      stats: { ...bareShip(0.9, 1.3), pilot: 0, autopilot: 1 },
      isPlayer: true,
    };
    const tidy = reportOf(heat(CINDER_COIL, perfect).laps, 0, CINDER_COIL);
    expect(tidy.ticksLifting).toBe(0);
    expect(tidy.liftCost).toBe(0);
    // And the best real ship there is to build is held back less than the hot one.
    const built = reportOf(tidyOnCinder().laps, 0, CINDER_COIL);

    const hot = reportOf(hotOnCinder().laps, 0, CINDER_COIL);
    expect(hot.ticksLifting).toBeGreaterThan(300);
    // What it gave away is a share of those ticks, never more than all of them.
    expect(hot.liftCost).toBeGreaterThan(0);
    expect(hot.liftCost).toBeLessThan(hot.ticksLifting);
    expect(hot.liftCostBends).toBeLessThanOrEqual(hot.liftCost);
    expect(built.liftCost).toBeLessThan(hot.liftCost);
  });

  it('reads the same hit as soaked on a shielded ship and as damage on a bare one', () => {
    // The same engine on the same track with and without a shield goes wide in
    // the same place: shields do not change how a ship flies. So what one ship's
    // shields soaked is what the other's parts took.
    //
    //
    // Which heat throws which ship exactly once moves with every tuning pass,
    // so this looks for one among a few rather than naming it. Once matters,
    // because a ship that has been hurt flies differently afterwards and the
    // two films part company at the first hit. (It was a level two speed
    // engine on the Coil, which nothing throws any more: the speed engine
    // stopped taking grip off a ship.)
    const thrownOnce = [
      [fit('speed-engine', 2), fit('crew-scientists', 1)],
      [fit('speed-engine', 3), fit('crew-androids', 2)],
      [fit('speed-engine', 3), fit('crew-scientists', 1)],
      [fit('speed-engine', 3), fit('crew-engineers', 1)],
      [fit('speed-engine', 3)],
    ]
      .flatMap((engine) => [KESTREL_LOOP, MERIDIAN_RUN].map((track) => ({ engine, track })))
      .map(({ engine, track }) => ({
        kept: reportOf(
          heat(track, entrant('player', [...engine, fit('general-shields', 2)])).laps,
          0,
          track,
        ),
        took: reportOf(heat(track, entrant('player', engine)).laps, 0, track),
      }))
      .find(({ kept, took }) => kept.excursions === 1 && took.excursions === 1);
    if (thrownOnce === undefined) throw new Error('no heat here throws a ship exactly once');
    const { kept, took } = thrownOnce;

    expect(kept.excursions).toBeGreaterThan(0);
    expect(kept.shieldSoaked).toBeGreaterThan(0);
    expect(kept.damageTaken).toBe(0);
    expect(kept.partHits).toBe(0);
    expect(kept.partLow.every((condition) => condition === 1)).toBe(true);

    expect(took.shieldSoaked).toBe(0);
    expect(took.partHits).toBe(kept.excursions);
    expect(took.damageTaken).toBeCloseTo(kept.shieldSoaked, 6);
    expect(Math.min(...took.partLow)).toBeLessThan(1);
    // A ship that fitted no shields is not reported as having them down.
    expect(took.shieldsDownTicks).toBe(0);
  });

  it('counts a full charge as wasted only on a ship with something to spend it on', () => {
    // Every ship gathers charge; one with no ability is full all race and
    // that is not a thing to tell anybody.
    expect(reportOf(tidyOnCinder().laps, 0, CINDER_COIL).chargeFullTicks).toBe(0);

    const hot = reportOf(hotOnCinder().laps, 0, CINDER_COIL);
    expect(hot.fires.boost).toBeUndefined();
    expect(hot.chargeFullTicks).toBeGreaterThan(hot.totalTicks / 2);
  });

  it('reports what the heat pays for collecting, not only what was gathered', () => {
    const h = armedOnProving();
    const report = reportOf(h.laps, 0, h.track);
    const paid = finishesOf((h.laps[h.laps.length - 1] as Segment).end).find(
      (finish) => finish.id === 'player',
    );
    expect(report.collected).toBe(paid?.collected);
    expect(report.salvage).toBeGreaterThan(0);
    expect(report.darkMatter).toBeGreaterThan(0);
    expect(report.shieldSoaked).toBeGreaterThan(0);
  });
});

describe('what a part was worth', () => {
  const allBots =
    (track: Track): OrdersFor =>
    (e, lap) =>
      botOrders(e, track, SEED, lap);

  it('flies the heat again exactly as it was run', () => {
    const track = KESTREL_LOOP;
    const entrants = [
      makeBot(track, SEED, 0),
      makeBot(track, SEED, 1),
      makeBot(track, SEED, 2),
    ];
    const config: FieldConfig = { track, laps: LAPS_PER_HEAT, seed: SEED };

    // Against the season's own way of resolving a heat nobody watched...
    const flown = flyHeat(entrants, config, allBots(track));
    expect(finishesOf(flown)).toEqual(resolveHeat(entrants, config));

    // ...and against the film of one that somebody did.
    const laps = film(entrants, config, allBots(track));
    const watched = (laps[laps.length - 1] as Segment).end;
    expect(flown.ships.map((ship) => ship.totalTicks)).toEqual(
      watched.ships.map((ship) => ship.totalTicks),
    );
    expect(flown.ships.map((ship) => ship.lapTicks)).toEqual(
      watched.ships.map((ship) => ship.lapTicks),
    );
  });

  it('says a debrief was measured against the race that was watched', () => {
    expect(hotOnKestrelDebrief().replayed).toBe(true);

    // Hand it different orders than the heat was flown on and it says so,
    // rather than passing one race's worth off as another's.
    const h = armedOnProving();
    const other = debriefOf(
      h.laps,
      h.track,
      h.entrants,
      { ...h.config, seed: SEED + 1 },
      h.ordersFor,
      'player',
    );
    expect(other.replayed).toBe(false);
  });

  it('charges ticks for taking a level 1 engine off a simple build', () => {
    const player = entrant('player', [fit('balanced-engine', 1)]);
    const h = heat(KESTREL_LOOP, player);
    const worth = worthOf(h.entrants, h.config, h.ordersFor, 'player');
    expect(worth).toHaveLength(1);
    const engine = worth[0];
    expect(engine).toMatchObject({
      index: 0,
      uid: 'balanced-engine-1',
      componentId: 'balanced-engine',
      level: 1,
      idle: false,
    });
    expect(engine?.ticks).toBeGreaterThan(0);

    // Exact, not estimated: it is the difference between two real heats.
    const stripped: Entrant = { ...player, build: [], stats: resolveBuild([]) };
    const without = flyHeat([stripped, ...h.entrants.slice(1)], h.config, h.ordersFor);
    const mine = (h.laps[h.laps.length - 1] as Segment).end.ships[0]?.totalTicks ?? 0;
    expect(engine?.ticks).toBe((without.ships[0]?.totalTicks ?? 0) - mine);
    expect(engine?.placeWithout).toBe(
      standings(without).find((row) => row.ship === without.ships[0])?.place,
    );
  });

  it('finds the part that was along for the ride', () => {
    const d = cautiousOnKestrelDebrief();
    const shield = d.worth.find((row) => row.componentId === 'general-shields');
    // Nothing ever reached it, so the heat is the same heat without it.
    expect(d.player.shieldSoaked).toBe(0);
    expect(shield).toMatchObject({ idle: true, ticks: 0, places: 0, collected: 0 });
    // And the engine beside it is not.
    expect(d.worth.find((row) => row.componentId === 'speed-engine')?.idle).toBe(false);
  });

  it('counts the credits a collector brought in', () => {
    const d = armedOnProvingDebrief();
    const collector = d.worth.find((row) => row.componentId === 'collector-shield');
    expect(collector?.collected).toBeGreaterThan(0);
    expect(collector?.collected).toBeLessThanOrEqual(d.player.collected);
    expect(collector?.idle).toBe(false);
  });

  it('has nothing to say about a ship with nothing fitted', () => {
    const player: Entrant = {
      id: 'player',
      name: 'You',
      stats: bareShip(1, 1),
      isPlayer: true,
    };
    const h = heat(CINDER_COIL, player);
    expect(worthOf(h.entrants, h.config, h.ordersFor, 'player')).toEqual([]);
  });
});

describe('findings', () => {
  it('are few, in order, and point at parts that exist', () => {
    for (const d of [
      hotOnKestrelDebrief(),
      hotOnCinderDebrief(),
      tidyOnCinderDebrief(),
      cautiousOnKestrelDebrief(),
      armedOnProvingDebrief(),
    ]) {
      expect(d.findings.length).toBeGreaterThan(0);
      expect(d.findings.length).toBeLessThanOrEqual(DEBRIEF_MOST_FINDINGS);
      const weights = d.findings.map((finding) => finding.weight);
      expect(weights).toEqual([...weights].sort((a, b) => b - a));
      for (const finding of d.findings) {
        expect(finding.title.length).toBeLessThanOrEqual(48);
        expect(finding.detail.length).toBeGreaterThan(0);
        if (finding.part !== undefined) {
          expect(finding.part).toBeGreaterThanOrEqual(0);
          expect(finding.part).toBeLessThan(d.worth.length);
        }
      }
    }
  });

  it('tell a fast ship with no grip on the Cinder Coil to reach for handling', () => {
    const d = hotOnCinderDebrief();
    const handling = d.findings.filter(
      (finding) => finding.tone === 'costing' && finding.reach === 'handling',
    );
    expect(handling.length).toBeGreaterThan(0);

    // And the sentence is the film's: the time it names is the time the ship
    // spent in the bends over the winner's, and it has less handling to its name.
    const bends = titled(d, /^Lost .* in the bends$/);
    const winner = d.field.find((report) => report.place === 1);
    expect(bends?.reach).toBe('handling');
    expect(bends?.ticks).toBe(d.player.bendTicks - (winner?.bendTicks ?? 0));
    const h = hotOnCinder();
    expect(h.entrants[0]?.stats.handling).toBeLessThan(
      h.entrants[winner?.ship ?? 0]?.stats.handling ?? 0,
    );
  });

  it('tell a ship that ran wide how many bends, and how far over it was', () => {
    const d = hotOnKestrelDebrief();
    const wide = titled(d, /^Ran wide at/);
    expect(wide).toMatchObject({ tone: 'costing', reach: 'handling' });
    expect(wide?.title).toBe(`Ran wide at ${d.player.bendsWide} bends`);
    expect(wide?.detail).toContain(`${d.player.worstOver.toFixed(2)}x holding speed`);
    expect(wide?.ticks).toBe(d.player.ticksOutside);
  });

  it('do not tell a ship that never left the path that it did', () => {
    const d = tidyOnCinderDebrief();
    expect(d.player.excursions).toBe(0);
    expect(titled(d, /wide/i)).toBeUndefined();
    expect(d.findings.some((f) => f.tone === 'costing' && f.reach === 'handling')).toBe(
      false,
    );
    // It won, and the debrief says what worked. The one thing it is told
    // cost it anything is the thing every ship in the catalogue is told now
    // that none of them is flown perfectly: what the pilot gave away under
    // the speed the road allowed. Nothing else.
    expect(d.player.place).toBe(1);
    const costing = d.findings.filter((finding) => finding.tone !== 'working');
    expect(costing.map((finding) => finding.title)).toEqual(
      costing.length === 0 ? [] : [expect.stringMatching(/^Held back for /)],
    );
    expect(costing.every((finding) => finding.reach === 'crew')).toBe(true);
    expect(titled(d, /^Held the path at every bend$/)).toBeDefined();
  });

  it('say what a part was worth, and what place the ship takes without it', () => {
    const d = tidyOnCinderDebrief();
    const engine = d.worth.find((row) => row.componentId === 'handling-engine');
    const finding = d.findings.find((f) => f.part === engine?.index);
    expect(engine?.ticks).toBeGreaterThan(0);
    expect(finding?.tone).toBe('working');
    expect(finding?.title).toBe(
      `Handling-focused engine L2 was worth ${((engine?.ticks ?? 0) / 60).toFixed(1)}s`,
    );
    expect(finding?.ticks).toBe(engine?.ticks);
    // The engine is what won it: without it this ship is second. It was the
    // navigation system when that was the pilot; under a crew it is the
    // floor, and on this ship worth a second and a bit and no places.
    expect(engine?.places).toBe(1);
    expect(finding?.detail).toContain('Without it you finish 2nd, not 1st.');
    const nav = d.worth.find((row) => row.componentId === 'nav-system');
    expect(nav?.ticks).toBeGreaterThan(0);
    expect(nav?.places).toBe(0);
  });

  it('name the part that changed nothing, and say why', () => {
    const d = cautiousOnKestrelDebrief();
    const idle = d.findings.find((finding) => finding.tone === 'idle');
    expect(idle?.title).toBe('General shields L2 changed nothing');
    expect(idle?.part).toBe(1);
    expect(idle?.detail).toContain('you never left the path');
    expect(idle?.detail).toContain('nothing was landed on you');
  });

  it('call a weapon worth a place when it cost its owner time and a rival more', () => {
    // The clock and the standings disagree here, and the season pays by place.
    //
    // It needs a heat close enough for a missile to decide, and which heat
    // that is moves with every tuning pass — so this looks for one among a
    // few duels rather than naming it: the same ship with a rack and without,
    // or against a crew a shade better. (It was this ship against two bots on
    // the Meridian, which it now wins by eight seconds with or without.)
    const armedShip = [fit('balanced-engine', 2), fit('missile-rack', 2), fit('crew-mercenaries', 1)];
    const duels: readonly (readonly [Track, readonly Fitted[]])[] = [
      [MERIDIAN_RUN, [fit('balanced-engine', 2), fit('crew-mercenaries', 1)]],
      [KESTREL_LOOP, [fit('balanced-engine', 2), fit('crew-androids', 1)]],
      [KESTREL_LOOP, [fit('balanced-engine', 2), fit('crew-engineers', 2)]],
      [CINDER_COIL, [fit('balanced-engine', 2), fit('crew-engineers', 2)]],
      [MERIDIAN_RUN, [fit('balanced-engine', 2), fit('crew-androids', 1)]],
    ];
    const decided = duels
      .map(([track, rival]) => {
        const close = armedShip;
        const h = heat(track, entrant('player', close), [
          { ...entrant('rival', rival), name: 'Sable Rook' },
        ]);
        const d = debrief(h);
        return { close, h, d, rack: d.worth.find((row) => row.componentId === 'missile-rack') };
      })
      .find(
        ({ d, rack }) => d.player.place === 1 && rack?.places === 1 && (rack?.ticks ?? 0) < 0,
      );
    if (decided === undefined) throw new Error('no heat here is decided by the missile rack');
    const { close, h, d, rack } = decided;
    expect(d.player.place).toBe(1);
    expect(rack?.places).toBe(1);
    expect(rack?.ticks).toBeLessThan(0);

    // (The rack is also the part the unspent-charge tip points at.)
    const finding = d.findings.find(
      (f) => f.part === rack?.index && f.tone === 'working',
    );
    expect(finding?.title).toBe('Missile rack L2 was worth 1 place');
    expect(finding?.detail).toContain('Without it you finish 2nd, not 1st.');
    expect(finding?.detail).toContain(
      `It cost you ${(-(rack?.ticks ?? 0) / 60).toFixed(1)}s on the clock, and the ship you beat more.`,
    );

    // "And the ship you beat more" is a claim about somebody else's race, so
    // fly it: the heat without the rack, and what the runner-up did in each.
    const second = d.field.find((report) => report.place === 2);
    const without = close.filter((item) => item.componentId !== 'missile-rack');
    const disarmed = flyHeat(
      [entrant('player', without), ...h.entrants.slice(1)],
      h.config,
      h.ordersFor,
    );
    const theirs = disarmed.ships[second?.ship ?? 0]?.totalTicks ?? 0;
    expect((second?.totalTicks ?? 0) - theirs).toBeGreaterThan(-(rack?.ticks ?? 0));
  });

  it('say a boost never fired, and that the track has no straight long enough', () => {
    const d = hotOnCinderDebrief();
    const tip = titled(d, /^Boost charged and never fired$/);
    expect(tip).toMatchObject({ tone: 'tip', part: 0 });
    expect(tip?.ticks).toBe(d.player.chargeFullTicks);
    // The Cinder Coil's longest straight is 80 units and a boost wants 150.
    expect(BOOST_WANTS_CLEAR).toBeGreaterThan(80);
    expect(tip?.detail).toContain('the longest straight on your line is 80');
  });

  it('put time lost down to the pilot when the pilot is what held it back', () => {
    // The same engine as the ship that beats it, and nothing else. What the
    // rival has is a crew to fly it, and the film can show that is the gap.
    // (It was a navigation system, when that was what flew a ship.)
    const player = entrant('player', [fit('balanced-engine', 2)]);
    const rival: Entrant = {
      ...entrant('rival', [fit('balanced-engine', 2), fit('crew-androids', 2)]),
      name: 'Sable Rook',
    };
    const h = heat(KESTREL_LOOP, player, [rival]);
    const d = debrief(h);

    expect(d.player.place).toBe(2);
    expect(d.player.excursions).toBeLessThanOrEqual(1);
    expect(h.entrants[0]?.stats.pilot).toBe(0);
    expect(h.entrants[1]?.stats.pilot).toBeGreaterThan(0.7);

    const outflown = titled(d, /^Outflown, not outbuilt$/);
    expect(outflown).toMatchObject({ tone: 'tip', reach: 'crew' });
    expect(outflown?.detail).toContain('Sable Rook');
    // It says what to do about it, and with nobody aboard that is one thing.
    expect(outflown?.detail).toContain('Hire a crew.');
    // Whatever it says about the straights and the bends, it does not send
    // the player to the shop for an engine it already has.
    expect(d.findings.some((f) => f.reach === 'thrust' || f.reach === 'handling')).toBe(
      false,
    );
    // And the rival, who has the pilots, gave away less than half as much.
    // Not nothing: no crew flies perfectly, and the film says so of them too.
    expect(d.field[1]?.liftCost).toBeLessThan(d.player.liftCost / 2);
  });

  it('say the crew was spent when it was, and not when it was not', () => {
    // A ship made of stats: quick, grippy, flown by a good crew, and crewed
    // by nobody who lasts. (The shop sells crews that wear out now; this one
    // is still the cleanest way to have nothing else wrong with the ship.)
    const frail: Entrant = {
      id: 'player',
      name: 'You',
      stats: { ...bareShip(1.3, 1.4), pilot: 0.85, endurance: 0.05 },
      isPlayer: true,
    };
    const d = debrief(heat(CINDER_COIL, frail));
    const share = d.player.crewSpentTicks / d.player.totalTicks;
    expect(share).toBeGreaterThan(0.12);
    expect(d.player.wornPeak).toBe(1);
    const crew = titled(d, /^Crew spent for \d+% of the heat$/);
    expect(crew).toMatchObject({ tone: 'costing', reach: 'crew' });
    expect(crew?.title).toBe(`Crew spent for ${Math.round(share * 100)}% of the heat`);

    const fresh = tidyOnCinderDebrief();
    expect(fresh.player.crewSpentTicks).toBe(0);
    expect(titled(fresh, /^Crew /)).toBeUndefined();
  });

  it('send a ship that slid wide inside the holding speed to its pilot, not to an engine', () => {
    // No heat flown today does this, so it is a real film with the speed
    // rewritten — see the same trick under moments. What is being checked is
    // that the debrief follows the cause: the same excursions that read as
    // "too fast" as flown must not send the player for handling once the film
    // says the ship was inside what the bends allowed.
    const h = hotAlone();
    const asFlown = debrief(h);
    expect(titled(asFlown, /^Ran wide at/)?.reach).toBe('handling');

    const worst = asFlown.player.worstOver;
    const slowed = h.laps.map((lap) => ({
      ...lap,
      frames: lap.frames.map((frames) =>
        frames.map((frame) => ({ ...frame, speed: (frame.speed * 0.9) / worst })),
      ),
    }));
    const d = debriefOf(slowed, h.track, h.entrants, h.config, h.ordersFor, 'player');
    expect(d.player.wide.line).toBe(d.player.excursions);
    expect(d.player.wide.line).toBeGreaterThanOrEqual(DEBRIEF_WIDE_BENDS);
    expect(titled(d, /^Ran wide at/)).toBeUndefined();
    const slid = titled(d, /^Slid wide at \d+ bends it could hold$/);
    expect(slid).toMatchObject({ tone: 'costing', reach: 'crew' });
    expect(slid?.title).toContain(`${d.player.wide.line} bends`);

    // And with the crew spent instead, the ones that came inside the holding
    // speed are counted and laid at the crew's door.
    const spent = h.laps.map((lap) => ({
      ...lap,
      frames: lap.frames.map((frames) =>
        frames.map((frame) => ({
          ...frame,
          worn: 1,
          speed: (frame.speed * 0.98) / worst,
        })),
      ),
    }));
    const c = debriefOf(spent, h.track, h.entrants, h.config, h.ordersFor, 'player');
    expect(c.player.wide.crew).toBeGreaterThan(0);
    const crew = titled(c, /^Crew spent for 100% of the heat$/);
    expect(crew).toMatchObject({ tone: 'costing', reach: 'crew' });
    expect(crew?.detail).toMatch(
      new RegExp(
        `${c.player.wide.crew} excursions? came inside the holding speed with the crew too worn`,
      ),
    );
  });

  it('praise shields for what they soaked, and blame the lack of them for what got through', () => {
    const armed = armedOnProvingDebrief();
    const soaked = titled(armed, /^Shields soaked \d+ damage$/);
    expect(soaked?.tone).toBe('working');
    expect(soaked?.title).toBe(
      `Shields soaked ${Math.round(armed.player.shieldSoaked)} damage`,
    );

    const hot = hotOnKestrelDebrief();
    expect(hot.player.partHits).toBeGreaterThan(0);
    const bare = titled(hot, /^No shields: \d+ hits? reached parts$/);
    expect(bare).toMatchObject({ tone: 'costing', reach: 'shields' });
    expect(bare?.title).toContain(`${hot.player.partHits} hit`);
    // It names the part that came off worst, which is the lowest in the report.
    const lowest = hot.player.partLow.indexOf(Math.min(...hot.player.partLow));
    expect(bare?.part).toBe(lowest);
  });
});

describe('where the time goes, sector by sector', () => {
  it("sets the player's best through each sector against the quickest rival's", () => {
    const d = hotOnKestrelDebrief();
    expect(d.sectors).toHaveLength(KESTREL_LOOP.sectors.length);
    for (const row of d.sectors) {
      const best = (ship: number): number =>
        Math.min(
          ...(d.field[ship]?.sectorTicks ?? []).map((lap) => lap[row.sector] ?? 0),
        );
      expect(row.mine).toBe(best(0));
      expect(row.best).toBe(Math.min(best(1), best(2)));
      expect(['bot-1', 'bot-2']).toContain(row.bestBy);
      expect(row.bestByName).toBe(d.field.find((r) => r.id === row.bestBy)?.name);
    }
  });
});

describe('the parts that came after it', () => {
  it('does not read an afterburner cooking its own engine as the ship being hit', () => {
    // A part going down is a hit, unless the ship is doing it to itself: the
    // burner takes a little off the engine and off itself on every tick it is
    // lit, which over a heat is several thousand ticks of falling condition.
    // The one real hit in this heat is the bend that throws the ship, and it
    // is the only one counted.
    const h = hotOnMeridian();
    const report = reportOf(h.laps, 0, h.track);
    const engineLow = report.partLow[0] ?? 1;
    expect(engineLow).toBeLessThan(0.8);
    expect(report.partHits).toBe(report.excursions);
    expect(report.partHits).toBeLessThan(5);
    const hits = h.laps.flatMap((lap) =>
      momentsOf(lap, h.track, h.entrants).filter(
        (m) => m.ship === 0 && m.kind === 'part-hit',
      ),
    );
    expect(hits).toHaveLength(report.partHits);
  });

  it('does not call the empty seats of a ship with nobody aboard a spent crew', () => {
    const h = heat(KESTREL_LOOP, entrant('player', [fit('speed-engine', 3)]));
    const report = reportOf(h.laps, 0, h.track);
    expect(report.wornPeak).toBeGreaterThan(DEBRIEF_CREW_SPENT);
    expect(report.crewSpentTicks).toBe(0);
    const moments = h.laps.flatMap((lap) => momentsOf(lap, h.track, h.entrants));
    expect(moments.some((m) => m.ship === 0 && m.kind === 'crew-spent')).toBe(false);
    expect(titled(debrief(h), /^Crew /)).toBeUndefined();
  });

  it('says how well the ship was flown, and sends a crewless one to hire a crew', () => {
    const h = heat(KESTREL_LOOP, entrant('player', [fit('balanced-engine', 2)]));
    const d = debrief(h);
    expect(d.player.flyingMean).toBeCloseTo(h.entrants[0]?.stats.autopilot ?? -1, 6);
    const held = d.findings.find((f) => /Held back|Outflown/.test(f.title));
    expect(held?.reach).toBe('crew');
    expect(held?.detail).toContain('Hire a crew.');
  });
});
