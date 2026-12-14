/**
 * The same seasons under different numbers: one or two names across a range,
 * and what moved, with its error.
 *
 *   npm run arena:sweep -- WIDE_CHANCE=0.08,0.12,0.16 [SECOND_NAME=a,b] [--seasons 60] [--jobs 4] [--set NAME=v]
 *
 * Nothing in the repository is edited: see `scripts/arena/overrides.ts`.
 */

import { censusMetrics, summariseCensus, type CensusRecord, type CensusSummary } from './arena/census';
import { readCli, sayRun, ticker, tool, writeJson } from './arena/cli';
import { armsOf, parseSweep, sayOverride, type Override } from './arena/overrides';
import { runSeasons } from './arena/pool';
import { delta, meanSe, num, paired, pct, table, type Est } from './arena/stats';

const HELP = `arena:sweep — fly the same seasons under different numbers and print what moved.

  npm run arena:sweep -- NAME=v1,v2,v3 [NAME2=w1,w2] [options]

The seasons are flown once with the stock numbers and once for each value (with two names,
once for each pair). Every difference is taken season against the same season, so the luck
of the seeds cancels: the ± on a difference is far smaller than the ± on either number.
A difference more than two of its standard errors from nothing is marked *.

NAME is anything --set takes (see below). Values are separated by commas; a list value is
written with its brackets: SOLO_PRIZE=[5,4,3,2,1],[0,0,0,0,0]

  --league L      how well the rivals shop, in every arm: rookie, club or works (default club).
  --set NAME=v    here, a number changed for every arm of the sweep, the stock arm included.`;

interface Arm {
  readonly overrides: readonly Override[];
  readonly name: string;
  readonly summary: CensusSummary;
  readonly metrics: Readonly<Record<string, number[]>>;
}

tool(async () => {
  const cli = readCli(HELP, 60, { seat: 'allrounder', league: '' });
  if (cli.rest.length < 1 || cli.rest.length > 2) throw new Error(`Name one or two numbers to sweep, as NAME=v1,v2 (see --help). Got ${cli.rest.length}.`);
  const sweeps = cli.rest.map(parseSweep);
  const seat = cli.own.seat as string;
  const league = cli.own.league as string;

  const fly = async (overrides: readonly Override[], name: string): Promise<Arm> => {
    const records = await runSeasons<CensusRecord>({
      task: 'census', params: { seat, league }, from: cli.from, seasons: cli.seasons, jobs: cli.jobs,
      overrides: [...cli.set, ...overrides], tick: ticker(name),
    });
    const metrics: Record<string, number[]> = {};
    for (const record of records) {
      const now = censusMetrics(record);
      for (const key of Object.keys(now)) (metrics[key] ??= []).push(now[key] as number);
    }
    return { overrides, name, summary: summariseCensus(records, cli.from, seat), metrics };
  };

  const stock = await fly([], 'stock');
  const arms: Arm[] = [];
  for (const overrides of armsOf(sweeps)) arms.push(await fly(overrides, overrides.map(sayOverride).join(' ')));

  console.log(`arena:sweep — ${sayRun(cli)}${league === '' ? '' : `; the ${league} league`}; ${arms.length} arms against the stock numbers, the same seasons each.\n`);
  const short = (arm: Arm): string => arm.overrides.map((o) => `${o.path.split('.').slice(-1)[0]}=${JSON.stringify(o.value)}`).join(' ');
  const mark = (est: Est): string => `${delta(est)}${Math.abs(est.mean) > 2 * est.se ? ' *' : '  '}`;
  const keys = Object.keys(stock.metrics);
  const moved: Record<string, Record<string, Est>> = {};
  console.log(
    table(
      ['per season', 'stock', ...arms.map(short)],
      keys.map((key) => {
        const base = stock.metrics[key] as number[];
        return [
          key,
          num(meanSe(base).mean),
          ...arms.map((arm) => {
            const est = paired(base, arm.metrics[key] as number[]);
            (moved[arm.name] ??= {})[key] = est;
            return mark(est);
          }),
        ];
      }),
    ),
  );
  console.log('  Each column: that arm minus stock, season against the same season, ± one standard error. * is more than two of them.');
  console.log('  A rank is where the style finished the season, 1 to 10: a negative difference is a style doing better.\n');

  const all = [stock, ...arms];
  console.log(
    table(
      ['the field', ...all.map((arm) => (arm === stock ? 'stock' : short(arm)))],
      [
        ['avg rank, best to worst style', ...all.map((arm) => num(arm.summary.health.rankSpread))],
        ['title share, best to worst style', ...all.map((arm) => pct(arm.summary.health.titleSpread))],
        ...stock.summary.styles.map((style) => [
          `titles: ${style.label}`,
          ...all.map((arm) => pct(arm.summary.styles.find((s) => s.id === style.id)?.titles.mean ?? NaN)),
        ]),
      ],
    ),
  );
  console.log(`  Shares are of ${cli.seasons} seasons: one standard error on a share near 10% is about ${pct(Math.sqrt(0.09 / cli.seasons), 1)}.`);

  writeJson(cli.json, {
    seasons: cli.seasons, from: cli.from, seat, set: cli.set,
    stock: stock.summary,
    arms: arms.map((arm) => ({ overrides: arm.overrides, summary: arm.summary, moved: moved[arm.name] })),
  });
});
