// What the film can say is happening to a ship, in the stage's words.
//
// Kept apart from `stage.ts`, and with nothing imported, because the code
// that reads a film is in every screen's first load and the stage is not:
// whoever turns a race into something to draw needs these names without
// fetching the renderer to get them.

/**
 * What a ship is in, as bits: each is something the film says is true of it
 * at this instant, and each is drawn on or under the ship.
 */
export const STATUS = {
  /** Down: a dark hull with its lamps out, smoking, for as long as it lies there. */
  wrecked: 1,
  /** The three things that change a ship's pace: a ring on the road under it, each its own. */
  surge: 2,
  sling: 4,
  slowed: 8,
  /** Nothing can touch it: the moment after a wreck. */
  safe: 16,
  /** Charging in a storm, being mended in a dock, in the rock. */
  storm: 32,
  dock: 64,
  debris: 128,
  /** At full momentum (Tempo), and running on money (Vault): a ring each under the ship. */
  tempo: 256,
  vault: 512,
} as const;

export type BurstKind =
  /** Something landing on this ship. */
  | 'wreck'
  | 'laser'
  | 'missile'
  | 'mine'
  | 'emp'
  | 'debris'
  /** Something leaving it. */
  | 'fire-laser'
  | 'fire-missile'
  | 'fire-mine'
  | 'fire-emp'
  /** Coming back from a wreck. */
  | 'restart';

/** Something that went off at a ship a moment ago, and how far through it is. */
export interface Burst {
  readonly kind: BurstKind;
  /** 0 the instant it happened, 1 when there is nothing left of it. */
  readonly age: number;
  /** How far it reaches along the road, where that is what it is: an EMP. */
  readonly size?: number;
}
