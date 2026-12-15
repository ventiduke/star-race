// The sheets that are about the game rather than a season in it: settings,
// the codex, the reset that asks first, and the question Race asks when there
// is money unspent. Each is described as data (`sheet.ts`) and told which
// button was pressed; main.ts does what it says.
//
// Settings is reached from the garage's bar and from the screen a season
// starts from, by the same gear. Every switch shows all its choices at once,
// the one in force lit: nothing about a setting is behind a tap.

import type { Profile, QualityChoice, Rate, Settings, View } from '../meta/profile';
import { passOf } from '../meta/pass';
import { INTEREST_PER, ROUNDS } from '../sim/tuning';
import { codex } from './codex';
import { CREDIT } from './icons';
import type { SheetSpec } from './sheet';

const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** One switch: its name, a line on what it does, and every choice side by side. `key` is what is reported: `name:value`. */
function row(name: string, say: string, choices: readonly { value: string; label: string; on: boolean }[], key: string): string {
  return `<div class="st-row">
      <div class="st-name"><b>${name}</b><i>${say}</i></div>
      <div class="st-opts" role="group" aria-label="${esc(name)}">${choices
        .map(
          (choice) =>
            `<button class="st-opt${choice.on ? ' on' : ''}" data-do="set" data-k="${key}:${choice.value}" aria-pressed="${choice.on}">${choice.label}</button>`,
        )
        .join('')}</div>
    </div>`;
}

const RATE_LABEL: Record<Rate, string> = { 1: '×1', 2: '×2', 4: '×4' };
const VIEW_LABEL: Record<View, string> = { pack: 'Top down', chase: 'Follow' };
const QUALITY_LABEL: Record<QualityChoice, string> = { auto: 'Auto', low: 'Low', high: 'High' };

export interface SettingsFace {
  readonly settings: Settings;
  /** Whether any of the first season's teaching has been put away: if none has, there is nothing to say again. */
  readonly taught: boolean;
  /** Whether this browser can fill the screen, and whether it is filling it now. */
  readonly canFull: boolean;
  readonly full: boolean;
  /** What the picture is drawn at now, where the stage has arrived: Auto picks one. */
  readonly drawing?: 'low' | 'high';
}

/** The settings, all on one sheet: sound, the picture, how a race is watched, the nudge, the tips, and the way to start again. */
export function settingsSheet(face: SettingsFace): SheetSpec {
  const s = face.settings;
  const yes = (on: boolean): readonly { value: string; label: string; on: boolean }[] => [
    { value: 'on', label: 'On', on },
    { value: 'off', label: 'Off', on: !on },
  ];
  const auto = s.quality === 'auto' && face.drawing !== undefined ? `Auto is drawing ${face.drawing === 'low' ? 'less' : 'everything'} on this phone.` : 'Low draws less, for an older phone.';
  const rows = [
    row('Sound', 'Effects and music.', yes(s.sound), 'sound'),
    row('Picture', auto, (['auto', 'low', 'high'] as const).map((q) => ({ value: q, label: QUALITY_LABEL[q], on: s.quality === q })), 'quality'),
    row('Camera', 'How a race starts; the race screen switches it.', (['pack', 'chase'] as const).map((v) => ({ value: v, label: VIEW_LABEL[v], on: s.camera === v })), 'camera'),
    row('Film speed', 'How fast a race plays at first.', ([1, 2, 4] as const).map((r) => ({ value: String(r), label: RATE_LABEL[r], on: s.rate === r })), 'rate'),
    row('Ask before racing', 'When credits are unspent and the shop is unvisited.', yes(s.nudge), 'nudge'),
    ...(face.canFull ? [row('Full screen', 'On its side, with nothing else.', yes(face.full), 'full')] : []),
  ];
  return {
    kind: 'settings',
    title: 'Settings',
    detail: 'Kept on this phone. None of them changes a race.',
    body: `<div class="st-grid">${rows.join('')}
        <div class="st-row">
          <div class="st-name"><b>First-season tips</b><i>${face.taught ? 'The five pointers, said once more.' : 'Not seen yet: they come as you play.'}</i></div>
          <div class="st-opts"><button class="st-opt" data-do="tips" ${face.taught ? '' : 'disabled'}>Show again</button></div>
        </div>
        <div class="st-row">
          <div class="st-name"><b>Profile</b><i>Renown, looks, records, contracts.</i></div>
          <div class="st-opts"><button class="st-opt st-danger" data-do="reset">Reset…</button></div>
        </div>
        <div class="st-row">
          <div class="st-name"><b>The classic game</b><i>The one this replaced, kept to compare.</i></div>
          <div class="st-opts"><a class="st-opt" href="classic.html">Open</a></div>
        </div>
      </div>`,
    actions: [
      { act: 'codex', label: 'Codex', quiet: true },
      { act: 'close', label: 'Done' },
    ],
  };
}

