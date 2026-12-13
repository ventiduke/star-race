import { describe, expect, it } from 'vitest';
import { statsOf } from '../../src/arena/sim/build';
import {
  aimAt,
  autopilot,
  dealDash,
  finishDash,
  forkAhead,
  NO_INPUT,
  planFor,
  shouldBrake,
  startDash,
  stepDash,
  takesOf,
  worthNow,
  type Dash,
  type DashEntry,
  type DashInput,
} from '../../src/arena/sim/dash';
import { ringPlan } from '../../src/arena/sim/circuit';
import {
  activeRacers,
  dashDue,
  dashOf,
  dashOrder,
  dashTargets,
  endStage,
  newDash,
  newSeason,
  playRound,
  rehearse,
  standings,
  type Season,
} from '../../src/arena/sim/season';
import {
  CUT_AFTER,
  CUT_COUNT,
  DASH_EDGE,
  DASH_GATE,
  DASH_HOLD,
  DASH_PRIZES,
  DASH_QUEUE,
  DASH_STAGGER,
  ROUNDS,
  TICK_HZ,
} from '../../src/arena/sim/tuning';

/**
 * The dash is the one thing in the game that is flown by hand: a lap at the
 * end of a stage, a prize on the road off every side, the bottom of the table
 * let go first. What is pinned here is that it is still a pure function of
 * the buttons pressed; that the buttons do what the screen says they do; that
 * a prize is worth less to each ship after the first; and that the cut falls
 * after the prizes are given, which is the point of them.
 */

const BARE = statsOf([]);
const QUICK = statsOf([
  { id: 'ion-thruster', copies: 3 },
  { id: 'winglets', copies: 3 },
  { id: 'torque-coil', copies: 3 },
]);
const entry = (id: string, target: number, human = false, stats = BARE): DashEntry => ({ id, stats, target, human });
const LEFT: DashInput = { left: true, right: false };
const RIGHT: DashInput = { left: false, right: true };
const BOTH: DashInput = { left: true, right: true };

/** Fly a dash with one hand-flown ship, by a rule for its buttons, until it is over. */
function fly(dash: Dash, rule: (now: Dash) => DashInput): Dash {
  let now = dash;
  while (!now.over) now = stepDash(now, rule(now));
  return now;
}
const steps = (dash: Dash, n: number, input: DashInput = NO_INPUT): Dash => {
  let now = dash;
  for (let i = 0; i < n; i += 1) now = stepDash(now, input);
  return now;
};

describe('the circuit and the prizes', () => {
  it('is the ring with a road off every side, and one prize on each of those roads', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      for (let stage = 0; stage < CUT_AFTER.length; stage += 1) {
        const { layout, prizes } = dealDash(seed, stage);
        expect(layout.length).toBe(1663);
        expect(layout.forks.map((fork) => fork.id)).toEqual(['south', 'east', 'north', 'west']);
        for (const fork of layout.forks) expect(fork.arms).toHaveLength(2);
        expect(prizes).toHaveLength(4);
        expect(prizes.map((prize) => prize.side)).toEqual(['south', 'east', 'north', 'west']);
        // The whole deck, one to a fork.
        expect(prizes.map((prize) => `${prize.kind}${prize.amount}`).sort()).toEqual(
          DASH_PRIZES.map((prize) => `${prize.kind}${prize.amount}`).sort(),
        );
        prizes.forEach((prize, p) => {
          const fork = layout.forks[p];
          expect(prize.sector).toBe(fork?.sector);
          expect(prize.route).toBe(1);
          expect(prize.gate).toBe(fork?.start);
          // In the middle of its road, and a lane beside a straight always leaves to the right.
          expect(prize.at).toBeGreaterThan(prize.gate);
          expect(prize.at).toBeLessThan(fork?.end ?? 0);
          if (prize.side === 'south' || prize.side === 'north') expect(prize.turn).toBe(-1);
          expect(Math.abs(prize.turn)).toBe(1);
        });
        expect(dealDash(seed, stage)).toEqual({ layout, prizes });
      }
    }
    // Not the same prize at the same fork every time, and a loop is sometimes into the infield.
    const seen = new Set<string>();
    let left = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const { prizes } = dealDash(seed, 0);
      seen.add(prizes.map((prize) => prize.kind + prize.amount).join());
      left += prizes.filter((prize) => prize.turn > 0).length;
    }
    expect(seen.size).toBeGreaterThan(6);
    expect(left).toBeGreaterThan(10);
  });

  it('is worth less to each ship after the first, and never less than nothing', () => {
    const { prizes } = dealDash(3, 0);
    for (const prize of prizes) {
      expect(worthNow(prize, 0)).toBe(prize.amount);
      expect(worthNow(prize, 1)).toBe(prize.amount - prize.step);
      expect(worthNow(prize, 99)).toBe(0);
    }
  });
});

