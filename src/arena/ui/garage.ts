// The garage: everything between two races, in one pane.
//
// In the middle is the ship, drawn as a diagram: a hull seen from above with a
// module for every slot, each module showing the part that is in it. The hull
// is built out of its slots, so buying a slot makes the ship visibly bigger —
// a nose, an engine bay, a second pair of wings.
//
// Round it: down the left, what the ship adds up to — its six numbers, or at a
// tap its sets; down the right, the field; along the bottom, the bench, where
// parts that are owned and not fitted wait, with the two things there are to
// do. The shop is one of those two, and opens over everything.
//
// Tap a thing to see what it is. Tap a part and then somewhere it could go,
// and it goes there.

import { cssOf, lookOf } from '../../render3d/livery';
import { augmentById, perksOf } from '../sim/augments';
import { STYLES } from '../sim/bots';
import { starsOf, statsOf, type Owned, type ShipStats } from '../sim/build';
import {
  benchUsed,
  builtOf,
  completes,
  costOf,
  garageStats,
  landsOn,
  benchPrice,
  waitingOf,
  rerollPrice,
  sellValue,
  sureIncome,
  whyNot,
  xpNeeded,
  type Garage,
} from '../sim/garage';
import {
  CLASS_NAME,
  CLASS_ROLE,
  CLASSES,
  FACTION_NAME,
  FACTION_ROLE,
  partById,
  PARTS,
  STAT_HELP,
  STAT_NAME,
  type Faction,
  type PartClass,
  type PartDef,
  type StatKey,
} from '../sim/parts';
import { stageOf } from '../sim/circuit';
import {
  circuitOf,
  cutAfter,
  isFinal,
  playerOf,
  rehearse,
  soloDue,
  stageEnds,
  standings,
  stripOf,
  type Racer,
  type Rehearsal,
  type Season,
} from '../sim/season';
import { OBSTACLE_ASKS, OBSTACLE_NAME } from '../sim/strip';
import {
  BASE_INCOME,
  BENCH_MOST,
  COPIES_FOR,
  CUT_AFTER,
  CUT_COUNT,
  FACTION_SETS,
  INTEREST_MOST,
  INTEREST_PER,
  KIT,
  MOST_SLOTS,
  PACING_LAPS,
  PLACE_INCOME,
  ROUNDS,
  SET_SIZES,
  SIM_COST,
  SIM_RACES,
  SOLO_PRIZE,
  XP_BUY,
  XP_COST,
  XP_PER_RACE,
} from '../sim/tuning';
import { CLASS_ICON, CREDIT, FACTION_ICON, STAT_ICON, stars } from './icons';
import { grownLine, routeHtml, routeLine } from './route';

export interface GarageHooks {
  readonly onBuy: (offer: number) => void;
  readonly onSell: (where: 'ship' | 'bench' | 'loose', index: number) => void;
  /** Take a fitted part off the ship. */
  readonly onStow: (slot: number) => void;
  /** Fit a part from the bench: into a named slot, swapping, or the next free one. */
  readonly onFit: (bench: number, slot?: number) => void;
  /** Buy experience. */
  readonly onXp: () => void;
  /** Spend a level: on a slot for the ship, or a place on the bench. */
  readonly onUnlock: (what: 'slot' | 'bench') => void;
  /** Buy a place on the bench outright. */
  readonly onBench: () => void;
  readonly onReroll: () => void;
  /** Plan a way through one fork. */
  readonly onArm: (sector: number, route: number) => void;
  readonly onRace: () => void;
  /** Pay for a simulation of the race to come. */
  readonly onSimulate: () => void;
  /** Fill the screen and, where the device lets a page ask, turn it on its side. */
  readonly onFull: () => void;
  /** Sound on, or off. */
  readonly onSound: () => void;
}

/** The six places the garage draws into. */
export interface GarageRoots {
  readonly top: HTMLElement;
  /** Left: the numbers, or the sets. */
  readonly side: HTMLElement;
  /** Middle: the ship, and the strip that explains. */
  readonly over: HTMLElement;
  /** Right: the field. */
  readonly rail: HTMLElement;
  /** Bottom: the bench, Shop and Race. */
  readonly deck: HTMLElement;
  readonly shop: HTMLElement;
  /** The route screen: over everything, like the shop. */
  readonly route: HTMLElement;
}

type Pick =
  | { readonly kind: 'slot'; readonly index: number }
  | { readonly kind: 'bench'; readonly index: number }
  | { readonly kind: 'loose'; readonly index: number }
  | { readonly kind: 'stat'; readonly key: StatKey }
  | { readonly kind: 'league'; readonly faction: Faction }
  | { readonly kind: 'augment'; readonly id: string }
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
      scan: `threads ${Math.round(v * 100)}% of debris fields untouched`,
      dodge: `${Math.round(v * 100)}% of all enemy fire misses — mines and pulses too`,
      survey: `outings give ×${v} — repairs, charge, the sling — and salvage pays double`,
      scout: `the Route screen shows where every rival is going, and can simulate the race: ${SIM_RACES} runs for ${CREDIT} ${SIM_COST}`,
    };
    facts.push(text[part.passive.id] ?? '');
  }
  // Said last and of every one of them: it is what the type is.
  if (part.cls === 'nav') facts.push('Nav: fitted, you choose your road at every fork');
  return facts;
}

/** The cut has just dealt a new circuit, and nothing has been planned for it yet. */
const redealt = (season: Season, garage: Garage): boolean =>
  season.pacing === 0 &&
  season.round > 0 &&
  stageOf(season.round) !== stageOf(season.round - 1) &&
  garage.plan.every((route) => route === 0);

const classStyle = (cls: PartClass): string => `style="--k: var(--${cls})"`;

/** A part's type, and its faction as a button that opens what that set pays. */
const tiesOf = (part: PartDef): string =>
  `<i class="typ" ${classStyle(part.cls)} title="${CLASS_ROLE[part.cls]}">${CLASS_NAME[part.cls]}</i>` +
  `<button class="lnk" data-do="league" data-k="${part.faction}"><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]}</button>`;

