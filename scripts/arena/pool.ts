/**
 * Seasons, flown across the machine's cores.
 *
 * A season is a pure function of its seed, so the seasons of a run can be
 * flown anywhere and in any order. What cannot move is the order they are
 * **added up** in: the tools' totals are sums of floats. So every season comes
 * back as its own record, the records are put back in season order, and only
 * then is anything summed. A run on four cores prints what a run on one
 * prints, to the last digit — `tests/arena/tools.test.ts` holds it to that.
 *
 * Child processes, not worker threads: each has its own copy of the sim's
 * caches, each can be started from a mirror of the sim with other numbers in
 * it (`mirror.ts`), and one that dies takes nothing with it.
 */

import { fork, type ChildProcess } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';

import { mirrorWith, ROOT } from './mirror';
import type { Override } from './overrides';
import { inOrder, seedOf } from './stats';
import { TASKS, type TaskName } from './tasks';

export interface Run {
  readonly task: TaskName;
  /** Whatever the task takes besides a seed. Plain data: it crosses a process boundary. */
  readonly params: unknown;
  /** The first season, and how many: season `i` is flown on `seedOf(i)`. */
  readonly from: number;
  readonly seasons: number;
  /** How many processes. One, and no overrides, runs here and starts none. */
  readonly jobs: number;
  /** Numbers to change for this run. Any at all, and the seasons are flown from a mirror. */
  readonly overrides?: readonly Override[];
  /** Called as each season comes home, in whatever order that is. */
  readonly tick?: (done: number, of: number) => void;
}

/** As many processes as there are cores. */
export const allCores = (): number => Math.max(1, availableParallelism());

interface Ask {
  readonly task: TaskName;
  readonly params: unknown;
  readonly index: number;
}
interface Answer {
  readonly index: number;
  readonly record: unknown;
}

/** One season of one task, here and now. */
export const flyOne = (task: TaskName, index: number, params: unknown): unknown =>
  (TASKS[task] as (seed: number, index: number, params: unknown) => unknown)(seedOf(index), index, params);

/** The records of a run, in season order, however they were flown. */
export async function runSeasons<R>(run: Run): Promise<R[]> {
  const overrides = run.overrides ?? [];
  const jobs = Math.max(1, Math.min(run.jobs, run.seasons));
  const records: R[] = [];
  if (run.seasons <= 0) return records;
  if (jobs === 1 && overrides.length === 0) {
    for (let i = 0; i < run.seasons; i += 1) {
      records.push(flyOne(run.task, run.from + i, run.params) as R);
      run.tick?.(i + 1, run.seasons);
    }
    return records;
  }

  const mirror = overrides.length > 0 ? mirrorWith(overrides) : undefined;
  const root = mirror?.root ?? ROOT;
  const put = inOrder<R>(run.from, (record) => records.push(record));
  let next = run.from;
  const end = run.from + run.seasons;
  let home = 0;
  const children: ChildProcess[] = [];
  try {
    await Promise.all(
      Array.from({ length: jobs }, () => {
        const child = fork(join(root, 'scripts/arena/worker.ts'), [], {
          cwd: root,
          execArgv: ['--import', 'tsx'],
          serialization: 'advanced',
        });
        children.push(child);
        return new Promise<void>((resolve, reject) => {
          let finished = false;
          const hand = (): void => {
            if (next >= end) {
              finished = true;
              child.send('done');
              return;
            }
            const ask: Ask = { task: run.task, params: run.params, index: next };
            next += 1;
            child.send(ask);
          };
          child.on('message', (message: Answer | 'ready') => {
            if (message !== 'ready') {
              put(message.index, message.record as R);
              home += 1;
              run.tick?.(home, run.seasons);
            }
            hand();
          });
          child.on('error', reject);
          child.on('exit', (code) => {
            if (finished && code === 0) resolve();
            else reject(new Error(`A season process stopped early (exit ${String(code)}): see its output above`));
          });
        });
      }),
    );
  } finally {
    for (const child of children) if (child.exitCode === null) child.kill();
    mirror?.remove();
  }
  if (records.length !== run.seasons) throw new Error(`${records.length} of ${run.seasons} seasons came home`);
  return records;
}