/**
 * The codex: every word, grouped, in a grid that is read row by row. `focus`
 * is the word a screen opened it at: lit, and scrolled to by the shell.
 */
export function codexSheet(focus?: string): SheetSpec {
  const groups = codex()
    .map(
      (group) => `<section class="cx-group"><h3>${group.name}</h3><dl class="cx-list">${group.entries
        .map(
          (entry) =>
            `<div class="cx-entry${entry.id === focus ? ' focus' : ''}" data-term="${entry.id}"><dt>${esc(entry.word)}</dt> <dd>${esc(entry.text)}</dd></div>`,
        )
        .join('')}</dl></section>`,
    )
    .join('');
  return {
    kind: 'codex',
    title: 'Codex',
    detail: 'Every word the game uses for its own things, with its numbers.',
    body: groups,
    actions: [{ act: 'close', label: 'Back' }],
  };
}

/** What starting again costs, said before it is done: the whole of it, in numbers. `season` is the race the one being played stands at, if one is. */
export function resetSheet(profile: Profile, season?: { readonly round: number; readonly over: boolean; readonly earned?: number }): SheetSpec {
  const pass = passOf(profile.renown);
  const lost = [
    `<b>${plural(profile.renown, 'Renown', 'Renown')}</b>: tier ${pass.tier} of the pass${pass.tier === 0 ? '' : `, and the ${plural(pass.tier, 'thing')} it gave to wear`}`,
    `<b>${plural(profile.titles.length, 'title')}</b> earned, and the look you wear: back to the stock one`,
    ...(profile.records.seasons === 0
      ? []
      : [`<b>The records of ${plural(profile.records.seasons, 'season')}</b>: ${plural(profile.records.titles, 'championship')}, ${plural(profile.records.wins, 'race win')}, ${plural(profile.records.contracts, 'contract')} done`]),
    `<b>Your three contracts</b>, and where the deck of them stands`,
    // What it has earned so far is said: it is the Renown a reset in the middle of a season costs on top of the rest.
    ...(season !== undefined && !season.over
      ? [
          `<b>The season being played</b>, at race ${Math.min(ROUNDS, season.round + 1)} of ${ROUNDS}${
            season.earned === undefined || season.earned <= 0 ? '' : `, and the <b>${plural(season.earned, 'Renown', 'Renown')}</b> it has earned so far`
          }: unpaid`,
        ]
      : []),
  ];
  return {
    kind: 'reset',
    tone: 'lost',
    title: 'Reset profile?',
    detail: 'It cannot be undone. The game starts again as it did the first time.',
    body: `<ul class="st-lost">${lost.map((line) => `<li>${line}</li>`).join('')}</ul>
      <p class="st-kept">Kept: your settings.</p>`,
    actions: [
      { act: 'reset', label: 'Reset everything', quiet: true },
      { act: 'back', label: 'Keep it' },
    ],
  };
}

/** What Race asks with credits unspent: how much, what it would buy, and what holding it pays. */
export interface Unspent {
  readonly credits: number;
  /** Parts in the shop that could be bought now. */
  readonly within: number;
  /** What the credits held would add to the race's pay as interest. */
  readonly interest: number;
  /** The most interest pays: more than the rule's with an augment that raises it. */
  readonly cap: number;
  /** A solo run pays its prize and no interest. */
  readonly solo: boolean;
  /** What the garage's button says: Race, Pacing lap, Solo run. */
  readonly go: string;
}

export function nudgeSheet(unspent: Unspent): SheetSpec {
  return {
    kind: 'nudge',
    title: 'Credits unspent',
    label: 'Before you race',
    detail: `${CREDIT} ${unspent.credits} in the bank, and ${plural(unspent.within, 'part')} you can afford in a shop you have not opened.`,
    body: `<p class="st-say">${
      unspent.solo
        ? 'A solo run pays its prize and no interest.'
        : `Holding credits is a choice: every ${CREDIT} ${INTEREST_PER} held earns 1 more when a race pays, up to ${unspent.cap}. These would earn <b>+${unspent.interest}</b>.`
    }</p>
      <p class="st-say dim">This question can be turned off here or in Settings.</p>`,
    actions: [
      { act: 'never', label: 'Don’t ask again', quiet: true },
      { act: 'shop', label: 'Shop', quiet: true },
      { act: 'race', label: unspent.go },
    ],
  };
}
