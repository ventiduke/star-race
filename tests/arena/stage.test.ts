import { describe, expect, it } from 'vitest';
import { statsOf, type Owned } from '../../src/arena/sim/build';
import {
  ARENA,
  buildCircuit,
  circuitFor,
  dealGrowth,
  dealSplits,
  grownBy,
  growthOf,
  readingOf,
  ringPlan,
  stageOf,
  withArm,
  type GrowSpec,
} from '../../src/arena/sim/circuit';
import { canSimulate, newGarage, paySim, type Garage } from '../../src/arena/sim/garage';
import { partById } from '../../src/arena/sim/parts';
import { runRace, type Entrant } from '../../src/arena/sim/race';
import {
  activeRacers,
  circuitOf,
  newSeason,
  playRound,
  rehearse,
  soloDue,
  soloLane,
  stripOf,
  type RoundResult,
  type Season,
} from '../../src/arena/sim/season';
import { buildStrip, dealObstacles, OBSTACLES, stripFor } from '../../src/arena/sim/strip';
import {
  CUT_AFTER,
  CUT_COUNT,
  FIELD,
  FORKS_BY_STAGE,
  GROW_STAGES,
  GROW_END,
  GROW_STRAIGHT,
  PACING_LAPS,
  ROUNDS,
  SIM_COST,
  SIM_RACES,
  SOLO_AFTER,
  SOLO_LANE,
  SOLO_OBSTACLES,
  SOLO_OBSTACLES_MORE,
  SOLO_PRIZE,
  SOLO_SWAY,
  STAGE_END,
  STAGE_RACES,
  XP_PER_RACE,
} from '../../src/arena/sim/tuning';

/**
 * A stage of the season is the four races between one cut and the next. Three
 * things happen to it that are pinned here: the ring it is flown on is longer
 * than the last stage's, by a piece that is kept for good; in the middle of it
 * everybody flies a solo run down a strip of obstacles for money; and a ship
 * with the Race Uplink can pay to have the race it is about to fly simulated.
 */

type Kit = readonly (readonly [string, number])[];
const parts = (kit: Kit): Owned[] => kit.map(([id, copies]) => ({ id, copies }));
const alone = (kit: Kit): Entrant => ({ id: 'a', name: 'a', parts: parts(kit) });

/** A bot's season, every round of it, with what each round was. */
function play(seed: number): RoundResult[] {
  const results: RoundResult[] = [];
  let season = newSeason(seed, 'allrounder');
  while (!season.over && season.round < ROUNDS) {
    const result = playRound(season);
    results.push(result);
    // The bot in the seat is never out in the way that ends a season for a person.
    season = { ...result.season, over: result.season.round >= ROUNDS };
  }
  return results;
}

/** A bot's season up to a race, handed to a person. */
function handedOver(seed: number, round: number, beforeSolo = false): Season {
  let season = newSeason(seed, 'allrounder', 0);
  while (season.round < round || (!beforeSolo && soloDue(season))) season = { ...playRound(season).season, over: false };
  return {
    seed: season.seed,
    league: season.league,
    round: season.round,
    over: false,
    pacing: 0,
    solos: season.solos,
    racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined, out: false } : racer)),
  };
}

const withPlayer = (season: Season, change: (garage: Garage) => Garage): Season => ({
  ...season,
  racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, garage: change(racer.garage) } : racer)),
});

describe('the season is sixteen races, four to a stage', () => {
  it('ends a stage after every fourth race, and cuts after the second and the third', () => {
    expect(ROUNDS).toBe(16);
    expect(STAGE_RACES).toBe(4);
    expect(STAGE_END).toEqual([4, 8, 12]);
    expect(ROUNDS).toBe(STAGE_RACES * (STAGE_END.length + 1));
    // Not after the first: everybody sees a whole stage before anybody is cut. Ten, seven, and a final four.
    expect(CUT_AFTER).toEqual([8, 12]);
    expect(FIELD - CUT_COUNT * CUT_AFTER.length).toBe(4);
  });

  it('is three pacing laps, then four races with a solo run in the middle of them, four times over', () => {
    const kinds = play(7).map((result) => (result.pacing !== undefined ? 'p' : result.solo !== undefined ? 's' : 'r'));
    expect(kinds.join('')).toBe(`${'p'.repeat(PACING_LAPS)}${'rrsrr'.repeat(4)}`);
  });
});

