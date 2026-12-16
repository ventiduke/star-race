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
import {
  idOf,
  itemOf,
  PASS_TIERS,
  TITLES,
  type Item,
  type Look,
} from '../meta/cosmetics';
import { CONTRACT, PASS } from '../meta/numbers';
import { passOf, renownFor, type PassState } from '../meta/pass';
import {
  contractsAside,
  contractsFinishedBy,
  contractsNow,
  favouriteFaction,
  type ContractNow,
  type Profile,
} from '../meta/profile';
import { leagueTimes, renownGain } from '../meta/renown';
import type { SeasonSummary } from '../sim/summary';
import type { League } from '../sim/brain';
import { HULL_NAME, type HullId } from '../sim/hulls';
import { FACTION_NAME } from '../sim/parts';
import { LEAGUES } from '../sim/tuning';
import { badgeSvg, flatShip, rewardName, SHEENS } from './preseason';
import type { SheetSpec } from './sheet';

const esc = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** What a contract pays in a league: its own Renown, multiplied as the season's total will be. */
export const contractPay = (contract: Contract, league: League): number =>
  Math.round(contract.renown * leagueTimes(league));

// ---------------------------------------------------------------------------
// A round: the "+N Renown" of a results sheet
// ---------------------------------------------------------------------------

/** What one round — a race, a solo run, a dash — did for the pass. */
export interface RoundRenown {
  /** Renown it added, as the season will pay it (the league's multiplier in it). */
  readonly gain: number;
  /** Contracts it finished: paid when the season is. */
  readonly done: readonly Contract[];
  /** The season's three contracts after it, each with how far it has got. */
  readonly rows: readonly ContractNow[];
  readonly league: League;
}

/** The season's summary before a round and after it, read for the pass. */
export function roundRenown(
  profile: Profile,
  before: SeasonSummary,
  after: SeasonSummary,
): RoundRenown {
  return {
    gain: renownGain(before, after),
    done: contractsFinishedBy(profile, before, after),
    rows: contractsNow(profile, after),
    league: after.league,
  };
}

/** The line in a results sheet's header: "+N Renown", gold, under what the round paid in credits. */
export function renownAside(round: RoundRenown | undefined, warmUp = false): string {
  if (warmUp) return '<span class="rn none">No Renown in a warm-up</span>';
  if (round === undefined) return '';
  return round.gain > 0
    ? `<span class="rn">+${round.gain} Renown</span>`
    : '<span class="rn none">+0 Renown</span>';
}

/**
 * The three contracts in one line, each with how far it has got: on every
 * round's sheet, so they can be followed race by race without opening the
 * pass. One the round finished is lit; one done before it is ticked.
 */
export function contractLine(round: RoundRenown | undefined): string {
  if (round === undefined || round.rows.length === 0) return '';
  const fresh = new Set(round.done.map((contract) => contract.id));
  const items = round.rows
    .map(({ contract, progress }) => {
      const now = fresh.has(contract.id);
      return `<span class="${progress.done ? 'done' : ''}${now ? ' now' : ''}">${progress.done ? '✓ ' : ''}${esc(contract.name)}${
        progress.done ? '' : ` <em>${progress.have}/${progress.need}</em>`
      }</span>`;
    })
    .join('');
  return `<div class="res-pacts"><b>Contracts</b>${items}</div>`;
}

/**
 * What a round's sheet says about contracts: the line with all three, and a
 * finding for each one this round finished — paid when the season ends.
 */
