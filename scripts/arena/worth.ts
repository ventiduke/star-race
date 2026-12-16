/**
 * What a thing is worth in a full field: each part, each next star, each step
 * of each set and each augment that changes the ship — in places a race and in
 * seconds a race, with standard errors.
 *
 * The method. A season is played as it would be. At a few points in it
 * (`at`: the races about to be flown, counted from 0) one rival is the
 * subject, a different one each time. The race it is about to fly is flown
 * `reps` times as it is, and `reps` times for each variant of the subject's
 * ship, **on the same dice, against the same field**; what is reported is the
 * difference. The subject's way round is planned again for each variant, as a
 * rival would plan it.
 *
 *   a part    a new one-star mod, as if the ship had one more slot — against
 *             the same ship given an *emblem* of that part's faction instead,
 *             so the set it may complete is in both and only the part differs.
 *             Tried only on ships that do not have it.
 *   a star    one more star on a mod the ship flies, against the ship as it is.
 *   a set     each step it has not reached — the two, two to four, four to
 *             six — as emblems enough to reach the step against emblems
 *             enough to reach the one below (or the ship as it is, where it
 *             stands there already). Said separately for ships that can
 *             use the bonus and ships that cannot (a Forge set with no
 *             weapon, a Helix set with no ability).
 *   an augment  taken, against not taken. Money augments are not here: what
 *             they are worth is a season, not a race.
 *
 * What it cannot say: a part is tried only where it is absent, so the common
 * cheap parts have few subjects and those are the weaker ships; and a place is
 * a smaller thing late, when four ships are left to gain it from.
 */

import { AUGMENTS } from '../../src/arena/sim/augments';
import { STYLES, type Style } from '../../src/arena/sim/bots';
import { statsOf, type Owned } from '../../src/arena/sim/build';
import { costOf } from '../../src/arena/sim/garage';
import { FACTIONS, PARTS, type Faction } from '../../src/arena/sim/parts';
import { runRace, type Entrant } from '../../src/arena/sim/race';
import {
  activeRacers,
  circuitOf,
  entrantOf,
  gridOf,
  newSeason,
  playerOf,
  playRound,
  soloDue,
  standings,
  stockBrains,
  type Brains,
  type Racer,
  type Season,
} from '../../src/arena/sim/season';
import { COPIES_FOR, KIT, SET_SIZES } from '../../src/arena/sim/tuning';
import { meanSe, paired, type Est } from './stats';

export interface WorthParams {
  /** How many times each race is flown for each variant. */
  readonly reps: number;
  /** The races (from 0) before which a subject is measured. */
  readonly at: readonly number[];
}

export const WORTH_DEFAULTS: WorthParams = { reps: 4, at: [1, 5, 9, 13] };

export interface WorthSample {
  readonly kind: 'part' | 'star' | 'set' | 'augment';
  /** A part or augment id; for a set, `faction:2`, `faction:4` or `faction:6`: the step to that size. */
  readonly id: string;
  readonly round: number;
  /** Places gained and seconds a race gained by having it: positive is better. */
  readonly places: number;
  readonly seconds: number;
  /** For a set: whether the ship has what the bonus acts on. */
  readonly usable?: boolean;
}

interface Flown {
  readonly place: number;
  readonly time: number;
}

export function worthSeason(seed: number, index: number, params: WorthParams): WorthSample[] {
  const samples: WorthSample[] = [];
  let season: Season = newSeason(seed, 'allrounder');
  while (!season.over) {
    if (season.pacing === 0 && !soloDue(season) && params.at.includes(season.round)) measureAt(season, index, params, samples);
    season = playRound(season, undefined, false, { film: false }).season;
  }
  return samples;
}

