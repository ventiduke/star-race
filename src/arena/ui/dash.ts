// The dash, on screen: what is said before it, while it is flown, and after.
//
// Before: the circuit from above with a prize on the road off every side, who
// else is going for each, and a button. Tap a prize and the way to it lights
// up on the map — and on the road, once the dash is flown.
//
// While: the view from behind the ship, always, and very little over it: the
// prize being flown for and what it is worth now, a word when the brakes are
// wanted, which side of the road the coming fork wants, and where each hand
// goes.
//
// After: what everybody came away with, and then who the cut took.

import { cssOf, lookOf } from '../../render3d/livery';
import {
  forkAhead,
  kindNow,
  planFor,
  shouldBrake,
  worthNow,
  type Dash,
  type DashTake,
  type Prize,
  type PrizeKind,
} from '../sim/dash';
import { CLASS_NAME, partById } from '../sim/parts';
import type { Season } from '../sim/season';
import { CUT_AFTER, DASH_EDGE, DASH_GATE, DASH_STAGGER, TICK_HZ } from '../sim/tuning';
import { CREDIT } from './icons';
import { mapHtml } from './route';

const KIND_NAME: Record<PrizeKind, string> = { points: 'points', credits: 'credits', xp: 'experience', part: 'component' };
const KIND_SHORT: Record<PrizeKind, string> = { points: 'PTS', credits: CREDIT, xp: 'XP', part: '' };
export const KIND_COLOUR: Record<PrizeKind, string> = { points: '#38d9ff', credits: '#f5a623', xp: '#b6e86a', part: '#ff7ad9' };
const SIDE_NAME: Record<string, string> = { south: 'South', east: 'East', north: 'North', west: 'West' };

const partName = (id: string | undefined): string => (id === undefined || id === '' ? 'Component' : partById(id).name);

/** What a ship has when it has a prize: so much of something, or a component by its name. */
export const prizeText = (kind: PrizeKind, amount: number, part?: string): string =>
  kind === 'part' ? partName(part) : `+${amount} ${KIND_SHORT[kind]}`;

/** What the next ship to a prize would come away with, when this many have been there already. */
const nowText = (prize: Prize, arrivals: number): string =>
  prizeText(kindNow(prize, arrivals), worthNow(prize, arrivals), prize.part);
const nowColour = (prize: Prize, arrivals: number): string => KIND_COLOUR[kindNow(prize, arrivals)];

const nth = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const nameOf = (season: Season, id: string): string =>
  id === 'player' ? 'You' : (season.racers.find((racer) => racer.id === id)?.name ?? id);

/** Before the dash: pick a prize. `mine` is the player's ship in the dash. */
export function briefHtml(season: Season, dash: Dash, mine: number): string {
  const me = dash.ships[mine];
  const plan = me === undefined ? [] : planFor(dash.layout, dash.prizes[me.target]);
  const card = (prize: Prize, p: number): string => {
    // Who is ahead of the player in the queue for this one, and who is behind.
    const going = dash.ships
      .map((ship, k) => ({ ship, k }))
      .filter(({ ship, k }) => ship.target === p && k !== mine);
    const before = going.filter(({ k }) => k < mine).length;
    const chosen = me?.target === p;
    const tags = going
      .map(({ ship, k }) => {
        const look = lookOf(ship.id);
        return `<i class="${k < mine ? 'ahead' : ''}" style="--g:${cssOf(look.primary)}">${look.tag}</i>`;
      })
      .join('');
    return `<button class="arm prize ${chosen ? 'chosen' : ''}" style="--k:${KIND_COLOUR[prize.kind]}" data-do="prize" data-k="${p}">
      <span class="ah"><b>${nowText(prize, 0)}</b>${chosen ? '<em class="flying">Your prize</em>' : ''}</span>
      <span class="what">${SIDE_NAME[prize.side] ?? prize.side} fork, the road to the ${prize.turn > 0 ? 'left' : 'right'}. ${
        prize.kind === 'part'
          ? `A ${CLASS_NAME[partById(prize.part ?? '').cls]} component for the first ship there. Ships after it are paid ${nowText(prize, 1)}, then less.`
          : `${prize.step} less for each ship there before you.`
      }</span>
      <span class="nums"><span class="n ${before === 0 ? 'good' : ''}">${
        before === 0 ? `you would be first: ${nowText(prize, 0)}` : `${before} let go before you: ${nowText(prize, before)} if they all get there`
      }</span></span>
      <span class="going">${tags === '' ? '<i class="none">no rivals</i>' : tags}</span>
    </button>`;
  };
  const cardFor = (side: string): string => {
    const p = dash.prizes.findIndex((prize) => prize.side === side);
    const prize = dash.prizes[p];
    return prize === undefined ? '' : `<section class="fork ${side}"><h3>${SIDE_NAME[side] ?? side}</h3><div class="arms">${card(prize, p)}</div></section>`;
  };
  const wait = mine * DASH_STAGGER;
  return `<div class="routesheet dashbrief">
    <header>
      <b>The dash</b>
      <span class="say"><b class="lost">You fly this one.</b> One prize each: the first you fly through, and then you are done. The bottom of the table goes first — you are let go <b>${nth(mine + 1)} of ${dash.ships.length}</b>${
        wait > 0 ? `, ${wait.toFixed(1)}s after the first` : ''
      }. ${(CUT_AFTER as readonly number[]).includes(season.round) ? 'Then the cut.' : 'Nobody is cut after this one.'}</span>
      <button class="x go" data-do="dashgo">Fly</button>
    </header>
    <div class="routebody">
      ${cardFor('west')}
      <div class="mid">
        ${cardFor('north')}
        <div class="map">${mapHtml(dash.layout, plan, false, 'dashroad')}<span class="mapsay">Hold the <b>left</b> or <b>right</b> side of the screen to move across the road. <b>Both</b> to brake. The side of the road you are on at a fork is the road you take.</span></div>
        ${cardFor('south')}
      </div>
      ${cardFor('east')}
    </div>
  </div>`;
}

