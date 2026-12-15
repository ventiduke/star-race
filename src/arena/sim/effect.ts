// What anything gives a ship: one schema, one table of how it combines, one fold.
//
// A part (at each of its stars), a faction's set at each level, an augment and
// a hull all give in the same terms: an `Effect`, a handful of named numbers
// and switches. Each field says once, in `COMBINE`, how it meets the same field
// from somewhere else — stats add, a multiplier multiplies, a chance takes the
// best, a switch stays on, and a strength travels with its duration — and
// `foldEffects` is the only place that rule is applied. So a part may give what
// a set gives and an augment may give what a part gives: there is no wall
// between them but the data — except money. What pays credits is paid where
// it is itemised: `salvage` from parts (`statsOf`), `income`, `interest` and
// `rerolls` from augments (`perksOf`, `payoutFor`). A set or a hull that gave
// one would be described and never paid; `tests/arena/effect.test.ts` holds
// the tables to that. `describe.ts` writes every card, chip and set line
// from the same fields, so the words cannot say something the numbers do not.
//
// The names are the ship's: `ShipStats` (build.ts) reads them straight off.

import { BASE_HULL } from './tuning';

/** Everything a part, a set level, an augment or a hull can give. Every field is optional: absent gives nothing. */
export interface Effect {
  readonly speed?: number;
  readonly accel?: number;
  readonly grip?: number;
  readonly hull?: number;
  readonly shield?: number;
  readonly reactor?: number;
  /** Extra braking, as a share. */
  readonly brake?: number;
  /** What the chance of running wide is multiplied by. 0 is never. */
  readonly steady?: number;
  /** Share of weapon damage thrown back at whoever fired it. */
  readonly reflect?: number;
  /** How much stronger the tow is, as a share; it reaches further with it. */
  readonly scoop?: number;
  /** Chance a laser or missile aimed at it misses. */
  readonly jam?: number;
  /** Credits after every race, from what the ship carries. */
  readonly salvage?: number;
  /** Chance that it finds a way through a debris field without touching it. */
  readonly thread?: number;
  /** Chance that enemy fire of any kind misses it. */
  readonly dodge?: number;
  /** What an outing's gifts are multiplied by. */
  readonly keen?: number;
  /** Its racer is shown where every rival means to go, and may pay to have the race simulated. */
  readonly scout?: boolean;
  /** Weapon damage and reach, as shares on top. */
  readonly damage?: number;
  readonly range?: number;
  /** What a wreck's stall is multiplied by. */
  readonly stall?: number;
  /** Abilities start the race charged. */
  readonly primed?: boolean;
  /** Top speed after any ability fires, as a share, and for how many seconds. */
  readonly surge?: number;
  readonly surgeTime?: number;
  /** Abilities charge this much faster, as a share. */
  readonly hasten?: number;
  /** How much a weapon hit slows its target, as a share, and for how many seconds. */
  readonly scorch?: number;
  readonly scorchTime?: number;
  /** What shield regeneration is multiplied by. */
  readonly regen?: number;
  /** Pace, as a share, while any shield is up. */
  readonly shieldPace?: number;
  /** Top speed after passing a ship, as a share, and for how many seconds. */
  readonly sling?: number;
  readonly slingTime?: number;
  /** What debris damage is multiplied by. */
  readonly debris?: number;
  /** Credits after every race, from a perk rather than anything aboard. */
  readonly income?: number;
  /** How much more interest a race can pay at most. */
  readonly interest?: number;
  /** Free rerolls in every shop. */
  readonly rerolls?: number;
}

export type EffectKey = keyof Effect;

/** Every field, with nothing left out: what a fold adds up to. */
export type Totals = { -readonly [K in EffectKey]-?: NonNullable<Effect[K]> };

/**
 * How a field meets the same field from elsewhere.
 *
 * - `add`, `mul`, `min`, `max`: what the words say.
 * - `or`: a switch; on if anything turns it on.
 * - `strongest`: a strength with its duration (`with`): the strongest strength
 *   wins, and brings its own duration — two short surges do not make a long one.
 * - `with`: the duration of a `strongest`; never combined on its own.
 */
export type Rule =
  | { readonly how: 'add' | 'mul' | 'min' | 'max' | 'or' }
  | { readonly how: 'strongest'; readonly with: EffectKey }
  | { readonly how: 'with'; readonly of: EffectKey };

