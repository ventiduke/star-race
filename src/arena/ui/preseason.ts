// Before a season: the one screen a season starts from.
//
// Four things are chosen on it and one button starts. Three of them change
// play and are kept for the whole season — the **hull** the ship is built on,
// the **league** it is flown in and its **length**, a full season or a sprint
// — and the fourth changes nothing but what
// the ship looks like: paint and trim, pattern and finish, a badge, and the
// number and how it is lettered. The ship stands in the middle wearing all of
// it, turning: on the 3D stage when that has arrived, and as a drawing until
// then and wherever there is no WebGL, so the screen works from the first
// frame.
//
// **Nothing that decides anything is behind a tap.** Every hull has its rule
// on it and every league what its rivals do, all three at once, side by side.
// The looks are five small groups, one open at a time, and each group's tab
// shows what is worn — so the whole look can be read off the tabs and off the
// ship without opening anything. A thing that has to be earned is shown,
// padlocked, with the tier that gives it, and cannot be put on — but a tap on it
// puts it on the ship in the middle as a **preview**, said beside the ship with
// its padlock and the tier that gives it, until a tap on something owned or
// _Back to yours_. A preview is never kept, never raced, never on the ship
// anywhere else.
//
// **It is also the home screen**: every load opens on it. With a season in
// progress the button that moves on is _Continue_, saying where the season
// stands, and _New season_ sits at the top left; the hull, league and length
// pickers are lit with the season's own, and picking another makes them the
// next season's — the big button then says _New season_ and _Continue_ moves to
// the top left. New season over a season in progress asks first (the shell's
// sheet, `giveUpSheet`).
//
// This file is the screen as data in and HTML out (`preseasonHtml`), and the
// few lines that listen to it (`mountPreseason`). It keeps nothing but which
// group is open: what is chosen lives in the profile, and the shell hands it
// in again after every change.

import { cssOf, lookOf } from '../../render3d/livery';
import type { SeasonChoice } from '../app/profile';
import type { Home } from '../app/run';
import {
  DEFAULT_LOOK,
  EMBLEM_BOX,
  KIND_NAME,
  idOf,
  itemOf,
  itemsOf,
  liveryOf,
  TITLES,
  stepNumber,
  trimShows,
  type Item,
  type Kind,
  type Look,
  type PatternKey,
  type Reward,
} from '../meta/cosmetics';
import { PASS } from '../meta/numbers';
import type { PassState } from '../meta/pass';
import type { Unlocks } from '../meta/profile';
import { leagueTimes } from '../meta/renown';
import { LEAGUE_IDS } from '../sim/brain';
import { HULL_IDS, HULL_NAME, type HullId } from '../sim/hulls';
import { RIVALS, type Rival } from '../sim/season';
import { hullText } from '../sim/describe';
import { HULL_TRAITS, LEAGUES, SEASON_LENGTHS, SEASON_SHAPES, type SeasonLength } from '../sim/tuning';
import { leagueFacts, leagueLine, placeWords, seasonWords, whereWords } from './setup';
import { GEAR } from './icons';

// ---------------------------------------------------------------------------
// Pictures. Drawn here, like every other picture in the game: nothing is loaded.
// ---------------------------------------------------------------------------

/** The box every hull is drawn in, nose to the right, seen from above. */
const SHIP = { w: 120, h: 80 } as const;

/**
 * The three hulls from above, as the pack camera sees them: the winged one,
 * the sphere in its ring, the twin hull. One path each, non-zero winding, so
 * the same data is an icon on a card and the outline the drawn ship is cut to.
 */
export const HULL_SHAPE: Readonly<Record<HullId, string>> = {
  needle: 'M117 40L86 33L62 30L42 7H25L35 31L17 33L9 21H3L8 40L3 59H9L17 47L35 49L25 73H42L62 50L86 47Z',
  lantern:
    'M26 40A34 34 0 1 1 94 40A34 34 0 1 1 26 40ZM33 40A27 27 0 1 0 87 40A27 27 0 1 0 33 40Z' +
    'M41 40A19 19 0 1 1 79 40A19 19 0 1 1 41 40ZM56 8H64V72H56ZM92 36L104 40L92 44Z',
  anvil: 'M9 13H86L113 21L86 29H66V51H86L113 59L86 67H9V51H34V29H9Z',
};

export const hullIcon = (hull: HullId): string =>
  `<svg class="ps-hi" viewBox="0 0 ${SHIP.w} ${SHIP.h}" aria-hidden="true"><path d="${HULL_SHAPE[hull]}"/></svg>`;

const LOCK =
  '<svg class="ps-lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1.500v11h-13V10zm2.500 0h5V8a2.500 2.500 0 0 0-5 0z"/></svg>';

