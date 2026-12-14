/**
 * What each part is worth alone on the track, in seconds a race.
 *
 *   npx tsx scripts/arena-parts.ts
 *
 * One ship, nobody else, a handful of seeds: a bare hull, then the hull with
 * one part at each star. It measures only what a part does for the ship that
 * carries it on an empty road — so weapons and anything that needs company
 * read as nothing here, and are judged by `arena-balance.ts` instead.
 */

import { ARENA } from '../src/arena/sim/circuit';
import { PARTS } from '../src/arena/sim/parts';
import { runRace } from '../src/arena/sim/race';
import { COPIES_FOR } from '../src/arena/sim/tuning';

const SEEDS = Array.from({ length: 24 }, (_, i) => 31 + i * 101);

function solo(parts: { id: string; copies: number }[]): { time: number; wide: number; wrecks: number } {
  let time = 0;
  let wide = 0;
  let wrecks = 0;
  for (const seed of SEEDS) {
    const race = runRace(ARENA, [{ id: 'a', name: 'a', parts }], seed, { film: false });
    const report = race.reports[0];
    time += report?.time ?? 0;
    wide += report?.wide ?? 0;
    wrecks += report?.wrecks ?? 0;
  }
  return { time: time / SEEDS.length, wide: wide / SEEDS.length, wrecks: wrecks / SEEDS.length };
}

const bare = solo([]);
console.log(`bare hull: ${bare.time.toFixed(2)}s, wide ${bare.wide.toFixed(1)}, wrecks ${bare.wrecks.toFixed(2)}\n`);
console.log('part              tier   1 star   2 stars  3 stars   (seconds a race gained on the bare hull)');
for (const part of PARTS) {
  const gains = COPIES_FOR.map((copies) => bare.time - solo([{ id: part.id, copies }]).time);
  console.log(
    `${part.id.padEnd(16)}  ${part.tier}     ${gains.map((g) => g.toFixed(2).padStart(6)).join('   ')}`,
  );
}
