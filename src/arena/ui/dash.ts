// The dash, on screen. A different mode, and it looks like one: flat, from
// straight above, the whole thing in view at once — a road that forks into
// sixteen, a reward at the end of each, and every ship a coloured arrowhead.
//
// The same picture is the briefing and the game. Before the start a reward is
// tapped to choose it and the way to it lights up; after, the two sides of the
// screen are left and right, and both together are the brakes.
//
// Drawn on a canvas of its own, in two dimensions, because nothing in it has a
// third: the 3D stage is not used here at all.

import { cssOf, lookOf } from '../../render3d/livery';
import { badgeOf, titleOf } from './looks';
import { contractsDoneHtml, renownAside, type RoundRenown } from './pass';
import {
  EDGES,
  edgeOf,
  gone,
  LEAVES,
  nodeAt,
  placeOf,
  shouldBrake,
  targetOf,
  type Dash,
  type DashTake,
  type PrizeKind,
  type Reward,
} from '../sim/dash';
import { copiesToNext, starsOf } from '../sim/build';
import { builtOf, type Garage } from '../sim/garage';
import { partById } from '../sim/parts';
import { playerOf, type Season } from '../sim/season';
import { DASH_FORKS, DASH_RISE, DASH_TIMER, DASH_WIDTH, KIT, TICK_HZ } from '../sim/tuning';
import { CREDIT } from './icons';
import type { SheetSpec } from './sheet';
import { arrivalOf } from './shop';

const KIND_SHORT: Record<PrizeKind, string> = { points: 'PTS', credits: CREDIT, xp: 'XP', part: '' };
export const KIND_COLOUR: Record<PrizeKind, string> = { points: '#38d9ff', credits: '#f5a623', xp: '#b6e86a', part: '#ff7ad9' };

const partName = (id: string | undefined): string => (id === undefined || id === '' ? 'Part' : partById(id).name);

/** What a reward is, in a few characters: so much of something, or a part by its name. */
export const rewardText = (reward: { kind: PrizeKind; amount: number; part?: string }): string =>
  reward.kind === 'part' ? partName(reward.part) : `+${reward.amount} ${KIND_SHORT[reward.kind]}`;

const nameOf = (season: Season, id: string): string =>
  id === 'player' ? 'You' : (season.racers.find((racer) => racer.id === id)?.name ?? id);

// ---------------------------------------------------------------------------
// The picture
// ---------------------------------------------------------------------------

/** How far it is from the first fork to the rewards. */
const HEIGHT = DASH_RISE.slice(0, DASH_FORKS).reduce((sum, rise) => sum + rise, 0);
/** Room below the first fork for the ships that have not been let go yet. */
const GRID = 300;

export interface DashFrame {
  readonly dash: Dash;
  readonly mine: number;
  /** Whether the clock has started: before it, a reward can be tapped. */
  readonly started: boolean;
  readonly width: number;
  readonly height: number;
  /** Device pixels to a CSS pixel. */
  readonly ratio: number;
}

/** Where things are on the canvas, for the picture and for a tap on it. */
interface View {
  readonly px: (x: number) => number;
  readonly py: (y: number) => number;
  /** How wide a reward's box is, and how tall. */
  readonly box: { w: number; h: number };
}

function viewOf(width: number, height: number): View {
  // The rewards along the top with room for their names; the grid at the bottom; the road between, stretched to fit.
  const top = Math.min(58, height * 0.17);
  const bottom = 8;
  const side = Math.max(10, width * 0.012);
  const sx = (width - side * 2) / DASH_WIDTH;
  const sy = (height - top - bottom) / (HEIGHT + GRID);
  return {
    px: (x) => width / 2 + x * sx,
    py: (y) => height - bottom - (y + GRID) * sy,
    box: { w: (DASH_WIDTH / LEAVES) * sx - 3, h: top - 6 },
  };
}

/** Which reward a point on the screen is on, or -1: for choosing one before the start. */
export function rewardAt(x: number, y: number, width: number, height: number): number {
  const view = viewOf(width, height);
  // Anywhere in a reward's column, from the top of the screen down to a little below its box.
  if (y > view.py(HEIGHT) + view.box.h * 0.9) return -1;
  for (let leaf = 0; leaf < LEAVES; leaf += 1) {
    if (Math.abs(x - view.px(nodeAt(DASH_FORKS, leaf).x)) <= view.box.w / 2 + 1.5) return leaf;
  }
  return -1;
}

function road(ctx: CanvasRenderingContext2D, view: View, points: readonly { x: number; y: number }[]): void {
  ctx.beginPath();
  points.forEach((point, i) => {
    if (i === 0) ctx.moveTo(view.px(point.x), view.py(point.y));
    else ctx.lineTo(view.px(point.x), view.py(point.y));
  });
  ctx.stroke();
}

