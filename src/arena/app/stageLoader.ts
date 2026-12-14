// The 3D stage, fetched when it is wanted and not before.
//
// three.js is most of what this game weighs, and the garage, the shop, the
// route sheet and the dash draw none of it. So nothing here is imported until
// somebody asks: the page that opens is the garage alone, and the stage is
// fetched when there is a race to watch.
//
// Nothing in the arena game names `three` or `Stage` as a value but
// `stageKit.ts`, which is fetched from here. Everything else holds the type.

import type { Quality, Stage } from '../../render3d/stage';

export interface LoadedStage {
  readonly stage: Stage;
}

/**
 * The face the stage letters in — numbers, team names, the signs over the
 * road. A canvas draws in whatever is loaded at the instant it draws, and the
 * page's own lettering may not have asked for this weight yet; so it is asked
 * for here, and the stage waits for it. Never for long: a device that will not
 * give it up gets the next face in the list.
 */
function lettering(): Promise<unknown> {
  try {
    const asked = document.fonts.load('italic 700 32px "Barlow Condensed"').then(() => document.fonts.load('700 32px "Barlow Condensed"'));
    return Promise.race([asked, new Promise((done) => setTimeout(done, 1500))]).catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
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
    const [kit] = await Promise.all([import('./stageKit'), lettering()]);
    return { stage: new kit.Stage(canvas, quality) };
  } catch {
    return undefined;
  }
}
