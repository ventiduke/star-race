// What is kept about the player, as against the season they are in.
//
// A season is thrown away when it ends and whenever the rules change shape. A
// profile is not: it is the record that outlives both, and so it carries a
// version and is migrated rather than dropped. Today it holds the settings and
// which one-time hints have been shown; what a player has earned, chosen and
// done goes beside them, each as a new field with a default below, and an old
// profile gains it by passing through `migrateProfile`. The first of those is
// `setup`: the hull and the league last chosen for a season, so the sheet that
// asks opens on them.
//
// Pure: no page, no storage. `store.ts` is the only thing that reads or
// writes it anywhere.

import type { League } from '../sim/brain';
import { DEFAULT_HULL, HULL_IDS, type HullId } from '../sim/hulls';
import { DEFAULT_LEAGUE, FIRST_LEAGUE, LEAGUES } from '../sim/tuning';

export const PROFILE_VERSION = 1;

/** The leagues there are, in the order they are offered: gentlest first. */
export const LEAGUE_IDS = Object.keys(LEAGUES) as readonly League[];

/** What is chosen before a season, and kept for all of it. Only what changes play: a ship's paint goes elsewhere. */
export interface SeasonChoice {
  readonly hull: HullId;
  readonly league: League;
}

/** What the new-season sheet has chosen the first time anybody sees it. */
export const DEFAULT_CHOICE: SeasonChoice = { hull: DEFAULT_HULL, league: FIRST_LEAGUE };

/**
 * What a season asked for by its seed alone is flown as: the sim's own
 * defaults, so a seed is one season for everybody and the one the balance
 * tools fly.
 */
export const STOCK_CHOICE: SeasonChoice = { hull: DEFAULT_HULL, league: DEFAULT_LEAGUE };

/** How fast a film plays. */
export const RATES = [1, 2, 4] as const;
export type Rate = (typeof RATES)[number];

/** The two ways to watch a race: from above, and from behind the player's ship. */
export const VIEWS = ['pack', 'chase'] as const;
export type View = (typeof VIEWS)[number];

/** How much the 3D view draws: decided by the machine, or by the player. */
export const QUALITIES = ['auto', 'low', 'high'] as const;
export type QualityChoice = (typeof QUALITIES)[number];

export interface Settings {
  readonly sound: boolean;
  /** The speed a film starts at: whatever it was last left at. */
  readonly rate: Rate;
  readonly camera: View;
  readonly quality: QualityChoice;
}

/** The things that are said once and then never again. */
export type Hint = 'howto' | 'install';

export interface Profile {
  readonly v: typeof PROFILE_VERSION;
  readonly settings: Settings;
  /** The hints that have been shown and put away. */
  readonly seen: readonly Hint[];
  /** The hull and the league last chosen for a season: what the next one is offered on. */
  readonly setup: SeasonChoice;
}

export const DEFAULT_SETTINGS: Settings = { sound: true, rate: 1, camera: 'pack', quality: 'auto' };

export const defaultProfile = (): Profile => ({ v: PROFILE_VERSION, settings: DEFAULT_SETTINGS, seen: [], setup: DEFAULT_CHOICE });

const HINTS: readonly Hint[] = ['howto', 'install'];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;

/**
 * A choice for a season out of anything at all — a stored profile, the words
 * of an address: a hull or a league this game does not have is the usual one.
 */
export const choiceFrom = (hull: unknown, league: unknown, fallback: SeasonChoice = DEFAULT_CHOICE): SeasonChoice => ({
  hull: oneOf(HULL_IDS, hull, fallback.hull),
  league: oneOf(LEAGUE_IDS, league, fallback.league),
});

/**
 * Any profile ever written, as the profile of today. Never throws and never
 * returns less than a whole profile: a field that is missing, or that holds
 * something this version does not know, takes its default and every other
 * field is kept. A profile from a later version of the game is read the same
 * way — what this version understands of it survives.
 *
 * A new version adds its step here, above the reading of the fields:
 * `if (from < 2) { ... }`.
 */
export function migrateProfile(stored: unknown): Profile {
  if (!isRecord(stored)) return defaultProfile();
  const settings = isRecord(stored['settings']) ? stored['settings'] : {};
  const seen = Array.isArray(stored['seen']) ? stored['seen'] : [];
  const setup = isRecord(stored['setup']) ? stored['setup'] : {};
  return {
    v: PROFILE_VERSION,
    settings: {
      sound: typeof settings['sound'] === 'boolean' ? settings['sound'] : DEFAULT_SETTINGS.sound,
      rate: oneOf(RATES, settings['rate'], DEFAULT_SETTINGS.rate),
      camera: oneOf(VIEWS, settings['camera'], DEFAULT_SETTINGS.camera),
      quality: oneOf(QUALITIES, settings['quality'], DEFAULT_SETTINGS.quality),
    },
    seen: HINTS.filter((hint) => seen.includes(hint)),
    setup: choiceFrom(setup['hull'], setup['league']),
  };
}

export const withSettings = (profile: Profile, change: Partial<Settings>): Profile => ({
  ...profile,
  settings: { ...profile.settings, ...change },
});

export const hasSeen = (profile: Profile, hint: Hint): boolean => profile.seen.includes(hint);

export const withSeen = (profile: Profile, hint: Hint): Profile =>
  hasSeen(profile, hint) ? profile : { ...profile, seen: [...profile.seen, hint] };

/** Remember what was chosen for a season. The same profile back when it is what was chosen last time. */
export const withSetup = (profile: Profile, choice: SeasonChoice): Profile =>
  profile.setup.hull === choice.hull && profile.setup.league === choice.league ? profile : { ...profile, setup: { hull: choice.hull, league: choice.league } };
