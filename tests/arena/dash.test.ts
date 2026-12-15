import { describe, expect, it } from 'vitest';
import { statsOf } from '../../src/arena/sim/build';
import {
  aimAt,
  dealRewards,
  edgeOf,
  EDGES,
  finishDash,
  leafOf,
  LEAVES,
  NO_INPUT,
  nodeAt,
  placeOf,
  reachable,
  shouldBrake,
  slowed,
  startDash,
  stepDash,
  takesOf,
  targetOf,
  turnsTo,
  type Dash,
  type DashEntry,
  type DashInput,
} from '../../src/arena/sim/dash';
import { costOf, gain, newGarage, xpNeeded } from '../../src/arena/sim/garage';
import { paceOf } from '../../src/arena/sim/race';
import {
  activeRacers,
  dashDue,
  dashOf,
  dashOrder,
  dashAims,
  dashTargets,
  dashWorth,
  endStage,
  newDash,
  newSeason,
  playRound,
  playerOf,
  rehearse,
  standings,
  type Season,
} from '../../src/arena/sim/season';
import {
  CUT_AFTER,
  CUT_COUNT,
  DASH_FORKS,
  DASH_HOLD,
  DASH_PACE,
  DASH_REWARDS,
  DASH_STAGGER,
  DASH_TIMER,
  DASH_WIDTH,
  COPIES_FOR,
  KIT,
  ROUNDS,
  STAGE_END,
  TICK_HZ,
  TIER_COST,
} from '../../src/arena/sim/tuning';

/**
 * The dash is a different game for half a minute: from above, a road that
 * forks into sixteen, a reward at the end of each, the bottom of the table let
 * go first, and one ship to a reward. What is pinned here is the shape of it;
 * that a reward is the first ship's and nobody else's, and what happens to
 * the ship that was second; that the two buttons do what the screen says; that
 * it is easy — braking is the quicker way, and not by much; and that it is
 * still a pure function of the buttons pressed.
 */

const BARE = statsOf([]);
const QUICK = statsOf([
  { id: 'ion-thruster', copies: 6 },
  { id: 'winglets', copies: 6 },
  { id: 'torque-coil', copies: 6 },
]);
const REWARDS = dealRewards(4, 0);
const entry = (id: string, target: number, human = false, stats = BARE, worth?: readonly number[]): DashEntry => ({
  id,
  stats,
  target,
  human,
  ...(worth === undefined ? {} : { worth }),
});
const LEFT: DashInput = { left: true, right: false };
const RIGHT: DashInput = { left: false, right: true };
const BOTH: DashInput = { left: true, right: true };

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

describe('the shape of it', () => {
  it('is a road that forks four times into sixteen, the same every time', () => {
    expect(DASH_FORKS).toBe(4);
    expect(LEAVES).toBe(16);
    expect(EDGES.map((level) => level.length)).toEqual([2, 4, 8, 16]);
    // The rewards are in a row across the far end, evenly, left to right.
    const ends = Array.from({ length: LEAVES }, (_, leaf) => nodeAt(DASH_FORKS, leaf));
    ends.forEach((end, leaf) => {
      expect(end.y).toBe(ends[0]?.y);
      if (leaf > 0) expect(end.x - (ends[leaf - 1]?.x ?? 0)).toBeCloseTo(DASH_WIDTH / LEAVES, 6);
    });
    expect(nodeAt(0, 0)).toEqual({ x: 0, y: 0 });
  });

  it('joins up: every road starts where the one before it ended', () => {
    for (let leaf = 0; leaf < LEAVES; leaf += 1) {
      const turns = turnsTo(leaf);
      for (let level = 0; level < DASH_FORKS; level += 1) {
        const edge = edgeOf(turns, level);
        const first = edge.points[0];
        const last = edge.points[edge.points.length - 1];
        const before = level === 0 ? nodeAt(0, 0) : edgeOf(turns, level - 1).points.at(-1);
        expect(first?.x).toBeCloseTo(before?.x ?? NaN, 6);
        expect(first?.y).toBeCloseTo(before?.y ?? NaN, 6);
        if (level === DASH_FORKS - 1) {
          expect(last?.x).toBeCloseTo(nodeAt(DASH_FORKS, leaf).x, 6);
          expect(last?.y).toBeCloseTo(nodeAt(DASH_FORKS, leaf).y, 6);
        }
        expect(edge.length).toBeGreaterThan(100);
      }
    }
  });

  it('is as far to one reward as to any other', () => {
    const far = (leaf: number): number =>
      turnsTo(leaf).reduce((sum, _, level) => sum + edgeOf(turnsTo(leaf), level).length, 0);
    for (let leaf = 1; leaf < LEAVES; leaf += 1) expect(far(leaf)).toBeCloseTo(far(0), 3);
    expect(far(0)).toBeGreaterThan(900);
  });

  it('bends as it leaves a fork and as it comes to the next, and is straight between', () => {
    for (const level of EDGES) {
      for (const edge of level) {
        const mid = Math.floor(edge.points.length / 2);
        expect(edge.radius[1] as number).toBeLessThan((edge.radius[mid] as number) / 3);
        expect(edge.radius[edge.points.length - 2] as number).toBeLessThan((edge.radius[mid] as number) / 3);
      }
    }
    // And the first fork is the tightest: that is where everybody is together.
    const tightest = (level: number): number => Math.min(...((EDGES[level] ?? [])[0]?.radius ?? []));
    expect(tightest(0)).toBeLessThan(tightest(1));
    expect(tightest(1)).toBeLessThan(tightest(3));
  });

  it('counts the rewards from the left, and knows the way to each', () => {
    for (let leaf = 0; leaf < LEAVES; leaf += 1) {
      expect(turnsTo(leaf)).toHaveLength(DASH_FORKS);
      expect(leafOf(turnsTo(leaf))).toBe(leaf);
    }
    expect(turnsTo(0)).toEqual([0, 0, 0, 0]);
    expect(turnsTo(LEAVES - 1)).toEqual([1, 1, 1, 1]);
    // Left is left: the first turn of the leftmost reward goes to the left of the middle.
    expect(edgeOf(turnsTo(0), 0).points.at(-1)?.x ?? 0).toBeLessThan(0);
    expect(edgeOf(turnsTo(LEAVES - 1), 0).points.at(-1)?.x ?? 0).toBeGreaterThan(0);
  });
});