const add = { how: 'add' } as const;
const mul = { how: 'mul' } as const;
const min = { how: 'min' } as const;
const max = { how: 'max' } as const;
const or = { how: 'or' } as const;

/** The whole table: every field of `Effect`, and how it combines. Total by type — a field with no rule does not compile. */
export const COMBINE = {
  speed: add,
  accel: add,
  grip: add,
  hull: add,
  shield: add,
  reactor: add,
  brake: add,
  steady: min,
  reflect: max,
  scoop: add,
  jam: max,
  salvage: add,
  thread: max,
  dodge: max,
  keen: max,
  scout: or,
  damage: add,
  range: add,
  stall: mul,
  primed: or,
  surge: { how: 'strongest', with: 'surgeTime' },
  surgeTime: { how: 'with', of: 'surge' },
  hasten: add,
  scorch: { how: 'strongest', with: 'scorchTime' },
  scorchTime: { how: 'with', of: 'scorch' },
  regen: mul,
  shieldPace: add,
  sling: { how: 'strongest', with: 'slingTime' },
  slingTime: { how: 'with', of: 'sling' },
  debris: mul,
  income: add,
  interest: add,
  rerolls: add,
} as const satisfies { readonly [K in EffectKey]: Rule };

/** A bare ship: what a fold starts from. A multiplier starts at one, a chance at none, the hull at its base. */
export const BARE: Readonly<Totals> = {
  speed: 0,
  accel: 0,
  grip: 0,
  hull: BASE_HULL,
  shield: 0,
  reactor: 0,
  brake: 0,
  steady: 1,
  reflect: 0,
  scoop: 0,
  jam: 0,
  salvage: 0,
  thread: 0,
  dodge: 0,
  keen: 1,
  scout: false,
  damage: 0,
  range: 0,
  stall: 1,
  primed: false,
  surge: 0,
  surgeTime: 0,
  hasten: 0,
  scorch: 0,
  scorchTime: 0,
  regen: 1,
  shieldPace: 0,
  sling: 0,
  slingTime: 0,
  debris: 1,
  income: 0,
  interest: 0,
  rerolls: 0,
};

export const EFFECT_KEYS = Object.keys(COMBINE) as readonly EffectKey[];

/**
 * Everything a list of effects adds up to, by `COMBINE`, in the order given.
 * The order is kept because a sum of fractions depends on it in the last bit:
 * the ship's own parts first, slot by slot, then its sets, then its augments.
 */
export function foldEffects(effects: readonly Effect[]): Totals {
  const total: Record<EffectKey, number | boolean> = { ...BARE };
  for (const effect of effects) {
    for (const key of Object.keys(effect) as EffectKey[]) {
      const value = effect[key];
      if (value === undefined) continue;
      const rule: Rule = COMBINE[key];
      const now = total[key];
      switch (rule.how) {
        case 'add':
          total[key] = (now as number) + (value as number);
          break;
        case 'mul':
          total[key] = (now as number) * (value as number);
          break;
        case 'min':
          total[key] = Math.min(now as number, value as number);
          break;
        case 'max':
          total[key] = Math.max(now as number, value as number);
          break;
        case 'or':
          total[key] = (now as boolean) || (value as boolean);
          break;
        case 'strongest':
          if ((value as number) > (now as number)) {
            total[key] = value;
            total[rule.with] = (effect[rule.with] as number | undefined) ?? 0;
          }
          break;
        case 'with':
          // Taken with its strength, above.
          break;
      }
    }
  }
  return total as Totals;
}

/** A value at one, two and three stars. */
export type ByStar<T = number> = readonly [T, T, T];

/** What a part gives, star by star: each field it gives, as its value at one, two and three stars. */
export type PartEffect = { readonly [K in EffectKey]?: ByStar<NonNullable<Effect[K]>> };

const AT = new WeakMap<PartEffect, readonly Effect[]>();

/** What a part gives at a star, as one `Effect`. Kept, since a part's numbers never change. */
export function effectAt(gives: PartEffect, stars: 1 | 2 | 3): Effect {
  let all = AT.get(gives);
  if (all === undefined) {
    all = ([0, 1, 2] as const).map((k) => {
      const effect: Record<string, number | boolean> = {};
      for (const key of Object.keys(gives) as EffectKey[]) {
        const values = gives[key];
        if (values !== undefined) effect[key] = values[k] as number | boolean;
      }
      return effect as Effect;
    });
    AT.set(gives, all);
  }
  return all[stars - 1] as Effect;
}
