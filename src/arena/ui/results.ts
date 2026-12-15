// After the race: where you finished, why, and what it paid.
//
// In that order, because that is the order the questions arrive in. The place
// and the payout are in the header, which never scrolls; a cut is a band of
// its own, in words; the findings are the middle of it — the few lines that
// say what the build did — and each bad one ends in the thing to buy.
//
// Every function here describes a sheet (`sheet.ts`) and draws nothing itself.

import { cssOf, lookOf } from '../../render3d/livery';
import { badgeOf, titleOf } from './looks';
import { augmentById } from '../sim/augments';
import type { Arm } from '../sim/circuit';
import { debriefOf } from '../sim/debrief';
import { playerOf, standings, type RoundResult, type Season } from '../sim/season';
import { PACING_LAPS, ROUNDS, SOLO_PRIZE } from '../sim/tuning';
import { CREDIT } from './icons';
import { contractsDoneHtml, renownAside, type RoundRenown } from './pass';
import { colourOf, shortName } from './route';
import type { SheetSpec } from './sheet';

export const ordinal = (n: number): string =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;

/** So many of something, with the word agreeing: "1 point", "2 points". */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** A few names as a phrase: "A", "A and B", "A, B and C". */
const listed = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * After a warm-up, the one finding that is about the build and not about two
 * ships made slow on purpose: how much of the ship is filled, how many laps
 * are left to fill it in, and what there is to spend. `after` is the season
 * with the lap run and paid.
 */
export function shipNote(after: Season): { tone: 'note'; title: string; detail: string } {
  const garage = playerOf(after).garage;
  const fitted = garage.parts.length;
  const waiting = garage.loose.length + garage.bench.length;
  const left = after.pacing;
  return {
    tone: 'note',
    title: fitted === 0 ? 'Nothing fitted yet' : `${fitted} of ${garage.slots} slots filled`,
    detail: `${left > 0 ? `${count(left, 'warm-up lap')} left before race 1` : 'Race 1 is next, and it scores'}. ${
      waiting > 0 ? `${waiting} on the bench, not racing. ` : ''
    }${CREDIT} ${garage.credits} to spend${fitted < garage.slots ? ': a part bought in the Shop fits at once' : ''}.`,
  };
}

/**
 * What a race said, as a sheet. `renown` is what the round did for the pass —
 * "+N Renown" in the header, and any contract it finished — when the shell has
 * a profile to read it against.
 */
