// What anything gives, in words — written from its numbers, every time.
//
// A part's card and its long form, a set's line at each level, an augment's
// card and a hull's rule are all written here, from the `Effect` that is the
// rule (effect.ts) and from the ability a part fires. Nothing that gives
// carries a sentence of its own, so the words cannot say one thing while the
// numbers do another: change a number and every place it is told changes with
// it. Each field is said in one place, `PHRASE`, in a long form (the garage,
// a set line, an augment) and a short one (a shop card, where five stand side
// by side and must be read at a glance).
//
// Pure: strings only. The page draws them.

import type { AugmentDef } from './augments';
import { COMBINE, effectAt, type Effect, type EffectKey } from './effect';
import { augmentGrant } from './grant';
import {
  CLASS_NAME,
  FACTION_NAME,
  STAT_NAME,
  type Ability,
  type AbilityId,
  type Faction,
  type PartDef,
  type StatKey,
} from './parts';
import {
  BOOST_ACCEL,
  BOOST_CLEAR,
  BOOST_SPEED,
  EMP_DRAIN,
  FACTION_SETS,
  HIT_GAIN,
  HIT_SLOW,
  HIT_SLOW_TIME,
  HOARD_MOST,
  HULL_TRAITS,
  MINE_TRIGGER,
  REPAIR_FROM,
  SALVAGE_PAY,
  SCOOP_REACH,
  SET_ADDS,
  SET_SIZES,
  SIM_COST,
  SIM_RACES,
  SPARK_EVERY,
  TEMPO_BUILD,
  TEMPO_HIT_KEEP,
} from './tuning';

/** The mark for a credit, wherever money is written. */
export const CREDIT = '◈';

/** One thing something gives, said two ways. */
export interface Fact {
  /** The field it is about; `ability` for what a part fires, `type` for what its type lets the ship do. */
  readonly key: EffectKey | 'ability' | 'type' | 'emblem' | 'gift';
  /** For a garage line, a set line or an augment: the whole of it. */
  readonly long: string;
  /** For a shop card: as few words as still carry every number. */
  readonly short: string;
  /** Set when the fact is one of the six stats: a card shows it as a chip, `+value Name`. */
  readonly stat?: StatKey;
  readonly value?: number;
}

const pct = (v: number): number => Math.round(v * 100);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const times = (v: number): string => (v === 2 ? 'twice' : `${v}×`);

/** A field said, from its value and the effect it is in (a strength reads its duration from beside it). */
type Phrase = (value: number, effect: Effect) => { readonly long: string; readonly short?: string };

/** The fields that are said: every one but a duration, which is said with its strength. */
export type SaidKey = { [K in EffectKey]: (typeof COMBINE)[K] extends { how: 'with' } ? never : K }[EffectKey];

const stat =
  (key: StatKey): Phrase =>
  (v) => ({ long: `+${v} ${STAT_NAME[key]}` });

/** How a salvage pick-up pays with an outing multiplied: the race rounds it, so say what it comes to. */
const salvageTimes = (keen: number): string => {
  const ratio = Math.round(SALVAGE_PAY * keen) / SALVAGE_PAY;
  return ratio === 2 ? 'double' : `×${ratio}`;
};

/**
 * Every field, said. Total over the fields that are said: a field added to
 * `Effect` without words here does not compile. The long form is lower case,
 * to sit in a list; `sentence` capitalises.
 */