/**
 * How each finish takes the light, as a wash laid over whatever colour is under it. Defined once on the screen, by id —
 * and once on any sheet that pictures a hull without this screen under it (`ui/pass.ts`): the same ids, the same washes.
 */
export const SHEENS = `<svg class="ps-defs" width="0" height="0" aria-hidden="true"><defs>
  <linearGradient id="ps-sheen-satin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.26"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.18"/></linearGradient>
  <linearGradient id="ps-sheen-matte" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.1"/><stop offset="1" stop-color="#000" stop-opacity="0.14"/></linearGradient>
  <linearGradient id="ps-sheen-gloss" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.1"/><stop offset="0.2" stop-color="#fff" stop-opacity="0.72"/><stop offset="0.32" stop-color="#fff" stop-opacity="0.05"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/></linearGradient>
  <linearGradient id="ps-sheen-metal" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.6"/><stop offset="0.28" stop-color="#000" stop-opacity="0.32"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.5"/><stop offset="0.72" stop-color="#000" stop-opacity="0.38"/><stop offset="1" stop-color="#fff" stop-opacity="0.22"/></linearGradient>
</defs></svg>`;

const r1 = (value: number): string => String(Math.round(value * 10) / 10);

/**
 * How a pattern lays the trim over the paint, as shapes in a box `w` by `h`
 * with the nose to the right — the same five ways `render3d/ships.ts` paints a
 * hull (`coatOf`): a stripe down the middle, one side, two bars swept back
 * from the centre line, a band across behind the middle; nothing for solid.
 * `twin` is the Anvil, whose stripe runs down each of its two hulls.
 */
function coatShapes(pattern: PatternKey, w: number, h: number, twin = false): string {
  switch (pattern) {
    case 'stripe':
      return twin
        ? `<rect y="${r1(h * 0.225)}" width="${w}" height="${r1(h * 0.075)}"/><rect y="${r1(h * 0.7)}" width="${w}" height="${r1(h * 0.075)}"/>`
        : `<rect y="${r1(h * 0.43)}" width="${w}" height="${r1(h * 0.14)}"/>`;
    case 'split':
      return `<rect y="${r1(h / 2)}" width="${w}" height="${r1(h / 2)}"/>`;
    case 'chevron': {
      const back = h * 0.3;
      const thick = w * 0.085;
      const bar = (nose: number): string =>
        `<path d="M${r1(nose)} ${r1(h / 2)}L${r1(nose - back)} 0H${r1(nose - back - thick)}L${r1(nose - thick)} ${r1(h / 2)}L${r1(nose - back - thick)} ${h}H${r1(nose - back)}Z"/>`;
      return bar(w * 0.66) + bar(w * 0.44);
    }
    case 'band':
      return `<rect x="${r1(w * 0.3)}" width="${r1(w * 0.13)}" height="${h}"/>`;
    default:
      return '';
  }
}

/** A small panel of the hull's coat: this paint, this trim laid on it this way, taking the light this way. */
export function coatSwatch(paint: string, trim: string, pattern: PatternKey, finish: string): string {
  const w = 36;
  const h = 24;
  return `<svg class="ps-coat" viewBox="0 0 ${w} ${h}" aria-hidden="true"><rect width="${w}" height="${h}" fill="${paint}"/><g fill="${trim}">${coatShapes(pattern, w, h)}</g><rect width="${w}" height="${h}" fill="url(#ps-sheen-${finish})"/></svg>`;
}

/** A badge, as a picture the colour of the words round it. Nothing for "no badge" but a struck circle. */
export function badgeSvg(path: string, cls = 'ps-badge'): string {
  return path === ''
    ? `<svg class="${cls} none" viewBox="0 0 ${EMBLEM_BOX} ${EMBLEM_BOX}" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.300 17.700L17.700 6.300" stroke="currentColor" stroke-width="2"/></svg>`
    : `<svg class="${cls}" viewBox="0 0 ${EMBLEM_BOX} ${EMBLEM_BOX}" aria-hidden="true"><path d="${path}"/></svg>`;
}

/** Where on each hull's drawing its number and its badge go: a middle and a size. */
const DECALS: Readonly<Record<HullId, { number: readonly [number, number, number]; badge: readonly [number, number, number] }>> = {
  needle: { number: [38, 44.5, 13], badge: [80, 34.5, 11] },
  lantern: { number: [60, 50, 14], badge: [54.5, 23.5, 11] },
  anvil: { number: [30, 25.500, 12], badge: [72, 53.500, 11] },
};

/**
 * The player's ship as a drawing, from above: the hull that is chosen, in the
 * paint, with the trim laid on it by the pattern, the finish's light on it,
 * its badge and its number. What stands in the middle of the screen until the
 * 3D turntable has arrived — and for good, where there is no WebGL. `cut` is the id of
 * its clip: one of its own for every drawing on a page that has more than one.
 */
