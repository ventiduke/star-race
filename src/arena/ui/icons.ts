// The handful of pictures the screen is built from. Drawn here rather than
// loaded, so there is no art to wait for and every one takes its colour from
// the text around it.

import type { Faction, PartClass, StatKey } from '../sim/parts';

/** The mark for a credit: the sim's, so that what it writes about money and what the page draws are one mark. */
export { CREDIT } from '../sim/describe';

const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const CLASS_ICON: Record<PartClass, string> = {
  // Chevrons: going forward, fast.
  drive: svg('<path d="M5 6l6 6-6 6"/><path d="M12 6l6 6-6 6"/>'),
  // A wing.
  aero: svg('<path d="M3 16c6-1 12-4 18-10-2 7-6 11-12 12z"/><path d="M3 16l6 2"/>'),
  // A shield.
  bulwark: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
  // Crosshairs.
  arms: svg('<circle cx="12" cy="12" r="6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'),
  // A bolt.
  tech: svg('<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>'),
  // A compass.
  nav: svg('<circle cx="12" cy="12" r="9"/><path d="M15.5 8.500l-2 5-5 2 2-5z"/>'),
};

const solid = (body: string): string =>
  `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;

/**
 * The factions, as plain shapes. A class is a colour; a faction is a shape —
 * two different kinds of mark for two different kinds of thing, so a part can
 * wear both and neither is mistaken for the other.
 */
export const FACTION_ICON: Record<Faction, string> = {
  helix: solid('<path d="M12 2l8.7 5v10L12 22l-8.700-5V7z"/>'),
  forge: solid('<path d="M12 3l10 18H2z"/>'),
  aegis: solid('<circle cx="12" cy="12" r="9.5"/>'),
  drift: solid('<path d="M12 2l10 10-10 10L2 12z"/>'),
  // An ingot: wide and flat, nothing like the triangle stood on its point.
  vault: solid('<path d="M2 19l4.5-11h11L22 19z"/>'),
  // A crescent: a turn taken at speed.
  tempo: solid('<path d="M14 2.5a9.5 9.5 0 1 0 7.5 15.2A7.6 7.6 0 0 1 14 2.5z"/>'),
};

export const STAT_ICON: Record<StatKey, string> = {
  speed: svg('<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-6"/>'),
  accel: svg('<path d="M4 18l6-6 4 4 6-8"/><path d="M15 8h5v5"/>'),
  grip: svg('<path d="M5 19c0-8 6-14 14-14"/><path d="M5 19h4M5 19v-4"/>'),
  hull: svg('<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 5.500-7 10-7 10z"/>'),
  shield: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'),
  reactor: svg('<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>'),
};

export const stars = (n: number): string =>
  `<span class="stars">${'★'.repeat(n)}<s>${'★'.repeat(3 - n)}</s></span>`;


/** The gear the settings are behind, wherever they are reached from. */
/** Home: a house, for the way from a season back to the screen it started from. */
export const HOME = svg('<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>');

export const GEAR = svg(
  '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="7"/>',
);
