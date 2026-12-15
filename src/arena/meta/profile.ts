// What is kept about the player, as against the season they are in.
//
// A season is thrown away when it ends and whenever the rules change shape. A
// profile is not: it is the record that outlives both, and so it carries a
// version and is migrated rather than dropped. It holds
//
//   settings, seen, setup   as version 1 had them: the switches, the hints
//                           and coach marks put away, the hull and league
//                           last chosen — and the length, since there were
//                           two (absent in a profile from before is the full
//                           season);
//   renown                  everything the pass has been paid, ever;
//   look                    the paint, trim, finish, pattern, badge, plate,
//                           number and title chosen (`cosmetics.ts`);
//   records, titles         what has been done, counted, and the titles that earned;
//   contracts               the three to do, and where the deck stands;
//   counters                how many seasons have been started: a season's
//                           number is taken from here;
//   paid, last              the seasons the pass has already paid for, and
//                           what the last of them paid.
//
// **`applySeason` is the one thing that pays.** It takes a season's summary
// and its number, and gives back the profile with the Renown, the records,
// the titles and the contracts moved on — once: a season that has been paid
// is not paid again, whatever is handed in and however often.
//
// **What identifies a season is not its seed.** The same seed can be played
// twice (`?seed=7`), and both are seasons. So a season is given a number when
// it is started — `beginSeason`, the count of seasons this profile has
// started — and the shell keeps that number beside the season it saves
// (`Run.id` in `app/store.ts`). The simulation's `Season` does not carry it.
//
// Pure: no page, no storage. `app/store.ts` is the only thing that reads or
// writes a profile anywhere.

import type { League } from '../sim/brain';
import { DEFAULT_HULL, HULL_IDS, type HullId } from '../sim/hulls';
import type { SeasonSummary } from '../sim/summary';
import {
  DEFAULT_LEAGUE,
  DEFAULT_LENGTH,
  FIRST_LEAGUE,
  LEAGUES,
  SEASON_LENGTHS,
  STAGE_RACES,
  STAGES as SCHEDULE,
  type SeasonLength,
} from '../sim/tuning';
import {
  contractOf,
  contractsFrom,
  finishedBy,
  fitFor,
  NEW_CONTRACTS,
  progressOf,
  replaceDone,
  swapContract,
  winRun,
  type Change,
  type Contract,
  type ContractState,
  type Progress,
} from './contracts';
import {
  DEFAULT_LOOK,
  LOOK_KINDS,
  TITLES,
  hasKey,
  idOf,
  itemOf,
  numberFrom,
  tierOf,
  type Look,
  type Reward,
  type TitleKey,
  type UnlockId,
} from './cosmetics';
import { CONTRACT } from './numbers';
import { passOf, rewardsBetween, type PassState } from './pass';
import { renownOf, type Renown } from './renown';

/**
 * 3: the first season's coach marks, which a profile from before them that has
 * flown a season has already been through. 2 was the pass — renown, a look,
 * records, contracts, the seasons paid. 1 was settings, hints and the setup.
 */
export const PROFILE_VERSION = 3;

/** The leagues there are, in the order they are offered: gentlest first. */
export const LEAGUE_IDS = Object.keys(LEAGUES) as readonly League[];

/** What is chosen before a season, and kept for all of it. Only what changes play: a ship's paint goes elsewhere. */
export interface SeasonChoice {
  readonly hull: HullId;
  readonly league: League;
  /** A full season, or a sprint. */
  readonly length: SeasonLength;
}

/** What the new-season sheet has chosen the first time anybody sees it. */
export const DEFAULT_CHOICE: SeasonChoice = {
  hull: DEFAULT_HULL,
  league: FIRST_LEAGUE,
  length: DEFAULT_LENGTH,
};

/**
 * What a season asked for by its seed alone is flown as: the sim's own
 * defaults, so a seed is one season for everybody and the one the balance
 * tools fly.
 */
export const STOCK_CHOICE: SeasonChoice = {
  hull: DEFAULT_HULL,
  league: DEFAULT_LEAGUE,
  length: DEFAULT_LENGTH,
};

/** How fast a film plays. */
export const RATES = [1, 2, 4] as const;
export type Rate = (typeof RATES)[number];

/** The two ways to watch a race: from above, and from behind the player's ship. */
export const VIEWS = ['pack', 'chase'] as const;
export type View = (typeof VIEWS)[number];

/** How much the 3D view draws: decided by the machine, or by the player. */
export const QUALITIES = ['auto', 'low', 'high'] as const;
export type QualityChoice = (typeof QUALITIES)[number];

export interface Settings {
  readonly sound: boolean;
  /** The speed a film starts at: whatever it was last left at. */
  readonly rate: Rate;
  readonly camera: View;
  readonly quality: QualityChoice;
  /** Whether Race asks first when there are credits unspent and the shop has not been looked at since the last race. */
  readonly nudge: boolean;
}