function measureAt(season: Season, index: number, params: WorthParams, samples: WorthSample[]): void {
  const { round } = season;
  const layout = circuitOf(season);
  const field = activeRacers(season);
  const rivals = field.filter((r) => !r.isPlayer);
  const subject = rivals[(index + round) % rivals.length] as Racer;
  const base: Entrant[] = field.map((r) => entrantOf(season, r, layout));
  const me = base.findIndex((e) => e.id === subject.id);
  const grid = gridOf(season).map((id) => base.findIndex((e) => e.id === id));

  const fly = (parts: readonly Owned[], augments: readonly string[]): Flown => {
    const changed: Racer = { ...subject, garage: { ...subject.garage, parts, augments } };
    const entrants = base.map((e, i) => (i === me ? entrantOf(season, changed, layout) : e));
    let place = 0;
    let time = 0;
    for (let i = 0; i < params.reps; i += 1) {
      const dice = ((season.seed ^ Math.imul(round + 1, 0x9e3779b1)) + i * 7717) >>> 0;
      const report = runRace(layout, entrants, dice, { grid, film: false }).reports[me];
      place += report?.place ?? entrants.length;
      time += report?.time ?? 0;
    }
    return { place: place / params.reps, time: time / params.reps };
  };
  const say = (kind: WorthSample['kind'], id: string, without: Flown, having: Flown, usable?: boolean): void => {
    samples.push({
      kind, id, round, places: without.place - having.place, seconds: without.time - having.time,
      ...(usable === undefined ? {} : { usable }),
    });
  };

  const own = subject.garage.parts;
  const augments = subject.garage.augments;
  const asIs = fly(own, augments);
  const emblem = (faction: Faction, count = 1): string[] => [...augments, ...Array.from({ length: count }, () => `emblem-${faction}`)];
  const withEmblem = new Map<Faction, Flown>(FACTIONS.map((faction) => [faction, fly(own, emblem(faction))]));

  for (const part of PARTS) {
    const held = own.find((p) => p.id === part.id);
    if (held === undefined) {
      say('part', part.id, withEmblem.get(part.faction) as Flown, fly([...own, { id: part.id, copies: COPIES_FOR[0] }], augments));
    } else if (held.copies < COPIES_FOR[2]) {
      say('star', part.id, asIs, fly(own.map((p) => (p.id === part.id ? { ...p, copies: p.copies + KIT } : p)), augments));
    }
  }

  const stats = statsOf(own, augments);
  const armed = stats.abilities.some((a) => a.part.cls === 'arms');
  const charged = stats.abilities.length > 0;
  for (const faction of FACTIONS) {
    const count = stats.leagues.find((league) => league.key === faction)?.count ?? 0;
    const usable = faction === 'forge' ? armed : faction === 'helix' ? charged : true;
    // The ship with emblems enough to stand at each size, flown once each.
    const at = new Map<number, Flown>([[count, asIs], [count + 1, withEmblem.get(faction) as Flown]]);
    const standing = (size: number): Flown => {
      const to = Math.max(size, count);
      let flown = at.get(to);
      if (flown === undefined) {
        flown = fly(own, emblem(faction, to - count));
        at.set(to, flown);
      }
      return flown;
    };
    SET_SIZES.forEach((size, k) => {
      if (count >= size) return;
      say('set', `${faction}:${size}`, standing(k === 0 ? count : (SET_SIZES[k - 1] as number)), standing(size), usable);
    });
  }

  for (const augment of AUGMENTS) {
    if ((augment.kind !== 'ship' && augment.kind !== 'rule' && augment.kind !== 'build') || augments.includes(augment.id)) continue;
    say('augment', augment.id, asIs, fly(own, [...augments, augment.id]));
  }
}

// --- The summary --------------------------------------------------------------

export interface Worth {
  readonly places: Est;
  readonly seconds: Est;
}

export interface WorthSummary {
  readonly seasons: number;
  readonly from: number;
  readonly reps: number;
  readonly at: readonly number[];
  readonly parts: readonly {
    id: string; name: string; tier: number;
    /** What a one-star mod of it costs: one copy. */
    cost: number;
    /** A new one-star mod's own worth, the set taken out. */
    own: Worth;
    /** Places gained for every 100 credits of it. */
    per100: number;
    /** One more star on a mod already flown. */
    star: Worth;
  }[];
  readonly sets: readonly { faction: string; to: number; usable: boolean; worth: Worth }[];
  readonly augments: readonly { id: string; name: string; worth: Worth }[];
}

const worthOf = (samples: readonly WorthSample[]): Worth => ({
  places: meanSe(samples.map((s) => s.places)),
  seconds: meanSe(samples.map((s) => s.seconds)),
});

export function summariseWorth(records: readonly (readonly WorthSample[])[], from: number, params: WorthParams): WorthSummary {
  const all = records.flat();
  const of = (kind: WorthSample['kind'], id: string): WorthSample[] => all.filter((s) => s.kind === kind && s.id === id);
  const sets: { faction: string; to: number; usable: boolean; worth: Worth }[] = [];
  for (const faction of FACTIONS) {
    for (const to of SET_SIZES) {
      for (const usable of [true, false]) {
        const samples = of('set', `${faction}:${to}`).filter((s) => s.usable === usable);
        if (samples.length > 0) sets.push({ faction, to, usable, worth: worthOf(samples) });
      }
    }
  }
  return {
    seasons: records.length,
    from,
    reps: params.reps,
    at: params.at,
    parts: PARTS.map((part) => {
      const own = worthOf(of('part', part.id));
      const cost = costOf(part.id);
      return { id: part.id, name: part.name, tier: part.tier, cost, own, per100: (100 * own.places.mean) / cost, star: worthOf(of('star', part.id)) };
    }),
    sets,
    augments: AUGMENTS.filter((a) => a.kind === 'ship' || a.kind === 'rule' || a.kind === 'build').map((a) => ({
      id: a.id, name: a.name, worth: worthOf(of('augment', a.id)),
    })),
  };
}

// --- Over a season: every augment, money ones too -------------------------------

