/**
 * What a season process can be asked to do: one season of one tool, from a
 * seed, to a record of plain data. Everything here is a pure function of its
 * arguments, which is the whole of why seasons can be flown anywhere and added
 * up afterwards.
 */

import { censusSeason } from './census';
import { ladderSeason } from './ladder';
import { worthSeason } from './worth';

export const TASKS = {
  census: censusSeason,
  ladder: ladderSeason,
  worth: worthSeason,
} as const;

export type TaskName = keyof typeof TASKS;
