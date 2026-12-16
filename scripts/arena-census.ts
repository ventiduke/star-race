/**
 * The census of the arena game: whole seasons, nobody watching, everything counted.
 *
 *   npm run arena:census -- [--seasons 200] [--from 0] [--seat allrounder] [--hull needle] [--league club] [--jobs 4] [--set NAME=v] [--json out.json]
 *
 * See `scripts/arena/census.ts` for what is counted and `--help` for the rest.
 */

import { summariseCensus, type CensusRecord } from './arena/census';
import { readCli, sayRun, ticker, tool, writeJson } from './arena/cli';
import { runSeasons } from './arena/pool';
import { sayCensus } from './arena/say';

const HELP = `arena:census — who wins, who beats whom, what the rivals hold race by race, and what is flown.

  npm run arena:census -- [options]

Ten seats: the nine rivals shop as themselves, and --seat puts a style in the player's chair,
where it shops once a round as they do. Per style: titles, the final four, the cuts, average
rank, points by stage. Then the head-to-head matrix; what a rival holds going into every race;
every part, set and augment — how often it was flown and where the ships flying it finished.

  --seat STYLE    who shops for the player's seat (default allrounder). Any other style puts
                  two of it in the field and no All-rounder.
  --hull HULL     the hull the seat flies: needle, lantern or anvil (default needle). The
                  rivals fly theirs whatever is said here.
  --league L      how well the rivals shop: rookie, club or works (default club).
  --length L      full or sprint (default full).`;

tool(async () => {
  const cli = readCli(HELP, 200, { seat: 'allrounder', hull: '', league: '', length: '' });
  const seat = cli.own.seat as string;
  const hull = cli.own.hull as string;
  const league = cli.own.league as string;
  const records = await runSeasons<CensusRecord>({
    task: 'census', params: { seat, hull, league, length: cli.own.length as string }, from: cli.from, seasons: cli.seasons, jobs: cli.jobs, overrides: cli.set, tick: ticker('census'),
  });
  const summary = summariseCensus(records, cli.from, seat, cli.own.length === 'sprint' ? 'sprint' : 'full');
  console.log(`arena:census — ${sayRun(cli)}; '${seat}' in the player's seat${hull === '' ? '' : `, on the ${hull}`}${league === '' ? '' : `; the ${league} league`}${cli.own.length === 'sprint' ? '; sprints' : ''}.\n`);
  console.log(sayCensus(summary));
  writeJson(cli.json, summary);
});