describe('the rewards', () => {
  it('are mostly credits and parts, one to the end of every road', () => {
    expect(DASH_REWARDS).toHaveLength(LEAVES);
    for (let seed = 1; seed <= 40; seed += 1) {
      for (let stage = 0; stage < STAGE_END.length; stage += 1) {
        const rewards = dealRewards(seed, stage);
        expect(rewards).toHaveLength(LEAVES);
        const of = (kind: string) => rewards.filter((reward) => reward.kind === kind);
        expect(of('credits').map((reward) => reward.amount).sort((a, b) => a - b)).toEqual([2, 3, 3, 4, 4, 5, 6, 8]);
        expect(of('part')).toHaveLength(6);
        expect(of('xp')).toHaveLength(1);
        expect(of('points')).toHaveLength(1);
        expect((of('credits').length + of('part').length) / rewards.length).toBeGreaterThanOrEqual(0.85);
        // A part is a real part, one copy of it, and what it is worth is what the shop would have charged.
        expect(of('part').map((reward) => reward.amount).sort((a, b) => a - b)).toEqual(
          [2, 2, 2, 3, 3, 3].map((tier) => TIER_COST[tier - 1] as number),
        );
        for (const reward of of('part')) expect(costOf(reward.part ?? '')).toBe(reward.amount);
        for (const reward of rewards) if (reward.kind !== 'part') expect(reward.part).toBeUndefined();
        expect(dealRewards(seed, stage)).toEqual(rewards);
      }
    }
    // Dealt: not the same thing in the same place every time.
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) seen.add(dealRewards(seed, 0).map((reward) => reward.kind[0]).join(''));
    expect(seen.size).toBeGreaterThan(30);
    expect(dealRewards(3, 0)).not.toEqual(dealRewards(3, 1));
  });
});