describe('the ring grows', () => {
  it('by one piece in the middle of each of the first three stages, and keeps every piece it has been given', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      expect(dealGrowth(seed, 0)).toEqual([]);
      for (let stage = 1; stage < FORKS_BY_STAGE.length; stage += 1) {
        const grown = dealGrowth(seed, stage);
        expect(grown).toHaveLength(stage);
        // What was there before the cut is there after it, in the same place.
        expect(grown.slice(0, stage - 1)).toEqual(dealGrowth(seed, stage - 1));
        expect(dealGrowth(seed, stage)).toEqual(grown);
      }
      // Three pieces, and no two with the same thing on them.
      const all = dealGrowth(seed, 3).map((piece) => piece.effect);
      expect(new Set(all).size).toBe(3);
    }
  });

  it('is longer by twice what was added: the side that grew, and the side across from it', () => {
    expect(growthOf('south')).toBe(GROW_STRAIGHT);
    expect(growthOf('north')).toBe(GROW_STRAIGHT);
    expect(growthOf('east')).toBe(GROW_END);
    expect(growthOf('west')).toBe(GROW_END);
    for (let seed = 1; seed <= 40; seed += 1) {
      for (let round = 0; round < ROUNDS; round += 1) {
        const layout = circuitFor(seed, round);
        const grown = dealGrowth(seed, grownBy(round));
        expect(layout.grown).toEqual(grown);
        expect(layout.length).toBe(ARENA.length + grown.reduce((sum, piece) => sum + 2 * growthOf(piece.side), 0));
      }
      expect(circuitFor(seed, 0)).toBe(ARENA);
    }
  });

  it('grows in the middle of a stage, after the solo run — the first time half way through the first', () => {
    expect(GROW_STAGES).toBe(3);
    // Two races of a stage on the ring as it was, the solo run, and two on the ring as it has grown.
    expect(Array.from({ length: ROUNDS }, (_, round) => grownBy(round))).toEqual([
      0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3,
    ]);
    for (let seed = 1; seed <= 20; seed += 1) {
      // The first two races are the ring; the third is longer, and still has no forks.
      expect(circuitFor(seed, 1)).toBe(ARENA);
      expect(circuitFor(seed, 2).length).toBeGreaterThan(ARENA.length);
      expect(circuitFor(seed, 2).forks).toHaveLength(0);
      expect(circuitFor(seed, 3)).toBe(circuitFor(seed, 2));
      // A new stage deals forks and leaves the ring as long as it was; the middle of it makes it longer again.
      expect(circuitFor(seed, 4).length).toBe(circuitFor(seed, 3).length);
      expect(circuitFor(seed, 4).forks.length).toBeGreaterThan(0);
      expect(circuitFor(seed, 5)).toBe(circuitFor(seed, 4));
      expect(circuitFor(seed, 6).length).toBeGreaterThan(circuitFor(seed, 5).length);
      expect(circuitFor(seed, 6).forks.map((fork) => fork.id)).toEqual(circuitFor(seed, 5).forks.map((fork) => fork.id));
      // The last stage is not made longer: it is one circuit for all four races.
      expect(circuitFor(seed, 12)).toBe(circuitFor(seed, 15));
    }
  });

  it('grows a side that has no fork in the stage it grows in, while there is one', () => {
    for (let seed = 1; seed <= 80; seed += 1) {
      for (const piece of [1, 2, 3]) {
        // Piece one is added in the first stage, which has no forks at all; piece two in the second; and so on.
        const forked = dealSplits(seed, piece - 1).map((spec) => spec.side);
        const added = dealGrowth(seed, piece)[piece - 1] as GrowSpec;
        expect(forked).not.toContain(added.side);
      }
    }
  });

  it('puts what it says on the new road: rock, a storm, a well, or only more road', () => {
    const count = (grown: readonly GrowSpec[], key: 'debris' | 'storm' | 'well'): number => {
      const layout = buildCircuit([], grown);
      let n = 0;
      for (let u = 0; u < layout.length; u += 1) n += layout[key][u] as number;
      return n;
    };
    const base = { debris: count([], 'debris'), storm: count([], 'storm'), well: count([], 'well') };
    expect(base.storm).toBe(0);
    expect(base.well).toBe(0);
    expect(count([{ side: 'south', effect: 'storm' }], 'storm')).toBe(GROW_STRAIGHT);
    expect(count([{ side: 'east', effect: 'well' }], 'well')).toBe(GROW_END);
    // Rock is the middle of the new road, not all of it.
    const rock = count([{ side: 'north', effect: 'debris' }], 'debris') - base.debris;
    expect(rock).toBeGreaterThan(GROW_STRAIGHT * 0.4);
    expect(rock).toBeLessThan(GROW_STRAIGHT);
    // Only more road: longer, and nothing else changed.
    const plain = buildCircuit([], [{ side: 'west', effect: 'plain' }]);
    expect(plain.length).toBe(ARENA.length + 2 * GROW_END);
    expect(count([{ side: 'west', effect: 'plain' }], 'debris')).toBe(base.debris);
  });

  it('leaves every fork where it was and as long as it was', () => {
    const splits = [
      { side: 'south', effect: 'salvage' },
      { side: 'east', effect: 'plain' },
      { side: 'north', effect: 'dock' },
      { side: 'west', effect: 'debris' },
    ] as const;
    const small = buildCircuit(splits);
    const big = buildCircuit(splits, [
      { side: 'south', effect: 'storm' },
      { side: 'east', effect: 'debris' },
      { side: 'north', effect: 'well' },
    ]);
    expect(big.length).toBe(small.length + 2 * (GROW_STRAIGHT + GROW_END + GROW_STRAIGHT));
    expect(big.forks.map((fork) => fork.id)).toEqual(small.forks.map((fork) => fork.id));
    big.forks.forEach((fork, i) => {
      const was = small.forks[i];
      expect(fork.end - fork.start).toBeCloseTo((was?.end ?? 0) - (was?.start ?? 0), 6);
      expect(fork.arms.map((arm) => arm.length)).toEqual(was?.arms.map((arm) => arm.length));
    });
  });

  it('can be raced, whatever has been dealt, and takes longer the more there is of it', () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      let last = 0;
      for (const round of [0, 4, 8, 12]) {
        const layout = circuitFor(seed, round);
        let plan = ringPlan(layout);
        for (const fork of layout.forks) plan = withArm(plan, fork.sector, fork.arms.length - 1);
        const race = runRace(layout, [{ ...alone([['hull-plating', 9]]), plan, wander: false }], seed);
        expect(race.reports[0]?.finished).toBe(true);
        expect(race.plans[0]).toEqual(plan);
        expect(readingOf(layout, plan).rate).toHaveLength(layout.length);
        // On the ring, with nothing to sling it, a longer lap is a longer race.
        const ring = runRace(layout, [{ ...alone([['hull-plating', 9]]), wander: false }], seed).reports[0]?.time ?? 0;
        if (!layout.grown.some((piece) => piece.effect === 'well')) expect(ring).toBeGreaterThan(last);
        last = ring;
      }
    }
  });
});

