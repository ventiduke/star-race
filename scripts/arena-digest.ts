/**
 * Whole seasons of the arena game, hashed: the proof that a change to the
 * simulation changed no result.
 *
 *   npm run arena:digest [-- --seasons 10] [--no-film] [--twice]
 *
 * Every seed is played twice over: once with a rival's brain in the player's
 * seat, and once with a scripted person there, who shops from outside the
 * season, plans a way round, holds each dash and then flies it, and takes the
 * first augment offered. Everything every round produces goes into a SHA-256.
 *
 *   lean   every round's laps, ticks, events, order, reports, stats, plans and
 *          mines; the payouts, the points scored, who was cut, what the dash
 *          gave; and the whole season afterwards, every racer's garage included.
 *   full   all of that, and every frame of every film.
 *
 * A refactor quotes the two before and after, and they must be the same. A rule
 * change moves them, and is meant to — which is why this is a script and not a
 * test with a golden hash in it.
 *
 * `--no-film` runs the races without keeping a film: `lean` must not move, and
 * there is no `full`. `--twice` plays the seasons a second time in the same
 * process, in the opposite order, and fails if any season came out differently
 * with the sim's caches warm than it did with them cold.
 */

import { createHash } from 'node:crypto';

import { shopAs } from '../src/arena/sim/bots';
import { finishDash, takesOf } from '../src/arena/sim/dash';
import {
  chooseAugment,
  dashDue,
  endStage,
  newDash,
  newSeason,
  playRound,
  playerOf,
  rivalPlan,
  withPlayerGarage,
  type RoundResult,
  type Season,
} from '../src/arena/sim/season';

const flag = (name: string): boolean => process.argv.includes(`--${name}`);
const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};

const seeds = Number(arg('seasons', '10'));
const film = !flag('no-film');
const twice = flag('twice');

/** The seeds `arena:balance` plays, so a digest and a balance table are about the same seasons. */
const seedOf = (index: number): number => 1000 + index * 7919;

/**
 * The person in the seat, scripted. They shop as Flat out would — from outside
 * the season, through the garage, on dice of their own — and plan the way round
 * that a rival with their ship would take. Not a rival: the season treats them
 * as a person, so it waits on their dash and on their choice of augment.
 */
function visit(season: Season): Season {
  if (season.over) return season;
  const me = playerOf(season);
  const garage = shopAs(me.garage, 'racer', season.round, (season.seed ^ 0x51ed) >>> 0);
  const shopped = withPlayerGarage(season, garage);
  const plan = rivalPlan(shopped, playerOf(shopped)) ?? [];
  return withPlayerGarage(shopped, { ...garage, plan });
}

/**
 * A ship's numbers as the race read them, and nothing it was described with:
 * a fitted ability names its part by id rather than carrying the catalogue
 * entry, and a set says where it stands without the words for it. The words
 * and the shape of the catalogue are not a result — every number they carry
 * is folded into the stats beside them, and what the race did with those is
 * hashed everywhere else — so rewriting how a part or a set is described, or
 * how the catalogue is laid out, cannot move a hash, and any number that moves
 * still does.
 */
const statsText = (stats: RoundResult['race']['stats']): unknown =>
  stats.map((ship) => ({
    ...ship,
    abilities: ship.abilities.map((fitted) => ({ ...fitted, part: fitted.part.id })),
    leagues: ship.leagues.map((set) => ({ key: set.key, count: set.count, level: set.level, toNext: set.toNext })),
  }));

/** What a round is, as text: everything but the film. */
const roundText = (result: RoundResult): string =>
  JSON.stringify([
    result.race.laps,
    result.race.ticks,
    result.race.events,
    result.race.order,
    result.race.reports,
    statsText(result.race.stats),
    result.race.plans,
    result.race.mines,
    result.payouts,
    result.scored,
    result.cuts,
    result.round,
    result.pacing,
    result.solo,
    result.dash?.takes,
    result.season,
  ]);

interface Played {
  readonly lean: string;
  readonly full: string;
  readonly rounds: number;
}

const now = (): number => Number(process.hrtime.bigint()) / 1e6;
/** Milliseconds spent inside `playRound`, and nowhere else: the hashing is not the simulation. */
let simMs = 0;

/** One season, start to finish, hashed. `person` puts the scripted person in the seat. */
function play(seed: number, person: boolean): Played {
  const lean = createHash('sha256');
  const full = createHash('sha256');
  let season: Season = person ? newSeason(seed) : newSeason(seed, 'allrounder');
  let rounds = 0;
  for (let guard = 0; guard < 60 && !season.over; guard += 1) {
    if (person) season = visit(season);
    const began = now();
    const result = playRound(season, undefined, person, { film });
    simMs += now() - began;
    const text = roundText(result);
    lean.update(text);
    full.update(text);
    if (film) full.update(JSON.stringify(result.race.frames));
    season = result.season;
    rounds += 1;
    // The person flies the dash they were left with — on autopilot, but through the calls the page makes.
    if (person && dashDue(season)) {
      const ended = endStage(season, takesOf(finishDash(newDash(season))));
      const dashText = JSON.stringify([ended.takes, ended.season]);
      lean.update(dashText);
      full.update(dashText);
      season = ended.season;
    }
    if (season.offer !== undefined) season = chooseAugment(season, season.offer[0] as string);
  }
  return { lean: lean.digest('hex'), full: full.digest('hex'), rounds };
}

const order: { seed: number; person: boolean }[] = [];
for (let index = 0; index < seeds; index += 1) {
  order.push({ seed: seedOf(index), person: false }, { seed: seedOf(index), person: true });
}

const lean = createHash('sha256');
const full = createHash('sha256');
const cold: Played[] = [];
let rounds = 0;
for (const { seed, person } of order) {
  const played = play(seed, person);
  cold.push(played);
  lean.update(played.lean);
  full.update(played.full);
  rounds += played.rounds;
}
const took = simMs;

console.log(
  `arena:digest — ${order.length} seasons (${seeds} seeds, a bot in the seat and a person), ${rounds} rounds, film ${film ? 'kept' : 'not kept'}`,
);
console.log(`lean ${lean.digest('hex')}`);
if (film) console.log(`full ${full.digest('hex')}`);
console.log(`playRound: ${took.toFixed(0)} ms, ${(took / order.length).toFixed(0)} ms a season`);

if (twice) {
  let differ = 0;
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const { seed, person } = order[i] as (typeof order)[number];
    const warm = play(seed, person);
    const first = cold[i] as Played;
    if (warm.lean !== first.lean || warm.full !== first.full) {
      differ += 1;
      console.log(`  seed ${seed}, ${person ? 'a person' : 'a bot'} in the seat: came out differently the second time`);
    }
  }
  console.log(
    differ === 0
      ? 'twice: every season came out the same with the caches warm, in the opposite order'
      : `twice: ${differ} of ${order.length} seasons DIFFER between a cold and a warm process`,
  );
  if (differ > 0) process.exitCode = 1;
}