export const PHRASE: { readonly [K in SaidKey]: Phrase } = {
  speed: stat('speed'),
  accel: stat('accel'),
  grip: stat('grip'),
  hull: stat('hull'),
  shield: stat('shield'),
  reactor: stat('reactor'),
  // A spark is said with the surge it brings: `fired or 6s idle`.
  surge: (v, e) =>
    e.spark === true
      ? {
          long: `firing any ability, or ${SPARK_EVERY}s without a surge: +${pct(v)}% top speed for ${e.surgeTime ?? 0}s`,
          short: `fired or ${SPARK_EVERY}s idle: +${pct(v)}% speed ${e.surgeTime ?? 0}s`,
        }
      : {
          long: `firing any ability: +${pct(v)}% top speed for ${e.surgeTime ?? 0}s`,
          short: `ability fired: +${pct(v)}% speed ${e.surgeTime ?? 0}s`,
        },
  scorch: (v, e) => ({ long: `weapon hits slow the target ${pct(v)}% for ${e.scorchTime ?? 0}s`, short: `hits slow ${pct(v)}% for ${e.scorchTime ?? 0}s` }),
  sling: (v, e) => ({ long: `passing a ship: +${pct(v)}% top speed for ${e.slingTime ?? 0}s`, short: `pass a ship: +${pct(v)}% speed ${e.slingTime ?? 0}s` }),
  regen: (v) => ({ long: `shields grow back ${times(v)} as fast`, short: `shield regen ×${v}` }),
  shieldPace: (v) => ({ long: `+${pct(v)}% pace while any shield is up`, short: `+${pct(v)}% pace while shielded` }),
  damage: (v) => ({ long: `weapons hit ${pct(v)}% harder`, short: `+${pct(v)}% weapon damage` }),
  range: (v) => ({ long: `weapons reach ${pct(v)}% further`, short: `+${pct(v)}% weapon reach` }),
  hasten: (v) => ({ long: `abilities charge ${pct(v)}% faster`, short: `charge ${pct(v)}% faster` }),
  primed: () => ({ long: 'abilities start the race charged', short: 'start charged' }),
  brake: (v) => ({ long: `brakes ${pct(v)}% harder` }),
  // An augment's line has only its name before it, so a rule that is the ship's own says whose it is.
  steady: (v) => ({ long: v === 0 ? 'your ship never runs wide' : `runs wide ${pct(1 - v)}% less` }),
  scoop: (v) => ({ long: `tow ${pct(v)}% stronger, reaching ${pct(v * SCOOP_REACH)}% further`, short: `tow +${pct(v)}%, reach +${pct(v * SCOOP_REACH)}%` }),
  reflect: (v) => ({ long: `throws back ${pct(v)}% of weapon damage` }),
  jam: (v) => ({ long: `${pct(v)}% of shots at it miss` }),
  dodge: (v) => ({ long: `${pct(v)}% of all enemy fire misses — mines and pulses too`, short: `${pct(v)}% of all enemy fire misses` }),
  thread: (v) => ({ long: `threads ${pct(v)}% of debris fields untouched`, short: `threads ${pct(v)}% of debris fields` }),
  keen: (v) => ({
    long: `outings give ×${v} — repairs, charge, the sling — and salvage pays ${salvageTimes(v)}`,
    short: `outings give ×${v} · salvage pays ${salvageTimes(v)}`,
  }),
  debris: (v) => ({ long: v === 0 ? 'debris fields do nothing to your ship' : `debris does ${pct(v)}% of its damage to your ship` }),
  stall: (v) => ({ long: v === 0.5 ? 'your wrecks last half as long' : `your wrecks last ${pct(v)}% as long` }),
  scout: () => ({
    long: `the Route screen shows where every rival is going, and can simulate the race: ${SIM_RACES} runs for ${CREDIT} ${SIM_COST}`,
    // What a simulation costs is on the button that runs one, and in the long form: a card has two lines for this.
    short: "shows rivals' roads · simulates the race",
  }),
  salvage: (v) => ({ long: `+${v} ${CREDIT} after every race` }),
  income: (v) => ({ long: `+${v} ${CREDIT} after every race` }),
  interest: (v) => ({ long: `interest can pay up to ${v} more a race` }),
  rerolls: (v) => ({ long: v === 1 ? 'the first reroll in every shop is free' : `the first ${v} rerolls in every shop are free` }),
  // --- The six-piece rules ---
  chain: (v) => ({ long: `while surging, abilities charge ${times(1 + v)} as fast`, short: `surging: charge ${times(1 + v)} as fast` }),
  pierce: () => ({ long: 'your weapons go through shields to the hull', short: 'weapons go through shields' }),
  ward: () => ({ long: 'while any shield is up, no hit reaches your hull', short: 'shield up: hull untouched' }),
  slipstream: () => ({ long: 'towed through corners as well as on straights', short: 'tow holds through corners' }),
  // --- Tempo ---
  tempo: (v) => ({
    long: `momentum: up to +${pct(v)}% top speed, built over ${TEMPO_BUILD}s of clean running; a wide or a wreck loses it, a hull hit takes ${pct(1 - TEMPO_HIT_KEEP)}% of it`,
    // The hit's share is said short too: a card leaves out no number its long form gives.
    short: `+${pct(v)}% speed, full momentum in ${TEMPO_BUILD}s; hull hit −${pct(1 - TEMPO_HIT_KEEP)}%`,
  }),
  build: (v) => ({ long: `momentum builds ${pct(v)}% faster`, short: `momentum builds ${pct(v)}% faster` }),
  keep: (v) => ({
    long: `keeps ${pct(v)}% of its momentum through a wide${v > TEMPO_HIT_KEEP ? ', and through a hull hit' : ''}`,
    short: `keeps ${pct(v)}% momentum when wide`,
  }),
  launch: (v) => ({ long: `starts every race with ${pct(v)}% of its momentum built`, short: `starts with ${pct(v)}% momentum` }),
  brace: (v) => ({
    long: v === 1 ? 'the first wreck of a race costs no momentum' : `the first ${v} wrecks of a race cost no momentum`,
    short: v === 1 ? 'first wreck keeps momentum' : `${v} wrecks keep momentum`,
  }),
  carry: () => ({ long: 'the momentum a race ends with starts the next', short: 'momentum carries to next race' }),
  // --- Vault ---
  reserve: (v) => ({ long: `+${pct(v)}% top speed on the last lap`, short: `+${pct(v)}% speed, last lap` }),
  hoard: (v) => ({
    long: `+${Math.round(v * 1000)}% top speed for every 10 ${CREDIT} you hold, in hand and in the vault (up to ${HOARD_MOST})`,
    short: `+${Math.round(v * 1000)}% speed per 10 ${CREDIT} held, to ${HOARD_MOST}`,
  }),
  insure: (v) => ({ long: `+${v} ${CREDIT} for every wreck you suffer`, short: `+${v} ${CREDIT} per wreck suffered` }),
  bounty: (v) => ({ long: `+${v} ${CREDIT} for every wreck you cause`, short: `+${v} ${CREDIT} per wreck caused` }),
  climb: (v) => {
    const every = Math.round(1 / v);
    const per = every === 1 ? 'every place' : `every ${every} places`;
    return { long: `+1 ${CREDIT} for ${per} gained from the grid`, short: `+1 ${CREDIT} per ${every === 1 ? 'place' : `${every} places`} gained` };
  },
  study: (v) => ({ long: `+${v} experience after every race`, short: `+${v} XP a race` }),
  bank: (v, e) => ({
    long: `${v} ${CREDIT} of every race's pay go into the vault, which pays back ×${e.bankBack ?? 1} at each stage end — not in the final stage, and not to a ship that is cut`,
    short: `vault ${v} ${CREDIT} a race, ×${e.bankBack ?? 1} at stage end`,
  }),
  // Said with `bank`, which it is the other half of.
  bankBack: () => ({ long: '' }),
  uncapped: () => ({ long: 'interest has no cap', short: 'interest uncapped' }),
  // --- Augments that are rules of the race ---
  relaunch: () => ({ long: 'after a wreck, your ship restarts at full speed', short: 'restarts from a wreck at full speed' }),
  chase: (v) => ({ long: `+${pct(v)}% top speed while in the back half of the field`, short: `+${pct(v)}% speed in the back half` }),
  // --- A set that works for any ship ---
  // Said with `surge`, which it is the other half of.
  spark: () => ({ long: '' }),
};

