import { describe, expect, it } from 'vitest';
import { statsOf, type Owned } from '../../src/arena/sim/build';
import { ARENA, layoutOf, TESSALY_RING } from '../../src/arena/sim/circuit';
import { FLAG, paceOf, runRace, type Entrant, type Race } from '../../src/arena/sim/race';
import { LAPS, RACE_LIMIT, TICK_HZ } from '../../src/arena/sim/tuning';

/**
 * The race is the thing every other part of the game stands on, and it is
 * judged by eye. What can be pinned is that it is a function of its inputs,
 * that its numbers stay inside what they mean, and that each rule a player is
 * told about actually moves the result the way the player was told it would.
 */

const ship = (name: string, parts: readonly (readonly [string, number])[] = []): Entrant => ({
  id: name,
  name,
  parts: parts.map(([id, copies]): Owned => ({ id, copies })),
});

const SEEDS = [3, 17, 101, 2024, 9001];

/** Mean race time of one ship alone on the track. */
const solo = (parts: readonly (readonly [string, number])[]): number =>
  SEEDS.reduce((sum, seed) => sum + (runRace(ARENA, [ship('a', parts)], seed).reports[0]?.time ?? 0), 0) /
  SEEDS.length;

const FIELD: Entrant[] = [
  ship('bare'),
  ship('drive', [['ion-thruster', 3], ['torque-coil', 3], ['afterburner', 3]]),
  ship('aero', [['winglets', 3], ['air-brake', 3], ['gyro', 3]]),
  ship('tank', [['hull-plating', 3], ['shield-cell', 3], ['repair-drone', 3]]),
  ship('guns', [['pulse-laser', 3], ['missile-rack', 3], ['mine-layer', 3]]),
  ship('tech', [['capacitor', 3], ['tow-scoop', 3], ['jammer', 3]]),
];

describe('the circuit', () => {
  it('is all straight, corner or both, and adds up', () => {
    const { makeup, length } = ARENA;
    expect(makeup.straight + makeup.corner).toBeCloseTo(1, 6);
    expect(length).toBe(Math.round(TESSALY_RING.length));
    expect(makeup.debris).toBeGreaterThan(0);
  });

  it('counts a corner that straddles the line once', () => {
    const { corners, cornerAt, length } = layoutOf(TESSALY_RING);
    const first = cornerAt[0] as number;
    const last = cornerAt[length - 1] as number;
    // The last hairpin runs up to the line; whatever unit 0 is in, it is not a second corner.
    if (first >= 0) expect(first).toBe(last);
    corners.forEach((corner, i) => expect(corner.index).toBe(i));
  });

  it('has corners tight enough to run wide in, and one that is not', () => {
    expect(ARENA.corners.some((corner) => corner.tight)).toBe(true);
    expect(ARENA.corners.some((corner) => !corner.tight)).toBe(true);
  });
});

