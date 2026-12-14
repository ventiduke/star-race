// The strip: what a solo run is flown on.
//
// In the middle of every stage of a season everybody flies this, one at a
// time, against the clock. It is a straight with things in the way — and
// because nobody else is on it, it is the one place a ship is judged on its
// own: no tow, nobody to shoot, nobody to be shot by.
//
// It is dealt, like the circuit: which obstacles, in what order, and one more
// of them in every stage after the first.
//
// A track in this repo is a closed loop, so the strip is one side of a long,
// thin one: the run is from the line to the finish gate, and the road goes on
// round and back to the line only so that it is a road. Nobody races the way
// back.

import { assemblePlan, B, S, sector, type Piece } from '../../sim/track';
import { makeRng } from '../../sim/rng';
import { layoutOf, made, type Layout } from './circuit';
import { SOLO_OBSTACLES, SOLO_OBSTACLES_MORE } from './tuning';

/** What can be in the way. */
export type Obstacle = 'debris' | 'slalom' | 'storm' | 'well';
export const OBSTACLES: readonly Obstacle[] = ['debris', 'slalom', 'storm', 'well'];

export const OBSTACLE_NAME: Record<Obstacle, string> = {
  debris: 'Debris',
  slalom: 'Slalom',
  storm: 'Ion storm',
  well: 'Gravity well',
};

/** What each asks of a ship, in a line: what the garage says before a run. */
export const OBSTACLE_ASKS: Record<Obstacle, string> = {
  debris: 'costs hull — enough of it is a wreck',
  slalom: 'three tight kinks: grip, and not running wide',
  storm: 'nothing fires inside; abilities come out charged',
  well: 'slings the ship: free speed',
};

export interface Strip {
  readonly layout: Layout;
  /** How far the run is, from the line to the finish gate. */
  readonly distance: number;
  /** What is in the way, in the order it is met. */
  readonly obstacles: readonly Obstacle[];
}

// The shape of it. Clear road from the line, between one obstacle and the
// next, and up to the gate; and the lengths of the things themselves.
const START = 300;
const GAP = 260;
const HOME = 340;
/** Enough rock that one field is most of a bare hull, and two are a wreck for a ship with nothing to take it. */
const ROCK = 420;
const STORM = 300;
const WELL = 220;
/** A kink of the slalom: its radius, and how far it swings each way. Tight enough to run wide in. */
const KINK = [48, 30] as const;
const BETWEEN_KINKS = 24;
/** Past the gate: room to slow down in, the turn for home, and the road up to the line again. */
const RUNOFF = 220;
const TURN = 70;
const LEAD = 80;

/** Out to one side, back across, and straight again: it ends on the line it left. */
const kink = (side: number): Piece[] => {
  const [radius, swing] = KINK;
  return [B(radius, -side * swing), B(radius, side * 2 * swing), B(radius, -side * swing)];
};

const PIECES: Record<Obstacle, () => Piece[]> = {
  debris: () => [made(S(ROCK), 'debris')],
  storm: () => [made(S(STORM), 'storm')],
  well: () => [made(S(WELL), 'well')],
  slalom: () => [...kink(1), S(BETWEEN_KINKS), ...kink(-1), S(BETWEEN_KINKS), ...kink(1)],
};

const BUILT = new Map<string, Strip>();

/** The strip with these obstacles on it, in this order. Built once and kept. */
export function buildStrip(obstacles: readonly Obstacle[]): Strip {
  const key = obstacles.join(',');
  const known = BUILT.get(key);
  if (known !== undefined) return known;

  const run: Piece[] = [S(START)];
  obstacles.forEach((obstacle, i) => {
    run.push(...PIECES[obstacle]());
    run.push(S(i === obstacles.length - 1 ? HOME : GAP));
  });
  // How long the run is as it is flown, and how far it goes as the crow
  // flies: every obstacle ends on the line it began on, so that is one number.
  let distance = 0;
  let reach = 0;
  let heading = 0;
  for (const piece of run) {
    if (piece.kind === 'straight') {
      distance += piece.length;
      reach += piece.length * Math.cos(heading);
    } else {
      const sweep = (piece.sweep * Math.PI) / 180;
      distance += Math.abs(sweep) * piece.radius;
      reach += piece.radius * Math.sign(sweep) * (Math.sin(heading + sweep) - Math.sin(heading));
      heading += sweep;
    }
  }
  const track = assemblePlan({
    name: 'The Strip',
    shape: 'a straight, and things in the way',
    par: 0,
    ring: [
      sector('strip', 'The strip', run),
      sector('back', 'The way back', [S(RUNOFF), B(TURN, 180), S(reach + RUNOFF + LEAD), B(TURN, 180), S(LEAD)]),
    ],
  });
  const strip: Strip = { layout: layoutOf(track), distance, obstacles };
  if (BUILT.size > 60) BUILT.clear();
  BUILT.set(key, strip);
  return strip;
}

/**
 * Deal the obstacles for the solo run of one stage of one season: three to
 * begin with and one more in every stage after, no two the same until there has
 * been one of each.
 */
export function dealObstacles(seed: number, stage: number): Obstacle[] {
  const count = SOLO_OBSTACLES + SOLO_OBSTACLES_MORE * Math.max(0, stage);
  const rng = makeRng(seed).fork(1709 + stage * 19);
  const dealt: Obstacle[] = [];
  let left: Obstacle[] = [];
  for (let i = 0; i < count; i += 1) {
    if (left.length === 0) left = [...OBSTACLES];
    // Never the same thing twice running: two fields end to end are one field.
    const pool = left.filter((obstacle) => obstacle !== dealt[dealt.length - 1]);
    const from = pool.length > 0 ? pool : left;
    const pick = from[Math.floor(rng.unitInterval() * from.length)] as Obstacle;
    left = left.filter((obstacle) => obstacle !== pick);
    dealt.push(pick);
  }
  return dealt;
}

/** The strip one stage's solo run is flown on. */
export const stripFor = (seed: number, stage: number): Strip => buildStrip(dealObstacles(seed, stage));
