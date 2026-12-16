// What a season was, for the person who played it: one plain record, read off
// the season when it is over (or at any point before).
//
// Everything outside the simulation that rewards *what was done* — a results
// sheet, a record book, a pass, a contract — reads this and nothing else, so
// none of it needs to know how a season is kept. It is pure: the same season
// gives the same summary, and making one changes nothing.

import type { League } from './brain';
import { starsOf } from './build';
import type { PrizeKind } from './dash';
import { DEFAULT_HULL, hullFrom, type HullId } from './hulls';
import { FACTIONS, type Faction } from './parts';
import { lengthOf, playerOf, shapeOf, standings, type DashPrize, type Racer, type Season } from './season';
import { augmentById } from './augments';
import { FIELD, type SeasonLength } from './tuning';

/** One row of the final table. */
export interface TableRow {
  readonly id: string;
  readonly name: string;
  readonly isPlayer: boolean;
  readonly rank: number;
  readonly points: number;
  /** The race after which it was cut, from 1; 0 if it was never cut. */
  readonly cutAfter: number;
  readonly hull: HullId | undefined;
}

export interface SeasonSummary {
  readonly seed: number;
  readonly league: League;
  /** How long the season was: a sprint is about half the races, with one cut and one dash. */
  readonly length: SeasonLength;
  /** How many races the season has, at its length. */
  readonly rounds: number;
  /** How many cuts it has, and how many dashes. */
  readonly cuts: number;
  readonly dashCount: number;
  /** The race the first cut comes after, from 1: everybody flies this many before anybody can be cut. */
  readonly firstCut: number;
  /** The hull the player flew. */
  readonly hull: HullId;
  /**
   * Whether the season has been run to its end: the last race flown, by the
   * player or — after a cut — without them (`finishSeason`). Until then there
   * is no champion, and `rank` is where the player stands, not where they finished.
   */
  readonly complete: boolean;
  /** The player's place in the table, from 1. A cut player's is where the cut left them. */
  readonly rank: number;
  /** How many started. */
  readonly field: number;
  readonly points: number;
  readonly champion: boolean;
  /** Who won, when the season is complete. */
  readonly championId: string | undefined;
  readonly championName: string | undefined;
  /** In the final — the four of a full season, the seven of a sprint: never cut. Only meaningful once the last cut has fallen. */
  readonly finalFour: boolean;
  /** The race after which the player was cut, from 1; 0 if they never were. */
  readonly cutAfter: number;
  readonly cutsSurvived: number;
  /** Credits the player held as each cut they survived fell, in order. */
  readonly bankedAtCuts: readonly number[];

  /** Races flown, and where each was finished, in order. */
  readonly races: number;
  readonly places: readonly number[];
  readonly wins: number;
  readonly podiums: number;
  /** The best place of the season, or 0 with no race flown. */
  readonly bestPlace: number;
  /** How long each race took, in seconds, in order; and the quickest of them, or 0. */
  readonly times: readonly number[];
  readonly fastest: number;
  readonly wrecksDealt: number;
  readonly wrecksTaken: number;
  /** Races in which the player wrecked nobody and was wrecked by nobody. */
  readonly cleanRaces: number;
  readonly passes: number;

  /** Solo runs flown, where each was finished, and how many of those were in the first five. */
  readonly soloRuns: number;
  readonly soloPlaces: readonly number[];
  readonly soloTopFive: number;

  /** What was taken from each dash; how many of those were a reward reached first, not a leftover; and how many were mods. */
  readonly dashes: readonly DashPrize[];
  readonly dashRewards: number;
  readonly dashKinds: Readonly<Record<PrizeKind, number>>;

  /** Mods held at the end, on the ship and on the bench; their stars; and those with three. */
  readonly modsBuilt: number;
  readonly stars: number;
  readonly threeStarMods: number;
  /** The most mods taken to a grid, and the most three-star mods. */
  readonly modsRaced: number;
  readonly threeStarsRaced: number;
  /** Each set the player raced with, at the highest level reached: 1 is two of a faction, 2 is four. */
  readonly sets: readonly { readonly faction: Faction; readonly level: number }[];
  /** Augments taken, in order; the hull's own rule is not one of them. */
  readonly augments: readonly string[];
  readonly slots: number;

