// The garage: everything between two races, on one screen.
//
// Nothing scrolls. What is always in front of the player is what they decide
// with — the money, the standings and the cut, the ship's six numbers, its
// slots and the shop. Everything else is one tap away in the strip at the
// bottom: tap a part, a card, a stat, a set or a rival and that strip says
// what it is. A second tap on the same thing, or the button in the strip, does
// the thing.

import { cssOf, lookOf } from '../../render3d/livery';
import { STYLES } from '../sim/bots';
import { copiesToNext, starsOf, statsOf, type Owned, type ShipStats } from '../sim/build';
import { ARENA } from '../sim/circuit';
import {
  costOf,
  interestOn,
  sellValue,
  slotPrice,
  whyNot,
  type Garage,
} from '../sim/garage';
import {
  CLASS_NAME,
  CLASS_ROLE,
  partById,
  STAT_HELP,
  STAT_NAME,
  type PartClass,
  type PartDef,
  type StatKey,
} from '../sim/parts';
import { cutAfter, isFinal, playerOf, standings, type Racer, type Season } from '../sim/season';
import {
  BASE_INCOME,
  COPIES_FOR,
  INTEREST_MOST,
  INTEREST_PER,
  MOST_SLOTS,
  PLACE_INCOME,
  REROLL_COST,
  ROUNDS,
  SET_SIZES,
  SETS,
} from '../sim/tuning';
import { CLASS_ICON, CREDIT, STAT_ICON, stars } from './icons';

export interface GarageHooks {
  readonly onBuy: (offer: number) => void;
  readonly onSell: (slot: number) => void;
  readonly onSlot: () => void;
  readonly onReroll: () => void;
  readonly onRace: () => void;
}

type Pick =
  | { readonly kind: 'offer'; readonly index: number }
  | { readonly kind: 'slot'; readonly index: number }
  | { readonly kind: 'stat'; readonly key: StatKey }
  | { readonly kind: 'set'; readonly cls: PartClass }
  | { readonly kind: 'racer'; readonly id: string }
  | { readonly kind: 'bank' }
  | { readonly kind: 'addslot' };

const STATS: readonly StatKey[] = ['speed', 'accel', 'grip', 'hull', 'shield', 'reactor'];
/** What a full bar is, per stat: a ship late in a season, not a theoretical maximum. */
const FULL: Record<StatKey, number> = {
  speed: 110,
  accel: 110,
  grip: 110,
  hull: 420,
  shield: 220,
  reactor: 130,
};

const ABILITY_VERB: Record<string, string> = {
  boost: 's burn',
  repair: ' hull',
  laser: ' damage',
  missile: ' damage',
  mine: ' damage',
  emp: ' damage to all nearby',
};

/** What a part does at a star, as a short list of facts. */
export function factsOf(part: PartDef, star: 1 | 2 | 3): string[] {
  const facts: string[] = [];
  for (const key of STATS) {
    const values = part.stats?.[key];
    if (values !== undefined) facts.push(`+${values[star - 1]} ${STAT_NAME[key]}`);
  }
  if (part.ability !== undefined) {
    const { ability } = part;
    facts.push(
      `${ability.power[star - 1]}${ABILITY_VERB[ability.id] ?? ''} every ${ability.charge}s` +
        (ability.range === undefined ? '' : ` · reach ${ability.range}`),
    );
  }
  if (part.passive !== undefined) {
    const v = part.passive.value[star - 1] as number;
    const text: Record<string, string> = {
      brakes: `brakes ${Math.round(v * 100)}% harder`,
      steady: v === 0 ? 'never runs wide' : `runs wide ${Math.round((1 - v) * 100)}% less`,
      reflect: `throws back ${Math.round(v * 100)}% of weapon damage`,
      scoop: `tow ${Math.round(v * 100)}% stronger`,
      jam: `${Math.round(v * 100)}% of shots at it miss`,
      salvage: `+${v} ${CREDIT} after every race`,
    };
    facts.push(text[part.passive.id] ?? '');
  }
  return facts;
}

const classStyle = (cls: PartClass): string => `style="--k: var(--${cls})"`;

