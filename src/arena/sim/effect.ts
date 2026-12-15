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
// it is itemised: `salvage`, `insure`, `bounty` and `climb` from parts
// (`statsOf`, `payoutFor`), `study` from parts and augments (`studied`),
// `income`, `interest` and `rerolls` from augments (`perksOf`, `payoutFor`),
// and the vault (`bank`, `bankBack`, `uncapped`) from whatever gives it — a
// Vault set, or the Strongroom. A set or a hull that gave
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

  // --- Since six factions and a six-piece set (2026-12-15) ---------------------
  /** Helix six: abilities charge this much faster again, as a share, while the ship surges. */
  readonly chain?: number;
  /** Forge six: its weapons go through shields to the hull. */
  readonly pierce?: boolean;
  /** Aegis six: a hit never gets through a shield that is up; what it cannot soak is lost. */
  readonly ward?: boolean;
  /** Drift six: towed through the corners as well as on the straights. */
  readonly slipstream?: boolean;
  /**
   * Tempo: momentum. Top speed, as a share, at full momentum. Momentum builds
   * over clean running and is lost to a wide, a wreck and, by half, a hit to the hull.
   */
  readonly tempo?: number;
  /** Momentum builds this much faster, as a share. */
  readonly build?: number;
  /** The share of momentum kept through a wide or a hit to the hull. */
  readonly keep?: number;
  /** The share of full momentum the race starts with. */
  readonly launch?: number;
  /** Wrecks a race that cost no momentum. */
  readonly brace?: number;
  /** Tempo six: the momentum a race ends with is where the next one starts. */
  readonly carry?: boolean;
  /** Vault: top speed, as a share, on the last lap. */
  readonly reserve?: number;
  /** Vault: top speed, as a share, for every credit held (in hand and in the vault) as the race starts. */
  readonly hoard?: number;
  /** Credits for every wreck the ship suffers, after the race. */
  readonly insure?: number;
  /** Credits for every wreck the ship causes, after the race. */
  readonly bounty?: number;
  /** Credits for every place gained from the grid, after the race (rounded down). */
  readonly climb?: number;
  /** Experience after every race. */
  readonly study?: number;
  /** Vault: credits of every race's pay put into the vault, until the final stage. */
  readonly bank?: number;
  /** Vault: what the vault pays back, as a multiple, when a stage ends. */
  readonly bankBack?: number;
  /** Vault six: interest has no cap. */
  readonly uncapped?: boolean;
  // --- Since twenty-three augments (2026-12-15) --------------------------------
  /** A wrecked ship restarts at full speed, not from a standstill. */
  readonly relaunch?: boolean;
  /** Top speed, as a share, while the ship is running in the back half of the field. */
  readonly chase?: number;
  // --- Since the balance pass (2026-12-15): a set that does something for any ship --------
  /** Helix: with no surge for `SPARK_EVERY` seconds, the ship surges anyway — an ability or none. */
  readonly spark?: boolean;
  /** Forge: a ship it passes is slowed as its weapon hits slow — armed or not. */
  readonly ram?: boolean;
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
  chain: max,
  pierce: or,
  ward: or,
  slipstream: or,
  tempo: add,
  build: add,
  keep: max,
  launch: max,
  brace: add,
  carry: or,
  reserve: add,
  hoard: add,
  insure: add,
  bounty: add,
  climb: add,
  study: add,
  bank: add,
  bankBack: max,
  uncapped: or,
  relaunch: or,
  chase: add,
  spark: or,
  ram: or,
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
  chain: 0,
  pierce: false,
  ward: false,
  slipstream: false,
  tempo: 0,
  build: 0,
  keep: 0,
  launch: 0,
  brace: 0,
  carry: false,
  reserve: 0,
  hoard: 0,
  insure: 0,
  bounty: 0,
  climb: 0,
  study: 0,
  bank: 0,
  bankBack: 1,
  uncapped: false,
  relaunch: false,
  chase: 0,
  spark: false,
  ram: false,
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
