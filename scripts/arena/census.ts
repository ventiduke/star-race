/**
 * The census: whole seasons with nobody watching, and everything that can be
 * counted about them. One season in, one record out (`censusSeason`); the
 * records of a run, in season order, into one summary (`summariseCensus`).
 *
 * Who won and how often, who finished above whom, what the rivals held going
 * into every race, and what was flown — each part, each set, each augment —
 * with how the ships that flew it did.
 */

import { STYLES, type Style } from '../../src/arena/sim/bots';
import { setsOf, starsOf } from '../../src/arena/sim/build';
import { ARENA, ringPlan, stageOf } from '../../src/arena/sim/circuit';
import { AUGMENTS } from '../../src/arena/sim/augments';
import { benchUsed, costOf, garageStats } from '../../src/arena/sim/garage';
import { LEAGUE_IDS, signatureOf, type League } from '../../src/arena/sim/brain';
import { HULL_IDS, type HullId } from '../../src/arena/sim/hulls';
import { CLASSES, FACTIONS, PARTS, partById } from '../../src/arena/sim/parts';
import { estimateLap } from '../../src/arena/sim/route';
import { isWild, newSeason, playRound, RIVALS, shapeOf, soloDue, standings, type Season } from '../../src/arena/sim/season';
import { FIELD, PACING_LAPS, ROUNDS, SEASON_LENGTHS, SEASON_SHAPES, STAGE_RACES, type SeasonLength } from '../../src/arena/sim/tuning';
import { foldSums, meanSe, share, type Est } from './stats';

export interface CensusParams {
  /** The style that shops for the player's seat. */
  readonly seat: string;
  /** The hull the seat flies. The default hull, if not said. */
  readonly hull?: string;
  /** The league the rivals shop in. The default league, if not said. */
  readonly league?: string;
  /** How long the season is: full or sprint. A full one, if not said. */
  readonly length?: string;
}

/** The race (from 0) on whose grid a rival's signature is counted, and the one its ship is read at. */
const SIGNATURE_AT = 5;
const MIX_AT = 7;

type RacerSums = {
  /** Grids of race six it was on, and those it was on with two or more of its signature mods fitted. */
  sigShips: number; sig2: number;
  /** Grids of race eight it was on, and the mods of each type it had fitted there, added up. */
  mixShips: number; mix: number[];
  races: number; place: number; wrecks: number; wide: number; income: number;
  forkRaces: number; navRaces: number;
  soloRuns: number; soloPlace: number; soloPay: number;
  dashRuns: number; dashLeft: number;
  endCredits: number; slots: number; mods: number; stars: number;
  stage: number[];
};
type EconSums = {
  ships: number; credits: number; mods: number; stars: number; slots: number; bench: number; loose: number;
  steering: number; lap: number; fields: number; lapBest: number; lapWorst: number; paid: number;
  /** Rivals with nothing fitted at all. */
  bare: number;
  /** Mods at three stars, fitted. */
  three: number;
};
type PartSums = { carried: number; carried3: number; place: number; end: number; end3: number; champion: number };
type SetSums = { two: number; twoPlace: number; four: number; fourPlace: number; six: number; sixPlace: number; endTwo: number; endFour: number; endSix: number };
type AugmentSums = { taken: number; rank: number; champion: number };
type HealthSums = { races: number; winnerTime: number; spread: number; dashTakes: number; dashLeft: number; shipRaces: number };
type CensusSums = {
  racer: Record<string, RacerSums>;
  economy: Record<string, EconSums>;
  parts: Record<string, PartSums>;
  sets: Record<string, SetSums>;
  augments: Record<string, AugmentSums>;
  health: HealthSums;
};

/** One season, counted. Everything under `sums` adds up across seasons; the rest is read season by season. */
export interface CensusRecord {
  /** Racer id to the style that shopped for it. */
  readonly who: Record<string, string>;
  /** Where each finished the season, from 1. */
  readonly rank: Record<string, number>;
  readonly points: Record<string, number>;
  /** The race after which each was cut, or 0. */
  readonly cut: Record<string, number>;
  /** Credits the racers still in at the end were holding, on average. */
  readonly unspent: number;
  /** Whether the winner of race one, and the leader when the first stage ended, took the title. */
  readonly firstWinnerTitle: number;
  readonly stageLeaderTitle: number;
  readonly sums: CensusSums;
}

