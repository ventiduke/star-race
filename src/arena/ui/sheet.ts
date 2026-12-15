// The sheet: the one thing that is ever laid over the game to say something
// and wait for an answer. Results, the augment choice, what the dash gave, the
// end of a season — and whatever comes next (a settings sheet, the pass, the
// codex) — are all the same object: a header that says what this is, a middle
// that scrolls when it has to, and a footer of buttons that never leaves the
// screen.
//
// This is the only code that writes into `#modal`. A screen describes its
// sheet as data and is told which button was pressed.

export interface SheetAction {
  /** What is reported when it is pressed, and its `data-do` on the page. */
  readonly act: string;
  readonly label: string;
  /** A second choice beside the one that moves the game on. */
  readonly quiet?: boolean;
}

export interface SheetSpec {
  /** Which sheet this is: a class on it, for the few rules that are one sheet's alone. */
  readonly kind: string;
  /** `won` lights the title; `lost` is the cut. */
  readonly tone?: 'won' | 'lost';
  /** The one thing to read first: a place, a prize, a name. Plain text. */
  readonly title: string;
  /** Above the detail: what this sheet is about. HTML. */
  readonly label?: string;
  /** The sentence beside the title. HTML. */
  readonly detail?: string;
  /** Pinned at the end of the header: what was earned. HTML. */
  readonly aside?: string;
  /** A band across the sheet between header and body, for the one thing that must not be missed. HTML. */
  readonly band?: string;
  /** The middle. HTML. It scrolls; nothing else does. */
  readonly body: string;
  /** The footer, in order: the last one that is not quiet is the way on. None, and there is no footer. */
  readonly actions: readonly SheetAction[];
}

export interface Sheets {
  /**
   * Put a sheet up, in place of any that is there. `on` is told the `data-do`
   * of whatever was pressed in it — a footer button or anything in the body —
   * and its `data-k`.
   */
  open(spec: SheetSpec, on: (act: string, key: string) => void): void;
  close(): void;
  readonly isOpen: boolean;
}

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A sheet, as HTML. Apart from `mountSheets` so that it can be looked at without a page. */
export function sheetHtml(spec: SheetSpec): string {
  const primary = [...spec.actions].reverse().find((action) => action.quiet !== true);
  const foot =
    spec.actions.length === 0
      ? ''
      : `<footer class="sh-foot">${spec.actions
          .map(
            (action) =>
              `<button data-do="${action.act}" class="${action.quiet === true ? 'quiet' : ''}"${action === primary ? ' data-primary' : ''}>${action.label}</button>`,
          )
          .join('')}</footer>`;
  return `<div class="sh sh-${spec.kind} ${spec.tone ?? ''}" role="dialog" aria-modal="true" aria-label="${escape(spec.title)}">
    <header class="sh-head">
      <b class="sh-title">${escape(spec.title)}</b>
      <div class="sh-say">${spec.label === undefined ? '' : `<span>${spec.label}</span>`}${spec.detail === undefined || spec.detail === '' ? '' : `<em>${spec.detail}</em>`}</div>
      ${spec.aside === undefined || spec.aside === '' ? '' : `<div class="sh-aside">${spec.aside}</div>`}
    </header>
    ${spec.band === undefined || spec.band === '' ? '' : `<div class="sh-band">${spec.band}</div>`}
    <div class="sh-body">${spec.body}</div>
    ${foot}
  </div>`;
}

export function mountSheets(root: HTMLElement): Sheets {
  let on: ((act: string, key: string) => void) | undefined;

  /** Whether there is more of the middle above or below what shows: the edge fades where there is. */
  const edges = (): void => {
    const body = root.querySelector<HTMLElement>('.sh-body');
    if (body === null) return;
    body.classList.toggle('more-up', body.scrollTop > 2);
    body.classList.toggle('more-down', body.scrollTop + body.clientHeight < body.scrollHeight - 2);
  };

  root.addEventListener('click', (event) => {
    const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-do]');
    if (hit === null || hit === undefined || on === undefined) return;
    if (hit instanceof HTMLButtonElement && hit.disabled) return;
    on(hit.dataset['do'] ?? '', hit.dataset['k'] ?? '');
  });
  // Scroll does not bubble: it is caught on the way down.
  root.addEventListener('scroll', edges, { capture: true, passive: true });
  window.addEventListener('resize', edges);

  return {
    open(spec, handler) {
      // The same sheet drawn again — something on it was tapped and it says so now — stays where it was scrolled to.
      const was = on !== undefined ? root.querySelector<HTMLElement>(`.sh-${spec.kind} .sh-body`) : null;
      on = handler;
      const kept = was?.scrollTop ?? 0;
      const slid = [...root.querySelectorAll<HTMLElement>('.sh-body [data-slide]')].map((el) => el.scrollLeft);
      root.innerHTML = sheetHtml(spec);
      // Laid out before anything is measured or scrolled: a layer that is not shown has no sizes.
      root.classList.add('on');
      // Opened afresh, a strip that slides sideways starts with the thing it is about in its middle.
      const into = was === null ? root.querySelector<HTMLElement>('[data-slide] [data-into-view]') : null;
      const strip = into?.closest<HTMLElement>('[data-slide]');
      if (into !== null && into !== undefined && strip !== null && strip !== undefined) {
        // The strip is positioned, so a tile is measured from its left edge.
        strip.scrollLeft = Math.max(0, into.offsetLeft - (strip.clientWidth - into.offsetWidth) / 2);
      }
      if (was !== null) {
        const body = root.querySelector<HTMLElement>('.sh-body');
        if (body !== null) body.scrollTop = kept;
        root.querySelectorAll<HTMLElement>('.sh-body [data-slide]').forEach((el, i) => {
          el.scrollLeft = slid[i] ?? el.scrollLeft;
        });
      }
      edges();
      // And once more when it has been laid out with its fonts.
      window.requestAnimationFrame(edges);
    },
    close() {
      on = undefined;
      root.classList.remove('on');
      root.innerHTML = '';
    },
    get isOpen() {
      return on !== undefined;
    },
  };
}
