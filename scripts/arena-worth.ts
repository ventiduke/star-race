/**
 * What each part, star, set step and augment is worth in a full field.
 *
 *   npm run arena:worth -- [--seasons 40] [--reps 4] [--jobs 4] [--set NAME=v] [--json out.json]
 *
 * It replaces `arena:parts`, which flew one ship alone on an empty road and so
 * read 0.00 for thirteen of the twenty-four parts — every weapon, and
 * everything that needs company. See `scripts/arena/worth.ts` for the method.
 */

import { readCli, sayRun, ticker, tool, writeJson } from './arena/cli';
import { runSeasons } from './arena/pool';
import { sayWorth } from './arena/say';
import { summariseWorth, WORTH_DEFAULTS, type WorthParams, type WorthSample } from './arena/worth';

const HELP = `arena:worth — what each part, next star, set step and augment is worth, in places and seconds a race.

  npm run arena:worth -- [options]

Seasons are played as usual. Before four of the races in each, one rival's race is flown
again and again on the same dice: as it is, and with each part added, each star added, each
set switched on, each augment taken. The difference is the worth. A part is compared with the
same ship carrying an emblem of its faction, so a set it completes is not counted as the part's.

Slow: about 250 races a season-point. 40 seasons resolve the parts to about ±0.1 of a place;
the cheap pace parts, which most ships already carry, have the fewest ships to be tried on.

  --reps N        times each race is flown for each variant (default ${WORTH_DEFAULTS.reps})
  --at A,B,C      the races before which a ship is measured (default ${WORTH_DEFAULTS.at.map((r) => r + 1).join(',')})`;

tool(async () => {
  const cli = readCli(HELP, 40, { reps: String(WORTH_DEFAULTS.reps), at: WORTH_DEFAULTS.at.map((r) => r + 1).join(',') });
  const params: WorthParams = {
    reps: Math.max(1, Number(cli.own.reps)),
    at: (cli.own.at as string).split(',').map((r) => Number(r) - 1),
  };
  const records = await runSeasons<WorthSample[]>({
    task: 'worth', params, from: cli.from, seasons: cli.seasons, jobs: cli.jobs, overrides: cli.set, tick: ticker('worth'),
  });
  const summary = summariseWorth(records, cli.from, params);
  console.log(`arena:worth — ${sayRun(cli)}.\n`);
  console.log(sayWorth(summary));
  writeJson(cli.json, summary);
});