function partTile(owned: Owned, attrs: string, extra = ''): string {
  const part = partById(owned.id);
  const star = starsOf(owned.copies);
  const need = copiesToNext(owned.copies);
  const have = star === 3 ? 0 : owned.copies - (COPIES_FOR[star - 1] as number);
  const span = star === 3 ? 0 : (COPIES_FOR[star] as number) - (COPIES_FOR[star - 1] as number);
  const pips =
    need === 0
      ? ''
      : `<span class="pips">${Array.from({ length: span }, (_, i) => `<i class="${i <= have ? 'on' : ''}"></i>`).join('')}</span>`;
  return `<button class="tile part ${extra}" ${attrs} ${classStyle(part.cls)}>
    <span class="ico">${CLASS_ICON[part.cls]}</span>
    <span class="nm">${part.name}</span>
    ${stars(star)}${pips}
  </button>`;
}

export function mountGarage(
  top: HTMLElement,
  over: HTMLElement,
  deck: HTMLElement,
  hooks: GarageHooks,
): { render: (season: Season) => void; clear: () => void } {
  let season: Season | undefined;
  let pick: Pick | undefined;

  const same = (a: Pick | undefined, b: Pick): boolean => JSON.stringify(a) === JSON.stringify(b);

  /** Tap once to look, tap the same thing again to do it. */
  const tap = (next: Pick, act?: () => void): void => {
    if (same(pick, next) && act !== undefined) {
      act();
      return;
    }
    pick = same(pick, next) ? undefined : next;
    draw();
  };

  const onClick = (event: Event): void => {
    if (season === undefined) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-do]');
    if (target === null) return;
    const garage = playerOf(season).garage;
    const index = Number(target.dataset['i']);
    switch (target.dataset['do']) {
      case 'offer':
        tap({ kind: 'offer', index }, () => {
          if (whyNot(garage, index) === undefined) {
            pick = undefined;
            hooks.onBuy(index);
          }
        });
        break;
      case 'buy':
        pick = undefined;
        hooks.onBuy(index);
        break;
      case 'slot':
        tap({ kind: 'slot', index });
        break;
      case 'sell':
        pick = undefined;
        hooks.onSell(index);
        break;
      case 'addslot':
        tap({ kind: 'addslot' }, hooks.onSlot);
        break;
      case 'buyslot':
        hooks.onSlot();
        break;
      case 'reroll':
        pick = undefined;
        hooks.onReroll();
        break;
      case 'stat':
        tap({ kind: 'stat', key: target.dataset['k'] as StatKey });
        break;
      case 'set':
        tap({ kind: 'set', cls: target.dataset['k'] as PartClass });
        break;
      case 'racer':
        tap({ kind: 'racer', id: target.dataset['k'] as string });
        break;
      case 'bank':
        tap({ kind: 'bank' });
        break;
      case 'race':
        pick = undefined;
        hooks.onRace();
        break;
      default:
        break;
    }
  };
  top.addEventListener('click', onClick);
  over.addEventListener('click', onClick);
  deck.addEventListener('click', onClick);

  // -------------------------------------------------------------------------

  function topHtml(now: Season, me: Racer): string {
    const table = standings(now);
    const alive = table.filter((racer) => !racer.out);
    const cutDue = cutAfter(now.round);
    const interest = interestOn(me.garage.credits);
    const note = isFinal(now.round)
      ? 'Final — double points'
      : cutDue
        ? 'Last place is cut after this race'
        : '';
    const chips = table
      .map((racer, i) => {
        const look = lookOf(racer.id);
        const danger = cutDue && !racer.out && racer.id === alive[alive.length - 1]?.id;
        const picked = pick?.kind === 'racer' && pick.id === racer.id;
        return `<button class="racer ${racer.isPlayer ? 'me' : ''} ${racer.out ? 'out' : ''} ${danger ? 'danger' : ''} ${picked ? 'picked' : ''}"
          data-do="racer" data-k="${racer.id}" style="--c:${cssOf(look.primary)}">
          <i>${racer.out ? '✕' : i + 1}</i><span>${racer.isPlayer ? 'YOU' : look.tag}</span><b>${racer.points}</b>
        </button>`;
      })
      .join('');
    return `
      <div class="bar">
        <div class="brand">STAR <b>RACE</b></div>
        <div class="round"><b>Race ${Math.min(ROUNDS, now.round + 1)}</b><span>of ${ROUNDS}</span></div>
        <button class="bank ${pick?.kind === 'bank' ? 'picked' : ''}" data-do="bank">
          <b>${CREDIT} ${me.garage.credits}</b><span>${interest > 0 ? `+${interest} interest` : `${INTEREST_PER - (me.garage.credits % INTEREST_PER)} to interest`}</span>
        </button>
      </div>
      <div class="table">${chips}</div>
      <div class="note ${cutDue ? 'warn' : ''}">${note}</div>`;
  }

  function statsHtml(stats: ShipStats, preview: ShipStats | undefined): string {
    const cells = STATS.map((key) => {
      const value = stats[key];
      const delta = preview === undefined ? 0 : preview[key] - value;
      const share = Math.min(1, value / FULL[key]);
      const after = preview === undefined ? share : Math.min(1, preview[key] / FULL[key]);
      return `<button class="stat ${pick?.kind === 'stat' && pick.key === key ? 'picked' : ''}" data-do="stat" data-k="${key}">
        <span class="ico">${STAT_ICON[key]}</span>
        <span class="lb">${STAT_NAME[key]}</span>
        <b>${Math.round(value)}${delta === 0 ? '' : `<em class="${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta))}</em>`}</b>
        <span class="track"><i style="width:${(Math.max(share, after) * 100).toFixed(1)}%" class="${delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}"></i><i style="width:${(Math.min(share, after) * 100).toFixed(1)}%"></i></span>
      </button>`;
    }).join('');
    const sets = stats.sets
      .filter((set) => set.count > 0)
      .map(
        (set) => `<button class="set ${set.level > 0 ? 'on' : ''} ${pick?.kind === 'set' && pick.cls === set.cls ? 'picked' : ''}"
          data-do="set" data-k="${set.cls}" ${classStyle(set.cls)}>
          <span class="ico">${CLASS_ICON[set.cls]}</span>${CLASS_NAME[set.cls]}
          <b>${set.count}/${set.level === 2 ? SET_SIZES[1] : SET_SIZES[set.level]}</b>
        </button>`,
      )
      .join('');
    return `<div class="stats">${cells}</div><div class="sets">${sets || '<span class="hint">Two parts of one class make a set.</span>'}</div>`;
  }

  function slotsHtml(garage: Garage): string {
    const tiles: string[] = [];
    for (let i = 0; i < MOST_SLOTS; i += 1) {
      const owned = garage.parts[i];
      if (owned !== undefined) {
        tiles.push(
          partTile(
            owned,
            `data-do="slot" data-i="${i}"`,
            pick?.kind === 'slot' && pick.index === i ? 'picked' : '',
          ),
        );
      } else if (i < garage.slots) {
        tiles.push('<div class="tile empty"><span>empty</span></div>');
      } else if (i === garage.slots) {
        const price = slotPrice(garage) ?? 0;
        tiles.push(
          `<button class="tile add ${pick?.kind === 'addslot' ? 'picked' : ''} ${price > garage.credits ? 'poor' : ''}" data-do="addslot">
            <span class="plus">+</span><span class="nm">slot</span><b>${CREDIT} ${price}</b>
          </button>`,
        );
      } else {
        tiles.push('<div class="tile locked"></div>');
      }
    }
    return `<div class="rowhead"><span>Ship</span><em>${garage.parts.length}/${garage.slots} slots</em></div><div class="slots">${tiles.join('')}</div>`;
  }

  function shopHtml(garage: Garage): string {
    const cards = garage.shop
      .map((id, i) => {
        if (id === null) return '<div class="card sold"><span>sold</span></div>';
        const part = partById(id);
        const no = whyNot(garage, i);
        const held = garage.parts.find((owned) => owned.id === id);
        const picked = pick?.kind === 'offer' && pick.index === i;
        return `<button class="card ${no === undefined ? '' : 'no'} ${picked ? 'picked' : ''} ${held === undefined ? '' : 'held'}"
          data-do="offer" data-i="${i}" ${classStyle(part.cls)}>
          <span class="ico">${CLASS_ICON[part.cls]}</span>
          <span class="nm">${part.name}</span>
          <b>${CREDIT} ${costOf(id)}</b>
          ${held === undefined ? '' : '<span class="tag">copy</span>'}
        </button>`;
      })
      .join('');
    return `<div class="rowhead"><span>Shop</span>
        <button class="reroll" data-do="reroll" ${garage.credits < REROLL_COST ? 'disabled' : ''}>Reroll ${CREDIT} ${REROLL_COST}</button>
      </div><div class="shop">${cards}</div>`;
  }

  function inspectHtml(now: Season, me: Racer): string {
    const garage = me.garage;
    if (pick === undefined) {
      const m = ARENA.makeup;
      return `<div class="info"><b>${ARENA.track.name}</b>
        <p>${Math.round(m.straight * 100)}% straights, ${Math.round(m.corner * 100)}% corners, one debris field. Three laps, everyone at once.</p>
        <p class="dim">Tap anything to see what it is. Tap a shop card twice to buy it.</p></div>`;
    }
    switch (pick.kind) {
      case 'offer': {
        const id = garage.shop[pick.index];
        if (id === null || id === undefined) return '';
        const part = partById(id);
        const held = garage.parts.find((owned) => owned.id === id);
        const no = whyNot(garage, pick.index);
        const star = held === undefined ? 1 : starsOf(held.copies);
        const progress =
          held === undefined
            ? ''
            : copiesToNext(held.copies) === 1
              ? ` · this copy makes it ${'★'.repeat(star + 1)}`
              : ` · ${copiesToNext(held.copies) - 1} more after this for ${'★'.repeat(star + 1)}`;
        return `<div class="info" ${classStyle(part.cls)}>
            <b>${part.name}</b><span class="cls">${CLASS_NAME[part.cls]}${progress}</span>
            <p>${part.blurb}</p><p class="facts">${factsOf(part, star).join(' · ')}</p>
          </div>
          <button class="act" data-do="buy" data-i="${pick.index}" ${no === undefined ? '' : 'disabled'}>
            ${no === undefined ? `Buy<b>${CREDIT} ${costOf(id)}</b>` : `<small>${no}</small>`}
          </button>`;
      }
      case 'slot': {
        const owned = garage.parts[pick.index];
        if (owned === undefined) return '';
        const part = partById(owned.id);
        const star = starsOf(owned.copies);
        const need = copiesToNext(owned.copies);
        const next =
          star === 3
            ? 'As good as it gets.'
            : `${need} more ${need === 1 ? 'copy' : 'copies'} for ${'★'.repeat(star + 1)}: ${factsOf(part, (star + 1) as 2 | 3).join(' · ')}`;
        return `<div class="info" ${classStyle(part.cls)}>
            <b>${part.name} ${'★'.repeat(star)}</b><span class="cls">${CLASS_NAME[part.cls]}</span>
            <p class="facts">${factsOf(part, star).join(' · ')}</p><p class="dim">${next}</p>
          </div>
          <button class="act sell" data-do="sell" data-i="${pick.index}">Sell<b>+${CREDIT} ${sellValue(owned)}</b></button>`;
      }
      case 'addslot': {
        const price = slotPrice(garage);
        if (price === undefined) return '';
        return `<div class="info"><b>Another slot</b>
            <p>One more part on the ship, for the rest of the season. A bigger ship also sees better parts in the shop.</p></div>
          <button class="act" data-do="buyslot" ${price > garage.credits ? 'disabled' : ''}>Add<b>${CREDIT} ${price}</b></button>`;
      }
      case 'stat':
        return `<div class="info"><b>${STAT_NAME[pick.key]}</b><p>${STAT_HELP[pick.key]}</p></div>`;
      case 'set': {
        const cls = pick.cls;
        const set = statsOf(garage.parts).sets.find((s) => s.cls === cls);
        const lines = SETS[cls]
          .map(
            (bonus, i) =>
              `<span class="${(set?.level ?? 0) > i ? 'got' : ''}">${SET_SIZES[i]} parts: ${bonus.text}</span>`,
          )
          .join('');
        return `<div class="info" ${classStyle(cls)}><b>${CLASS_NAME[cls]}</b><span class="cls">${CLASS_ROLE[cls]}</span>
          <p class="bonus">${lines}</p></div>`;
      }
      case 'bank': {
        const prizes = PLACE_INCOME.filter((n) => n > 0).join(' / ');
        return `<div class="info"><b>Credits</b>
          <p>Every race pays ${CREDIT} ${BASE_INCOME}, plus ${prizes} for the top ${PLACE_INCOME.filter((n) => n > 0).length}.</p>
          <p>Credits you are holding when a race starts earn +1 for every ${INTEREST_PER}, up to +${INTEREST_MOST}.</p></div>`;
      }
      case 'racer': {
        const id = pick.id;
        const racer = now.racers.find((r) => r.id === id);
        if (racer === undefined) return '';
        const look = lookOf(racer.id);
        const stats = statsOf(racer.garage.parts);
        const tiles = racer.garage.parts
          .map((owned) => {
            const part = partById(owned.id);
            return `<span class="mini" ${classStyle(part.cls)} title="${part.name}">${CLASS_ICON[part.cls]}<em>${part.name}</em>${'★'.repeat(starsOf(owned.copies))}</span>`;
          })
          .join('');
        const style = racer.style === undefined ? 'You' : STYLES[racer.style].label;
        return `<div class="info scout" style="--k:${cssOf(look.primary)}">
          <b>${racer.name}</b><span class="cls">${look.team} · ${style}${racer.out ? ' · out' : ''}</span>
          <p class="minis">${tiles || '<span class="dim">Nothing fitted yet.</span>'}</p>
          <p class="facts">Speed ${Math.round(stats.speed)} · Accel ${Math.round(stats.accel)} · Grip ${Math.round(stats.grip)} · Hull ${Math.round(stats.hull)} · Shield ${Math.round(stats.shield)}</p>
        </div>`;
      }
    }
  }

  function draw(): void {
    if (season === undefined) return;
    const me = playerOf(season);
    const garage = me.garage;
    const stats = statsOf(garage.parts);

    // What the ship would be with the picked card bought, or the picked part sold.
    let preview: ShipStats | undefined;
    if (pick?.kind === 'offer') {
      const id = garage.shop[pick.index];
      if (id !== null && id !== undefined && whyNot(garage, pick.index) !== 'Sold') {
        const held = garage.parts.some((owned) => owned.id === id);
        const full = !held && garage.parts.length >= garage.slots;
        if (!full) {
          preview = statsOf(
            held
              ? garage.parts.map((owned) => (owned.id === id ? { ...owned, copies: owned.copies + 1 } : owned))
              : [...garage.parts, { id, copies: 1 }],
          );
        }
      }
    } else if (pick?.kind === 'slot') {
      const index = pick.index;
      preview = statsOf(garage.parts.filter((_, i) => i !== index));
    }

    top.innerHTML = topHtml(season, me);
    over.innerHTML = statsHtml(stats, preview);
    deck.innerHTML = `
      ${slotsHtml(garage)}
      ${shopHtml(garage)}
      <div class="inspect">${inspectHtml(season, me)}</div>
      <button class="go" data-do="race">${isFinal(season.round) ? 'Race the final' : 'Race'}</button>`;
  }

  return {
    render(next) {
      season = next;
      // A pick that no longer points at anything is dropped rather than left dangling.
      const garage = playerOf(next).garage;
      if (pick?.kind === 'offer' && (garage.shop[pick.index] ?? null) === null) pick = undefined;
      if (pick?.kind === 'slot' && garage.parts[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'addslot' && slotPrice(garage) === undefined) pick = undefined;
      draw();
    },
    clear() {
      pick = undefined;
      top.innerHTML = '';
      over.innerHTML = '';
      deck.innerHTML = '';
    },
  };
}