/**
 * The first season's coach marks, in the order they come: the Shop button, a
 * Buy, the set step on a card, Race, and the Renown a round's sheet says it
 * paid. Each is said once, beside the thing it is about, and never again.
 */
export const COACH = ['shop', 'buy', 'step', 'race', 'renown'] as const;
export type Coach = (typeof COACH)[number];

/** The things that are said once and then never again: the garage's two lines, and the coach marks. */
export type Hint = 'howto' | 'install' | Coach;

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

type PerLeague = Readonly<Record<League, number>>;
type PerHull = Readonly<Record<HullId, number>>;

/** What has been done, counted over every season the pass has paid for. */
export interface Records {
  /** Seasons in which at least one race was flown; and of those, the ones flown to the last race. */
  readonly seasons: number;
  readonly finished: number;
  /** Seasons flown on each hull. */
  readonly flownOn: PerHull;
  /** Seasons flown to the last race, by league; and of those, the ones that ended in the top four. */
  readonly finals: PerLeague;
  readonly topFour: PerLeague;
  /** Championships: in all, by league, by hull. */
  readonly titles: number;
  readonly titlesIn: PerLeague;
  readonly titlesOn: PerHull;
  /** The best place a season has ended in, or 0 with none run to its end. */
  readonly bestRank: number;
  /** The most points a season has scored. */
  readonly mostPoints: number;
  readonly races: number;
  readonly wins: number;
  readonly podiums: number;
  /** The longest run of wins in a row, inside one season. */
  readonly winRun: number;
  readonly wrecksDealt: number;
  readonly wrecksTaken: number;
  readonly cleanRaces: number;
  readonly passes: number;
  readonly soloWins: number;
  readonly dashRewards: number;
  /** The quickest race of each stage, in seconds, first stage first: the ring is longer every stage. 0 where none has been flown. */
  readonly fastest: readonly number[];
  /** Seasons in which each faction's set of four was raced: the faction most often there is the favourite. Keyed by the faction's id. */
  readonly sets: Readonly<Record<string, number>>;
  /** Contracts finished: in all, and each by its id. */
  readonly contracts: number;
  readonly contractsBy: Readonly<Record<string, number>>;
  /** Seasons flown to the last race without once being wrecked. */
  readonly cleanSeasons: number;
  /** The most credits a season flown to the last race ended with. */
  readonly richest: number;
}

const perLeague = (): PerLeague =>
  Object.fromEntries(LEAGUE_IDS.map((league) => [league, 0])) as Record<League, number>;
const perHull = (): PerHull =>
  Object.fromEntries(HULL_IDS.map((hull) => [hull, 0])) as Record<HullId, number>;
const STAGES = SCHEDULE.length;

export const newRecords = (): Records => ({
  seasons: 0,
  finished: 0,
  flownOn: perHull(),
  finals: perLeague(),
  topFour: perLeague(),
  titles: 0,
  titlesIn: perLeague(),
  titlesOn: perHull(),
  bestRank: 0,
  mostPoints: 0,
  races: 0,
  wins: 0,
  podiums: 0,
  winRun: 0,
  wrecksDealt: 0,
  wrecksTaken: 0,
  cleanRaces: 0,
  passes: 0,
  soloWins: 0,
  dashRewards: 0,
  fastest: Array.from({ length: STAGES }, () => 0),
  sets: {},
  contracts: 0,
  contractsBy: {},
  cleanSeasons: 0,
  richest: 0,
});

/** How much a season must end with in the bank for the Tycoon title. */
export const TYCOON_CREDITS = 60;

/** When each title has been earned, as a question asked of the records. `rookie` is everybody's. */
const TITLE_EARNED: Readonly<Record<TitleKey, (records: Records) => boolean>> = {
  rookie: () => true,
  club: (r) => r.finals.club + r.finals.works > 0,
  works: (r) => r.topFour.works > 0,
  champion: (r) => r.titles >= 1,
  double: (r) => r.titles >= 2,
  'works-champion': (r) => r.titlesIn.works >= 1,
  untouchable: (r) => r.cleanSeasons >= 1,
  tycoon: (r) => r.richest >= TYCOON_CREDITS,
  needle: (r) => r.titlesOn.needle >= 1,
  lantern: (r) => r.titlesOn.lantern >= 1,
  anvil: (r) => r.titlesOn.anvil >= 1,
};

/** Every title the records have earned, in the catalogue's order. */
export const titlesEarned = (records: Records): readonly TitleKey[] =>
  TITLES.map((title) => title.key).filter((key) => TITLE_EARNED[key](records));

/** The faction whose set of four has been raced in the most seasons, or undefined with none. The first of equals. */
export function favouriteFaction(records: Records): string | undefined {
  let best: string | undefined;
  let most = 0;
  for (const [faction, count] of Object.entries(records.sets)) {
    if (count > most) {
      most = count;
      best = faction;
    }
  }
  return best;
}

