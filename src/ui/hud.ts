// The broadcast layer: everything drawn over the race that is not the race.
//
// A race you only watch has to explain itself. So this layer answers, all the
// time and without being asked: who is ahead and by how much, what your ship is
// doing right now, which of the parts you bought is working and which is hurt,
// and — in a line from the pit wall — what just happened and why.
//
// It is plain DOM over the canvas. The 3D view tells it where on screen a ship
// or one of its parts is, and this draws the label and the line that tethers
// it; nothing here knows what a camera is. It reads and never writes: every
// number it shows was already in the film.

import type { CameraMode } from '../render3d/stage';

export type Tone = '' | 'good' | 'warn' | 'bad' | 'hot' | 'idle';

export interface HudRow {
  readonly tag: string;
  readonly colour: string;
  readonly isPlayer: boolean;
  readonly place: number;
  readonly gap: string;
  readonly flag?: 'wide' | 'boost' | 'hit' | 'tow' | undefined;
}

export interface HudMeter {
  /** 0 to 1. */
  readonly value: number;
  readonly text: string;
  readonly tone?: '' | 'low' | 'bad' | 'ready';
}

export interface HudPart {
  readonly name: string;
  readonly level: number;
  /** 0 to 1. */
  readonly condition: number;
  readonly note: string;
  readonly state: '' | 'live' | 'struck';
}

/** A label tethered to a point on screen. */
export interface HudLabel {
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly stars: number;
  readonly note: string;
  readonly tone: Tone;
}

/** A name over a rival. */
export interface HudTag {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly gap: string;
  readonly colour: string;
}

export interface HudMark {
  /** 0 to 1 along the film. */
  readonly at: number;
  readonly tone: Tone | 'gate';
}

export interface HudRace {
  readonly title: string;
  readonly sub: string;
  readonly lap: string;
  readonly clock: string;
  readonly sectors: number;
  readonly sector: number;
  readonly rows: readonly HudRow[];
  readonly speed: number;
  readonly status: { readonly text: string; readonly tone: 'on' | 'wide' | 'boost' | 'hit' | 'clean' };
  readonly throttle: number;
  readonly steer: number;
  readonly shield: HudMeter | undefined;
  readonly crew: HudMeter;
  readonly hull: HudMeter;
  readonly charge: (HudMeter & { readonly label: string }) | undefined;
  readonly parts: readonly HudPart[];
  readonly tags: readonly HudTag[];
  readonly radio: { readonly who: string; readonly text: string; readonly tone: Tone } | undefined;
  readonly film: {
    readonly progress: number;
    readonly marks: readonly HudMark[];
    readonly paused: boolean;
    readonly speed: number;
  };
  readonly camera: CameraMode;
}

export interface HudFrame {
  readonly mode: 'race' | 'studio' | 'off';
  readonly width: number;
  readonly height: number;
  /** Labels tethered to the player's ship, and where the ship itself is. */
  readonly labels: readonly HudLabel[];
  readonly focus: { readonly x: number; readonly y: number };
  readonly race?: HudRace | undefined;
  readonly studio?: { readonly title: string; readonly sub: string } | undefined;
}

export interface HudHooks {
  onCamera(mode: CameraMode): void;
  /** Jump the film to a share of its length. */
  onSeek(share: number): void;
  onPause(): void;
  onSpeed(): void;
}

export interface Hud {
  readonly element: HTMLElement;
  update(frame: HudFrame): void;
}

/** A label once it has been given a place to sit. */
export interface Placed {
  readonly label: HudLabel;
  readonly side: 'left' | 'right';
  /** The corner of the label nearest the ship: where its underline starts. */
  readonly x: number;
  readonly y: number;
}

/** How tall a label is, and the least room between two stacked on one side. */
const LABEL_HEIGHT = 30;
const LABEL_GAP = 8;
/** How long the rule under a label is, before the line leaves for the part. */
const UNDERLINE = 58;

/**
 * Give every label a place: half down each side of the ship, in the order the
 * parts sit on screen, never overlapping and never off the edge.
 *
 * A callout layout rather than labels floating at their anchors, because the
 * anchors are a few pixels apart — five parts on a ship twelve units long — and
 * five labels at five neighbouring points is one unreadable knot.
 */
