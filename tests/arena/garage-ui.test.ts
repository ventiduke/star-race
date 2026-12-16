// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { withPlayerGarage, newSeason, playerOf, type Season } from '../../src/arena/sim/season';
import { LEAGUE_IDS } from '../../src/arena/app/profile';
import type { Style } from '../../src/arena/sim/bots';
import { personaOf } from '../../src/arena/sim/brain';
import { costOf, sell as sellGarage, sellsFor, sellValue, type Garage } from '../../src/arena/sim/garage';
import { hullFrom, HULL_IDS, HULL_NAME, type HullId } from '../../src/arena/sim/hulls';
import { partById } from '../../src/arena/sim/parts';
import { hullText } from '../../src/arena/sim/describe';
import { BENCH_MOST, BENCH_START, COPIES_FOR, KIT, LEAGUES, SHOP_SIZE } from '../../src/arena/sim/tuning';
import { mountGarage, type GarageFace, type GarageHooks } from '../../src/arena/ui/garage';
import { contractsNow, defaultProfile } from '../../src/arena/meta/profile';
import { summaryOf } from '../../src/arena/sim/summary';
import { leagueLine } from '../../src/arena/ui/setup';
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
  const hooks: { -readonly [K in keyof GarageHooks]: GarageHooks[K] } = {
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
    onHome: note('home'),
    onHint: note('hint'),
    onPass: note('pass'),
    onSettings: note('settings'),
    onCodex: note('codex'),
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
  return { garage, calls, said, tap, el, hooks };
}

const having = (season: Season, change: Partial<Garage>): Season =>
  withPlayerGarage(season, { ...playerOf(season).garage, ...change });