describe('the start', () => {
  it('lets them go one at a time, in the order given, from a grid below the first fork', () => {
    const dash = startDash(REWARDS, [entry('a', 0), entry('b', 5), entry('c', 9), entry('d', 15)]);
    expect(dash.ships.map((ship) => ship.start)).toEqual(
      [0, 1, 2, 3].map((k) => Math.round((DASH_HOLD + k * DASH_STAGGER) * TICK_HZ)),
    );
    for (const ship of dash.ships) {
      expect(ship.level).toBe(-1);
      expect(ship.v).toBe(0);
      expect(ship.got).toBe(-1);
    }
    expect(dash.ships.map(targetOf)).toEqual([0, 5, 9, 15]);
    expect(dash.claimed.every((owner) => owner === -1)).toBe(true);
    // On the grid: nose to tail below the fork, the first away nearest it.
    const places = dash.ships.map((ship, k) => placeOf(dash, ship, k));
    places.forEach((place, k) => {
      expect(place.x).toBe(0);
      expect(place.y).toBeLessThan(0);
      if (k > 0) expect(place.y).toBeLessThan(places[k - 1]?.y ?? 0);
    });
    // Nobody moves until they are let go, and then they do.
    const held = steps(dash, (dash.ships[0]?.start ?? 0) - 1);
    expect(held.ships.every((ship) => ship.level === -1)).toBe(true);
    const going = steps(held, 40);
    expect(going.ships[0]?.level).toBe(0);
    expect(going.ships[0]?.s ?? 0).toBeGreaterThan(0);
    expect(going.ships[3]?.level).toBe(-1);
    // And the grid closes up behind the ones that have gone.
    expect(placeOf(going, going.ships[3] as (typeof going.ships)[number], 3).y).toBeGreaterThan(places[3]?.y ?? 0);
  });

  it('is slower than a race, by the same share for every ship', () => {
    expect(DASH_PACE).toBeLessThan(0.7);
    for (const stats of [BARE, QUICK]) {
      const raced = paceOf(stats);
      const ship = startDash(REWARDS, [entry('a', 0, false, stats)]).ships[0];
      expect(ship?.pace).toEqual(slowed(raced));
      expect(ship?.pace.top).toBeCloseTo(raced.top * DASH_PACE, 6);
      // What a bend holds is a speed too: the square root of grip by radius, so grip by the square.
      expect(Math.sqrt((ship?.pace.grip ?? 0) * 40)).toBeCloseTo(Math.sqrt(raced.grip * 40) * DASH_PACE, 6);
    }
  });
});

describe('one ship to a reward', () => {
  it('gives a reward to the first ship there, and lets a ship that flies itself reach the one it set off for', () => {
    const entries = Array.from({ length: 10 }, (_, k) => entry(`s${k}`, (k * 5) % LEAVES, false, k % 2 === 0 ? BARE : QUICK));
    const end = finishDash(startDash(REWARDS, entries, 7));
    expect(end.over).toBe(true);
    end.ships.forEach((ship, k) => {
      expect(ship.got).toBe(entries[k]?.target);
      expect(ship.late).toBe(false);
      expect(end.claimed[ship.got]).toBe(k);
      expect(ship.done).toBeGreaterThan(ship.start);
    });
    // Ten rewards somebody has, six nobody has.
    expect(end.claimed.filter((owner) => owner >= 0)).toHaveLength(10);
    const takes = takesOf(end);
    expect(takes.map((take) => take.leaf)).toEqual(entries.map((e) => e.target));
    expect(takes.every((take) => !take.leftover)).toBe(true);
    takes.forEach((take) => expect(take.kind).toBe(REWARDS[take.leaf]?.kind));
    // It is over well inside the clock.
    expect(end.tick / TICK_HZ).toBeLessThan(DASH_TIMER - 4);
  });

  it('gives a ship that gets there second nothing of it: one of what is left, at random', () => {
    // Both for the same reward, and neither with any idea of another.
    const dash = startDash(REWARDS, [entry('first', 6), entry('second', 6), entry('third', 11)], 21);
    const end = finishDash(dash);
    expect(end.ships[0]?.got).toBe(6);
    expect(end.ships[1]?.got).toBe(-1);
    expect(end.ships[1]?.late).toBe(true);
    expect(end.claimed[6]).toBe(0);
    const [first, second, third] = takesOf(end);
    expect(first).toMatchObject({ leaf: 6, leftover: false });
    expect(third).toMatchObject({ leaf: 11, leftover: false });
    expect(second?.leftover).toBe(true);
    // Something nobody had: not the one it missed, and not anybody else's.
    expect([6, 11]).not.toContain(second?.leaf);
    expect(second?.kind).toBe(REWARDS[second?.leaf ?? 0]?.kind);
    // The same dash gives it the same one; another dash, sooner or later, another.
    expect(takesOf(end)).toEqual([first, second, third]);
    const others = new Set<number>();
    for (let seed = 1; seed <= 20; seed += 1) {
      others.add(takesOf(finishDash(startDash(REWARDS, [entry('first', 6), entry('second', 6)], seed)))[1]?.leaf ?? -1);
    }
    expect(others.size).toBeGreaterThan(4);
    expect(others.has(6)).toBe(false);
  });

  it('never gives two ships the same thing, however many miss', () => {
    // Everybody for the one reward.
    const end = finishDash(startDash(REWARDS, Array.from({ length: 10 }, (_, k) => entry(`s${k}`, 3)), 5));
    const takes = takesOf(end);
    expect(takes.filter((take) => !take.leftover)).toHaveLength(1);
    expect(new Set(takes.map((take) => take.leaf)).size).toBe(10);
  });

  it('lets a ship that steers itself turn off for the best that is left, when what it wanted has gone', () => {
    // The second ship likes the first reward best and the second next: when the first is taken ahead of it, it has time to turn.
    const worth = REWARDS.map((_, leaf) => (leaf === 0 ? 10 : leaf === 1 ? 9 : leaf === 15 ? 8 : 0));
    const end = finishDash(startDash(REWARDS, [entry('first', 0), entry('second', 0, false, BARE, worth)], 3));
    expect(end.ships[0]?.got).toBe(0);
    expect(end.ships[1]?.got).toBe(1);
    expect(end.ships[1]?.late).toBe(false);
    // But only among the ones it can still reach: it is past the forks that led anywhere else.
    expect(leafOf(end.ships[1]?.turns ?? [])).toBe(1);
  });

  it('runs to a clock: a ship still on the road when it stops is given one of what is left', () => {
    const dash = startDash(REWARDS, [entry('me', 9, true), entry('rival', 2)], 11);
    // On the brakes from the lights to the end: it never gets there.
    const end = fly(dash, () => BOTH);
    expect(end.over).toBe(true);
    expect(end.tick).toBe(DASH_TIMER * TICK_HZ);
    expect(end.ships[0]?.done).toBe(-1);
    expect(end.ships[1]?.got).toBe(2);
    const [mine] = takesOf(end);
    expect(mine?.leftover).toBe(true);
    expect(mine?.leaf).not.toBe(2);
    // And a dash that is over stays as it is.
    expect(stepDash(end, RIGHT)).toBe(end);
  });
});

