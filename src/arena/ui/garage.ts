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
import { personaOf } from '../sim/brain';
import { STYLES } from '../sim/bots';
import { copiesToNext, starsOf, statsOf, type Owned, type ShipStats } from '../sim/build';
import { augmentText, hullText, setSteps } from '../sim/describe';
import {
  benchUsed,
  builtOf,
  costOf,
  garageStats,
  benchPrice,
  waitingOf,
  sellsFor,
  sureIncome,
  xpNeeded,
  type Garage,
} from '../sim/garage';
import {
  CLASSES,
  FACTION_NAME,
  FACTION_ROLE,
  partById,
  PARTS,
  STAT_HELP,
  STAT_NAME,
  type Faction,
  type StatKey,
} from '../sim/parts';
import { stageOf } from '../sim/circuit';
import { hullFrom, HULL_NAME } from '../sim/hulls';
import {
  circuitOf,
  cutAfter,
  isWild,
  cutSize,
  dashAfter,
  isFinal,
  playerOf,
  purseOf,
  rehearse,
  shapeOf,
  soloDue,
  standings,
  stripOf,
  type Racer,
  type Rehearsal,
  type Season,
} from '../sim/season';
import {
  BASE_INCOME,
  BENCH_MOST,
  HULL_TRAITS,
  INTEREST_MOST,
  INTEREST_PER,
  KIT,
  LEAGUES,
  MOST_SLOTS,
  PACING_LAPS,
  PLACE_INCOME,
  SET_SIZES,
  SOLO_PRIZE,
  XP_BUY,
  XP_COST,
  XP_PER_RACE,
} from '../sim/tuning';
import { CLASS_ICON, CREDIT, FACTION_ICON, GEAR, HOME, STAT_ICON, stars } from './icons';
import { classStyle, factsOf, STATS, tiesOf } from './partText';
import { badgeOf } from './looks';
import { routeHtml, routeLine } from './route';
import { handicapLine, leagueLine } from './setup';
import { arrivalOf, arrivalText, shopHtml, type Arrival } from './shop';
import { contractsStrip } from './pass';
import type { ContractNow } from '../meta/profile';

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
  /** Back to the home screen: the season is kept, and Continue there picks it up where it was. */
  readonly onHome: () => void;
  /** A hint has been read and put away. */
  readonly onHint: (id: string) => void;
  /** Open the pass: its tiers, and the season's contracts. */
  readonly onPass: () => void;
  /** Open the settings sheet. */
  readonly onSettings: () => void;
  /** Open the codex, at a word if there is one. */
  readonly onCodex: (word?: string) => void;
  /** What the garage cannot know for itself: asked for at every draw. */
  readonly face: () => GarageFace;
}

