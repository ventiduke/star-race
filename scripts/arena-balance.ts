/**
 * Whole seasons of the arena game, nobody watching: is choosing well worth it,
 * and is any one way of choosing the only way?
 *
 *   npx tsx scripts/arena-balance.ts [--seasons 200] [--seat allrounder]
 *
 * Ten seats: the nine rivals shop as themselves and `--seat` puts a style in
 * the player's chair, where it shops once a round as they do. What comes out
 * is, per style, how often it won the title, where it finished on average,
 * how often the cut took it and when; then roads, dashes, solo runs and which
 * parts the champions were carrying.
 *
 * `--seat` with any style but the All-rounder puts two of that style in the
 * field and no All-rounder: the nine rivals are always the same nine.
 *
 * No film is kept: 200 seasons take about half a minute, on one core.
 *
 * This is the older report, kept for what only it prints: roads, dashes and
 * solo runs by style. Titles, head to head, the economy race by race and what
 * is flown are `npm run arena:census`, which flies its seasons across the
 * cores, takes `--set NAME=value` and writes JSON; what a part is worth is
 * `npm run arena:worth`; and the two are kept as a baseline by
 * `npm run arena:report`.
 */

import { starsOf } from '../src/arena/sim/build';
import { STYLES, type Style } from '../src/arena/sim/bots';
import { PARTS } from '../src/arena/sim/parts';
import { newSeason, playRound, standings, type Season } from '../src/arena/sim/season';
import { CUT_AFTER, FIELD, STAGE_RACES } from '../src/arena/sim/tuning';

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};

const seasons = Number(arg('seasons', '200'));
const seat = arg('seat', 'allrounder') as Style;
if (STYLES[seat] === undefined) throw new Error(`No such style: ${seat}`);

interface Tally {
  titles: number;
  rank: number;
  cut: number[];
  place: number;
  races: number;
  time: number;
  wrecks: number;
  wide: number;
  slots: number;
  stars: number;
}
const tally = new Map<string, Tally>();
/** Navigation, per style: races flown on a circuit with forks, how many of them with a Nav part fitted, and outings taken. */
const ways = new Map<string, { forked: number; nav: number; outings: number; forks: number }>();
/** Each road: how often it was dealt to a ship, how often a ship that chose took it, and one that did not. */
const roads = new Map<string, { chosenOf: number; chosen: number; lostOf: number; lost: number; place: number; ringPlace: number; ringOf: number }>();
const partWins = new Map<string, number>();
const partSeen = new Map<string, number>();
let raceTime = 0;
let raceCount = 0;
let spread = 0;
// Snowballing: does an early lead decide the season, and how much richer is the front?
let pacingWins = 0;
let pacingLaps = 0;
let firstWinnerTitles = 0;
let leaderAtThreeTitles = 0;
const earnedByRank: number[] = [];
const rankCount: number[] = [];
/** The dashes, per style: how many it flew, what it took in all, and how often it took nothing. */
const dashes = new Map<string, { runs: number; points: number; credits: number; xp: number; part: number; nothing: number }>();
let stageEnds = 0;
let cutEnds = 0;
/** The solo runs, per style: where it finished as a share of the field, what it was paid, wrecks and seconds a run. */
const solos = new Map<string, { runs: number; place: number; pay: number; wrecks: number; time: number }>();

