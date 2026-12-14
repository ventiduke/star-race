// The 3D stage, fetched when it is wanted and not before.
//
// three.js is most of what this game weighs, and the garage, the shop, the
// route sheet and the dash draw none of it. So nothing here is imported until
// somebody asks: the page that opens is the garage alone, the stage arrives
// while the player is reading the shop, and the first press of Race waits for
// it only if it has not.
//
// Nothing in the arena game names `three` or `Stage` as a value but
// `stageKit.ts`, which is fetched from here. Everything else holds the type.

import type { Quality, Stage } from '../../render3d/stage';

export interface LoadedStage {
  readonly stage: Stage;
  /** A point a little above a ship, in the ship's own space: where its tag rides. */
  readonly above: NonNullable<Parameters<Stage['screenOf']>[1]>;
}

/** True if this device can draw the 3D view at all. Asked before anything is fetched. */
export function canDraw3d(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
}

/**
 * Fetch the stage and stand it up on a canvas. Undefined where the device
 * cannot draw it, or the code could not be fetched: the game then plays flat,
 * with the race told by its HUD alone.
 */
export async function loadStage(canvas: HTMLCanvasElement, quality: Quality | undefined): Promise<LoadedStage | undefined> {
  if (!canDraw3d()) return undefined;
  try {
    const kit = await import('./stageKit');
    return { stage: new kit.Stage(canvas, quality), above: kit.ABOVE };
  } catch {
    return undefined;
  }
}