export function flatShip(hull: HullId, look: Look, cut = `ps-cut-${hull}`): string {
  const livery = liveryOf(look);
  const shape = HULL_SHAPE[hull];
  const { number, badge } = DECALS[hull];
  const ink = cssOf(livery.ink);
  const lettered =
    look.plate === 'outline'
      ? `fill="none" stroke="${ink}" stroke-width="0.9"`
      : `fill="${ink}"${look.plate === 'slant' ? ' font-style="italic"' : ''}`;
  const mark =
    livery.mark === ''
      ? ''
      : `<g transform="translate(${badge[0]} ${badge[1]}) scale(${(badge[2] / EMBLEM_BOX).toFixed(3)})" fill="${ink}"><path d="${livery.mark}"/></g>`;
  return `<svg class="ps-flat" viewBox="0 0 ${SHIP.w} ${SHIP.h}" role="img" aria-label="Your ship: ${HULL_NAME[hull]}, number ${look.number}">
    <defs><clipPath id="${cut}"><path d="${shape}"/></clipPath></defs>
    <g clip-path="url(#${cut})">
      <rect width="${SHIP.w}" height="${SHIP.h}" fill="${cssOf(livery.primary)}"/>
      <g fill="${cssOf(livery.accent)}">${coatShapes(look.pattern, SHIP.w, SHIP.h, hull === 'anvil')}</g>
      <rect width="${SHIP.w}" height="${SHIP.h}" fill="url(#ps-sheen-${look.finish})"/>
    </g>
    <path class="edge" d="${shape}"/>
    ${mark}
    <text x="${number[0]}" y="${number[1]}" font-size="${number[2]}" text-anchor="middle" ${lettered}>${look.number}</text>
  </svg>`;
}

// ---------------------------------------------------------------------------
// The screen
// ---------------------------------------------------------------------------

/**
 * The five groups the looks are offered in. Each holds one kind of thing, or
 * two that go together: the coat is how the trim is laid on and how the paint
 * takes the light; the number is the number and how it is lettered.
 */
export const LOOK_TABS = ['paint', 'trim', 'coat', 'badge', 'number'] as const;
export type LookTab = (typeof LOOK_TABS)[number];
const TAB_NAME: Readonly<Record<LookTab, string>> = { paint: 'Paint', trim: 'Trim', coat: 'Coat', badge: 'Badge', number: 'Number' };

/** Everything the screen shows that is not its own: handed in by the shell, again after every change. */
export interface PreFace {
  /** The hull and the league picked so far. */
  readonly choice: SeasonChoice;
  /** What the ship wears. */
  readonly look: Look;
  /** What may be worn, and how the rest is earned. */
  readonly unlocks: Unlocks;
  /** Where the pass stands, and the next thing it gives. */
  readonly pass: PassState;
  readonly next?: Reward | undefined;
  /** Whether the 3D turntable is on the screen: the drawing steps aside for it. */
  readonly staged: boolean;
  /** The nine on the grid of the season the big button begins or continues: dealt from the roster by its seed (`fieldOf`). */
  readonly rivals: readonly Rival[];
  /** A season in progress, while this is the home screen: where it stands, for Continue. Nothing with none. */
  readonly running?: Home | undefined;
  /** A thing not owned, put on the ship in the middle to be looked at (`paint:bronze`): never worn, never raced. */
  readonly preview?: string | undefined;
}

/** What the screen itself remembers: the group that is open. */
export interface PreState {
  readonly tab: LookTab;
}

/** What each length of season is called on the screen. */
export const LENGTH_NAME: Readonly<Record<SeasonLength, string>> = { full: 'Full', sprint: 'Sprint' };

/** The numbers the rivals fly under — every rival of the roster, on the grid this season or not: the player's steps past them. */
export const takenNumbers = (): readonly string[] => RIVALS.map((rival) => lookOf(rival.id).number);

/** "Bronze paint", "Spark badge": a thing in the catalogue as a few words. */
export const rewardName = (item: Item): string => (item.kind === 'emblem' && item.key === 'none' ? item.name : `${item.name} ${KIND_NAME[item.kind].toLowerCase()}`);

const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * What a preview puts on the ship, and what it had to lay on with it to be seen: a trim over a solid coat is not on the
 * ship at all, so it is shown with the stripe everyone owns; a pattern lays on a trim too near its paint to be told from
 * it, so it is shown with a free trim that can be. A preview that changed nothing on the ship would show nothing.
 */
