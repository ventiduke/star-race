import { describe, expect, it } from 'vitest';
import { ARENA } from '../../src/arena/sim/circuit';
import { FLAG, runRace, type Entrant, type Race } from '../../src/arena/sim/race';
import { COPIES_FOR } from '../../src/arena/sim/tuning';
import { reelOf, shipsAt, statusOf } from '../../src/arena/ui/film';
import { STATUS } from '../../src/render3d/status';

/**
 * What the film tells the stage. The stage draws what happened — a wreck, a
 * shot landing, a ship in a surge — from these and from nothing else, and it
 * remembers nothing between frames, so everything it needs has to be in the
 * answer for one instant of the film.
 */

const mod = (id: string, star: 1 | 2 | 3 = 1): { id: string; copies: number } => ({ id, copies: COPIES_FOR[star - 1] as number });
const ARMED = [mod('afterburner'), mod('pulse-laser', 3), mod('missile-rack', 3), mod('emp', 2), mod('mine-layer', 2), mod('shield-cell')];
const field: Entrant[] = Array.from({ length: 8 }, (_, i) => ({
  id: i === 0 ? 'player' : `rival-${i}`,
  name: `Ship ${i}`,
  parts: i % 2 === 0 ? ARMED : [mod('ion-thruster'), mod('hull-plating'), mod('mine-layer'), mod('pulse-laser', 2)],
}));

/** A race in which everything that can happen does: found once, by seed. */
function fierce(): Race {
  for (let seed = 1; seed < 60; seed += 1) {
    const race = runRace(ARENA, field, seed);
    const has = (kind: string, what?: string): boolean =>
      race.events.some((e) => e.kind === kind && (what === undefined || ('what' in e && e.what === what)));
    if (has('wreck') && has('restart') && has('fire', 'laser') && has('fire', 'missile') && has('fire', 'emp') && has('hit', 'mine')) return race;
  }
  throw new Error('no seed gives a race with every kind of event');
}
const race = fierce();
const reel = reelOf(race, ARENA);

describe('what a ship is in, as the stage is told it', () => {
  it('passes on the eight things the stage draws, each as its own bit', () => {
    const pairs: [number, number][] = [
      [FLAG.wrecked, STATUS.wrecked],
      [FLAG.surge, STATUS.surge],
      [FLAG.sling, STATUS.sling],
      [FLAG.slowed, STATUS.slowed],
      [FLAG.safe, STATUS.safe],
      [FLAG.storm, STATUS.storm],
      [FLAG.dock, STATUS.dock],
      [FLAG.debris, STATUS.debris],
    ];
    for (const [flag, bit] of pairs) expect(statusOf(flag)).toBe(bit);
    expect(statusOf(0)).toBe(0);
    expect(statusOf(FLAG.surge | FLAG.slowed | FLAG.boost | FLAG.done)).toBe(STATUS.surge | STATUS.slowed);
    expect(new Set(Object.values(STATUS)).size).toBe(Object.values(STATUS).length);
  });

  it('says a ship is wrecked for exactly as long as the film does, and gives it no wake while it is', () => {
    const wreck = race.events.find((e) => e.kind === 'wreck');
    if (wreck?.kind !== 'wreck') throw new Error('no wreck');
    for (const tick of [wreck.tick + 1, wreck.tick + 20, wreck.tick + 60]) {
      const now = shipsAt(reel, tick)[wreck.ship];
      const down = ((race.frames[tick]?.[wreck.ship]?.flags ?? 0) & FLAG.wrecked) !== 0;
      expect(((now?.status ?? 0) & STATUS.wrecked) !== 0).toBe(down);
      if (down) expect(now?.wake).toEqual([]);
    }
    const before = shipsAt(reel, wreck.tick - 5)[wreck.ship];
    expect((before?.status ?? 0) & STATUS.wrecked).toBe(0);
  });
});

describe('what has just gone off at a ship', () => {
  const burstsAt = (ship: number, tick: number): readonly { kind: string; age: number; size?: number }[] => shipsAt(reel, tick)[ship]?.bursts ?? [];

  it('shows every hit where it landed, as what it was', () => {
    let seen = 0;
    for (const event of race.events) {
      if (event.kind !== 'hit' || event.tick + 3 >= race.ticks) continue;
      const kind = event.what === 'reflect' ? 'laser' : event.what;
      expect(burstsAt(event.ship, event.tick + 2).map((b) => b.kind), `${event.what} at ${event.tick}`).toContain(kind);
      seen += 1;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('shows a wreck on the ship that was wrecked, and its coming back', () => {
    for (const event of race.events) {
      if (event.tick + 3 >= race.ticks) continue;
      if (event.kind === 'wreck') expect(burstsAt(event.ship, event.tick + 1).map((b) => b.kind)).toContain('wreck');
      if (event.kind === 'restart') expect(burstsAt(event.ship, event.tick + 1).map((b) => b.kind)).toContain('restart');
    }
  });

  it('shows every weapon leaving the ship that fired it — the EMP and the mine too', () => {
    const fired = new Set<string>();
    for (const event of race.events) {
      if (event.kind !== 'fire' || event.tick + 3 >= race.ticks) continue;
      expect(burstsAt(event.ship, event.tick + 1).map((b) => b.kind)).toContain(`fire-${event.what}`);
      fired.add(event.what);
    }
    expect([...fired].sort()).toEqual(['emp', 'laser', 'mine', 'missile']);
  });

  it('draws an EMP as far as the part reaches', () => {
    const emp = race.events.find((e) => e.kind === 'fire' && e.what === 'emp');
    if (emp?.kind !== 'fire') throw new Error('no emp');
    const reach = race.stats[emp.ship]?.abilities.find((a) => a.ability.id === 'emp')?.ability.range;
    expect(reach).toBeGreaterThan(0);
    expect(burstsAt(emp.ship, emp.tick + 1).find((b) => b.kind === 'fire-emp')?.size).toBe(reach);
  });

  it('ages each from 0 to 1 and then it is gone', () => {
    const wreck = race.events.find((e) => e.kind === 'wreck');
    if (wreck?.kind !== 'wreck') throw new Error('no wreck');
    let last = -1;
    let gone = false;
    for (let tick = wreck.tick; tick < Math.min(race.ticks - 1, wreck.tick + 80); tick += 1) {
      const burst = burstsAt(wreck.ship, tick).find((b) => b.kind === 'wreck');
      if (burst === undefined) {
        gone = true;
        continue;
      }
      expect(gone, 'a burst does not come back').toBe(false);
      expect(burst.age).toBeGreaterThanOrEqual(0);
      expect(burst.age).toBeLessThan(1);
      expect(burst.age).toBeGreaterThan(last);
      last = burst.age;
    }
    expect(gone).toBe(true);
    expect(burstsAt(wreck.ship, wreck.tick - 1).some((b) => b.kind === 'wreck' && b.age < 0.05)).toBe(false);
  });

  it('is the same answer for an instant however the film got there', () => {
    const ticks = [900, 30, 2000, 31, 900];
    const first = JSON.stringify(shipsAt(reel, 900));
    const answers = ticks.map((tick) => JSON.stringify(shipsAt(reel, tick)));
    expect(answers[0]).toBe(first);
    expect(answers[4]).toBe(first);
    // Between two ticks it is still one answer.
    expect(JSON.stringify(shipsAt(reel, 900.5))).toBe(JSON.stringify(shipsAt(reel, 900.5)));
  });
});
