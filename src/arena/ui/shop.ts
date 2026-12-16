// The shop: five offers as five cards, side by side, and everything needed to
// choose between them on the cards themselves.
//
// It has been two other things. Five cards of prose, which did not fit across
// a phone: a card 124 px wide cut its own sentences and printed the price over
// the name. Then five small tiles and one panel for the tile that was tapped —
// which fitted, and which the owner could not shop from (2026-12-14): "Not
// seeing all the info on the cards made it impossible to scan my five options
// quickly, I had to tap each one."
//
// So a card is facts, not sentences, and the same facts in the same place on
// every card: what kind of part and what it costs; its name; what it does, in
// numbers; its faction, where that set stands and what the set's step gives,
// lit when this copy completes it; what the racer already has of it; and a
// button that buys it at one tap and says, in two or three words, what buying
// it does this instant. The five are rows of one grid, so the same fact is on
// the same line all the way across and the eye can run along it.
//
// Nothing is said only somewhere else. Under the cards, where the phone is
// tall enough to spare the room, a strip gives the sentences a card has no
// room for — the part in full sentences and every step of its set in full —
// for the card last touched, and how a set is counted until one is. It is a
// bonus: every card can be chosen without it. (Until 2026-12-15 the set's
// step was there and not on the card, and the owner had to tap each one.)

import { augmentById } from '../sim/augments';
import { starsOf, statsOf, type ShipStats } from '../sim/build';
import {
  benchUsed,
  builtOf,
  costOf,
  landsOn,
  rerollPrice,
  waitingOf,
  whyNot,
  xpNeeded,
  type Garage,
} from '../sim/garage';
import { partText, setSteps } from '../sim/describe';
import { CLASS_NAME, FACTION_NAME, partById, STAT_NAME, type Faction, type PartDef } from '../sim/parts';
import { COPIES_FOR, KIT, SET_ADDS, SET_SIZES, SHOP_SIZE, XP_BUY, XP_COST } from '../sim/tuning';
import { CLASS_ICON, CREDIT, FACTION_ICON } from './icons';
import { cardFactsOf, classStyle, RULE_LINE, wordOf } from './partText';

type Star = 1 | 2 | 3;
const MOST_STARS = COPIES_FOR.length as Star;
const starred = (n: number): string => '★'.repeat(n);

/**
 * What stands between an offer and buying it, sorted into the few kinds a card
 * has a different thing to say about. Whether it *can* be bought is the sim's
 * to say (`whyNot`); which kind of no it is, is read from the same things the
 * sim reads, so that the words on the button are this screen's and short.
 */
export type Refusal =
  | { readonly kind: 'sold' }
  | { readonly kind: 'credits'; readonly short: number }
  | { readonly kind: 'maxed' }
  | { readonly kind: 'room' }
  | { readonly kind: 'other'; readonly text: string };

export function refusalOf(garage: Garage, offer: number): Refusal | undefined {
  const said = whyNot(garage, offer);
  if (said === undefined) return undefined;
  const id = garage.shop[offer];
  if (id === null || id === undefined) return { kind: 'sold' };
  // In `whyNot`'s order: a mod with every star is said to have them, whatever the money — more of it would not buy one.
  if ((builtOf(garage, id)?.copies ?? 0) >= (COPIES_FOR[MOST_STARS - 1] as number)) return { kind: 'maxed' };
  if (costOf(id) > garage.credits) return { kind: 'credits', short: costOf(id) - garage.credits };
  if (landsOn(garage, id) === undefined) return { kind: 'room' };
  return { kind: 'other', text: said };
}

/** What buying a copy of this part does this instant, in a word or two, and whether that is good news. */
export interface Outcome {
  readonly lands: ReturnType<typeof landsOn>;
  readonly text: string;
  /** `go`: the ship is better for it now. `hold`: it waits. `stop`: it cannot be taken. `done`: there is nothing more of it to have. */
  readonly tone: 'go' | 'hold' | 'stop' | 'done';
}

