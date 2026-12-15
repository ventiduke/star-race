/**
 * What the pass pays, measured: scripted players in the seat, league by league.
 *
 *   npm run arena:renown -- [--seasons 100] [--scripts casual-rerolls,stock,searcher] [--leagues rookie,club,works] [--hull needle] [--jobs 2] [--json out.json]
 *
 * See `scripts/arena/renown.ts`.
 */

import { CONTRACTS } from '../src/arena/meta/contracts';
import { PASS_TOTAL } from '../src/arena/meta/pass';
import { readCli, sayRun, ticker, tool, writeJson } from './arena/cli';
import { LADDER, SCRIPT_SAYS } from './arena/ladder';
import { runSeasons } from './arena/pool';
import { summariseRenown, type RenownRecord, type RenownRow } from './arena/renown';

const HELP = `arena:renown — what the pass pays a player of each kind, in each league.

  npm run arena:renown -- [options]

Each script (the ladder's) sits in the player's seat for the same seasons; each season is read by the
pass as the game reads a player's. Reported: Renown a season, the tier a first season reaches, how often
each contract would be finished, and the seasons one career of those seasons takes to walk the pass.

${LADDER.map((script) => `  ${script.padEnd(15)} ${SCRIPT_SAYS[script]}`).join('\n')}

  --scripts A,B   which of them to run (default: casual-rerolls,regular,stock,rival,searcher)
  --leagues A,B   which leagues (default: rookie,club,works)
  --hull HULL     the hull the seat flies (default needle)
  --length L      full or sprint (default full)`;

const pct = (value: number): string => `${Math.round(value * 100)}%`.padStart(4);

tool(async () => {
  const cli = readCli(HELP, 100, {
    scripts: 'casual-rerolls,regular,stock,rival,searcher',
    leagues: 'rookie,club,works',
    hull: '',
    length: '',
  });
  const list = (text: string): string[] =>
    text
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  const scripts = list(cli.own.scripts as string);
  const leagues = list(cli.own.leagues as string);
  for (const script of scripts) {
    if (!(LADDER as readonly string[]).includes(script)) {
      console.error(`No such script: ${script}. There are: ${LADDER.join(', ')}`);
      process.exit(2);
    }
  }
  const rows: RenownRow[] = [];
  for (const league of leagues) {
    for (const script of scripts) {
      const records = await runSeasons<RenownRecord>({
        task: 'renown',
        params: {
          script,
          hull: cli.own.hull as string,
          league,
          length: cli.own.length as string,
        },
        from: cli.from,
        seasons: cli.seasons,
        jobs: cli.jobs,
        overrides: cli.set,
        tick: ticker(`${league} ${script}`),
      });
      rows.push(summariseRenown(script, league, records));
    }
  }
  console.log(
    `arena:renown — ${sayRun(cli)}${cli.own.length === 'sprint' ? '; sprints' : ''}; each script in the player's seat. The pass is ${PASS_TOTAL} Renown.\n`,
  );
  console.log(
    'league  script           rank  top4   a season pays   two contracts -> seasons   first season, tier:share          mid-table first (4th-7th)   career: no swap, no contract chased',
  );
  for (const row of rows) {
    const tiers = Object.entries(row.firstTier)
      .map(([tier, part]) => `${tier}:${pct(part).trim()}`)
      .join(' ');
    const mid = `n=${row.midSeasons} ${Object.entries(row.midTier)
      .map(([tier, n]) => `${tier}:${n}`)
      .join(' ')}`;
    console.log(
      `${row.league.padEnd(7)} ${row.script.padEnd(15)} ${row.rank.mean.toFixed(2).padStart(5)}  ${pct(row.topFour.mean)}   ${row.base.mean.toFixed(0).padStart(5)} ±${row.base.se.toFixed(0).padStart(2)}      ${row.withTwo.toFixed(0).padStart(5)} -> ${String(row.seasonsWithTwo).padStart(3)}           ${tiers.padEnd(32)}  ${mid.padEnd(26)}  ${(row.careerSeasons === 0 ? `>${row.seasons}` : String(row.careerSeasons)).padStart(4)} seasons, ${row.careerPaid.toFixed(0)} a season, ${row.careerContracts.toFixed(2)} contracts`,
    );
  }
  console.log(
    '\nHow often each contract would be finished in a season, had it been active (what it pays before the league):\n',
  );
  console.log(
    `${'contract'.padEnd(16)} pays  ${rows.map((row) => `${row.league.slice(0, 2)}/${row.script.slice(0, 6)}`.padStart(10)).join('')}`,
  );
  for (const contract of CONTRACTS) {
    console.log(
      `${contract.id.padEnd(16)} ${String(contract.renown).padStart(4)}  ${rows.map((row) => pct(row.contracts[contract.id] ?? 0).padStart(10)).join('')}`,
    );
  }
  writeJson(cli.json, rows);
});