function peekOf(look: Look, item: Item): { readonly look: Look; readonly note: string } {
  const on = { ...look, [item.kind]: item.key } as Look;
  if (item.kind === 'trim' && look.pattern === 'solid') return { look: { ...on, pattern: DEFAULT_LOOK.pattern }, note: 'striped' };
  if (item.kind === 'pattern' && item.key !== 'solid' && !trimShows(look.paint, look.trim)) {
    const seen = itemsOf('trim').find((trim) => trim.free && trimShows(look.paint, trim.key as Look['trim']));
    if (seen !== undefined) return { look: { ...on, trim: seen.key as Look['trim'] }, note: `${seen.name.toLowerCase()} trim` };
  }
  return { look: on, note: '' };
}

/** The look with the thing being previewed put on it: what the ship in the middle shows. The look itself, with none. */
export function lookShown(look: Look, preview: string | undefined): Look {
  const item = preview === undefined ? undefined : itemOf(preview);
  return item === undefined || item.kind === 'title' ? look : peekOf(look, item).look;
}

/**
 * One thing that can be worn, as a button: its picture, and a padlock and the tier that gives it while it is not owned.
 * A thing not owned is still a button: a tap previews it on the ship (`peek`, while it is).
 */
function swatch(item: Item, face: PreFace, inner: string): string {
  const on = (face.look as unknown as Record<string, string>)[item.kind] === item.key;
  const locked = !face.unlocks.has(item.id);
  const peek = locked && face.preview === item.id;
  const hint = face.unlocks.hint(item.id);
  return `<button class="sw sw-${item.kind}${on ? ' on' : ''}${locked ? ' locked' : ''}${peek ? ' peek' : ''}" data-do="look" data-k="${item.id}" aria-pressed="${on}" aria-label="${esc(rewardName(item))}${locked ? `, locked: ${esc(hint)}. ${peek ? 'Previewed on your ship' : 'Tap to preview it on your ship'}` : ''}">${inner}${locked ? `<span class="lk">${LOCK}<i>${esc(hint)}</i></span>` : ''}</button>`;
}

/** The heading of one kind of thing: what it is, and the name of the one that is worn — or of the one previewed, padlocked. */
function kindHead(kind: Kind, face: PreFace, note = ''): string {
  const worn = itemOf(idOf(kind, (face.look as unknown as Record<string, string>)[kind] ?? ''));
  const peek = face.preview === undefined ? undefined : itemOf(face.preview);
  const say =
    peek !== undefined && peek.kind === kind
      ? `<b class="pv">${LOCK}${esc(peek.name)}</b><i>${['preview', peekOf(face.look, peek).note].filter((part) => part !== '').join(', ')}</i>`
      : `<b>${esc(worn?.name ?? '')}</b>${note === '' ? '' : `<i>${esc(note)}</i>`}`;
  return `<h4 class="ps-kind" data-kind="${kind}"><span>${KIND_NAME[kind]}</span>${say}</h4>`;
}

/**
 * A thing not owned, on the ship as a preview: said beside the ship — its name, a padlock, what unlocks it — with the
 * plain way back to what is worn.
 */
function peekHtml(face: PreFace): string {
  const item = face.preview === undefined ? undefined : itemOf(face.preview);
  if (item === undefined) return '';
  const hint = face.unlocks.hint(item.id);
  const how = hint === '' ? 'Not yours yet' : `${hint} of the pass`;
  return `<div class="ps-peek" role="status" aria-label="Preview: ${esc(rewardName(item))}, locked. ${esc(how)}.">
      <span class="pk-t">${LOCK}<b>${esc(rewardName(item))}</b><i>${esc(how)}</i></span>
      <button class="pk-back" data-do="unpreview">Back to yours</button>
    </div>`;
}

/**
 * Things to choose from, in rows: `rows` of them on a short screen and `tall`
 * on one with the height for it. It slides sideways when there are more than fit.
 */
const strip = (kind: Kind, things: readonly string[], rows = 1, tall = rows): string =>
  `<div class="ps-strip" data-grid="${kind}" style="--cs:${Math.ceil(things.length / rows)};--ct:${Math.ceil(things.length / tall)}">${things.join('')}</div>`;

const chip = (face: PreFace) => (item: Item): string => swatch(item, face, `<span class="chip" style="background:${cssOf(item.colour ?? 0)}"></span>`);

function paintPanel(face: PreFace): string {
  return `${kindHead('paint', face)}${strip('paint', itemsOf('paint').map(chip(face)), 2, 3)}
    <p class="ps-say">No rival flies any of these colours.</p>`;
}

function trimPanel(face: PreFace): string {
  const { look } = face;
  // A trim is laid on by the pattern: with none it is not on the hull, and one too near its paint cannot be told from it.
  const note = look.pattern === 'solid' ? 'shows with a pattern' : trimShows(look.paint, look.trim) ? '' : 'too near this paint to see';
  return `${kindHead('trim', face, note)}${strip('trim', itemsOf('trim').map(chip(face)))}
    <p class="ps-say one">The pattern lays it over the paint.</p>`;
}