export function outcomeOf(garage: Garage, id: string): Outcome {
  const held = builtOf(garage, id);
  if (held !== undefined && starsOf(held.copies) >= MOST_STARS) return { lands: undefined, text: 'Has every star', tone: 'done' };
  const lands = landsOn(garage, id);
  switch (lands) {
    case 'ship':
      return { lands, text: 'Fits now', tone: 'go' };
    case 'bench':
      return { lands, text: 'To the bench', tone: 'hold' };
    case 'wait':
      return { lands, text: `Spare ${waitingOf(garage, id) + 1} of ${KIT}`, tone: 'hold' };
    case 'star':
      return { lands, text: 'Adds a star', tone: 'go' };
    default:
      return { lands, text: 'No room', tone: 'stop' };
  }
}

/**
 * The way out of a full bench, for the card that wants a place on it: the one
 * thing to do that costs least. A mod standing on the bench with a slot free
 * for it is fitted — that costs nothing. Otherwise a spare is sold: one with
 * no more like it in this shop before one that could be added to now; one that
 * stands alone before one of a pair; the cheaper before the dearer; and never
 * one of the part being bought, which would be selling what the purchase is
 * for. Nothing, when the bench holds only built mods and the ship is full:
 * which of those to part with is not a thing to decide from a shop card.
 */
export type WayOut =
  | { readonly kind: 'fit'; readonly index: number; readonly id: string }
  | { readonly kind: 'sell'; readonly index: number; readonly id: string };

export function wayOut(garage: Garage, wanted: string): WayOut | undefined {
  if (garage.parts.length < garage.slots) {
    // Any of them: the mod the spare is for as well, which is a star better wherever it stands.
    const owned = garage.bench[0];
    if (owned !== undefined) return { kind: 'fit', index: 0, id: owned.id };
  }
  const spare = spareComponent(garage, wanted);
  return spare === undefined ? undefined : { kind: 'sell', ...spare };
}

/** The spare it costs least to let go: see `wayOut`. */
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
 * Where something bought went, read off the garage before and after: onto the
 * ship or the bench as a mod — new, or a star better — or onto the bench as a
 * spare, to wait. Read from what changed and not from what was expected to,
 * so it is true whatever the rule of the day is. Undefined when nothing came
 * of it.
 */
export type Arrival =
  | { readonly to: 'ship' | 'bench'; readonly stars: number; /** A star onto a mod that was there, not a new mod. */ readonly starred: boolean }
  | { readonly to: 'wait'; /** How many spares of it wait now. */ readonly held: number };

export function arrivalOf(before: Garage, after: Garage, id: string): Arrival | undefined {
  const was = builtOf(before, id);
  const is = builtOf(after, id);
  if (is !== undefined && (was === undefined || is.copies > was.copies)) {
    return { to: after.parts.some((owned) => owned.id === id) ? 'ship' : 'bench', stars: starsOf(is.copies), starred: was !== undefined };
  }
  const held = waitingOf(after, id);
  return held > waitingOf(before, id) ? { to: 'wait', held } : undefined;
}

/** An arrival, in the few words there is room for where the card was. */
export function arrivalText(id: string, arrival: Arrival): string {
  const name = partById(id).name;
  if (arrival.to === 'wait') return `${name}: spare ${arrival.held} of ${KIT}, on the bench`;
  if (arrival.starred) return `${name} is now ${starred(arrival.stars)}`;
  return arrival.to === 'ship' ? `${name}: fitted to your ship` : `${name}: on the bench, no slot free`;
}

/**
 * The step of a set a card speaks of: the one buying it completes (`lift`);
 * otherwise the next one there is (`next`); and of a set with every step, the
 * last, which it has (`have`). Its words are the set's own numbers, short
 * (`setShort`), so the card and the set table cannot disagree.
 */
