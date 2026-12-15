import { describe, expect, it } from 'vitest';
import { shopAs, STYLES, type Style } from '../../src/arena/sim/bots';
import { LEAGUE_IDS } from '../../src/arena/sim/brain';
import { ARENA, stageOf, stageStart } from '../../src/arena/sim/circuit';
import { debriefOf } from '../../src/arena/sim/debrief';
import { newGarage, worthOf, type Garage } from '../../src/arena/sim/garage';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { partById } from '../../src/arena/sim/parts';
import {
  activeRacers,
  atRisk,
  championOf,
  cutAfter,
  dashDue,
  endStage,
  fieldOf,
  gridOf,
  HOUSES,
  newDash,
  newSeason,
  playerOf,
  playRound,
  RIVALS,
  standings,
  type Season,
} from '../../src/arena/sim/season';
import { HULL_IDS } from '../../src/arena/sim/hulls';
import { runRace } from '../../src/arena/sim/race';
import { freshSeason, playedSeason, type PlayedSeason } from './helpers/seasons';
import {
  BASE_INCOME,
  CUT_AFTER,
  CUT_COUNT,
  CUT_MARGIN,
  FIELD,
  FINAL_WEIGHT,
  INTEREST_MOST,
  PACE_HANDICAP,
  PACING_LAPS,
  PACING_LENGTH,
  PLACE_INCOME,
  POINTS,
  ROUNDS,
  STAGE_END,
  START_SLOTS,
  XP_BUY,
  XP_COST,
  XP_FOR,
  XP_PER_RACE,
} from '../../src/arena/sim/tuning';

/**
 * A season with its pacing laps already behind it. Most of what is pinned in
 * this file is about races; the pacing laps have a section of their own.
 */
const raceSeason = (seed: number, style?: Style): Season => newSeason(seed, style, 0);

/**
 * A whole season with a bot in the player's seat, round by round, on the ring
 * and with no pacing laps. Played once for each seed and style and kept: the
 * tests below ask many questions of the same few seasons.
 */
const play = (seed: number, style: Style = 'allrounder'): PlayedSeason =>
  playedSeason(seed, { style, pacing: 0, layout: ARENA });