/** The records with one more season in them. A season in which nothing was flown changes nothing. */
export function recordSeason(
  records: Records,
  summary: SeasonSummary,
  contractsDone: readonly string[] = [],
): Records {
  const contractsBy = { ...records.contractsBy };
  for (const id of contractsDone) contractsBy[id] = (contractsBy[id] ?? 0) + 1;
  const withContracts = {
    ...records,
    contracts: records.contracts + contractsDone.length,
    contractsBy,
  };
  if (summary.races <= 0) return withContracts;
  const { league, hull } = summary;
  // Flown to the last race of the season, whatever its length.
  const went =
    summary.complete && summary.cutAfter === 0 && summary.races >= summary.rounds;
  const bump = <K extends string>(
    table: Readonly<Record<K, number>>,
    key: K,
    by: number,
  ): Readonly<Record<K, number>> => ({ ...table, [key]: (table[key] ?? 0) + by });
  // The quickest race at each stage of a full season. A sprint's circuits grow and fork on another
  // timetable, so a time from one is not a time on the same road, and is not put beside them.
  const timed = summary.length === 'full' ? summary.times : [];
  const fastest = Array.from(
    { length: Math.max(STAGES, records.fastest.length) },
    (_, stage) => {
      const times = timed
        .slice(stage * STAGE_RACES, (stage + 1) * STAGE_RACES)
        .filter((time) => time > 0);
      const was = records.fastest[stage] ?? 0;
      const now = times.length === 0 ? 0 : Math.min(...times);
      return was > 0 && now > 0 ? Math.min(was, now) : Math.max(was, now);
    },
  );
  const sets = { ...records.sets };
  for (const set of summary.sets)
    if (set.level >= 2) sets[set.faction] = (sets[set.faction] ?? 0) + 1;
  return {
    ...withContracts,
    seasons: records.seasons + 1,
    finished: records.finished + (went ? 1 : 0),
    flownOn: bump(records.flownOn, hull, 1),
    finals: bump(records.finals, league, went ? 1 : 0),
    topFour: bump(records.topFour, league, went && summary.rank <= 4 ? 1 : 0),
    titles: records.titles + (summary.champion ? 1 : 0),
    titlesIn: bump(records.titlesIn, league, summary.champion ? 1 : 0),
    titlesOn: bump(records.titlesOn, hull, summary.champion ? 1 : 0),
    bestRank: !summary.complete
      ? records.bestRank
      : records.bestRank === 0
        ? summary.rank
        : Math.min(records.bestRank, summary.rank),
    mostPoints: Math.max(records.mostPoints, summary.points),
    races: records.races + summary.races,
    wins: records.wins + summary.wins,
    podiums: records.podiums + summary.podiums,
    winRun: Math.max(records.winRun, winRun(summary.places)),
    wrecksDealt: records.wrecksDealt + summary.wrecksDealt,
    wrecksTaken: records.wrecksTaken + summary.wrecksTaken,
    cleanRaces: records.cleanRaces + summary.cleanRaces,
    passes: records.passes + summary.passes,
    soloWins: records.soloWins + summary.soloPlaces.filter((place) => place === 1).length,
    dashRewards: records.dashRewards + summary.dashRewards,
    fastest,
    sets,
    cleanSeasons: records.cleanSeasons + (went && summary.wrecksTaken === 0 ? 1 : 0),
    richest: went ? Math.max(records.richest, summary.creditsLeft) : records.richest,
  };
}

// ---------------------------------------------------------------------------
// The profile
// ---------------------------------------------------------------------------

/** What paying a season did: kept for the last season paid, so its sheet can be shown again. */
export interface Receipt {
  /** The season's number. */
  readonly id: number;
  readonly earned: Renown;
  /** Renown before it and after it. */
  readonly before: number;
  readonly after: number;
  /** The tiers it reached, in order. */
  readonly unlocked: readonly Reward[];
  /** The titles it earned. */
  readonly titles: readonly TitleKey[];
  /** The contracts it finished, and what took each one's place. */
  readonly contracts: readonly Change[];
  /** The contracts it held for the last season they are given without finishing them: back in the deck, and what took each one's place. */
  readonly rested: readonly Change[];
}

export interface Profile {
  readonly v: typeof PROFILE_VERSION;
  readonly settings: Settings;
  /** The hints that have been shown and put away. */
  readonly seen: readonly Hint[];
  /** The hull and the league last chosen for a season: what the next one is offered on. */
  readonly setup: SeasonChoice;
  /** Renown, all of it: `passOf(renown)` is where the pass stands. */
  readonly renown: number;
  readonly look: Look;
  readonly records: Records;
  /** The titles earned, in the order they were. `rookie` is not listed: it is everybody's. */
  readonly titles: readonly TitleKey[];
  readonly contracts: ContractState;
  readonly counters: {
    /** Seasons started: the last season's number. */
    readonly seasons: number;
  };
  /** The numbers of the seasons already paid: the last `PAID_KEPT` of them. */
  readonly paid: readonly number[];
  /** What the last season paid. */
  readonly last?: Receipt;
}