describe('the two buttons', () => {
  const solo = (target: number): Dash => startDash(REWARDS, [entry('me', target, true)], 1);

  it('are the way to go at the fork that is coming: left is left, right is right', () => {
    // Held left all the way, it ends at the leftmost reward; right, at the rightmost; whatever it set off for.
    expect(fly(solo(9), () => LEFT).ships[0]?.got).toBe(0);
    expect(fly(solo(9), () => RIGHT).ships[0]?.got).toBe(LEAVES - 1);
    // Nothing held, it goes where it was sent.
    expect(fly(solo(9), () => NO_INPUT).ships[0]?.got).toBe(9);
    // On the grid, a side is the first fork's.
    expect(steps(solo(0), 10, RIGHT).ships[0]?.turns).toEqual([1, 0, 0, 0]);
    expect(steps(solo(15), 10, LEFT).ships[0]?.turns).toEqual([0, 1, 1, 1]);
  });

  it('change the next fork and no other: the way there lights up as it is changed', () => {
    // Off the grid and onto the first road: now a side is the second fork's.
    const rolling = steps(solo(0), (solo(0).ships[0]?.start ?? 0) + 20);
    expect(rolling.ships[0]?.level).toBe(0);
    const turned = steps(rolling, 3, RIGHT);
    expect(turned.ships[0]?.turns).toEqual([0, 1, 0, 0]);
    expect(targetOf(turned.ships[0] as (typeof turned.ships)[number])).toBe(4);
    // Let go, it stays as it was set.
    expect(steps(turned, 30).ships[0]?.turns).toEqual([0, 1, 0, 0]);
    expect(fly(turned, () => NO_INPUT).ships[0]?.got).toBe(4);
  });

  it('are the brakes, together: the ship slows, and its way is not changed', () => {
    const rolling = steps(solo(5), (solo(5).ships[0]?.start ?? 0) + 30);
    const before = rolling.ships[0];
    const braked = steps(rolling, 15, BOTH).ships[0];
    expect(braked?.v ?? 0).toBeLessThan(before?.v ?? 0);
    expect(braked?.braking).toBe(true);
    expect(braked?.turns).toEqual(before?.turns);
    // It never quite stops: there is always a way on.
    expect(steps(rolling, 600, BOTH).ships[0]?.v ?? 0).toBeGreaterThan(0);
  });

  it('are the same dash for the same presses, and change nothing they are given', () => {
    const rule = (now: Dash): DashInput => (now.tick % 90 < 30 ? LEFT : now.tick % 90 < 60 ? RIGHT : BOTH);
    const dash = solo(7);
    const kept = JSON.stringify(dash.ships);
    const a = fly(dash, rule);
    const b = fly(dash, rule);
    expect(JSON.stringify(b.ships)).toBe(JSON.stringify(a.ships));
    expect(b.tick).toBe(a.tick);
    expect(JSON.stringify(dash.ships)).toBe(kept);
    expect(dash.tick).toBe(0);
  });

  it('can be sent to a reward by name, as far as it still can be', () => {
    const dash = solo(0);
    expect(targetOf(aimAt(dash, 0, 13).ships[0] as (typeof dash.ships)[number])).toBe(13);
    // Past the first fork to the left, the right half is out of reach: only the turns ahead are changed.
    const rolling = steps(dash, (dash.ships[0]?.start ?? 0) + 20);
    const me = rolling.ships[0] as (typeof rolling.ships)[number];
    expect(reachable(me, 3)).toBe(true);
    expect(reachable(me, 13)).toBe(false);
    expect(aimAt(rolling, 0, 13).ships[0]?.turns).toEqual([0, 1, 0, 1]);
    expect(aimAt(rolling, 0, 3).ships[0]?.turns).toEqual([0, 0, 1, 1]);
  });
});