describe('a season', () => {
  it('opens with ten racers, the rivals already shopped and the player not', () => {
    const season = raceSeason(11);
    expect(season.racers).toHaveLength(FIELD);
    expect(playerOf(season).garage.parts).toHaveLength(0);
    // One copy is a mod, and it fits at once: a rival that has shopped has something on its ship.
    expect(season.racers.filter((r) => !r.isPlayer).every((r) => r.garage.parts.length > 0)).toBe(true);
  });

  it('is the same season for the same seed', () => {
    // Played twice, from nothing, and neither of them kept: the one thing a kept season cannot be asked.
    const a = freshSeason(77, { pacing: 0, layout: ARENA });
    const b = freshSeason(77, { pacing: 0, layout: ARENA });
    expect(b).not.toBe(a);
    expect(b.seasons[b.seasons.length - 1]).toEqual(a.seasons[a.seasons.length - 1]);
    expect(b.results.map((r) => r.race.order)).toEqual(a.results.map((r) => r.race.order));
  });

  it('pays everyone who raced, and scores by place', () => {
    const season = raceSeason(5, 'allrounder');
    const result = playRound(season, ARENA);
    result.entrants.forEach((entrant, ship) => {
      const before = season.racers.find((r) => r.id === entrant.id);
      const after = result.season.racers.find((r) => r.id === entrant.id);
      const place = result.race.reports[ship]?.place ?? 0;
      expect(result.scored[ship]).toBe(POINTS[place - 1]);
      expect(after?.points).toBe((before?.points ?? 0) + (POINTS[place - 1] ?? 0));
      expect(after?.places).toEqual([place]);
      expect(result.payouts[ship]?.total).toBeGreaterThan(0);
    });
  });

  it('cuts three racers after rounds eight and twelve, and nobody else', () => {
    for (const seed of [1, 2, 3]) {
      const { seasons, results } = play(seed);
      results.forEach((result, i) => {
        const before = activeRacers(seasons[i] as Season).length;
        const after = activeRacers(result.season).length;
        if ((CUT_AFTER as readonly number[]).includes(result.round + 1)) {
          expect(result.cuts).toHaveLength(CUT_COUNT);
          expect(after).toBe(before - CUT_COUNT);
        } else {
          expect(result.cuts).toHaveLength(0);
          expect(after).toBe(before);
        }
        expect(cutAfter(result.round)).toBe(result.cuts.length > 0);
      });
    }
  });

  it('does not cut anyone before race eight: everybody sees a whole stage first', () => {
    expect(CUT_AFTER).toEqual([8, 12]);
    expect(CUT_COUNT).toBe(3);
    expect(Math.min(...CUT_AFTER)).toBeGreaterThan((STAGE_END[0] as number));
    const { results } = play(6);
    for (const result of results.filter((r) => r.round + 1 < Math.min(...CUT_AFTER))) expect(result.cuts).toHaveLength(0);
  });

  it('cuts whoever is last on points when the cut falls', () => {
    const { seasons, results } = play(4);
    results.forEach((result, i) => {
      if (result.cuts.length === 0) return;
      // The table as it stood after this race's points, before anyone was removed.
      const scored = (seasons[i] as Season).racers
        .filter((r) => !r.out)
        .map((r) => ({
          id: r.id,
          points: result.season.racers.find((x) => x.id === r.id)?.points ?? 0,
        }));
      const kept = scored.filter((s) => !result.cuts.includes(s.id));
      const gone = scored.filter((s) => result.cuts.includes(s.id));
      // Nobody who went had more points than anybody who stayed.
      expect(Math.max(...gone.map((s) => s.points))).toBeLessThanOrEqual(
        Math.min(...kept.map((s) => s.points)),
      );
    });
  });

  it('ends after the last race — a bot in the seat is cut like a rival, and the season runs on without it', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { seasons, results } = play(seed);
      const last = seasons[seasons.length - 1] as Season;
      expect(last.over).toBe(true);
      // Every race, and the solo runs between them, which are not races.
      expect(results.filter((result) => result.solo === undefined)).toHaveLength(ROUNDS);
      const cut = results.find((result) => result.cuts.includes('player'));
      // Cut, it is in no race after the one it was cut on.
      if (cut !== undefined) {
        for (const result of results.filter((r) => r.round > cut.round)) {
          expect(result.entrants.map((entrant) => entrant.id)).not.toContain('player');
        }
      }
    }
  });

  it('ends for a person the moment they are cut: on the race, with no dash to fly after it', () => {
    // Nobody shops for a person, so a person who never does is on a bare hull, and is cut at the first cut.
    let season = raceSeason(3);
    let last: ReturnType<typeof playRound> | undefined;
    while (!season.over) {
      last = playRound(season, undefined, true);
      season = last.season;
      // The dashes on the way there are flown for them.
      if (dashDue(season)) season = endStage(season, takesOf(finishDash(newDash(season)))).season;
    }
    expect(last?.cuts).toContain('player');
    expect(last?.round).toBe((CUT_AFTER[0] as number) - 1);
    expect(playerOf(season).out).toBe(true);
    expect(dashDue(season)).toBe(false);
    expect(season.offer).toBeUndefined();
  });

  it('runs a field of ten down to a final four', () => {
    const { seasons } = play(2, 'cornerer');
    expect(activeRacers(seasons[0] as Season)).toHaveLength(FIELD);
    const last = seasons[seasons.length - 1] as Season;
    if (!playerOf(last).out) {
      expect(activeRacers(last)).toHaveLength(FIELD - CUT_COUNT * CUT_AFTER.length);
    }
  });

  it('counts the final double', () => {
    const { results } = play(8);
    const final = results.find((r) => r.round === ROUNDS - 1);
    if (final === undefined) return;
    final.entrants.forEach((_, ship) => {
      const place = final.race.reports[ship]?.place ?? 0;
      expect(final.scored[ship]).toBe((POINTS[place - 1] ?? 0) * FINAL_WEIGHT);
    });
  });

  it('starts the championship leader at the back', () => {
    const { seasons } = play(9);
    const second = seasons[1] as Season;
    const grid = gridOf(second);
    const table = standings(second).filter((r) => !r.out);
    expect(grid[grid.length - 1]).toBe(table[0]?.id);
    expect(grid[0]).toBe(table[table.length - 1]?.id);
  });

  it('deals everyone still in a new shop after a race', () => {
    const season = raceSeason(21, 'allrounder');
    const result = playRound(season, ARENA);
    for (const racer of result.season.racers) {
      const was = season.racers.find((r) => r.id === racer.id);
      expect(racer.garage.rolls).toBeGreaterThan(was?.garage.rolls ?? 0);
    }
  });
});

