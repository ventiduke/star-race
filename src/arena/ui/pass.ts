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
import { contractsFinishedBy, type Profile } from '../meta/profile';
import { leagueTimes, renownGain } from '../meta/renown';
import type { SeasonSummary } from '../sim/summary';
import type { League } from '../sim/brain';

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