export function resultSheet(result: RoundResult, renown?: RoundRenown): SheetSpec {
  const { race, entrants } = result;
  const me = Math.max(0, entrants.findIndex((entrant) => entrant.id === 'player'));
  const names = entrants.map((entrant) => (entrant.id === 'player' ? 'you' : entrant.name));
  const debrief = debriefOf(race, me, names, result.layout.forks.length);
  const winner = race.reports.find((report) => report.place === 1);
  const pay = result.payouts[me];
  const pacing = result.pacing !== undefined;
  const solo = result.solo !== undefined;

  // Which way each ship went: a mark for each outing it took, in that road's colour.
  const taken = (ship: number): Arm[] =>
    result.layout.forks.flatMap((fork) => {
      const arm = fork.arms[race.plans[ship]?.[fork.sector] ?? 0];
      return arm === undefined || arm.route === 0 ? [] : [arm];
    });
  const anyOut = race.plans.some((plan) => plan.some((route) => route !== 0));
  const wayOf = (ship: number): string =>
    `<u class="res-way">${taken(ship)
      .map((arm) => `<s style="--k:${colourOf(arm)}" title="${arm.name}"></s>`)
      .join('')}</u>`;
  const mine = taken(me);
  const myWay =
    mine.length === 0
      ? 'the ring, all the way'
      : mine.map((arm) => `<b style="color:${colourOf(arm)}">${shortName(arm)}</b>`).join(' · ');

  const order = race.order
    .map((ship) => {
      const report = race.reports[ship];
      const entrant = entrants[ship];
      if (report === undefined || entrant === undefined) return '';
      const look = lookOf(entrant.id);
      const time = !report.finished
        ? 'DNF'
        : report.place === 1
          ? `${report.time.toFixed(1)}s`
          : `+${(report.time - (winner?.time ?? report.time)).toFixed(1)}`;
      // Whoever the cut took on this race is marked where they finished it.
      const cut = result.cuts.includes(entrant.id) ? ' <u class="res-cut">cut</u>' : '';
      const prize = result.payouts[ship]?.total ?? 0;
      return `<li class="${ship === me ? 'me' : ''}" style="--c:${cssOf(look.primary)}">
        <i>${report.place}</i><span>${badgeOf(entrant.id)}${ship === me ? `You${titleOf(entrant.id)}` : entrant.name}${cut}${wayOf(ship)}</span>
        <em>${time}</em><b>${solo ? (prize > 0 ? `${CREDIT}${prize}` : '') : pacing ? '' : `+${result.scored[ship] ?? 0}`}</b>
      </li>`;
    })
    .join('');

  // A pacing lap is flown against two ships made slow on purpose. Being quicker
  // than them is not a finding about the build, and is not said as one.
  // What is true of a warm-up is the ship that flew it: what is on it, and what there is to spend on it.
  const told = pacing ? [shipNote(result.season), ...debrief.findings.filter((finding) => finding.tone !== 'good')] : debrief.findings;
  const findings = told
    .map(
      (finding) => `<div class="res-find f-${finding.tone}">
        <b>${finding.title}</b>${finding.detail === '' ? '' : `<span>${finding.detail}</span>`}
      </div>`,
    )
    .join('');

  const parts = debrief.parts
    .map((line) => `<div class="res-part ${line.idle ? 'idle' : ''}"><b>${line.name}</b><span>${line.text}</span></div>`)
    .join('');

  // The cut falls on the race, so this sheet is where it is said: in a band of its own, in words, and on
  // the rows of the racers it took.
  const playerCut = result.cuts.includes('player');
  const others = result.cuts
    .filter((id) => id !== 'player')
    .map((id) => entrants.find((entrant) => entrant.id === id)?.name ?? id);
  const rank = standings(result.season).findIndex((racer) => racer.isPlayer) + 1;
  const band =
    result.cuts.length === 0
      ? ''
      : playerCut
        ? `<b>The cut — you are out.</b> The bottom ${result.cuts.length} of the table leave the season after this race${
            others.length === 0 ? '' : `: you, ${listed(others)}`
          }. Yours ends here, ${ordinal(rank)}.`
        : `<b>The cut — you are through.</b> ${listed(others)} ${others.length === 1 ? 'is' : 'are'} out: the bottom ${result.cuts.length} of the table after this race. You go on, ${ordinal(rank)}.`;

  const paid =
    pay === undefined
      ? []
      : // Each thing that paid, by its own name: a Sponsor is not salvage.
        pay.lines
          .filter((line) => line.amount > 0)
          .map((line) =>
            line.kind === 'place' || line.kind === 'prize'
              ? `${line.amount} for ${ordinal(debrief.place)}`
              : `${line.amount} ${line.label}`,
          );
  // Nothing paid is said as nothing paid, and why — not as a bar reading "+0".
  const credits =
    pay === undefined
      ? ''
      : pay.total > 0
        ? `<b>+${CREDIT} ${pay.total}</b><span>${paid.join(' · ')}</span>`
        : `<b class="none">${CREDIT} 0</b><span>${solo ? `only the fastest ${SOLO_PRIZE.length} are paid` : 'nothing paid'}</span>`;
  // And what it did for the pass, on a line of its own under the credits.
  const aside = credits + renownAside(renown, pacing);
  const contracts = contractsDoneHtml(renown);

  const label = solo
    ? `Solo run ${result.solo} · alone, against the clock · no points`
    : pacing
      ? `Pacing lap ${result.pacing} of ${PACING_LAPS} · nothing scored`
      : `Race ${result.round + 1} of ${ROUNDS}${result.season.dash === true && !playerCut ? ' · next: the dash, for a reward' : ''}`;

  return {
    kind: 'result',
    ...(playerCut ? { tone: 'lost' as const } : debrief.place === 1 && !pacing ? { tone: 'won' as const } : {}),
    title: pacing ? 'Warm-up' : ordinal(debrief.place),
    label,
    detail: pacing ? 'The two pace ships are slow on purpose: beating them says nothing about a race.' : debrief.gap,
    aside,
    band,
    body: `<div class="res-cols">
        <ol class="res-order">${order}</ol>
        <div class="res-why">
          ${contracts}
          ${anyOut ? `<div class="res-myway">Your way round: ${myWay}<em>the marks by each name are the outings they took</em></div>` : ''}
          ${findings === '' ? '' : `<h3>${pacing ? 'Your lap' : solo ? 'Your run' : 'Your race'}</h3>${findings}`}
          ${parts === '' ? '' : `<h3>Your abilities</h3>${parts}`}
        </div>
      </div>`,
    actions: [
      { act: 'replay', label: 'Watch again', quiet: true },
      { act: 'continue', label: 'Continue' },
    ],
  };
}

/** The season is over: where it ended, and the table. */
export function overSheet(season: Season): SheetSpec {
  const me = playerOf(season);
  const table = standings(season);
  const rank = table.findIndex((racer) => racer.isPlayer) + 1;
  const won = rank === 1 && !me.out;
  const rows = table
    .map((racer, i) => {
      const look = lookOf(racer.id);
      return `<li class="${racer.isPlayer ? 'me' : ''} ${racer.out ? 'out' : ''}" style="--c:${cssOf(look.primary)}">
        <i>${i + 1}</i><span>${badgeOf(racer.id)}${racer.isPlayer ? 'You' : racer.name}</span>
        <em>${racer.out ? 'cut' : ''}</em><b>${racer.points}</b>
      </li>`;
    })
    .join('');
  return {
    kind: 'over',
    ...(won ? { tone: 'won' as const } : me.out ? { tone: 'lost' as const } : {}),
    title: me.out ? `Cut — ${ordinal(rank)}` : won ? 'Champion' : `${ordinal(rank)} in the championship`,
    label: 'Season over',
    detail: count(me.points, 'point'),
    body: `<ol class="res-order">${rows}</ol>`,
    actions: [{ act: 'new', label: 'New season' }],
  };
}

const AUGMENT_KIND: Record<string, string> = {
  ship: 'The ship',
  money: 'The money',
  rule: 'A rule, bent',
  emblem: 'An emblem',
};

/** A stage has ended: three augments, and one to take. */
export function augmentSheet(offer: readonly string[]): SheetSpec {
  const cards = offer
    .map((id) => {
      const augment = augmentById(id);
      return `<button class="res-aug ${augment.kind}" data-do="augment" data-k="${id}" data-primary>
        <span>${AUGMENT_KIND[augment.kind] ?? ''}</span><b>✦ ${augment.name}</b><em>${augment.blurb}</em>
      </button>`;
    })
    .join('');
  return {
    kind: 'augment',
    title: 'New stage',
    label: 'An augment',
    detail: 'Take one. It is yours for the rest of the season.',
    body: `<div class="res-augs">${cards}</div>`,
    actions: [],
  };
}