function coatPanel(face: PreFace): string {
  const livery = liveryOf(face.look);
  const paint = cssOf(livery.primary);
  const trim = cssOf(livery.accent);
  const patterns = itemsOf('pattern').map((item) => swatch(item, face, coatSwatch(paint, trim, item.key as PatternKey, face.look.finish)));
  const finishes = itemsOf('finish').map((item) => swatch(item, face, coatSwatch(paint, trim, 'solid', item.key)));
  return `${kindHead('pattern', face)}${strip('pattern', patterns)}
    ${kindHead('finish', face)}${strip('finish', finishes)}`;
}

function badgePanel(face: PreFace): string {
  const badges = itemsOf('emblem').map((item) => swatch(item, face, badgeSvg(item.path ?? '')));
  return `${kindHead('emblem', face)}${strip('emblem', badges, 2, 3)}
    <p class="ps-say">On the hull, and beside your name.</p>`;
}

function numberPanel(face: PreFace): string {
  const { look } = face;
  const plates = itemsOf('plate').map((item) => swatch(item, face, `<b class="num plate-${item.key}">${look.number}</b>`));
  const step = (by: number, label: string, text: string): string =>
    `<button class="ps-step" data-do="number" data-k="${by}" aria-label="${label}">${text}</button>`;
  return `${kindHead('plate', face)}${strip('plate', plates)}
    <h4 class="ps-kind" data-kind="number"><span>Number</span><i>no rival flies it</i></h4>
    <div class="ps-stepper">${step(-10, 'Ten lower', '−10')}${step(-1, 'One lower', '−')}<b class="num plate-${look.plate}" aria-live="polite">${look.number}</b>${step(1, 'One higher', '+')}${step(10, 'Ten higher', '+10')}</div>`;
}

/** What a tab shows of what is worn in its group: the whole look can be read off the four of them. */
function tabFace(tab: LookTab, face: PreFace): string {
  const { look } = face;
  const livery = liveryOf(look);
  const paint = cssOf(livery.primary);
  const trim = cssOf(livery.accent);
  switch (tab) {
    case 'paint':
      return `<span class="tw dab" style="background:${paint}"></span>`;
    case 'trim':
      return `<span class="tw dab" style="background:${trim}"></span>`;
    case 'coat':
      return `<span class="tw">${coatSwatch(paint, trim, look.pattern, look.finish)}</span>`;
    case 'badge':
      return `<span class="tw">${badgeSvg(livery.mark)}</span>`;
    default:
      return `<span class="tw"><b class="num plate-${look.plate}">${look.number}</b></span>`;
  }
}

/** The season's nine rivals, by the hull each flies: who will be on the grid. */
function gridHtml(rivals: readonly Rival[]): string {
  const groups = HULL_IDS.map((hull) => {
    const on = rivals.filter((rival) => rival.hull === hull);
    const tags = on
      .map((rival) => {
        const look = lookOf(rival.id);
        return `<i style="--c:${cssOf(look.primary)}" title="${esc(rival.name)}">${look.tag}</i>`;
      })
      .join('');
    return `<span class="ps-gg" aria-label="${on.length} on the ${HULL_NAME[hull]}: ${esc(on.map((rival) => rival.name).join(', '))}">${hullIcon(hull)}${tags}</span>`;
  }).join('');
  return `<div class="ps-grid"><em>${rivals.length} rivals</em>${groups}</div>`;
}

/** The title worn, by its name: what the plate under the ship says after the number. */
const titleName = (look: Look): string => TITLES.find((title) => title.key === look.title)?.name ?? 'Rookie';

/** The pass, as a chip: the tier, how far along the next one is, and what it gives. Opens the pass. */
function passChip(face: PreFace): string {
  const { pass } = face;
  const next = face.next === undefined ? undefined : itemOf(face.next.id);
  const share = Math.max(0, Math.min(1, pass.need > 0 ? pass.into / pass.need : 0));
  const what = pass.full ? `Lap ${pass.laps + 1} · ${pass.into}/${pass.need}` : next === undefined ? '' : `Next · ${rewardName(next)}`;
  const pip =
    next === undefined || pass.full
      ? ''
      : next.colour !== undefined
        ? `<span class="pp-pip" style="background:${cssOf(next.colour)}"></span>`
        : next.path !== undefined && next.path !== ''
          ? badgeSvg(next.path, 'pp-pip')
          : '';
  return `<button class="ps-pass" data-do="pass" aria-label="The pass: tier ${pass.tier} of ${PASS.tiers}, ${pass.into} of ${pass.need} Renown to the next.${what === '' ? '' : ` ${esc(what)}`}">
    <span class="pp-t"><i>Pass</i><b>Tier ${pass.tier}</b></span>
    <span class="pp-b"><u><s style="width:${(share * 100).toFixed(0)}%"></s></u><em>${pip}${esc(what)}</em></span>
  </button>`;
}