/**
 * How many paid seasons are remembered. One season is played at a time and a
 * season's number is never given twice, so only the newest could ever be
 * handed in again; a few are kept for a save that turns up late.
 */
export const PAID_KEPT = 12;

/**
 * The highest number a season can have. Nobody plays a billion seasons; a
 * number past this is a profile or a run written wrong, and is read as none.
 * Without a ceiling a corrupt count near the edge of what a float holds
 * exactly would hand every later season the same number — paid once, and
 * then never again.
 */
export const SEASONS_MOST = 1_000_000_000;

/** Whether something is a season's number: a whole number from 1 to `SEASONS_MOST`. */
export const isSeasonId = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= SEASONS_MOST;

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  rate: 1,
  camera: 'pack',
  quality: 'auto',
  nudge: true,
};

export const defaultProfile = (): Profile => ({
  v: PROFILE_VERSION,
  settings: DEFAULT_SETTINGS,
  seen: [],
  setup: DEFAULT_CHOICE,
  renown: 0,
  look: DEFAULT_LOOK,
  records: newRecords(),
  titles: [],
  contracts: NEW_CONTRACTS,
  counters: { seasons: 0 },
  paid: [],
});

// ---------------------------------------------------------------------------
// What is owned
// ---------------------------------------------------------------------------

/** What a screen asks about a thing in the catalogue. */
export interface Unlocks {
  /** May the player use it now? True of anything free. False of anything this game does not have. */
  has(id: UnlockId | string): boolean;
  /** One short line for a thing not owned: "Tier 7", or how a title is earned. Empty for a thing owned. */
  hint(id: UnlockId | string): string;
}

/** Everything open: for a screen shown before there is a profile, and for tests. */
export const ALL_OPEN: Unlocks = {
  has: (id) => itemOf(id) !== undefined,
  hint: () => '',
};

/** What may be worn with this much Renown and these titles. */
export function unlocksFor(renown: number, titles: readonly TitleKey[]): Unlocks {
  const tier = passOf(renown).tier;
  const has = (id: string): boolean => {
    const item = itemOf(id);
    if (item === undefined) return false;
    if (item.free) return true;
    if (item.kind === 'title') return (titles as readonly string[]).includes(item.key);
    const at = tierOf(id);
    return at !== undefined && at <= tier;
  };
  return {
    has,
    hint(id) {
      const item = itemOf(id);
      if (item === undefined || has(id)) return '';
      if (item.kind === 'title') return item.how ?? '';
      const at = tierOf(id);
      return at === undefined ? '' : `Tier ${at}`;
    },
  };
}

export const unlocksOf = (profile: Profile): Unlocks =>
  unlocksFor(profile.renown, profile.titles);

/** Where the profile stands on the pass. */
export const passFor = (profile: Profile): PassState => passOf(profile.renown);

/**
 * A look out of anything, that may be worn: a thing this game does not have,
 * or one that is not owned, is `fallback`'s for its kind — the default look's,
 * if not said — and every other choice is kept.
 */
export function cleanLook(
  value: unknown,
  unlocks: Unlocks,
  fallback: Look = DEFAULT_LOOK,
): Look {
  const raw = isRecord(value) ? value : {};
  const look: Record<string, string> = {
    number: numberFrom(raw['number'], fallback.number),
  };
  for (const kind of LOOK_KINDS) {
    const key = raw[kind];
    look[kind] = hasKey(kind, key) && unlocks.has(idOf(kind, key)) ? key : fallback[kind];
  }
  return look as unknown as Look;
}

/**
 * Wear something else. A change to a thing that is not owned, or that this
 * game does not have, is not made — what was worn stays — and the rest of the
 * change is. The same profile back when nothing changed.
 */
export function withLook(profile: Profile, change: Partial<Look>): Profile {
  const look = cleanLook(
    { ...profile.look, ...change },
    unlocksOf(profile),
    profile.look,
  );
  const same = (Object.keys(look) as (keyof Look)[]).every(
    (key) => look[key] === profile.look[key],
  );
  return same ? profile : { ...profile, look };
}

// ---------------------------------------------------------------------------
// Seasons: started, and paid
// ---------------------------------------------------------------------------

/** A season is being started: its number, and the profile that has counted it. Keep the number beside the season. */
export function beginSeason(profile: Profile): {
  readonly profile: Profile;
  readonly id: number;
} {
  const id = profile.counters.seasons + 1;
  return { profile: { ...profile, counters: { ...profile.counters, seasons: id } }, id };
}

