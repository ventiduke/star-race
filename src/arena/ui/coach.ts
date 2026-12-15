// The first season's coach marks: five things said once each, beside what
// they are about — the Shop button, a Buy, the set step on a card, Race, and
// the Renown a round's sheet says it earned.
//
// A mark never stands in the way. It is laid beside its thing, never over
// it, and a finger goes straight through it to whatever is under it: only
// its own "Got it" can be pressed. It is put away for good (the profile's
// `seen`) when its thing is done, when "Got it" is pressed, or when the
// screen it was on is left while it was showing: said once means once.
//
// It reads the page, not the game: which screen is up, and where the thing it
// is about is drawn. So nothing that draws a screen has to know about it.

import { COACH, type Coach, type Hint } from '../meta/profile';
import { KIT, SET_SIZES, SHOP_SIZE } from '../sim/tuning';
import { wordOf } from './partText';

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What each mark says: a sentence or two, the numbers the rules' own. */
export const COACH_TEXT: Readonly<Record<Coach, string>> = {
  shop: `Parts are bought here: ${wordOf(SHOP_SIZE)} on offer, new after every race.`,
  buy: `One copy of a part is a ★ mod and fits at once. ${capital(wordOf(KIT))} more copies add a star.`,
  step: `${capital(wordOf(SET_SIZES[0]))} mods of one faction make a set. This counts yours, and says what the set gives.`,
  // The button it points at says Pacing lap the first time it is said, and Race or Solo run after: the mark names none of them.
  race: 'Your ship races itself. Send it out when it is ready: the shop is new after every race.',
  renown: 'Renown goes to the pass when the season ends. Its tiers give things to wear, never speed.',
};

/** Where each mark stands: what it points at, and on which side of it it is laid first. */
const SPOT: Readonly<Record<Coach, { readonly at: string; readonly side: 'above' | 'below' }>> = {
  shop: { at: '#deck [data-do=openshop]', side: 'above' },
  buy: { at: '#shop .c-buy[data-do=buy]', side: 'above' },
  step: { at: '#shop .s-card:not(.sold) .c-set .c-tie', side: 'above' },
  race: { at: '#deck [data-do=race]', side: 'above' },
  renown: { at: '#modal.on .sh-aside .rn:not(.none)', side: 'below' },
};

/** Which screen a mark belongs to: it is said only there. */
const ON: Readonly<Record<Coach, 'garage' | 'shop' | 'results'>> = {
  shop: 'garage',
  buy: 'shop',
  step: 'shop',
  race: 'garage',
  renown: 'results',
};

/** What must have been said before a mark is: the shop before a buy, a buy before the set, the shop before Race. */
const AFTER: Readonly<Record<Coach, readonly Coach[]>> = {
  shop: [],
  buy: ['shop'],
  step: ['buy'],
  race: ['shop'],
  renown: [],
};

/**
 * The mark to say now, on this screen, given what has been put away: the
 * first in order that is not, whose screen this is and whose marks before it
 * have been. Pure, so it can be asked without a page.
 */
export function coachDue(seen: readonly Hint[], screen: 'garage' | 'shop' | 'results' | undefined, present: (mark: Coach) => boolean = () => true): Coach | undefined {
  if (screen === undefined) return undefined;
  return COACH.find((mark) => !seen.includes(mark) && ON[mark] === screen && AFTER[mark].every((before) => seen.includes(before)) && present(mark));
}

/** Which taps do a mark's thing, or leave its screen: the `data-do` of the tap, and the marks it puts away. */
export function coachDoneBy(act: string, showing: Coach | undefined): readonly Coach[] {
  const left = (marks: readonly Coach[]): readonly Coach[] => (showing !== undefined && marks.includes(showing) ? [showing] : []);
  switch (act) {
    case 'openshop':
      return ['shop'];
    case 'buy':
      return ['buy', ...left(['step'])];
    case 'closeshop':
      return left(['buy', 'step']);
    case 'race':
      // Racing is what the Race mark asks for, and leaves the garage: whatever was said there has been.
      return ['race', ...left(['shop'])];
    case 'continue':
    case 'replay':
      return left(['renown']);
    case 'coach-x':
      return left(COACH);
    default:
      return [];
  }
}

/** A box on the screen, in pixels. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where a mark is laid: its box's corner, the side of its thing it is on, and which end its Got it is at. */
export interface Placing {
  readonly left: number;
  readonly top: number;
  readonly side: 'above' | 'below';
  readonly x: 'end' | 'start';
}

