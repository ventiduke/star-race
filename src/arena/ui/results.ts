// After the race: where you finished, why, and what it paid.
//
// In that order, because that is the order the questions arrive in. The
// findings are the middle of it — the few lines that say what the build did —
// and each bad one ends in the thing to buy.

import { cssOf, lookOf } from '../../render3d/livery';
import { augmentById } from '../sim/augments';
import type { Arm } from '../sim/circuit';
import { debriefOf } from '../sim/debrief';
import { playerOf, standings, type RoundResult, type Season } from '../sim/season';
import { PACING_LAPS, ROUNDS } from '../sim/tuning';
import { CREDIT } from './icons';
import { colourOf, shortName } from './route';

export interface ResultsHooks {
  readonly onContinue: () => void;
  readonly onReplay: () => void;
  readonly onNewSeason: () => void;
  readonly onAugment: (id: string) => void;
}

const ordinal = (n: number): string =>
  `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

export function mountResults(
  root: HTMLElement,
  hooks: ResultsHooks,
): {
  show: (result: RoundResult) => void;
  over: (season: Season) => void;
  augments: (offer: readonly string[]) => void;
  hide: () => void;
} {
  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-do]');
    switch (button?.dataset['do']) {
      case 'continue':
        hooks.onContinue();
        break;
      case 'replay':
        hooks.onReplay();
        break;
      case 'new':
        hooks.onNewSeason();
        break;
      case 'augment':
        hooks.onAugment(button?.dataset['k'] ?? '');
        break;
      default:
        break;
    }
  });

  return {
    show(result) {
      const { race, entrants } = result;
      const me = Math.max(0, entrants.findIndex((entrant) => entrant.id === 'player'));
      const names = entrants.map((entrant) => (entrant.id === 'player' ? 'you' : entrant.name));
      const debrief = debriefOf(race, me, names, result.layout.forks.length);
      const winner = race.reports.find((report) => report.place === 1);
      const pay = result.payouts[me];

      // Which way each ship went: a mark for each outing it took, in that road's colour.
      const taken = (ship: number): Arm[] =>
        result.layout.forks.flatMap((fork) => {
          const arm = fork.arms[race.plans[ship]?.[fork.sector] ?? 0];
          return arm === undefined || arm.route === 0 ? [] : [arm];
        });
      const anyOut = race.plans.some((plan) => plan.some((route) => route !== 0));
      const wayOf = (ship: number): string =>
        `<u class="way">${taken(ship)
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
          const cut = result.cuts.includes(entrant.id) ? ' <u class="outmark">cut</u>' : '';
          return `<li class="${ship === me ? 'me' : ''}" style="--c:${cssOf(look.primary)}">
            <i>${report.place}</i><span>${ship === me ? 'You' : entrant.name}${cut}${wayOf(ship)}</span>
            <em>${time}</em><b>${
              result.solo !== undefined
                ? (result.payouts[ship]?.total ?? 0) > 0
                  ? `${CREDIT}${result.payouts[ship]?.total}`
                  : ''
                : result.pacing === undefined
                  ? `+${result.scored[ship] ?? 0}`
                  : ''
            }</b>
          </li>`;
        })
        .join('');

      const findings = debrief.findings
        .map(
          (finding) => `<div class="find ${finding.tone}">
            <b>${finding.title}</b>${finding.detail === '' ? '' : `<span>${finding.detail}</span>`}
          </div>`,
        )
        .join('');

      const parts = debrief.parts
        .map((line) => `<div class="pline ${line.idle ? 'idle' : ''}"><b>${line.name}</b><span>${line.text}</span></div>`)
        .join('');

      // The cut falls on the race, so this sheet is where it is said: in the line under the place, and on
      // the rows of the racers it took. Not in a box of its own, which pushed Continue off a phone.
      const playerCut = result.cuts.includes('player');
      const cutLine =
        result.cuts.length === 0
          ? ''
          : playerCut
            ? ' · <u class="cutsay">the cut: you are out</u>'
            : ` · <u class="cutsay">the cut: the bottom ${result.cuts.length} are out</u>`;

      const payLine =
        pay === undefined
          ? ''
          : `<div class="pay"><b>+${CREDIT} ${pay.total}</b><span>${[
              pay.base > 0 ? `${pay.base} race` : '',
              pay.place > 0 ? `${pay.place} for ${ordinal(debrief.place)}` : '',
              pay.interest > 0 ? `${pay.interest} interest` : '',
              pay.salvage > 0 ? `${pay.salvage} salvage` : '',
              pay.road > 0 ? `${pay.road} off the road` : '',
            ]
              .filter((s) => s !== '')
              .join(' · ')}</span></div>`;

      root.innerHTML = `<div class="sheet">
        <header class="${debrief.place === 1 ? 'won' : ''}">
          <b>${ordinal(debrief.place)}</b>
          <div><span>${
            result.solo !== undefined
              ? `Solo run ${result.solo} · alone, against the clock · no points`
              : result.pacing === undefined
                ? `Race ${result.round + 1} of ${ROUNDS}${cutLine}${result.season.dash === true ? ' · next: the dash, for a reward' : ''}`
                : `Pacing lap ${result.pacing} of ${PACING_LAPS} · nothing scored`
          }</span><em>${debrief.gap}</em></div>
        </header>
        <div class="cols">
          <ol class="order">${order}</ol>
          <div class="why">
            ${anyOut ? `<div class="myway">Your way round: ${myWay}<em>the marks by each name are the outings they took</em></div>` : ''}
            ${findings === '' ? '' : `<h3>Your race</h3>${findings}`}
            ${parts === '' ? '' : `<h3>Your abilities</h3>${parts}`}
            ${payLine}
          </div>
        </div>
        <footer>
          <button data-do="replay" class="quiet">Watch again</button>
          <button data-do="continue">Continue</button>
        </footer>
      </div>`;
      root.classList.add('on');
    },

    over(season) {
      const me = playerOf(season);
      const table = standings(season);
      const rank = table.findIndex((racer) => racer.isPlayer) + 1;
      const title = me.out
        ? `Cut — ${ordinal(rank)}`
        : rank === 1
          ? 'Champion'
          : `${ordinal(rank)} in the championship`;
      const rows = table
        .map((racer, i) => {
          const look = lookOf(racer.id);
          return `<li class="${racer.isPlayer ? 'me' : ''} ${racer.out ? 'out' : ''}" style="--c:${cssOf(look.primary)}">
            <i>${i + 1}</i><span>${racer.isPlayer ? 'You' : racer.name}</span>
            <em>${racer.out ? 'cut' : ''}</em><b>${racer.points}</b>
          </li>`;
        })
        .join('');
      root.innerHTML = `<div class="sheet">
        <header class="${rank === 1 && !me.out ? 'won' : ''}"><b>${title}</b>
          <div><span>Season over</span><em>${me.points} points</em></div></header>
        <ol class="order">${rows}</ol>
        <footer><button data-do="new">New season</button></footer>
      </div>`;
      root.classList.add('on');
    },

    augments(offer) {
      const KIND: Record<string, string> = {
        ship: 'The ship',
        money: 'The money',
        rule: 'A rule, bent',
        emblem: 'An emblem',
      };
      const cards = offer
        .map((id) => {
          const augment = augmentById(id);
          return `<button class="augment ${augment.kind}" data-do="augment" data-k="${id}">
            <span>${KIND[augment.kind] ?? ''}</span><b>✦ ${augment.name}</b><em>${augment.blurb}</em>
          </button>`;
        })
        .join('');
      root.innerHTML = `<div class="sheet one">
        <header><b>New stage</b><div><span>An augment</span><em>Take one. It is yours for the rest of the season.</em></div></header>
        <div class="augments">${cards}</div>
      </div>`;
      root.classList.add('on');
    },

    hide() {
      root.classList.remove('on');
      root.innerHTML = '';
    },
  };
}