/** Whether a season has been paid. */
export const isPaid = (profile: Profile, id: number): boolean =>
  profile.paid.includes(id);

export interface Applied {
  readonly profile: Profile;
  /** False when the season had been paid already: nothing moved, and `earned` is what it paid if that is still known. */
  readonly paid: boolean;
  /** What the season was paid, itemised. */
  readonly earned: Renown;
  /** Where the pass stood before it and stands after it. */
  readonly before: PassState;
  readonly after: PassState;
  /** The tiers reached, in order. */
  readonly unlocked: readonly Reward[];
  /** The titles earned by it. */
  readonly titles: readonly TitleKey[];
  /** The contracts it finished, with what each paid, and the contract that took its place. */
  readonly contractsDone: readonly {
    readonly contract: Contract;
    readonly by: Contract;
  }[];
  /** The contracts it did not finish in the seasons each is given: back in the deck, and the contract that took each one's place. */
  readonly contractsRested: readonly {
    readonly contract: Contract;
    readonly by: Contract;
  }[];
}

const NOTHING = (summary: SeasonSummary): Renown => ({
  items: [],
  raw: 0,
  league: summary.league,
  times: LEAGUES[summary.league]?.renown ?? 1,
  bonus: 0,
  total: 0,
});

const changes = (
  list: readonly Change[],
): { readonly contract: Contract; readonly by: Contract }[] =>
  list.flatMap(({ id, by }) => {
    const contract = contractOf(id);
    const next = contractOf(by);
    return contract === undefined || next === undefined ? [] : [{ contract, by: next }];
  });

function appliedFrom(profile: Profile, receipt: Receipt, paid: boolean): Applied {
  return {
    profile,
    paid,
    earned: receipt.earned,
    before: passOf(receipt.before),
    after: passOf(receipt.after),
    unlocked: receipt.unlocked,
    titles: receipt.titles,
    contractsDone: changes(receipt.contracts),
    contractsRested: changes(receipt.rested),
  };
}

/**
 * **Pay a season.** The one function the shell calls when a season ends — or
 * is given up: a season cut short is paid for what was done in it.
 *
 * `id` is the season's number (`beginSeason`). A season is paid once: handed
 * a number that has been paid, the profile comes back untouched — the very
 * same object — with `paid: false` and, if it was the last season paid, what
 * it was paid then, so its sheet can be shown again after a reload.
 */
export function applySeason(
  profile: Profile,
  summary: SeasonSummary,
  id: number,
): Applied {
  if (isPaid(profile, id)) {
    const receipt: Receipt =
      profile.last !== undefined && profile.last.id === id
        ? profile.last
        : {
            id,
            earned: NOTHING(summary),
            before: profile.renown,
            after: profile.renown,
            unlocked: [],
            titles: [],
            contracts: [],
            rested: [],
          };
    return appliedFrom(profile, receipt, false);
  }
  // The three the season was flown for: any it could not finish were set aside before it began.
  const fitted = fitFor(profile.contracts, summary);
  const done = finishedBy(fitted, summary);
  const earned = renownOf(summary, {
    firstOnHull: (profile.records.flownOn[summary.hull] ?? 0) === 0,
    contracts: done.map((contract) => ({
      id: contract.id,
      name: contract.name,
      renown: contract.renown,
    })),
  });
  const doneIds = done.map((contract) => contract.id);
  const records = recordSeason(profile.records, summary, doneIds);
  const newTitles = titlesEarned(records).filter(
    (key) => key !== 'rookie' && !profile.titles.includes(key),
  );
  // A season in which no round was flown does not count against a contract's seasons.
  const contracts = replaceDone(fitted, doneIds, hasBegun(summary));
  const before = profile.renown;
  const after = before + earned.total;
  const receipt: Receipt = {
    id,
    earned,
    before,
    after,
    unlocked: rewardsBetween(before, after),
    titles: newTitles,
    contracts: contracts.replaced,
    rested: contracts.rested,
  };
  const next: Profile = {
    ...profile,
    renown: after,
    records,
    titles: [...profile.titles, ...newTitles],
    contracts: contracts.state,
    paid: [...profile.paid, id].slice(-PAID_KEPT),
    last: receipt,
  };
  return appliedFrom(next, receipt, true);
}

/** A contract on the board, as a season stands with it. */
export interface ContractNow {
  readonly contract: Contract;
  readonly progress: Progress;
  readonly slot: number;
  /** Seasons it has already been held without being done; it goes back in the deck after `CONTRACT.seasons`. */
  readonly held: number;
  /** Whether this is the last season it is given. */
  readonly last: boolean;
}

/**
 * The three contracts a season is flown for, each with how far it has got:
 * what the pass, the garage and every results sheet list. `summary` is the
 * season being played — or, between seasons, a season nothing has been flown
 * in, on the hull and in the league picked, which says what each wants. A
 * contract that season cannot finish has been set aside for one that can
 * (`fitFor`): so the garage and the pay read the same three.
 */