/** What the page and the player's record say about how the garage should look. */
export interface GarageFace {
  /** Whether this browser can be asked for the whole screen: where it cannot, there is no button for it. */
  readonly canFull: boolean;
  /** One thing to say, once, when nothing is being looked at: it stays until it is put away. */
  readonly hint?: { readonly id: string; readonly text: string };
  /** The season's three contracts, each with how far it has got: none, where there is no profile to read them from. */
  readonly contracts?: readonly ContractNow[];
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
  | { readonly kind: 'augments' }
  | { readonly kind: 'hull' }
  | { readonly kind: 'racer'; readonly id: string }
  | { readonly kind: 'bank' }
  | { readonly kind: 'addslot' };

/** What a full bar is, per stat: a ship late in a season, not a theoretical maximum. */
const FULL: Record<StatKey, number> = {
  speed: 110,
  accel: 110,
  grip: 110,
  hull: 420,
  shield: 220,
  reactor: 130,
};

/** The cut has just dealt a new circuit, and nothing has been planned for it yet. */
const redealt = (season: Season, garage: Garage): boolean =>
  season.pacing === 0 &&
  season.round > 0 &&
  stageOf(season.round, shapeOf(season)) !== stageOf(season.round - 1, shapeOf(season)) &&
  garage.plan.every((route) => route === 0);

/**
 * What goes inside a module or a bench cell: the mod, its stars, its faction.
 * `waiting` is how many spares of it are on the bench toward its next star —
 * a pip each, of `KIT` — and nothing at all for a ship that is not the
 * player's, whose bench is nobody's business.
 */
function partFace(owned: Owned, waiting?: number, news = ''): string {
  const part = partById(owned.id);
  const star = starsOf(owned.copies);
  const pips =
    star === 3 || waiting === undefined
      ? ''
      : `<span class="pips">${Array.from({ length: KIT }, (_, i) => `<i class="${i < waiting ? 'on' : ''}"></i>`).join('')}</span>`;
  return `<span class="fac">${FACTION_ICON[part.faction]}</span>
    <span class="ico">${CLASS_ICON[part.cls]}</span>
    <span class="nm">${part.name}</span>
    ${stars(star)}${pips}${news}`;
}

/** The word on something that has just come from the shop: said in the highlight, and for anybody who has asked for no motion. */
const newsOf = (arrival: Arrival | undefined): string =>
  arrival === undefined ? '' : `<span class="news">${arrival.to !== 'wait' && arrival.starred ? '+★' : 'new'}</span>`;

/**
 * A spare waiting on the bench: what it is a spare of, how many of the kit
 * there are, and the star they are for — a pip each, and the same in words.
 * `star` is the star the mod will be when the kit is whole. It has no picture:
 * a spare is not yet a thing, and a place 44 px wide has room for its name
 * and its count or for an icon, not both.
 */
function looseFace(id: string, alike: number, star: number): string {
  const part = partById(id);
  const pips = `<span class="pips">${Array.from({ length: KIT }, (_, i) => `<i class="${i < alike ? 'on' : ''}"></i>`).join('')}</span>`;
  return `<span class="nm">${part.name}</span>
    <span class="wait"><b>${alike} of ${KIT}</b> <i>→ ${'★'.repeat(star)}</i></span>${pips}`;
}

/** The star a waiting spare is for: the next one of the mod it is a spare of — the first, of a mod not yet built. */
const spareStar = (garage: Garage, id: string): 1 | 2 | 3 => {
  const held = builtOf(garage, id);
  return (held === undefined ? 1 : Math.min(3, starsOf(held.copies) + 1)) as 1 | 2 | 3;
};

/** The augments a racer chose: the hull's rule rides among them, and is said as the hull, not counted as one. */
const chosen = (augments: readonly string[]) => augments.map((id) => augmentById(id)).filter((augment) => augment.kind !== 'hull');

/** A few names as a phrase: "A", "A and B", "A, B and C". */
const listed = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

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
  news: (id: string) => string = () => '',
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
        `<${tag} class="mod part ${picked(i)}" ${mine ? `data-do="slot" data-i="${i}"` : ''} ${box};--k:var(--${part.cls})">${partFace(owned, waiting(owned.id), news(owned.id))}</${tag}>`,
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
  return `<button class="${cls}" data-do="buyxp" aria-label="Buy ${XP_BUY} experience for ${XP_COST} credits" ${garage.credits < XP_COST ? 'disabled' : ''}>+${XP_BUY} XP<b>${CREDIT} ${XP_COST}</b></button>`;
}

/** The level, how far along the next one is, and a way to buy toward it. */
function xpHtml(garage: Garage): string {
  const need = xpNeeded(garage);
  if (need === undefined) return `<span class="xp">Level ${garage.level}</span>`;
  // The level the ship is on, and how far along the next one is: the same number the strip and the shop use.
  return `<span class="xp ${garage.unlocks > 0 ? 'ready' : ''}">
    <em>Lv ${garage.level}</em><u><s style="width:${((garage.xp / need) * 100).toFixed(0)}%"></s></u><i>${garage.xp}/${need}</i>
  </span>${xpButton(garage, 'xpbuy')}`;
}

