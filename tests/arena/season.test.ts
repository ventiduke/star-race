import { describe, expect, it } from 'vitest';
import { shopAs, STYLES, type Style } from '../../src/arena/sim/bots';
import { ARENA } from '../../src/arena/sim/circuit';
import { debriefOf } from '../../src/arena/sim/debrief';
import { newGarage } from '../../src/arena/sim/garage';
import { partById } from '../../src/arena/sim/parts';
import {
  activeRacers,
  cutAfter,
  gridOf,
  newSeason,
  playerOf,
  playRound,
  standings,
  type Season,
} from '../../src/arena/sim/season';
import {
  CUT_AFTER,
  CUT_COUNT,
  FIELD,
  FINAL_WEIGHT,
  POINTS,
  ROUNDS,
} from '../../src/arena/sim/tuning';

/** A whole season with a bot in the player's seat, round by round. */
function play(seed: number, style: Style = 'allrounder'): { seasons: Season[]; results: ReturnType<typeof playRound>[] } {
  const seasons: Season[] = [newSeason(seed, style)];
  const results: ReturnType<typeof playRound>[] = [];
  while (!(seasons[seasons.length - 1] as Season).over) {
    const result = playRound(seasons[seasons.length - 1] as Season, ARENA);
    results.push(result);
    seasons.push(result.season);
  }
  return { seasons, results };
}

describe('a season', () => {
  it('opens with ten racers, the rivals already shopped and the player not', () => {
    const season = newSeason(11);
    expect(season.racers).toHaveLength(FIELD);
    expect(playerOf(season).garage.parts).toHaveLength(0);
    expect(season.racers.filter((r) => !r.isPlayer).some((r) => r.garage.parts.length > 0)).toBe(true);
  });

  it('is the same season for the same seed', () => {
    const a = play(77);
    const b = play(77);
    expect(b.seasons[b.seasons.length - 1]).toEqual(a.seasons[a.seasons.length - 1]);
    expect(b.results.map((r) => r.race.order)).toEqual(a.results.map((r) => r.race.order));
  });

  it('pays everyone who raced, and scores by place', () => {
    const season = newSeason(5, 'allrounder');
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

  it('cuts two racers after rounds four, six and eight, and nobody else', () => {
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

  it('does not cut anyone before race four', () => {
    expect(Math.min(...CUT_AFTER)).toBeGreaterThanOrEqual(4);
    const { results } = play(6);
    for (const result of results.slice(0, 3)) expect(result.cuts).toHaveLength(0);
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

  it('ends after the last race, or the moment the player is cut', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { seasons, results } = play(seed);
      const last = seasons[seasons.length - 1] as Season;
      const player = playerOf(last);
      expect(last.over).toBe(true);
      if (player.out) expect(results[results.length - 1]?.cuts).toContain('player');
      else expect(results).toHaveLength(ROUNDS);
    }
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
    const season = newSeason(21, 'allrounder');
    const result = playRound(season, ARENA);
    for (const racer of result.season.racers) {
      const was = season.racers.find((r) => r.id === racer.id);
      expect(racer.garage.rolls).toBeGreaterThan(was?.garage.rolls ?? 0);
    }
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

  it('puts one of each kind of rival on the grid: five classes, four factions', () => {
    const styles = newSeason(1).racers.map((r) => r.style).filter((style) => style !== undefined);
    expect(new Set(styles).size).toBe(FIELD - 1);
    for (const house of ['helix', 'forge', 'aegis', 'drift']) expect(styles).toContain(house);
  });

  it('has every rival buy something before the first race', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      for (const racer of newSeason(seed).racers) {
        if (!racer.isPlayer) expect(racer.garage.parts.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('the debrief', () => {
  it('says where the player finished and how far back', () => {
    const result = playRound(newSeason(3, 'allrounder'), ARENA);
    const me = result.entrants.findIndex((e) => e.id === 'player');
    const names = result.entrants.map((e) => e.name);
    const debrief = debriefOf(result.race, me, names);
    expect(debrief.place).toBe(result.race.reports[me]?.place);
    expect(debrief.of).toBe(result.entrants.length);
    expect(debrief.gap.length).toBeGreaterThan(0);
    expect(debrief.findings.length).toBeLessThanOrEqual(4);
  });

  it('tells a wrecked ship it was wrecked, and what did it, first', () => {
    // Find a race in which somebody was wrecked: they are common.
    for (let seed = 1; seed < 30; seed += 1) {
      const result = playRound(newSeason(seed, 'racer'), ARENA);
      const wrecked = result.race.reports.find((r) => r.wrecks > 0);
      if (wrecked === undefined) continue;
      const debrief = debriefOf(result.race, wrecked.ship, result.entrants.map((e) => e.name));
      expect(debrief.findings[0]?.tone).toBe('bad');
      expect(debrief.findings.some((f) => /wrecked/i.test(f.title))).toBe(true);
      return;
    }
    throw new Error('no wreck in thirty races: the test has nothing to look at');
  });

  it('gives every ability a line, and says so when one never fired', () => {
    const season = newSeason(3, 'allrounder');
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