export function contractsNow(
  profile: Profile,
  summary: SeasonSummary,
): readonly ContractNow[] {
  const state = fitFor(profile.contracts, summary);
  return state.active.flatMap((id, slot) => {
    const contract = contractOf(id);
    const held = state.held[slot] ?? 0;
    return contract === undefined
      ? []
      : [
          {
            contract,
            slot,
            progress: progressOf(contract, summary),
            held,
            last: held + 1 >= CONTRACT.seasons,
          },
        ];
  });
}

/** The contracts set aside for a season that can finish them, as this season sees them: oldest first. */
export const contractsAside = (
  profile: Profile,
  summary: SeasonSummary,
): readonly Contract[] =>
  fitFor(profile.contracts, summary).aside.flatMap((id) => {
    const contract = contractOf(id);
    return contract === undefined ? [] : [contract];
  });

/**
 * The contracts a round finished: done by the season after it and not by the
 * season before. What a results sheet says beside its "+N Renown" — they are
 * paid when the season is.
 */
export const contractsFinishedBy = (
  profile: Profile,
  before: SeasonSummary,
  after: SeasonSummary,
): readonly Contract[] =>
  finishedBy(fitFor(profile.contracts, after), after).filter(
    (contract) => !progressOf(contract, before).done,
  );

/** Whether a season has flown anything that counts: a race or a solo run. Pacing laps are a warm-up. */
export const hasBegun = (summary: SeasonSummary): boolean =>
  summary.races > 0 || summary.soloRuns > 0;

/**
 * Use the free swap on the contract in a place, for the season `upcoming` —
 * the hull and league picked, nothing flown yet. **The swap is made between
 * seasons**: once a round of the season has been flown, it is refused, as it
 * is if it has been used, or if the season has already done the contract
 * (swapped, it would go unpaid). Why between seasons: a swap deals the next
 * contract blind, and in the middle of a season that can be one the season
 * has already done — Renown for a coin toss, not for a choice. Made before,
 * it is a choice of what the season is to be flown for. The same profile back
 * when it is refused. The new contract is one `upcoming` can finish.
 */
export function withSwap(
  profile: Profile,
  slot: number,
  upcoming: SeasonSummary,
): Profile {
  if (hasBegun(upcoming)) return profile;
  const fitted = fitFor(profile.contracts, upcoming);
  const id = fitted.active[slot];
  const contract = id === undefined ? undefined : contractOf(id);
  if (contract !== undefined && progressOf(contract, upcoming).done) return profile;
  const contracts = swapContract(fitted, slot, upcoming);
  return contracts === fitted ? profile : { ...profile, contracts };
}

// ---------------------------------------------------------------------------
// Reading a stored profile
// ---------------------------------------------------------------------------

const HINTS: readonly Hint[] = ['howto', 'install', ...COACH];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
/** A count out of anything: a whole number, not below nothing, not beyond what can be counted exactly. */
const count = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)))
    : fallback;
/** A time in seconds out of anything: not below nothing. */
const seconds = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
const table = <K extends string>(
  keys: readonly K[],
  value: unknown,
): Readonly<Record<K, number>> => {
  const raw = isRecord(value) ? value : {};
  return Object.fromEntries(keys.map((key) => [key, count(raw[key])])) as Record<
    K,
    number
  >;
};
/** A table whose keys this version may not know: every count in it that is one is kept, up to a size no honest profile reaches. */
const openTable = (value: unknown): Readonly<Record<string, number>> => {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, n]) => key.length <= 40 && count(n) > 0)
      .slice(0, 200)
      .map(([key, n]) => [key, count(n)]),
  );
};

/**
 * A choice for a season out of anything at all — a stored profile, the words
 * of an address: a hull or a league this game does not have is the usual one.
 */
export const choiceFrom = (
  hull: unknown,
  league: unknown,
  fallback: SeasonChoice = DEFAULT_CHOICE,
  length: unknown = undefined,
): SeasonChoice => ({
  hull: oneOf(HULL_IDS, hull, fallback.hull),
  league: oneOf(LEAGUE_IDS, league, fallback.league),
  length: oneOf(SEASON_LENGTHS, length, fallback.length),
});