describe('the strip', () => {
  it('has three things in the way, and one more in every stage after the first', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      for (let stage = 0; stage <= STAGE_END.length; stage += 1) {
        const dealt = dealObstacles(seed, stage);
        expect(dealt).toHaveLength(SOLO_OBSTACLES + SOLO_OBSTACLES_MORE * stage);
        expect(dealObstacles(seed, stage)).toEqual(dealt);
        for (const obstacle of dealt) expect(OBSTACLES).toContain(obstacle);
        // Never the same thing twice running, and one of each before any comes round again.
        dealt.forEach((obstacle, i) => {
          if (i > 0) expect(obstacle).not.toBe(dealt[i - 1]);
        });
        expect(new Set(dealt.slice(0, OBSTACLES.length)).size).toBe(Math.min(dealt.length, OBSTACLES.length));
        expect(stripFor(seed, stage).obstacles).toEqual(dealt);
      }
    }
    // Different seasons, different strips.
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed += 1) seen.add(dealObstacles(seed, 1).join());
    expect(seen.size).toBeGreaterThan(8);
  });

  it('is a straight with those things on it, and a way back that nobody races', () => {
    const strip = buildStrip(['debris', 'slalom', 'storm', 'well']);
    const { layout, distance } = strip;
    expect(distance).toBeGreaterThan(1500);
    // The run ends well short of the lap: the rest is the road home.
    expect(distance).toBeLessThan(layout.length * 0.5);
    const inRun = (key: 'debris' | 'storm' | 'well'): number => {
      let n = 0;
      for (let u = 0; u < layout.length; u += 1) {
        if (layout[key][u] === 1) {
          n += 1;
          expect(u).toBeLessThan(distance);
        }
      }
      return n;
    };
    expect(inRun('debris')).toBeGreaterThan(200);
    expect(inRun('storm')).toBeGreaterThan(150);
    expect(inRun('well')).toBeGreaterThan(100);
    // The slalom is the only thing in the run that bends, and it is tight enough to run wide in.
    const kinks = layout.corners.filter((corner) => corner.start < distance);
    expect(kinks.length).toBeGreaterThanOrEqual(3);
    expect(kinks.every((corner) => corner.tight)).toBe(true);
    expect(layout.forks).toHaveLength(0);
    // Without a slalom there is not a bend in it.
    const straight = buildStrip(['debris', 'storm', 'well']);
    expect(straight.layout.corners.filter((corner) => corner.start < straight.distance)).toHaveLength(0);
    expect(buildStrip(['debris', 'storm', 'well'])).toBe(straight);
  });

  it('is flown from the line to the gate, and no further', () => {
    const strip = buildStrip(['storm', 'slalom', 'well']);
    const race = runRace(strip.layout, [alone([])], 5, { laps: 1, distance: strip.distance });
    const report = race.reports[0];
    expect(report?.finished).toBe(true);
    const finish = race.events.find((event) => event.kind === 'finish');
    const there = race.frames[finish?.tick ?? 0]?.[0]?.d ?? 0;
    expect(there).toBeGreaterThanOrEqual(strip.distance);
    expect(there).toBeLessThan(strip.distance + 10);
    // A whole lap of it would have taken a great deal longer.
    const lap = runRace(strip.layout, [alone([])], 5, { laps: 1 }).reports[0]?.time ?? 0;
    expect(report?.time ?? 0).toBeLessThan(lap * 0.6);
  });

  it('asks a ship for speed, for grip in the slalom, and for a hull when there is enough rock', () => {
    const time = (obstacles: Parameters<typeof buildStrip>[0], kit: Kit): number => {
      const strip = buildStrip(obstacles);
      return runRace(strip.layout, [alone(kit)], 9, { laps: 1, distance: strip.distance }).reports[0]?.time ?? 0;
    };
    const mixed = ['debris', 'slalom', 'storm'] as const;
    expect(time(mixed, [['ion-thruster', 6], ['torque-coil', 6]])).toBeLessThan(time(mixed, []) - 1);
    // Grip is worth more where there is a slalom than where there is none.
    const grip: Kit = [['winglets', 9]];
    const withKinks = time(['slalom', 'storm', 'slalom'], []) - time(['slalom', 'storm', 'slalom'], grip);
    const without = time(['well', 'storm', 'well'], []) - time(['well', 'storm', 'well'], grip);
    expect(withKinks).toBeGreaterThan(without + 0.3);
    // Two fields of rock wreck a bare hull, and not one with armour on it.
    const rocky = buildStrip(['debris', 'storm', 'debris']);
    const bare = runRace(rocky.layout, [alone([])], 9, { laps: 1, distance: rocky.distance }).reports[0];
    const armoured = runRace(rocky.layout, [alone([['hull-plating', 6]])], 9, { laps: 1, distance: rocky.distance }).reports[0];
    expect(bare?.wrecks).toBeGreaterThan(0);
    expect(armoured?.wrecks).toBe(0);
    expect(armoured?.time ?? 0).toBeLessThan(bare?.time ?? 0);
  });
});