/** The order things are said in: the stats, then what makes a set itself, then the rest. */
export const SAID_ORDER = Object.keys(PHRASE) as readonly SaidKey[];

const STATS: ReadonlySet<string> = new Set<StatKey>(['speed', 'accel', 'grip', 'hull', 'shield', 'reactor']);

/** Everything an effect gives, one fact a field, in `SAID_ORDER`. A switch that is off, or a field that is absent, says nothing. */
export function describe(effect: Effect): Fact[] {
  const facts: Fact[] = [];
  for (const key of SAID_ORDER) {
    const value = effect[key];
    if (value === undefined || value === false) continue;
    const said = PHRASE[key](typeof value === 'number' ? value : 1, effect);
    // A field said with another says nothing of its own.
    if (said.long === '') continue;
    facts.push({
      key,
      long: said.long,
      short: capital(said.short ?? said.long),
      ...(STATS.has(key) ? { stat: key as StatKey, value: value as number } : {}),
    });
  }
  return facts;
}

/** Facts as one sentence a fact: capitalised, and a full stop after each. */
export const sentence = (facts: readonly Fact[]): string => facts.map((fact) => `${capital(fact.long)}.`).join(' ');

/** An effect as sentences. */
export const describeText = (effect: Effect): string => sentence(describe(effect));

