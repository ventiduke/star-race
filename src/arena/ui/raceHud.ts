// What is drawn over the race.
//
// The rule for this layer is that it says few things and says them where they
// happen. A running order that reshuffles itself when somebody is passed. A
// number and a health bar riding on every ship. The player's own hull, shield
// and abilities along the bottom. And a word at the ship when something big
// happens to it — WRECKED, a damage number, BOOST — and nowhere else.

import type { PartClass } from '../sim/parts';
import { FLAG, type RaceEvent, type ShipFrame } from '../sim/race';
import type { Standing } from './film';
import { CLASS_ICON } from './icons';

export interface HudShip {
  readonly name: string;
  readonly tag: string;
  readonly colour: string;
  /** The racer's own badge, as HTML, to stand before its name in the order: nothing for most. */
  readonly badge?: string;
  readonly isPlayer: boolean;
  readonly hull: number;
  readonly shield: number;
  readonly abilities: readonly { readonly name: string; readonly cls: PartClass }[];
}

export interface HudFrame {
  readonly standings: readonly Standing[];
  readonly frames: readonly ShipFrame[];
  /** Where each ship is on screen, in CSS pixels of the view. */
  readonly screen: readonly { readonly x: number; readonly y: number; readonly visible: boolean }[];
  /** Labels that belong to the track rather than to a ship. */
  readonly marks: readonly {
    readonly x: number;
    readonly y: number;
    readonly visible: boolean;
    readonly text: string;
    /** What kind of stretch it names, for its colour. */
    readonly kind?: string;
  }[];
  readonly laps: number;
  readonly phase: 'hold' | 'racing' | 'done';
  readonly rate: number;
  readonly paused: boolean;
  /**
   * How the race is being looked at this instant: from above, where words are
   * said at the ships, or from among them, where they are said down the side.
   */
  readonly camera: 'pack' | 'chase';
  /** The view the player has chosen, which is what the camera button says: a cut to the finish does not change it. */
  readonly setting?: 'pack' | 'chase';
  /** 0 to 1 through the film. */
  readonly progress: number;
}

/** A rectangle of the view, in its own CSS pixels. */
export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface HudHooks {
  readonly onRate: () => void;
  readonly onPause: () => void;
  readonly onCamera: () => void;
  readonly onSkip: () => void;
  readonly onSound: () => void;
}

export interface RaceHud {
  /** `place` is where the race is flown, said under READY while the lights count: nothing, and nothing is said. */
  start(ships: readonly HudShip[], place?: string): void;
  update(frame: HudFrame): void;
  /** Something happened; `names` are ship names for the ticker. */
  event(event: RaceEvent): void;
  /**
   * What this layer has standing on the view: the running order, the buttons
   * and the player's panel. Anything that rides on the picture — a ship's tag,
   * a stretch's label — keeps out of these.
   */
  furniture(): readonly Box[];
  stop(): void;
}

/** Whether a point is inside any of some boxes, each grown by a margin. */
export function inside(x: number, y: number, boxes: readonly Box[], margin = 0): Box | undefined {
  return boxes.find((box) => x > box.x0 - margin && x < box.x1 + margin && y > box.y0 - margin && y < box.y1 + margin);
}

/**
 * A point moved out of every box it is in, by the shortest way: a tag whose
 * ship is beside the running order stands beside it and not on it.
 */
export function clearOf(x: number, y: number, boxes: readonly Box[], margin: number): { x: number; y: number } {
  let at = { x, y };
  for (let round = 0; round < 3; round += 1) {
    const box = inside(at.x, at.y, boxes, margin);
    if (box === undefined) return at;
    const ways = [
      { x: box.x0 - margin, y: at.y, far: at.x - (box.x0 - margin) },
      { x: box.x1 + margin, y: at.y, far: box.x1 + margin - at.x },
      { x: at.x, y: box.y0 - margin, far: at.y - (box.y0 - margin) },
      { x: at.x, y: box.y1 + margin, far: box.y1 + margin - at.y },
    ];
    const best = ways.reduce((a, b) => (b.far < a.far ? b : a));
    at = { x: best.x, y: best.y };
  }
  return at;
}

const gapText = (gap: number, place: number): string =>
  place === 1 ? 'LEADER' : `+${Math.max(0, gap).toFixed(1)}`;