/** A league named on a command line: one of the three, or nothing said. */
export function leagueAsked(league: string | undefined): League | undefined {
  if (league === undefined || league === '') return undefined;
  if (!(LEAGUE_IDS as readonly string[]).includes(league)) throw new Error(`No such league: ${league}. There are: ${LEAGUE_IDS.join(', ')}`);
  return league as League;
}

/** A length of season named on a command line: full or sprint, or nothing said. */
export function lengthAsked(length: string | undefined): SeasonLength | undefined {
  if (length === undefined || length === '') return undefined;
  if (!(SEASON_LENGTHS as readonly string[]).includes(length)) throw new Error(`No such length: ${length}. There are: ${SEASON_LENGTHS.join(', ')}`);
  return length as SeasonLength;
}

/** A hull named on a command line: one of the three, or nothing said. */
export function hullAsked(hull: string | undefined): HullId | undefined {
  if (hull === undefined || hull === '') return undefined;
  if (!(HULL_IDS as readonly string[]).includes(hull)) throw new Error(`No such hull: ${hull}. There are: ${HULL_IDS.join(', ')}`);
  return hull as HullId;
}

const eventKey = (round: number): string => `race ${String(round + 1).padStart(2, '0')}`;
/** A pacing lap's row: 'lap 1' sorts before 'race 01', which is the order they are flown in. */
const lapKey = (lap: number): string => `lap ${lap}`;
/** A place as a share of the way down the field: 0 is first, 1 is last. */
const share01 = (place: number, n: number): number => (n <= 1 ? 0 : (place - 1) / (n - 1));

