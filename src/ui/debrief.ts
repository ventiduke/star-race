// The debrief: the screen a heat ends on.
//
// A race you do not fly has to hand you its lesson. This is where it does: what
// the result was, what the heat said about the build in sentences you can act
// on, what each fitted part was actually worth — measured, by flying the heat
// again without it — and where on the lap the time went.
//
// All of it comes from `debriefOf` in `src/sim/debrief.ts`. Nothing here works
// anything out; it only decides what is said first and what colour it is.

import type { Debrief, Finding, PartWorth, Reach } from '../sim/debrief';
import { componentById, type Fitted } from '../sim/ship';
import { TICK_HZ } from '../sim/tuning';
import { cssOf, lookOf } from '../render3d/livery';
import { stars } from './hud';

export interface DebriefView {
  /** The headline over everything: which race this was. */
  readonly title: string;
  /** One line under it, for what the standings cannot say (a pacing lap's par). */
  readonly note: string | undefined;
  readonly debrief: Debrief;
  /** The player's build as it was flown, so a part can be named. */
  readonly build: readonly Fitted[];
  /** What the Go button would say: where the season goes from here. */
  readonly next: string;
}

export interface DebriefPanel {
  readonly element: HTMLElement;
  show(view: DebriefView): void;
  hide(): void;
  readonly open: boolean;
}

const seconds = (ticks: number, places = 2): string => (ticks / TICK_HZ).toFixed(places);
const signed = (ticks: number): string => `${ticks >= 0 ? '+' : '−'}${seconds(Math.abs(ticks))}s`;

const REACH: Record<Reach, string> = {
  thrust: 'an engine, or a level on the one you have',
  handling: 'handling — a handling engine, or thrusters',
  shields: 'shields',
  crew: 'a crew that lasts',
  navigation: 'a navigation system',
  weapons: 'a weapon',
  collection: 'a collector',
};

const TONE: Record<Finding['tone'], string> = {
  working: 'good',
  costing: 'warn',
  idle: '',
  tip: '',
};

const partName = (build: readonly Fitted[], index: number | undefined): string | undefined => {
  if (index === undefined) return undefined;
  const item = build[index];
  return item === undefined ? undefined : (componentById(item.componentId)?.name ?? item.componentId);
};

function findingRow(finding: Finding): string {
  return `<div class="finding ${TONE[finding.tone]}">
    <div>
      <b>${finding.title}</b>
      <span>${finding.detail}</span>
      ${finding.reach === undefined ? '' : `<span class="do">Reach for ${REACH[finding.reach]}.</span>`}
    </div>
  </div>`;
}

/**
 * One part's worth, as a bar either side of nothing. The scale is the biggest
 * swing in this build, so the bars compare the parts with each other — which is
 * the question: not "is this good" but "which of these is carrying the ship".
 */
function worthRow(worth: PartWorth, build: readonly Fitted[], most: number): string {
  const name = partName(build, worth.index) ?? worth.componentId;
  const share = Math.min(1, Math.abs(worth.ticks) / Math.max(1, most)) * 50;
  const helps = worth.ticks >= 0;
  const said: string[] = [];
  if (worth.idle) said.push('changed nothing in this heat');
  else {
    if (worth.places !== 0)
      said.push(
        worth.places > 0
          ? `without it you finish P${worth.placeWithout}`
          : `without it you would have finished P${worth.placeWithout}`,
      );
    if (Math.abs(worth.collected) >= 1)
      said.push(`${worth.collected > 0 ? '+' : '−'}${Math.abs(Math.round(worth.collected))}c collected`);
    if (said.length === 0)
      said.push(helps ? 'time it saved you' : 'time it cost you');
  }
  return `<div class="worth-row">
    <span class="w-name">${name}<i class="stars">${stars(worth.level)}</i><small>${said.join(' · ')}</small></span>
    <span class="w-bar"><i class="${helps ? '' : 'neg'}" style="${
      helps ? `left:50%;width:${share.toFixed(1)}%` : `right:50%;width:${share.toFixed(1)}%`
    }"></i></span>
    <span class="w-val ${worth.idle ? '' : helps ? 'pos' : 'neg'}">${worth.idle ? '—' : signed(worth.ticks)}</span>
  </div>`;
}