/**
 * Where to lay a mark of `size` beside `anchor`, on the glass: on its own side
 * of the thing if there is room, else the other — and, of the places there,
 * the first in which its Got it button stands over nothing else that can be
 * tapped (`covers`). The bubble lets a finger through; its button does not, so
 * a Got it over a rival's row or a card would take the tap meant for it.
 * Where every place covers something, the first is taken. Pure: the page is
 * asked only through `covers`.
 */
export function placeMark(
  anchor: Box,
  size: { readonly w: number; readonly h: number; readonly x: number },
  glass: Box,
  prefer: 'above' | 'below',
  covers: (button: Box) => boolean = () => false,
): Placing {
  const gap = 12;
  const { w, h } = size;
  const roomAbove = anchor.top - gap - h >= glass.top;
  const roomBelow = anchor.bottom + gap + h <= glass.bottom;
  const first: 'above' | 'below' = prefer === 'above' ? (roomAbove || !roomBelow ? 'above' : 'below') : roomBelow || !roomAbove ? 'below' : 'above';
  const other: 'above' | 'below' = first === 'above' ? 'below' : 'above';
  const sides: readonly ('above' | 'below')[] = (first === 'above' ? roomBelow : roomAbove) ? [first, other] : [first];
  const middle = (anchor.left + anchor.right) / 2;
  const clamp = (left: number): number => Math.min(Math.max(glass.left, left), glass.right - w);
  // Centred on the thing first; then with the thing at either end of it, the arrow still pointing at it.
  const lefts = [...new Set([middle - w / 2, middle - w + 24, middle - 24].map((left) => Math.round(clamp(left))))].filter(
    (left) => middle - left >= 16 && left + w - middle >= 16,
  );
  const places: Placing[] = [];
  for (const side of sides) {
    const top = Math.round(side === 'above' ? Math.max(glass.top, anchor.top - gap - h) : Math.min(glass.bottom - h, anchor.bottom + gap));
    for (const x of ['end', 'start'] as const) for (const left of lefts) places.push({ left, top, side, x });
  }
  const fallback = places[0] ?? { left: Math.round(clamp(middle - w / 2)), top: Math.round(anchor.top - gap - h), side: first, x: 'end' };
  const button = (place: Placing): Box => {
    const from = place.x === 'end' ? place.left + w - size.x : place.left;
    return { left: from, right: from + size.x, top: place.top, bottom: place.top + h };
  };
  return places.find((place) => !covers(button(place))) ?? fallback;
}

export interface CoachHooks {
  /** What the profile has put away. */
  readonly seen: () => readonly Hint[];
  /** Put a mark away for good. */
  readonly see: (mark: Coach) => void;
  /** Which screen is up, as far as the marks go: none while a race is watched, a dash is flown or a season is set up. */
  readonly screen: () => 'garage' | 'shop' | 'results' | undefined;
}

export interface CoachLayer {
  /** Look again: something was drawn. */
  refresh(): void;
  /** The mark on the screen now. */
  readonly showing: Coach | undefined;
  /** Stop looking: for a page that is going away. */
  stop(): void;
}