// --- Abilities ----------------------------------------------------------------

/**
 * What each ability does, by its numbers: the long form, the short one, and
 * when it fires — the rule the race holds it to, which no number of the part's says.
 */
const ABILITY: Record<
  AbilityId,
  { readonly long: (p: number, a: Ability) => string; readonly short: (p: number, a: Ability) => string; readonly when: string }
> = {
  boost: {
    long: (p, a) => `${p}s burn of +${pct(BOOST_SPEED)}% top speed and +${pct(BOOST_ACCEL)}% acceleration every ${a.charge}s`,
    short: (p, a) => `Burns +${pct(BOOST_SPEED)}% speed ${p}s every ${a.charge}s`,
    when: `It burns on a straight it can take at ${pct(BOOST_CLEAR)}% of its top speed.`,
  },
  repair: {
    long: (p, a) => `${p} hull every ${a.charge}s`,
    short: (p, a) => `Mends ${p} hull every ${a.charge}s`,
    when: `It mends once the hull is down ${REPAIR_FROM === 0.5 ? 'half' : `${pct(REPAIR_FROM)}% of`} what it mends.`,
  },
  laser: {
    long: (p, a) => `${p} damage every ${a.charge}s · reach ${a.range ?? 0}`,
    short: (p, a) => `${p} damage every ${a.charge}s · reach ${a.range ?? 0}`,
    when: 'It shoots the nearest ship ahead within reach.',
  },
  missile: {
    long: (p, a) => `${p} damage every ${a.charge}s · reach ${a.range ?? 0}`,
    short: (p, a) => `${p} damage every ${a.charge}s · reach ${a.range ?? 0}`,
    when: 'It hits the nearest ship ahead within reach, down any road.',
  },
  mine: {
    long: (p, a) => `${p} damage every ${a.charge}s`,
    short: (p, a) => `Mine: ${p} damage every ${a.charge}s`,
    when: `It drops a mine when somebody is within ${MINE_TRIGGER} behind.`,
  },
  shock: {
    long: (p, a) => `${p} damage every ${a.charge}s · reach ${a.range ?? 0}; the ship it hits runs wide at its next tight corner`,
    short: (p, a) => `${p} dmg + forces a wide, every ${a.charge}s`,
    when: 'It shocks the nearest ship ahead within reach.',
  },
  emp: {
    long: (p, a) => `${p} damage to all nearby every ${a.charge}s · reach ${a.range ?? 0}`,
    short: (p, a) => `${p} damage to all within ${a.range ?? 0} every ${a.charge}s`,
    when: `It hits every ship within reach, empties their shields and takes ${pct(EMP_DRAIN)}% of their abilities' charge.`,
  },
};

/** What an ability does at a star. */
export function abilityFact(ability: Ability, star: 1 | 2 | 3): Fact {
  const power = ability.power[star - 1] as number;
  const said = ABILITY[ability.id];
  return { key: 'ability', long: said.long(power, ability), short: said.short(power, ability) };
}

/** When an ability fires, as a sentence. */
export const abilityWhen = (ability: Ability): string => ABILITY[ability.id].when;

// --- Parts ----------------------------------------------------------------------

/**
 * What a part does at a star: its stats, what it fires, whatever else it
 * gives, and — last, and of every one of them — what its type lets the ship do.
 */
export function partFacts(part: PartDef, star: 1 | 2 | 3): Fact[] {
  const facts = describe(effectAt(part.gives, star));
  const stats = facts.filter((fact) => fact.stat !== undefined);
  const rest = facts.filter((fact) => fact.stat === undefined);
  const ability = part.ability === undefined ? [] : [abilityFact(part.ability, star)];
  // Every weapon's hit does more than damage (race.ts `hurt`), and it is most of what a weapon is worth: said on each.
  if (part.cls === 'arms') {
    ability.push({
      key: 'ability',
      long: `a hit that reaches the hull slows its target ${pct(HIT_SLOW)}% and speeds your ship ${pct(HIT_GAIN)}%, for ${HIT_SLOW_TIME}s`,
      short: `Hull hit: it −${pct(HIT_SLOW)}%, you +${pct(HIT_GAIN)}% for ${HIT_SLOW_TIME}s`,
    });
  }
  const type: Fact[] =
    part.cls === 'nav'
      ? [{ key: 'type', long: `${CLASS_NAME.nav}: fitted, you choose your road at every fork`, short: 'Choose your road' }]
      : [];
  return [...stats, ...ability, ...rest, ...type];
}

