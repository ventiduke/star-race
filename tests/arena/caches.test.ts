import { describe, expect, it } from 'vitest';
import { statsOf } from '../../src/arena/sim/build';
import { ARENA, ringPlan } from '../../src/arena/sim/circuit';
import { shouldBrake, startDash, type DashShip } from '../../src/arena/sim/dash';
import { paceOf, speedLimit } from '../../src/arena/sim/race';
import { estimateLap } from '../../src/arena/sim/route';
import { BASE_TOP_SPEED, SPEED_PER_POINT } from '../../src/arena/sim/tuning';

/**
 * The simulation keeps answers it has already worked out. That is only safe
 * while a kept answer is the answer: two ships that differ at all must never
 * be handed one another's, or a result would depend on which of them asked
 * first — on what else had been run in the process. No stat is fine enough to
 * do it today; these ships are made by hand to be that close.
 */
describe('what the simulation keeps', () => {
  it('estimates a lap for the ship asked about, however like another it is', () => {
    const one = statsOf([{ id: 'ion-thruster', copies: 3 }]);
    // A few ten-thousandths of a unit a second quicker: the same pace to three places.
    const hair = 0.0002 / (BASE_TOP_SPEED * SPEED_PER_POINT);
    const other = { ...one, speed: one.speed + hair };
    expect(paceOf(other).top.toFixed(3)).toBe(paceOf(one).top.toFixed(3));
    expect(paceOf(other).top).toBeGreaterThan(paceOf(one).top);
    const plan = ringPlan(ARENA);
    const first = estimateLap(ARENA, one, plan).time;
    const second = estimateLap(ARENA, other, plan).time;
    expect(second).toBeLessThan(first);
    // And asked the other way round, in whatever order: the same two answers.
    expect(estimateLap(ARENA, other, plan).time).toBe(second);
    expect(estimateLap(ARENA, one, plan).time).toBe(first);
  });

  it('brakes a dash ship for its own grip, however like another ship it is', () => {
    const stats = statsOf([]);
    const rewards = [{ kind: 'credits' as const, amount: 1 }];
    const base = startDash(rewards, [{ id: 'a', stats, target: 0 }]).ships[0] as DashShip;
    // On the first road, at its first point.
    const on: DashShip = { ...base, level: 0, s: 0 };
    // The speed at which this ship has to be on the brakes there, found by halving.
    let lo = 0;
    let hi = 10000;
    for (let i = 0; i < 60; i += 1) {
      const mid = (lo + hi) / 2;
      if (shouldBrake({ ...on, v: mid })) hi = mid;
      else lo = mid;
    }
    expect(shouldBrake({ ...on, v: hi })).toBe(true);
    // A ship with a hair more grip — the same to two places — holds a little more, and need not brake at that speed.
    const grippier: DashShip = { ...on, pace: { ...on.pace, grip: on.pace.grip * 1.00002 } };
    expect(grippier.pace.grip.toFixed(2)).toBe(on.pace.grip.toFixed(2));
    const brake = { ...on.pace, grip: on.pace.grip * 1.5 };
    // (Only if the bend, not the braking for a later one, is what holds it there.)
    expect(shouldBrake({ ...on, pace: brake, v: hi })).toBe(false);
    expect(shouldBrake({ ...grippier, v: hi })).toBe(false);
  });

  it('hands ships with the same grip and brakes one speed limit, and different ships different ones', () => {
    const pace = paceOf(statsOf([]));
    expect(speedLimit(ARENA, { ...pace })).toBe(speedLimit(ARENA, { ...pace, top: pace.top * 2, accel: pace.accel * 2 }));
    const hair = speedLimit(ARENA, { ...pace, grip: pace.grip * (1 + 1e-12) });
    expect(hair).not.toBe(speedLimit(ARENA, pace));
  });
});