/** What the screen says over the dash as it is flown. */
export interface DashHud {
  update(view: DashView): void;
  stop(): void;
}

export interface DashView {
  readonly dash: Dash;
  readonly mine: number;
  /** Which sides of the screen are held. */
  readonly left: boolean;
  readonly right: boolean;
  /** Where each prize is on the screen. */
  readonly marks: readonly { x: number; y: number; visible: boolean }[];
}

export function mountDashHud(root: HTMLElement): DashHud {
  let built = false;
  const cache = new Map<string, string>();
  const q = (sel: string): HTMLElement => root.querySelector(sel) as HTMLElement;
  const put = (key: string, value: string, write: () => void): void => {
    if (cache.get(key) === value) return;
    cache.set(key, value);
    write();
  };
  return {
    update({ dash, mine, left, right, marks }) {
      if (!built) {
        built = true;
        cache.clear();
        root.innerHTML = `<div class="d-goal"></div><div class="d-cue"></div><div class="d-fork"></div>
          <div class="d-bar"><i class="zone"></i><i class="mid"></i><i class="me"></i></div>
          <div class="d-marks"></div>
          <div class="d-hand l"><b>◀</b><span>left</span></div><div class="d-hand r"><b>▶</b><span>right</span></div>
          <div class="d-both">both sides = brake</div>`;
      }
      const me = dash.ships[mine];
      if (me === undefined) return;
      const target = dash.prizes[me.target];
      const taken = dash.prizes[me.took];

      const goal =
        me.done >= 0
          ? taken === undefined
            ? 'Round the lap with nothing'
            : `Yours: <b style="color:${nowColour(taken, me.first ? 0 : 1)}">${prizeText(kindNow(taken, me.first ? 0 : 1), me.got, taken.part)}</b> — done`
          : target === undefined
            ? 'No prize chosen'
            : `For <b style="color:${nowColour(target, dash.taken[me.target] ?? 0)}">${nowText(target, dash.taken[me.target] ?? 0)}</b> at the ${target.side} fork`;
      put('goal', goal, () => {
        q('.d-goal').innerHTML = goal;
      });

      // One thing at a time in the middle of the screen: the wait, the prize, or the brakes.
      const toGo = (me.start - dash.tick) / TICK_HZ;
      const cue =
        me.done >= 0
          ? taken === undefined
            ? 'NOTHING'
            : prizeText(kindNow(taken, me.first ? 0 : 1), me.got, taken.part)
          : toGo > 0
            ? `GO IN ${Math.ceil(toGo * 2) / 2 >= 1 ? Math.ceil(toGo) : toGo.toFixed(1)}`
            : dash.tick < me.stun
              ? 'TOO FAST'
              : shouldBrake(dash, me)
                ? 'BRAKE'
              : dash.tick - me.start < TICK_HZ
                ? 'GO'
                : '';
      const tone =
        me.done >= 0 ? (taken === undefined ? 'none' : 'won') : cue === 'BRAKE' ? 'brake' : cue === 'TOO FAST' ? 'lost' : 'wait';
      put('cue', `${cue}|${tone}`, () => {
        const el = q('.d-cue');
        el.textContent = cue;
        el.className = `d-cue ${tone} ${cue === '' ? 'off' : ''}`;
      });

      // The fork that is coming: which side to be on, and whether the ship is.
      const ahead = me.done >= 0 ? undefined : forkAhead(dash, me);
      const fork =
        ahead === undefined
          ? ''
          : `${ahead.want > 0 ? '◀ LEFT' : 'RIGHT ▶'}|${ahead.wants ? `for ${nowText(ahead.prize, dash.taken[dash.prizes.indexOf(ahead.prize)] ?? 0)}` : 'to stay on the ring'}|${
              me.off * ahead.want > (ahead.wants ? DASH_GATE : -DASH_GATE) ? 'ok' : 'move'
            }`;
      put('fork', fork, () => {
        const el = q('.d-fork');
        const [way, why, state] = fork.split('|');
        el.innerHTML = fork === '' ? '' : `<b>${way}</b><span>${why}</span>`;
        el.className = `d-fork ${fork === '' ? 'off' : (state ?? '')}`;
      });

      // Where the ship is across the road, and where the coming fork wants it: the one thing to steer by.
      const across = (off: number): number => 50 - (off / DASH_EDGE) * 50;
      const zone =
        ahead === undefined
          ? ''
          : ahead.wants
            ? ahead.want > 0
              ? `0|${across(DASH_GATE).toFixed(1)}`
              : `${across(-DASH_GATE).toFixed(1)}|100`
            : ahead.want > 0
              ? `0|${across(-DASH_GATE).toFixed(1)}`
              : `${across(DASH_GATE).toFixed(1)}|100`;
      put('zone', zone, () => {
        const el = q('.d-bar .zone');
        const [from, to] = zone.split('|').map(Number);
        el.style.display = zone === '' ? 'none' : 'block';
        el.style.left = `${from ?? 0}%`;
        el.style.width = `${(to ?? 0) - (from ?? 0)}%`;
      });
      const at = across(me.off).toFixed(1);
      put('at', `${at}|${fork.endsWith('ok')}`, () => {
        const el = q('.d-bar .me');
        el.style.left = `${at}%`;
        el.classList.toggle('ok', fork.endsWith('ok'));
      });

      const signs = dash.prizes
        .map((prize, p) => {
          const at = marks[p];
          if (at === undefined || !at.visible) return '';
          const arrivals = dash.taken[p] ?? 0;
          const worth = worthNow(prize, arrivals);
          return `<i class="${p === me.target ? 'mine' : ''} ${worth === 0 ? 'spent' : ''}" style="left:${at.x.toFixed(0)}px;top:${at.y.toFixed(0)}px;--k:${nowColour(prize, arrivals)}">${nowText(prize, arrivals)}</i>`;
        })
        .join('');
      put('marks', signs, () => {
        q('.d-marks').innerHTML = signs;
      });

      put('hands', `${left}${right}`, () => {
        q('.d-hand.l').classList.toggle('on', left);
        q('.d-hand.r').classList.toggle('on', right);
        q('.d-both').classList.toggle('on', left && right);
      });
    },
    stop() {
      built = false;
      cache.clear();
      root.innerHTML = '';
    },
  };
}

