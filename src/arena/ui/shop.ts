// The shop: five offers as five tiles, and one panel that says everything
// about the tile that is chosen.
//
// Five cards with all their words on them do not fit across a phone, and they
// did not: a card 124 px wide cut its own text and printed the price over the
// name. A tile carries only what tells one offer from another at a glance —
// what kind of part, its name, its price, how many of the three there are —
// and the words are said once, at a size that can be read, for the one being
// looked at, beside a button that says Buy.
//
// Tapping a tile chooses it. Tapping the chosen tile again buys it: the
// shortcut for a player who has read enough.

import { starsOf, statsOf, type ShipStats } from '../sim/build';
import {
  benchUsed,
  builtOf,
  completes,
  costOf,
  landsOn,
  rerollPrice,
  waitingOf,
  whyNot,
  xpNeeded,
  type Garage,
} from '../sim/garage';
import { CLASS_NAME, FACTION_NAME, partById } from '../sim/parts';
import { COPIES_FOR, KIT, SET_SIZES, XP_BUY, XP_COST } from '../sim/tuning';
import { CLASS_ICON, CREDIT, FACTION_ICON } from './icons';
import { classStyle, factsOf } from './partText';

/** The offer the panel is about: the one tapped, or else the first there is to buy. */
export function shownOffer(garage: Garage, picked: number | undefined): number | undefined {
  if (picked !== undefined && garage.shop[picked] !== null && garage.shop[picked] !== undefined) return picked;
  const first = garage.shop.findIndex((id) => id !== null);
  return first < 0 ? undefined : first;
}

/**
 * The way out of a full bench: the component it costs least to let go. One
 * with no more like it in this shop before one that could be added to now; one
 * that stands alone before one of a pair; the cheaper before the dearer. Never
 * one of the part being bought — that would be selling what the purchase is
 * for. Undefined when the bench holds only built mods.
 */
export function spareComponent(garage: Garage, wanted: string): { index: number; id: string } | undefined {
  let best: { index: number; id: string; rank: readonly number[] } | undefined;
  garage.loose.forEach((id, index) => {
    if (id === wanted) return;
    const rank = [garage.shop.includes(id) ? 1 : 0, waitingOf(garage, id), costOf(id)];
    if (best === undefined || lower(rank, best.rank)) best = { index, id, rank };
  });
  return best === undefined ? undefined : { index: best.index, id: best.id };
}

/** Whether one list of numbers comes before another, reading from the left. */
function lower(a: readonly number[], b: readonly number[]): boolean {
  for (let k = 0; k < a.length; k += 1) {
    if (a[k] !== b[k]) return (a[k] ?? 0) < (b[k] ?? 0);
  }
  return false;
}

/**
 * What buying a component of this part leads to: the star the mod would be,
 * and the ship's sets with that mod built and fitted, whether or not it would
 * be yet.
 */
function prospectOf(garage: Garage, stats: ShipStats, id: string) {
  const part = partById(id);
  const held = builtOf(garage, id);
  const star = (held === undefined ? 1 : Math.min(3, starsOf(held.copies) + 1)) as 1 | 2 | 3;
  const copies = COPIES_FOR[star - 1] as number;
  const onShip = garage.parts.some((owned) => owned.id === id);
  const after = statsOf(
    onShip ? garage.parts.map((owned) => (owned.id === id ? { ...owned, copies } : owned)) : [...garage.parts, { id, copies }],
    garage.augments,
  );
  const fi = stats.leagues.findIndex((league) => league.key === part.faction);
  const before = stats.leagues[fi];
  const then = after.leagues[fi];
  return { part, held, star, onShip, before, then, lifts: before !== undefined && then !== undefined && then.level > before.level };
}

/** One offer, small: enough to tell it from the other four. */
function tileHtml(garage: Garage, stats: ShipStats, id: string | null, i: number, shown: number | undefined, armed: boolean): string {
  if (id === null) return '<div class="s-tile sold"><span>Sold</span></div>';
  // `lifts`: having this built and fitted would take its faction's set up a level.
  const { part, held, lifts } = prospectOf(garage, stats, id);
  const no = whyNot(garage, i);
  const waiting = waitingOf(garage, id);
  const third = completes(garage, id);
  const pips = Array.from({ length: KIT }, (_, k) => `<i class="${k < waiting ? 'on' : k === waiting ? 'next' : ''}"></i>`).join('');
  const state = [i === shown ? 'sel' : '', i === shown && armed ? 'armed' : '', no === undefined ? '' : 'no', third ? 'third' : '', held !== undefined || waiting > 0 ? 'owned' : '']
    .filter((c) => c !== '')
    .join(' ');
  return `<button class="s-tile ${state}" data-do="offer" data-i="${i}" ${classStyle(part.cls)} aria-pressed="${i === shown}">
      <span class="s-top"><span class="ico">${CLASS_ICON[part.cls]}</span><b class="s-cost">${CREDIT} ${costOf(id)}</b></span>
      <span class="s-name">${part.name}</span>
      <span class="s-bot"><i class="s-fac ${lifts ? 'lift' : ''}">${FACTION_ICON[part.faction]}</i>${
        held === undefined ? '' : `<em class="s-has">${'★'.repeat(starsOf(held.copies))}</em>`
      }<span class="s-pips ${third ? 'is-full' : ''}">${pips}</span></span>
    </button>`;
}