export function mountDebrief(
  parent: HTMLElement,
  hooks: { onNext(): void; onReplay(): void },
): DebriefPanel {
  const element = document.createElement('div');
  element.className = 'debrief';
  parent.appendChild(element);
  let open = false;

  element.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-do]');
    if (button === null) return;
    if (button.dataset['do'] === 'next') hooks.onNext();
    else hooks.onReplay();
  });

  return {
    element,
    get open() {
      return open;
    },
    hide() {
      open = false;
      element.classList.remove('on');
    },
    show({ title, note, debrief, build, next }) {
      open = true;
      const me = debrief.player;
      const field = [...debrief.field].sort((a, b) => a.place - b.place);
      const winner = field[0];
      const alone = field.length === 1;

      const results = field
        .map((ship) => {
          const look = lookOf(ship.id);
          const best = Math.min(...ship.lapTicks);
          return `<div class="d-result${ship.id === me.id ? ' me' : ''}">
            <span class="pos">${ship.place}</span>
            <i style="background:${cssOf(look.primary)}"></i>
            <span>${ship.name} <small style="opacity:.55">${look.team}</small></span>
            <span class="time">best lap ${seconds(best)}s</span>
            <span class="time">${
              ship.place === 1 || winner === undefined
                ? `${seconds(ship.totalTicks)}s`
                : `+${seconds(ship.totalTicks - winner.totalTicks)}s`
            }</span>
          </div>`;
        })
        .join('');

      const most = Math.max(1, ...debrief.worth.map((worth) => Math.abs(worth.ticks)));
      const worth =
        debrief.worth.length === 0
          ? '<p class="hint">Nothing fitted, so nothing to weigh. An empty ship flies, slowly.</p>'
          : debrief.worth.map((row) => worthRow(row, build, most)).join('');

      const sectors = debrief.sectors
        .map((pace) => {
          const delta = pace.mine - pace.best;
          const ahead = delta <= 0;
          return `<div class="s-row">
            <span>S${pace.sector + 1}</span>
            <span>${seconds(pace.mine)}s</span>
            <span>${alone ? '—' : `${seconds(pace.best)}s`}</span>
            <span>${alone ? '' : lookOf(pace.bestBy).tag}</span>
            <span class="${alone ? '' : ahead ? 'best' : 'lost'}">${alone ? '' : signed(delta)}</span>
          </div>`;
        })
        .join('');

      const wide = me.excursions;
      const facts = [
        `Top speed <b>${Math.round(me.topSpeed * TICK_HZ * 10)}</b> m/s`,
        `Off the line <b>${wide}</b> time${wide === 1 ? '' : 's'}, <b>${seconds(me.ticksOutside, 1)}s</b> in all`,
        `<b>${me.bendsWide}</b> of <b>${me.bends}</b> bends run wide`,
        ...(me.wallHits > 0 ? [`Into the wall <b>${me.wallHits}</b> time${me.wallHits === 1 ? '' : 's'}`] : []),
        ...(me.hitsTaken > 0 ? [`Hit <b>${me.hitsTaken}</b> time${me.hitsTaken === 1 ? '' : 's'}`] : []),
        ...(me.hitsDealt > 0 ? [`Landed <b>${me.hitsDealt}</b>`] : []),
        ...(me.shieldSoaked > 0 ? [`Shields soaked <b>${Math.round(me.shieldSoaked)}</b>`] : []),
        ...(me.damageTaken >= 0.5 ? [`<b>${Math.round(me.damageTaken)}</b> damage through to parts`] : []),
        ...(me.collected > 0 ? [`Collected <b>${Math.round(me.collected)}c</b>`] : []),
        `Passes <b>${me.overtakesMade}</b> made, <b>${me.overtakesLost}</b> lost`,
      ];

      element.innerHTML = `
        <div class="d-head">
          <div class="d-place">${alone ? '' : `P${me.place}<small>/${field.length}</small>`}</div>
          <div class="d-what">
            <b>${title}</b>
            <span>${
              note ??
              (me.place === 1
                ? `Won in ${seconds(me.totalTicks)}s.`
                : `${seconds(me.totalTicks - (winner?.totalTicks ?? 0))}s off the win.`)
            }</span>
          </div>
        </div>
        <div class="d-results">${results}</div>
        <div class="d-grid">
          <div>
            <h3>What the heat said</h3>
            ${
              debrief.findings.length === 0
                ? '<p class="hint">Nothing stood out: a clean heat on a build doing what it was bought for.</p>'
                : debrief.findings.map(findingRow).join('')
            }
          </div>
          <div>
            <h3>What each part was worth</h3>
            ${worth}
            <p class="hint">${
              debrief.replayed
                ? 'Measured, not estimated: the heat flown again without each part in turn. To the right of the line is time it saved you.'
                : 'Measured on the build you finished with: you changed it at the pit stop, so this is the heat that build would have flown.'
            }</p>
            <h3>Where the time went</h3>
            <div class="sectors-table">
              <div class="s-row head"><span></span><span>You</span><span>Quickest rival</span><span></span><span>Gap</span></div>
              ${sectors}
            </div>
            <p class="hint d-facts">${facts.join(' · ')}</p>
          </div>
        </div>
        <div class="d-actions">
          <button type="button" data-do="replay">Watch it again</button>
          <button type="button" class="go" data-do="next">${next}</button>
        </div>`;
      element.classList.add('on');
      element.scrollTop = 0;
    },
  };
}