describe('the start', () => {
  it('lets them go one at a time, in the order given, nose to tail behind the line', () => {
    const { layout, prizes } = dealDash(5, 0);
    const dash = startDash(layout, prizes, [entry('a', 0), entry('b', 1), entry('c', 2), entry('d', 3)]);
    expect(dash.ships.map((ship) => ship.start)).toEqual(
      [0, 1, 2, 3].map((k) => Math.round((DASH_HOLD + k * DASH_STAGGER) * TICK_HZ)),
    );
    expect(dash.ships.map((ship) => ship.d)).toEqual([1, 2, 3, 4].map((k) => -k * DASH_QUEUE));
    for (const ship of dash.ships) {
      expect(ship.v).toBe(0);
      expect(ship.off).toBe(0);
      expect(ship.took).toBe(-1);
    }
    // Nobody moves until they are let go, and then they do.
    const held = steps(dash, (dash.ships[0]?.start ?? 0) - 1);
    expect(held.ships.every((ship) => ship.v === 0)).toBe(true);
    const going = steps(held, 30);
    expect(going.ships[0]?.v ?? 0).toBeGreaterThan(0);
    expect(going.ships[3]?.v).toBe(0);
    // The plan a ship starts with is the way to what it is going for.
    expect(dash.ships[2]?.plan).toEqual(planFor(layout, prizes[2]));
    expect(aimAt(dash, 2, 0).ships[2]?.plan).toEqual(planFor(layout, prizes[0]));
    expect(planFor(layout, undefined)).toEqual(ringPlan(layout));
  });
});

describe('the two buttons', () => {
  const { layout, prizes } = dealDash(5, 0);
  const solo = (target: number): Dash => startDash(layout, prizes, [entry('me', target, true)]);

  it('move the ship across the road: left is left, right is right, and the edge is the edge', () => {
    const dash = solo(2);
    expect(steps(dash, 20, LEFT).ships[0]?.off ?? 0).toBeGreaterThan(5);
    expect(steps(dash, 20, RIGHT).ships[0]?.off ?? 0).toBeLessThan(-5);
    expect(steps(dash, 20).ships[0]?.off).toBe(0);
    // Even on the grid, before it is let go: a ship can line itself up.
    expect(steps(dash, 20, LEFT).ships[0]?.v).toBe(0);
    expect(steps(dash, 600, LEFT).ships[0]?.off ?? 0).toBeLessThanOrEqual(DASH_EDGE);
  });

  it('are the brake, together: the ship slows, and does not move across', () => {
    const rolling = steps(solo(2), (solo(2).ships[0]?.start ?? 0) + 50);
    const before = rolling.ships[0];
    const braked = steps(rolling, 20, BOTH).ships[0];
    const coasted = steps(rolling, 20).ships[0];
    expect(braked?.v ?? 0).toBeLessThan(before?.v ?? 0);
    expect(coasted?.v ?? 0).toBeGreaterThan(before?.v ?? 0);
    expect(braked?.off).toBe(before?.off);
    expect(braked?.braking).toBe(true);
  });

  it('choose the road at a fork by the side of the road the ship is on', () => {
    const south = prizes[0];
    if (south === undefined) throw new Error('no south prize');
    // Held to the side the road leaves on, it takes it and the prize on it; held the other way, or not at all, it does not.
    const toward: DashInput = south.turn > 0 ? LEFT : RIGHT;
    const away: DashInput = south.turn > 0 ? RIGHT : LEFT;
    const past = (input: DashInput): Dash => {
      let now = solo(0);
      while (!now.over && (now.ships[0]?.d ?? 0) < south.at + 5) now = stepDash(now, input);
      return now;
    };
    expect(past(toward).ships[0]?.took).toBe(0);
    expect(past(toward).ships[0]?.plan[south.sector]).toBe(1);
    expect(past(away).ships[0]?.took).toBe(-1);
    expect(past(away).ships[0]?.plan[south.sector]).toBe(0);
    expect(past(NO_INPUT).ships[0]?.plan[south.sector]).toBe(0);
    expect(DASH_GATE).toBeGreaterThan(0);
  });

  it('are the same dash for the same presses, and change nothing they are given', () => {
    const rule = (now: Dash): DashInput => (now.tick % 90 < 30 ? LEFT : now.tick % 90 < 60 ? RIGHT : BOTH);
    const dash = solo(1);
    const kept = JSON.stringify(dash.ships);
    const a = fly(dash, rule);
    const b = fly(dash, rule);
    expect(JSON.stringify(b.ships)).toBe(JSON.stringify(a.ships));
    expect(b.tick).toBe(a.tick);
    expect(JSON.stringify(dash.ships)).toBe(kept);
    expect(dash.tick).toBe(0);
  });
});

