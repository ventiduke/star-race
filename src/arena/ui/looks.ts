// What the player's ship looks like, from what the season says and what the player chose.
//
// **The season decides the hull; the profile decides the paint.** A hull is a
// rule (`sim/hulls.ts`) and a shape, and the shape is the renderer's chassis:
// the Needle is the winged one, the Lantern the sphere in its ring, the Anvil
// the twin hull. The rivals' chassis in `render3d/livery.ts` follow the same
// table, and a test holds them to it.

import { lookOf, PLAYER_LOOK, type Chassis, type ShipLook } from '../../render3d/livery';
import type { HullId } from '../sim/hulls';

export const CHASSIS: Readonly<Record<HullId, Chassis>> = { needle: 'apex', lantern: 'solaris', anvil: 'twin' };

/**
 * The look the player flies under: the hull the season is on, in the paint
 * that was chosen — the game's own, where nothing was. Hand the result to
 * `setPlayerLook` and every screen that draws the player follows.
 */
export function lookFor(hull: HullId, chosen: Partial<Omit<ShipLook, 'chassis'>> = {}): ShipLook {
  return { ...PLAYER_LOOK, ...chosen, chassis: CHASSIS[hull] };
}

/**
 * A racer's own badge, as a small picture the colour of the words it stands
 * beside: nothing for a racer who has none — which is every rival, whose mark
 * is painted on its hull and nowhere else. Wherever the player's name is in a
 * list — the tower, the field, the results, the table — this goes before it.
 */
export function badgeOf(id: string): string {
  const mark = lookOf(id).mark ?? '';
  return mark === '' ? '' : `<svg class="bdg" viewBox="0 0 24 24" aria-hidden="true"><path d="${mark}"/></svg>`;
}