/** Everything about one offer, and the button that buys it. */
function detailHtml(garage: Garage, stats: ShipStats, i: number, armed: boolean): string {
  const id = garage.shop[i];
  if (id === null || id === undefined) return '';
  // What this is a component of: the mod at one star, or the one the racer has, a star better.
  const { part, held, star, onShip, before, then, lifts: hit } = prospectOf(garage, stats, id);
  const no = whyNot(garage, i);
  const lands = landsOn(garage, id);
  const waiting = waitingOf(garage, id);
  const third = completes(garage, id);
  // Whether buying this changes the ship there and then: only the third does, and only onto the ship.
  const now = third && (lands === 'ship' || (lands === 'star' && onShip));

  let tie = '';
  if (before !== undefined && then !== undefined) {
    const goal = then.level === 2 ? SET_SIZES[1] : SET_SIZES[then.level];
    // A set this would finish is finished when the mod is built and on the ship, and a card that is not the third says so.
    tie = `<p class="s-tie ${hit ? 'hit' : ''}"><i class="fi">${FACTION_ICON[part.faction]}</i><b>${FACTION_NAME[part.faction]} ${then.count}/${hit ? SET_SIZES[then.level - 1] : goal}</b>${
      hit ? ` ${now ? '' : 'Once built and fitted: '}${then.text}` : ''
    }</p>`;
  }

  // The one thing a card has to say: this is a third of something, and which third.
  const progress = third
    ? `<p class="s-step up">The third — ${
        held !== undefined ? `makes yours ${'★'.repeat(star)}` : lands === 'ship' ? 'builds it, onto your ship' : 'builds it, onto the bench: no slot free'
      }.</p>`
    : `<p class="s-step">Component ${waiting + 1} of ${KIT}. ${
        waiting === 0 ? 'One does nothing yet: it waits on the bench' : 'It waits on the bench'
      }${held === undefined ? `; ${KIT} alike build the mod` : `; ${KIT} make yours ${'★'.repeat(star)}`}.</p>`;
  const owned =
    held !== undefined
      ? `<p class="s-own">${onShip ? 'On your ship' : 'On your bench'} ${'★'.repeat(starsOf(held.copies))}${waiting > 0 ? ` · ${waiting} of ${KIT} waiting` : ''}</p>`
      : waiting > 0
        ? `<p class="s-own">${waiting} of ${KIT} on your bench</p>`
        : '';

  // The button, or why there is not one — and, where the bench is what is in the way, the way out of it.
  let buy: string;
  if (no === undefined) {
    buy = `<button class="s-buy ${armed ? 'armed' : ''}" data-do="buy" data-i="${i}" data-primary>Buy<b>${CREDIT} ${costOf(id)}</b><em>${
      third ? (lands === 'bench' ? 'builds it · to the bench' : 'builds it') : 'to the bench'
    }</em></button>`;
  } else if (no === 'Bench is full') {
    const spare = spareComponent(garage, id);
    buy =
      `<p class="s-cant"><b>Bench is full</b> — ${benchUsed(garage)} of ${garage.benchSlots} places taken. A component needs one to wait in.</p>` +
      (spare === undefined
        ? '<p class="s-cant">Fit or sell a mod from the bench, in the garage, to make room.</p>'
        : `<button class="s-buy way" data-do="sell" data-k="loose" data-i="${spare.index}">Sell ${partById(spare.id).name}<b>+${CREDIT} ${costOf(spare.id)}</b><em>the odd component · makes room</em></button>`);
  } else {
    buy = `<p class="s-cant"><b>${no}</b>${
      no === 'Not enough credits' ? ` — it costs ${CREDIT} ${costOf(id)} and you have ${CREDIT} ${garage.credits}.` : '.'
    }</p>`;
  }

  return `<div class="s-detail" ${classStyle(part.cls)}>
      <div class="s-what">
        <h3><span class="ico">${CLASS_ICON[part.cls]}</span>${part.name} <span class="s-star">${'★'.repeat(star)}</span></h3>
        <p class="s-kind"><i class="typ">${CLASS_NAME[part.cls]}</i><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]}</p>
        <p class="s-blurb">${part.blurb}</p>
        <p class="s-facts">${factsOf(part, star).join(' · ')}</p>
      </div>
      <div class="s-then">
        ${owned}${progress}${tie}
      </div>
      <div class="s-act">${buy}</div>
    </div>`;
}

/**
 * The shop. `picked` is the tile that has been tapped, if one has: it is the
 * one a second tap buys. With none tapped the panel shows the first offer, so
 * that nothing needs a tap to be read.
 */
export function shopHtml(garage: Garage, stats: ShipStats, picked: number | undefined): string {
  const shown = shownOffer(garage, picked);
  const armed = picked !== undefined && picked === shown;
  const need = xpNeeded(garage);
  const price = rerollPrice(garage);
  return `<div class="s-sheet">
      <header class="s-head">
        <b class="s-title">Shop</b>
        <span class="s-cr" title="Credits">${CREDIT} ${garage.credits}</span>
        <button class="s-btn" data-do="reroll" ${garage.credits < price ? 'disabled' : ''}>Reroll<b>${price === 0 ? 'free' : `${CREDIT} ${price}`}</b></button>
        ${
          need === undefined
            ? ''
            : `<button class="s-btn" data-do="buyxp" ${garage.credits < XP_COST ? 'disabled' : ''}>+${XP_BUY} XP<b>${CREDIT} ${XP_COST}</b><em>${garage.xp}/${need} to level ${garage.level + 1}</em></button>`
        }
        <span class="s-room">${garage.parts.length}/${garage.slots} slots · bench ${benchUsed(garage)}/${garage.benchSlots}</span>
        <button class="s-done" data-do="closeshop">Done</button>
      </header>
      <div class="s-tiles">${garage.shop.map((id, i) => tileHtml(garage, stats, id, i, shown, armed)).join('')}</div>
      ${shown === undefined ? '<div class="s-detail empty"><p class="s-cant">Nothing left on offer. Reroll for five more.</p></div>' : detailHtml(garage, stats, shown, armed)}
    </div>`;
}
