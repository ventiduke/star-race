// The end of a season, as a sheet: where it ended and who won it, what it
// earned, and what that bought on the pass.
//
// A season the player was cut from is still a finished season here: it has
// been flown to its last race without them (`app/seasonEnd.ts`), so there is
// a champion to name and a final table to read, and the player's own row
// stands where the cut left it.
//
// In the order the questions arrive. The header says the place, the champion
// and the Renown, and never scrolls. The middle is two columns: the table on
// the left; on the right the pass — the bar filling tier by tier, and every
// thing it gave, pictured on the ship with one tap to wear it — then what the
// season paid, line by line, with the league's share on a line of its own,
// the contracts it finished and what took their places, and any title it
// earned. New season is the only way on.

import { cssOf, lookOf } from '../../render3d/livery';
import { idOf, itemOf, TITLES, type Look, type TitleKey } from '../meta/cosmetics';
import { PASS } from '../meta/numbers';
import type { PassState } from '../meta/pass';
import type { Applied } from '../meta/profile';
import { earnedSoFar } from '../meta/renown';
import { DEFAULT_HULL, hullFrom, HULL_NAME, type HullId } from '../sim/hulls';
import { playerOf, standings, type Season } from '../sim/season';
import { summaryOf } from '../sim/summary';
import { LEAGUES } from '../sim/tuning';
import { badgeOf, titleOf } from './looks';
import { contractPay, rewardCard } from './pass';
import { CONTRACT } from '../meta/numbers';
import { SHEENS } from './preseason';
import { count, ordinal } from './results';
import type { SheetSpec } from './sheet';

const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What the season's sheet is shown: the season run to its end, what the pass paid for it, and what is worn now. */
export interface SeasonFace {
  readonly final: Season;
  readonly applied: Applied | undefined;
  readonly look: Look;
  /** Whether the bar fills as the sheet opens: the first time, not when a tap to wear something draws it again. */
  readonly animate: boolean;
}

/**
 * The pass bar, tier by tier: a cell for every tier the season reached and
 * one for the tier it is now on the way to, each filling in turn from where
 * the last left off. Past the last tier the cells are laps.
 */
export function passFill(before: PassState, after: PassState, animate: boolean): string {
  const share = (state: PassState): number => (state.need > 0 ? state.into / state.need : 0);
  const cells: { label: string; from: number; to: number; done: boolean }[] = [];
  const laps = (first: number, start: number): void => {
    for (let lap = first; lap <= after.laps; lap += 1) {
      cells.push({ label: `Lap ${lap + 1}`, from: lap === first ? start : 0, to: lap === after.laps ? share(after) : 1, done: lap < after.laps });
    }
  };
  if (before.full) {
    laps(before.laps, share(before));
  } else {
    // Every tier from the one under way before the season to the one under way now; past the last, the laps.
    const top = after.full ? PASS.tiers : after.tier + 1;
    for (let tier = before.tier + 1; tier <= top; tier += 1) {
      const reached = tier <= after.tier;
      cells.push({ label: `Tier ${tier}`, from: tier === before.tier + 1 ? share(before) : 0, to: reached ? 1 : share(after), done: reached });
    }
    if (after.full) laps(0, 0);
  }
  const pct = (value: number): string => `${(Math.max(0, Math.min(1, value)) * 100).toFixed(1)}%`;
  const html = cells
    .map(
      (cell, k) =>
        `<span class="pf-cell${cell.done ? ' done' : ''}" style="--from:${pct(cell.from)};--to:${pct(cell.to)};--k:${k}"><s></s><i>${cell.label}${cell.done ? ' ✓' : ''}</i></span>`,
    )
    .join('');
  return `<div class="pf${animate ? ' go' : ''}" role="img" aria-label="The pass: from tier ${before.tier} to tier ${after.tier}">${html}</div>`;
}

/** The final table: the champion first, crowned; the player's row lit; whoever was cut, where the cut left them. */
function tableHtml(final: Season, complete: boolean): string {
  return standings(final)
    .map((racer, i) => {
      const look = lookOf(racer.id);
      const champ = complete && i === 0;
      return `<li class="${racer.isPlayer ? 'me' : ''}${racer.out ? ' out' : ''}${champ ? ' champ' : ''}" style="--c:${cssOf(look.primary)}">
        <i>${i + 1}</i><span>${badgeOf(racer.id)}${racer.isPlayer ? `You${titleOf(racer.id)}` : esc(racer.name)}${champ ? ' <u class="ss-crown">Champion</u>' : ''}</span>
        <em>${racer.out ? 'cut' : ''}</em><b>${racer.points}</b>
      </li>`;
    })
    .join('');
}