describe('the solo run', () => {
  it('comes once a stage, when two of its races have been run, and not before the pacing laps are done', () => {
    expect(SOLO_AFTER).toBe(2);
    expect(soloDue(newSeason(3))).toBe(false);
    let season = newSeason(3, 'allrounder');
    const at: number[] = [];
    while (!season.over && season.round < ROUNDS) {
      if (soloDue(season)) at.push(season.round);
      const result = playRound(season);
      // A solo run does not use up a race: the next thing is the race it came before.
      if (result.solo !== undefined) {
        expect(result.season.round).toBe(season.round);
        expect(result.season.solos).toBe(season.solos + 1);
        expect(soloDue(result.season)).toBe(false);
      }
      season = { ...result.season, over: result.season.round >= ROUNDS };
    }
    expect(at).toEqual([2, 6, 10, 14]);
  });

  it('is everybody still in, each alone: the time a ship is given is the time it flies with nobody there', () => {
    const season = handedOver(11, 6, true);
    expect(soloDue(season)).toBe(true);
    const strip = stripOf(season);
    const result = playRound(season);
    expect(result.solo).toBe(2);
    expect(result.strip).toBe(strip);
    expect(result.layout).toBe(strip.layout);
    expect(result.entrants).toHaveLength(activeRacers(season).length);
    result.entrants.forEach((entrant, ship) => {
      for (const seed of [1, 2]) {
        // Whatever the dice: a run alone has no tow in it, no shot fired and none taken.
        const own = runRace(strip.layout, [entrant], seed, { laps: 1, distance: strip.distance }).reports[0];
        expect(own?.towTime).toBe(0);
        expect(own?.dealt).toBe(0);
      }
      const report = result.race.reports[ship];
      expect(report?.towTime).toBe(0);
      expect(report?.dealt).toBe(0);
      expect(report?.passes).toBe(0);
      expect((report?.taken.laser ?? 0) + (report?.taken.missile ?? 0) + (report?.taken.mine ?? 0) + (report?.taken.emp ?? 0)).toBe(0);
    });
    // Nothing in the film is anything one ship did to another.
    for (const event of result.race.events) {
      expect(event.kind).not.toBe('pass');
      expect(event.kind).not.toBe('fire');
      if (event.kind === 'hit' || event.kind === 'wreck') expect(event.other).toBe(-1);
    }
    // One film, as long as the slowest run, with every ship in every frame.
    expect(result.race.frames).toHaveLength(result.race.ticks);
    for (const frame of result.race.frames) expect(frame).toHaveLength(result.entrants.length);
    // In order of the clock.
    const times = result.race.order.map((ship) => result.race.reports[ship]?.time ?? 0);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    result.race.order.forEach((ship, i) => expect(result.race.reports[ship]?.place).toBe(i + 1));
    // And the same run twice.
    expect(playRound(season).race.order).toEqual(result.race.order);
  });

  it('is shown as everybody on the strip at once, each in a lane of its own', () => {
    const season = handedOver(11, 6, true);
    const result = playRound(season);
    const n = result.entrants.length;
    // Every lane is somebody's and nobody else's, and they are a lane's width apart.
    const lanes = result.entrants.map((_, ship) => soloLane(ship));
    expect(new Set(lanes).size).toBe(n);
    const sorted = [...lanes].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i += 1) expect((sorted[i] as number) - (sorted[i - 1] as number)).toBeCloseTo(SOLO_LANE, 6);
    // The player's is beside the middle of the road, and the whole field fits on it.
    const me = result.entrants.findIndex((entrant) => entrant.id === 'player');
    expect(Math.abs(soloLane(me))).toBeCloseTo(SOLO_LANE / 2, 6);
    for (const lane of lanes) expect(Math.abs(lane) + SOLO_SWAY).toBeLessThan((FIELD * SOLO_LANE) / 2);
    // In every frame every ship is in its own lane, however wide it ran in its own run.
    for (const frame of result.race.frames) {
      frame.forEach((ship, s) => expect(Math.abs(ship.off - (lanes[s] as number))).toBeLessThanOrEqual(SOLO_SWAY + 1e-9));
    }
    expect(SOLO_SWAY).toBeLessThan(SOLO_LANE / 2);
  });

  it('pays by place and scores nothing: no points, nobody cut, no experience, and a new shop for everybody', () => {
    const season = handedOver(11, 2, true);
    const result = playRound(season);
    expect(result.cuts).toEqual([]);
    expect(result.scored.every((points) => points === 0)).toBe(true);
    result.entrants.forEach((entrant, ship) => {
      const place = result.race.reports[ship]?.place ?? 0;
      const prize = SOLO_PRIZE[place - 1] ?? 0;
      expect(result.payouts[ship]?.total).toBe(prize);
      expect(result.payouts[ship]?.base).toBe(0);
      const before = season.racers.find((racer) => racer.id === entrant.id);
      const after = result.season.racers.find((racer) => racer.id === entrant.id);
      expect(after?.points).toBe(before?.points);
      expect(after?.places).toEqual(before?.places);
      expect(after?.garage.level).toBeGreaterThanOrEqual(before?.garage.level ?? 0);
      expect(after?.garage.rolls ?? 0).toBeGreaterThan(before?.garage.rolls ?? 0);
      // The player has not shopped since: what they hold is what they held, and the prize.
      if (entrant.id === 'player') {
        expect(after?.garage.credits).toBe((before?.garage.credits ?? 0) + prize);
        expect(after?.garage.xp).toBe(before?.garage.xp);
      }
    });
    // More for the fastest, and nothing for the back of the field.
    expect(SOLO_PRIZE[0] as number).toBeGreaterThan(SOLO_PRIZE[SOLO_PRIZE.length - 1] as number);
    expect(SOLO_PRIZE.length).toBeLessThan(result.entrants.length);
    expect(XP_PER_RACE).toBeGreaterThan(0);
  });
});