/** The whole screen, as HTML. Apart from `mountPreseason` so that it can be looked at without a page. */
export function preseasonHtml(face: PreFace, state: PreState): string {
  const { choice, look } = face;
  const livery = liveryOf(look);
  const paint = cssOf(livery.primary);
  const trim = cssOf(livery.accent);

  const hulls = HULL_IDS.map((hull) => {
    const on = hull === choice.hull;
    return `<button class="ps-hull${on ? ' on' : ''}" data-do="pickhull" data-k="${hull}" aria-pressed="${on}">
      <span class="ph-h">${hullIcon(hull)}<b>${HULL_NAME[hull]}</b><i>${HULL_TRAITS[hull].name}</i></span>
      <em>${hullText(hull)}</em>
    </button>`;
  }).join('');

  const leagues = LEAGUE_IDS.map((league) => {
    const on = league === choice.league;
    const facts = leagueFacts(league)
      .map((fact) => `<span>${fact}</span>`)
      .join('');
    return `<button class="ps-league${on ? ' on' : ''}" data-do="pickleague" data-k="${league}" aria-pressed="${on}" aria-label="${LEAGUES[league].name} league. ${esc(leagueLine(league))} Renown times ${leagueTimes(league)}.">
      <span class="lg-h"><b>${LEAGUES[league].name}</b><i>×${leagueTimes(league)} Renown</i></span>
      <em>${facts}</em>
    </button>`;
  }).join('');

  const lengths = SEASON_LENGTHS.map((length) => {
    const on = length === choice.length;
    const shape = SEASON_SHAPES[length];
    return `<button class="ps-len${on ? ' on' : ''}" data-do="picklength" data-k="${length}" aria-pressed="${on}" aria-label="${LENGTH_NAME[length]}: ${shape.rounds} races, ${shape.cutAfter.length === 1 ? 'one cut' : `${shape.cutAfter.length} cuts`}, ${shape.dashAfter.length === 1 ? 'one dash' : `${shape.dashAfter.length} dashes`}.">
      <b>${LENGTH_NAME[length]}</b> <i>${shape.rounds} races</i>
    </button>`;
  }).join('');

  const tabs = LOOK_TABS.map(
    (tab) =>
      `<button class="ps-tab${tab === state.tab ? ' on' : ''}" data-do="looktab" data-k="${tab}" role="tab" aria-selected="${tab === state.tab}">${tabFace(tab, face)}<i>${TAB_NAME[tab]}</i></button>`,
  ).join('');
  const panel =
    state.tab === 'paint'
      ? paintPanel(face)
      : state.tab === 'trim'
        ? trimPanel(face)
        : state.tab === 'coat'
        ? coatPanel(face)
        : state.tab === 'badge'
          ? badgePanel(face)
          : numberPanel(face);

  // With a season in progress the pickers are lit with its own: picking another makes them the next season's.
  const { running } = face;
  const same = running !== undefined && running.hull === choice.hull && running.league === choice.league && running.length === choice.length;
  const where = running === undefined ? '' : whereWords(running);
  const onAbout = running === undefined ? '' : `Continue your season: ${[where, seasonWords(running), placeWords(running)].filter((part) => part !== '').join(', ')}`;
  const corner =
    running === undefined
      ? `<div class="ps-brand"><b>New season</b></div>`
      : same
        ? `<button class="ps-alt" data-do="start" aria-label="New season: asks first, and pays this one for what was done"><b>New season</b><i>asks first</i></button>`
        : `<button class="ps-alt" data-do="resume" aria-label="${esc(onAbout)}"><b>Continue</b><i>${esc(where)}</i></button>`;
  const go =
    running === undefined
      ? `<button class="ps-start" data-do="start" data-primary><b>Start season</b><i>${esc(seasonWords(choice))}</i></button>`
      : same
        ? `<button class="ps-start on-go" data-do="resume" data-primary aria-label="${esc(onAbout)}"><b>Continue</b><i>${esc(where)}</i><i>${esc(seasonWords(running))}</i></button>`
        : `<button class="ps-start" data-do="start" data-primary aria-label="New season: ${esc(seasonWords(choice))}. Asks first: yours is in progress"><b>New season</b><i>${esc(seasonWords(choice))}</i></button>`;
  const hullSay = running === undefined ? 'changes how it flies' : running.hull === choice.hull ? 'yours this season' : 'for a new season';
  const shown = lookShown(look, face.preview);
  const shownLivery = liveryOf(shown);

  return `<div class="ps${face.staged ? ' staged' : ''}" style="--p:${paint};--a:${trim}">
    ${SHEENS}
    <header class="ps-top">
      ${corner}
      ${gridHtml(face.rivals)}
      ${passChip(face)}
      <button class="ps-gear" data-do="settings" title="Settings" aria-label="Settings">${GEAR}</button>
    </header>
    <section class="ps-hulls" aria-label="Hull">
      <h3>Hull <i>${hullSay}</i></h3>
      ${hulls}
    </section>
    <div class="ps-stand${face.preview === undefined ? '' : ' peeking'}" aria-label="Your ship. Drag to turn it">
      ${flatShip(choice.hull, shown)}
      ${peekHtml(face)}
      <button class="ps-plate" data-do="profile" aria-label="Your records, and the title you wear: ${esc(titleName(look))}"><b class="num plate-${shown.plate}">${shown.number}</b>${shownLivery.mark === '' ? '' : badgeSvg(shownLivery.mark)}<span>${HULL_NAME[choice.hull]}<i>${HULL_TRAITS[choice.hull].name}</i></span><em>${esc(titleName(look))}<small>Records ›</small></em></button>
    </div>
    <section class="ps-look" aria-label="Look">
      <h3>Look <i>changes nothing but looks</i></h3>
      <div class="ps-tabs" role="tablist">${tabs}</div>
      <div class="ps-panel" data-tab="${state.tab}">${panel}</div>
    </section>
    <footer class="ps-foot">
      <div class="ps-leagues" aria-label="League: the same pay and the same parts in each; what changes is how the rivals shop">
        <h3><span>League</span><i>Rivals</i></h3>
        ${leagues}
      </div>
      <div class="ps-lengths" aria-label="Length: the same rules either way; a sprint has about half the races, one cut and one dash">
        ${lengths}
      </div>
      ${go}
    </footer>
  </div>`;
}

