import { describe, expect, it } from 'vitest';
import { shopAs } from '../../src/arena/sim/bots';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import {
  chooseAugment,
  endStage,
  isHuman,
  newDash,
  newSeason,
  phaseOf,
  playerOf,
  playRound,
  rehearse,
  withPlayerGarage,
  type Phase,
  type Season,
} from '../../src/arena/sim/season';
import { PACING_LAPS, SEASON_SHAPES, type SeasonLength } from '../../src/arena/sim/tuning';

// The season as one table (`STAGES` in tuning.ts) and one question — what is it waiting on? —
// asked in one place, `phaseOf`. A whole season, walked from its first pacing lap to the end, must
// pass through exactly the phases the table says, in its order, each once where it is due.

/** What the table says a season that a person finishes is, phase by phase. */
function expected(length: SeasonLength = 'full'): Phase[] {
  const { stages } = SEASON_SHAPES[length];
  const phases: Phase[] = Array.from({ length: PACING_LAPS }, (): Phase => 'pacing');
  stages.forEach((stage, k) => {
    for (let race = 0; race < stage.races; race += 1) {
      if (race === stage.solo) phases.push('solo');
      phases.push('race');
    }
    // Every stage but the last ends in an augment, with the dash before it where the table has one.
    if (stage.dash) phases.push('dash');
    if (k < stages.length - 1) phases.push('augment');
  });
  phases.push('over');
  return phases;
}

/** A person in the seat who shops as a strong rival would, so that the walk usually reaches the final. */
function visit(season: Season): Season {
  const me = playerOf(season);
  return withPlayerGarage(season, shopAs(me.garage, 'racer', season.round, (season.seed ^ 0x51ed) >>> 0));
}

/** Walk a season with a person in the seat, doing what each phase asks; the phases seen, in order. */
function walk(seed: number, length: SeasonLength = 'full'): { phases: Phase[]; season: Season } {
  let season = newSeason(seed, { length });
  const phases: Phase[] = [];
  for (let guard = 0; guard < 80; guard += 1) {
    const phase = phaseOf(season);
    phases.push(phase);
    if (phase === 'over') break;
    if (phase === 'dash') {
      season = endStage(season, takesOf(finishDash(newDash(season)))).season;
    } else if (phase === 'augment') {
      season = chooseAugment(season, season.offer?.[0] as string);
    } else {
      const shopped = visit(season);
      // Only a race is rehearsed: nothing else is a race to run ten times.
      expect(rehearse(shopped, 0) !== undefined, `${phase} at round ${season.round}`).toBe(phase === 'race');
      const result = playRound(shopped, undefined, true, { film: false });
      expect(result.pacing !== undefined, `round ${season.round}`).toBe(phase === 'pacing');
      expect(result.solo !== undefined, `round ${season.round}`).toBe(phase === 'solo');
      season = result.season;
    }
  }
  return { phases, season };
}

describe('phaseOf', () => {
  it('walks a whole season through every phase, in the order the table gives, each once where it is due', () => {
    const want = expected();
    // Every phase there is appears in it.
    expect(new Set(want)).toEqual(new Set<Phase>(['pacing', 'race', 'solo', 'dash', 'augment', 'over']));
    let finished = 0;
    // 3 and 8 were seasons a person shopping as a racer lasted with six factions; since the balance pass of
    // 2026-12-15 the seasons it lasts include 72271 and 80190 (seasons 9 and 10), and the others see a cut.
    for (const seed of [7, 21, 1000, 8919, 16838, 3, 8, 72271, 80190]) {
      const { phases, season } = walk(seed);
      const me = playerOf(season);
      if (me.out) {
        // Cut: the walk is the table's up to the cut, and then over.
        expect(phases.slice(0, -1)).toEqual(want.slice(0, phases.length - 1));
        expect(phases[phases.length - 1]).toBe('over');
        continue;
      }
      expect(isHuman(me)).toBe(true);
      expect(phases).toEqual(want);
      finished += 1;
    }
    expect(finished).toBeGreaterThan(0);
    // Nine seasons, each race of each rehearsed ten times: slow on a busy machine, and nothing is wrong with that.
  }, 240_000);

  it('walks a sprint the same way: one dash, an augment at the end of each stage but the last, one cut', () => {
    const want = expected('sprint');
    expect(want.filter((phase) => phase === 'dash')).toHaveLength(1);
    expect(want.filter((phase) => phase === 'augment')).toHaveLength(2);
    expect(want.filter((phase) => phase === 'race')).toHaveLength(SEASON_SHAPES.sprint.rounds);
    let finished = 0;
    for (const seed of [7, 21, 1000, 3, 8]) {
      const { phases, season } = walk(seed, 'sprint');
      const me = playerOf(season);
      if (me.out) {
        expect(phases.slice(0, -1)).toEqual(want.slice(0, phases.length - 1));
        continue;
      }
      expect(phases).toEqual(want);
      finished += 1;
    }
    expect(finished).toBeGreaterThan(0);
  }, 240_000);

  it('says over, and playRound refuses, once the season has ended', () => {
    const season: Season = { ...newSeason(3), over: true };
    expect(phaseOf(season)).toBe('over');
    expect(() => playRound(season)).toThrow(/over/);
  });
});
