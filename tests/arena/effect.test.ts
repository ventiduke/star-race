import { describe as group, expect, it } from 'vitest';
import { AUGMENTS, HULL_AUGMENTS } from '../../src/arena/sim/augments';
import { setLevel, setsOf, statsOf } from '../../src/arena/sim/build';
import {
  augmentFacts,
  augmentText,
  describe,
  describeText,
  hullText,
  partFacts,
  PHRASE,
  SAID_ORDER,
  setSteps,
  setText,
} from '../../src/arena/sim/describe';
import { BARE, COMBINE, EFFECT_KEYS, effectAt, foldEffects, type Effect, type EffectKey } from '../../src/arena/sim/effect';
import { HULL_IDS } from '../../src/arena/sim/hulls';
import { FACTIONS, PARTS } from '../../src/arena/sim/parts';
import { FACTION_SETS, HIT_GAIN, HIT_SLOW, HIT_SLOW_TIME, HULL_TRAITS, SET_SIZES } from '../../src/arena/sim/tuning';

// One schema for what anything gives (effect.ts), one table of how it combines, one fold, and one
// writer of words (describe.ts). These hold the framework to its promises: the table is total, the
// fold does what the table says, and nothing that gives carries a sentence of its own — every card,
// set line, augment and hull is written from its numbers, and says every one of them.

const durations = EFFECT_KEYS.filter((key) => COMBINE[key].how === 'with');

/** Whether the words show this number, in whichever way its phrase writes it. */
function shows(key: EffectKey, value: number | boolean, text: string): boolean {
  if (typeof value === 'boolean') return true;
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  const ways = [String(value), pct(value), `×${value}`];
  if (key === 'steady') ways.push(pct(1 - value), value === 0 ? 'never' : '');
  if (key === 'debris' && value === 0) ways.push('nothing');
  if (key === 'stall' && value === 0.5) ways.push('half');
  if (key === 'regen' && value === 2) ways.push('twice');
  if (key === 'rerolls' && value === 1) ways.push('first reroll ');
  // A hoard is a share for every credit, said for every ten; a climb, a credit for every so many places; a chain, how fast.
  if (key === 'hoard') ways.push(`${Math.round(value * 1000)}% top speed for every 10`, `${Math.round(value * 1000)}% speed per 10`);
  if (key === 'climb') ways.push(value === 1 ? 'every place' : `every ${Math.round(1 / value)} places`, value === 1 ? 'per place' : `per ${Math.round(1 / value)} places`);
  if (key === 'chain' && value === 1) ways.push('twice');
  if (key === 'brace' && value === 1) ways.push('first wreck');
  return ways.some((way) => way !== '' && text.toLowerCase().includes(way));
}

/** Every field of an effect is said, with its number — its duration with it. */
function expectSaid(effect: Effect, text: string, what: string): void {
  for (const key of Object.keys(effect) as EffectKey[]) {
    const value = effect[key];
    if (value === undefined || value === false) continue;
    expect(shows(key, value, text), `${what}: ${key} = ${String(value)} in "${text}"`).toBe(true);
  }
}

group('the combining table', () => {
  it('is total over the fields of an Effect, and a bare ship has a value for every one', () => {
    expect([...EFFECT_KEYS].sort()).toEqual(Object.keys(BARE).sort());
    for (const key of EFFECT_KEYS) expect(['add', 'mul', 'min', 'max', 'or', 'strongest', 'with']).toContain(COMBINE[key].how);
  });

  it('pairs every strength with a duration that points back at it', () => {
    for (const key of EFFECT_KEYS) {
      const rule = COMBINE[key];
      if (rule.how === 'strongest') expect(COMBINE[rule.with]).toEqual({ how: 'with', of: key });
      if (rule.how === 'with') expect(COMBINE[rule.of]).toEqual({ how: 'strongest', with: key });
    }
  });

  it('folds each field by its rule', () => {
    const t = foldEffects([
      { speed: 5, stall: 0.5, steady: 0.5, jam: 0.2, primed: false, surge: 0.1, surgeTime: 4 },
      { speed: 7, stall: 0.5, steady: 0.8, jam: 0.4, primed: true, surge: 0.2, surgeTime: 1 },
      { surge: 0.15, surgeTime: 9 },
    ]);
    expect(t.speed).toBe(12); // add
    expect(t.stall).toBe(0.25); // mul
    expect(t.steady).toBe(0.5); // min
    expect(t.jam).toBe(0.4); // max
    expect(t.primed).toBe(true); // or
    // The strongest strength, with its own duration: not the longest one.
    expect(t.surge).toBe(0.2);
    expect(t.surgeTime).toBe(1);
    // And nothing given is a bare ship.
    expect(foldEffects([])).toEqual(BARE);
  });

  it('is what a ship adds up to: parts, sets and augments folded together', () => {
    const parts = [
      { id: 'ion-thruster', copies: 1 },
      { id: 'winglets', copies: 4 },
      { id: 'tow-scoop', copies: 1 },
      { id: 'torque-coil', copies: 1 },
    ];
    const ship = statsOf(parts, ['hull-needle', 'slipstreamer']);
    // Tow Scoop, the Drift two-piece (Tow Scoop and Torque Coil), the Needle hull, Slipstreamer: one rule, add.
    expect(ship.scoop).toBe(1 + (FACTION_SETS.drift[0].scoop ?? 0) + HULL_TRAITS.needle.gives.scoop + 1);
    expect(ship.speed).toBe(15);
    expect(ship.grip).toBe(24);
  });
});