for (let s = 0; s < seasons; s += 1) {
  let season: Season = newSeason(1000 + s * 7919, seat);
  let firstWinner = '';
  let leaderAtThree = '';
  const earned = new Map<string, number>();
  while (!season.over) {
    // Nobody watches these: no film is kept, and nothing below reads one.
    const result = playRound(season, undefined, false, { film: false });
    // A pacing lap is not a race: it moves the season on and is not counted.
    if (result.pacing !== undefined) {
      pacingWins += result.race.reports[0]?.place === 1 ? 1 : 0;
      pacingLaps += 1;
      season = result.season;
      continue;
    }
    // A solo run is not a race either: it pays, and is counted on its own.
    if (result.solo !== undefined) {
      result.entrants.forEach((entrant, ship) => {
        earned.set(entrant.id, (earned.get(entrant.id) ?? 0) + (result.payouts[ship]?.total ?? 0));
        const key = season.racers.find((r) => r.id === entrant.id)?.style ?? 'player';
        const row = solos.get(key) ?? { runs: 0, place: 0, pay: 0, wrecks: 0, time: 0 };
        row.runs += 1;
        row.place += (result.race.reports[ship]?.place ?? 0) / result.entrants.length;
        row.pay += result.payouts[ship]?.total ?? 0;
        row.wrecks += result.race.reports[ship]?.wrecks ?? 0;
        row.time += result.race.reports[ship]?.time ?? 0;
        solos.set(key, row);
      });
      season = result.season;
      continue;
    }
    result.entrants.forEach((entrant, ship) => {
      earned.set(entrant.id, (earned.get(entrant.id) ?? 0) + (result.payouts[ship]?.total ?? 0));
      if (result.round === 0 && result.race.reports[ship]?.place === 1) firstWinner = entrant.id;
    });
    // The leader when the first stage ends: is the season decided by then?
    if (result.round === STAGE_RACES - 1) leaderAtThree = standings(result.season)[0]?.id ?? '';
    // The dash that ended the stage: what each style took. A cut, where there was one, fell before it.
    if (result.dash !== undefined) {
      stageEnds += 1;
      if (result.cuts.length > 0) cutEnds += 1;
      for (const take of result.dash.takes) {
        const key = season.racers.find((r) => r.id === take.id)?.style ?? 'player';
        const row = dashes.get(key) ?? { runs: 0, points: 0, credits: 0, xp: 0, part: 0, nothing: 0 };
        row.runs += 1;
        // "Nothing" here is a ship that missed, and was given one of what was left.
        if (take.leftover) row.nothing += 1;
        row[take.kind] += take.kind === 'part' ? 1 : take.amount;
        dashes.set(key, row);
      }
    }
    const times = result.race.reports.map((r) => r.time);
    raceTime += Math.min(...times);
    spread += Math.max(...times) - Math.min(...times);
    raceCount += 1;
    result.entrants.forEach((entrant, ship) => {
      const racer = season.racers.find((r) => r.id === entrant.id);
      const key = racer?.style ?? 'player';
      const row = tally.get(key) ?? {
        titles: 0, rank: 0, cut: [], place: 0, races: 0, time: 0, wrecks: 0, wide: 0, slots: 0, stars: 0,
      };
      const report = result.race.reports[ship];
      row.place += report?.place ?? 0;
      row.races += 1;
      row.wrecks += report?.wrecks ?? 0;
      row.wide += report?.wide ?? 0;
      tally.set(key, row);
      if (result.cuts.includes(entrant.id)) row.cut.push(result.round + 1);
      const { forks } = result.layout;
      if (forks.length > 0 && result.pacing === undefined) {
        const way = ways.get(key) ?? { forked: 0, nav: 0, outings: 0, forks: 0 };
        const steers = (result.race.stats[ship]?.nav ?? 0) > 0;
        way.forked += 1;
        way.nav += steers ? 1 : 0;
        for (const fork of forks) {
          const route = result.race.plans[ship]?.[fork.sector] ?? 0;
          way.forks += 1;
          if (route !== 0) way.outings += 1;
          for (const arm of fork.arms) {
            if (arm.route === 0) continue;
            const road = roads.get(arm.name) ?? { chosenOf: 0, chosen: 0, lostOf: 0, lost: 0, place: 0, ringPlace: 0, ringOf: 0 };
            if (steers) {
              road.chosenOf += 1;
              if (route === arm.route) {
                road.chosen += 1;
                road.place += (report?.place ?? 0) / result.entrants.length;
              } else if (route === 0) {
                road.ringOf += 1;
                road.ringPlace += (report?.place ?? 0) / result.entrants.length;
              }
            } else {
              road.lostOf += 1;
              if (route === arm.route) road.lost += 1;
            }
            roads.set(arm.name, road);
          }
        }
        ways.set(key, way);
      }
    });
    // A bot in the player's seat does not end the season by being cut: it runs
    // on without it, so every style is measured over whole seasons.
    season = result.season;
  }
  const table = standings(season);
  if (table[0]?.id === firstWinner) firstWinnerTitles += 1;
  if (table[0]?.id === leaderAtThree) leaderAtThreeTitles += 1;
  table.forEach((racer, i) => {
    // Per race run, so a racer cut early is not simply poorer for having raced less.
    earnedByRank[i] = (earnedByRank[i] ?? 0) + (earned.get(racer.id) ?? 0) / Math.max(1, racer.places.length);
    rankCount[i] = (rankCount[i] ?? 0) + 1;
  });
  table.forEach((racer, i) => {
    const key = racer.style ?? 'player';
    const row = tally.get(key);
    if (row === undefined) return;
    row.rank += i + 1;
    row.slots += racer.garage.slots;
    row.stars += racer.garage.parts.reduce((sum, p) => sum + starsOf(p.copies), 0);
    if (i === 0) {
      row.titles += 1;
      for (const part of racer.garage.parts) partWins.set(part.id, (partWins.get(part.id) ?? 0) + 1);
    }
    for (const part of racer.garage.parts) partSeen.set(part.id, (partSeen.get(part.id) ?? 0) + 1);
  });
}

