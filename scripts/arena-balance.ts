/**
 * Whole seasons of the arena game, nobody watching: is choosing well worth it,
 * and is any one way of choosing the only way?
 *
 *   npx tsx scripts/arena-balance.ts [--seasons 200] [--seat allrounder]
 *
 * Six seats, six styles: the five rivals shop as themselves and `--seat` puts
 * a style in the player's chair. What comes out is, per style, how often it
 * won the title, where it finished on average, how often the cut took it and
 * when; then which parts the champions were carrying.
 */

import { starsOf } from '../src/arena/sim/build';
import { STYLES, type Style } from '../src/arena/sim/bots';
import { ARENA } from '../src/arena/sim/circuit';
import { PARTS } from '../src/arena/sim/parts';
import { newSeason, playRound, standings, type Season } from '../src/arena/sim/season';
import { CUT_AFTER, FIELD, ROUNDS } from '../src/arena/sim/tuning';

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
/** Which way each style went: per style, per fork, how many races on each arm, and the navigation it had. */
const ways = new Map<string, { arms: number[][]; nav: number; races: number }>();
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

for (let s = 0; s < seasons; s += 1) {
  let season: Season = newSeason(1000 + s * 7919, seat);
  let firstWinner = '';
  let leaderAtThree = '';
  const earned = new Map<string, number>();
  while (!season.over) {
    const result = playRound(season, ARENA);
    // A pacing lap is not a race: it moves the season on and is not counted.
    if (result.pacing !== undefined) {
      pacingWins += result.race.reports[0]?.place === 1 ? 1 : 0;
      pacingLaps += 1;
      season = result.season;
      continue;
    }
    result.entrants.forEach((entrant, ship) => {
      earned.set(entrant.id, (earned.get(entrant.id) ?? 0) + (result.payouts[ship]?.total ?? 0));
      if (result.round === 0 && result.race.reports[ship]?.place === 1) firstWinner = entrant.id;
    });
    if (result.round === CUT_AFTER[0] - 1) leaderAtThree = standings(result.season)[0]?.id ?? '';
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
      const way = ways.get(key) ?? { arms: ARENA.forks.map((fork) => fork.arms.map(() => 0)), nav: 0, races: 0 };
      ARENA.forks.forEach((fork, f) => {
        const route = result.race.plans[ship]?.[fork.sector] ?? 0;
        (way.arms[f] as number[])[route] = ((way.arms[f] as number[])[route] ?? 0) + 1;
      });
      way.nav += racer?.garage.nav ?? 0;
      way.races += 1;
      ways.set(key, way);
    });
    // A bot in the player's seat is never "out" in the sense that ends a season
    // for a person; here the season runs on regardless so every style is measured.
    season = { ...result.season, over: result.season.round >= ROUNDS };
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

console.log('\nthe way each style went (share of its races), and the navigation it carried on average');
console.log(
  `style        nav   ${ARENA.forks
    .map((fork) => fork.arms.map((arm) => arm.name.replace('The ', '').slice(0, 8).padEnd(8)).join(' '))
    .join(' | ')}`,
);
for (const [key, way] of ways) {
  console.log(
    `${key.padEnd(12)} ${(way.nav / way.races).toFixed(2)}  ${way.arms
      .map((arms) => arms.map((n) => pct(n, way.races).padEnd(8)).join(' '))
      .join(' | ')}`,
  );
}

console.log(`\nraces: ${raceCount}, winner's time ${(raceTime / raceCount).toFixed(1)}s on average, first to last ${(spread / raceCount).toFixed(1)}s\n`);
console.log(`pacing laps won by the seat: ${pacingWins} of ${pacingLaps}`);
console.log(
  `snowball: the winner of race 1 took the title ${pct(firstWinnerTitles, seasons)} of the time, the leader at the first cut ${pct(leaderAtThreeTitles, seasons)} (${(100 / FIELD).toFixed(0)}% would be no memory at all)`,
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