/** A part at a star, as sentences: everything it does, and when what it fires fires. */
export function partText(part: PartDef, star: 1 | 2 | 3): string {
  const said = sentence(partFacts(part, star));
  return part.ability === undefined ? said : `${said} ${abilityWhen(part.ability)}`;
}

// --- Sets, augments and hulls ---------------------------------------------------

/**
 * What a faction's set gives at a level, from 1, as sentences. A level replaces
 * the one below it (`setEffects`), or comes on top of it (`SET_ADDS`): above the
 * first it says which.
 */
export const setText = (faction: Faction, level: number): string => {
  const said = describeText(FACTION_SETS[faction][level - 1] ?? {});
  const below = SET_SIZES[level - 2];
  if (below === undefined) return said;
  return SET_ADDS[level - 1] === true ? `${said} On top of the ${below}-piece bonus.` : `${said} In place of the ${below}-piece bonus.`;
};

/**
 * What a faction's set gives at a level, from 1, for a shop card: every fact
 * of the long form, each in its short form, in one run — and for a level that
 * comes on top of the one below, that first, as a size. A card has three or
 * four lines for it, under four others.
 */
export const setShort = (faction: Faction, level: number): string => {
  const said = describe(FACTION_SETS[faction][level - 1] ?? {})
    .map((fact) => fact.short)
    .join(' · ');
  const below = SET_SIZES[level - 2];
  return SET_ADDS[level - 1] === true && below !== undefined ? `${below}-set + ${said.charAt(0).toLowerCase()}${said.slice(1)}` : said;
};

/** Every level of a set: how many it takes, and what it gives, long and short. */
export const setSteps = (faction: Faction): readonly { readonly size: number; readonly text: string; readonly short: string }[] =>
  FACTION_SETS[faction].map((_, k) => ({ size: SET_SIZES[k] as number, text: setText(faction, k + 1), short: setShort(faction, k + 1) }));

/** What an augment does, as facts: what it gives, the set it counts toward, and what it hands over now. */
export function augmentFacts(augment: AugmentDef): Fact[] {
  const facts = augment.gives === undefined ? [] : describe(augment.gives);
  if (augment.emblem !== undefined) {
    const long = `counts as one more ${FACTION_NAME[augment.emblem]} part toward its set`;
    facts.push({ key: 'emblem', long, short: capital(long) });
  }
  if (augment.keystone !== undefined) {
    const long = `whichever set you hold most of counts ${augment.keystone === 1 ? 'one more part' : `${augment.keystone} more parts`}`;
    facts.push({ key: 'emblem', long, short: capital(long) });
  }
  if (augment.reserves === true) {
    const long = 'mods on the bench count toward their sets (their stats stay on the bench)';
    facts.push({ key: 'emblem', long, short: 'Bench mods count toward sets' });
  }
  if (augment.supply === true) {
    const long = 'a free copy of the mod nearest its next star, now and at every stage end';
    facts.push({ key: 'gift', long, short: capital(long) });
  }
  // What it hands over the moment it is taken, as the grant that hands it over says. A free reroll is
  // already said by what it gives every shop.
  for (const line of augmentGrant(augment)) {
    if (line.gives === 'credits') facts.push({ key: 'gift', long: `+${line.amount} ${CREDIT}, now`, short: `+${line.amount} ${CREDIT}, now` });
    if (line.gives === 'slot') {
      const long = line.amount === 1 ? 'one more slot, now, for nothing' : `${line.amount} more slots, now, for nothing`;
      facts.push({ key: 'gift', long, short: capital(long) });
    }
  }
  return facts;
}

/** What an augment does, as sentences: the line on its card. */
export const augmentText = (augment: AugmentDef): string => sentence(augmentFacts(augment));

/** A hull's rule, as sentences. */
export const hullText = (hull: keyof typeof HULL_TRAITS): string => describeText(HULL_TRAITS[hull].gives);