/** The season's own sheet. */
export function seasonSheet(face: SeasonFace): SheetSpec {
  const { final, applied, look } = face;
  const summary = summaryOf(final);
  const me = playerOf(final);
  const hull: HullId = hullFrom(me.garage.augments) ?? DEFAULT_HULL;
  const league = LEAGUES[final.league];
  const cut = me.out;
  const won = summary.champion;
  const champion = summary.championName ?? '';
  const winner = standings(final)[0];
  const atTop = winner === undefined ? '' : `${count(winner.points, 'point')}`;

  const detail = won
    ? `You won the title, ${count(summary.points, 'point')}.`
    : cut
      ? `Cut after race ${summary.cutAfter}. The season was flown to its end without you: ${esc(champion)} won it, ${atTop}.`
      : `${esc(champion)} won the title, ${atTop}. You: ${count(summary.points, 'point')}.`;

  // --- The pass: the bar, and what it gave -------------------------------
  const unlocked = applied?.unlocked ?? [];
  const cards = unlocked
    .map((reward) => {
      const item = itemOf(reward.id);
      return item === undefined ? '' : rewardCard(item, look, hull, `Tier ${reward.tier}`);
    })
    .join('');
  const titles = (applied?.titles ?? [])
    .map((key: TitleKey) => {
      const item = itemOf(idOf('title', key));
      const how = TITLES.find((title) => title.key === key)?.how ?? '';
      return item === undefined ? '' : rewardCard(item, look, hull, `Title · ${how}`);
    })
    .join('');
  const after = applied?.after;
  const pass =
    applied === undefined || after === undefined
      ? ''
      : `<h3>The pass</h3>
        ${passFill(applied.before, after, face.animate)}
        <p class="ss-to">${
          after.full ? `${after.into} of ${after.need} Renown into lap ${after.laps + 1}` : `${after.into} of ${after.need} Renown to tier ${after.tier + 1}`
        }</p>
        ${cards === '' ? '' : `<div class="pr-cards">${cards}</div>`}`;

  // --- What it paid, line by line ----------------------------------------
  const earned = applied?.earned;
  const onTrack = earnedSoFar(summary);
  const lines =
    earned === undefined
      ? ''
      : `<h3>What the season paid</h3>
        <ul class="ss-paid">
          ${earned.items
            .map(
              (item) =>
                `<li><span>${esc(item.label)}${item.count > 1 ? ` <i>×${item.count}</i>` : ''}</span><b>${item.amount}</b></li>`,
            )
            .join('')}
          ${earned.times !== 1 ? `<li class="lg"><span>${league.name} league <i>×${earned.times}</i></span><b>+${earned.bonus}</b></li>` : ''}
          <li class="tot"><span>Renown</span><b>${earned.total}</b></li>
        </ul>
        <p class="ss-note">${onTrack > 0 && onTrack < earned.total ? `${onTrack} of it was said race by race; the rest is the season's end.` : onTrack === earned.total && onTrack > 0 ? 'All of it was said race by race.' : ''}</p>`;

  // --- Contracts, and what took their places --------------------------------
  const done = applied?.contractsDone ?? [];
  const contracts =
    done.length === 0
      ? ''
      : `<h3>Contracts done</h3>${done
          .map(
            ({ contract, by }) => `<div class="ss-con">
              <b>✓ ${esc(contract.name)}</b><span>${esc(contract.text)}</span>
              <em>Next in its place: <b>${esc(by.name)}</b> — ${esc(by.text)} · ${contractPay(by, final.league)} Renown</em>
            </div>`,
          )
          .join('')}`;
  // Those given their seasons and not done: back in the deck, to come round again — said, so that one is not just gone.
  const rested = applied?.contractsRested ?? [];
  const restedHtml =
    rested.length === 0
      ? ''
      : `<h3>Back in the deck <i>not done in ${CONTRACT.seasons} seasons: each comes round again</i></h3>${rested
          .map(
            ({ contract, by }) => `<div class="ss-con rested">
              <b>${esc(contract.name)}</b><span>${esc(contract.text)}</span>
              <em>Next in its place: <b>${esc(by.name)}</b> — ${esc(by.text)} · ${contractPay(by, final.league)} Renown</em>
            </div>`,
          )
          .join('')}`;

  const gained = after !== undefined && applied !== undefined ? after.tier - applied.before.tier : 0;
  return {
    kind: 'season',
    ...(won ? { tone: 'won' as const } : cut ? { tone: 'lost' as const } : {}),
    title: won ? 'Champion' : cut ? `Cut · ${ordinal(summary.rank)}` : ordinal(summary.rank),
    label: `Season over · ${league.name} · ${HULL_NAME[hull]}`,
    detail,
    aside:
      earned === undefined
        ? ''
        : `<b class="rn-b">+${earned.total} Renown</b><span>${
            gained > 0
              ? `Tier ${applied?.before.tier ?? 0} → Tier ${after?.tier ?? 0}`
              : after === undefined
                ? ''
                : after.full
                  ? `Lap ${after.laps + 1}`
                  : // No tier reached: how near the next one it is.
                    `${after.need - after.into} to tier ${after.tier + 1}`
          }</span>`,
    body: `${SHEENS}<div class="res-cols ss-cols">
        <ol class="res-order ss-table">${tableHtml(final, summary.complete)}</ol>
        <div class="ss-side">
          ${pass}
          ${titles === '' ? '' : `<h3>Titles earned</h3><div class="pr-cards">${titles}</div>`}
          ${lines}
          ${contracts}
          ${restedHtml}
        </div>
      </div>`,
    actions: [{ act: 'new', label: 'New season' }],
  };
}