describe('the garage, drawn', () => {
  let season: Season;
  beforeEach(() => {
    season = newSeason(7);
  });

  it('calls the last race of a sprint the final, on the button as in the bar', () => {
    const { garage } = stand();
    // A sprint's last race is its ninth: the button once asked a full season's sixteenth.
    const sprint = newSeason(7, { length: 'sprint' });
    garage.render({ ...sprint, round: 8, pacing: 0, solos: 3 });
    expect(document.querySelector('[data-do="race"]')?.textContent).toBe('Race the final');
    expect(document.querySelector('#top')?.textContent).toContain('Final');
    garage.render({ ...sprint, round: 7, pacing: 0, solos: 3 });
    expect(document.querySelector('[data-do="race"]')?.textContent).toBe('Race');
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

  it('says the hull and the league quietly under the ship\'s name, and what they are when tapped; the hull is not counted as an augment', () => {
    const { garage, tap } = stand();
    for (const hull of HULL_IDS) {
      for (const league of LEAGUE_IDS) {
        const chosen = newSeason(7, { hull, league });
        garage.render(chosen);
        expect(document.querySelector('.hullbtn i')?.textContent).toBe(`${HULL_NAME[hull]} · ${LEAGUES[league].name}`);
        // A hull's rule rides among the augments; it is the hull's, and no augment is shown for it.
        expect(playerOf(chosen).garage.augments).toHaveLength(1);
        expect(document.querySelectorAll('.aug')).toHaveLength(0);
      }
    }
    garage.render(newSeason(7, { hull: 'anvil', league: 'works' }));
    tap('[data-do="hull"]');
    const strip = document.querySelector('.inspect')?.textContent ?? '';
    expect(strip).toContain('Anvil hull');
    expect(strip).toContain(hullText('anvil'));
    expect(strip).toContain(`${LEAGUES.works.name} league`);
    expect(strip).toContain(leagueLine('works'));
    tap('[data-do="hull"]');
    expect(document.querySelector('.inspect')).toBeNull();
  });

  it('carries the season’s contracts on the same button: how many are done, a bar each, the three in the strip, and the pass', () => {
    const profile = defaultProfile();
    const progress = { ...summaryOf(season), races: 3, places: [2, 2, 2], soloTopFive: 2, modsRaced: 4 };
    const { garage, calls, tap } = stand({ canFull: true, contracts: contractsNow(profile, progress) });
    garage.render(season);
    expect(document.querySelector('.hullbtn .hb-pacts em')?.textContent).toBe('Contracts 1/3');
    expect(document.querySelector('.hullbtn')?.getAttribute('aria-label')).toContain('contracts 1 of 3 done');
    const bars = [...document.querySelectorAll<HTMLElement>('.hullbtn .hb-bars u')].map((bar) => bar.style.getPropertyValue('--fill'));
    expect(bars).toEqual(['0%', '100%', '50%']);
    tap('[data-do="hull"]');
    const rows = [...document.querySelectorAll('.inspect .gp-list li')];
    expect(rows).toHaveLength(3);
    expect(rows[1]?.classList.contains('done')).toBe(true);
    // The hull and the league are still said, under the contracts.
    expect(document.querySelector('.inspect')?.textContent).toContain('Needle hull');
    tap('.inspect [data-do="pass"]');
    expect(calls).toContain('pass()');
    // Where there is no profile to read them from, the button and the strip are as they were.
    const bare = stand();
    bare.garage.render(season);
    expect(document.querySelector('.hb-pacts')).toBeNull();
  });

  it('says of a rival the hull it flies and who it is: the parts it is known by and its way with money', () => {
    const { garage, tap } = stand();
    garage.render(season);
    for (const rival of season.racers.filter((racer) => !racer.isPlayer)) {
      tap(`[data-do="racer"][data-k="${rival.id}"]`);
      const hull = hullFrom(rival.garage.augments);
      expect(hull, rival.name).toBeDefined();
      const persona = personaOf(rival.style as Style);
      const strip = document.querySelector('.inspect')?.textContent ?? '';
      expect(strip).toContain(rival.name);
      expect(strip).toContain(`${HULL_NAME[hull as HullId]} hull`);
      expect(strip).toContain(hullText(hull as HullId));
      for (const part of persona.signature) expect(strip, rival.name).toContain(part);
      expect(strip).toContain(persona.money);
      expect(strip.includes('Will race you for a dash reward')).toBe(persona.bold);
      // And the head over its ship says the hull too; the hull's rule is not listed as an augment it took.
      expect(document.querySelector('.shiphead')?.textContent).toContain(`${HULL_NAME[hull as HullId]} hull`);
      expect(document.querySelector('.shiphead .aug')).toBeNull();
      tap('[data-do="back"]');
    }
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

  it('buys from the shop at one tap of a card\'s button; touching the card buys nothing', () => {
    const { garage, calls, tap } = stand();
    garage.render(having(season, { credits: 20 }));
    tap('[data-do="openshop"]');
    // Every card has its own button: no card has to be chosen first.
    expect(document.querySelectorAll('#shop .s-card')).toHaveLength(SHOP_SIZE);
    expect(document.querySelectorAll('#shop button[data-do="buy"]')).toHaveLength(SHOP_SIZE);
    tap('#shop button[data-do="buy"][data-i="2"]');
    expect(calls).toEqual(['buy(2)']);
    // Touching a card is for reading about it: the strip under the cards, and nothing bought.
    tap('#shop .s-card[data-i="3"] .c-name');
    tap('#shop .s-card[data-i="3"] .c-name');
    expect(calls).toEqual(['buy(2)']);
    expect(document.querySelector('#shop .s-card[data-i="3"]')?.classList.contains('touched')).toBe(true);
  });

  it('shows what was bought arriving: said where the card was, and lit on the slot it took when the shop is put away', () => {
    // The purchase is made by hand — the rule that decides where a copy lands is the sim's, and not this screen's.
    // One mod aboard that is not the offer bought, so the offer fits as a new mod.
    const held = ['gyro', 'winglets'].find((id) => id !== playerOf(season).garage.shop[1]) as string;
    const before = having(season, { credits: 20, slots: 3, parts: [{ id: held, copies: COPIES_FOR[0] }], bench: [], loose: [] });
    const offer = playerOf(before).garage.shop[1] as string;
    const sold = playerOf(before).garage.shop.map((id, i) => (i === 1 ? null : id));
    const page = stand();
    const after = having(before, { credits: 19, shop: sold, parts: [...playerOf(before).garage.parts, { id: offer, copies: COPIES_FOR[0] }] });
    // What the game does with a purchase: change the garage and draw it again.
    page.hooks.onBuy = () => page.garage.render(after);
    page.garage.render(before);
    page.tap('[data-do="openshop"]');
    page.tap('#shop button[data-do="buy"][data-i="1"]');
    const place = document.querySelectorAll('#shop .s-card')[1];
    expect(place?.classList.contains('sold')).toBe(true);
    expect(place?.textContent).toContain(`${partById(offer).name}: fitted to your ship`);
    // Behind the shop nothing is lit yet; put away, the slot it took is — once.
    page.tap('[data-do="closeshop"]');
    const lit = [...document.querySelectorAll('#over .mod.arrived')];
    expect(lit).toHaveLength(1);
    expect(lit[0]?.getAttribute('data-i')).toBe('1');
    expect(lit[0]?.textContent).toContain(partById(offer).name);
    expect(lit[0]?.querySelector('.news')?.textContent).toBe('new');
    page.tap('[data-do="bank"]');
    expect(document.querySelectorAll('.arrived')).toHaveLength(0);
  });

  it('lights a star added, and a spare that went to wait, the same way', () => {
    const before = having(season, { credits: 20, parts: [{ id: 'gyro', copies: COPIES_FOR[0] }], bench: [], loose: ['gyro'], shop: ['gyro', 'gyro', null, null, null] });
    const page = stand();
    const waiting = having(before, { credits: 18, loose: ['gyro', 'gyro'], shop: [null, 'gyro', null, null, null] });
    const starred = having(before, { credits: 16, loose: [], parts: [{ id: 'gyro', copies: COPIES_FOR[1] }], shop: [null, null, null, null, null] });
    page.garage.render(before);
    page.tap('[data-do="openshop"]');
    page.hooks.onBuy = () => page.garage.render(waiting);
    page.tap('#shop button[data-do="buy"][data-i="0"]');
    expect(document.querySelectorAll('#shop .s-card')[0]?.textContent).toContain(`Gyro: spare 2 of ${KIT}, on the bench`);
    page.tap('[data-do="closeshop"]');
    // The spare that came is the one lit: the last of its kind on the bench.
    const cells = [...document.querySelectorAll('#deck .cell.loose')];
    expect(cells.map((cell) => cell.classList.contains('arrived'))).toEqual([false, true]);
    // And then the one that makes the kit: the mod on the ship is lit, a star better.
    page.tap('[data-do="openshop"]');
    page.hooks.onBuy = () => page.garage.render(starred);
    page.tap('#shop button[data-do="buy"][data-i="1"]');
    expect(document.querySelectorAll('#shop .s-card')[1]?.textContent).toContain('Gyro is now ★★');
    page.tap('[data-do="closeshop"]');
    expect(document.querySelector('#over .mod.arrived .news')?.textContent).toBe('+★');
    expect(document.querySelectorAll('#deck .cell.arrived')).toHaveLength(0);
  });

  it('shows the bench the sim starts a season with, every place of it, and the rule beside it', () => {
    const { garage } = stand();
    garage.render(season);
    const bench = playerOf(season).garage.benchSlots;
    expect(bench).toBe(BENCH_START);
    expect(document.querySelectorAll('#deck .bench .cell:not(.more):not(.locked)')).toHaveLength(BENCH_START);
    // The deck is laid out for the most the bench can ever be: a place for each, bought or not.
    expect(document.querySelectorAll('#deck .bench .cell')).toHaveLength(BENCH_MOST);
    expect(document.querySelector('.benchhead')?.textContent).toBe(`Bench${KIT} spares add a star`);
  });

  it('reads a spare on the bench as how many of the kit there are and the star they are for, a pip each', () => {
    const { garage, tap } = stand();
    garage.render(having(season, { parts: [{ id: 'gyro', copies: COPIES_FOR[1] }], bench: [], loose: ['gyro', 'gyro'] }));
    const cells = [...document.querySelectorAll('#deck .cell.loose')];
    expect(cells).toHaveLength(2);
    for (const cell of cells) {
      expect(cell.querySelector('.wait')?.textContent).toBe(`2 of ${KIT} → ★★★`);
      expect(cell.querySelectorAll('.pips i')).toHaveLength(KIT);
      expect(cell.querySelectorAll('.pips i.on')).toHaveLength(2);
      expect(cell.getAttribute('aria-label')).toBe(`Gyro: spare 2 of ${KIT}`);
    }
    // Tapped, the strip says what it is waiting for, and what it sells for: what it cost.
    tap('#deck .cell.loose');
    const strip = document.querySelector('.inspect')?.textContent ?? '';
    expect(strip).toContain('Gyro · spare');
    expect(strip).toContain(`${KIT} spares make the one on your ship ★★★`);
    expect(document.querySelector('.inspect [data-do="sell"]')?.textContent).toBe(`Sell+◈ ${costOf('gyro')}`);
  });

  it('says on the Sell button of a mod what the sale pays and that its spares go with it', () => {
    const { garage, tap } = stand();
    const held = having(season, { parts: [{ id: 'gyro', copies: COPIES_FOR[1] }, { id: 'winglets', copies: COPIES_FOR[0] }], bench: [], loose: ['gyro', 'gyro'] });
    garage.render(held);
    tap('#over .mod.part[data-i="0"]');
    const sell = document.querySelector('.inspect [data-do="sell"]');
    // What the sim pays for it: the mod, less the loss, and each spare for what it cost.
    const owned = playerOf(held).garage.parts[0] as { id: string; copies: number };
    const paid = sellGarage(playerOf(held).garage, 0).credits - playerOf(held).garage.credits;
    expect(paid).toBe(sellsFor(playerOf(held).garage, owned));
    expect(paid).toBeGreaterThan(sellValue(owned));
    expect(sell?.textContent).toBe(`Sell+◈ ${paid}and 2 spares`);
    expect(sell?.getAttribute('aria-label')).toBe(`Sell Gyro and 2 spares for ${paid} credits`);
    // One with no spares is sold alone, and says nothing more.
    tap('#over .mod.part[data-i="1"]');
    const lone = playerOf(held).garage.parts[1] as { id: string; copies: number };
    expect(document.querySelector('.inspect [data-do="sell"]')?.textContent).toBe(`Sell+◈ ${sellValue(lone)}`);
    // With room on the bench it can be put down there; with none, the button says why it cannot.
    expect(document.querySelector<HTMLButtonElement>('.inspect [data-do="stow"]')?.disabled).toBe(false);
    expect(document.querySelector('.inspect [data-do="stow"]')?.textContent).toBe('To bench');
    garage.render(having(held, { benchSlots: 2 }));
    tap('#over .mod.part[data-i="1"]');
    tap('#over .mod.part[data-i="1"]');
    expect(document.querySelector<HTMLButtonElement>('.inspect [data-do="stow"]')?.disabled).toBe(true);
    expect(document.querySelector('.inspect [data-do="stow"]')?.textContent).toBe('Bench is full');
    // And one spare is "its spare".
    garage.render(having(season, { parts: [{ id: 'gyro', copies: COPIES_FOR[0] }], bench: [], loose: ['gyro'] }));
    tap('#over .mod.part[data-i="0"]');
    expect(document.querySelector('.inspect [data-do="sell"] small')?.textContent).toBe('and its spare');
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
