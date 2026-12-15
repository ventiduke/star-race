// What the player's ship looks like, from what the season says and what the player chose.
//
// **The season decides the hull; the profile decides the paint.** A hull is a
// rule (`sim/hulls.ts`) and a shape, and the shape is the renderer's chassis:
// the Needle is the winged one, the Lantern the sphere in its ring, the Anvil
// the twin hull. The rivals' chassis in `render3d/livery.ts` follow the same
// table, and a test holds them to it.

import { lookOf, PLAYER_LOOK, type Chassis, type ShipLook } from '../../render3d/livery';
import { idOf, itemOf } from '../meta/cosmetics';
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

/** The title the player wears (`profile.look.title`), by its name: set by the shell with the rest of the look. */
let playerTitle = '';

/**
 * The words to stand after You for a title worn, by its key: its name — or
 * nothing for the one everybody starts with. "You ROOKIE" in a Rookie season's
 * table reads as the league, and a title that says nothing earned is noise.
 */
export const titleShown = (key: string): string => {
  const item = itemOf(idOf('title', key));
  return item === undefined || item.free ? '' : item.name;
};
export function setPlayerTitle(name: string): void {
  playerTitle = name;
}

/**
 * A racer's title, as a small line under their name on a sheet: the player's,
 * and nobody else's — rivals have none. Nothing where none is worn.
 */
export function titleOf(id: string): string {
  return id !== 'player' || playerTitle === '' ? '' : `<small class="ttl">${playerTitle.replace(/</g, '&lt;')}</small>`;
}