/** The marks, laid in `layer` — a box over the whole screen that nothing can be pressed on but a mark's own button. */
export function mountCoach(layer: HTMLElement, hooks: CoachHooks): CoachLayer {
  let showing: Coach | undefined;
  let asked = false;

  const visible = (el: Element | null): el is HTMLElement => {
    if (!(el instanceof HTMLElement)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.offsetParent !== null;
  };
  const anchorOf = (mark: Coach): HTMLElement | undefined => {
    const el = [...document.querySelectorAll(SPOT[mark].at)].find(visible);
    return el instanceof HTMLElement ? el : undefined;
  };

  /** The glass the notch and the home bar leave: the layer is padded by them. */
  const glass = (): { left: number; top: number; right: number; bottom: number } => {
    const cs = getComputedStyle(layer);
    const px = (value: string): number => Number.parseFloat(value) || 0;
    return {
      left: px(cs.paddingLeft) + 6,
      top: px(cs.paddingTop) + 6,
      right: window.innerWidth - px(cs.paddingRight) - 6,
      bottom: window.innerHeight - px(cs.paddingBottom) - 6,
    };
  };

  /**
   * Whether a Got it laid in `box` would stand over something else that can be
   * tapped: asked of the page at nine points of the box. The mark's own layer
   * is passed through (only its button can be hit, and that is what is being
   * placed); so is the thing it points at, which it is never laid over.
   */
  const coversTap = (box: Box, anchor: HTMLElement): boolean => {
    if (typeof document.elementsFromPoint !== 'function') return false;
    const xs = [box.left + 2, (box.left + box.right) / 2, box.right - 2];
    const ys = [box.top + 2, (box.top + box.bottom) / 2, box.bottom - 2];
    return xs.some((px) =>
      ys.some((py) => {
        const hit = document.elementsFromPoint(px, py).find((el) => !layer.contains(el));
        const tap = hit?.closest('button, a, [data-do]');
        return tap !== null && tap !== undefined && tap !== anchor && !tap.contains(anchor);
      }),
    );
  };

  function place(mark: Coach, anchor: HTMLElement): void {
    let bubble = layer.querySelector<HTMLElement>('.coach');
    if (bubble === null || bubble.dataset['mark'] !== mark) {
      layer.innerHTML = `<div class="coach" data-mark="${mark}" role="note">
          <p>${COACH_TEXT[mark]}</p>
          <button class="coach-x" data-do="coach-x" aria-label="Got it: put this away">Got it</button>
          <i class="coach-arrow" aria-hidden="true"></i>
        </div>`;
      bubble = layer.querySelector<HTMLElement>('.coach');
    }
    if (bubble === null) return;
    const r = anchor.getBoundingClientRect();
    // Laid, and laid again if being laid changed its size (the button moved to the other end, the type arrived): it
    // has to stand a gap from its thing, not where a bubble of another height would have.
    for (let pass = 0; pass < 2; pass += 1) {
      const w = bubble.offsetWidth;
      const h = bubble.offsetHeight;
      const x = bubble.querySelector<HTMLElement>('.coach-x')?.offsetWidth ?? 0;
      const { left, top, side, x: end } = placeMark(r, { w, h, x }, glass(), SPOT[mark].side, (box) => coversTap(box, anchor));
      bubble.style.left = `${left}px`;
      bubble.style.top = `${top}px`;
      bubble.dataset['side'] = side;
      bubble.dataset['x'] = end;
      // The arrow points at the middle of the thing, wherever the bubble had to stand to stay on the glass.
      bubble.style.setProperty('--arrow', `${Math.round(Math.min(w - 16, Math.max(16, r.left + r.width / 2 - left)))}px`);
      if (bubble.offsetWidth === w && bubble.offsetHeight === h) return;
    }
  }

  function draw(): void {
    asked = false;
    const screen = hooks.screen();
    const mark = coachDue(hooks.seen(), screen, (one) => anchorOf(one) !== undefined);
    const anchor = mark === undefined ? undefined : anchorOf(mark);
    if (mark === undefined || anchor === undefined) {
      // The screen it was on has given way to another: what was said there has been said. (A sheet over the
      // garage, the settings or the pass, is no screen at all, and puts nothing away.)
      if (showing !== undefined && screen !== undefined && screen !== ON[showing]) hooks.see(showing);
      showing = undefined;
      layer.innerHTML = '';
      layer.classList.remove('on');
      return;
    }
    showing = mark;
    layer.classList.add('on');
    place(mark, anchor);
  }

  const refresh = (): void => {
    if (asked) return;
    asked = true;
    window.requestAnimationFrame(draw);
  };

  // A tap that does a mark's thing, or leaves its screen, puts it away. Seen on the way down, before the tap redraws anything.
  const tapped = (event: Event): void => {
    const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-do]');
    const act = hit?.dataset['do'];
    if (act === undefined) return;
    for (const mark of coachDoneBy(act, showing)) hooks.see(mark);
    refresh();
  };
  document.addEventListener('click', tapped, { capture: true });
  // Anything drawn, resized or scrolled may have moved what a mark points at.
  const watching = new MutationObserver((records) => {
    if (records.some((record) => !layer.contains(record.target))) refresh();
  });
  watching.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', refresh);
  document.addEventListener('scroll', refresh, { capture: true, passive: true });
  // The type arriving changes the size of the bubble, and of what it points at, with nothing else drawn.
  document.fonts?.addEventListener('loadingdone', refresh);

  return {
    refresh,
    get showing() {
      return showing;
    },
    stop() {
      watching.disconnect();
      document.removeEventListener('click', tapped, { capture: true });
      window.removeEventListener('resize', refresh);
      document.fonts?.removeEventListener('loadingdone', refresh);
      document.removeEventListener('scroll', refresh, { capture: true });
      layer.innerHTML = '';
    },
  };
}
