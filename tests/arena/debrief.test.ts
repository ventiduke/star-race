import { describe, expect, it } from 'vitest';
import type { Owned } from '../../src/arena/sim/build';
import { ARENA } from '../../src/arena/sim/circuit';
import { debriefOf } from '../../src/arena/sim/debrief';
import { runRace, type Entrant } from '../../src/arena/sim/race';

/**
 * The debrief is the game's answer to "can you see what happened, and can you
 * tell what to change?". Whatever else it is, it may not say a thing that did
 * not happen, or keep quiet about the one thing a part was bought to do.
 */

const ship = (name: string, parts: readonly (readonly [string, number])[] = []): Entrant => ({
  id: name,
  name,
  parts: parts.map(([id, copies]): Owned => ({ id, copies })),
});

describe('what the debrief says', () => {
  it('credits a Jammer with the shots it threw off', () => {
    const jam = ship('Jam', [['jammer', 9], ['ion-thruster', 6]]);
    const gun = (name: string): Entrant => ship(name, [['pulse-laser', 6], ['ion-thruster', 3]]);
    let missed = 0;
    let said = 0;
    for (let seed = 1; seed <= 30; seed += 1) {
      const race = runRace(ARENA, [jam, gun('G1'), gun('G2'), gun('G3')], seed, { grid: [0, 1, 2, 3], film: false });
      if ((race.reports[0]?.evaded ?? 0) === 0) continue;
      missed += 1;
      const debrief = debriefOf(race, 0, ['Jam', 'G1', 'G2', 'G3']);
      const told = debrief.findings.some((finding) => /missed/i.test(finding.title));
      if (told) said += 1;
      // Only four findings are shown: it may be crowded out of a full list, and by nothing else.
      expect(told || debrief.findings.length === 4, `seed ${seed}`).toBe(true);
    }
    // The test has something to look at: a three-star Jammer ahead of three lasers is shot at and missed,
    // and most of the time there is room to say so. It was never said at all.
    expect(missed).toBeGreaterThan(10);
    expect(said).toBeGreaterThan(missed / 2);
  });

  it('credits an EMP with the damage it did, and not with ships that dodged it', () => {
    const dodger = ship('Dodge', [['evasion-plotter', 9], ['hull-plating', 9]]);
    const emp = ship('Emp', [['emp', 3], ['ion-thruster', 3]]);
    let fired = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const race = runRace(ARENA, [emp, dodger], seed, { grid: [1, 0], film: false });
      const landed = race.events.reduce(
        (sum, event) => sum + (event.kind === 'hit' && event.what === 'emp' && event.other === 0 ? event.amount : 0),
        0,
      );
      fired += race.reports[0]?.uses[0] ?? 0;
      expect(race.reports[0]?.worth[0] ?? 0, `seed ${seed}`).toBeCloseTo(landed, 6);
    }
    expect(fired).toBeGreaterThan(40);
  });

  it('does not call reactive armour a weapon', () => {
    // The armour throws back enough to wreck the ship shooting at it, and carries no weapon of its own.
    const armour = ship('Armour', [['reactive-armor', 9], ['hull-plating', 9], ['shield-cell', 9]]);
    const guns = ship('Guns', [['pulse-laser', 9], ['missile-rack', 9], ['torque-coil', 6]]);
    let seen = 0;
    for (let seed = 1; seed <= 60 && seen < 3; seed += 1) {
      const race = runRace(ARENA, [armour, guns], seed, { grid: [0, 1], film: false });
      if ((race.reports[0]?.wrecksCaused ?? 0) === 0) continue;
      seen += 1;
      const titles = debriefOf(race, 0, ['Armour', 'Guns']).findings.map((finding) => finding.title);
      expect(titles.some((title) => /weapons/i.test(title)), `seed ${seed}: ${titles.join(' | ')}`).toBe(false);
      expect(titles.some((title) => /armour .*wrecked/i.test(title)), `seed ${seed}: ${titles.join(' | ')}`).toBe(true);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('does not tell a ship that has a Gyro to fit one', () => {
    let seen = 0;
    for (let seed = 1; seed <= 80 && seen < 3; seed += 1) {
      const race = runRace(ARENA, [ship('a', [['gyro', 3]])], seed, { film: false });
      const wide = debriefOf(race, 0, ['a']).findings.find((finding) => /ran wide/i.test(finding.title));
      if (wide === undefined) continue;
      seen += 1;
      expect(wide.detail).not.toMatch(/a gyro at ★/i);
      expect(wide.detail).toMatch(/gyro/i);
    }
    expect(seen).toBeGreaterThan(0);
    // And a ship without one is still told.
    for (let seed = 1; seed <= 20; seed += 1) {
      const race = runRace(ARENA, [ship('a')], seed, { film: false });
      const wide = debriefOf(race, 0, ['a']).findings.find((finding) => /ran wide/i.test(finding.title));
      if (wide !== undefined) expect(wide.detail).toBe('A Gyro at ★: runs wide 50% less.');
    }
  });
});