describe('the bends', () => {
  it('want the brakes, say so in time, and cost a ship that ignores them — a little', () => {
    for (const stats of [BARE, QUICK]) {
      const dash = startDash(REWARDS, [entry('me', 0, true, stats)], 1);
      let wide = 0;
      const flat = fly(dash, (now) => {
        if (now.tick < (now.ships[0]?.stun ?? -1)) wide += 1;
        return NO_INPUT;
      });
      let cued = 0;
      let lost = 0;
      const careful = fly(dash, (now) => {
        const me = now.ships[0];
        if (now.tick < (me?.stun ?? -1)) lost += 1;
        if (me !== undefined && shouldBrake(me)) {
          cued += 1;
          return BOTH;
        }
        return NO_INPUT;
      });
      // Both get there. This is not a test of skill.
      expect(flat.ships[0]?.got).toBe(0);
      expect(careful.ships[0]?.got).toBe(0);
      expect(wide).toBeGreaterThan(20);
      expect(cued).toBeGreaterThan(20);
      expect(lost).toBeLessThan(wide / 2);
      // Braking when the screen says to is the quicker way — and by seconds at most, not by the dash.
      const gap = ((flat.ships[0]?.done ?? 0) - (careful.ships[0]?.done ?? 0)) / TICK_HZ;
      expect(gap).toBeGreaterThan(0.2);
      expect(gap).toBeLessThan(3);
    }
  });

  it('are taken by the ships that steer themselves without running wide much, and in about a quarter of a minute', () => {
    const end = finishDash(startDash(REWARDS, [entry('a', 0), entry('b', 15, false, QUICK)], 2));
    for (const ship of end.ships) {
      const took = (ship.done - ship.start) / TICK_HZ;
      expect(took).toBeGreaterThan(9);
      expect(took).toBeLessThan(20);
    }
    // The quicker ship is quicker: what it was built with still counts.
    expect((end.ships[1]?.done ?? 0) - (end.ships[1]?.start ?? 0)).toBeLessThan((end.ships[0]?.done ?? 0) - (end.ships[0]?.start ?? 0));
  });

  it('give the ship let go first the reward two of them want: that is the head start', () => {
    for (const leaf of [0, 6, 15]) {
      const end = finishDash(startDash(REWARDS, [entry('behind-in-the-table', leaf), entry('ahead', leaf)], 9));
      expect(end.ships[0]?.got).toBe(leaf);
      expect(end.ships[1]?.late).toBe(true);
    }
  });
});

