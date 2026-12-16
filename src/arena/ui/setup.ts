// What a league is, in words: said before a season on the screen it is chosen
// on (`preseason.ts`), and in the garage when the hull's button is asked.
//
// Every word is made from the numbers in `LEAGUES` that the league is — how its
// rivals shop — so a league that is retuned says so without anybody rewriting
// it. Each way a league's rivals shop is said twice from the one place: as part
// of a sentence (`leagueLine`), and as a few words that fit a button on a phone
// (`leagueFacts`). A league that also holds the rivals' pace back has to say
// that, and does.
//
// And a season in progress, in the few words the home screen's Continue has room for (`whereWords`, `seasonWords`).

import type { Home } from '../app/run';
import type { SeasonChoice } from '../meta/profile';
import { handicapOf, type League } from '../sim/brain';
import { HULL_NAME } from '../sim/hulls';
import { LEAGUES, PACING_LAPS } from '../sim/tuning';
import { CREDIT } from './icons';

/** A few things as a phrase: "a", "a and b", "a, b and c". */
const listed = (things: readonly string[]): string =>
  things.length <= 1
    ? (things[0] ?? '')
    : `${things.slice(0, -1).join(', ')} and ${things[things.length - 1]}`;

/** One way a league's rivals shop: as it reads in a sentence after "Rivals", and as two or three words under the heading "Rivals". */
interface Way {
  readonly said: string;
  readonly short: string;
}

function waysOf(league: League): readonly Way[] {
  const def = LEAGUES[league];
  return [
    def.rerolls === 0
      ? { said: 'never reroll', short: 'no rerolls' }
      : def.rerolls === 1
        ? { said: 'reroll once a visit', short: '1 reroll' }
        : {
            said: `reroll up to ${def.rerolls} times a visit`,
            short: `${def.rerolls} rerolls`,
          },
    def.sells > 0
      ? { said: 'swap weak mods out', short: 'swap weak mods' }
      : { said: 'keep what they first fit', short: 'keep first fit' },
    def.idle > 0
      ? {
          said: `leave ${CREDIT} ${def.idle} unspent`,
          short: `${CREDIT} ${def.idle} unspent`,
        }
      : def.spends > 0
        ? { said: 'spend it all', short: 'spend all' }
        : { said: 'bank to the last', short: 'bank all' },
    // A rival with favourites (`fancy`) is wrong in a way that can be seen on its ship, so that is the thing to say of it.
    ...(def.fancy > 0
      ? [{ said: 'fly parts they overrate', short: 'pet parts' }]
      : def.misjudge >= 0.5
        ? [{ said: 'often misjudge a part', short: 'often misjudge' }]
        : def.misjudge <= 0.1
          ? [{ said: 'rarely misjudge a part', short: 'rarely misjudge' }]
          : []),
  ];
}

/**
 * How the rivals of a league shop, in a sentence made from its numbers: how
 * much they reroll, whether a weak mod is swapped out, what they do with the
 * money they have left, and how well they know what a part is worth.
 */
export function leagueLine(league: League): string {
  return `Rivals ${listed(waysOf(league).map((way) => way.said))}.`;
}

/**
 * The same, as the two or three words each that a button on a phone has room
 * for: three leagues are compared side by side, and a sentence each is three
 * sentences too many. What the rivals do, in the order `leagueLine` says it —
 * and said under the word "Rivals", so nobody reads "no rerolls" as a rule for
 * themselves. A league that holds its rivals' pace back says that here too.
 */
export function leagueFacts(league: League): readonly string[] {
  const held = handicapOf(league);
  return [
    ...waysOf(league).map((way) => way.short),
    ...(held === undefined ? [] : [`held to ${Math.round(held * 100)}% pace`]),
  ];
}

/**
 * What a league does that is not shopping, if it does anything: said on its
 * card, or it would be a lie by omission. `pace` is the share of their pace
 * its rivals are held to (`handicapOf`), and nothing when that is all of it.
 */
export const handicapText = (pace: number | undefined): string =>
  pace === undefined
    ? ''
    : `Rivals are also held to ${Math.round(pace * 100)}% of their pace.`;
export const handicapLine = (league: League): string => handicapText(handicapOf(league));

// ---------------------------------------------------------------------------
// A season in progress, in words: the home screen's Continue, and the sheet that asks before it is given up
// ---------------------------------------------------------------------------

/** "1st", "2nd", "11th". */
export const ordinal = (n: number): string =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;

/** Where a season in progress stands, in a few words: "Race 7 of 16", "Pacing lap 2 of 3", "Race 7 results". */
export function whereWords(home: Home): string {
  switch (home.at) {
    case 'pacing':
      return `Pacing lap ${home.lap} of ${PACING_LAPS}`;
    case 'solo':
      return `Solo run · before race ${home.race}`;
    case 'augment':
      return `Augment to pick · race ${home.race} next`;
    case 'dash':
      return `The dash · race ${home.race} next`;
    case 'results':
      return `Race ${home.race} of ${home.rounds} · results`;
    case 'dashdone':
      return `The dash · results`;
    default:
      return `Race ${home.race} of ${home.rounds}`;
  }
}

/** What a season is flown on, in a few words: "Needle · Club", "Anvil · Works · Sprint". */
export const seasonWords = (choice: SeasonChoice): string =>
  `${HULL_NAME[choice.hull]} · ${LEAGUES[choice.league].name}${choice.length === 'sprint' ? ' · Sprint' : ''}`;

/** Where the player is in the table, as a phrase — "4th in the table" — or nothing before a race has been run. */
export const placeWords = (home: Home): string => (home.left >= home.rounds ? '' : `${ordinal(home.place)} in the table`);