export function censusSeason(seed: number, _index: number, params: CensusParams): CensusRecord {
  const seat = params.seat as Style;
  if (STYLES[seat] === undefined) throw new Error(`No such style: ${params.seat}`);
  const hull = hullAsked(params.hull);
  const league = leagueAsked(params.league);
  const length = lengthAsked(params.length);
  let season: Season = newSeason(seed, {
    style: seat,
    ...(hull === undefined ? {} : { hull }),
    ...(league === undefined ? {} : { league }),
    ...(length === undefined ? {} : { length }),
  });
  const shape = shapeOf(season);
  const who: Record<string, string> = {};
  const cut: Record<string, number> = {};
  const racer: Record<string, RacerSums> = {};
  for (const r of season.racers) {
    who[r.id] = r.style ?? 'player';
    cut[r.id] = 0;
    racer[r.id] = {
      sigShips: 0, sig2: 0, mixShips: 0, mix: CLASSES.map(() => 0),
      races: 0, place: 0, wrecks: 0, wide: 0, income: 0, forkRaces: 0, navRaces: 0,
      soloRuns: 0, soloPlace: 0, soloPay: 0, dashRuns: 0, dashLeft: 0,
      endCredits: 0, slots: 0, mods: 0, stars: 0,
      stage: Array.from({ length: shape.stages.length }, () => 0),
    };
  }
  const economy: Record<string, EconSums> = {};
  const parts: Record<string, PartSums> = {};
  for (const part of PARTS) parts[part.id] = { carried: 0, carried3: 0, place: 0, end: 0, end3: 0, champion: 0 };
  const sets: Record<string, SetSums> = {};
  for (const faction of FACTIONS) sets[faction] = { two: 0, twoPlace: 0, four: 0, fourPlace: 0, six: 0, sixPlace: 0, endTwo: 0, endFour: 0, endSix: 0 };
  const augments: Record<string, AugmentSums> = {};
  for (const augment of AUGMENTS) augments[augment.id] = { taken: 0, rank: 0, champion: 0 };
  const health: HealthSums = { races: 0, winnerTime: 0, spread: 0, dashTakes: 0, dashLeft: 0, shipRaces: 0 };
  let firstWinner = '';
  let stageLeader = '';

  while (!season.over) {
    const before = season;
    const racing = before.pacing === 0 && !soloDue(before);
    const pacing = before.pacing > 0;
    const key = pacing ? lapKey(PACING_LAPS - before.pacing + 1) : eventKey(before.round);
    if (racing || pacing) {
      // The rivals shopped when the round before ended: this is what they take to the grid — and, on a
      // pacing lap they do not fly, what they would have.
      const row: EconSums = {
        ships: 0, credits: 0, mods: 0, stars: 0, slots: 0, bench: 0, loose: 0, steering: 0,
        lap: 0, fields: 1, lapBest: Infinity, lapWorst: -Infinity, paid: 0, bare: 0, three: 0,
      };
      for (const r of before.racers) {
        if (r.out) continue;
        const mine = racer[r.id] as RacerSums;
        if (racing && before.round === SIGNATURE_AT && r.style !== undefined) {
          const signature = signatureOf(r.style);
          mine.sigShips += 1;
          mine.sig2 += r.garage.parts.filter((p) => signature.includes(p.id)).length >= 2 ? 1 : 0;
        }
        if (racing && before.round === MIX_AT) {
          mine.mixShips += 1;
          for (const p of r.garage.parts) (mine.mix as number[])[CLASSES.indexOf(partById(p.id).cls)]! += 1;
        }
        if (r.isPlayer) continue;
        const g = r.garage;
        const stats = garageStats(g);
        const lap = estimateLap(ARENA, stats, ringPlan(ARENA)).time;
        row.ships += 1;
        row.credits += g.credits;
        row.mods += g.parts.length;
        row.bare += g.parts.length === 0 ? 1 : 0;
        row.three += g.parts.filter((p) => starsOf(p.copies) === 3).length;
        row.stars += g.parts.reduce((sum, p) => sum + starsOf(p.copies), 0);
        row.slots += g.slots;
        row.bench += benchUsed(g);
        row.loose += g.loose.length;
        row.steering += stats.nav > 0 ? 1 : 0;
        row.lap += lap;
        row.lapBest = Math.min(row.lapBest, lap);
        row.lapWorst = Math.max(row.lapWorst, lap);
      }
      economy[key] = row;
    }
    const result = playRound(season, undefined, false, { film: false });
    season = result.season;
    if (result.pacing !== undefined) continue;
    const n = result.entrants.length;
    if (result.solo !== undefined) {
      result.entrants.forEach((entrant, ship) => {
        const row = racer[entrant.id] as RacerSums;
        row.soloRuns += 1;
        row.soloPlace += share01(result.race.reports[ship]?.place ?? n, n);
        row.soloPay += result.payouts[ship]?.total ?? 0;
      });
      continue;
    }
    const times = result.race.reports.map((r) => r.time);
    health.races += 1;
    health.winnerTime += Math.min(...times);
    health.spread += Math.max(...times) - Math.min(...times);
    const forked = result.layout.forks.length > 0;
    result.entrants.forEach((entrant, ship) => {
      const report = result.race.reports[ship];
      const place = report?.place ?? n;
      const at = share01(place, n);
      const row = racer[entrant.id] as RacerSums;
      const paid = result.payouts[ship]?.total ?? 0;
      row.races += 1;
      row.place += at;
      row.wrecks += report?.wrecks ?? 0;
      row.wide += report?.wide ?? 0;
      row.income += paid;
      (row.stage as number[])[stageOf(result.round, shape)] =
        ((row.stage as number[])[stageOf(result.round, shape)] ?? 0) + (result.scored[ship] ?? 0);
      if (forked) {
        row.forkRaces += 1;
        row.navRaces += (result.race.stats[ship]?.nav ?? 0) > 0 ? 1 : 0;
      }
      if (entrant.id !== 'player' && economy[key] !== undefined) (economy[key] as EconSums).paid += paid;
      if (result.round === 0 && place === 1) firstWinner = entrant.id;
      if (result.cuts.includes(entrant.id)) cut[entrant.id] = result.round + 1;
      health.shipRaces += 1;
      for (const part of entrant.parts) {
        const tally = parts[part.id] as PartSums;
        tally.carried += 1;
        tally.carried3 += starsOf(part.copies) === 3 ? 1 : 0;
        tally.place += at;
      }
      for (const league of setsOf(entrant.parts, entrant.augments ?? [], entrant.bench ?? []).leagues) {
        const tally = sets[league.key] as SetSums;
        if (league.level === 1) {
          tally.two += 1;
          tally.twoPlace += at;
        } else if (league.level === 2) {
          tally.four += 1;
          tally.fourPlace += at;
        } else if (league.level >= 3) {
          tally.six += 1;
          tally.sixPlace += at;
        }
      }
    });
    if (result.round === (shape.stages[0]?.races ?? STAGE_RACES) - 1) stageLeader = standings(result.season)[0]?.id ?? '';
    for (const take of result.dash?.takes ?? []) {
      const row = racer[take.id] as RacerSums;
      row.dashRuns += 1;
      row.dashLeft += take.leftover ? 1 : 0;
      health.dashTakes += 1;
      health.dashLeft += take.leftover ? 1 : 0;
    }
  }

  const final = standings(season);
  const rank: Record<string, number> = {};
  const points: Record<string, number> = {};
  const still = final.filter((r) => !r.out);
  final.forEach((r, i) => {
    rank[r.id] = i + 1;
    points[r.id] = r.points;
    const row = racer[r.id] as RacerSums;
    row.endCredits += r.garage.credits;
    row.slots += r.garage.slots;
    row.mods += r.garage.parts.length;
    row.stars += r.garage.parts.reduce((sum, p) => sum + starsOf(p.copies), 0);
    for (const part of r.garage.parts) {
      const tally = parts[part.id] as PartSums;
      tally.end += 1;
      tally.end3 += starsOf(part.copies) === 3 ? 1 : 0;
      tally.champion += i === 0 ? 1 : 0;
    }
    for (const league of setsOf(r.garage.parts, r.garage.augments, r.garage.bench).leagues) {
      const tally = sets[league.key] as SetSums;
      tally.endTwo += league.level >= 1 ? 1 : 0;
      tally.endFour += league.level >= 2 ? 1 : 0;
      tally.endSix += league.level >= 3 ? 1 : 0;
    }
    for (const id of r.garage.augments) {
      const tally = augments[id];
      if (tally === undefined) continue;
      tally.taken += 1;
      tally.rank += i + 1;
      tally.champion += i === 0 ? 1 : 0;
    }
  });
  return {
    who,
    rank,
    points,
    cut,
    unspent: still.reduce((sum, r) => sum + r.garage.credits, 0) / Math.max(1, still.length),
    firstWinnerTitle: final[0]?.id === firstWinner ? 1 : 0,
    stageLeaderTitle: final[0]?.id === stageLeader ? 1 : 0,
    sums: { racer, economy, parts, sets, augments, health },
  };
}