describe('the pacing laps', () => {
  it('opens every season with three of them, and no race until they are run', () => {
    let season = newSeason(7);
    expect(season.pacing).toBe(PACING_LAPS);
    for (let lap = 1; lap <= PACING_LAPS; lap += 1) {
      const result = playRound(season, ARENA);
      expect(result.pacing).toBe(lap);
      expect(result.season.pacing).toBe(PACING_LAPS - lap);
      // Nothing about the championship has moved.
      expect(result.season.round).toBe(0);
      expect(result.cuts).toHaveLength(0);
      expect(result.season.racers.every((r) => r.points === 0 && r.places.length === 0)).toBe(true);
      season = result.season;
    }
    const first = playRound(season, ARENA);
    expect(first.pacing).toBeUndefined();
    expect(first.entrants).toHaveLength(FIELD);
  });

  it('is the player against two pace ships, for one lap', () => {
    const result = playRound(newSeason(3), ARENA);
    expect(result.entrants.map((e) => e.id)).toEqual(['player', 'pace-1', 'pace-2']);
    expect(result.race.laps).toBe(PACING_LENGTH);
    expect(result.entrants[1]?.handicap).toBe(PACE_HANDICAP);
    expect(result.scored).toEqual([0, 0, 0]);
  });

  it('is won by the player every time, with nothing fitted at all', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      let season = newSeason(seed);
      while (season.pacing > 0) {
        const result = playRound(season, ARENA);
        expect(result.race.reports[0]?.place).toBe(1);
        // And not by a whisker: a guarantee that is half a length is not one.
        const next = Math.min(result.race.reports[1]?.time ?? 0, result.race.reports[2]?.time ?? 0);
        expect(next - (result.race.reports[0]?.time ?? 0)).toBeGreaterThan(0.4);
        season = result.season;
      }
      expect(playerOf(season).garage.parts).toHaveLength(0);
    }
  });

  it('pays the player a winner, and every rival the same', () => {
    const season = newSeason(11);
    const result = playRound(season, ARENA);
    const win = BASE_INCOME + (PLACE_INCOME[0] ?? 0);
    expect(result.payouts[0]?.base).toBe(BASE_INCOME);
    expect(result.payouts[0]?.place).toBe(PLACE_INCOME[0]);
    expect(playerOf(result.season).garage.credits).toBe(
      playerOf(season).garage.credits + (result.payouts[0]?.total ?? 0),
    );
    // A rival's credits are spent again at once — on parts, on experience —
    // so look at everything it has paid for instead. Experience
    // costs a credit a point, and the lap itself gave some for nothing.
    const xpHeld = (garage: Garage): number =>
      XP_FOR.slice(0, garage.level).reduce((sum: number, need: number) => sum + need, 0) + garage.xp;
    const holding = (garage: Garage): number => worthOf(garage) + (xpHeld(garage) * XP_COST) / XP_BUY;
    for (const racer of result.season.racers) {
      if (racer.isPlayer) continue;
      const was = season.racers.find((r) => r.id === racer.id);
      const gained =
        holding(racer.garage) - holding(was?.garage ?? racer.garage) - (XP_PER_RACE * XP_COST) / XP_BUY;
      // Rerolls cost — more of them now, with a pair on the bench waiting on a third — and so does a place
      // on the bench bought outright, so some less than the pay is fine; more is not.
      expect(gained).toBeLessThanOrEqual(win + INTEREST_MOST);
      expect(gained).toBeGreaterThanOrEqual(win - 8);
    }
  });

  it('deals everyone a new shop after each, and sends the rivals to theirs', () => {
    const season = newSeason(21);
    const result = playRound(season, ARENA);
    for (const racer of result.season.racers) {
      const was = season.racers.find((r) => r.id === racer.id);
      expect(racer.garage.rolls).toBeGreaterThan(was?.garage.rolls ?? 0);
    }
  });

  it('puts nobody on a bare hull: not on the first pacing lap, and not on the grid for race one', () => {
    let rivals = 0;
    let mods = 0;
    let bareAtOnce = 0;
    let bare = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const league of LEAGUE_IDS) {
        let season = newSeason(seed, { style: 'allrounder', league });
        // The first pacing lap: one visit to the shop, six credits, and a copy is a mod.
        for (const racer of season.racers) if (!racer.isPlayer && racer.garage.parts.length === 0) bareAtOnce += 1;
        while (season.pacing > 0) season = playRound(season, ARENA).season;
        for (const racer of season.racers) {
          if (racer.isPlayer) continue;
          rivals += 1;
          mods += racer.garage.parts.length;
          bare += racer.garage.parts.length === 0 ? 1 : 0;
        }
      }
    }
    // The owner felt 46% of ships bare on the first pacing lap, when three alike were needed to fit anything.
    expect(bareAtOnce / rivals).toBeLessThan(0.1);
    // Four visits to the shop by race one: every slot it started with filled, at the least.
    expect(mods / rivals).toBeGreaterThanOrEqual(START_SLOTS);
    expect(bare).toBe(0);
  });

  it('can be left out, for a season that starts at race one', () => {
    const season = newSeason(5, 'allrounder', 0);
    expect(season.pacing).toBe(0);
    expect(playRound(season, ARENA).pacing).toBeUndefined();
  });

  it('holds a pace ship to less than a bare hull can do', () => {
    const bare = { id: 'a', name: 'a', parts: [] };
    const held = { id: 'b', name: 'b', parts: [], handicap: PACE_HANDICAP };
    for (const seed of [1, 2, 3, 4, 5]) {
      const race = runRace(ARENA, [bare, held], seed, { grid: [1, 0], laps: 1 });
      // Even starting behind it.
      expect(race.reports[0]?.place).toBe(1);
    }
  });
});