export function placeLabels(
  labels: readonly HudLabel[],
  focus: { x: number; y: number },
  width: number,
  height: number,
  /** How far out from the ship the labels stand, as a share of the view's width. */
  spread = 0.17,
): readonly Placed[] {
  if (labels.length === 0) return [];
  const narrow = width < 560;
  const reach = Math.max(narrow ? 64 : 120, Math.min(320, width * (narrow ? spread + 0.03 : spread)));
  const leftX = Math.max(narrow ? 112 : 150, focus.x - reach);
  const rightX = Math.min(width - (narrow ? 112 : 150), focus.x + reach);

  // Left of the ship goes left — but never more than one over half on a side.
  const sorted = [...labels].sort((a, b) => a.x - b.x);
  const most = Math.ceil(labels.length / 2);
  let lefts = sorted.filter((label) => label.x < focus.x);
  let rights = sorted.filter((label) => label.x >= focus.x);
  while (lefts.length > most) rights = [lefts.pop() as HudLabel, ...rights];
  while (rights.length > most) lefts = [...lefts, rights.shift() as HudLabel];

  const stack = (side: readonly HudLabel[], at: 'left' | 'right'): Placed[] => {
    const ordered = [...side].sort((a, b) => a.y - b.y);
    const step = LABEL_HEIGHT + LABEL_GAP;
    const span = (ordered.length - 1) * step;
    // Centred on the ship, then held inside the view.
    const top = Math.max(
      LABEL_HEIGHT + 6,
      Math.min(height - span - 12, focus.y - span / 2),
    );
    return ordered.map((label, i) => ({
      label,
      side: at,
      x: at === 'left' ? leftX : rightX,
      y: top + i * step,
    }));
  };
  return [...stack(lefts, 'left'), ...stack(rights, 'right')];
}

/** A level, as filled and empty stars. The empties are the same glyph, dimmed. */
export const stars = (n: number, of = 3): string =>
  '★'.repeat(Math.max(0, n)) + `<s>${'★'.repeat(Math.max(0, of - n))}</s>`;

const CAMERAS: readonly { mode: CameraMode; label: string }[] = [
  { mode: 'auto', label: 'Director' },
  { mode: 'chase', label: 'Chase' },
  { mode: 'tv', label: 'Trackside' },
  { mode: 'orbit', label: 'Orbit' },
];

