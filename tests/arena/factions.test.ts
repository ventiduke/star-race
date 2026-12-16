import { describe, expect, it } from 'vitest';
import { setsOf, statsOf, type Owned } from '../../src/arena/sim/build';
import { ARENA } from '../../src/arena/sim/circuit';
import { CLASSES, FACTIONS, PARTS, partById } from '../../src/arena/sim/parts';
import { FLAG, runRace, type Entrant, type Race } from '../../src/arena/sim/race';
import { FACTION_SETS, LANES, ROAD_HALF_WIDTH } from '../../src/arena/sim/tuning';

/**
 * A faction is the second thing a part is, and its whole point is that its
 * bonus ties different kinds of part together. So what is pinned here is the
 * grid — one part in every square — and that each bonus really does the thing
 * across parts that it says it does, in a race.
 */

const own = (...ids: string[]): Owned[] => ids.map((id) => ({ id, copies: 3 }));
const ship = (name: string, parts: Owned[], augments: string[] = []): Entrant => ({
  id: name,
  name,
  parts,
  augments,
});
const SEEDS = [3, 17, 101, 2024, 9001, 12, 77, 404];

/** True if any ship named `who` ever carried `flag` in the race. */
const everFlagged = (race: Race, who: number, flag: number): boolean =>
  race.frames.some((frame) => ((frame[who]?.flags ?? 0) & flag) !== 0);

describe('the grid', () => {
  it('has exactly one part for every class in every faction', () => {
    for (const cls of CLASSES) {
      for (const faction of FACTIONS) {
        expect(PARTS.filter((part) => part.cls === cls && part.faction === faction)).toHaveLength(1);
      }
    }
  });

  it('counts a faction the way it counts a class: each part once', () => {
    const { leagues } = setsOf([
      { id: 'afterburner', copies: 9 },
      { id: 'pulse-laser', copies: 3 },
    ]);
    const helix = leagues.find((league) => league.key === 'helix');
    expect(helix?.count).toBe(2);
    expect(helix?.level).toBe(1);
    expect(leagues.find((league) => league.key === 'forge')?.level).toBe(0);
  });

  it('pays a faction at two and at four, and the four replaces the two', () => {
    const two = statsOf(own('afterburner', 'pulse-laser'));
    expect(two.surge).toBe(FACTION_SETS.helix[0].surge);
    expect(two.hasten).toBe(FACTION_SETS.helix[0].hasten);
    expect(FACTION_SETS.helix[0].hasten).toBeLessThan(FACTION_SETS.helix[1].hasten ?? 0);
    const four = statsOf(own('afterburner', 'pulse-laser', 'gyro', 'capacitor'));
    expect(four.surge).toBe(FACTION_SETS.helix[1].surge);
    expect(four.hasten).toBe(FACTION_SETS.helix[1].hasten);
  });

  it('gives a ship with no faction set none of the faction rules', () => {
    const stats = statsOf(own('ion-thruster', 'torque-coil', 'afterburner', 'fusion-drive'));
    expect([stats.surge, stats.scorch, stats.sling, stats.shieldPace]).toEqual([0, 0, 0, 0]);
    expect(stats.regen).toBe(1);
  });
});

describe('what each faction does, in a race', () => {
  it('Helix: an ability firing is a surge of speed', () => {
    // Two Helix parts, one of them an ability that fires with nobody about.
    const race = runRace(ARENA, [ship('helix', own('afterburner', 'capacitor'))], 5);
    expect(race.reports[0]?.uses[0]).toBeGreaterThan(0);
    expect(everFlagged(race, 0, FLAG.surge)).toBe(true);
    // And without the set, no surge at all.
    const plain = runRace(ARENA, [ship('plain', own('afterburner'))], 5);
    expect(everFlagged(plain, 0, FLAG.surge)).toBe(false);
  });

  it('Helix: makes a ship with abilities quicker than the same ship without the set', () => {
    // The emblem is the cleanest way to add a set and nothing else.
    const time = (augments: string[]): number =>
      SEEDS.reduce(
        (sum, seed) =>
          sum + (runRace(ARENA, [ship('a', own('afterburner'), augments)], seed).reports[0]?.time ?? 0),
        0,
      );
    expect(time(['emblem-helix'])).toBeLessThan(time([]));
  });

  it('Forge: a weapon that lands slows what it landed on', () => {
    const guns = [{ id: 'missile-rack', copies: 9 }, { id: 'air-brake', copies: 3 }, { id: 'torque-coil', copies: 3 }];
    let slowed = false;
    for (const seed of SEEDS) {
      const race = runRace(ARENA, [ship('target', own('torque-coil', 'hull-plating')), ship('forge', guns)], seed, { grid: [0, 1] });
      if (everFlagged(race, 0, FLAG.slowed)) slowed = true;
      // The one doing the slowing is never slowed by its own rule.
      expect(everFlagged(race, 1, FLAG.slowed)).toBe(false);
    }
    expect(slowed).toBe(true);
  });

  it('Aegis: shields grow back faster, and a shield up is pace', () => {
    const two = statsOf(own('shield-cell', 'ion-thruster'));
    expect(two.regen).toBe(2);
    expect(two.shield).toBe((partById('shield-cell').gives.shield?.[0] ?? 0) + FACTION_SETS.aegis[0].shield);

    const four = own('shield-cell', 'ion-thruster', 'winglets', 'jammer');
    expect(statsOf(four).shieldPace).toBe(FACTION_SETS.aegis[1].shieldPace);
    // Same parts, one fewer of the faction: the three-part ship has no pace bonus.
    const time = (parts: Owned[], augments: string[] = []): number =>
      SEEDS.reduce((sum, seed) => sum + (runRace(ARENA, [ship('a', parts, augments)], seed).reports[0]?.time ?? 0), 0);
    const three = own('shield-cell', 'ion-thruster', 'winglets');
    expect(time(three, ['emblem-aegis'])).toBeLessThan(time(three));
  });

  it('Drift: a pass slings the ship that made it', () => {
    const fast = own('torque-coil', 'hull-plating', 'ground-effect');
    let slung = false;
    for (const seed of SEEDS) {
      // The quick ship starts behind and has to come through.
      const race = runRace(ARENA, [ship('slow', []), ship('drift', fast)], seed, { grid: [0, 1] });
      if ((race.reports[1]?.passes ?? 0) > 0) {
        expect(everFlagged(race, 1, FLAG.sling)).toBe(true);
        slung = true;
      }
    }
    expect(slung).toBe(true);
  });
});

describe('the road', () => {
  it('has a lane for every ship, all of them on it', () => {
    expect(new Set(LANES).size).toBe(LANES.length);
    for (const lane of LANES) expect(Math.abs(lane)).toBeLessThan(ROAD_HALF_WIDTH);
  });

  it('keeps ten ships in ten different lanes off the grid, two to a row', () => {
    const ten = Array.from({ length: 10 }, (_, i) => ship(`s${i}`, []));
    const race = runRace(ARENA, ten, 4);
    const grid = race.frames[0] ?? [];
    expect(new Set(grid.map((frame) => frame.off)).size).toBe(10);
    // Nobody starts on top of anybody else.
    expect(new Set(grid.map((frame) => frame.d.toFixed(2))).size).toBe(10);
    expect(LANES).toHaveLength(10);
  });
});