describe('a race is a function of who is in it and a seed', () => {
  it('is the same race without its film: every result, and no frames', () => {
    for (const seed of SEEDS) {
      const watched = runRace(ARENA, FIELD, seed);
      const { frames, ...unwatched } = runRace(ARENA, FIELD, seed, { film: false });
      expect(frames).toHaveLength(0);
      expect(unwatched.ticks).toBe(watched.frames.length);
      // Everything a race says but the film itself: reports, events, mines, order, stats, plans, ticks.
      const { frames: film, ...rest } = watched;
      expect(film.length).toBeGreaterThan(0);
      expect(unwatched).toEqual(rest);
    }
  });

  it('comes out the same twice', () => {
    const a = runRace(ARENA, FIELD, 42);
    const b = runRace(ARENA, FIELD, 42);
    expect(b.order).toEqual(a.order);
    expect(b.ticks).toBe(a.ticks);
    expect(b.events).toEqual(a.events);
    expect(b.frames[b.ticks - 1]).toEqual(a.frames[a.ticks - 1]);
  });

  it('times its laps from the lights, so they add up to the race', () => {
    for (const seed of SEEDS) {
      const report = runRace(ARENA, [ship('a')], seed).reports[0];
      expect(report?.laps).toHaveLength(LAPS);
      const sum = (report?.laps ?? []).reduce((total, lap) => total + lap, 0);
      // A lap is timed to the tick and the race to a fraction of one: no further apart than that, a lap.
      expect(Math.abs(sum - (report?.time ?? 0))).toBeLessThan((LAPS + 1) / TICK_HZ);
    }
  });

  it('can come out differently on another seed', () => {
    const times = SEEDS.map((seed) => runRace(ARENA, FIELD, seed).reports.map((r) => r.time.toFixed(3)).join());
    expect(new Set(times).size).toBeGreaterThan(1);
  });

  it('does not depend on anything but its arguments', () => {
    // Run something else in between: no state may leak from one race to the next.
    const a = runRace(ARENA, FIELD, 7);
    runRace(ARENA, [...FIELD].reverse(), 8);
    expect(runRace(ARENA, FIELD, 7).events).toEqual(a.events);
  });
});