export function mountHud(parent: HTMLElement, hooks: HudHooks): Hud {
  parent.innerHTML = `
    <svg class="h-lines"></svg>
    <div class="h-labels"></div>
    <div class="h-tags"></div>
    <div class="h-studio"><b></b><span></span></div>
    <div class="h-title h-plate"><b></b><span></span><div class="h-sectors"></div></div>
    <div class="h-tower h-plate">
      <div class="h-tower-head"><span class="lap"></span><b class="clock"></b></div>
      <div class="h-rows"></div>
    </div>
    <div class="h-cams">${CAMERAS.map(
      (c) => `<button type="button" data-cam="${c.mode}">${c.label}</button>`,
    ).join('')}</div>
    <div class="h-tele h-plate">
      <div class="h-speed"><b>0</b><span>m/s</span><em>on line</em></div>
      <div class="h-meter" data-m="throttle"><span>Throttle</span><span class="m-bar"><i></i></span><span class="m-val"></span></div>
      <div class="h-meter" data-m="steer"><span>Steer</span><span class="m-bar steer"><i></i></span><span class="m-val"></span></div>
      <div class="h-meter" data-m="shield"><span>Shield</span><span class="m-bar"><i></i></span><span class="m-val"></span></div>
      <div class="h-meter" data-m="crew"><span>Crew</span><span class="m-bar"><i></i></span><span class="m-val"></span></div>
      <div class="h-meter" data-m="hull"><span>Hull</span><span class="m-bar"><i></i></span><span class="m-val"></span></div>
      <div class="h-meter amber" data-m="charge"><span>Charge</span><span class="m-bar"><i></i></span><span class="m-val"></span></div>
    </div>
    <div class="h-parts"></div>
    <div class="h-film">
      <div class="h-play">
        <button type="button" data-play="pause">❚❚</button>
        <button type="button" data-play="speed">×1</button>
      </div>
      <div class="h-reel"><div class="h-marks"></div><div class="played"></div><div class="head"></div></div>
    </div>
    <div class="h-radio h-plate"><span></span><b></b></div>`;

  const q = <T extends Element>(selector: string): T => parent.querySelector(selector) as T;
  const lines = q<SVGSVGElement>('.h-lines');
  const labelBox = q<HTMLElement>('.h-labels');
  const tagBox = q<HTMLElement>('.h-tags');
  const studioTitle = q<HTMLElement>('.h-studio b');
  const studioSub = q<HTMLElement>('.h-studio span');
  const title = q<HTMLElement>('.h-title b');
  const sub = q<HTMLElement>('.h-title span');
  const sectors = q<HTMLElement>('.h-sectors');
  const lap = q<HTMLElement>('.h-tower .lap');
  const clock = q<HTMLElement>('.h-tower .clock');
  const rows = q<HTMLElement>('.h-rows');
  const speed = q<HTMLElement>('.h-speed b');
  const status = q<HTMLElement>('.h-speed em');
  const parts = q<HTMLElement>('.h-parts');
  const radio = q<HTMLElement>('.h-radio');
  const radioWho = q<HTMLElement>('.h-radio span');
  const radioText = q<HTMLElement>('.h-radio b');
  const reel = q<HTMLElement>('.h-reel');
  const marks = q<HTMLElement>('.h-marks');
  const played = q<HTMLElement>('.h-reel .played');
  const head = q<HTMLElement>('.h-reel .head');
  const pause = q<HTMLButtonElement>('[data-play="pause"]');
  const rate = q<HTMLButtonElement>('[data-play="speed"]');

  for (const button of parent.querySelectorAll<HTMLButtonElement>('[data-cam]')) {
    button.addEventListener('click', () => hooks.onCamera(button.dataset['cam'] as CameraMode));
  }
  pause.addEventListener('click', () => hooks.onPause());
  rate.addEventListener('click', () => hooks.onSpeed());

  // The reel is a scrub bar: press or drag anywhere on it to be there.
  let scrubbing = false;
  const seek = (event: PointerEvent): void => {
    const box = reel.getBoundingClientRect();
    hooks.onSeek(Math.max(0, Math.min(1, (event.clientX - box.left) / Math.max(1, box.width))));
  };
  reel.addEventListener('pointerdown', (event) => {
    scrubbing = true;
    reel.setPointerCapture(event.pointerId);
    seek(event);
  });
  reel.addEventListener('pointermove', (event) => {
    if (scrubbing) seek(event);
  });
  const release = (): void => {
    scrubbing = false;
  };
  reel.addEventListener('pointerup', release);
  reel.addEventListener('pointercancel', release);

  // Nothing is written to the page unless it changed: most of this layer is
  // the same from one frame to the next, and a layout a frame is the one thing
  // that would cost the race its frame rate.
  const held = new Map<string, string>();
  const put = (key: string, value: string, write: (value: string) => void): void => {
    if (held.get(key) === value) return;
    held.set(key, value);
    write(value);
  };
  const text = (key: string, element: HTMLElement, value: string): void =>
    put(key, value, (v) => {
      element.textContent = v;
    });
  const html = (key: string, element: Element, value: string): void =>
    put(key, value, (v) => {
      element.innerHTML = v;
    });

  const meter = (name: string, value: HudMeter | undefined, label?: string): void => {
    const element = q<HTMLElement>(`[data-m="${name}"]`);
    put(`m-hidden-${name}`, value === undefined ? '1' : '', (v) => {
      element.hidden = v === '1';
    });
    if (value === undefined) return;
    const fill = element.querySelector('i') as HTMLElement;
    if (name === 'steer') {
      // Positive steer is to the left, so the needle goes left.
      put('m-steer', (50 - value.value * 50).toFixed(1), (v) => {
        fill.style.left = `${v}%`;
      });
    } else {
      put(`m-w-${name}`, (Math.max(0, Math.min(1, value.value)) * 100).toFixed(1), (v) => {
        fill.style.width = `${v}%`;
      });
    }
    text(`m-t-${name}`, element.querySelector('.m-val') as HTMLElement, value.text);
    put(`m-c-${name}`, value.tone ?? '', (v) => {
      element.classList.toggle('low', v === 'low');
      element.classList.toggle('bad', v === 'bad');
      element.classList.toggle('ready', v === 'ready');
    });
    if (label !== undefined) text(`m-l-${name}`, element.firstElementChild as HTMLElement, label);
  };

  /** The tethered labels: an SVG path each, and a block of text at the end of it. */
  const drawLabels = (frame: HudFrame): void => {
    const placed = placeLabels(
      frame.labels,
      frame.focus,
      frame.width,
      frame.height,
      frame.mode === 'studio' ? 0.3 : 0.17,
    );
    let paths = '';
    let blocks = '';
    for (const { label, side, x, y } of placed) {
      const out = side === 'left' ? -1 : 1;
      const far = x + out * UNDERLINE;
      paths += `<path class="${label.tone}" d="M${label.x.toFixed(1)} ${label.y.toFixed(1)} L${x.toFixed(1)} ${y.toFixed(1)} L${far.toFixed(1)} ${y.toFixed(1)}"/><circle class="${label.tone}" cx="${label.x.toFixed(1)}" cy="${label.y.toFixed(1)}" r="2.6"/>`;
      // Text sits on the rule, growing away from the ship.
      const shift = side === 'left' ? 'translate(-100%, -100%)' : 'translate(0, -100%)';
      // Never wider than the room there is between the rule and the edge.
      const room = Math.max(60, (side === 'left' ? x : frame.width - x) - 6);
      blocks += `<div class="h-label ${side} ${label.tone}" style="max-width:${room.toFixed(0)}px;transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px) ${shift}"><b>${label.title}${
        label.stars > 0 ? `<i>${stars(label.stars)}</i>` : ''
      }</b><span>${label.note}</span></div>`;
    }
    html('lines', lines, paths);
    html('labels', labelBox, blocks);
  };

  return {
    element: parent,
    update(frame) {
      put('mode', frame.mode, (mode) => {
        parent.classList.toggle('studio', mode === 'studio');
        parent.classList.toggle('off', mode === 'off');
      });
      if (frame.mode === 'off') {
        html('lines', lines, '');
        html('labels', labelBox, '');
        html('tags', tagBox, '');
        return;
      }
      put('box', `${frame.width}x${frame.height}`, () => {
        lines.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
      });
      drawLabels(frame);

      if (frame.mode === 'studio') {
        html('tags', tagBox, '');
        text('s-title', studioTitle, frame.studio?.title ?? '');
        text('s-sub', studioSub, frame.studio?.sub ?? '');
        return;
      }
      const race = frame.race;
      if (race === undefined) return;

      text('title', title, race.title);
      text('sub', sub, race.sub);
      html(
        'sectors',
        sectors,
        Array.from({ length: race.sectors }, (_, i) =>
          `<i class="${i < race.sector ? 'done' : i === race.sector ? 'now' : ''}"></i>`,
        ).join(''),
      );
      text('lap', lap, race.lap);
      text('clock', clock, race.clock);
      html(
        'rows',
        rows,
        race.rows
          .map(
            (row) => `<div class="h-row${row.isPlayer ? ' me' : ''}">
              <span class="pos">${row.place}</span>
              <span class="chip" style="background:${row.colour}"></span>
              <span class="tag">${row.tag}</span>
              ${row.flag === undefined ? '<span></span>' : `<span class="flag ${row.flag}">${row.flag}</span>`}
              <span class="gap">${row.gap}</span>
            </div>`,
          )
          .join(''),
      );

      text('speed', speed, String(Math.round(race.speed)));
      text('status', status, race.status.text);
      put('status-tone', race.status.tone, (tone) => {
        status.className = tone === 'on' ? '' : tone;
      });
      meter('throttle', {
        value: Math.abs(race.throttle),
        text: race.throttle < -0.02 ? 'Brake' : `${Math.round(race.throttle * 100)}`,
        tone: race.throttle < -0.02 ? 'low' : '',
      });
      meter('steer', {
        value: race.steer,
        text: Math.abs(race.steer) < 0.04 ? '·' : race.steer > 0 ? 'L' : 'R',
      });
      meter('shield', race.shield);
      meter('crew', race.crew);
      meter('hull', race.hull);
      meter('charge', race.charge, race.charge?.label);

      html(
        'parts',
        parts,
        race.parts
          .map((part) => {
            const worn = part.condition < 0.35 ? ' dead' : part.condition < 0.8 ? ' hurt' : '';
            return `<div class="h-part h-plate${worn}${part.state === '' ? '' : ` ${part.state}`}">
              <span class="p-name">${part.name}</span>
              <span class="p-stars">${stars(part.level)}</span>
              <span class="p-bar"><i style="width:${Math.round(part.condition * 100)}%"></i></span>
              <span class="p-note">${part.note}</span>
            </div>`;
          })
          .join(''),
      );

      html(
        'tags',
        tagBox,
        race.tags
          .map(
            (tag) =>
              `<div class="h-tag" style="transform:translate(${tag.x.toFixed(0)}px,${tag.y.toFixed(0)}px) translate(-50%,-100%)"><i style="background:${tag.colour}"></i>${tag.text}<em>${tag.gap}</em></div>`,
          )
          .join(''),
      );

      put('radio-on', race.radio === undefined ? '' : '1', (on) => {
        radio.classList.toggle('on', on === '1');
      });
      if (race.radio !== undefined) {
        text('radio-who', radioWho, race.radio.who);
        text('radio-text', radioText, race.radio.text);
        put('radio-tone', race.radio.tone, (tone) => {
          radio.className = `h-radio h-plate on ${tone}`;
        });
      }

      const share = (Math.max(0, Math.min(1, race.film.progress)) * 100).toFixed(2);
      put('played', share, (v) => {
        played.style.width = `${v}%`;
        head.style.left = `${v}%`;
      });
      html(
        'marks',
        marks,
        race.film.marks
          .map((mark) => `<i class="mark ${mark.tone}" style="left:${(mark.at * 100).toFixed(2)}%"></i>`)
          .join(''),
      );
      text('pause', pause, race.film.paused ? '▶' : '❚❚');
      put('paused', race.film.paused ? '1' : '', (v) => pause.classList.toggle('on', v === '1'));
      text('rate', rate, `×${race.film.speed}`);
      put('camera', race.camera, (mode) => {
        for (const button of parent.querySelectorAll<HTMLButtonElement>('[data-cam]')) {
          button.classList.toggle('on', button.dataset['cam'] === mode);
        }
      });
    },
  };
}
