// Everything the game keeps between visits, and the only code that touches
// localStorage.
//
// Two records, kept apart because they live for different lengths of time:
//
//   star-race.run          the season being played: `{ v, season, stand?, id? }`.
//                          `id` is the season's number, taken from the profile
//                          when the season was started: what the pass pays a
//                          season by, once. A run saved before there was a pass
//                          has none, and is given one when it is picked up.
//                          `v` is the shape of a season. When the rules change
//                          that shape, RUN_VERSION goes up, a run of another
//                          version is not carried over, and the player is told
//                          so once — never silently handed a different season.
//   star-race.profile.v1   the player: settings, hints seen, and what they
//                          have earned, chosen and done. Versioned inside and
//                          migrated (`meta/profile.ts`), so nothing a change to
//                          the season does can drop it.
//
// A run is written the moment a season is made, and again whenever it moves.
// A season that has ended is kept too, until the player presses New season:
// coming back on the season's own sheet finds that sheet again (the pass pays
// a season by its number, once, so showing it again pays nothing twice).
// It also says where the season *stands* when that is not "in the garage": a
// race is committed when it is run, not when its sheet is closed, so a reload
// on the results cannot be used to take the same race again on the same dice
// with a different ship.
//
// The storage itself is handed in, so all of this runs under Node in a test.

import type { DashTake } from '../sim/dash';
import type { Season } from '../sim/season';
import { FIELD, SEASON_LENGTHS } from '../sim/tuning';
import { defaultProfile, isSeasonId, migrateProfile, withSettings, type Profile } from './profile';

export const RUN_KEY = 'star-race.run';
export const PROFILE_KEY = 'star-race.profile.v1';
/**
 * The shape of a season. Raise it when `Season` changes in a way an old save cannot be read as — or
 * when the same shape comes to mean something else. 3: one copy is a mod and a star takes a kit of
 * spares (2026-12-14); a garage saved when three alike built a mod counts its copies the old way.
 */
export const RUN_VERSION = 3;

/** Keys this game once wrote and no longer reads: the season under each of its fourteen shapes, and the sound switch. */
const OLD_SEASONS = Array.from({ length: 14 }, (_, i) => `star-race.arena.v${i + 1}`);
const OLD_SOUND = 'star-race.sound';

/** As much of `Storage` as is used. */
export interface Backend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Where a season stands when it is not simply waiting in the garage.
 *
 * `results`: the race the season is about to run has been run. The season
 * stored is the one it was run *from*; the race is computed again from it —
 * the rules are pure, so it is the same race — and its sheet is shown.
 *
 * `dashdone`: the dash has been flown, by hand, and this is what everybody
 * took. That cannot be computed again, so it is kept.
 */
export type Stand =
  | { readonly kind: 'results' }
  | { readonly kind: 'dashdone'; readonly takes: readonly DashTake[] };

export interface Run {
  readonly season: Season;
  readonly stand?: Stand;
  /** The season's number (`beginSeason`): what `applySeason` pays it by. Not in a run saved before the pass. */
  readonly id?: number;
}

export interface Loaded {
  readonly run: Run | undefined;
  /** A season was being played and could not be read back: the player is owed a sentence. */
  readonly lost: boolean;
}