describe('a corner taken too fast', () => {
  it('slides the ship to the outside and costs it time; braking when the screen says to does not', () => {
    const { layout, prizes } = dealDash(5, 0);
    const west = prizes.findIndex((prize) => prize.side === 'west');
    for (const stats of [BARE, QUICK]) lost(layout, prizes, west, stats);
  });

  function lost(layout: Dash['layout'], prizes: Dash['prizes'], west: number, stats: typeof BARE): void {
    const dash = startDash(layout, prizes, [entry('me', west, true, stats)]);
    // Flat out everywhere, steering only for the forks.
    const forks = (now: Dash): DashInput => {
      const me = now.ships[0];
      const ahead = me === undefined ? undefined : forkAhead(now, me);
      if (me === undefined || ahead === undefined) return NO_INPUT;
      const gap = ahead.want * 14 - me.off;
      return { left: gap > 1.5, right: gap < -1.5 };
    };
    let slid = 0;
    const flat = fly(dash, (now) => {
      if (now.ships[0]?.sliding === true) slid += 1;
      return forks(now);
    });
    // The same, and the brakes whenever they are wanted.
    let cued = 0;
    const careful = fly(dash, (now) => {
      const me = now.ships[0];
      if (me !== undefined && shouldBrake(now, me)) {
        cued += 1;
        return BOTH;
      }
      return forks(now);
    });
    expect(slid).toBeGreaterThan(20);
    expect(cued).toBeGreaterThan(10);
    expect(careful.ships[0]?.took).toBe(west);
    expect(flat.ships[0]?.took).toBe(west);
    // The ship that braked gets to the last fork sooner than the one that lost every corner on the way.
    expect(careful.ships[0]?.done ?? 0).toBeLessThan((flat.ships[0]?.done ?? 0) - 10);
  }
});

