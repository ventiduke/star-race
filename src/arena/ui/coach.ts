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
    const g = glass();
    const r = anchor.getBoundingClientRect();
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const gap = 12;
    const roomAbove = r.top - gap - h >= g.top;
    const roomBelow = r.bottom + gap + h <= g.bottom;
    const side = SPOT[mark].side === 'above' ? (roomAbove || !roomBelow ? 'above' : 'below') : roomBelow || !roomAbove ? 'below' : 'above';
    const top = side === 'above' ? Math.max(g.top, r.top - gap - h) : Math.min(g.bottom - h, r.bottom + gap);
    const left = Math.min(Math.max(g.left, r.left + r.width / 2 - w / 2), g.right - w);
    bubble.style.left = `${Math.round(left)}px`;
    bubble.style.top = `${Math.round(top)}px`;
    bubble.dataset['side'] = side;
    // The arrow points at the middle of the thing, wherever the bubble had to stand to stay on the glass.
    bubble.style.setProperty('--arrow', `${Math.round(Math.min(w - 16, Math.max(16, r.left + r.width / 2 - left)))}px`);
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

  return {
    refresh,
    get showing() {
      return showing;
    },
    stop() {
      watching.disconnect();
      document.removeEventListener('click', tapped, { capture: true });
      window.removeEventListener('resize', refresh);
      document.removeEventListener('scroll', refresh, { capture: true });
      layer.innerHTML = '';
    },
  };
}
