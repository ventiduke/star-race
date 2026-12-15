// Before a season: the two things that are chosen once and kept for all of it —
// the hull the ship is built on, and the league it is flown in.
//
// A plain sheet, on purpose. The screen this is standing in for has a ship on a
// turntable, paint and a number; this one has the two choices that change play
// and a Start button, so that hulls and leagues can be played before that
// screen exists. It is one function from a choice to a sheet: whatever replaces
// it is handed the same choice and reports the same three things — a hull
// picked, a league picked, Start.
//
// Every word on it is the sim's: a hull's rule is written from `HULL_TRAITS` (`hullText`), and a league's
// line is made from the numbers in `LEAGUES` that it is — how the rivals shop —
// so a league that is retuned says so here without anybody rewriting it. A
// league that also holds the rivals' pace back has to say that, and does.

import type { SeasonChoice } from '../app/profile';
import { handicapOf, LEAGUE_IDS, type League } from '../sim/brain';
import { hullText } from '../sim/describe';
import { HULL_IDS, HULL_NAME } from '../sim/hulls';
import { HULL_TRAITS, LEAGUES } from '../sim/tuning';
import { CREDIT } from './icons';
import type { SheetSpec } from './sheet';

/** A few things as a phrase: "a", "a and b", "a, b and c". */
const listed = (things: readonly string[]): string =>
  things.length <= 1 ? (things[0] ?? '') : `${things.slice(0, -1).join(', ')} and ${things[things.length - 1]}`;

/**
 * How the rivals of a league shop, in a sentence made from its numbers: how
 * much they reroll, whether a weak mod is swapped out, what they do with the
 * money they have left, and how well they know what a part is worth — or, in
 * a league whose rivals have favourites (`fancy`), that they fly them. Short
 * enough to be two lines beside the league's name on the narrowest phone.
 */
export function leagueLine(league: League): string {
  const def = LEAGUES[league];
  const ways = [
    def.rerolls === 0 ? 'never reroll' : `reroll up to ${def.rerolls} times a visit`,
    def.sells > 0 ? 'swap weak mods out' : 'keep what they first fit',
    def.idle > 0 ? `leave ${CREDIT} ${def.idle} unspent` : def.spends > 0 ? 'spend it all' : 'bank to the last',
    // A rival with favourites is wrong in a way that can be seen on its ship, so that is the thing to say of it.
    ...(def.fancy > 0
      ? ['fly parts they overrate']
      : def.misjudge >= 0.5
        ? ['often misjudge a part']
        : def.misjudge <= 0.1
          ? ['rarely misjudge a part']
          : []),
  ];
  return `Rivals ${listed(ways)}.`;
}

/**
 * What a league does that is not shopping, if it does anything: said on its
 * card, or it would be a lie by omission. `pace` is the share of their pace
 * its rivals are held to (`handicapOf`), and nothing when that is all of it.
 */
export const handicapText = (pace: number | undefined): string =>
  pace === undefined ? '' : `Rivals are also held to ${Math.round(pace * 100)}% of their pace.`;
export const handicapLine = (league: League): string => handicapText(handicapOf(league));

/** The sheet a season starts from. `choice` is what is picked so far: it opens on what was picked last time. */
export function setupSheet(choice: SeasonChoice): SheetSpec {
  const hulls = HULL_IDS.map(
    (hull) => `<button class="su-pick ${hull === choice.hull ? 'on' : ''}" data-do="pickhull" data-k="${hull}" aria-pressed="${hull === choice.hull}">
        <b>${HULL_NAME[hull]}</b><i>${HULL_TRAITS[hull].name}</i><em>${hullText(hull)}</em>
      </button>`,
  ).join('');
  const leagues = LEAGUE_IDS.map((league) => {
    const held = handicapLine(league);
    return `<button class="su-pick ${league === choice.league ? 'on' : ''}" data-do="pickleague" data-k="${league}" aria-pressed="${league === choice.league}">
        <b>${LEAGUES[league].name}</b><em>${leagueLine(league)}${held === '' ? '' : ` <u>${held}</u>`}</em>
      </button>`;
  }).join('');
  return {
    kind: 'setup',
    title: 'New season',
    label: 'Before the first lap',
    detail: 'Choose a hull and a league: both are kept for the whole season. Every league has the same pay and the same parts — what changes is how well the rivals shop.',
    body: `<div class="su">
        <section class="su-col"><h3>Hull</h3>${hulls}</section>
        <section class="su-col"><h3>League</h3>${leagues}</section>
      </div>`,
    actions: [{ act: 'start', label: `Start · ${HULL_NAME[choice.hull]} · ${LEAGUES[choice.league].name}` }],
  };
}