export function stepOf(
  faction: Faction,
  level: number,
  lifts: boolean,
): { readonly size: number; readonly text: string; readonly state: 'lift' | 'next' | 'have' } {
  const steps = setSteps(faction);
  const k = lifts ? level - 1 : Math.min(level, steps.length - 1);
  const step = steps[k] as (typeof steps)[number];
  // Never a line that starts with a separator, nor a number on one line and what it is a number of on the next.
  const text = step.short.replaceAll(' · ', '\u00a0· ').replace(/(\+\d+) (?=[A-Z])| (?=×)/g, (_, n?: string) => `${n ?? ''}\u00a0`);
  return { size: step.size, text, state: lifts ? 'lift' : level > k ? 'have' : 'next' };
}

/**
 * What a copy of this part would be and do: the star the mod would stand at
 * once this copy has counted — one, for a mod the racer does not have; the
 * next, for one they do — and where its faction's set stands. The set is
 * counted with this mod on the ship only when buying it puts it there:
 * anything else leaves the set where it is, and the card says where that is.
 */
function prospectOf(garage: Garage, stats: ShipStats, id: string) {
  const part = partById(id);
  const held = builtOf(garage, id);
  const now = held === undefined ? 0 : starsOf(held.copies);
  // Of a mod with every star there is no next one: the card says what it is.
  const star = Math.min(MOST_STARS, now + 1) as Star;
  const outcome = outcomeOf(garage, id);
  const fi = stats.leagues.findIndex((league) => league.key === part.faction);
  const before = stats.leagues[fi];
  const fresh = { id, copies: COPIES_FOR[0] };
  // A new mod on the bench counts toward its set too, with Reserves.
  const after =
    outcome.lands === 'ship'
      ? statsOf([...garage.parts, fresh], garage.augments, garage.bench).leagues[fi]
      : outcome.lands === 'bench'
        ? statsOf(garage.parts, garage.augments, [...garage.bench, fresh]).leagues[fi]
        : before;
  return {
    part,
    held,
    /** The stars it has now: none, when it is not owned. */
    now,
    star,
    onShip: garage.parts.some((owned) => owned.id === id),
    outcome,
    set: after,
    /** Buying this takes its faction's set up a step, there and then. */
    lifts: before !== undefined && after !== undefined && after.level > before.level,
  };
}

/**
 * A part's numbers as chips, its other effects as short lines, and what its
 * type does as a tag. `mark` goes in front of the first of them: the star
 * these numbers are the numbers of, on a card that is a step toward one.
 */
function factsHtml(part: PartDef, star: Star, mark: string): string {
  const { chips, lines, tags } = cardFactsOf(part, star);
  const facts = [
    ...chips.map((chip) => ({ cls: 'c-chip', text: `<b>+${chip.value}</b> ${STAT_NAME[chip.key]}` })),
    ...lines.map((line) => ({ cls: 'c-line', text: line })),
    ...tags.map((tag) => ({ cls: 'c-chip c-tag', text: tag })),
  ];
  // Before a chip the mark stands by itself, so that a narrow card can put the chip on the next line; a line of words takes it in.
  const lone = mark !== '' && facts[0]?.cls === 'c-chip';
  return (lone ? mark : '') + facts.map((fact, k) => `<span class="${fact.cls}">${k === 0 && !lone ? `${mark} ` : ''}${fact.text}</span>`).join('');
}

/** `KIT` pips: the spares already waiting, and the one this card is. */
const pipsHtml = (waiting: number, full: boolean): string =>
  `<span class="c-pips ${full ? 'is-full' : ''}" aria-hidden="true">${Array.from(
    { length: KIT },
    (_, k) => `<i class="${k < waiting ? 'on' : k === waiting ? 'next' : ''}"></i>`,
  ).join('')}</span>`;

/** What buying a copy does, as one word a script can read: `ship`, `bench`, `wait`, `star`, `none` (no room) or `done` (every star). */
const landsWord = (outcome: Outcome): string => (outcome.tone === 'done' ? 'done' : outcome.lands ?? 'none');

/** A place in the window where an offer was: what was bought from it, and where that went. */
function soldHtml(note: string | undefined): string {
  return `<div class="s-card sold"><span>Sold</span>${note === undefined ? '' : `<em>${note}</em>`}</div>`;
}

