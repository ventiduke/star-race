/**
 * One of the processes `pool.ts` starts: it is told a task and a season, flies
 * it with whatever sim it finds beside itself — the repository's, or a
 * mirror's — and sends the record home.
 */

import { seedOf } from './stats';
import { TASKS, type TaskName } from './tasks';

interface Ask {
  readonly task: TaskName;
  readonly params: unknown;
  readonly index: number;
}

process.on('message', (ask: Ask | 'done') => {
  if (ask === 'done') {
    process.disconnect?.();
    return;
  }
  const task = TASKS[ask.task] as (seed: number, index: number, params: unknown) => unknown;
  process.send?.({ index: ask.index, record: task(seedOf(ask.index), ask.index, ask.params) });
});
process.send?.('ready');