/**
 * What goes inside a module or a bench cell: the mod, its stars, its faction.
 * `waiting` is how many components like it are on the bench toward its next
 * star — a pip each, of three — and nothing at all for a ship that is not the
 * player's, whose bench is nobody's business.
 */
function partFace(owned: Owned, waiting?: number): string {
  const part = partById(owned.id);
  const star = starsOf(owned.copies);
  const pips =
    star === 3 || waiting === undefined
      ? ''
      : `<span class="pips">${Array.from({ length: KIT }, (_, i) => `<i class="${i < waiting ? 'on' : ''}"></i>`).join('')}</span>`;
  return `<span class="fac">${FACTION_ICON[part.faction]}</span>
    <span class="ico">${CLASS_ICON[part.cls]}</span>
    <span class="nm">${part.name}</span>
    ${stars(star)}${pips}`;
}

/** A component waiting on the bench: what it will be, and how many of the three there are. */
function looseFace(id: string, alike: number): string {
  const part = partById(id);
  return `<span class="fac">${FACTION_ICON[part.faction]}</span>
    <span class="ico">${CLASS_ICON[part.cls]}</span>
    <span class="nm">${part.name}</span>
    <span class="wait">${alike} of ${KIT}</span>`;
}

// ---------------------------------------------------------------------------
// The ship, as a diagram
// ---------------------------------------------------------------------------

/**
 * Where each slot's module sits on the hull, in cells, nose to the right: the
 * column along the ship and the row across it. The order is the order slots
 * are bought in, so the ship grows the same way every time — a core and two
 * wings; then a nose; then an engine bay; then a second pair of wings; and
 * last a third pair, forward of the first.
 */
const CELLS: readonly (readonly [number, number])[] = [
  [0, 0],
  [-1, -1],
  [-1, 1],
  [1, 0],
  [-1, 0],
  [-2, -1],
  [-2, 1],
  [0, -1],
  [0, 1],
];
/** A module, in cells: a little smaller than the cell it stands in. */
const MOD = { w: 0.92, h: 0.86 } as const;
/** The whole drawing, in cells: every slot there could ever be, and room for a nose and a flame. */
const BOX = { x0: -2.78, x1: 2.42, y0: -1.58, y1: 1.58 } as const;

/** The hull's outline for a ship of `slots` slots, as points in cells. Nose right. */
function hullOf(slots: number): [number, number][] {
  const front = slots >= 4 ? 1 : 0;
  const tail = slots >= 5 ? -1.56 : -0.56;
  const wing = slots >= 6 ? -2.56 : -1.56;
  // The eighth slot and the ninth stand ahead of the first wings: the leading edge comes forward for them.
  const fore: [number, number][] =
    slots >= 8
      ? [[0.62, -1.5]]
      : [
          [0.56, -0.5],
          [-0.4, -1.5],
        ];
  const top: [number, number][] = [
    [front + 1.32, 0],
    [front + 0.5, -0.5],
    ...fore,
    [wing, -1.5],
    [wing - 0.16, -0.56],
    [tail, -0.5],
  ];
  // The same again, mirrored, coming back up the other side.
  return [...top, ...top.slice(1).reverse().map(([x, y]): [number, number] => [x, -y])];
}

/**
 * The ship as a diagram. `tall` stands it on its tail, nose up, for a space
 * that is taller than it is wide. Modules are buttons when `mine`.
 */
function shipHtml(
  parts: readonly Owned[],
  slots: number,
  next: { readonly ready: boolean; readonly text: string } | undefined,
  tall: boolean,
  picked: (slot: number) => string,
  mine: boolean,
  colour: string,
  waiting: (id: string) => number | undefined,
): string {
  // One place turns a point in cells into a point on the page, either way up.
  const W = tall ? BOX.y1 - BOX.y0 : BOX.x1 - BOX.x0;
  const H = tall ? BOX.x1 - BOX.x0 : BOX.y1 - BOX.y0;
  const at = (x: number, y: number): [number, number] =>
    tall ? [y - BOX.y0, BOX.x1 - x] : [x - BOX.x0, y - BOX.y0];
  const pct = (v: number, of: number): string => `${((v / of) * 100).toFixed(2)}%`;

  const hull = hullOf(slots)
    .map(([x, y]) => at(x, y).map((v) => v.toFixed(3)).join(','))
    .join(' ');
  const tailX = slots >= 5 ? -1.56 : -0.56;
  const flames = [-0.22, 0.22]
    .map((y) => {
      const a = at(tailX, y - 0.1);
      const b = at(tailX, y + 0.1);
      const c = at(tailX - 0.42, y);
      return `<polygon class="flame" points="${a.join(',')} ${b.join(',')} ${c.join(',')}"/>`;
    })
    .join('');
  const spine = [at(tailX, 0), at((slots >= 4 ? 1 : 0) + 1.32, 0)];

  const modules: string[] = [];
  for (let i = 0; i < MOST_SLOTS; i += 1) {
    const cell = CELLS[i];
    if (cell === undefined) continue;
    const [cx, cy] = at(cell[0], cell[1]);
    const w = tall ? MOD.h : MOD.w;
    const h = tall ? MOD.w : MOD.h;
    const box = `style="left:${pct(cx - w / 2, W)};top:${pct(cy - h / 2, H)};width:${pct(w, W)};height:${pct(h, H)}`;
    const owned = parts[i];
    if (owned !== undefined) {
      const part = partById(owned.id);
      const tag = mine ? 'button' : 'div';
      modules.push(
        `<${tag} class="mod part ${picked(i)}" ${mine ? `data-do="slot" data-i="${i}"` : ''} ${box};--k:var(--${part.cls})">${partFace(owned, waiting(owned.id))}</${tag}>`,
      );
    } else if (i < slots) {
      modules.push(
        mine
          ? `<button class="mod empty ${picked(i)}" data-do="slot" data-i="${i}" ${box}"><span>empty</span></button>`
          : `<div class="mod empty" ${box}"><span>empty</span></div>`,
      );
    } else if (i === slots && mine && next !== undefined) {
      // The next slot, drawn where it would go: free to take when a level is
      // waiting, and otherwise how far off the level is.
      modules.push(
        next.ready
          ? `<button class="mod add ready" data-do="unlock" data-k="slot" ${box}"><span class="plus">+</span><span class="nm">slot</span><b>Level up</b></button>`
          : `<button class="mod add ${picked(-1)}" data-do="addslot" ${box}"><span class="plus">+</span><span class="nm">slot</span><b>${next.text}</b></button>`,
      );
    }
  }

  return `<div class="ship ${tall ? 'tall' : ''}" style="--c:${colour}">
    <svg viewBox="0 0 ${W.toFixed(3)} ${H.toFixed(3)}" preserveAspectRatio="none" aria-hidden="true">
      ${flames}
      <polygon class="hull" points="${hull}"/>
      <line class="spine" x1="${spine[0]?.[0]}" y1="${spine[0]?.[1]}" x2="${spine[1]?.[0]}" y2="${spine[1]?.[1]}"/>
    </svg>
    ${modules.join('')}
  </div>`;
}