/**
 * What an augment is worth **over a season**, which is the only way to say
 * what a money augment is worth, and the one scale every augment can be put
 * on: the seat (shopped for as A bit of everything, as in the census) is made
 * to take it at its first offer, at the end of the first stage, and the same
 * season is flown again with the seat taking nothing then. Everything else —
 * the rivals, the dice, the later offers, which the seat answers as its brain
 * would — is the same season. Reported, the arm against the season with
 * nothing taken, paired season by season: places a race over the races flown
 * after the offer (the measure the median is taken on: a cut makes points and
 * rank lurch, and a place a race is the scale the per-race worth is on),
 * points a season and the final rank.
 */
export interface AugmentSeasonParams {
  /** The augments to try; all that can be dealt, if left out. */
  readonly ids?: readonly string[];
  /** The style that shops for the seat: A bit of everything, if left out. */
  readonly seat?: string;
}

/** One season of the seat: its points, its final rank, and where it finished the races it flew after the first offer, on average (as a share of the field: 0 first, 1 last). */
interface SeatSeason {
  readonly points: number;
  readonly rank: number;
  readonly place: number;
}

export interface AugmentSeasonRecord {
  readonly base: SeatSeason;
  readonly arms: Readonly<Record<string, SeatSeason>>;
}

/** The seat's season with `take` its answer to the first offer (undefined: nothing). */
function seatSeason(seed: number, take: string | undefined, seat: Style): SeatSeason {
  let first = true;
  const brains: Brains = (racer, season) => {
    const brain = stockBrains(racer, season);
    if (!racer.isPlayer || brain === undefined) return brain;
    return {
      ...brain,
      augment: (garage, offer, visit) => {
        if (!first) return brain.augment(garage, offer, visit);
        first = false;
        return take;
      },
    };
  };
  let season: Season = newSeason(seed, { style: seat, brains });
  // Each race after the offer, where the seat finished it as a share of the way down the field that flew it.
  const after: number[] = [];
  while (!season.over) {
    const racing = !first && season.pacing === 0 && !soloDue(season) && season.dash !== true;
    const field = activeRacers(season).length;
    const flown = playRound(season, undefined, false, { film: false, brains });
    const place = playerOf(flown.season).places.length > playerOf(season).places.length ? playerOf(flown.season).places.at(-1) : undefined;
    if (racing && place !== undefined && field > 1) after.push((place - 1) / (field - 1));
    season = flown.season;
  }
  const me = playerOf(season);
  const place = after.length === 0 ? 1 : after.reduce((a, b) => a + b, 0) / after.length;
  return { points: me.points, rank: standings(season).findIndex((r) => r.id === me.id) + 1, place };
}

export function augmentSeason(seed: number, _index: number, params: AugmentSeasonParams): AugmentSeasonRecord {
  const ids = params.ids ?? AUGMENTS.map((augment) => augment.id);
  const seat = (params.seat ?? 'allrounder') as Style;
  if (STYLES[seat] === undefined) throw new Error(`No such style: ${params.seat}`);
  const arms: Record<string, SeatSeason> = {};
  for (const id of ids) arms[id] = seatSeason(seed, id, seat);
  return { base: seatSeason(seed, undefined, seat), arms };
}

export interface AugmentSeasonSummary {
  readonly seasons: number;
  readonly from: number;
  readonly augments: readonly {
    id: string; name: string; kind: string;
    /** Points a season, and places of final rank gained (positive is better), against taking nothing. */
    points: Est; rank: Est;
    /** Of the races flown after the offer, places a race gained in a field of ten (positive is better). */
    places: Est;
  }[];
  /** The median of the augments' places a race, and the most any is worth, as a multiple of it. */
  readonly median: number;
  readonly most: number;
}

export function summariseAugmentSeasons(records: readonly AugmentSeasonRecord[], from: number): AugmentSeasonSummary {
  const first = records[0];
  if (first === undefined) throw new Error('No seasons to summarise');
  const base = records.map((r) => r.base);
  const augments = Object.keys(first.arms).map((id) => {
    const arm = records.map((r) => r.arms[id] as SeatSeason);
    const augment = AUGMENTS.find((a) => a.id === id);
    // A share of the way down the field, as places in a field of ten.
    const tens = (xs: readonly SeatSeason[]): number[] => xs.map((x) => x.place * 9);
    return {
      id, name: augment?.name ?? id, kind: augment?.kind ?? '?',
      points: paired(base.map((b) => b.points), arm.map((a) => a.points)),
      rank: paired(arm.map((a) => a.rank), base.map((b) => b.rank)),
      places: paired(tens(arm), tens(base)),
    };
  });
  const sorted = augments.map((a) => a.places.mean).sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const median = sorted.length % 2 === 1 ? (sorted[Math.floor(mid)] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
  return { seasons: records.length, from, augments, median, most: Math.max(...sorted) / median };
}
