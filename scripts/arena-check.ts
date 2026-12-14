/**
 * Has the balance moved? A fresh run, held against the committed baseline.
 *
 *   npm run arena:check -- [--seasons 40] [--ladder-seasons 40] [--z 3] [--set NAME=v]
 *
 * A script and not a test: it takes a minute, and a change that is meant to
 * move the balance is meant to fail it — and then `npm run arena:report`
 * writes the new baseline, and the diff of that file is the review.
 */

import { BASELINE_FILE, compare, readBaseline } from './arena/baseline';
import { summariseCensus, type CensusRecord } from './arena/census';
import { readCli, sayRun, ticker, tool, writeJson } from './arena/cli';
import { summariseLadder, type LadderRecord, type LadderRow } from './arena/ladder';
import { runSeasons } from './arena/pool';
import { num, pm, table } from './arena/stats';

const HELP = `arena:check — fly a fresh, smaller run and say what has moved against ${BASELINE_FILE}.

  npm run arena:check -- [options]

For every style: its share of titles, of the final four, and its average rank. For the field:
how often an early lead takes the title, what the final four end holding, how long a race is.
For every script of the ladder: how often it reaches the final four, how often the first cut
takes it, where it finishes.

A number has MOVED when the fresh run and the baseline are more than --z standard errors of
their difference apart: the band is sized to the noise in both runs, so it does not cry wolf
at 40 seasons and does not miss a real change at 400. Exit code 1 if anything moved.

With --set it answers another question: does this change move anything beyond the noise?
(For how much it moves it, season against the same season, use arena:sweep.)

  --ladder-seasons N   seasons for each ladder script (default: as --seasons; 0 skips the ladder)
  --z N                how many standard errors apart counts as moved (default 3)`;

tool(async () => {
  const cli = readCli(HELP, 40, { 'ladder-seasons': '', z: '3' });
  const base = readBaseline();
  const z = Number(cli.own.z);
  const fly = { from: cli.from, jobs: cli.jobs, overrides: cli.set };
  const seat = base.census.seat;

  const census = summariseCensus(
    await runSeasons<CensusRecord>({ ...fly, task: 'census', params: { seat }, seasons: cli.seasons, tick: ticker('census') }),
    cli.from,
    seat,
  );
  const ladderSeasons = cli.own['ladder-seasons'] === '' ? cli.seasons : Number(cli.own['ladder-seasons']);
  const ladder: LadderRow[] = [];
  if (ladderSeasons > 0) {
    for (const { script } of base.ladder) {
      const records = await runSeasons<LadderRecord>({ ...fly, task: 'ladder', params: { script }, seasons: ladderSeasons, tick: ticker(script) });
      ladder.push(summariseLadder(script, records));
    }
  }

  const rows = compare(base, { census, ladder }, z);
  const moved = rows.filter((row) => row.moved);
  console.log(`arena:check — ${sayRun(cli)}, against a baseline of ${base.census.seasons} (ladder ${base.ladder[0]?.seasons ?? 0}).\n`);
  console.log(
    table(
      ['', 'baseline', 'now', 'apart', ''],
      rows.map((row) => [row.what, pm(row.base), pm(row.now), `${num(row.sigmas, 1)}σ`, row.moved ? 'MOVED' : 'ok']),
    ),
  );
  console.log(
    moved.length === 0
      ? `\nNothing moved: ${rows.length} numbers, all within ${z} standard errors of the baseline.`
      : `\n${moved.length} of ${rows.length} numbers MOVED by more than ${z} standard errors:\n${moved.map((row) => `  ${row.what}: ${pm(row.base)} -> ${pm(row.now)}`).join('\n')}\n\nIf the change was meant to do that, run npm run arena:report and commit the new baseline.`,
  );
  writeJson(cli.json, { z, rows });
  if (moved.length > 0) process.exitCode = 1;
});