// ---------------------------------------------------------------------------

/** The button that buys experience, wherever it stands. */
function xpButton(garage: Garage, cls: string): string {
  if (xpNeeded(garage) === undefined) return '';
  return `<button class="${cls}" data-do="buyxp" ${garage.credits < XP_COST ? 'disabled' : ''}>+${XP_BUY} XP<b>${CREDIT} ${XP_COST}</b></button>`;
}

/** The level, how far along the next one is, and a way to buy toward it. */
function xpHtml(garage: Garage): string {
  const need = xpNeeded(garage);
  if (need === undefined) return `<span class="xp done">Level ${garage.level}</span>`;
  return `<span class="xp ${garage.unlocks > 0 ? 'ready' : ''}">
    <em>Lv ${garage.level + 1}</em><u><s style="width:${((garage.xp / need) * 100).toFixed(0)}%"></s></u><i>${garage.xp}/${need}</i>
    ${xpButton(garage, 'xpbuy')}
  </span>`;
}

export function mountGarage(
  roots: GarageRoots,
  hooks: GarageHooks,
): { render: (season: Season) => void; clear: () => void } {
  const { top, side, over, rail, deck, shop, route } = roots;
  const all = [top, side, over, rail, deck, shop, route];
  let season: Season | undefined;
  let pick: Pick | undefined;
  let tab: 'stats' | 'sets' = 'stats';
  let shopOpen = false;
  let routeOpen = false;
  /** What the simulator last said, and the ship, route and race it said it about. */
  let rehearsal: { said: Rehearsal | undefined; about: string } | undefined;
  const aboutOf = (now: Season): string => {
    const garage = playerOf(now).garage;
    return `${now.round}|${garage.parts.map((owned) => `${owned.id}${owned.copies}`).join(',')}|${garage.plan.join('')}`;
  };
  /** The shop the player last looked at, by its deal number: a newer one is news. */
  let seenShop = -1;
  /** The card in the shop that has been tapped once. Tapped again, it is bought. */
  let offerPick: number | undefined;

  const same = (a: Pick | undefined, b: Pick): boolean => JSON.stringify(a) === JSON.stringify(b);

  /** Tap to look; tap the same thing again to stop looking. */
  const look = (next: Pick): void => {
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
      // --- The ship and the bench: tap a part, then tap where it should go ---
      case 'slot':
        if (pick?.kind === 'bench') {
          // Something off the bench is in hand: it goes here, and whatever was here comes off.
          const from = pick.index;
          pick = undefined;
          hooks.onFit(from, garage.parts[index] === undefined ? undefined : index);
        } else if (garage.parts[index] !== undefined) look({ kind: 'slot', index });
        break;
      case 'bench':
        if (pick?.kind === 'slot') {
          const from = pick.index;
          pick = undefined;
          if (garage.bench[index] === undefined) hooks.onStow(from);
          else hooks.onFit(index, from);
        } else if (garage.bench[index] !== undefined) look({ kind: 'bench', index });
        break;
      case 'loose':
        if (garage.loose[index] !== undefined) look({ kind: 'loose', index });
        break;
      case 'stow':
        pick = undefined;
        hooks.onStow(index);
        break;
      case 'fit':
        pick = undefined;
        hooks.onFit(index);
        break;
      case 'sell':
        pick = undefined;
        hooks.onSell(target.dataset['k'] === 'bench' ? 'bench' : target.dataset['k'] === 'loose' ? 'loose' : 'ship', index);
        break;
      case 'addslot':
        look({ kind: 'addslot' });
        break;
      case 'buyxp':
        hooks.onXp();
        break;
      case 'unlock':
        pick = undefined;
        hooks.onUnlock(target.dataset['k'] === 'bench' ? 'bench' : 'slot');
        break;
      case 'buybench':
        hooks.onBench();
        break;
      // --- The shop ---------------------------------------------------------
      case 'openshop':
        shopOpen = true;
        seenShop = garage.rolls;
        pick = undefined;
        offerPick = undefined;
        draw();
        break;
      case 'closeshop':
        shopOpen = false;
        offerPick = undefined;
        draw();
        break;
      case 'offer':
        // Once to choose it, and once more to buy it. A card that cannot be
        // bought can still be chosen: that is how it says why not.
        if (offerPick === index && whyNot(garage, index) === undefined) {
          offerPick = undefined;
          hooks.onBuy(index);
        } else {
          offerPick = offerPick === index ? undefined : index;
          draw();
        }
        break;
      // --- The route ---------------------------------------------------------
      case 'openroute':
        routeOpen = true;
        pick = undefined;
        draw();
        break;
      case 'closeroute':
        routeOpen = false;
        draw();
        break;
      case 'arm':
        hooks.onArm(Number(target.dataset['s']), Number(target.dataset['r']));
        break;
      case 'simulate': {
        const before = playerOf(season).garage.sims;
        hooks.onSimulate();
        // Paid for: run it, and keep what it said next to what it was said about.
        const after = playerOf(season).garage.sims;
        if (after > before) {
          rehearsal = { said: rehearse(season, after), about: aboutOf(season) };
          draw();
        }
        break;
      }
      case 'reroll':
        offerPick = undefined;
        hooks.onReroll();
        // A reroll is a shop the player asked for and is looking at.
        seenShop = garage.rolls + 1;
        break;
      // --- Looking at things -------------------------------------------------
      case 'tab':
        tab = target.dataset['k'] === 'sets' ? 'sets' : 'stats';
        draw();
        break;
      case 'stat':
        look({ kind: 'stat', key: target.dataset['k'] as StatKey });
        break;
      case 'league':
        look({ kind: 'league', faction: target.dataset['k'] as Faction });
        break;
      case 'augment':
        look({ kind: 'augment', id: target.dataset['k'] as string });
        break;
      case 'racer':
        // The player's own line is the way back from looking at somebody else.
        if (target.dataset['k'] === 'player') {
          pick = undefined;
          draw();
        } else look({ kind: 'racer', id: target.dataset['k'] as string });
        break;
      case 'back':
        pick = undefined;
        draw();
        break;
      case 'bank':
        look({ kind: 'bank' });
        break;
      case 'race':
        pick = undefined;
        shopOpen = false;
        routeOpen = false;
        hooks.onRace();
        break;
      case 'full':
        hooks.onFull();
        break;
      case 'sound':
        hooks.onSound();
        break;
      default:
        break;
    }
  };
  for (const root of all) root.addEventListener('click', onClick);

  // -------------------------------------------------------------------------

  function topHtml(now: Season, me: Racer): string {
    const cutDue = cutAfter(now.round);
    const nextCut = CUT_AFTER.find((round) => round > now.round);
    const pacing = now.pacing > 0;
    const solo = soloDue(now);
    const note = pacing
      ? 'A warm-up against two pace ships — nothing is scored'
      : solo
      ? `No points — the fastest are paid ${SOLO_PRIZE.join(' / ')}`
      : isFinal(now.round)
      ? 'Final — double points'
      : cutDue
        ? `The bottom ${CUT_COUNT} are cut on this race — then the dash, for whoever is left`
        : stageEnds(now.round)
          ? 'Then the dash, for a reward. Nobody is cut yet'
        : nextCut === undefined
          ? ''
          : `Next cut after race ${nextCut}`;
    return `
      <div class="bar">
        <button class="full" data-do="full" title="Full screen, on its side">⛶</button>
        <button class="full snd" data-do="sound" title="Sound on or off">♪</button>
        <div class="brand">STAR <b>RACE</b></div>
        <div class="round">${
          pacing
            ? `<b>Pacing lap ${PACING_LAPS - now.pacing + 1}</b><span>of ${PACING_LAPS}</span>`
            : solo
              ? `<b>Solo run</b><span>before race ${now.round + 1}</span>`
              : `<b>Race ${Math.min(ROUNDS, now.round + 1)}</b><span>of ${ROUNDS}</span>`
        }</div>
        <div class="note ${cutDue && !pacing && !solo ? 'warn' : ''}">${note}</div>
        <a class="classic" href="classic.html">classic</a>
        <button class="bank ${pick?.kind === 'bank' ? 'picked' : ''}" data-do="bank">
          <b>${CREDIT} ${me.garage.credits}</b><span>${solo ? `up to +${SOLO_PRIZE[0]} this run` : `+${sureIncome(me.garage) + (pacing ? (PLACE_INCOME[0] ?? 0) : 0)} ${pacing ? 'this lap' : 'next race'}`}</span>
        </button>
      </div>`;
  }

  /** The field: one line each, in championship order, with the cut marked where it falls. */
  function railHtml(now: Season): string {
    const table = standings(now);
    const alive = table.filter((racer) => !racer.out);
    const cutDue = now.pacing === 0 && cutAfter(now.round);
    const doomed = new Set(alive.slice(-CUT_COUNT).map((racer) => racer.id));
    const rows = table
      .map((racer, i) => {
        const livery = lookOf(racer.id);
        const danger = cutDue && !racer.out && doomed.has(racer.id);
        const picked = pick?.kind === 'racer' && pick.id === racer.id;
        return `<button class="racer ${racer.isPlayer ? 'me' : ''} ${racer.out ? 'out' : ''} ${danger ? 'danger' : ''} ${picked ? 'picked' : ''}"
          data-do="racer" data-k="${racer.id}" style="--c:${cssOf(livery.primary)}">
          <i>${racer.out ? '✕' : i + 1}</i><span>${racer.isPlayer ? 'YOU' : livery.tag}</span><b>${racer.points}</b>
        </button>`;
      })
      .join('');
    return `<div class="railhead">Field</div><div class="table">${rows}</div>`;
  }

  /** The left: the ship's six numbers, or its sets. One at a time, and a switch. */
  function sideHtml(stats: ShipStats, preview: ShipStats | undefined, held: Garage): string {
    const tabs = `<div class="tabs">
      <button class="${tab === 'stats' ? 'on' : ''}" data-do="tab" data-k="stats">Stats</button>
      <button class="${tab === 'sets' ? 'on' : ''}" data-do="tab" data-k="sets">Factions</button>
    </div>`;
    if (tab === 'stats') {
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
      return `${tabs}<div class="stats">${cells}</div>`;
    }
    const goal = (level: number): number => (level === 2 ? SET_SIZES[1] : (SET_SIZES[level] as number));
    // A faction makes one part of each type. The six pips are those six
    // parts: lit when it is on the ship, outlined when it is on the bench.
    const factions = stats.leagues
      .map((league, i) => {
        const after = preview?.leagues[i]?.count ?? league.count;
        const pips = CLASSES.map((cls) => {
          const part = PARTS.find((p) => p.faction === league.key && p.cls === cls);
          const where =
            part === undefined
              ? ''
              : held.parts.some((owned) => owned.id === part.id)
                ? 'on'
                : held.bench.some((owned) => owned.id === part.id)
                  ? 'benched'
                  : '';
          return `<i class="kd ${where}" ${classStyle(cls)}></i>`;
        }).join('');
        return `<button class="set league ${league.level > 0 ? 'on' : ''} ${league.count === 0 ? 'none' : ''} ${after !== league.count ? 'moved' : ''} ${pick?.kind === 'league' && pick.faction === league.key ? 'picked' : ''}"
          data-do="league" data-k="${league.key}">
          <span class="ico">${FACTION_ICON[league.key]}</span><span class="sn">${FACTION_NAME[league.key]}</span>
          <b class="${after > league.count ? 'up' : after < league.count ? 'down' : ''}">${after}/${goal(league.level)}</b>
          <span class="kinds">${pips}</span>
        </button>`;
      })
      .join('');
    return `${tabs}<div class="setlist">${factions}<p class="setsay">A set is a faction: one part of each type. 2 and 4 pay.</p></div>`;
  }

  /** The bottom: the bench, and the two things there are to do. */
  function deckHtml(now: Season, garage: Garage): string {
    // Mods first, then the components that are waiting, alike together; then what is left of the bench.
    const cells: string[] = [];
    garage.bench.forEach((owned, i) => {
      const picked = pick?.kind === 'bench' && pick.index === i ? 'picked' : '';
      cells.push(
        `<button class="cell part ${picked}" data-do="bench" data-i="${i}" ${classStyle(partById(owned.id).cls)}>${partFace(owned, waitingOf(garage, owned.id))}</button>`,
      );
    });
    garage.loose.forEach((id, i) => {
      const picked = pick?.kind === 'loose' && pick.index === i ? 'picked' : '';
      cells.push(
        `<button class="cell part loose ${picked}" data-do="loose" data-i="${i}" ${classStyle(partById(id).cls)}>${looseFace(id, waitingOf(garage, id))}</button>`,
      );
    });
    for (let i = cells.length; i < garage.benchSlots; i += 1) {
      cells.push(`<button class="cell empty ${pick?.kind === 'slot' ? 'drop' : ''}" data-do="bench" data-i="${i}"></button>`);
    }
    // One more place, where the next would go: free with a level, or for credits.
    const place = benchPrice(garage);
    if (place !== undefined) {
      cells.push(
        garage.unlocks > 0
          ? '<button class="cell more ready" data-do="unlock" data-k="bench"><span>+</span><b>Level up</b></button>'
          : `<button class="cell more" data-do="buybench" ${place > garage.credits ? 'disabled' : ''}><span>+</span><b>${CREDIT} ${place}</b></button>`,
      );
    }
    for (let i = cells.length; i < BENCH_MOST; i += 1) cells.push('<span class="cell locked"></span>');
    const offers = garage.shop.filter((id) => id !== null).length;
    const fresh = garage.rolls !== seenShop && offers > 0;
    return `
      <div class="benchbox">
        <div class="benchhead">Bench<em>${KIT} alike build a mod</em></div>
        <div class="bench">${cells.join('')}</div>
      </div>
      <div class="acts">
        <button class="shopbtn ${fresh ? 'fresh' : ''}" data-do="openshop">Shop<em>${fresh ? `${offers} new` : `${offers} left`}</em></button>
        <button class="shopbtn routebtn ${redealt(now, garage) ? 'fresh' : ''}" data-do="openroute">Route<em>${
          soloDue(now)
            ? 'the strip · no forks'
            : redealt(now, garage) && garageStats(garage).nav > 0
              ? 'new forks · choose'
              : routeLine(circuitOf(now), garageStats(garage), garage)
        }</em></button>
        <button class="go" data-do="race">${now.pacing > 0 ? 'Pacing lap' : soloDue(now) ? 'Solo run' : isFinal(now.round) ? 'Race the final' : 'Race'}</button>
      </div>`;
  }

  // --- The shop -------------------------------------------------------------

  /**
   * One offer, with everything about it on the card: nothing here needs a
   * second tap to find out. What the part does, what sets it counts toward
   * and where that would leave them, where it would go, and the button.
   */
  function offerHtml(garage: Garage, stats: ShipStats, id: string | null, i: number): string {
    if (id === null) return '<div class="offer sold"><span>Sold</span></div>';
    const part = partById(id);
    const no = whyNot(garage, i);
    const lands = landsOn(garage, id);
    const held = builtOf(garage, id);
    const waiting = waitingOf(garage, id);
    const done = completes(garage, id);
    // What this is a component of: the mod at one star, or the one the racer has, a star better.
    const star = (held === undefined ? 1 : Math.min(3, starsOf(held.copies) + 1)) as 1 | 2 | 3;
    const copies = COPIES_FOR[star - 1] as number;
    // The ship with that built and fitted, whether or not it would be yet: the card says what it is worth.
    const onShip = garage.parts.some((owned) => owned.id === id);
    const after = statsOf(
      onShip
        ? garage.parts.map((owned) => (owned.id === id ? { ...owned, copies } : owned))
        : [...garage.parts, { id, copies }],
      garage.augments,
    );
    const tie = (
      name: string,
      icon: string,
      before: { count: number; level: number } | undefined,
      then: { count: number; level: number; text: string } | undefined,
      style: string,
    ): string => {
      if (before === undefined || then === undefined) return '';
      const hit = then.level > before.level;
      const goal = then.level === 2 ? SET_SIZES[1] : SET_SIZES[then.level];
      // A set this would finish is finished when the mod is built and on the ship, and a card that is not the third says so.
      return `<span class="tie ${hit ? 'hit' : ''}" ${style}><i class="ti">${icon}</i>${name} <b>${then.count}/${hit ? SET_SIZES[then.level - 1] : goal}</b>${hit ? `<em>${now ? '' : 'Once built and fitted: '}${then.text}</em>` : ''}</span>`;
    };
    const fi = stats.leagues.findIndex((league) => league.key === part.faction);
    // Whether buying this card changes the ship there and then: only the third does, and only onto the ship.
    const now = done && (lands === 'ship' || (lands === 'star' && onShip));
    // The one thing a card has to say now: this is a third of something, and which third.
    const progress = done
      ? `<span class="copy up">The third — ${
          held !== undefined
            ? `makes yours ${'★'.repeat(star)}`
            : lands === 'ship'
              ? 'builds it, onto your ship'
              : 'builds it, onto the bench: no slot free'
        }</span>`
      : `<span class="copy">Component ${waiting + 1} of ${KIT} · waits on the bench${held === undefined ? '' : ` · ${KIT} make yours ${'★'.repeat(star)}`}</span>`;
    // A part the racer already has, or has begun, is the one worth a second look: say so across the top.
    const owned =
      held !== undefined
        ? `<span class="own">${onShip ? 'On your ship' : 'On your bench'} ${'★'.repeat(starsOf(held.copies))}${waiting > 0 ? ` · ${waiting} of ${KIT} waiting` : ''}</span>`
        : waiting > 0
          ? `<span class="own">${waiting} of ${KIT} on your bench</span>`
          : '';
    const chosen = offerPick === i;
    // The band along the foot of the card: what the next tap does, or why it does nothing.
    const foot =
      no !== undefined
        ? `<span class="foot cant">${no}</span>`
        : chosen
          ? `<span class="foot">${done ? 'Tap again to build it' : 'Tap again · to the bench'}</span>`
          : '<span class="foot">Tap to choose</span>';
    return `<button class="offer ${no === undefined ? '' : 'no'} ${chosen ? 'chosen' : ''} ${held === undefined && waiting === 0 ? '' : 'owned'}" data-do="offer" data-i="${i}" ${classStyle(part.cls)}>
      ${owned}
      <span class="oh"><span class="ico">${CLASS_ICON[part.cls]}</span><b>${part.name}</b><span class="cost">${CREDIT} ${costOf(id)}</span></span>
      <span class="blurb">${part.blurb}</span>
      <span class="facts">${factsOf(part, star).join(' · ')}</span>
      ${progress}
      <span class="ties">
        ${tie(FACTION_NAME[part.faction], FACTION_ICON[part.faction], stats.leagues[fi], after.leagues[fi], '')}
      </span>
      ${foot}
    </button>`;
  }

  function shopHtml(garage: Garage, stats: ShipStats): string {
    const mini = (owned: Owned): string => {
      const part = partById(owned.id);
      return `<span class="mini" ${classStyle(part.cls)}>${CLASS_ICON[part.cls]}<em>${part.name}</em>${'★'.repeat(starsOf(owned.copies))}</span>`;
    };
    const fitted = garage.parts.map(mini).join('');
    const benched =
      garage.bench.map(mini).join('') +
      [...new Set(garage.loose)]
        .map((id) => {
          const part = partById(id);
          return `<span class="mini loose" ${classStyle(part.cls)}>${CLASS_ICON[part.cls]}<em>${part.name}</em>${waitingOf(garage, id)}/${KIT}</span>`;
        })
        .join('');
    return `<div class="shopsheet">
      <header>
        <b>Shop</b>
        <span class="cr">${CREDIT} ${garage.credits}</span>
        <span class="have">${fitted || '<span class="dim">Nothing fitted yet</span>'}<em>${garage.parts.length}/${garage.slots} slots</em>${benched === '' ? '' : `<em>· bench</em>${benched}`}</span>
        <button class="x" data-do="closeshop">Done</button>
      </header>
      <div class="offers">${garage.shop.map((id, i) => offerHtml(garage, stats, id, i)).join('')}</div>
      <footer>
        <button data-do="reroll" ${garage.credits < rerollPrice(garage) ? 'disabled' : ''}>Reroll · ${rerollPrice(garage) === 0 ? 'free' : `${CREDIT} ${rerollPrice(garage)}`}</button>
        ${xpNeeded(garage) === undefined ? '' : `<button data-do="buyxp" ${garage.credits < XP_COST ? 'disabled' : ''}>+${XP_BUY} XP · ${CREDIT} ${XP_COST}<em>${garage.xp}/${xpNeeded(garage)} to level ${garage.level + 1}</em></button>`}
        <span class="tip">A card is one component, and one does nothing: it waits on the bench. ${KIT} alike build the mod.</span>
      </footer>
    </div>`;
  }

  // --- The strip that explains ------------------------------------------------

  function partInfo(owned: Owned, where: 'ship' | 'bench', index: number, garage: Garage): string {
    const part = partById(owned.id);
    const star = starsOf(owned.copies);
    const waiting = waitingOf(garage, owned.id);
    const next =
      star === 3
        ? 'As good as it gets.'
        : `${KIT} more alike for ${'★'.repeat(star + 1)}${waiting > 0 ? ` — ${waiting} waiting on the bench` : ''}: ${factsOf(part, (star + 1) as 2 | 3).join(' · ')}`;
    const room = garage.parts.length < garage.slots;
    const move =
      where === 'ship'
        ? `<button class="act quiet" data-do="stow" data-i="${index}" ${benchUsed(garage) >= garage.benchSlots ? 'disabled' : ''}>To bench</button>`
        : `<button class="act" data-do="fit" data-i="${index}" ${room ? '' : 'disabled'}>${room ? 'Fit' : '<small>Tap a slot to swap</small>'}</button>`;
    return `<div class="info" ${classStyle(part.cls)}>
        <b>${part.name} ${'★'.repeat(star)}</b><span class="cls">${tiesOf(part)}${where === 'bench' ? '<i class="off">on the bench — not racing</i>' : ''}</span>
        <p class="facts">${factsOf(part, star).join(' · ')}</p><p class="dim">${next}</p>
      </div>
      ${move}
      <button class="act sell" data-do="sell" data-k="${where}" data-i="${index}">Sell<b>+${CREDIT} ${sellValue(owned)}</b></button>`;
  }

  function inspectHtml(now: Season, me: Racer): string {
    const garage = me.garage;
    // A level waiting to be spent is the first thing to say, whatever else is going on.
    if (garage.unlocks > 0 && pick === undefined) {
      const slot = garage.slots < MOST_SLOTS;
      const bench = garage.benchSlots < BENCH_MOST;
      return `<div class="info levelup"><b>Level ${garage.level} — unlock one</b>
          <p>${slot && bench ? 'Another slot on the ship, or another place on the bench.' : slot ? 'Another slot on the ship.' : 'Another place on the bench.'}${garage.unlocks > 1 ? ` ${garage.unlocks} to spend.` : ''}</p></div>
        ${slot ? '<button class="act" data-do="unlock" data-k="slot">Ship slot</button>' : ''}
        ${bench ? '<button class="act quiet" data-do="unlock" data-k="bench">Bench place</button>' : ''}`;
    }
    if (pick === undefined && soloDue(now)) {
      const strip = stripOf(now);
      return `<div class="info"><b>Solo run — the strip</b>
        <p>Alone, against the clock: no tow, nobody to shoot. In the way: ${strip.obstacles
          .map((obstacle) => `<b title="${OBSTACLE_ASKS[obstacle]}">${OBSTACLE_NAME[obstacle]}</b>`)
          .join(' · ')}. No points; the fastest ${SOLO_PRIZE.length} are paid ${SOLO_PRIZE.join(' / ')}.</p>
        <p class="dim">Route says what each asks of a ship. The bench is free: fit for it.</p></div>`;
    }
    if (pick === undefined) {
      const circuit = circuitOf(now);
      const m = circuit.makeup;
      const forks = circuit.forks.length;
      return `<div class="info"><b>${circuit.track.name}</b>
        <p>${Math.round(m.straight * 100)}% straights, ${Math.round(m.corner * 100)}% corners, one debris field. ${
          forks === 0
            ? `No forks yet: the circuit is dealt some at the end of every stage, different each time.`
            : `${forks} ${forks === 1 ? 'fork' : 'forks'} this stage — see Route. A ship needs a Nav part fitted to choose its road.`
        } <b>${grownLine(circuit)}</b> ${
          now.pacing > 0
            ? 'A pacing lap is one lap against two slow pace ships: you win, you are paid, nothing is scored.'
            : 'Three laps, all ten at once.'
        }</p>
        <p class="dim">Tap anything to see what it is. Tap a part, then where it should go.</p></div>`;
    }
    switch (pick.kind) {
      case 'slot': {
        const owned = garage.parts[pick.index];
        return owned === undefined ? '' : partInfo(owned, 'ship', pick.index, garage);
      }
      case 'bench': {
        const owned = garage.bench[pick.index];
        return owned === undefined ? '' : partInfo(owned, 'bench', pick.index, garage);
      }
      case 'loose': {
        const id = garage.loose[pick.index];
        if (id === undefined) return '';
        const part = partById(id);
        const alike = waitingOf(garage, id);
        const held = builtOf(garage, id);
        const star = (held === undefined ? 1 : Math.min(3, starsOf(held.copies) + 1)) as 1 | 2 | 3;
        return `<div class="info" ${classStyle(part.cls)}>
            <b>${part.name} · component</b><span class="cls">${tiesOf(part)}<i class="off">${alike} of ${KIT} — waiting, not racing</i></span>
            <p class="facts">${held === undefined ? `${KIT} alike build it` : `${KIT} alike make yours ${'★'.repeat(star)}`}: ${factsOf(part, star).join(' · ')}</p>
            <p class="dim">Does nothing yet. ${KIT - alike} more to find.</p>
          </div>
          <button class="act sell" data-do="sell" data-k="loose" data-i="${pick.index}">Sell<b>+${CREDIT} ${costOf(id)}</b></button>`;
      }
      case 'addslot': {
        const need = xpNeeded(garage);
        if (need === undefined) return '';
        return `<div class="info"><b>Level ${garage.level + 1} · ${garage.xp}/${need} XP</b>
            <p>Every race and pacing lap is worth ${XP_PER_RACE} XP. A level unlocks one thing — another slot on the ship, or another place on the bench: your choice.</p>
            <p class="dim">A bigger ship also sees better parts in the shop.</p></div>
          ${xpButton(garage, 'act')}`;
      }
      case 'stat':
        return `<div class="info"><b>${STAT_NAME[pick.key]}</b><p>${STAT_HELP[pick.key]}</p></div>`;
      case 'league': {
        const faction = pick.faction;
        const league = garageStats(garage).leagues.find((l) => l.key === faction);
        const lines = FACTION_SETS[faction]
          .map(
            (bonus, i) =>
              `<span class="${(league?.level ?? 0) > i ? 'got' : ''}">${SET_SIZES[i]} parts: ${bonus.text}</span>`,
          )
          .join('');
        return `<div class="info"><b><i class="fi">${FACTION_ICON[faction]}</i>${FACTION_NAME[faction]}</b><span class="cls">Faction · ${FACTION_ROLE[faction]}</span>
          <p class="bonus">${lines}</p></div>`;
      }
      case 'augment': {
        const augment = augmentById(pick.id);
        return `<div class="info"><b>✦ ${augment.name}</b><span class="cls">Augment · for the season</span>
          <p>${augment.blurb}</p></div>`;
      }
      case 'bank': {
        const prizes = PLACE_INCOME.filter((n) => n > 0).join(' / ');
        const cap = INTEREST_MOST + perksOf(garage.augments).interest;
        const toNext = INTEREST_PER - (garage.credits % INTEREST_PER);
        const interest = Math.min(cap, Math.floor(garage.credits / INTEREST_PER));
        return `<div class="info"><b>Credits</b>
          <p>Every race pays ${CREDIT} ${BASE_INCOME}, plus ${prizes} for the top ${PLACE_INCOME.filter((n) => n > 0).length}. Winning is worth points, not much money.</p>
          <p>Interest: +1 for every ${INTEREST_PER} held when the race starts, up to +${cap}. You get <b class="inl">+${interest}</b>${interest < cap ? ` — ${toNext} more for +${interest + 1}` : ' — the most there is'}.</p></div>`;
      }
      case 'racer': {
        const id = pick.id;
        const racer = now.racers.find((r) => r.id === id);
        if (racer === undefined) return '';
        const livery = lookOf(racer.id);
        const stats = garageStats(racer.garage);
        const style = racer.style === undefined ? '' : STYLES[racer.style].label;
        const augments = racer.garage.augments.map((a) => `✦ ${augmentById(a).name}`).join(' · ');
        return `<div class="info scout" style="--k:${cssOf(livery.primary)}">
          <b>${racer.name}</b><span class="cls">${livery.team} · ${style}${racer.out ? ' · out' : ''}</span>
          <p class="facts">Speed ${Math.round(stats.speed)} · Accel ${Math.round(stats.accel)} · Grip ${Math.round(stats.grip)} · Hull ${Math.round(stats.hull)} · Shield ${Math.round(stats.shield)} · Reactor ${Math.round(stats.reactor)}</p>
          ${augments === '' ? '' : `<p class="dim">${augments}</p>`}
        </div>
        <button class="act quiet" data-do="back">My ship</button>`;
      }
    }
  }

  function draw(): void {
    if (season === undefined) return;
    const me = playerOf(season);
    const garage = me.garage;
    const stats = garageStats(garage);

    // What the ship would be with the part in hand moved: off, if it is on; on, if there is room.
    let preview: ShipStats | undefined;
    if (pick?.kind === 'slot') {
      const index = pick.index;
      preview = statsOf(garage.parts.filter((_, i) => i !== index), garage.augments);
    } else if (pick?.kind === 'bench') {
      const owned = garage.bench[pick.index];
      if (owned !== undefined && garage.parts.length < garage.slots) {
        preview = statsOf([...garage.parts, owned], garage.augments);
      }
    }

    // Somebody else's ship, while they are being looked at; the player's own otherwise.
    const scouted =
      pick?.kind === 'racer' ? season.racers.find((r) => r.id === (pick as { id: string }).id) : undefined;
    const shown = scouted ?? me;
    const mine = scouted === undefined;
    const box = over.getBoundingClientRect();
    const tall = box.height > box.width * 1.15;
    const livery = lookOf(shown.id);
    const augments = shown.garage.augments
      .map((id) =>
        mine
          ? `<button class="aug ${pick?.kind === 'augment' && pick.id === id ? 'picked' : ''}" data-do="augment" data-k="${id}">✦ ${augmentById(id).name}</button>`
          : `<span class="aug">✦ ${augmentById(id).name}</span>`,
      )
      .join('');
    const diagram = shipHtml(
      shown.garage.parts,
      shown.garage.slots,
      mine && garage.slots < MOST_SLOTS
        ? { ready: garage.unlocks > 0, text: `${garage.xp}/${xpNeeded(garage) ?? 0} XP` }
        : undefined,
      tall,
      (slot) =>
        mine && ((slot >= 0 && pick?.kind === 'slot' && pick.index === slot) || (slot < 0 && pick?.kind === 'addslot'))
          ? 'picked'
          : mine && pick?.kind === 'bench' && slot >= 0
            ? 'drop'
            : '',
      mine,
      cssOf(livery.primary),
      (id) => (mine ? waitingOf(garage, id) : undefined),
    );

    top.innerHTML = topHtml(season, me);
    side.innerHTML = sideHtml(mine ? stats : garageStats(shown.garage), mine ? preview : undefined, shown.garage);
    rail.innerHTML = railHtml(season);
    over.innerHTML = `
      <div class="shiphead" style="--c:${cssOf(livery.primary)}">
        <b>${mine ? 'Your ship' : shown.name}</b>
        <span>${shown.garage.parts.length}/${shown.garage.slots} slots</span>
        ${mine ? xpHtml(garage) : ''}
        <span class="augs">${augments}</span>
      </div>
      <div class="shipbox">${diagram}</div>
      <div class="inspect">${inspectHtml(season, me)}</div>`;
    deck.innerHTML = deckHtml(season, garage);
    shop.classList.toggle('on', shopOpen);
    shop.innerHTML = shopOpen ? shopHtml(garage, stats) : '';
    route.classList.toggle('on', routeOpen);
    route.innerHTML = routeOpen
      ? routeHtml(
          circuitOf(season),
          season,
          garage,
          stats,
          { said: rehearsal?.said, stale: rehearsal !== undefined && rehearsal.about !== aboutOf(season) },
          soloDue(season) ? stripOf(season) : undefined,
        )
      : '';
  }

  return {
    render(next) {
      season = next;
      // A pick that no longer points at anything is dropped rather than left dangling.
      const garage = playerOf(next).garage;
      if (pick?.kind === 'slot' && garage.parts[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'bench' && garage.bench[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'loose' && garage.loose[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'addslot' && (xpNeeded(garage) === undefined || garage.unlocks > 0)) pick = undefined;
      draw();
    },
    clear() {
      rehearsal = undefined;
      pick = undefined;
      shopOpen = false;
      routeOpen = false;
      for (const root of all) root.innerHTML = '';
      shop.classList.remove('on');
      route.classList.remove('on');
    },
  };
}