// --- The summary --------------------------------------------------------------

export interface StyleRow {
  readonly id: string;
  readonly style: string;
  readonly label: string;
  /** The share of seasons it was on the grid: nine of the twelve rivals are drawn for each. Everything below is of those seasons. */
  readonly flew: number;
  readonly titles: Est;
  readonly finalFour: Est;
  /** Cut at each cut of the season's length (`CensusSummary.length`), in order. */
  readonly cut: readonly Est[];
  readonly rank: Est;
  readonly points: Est;
  /** Where it finished a race, as a share of the way down the field: 0 first, 1 last. */
  readonly place: number;
  readonly wrecks: number;
  readonly wide: number;
  readonly income: number;
  readonly steering: number;
  readonly soloPlace: number;
  readonly soloPay: number;
  readonly dashLeft: number;
  readonly endCredits: number;
  readonly slots: number;
  readonly mods: number;
  readonly stars: number;
  /** Points a season in each stage. */
  readonly stage: readonly number[];
  /** Of the grids of race six it was on, the share it was on with two or more of its signature mods fitted. */
  readonly signature: number;
  /** Mods of each type fitted on the grid of race eight, on average: drive, aero, bulwark, arms, tech, nav. */
  readonly mix: readonly number[];
}

export interface CensusSummary {
  readonly seasons: number;
  /** Full seasons or sprints: which cuts `StyleRow.cut` is of. */
  readonly length: SeasonLength;
  readonly from: number;
  readonly seat: string;
  readonly styles: readonly StyleRow[];
  /** `matrix[a][b]`: of the seasons both were drawn for, the share a finished above b. */
  readonly matrix: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly economy: readonly {
    event: string; ships: number; credits: number; mods: number; stars: number; slots: number; bench: number;
    loose: number; steering: number; paid: number; lap: number; lapBest: number; lapWorst: number;
    /** The share of rivals with nothing fitted, and the three-star mods a rival has fitted. */
    bare: number; three: number;
  }[];
  readonly parts: readonly {
    id: string; name: string; tier: number; cost: number;
    /** Of every ship in every race, the share carrying it; of those, the share at three stars; and where they finished (0 first, 1 last). */
    carried: number; carried3: number; place: number;
    /** Ships a season carrying it at the end, the share of those at three stars, and the share of champions carrying it. */
    end: number; end3: number; champion: number;
  }[];
  readonly sets: readonly {
    faction: string; two: number; twoPlace: number; four: number; fourPlace: number; six: number; sixPlace: number; endTwo: number; endFour: number; endSix: number;
  }[];
  readonly augments: readonly { id: string; name: string; kind: string; taken: number; rank: number; champion: number }[];
  readonly health: {
    titleSpread: number; rankSpread: number; firstWinnerTitle: Est; stageLeaderTitle: Est; unspent: Est;
    winnerTime: Est; spread: Est; dashLeft: number;
    /**
     * How far apart the rivals are as ships. `signature`: the mean over the nine of the share of race-six grids
     * each was on with two of its signature mods fitted. `distance`: the mean, over every pair of rivals, of how
     * many mods their race-eight ships differ by when sorted by type (the sum of the differences of the six counts).
     */
    identity: { signature: number; distance: number };
  };
}