describe('one calendar, and one idea of who is near the cut', () => {
  it('starts every stage where the one before ended, and a stage past the last when the season does', () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const stage = stageOf(round);
      expect(stageStart(stage)).toBeLessThanOrEqual(round);
      expect(stageStart(stage + 1)).toBeGreaterThan(round);
    }
    expect(stageStart(0)).toBe(0);
    STAGE_END.forEach((end, i) => expect(stageStart(i + 1)).toBe(end));
    // There is no fifth stage: it would begin when the season is over, not at race one.
    expect(stageStart(STAGE_END.length + 1)).toBe(ROUNDS);
  });

  it('calls a racer at risk in the bottom of the table while a cut is to come, and nobody after the last', () => {
    const { seasons } = play(9, 'racer');
    for (const season of seasons) {
      if (season.over) continue;
      const table = standings(season).filter((racer) => !racer.out);
      const toCome = CUT_AFTER.some((cut) => cut > season.round);
      table.forEach((racer, rank) => {
        const low = rank >= table.length - CUT_COUNT - CUT_MARGIN;
        // Before anybody has a place, everybody is at risk.
        const expected = toCome && (racer.places.length === 0 || low);
        expect(atRisk(season, racer), `round ${season.round}, rank ${rank + 1}`).toBe(expected);
      });
    }
  });
});

describe('asking for a round the season is not waiting on', () => {
  it('refuses to run a race after the last one', () => {
    const { seasons } = play(2);
    const done = seasons[seasons.length - 1] as Season;
    expect(done.over).toBe(true);
    expect(done.round).toBe(ROUNDS);
    expect(() => playRound(done, ARENA)).toThrow(/over/i);
  });

  /** A person's season, the dash held, up to the first thing that is waiting on the person. */
  const toFirstDash = (seed: number): Season => {
    let season = raceSeason(seed);
    while (!dashDue(season)) season = playRound(season, ARENA, true).season;
    return season;
  };

  it('never loses a person their augment when the dash is flown for them', () => {
    const waiting = toFirstDash(7);
    // Nothing but the hull's rule, which was there from the start.
    expect(playerOf(waiting).garage.augments).toEqual(['hull-needle']);
    // Asked for the next round with the dash unflown: the dash is flown, and the choice it leads to is made.
    const result = playRound(waiting, ARENA);
    expect(result.round).toBe(waiting.round);
    expect(result.season.offer).toBeUndefined();
    // The hull's rule, and the one the stage's end gave.
    for (const racer of activeRacers(result.season)) expect(racer.garage.augments, racer.id).toHaveLength(2);
  });

  it('takes one of the augments on offer for a person who races on without choosing', () => {
    const waiting = toFirstDash(7);
    const offered = endStage(waiting, takesOf(finishDash(newDash(waiting)))).season;
    expect(offered.offer).toHaveLength(3);
    const result = playRound(offered, ARENA);
    expect(result.season.offer).toBeUndefined();
    const taken = playerOf(result.season).garage.augments;
    expect(taken).toHaveLength(2);
    expect(taken[0]).toBe('hull-needle');
    expect(offered.offer).toContain(taken[1]);
  });
});

