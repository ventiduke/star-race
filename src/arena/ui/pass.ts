// The pass, on sheets: what a round added to it, what a season paid into it,
// the pass itself, and the profile it is kept in.
//
// Four places, one vocabulary. **Renown** is what the pass is walked with and
// it is always gold; a **contract** is one of three standing jobs; a
// **reward** is a thing to wear, and wherever one is named it is pictured as
// it will look on the player's own ship. Nothing on any of these sheets
// changes a race, has a timer or is bought, and the pass sheet says so once.
//
// Every function here describes a sheet (`sheet.ts`) or a piece of one, and
// draws nothing itself; the shell (`main.ts`) hands in the profile.

import type { Contract } from '../meta/contracts';
import type { Item, Look } from '../meta/cosmetics';
import { contractsFinishedBy, type Profile } from '../meta/profile';
import { leagueTimes, renownGain } from '../meta/renown';
import type { SeasonSummary } from '../sim/summary';
import type { League } from '../sim/brain';
import type { HullId } from '../sim/hulls';
import { badgeSvg, flatShip, rewardName } from './preseason';

const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What a contract pays in a league: its own Renown, multiplied as the season's total will be. */
export const contractPay = (contract: Contract, league: League): number => Math.round(contract.renown * leagueTimes(league));

// ---------------------------------------------------------------------------
// A round: the "+N Renown" of a results sheet
// ---------------------------------------------------------------------------

/** What one round — a race, a solo run, a dash — did for the pass. */
export interface RoundRenown {
  /** Renown it added, as the season will pay it (the league's multiplier in it). */
  readonly gain: number;
  /** Contracts it finished: paid when the season is. */
  readonly done: readonly Contract[];
  readonly league: League;
}

/** The season's summary before a round and after it, read for the pass. */
export function roundRenown(profile: Profile, before: SeasonSummary, after: SeasonSummary): RoundRenown {
  return { gain: renownGain(before, after), done: contractsFinishedBy(profile, before, after), league: after.league };
}

/** The line in a results sheet's header: "+N Renown", gold, under what the round paid in credits. */
export function renownAside(round: RoundRenown | undefined, warmUp = false): string {
  if (warmUp) return '<span class="rn none">No Renown in a warm-up</span>';
  if (round === undefined) return '';
  return round.gain > 0 ? `<span class="rn">+${round.gain} Renown</span>` : '<span class="rn none">+0 Renown</span>';
}

/** A contract a round finished, as a finding at the top of what the round said: paid when the season ends. */
export function contractsDoneHtml(round: RoundRenown | undefined): string {
  if (round === undefined) return '';
  return round.done
    .map(
      (contract) => `<div class="res-find f-pass">
        <b>Contract done: ${esc(contract.name)}</b><span>${esc(contract.text)} · +${contractPay(contract, round.league)} Renown when the season ends</span>
      </div>`,
    )
    .join('');
}

// ---------------------------------------------------------------------------
// A reward, as it will look
// ---------------------------------------------------------------------------

/**
 * A thing to wear, pictured as it will look: a paint, a trim, a pattern or a
 * finish on the player's own ship, in the rest of what they wear; a badge as
 * its glyph; a number plate as their number lettered that way; a title as its
 * words. A trim is laid on by a pattern, so on a ship with none it is shown on
 * the plain stripe, and `note` says so.
 */
export function rewardPicture(item: Item, look: Look, hull: HullId): { readonly html: string; readonly note: string } {
  switch (item.kind) {
    case 'emblem':
      return { html: `<span class="pr-pic pr-glyph">${badgeSvg(item.path ?? '')}</span>`, note: '' };
    case 'plate':
      return { html: `<span class="pr-pic pr-plate"><b class="num plate-${item.key}">${esc(look.number)}</b></span>`, note: '' };
    case 'title':
      return { html: `<span class="pr-pic pr-title"><b>${esc(item.name)}</b></span>`, note: '' };
    default: {
      const solid = item.kind === 'trim' && look.pattern === 'solid';
      const worn: Look = { ...look, [item.kind]: item.key, ...(solid ? { pattern: 'stripe' as const } : {}) };
      return { html: `<span class="pr-pic pr-ship">${flatShip(hull, worn)}</span>`, note: solid ? 'shows with a pattern' : '' };
    }
  }
}

/** Whether a thing is what the profile wears now. */
export const isWorn = (item: Item, look: Look): boolean => (look as unknown as Record<string, string>)[item.kind] === item.key;

/**
 * A reward as a card: its picture, its name, where it came from, and one tap
 * to wear it now — or that it is worn. `from` is a word or two: "Tier 4".
 */
export function rewardCard(item: Item, look: Look, hull: HullId, from: string): string {
  const picture = rewardPicture(item, look, hull);
  const worn = isWorn(item, look);
  return `<div class="pr-card${worn ? ' worn' : ''}">
    ${picture.html}
    <span class="pr-name"><b>${esc(rewardName(item))}</b><i>${esc(from)}${picture.note === '' ? '' : ` · ${picture.note}`}</i></span>
    <button class="pr-wear" data-do="wearit" data-k="${item.id}"${worn ? ' aria-pressed="true"' : ''} aria-label="${worn ? 'Worn' : 'Wear'}: ${esc(rewardName(item))}">${worn ? 'Worn' : 'Wear'}</button>
  </div>`;
}