describe('the numbers stay inside what they mean', () => {
  const races: Race[] = SEEDS.map((seed) => runRace(ARENA, FIELD, seed));

  it('finishes everyone, well inside the limit, each in a place of their own', () => {
    for (const race of races) {
      expect(race.reports.every((r) => r.finished)).toBe(true);
      expect(Math.max(...race.reports.map((r) => r.time))).toBeLessThan(RACE_LIMIT * 0.6);
      expect([...race.order].sort()).toEqual(FIELD.map((_, i) => i));
      expect(race.reports.map((r) => r.place).sort()).toEqual(FIELD.map((_, i) => i + 1));
      for (const report of race.reports) expect(report.laps).toHaveLength(LAPS);
    }
  });

  it('never moves a ship backwards, below no hull, or above its shield', () => {
    for (const race of races) {
      const hull = race.stats.map((s) => s.hull);
      const shield = race.stats.map((s) => s.shield);
      for (let t = 1; t < race.ticks; t += 1) {
        race.frames[t]?.forEach((frame, i) => {
          expect(frame.d).toBeGreaterThanOrEqual((race.frames[t - 1]?.[i]?.d ?? 0) - 1e-9);
          expect(frame.hull).toBeGreaterThanOrEqual(0);
          expect(frame.hull).toBeLessThanOrEqual((hull[i] as number) + 1e-6);
          expect(frame.shield).toBeGreaterThanOrEqual(-1e-6);
          expect(frame.shield).toBeLessThanOrEqual((shield[i] as number) + 1e-6);
          for (const charge of frame.charge) {
            expect(charge).toBeGreaterThanOrEqual(0);
            expect(charge).toBeLessThanOrEqual(1);
          }
        });
      }
    }
  });

  it('holds everyone on the grid until the lights', () => {
    const race = races[0] as Race;
    const go = race.events.find((event) => event.kind === 'go');
    expect(go).toBeDefined();
    const before = race.frames[(go?.tick ?? 1) - 1] ?? [];
    for (const frame of before) {
      expect(frame.v).toBe(0);
      expect(frame.d).toBeLessThan(0);
    }
  });

  it('reports time on the road that is no more than the race took', () => {
    for (const race of races) {
      for (const report of race.reports) {
        expect(report.straightTime + report.cornerTime).toBeLessThanOrEqual(report.time + 1 / TICK_HZ);
        expect(report.wideLost).toBeGreaterThanOrEqual(0);
        expect(report.wreckLost).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('says every wreck, and restarts every one', () => {
    for (const race of races) {
      const wrecks = race.events.filter((event) => event.kind === 'wreck');
      expect(wrecks.length).toBe(race.reports.reduce((sum, r) => sum + r.wrecks, 0));
      for (const wreck of wrecks) {
        if (wreck.kind !== 'wreck') continue;
        const restarted = race.events.some(
          (event) => event.kind === 'restart' && event.ship === wreck.ship && event.tick > wreck.tick,
        );
        const finishedDown = (race.frames[race.ticks - 1]?.[wreck.ship]?.flags ?? 0) & FLAG.wrecked;
        // Or it limped over the line before it could: a finished ship is not restarted.
        const limpedHome = race.events.some(
          (event) => event.kind === 'finish' && event.ship === wreck.ship && event.tick >= wreck.tick,
        );
        expect(restarted || finishedDown !== 0 || limpedHome).toBe(true);
      }
    }
  });
});

describe('each stat does the one thing it says', () => {
  const bare = solo([]);

  it('Speed, Accel and Grip each make a ship quicker alone', () => {
    expect(solo([['ion-thruster', 3]])).toBeLessThan(bare);
    expect(solo([['torque-coil', 3]])).toBeLessThan(bare);
    expect(solo([['winglets', 3]])).toBeLessThan(bare);
  });

  it('pays more at more stars', () => {
    for (const id of ['ion-thruster', 'torque-coil', 'winglets']) {
      expect(solo([[id, 6]])).toBeLessThan(solo([[id, 3]]));
      expect(solo([[id, 9]])).toBeLessThan(solo([[id, 6]]));
    }
  });

  it('turns stats into pace the way the garage says', () => {
    const slow = paceOf(statsOf([]));
    const fast = paceOf(statsOf([{ id: 'fusion-drive', copies: 3 }]));
    expect(fast.top).toBeGreaterThan(slow.top);
    expect(fast.accel).toBeGreaterThan(slow.accel);
    expect(fast.grip).toBe(slow.grip);
  });

  it('never lets a three-star Gyro run wide', () => {
    for (const seed of SEEDS) {
      const race = runRace(ARENA, [ship('a', [['gyro', 9]])], seed);
      expect(race.reports[0]?.wide).toBe(0);
    }
  });

  it('runs a bare hull wide sometimes, and counts what it cost', () => {
    const reports = SEEDS.map((seed) => runRace(ARENA, [ship('a')], seed).reports[0]);
    expect(reports.reduce((sum, r) => sum + (r?.wide ?? 0), 0)).toBeGreaterThan(0);
    expect(reports.reduce((sum, r) => sum + (r?.wideLost ?? 0), 0)).toBeGreaterThan(0);
  });
});

describe('ships reach each other', () => {
  it('tows a ship that follows another down a straight', () => {
    const race = runRace(ARENA, [ship('lead'), ship('chase')], 5);
    const behind = race.order[1] as number;
    expect(race.reports[behind]?.towTime).toBeGreaterThan(0);
    // And nobody is towed with nobody ahead.
    expect(runRace(ARENA, [ship('alone')], 5).reports[0]?.towTime).toBe(0);
  });

  it('wrecks a bare hull with enough guns behind it, and that costs it the race', () => {
    const guns: readonly (readonly [string, number])[] = [
      ['pulse-laser', 9],
      ['missile-rack', 9],
      ['torque-coil', 3],
    ];
    let wrecks = 0;
    let lost = 0;
    for (const seed of SEEDS) {
      // The target starts on pole with the gunship right behind it.
      const race = runRace(ARENA, [ship('target', [['torque-coil', 3]]), ship('guns', guns)], seed, { grid: [0, 1] });
      wrecks += race.reports[0]?.wrecks ?? 0;
      lost += race.reports[0]?.wreckLost ?? 0;
      expect(race.reports[1]?.dealt).toBeGreaterThan(0);
    }
    expect(wrecks).toBeGreaterThan(0);
    expect(lost).toBeGreaterThan(1);
  });

  it('is wrecked less with armour on', () => {
    const guns: readonly (readonly [string, number])[] = [['pulse-laser', 9], ['missile-rack', 9], ['torque-coil', 3]];
    const wrecksOf = (target: readonly (readonly [string, number])[]): number =>
      SEEDS.reduce(
        (sum, seed) =>
          sum + (runRace(ARENA, [ship('target', target), ship('guns', guns)], seed, { grid: [0, 1] }).reports[0]?.wrecks ?? 0),
        0,
      );
    expect(wrecksOf([['torque-coil', 3], ['hull-plating', 9], ['shield-cell', 9]])).toBeLessThan(
      wrecksOf([['torque-coil', 3]]),
    );
  });

  it('cannot hurt a ship that is already down', () => {
    const race = runRace(ARENA, FIELD, 17);
    for (const event of race.events) {
      if (event.kind !== 'hit') continue;
      const frame = race.frames[event.tick - 1]?.[event.ship];
      // Safe covers the stall and the grace after it.
      expect((frame?.flags ?? 0) & FLAG.safe).toBe(0);
    }
  });

  it('only fires a weapon at somebody, and a mine only with somebody behind', () => {
    const alone = runRace(ARENA, [ship('guns', [['pulse-laser', 3], ['missile-rack', 3], ['mine-layer', 3], ['emp', 3]])], 3);
    expect(alone.events.filter((event) => event.kind === 'fire')).toHaveLength(0);
    expect(alone.reports[0]?.uses.every((n) => n === 0)).toBe(true);
  });

  it('lets a ship that is being lapped be shot at and towed off like any ship ahead on the road', () => {
    // A ship held to two-fifths of its pace: a quick one comes round behind it again, most of a lap up.
    const slow: Entrant = { ...ship('slow', [['hull-plating', 9]]), handicap: 0.4 };
    const drives: [string, number][] = [['fusion-drive', 9], ['ground-effect', 9]];
    const gunship = ship('quick', [...drives, ['pulse-laser', 9], ['missile-rack', 9], ['emp', 9]]);
    const towing = ship('quick', [...drives, ['tow-scoop', 9]]);
    const { length } = ARENA;
    /** The ticks on which the quick ship, still racing, is more than half a lap up on the slow one. */
    const lapping = (race: Race): number[] =>
      race.frames.flatMap((frame, tick) => {
        const q = frame[0];
        const s = frame[1];
        return q !== undefined && s !== undefined && (q.flags & FLAG.done) === 0 && q.d - s.d > length / 2 ? [tick] : [];
      });
    for (const grid of [[0, 1], [1, 0]]) {
      const shot = runRace(ARENA, [gunship, slow], 11, { grid });
      const when = new Set(lapping(shot));
      expect(when.size, 'the quick ship got most of a lap up').toBeGreaterThan(100);
      const fired = shot.events.filter((event) => event.kind === 'fire' && event.ship === 0 && when.has(event.tick));
      expect(fired.length, `grid ${grid.join()}: weapons fired at the ship being lapped`).toBeGreaterThan(0);
      // Every aimed shot is at the ship being lapped; an EMP is a pulse at everything in reach, and names nobody.
      expect(fired.every((event) => event.kind === 'fire' && (event.other === 1 || (event.what === 'emp' && event.other === -1)))).toBe(true);
      expect(fired.some((event) => event.kind === 'fire' && event.other === 1)).toBe(true);

      const towed = runRace(ARENA, [towing, slow], 11, { grid });
      const inTow = lapping(towed).filter((tick) => ((towed.frames[tick]?.[0]?.flags ?? 0) & FLAG.tow) !== 0);
      expect(inTow.length, `grid ${grid.join()}: ticks in the tow of the ship being lapped`).toBeGreaterThan(0);
    }
  });

  it('throws damage back off reactive armour', () => {
    const race = runRace(
      ARENA,
      [ship('armour', [['reactive-armor', 9]]), ship('guns', [['pulse-laser', 9], ['torque-coil', 6]])],
      9,
      { grid: [0, 1] },
    );
    expect(race.reports[1]?.taken.reflect).toBeGreaterThan(0);
  });
});
