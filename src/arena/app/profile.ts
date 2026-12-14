// What is kept about the player, as against the season they are in.
//
// A season is thrown away when it ends and whenever the rules change shape. A
// profile is not: it is the record that outlives both, and so it carries a
// version and is migrated rather than dropped. Today it holds the settings and
// which one-time hints have been shown; what a player has earned, chosen and
// done goes beside them, each as a new field with a default below, and an old
// profile gains it by passing through `migrateProfile`.
//
// Pure: no page, no storage. `store.ts` is the only thing that reads or
// writes it anywhere.

export const PROFILE_VERSION = 1;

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
}

export const DEFAULT_SETTINGS: Settings = { sound: true, rate: 1, camera: 'pack', quality: 'auto' };

export const defaultProfile = (): Profile => ({ v: PROFILE_VERSION, settings: DEFAULT_SETTINGS, seen: [] });

const HINTS: readonly Hint[] = ['howto', 'install'];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;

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
  return {
    v: PROFILE_VERSION,
    settings: {
      sound: typeof settings['sound'] === 'boolean' ? settings['sound'] : DEFAULT_SETTINGS.sound,
      rate: oneOf(RATES, settings['rate'], DEFAULT_SETTINGS.rate),
      camera: oneOf(VIEWS, settings['camera'], DEFAULT_SETTINGS.camera),
      quality: oneOf(QUALITIES, settings['quality'], DEFAULT_SETTINGS.quality),
    },
    seen: HINTS.filter((hint) => seen.includes(hint)),
  };
}

export const withSettings = (profile: Profile, change: Partial<Settings>): Profile => ({
  ...profile,
  settings: { ...profile.settings, ...change },
});

export const hasSeen = (profile: Profile, hint: Hint): boolean => profile.seen.includes(hint);

export const withSeen = (profile: Profile, hint: Hint): Profile =>
  hasSeen(profile, hint) ? profile : { ...profile, seen: [...profile.seen, hint] };