describe('a copy, won', () => {
  it('is one copy by the shop\'s rule: it fits, or waits as a spare, or makes the star — and is paid for if there is nowhere', () => {
    const empty = newGarage(1);
    const fitted = gain(empty, 'fusion-drive');
    // One copy is a mod, and it is on the ship: a reward does not wait on the bench when there is a slot.
    expect(fitted.parts).toEqual([{ id: 'fusion-drive', copies: 1 }]);
    expect(fitted.loose).toEqual([]);
    expect(fitted.credits).toBe(empty.credits);
    // Won again, it is a spare; and the one that makes `KIT` is the star.
    let again = fitted;
    for (let spare = 1; spare < KIT; spare += 1) {
      again = gain(again, 'fusion-drive');
      expect(again.parts).toEqual([{ id: 'fusion-drive', copies: 1 }]);
      expect(again.loose).toHaveLength(spare);
    }
    again = gain(again, 'fusion-drive');
    expect(again.parts).toEqual([{ id: 'fusion-drive', copies: COPIES_FOR[1] }]);
    expect(again.loose).toEqual([]);
    const full = { ...empty, parts: [{ id: 'winglets', copies: 1 }, { id: 'gyro', copies: 1 }, { id: 'air-brake', copies: 1 }] };
    expect(full.parts).toHaveLength(full.slots);
    expect(gain(full, 'fusion-drive').bench).toEqual([{ id: 'fusion-drive', copies: 1 }]);
    // A bench full of spares waiting is as full as one full of mods.
    const packed = { ...full, loose: ['winglets', 'winglets', 'gyro', 'gyro', 'air-brake', 'air-brake'].slice(0, full.benchSlots) };
    expect(packed.loose).toHaveLength(full.benchSlots);
    const paid = gain(packed, 'fusion-drive');
    expect(paid.parts).toEqual(packed.parts);
    expect(paid.bench).toEqual([]);
    expect(paid.loose).toEqual(packed.loose);
    expect(paid.credits).toBe(packed.credits + (TIER_COST[2] as number));
    // And a mod with every star has no use for another.
    const most = { ...empty, parts: [{ id: 'fusion-drive', copies: COPIES_FOR[2] }] };
    expect(gain(most, 'fusion-drive').credits).toBe(most.credits + (TIER_COST[2] as number));
  });
});

