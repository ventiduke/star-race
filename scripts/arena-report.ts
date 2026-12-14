/**
 * The balance report: the census, the ladder and the worth of everything, as
 * a baseline kept in the repository and a page a person can read on a phone.
 *
 *   npm run arena:report -- [--seasons 200] [--worth-seasons 60] [--jobs 4]
 *   npm run arena:report -- --census c.json --ladder l.json --worth w.json    from the tools' own --json files
 *   npm run arena:report -- --render                                         the page again, from the baseline
 *
 * Writes `balance/baseline.json` and `public/design/balance.html`.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { BASELINE_FILE, baselineText, PAGE_FILE, readBaseline, type Baseline } from './arena/baseline';
import { summariseCensus, type CensusRecord, type CensusSummary } from './arena/census';
import { readCli, sayRun, ticker, tool } from './arena/cli';
import { LADDER, summariseLadder, type LadderRecord, type LadderRow } from './arena/ladder';
import { renderPage } from './arena/page';
import { runSeasons } from './arena/pool';
import { sayCensus, sayLadder, sayWorth } from './arena/say';
import { summariseWorth, WORTH_DEFAULTS, type WorthSample, type WorthSummary } from './arena/worth';

const HELP = `arena:report — measure the game and keep what was measured.

  npm run arena:report -- [options]

Flies the census (--seasons), every script of the ladder (--ladder-seasons) and the worth of
every part, star, set and augment (--worth-seasons), then writes

  ${BASELINE_FILE}        the numbers, for arena:check and for the next change to be held against
  ${PAGE_FILE}   the same as tables, served at /star-race/design/balance.html

The worth run is the slow one: about a quarter of a minute a season on four cores.

  --ladder-seasons N   seasons for each ladder script (default: as --seasons)
  --worth-seasons N    seasons for the worth run (default 60; 0 leaves it out)
  --census FILE        use a census already flown (arena:census --json FILE) instead of flying one
  --ladder FILE        likewise, from arena:ladder --json
  --worth FILE         likewise, from arena:worth --json
  --render             fly nothing: write the page again from the baseline as committed`;

const read = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;
const write = (file: string, text: string): void => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  console.log(`wrote ${file}`);
};

tool(async () => {
  const cli = readCli(HELP, 200, { 'ladder-seasons': '', 'worth-seasons': '60', census: '', ladder: '', worth: '', render: 'false' });
  if (cli.own.render === 'true') {
    write(PAGE_FILE, renderPage(readBaseline()));
    return;
  }
  const fly = { from: cli.from, jobs: cli.jobs, overrides: cli.set };
  const seat = 'allrounder';

  const census: CensusSummary =
    cli.own.census !== ''
      ? read<CensusSummary>(cli.own.census as string)
      : summariseCensus(
          await runSeasons<CensusRecord>({ ...fly, task: 'census', params: { seat }, seasons: cli.seasons, tick: ticker('census') }),
          cli.from,
          seat,
        );

  let ladder: LadderRow[];
  if (cli.own.ladder !== '') ladder = read<LadderRow[]>(cli.own.ladder as string);
  else {
    const seasons = cli.own['ladder-seasons'] === '' ? cli.seasons : Number(cli.own['ladder-seasons']);
    ladder = [];
    for (const script of LADDER) {
      const records = await runSeasons<LadderRecord>({ ...fly, task: 'ladder', params: { script }, seasons, tick: ticker(script) });
      ladder.push(summariseLadder(script, records));
    }
  }

  let worth: WorthSummary | undefined;
  const worthSeasons = Number(cli.own['worth-seasons']);
  if (cli.own.worth !== '') worth = read<WorthSummary>(cli.own.worth as string);
  else if (worthSeasons > 0) {
    const records = await runSeasons<WorthSample[]>({ ...fly, task: 'worth', params: WORTH_DEFAULTS, seasons: worthSeasons, tick: ticker('worth') });
    worth = summariseWorth(records, cli.from, WORTH_DEFAULTS);
  }

  // Through text and back, so that what is rendered is exactly what the file says: a NaN is a null in both.
  const baseline = JSON.parse(baselineText({ v: 1, census, ladder, ...(worth === undefined ? {} : { worth }) })) as Baseline;
  console.log(`arena:report — ${sayRun(cli)}.\n`);
  console.log(sayCensus(baseline.census));
  console.log(`\n--- the ladder: ${baseline.ladder[0]?.seasons ?? 0} seasons a script ---\n`);
  console.log(sayLadder(baseline.ladder));
  if (baseline.worth !== undefined) {
    console.log(`\n--- worth: ${baseline.worth.seasons} seasons ---\n`);
    console.log(sayWorth(baseline.worth));
  }
  console.log('');
  if (cli.set.length > 0) {
    console.log('Numbers were changed with --set: this is not the game as committed, and nothing was written.');
    return;
  }
  write(BASELINE_FILE, baselineText(baseline));
  write(PAGE_FILE, renderPage(baseline));
});