function recordsFrom(value: unknown): Records {
  const raw = isRecord(value) ? value : {};
  const fresh = newRecords();
  const fastest = Array.isArray(raw['fastest']) ? (raw['fastest'] as unknown[]) : [];
  return {
    seasons: count(raw['seasons']),
    finished: count(raw['finished']),
    flownOn: table(HULL_IDS, raw['flownOn']),
    finals: table(LEAGUE_IDS, raw['finals']),
    topFour: table(LEAGUE_IDS, raw['topFour']),
    titles: count(raw['titles']),
    titlesIn: table(LEAGUE_IDS, raw['titlesIn']),
    titlesOn: table(HULL_IDS, raw['titlesOn']),
    bestRank: count(raw['bestRank']),
    mostPoints: count(raw['mostPoints']),
    races: count(raw['races']),
    wins: count(raw['wins']),
    podiums: count(raw['podiums']),
    winRun: count(raw['winRun']),
    wrecksDealt: count(raw['wrecksDealt']),
    wrecksTaken: count(raw['wrecksTaken']),
    cleanRaces: count(raw['cleanRaces']),
    passes: count(raw['passes']),
    soloWins: count(raw['soloWins']),
    dashRewards: count(raw['dashRewards']),
    fastest: fresh.fastest.map((_, stage) => seconds(fastest[stage])),
    sets: openTable(raw['sets']),
    contracts: count(raw['contracts']),
    contractsBy: openTable(raw['contractsBy']),
    cleanSeasons: count(raw['cleanSeasons']),
    richest: count(raw['richest']),
  };
}

const TITLE_KEYS: readonly string[] = TITLES.map((title) => title.key);

/** Places on the board that changed hands, out of anything: pairs of contracts this game has. */
const changesFrom = (value: unknown): Change[] =>
  (Array.isArray(value) ? (value as unknown[]) : []).flatMap((pair) =>
    isRecord(pair) &&
    typeof pair['id'] === 'string' &&
    typeof pair['by'] === 'string' &&
    contractOf(pair['id']) !== undefined &&
    contractOf(pair['by']) !== undefined
      ? [{ id: pair['id'], by: pair['by'] }]
      : [],
  );

/** The last receipt, if what is stored is one that can be shown; otherwise none, and nothing is lost but a sheet. */
function receiptFrom(value: unknown): Receipt | undefined {
  if (!isRecord(value) || typeof value['id'] !== 'number' || !isRecord(value['earned']))
    return undefined;
  const earned = value['earned'];
  const items = Array.isArray(earned['items']) ? (earned['items'] as unknown[]) : [];
  const league = oneOf(LEAGUE_IDS, earned['league'], DEFAULT_LEAGUE);
  const unlocked = Array.isArray(value['unlocked'])
    ? (value['unlocked'] as unknown[])
    : [];
  const titles = Array.isArray(value['titles']) ? (value['titles'] as unknown[]) : [];
  return {
    id: count(value['id']),
    earned: {
      items: items.flatMap((item) =>
        isRecord(item) &&
        typeof item['key'] === 'string' &&
        typeof item['label'] === 'string'
          ? [
              {
                key: item['key'] as Renown['items'][number]['key'],
                label: item['label'],
                count: count(item['count']),
                amount: count(item['amount']),
              },
            ]
          : [],
      ),
      raw: count(earned['raw']),
      league,
      times:
        typeof earned['times'] === 'number' && Number.isFinite(earned['times'])
          ? earned['times']
          : 1,
      bonus: count(earned['bonus']),
      total: count(earned['total']),
    },
    before: count(value['before']),
    after: count(value['after']),
    unlocked: unlocked.flatMap((reward) =>
      isRecord(reward) &&
      typeof reward['id'] === 'string' &&
      tierOf(reward['id']) !== undefined
        ? [{ tier: tierOf(reward['id']) as number, id: reward['id'] as UnlockId }]
        : [],
    ),
    titles: titles.filter(
      (key): key is TitleKey => typeof key === 'string' && TITLE_KEYS.includes(key),
    ),
    contracts: changesFrom(value['contracts']),
    rested: changesFrom(value['rested']),
  };
}

/**
 * Any profile ever written, as the profile of today. Never throws and never
 * returns less than a whole profile: a field that is missing, or that holds
 * something this version does not know, takes its default and every other
 * field is kept. A profile from a later version of the game is read the same
 * way — what this version understands of it survives.
 *
 * A version 1 profile had settings, hints and a setup, and keeps all three;
 * everything the pass added starts from nothing. There is no step to run for
 * that: every field is read the same way whatever version wrote it. The one
 * step there is: a profile written before version 3 that has flown a season
 * has the first season's coach marks put away — they are for somebody new,
 * and that player is not. (A profile of version 3 that has had them asked for
 * again keeps them unseen, which is why it takes a version to tell.)
 */