/** A racer by its style — except the wildcard, whose style is whatever house the season dealt it. */
const labelOf = (id: string, style: string): string =>
  isWild(id) ? 'Wildcard' : `${STYLES[style as Style]?.label ?? style}${id === 'player' ? ' (seat)' : ''}`;

/** Every racer seen in any season, the seat first and the rivals in roster order. */
const idsOf = (records: readonly CensusRecord[]): string[] => {
  const seen = new Set(records.flatMap((r) => Object.keys(r.who)));
  const order = ['player', ...RIVALS.map((rival) => rival.id)];
  return [...order.filter((id) => seen.has(id)), ...[...seen].filter((id) => !order.includes(id)).sort()];
};

export function summariseCensus(records: readonly CensusRecord[], from: number, seat: string, length: SeasonLength = 'full'): CensusSummary {
  const cuts = SEASON_SHAPES[length].cutAfter;
  const seasons = records.length;
  const first = records[0];
  if (first === undefined) throw new Error('No seasons to summarise');
  const total = foldSums(records.map((r) => r.sums)) as CensusSums;
  const ids = idsOf(records);
  const div = (a: number, b: number): number => (b === 0 ? NaN : a / b);

  // A rival is counted over the seasons it was drawn for: its titles are of those, and so is everything else.
  const styles: StyleRow[] = ids.map((id) => {
    const sums = total.racer[id] as RacerSums;
    const flown = records.filter((r) => r.who[id] !== undefined);
    const n = flown.length;
    const style = (flown[0] ?? first).who[id] as string;
    return {
      id,
      style: isWild(id) ? 'wild' : style,
      label: labelOf(id, style),
      flew: n / seasons,
      titles: share(flown.filter((r) => r.rank[id] === 1).length, n),
      finalFour: share(flown.filter((r) => r.cut[id] === 0).length, n),
      cut: cuts.map((round) => share(flown.filter((r) => r.cut[id] === round).length, n)),
      rank: meanSe(flown.map((r) => r.rank[id] as number)),
      points: meanSe(flown.map((r) => r.points[id] as number)),
      place: div(sums.place, sums.races),
      wrecks: div(sums.wrecks, sums.races),
      wide: div(sums.wide, sums.races),
      income: div(sums.income, sums.races),
      steering: div(sums.navRaces, sums.forkRaces),
      soloPlace: div(sums.soloPlace, sums.soloRuns),
      soloPay: div(sums.soloPay, sums.soloRuns),
      dashLeft: div(sums.dashLeft, sums.dashRuns),
      endCredits: div(sums.endCredits, n),
      slots: div(sums.slots, n),
      mods: div(sums.mods, n),
      stars: div(sums.stars, n),
      stage: sums.stage.map((points) => div(points, n)),
      signature: div(sums.sig2, sums.sigShips),
      mix: sums.mix.map((mods) => div(mods, sums.mixShips)),
    };
  });
  styles.sort((a, b) => a.rank.mean - b.rank.mean);
  const rivals = styles.filter((s) => s.id !== 'player');
  let apart = 0;
  let pairs = 0;
  rivals.forEach((a, i) => {
    for (const b of rivals.slice(i + 1)) {
      apart += a.mix.reduce((sum, mods, k) => sum + Math.abs(mods - (b.mix[k] ?? 0)), 0);
      pairs += 1;
    }
  });

  const matrix: Record<string, Record<string, number>> = {};
  for (const a of ids) {
    const row: Record<string, number> = {};
    for (const b of ids) {
      if (a === b) continue;
      // Of the seasons both were drawn for.
      const both = records.filter((r) => r.rank[a] !== undefined && r.rank[b] !== undefined);
      row[b] = div(both.filter((r) => (r.rank[a] as number) < (r.rank[b] as number)).length, both.length);
    }
    matrix[a] = row;
  }

  const economy = Object.keys(total.economy)
    .sort()
    .map((event) => {
      const e = total.economy[event] as EconSums;
      // The best and worst lap were added up a season at a time: divided by the seasons, they are the usual best and worst.
      return {
        event, ships: e.ships / e.fields, credits: e.credits / e.ships, mods: e.mods / e.ships, stars: e.stars / e.ships,
        slots: e.slots / e.ships, bench: e.bench / e.ships, loose: e.loose / e.ships, steering: e.steering / e.ships,
        paid: e.paid / e.ships, lap: e.lap / e.ships, lapBest: e.lapBest / e.fields, lapWorst: e.lapWorst / e.fields,
        bare: e.bare / e.ships, three: e.three / e.ships,
      };
    });

  const shipRaces = total.health.shipRaces;
  return {
    seasons,
    length,
    from,
    seat,
    styles,
    matrix,
    economy,
    parts: PARTS.map((part) => {
      const p = total.parts[part.id] as PartSums;
      return {
        id: part.id, name: part.name, tier: part.tier, cost: costOf(part.id),
        carried: p.carried / shipRaces, carried3: div(p.carried3, p.carried), place: div(p.place, p.carried),
        end: p.end / seasons, end3: div(p.end3, p.end), champion: p.champion / seasons,
      };
    }),
    sets: FACTIONS.map((faction) => {
      const s = total.sets[faction] as SetSums;
      return {
        faction, two: s.two / shipRaces, twoPlace: div(s.twoPlace, s.two), four: s.four / shipRaces,
        fourPlace: div(s.fourPlace, s.four), six: s.six / shipRaces, sixPlace: div(s.sixPlace, s.six),
        endTwo: s.endTwo / (seasons * FIELD), endFour: s.endFour / (seasons * FIELD), endSix: s.endSix / (seasons * FIELD),
      };
    }),
    augments: AUGMENTS.map((augment) => {
      const a = total.augments[augment.id] as AugmentSums;
      return {
        id: augment.id, name: augment.name, kind: augment.kind,
        taken: a.taken / seasons, rank: div(a.rank, a.taken), champion: a.champion / seasons,
      };
    }),
    health: {
      titleSpread: Math.max(...styles.map((s) => s.titles.mean)) - Math.min(...styles.map((s) => s.titles.mean)),
      rankSpread: Math.max(...styles.map((s) => s.rank.mean)) - Math.min(...styles.map((s) => s.rank.mean)),
      firstWinnerTitle: share(records.filter((r) => r.firstWinnerTitle === 1).length, seasons),
      stageLeaderTitle: share(records.filter((r) => r.stageLeaderTitle === 1).length, seasons),
      unspent: meanSe(records.map((r) => r.unspent)),
      winnerTime: meanSe(records.map((r) => r.sums.health.winnerTime / r.sums.health.races)),
      spread: meanSe(records.map((r) => r.sums.health.spread / r.sums.health.races)),
      dashLeft: div(total.health.dashLeft, total.health.dashTakes),
      identity: {
        signature: rivals.reduce((sum, s) => sum + (Number.isNaN(s.signature) ? 0 : s.signature), 0) / Math.max(1, rivals.length),
        distance: div(apart, pairs),
      },
    },
  };
}