/** One offer, whole: everything there is to know about it, and the button that buys it. */
function cardHtml(garage: Garage, stats: ShipStats, id: string, i: number, touched: boolean): string {
  const { part, held, now, star, onShip, outcome, set, lifts } = prospectOf(garage, stats, id);
  const no = refusalOf(garage, i);
  const waiting = waitingOf(garage, id);
  const cost = costOf(id);

  // What it does. Of a mod the racer has, the card is a step toward its next star: those are the numbers shown, and
  // they are said to be that star's — "at ★★" — or they read as what one more copy does today, which is nothing.
  const facts = factsHtml(part, star, held === undefined ? '' : `<em class="c-at">At ${starred(star)}</em>`);

  // Its faction, where the set stands — with this aboard, when buying it puts it aboard — and what the step it is
  // counting toward gives, run in after it: lit, when this is the copy that completes it.
  const step = set === undefined ? undefined : stepOf(part.faction, set.level, lifts);
  const tie =
    set === undefined || step === undefined
      ? ''
      : `<b class="c-tie"><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]} ${set.count > step.size ? set.count : `${set.count}/${step.size}`}</b>${
          lifts ? ' <em>set bonus</em>' : ''
        } <span class="c-step">${step.text}</span>`;

  // What the racer already has of it: the mod and its stars, and the spares toward the next.
  const own =
    held !== undefined
      ? `<b>${onShip ? 'On ship' : 'On bench'} ${starred(now)}</b>${now >= MOST_STARS ? '' : pipsHtml(waiting, outcome.lands === 'star')}`
      : waiting > 0
        ? `<b>${waiting} of ${KIT} held</b>${pipsHtml(waiting, outcome.lands !== 'wait' && outcome.lands !== undefined)}`
        : '';

  // The one button: it buys, and says what buying does; or it says why not — and where the bench is what is in the
  // way, it is the way out.
  const does = `<em class="c-does t-${outcome.tone}">${outcome.text}</em>`;
  let foot: string;
  if (no === undefined) {
    foot = `<button class="c-buy" data-do="buy" data-i="${i}" data-primary aria-label="Buy ${part.name} for ${cost} credits: ${outcome.text}">Buy<b>${CREDIT} ${cost}</b>${does}</button>`;
  } else if (no.kind === 'room') {
    const way = wayOut(garage, id);
    foot =
      way === undefined
        ? '<button class="c-buy no" disabled>Bench is full</button>'
        : way.kind === 'fit'
          ? `<button class="c-buy way" data-do="fit" data-i="${way.index}">Fit ${partById(way.id).name}<em>makes room</em></button>`
          : // A spare, and said to be one: "Sell Ion Thruster" on a card, with an Ion Thruster on the ship, reads as selling the mod.
            `<button class="c-buy way" data-do="sell" data-k="loose" data-i="${way.index}" aria-label="Sell a spare ${partById(way.id).name} for ${costOf(way.id)} credits: makes room">Sell spare<b>+${CREDIT} ${costOf(way.id)}</b><em>${partById(way.id).name}<br>makes room</em></button>`;
  } else {
    const why = no.kind === 'credits' ? `Need ${CREDIT} ${no.short} more` : no.kind === 'maxed' ? 'Has every star' : no.kind === 'other' ? no.text : 'Sold';
    // Short of credits, what it would do is still worth knowing: whether to sell something for it.
    foot = `<button class="c-buy no" disabled>${why}${no.kind === 'credits' ? does : ''}</button>`;
  }

  const state = [touched ? 'touched' : '', no === undefined ? '' : 'no', no?.kind === 'credits' ? 'dear' : '', held !== undefined || waiting > 0 ? 'owned' : '', lifts ? 'lift' : '']
    .filter((c) => c !== '')
    .join(' ');
  return `<article class="s-card ${state}" data-do="offer" data-i="${i}" data-lands="${landsWord(outcome)}" ${classStyle(part.cls)}>
      <header class="c-head"><span class="ico">${CLASS_ICON[part.cls]}</span><i class="c-cls">${CLASS_NAME[part.cls]}</i><b class="c-cost">${CREDIT} ${cost}</b></header>
      <h3 class="c-name">${part.name}</h3>
      <div class="c-facts">${facts}</div>
      <p class="c-set ${step?.state ?? ''}">${tie}</p>
      <p class="c-own">${own}</p>
      ${foot}
    </article>`;
}