group('describe', () => {
  it('has words for every field that is said, and says a duration with its strength', () => {
    expect([...SAID_ORDER, ...durations].sort()).toEqual([...EFFECT_KEYS].sort());
    for (const key of SAID_ORDER) expect(typeof PHRASE[key]).toBe('function');
    expect(describe({ surge: 0.1, surgeTime: 2 })).toHaveLength(1);
    expect(describeText({ surge: 0.1, surgeTime: 2 })).toContain('2s');
  });

  it('writes every part, at every star, from its numbers: a fact a field and every number in it', () => {
    for (const part of PARTS) {
      expect(part as object, part.id).not.toHaveProperty('blurb');
      for (const star of [1, 2, 3] as const) {
        const effect = effectAt(part.gives, star);
        const facts = partFacts(part, star);
        expectSaid(effect, facts.map((fact) => fact.long).join(' | '), `${part.id} ★${star}`);
        expectSaid(effect, facts.map((fact) => (fact.stat === undefined ? fact.short : `+${fact.value ?? ''}`)).join(' | '), `${part.id} ★${star} card`);
        if (part.ability !== undefined) {
          const power = part.ability.power[star - 1] as number;
          expect(facts.some((fact) => fact.key === 'ability' && fact.long.includes(String(power)))).toBe(true);
          expect(facts.some((fact) => fact.key === 'ability' && fact.long.includes(`${part.ability?.charge}s`))).toBe(true);
        }
      }
    }
  });

  it('says on every weapon what a hit to the hull does besides damage, from the numbers the race uses', () => {
    // A hit that reaches the hull slows its target and speeds its shooter (race.ts `hurt`): most of what a
    // weapon is worth since 2026-12-15, and no card said it.
    const pct = (v: number): number => Math.round(v * 100);
    for (const part of PARTS.filter((p) => p.cls === 'arms')) {
      for (const star of [1, 2, 3] as const) {
        const said = partFacts(part, star).map((fact) => `${fact.long} | ${fact.short}`).join(' | ');
        expect(said, part.id).toContain(`slows its target ${pct(HIT_SLOW)}% and speeds your ship ${pct(HIT_GAIN)}%, for ${HIT_SLOW_TIME}s`);
        expect(said, part.id).toContain(`Hull hit: it −${pct(HIT_SLOW)}%, you +${pct(HIT_GAIN)}% for ${HIT_SLOW_TIME}s`);
      }
    }
    for (const part of PARTS.filter((p) => p.cls !== 'arms')) expect(partFacts(part, 1).some((fact) => fact.short.startsWith('Hull hit')), part.id).toBe(false);
  });

  it('writes every set level from its numbers, with no sentence of its own', () => {
    for (const faction of FACTIONS) {
      expect(FACTION_SETS[faction]).toHaveLength(SET_SIZES.length);
      FACTION_SETS[faction].forEach((level, k) => {
        for (const key of Object.keys(level)) expect(EFFECT_KEYS, `${faction} ${k + 1}: ${key}`).toContain(key);
        expectSaid(level, setText(faction, k + 1), `${faction} ${k + 1}`);
      });
      expect(setSteps(faction).map((step) => step.size)).toEqual([...SET_SIZES]);
    }
  });

  it('writes every augment and every hull from its numbers', () => {
    for (const augment of [...AUGMENTS, ...HULL_AUGMENTS]) {
      expect(augment as object, augment.id).not.toHaveProperty('blurb');
      const text = augmentText(augment);
      expect(augmentFacts(augment).length, augment.id).toBeGreaterThan(0);
      if (augment.gives !== undefined) expectSaid(augment.gives, text, augment.id);
      if (augment.credits !== undefined) expect(text).toContain(String(augment.credits));
    }
    for (const hull of HULL_IDS) {
      expect(Object.keys(HULL_TRAITS[hull]).sort()).toEqual(['gives', 'name']);
      expectSaid(HULL_TRAITS[hull].gives, hullText(hull), hull);
    }
  });

  it('follows a number when it changes: the words are made, not kept', () => {
    expect(describeText({ speed: 18 })).toBe('+18 Speed.');
    expect(describeText({ speed: 19 })).toBe('+19 Speed.');
    expect(describeText({ steady: 0.5 })).toBe('Runs wide 50% less.');
    expect(describeText({ steady: 0 })).toBe('Your ship never runs wide.');
  });
});

group('sets', () => {
  it('reach as many levels as there are set sizes, read off the one table', () => {
    expect(setLevel(0)).toEqual({ level: 0, toNext: SET_SIZES[0] });
    SET_SIZES.forEach((size, k) => {
      expect(setLevel(size).level).toBe(k + 1);
      expect(setLevel(size - 1).level).toBe(k);
    });
    expect(setLevel(SET_SIZES[SET_SIZES.length - 1] as number).toNext).toBe(0);
    expect(setsOf([]).leagues.map((set) => set.key)).toEqual([...FACTIONS]);
  });
});

group('money is paid where it is itemised', () => {
  it('salvage comes only from parts, and income, interest and free rerolls only from augments', () => {
    const has = (effect: Effect, keys: readonly EffectKey[]): EffectKey[] => keys.filter((key) => effect[key] !== undefined);
    const fromAugments: EffectKey[] = ['income', 'interest', 'rerolls'];
    for (const faction of FACTIONS) for (const level of FACTION_SETS[faction]) expect(has(level, ['salvage', ...fromAugments]), faction).toEqual([]);
    for (const hull of HULL_IDS) expect(has(HULL_TRAITS[hull].gives, ['salvage', ...fromAugments]), hull).toEqual([]);
    for (const part of PARTS) expect(has(part.gives as Effect, fromAugments), part.id).toEqual([]);
    for (const augment of AUGMENTS) expect(has((augment.gives ?? {}) as Effect, ['salvage']), augment.id).toEqual([]);
  });
});