export interface Store {
  loadRun(): Loaded;
  saveRun(run: Run): void;
  /** The season is over and its sheet has been left: there is nothing to come back to. */
  clearRun(): void;
  readonly profile: Profile;
  /**
   * Change the profile and keep it. `change` is handed the profile as it is stored now — another visit may
   * have written it — so a change must be made to what it is handed, never to a profile read before.
   */
  update(change: (profile: Profile) => Profile): Profile;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Enough of a look at a stored season to trust the rest of it to the rules. */
export function isSeason(value: unknown): value is Season {
  if (!isRecord(value)) return false;
  const racers = value['racers'];
  return (
    typeof value['seed'] === 'number' &&
    typeof value['round'] === 'number' &&
    typeof value['pacing'] === 'number' &&
    typeof value['solos'] === 'number' &&
    // A season saved before there was a choice of length has none, and is a full one.
    (value['length'] === undefined || (SEASON_LENGTHS as readonly unknown[]).includes(value['length'])) &&
    Array.isArray(racers) &&
    racers.length === FIELD &&
    racers.every((racer: unknown) => {
      const garage = isRecord(racer) ? racer['garage'] : undefined;
      return (
        isRecord(racer) &&
        typeof racer['id'] === 'string' &&
        isRecord(garage) &&
        Array.isArray(garage['parts']) &&
        Array.isArray(garage['augments']) &&
        Array.isArray(garage['bench']) &&
        Array.isArray(garage['loose']) &&
        Array.isArray(garage['plan']) &&
        Array.isArray(garage['shop']) &&
        typeof garage['credits'] === 'number' &&
        typeof garage['benchSlots'] === 'number' &&
        typeof garage['sims'] === 'number' &&
        typeof garage['xp'] === 'number'
      );
    })
  );
}

const isTake = (value: unknown): value is DashTake =>
  isRecord(value) &&
  typeof value['id'] === 'string' &&
  typeof value['kind'] === 'string' &&
  typeof value['amount'] === 'number' &&
  typeof value['leaf'] === 'number' &&
  typeof value['leftover'] === 'boolean';

/** Where a stored season stands, if it says so in a way that still makes sense for it. */
function standOf(value: unknown, season: Season): Stand | undefined {
  if (!isRecord(value)) return undefined;
  if (value['kind'] === 'results' && season.dash !== true && season.offer === undefined) return { kind: 'results' };
  const takes = value['takes'];
  if (value['kind'] === 'dashdone' && season.dash === true && Array.isArray(takes) && takes.every(isTake)) {
    return { kind: 'dashdone', takes };
  }
  return undefined;
}

/** The browser's storage, or nothing where a page is not allowed any. */
export function browserBackend(): Backend | undefined {
  try {
    const storage = window.localStorage;
    // Asking is not enough: private modes hand over a storage that throws on use.
    storage.getItem(RUN_KEY);
    return storage;
  } catch {
    return undefined;
  }
}

export function createStore(backend: Backend | undefined): Store {
  const read = (key: string): string | null => {
    try {
      return backend?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  /** Whether it was written. */
  const write = (key: string, value: string): boolean => {
    try {
      backend?.setItem(key, value);
      return backend !== undefined;
    } catch {
      // Full, or forbidden: it is simply not remembered.
      return false;
    }
  };
  const drop = (key: string): void => {
    try {
      backend?.removeItem(key);
    } catch {
      // Nothing to do about it.
    }
  };
  const parse = (text: string | null): unknown => {
    if (text === null) return undefined;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return undefined;
    }
  };

  // The profile is read once and held: every later change goes through `update`, which reads it again first
  // if something else has written it since — the game open twice, in a tab and from the Home Screen, must not
  // give two seasons one number (the second would never be paid) or write one visit's Renown over the other's.
  // The season being played is still one key: if both visits play one, the one that saves last keeps its run, and
  // the other's season is paid only if it is flown to its end in that visit.
  let profile = defaultProfile();
  const kept = read(PROFILE_KEY);
  /** The text of the profile as this visit last read or wrote it. */
  let known = kept;
  if (kept !== null) {
    profile = migrateProfile(parse(kept));
  } else {
    // The one setting there used to be, under its old key: carried in, once.
    const sound = read(OLD_SOUND);
    if (sound !== null) {
      profile = withSettings(profile, { sound: sound !== '0' });
      const text = JSON.stringify(profile);
      if (write(PROFILE_KEY, text)) known = text;
    }
  }
  drop(OLD_SOUND);

  return {
    loadRun() {
      // A season saved by an earlier shape of the game cannot be played by this one.
      let lost = false;
      for (const key of OLD_SEASONS) {
        if (read(key) !== null) {
          lost = true;
          drop(key);
        }
      }
      const text = read(RUN_KEY);
      if (text === null) return { run: undefined, lost };
      const stored = parse(text);
      if (!isRecord(stored) || stored['v'] !== RUN_VERSION || !isSeason(stored['season'])) {
        drop(RUN_KEY);
        return { run: undefined, lost: true };
      }
      const season = stored['season'];
      // A season that had ended is kept, for its sheet, until New season is pressed; it stands nowhere but there.
      const stand = season.over ? undefined : standOf(stored['stand'], season);
      const id = stored['id'];
      const numbered = isSeasonId(id) ? { id } : {};
      return { run: { season, ...(stand === undefined ? {} : { stand }), ...numbered }, lost };
    },

    saveRun(run) {
      write(
        RUN_KEY,
        JSON.stringify({ v: RUN_VERSION, season: run.season, ...(run.stand === undefined ? {} : { stand: run.stand }), ...(run.id === undefined ? {} : { id: run.id }) }),
      );
    },

    clearRun() {
      drop(RUN_KEY);
    },

    get profile() {
      return profile;
    },

    update(change) {
      const now = read(PROFILE_KEY);
      if (now !== null && now !== known) {
        profile = migrateProfile(parse(now));
        known = now;
      }
      const next = change(profile);
      if (next !== profile) {
        profile = next;
        // What is stored is what this visit knows only if it was stored: a write refused leaves the stored text as it
        // was, and reading that back as somebody else's would throw away what this visit has just done.
        const text = JSON.stringify(profile);
        if (write(PROFILE_KEY, text)) known = text;
      }
      return profile;
    },
  };
}