export function mountGarage(
  roots: GarageRoots,
  hooks: GarageHooks,
): { render: (season: Season) => void; clear: () => void; openShop: () => void } {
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
  /** The card in the shop last touched: the one the strip under the cards is about. */
  let touched: number | undefined;
  /** What became of each offer bought from the window that is open, by its place in it; and which deal that window is. */
  let sold = new Map<number, string>();
  let soldIn = -1;
  /** A purchase on its way through the hooks: what the garage was before it. */
  let buying: { offer: number; id: string; before: Garage } | undefined;
  /** Where what was bought in the shop went, for the garage to show when the shop is put away. */
  let arrived = new Map<string, Arrival>();

  const same = (a: Pick | undefined, b: Pick): boolean => JSON.stringify(a) === JSON.stringify(b);

  /** The shop, opened: by its button, or by the question Race asks with credits unspent. */
  function openShop(): void {
    if (season === undefined) return;
    shopOpen = true;
    seenShop = playerOf(season).garage.rolls;
    pick = undefined;
    touched = undefined;
    arrived = new Map();
    draw();
  }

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
        openShop();
        break;
      case 'settings':
        hooks.onSettings();
        break;
      case 'codex':
        hooks.onCodex(target.dataset['k']);
        break;
      case 'closeshop':
        shopOpen = false;
        touched = undefined;
        draw();
        // Said once: the next thing drawn is the garage as it simply is.
        arrived = new Map();
        break;
      case 'offer':
        // Touching a card buys nothing: it is what the strip under the cards is then about.
        touched = index;
        draw();
        break;
      case 'buy': {
        const id = garage.shop[index];
        if (id === null || id === undefined) break;
        // One tap, and it is bought. Where it went is read off the garage that comes back.
        buying = { offer: index, id, before: garage };
        hooks.onBuy(index);
        buying = undefined;
        break;
      }
      case 'hint':
        hooks.onHint(target.dataset['k'] ?? '');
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
        touched = undefined;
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
      case 'augments':
        look({ kind: 'augments' });
        break;
      case 'pass':
        hooks.onPass();
        break;
      case 'hull':
        look({ kind: 'hull' });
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
      case 'home':
        pick = undefined;
        shopOpen = false;
        routeOpen = false;
        hooks.onHome();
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
    const shape = shapeOf(now);
    const rounds = shape.rounds;
    const cutDue = cutAfter(now.round, shape);
    const nextCut = shape.cutAfter.find((round) => round > now.round);
    const pacing = now.pacing > 0;
    const solo = soloDue(now);
    // Short enough to be read whole in the bar of a phone: it wraps to a second line and is never cut.
    const note = pacing
      ? 'Warm-up against two pace ships · nothing scored'
      : solo
      ? `No points · the fastest are paid ${SOLO_PRIZE.join(' / ')}`
      : isFinal(now.round, shape)
      ? 'Final · double points'
      : cutDue
        ? `Bottom ${cutSize(now.round, shape)} are cut on this race${dashAfter(now.round, shape) ? ' · then the dash' : ''}`
        : dashAfter(now.round, shape)
          ? 'Then the dash, for a reward · nobody is cut yet'
        : nextCut === undefined
          ? ''
          : `Next cut after race ${nextCut}`;
    return `
      <div class="bar">
        <button class="full gear home" data-do="home" title="Home: your season is kept" aria-label="Home. Your season is kept: Continue picks it up here">${HOME}</button>
        ${hooks.face().canFull ? '<button class="full" data-do="full" title="Full screen, on its side" aria-label="Full screen">⛶</button>' : ''}
        <button class="full snd" data-do="sound" title="Sound on or off" aria-label="Sound on or off">♪</button>
        <div class="brand">STAR <b>RACE</b></div>
        <div class="round">${
          pacing
            ? `<b>Pacing lap ${PACING_LAPS - now.pacing + 1}</b><span>of ${PACING_LAPS}</span>`
            : solo
              ? `<b>Solo run</b><span>before race ${now.round + 1}</span>`
              : `<b>Race ${Math.min(rounds, now.round + 1)}</b><span>of ${rounds}${shape.length === 'sprint' ? ' · sprint' : ''}</span>`
        }</div>
        <div class="topnote ${cutDue && !pacing && !solo ? 'warn' : ''}">${note}</div>
        <button class="full gear" data-do="settings" title="Settings" aria-label="Settings">${GEAR}</button>
        <button class="bank ${pick?.kind === 'bank' ? 'picked' : ''}" data-do="bank" aria-label="Credits: ${me.garage.credits}. What a race pays">
          <b>${CREDIT} ${me.garage.credits}</b><span>${solo ? `up to +${SOLO_PRIZE[0]} this run` : `+${sureIncome(me.garage, pacing ? 0 : purseOf(now)) + (pacing ? (PLACE_INCOME[0] ?? 0) : 0)} ${pacing ? 'this lap' : 'next race'}`}${
            (me.garage.vault ?? 0) > 0 ? ` · vault ${me.garage.vault ?? 0}` : ''
          }</span>
        </button>
      </div>`;
  }

  /**
   * The field: one line each, in championship order, with the cut marked where it falls.
   * The player's badge is not here, though it is in every other list: a row of this rail
   * is 66 px wide on a phone, and the badge and "YOU" side by side need more than the
   * name's column has once the points are two digits — they broke onto two lines and the
   * row was cut. The badge heads the ship's own panel beside it instead.
   */
  function railHtml(now: Season): string {
    const table = standings(now);
    const alive = table.filter((racer) => !racer.out);
    const cutDue = now.pacing === 0 && cutAfter(now.round, shapeOf(now));
    const doomed = new Set(alive.slice(alive.length - cutSize(now.round, shapeOf(now))).map((racer) => racer.id));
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
        return `<button class="stat ${delta === 0 ? '' : 'moved'} ${pick?.kind === 'stat' && pick.key === key ? 'picked' : ''}" data-do="stat" data-k="${key}">
          <span class="ico">${STAT_ICON[key]}</span>
          <span class="lb">${STAT_NAME[key]}</span>
          <b>${Math.round(value)}${delta === 0 ? '' : `<em class="${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : '−'}${Math.abs(Math.round(delta))}</em>`}</b>
          <span class="track"><i style="width:${(Math.max(share, after) * 100).toFixed(1)}%" class="${delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}"></i><i style="width:${(Math.min(share, after) * 100).toFixed(1)}%"></i></span>
        </button>`;
      }).join('');
      return `${tabs}<div class="stats">${cells}</div>`;
    }
    // The size of the next step; at the top, the top.
    const goal = (level: number): number => SET_SIZES[Math.min(level, SET_SIZES.length - 1)] as number;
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
    return `${tabs}<div class="setlist">${factions}<p class="setsay">A set is a faction: one part of each type. ${listed(SET_SIZES.map(String))} pay.</p></div>`;
  }

  /** Whether what was just bought in the shop went there: said once, as the shop is put away. */
  const landed = (id: string, to: Arrival['to']): boolean => arrived.get(id)?.to === to;

  /** The bottom: the bench, and the two things there are to do. */
  function deckHtml(now: Season, garage: Garage): string {
    // Mods first, then the spares that are waiting, alike together; then what is left of the bench.
    const cells: string[] = [];
    garage.bench.forEach((owned, i) => {
      const picked = pick?.kind === 'bench' && pick.index === i ? 'picked' : '';
      cells.push(
        `<button class="cell part ${picked} ${landed(owned.id, 'bench') ? 'arrived' : ''}" data-do="bench" data-i="${i}" ${classStyle(partById(owned.id).cls)}>${partFace(owned, waitingOf(garage, owned.id), landed(owned.id, 'bench') ? newsOf(arrived.get(owned.id)) : '')}</button>`,
      );
    });
    garage.loose.forEach((id, i) => {
      const picked = pick?.kind === 'loose' && pick.index === i ? 'picked' : '';
      cells.push(
        `<button class="cell part loose ${picked} ${landed(id, 'wait') && garage.loose.lastIndexOf(id) === i ? 'arrived' : ''}" data-do="loose" data-i="${i}" ${classStyle(partById(id).cls)} aria-label="${partById(id).name}: spare ${waitingOf(garage, id)} of ${KIT}">${looseFace(id, waitingOf(garage, id), spareStar(garage, id))}${landed(id, 'wait') && garage.loose.lastIndexOf(id) === i ? newsOf(arrived.get(id)) : ''}</button>`,
      );
    });
    for (let i = cells.length; i < garage.benchSlots; i += 1) {
      cells.push(
        `<button class="cell empty ${pick?.kind === 'slot' ? 'drop' : ''}" data-do="bench" data-i="${i}" aria-label="${pick?.kind === 'slot' ? 'Empty bench place: move the part here' : 'Empty bench place'}"></button>`,
      );
    }
    // One more place, where the next would go: free with a level, or for credits.
    const place = benchPrice(garage);
    if (place !== undefined) {
      cells.push(
        garage.unlocks > 0
          ? '<button class="cell more ready" data-do="unlock" data-k="bench"><span>+</span><b>Level up</b></button>'
          : `<button class="cell more" data-do="buybench" aria-label="Buy a bench place for ${place} credits" ${place > garage.credits ? 'disabled' : ''}><span>+</span><b>${CREDIT} ${place}</b></button>`,
      );
    }
    for (let i = cells.length; i < BENCH_MOST; i += 1) cells.push('<span class="cell locked"></span>');
    const offers = garage.shop.filter((id) => id !== null).length;
    const fresh = garage.rolls !== seenShop && offers > 0;
    return `
      <div class="benchbox">
        <div class="benchhead">Bench<em>${KIT} spares add a star</em></div>
        <div class="bench">${cells.join('')}</div>
      </div>
      <div class="acts">
        <button class="shopbtn ${fresh ? 'fresh' : ''}" data-do="openshop">Shop<em>${fresh ? `${offers} new` : `${offers} left`}</em></button>
        <button class="shopbtn routebtn ${redealt(now, garage) ? 'fresh' : ''}" data-do="openroute">Route<em>${
          soloDue(now)
            ? 'the strip · no forks'
            : redealt(now, garage) && garageStats(garage).nav > 0
              ? 'new forks · choose'
              : routeLine(circuitOf(now), garageStats(garage), garage, shapeOf(now))
        }</em></button>
        <button class="go" data-do="race">${now.pacing > 0 ? 'Pacing lap' : soloDue(now) ? 'Solo run' : isFinal(now.round, shapeOf(now)) ? 'Race the final' : 'Race'}</button>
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
        : `${copiesToNext(owned.copies)} spares make it ${'★'.repeat(star + 1)}${waiting > 0 ? ` — ${waiting} of ${KIT} on the bench` : ''}: ${factsOf(part, (star + 1) as 2 | 3).join(' · ')}`;
    const room = garage.parts.length < garage.slots;
    // Its spares are spares of it, and go when it does: the button says so, and its price is the price of all of them.
    const gone = waiting === 0 ? '' : `and ${waiting === 1 ? 'its spare' : `${waiting} spares`}`;
    const move =
      where === 'ship'
        ? benchUsed(garage) >= garage.benchSlots
          ? // Nowhere to put it down: the button says why it is dead, as Fit does.
            `<button class="act quiet" data-do="stow" data-i="${index}" disabled><small>Bench is full</small></button>`
          : `<button class="act quiet" data-do="stow" data-i="${index}">To bench</button>`
        : `<button class="act" data-do="fit" data-i="${index}" ${room ? '' : 'disabled'}>${room ? 'Fit' : '<small>Tap a slot to swap</small>'}</button>`;
    return `<div class="info" ${classStyle(part.cls)}>
        <b>${part.name} ${'★'.repeat(star)}</b><span class="cls">${tiesOf(part)}${where === 'bench' ? '<i class="off">on the bench — not racing</i>' : ''}</span>
        <p class="facts">${factsOf(part, star).join(' · ')}</p><p class="dim">${next}</p>
      </div>
      ${move}
      <button class="act sell" data-do="sell" data-k="${where}" data-i="${index}" aria-label="Sell ${part.name}${gone === '' ? '' : ` ${gone}`} for ${sellsFor(garage, owned)} credits">Sell<b>+${CREDIT} ${sellsFor(garage, owned)}</b>${gone === '' ? '' : `<small>${gone}</small>`}</button>`;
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
    // Nothing is being looked at. The strip is not a place for standing text —
    // it took a quarter of the ship's room to say things the Route sheet says
    // better — so it is simply not there, unless there is one thing to say once.
    if (pick === undefined) {
      const hint = hooks.face().hint;
      if (hint === undefined) return '';
      return `<div class="info hint"><p>${hint.text}</p></div>
        <button class="act quiet" data-do="hint" data-k="${hint.id}">Got it</button>`;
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
        const star = spareStar(garage, id);
        const where = held === undefined ? undefined : garage.parts.some((owned) => owned.id === id) ? 'on your ship' : 'on your bench';
        return `<div class="info" ${classStyle(part.cls)}>
            <b>${part.name} · spare</b><span class="cls">${tiesOf(part)}<i class="off">${alike} of ${KIT}</i></span>
            <p class="facts">${KIT} spares make ${where === undefined ? 'it' : `the one ${where}`} ${'★'.repeat(star)}: ${factsOf(part, star).join(' · ')}</p>
            <p class="dim">Does nothing while it waits, and holds a bench place. ${KIT - alike} more to find.</p>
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
        const lines = setSteps(faction)
          .map((step, i) => `<span class="${(league?.level ?? 0) > i ? 'got' : ''}">${step.size} parts: ${step.text}</span>`)
          .join('');
        return `<div class="info"><b><i class="fi">${FACTION_ICON[faction]}</i>${FACTION_NAME[faction]}</b><span class="cls">Faction · ${FACTION_ROLE[faction]}</span>
          <p class="bonus">${lines}</p></div>`;
      }
      case 'hull': {
        const hull = hullFrom(garage.augments);
        const held = handicapLine(now.league);
        // The season: its three contracts first — what can still be changed — and then the hull and the league it was started on.
        const contracts = hooks.face().contracts ?? [];
        if (contracts.length > 0) {
          return contractsStrip(
            contracts,
            now.league,
            `<p class="dim"><b class="inl">${hull === undefined ? 'Your ship' : `${HULL_NAME[hull]} hull`}</b> ${hull === undefined ? '' : hullText(hull)} <b class="inl">${LEAGUES[now.league].name} league</b> ${leagueLine(now.league)}${held === '' ? '' : ` ${held}`}</p>`,
          );
        }
        return `<div class="info"><b>${hull === undefined ? 'Your ship' : `${HULL_NAME[hull]} hull`}</b><span class="cls">${
          hull === undefined ? '' : `${HULL_TRAITS[hull].name} · `
        }chosen for the season</span>
          ${hull === undefined ? '' : `<p>${hullText(hull)}</p>`}
          <p class="dim"><b class="inl">${LEAGUES[now.league].name} league</b> ${leagueLine(now.league)}${held === '' ? '' : ` ${held}`}</p></div>`;
      }
      case 'augments': {
        const lines = chosen(garage.augments)
          .map((augment) => `<span><b class="inl">✦ ${augment.name}</b> ${augmentText(augment)}</span>`)
          .join('');
        return `<div class="info"><b>Augments</b><span class="cls">Yours for the season</span>
          <p class="bonus">${lines}</p></div>`;
      }
      case 'bank': {
        const prizes = PLACE_INCOME.filter((n) => n > 0).join(' / ');
        const ship = garageStats(garage);
        const cap = ship.uncapped ? Infinity : INTEREST_MOST + perksOf(garage.augments).interest;
        const toNext = INTEREST_PER - (garage.credits % INTEREST_PER);
        const interest = Math.min(cap, Math.floor(garage.credits / INTEREST_PER));
        // A Vault set: what is locked away, when it comes back, and what it comes back as.
        const opens = shapeOf(now).stageEnd.find((end) => end > now.round);
        const vault =
          (garage.vault ?? 0) > 0 || ship.bank > 0
            ? `<p>Vault: <b class="inl">${CREDIT} ${garage.vault ?? 0}</b> locked${ship.bank > 0 && opens !== undefined ? `, +${ship.bank} a race` : ''}; ${
                opens === undefined ? 'it takes nothing in the final stage.' : `opens after race ${opens} at ×${ship.bankBack}, if you are still in.`
              }</p>`
            : '';
        // With a vault to say as well, the aside about winning gives way and the vault comes before the interest:
        // on a phone 320 px tall the strip has four lines before it scrolls, and the vault is the Vault ship's own.
        return `<div class="info"><b>Credits</b>
          <p>Every race pays ${CREDIT} ${BASE_INCOME}${purseOf(now) > 0 ? ` and a sprint's purse of ${purseOf(now)}` : ''}, plus ${prizes} for the top ${PLACE_INCOME.filter((n) => n > 0).length}.${vault === '' ? ' Winning is worth points, not much money.' : ''}</p>${vault}
          <p>Interest: +1 for every ${INTEREST_PER} held when the race starts${ship.uncapped ? ', with no cap' : `, up to +${cap}`}. You get <b class="inl">+${interest}</b>${interest < cap ? ` — ${toNext} more for +${interest + 1}` : ' — the most there is'}.</p></div>`;
      }
      case 'racer': {
        const id = pick.id;
        const racer = now.racers.find((r) => r.id === id);
        if (racer === undefined) return '';
        const livery = lookOf(racer.id);
        const stats = garageStats(racer.garage);
        const style = racer.style === undefined ? '' : STYLES[racer.style].label;
        const augments = chosen(racer.garage.augments).map((augment) => `✦ ${augment.name}`).join(' · ');
        // Who it is: the hull it flies and that hull's rule, the parts it is known by, and its way with money.
        const hull = hullFrom(racer.garage.augments);
        const persona = racer.style === undefined ? undefined : personaOf(racer.style);
        const known =
          persona === undefined
            ? ''
            : `${isWild(racer.id) ? 'A different house every season: this one, ' + style + '. ' : ''}${persona.signature.length === 0 ? '' : `Known for ${listed(persona.signature)}. `}${persona.money}${persona.bold ? '. Will race you for a dash reward' : ''}.`;
        return `<div class="info" style="--k:${cssOf(livery.primary)}">
          <b>${racer.name}</b><span class="cls">${livery.team} · ${style}${hull === undefined ? '' : ` · ${HULL_NAME[hull]} hull`}${racer.out ? ' · out' : ''}</span>
          <p class="facts">Speed ${Math.round(stats.speed)} · Accel ${Math.round(stats.accel)} · Grip ${Math.round(stats.grip)} · Hull ${Math.round(stats.hull)} · Shield ${Math.round(stats.shield)} · Reactor ${Math.round(stats.reactor)}</p>
          ${known === '' ? '' : `<p class="who">${known}</p>`}
          ${hull === undefined && augments === '' ? '' : `<p class="dim">${[hull === undefined ? '' : `${HULL_NAME[hull]}: ${hullText(hull)}`, augments].filter((line) => line !== '').join(' · ')}</p>`}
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
      const off = garage.parts[index];
      // Off the ship is onto the bench, where it still counts toward its set with Reserves.
      preview = statsOf(garage.parts.filter((_, i) => i !== index), garage.augments, off === undefined ? garage.bench : [...garage.bench, off]);
    } else if (pick?.kind === 'bench') {
      const from = pick.index;
      const owned = garage.bench[from];
      if (owned !== undefined && garage.parts.length < garage.slots) {
        preview = statsOf([...garage.parts, owned], garage.augments, garage.bench.filter((_, i) => i !== from));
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
    // The augments are one button, not a row of chips: a row of them lay over the
    // ship's modules and took the taps meant for the parts underneath.
    const held = chosen(shown.garage.augments).length;
    // What the ship was started with, said quietly: the hull it is built on and the league it is flown in.
    const hull = hullFrom(shown.garage.augments);
    // The season's contracts ride on the same button, under the hull and the league that are the rest of what the season
    // is: how many are done, and a bar for how far each has got. The strip says what they are. The garage's top bar has
    // no room for a chip at 667 px, and the corners beside the nose are full when the strip is open on a short phone.
    const rows = mine ? (hooks.face().contracts ?? []) : [];
    const doneCount = rows.filter((row) => row.progress.done).length;
    const pacts =
      rows.length === 0
        ? ''
        : `<span class="hb-pacts"><em>Contracts ${doneCount}/${rows.length}</em><span class="hb-bars">${rows
            .map((row) => `<u class="${row.progress.done ? 'done' : ''}" style="--fill:${((row.progress.have / Math.max(1, row.progress.need)) * 100).toFixed(0)}%"></u>`)
            .join('')}</span></span>`;
    const title = mine
      ? `<button class="hullbtn ${pick?.kind === 'hull' ? 'picked' : ''}" data-do="hull" aria-label="Your ship${hull === undefined ? '' : `: ${HULL_NAME[hull]} hull`}, ${LEAGUES[season.league].name} league${
          rows.length === 0 ? '' : `, contracts ${doneCount} of ${rows.length} done`
        }. What they are"><b><span class="num plate-${livery.plate ?? 'slant'}">${livery.number}</span>${badgeOf(shown.id)}Your ship</b><i>${hull === undefined ? '' : `${HULL_NAME[hull]} · `}${LEAGUES[season.league].name}</i>${pacts}</button>`
      : `<b>${shown.name}</b>${hull === undefined ? '' : `<span>${HULL_NAME[hull]} hull</span>`}`;
    const augments =
      held === 0
        ? ''
        : mine
          ? `<button class="aug ${pick?.kind === 'augments' ? 'picked' : ''}" data-do="augments" aria-label="Your augments: ${held}">✦ ${held}<b>${held === 1 ? 'augment' : 'augments'}</b></button>`
          : `<span class="aug">✦ ${held}<b>${held === 1 ? 'augment' : 'augments'}</b></span>`;
    const diagram = shipHtml(
      shown.garage.parts,
      shown.garage.slots,
      mine && garage.slots < MOST_SLOTS
        ? { ready: garage.unlocks > 0, text: `${garage.xp}/${xpNeeded(garage) ?? 0} XP` }
        : undefined,
      tall,
      (slot) =>
        (mine && ((slot >= 0 && pick?.kind === 'slot' && pick.index === slot) || (slot < 0 && pick?.kind === 'addslot'))
          ? 'picked'
          : mine && pick?.kind === 'bench' && slot >= 0
            ? 'drop'
            : '') + (mine && slot >= 0 && landed(garage.parts[slot]?.id ?? '', 'ship') ? ' arrived' : ''),
      mine,
      cssOf(livery.primary),
      (id) => (mine ? waitingOf(garage, id) : undefined),
      (id) => (mine && landed(id, 'ship') ? newsOf(arrived.get(id)) : ''),
    );

    top.innerHTML = topHtml(season, me);
    side.innerHTML = sideHtml(mine ? stats : garageStats(shown.garage), mine ? preview : undefined, shown.garage);
    rail.innerHTML = railHtml(season);
    const said = inspectHtml(season, me);
    over.innerHTML = `
      <div class="shipbox">${diagram}
        <div class="shiphead" style="--c:${cssOf(livery.primary)}">
          ${title}
          <span>${shown.garage.parts.length}/${shown.garage.slots} slots</span>
          ${mine ? xpHtml(garage) : ''}
          ${augments}
        </div>
      </div>
      ${said === '' ? '' : `<div class="inspect${said.includes('class="gp-list"') ? ' pacts' : ''}">${said}</div>`}`;
    deck.innerHTML = deckHtml(season, garage);
    shop.classList.toggle('on', shopOpen);
    shop.innerHTML = shopOpen ? shopHtml(garage, stats, { touched, sold }) : '';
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
    openShop,
    render(next) {
      season = next;
      // A pick that no longer points at anything is dropped rather than left dangling.
      const garage = playerOf(next).garage;
      if (pick?.kind === 'slot' && garage.parts[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'bench' && garage.bench[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'loose' && garage.loose[pick.index] === undefined) pick = undefined;
      if (pick?.kind === 'addslot' && (xpNeeded(garage) === undefined || garage.unlocks > 0)) pick = undefined;
      // A window dealt since the last one was drawn has had nothing bought from it.
      if (garage.rolls !== soldIn) {
        sold = new Map();
        soldIn = garage.rolls;
      }
      // Something was bought on the way here: where it went is said where its card was, and on the ship when the shop shuts.
      if (buying !== undefined) {
        const how = arrivalOf(buying.before, garage, buying.id);
        if (how !== undefined) {
          sold.set(buying.offer, arrivalText(buying.id, how));
          arrived.set(buying.id, how);
        }
      }
      draw();
    },
    clear() {
      rehearsal = undefined;
      pick = undefined;
      touched = undefined;
      arrived = new Map();
      shopOpen = false;
      routeOpen = false;
      for (const root of all) root.innerHTML = '';
      shop.classList.remove('on');
      route.classList.remove('on');
    },
  };
}