describe('the rivals', () => {
  it('never spend what they do not have or fit more than their slots', () => {
    for (const style of Object.keys(STYLES) as Style[]) {
      let garage = newGarage(31);
      for (let round = 0; round < ROUNDS; round += 1) {
        garage = shopAs({ ...garage, credits: garage.credits + 7 }, style, round, 31);
        expect(garage.credits).toBeGreaterThanOrEqual(0);
        expect(garage.parts.length).toBeLessThanOrEqual(garage.slots);
      }
      expect(garage.parts.length).toBeGreaterThan(0);
    }
  });

  it('lean the way they say they do', () => {
    // Over many shops, the gunner ends up with more guns than the late braker.
    const armsOf = (style: Style): number => {
      let arms = 0;
      for (let seed = 0; seed < 40; seed += 1) {
        let garage = newGarage(seed);
        for (let round = 0; round < 5; round += 1) {
          garage = shopAs({ ...garage, credits: garage.credits + 7 }, style, round, seed);
        }
        arms += garage.parts.filter((p) =>
          ['pulse-laser', 'missile-rack', 'mine-layer', 'emp'].includes(p.id),
        ).length;
      }
      return arms;
    };
    expect(armsOf('gunner')).toBeGreaterThan(armsOf('cornerer'));
  });
});