/** A part's name, on as many lines as it has words: a reward's box is narrow. */
const linesOf = (reward: Reward): string[] =>
  reward.kind === 'part' ? partName(reward.part).toUpperCase().split(' ') : [rewardText(reward)];

/** Draw one instant of the dash. */
export function drawDash(ctx: CanvasRenderingContext2D, frame: DashFrame): void {
  const { dash, mine, width, height, ratio } = frame;
  const view = viewOf(width, height);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const me = dash.ships[mine];

  // Every road, plain.
  ctx.strokeStyle = 'rgba(159, 212, 232, 0.2)';
  ctx.lineWidth = Math.max(3, width * 0.007);
  for (const level of EDGES) for (const edge of level) road(ctx, view, edge.points);
  // The lead-in, from the grid to the first fork.
  road(ctx, view, [{ x: 0, y: -GRID * 0.92 }, { x: 0, y: 0 }]);

  // The way the player's ship is going: the only road that is lit.
  if (me !== undefined && me.done < 0) {
    ctx.strokeStyle = '#38d9ff';
    ctx.shadowColor = '#38d9ff';
    ctx.shadowBlur = 12;
    ctx.lineWidth = Math.max(4.5, width * 0.009);
    for (let level = Math.max(0, me.level); level < DASH_FORKS; level += 1) road(ctx, view, edgeOf(me.turns, level).points);
    if (me.level < 0) road(ctx, view, [{ x: 0, y: -GRID * 0.92 }, { x: 0, y: 0 }]);
    ctx.shadowBlur = 0;
  }

  // The forks.
  ctx.fillStyle = 'rgba(223, 231, 238, 0.55)';
  for (let level = 0; level < DASH_FORKS; level += 1) {
    for (let i = 0; i < 1 << level; i += 1) {
      const node = nodeAt(level, i);
      ctx.beginPath();
      ctx.arc(view.px(node.x), view.py(node.y), 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The rewards, along the top.
  const target = me === undefined || me.done >= 0 ? -1 : targetOf(me);
  const font = Math.max(8, Math.min(12, view.box.w * 0.24));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  dash.rewards.forEach((reward, leaf) => {
    const node = nodeAt(DASH_FORKS, leaf);
    const x = view.px(node.x);
    const y = view.py(node.y) - 4 - view.box.h / 2;
    const taken = dash.claimed[leaf] ?? -1;
    const colour = KIND_COLOUR[reward.kind];
    const mineHere = leaf === target;
    ctx.globalAlpha = taken >= 0 ? 0.4 : 1;
    ctx.fillStyle = mineHere ? colour : 'rgba(16, 22, 30, 0.95)';
    ctx.strokeStyle = colour;
    ctx.lineWidth = mineHere ? 2.5 : 1;
    ctx.beginPath();
    ctx.rect(x - view.box.w / 2, y - view.box.h / 2, view.box.w, view.box.h);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = mineHere ? '#0b1016' : colour;
    const lines = linesOf(reward);
    const size = reward.kind === 'part' ? font * 0.82 : font * 1.2;
    ctx.font = `700 ${size.toFixed(1)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    lines.forEach((line, i) => {
      ctx.fillText(line, x, y + (i - (lines.length - 1) / 2) * size * 1.08, view.box.w - 4);
    });
    ctx.globalAlpha = 1;
    // Whose it is, once it is somebody's.
    if (taken >= 0) {
      const owner = dash.ships[taken];
      const look = lookOf(owner?.id ?? '');
      ctx.fillStyle = cssOf(look.primary);
      ctx.fillRect(x - view.box.w / 2, y + view.box.h / 2 - font * 1.15, view.box.w, font * 1.15);
      ctx.fillStyle = '#06090f';
      ctx.font = `700 ${(font * 0.95).toFixed(1)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      ctx.fillText(owner?.id === 'player' ? 'YOU' : look.tag, x, y + view.box.h / 2 - font * 0.55, view.box.w - 2);
    }
  });

  // Who is heading where: a pip in each ship's colour under the reward it is going for.
  const heading = new Map<number, string[]>();
  dash.ships.forEach((ship) => {
    if (ship.done >= 0) return;
    const leaf = targetOf(ship);
    heading.set(leaf, [...(heading.get(leaf) ?? []), cssOf(lookOf(ship.id).primary)]);
  });
  for (const [leaf, colours] of heading) {
    const node = nodeAt(DASH_FORKS, leaf);
    colours.forEach((colour, i) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(view.px(node.x) + (i - (colours.length - 1) / 2) * 9, view.py(node.y) + 5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // The ships: the player's last, so that it is on top.
  const order = dash.ships.map((_, i) => i).sort((a, b) => (a === mine ? 1 : 0) - (b === mine ? 1 : 0));
  for (const i of order) {
    const ship = dash.ships[i];
    if (ship === undefined) continue;
    // A ship that has its reward has gone into it.
    if (ship.done >= 0 && ship.got >= 0) continue;
    const at = placeOf(dash, ship, i);
    const look = lookOf(ship.id);
    const x = view.px(at.x);
    const y = view.py(at.y);
    // The picture is stretched, so a heading on the road is not quite a heading on the screen.
    const ahead = { x: view.px(at.x + Math.cos(at.heading) * 10), y: view.py(at.y + Math.sin(at.heading) * 10) };
    const angle = Math.atan2(ahead.y - y, ahead.x - x);
    const size = i === mine ? Math.max(9, width * 0.014) : Math.max(6.5, width * 0.01);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.75, size * 0.7);
    ctx.lineTo(-size * 0.4, 0);
    ctx.lineTo(-size * 0.75, -size * 0.7);
    ctx.closePath();
    ctx.fillStyle = cssOf(look.primary);
    ctx.globalAlpha = ship.late ? 0.45 : 1;
    ctx.fill();
    ctx.lineWidth = i === mine ? 2.5 : 1;
    ctx.strokeStyle = i === mine ? '#ffffff' : 'rgba(6, 9, 15, 0.9)';
    ctx.stroke();
    if (i === mine && (look.pattern ?? 'solid') !== 'solid') {
      // The player's own marker wears its trim: a line of it down the middle, nose to tail.
      ctx.beginPath();
      ctx.moveTo(size * 0.62, 0);
      ctx.lineTo(-size * 0.3, 0);
      ctx.lineWidth = Math.max(2, size * 0.22);
      ctx.strokeStyle = cssOf(look.accent);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    if (i === mine) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, size * 1.7, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------------------
// What is said over it
// ---------------------------------------------------------------------------

export interface DashHud {
  update(view: DashHudView): void;
  stop(): void;
}

export interface DashHudView {
  readonly dash: Dash;
  readonly mine: number;
  readonly started: boolean;
  readonly left: boolean;
  readonly right: boolean;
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
    update({ dash, mine, started, left, right }) {
      if (!built) {
        built = true;
        cache.clear();
        root.innerHTML = `<div class="d-say"></div><div class="d-clock"></div><div class="d-cue"></div>
          <button class="d-go" data-do="dashgo">Go</button>
          <div class="d-hand l"><b>◀</b><span>left</span></div><div class="d-hand r"><b>▶</b><span>right</span></div>
          <div class="d-both">both = brake</div>`;
      }
      const me = dash.ships[mine];
      if (me === undefined) return;
      const reward = dash.rewards[targetOf(me)];
      const mineNow = me.got >= 0 ? dash.rewards[me.got] : undefined;
      const place = `${mine + 1}${mine === 0 ? 'st' : mine === 1 ? 'nd' : mine === 2 ? 'rd' : 'th'} of ${dash.ships.length}`;

      const say = !started
        ? `<b>The dash.</b> Tap a reward to go for it. One each: the first ship there has it. Miss, and you are given one of what is left. The bottom of the table goes first — you go <b>${place}</b>. The pips show where everybody is heading. Nobody is cut after it.`
        : me.done >= 0
          ? mineNow !== undefined
            ? `Yours: <b style="color:${KIND_COLOUR[mineNow.kind]}">${rewardText(mineNow)}</b>`
            : 'Somebody was there first. You will be given one of what is left.'
          : reward === undefined
            ? ''
            : `Going for <b style="color:${KIND_COLOUR[reward.kind]}">${rewardText(reward)}</b>${
                (dash.claimed[targetOf(me)] ?? -1) >= 0
                  ? ' — <b class="gone">taken: turn off</b>'
                  : gone(dash, me, mine, targetOf(me))
                    ? ' — <b class="gone">somebody ahead wants it</b>'
                    : ''
              }`;
      put('say', `${started}|${say}`, () => {
        const el = q('.d-say');
        el.innerHTML = say;
        // Before the start there are no hands to keep clear of: it sits in the corner.
        el.classList.toggle('brief', !started);
      });

      const left_s = Math.max(0, DASH_TIMER - dash.tick / TICK_HZ);
      const clock = started ? `${Math.ceil(left_s)}` : '';
      put('clock', `${clock}|${left_s < 8}`, () => {
        const el = q('.d-clock');
        el.textContent = clock === '' ? '' : `${clock}s`;
        el.className = `d-clock ${left_s < 8 ? 'low' : ''}`;
      });

      // One thing at a time: the wait, the brakes, or what happened.
      const toGo = (me.start - dash.tick) / TICK_HZ;
      const cue = !started
        ? ''
        : me.done >= 0
          ? mineNow !== undefined
            ? rewardText(mineNow).toUpperCase()
            : 'TOO LATE'
          : toGo > 0
            ? `GO IN ${Math.ceil(toGo)}`
            : dash.tick < me.stun
              ? 'RAN WIDE'
              : shouldBrake(me)
                ? 'BRAKE'
                : '';
      const tone =
        me.done >= 0 ? (mineNow !== undefined ? 'won' : 'none') : cue === 'BRAKE' ? 'brake' : cue === 'RAN WIDE' ? 'lost' : 'wait';
      put('cue', `${cue}|${tone}`, () => {
        const el = q('.d-cue');
        el.textContent = cue;
        el.className = `d-cue ${tone} ${cue === '' ? 'off' : ''}`;
      });

      put('go', `${started}`, () => {
        q('.d-go').style.display = started ? 'none' : 'block';
        q('.d-hand.l').style.display = started ? 'flex' : 'none';
        q('.d-hand.r').style.display = started ? 'flex' : 'none';
        q('.d-both').style.display = started ? 'block' : 'none';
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

// ---------------------------------------------------------------------------
// Afterwards
// ---------------------------------------------------------------------------

/**
 * What became of a part the dash gave the player, read from the garage before
 * and after — never from what the rule of the day says should have happened:
 * it is on the ship, or on the bench, or it added a star, or it is a spare
 * that waits; and when there was nowhere for it, it was paid out in credits
 * instead, and the sheet has to say which.
 */
export function prizeLanding(before: Garage, after: Garage, id: string): { text: string; cashed: number } {
  const arrival = arrivalOf(before, after, id);
  if (arrival === undefined) {
    const cashed = Math.max(0, after.credits - before.credits);
    const held = builtOf(before, id);
    return {
      cashed,
      text:
        held !== undefined && copiesToNext(held.copies) === 0
          ? `Yours already has every star, so there was nothing to add: it was paid out instead, ${CREDIT} ${cashed}.`
          : `No room for it on the ship or the bench, so it could not be kept: it was paid out instead, ${CREDIT} ${cashed}.`,
    };
  }
  if (arrival.to === 'wait') {
    const held = builtOf(after, id);
    const next = '★'.repeat(held === undefined ? 1 : Math.min(3, starsOf(held.copies) + 1));
    return { cashed: 0, text: `A spare for yours: ${arrival.held} of ${KIT} toward ${next}, waiting on the bench.` };
  }
  const stars = '★'.repeat(arrival.stars);
  const onShip = arrival.to === 'ship';
  return {
    cashed: 0,
    text: arrival.starred
      ? `It added a star to yours: it is ${stars} now${onShip ? '' : ', on the bench'}.`
      : onShip
        ? 'A mod, working at once: it is on your ship.'
        : 'A mod — on the bench, because no slot is free. Fit it in the garage.',
  };
}

/**
 * What everybody took, in the order they were let go, as a sheet. Nobody is
 * cut here: a cut falls on the race before. `after` is the season once the
 * prizes have been handed out.
 */
export function dashDoneSheet(before: Season, after: Season, takes: readonly DashTake[], renown?: RoundRenown): SheetSpec {
  const mine = takes.find((take) => take.id === 'player');
  const rows = takes
    .map((take, k) => {
      const look = lookOf(take.id);
      return `<li class="${take.id === 'player' ? 'me' : ''}" style="--c:${cssOf(look.primary)}">
        <i>${k + 1}</i><span>${badgeOf(take.id)}${nameOf(before, take.id)}${titleOf(take.id)}</span>
        <em>${take.leftover ? 'left over' : ''}</em>
        <b style="color:${KIND_COLOUR[take.kind]}">${rewardText(take)}</b>
      </li>`;
    })
    .join('');
  const landing =
    mine === undefined || mine.kind !== 'part' || mine.part === undefined || mine.part === ''
      ? undefined
      : prizeLanding(playerOf(before).garage, playerOf(after).garage, mine.part);
  const how =
    mine === undefined
      ? ''
      : mine.leftover
        ? 'You did not get to one of your own in time: this is one of what was left.'
        : 'You were first to it.';
  return {
    kind: 'dashdone',
    ...(mine !== undefined && !mine.leftover ? { tone: 'won' as const } : {}),
    title: mine === undefined ? '—' : rewardText(mine),
    label: 'The dash · in the order they were let go',
    detail: [how, landing?.text ?? ''].filter((line) => line !== '').join(' '),
    aside: `${landing !== undefined && landing.cashed > 0 ? `<b>+${CREDIT} ${landing.cashed}</b><span>paid out instead</span>` : ''}${renownAside(renown)}`,
    body: `${contractsDoneHtml(renown)}<ol class="res-order res-takes">${rows}</ol>`,
    actions: [{ act: 'dashdone', label: 'Continue' }],
  };
}