/** After the dash: what everybody took, in the order they were let go, and who the cut took. */
export function doneHtml(season: Season, takes: readonly DashTake[], cuts: readonly string[]): string {
  const mine = takes.find((take) => take.id === 'player');
  const rows = takes
    .map((take, k) => {
      const look = lookOf(take.id);
      const out = cuts.includes(take.id);
      return `<li class="${take.id === 'player' ? 'me' : ''} ${out ? 'cutrow' : ''}" style="--c:${cssOf(look.primary)}">
        <i>${k + 1}</i><span>${nameOf(season, take.id)}${out ? ' <u class="outmark">cut</u>' : ''}</span>
        <em>${take.side === undefined ? '' : `${SIDE_NAME[take.side] ?? take.side} fork`}</em>
        <b style="color:${take.kind === undefined ? 'inherit' : KIND_COLOUR[take.kind]}">${take.kind === undefined ? '—' : prizeText(take.kind, take.amount, take.part)}</b>
      </li>`;
    })
    .join('');
  const cutNames = cuts.map((id) => nameOf(season, id));
  const playerCut = cuts.includes('player');
  return `<div class="sheet dashdone">
    <header class="${mine?.kind !== undefined && mine.amount > 0 ? 'won' : ''}">
      <b>${mine?.kind === undefined ? '—' : prizeText(mine.kind, mine.amount, mine.part)}</b>
      <div><span>The dash · in the order they were let go</span><em>${
        mine?.kind === undefined
          ? 'You came round with nothing.'
          : mine.kind === 'part'
            ? `A component, from the ${mine.side ?? ''} fork: it is on your ship if there was a slot for it, and on the bench if not.`
            : mine.amount === 0
            ? `Nothing left of the ${KIND_NAME[mine.kind]} at the ${mine.side ?? ''} fork: too many were there first.`
            : `${mine.amount} ${mine.amount === 1 && mine.kind !== 'xp' ? KIND_NAME[mine.kind].replace(/s$/, '') : KIND_NAME[mine.kind]}, from the ${mine.side ?? ''} fork.`
      }</em></div>
    </header>
    <ol class="order">${rows}</ol>
    ${
      cuts.length === 0
        ? '<div class="cut none">Nobody is cut this time: the first cut is at the end of the next stage.</div>'
        : `<div class="cut ${playerCut ? 'me' : ''}">The cut, after the prizes: ${cutNames.join(', ').replace(/, ([^,]*)$/, ' and $1')} ${cutNames.length === 1 && !playerCut ? 'is' : 'are'} out.</div>`
    }
    <footer><button data-do="dashdone">Continue</button></footer>
  </div>`;
}