describe('ships that fly themselves', () => {
  it('reach what they are going for, on every circuit dealt', () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      const { layout, prizes } = dealDash(seed, seed % 3);
      const entries = Array.from({ length: 8 }, (_, k) => entry(`s${k}`, k % prizes.length, false, k % 2 === 0 ? BARE : QUICK));
      const end = finishDash(startDash(layout, prizes, entries));
      expect(end.over).toBe(true);
      end.ships.forEach((ship, k) => {
        expect(ship.took).toBe(entries[k]?.target);
        expect(ship.done).toBeGreaterThan(ship.start);
      });
      // Two went for each prize: the first there has all of it, the second has a step less.
      const takes = takesOf(end);
      prizes.forEach((prize, p) => {
        const got = takes.filter((_, k) => end.ships[k]?.took === p).map((take) => take.amount).sort((a, b) => b - a);
        expect(got).toEqual([prize.amount, Math.max(0, prize.amount - prize.step)]);
      });
    }
  });

  it('go for nothing, and get nothing, when that is what they were told', () => {
    const { layout, prizes } = dealDash(2, 0);
    const end = finishDash(startDash(layout, prizes, [entry('a', -1)]));
    expect(end.ships[0]?.took).toBe(-1);
    expect(end.ships[0]?.plan).toEqual(ringPlan(layout));
    expect(takesOf(end)[0]).toEqual({ id: 'a', kind: undefined, amount: 0, side: undefined });
    // It was over when it came round to the line again.
    expect(end.ships[0]?.d ?? 0).toBeGreaterThanOrEqual(layout.length);
  });

  it('take one prize each: the first they fly through, whatever they meant to', () => {
    const { layout, prizes } = dealDash(5, 0);
    const south = prizes[0];
    if (south === undefined) throw new Error('no south prize');
    // Going for the last fork, and held onto the road off the first one.
    const dash = startDash(layout, prizes, [entry('me', 3, true)]);
    const end = fly(dash, () => (south.turn > 0 ? LEFT : RIGHT));
    expect(end.ships[0]?.took).toBe(0);
    expect(takesOf(end)[0]?.kind).toBe(south.kind);
    // And once it has it, it has it: nothing else is taken on the way round.
    expect(end.taken.reduce((sum, n) => sum + n, 0)).toBe(1);
  });

  it('give the ship let go first the better of a prize two of them want: that is the head start', () => {
    const { layout, prizes } = dealDash(4, 0);
    for (let p = 0; p < prizes.length; p += 1) {
      const end = finishDash(startDash(layout, prizes, [entry('behind', p), entry('ahead', p)]));
      const [first, second] = takesOf(end);
      expect(first?.amount).toBe(prizes[p]?.amount);
      expect(second?.amount ?? 0).toBeLessThan(first?.amount ?? 0);
    }
  });

  it('leave a ship flown by hand to the hand that flies it', () => {
    const { layout, prizes } = dealDash(5, 0);
    const dash = startDash(layout, prizes, [entry('me', 0, true)]);
    // Nobody at the controls: the autopilot would steer for the south fork, and this ship does not.
    const drifting = steps(dash, (dash.ships[0]?.start ?? 0) + 5);
    const me = drifting.ships[0];
    expect(me?.steer).toBe(0);
    expect(me === undefined ? NO_INPUT : autopilot(drifting, me)).not.toEqual(NO_INPUT);
    // Flown by the autopilot's own advice, it takes the prize.
    const end = fly(dash, (now) => (now.ships[0] === undefined ? NO_INPUT : autopilot(now, now.ships[0])));
    expect(end.ships[0]?.took).toBe(0);
    expect(end.over).toBe(true);
  });

  it('are done once they have a prize: they stop where they are, and take nothing more', () => {
    const { layout, prizes } = dealDash(5, 0);
    const south = prizes[0];
    if (south === undefined) throw new Error('no south prize');
    // Held to the side every road leaves on, all the way round: a ship that kept going would be through every fork.
    const held = (now: Dash): DashInput => {
      const me = now.ships[0];
      const ahead = me === undefined ? undefined : prizes.find((prize) => prize.gate > me.d);
      return ahead === undefined || ahead.turn < 0 ? RIGHT : LEFT;
    };
    let now = startDash(layout, prizes, [entry('me', 3, true)]);
    while ((now.ships[0]?.took ?? -1) < 0 && !now.over) now = stepDash(now, held(now));
    const took = now.ships[0];
    expect(took?.took).toBe(0);
    expect(took?.done).toBe(now.tick);
    expect(took?.v ?? 0).toBeGreaterThan(50);
    // Not over yet: it is still rolling. It slows every tick, whatever is pressed, and then it is still.
    expect(now.over).toBe(false);
    let last = took?.v ?? 0;
    let far = took?.d ?? 0;
    while (!now.over) {
      now = stepDash(now, held(now));
      const me = now.ships[0];
      expect(me?.v ?? 0).toBeLessThan(last === 0 ? 1e-9 : last);
      expect(me?.d ?? 0).toBeGreaterThanOrEqual(far);
      last = me?.v ?? 0;
      far = me?.d ?? 0;
    }
    expect(now.ships[0]?.v).toBe(0);
    // It stopped on the road it took the prize on, well short of the next fork — and has the one prize.
    expect(far).toBeLessThan((prizes[1]?.gate ?? 0) - 20);
    expect(far - south.at).toBeLessThan(200);
    expect(now.ships[0]?.took).toBe(0);
    expect(now.ships[0]?.got).toBe(south.amount);
    expect(now.taken).toEqual([1, 0, 0, 0]);
    // And a dash that is over stays as it is.
    expect(stepDash(now, held(now))).toBe(now);
  });

  it('stop, too, when they have come all the way round with nothing', () => {
    const { layout, prizes } = dealDash(2, 0);
    const end = finishDash(startDash(layout, prizes, [entry('a', -1), entry('b', 0)]));
    expect(end.over).toBe(true);
    for (const ship of end.ships) expect(ship.v).toBe(0);
    expect(end.ships[0]?.took).toBe(-1);
    expect(end.ships[0]?.d ?? 0).toBeGreaterThanOrEqual(layout.length);
    // Not far past the line: it was braking from the moment it crossed it.
    expect(end.ships[0]?.d ?? 0).toBeLessThan(layout.length + 200);
  });
});