  /** Credits paid over the season, and credits still held. */
  readonly creditsEarned: number;
  readonly creditsLeft: number;

  /** The whole table, best first. */
  readonly table: readonly TableRow[];
}

/** The race after which a racer was cut, from 1, or 0. A cut racer stops racing: it is the cut its races ran up to. */
const cutAfterOf = (racer: Racer, cuts: readonly number[]): number =>
  racer.out ? (cuts.find((round) => round >= racer.places.length) ?? racer.places.length) : 0;

/** What the season was for the player. */
export function summaryOf(season: Season): SeasonSummary {
  const me = playerOf(season);
  const { garage, ledger, places } = me;
  const table = standings(season);
  const shape = shapeOf(season);
  const complete = season.over && season.round >= shape.rounds;
  const first = complete ? table[0] : undefined;
  const rank = table.findIndex((racer) => racer.isPlayer) + 1;
  const held = [...garage.parts, ...garage.bench];
  const dashKinds: Record<PrizeKind, number> = { points: 0, credits: 0, xp: 0, part: 0 };
  for (const prize of ledger.dashes) dashKinds[prize.kind] += 1;
  const lastCut = shape.cutAfter[shape.cutAfter.length - 1] ?? 0;
  return {
    seed: season.seed,
    league: season.league,
    length: lengthOf(season),
    rounds: shape.rounds,
    cuts: shape.cutAfter.length,
    dashCount: shape.dashAfter.length,
    firstCut: shape.cutAfter[0] ?? shape.rounds,
    hull: hullFrom(garage.augments) ?? DEFAULT_HULL,
    complete,
    rank,
    field: season.racers.length || FIELD,
    points: me.points,
    champion: complete && first?.id === me.id,
    championId: first?.id,
    championName: first?.name,
    finalFour: !me.out && season.round >= lastCut,
    cutAfter: cutAfterOf(me, shape.cutAfter),
    cutsSurvived: ledger.cutsSurvived,
    bankedAtCuts: ledger.bankedAtCuts,

    races: places.length,
    places,
    wins: ledger.wins,
    podiums: ledger.podiums,
    bestPlace: places.length === 0 ? 0 : Math.min(...places),
    times: ledger.times,
    fastest: ledger.times.length === 0 ? 0 : Math.min(...ledger.times),
    wrecksDealt: ledger.wrecksDealt,
    wrecksTaken: ledger.wrecksTaken,
    cleanRaces: ledger.cleanRaces,
    passes: ledger.passes,

    soloRuns: ledger.solos.length,
    soloPlaces: ledger.solos,
    soloTopFive: ledger.solos.filter((place) => place <= 5).length,

    dashes: ledger.dashes,
    dashRewards: ledger.dashes.filter((prize) => !prize.leftover).length,
    dashKinds,

    modsBuilt: held.length,
    stars: held.reduce((sum, mod) => sum + starsOf(mod.copies), 0),
    threeStarMods: held.filter((mod) => starsOf(mod.copies) === 3).length,
    modsRaced: ledger.mods,
    threeStarsRaced: ledger.threeStars,
    sets: FACTIONS.filter((faction) => ledger.sets[faction] > 0).map((faction) => ({ faction, level: ledger.sets[faction] })),
    augments: garage.augments.filter((id) => augmentById(id).kind !== 'hull'),
    slots: garage.slots,

    creditsEarned: ledger.earned,
    creditsLeft: garage.credits,

    table: table.map((racer, index) => ({
      id: racer.id,
      name: racer.name,
      isPlayer: racer.isPlayer,
      rank: index + 1,
      points: racer.points,
      cutAfter: cutAfterOf(racer, shape.cutAfter),
      hull: hullFrom(racer.garage.augments),
    })),
  };
}