describe('the end of a stage', () => {
  /** A bot's season up to the last race of a stage, handed to a person. */
  const lastOfStage = (seed: number, stage: number): Season => {
    let season = newSeason(seed, 'allrounder', 0);
    while (season.round < (STAGE_END[stage] as number) - 1) season = { ...playRound(season).season, over: false };
    return {
      seed: season.seed,
      league: season.league,
      round: season.round,
      over: false,
      pacing: 0,
      solos: season.solos,
      racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined, out: false } : racer)),
    };
  };

  /** The same, in a season where the person is not one of the racers that race's cut takes: there is a dash to fly. */
  const through = (stage: number): Season => {
    for (let seed = 7; seed < 40; seed += 1) {
      const season = lastOfStage(seed, stage);
      if (!playRound(season, undefined, true).season.over) return season;
    }
    throw new Error('no season in which the player comes through the cut');
  };

  it('is a race, then the cut, then the dash for whoever is left — and the season waits for a person to fly it', () => {
    const season = through(1);
    const held = playRound(season, undefined, true);
    // The cut has fallen already, on the race: nobody is put out after a reward run.
    expect(held.cuts).toHaveLength(CUT_COUNT);
    const table = standings({ ...held.season, racers: held.season.racers.map((racer) => ({ ...racer, out: false })) });
    expect([...held.cuts].sort()).toEqual(table.slice(-CUT_COUNT).map((racer) => racer.id).sort());
    expect(held.season.round).toBe(CUT_AFTER[0]);
    expect(dashDue(held.season)).toBe(true);
    expect(activeRacers(held.season)).toHaveLength(activeRacers(season).length - CUT_COUNT);
    expect(rehearse(held.season, 1)).toBeUndefined();
    // Only the racers still in are lined up for it.
    const lined = newDash(held.season).ships.map((ship) => ship.id);
    expect(lined).toHaveLength(activeRacers(season).length - CUT_COUNT);
    for (const id of held.cuts) expect(lined).not.toContain(id);
    // And whatever the dash hands out, nobody goes out for it.
    const after = endStage(held.season, takesOf(finishDash(newDash(held.season)))).season;
    expect(activeRacers(after).map((racer) => racer.id)).toEqual(activeRacers(held.season).map((racer) => racer.id));

    // Not held, it is flown by autopilots there and then.
    const whole = playRound(season);
    expect(whole.cuts).toEqual(held.cuts);
    expect(whole.dash?.takes).toHaveLength(activeRacers(season).length - CUT_COUNT);
    expect(dashDue(whole.season)).toBe(false);
    expect(activeRacers(whole.season)).toHaveLength(activeRacers(season).length - CUT_COUNT);
    // And a dash left waiting is flown for whoever asks for the next round.
    const next = playRound(held.season);
    expect(next.round).toBe(CUT_AFTER[0]);
    expect(dashDue(next.season)).toBe(false);
    expect(next.entrants).toHaveLength(activeRacers(season).length - CUT_COUNT);
  });

  it('ends the first stage with a dash and no cut: everybody is still in for the second', () => {
    const season = lastOfStage(7, 0);
    const whole = playRound(season);
    expect(whole.round).toBe((STAGE_END[0] as number) - 1);
    expect(whole.dash?.takes).toHaveLength(activeRacers(season).length);
    expect(whole.cuts).toEqual([]);
    expect(activeRacers(whole.season)).toHaveLength(activeRacers(season).length);
    for (const racer of whole.season.racers) {
      expect(racer.out).toBe(false);
      expect(racer.garage.plan).toEqual([]);
      // Its hull's rule, and the augment the stage's end gave it.
      if (!racer.isPlayer) expect(racer.garage.augments).toHaveLength(2);
    }
    expect(whole.season.offer?.length ?? 0).toBeGreaterThan(0);
    expect(CUT_AFTER).toEqual([8, 12]);
    expect(STAGE_END).toEqual([4, 8, 12]);
    expect(CUT_COUNT).toBe(3);
  });

  it('lets the bottom of the table go first, each for what is worth most to it that nobody ahead of it wants', () => {
    const held = playRound(through(1), undefined, true).season;
    const table = standings(held).filter((racer) => !racer.out);
    expect(dashOrder(held).map((racer) => racer.id)).toEqual([...table].reverse().map((racer) => racer.id));
    const rewards = dashOf(held);
    const { targets, bold } = dashAims(held, rewards);
    expect(dashTargets(held, rewards)).toEqual(targets);
    // Everybody for something different — but for a rival with the nerve to race somebody ahead of it for theirs.
    const plain = table.filter((racer) => !bold.has(racer.id));
    expect(new Set(plain.map((racer) => targets.get(racer.id))).size).toBe(plain.length);
    for (const id of bold) expect(plain.map((racer) => targets.get(racer.id))).toContain(targets.get(id));
    // Last in the table chooses first, and has the pick of them all. With another cut still to come,
    // points are worth more to it than to anybody safe. (More than the dearest mod, they were meant not
    // to be, with the cut four races off; since a part won is one copy they are again: see `DASH_WORTH`.)
    const last = table[table.length - 1];
    if (last === undefined) throw new Error('no table');
    expect(CUT_AFTER.some((cut) => cut > held.round)).toBe(true);
    const worth = dashWorth(held, last, rewards);
    expect(worth[targets.get(last.id) ?? -1]).toBe(Math.max(...worth));
    // The leader is in no danger, and to it points are only points.
    const leader = table[0];
    if (leader === undefined) throw new Error('no table');
    const calm = dashWorth(held, leader, rewards);
    const points = rewards.findIndex((reward) => reward.kind === 'points');
    expect(calm[points]).toBeLessThan(worth[points] ?? 0);

    const dash = newDash(held);
    expect(dash.ships.map((ship) => ship.id)).toEqual(dashOrder(held).map((racer) => racer.id));
    expect(dash.ships.filter((ship) => ship.human).map((ship) => ship.id)).toEqual(['player']);
    expect(dash.ships.map(targetOf)).toEqual(dashOrder(held).map((racer) => targets.get(racer.id)));
    expect(targetOf(newDash(held, 3).ships.find((ship) => ship.id === 'player') as (typeof dash.ships)[number])).toBe(3);
    // Flown with nobody's hands on it, a leftover comes only of a race for a reward: to the rival that had
    // the nerve and lost — or, when the loser turned off for the best it could still be first to and that
    // was a reward a ship already past its last fork was heading for, to that ship instead. So there is
    // never more than one leftover for each rival that raced, and whoever has one that did not race was
    // beaten to its own reward by one that did.
    const takes = takesOf(finishDash(dash));
    const left = takes.filter((take) => take.leftover);
    expect(left.length).toBeLessThanOrEqual(bold.size);
    for (const take of left) {
      if (bold.has(take.id)) continue;
      const taker = takes.find((other) => other.leaf === targets.get(take.id));
      expect(taker !== undefined && bold.has(taker.id), take.id).toBe(true);
    }
    expect(new Set(takes.map((take) => take.leaf)).size).toBe(takes.length);
    // With no brain that has any nerve, nobody races anybody, and everybody has what they set off for.
    const meek = { brains: () => undefined };
    expect(dashAims(held, rewards, meek.brains).bold.size).toBe(0);
    expect(takesOf(finishDash(newDash(held, undefined, meek))).every((take) => !take.leftover)).toBe(true);
  });

  it('gives everybody what they took, and cuts nobody: points won in a dash count toward the next cut', () => {
    const held = playRound(through(1), undefined, true).season;
    const table = standings(held).filter((racer) => !racer.out);
    const last = table[table.length - 1];
    const safe = table[table.length - 2];
    if (last === undefined || safe === undefined) throw new Error('no table');
    const plain = endStage(held, []);
    expect(activeRacers(plain.season)).toHaveLength(table.length);
    // Enough points to the racer at the bottom to climb over the one above it: it climbs, and both are still in.
    const lift = safe.points - last.points + 1;
    const lifted = endStage(held, [{ id: last.id, kind: 'points', amount: lift, leaf: 0, leftover: false }]);
    expect(activeRacers(lifted.season)).toHaveLength(table.length);
    expect(lifted.season.racers.find((racer) => racer.id === last.id)?.points).toBe(last.points + lift);
    const order = standings(lifted.season).map((racer) => racer.id);
    expect(order.indexOf(last.id)).toBeLessThan(order.indexOf(safe.id));

    // Credits, experience and a copy of a part land in the garage.
    // The mod goes to the person: a rival shops as the stage ends, and what it holds afterwards is its own business.
    const [a, b] = table.filter((racer) => !racer.isPlayer);
    const c = table.find((racer) => racer.isPlayer);
    if (a === undefined || b === undefined || c === undefined) throw new Error('no table');
    const bare = endStage(held, []).season;
    const paid = endStage(held, [
      { id: a.id, kind: 'credits', amount: 8, leaf: 0, leftover: false },
      { id: b.id, kind: 'xp', amount: 6, leaf: 1, leftover: false },
      { id: c.id, kind: 'part', amount: 5, part: 'fusion-drive', leaf: 2, leftover: true },
    ]).season;
    const of = (season: Season, id: string) => season.racers.find((racer) => racer.id === id)?.garage;
    const level = (season: Season, id: string): number => (of(season, id)?.level ?? 0) * 100 + (of(season, id)?.xp ?? 0);
    // Looked for on the person: a rival shops as the stage ends and buys experience of its own — less of it
    // when it has been given some — so a rival may stand on the same level either way.
    // On a person who still has something for a level to open: one who has opened everything has no use for experience.
    const learning = (() => {
      for (let seed = 7; seed < 60; seed += 1) {
        const last = lastOfStage(seed, 1);
        const after = playRound(last, undefined, true).season;
        if (!after.over && xpNeeded(playerOf(after).garage) !== undefined) return after;
      }
      throw new Error('no season in which the player comes through the cut with something left to unlock');
    })();
    const learner = playerOf(learning).id;
    const taught = endStage(learning, [{ id: learner, kind: 'xp', amount: 6, leaf: 1, leftover: false }]).season;
    expect(level(taught, learner)).toBeGreaterThan(level(endStage(learning, []).season, learner));
    expect(level(paid, b.id)).toBeGreaterThanOrEqual(level(bare, b.id));
    // Copies of it, in the mod or waiting as spares.
    const drives = (season: Season): number =>
      ([...(of(season, c.id)?.parts ?? []), ...(of(season, c.id)?.bench ?? [])].find((part) => part.id === 'fusion-drive')?.copies ?? 0) +
      (of(season, c.id)?.loose ?? []).filter((id) => id === 'fusion-drive').length;
    const hadRoom = drives(paid) > drives(bare);
    // The part, or — with nowhere to put it — what it costs.
    expect(hadRoom || (of(paid, c.id)?.credits ?? 0) > (of(bare, c.id)?.credits ?? 0)).toBe(true);
    expect(paid.racers.find((racer) => racer.id === a.id)?.points).toBe(a.points);

    expect(dashDue(plain.season)).toBe(false);
    expect(endStage(plain.season, []).takes).toEqual([]);
    for (const racer of plain.season.racers) {
      if (racer.out) continue;
      expect(racer.garage.plan).toEqual([]);
      if (plain.season.over) continue;
      expect(racer.garage.rolls).toBeGreaterThan(held.racers.find((r) => r.id === racer.id)?.garage.rolls ?? 0);
    }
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
        expect(STAGE_END).toContain(result.round + 1);
        // One reward to a racer, and no two the same.
        expect(new Set(result.dash.takes.map((take) => take.leaf)).size).toBe(result.dash.takes.length);
        // Whoever the cut took on the race is not in the dash that follows it.
        expect(result.dash.takes).toHaveLength(result.entrants.length - result.cuts.length);
        for (const id of result.cuts) expect(result.dash.takes.map((take) => take.id)).not.toContain(id);
      }
      last = result;
      season = result.season;
    }
    expect(dashes).toBe(STAGE_END.length);
    expect(last?.round).toBe(ROUNDS - 1);
    expect(last?.dash).toBeUndefined();
  });
});
