/**
 * What every arena tool takes on its command line, read one way.
 *
 *   --seasons N     how many seasons
 *   --from N        the first season: season i is always the same seed
 *   --jobs N        how many processes (default: every core)
 *   --set NAME=v    a number to change for this run; as many as wanted
 *   --json FILE     write what was measured as JSON as well
 *   --help
 */

import { writeFileSync } from 'node:fs';

import { parseOverride, sayOverride, type Override } from './overrides';
import { allCores } from './pool';
import { seedOf } from './stats';

export const COMMON_HELP = `
  --seasons N     how many seasons to fly
  --from N        the first season (default 0). Season i is seed ${seedOf(0)} + ${seedOf(1) - seedOf(0)}·i in every tool,
                  so two runs with the same --from and --seasons are about the same seasons.
  --jobs N        how many processes to fly them in (default: one a core). The output
                  is the same whatever N is: seasons are added up in season order.
  --set NAME=v    change a number for this run, without editing a file. NAME is an export of
                  tuning.ts, parts.ts or augments.ts; reach into a table with dots:
                    --set WIDE_CHANCE=0.1  --set SOLO_PRIZE=[0,0,0,0,0]
                    --set RIVAL_WEIGHTS.styles.racer.rerolls=3  --set PARTS.ion-thruster.stats.speed=[16,26,40]
                  May be given more than once.
  --json FILE     also write everything measured, as JSON
  --help          this
`;

export interface Cli {
  readonly seasons: number;
  readonly from: number;
  readonly jobs: number;
  readonly set: readonly Override[];
  readonly json: string | undefined;
  /** The tool's own options, by name; a flag given without a value is 'true'. */
  readonly own: Readonly<Record<string, string>>;
  /** What was written without a `--name` in front of it. */
  readonly rest: readonly string[];
}

/**
 * Read the command line. `own` names the tool's own options and what each is
 * when left out; one whose default is 'false' is a flag and takes no value.
 * `--help` prints `help` and stops; anything unknown prints it and fails.
 */
export function readCli(help: string, seasons: number, own: Readonly<Record<string, string>> = {}): Cli {
  const argv = process.argv.slice(2);
  const fail = (why: string): never => {
    console.error(`${why}\n${help}${COMMON_HELP}`);
    process.exit(2);
  };
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(`${help}${COMMON_HELP}`);
    process.exit(0);
  }
  const given: Record<string, string> = { seasons: String(seasons), from: '0', jobs: String(allCores()), json: '', ...own };
  const set: Override[] = [];
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const word = argv[i] as string;
    if (!word.startsWith('--')) {
      rest.push(word);
      continue;
    }
    const name = word.slice(2);
    if (name === 'set') {
      i += 1;
      try {
        set.push(parseOverride(argv[i] ?? ''));
      } catch (error) {
        fail((error as Error).message);
      }
      continue;
    }
    if (!(name in given)) fail(`No such option: ${word}`);
    if (own[name] === 'false') {
      given[name] = 'true';
      continue;
    }
    i += 1;
    if (argv[i] === undefined) fail(`${word} needs a value`);
    given[name] = argv[i] as string;
  }
  const whole = (name: string, least: number): number => {
    const n = Number(given[name]);
    if (!Number.isInteger(n) || n < least) fail(`--${name} must be a whole number, ${least} or more`);
    return n;
  };
  return {
    seasons: whole('seasons', 1),
    from: whole('from', 0),
    jobs: whole('jobs', 1),
    set,
    json: given.json === '' ? undefined : given.json,
    own: given,
    rest,
  };
}

/** The line every tool opens with: what was flown, and under which numbers. */
export const sayRun = (cli: Cli): string =>
  `${cli.seasons} seasons from ${cli.from} (seeds ${seedOf(cli.from)} to ${seedOf(cli.from + cli.seasons - 1)})` +
  (cli.set.length > 0 ? `, with ${cli.set.map(sayOverride).join(' ')}` : ', stock numbers');

/** Seasons home so far, on one line of the terminal — and nothing at all when the output is going to a file. */
export function ticker(label: string): (done: number, of: number) => void {
  if (!process.stderr.isTTY) return () => undefined;
  return (done, of) => {
    process.stderr.write(`\r${label}: ${done}/${of}${done === of ? '\n' : ''}`);
  };
}

/** Run a tool, and say what went wrong in one line if it does: a mistyped --set is not a stack trace. */
export function tool(main: () => Promise<void>): void {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

export function writeJson(file: string | undefined, what: unknown): void {
  if (file === undefined) return;
  writeFileSync(file, `${JSON.stringify(what, null, 1)}\n`);
  console.log(`\nwrote ${file}`);
}