// ---------------------------------------------------------------------------
// Listening to it
// ---------------------------------------------------------------------------

export interface PreHooks {
  onHull(hull: string): void;
  onLeague(league: string): void;
  onLength(length: string): void;
  /** Wear something. The shell keeps it and hands the screen its face again. */
  onLook(change: Partial<Look>): void;
  /**
   * A thing that is not owned was tapped: put it on the ship to be looked at, and say so. Nothing is worn or kept.
   * Undefined: back to what is worn.
   */
  onPreview(id: string | undefined): void;
  /** Start a season — or, with one in progress, a new one in its place (the shell asks first). */
  onStart(): void;
  /** Continue the season in progress, exactly where it was left. */
  onResume(): void;
  onPass(): void;
  /** Open the profile: the records, and the titles to choose from. */
  onProfile(): void;
  /** Open the settings sheet. */
  onSettings(): void;
  /** The ship is being turned by a finger, by this much; undefined when it is let go. */
  onTurn(by: number | undefined): void;
}

export interface Preseason {
  /** Put the screen up, or draw it again with what has changed. */
  show(face: PreFace): void;
  hide(): void;
  readonly isOpen: boolean;
  /** The group of looks that is open; and a way to open another, for a script. */
  readonly tab: LookTab;
  open(tab: LookTab): void;
  /**
   * Try to wear a thing by its id (`paint:sky`), as a tap on it would: false, and nothing worn changed, if it is not
   * owned — it is previewed instead (or, if it was being previewed, the preview ends).
   */
  wear(id: string): boolean;
  /** Where on the page the ship stands: the middle column, less the plate under it. Undefined while the screen is down. */
  stand(): { left: number; top: number; right: number; bottom: number } | undefined;
}

