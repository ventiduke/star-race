// The handful of pictures the screen is built from. Drawn here rather than
// loaded, so there is no art to wait for and every one takes its colour from
// the text around it.

import type { PartClass, StatKey } from '../sim/parts';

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

export const CREDIT = '◈';
