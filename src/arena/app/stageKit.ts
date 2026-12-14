// Everything of three.js the arena game touches, in the one module that is
// fetched late. `stageLoader.ts` asks for this file with a dynamic import and
// nothing imports it any other way, so three.js is in no screen's first load —
// and because what is named here is named statically, the bundler still keeps
// only the parts of three.js that are used.

import { Vector3 } from 'three';

export { Stage } from '../../render3d/stage';

/** A point a little above a ship, in the ship's own space: where its tag rides. */
export const ABOVE = new Vector3(0, 2.6, 0);