export function mountPreseason(root: HTMLElement, hooks: PreHooks): Preseason {
  let face: PreFace | undefined;
  let state: PreState = { tab: 'paint' };
  /** Set when the group that is open has changed: the thing worn is then brought into view. */
  let fresh = true;

  /** A strip that has more to its left or right fades at that edge. */
  const edges = (): void => {
    for (const el of root.querySelectorAll<HTMLElement>('.ps-strip')) {
      el.classList.toggle('more-l', el.scrollLeft > 2);
      el.classList.toggle('more-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    }
  };

  function draw(): void {
    if (face === undefined) return;
    // A strip that has been slid stays where it was slid to.
    const slid = new Map<string, number>();
    for (const el of root.querySelectorAll<HTMLElement>('.ps-strip')) slid.set(el.dataset['grid'] ?? '', el.scrollLeft);
    root.innerHTML = preseasonHtml(face, state);
    for (const el of root.querySelectorAll<HTMLElement>('.ps-strip')) {
      const kept = slid.get(el.dataset['grid'] ?? '');
      if (!fresh && kept !== undefined) {
        el.scrollLeft = kept;
        continue;
      }
      // Opened afresh: what is worn is on screen, not somewhere off the end.
      const worn = el.querySelector<HTMLElement>('.sw.on');
      if (worn !== null && worn.offsetLeft + worn.offsetWidth > el.clientWidth) el.scrollLeft = worn.offsetLeft + worn.offsetWidth - el.clientWidth;
    }
    fresh = false;
    edges();
  }

  function wear(id: string): boolean {
    if (face === undefined) return false;
    const item = itemOf(id);
    if (item === undefined || item.kind === 'title') return false;
    if (!face.unlocks.has(id)) {
      // The group it is in is opened, so that it is seen lit; a second tap on the one previewed goes back to yours.
      const tab = tabOf(item.kind);
      if (tab !== state.tab) {
        fresh = true;
        state = { tab };
      }
      hooks.onPreview(face.preview === id ? undefined : id);
      return false;
    }
    hooks.onLook({ [item.kind]: item.key });
    return true;
  }

  root.addEventListener('click', (event) => {
    const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-do]');
    if (hit === null || hit === undefined || face === undefined) return;
    const what = hit.dataset['do'] ?? '';
    const key = hit.dataset['k'] ?? '';
    if (what === 'pickhull') hooks.onHull(key);
    else if (what === 'pickleague') hooks.onLeague(key);
    else if (what === 'picklength') hooks.onLength(key);
    else if (what === 'start') hooks.onStart();
    else if (what === 'resume') hooks.onResume();
    else if (what === 'unpreview') hooks.onPreview(undefined);
    else if (what === 'pass') hooks.onPass();
    else if (what === 'profile') hooks.onProfile();
    else if (what === 'settings') hooks.onSettings();
    else if (what === 'look') wear(key);
    else if (what === 'number') {
      hooks.onLook({ number: stepNumber(face.look.number, Number(key), takenNumbers()) });
    } else if (what === 'looktab' && (LOOK_TABS as readonly string[]).includes(key)) {
      state = { tab: key as LookTab };
      fresh = true;
      draw();
    }
  });
  root.addEventListener('scroll', edges, { capture: true, passive: true });

  // The ship is turned by dragging it: a finger down on the stand holds it, and it turns by itself again when let go.
  let held: { id: number; x: number } | undefined;
  root.addEventListener('pointerdown', (event) => {
    const at = event.target as HTMLElement | null;
    // The preview's words and its button are not the ship: a finger there is not turning it.
    if (at?.closest('.ps-stand') === null || at?.closest('.ps-peek') !== null) return;
    held = { id: event.pointerId, x: event.clientX };
    hooks.onTurn(0);
  });
  root.addEventListener('pointermove', (event) => {
    if (held === undefined || held.id !== event.pointerId) return;
    hooks.onTurn((event.clientX - held.x) * 0.012);
    held = { id: held.id, x: event.clientX };
  });
  for (const kind of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
    root.addEventListener(kind, (event) => {
      if (held === undefined || held.id !== event.pointerId) return;
      held = undefined;
      hooks.onTurn(undefined);
    });
  }

  return {
    show(next) {
      if (face === undefined) fresh = true;
      face = next;
      root.classList.add('on');
      draw();
    },
    hide() {
      face = undefined;
      held = undefined;
      state = { tab: 'paint' };
      root.classList.remove('on');
      root.innerHTML = '';
    },
    get isOpen() {
      return face !== undefined;
    },
    get tab() {
      return state.tab;
    },
    open(tab) {
      if (!(LOOK_TABS as readonly string[]).includes(tab)) return;
      state = { tab };
      fresh = true;
      draw();
    },
    wear,
    stand() {
      const stand = root.querySelector<HTMLElement>('.ps-stand');
      if (stand === null) return undefined;
      const box = stand.getBoundingClientRect();
      const plate = root.querySelector<HTMLElement>('.ps-plate')?.getBoundingClientRect();
      // A preview is said in the stand's top corners, over the ship: the ship is let down a little, not shrunk.
      const peek = root.querySelector<HTMLElement>('.pk-t')?.getBoundingClientRect();
      return {
        left: box.left,
        top: peek === undefined ? box.top : Math.max(box.top, box.top + (peek.bottom - box.top) * 0.5),
        right: box.right,
        bottom: plate === undefined ? box.bottom : Math.min(box.bottom, plate.top),
      };
    },
  };
}

/** The group a kind of thing is offered in. */
export function tabOf(kind: Kind): LookTab {
  return kind === 'paint' ? 'paint' : kind === 'trim' ? 'trim' : kind === 'pattern' || kind === 'finish' ? 'coat' : kind === 'emblem' ? 'badge' : 'number';
}