export function contractsDoneHtml(round: RoundRenown | undefined): string {
  if (round === undefined) return '';
  return (
    contractLine(round) +
    round.done
      .map(
        (contract) => `<div class="res-find f-pass">
        <b>Contract done: ${esc(contract.name)}</b><span>${esc(contract.text)} · +${contractPay(contract, round.league)} Renown ${contract.held === true ? 'if it is still held when the season ends' : 'when the season ends'}</span>
      </div>`,
      )
      .join('')
  );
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
export function rewardPicture(
  item: Item,
  look: Look,
  hull: HullId,
): { readonly html: string; readonly note: string } {
  switch (item.kind) {
    case 'emblem':
      return {
        html: `<span class="pr-pic pr-glyph">${badgeSvg(item.path ?? '')}</span>`,
        note: '',
      };
    case 'plate':
      return {
        html: `<span class="pr-pic pr-plate"><b class="num plate-${item.key}">${esc(look.number)}</b></span>`,
        note: '',
      };
    case 'title':
      return {
        html: `<span class="pr-pic pr-title"><b>${esc(item.name)}</b></span>`,
        note: '',
      };
    default: {
      const solid = item.kind === 'trim' && look.pattern === 'solid';
      const worn: Look = {
        ...look,
        [item.kind]: item.key,
        ...(solid ? { pattern: 'stripe' as const } : {}),
      };
      // A clip of its own: a drawing that shares an id with one under it (the screen a season starts from, its ship hidden
      // behind the turntable) is cut by that one, and a hidden clip cuts everything away.
      return {
        html: `<span class="pr-pic pr-ship">${flatShip(hull, worn, `pr-cut-${item.kind}-${item.key}`)}</span>`,
        note: solid ? 'shows with a pattern' : '',
      };
    }
  }
}

/** Whether a thing is what the profile wears now. */
export const isWorn = (item: Item, look: Look): boolean =>
  (look as unknown as Record<string, string>)[item.kind] === item.key;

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

// ---------------------------------------------------------------------------
// The pass sheet
// ---------------------------------------------------------------------------

/** What the pass sheet is shown. */
export interface PassFace {
  readonly profile: Profile;
  /** The hull the rewards are pictured on: the one picked, or the one being flown. */
  readonly hull: HullId;
  /** The league contracts are paid in: the one picked, or the one being flown. */
  readonly league: League;
  /** How far the season has got with each contract: between seasons, a season nothing has been flown in. */
  readonly progress: SeasonSummary;
  /** Whether a season is under way: the contracts are being worked on now, not next. */
  readonly running: boolean;
  /**
   * Whether a tier not reached can be tapped to try it on: from the home screen, where the ship stands on its turntable
   * to wear it as a preview. Not from the garage, which has no turntable.
   */
  readonly previewable?: boolean;
}

/** Where each tier stands: owned, the one being walked toward (exactly one, until the pass is walked), or still ahead. */
export type TierState = 'claimed' | 'next' | 'locked';
export const tierState = (tier: number, pass: PassState): TierState =>
  tier <= pass.tier
    ? 'claimed'
    : tier === pass.tier + 1 && !pass.full
      ? 'next'
      : 'locked';

/** The thirty tiers as tiles, side by side, to be slid with a thumb: each its reward pictured, its number, and where it stands. */
function tierStrip(face: PassFace, pass: PassState): string {
  const look = face.profile.look;
  const tiles = PASS_TIERS.map((reward) => {
    const item = itemOf(reward.id);
    if (item === undefined) return '';
    const state = tierState(reward.tier, pass);
    const picture = rewardPicture(item, look, face.hull);
    const where =
      state === 'claimed'
        ? isWorn(item, look)
          ? 'Worn'
          : 'Yours'
        : state === 'next'
          ? `${pass.need - pass.into} to go`
          : `at ${renownFor(reward.tier).toLocaleString('en-GB')}`;
    // A tier not reached, tapped from the home screen, is tried on: the ship there wears it as a preview.
    const peek = face.previewable === true && state !== 'claimed' && item.kind !== 'title';
    const tag = peek ? 'button' : 'div';
    return `<${tag} class="pt ${state}${peek ? ' peekable' : ''}"${peek ? ` data-do="preview" data-k="${item.id}"` : ''}${state === 'next' ? ' data-into-view' : ''} aria-label="Tier ${reward.tier}: ${esc(rewardName(item))}, ${state === 'claimed' ? 'yours' : state === 'next' ? 'next' : 'locked'}${peek ? '. Tap to try it on your ship' : ''}">
      <span class="pt-n">${state === 'claimed' ? '✓ ' : ''}Tier ${reward.tier}</span>
      ${picture.html}
      <b>${esc(rewardName(item))}</b>
      <i>${state === 'locked' ? LOCK : ''}${where}</i>
      ${state === 'next' ? `<u style="--fill:${((pass.into / Math.max(1, pass.need)) * 100).toFixed(0)}%"></u>` : ''}
    </${tag}>`;
  }).join('');
  return `<div class="pt-strip" data-slide>${tiles}</div>`;
}

const LOCK =
  '<svg class="pt-lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1.500v11h-13V10zm2.500 0h5V8a2.500 2.500 0 0 0-5 0z"/></svg>';

/** How long a contract has left on the board, in a few words. */
export const seasonsLeft = (row: ContractNow): string =>
  row.last
    ? `last season of ${CONTRACT.seasons}`
    : `season ${row.held + 1} of ${CONTRACT.seasons}`;

/** What a contract wants of a season it can be finished in: "fly the Lantern", "race in Works". */
export function openTo(contract: Contract): string {
  const hull = contract.only?.hull;
  const league = contract.only?.league;
  return [
    hull === undefined ? '' : `fly the ${HULL_NAME[hull]}`,
    league === undefined ? '' : `race in ${LEAGUES[league].name}`,
  ]
    .filter((part) => part !== '')
    .join(', ');
}

/**
 * The three contracts: what each wants, how far along it is, how many seasons
 * it has left, what it pays in this league — and, between seasons, the one
 * free swap. A contract this season has done is never offered for a swap: it
 * would go unpaid.
 */
function contractRows(face: PassFace): string {
  const { profile } = face;
  const swappable = !face.running && !profile.contracts.swapped;
  const times = leagueTimes(face.league);
  // A sprint is chosen or being flown: a contract that is a full season's work says so.
  const sprint = face.progress.length === 'sprint';
  return contractsNow(profile, face.progress)
    .map((row) => {
      const { contract, progress, slot } = row;
      const share = progress.need > 0 ? progress.have / progress.need : 0;
      const said = progress.done
        ? contract.held === true
          ? 'held now: keep it to the end'
          : 'done: paid when the season ends'
        : `${seasonsLeft(row)}${sprint && contract.full === true ? ' · seldom done in a sprint' : ''}`;
      return `<div class="pc${progress.done ? ' done' : ''}${!progress.done && row.last ? ' last' : ''}">
        <span class="pc-what"><b>${progress.done ? '✓ ' : ''}${esc(contract.name)}</b><i>${esc(contract.text)} · <span class="pc-when">${said}</span></i></span>
        <span class="pc-far"><u style="--fill:${(share * 100).toFixed(0)}%"></u><em>${progress.have} / ${progress.need}</em></span>
        <span class="pc-pay"><b>${contractPay(contract, face.league)}</b><i>${times === 1 ? 'Renown' : `${contract.renown} ×${times}`}</i></span>
        ${swappable && !progress.done ? `<button class="pc-swap" data-do="swap" data-k="${slot}" aria-label="Swap ${esc(contract.name)} for the next contract">Swap</button>` : ''}
      </div>`;
    })
    .join('');
}

/** The contracts set aside for a season that can finish them, and what each wants: one line, or nothing. */
function asideLine(face: PassFace): string {
  const aside = contractsAside(face.profile, face.progress);
  if (aside.length === 0) return '';
  const list = aside
    .map((contract) => `<b>${esc(contract.name)}</b> (${esc(openTo(contract))})`)
    .join(' · ');
  return `<p class="pp-say pp-aside">Set aside till a season can do ${aside.length === 1 ? 'it' : 'them'}: ${list}. First dealt when one can.</p>`;
}

/**
 * The three contracts as the garage's strip says them: each with what it
 * wants, how far it has got, how long it has left, and what it pays — done
 * or not, as the pass says it: what a contract is worth is what decides
 * whether to go after it. `league` is the
 * season's, for what each pays; `after` is said under them.
 */
export function contractsStrip(
  rows: readonly ContractNow[],
  league: League,
  after = '',
): string {
  const items = rows
    .map((row) => {
      const { contract, progress } = row;
      const share = progress.need > 0 ? progress.have / progress.need : 0;
      return `<li class="${progress.done ? 'done' : ''}${!progress.done && row.last ? ' last' : ''}">
        <span><b>${progress.done ? '✓ ' : ''}${esc(contract.name)}</b> ${esc(contract.text)}${progress.done ? '' : row.last ? ' · last season' : ''}</span>
        <u style="--fill:${(share * 100).toFixed(0)}%"></u><em>${progress.done ? '✓' : `${progress.have}/${progress.need}`}</em><i class="gp-pay">+${contractPay(contract, league)}</i>
      </li>`;
    })
    .join('');
  return `<div class="info"><b>Contracts</b><span class="cls">Paid in Renown at season's end</span>
    <ul class="gp-list">${items}</ul>${after}</div>
    <button class="act quiet" data-do="pass">The pass</button>`;
}

/** The pass: where it stands, the thirty tiers, the three contracts, and how it is walked. */
export function passSheet(face: PassFace): SheetSpec {
  const { profile } = face;
  const pass = passOf(profile.renown);
  const times = leagueTimes(face.league);
  const leagueName = LEAGUES[face.league].name;
  const reward = PASS_TIERS[pass.tier];
  const next = reward === undefined || pass.full ? undefined : itemOf(reward.id);
  // The swap is made between seasons: dealt in the middle of one, the next contract could be one the season has already
  // done — Renown for a coin toss. Before it, a swap is a choice of what the season is to be flown for.
  const swapLine = face.running
    ? `Swaps are made between seasons, on the screen a season starts from: one dealt mid-season could be done already.`
    : profile.contracts.swapped
      ? `The free swap is used for the season you start. It comes back when that season ends.`
      : `One contract may be swapped for the next, free, before each season.`;
  const restLine = `Each contract has ${CONTRACT.seasons} seasons: one not done goes back in the deck, and comes round again.`;
  return {
    kind: 'pass',
    title: pass.full ? `Lap ${pass.laps + 1}` : `Tier ${pass.tier}`,
    label: `The pass · ${PASS.tiers} tiers`,
    detail: pass.full
      ? `Every tier is yours. ${pass.into} of ${pass.need} Renown into lap ${pass.laps + 1}.`
      : `${pass.into} of ${pass.need} Renown to tier ${pass.tier + 1}${next === undefined ? '' : `: ${esc(rewardName(next))}`}.`,
    aside: `<b class="rn-b">${profile.renown.toLocaleString('en-GB')} Renown</b><span>earned in all</span>`,
    // Side by side, so both are seen at once on a phone 320 px tall: the contracts — what this season can do
    // something about — and the tiers, sliding sideways in a column of their own. With the strip across the top
    // the contracts were all out of sight below it there.
    body: `${SHEENS}
      <div class="res-cols pp-cols">
        <div>
          <h3>Contracts <i>paid when the season ends, in ${leagueName}${times === 1 ? '' : ` ×${times}`}</i></h3>
          ${contractRows(face)}
          <p class="pp-say">${swapLine} ${restLine}</p>
          ${asideLine(face)}
        </div>
        <div class="pp-how">
          <h3>The ${PASS.tiers} tiers <i>slide for more${face.previewable === true ? ' · tap one to try it on' : ''}</i></h3>
          ${tierStrip(face, pass)}
          <p class="pp-promise">Nothing here is power, nothing has a timer, nothing is bought. Every tier is a look: it changes no race.</p>
          <p>Renown comes from racing: a place in every race, each cut survived, solo runs, rewards reached in a dash, where the season ends, a first season on a hull, and contracts. ${leagueName} pays ×${times}.</p>
        </div>
      </div>`,
    actions: [
      { act: 'codex', label: 'Codex', quiet: true },
      { act: 'profile', label: 'Records', quiet: true },
      { act: 'close', label: 'Back' },
    ],
  };
}

// ---------------------------------------------------------------------------
// The profile sheet
// ---------------------------------------------------------------------------

const ORD = (n: number): string =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;

/** A row of records: what it counts, and the number — or a dash where there is none yet. */
const row = (label: string, value: string | number, sub = ''): string =>
  `<li><span>${esc(label)}${sub === '' ? '' : ` <i>${esc(sub)}</i>`}</span><b>${typeof value === 'number' ? value.toLocaleString('en-GB') : esc(value)}</b></li>`;

/** Everything the profile keeps about what has been done, and the titles to choose from. */
export function profileSheet(profile: Profile): SheetSpec {
  const r = profile.records;
  const pass = passOf(profile.renown);
  const perLeague = (table: Readonly<Record<League, number>>): string =>
    (Object.keys(LEAGUES) as League[])
      .map((league) => `${LEAGUES[league].name} ${table[league] ?? 0}`)
      .join(' · ');
  const perHull = (table: Readonly<Record<HullId, number>>): string =>
    (Object.keys(HULL_NAME) as HullId[])
      .map((hull) => `${HULL_NAME[hull]} ${table[hull] ?? 0}`)
      .join(' · ');
  const favourite = favouriteFaction(r);
  const fastest = r.fastest
    .map((time, stage) => (time > 0 ? `${stage + 1}: ${time.toFixed(1)}s` : ''))
    .filter((text) => text !== '');
  const records = [
    row('Seasons', r.seasons, `${r.finished} to the last race`),
    row('Titles', r.titles),
    row('Titles by league', perLeague(r.titlesIn)),
    row('Titles by hull', perHull(r.titlesOn)),
    row('Best finish', r.bestRank > 0 ? ORD(r.bestRank) : '—'),
    row('Most points in a season', r.mostPoints),
    row('Races', r.races),
    row('Wins', r.wins),
    row('Podiums', r.podiums),
    row('Most wins in a row', r.winRun),
    row('Ships passed', r.passes),
    row('Wrecks dealt', r.wrecksDealt, `taken ${r.wrecksTaken}`),
    row('Clean races', r.cleanRaces, 'nobody wrecked, either way'),
    row('Seasons unwrecked', r.cleanSeasons),
    row('Solo runs won', r.soloWins),
    row('Dash rewards reached', r.dashRewards),
    row('Contracts done', r.contracts),
    row('Most banked at a season’s end', r.richest),
    row('Seasons by hull', perHull(r.flownOn)),
    row(
      'Favourite set',
      favourite === undefined
        ? '—'
        : ((FACTION_NAME as Record<string, string>)[favourite] ?? favourite),
    ),
    row('Fastest race, by stage', fastest.length === 0 ? '—' : fastest.join(' · ')),
    row(
      'Laps of the pass',
      pass.laps,
      pass.full ? 'every tier walked' : `tier ${pass.tier} of ${PASS.tiers}`,
    ),
  ].join('');

  const owned = new Set<string>(['rookie', ...profile.titles]);
  const titles = TITLES.map((title) => {
    const has = owned.has(title.key);
    const worn = profile.look.title === title.key;
    const id = idOf('title', title.key);
    return `<div class="pf-title${has ? '' : ' locked'}${worn ? ' worn' : ''}">
      <span><b>${esc(title.name)}</b><i>${has ? (title.how === '' ? 'Everybody starts with it' : esc(title.how)) : `${LOCK}${esc(title.how)}`}</i></span>
      ${
        has
          ? `<button class="pr-wear" data-do="wearit" data-k="${id}"${worn ? ' aria-pressed="true"' : ''} aria-label="${worn ? 'Worn' : 'Wear'}: ${esc(title.name)}">${worn ? 'Worn' : 'Wear'}</button>`
          : ''
      }
    </div>`;
  }).join('');
  const worn = TITLES.find((title) => title.key === profile.look.title)?.name ?? 'Rookie';
  return {
    kind: 'profile',
    title: worn,
    label: 'Your records · the title you wear',
    detail: `${r.seasons === 1 ? '1 season' : `${r.seasons} seasons`} · ${r.titles === 1 ? '1 title' : `${r.titles} titles`} · ${owned.size} of ${TITLES.length} titles earned`,
    aside: `<b class="rn-b">${pass.full ? `Lap ${pass.laps + 1}` : `Tier ${pass.tier}`}</b><span>${profile.renown.toLocaleString('en-GB')} Renown</span>`,
    body: `<div class="res-cols pf-cols">
        <div><h3>Records</h3><ul class="pf-recs">${records}</ul></div>
        <div><h3>Titles <i>worn after your name on every sheet</i></h3><div class="pf-titles">${titles}</div></div>
      </div>`,
    actions: [
      { act: 'pass', label: 'The pass', quiet: true },
      { act: 'close', label: 'Back' },
    ],
  };
}