describe('the rivals who build a faction', () => {
  it('end up with more of their own faction than a rival who does not care', () => {
    const helixOf = (style: Style): number => {
      let count = 0;
      for (let seed = 0; seed < 40; seed += 1) {
        let garage = newGarage(seed);
        for (let round = 0; round < 6; round += 1) {
          garage = shopAs({ ...garage, credits: garage.credits + 7 }, style, round, seed);
        }
        count += garage.parts.filter((p) => partById(p.id).faction === 'helix').length;
      }
      return count;
    };
    expect(helixOf('helix')).toBeGreaterThan(helixOf('racer'));
  });

  it('draws nine of the twelve rivals by the seed: three on each hull, and the wildcard building a house nobody else does', () => {
    expect(RIVALS).toHaveLength(12);
    expect(new Set(RIVALS.map((rival) => rival.id)).size).toBe(12);
    const seen = new Map<string, number>();
    const wild = new Set<string>();
    const fields = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const seed = 1000 + 7919 * i;
      const field = fieldOf(seed);
      // The same seed, the same nine, in the same order; and a season is flown by them.
      expect(fieldOf(seed)).toEqual(field);
      expect(field).toHaveLength(FIELD - 1);
      expect(newSeason(seed).racers.filter((racer) => !racer.isPlayer).map((racer) => racer.id)).toEqual(field.map((rival) => rival.id));
      for (const hull of HULL_IDS) expect(field.filter((rival) => rival.hull === hull), `seed ${seed}, ${hull}`).toHaveLength(3);
      fields.add(field.map((rival) => rival.id).join());
      for (const rival of field) seen.set(rival.id, (seen.get(rival.id) ?? 0) + 1);
      const styles = field.map((rival) => rival.style);
      const houses = new Set(styles.filter((style) => HOUSES.includes(style)));
      // Nine different ways of racing — unless all six houses are on the grid already, and the wildcard has to share one.
      if (houses.size < HOUSES.length) expect(new Set(styles).size, `seed ${seed}`).toBe(FIELD - 1);
      const card = field.find((rival) => rival.wild === true);
      if (card !== undefined) {
        expect(HOUSES).toContain(card.style);
        wild.add(card.style);
      }
    }
    // Every rival flies some seasons and sits out others, and the wildcard's house is not always the same.
    for (const rival of RIVALS) expect(seen.get(rival.id) ?? 0, rival.id).toBeGreaterThan(20);
    for (const rival of RIVALS) expect(seen.get(rival.id) ?? 0, rival.id).toBeLessThan(200);
    expect(wild.size).toBeGreaterThan(2);
    expect(fields.size).toBeGreaterThan(30);
  });

  it('has every rival buy something before the first race', () => {
    // A season as it is played: three pacing laps, and so four visits to the shop before anything counts.
    // (One visit and six credits is not a promise: a rival that is shown nothing it wants keeps its money.)
    for (const seed of [1, 2, 3, 4, 5]) {
      let season = newSeason(seed);
      while (season.pacing > 0) season = playRound(season, undefined, false, { film: false }).season;
      for (const racer of season.racers) {
        if (!racer.isPlayer) expect(racer.garage.parts.length, `${racer.id}, seed ${seed}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('the debrief', () => {
  it('says where the player finished and how far back', () => {
    const result = playRound(raceSeason(3, 'allrounder'), ARENA);
    const me = result.entrants.findIndex((e) => e.id === 'player');
    const names = result.entrants.map((e) => e.name);
    const debrief = debriefOf(result.race, me, names);
    expect(debrief.place).toBe(result.race.reports[me]?.place);
    expect(debrief.of).toBe(result.entrants.length);
    expect(debrief.gap.length).toBeGreaterThan(0);
    expect(debrief.findings.length).toBeLessThanOrEqual(4);
  });

  it('tells a wrecked ship it was wrecked, and what did it, first', () => {
    // Find a race in which somebody was wrecked. Not the first of a season, as a rule: the rivals buy for
    // pace before they buy guns, so a season is looked through until one turns up.
    for (let seed = 1; seed < 6; seed += 1) {
      let season = raceSeason(seed, 'racer');
      while (!season.over) {
        const result = playRound(season);
        season = result.season;
        const wrecked = result.pacing === undefined && result.solo === undefined ? result.race.reports.find((r) => r.wrecks > 0) : undefined;
        if (wrecked === undefined) continue;
        const debrief = debriefOf(result.race, wrecked.ship, result.entrants.map((e) => e.name));
        expect(debrief.findings[0]?.tone).toBe('bad');
        expect(debrief.findings.some((f) => /wrecked/i.test(f.title))).toBe(true);
        return;
      }
    }
    throw new Error('no wreck in five seasons: the test has nothing to look at');
  });

  it('gives every ability a line, and says so when one never fired', () => {
    const season = raceSeason(3, 'allrounder');
    const result = playRound(season, ARENA);
    result.entrants.forEach((entrant, ship) => {
      const lines = debriefOf(result.race, ship, result.entrants.map((e) => e.name)).parts;
      expect(lines).toHaveLength(result.race.stats[ship]?.abilities.length ?? 0);
      for (const line of lines) {
        if ((result.race.reports[ship]?.uses[lines.indexOf(line)] ?? 0) === 0) {
          expect(line.idle).toBe(true);
          expect(line.text).toMatch(/never fired/i);
        }
      }
      expect(entrant.id.length).toBeGreaterThan(0);
    });
  });
});

describe('a sprint', () => {
  it('is nine races, one dash and one cut — three out after race six, seven to the end — and ends with a champion, by the same rules', () => {
    for (const seed of [1000, 8919, 16838]) {
      let season = newSeason(seed, { style: 'allrounder', length: 'sprint' });
      let dashes = 0;
      const outAfter = new Map<number, number>();
      while (!season.over) {
        const before = activeRacers(season).length;
        const played = playRound(season, undefined, false, { film: false });
        if (played.season.round > season.round && dashDue(season)) dashes += 1;
        season = played.season;
        const gone = before - activeRacers(season).length;
        if (gone > 0) outAfter.set(season.round, gone);
      }
      expect(season.round, `seed ${seed}`).toBe(9);
      expect([...outAfter.entries()], `seed ${seed}`).toEqual([[6, 3]]);
      expect(activeRacers(season)).toHaveLength(7);
      expect(championOf(season)).toBeDefined();
      expect(standings(season)[0]?.id).toBe(championOf(season)?.id);
      // Every racer still in has flown every race; the three cut flew six.
      for (const racer of season.racers) expect(racer.places).toHaveLength(racer.out ? 6 : 9);
      expect(dashes).toBeLessThanOrEqual(1);
    }
  });
});
