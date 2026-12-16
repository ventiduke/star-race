import { describe as group, expect, it } from 'vitest';
import { AUGMENTS } from '../../src/arena/sim/augments';
import { COMBINE } from '../../src/arena/sim/effect';
import { augmentFacts, augmentText } from '../../src/arena/sim/describe';

/**
 * What every augment that can be dealt is worth over a season, as measured:
 * `npm run arena:worth -- --season --seasons 160 --jobs 2`, 2026-12-15. The
 * seat (shopped for as A bit of everything) takes it at its first offer,
 * against the same season taking nothing then; places a race over the races
 * flown after it, in a field of ten, and one standard error.
 *
 * Pinned, not flown: a season of thirty arms is half an hour. An augment
 * added without being measured fails here, and so does a table in which one is
 * worth more than about twice the median — the bound every augment is held to.
 * When an augment is retuned, run the tool and restate it.
 */
const MEASURED: Readonly<Record<string, readonly [mean: number, se: number]>> = {
  'extra-bay': [0.71, 0.11],
  'launch-control': [0.69, 0.1],
  downforce: [0.68, 0.09],
  overtuned: [0.6, 0.1],
  'steady-hands': [0.6, 0.09],
  keystone: [0.55, 0.1],
  windfall: [0.52, 0.1],
  reinforced: [0.51, 0.08],
  'second-wind': [0.5, 0.08],
  slipstreamer: [0.5, 0.09],
  deflectors: [0.41, 0.08],
  sponsor: [0.38, 0.09],
  'emblem-drift': [0.38, 0.09],
  'emblem-aegis': [0.31, 0.09],
  overclock: [0.3, 0.07],
  'clean-air': [0.29, 0.09],
  scholar: [0.27, 0.08],
  dealer: [0.25, 0.07],
  cadence: [0.24, 0.08],
  'emblem-helix': [0.23, 0.09],
  'hot-restart': [0.23, 0.07],
  'supply-line': [0.21, 0.07],
  underdog: [0.17, 0.08],
  'emblem-forge': [0.06, 0.05],
  reserves: [0.02, 0.08],
  'emblem-tempo': [0, 0.06],
  banker: [-0.01, 0.02],
  'emblem-vault': [-0.05, 0.07],
  strongroom: [-0.07, 0.08],
};

/** About twice: a worth this many standard errors above twice the median still passes. */
const WITHIN = 1;

const median = (xs: readonly number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 === 1
    ? (sorted[Math.floor(mid)] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
};

group('what an augment is worth', () => {
  it('has been measured, every one that can be dealt, and nothing else', () => {
    expect(Object.keys(MEASURED).sort()).toEqual(
      AUGMENTS.map((augment) => augment.id).sort(),
    );
  });

  it('is never worth more than about twice the median augment', () => {
    const middle = median(Object.values(MEASURED).map(([mean]) => mean));
    expect(middle).toBeGreaterThan(0);
    for (const [id, [mean, se]] of Object.entries(MEASURED))
      expect(mean - WITHIN * se, id).toBeLessThanOrEqual(2 * middle);
  });
});

group('what an augment says', () => {
  it('says every field it gives, and every set it counts toward and copy it hands over', () => {
    for (const augment of AUGMENTS) {
      const facts = augmentFacts(augment);
      const said = new Set(facts.map((fact) => fact.key));
      for (const key of Object.keys(augment.gives ?? {}) as (keyof typeof COMBINE)[]) {
        // A duration is said with its strength, and the vault's pay-back with what goes into it.
        const rule = COMBINE[key] as { how: string };
        if (rule.how === 'with' || key === 'bankBack') continue;
        expect(said.has(key), `${augment.id}: ${key}`).toBe(true);
      }
      if (
        augment.emblem !== undefined ||
        augment.keystone !== undefined ||
        augment.reserves === true
      )
        expect(said.has('emblem'), augment.id).toBe(true);
      if (
        augment.supply === true ||
        augment.credits !== undefined ||
        augment.slot === true
      )
        expect(said.has('gift'), augment.id).toBe(true);
      // A sentence a fact, each with a full stop, and no number left unsaid as NaN or undefined.
      const text = augmentText(augment);
      expect(
        text.split('. ').length + (text.endsWith('.') ? 0 : 1),
        augment.id,
      ).toBeGreaterThanOrEqual(facts.length);
      expect(text, augment.id).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('puts the numbers of the eight newest in their words', () => {
    const say = (id: string): string =>
      augmentText(
        AUGMENTS.find((augment) => augment.id === id) as (typeof AUGMENTS)[number],
      );
    expect(say('keystone')).toContain('counts 2 more parts');
    expect(say('reserves')).toContain('bench');
    expect(say('supply-line')).toContain('now and at every stage end');
    expect(say('scholar')).toContain('+2 experience');
    expect(say('strongroom')).toContain('×2');
    expect(say('cadence')).toContain('+5%');
    expect(say('hot-restart')).toContain('full speed');
    expect(say('underdog')).toContain('+12%');
  });
});
