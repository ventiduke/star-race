/**
 * What the pass pays: whole seasons with a scripted player in the seat (the
 * ladder's), read by the pass exactly as the game reads a player's.
 *
 * One season in, its summary out — the same `summaryOf` the game hands to
 * `applySeason`, without the table. A script that is cut has the rest of its
 * season run without it (`finishSeason`), as a person's is, so that there is
 * a final place to pay.
 *
 * Everything after that is arithmetic on the summaries, and is here so that
 * a test can do it too: what a season pays, how often each contract would be
 * finished, and how many seasons a career takes to walk the pass.
 */

import { CONTRACTS, progressOf } from '../../src/arena/meta/contracts';
import { leagueTimes } from '../../src/arena/meta/renown';
import { PASS } from '../../src/arena/meta/numbers';
import { PASS_TOTAL } from '../../src/arena/meta/pass';
import { applySeason, beginSeason, defaultProfile, type Profile } from '../../src/arena/meta/profile';
import { earnedSoFar, renownOf } from '../../src/arena/meta/renown';
import { finishSeason } from '../../src/arena/sim/season';
import { summaryOf, type SeasonSummary } from '../../src/arena/sim/summary';
import { ladderFly, type LadderParams } from './ladder';
import { meanSe, share, type Est } from './stats';

/** A season's summary without its table: everything the pass reads. */
export type RenownRecord = Omit<SeasonSummary, 'table'>;

export function renownSeason(seed: number, _index: number, params: LadderParams): RenownRecord {
  const { season } = ladderFly(seed, params);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { table, ...rest } = summaryOf(finishSeason(season, { film: false }));
  return rest;
}

/** A record as the summary it was: the pass never reads the table. */
export const asSummary = (record: RenownRecord): SeasonSummary => ({ ...record, table: [] });

export interface Career {
  /** The season in which the last tier was reached, from 1; 0 if it never was. */
  readonly seasonsToFull: number;
  /** The tier after each season. */
  readonly tiers: readonly number[];
  /** Renown each season paid, contracts and all. */
  readonly paid: readonly number[];
  /** Contracts finished each season. */
  readonly contracts: readonly number[];
  readonly profile: Profile;
}

/**
 * A career: the seasons, in order, paid into one profile from nothing, as the
 * game pays them. Nobody is choosing which contract to chase, and the free
 * swap is never used: what a script happens to finish is the floor. The deck
 * is the real one — contracts this hull or league cannot finish set aside, and
 * one not done in its seasons rested (`meta/contracts.ts`).
 */
export function careerOf(records: readonly RenownRecord[]): Career {
  let profile = defaultProfile();
  let seasonsToFull = 0;
  const tiers: number[] = [];
  const paid: number[] = [];
  const contracts: number[] = [];
  records.forEach((record, i) => {
    const begun = beginSeason(profile);
    const applied = applySeason(begun.profile, asSummary(record), begun.id);
    profile = applied.profile;
    tiers.push(applied.after.tier);
    paid.push(applied.earned.total);
    contracts.push(applied.contractsDone.length);
    if (seasonsToFull === 0 && applied.after.tier >= PASS.tiers) seasonsToFull = i + 1;
  });
  return { seasonsToFull, tiers, paid, contracts, profile };
}

/** How many seasons the pass takes at a steady Renown a season. */
export const seasonsAt = (perSeason: number): number => (perSeason <= 0 ? Infinity : Math.ceil(PASS_TOTAL / perSeason));

/** In the middle of the table at the end: fourth to seventh of ten. */
export const isMidTable = (summary: SeasonSummary): boolean => summary.complete && summary.rank >= 4 && summary.rank <= 7;

/** What the deck's contracts pay on average, before the league. */
export const MEAN_CONTRACT = CONTRACTS.reduce((sum, contract) => sum + contract.renown, 0) / CONTRACTS.length;

/**
 * What a season pays a player who finishes two contracts in it, on average
 * over these seasons: each season's own Renown with twice the deck's mean
 * contract added before the league multiplies. Two a season is an assumption
 * about a player who reads their contracts; the scripts do not.
 */
export function withTwoContracts(summaries: readonly SeasonSummary[]): number {
  if (summaries.length === 0) return 0;
  const paid = summaries.map((summary) => Math.round((renownOf(summary).raw + 2 * MEAN_CONTRACT) * leagueTimes(summary.league)));
  return paid.reduce((a, b) => a + b, 0) / paid.length;
}

export interface RenownRow {
  readonly script: string;
  readonly league: string;
  readonly seasons: number;
  readonly rank: Est;
  readonly finalFour: Est;
  readonly topFour: Est;
  /** Renown a season, as paid: on the track; and with the championship place. No hull bonus, no contracts. */
  readonly track: Est;
  readonly base: Est;
  /** The share of seasons each contract would have been finished in, had it been active. */
  readonly contracts: Readonly<Record<string, number>>;
  /** A first season on a fresh profile — the hull bonus and the three starting contracts — and the tier it reaches. */
  readonly first: Est;
  readonly firstTier: Readonly<Record<number, number>>;
  /** The same, for the seasons that ended in the middle of the table, fourth to seventh: how many there were, and how many reached each tier. */
  readonly midSeasons: number;
  readonly midTier: Readonly<Record<number, number>>;
  /** A season with two contracts of the deck's mean pay finished in it: what it pays, and the seasons the pass takes at that. */
  readonly withTwo: number;
  readonly seasonsWithTwo: number;
  /** The seasons as one career, nobody chasing a contract: the season the last tier is reached in, or 0. */
  readonly careerSeasons: number;
  readonly careerContracts: number;
  readonly careerPaid: number;
}

export function summariseRenown(script: string, league: string, records: readonly RenownRecord[]): RenownRow {
  const n = records.length;
  const summaries = records.map(asSummary);
  const firsts = summaries.map((summary) => applySeason(beginSeason(defaultProfile()).profile, summary, 1));
  const firstTier: Record<number, number> = {};
  for (const applied of firsts) firstTier[applied.after.tier] = (firstTier[applied.after.tier] ?? 0) + 1 / n;
  const midTier: Record<number, number> = {};
  let midSeasons = 0;
  summaries.forEach((s, i) => {
    if (!isMidTable(s)) return;
    midSeasons += 1;
    const tier = (firsts[i] as (typeof firsts)[number]).after.tier;
    midTier[tier] = (midTier[tier] ?? 0) + 1;
  });
  const withTwo = withTwoContracts(summaries);
  const career = careerOf(records);
  const mean = (values: readonly number[]): number => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
  return {
    script,
    league,
    seasons: n,
    rank: meanSe(summaries.map((s) => s.rank)),
    finalFour: share(summaries.filter((s) => s.cutAfter === 0).length, n),
    topFour: share(summaries.filter((s) => s.rank <= 4).length, n),
    track: meanSe(summaries.map(earnedSoFar)),
    base: meanSe(summaries.map((s) => renownOf(s).total)),
    contracts: Object.fromEntries(CONTRACTS.map((contract) => [contract.id, summaries.filter((s) => progressOf(contract, s).done).length / n])),
    first: meanSe(firsts.map((applied) => applied.earned.total)),
    firstTier,
    midSeasons,
    midTier,
    withTwo,
    seasonsWithTwo: seasonsAt(withTwo),
    careerSeasons: career.seasonsToFull,
    careerContracts: mean(career.contracts),
    careerPaid: mean(career.paid),
  };
}