/** The sentences a card has no room for, about the card last touched; with none touched, the rule of the shop. */
function stripHtml(garage: Garage, stats: ShipStats, touched: number | undefined): string {
  const id = touched === undefined ? undefined : garage.shop[touched];
  if (id === null || id === undefined) {
    return `<p class="s-strip"><b>${RULE_LINE}</b> Spares wait on the bench, a place each. ${setRule(garage)}</p>`;
  }
  const { part, star } = prospectOf(garage, stats, id);
  const level = stats.leagues.find((league) => league.key === part.faction)?.level ?? 0;
  const steps = setSteps(part.faction)
    .map((step, k) => `<span class="${level > k ? 'got' : ''}"><i>${step.size}</i> ${step.text}</span>`)
    .join('');
  // The card's star, said in full: what the card had room only to list, and when what it fires fires.
  return `<p class="s-strip" ${classStyle(part.cls)}><b>${part.name}</b> ${partText(part, star)} <b class="fac"><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]} set</b> ${steps}</p>`;
}

/** How a set's steps follow one another, from the table: each replaces the one below it, or comes on top of it (`SET_ADDS`). */
const STEP_RULE = SET_SIZES.slice(1)
  .map((size, k) => `${size} ${SET_ADDS[k + 1] === true ? 'adds to' : 'replaces'} ${SET_SIZES[k] as number}`)
  .join('; ');

/**
 * How a set is counted, which the "2/4" on every card does not say: a mod a
 * part, on the ship — whatever its stars, and the bench only for a racer
 * holding Reserves (`tally`) — and how one step meets the next. It said "a
 * step replaces the last" after the six came to be given on top of the four,
 * and "never the bench" to a racer whose bench counted.
 */
export const setRule = (garage: Pick<Garage, 'augments'>): string => {
  const bench = garage.augments.some((id) => augmentById(id).reserves === true) ? 'with Reserves, the bench too' : 'never the bench';
  return `A set counts each mod on the ship once, whatever its stars, and an emblem as one; ${bench}. ${STEP_RULE}.`;
};

/** What the shop is shown with that is not the garage's own: the card last touched, and what became of the ones bought. */
export interface ShopView {
  /** The offer last touched: the one the strip is about. */
  readonly touched?: number | undefined;
  /** For an offer that has been bought from this window, where it went, in a few words. */
  readonly sold?: ReadonlyMap<number, string>;
}

/** The shop: the bar, the five cards, and the strip. */
export function shopHtml(garage: Garage, stats: ShipStats, view: ShopView = {}): string {
  const need = xpNeeded(garage);
  const price = rerollPrice(garage);
  const left = garage.shop.some((id) => id !== null);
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
        <button class="s-btn s-cx" data-do="codex" aria-label="Codex: every word the game uses">Codex<b>?</b></button>
        <span class="s-room">${garage.parts.length}/${garage.slots} slots · bench ${benchUsed(garage)}/${garage.benchSlots}</span>
        <button class="s-done" data-do="closeshop">Done</button>
      </header>
      <div class="s-cards ${left ? '' : 'none'}">${garage.shop
        .map((id, i) => (id === null ? soldHtml(view.sold?.get(i)) : cardHtml(garage, stats, id, i, view.touched === i)))
        .join('')}${left ? '' : `<p class="s-none">Nothing left on offer. Reroll for ${wordOf(SHOP_SIZE)} more.</p>`}</div>
      ${stripHtml(garage, stats, view.touched)}
    </div>`;
}