const pct = (n: number, of: number): string => `${((100 * n) / Math.max(1, of)).toFixed(0)}%`.padStart(4);

console.log(`\n${seasons} seasons, '${seat}' in the player's seat. A fair share of titles is ${(100 / FIELD).toFixed(0)}%.\n`);
console.log('style        titles   avg rank  avg place  cut  (when)        wrecks/race  wide/race  slots  stars');
for (const [key, row] of [...tally].sort((a, b) => b[1].titles - a[1].titles)) {
  const when = CUT_AFTER.map((r) => row.cut.filter((c) => c === r).length).join('/');
  console.log(
    `${key.padEnd(12)} ${pct(row.titles, seasons)}     ${(row.rank / seasons).toFixed(2)}      ${(row.place / row.races).toFixed(2)}     ${pct(row.cut.length, seasons)}  ${when.padEnd(12)}  ${(row.wrecks / row.races).toFixed(2)}         ${(row.wide / row.races).toFixed(2)}       ${(row.slots / seasons).toFixed(1)}    ${(row.stars / seasons).toFixed(1)}`,
  );
}

console.log('\nnavigation, on the races with forks: how often each style had a Nav part fitted, and how many forks it left the ring at');
console.log('style        with nav   left the ring');
for (const [key, way] of ways) {
  console.log(`${key.padEnd(12)} ${pct(way.nav, way.forked).padEnd(10)} ${pct(way.outings, way.forks)}`);
}

console.log('\neach road: taken by a ship that could choose, by one that could not, and where the choosers finished (share of the field, lower is better) against choosers who stayed on the ring there');
console.log('road               dealt   chosen   at random   place on it   place on the ring');
for (const [name, road] of [...roads].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(
    `${name.padEnd(18)} ${String(road.chosenOf + road.lostOf).padEnd(7)} ${pct(road.chosen, road.chosenOf).padEnd(8)} ${pct(road.lost, road.lostOf).padEnd(11)} ${(road.chosen === 0 ? '—' : (road.place / road.chosen).toFixed(2)).padEnd(13)} ${road.ringOf === 0 ? '—' : (road.ringPlace / road.ringOf).toFixed(2)}`,
  );
}

console.log('\nthe dashes: a dash, on average — points, credits, experience, components — and how often a ship missed and was given a leftover');
for (const [key, row] of dashes) {
  console.log(
    `${key.padEnd(12)} ${(row.points / row.runs).toFixed(2)} pts   ${(row.credits / row.runs).toFixed(2)} cr   ${(row.xp / row.runs).toFixed(2)} xp   ${(row.part / row.runs).toFixed(2)} parts   ${pct(row.nothing, row.runs)} left over`,
  );
}
console.log(`${stageEnds} stage ends, ${cutEnds} of them after a cut: the cut falls on the race, and the dash is flown by who is left`);

console.log('\nthe solo runs: place as a share of the field (lower is better), credits a run, wrecks a run, seconds a run');
for (const [key, row] of solos) {
  console.log(
    `${key.padEnd(12)} ${(row.place / row.runs).toFixed(2)}   ${(row.pay / row.runs).toFixed(2)}   ${(row.wrecks / row.runs).toFixed(2)}   ${(row.time / row.runs).toFixed(1)}`,
  );
}

console.log(`\nraces: ${raceCount}, winner's time ${(raceTime / raceCount).toFixed(1)}s on average, first to last ${(spread / raceCount).toFixed(1)}s\n`);
console.log(`pacing laps won by the seat: ${pacingWins} of ${pacingLaps}`);
console.log(
  `snowball: the winner of race 1 took the title ${pct(firstWinnerTitles, seasons)} of the time, the leader after the first stage ${pct(leaderAtThreeTitles, seasons)} (${(100 / FIELD).toFixed(0)}% would be no memory at all)`,
);
console.log(
  `credits a race, by where a racer finished the season: ${earnedByRank.map((sum, i) => (sum / Math.max(1, rankCount[i] ?? 1)).toFixed(1)).join(' / ')}\n`,
);
console.log('part              carried by   in a champion (share of the times it was carried)');
for (const part of PARTS) {
  const seen = partSeen.get(part.id) ?? 0;
  const won = partWins.get(part.id) ?? 0;
  console.log(`${part.id.padEnd(16)}  ${String(seen).padStart(5)}        ${String(won).padStart(4)}  ${pct(won, seen)}`);
}