export function migrateProfile(stored: unknown): Profile {
  if (!isRecord(stored)) return defaultProfile();
  const settings = isRecord(stored['settings']) ? stored['settings'] : {};
  const seen = Array.isArray(stored['seen']) ? stored['seen'] : [];
  const setup = isRecord(stored['setup']) ? stored['setup'] : {};
  const counters = isRecord(stored['counters']) ? stored['counters'] : {};
  const renown = count(stored['renown']);
  const records = recordsFrom(stored['records']);
  // A title is owned if it was written down as earned, or if the records say it has been: a title can be added to the game later.
  const listed = Array.isArray(stored['titles']) ? (stored['titles'] as unknown[]) : [];
  const titles: TitleKey[] = [];
  for (const key of [...listed, ...titlesEarned(records)]) {
    if (
      typeof key === 'string' &&
      key !== 'rookie' &&
      TITLE_KEYS.includes(key) &&
      !titles.includes(key as TitleKey)
    )
      titles.push(key as TitleKey);
  }
  const paid = (Array.isArray(stored['paid']) ? (stored['paid'] as unknown[]) : [])
    .filter(
      (id): id is number => typeof id === 'number' && Number.isFinite(id) && id >= 0,
    )
    .map((id) => Math.floor(id))
    .filter(isSeasonId)
    .slice(-PAID_KEPT);
  const last = receiptFrom(stored['last']);
  const written = typeof stored['v'] === 'number' ? stored['v'] : 0;
  const coached = written < 3 && records.seasons > 0;
  return {
    v: PROFILE_VERSION,
    settings: {
      sound:
        typeof settings['sound'] === 'boolean'
          ? settings['sound']
          : DEFAULT_SETTINGS.sound,
      rate: oneOf(RATES, settings['rate'], DEFAULT_SETTINGS.rate),
      camera: oneOf(VIEWS, settings['camera'], DEFAULT_SETTINGS.camera),
      quality: oneOf(QUALITIES, settings['quality'], DEFAULT_SETTINGS.quality),
      nudge:
        typeof settings['nudge'] === 'boolean'
          ? settings['nudge']
          : DEFAULT_SETTINGS.nudge,
    },
    // Somebody who had flown a season before there were coach marks is not taught the first one now.
    seen: HINTS.filter(
      (hint) =>
        seen.includes(hint) || (coached && (COACH as readonly string[]).includes(hint)),
    ),
    setup: choiceFrom(setup['hull'], setup['league'], DEFAULT_CHOICE, setup['length']),
    renown,
    look: cleanLook(stored['look'], unlocksFor(renown, titles)),
    records,
    titles,
    contracts: contractsFrom(stored['contracts']),
    // A season's number is never given twice: the count is never behind a season that has been paid.
    // And never past the ceiling, where adding one would stop making a new number.
    counters: {
      seasons: Math.max(
        Math.min(count(counters['seasons']), SEASONS_MOST - PAID_KEPT),
        ...paid,
        0,
      ),
    },
    paid,
    ...(last === undefined ? {} : { last }),
  };
}

export const withSettings = (profile: Profile, change: Partial<Settings>): Profile => ({
  ...profile,
  settings: { ...profile.settings, ...change },
});

export const hasSeen = (profile: Profile, hint: Hint): boolean =>
  profile.seen.includes(hint);

export const withSeen = (profile: Profile, hint: Hint): Profile =>
  hasSeen(profile, hint) ? profile : { ...profile, seen: [...profile.seen, hint] };

/** The first season's teaching, to be said again: the coach marks and the garage's how-to line. */
export const TAUGHT: readonly Hint[] = ['howto', ...COACH];
export const withTipsAgain = (profile: Profile): Profile =>
  profile.seen.some((hint) => TAUGHT.includes(hint))
    ? { ...profile, seen: profile.seen.filter((hint) => !TAUGHT.includes(hint)) }
    : profile;

/**
 * Everything kept about the player thrown away but their settings: Renown and
 * the pass, what is worn, the records and titles, the contracts, and every
 * hint put away but the one about this browser. The season
 * being played is the shell's to let go (`app/store.ts` keeps it apart).
 *
 * **The numbering is not reset.** A season begun before the reset may still be
 * being played in another visit (the game open twice): started again from one,
 * the first season after the reset that reached its number would be taken for
 * that one, already paid, and never paid itself. So the count goes on, and the
 * seasons begun before the reset are taken as paid — the reset said they would
 * go unpaid. Nothing a player sees is a season's number.
 */
export function resetProfile(profile: Profile): Profile {
  const begun = profile.counters.seasons;
  const kept = Math.min(begun, PAID_KEPT);
  return {
    ...defaultProfile(),
    settings: profile.settings,
    seen: profile.seen.filter((hint) => hint === 'install'),
    counters: { seasons: begun },
    paid: Array.from({ length: kept }, (_, i) => begun - kept + 1 + i),
  };
}

/** Remember what was chosen for a season. The same profile back when it is what was chosen last time. */
export const withSetup = (profile: Profile, choice: SeasonChoice): Profile =>
  profile.setup.hull === choice.hull &&
  profile.setup.league === choice.league &&
  profile.setup.length === choice.length
    ? profile
    : {
        ...profile,
        setup: { hull: choice.hull, league: choice.league, length: choice.length },
      };
