// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { withPlayerGarage, newSeason, playerOf, type Season } from '../../src/arena/sim/season';
import type { Garage } from '../../src/arena/sim/garage';
import { mountGarage, type GarageFace, type GarageHooks } from '../../src/arena/ui/garage';
import { mountSheets } from '../../src/arena/ui/sheet';

/** The garage on a page, with every hook recorded and a face that can be changed. */
function stand(face: GarageFace = { canFull: true }) {
  document.body.innerHTML =
    '<div id="top"></div><div id="side"></div><div id="over"></div><div id="rail"></div><div id="deck"></div><div id="shop"></div><div id="route"></div>';
  const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  const calls: string[] = [];
  const said = { face };
  const note =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push(`${name}(${args.join(',')})`);
    };
  const hooks: GarageHooks = {
    onBuy: note('buy'),
    onSell: note('sell'),
    onStow: note('stow'),
    onFit: note('fit'),
    onXp: note('xp'),
    onUnlock: note('unlock'),
    onBench: note('bench'),
    onReroll: note('reroll'),
    onArm: note('arm'),
    onRace: note('race'),
    onSimulate: note('simulate'),
    onFull: note('full'),
    onSound: note('sound'),
    onHint: note('hint'),
    face: () => said.face,
  };
  const garage = mountGarage(
    { top: el('top'), side: el('side'), over: el('over'), rail: el('rail'), deck: el('deck'), shop: el('shop'), route: el('route') },
    hooks,
  );
  const tap = (selector: string): void => {
    const hit = document.querySelector<HTMLElement>(selector);
    if (hit === null) throw new Error(`nothing matches ${selector}`);
    hit.click();
  };
  return { garage, calls, said, tap, el };
}

const having = (season: Season, change: Partial<Garage>): Season =>
  withPlayerGarage(season, { ...playerOf(season).garage, ...change });

describe('the garage, drawn', () => {
  let season: Season;
  beforeEach(() => {
    season = newSeason(7);
  });

  it('shows no strip when nothing is picked and there is nothing to say', () => {
    const { garage } = stand();
    garage.render(season);
    expect(document.querySelector('.inspect')).toBeNull();
  });

  it('shows a hint in the strip, whole, with a way to put it away', () => {
    const { garage, calls, tap } = stand({ canFull: true, hint: { id: 'howto', text: 'Tap anything to see what it is.' } });
    garage.render(season);
    expect(document.querySelector('.inspect')?.textContent).toContain('Tap anything to see what it is.');
    tap('[data-do="hint"]');
    expect(calls).toEqual(['hint(howto)']);
  });

  it('shows the strip when something is picked, and takes it away when it is not', () => {
    const { garage, tap } = stand();
    garage.render(season);
    tap('[data-do="bank"]');
    expect(document.querySelector('.inspect')?.textContent).toContain('Credits');
    tap('[data-do="bank"]');
    expect(document.querySelector('.inspect')).toBeNull();
  });

  it('names the level the ship is on, the same one the strip and the shop use', () => {
    const { garage, tap } = stand();
    // A new ship has reached no level yet.
    garage.render(season);
    expect(document.querySelector('.xp em')?.textContent).toBe('Lv 0');
    // Level 3, with one to spend: the bar and the strip say the same number.
    garage.render(having(season, { level: 3, unlocks: 1, xp: 0 }));
    expect(document.querySelector('.xp em')?.textContent).toBe('Lv 3');
    expect(document.querySelector('.inspect')?.textContent).toContain('Level 3 — unlock one');
    garage.render(having(season, { level: 3, unlocks: 0, xp: 2 }));
    tap('[data-do="openshop"]');
    expect(document.querySelector('#shop')?.textContent).toMatch(/to level 4/);
  });

  it('draws the augments as one button, not a chip each, and lists them in the strip', () => {
    const { garage, tap } = stand();
    garage.render(having(season, { augments: ['deflectors', 'slipstreamer', 'launch-control'] }));
    expect(document.querySelectorAll('.aug')).toHaveLength(1);
    expect(document.querySelector('.aug')?.textContent).toContain('3');
    tap('[data-do="augments"]');
    const strip = document.querySelector('.inspect')?.textContent ?? '';
    for (const name of ['Deflectors', 'Slipstreamer', 'Launch Control']) expect(strip).toContain(name);
    // None taken, none drawn.
    garage.render(having(season, { augments: [] }));
    expect(document.querySelectorAll('.aug')).toHaveLength(0);
  });

  it('has no full-screen button where the browser has no full screen', () => {
    const { garage, said } = stand({ canFull: false });
    garage.render(season);
    expect(document.querySelector('[data-do="full"]')).toBeNull();
    said.face = { canFull: true };
    garage.render(season);
    expect(document.querySelector('[data-do="full"]')).not.toBeNull();
  });

  it('labels the buttons that are only a glyph', () => {
    const { garage } = stand();
    garage.render(season);
    for (const selector of ['[data-do="full"]', '[data-do="sound"]', '[data-do="bank"]', '[data-do="buyxp"]', '[data-do="buybench"]']) {
      expect(document.querySelector(selector)?.getAttribute('aria-label'), selector).toBeTruthy();
    }
    // And nothing a finger can press on this screen is without a name: words on it, or a label.
    for (const button of document.querySelectorAll('button')) {
      const named = (button.textContent ?? '').replace(/[^A-Za-z]/g, '').length > 1 || (button.getAttribute('aria-label') ?? '') !== '';
      expect(named, button.outerHTML.slice(0, 120)).toBe(true);
    }
  });

  it('buys from the shop by its button, and by a second tap on the tile', () => {
    const { garage, calls, tap } = stand();
    garage.render(season);
    tap('[data-do="openshop"]');
    // The first offer is shown without a tap, with its button.
    tap('[data-do="buy"]');
    expect(calls).toEqual(['buy(0)']);
    // A tile tapped once is chosen, not bought; tapped again, it is bought.
    tap('[data-do="offer"][data-i="2"]');
    expect(calls).toEqual(['buy(0)']);
    expect(document.querySelector('[data-do="buy"]')?.getAttribute('data-i')).toBe('2');
    tap('[data-do="offer"][data-i="2"]');
    expect(calls).toEqual(['buy(0)', 'buy(2)']);
  });

  it('says the next race in the bar in a class of its own', () => {
    const { garage } = stand();
    garage.render(season);
    expect(document.querySelector('.topnote')?.textContent).toMatch(/Warm-up/);
    expect(document.querySelector('.note')).toBeNull();
  });
});

describe('the sheet layer', () => {
  it('reports what was pressed, and is gone when it is closed', () => {
    document.body.innerHTML = '<div id="modal"></div>';
    const root = document.getElementById('modal') as HTMLElement;
    const sheets = mountSheets(root);
    const pressed: string[] = [];
    sheets.open(
      { kind: 'augment', title: 'New stage', body: '<button data-do="augment" data-k="sponsor">Sponsor</button>', actions: [{ act: 'continue', label: 'Continue' }] },
      (act, key) => pressed.push(`${act}:${key}`),
    );
    expect(sheets.isOpen).toBe(true);
    expect(root.classList.contains('on')).toBe(true);
    (root.querySelector('[data-do="augment"]') as HTMLElement).click();
    (root.querySelector('[data-do="continue"]') as HTMLElement).click();
    expect(pressed).toEqual(['augment:sponsor', 'continue:']);
    sheets.close();
    expect(sheets.isOpen).toBe(false);
    expect(root.innerHTML).toBe('');
    expect(root.classList.contains('on')).toBe(false);
  });
});