describe('the end of a stage', () => {
  /** A bot's season up to the last race of a stage, handed to a person. */
  const lastOfStage = (seed: number, stage: number): Season => {
    let season = newSeason(seed, 'allrounder', 0);
    while (season.round < (CUT_AFTER[stage] as number) - 1) season = { ...playRound(season).season, over: false };
    return {
      seed: season.seed,
      round: season.round,
      over: false,
      pacing: 0,
      solos: season.solos,
      racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined, out: false } : racer)),
    };
  };

  it('is a race, then the dash, then the cut — and the season waits for a person to fly the dash', () => {
    const season = lastOfStage(7, 0);
    const held = playRound(season, undefined, true);
    expect(held.cuts).toEqual([]);
    expect(held.season.round).toBe(CUT_AFTER[0]);
    expect(dashDue(held.season)).toBe(true);
    expect(activeRacers(held.season)).toHaveLength(activeRacers(season).length);
    // Nothing to rehearse while it waits, and no new shop yet: that comes after the cut.
    expect(rehearse(held.season, 1)).toBeUndefined();
    held.season.racers.forEach((racer) => {
      const before = playRound(season, undefined, true).season.racers.find((r) => r.id === racer.id);
      expect(racer.garage.rolls).toBe(before?.garage.rolls);
    });

    // Not held, it is flown by autopilots there and then, and the cut is with the race.
    const whole = playRound(season);
    expect(whole.cuts).toHaveLength(CUT_COUNT);
    expect(whole.dash?.takes).toHaveLength(activeRacers(season).length);
    expect(whole.dash?.cuts).toEqual(whole.cuts);
    expect(dashDue(whole.season)).toBe(false);
    expect(activeRacers(whole.season)).toHaveLength(activeRacers(season).length - CUT_COUNT);
    // And a dash left waiting is flown for whoever asks for the next round.
    const next = playRound(held.season);
    expect(next.round).toBe(CUT_AFTER[0]);
    expect(dashDue(next.season)).toBe(false);
    expect(next.entrants).toHaveLength(activeRacers(season).length - CUT_COUNT);
  });

  it('lets the bottom of the table go first, and sends a racer near the cut after the points', () => {
    const held = playRound(lastOfStage(7, 0), undefined, true).season;
    const table = standings(held).filter((racer) => !racer.out);
    expect(dashOrder(held).map((racer) => racer.id)).toEqual([...table].reverse().map((racer) => racer.id));
    const { prizes } = dashOf(held);
    const targets = dashTargets(held, prizes);
    const points = prizes.findIndex((prize) => prize.kind === 'points');
    // Last in the table, first away, and nobody ahead of it in the queue: it goes for the points.
    expect(targets.get(table[table.length - 1]?.id ?? '')).toBe(points);
    // Everybody goes for something, and not all for the same thing.
    expect([...targets.values()].every((target) => target >= 0)).toBe(true);
    expect(new Set(targets.values()).size).toBeGreaterThan(1);
    const dash = newDash(held);
    expect(dash.ships.map((ship) => ship.id)).toEqual(dashOrder(held).map((racer) => racer.id));
    // The person flies their own ship; the prize they chose is the one it is lined up for.
    expect(dash.ships.filter((ship) => ship.human).map((ship) => ship.id)).toEqual(['player']);
    const mine = newDash(held, 3).ships.find((ship) => ship.id === 'player');
    expect(mine?.target).toBe(3);
  });

  it('gives everybody what they took, and then cuts on the table as it stands after the prizes', () => {
    const held = playRound(lastOfStage(7, 0), undefined, true).season;
    const table = standings(held).filter((racer) => !racer.out);
    const last = table[table.length - 1];
    const safe = table[table.length - CUT_COUNT - 1];
    if (last === undefined || safe === undefined) throw new Error('no table');
    // With nothing taken, the bottom two go.
    const plain = endStage(held, []);
    expect(plain.cuts).toContain(last.id);
    expect(plain.cuts).not.toContain(safe.id);
    // Enough points to the racer at the bottom to climb over the one above the line, and it is that one who goes.
    const lift = safe.points - last.points + 1;
    const lifted = endStage(held, [{ id: last.id, kind: 'points', amount: lift, side: 'north' }]);
    expect(lifted.cuts).not.toContain(last.id);
    expect(lifted.cuts).toContain(safe.id);
    expect(lifted.season.racers.find((racer) => racer.id === last.id)?.points).toBe(last.points + lift);

    // Credits and experience land in the garage.
    const some = table[0];
    const other = table[1];
    if (some === undefined || other === undefined) throw new Error('no table');
    const paid = endStage(held, [
      { id: some.id, kind: 'credits', amount: 6, side: 'west' },
      { id: other.id, kind: 'xp', amount: 6, side: 'east' },
    ]);
    const bare = endStage(held, []);
    const worth = (of: Season, id: string): number => {
      const garage = of.racers.find((racer) => racer.id === id)?.garage;
      return garage === undefined ? 0 : garage.level * 100 + garage.xp;
    };
    expect(worth(paid.season, other.id)).toBeGreaterThan(worth(bare.season, other.id));
    expect(paid.season.racers.find((racer) => racer.id === some.id)?.points).toBe(some.points);

    // Afterwards: no dash waiting, plans gone with the circuit, and a new shop for everybody still in.
    expect(dashDue(plain.season)).toBe(false);
    expect(endStage(plain.season, []).cuts).toEqual([]);
    for (const racer of plain.season.racers) {
      if (racer.out) continue;
      expect(racer.garage.plan).toEqual([]);
      // Unless the cut took the player, and the season with them.
      if (plain.season.over) continue;
      expect(racer.garage.rolls).toBeGreaterThan(held.racers.find((r) => r.id === racer.id)?.garage.rolls ?? 0);
    }
    // The person is offered augments, as after any cut.
    if (!plain.season.over) expect(plain.season.offer?.length ?? 0).toBeGreaterThan(0);
  });

  it('comes three times a season, and not after the last race', () => {
    let season = newSeason(9, 'allrounder');
    let dashes = 0;
    let last: ReturnType<typeof playRound> | undefined;
    while (!season.over && season.round < ROUNDS) {
      const result = playRound(season);
      if (result.dash !== undefined) {
        dashes += 1;
        expect(CUT_AFTER).toContain(result.round + 1);
        // One prize or none to a racer, and never more than the prize is.
        for (const take of result.dash.takes) expect(take.amount).toBeLessThanOrEqual(6);
      }
      last = result;
      season = { ...result.season, over: result.season.round >= ROUNDS };
    }
    expect(dashes).toBe(CUT_AFTER.length);
    expect(last?.round).toBe(ROUNDS - 1);
    expect(last?.dash).toBeUndefined();
  });
});