/**
 * What one season says, as numbers by name: what a sweep compares, season
 * against the same season. A rank for every racer, and the field's own health.
 */
export function censusMetrics(record: CensusRecord): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of Object.keys(record.who)) out[`rank: ${labelOf(id, record.who[id] as string)}`] = record.rank[id] as number;
  out['title to the race-1 winner'] = record.firstWinnerTitle;
  out['title to the leader after stage one'] = record.stageLeaderTitle;
  out['credits unspent at the end'] = record.unspent;
  // What the rivals take to a grid: a pacing lap or a race, by its row of the race-by-race table.
  const grid = (event: string, of: (row: EconSums) => number): number => {
    const row = record.sums.economy[event];
    return row === undefined || row.ships === 0 ? NaN : of(row) / row.ships;
  };
  out['rivals bare on pacing lap 1'] = grid(lapKey(1), (row) => row.bare);
  out['mods a rival, pacing lap 1'] = grid(lapKey(1), (row) => row.mods);
  out['mods a rival, race 1'] = grid(eventKey(0), (row) => row.mods);
  out['stars a rival, race 1'] = grid(eventKey(0), (row) => row.stars);
  out['slots a rival, race 1'] = grid(eventKey(0), (row) => row.slots);
  out['mods a rival, race 8'] = grid(eventKey(7), (row) => row.mods);
  out['stars a rival, race 8'] = grid(eventKey(7), (row) => row.stars);
  out[`mods a rival, race ${ROUNDS}`] = grid(eventKey(ROUNDS - 1), (row) => row.mods);
  out[`stars a rival, race ${ROUNDS}`] = grid(eventKey(ROUNDS - 1), (row) => row.stars);
  out[`three-star mods a rival, race ${ROUNDS}`] = grid(eventKey(ROUNDS - 1), (row) => row.three);
  const sig = Object.values(record.sums.racer).reduce((sum, r) => ({ on: sum.on + r.sigShips, two: sum.two + r.sig2 }), { on: 0, two: 0 });
  out['rivals with two signature mods at race 6'] = sig.on === 0 ? 0 : sig.two / sig.on;
  out["winner's race time, s"] = record.sums.health.winnerTime / record.sums.health.races;
  out['first to last, s'] = record.sums.health.spread / record.sums.health.races;
  out['wrecks a ship a race'] =
    Object.values(record.sums.racer).reduce((sum, r) => sum + r.wrecks, 0) / record.sums.health.shipRaces;
  out['wide a ship a race'] =
    Object.values(record.sums.racer).reduce((sum, r) => sum + r.wide, 0) / record.sums.health.shipRaces;
  return out;
}