describe('the simulator', () => {
  const uplink = (garage: Garage): Garage => ({
    ...garage,
    parts: [...garage.parts.filter((owned) => partById(owned.id).cls !== 'nav').slice(0, garage.slots - 1), { id: 'race-uplink', copies: 3 }],
  });

  it('is the Race Uplink, the dear one, and costs a credit a time', () => {
    expect(partById('race-uplink').tier).toBe(3);
    expect(statsOf([{ id: 'race-uplink', copies: 3 }]).scout).toBe(true);
    const bare = { ...newGarage(1), credits: 5 };
    expect(canSimulate(bare)).toBe(false);
    expect(paySim(bare)).toBe(bare);
    const fitted = { ...bare, parts: [{ id: 'race-uplink', copies: 3 }] };
    expect(canSimulate(fitted)).toBe(true);
    const paid = paySim(fitted);
    expect(paid.credits).toBe(5 - SIM_COST);
    expect(paid.sims).toBe(1);
    // On the bench it simulates nothing, and it is not on credit.
    expect(canSimulate({ ...bare, bench: [{ id: 'race-uplink', copies: 3 }] })).toBe(false);
    const broke = { ...fitted, credits: SIM_COST - 1 };
    expect(paySim(broke)).toBe(broke);
  });

  it('runs the race to come ten times on other dice, and says where the player finished each time', () => {
    const season = withPlayer(handedOver(5, 9), uplink);
    const said = rehearse(season, 1);
    expect(said).toBeDefined();
    expect(said?.races).toBe(SIM_RACES);
    expect(said?.places).toHaveLength(SIM_RACES);
    const field = activeRacers(season).length;
    for (const place of said?.places ?? []) {
      expect(place).toBeGreaterThanOrEqual(1);
      expect(place).toBeLessThanOrEqual(field);
    }
    expect(said?.place).toBeCloseTo((said?.places ?? []).reduce((sum, place) => sum + place, 0) / SIM_RACES, 6);
    expect((said?.winners ?? []).reduce((sum, winner) => sum + winner.wins, 0)).toBe(SIM_RACES);
    // The same question twice is the same answer; the next one paid for is other dice.
    expect(rehearse(season, 1)).toEqual(said);
    const turns = [1, 2, 3, 4].map((turn) => JSON.stringify(rehearse(season, turn)?.places));
    expect(new Set(turns).size).toBeGreaterThan(1);
    // And it changes nothing: the season it was asked about is the season still.
    expect(playRound(season).race.order).toEqual(playRound(season).race.order);
  });

  it('is about the ship and the route as they are: a better ship rehearses better', () => {
    const season = withPlayer(handedOver(5, 9), uplink);
    const strong = withPlayer(season, (garage) => ({
      ...garage,
      parts: [
        { id: 'fusion-drive', copies: 9 },
        { id: 'ground-effect', copies: 9 },
        { id: 'ion-thruster', copies: 9 },
        { id: 'winglets', copies: 9 },
        { id: 'gyro', copies: 9 },
        { id: 'hull-plating', copies: 9 },
        { id: 'race-uplink', copies: 3 },
      ],
    }));
    const weak = withPlayer(season, (garage) => ({ ...garage, parts: [{ id: 'race-uplink', copies: 3 }] }));
    const place = (of: Season): number => rehearse(of, 1)?.place ?? 0;
    expect(place(strong)).toBeLessThan(place(season));
    expect(place(weak)).toBeGreaterThan(place(strong) + 1);
    expect(place(weak)).toBeGreaterThan(activeRacers(season).length - 1.5);
    // A route that pays is counted: a credit a lap off a salvage road, if there is one to take.
    const layout = circuitOf(season);
    const paying = layout.forks.flatMap((fork) => fork.arms.filter((arm) => arm.stretch === 'salvage').map((arm) => ({ fork, arm })))[0];
    if (paying !== undefined) {
      const sent = withPlayer(season, (garage) => ({ ...garage, plan: [...withArm(ringPlan(layout), paying.fork.sector, paying.arm.route)] }));
      expect(rehearse(sent, 1)?.road ?? 0).toBeGreaterThan(0);
      expect(rehearse(season, 1)?.road ?? 0).toBe(0);
    }
  });

  it('has nothing to say about a pacing lap or a solo run', () => {
    expect(rehearse(newSeason(5), 1)).toBeUndefined();
    const solo = handedOver(5, 6, true);
    expect(soloDue(solo)).toBe(true);
    expect(rehearse(solo, 1)).toBeUndefined();
    expect(stageOf(6)).toBe(1);
  });
});