export function mountRaceHud(root: HTMLElement, hooks: HudHooks): RaceHud {
  let ships: readonly HudShip[] = [];
  let place = '';
  let me = 0;
  let rows: HTMLElement[] = [];
  let tags: HTMLElement[] = [];
  let last: HudFrame | undefined;
  let tickerTimer = 0;
  const cache = new Map<string, string>();
  /** Where the furniture is, measured now and then: it moves only when the screen does. */
  let boxes: readonly Box[] = [];
  let measured = -1;

  /** Write only what changed: most of this screen is the same from frame to frame. */
  const put = (key: string, value: string, write: () => void): void => {
    if (cache.get(key) === value) return;
    cache.set(key, value);
    write();
  };

  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-do]');
    switch (button?.dataset['do']) {
      case 'rate':
        hooks.onRate();
        break;
      case 'pause':
        hooks.onPause();
        break;
      case 'cam':
        hooks.onCamera();
        break;
      case 'skip':
        hooks.onSkip();
        break;
      case 'sound':
        hooks.onSound();
        break;
      default:
        break;
    }
  });

  const q = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector) as T;

  /**
   * A line in the feed down the side: where things are said when the camera is
   * behind the player's ship, and the middle of the screen is the ship.
   */
  const feed = (html: string, tone = ''): void => {
    const box = q('.r-feed');
    const el = document.createElement('div');
    el.className = `r-line ${tone}`;
    el.innerHTML = html;
    box.appendChild(el);
    while (box.children.length > 4) box.firstElementChild?.remove();
    window.setTimeout(() => el.remove(), 2600);
  };

  const pop = (ship: number, text: string, tone: string, big = false): void => {
    // From behind the ship, what happens to it is said beside it, not on top of it.
    if (last?.camera === 'chase' && ship === me) {
      feed(text, tone);
      return;
    }
    const at = last?.screen[ship];
    if (at === undefined || !at.visible) return;
    const el = document.createElement('div');
    el.className = `r-pop ${tone} ${big ? 'big' : ''}`;
    el.textContent = text;
    // A little scatter, so two numbers on one ship in one moment are two numbers.
    const dx = (Math.random() - 0.5) * 26;
    el.style.left = `${at.x + dx}px`;
    el.style.top = `${at.y - 26}px`;
    q('.r-pops').appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  };

  const ticker = (html: string): void => {
    if (last?.camera === 'chase') {
      feed(html);
      return;
    }
    const el = q('.r-ticker');
    el.innerHTML = html;
    el.classList.add('on');
    window.clearTimeout(tickerTimer);
    tickerTimer = window.setTimeout(() => el.classList.remove('on'), 2600);
  };

  const who = (ship: number): string => {
    const s = ships[ship];
    if (s === undefined) return '';
    return `<b style="color:${s.colour}">${s.isPlayer ? 'You' : s.name}</b>`;
  };

  const WEAPON: Record<string, string> = {
    laser: 'laser',
    missile: 'missile',
    mine: 'mine',
    emp: 'EMP',
    debris: 'debris',
    reflect: 'armour',
  };

  return {
    start(next, where = '') {
      ships = next;
      place = where;
      me = Math.max(0, ships.findIndex((ship) => ship.isPlayer));
      cache.clear();
      last = undefined;
      const mine = ships[me];
      root.innerHTML = `
        <div class="r-tower" style="--n:${ships.length}">
          <div class="r-lap"></div>
          ${ships
            .map(
              (ship, i) => `<div class="r-row ${ship.isPlayer ? 'me' : ''}" data-ship="${i}" style="--c:${ship.colour}">
                <i></i><span>${ship.badge ?? ''}${ship.isPlayer ? 'YOU' : ship.tag}</span><em></em><u><s></s></u>
              </div>`,
            )
            .join('')}
        </div>
        <div class="r-ctl">
          <button data-do="pause" class="pause" aria-label="Pause">❚❚</button>
          <button data-do="rate" class="rate" aria-label="Film speed: 1 times">×1</button>
          <button data-do="cam" class="cam" aria-label="Camera: Top down">Top down</button>
          <button data-do="skip" aria-label="Skip to the finish">Skip</button>
          <button data-do="sound" class="snd" title="Sound on or off" aria-label="Sound on or off">♪</button>
        </div>
        <div class="r-tags">
          ${ships
            .map(
              (ship) => `<div class="r-tag ${ship.isPlayer ? 'me' : ''}" style="--c:${ship.colour}">
                <b></b><u><s class="h"></s><s class="s"></s></u><i></i>
              </div>`,
            )
            .join('')}
        </div>
        <div class="r-marks"></div>
        <div class="r-pops"></div>
        <div class="r-feed"></div>
        <div class="r-big"></div>
        <div class="r-ticker"></div>
        <div class="r-me">
          <div class="r-state"></div>
          <div class="r-bars">
            <div class="r-bar hull"><span>Hull</span><u><s></s></u><b></b></div>
            ${(mine?.shield ?? 0) > 0 ? '<div class="r-bar shield"><span>Shield</span><u><s></s></u><b></b></div>' : ''}
          </div>
          <div class="r-abil">
            ${(mine?.abilities ?? [])
              .map(
                (ability) => `<div class="r-ab" style="--k:var(--${ability.cls})">
                  <span class="ico">${CLASS_ICON[ability.cls]}</span><span class="nm">${ability.name}</span><u><s></s></u>
                </div>`,
              )
              .join('')}
          </div>
          <div class="r-film"><s></s></div>
        </div>`;
      rows = [...root.querySelectorAll<HTMLElement>('.r-row')];
      tags = [...root.querySelectorAll<HTMLElement>('.r-tag')];
    },

    update(frame) {
      last = frame;
      put('view', frame.camera, () => {
        root.classList.toggle('chase', frame.camera === 'chase');
      });
      const lead = frame.standings[0];
      put('lap', `${lead?.lap ?? 1}/${frame.laps}/${frame.phase}`, () => {
        q('.r-lap').textContent =
          frame.phase === 'done' ? 'FINISH' : `LAP ${lead?.lap ?? 1}/${frame.laps}`;
      });

      for (const standing of frame.standings) {
        const row = rows[standing.ship];
        const tag = tags[standing.ship];
        const ship = ships[standing.ship];
        const now = frame.frames[standing.ship];
        if (row === undefined || tag === undefined || ship === undefined || now === undefined) continue;
        const down = (now.flags & FLAG.wrecked) !== 0;

        put(`row${standing.ship}`, String(standing.place), () => {
          // The stylesheet decides which way the order runs: down the side
          // on a wide screen, along the top on a tall one.
          row.style.setProperty('--p', String(standing.place - 1));
          (row.querySelector('i') as HTMLElement).textContent = String(standing.place);
        });
        // The place is part of what is written: second by nothing is not the leader.
        put(`gap${standing.ship}`, `${down ? 'x' : ''}${standing.place === 1}${standing.gap.toFixed(1)}${standing.done}`, () => {
          (row.querySelector('em') as HTMLElement).textContent = down
            ? 'WRECKED'
            : standing.done && standing.place > 1
              ? `+${standing.gap.toFixed(1)}`
              : gapText(standing.gap, standing.place);
          row.classList.toggle('down', down);
        });
        const hull = Math.max(0, now.hull / ship.hull);
        put(`rh${standing.ship}`, hull.toFixed(2), () => {
          (row.querySelector('s') as HTMLElement).style.width = `${hull * 100}%`;
          (row.querySelector('s') as HTMLElement).className = hull < 0.34 ? 'low' : '';
        });

        // The tag that rides on the ship.
        const at = frame.screen[standing.ship];
        if (at === undefined || !at.visible) {
          put(`tv${standing.ship}`, '0', () => {
            tag.style.display = 'none';
          });
          continue;
        }
        put(`tv${standing.ship}`, '1', () => {
          tag.style.display = '';
        });
        tag.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
        put(`tp${standing.ship}`, `${standing.place}${down}`, () => {
          (tag.querySelector('b') as HTMLElement).textContent = down ? '✕' : String(standing.place);
          tag.classList.toggle('down', down);
        });
        put(`th${standing.ship}`, hull.toFixed(2), () => {
          const bar = tag.querySelector('.h') as HTMLElement;
          bar.style.width = `${hull * 100}%`;
          bar.classList.toggle('low', hull < 0.34);
        });
        const shield = ship.shield <= 0 ? 0 : Math.max(0, now.shield / ship.shield);
        put(`ts${standing.ship}`, shield.toFixed(2), () => {
          (tag.querySelector('.s') as HTMLElement).style.width = `${shield * 100}%`;
        });
      }

      // The player's own numbers.
      const mine = frame.frames[me];
      const ship = ships[me];
      if (mine !== undefined && ship !== undefined) {
        put('mh', mine.hull.toFixed(0), () => {
          const bar = q('.r-bar.hull');
          (bar.querySelector('s') as HTMLElement).style.width = `${Math.max(0, mine.hull / ship.hull) * 100}%`;
          (bar.querySelector('b') as HTMLElement).textContent = `${Math.ceil(Math.max(0, mine.hull))}`;
          bar.classList.toggle('low', mine.hull / ship.hull < 0.34);
        });
        if (ship.shield > 0) {
          put('ms', mine.shield.toFixed(0), () => {
            const bar = q('.r-bar.shield');
            (bar.querySelector('s') as HTMLElement).style.width = `${Math.max(0, mine.shield / ship.shield) * 100}%`;
            (bar.querySelector('b') as HTMLElement).textContent = `${Math.round(mine.shield)}`;
          });
        }
        root.querySelectorAll<HTMLElement>('.r-ab').forEach((el, i) => {
          const charge = mine.charge[i] ?? 0;
          put(`ab${i}`, charge.toFixed(2), () => {
            (el.querySelector('s') as HTMLElement).style.width = `${charge * 100}%`;
            el.classList.toggle('ready', charge >= 1);
          });
        });
        const states: string[] = [];
        if ((mine.flags & FLAG.wrecked) !== 0) states.push('<span class="bad">WRECKED</span>');
        if ((mine.flags & FLAG.boost) !== 0) states.push('<span class="good">BOOST</span>');
        if ((mine.flags & FLAG.tow) !== 0) states.push('<span class="good">TOW</span>');
        if ((mine.flags & FLAG.surge) !== 0) states.push('<span class="good">SURGE</span>');
        if ((mine.flags & FLAG.sling) !== 0) states.push('<span class="good">SLING</span>');
        if ((mine.flags & FLAG.slowed) !== 0) states.push('<span class="bad">SLOWED</span>');
        if ((mine.flags & FLAG.tempo) !== 0) states.push('<span class="good">MOMENTUM</span>');
        if ((mine.flags & FLAG.vault) !== 0) states.push('<span class="good">VAULT</span>');
        if ((mine.flags & FLAG.wide) !== 0) states.push('<span class="warn">WIDE</span>');
        if ((mine.flags & FLAG.debris) !== 0) states.push('<span class="warn">DEBRIS</span>');
        if ((mine.flags & FLAG.storm) !== 0) states.push('<span class="storm">CHARGING</span>');
        if ((mine.flags & FLAG.dock) !== 0) states.push('<span class="good">MENDING</span>');
        put('state', states.join(''), () => {
          q('.r-state').innerHTML = states.join('');
        });
      }

      const marks = frame.marks
        .filter((mark) => mark.visible)
        .map(
          (mark) =>
            `<span class="${mark.kind ?? ''}" style="left:${mark.x.toFixed(0)}px;top:${mark.y.toFixed(0)}px">${mark.text}</span>`,
        )
        .join('');
      put('marks', marks, () => {
        q('.r-marks').innerHTML = marks;
      });

      // A label takes the place of what is written on a button, so it has to say what the button says.
      put('rate', `${frame.rate}`, () => {
        q('.rate').textContent = `×${frame.rate}`;
        q('.rate').setAttribute('aria-label', `Film speed: ${frame.rate} times`);
      });
      put('pause', `${frame.paused}`, () => {
        q('.pause').textContent = frame.paused ? '▶' : '❚❚';
        q('.pause').setAttribute('aria-label', frame.paused ? 'Play' : 'Pause');
      });
      put('cam', frame.setting ?? frame.camera, () => {
        // Says what is showing, not what the next press would show.
        const showing = (frame.setting ?? frame.camera) === 'pack' ? 'Top down' : 'Follow';
        q('.cam').textContent = showing;
        q('.cam').setAttribute('aria-label', `Camera: ${showing}`);
      });
      (q('.r-film').firstElementChild as HTMLElement).style.width = `${(frame.progress * 100).toFixed(1)}%`;
      put('big', frame.phase, () => {
        const big = q('.r-big');
        big.textContent = frame.phase === 'hold' ? 'READY' : frame.phase === 'racing' ? 'GO' : '';
        big.className = `r-big ${frame.phase}`;
        // Where this is, while the camera goes round it: each stage of a season is flown somewhere else.
        if (frame.phase === 'hold' && place !== '') {
          const where = document.createElement('span');
          where.textContent = place;
          big.append(where);
        }
        // Said in the gap between the running order and the buttons, where there is one beside the other.
        const view = root.getBoundingClientRect();
        const tower = q('.r-tower').getBoundingClientRect();
        const buttons = q('.r-ctl').getBoundingClientRect();
        const gap = buttons.left - tower.right;
        const abreast = tower.bottom > buttons.top && gap > 0;
        big.style.left = abreast ? `${((tower.right + buttons.left) / 2 - view.left).toFixed(0)}px` : '';
        big.style.fontSize = abreast && gap < 230 ? `${Math.max(16, Math.floor(gap / 7))}px` : '';
      });
    },

    event(event) {
      switch (event.kind) {
        case 'wreck': {
          pop(event.ship, 'WRECKED', 'bad', true);
          const by =
            event.other >= 0
              ? `${who(event.other)}'s ${WEAPON[event.what] ?? 'shot'} wrecked ${who(event.ship)}`
              : `${who(event.ship)} wrecked in the ${WEAPON[event.what] ?? 'debris'}`;
          ticker(by);
          break;
        }
        case 'hit':
          // Every real hit is shown where it lands; the debris only on the player.
          if (event.what === 'debris') {
            if (event.ship === me) pop(event.ship, `−${Math.round(event.amount)}`, 'warn');
          } else if (event.ship === me || event.other === me || event.amount >= 30) {
            pop(event.ship, `−${Math.round(event.amount)}`, 'bad');
          }
          break;
        case 'miss':
          if (event.ship === me || event.other === me) pop(event.ship, 'MISS', 'faint');
          break;
        case 'thread':
          if (event.ship === me) pop(event.ship, 'THREADED', 'good');
          break;
        case 'boost':
          if (event.ship === me) pop(event.ship, 'BOOST', 'good');
          break;
        case 'repair':
          if (event.ship === me) pop(event.ship, `+${Math.round(event.amount)}`, 'good');
          break;
        case 'wide':
          if (event.ship === me) pop(event.ship, 'WIDE', 'warn');
          break;
        case 'salvage':
          if (event.ship === me) pop(event.ship, `+${event.amount} CREDIT`, 'gold');
          break;
        case 'pass':
          if (event.ship === me) ticker(`${who(me)} passed ${who(event.other)}`);
          else if (event.other === me) ticker(`${who(event.ship)} got past ${who(me)}`);
          break;
        case 'lap':
          if (event.ship === me) ticker(`Your lap: <b>${event.amount.toFixed(2)}s</b>`);
          break;
        case 'finish':
          if (event.ship === me) ticker(`${who(me)} finished <b>P${event.amount}</b>`);
          break;
        default:
          break;
      }
    },

    furniture() {
      const now = performance.now();
      if (measured >= 0 && now - measured < 400) return boxes;
      measured = now;
      const frame = root.getBoundingClientRect();
      boxes = ['.r-tower', '.r-ctl', '.r-me', '.r-state']
        .map((selector) => root.querySelector<HTMLElement>(selector)?.getBoundingClientRect())
        .filter((box): box is DOMRect => box !== undefined && box.width > 0 && box.height > 0)
        .map((box) => ({ x0: box.left - frame.left, y0: box.top - frame.top, x1: box.right - frame.left, y1: box.bottom - frame.top }));
      return boxes;
    },

    stop() {
      measured = -1;
      boxes = [];
      window.clearTimeout(tickerTimer);
      root.innerHTML = '';
      rows = [];
      tags = [];
      cache.clear();
    },
  };
}
