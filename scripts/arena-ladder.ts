/**
 * The ladder: scripted players of rising skill in the player's seat.
 *
 *   npm run arena:ladder -- [--seasons 200] [--scripts novice,casual,...] [--hull needle] [--league club] [--jobs 4] [--set NAME=v] [--json out.json]
 *
 * See `scripts/arena/ladder.ts` for what each script does.
 */

import { readCli, sayRun, ticker, tool, writeJson } from './arena/cli';
import { LADDER, SCRIPT_SAYS, summariseLadder, type LadderRecord, type LadderRow } from './arena/ladder';
import { runSeasons } from './arena/pool';
import { sayLadder } from './arena/say';

const HELP = `arena:ladder — how far a player of each kind gets against the rivals as they ship.

  npm run arena:ladder -- [options]

Each script sits in the player's seat for the same seasons and plays by the player's rules:
it shops through the garage, is out when it is cut, and takes an augment when one is offered.

${LADDER.map((script) => `  ${script.padEnd(15)} ${SCRIPT_SAYS[script]}`).join('\n')}

  --scripts A,B   which of them to run (default: all of them, in that order)
  --hull HULL     the hull the seat flies: needle, lantern or anvil (default needle)
  --league L      how well the rivals shop: rookie, club or works (default club)
  --length L      full or sprint (default full)`;

tool(async () => {
  const cli = readCli(HELP, 200, { scripts: LADDER.join(','), hull: '', league: '', length: '' });
  const length = (cli.own.length as string) === 'sprint' ? 'sprint' : 'full';
  const scripts = (cli.own.scripts as string).split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  for (const script of scripts) {
    if (!(LADDER as readonly string[]).includes(script)) {
      console.error(`No such script: ${script}. There are: ${LADDER.join(', ')}`);
      process.exit(2);
    }
  }
  const rows: LadderRow[] = [];
  for (const script of scripts) {
    const records = await runSeasons<LadderRecord>({
      task: 'ladder', params: { script, hull: cli.own.hull as string, league: cli.own.league as string, length: cli.own.length as string }, from: cli.from, seasons: cli.seasons, jobs: cli.jobs, overrides: cli.set, tick: ticker(script),
    });
    rows.push(summariseLadder(script, records, length));
  }
  console.log(`arena:ladder — ${sayRun(cli)}${cli.own.league === "" ? "" : `; the ${cli.own.league as string} league`}${length === 'sprint' ? '; sprints' : ''}; each script in the player's seat against the nine rivals.\n`);
  console.log(sayLadder(rows, length));
  writeJson(cli.json, rows);
});
