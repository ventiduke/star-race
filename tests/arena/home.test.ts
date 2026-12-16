// @vitest-environment jsdom
// The home screen: what a load opens on, Continue and where it goes back to, New season over a season in
// progress (asked first, paid once), and a locked look looked at without being worn.
import { afterEach, describe, expect, it } from 'vitest';
import { PASS_TIERS, liveryOf } from '../../src/arena/meta/cosmetics';
import { passOf, renownFor } from '../../src/arena/meta/pass';
import { beginSeason as numberIn, defaultProfile, unlocksOf, withLook, type Profile } from '../../src/arena/meta/profile';
import { bootOf, choiceOf, continueOf, homeOf, inProgress, momentOf, reachedOf, refreshOf, runRound, sameRun, type Home } from '../../src/arena/app/run';
import { createStore, type Backend, type Run } from '../../src/arena/app/store';
import { giveUp, previewEnd } from '../../src/arena/app/seasonEnd';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { dashDue, fieldOf, newDash, newSeason, playRound, type Season, type SeasonSetup } from '../../src/arena/sim/season';
import { PACING_LAPS, SEASON_SHAPES } from '../../src/arena/sim/tuning';
import { lookShown, mountPreseason, type PreFace } from '../../src/arena/ui/preseason';
import { giveUpSheet } from '../../src/arena/ui/settings';
import { placeWords, seasonWords, whereWords } from '../../src/arena/ui/setup';
import { sheetHtml } from '../../src/arena/ui/sheet';
import { lookFor } from '../../src/arena/ui/looks';
import { setPlayerLook } from '../../src/render3d/livery';

function memory(): Backend & { readonly data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

/** A season played on by a scripted seat until `until` says stop: the next round is the one it stopped before. */
function playUntil(seed: number, until: (season: Season) => boolean, setup: SeasonSetup = { style: 'racer', league: 'club' }): Season {
  let season = newSeason(seed, setup);
  for (let guard = 0; guard < 80; guard += 1) {
    if (until(season)) return season;
    if (season.over) break;
    season = playRound(season, undefined, false, { film: false }).season;
  }
  throw new Error('never got there');
}

/** A season part-way: the pacing laps flown and `races` races run. */
const midway = (races: number, seed = 31): Season => playUntil(seed, (season) => season.pacing === 0 && season.round >= races && !dashDue(season) && season.offer === undefined);

afterEach(() => setPlayerLook(undefined));

describe('what a load opens on', () => {
  const garage: Run = { season: midway(3), id: 4 };
  const results: Run = { ...garage, stand: { kind: 'results' } };
  const stageEnd = playUntil(11, (season) => dashDue(runRound(season).season));
  const dashing = runRound(stageEnd).season;
  const dashdone: Run = { season: dashing, stand: { kind: 'dashdone', takes: takesOf(finishDash(newDash(dashing))) }, id: 5 };
  const over: Run = { season: playUntil(41, (season) => season.over, { style: 'racer', league: 'club', length: 'sprint' }), id: 6 };

  it('is the home screen whatever was saved — with Continue for a season in progress — unless the season has ended', () => {
    expect(bootOf(undefined, undefined)).toEqual({ at: 'home' });
    for (const run of [garage, results, dashdone]) expect(bootOf(run, undefined)).toEqual({ at: 'home', run });
    // Ended: its own sheet, as before (paid once; a reload comes back to it).
    expect(over.season.over).toBe(true);
    expect(bootOf(over, undefined)).toEqual({ at: 'over', run: over });
  });

  it('goes straight in for a seed in the address: the season saved, if it is that one; else that one, begun, and the saved one given up', () => {
    expect(bootOf(garage, garage.season.seed)).toEqual({ at: 'resume', run: garage });
    expect(bootOf(results, results.season.seed)).toEqual({ at: 'resume', run: results });
    expect(bootOf(over, over.season.seed)).toEqual({ at: 'over', run: over });
    expect(bootOf(undefined, 7)).toEqual({ at: 'seed', seed: 7 });
    expect(bootOf(garage, garage.season.seed + 1)).toEqual({ at: 'seed', seed: garage.season.seed + 1, giveUp: garage });
  });

  it('runs a race whose results were up once, not on every tap of the home screen that asks where the season stands', () => {
    const first = reachedOf(results);
    expect(reachedOf(results)).toBe(first);
    expect(homeOf(results).left).toBe(16 - first.round);
    // Another run of the same season is worked out afresh, and comes to the same thing.
    expect(reachedOf({ ...results })).not.toBe(first);
    expect(reachedOf({ ...results }).round).toBe(first.round);
  });

  it('continues exactly where it was left: the garage, a race whose results were up, the dash whose sheet was up', () => {
    expect(momentOf(garage).at).toBe('garage');
    expect(momentOf(results).at).toBe('results');
    expect(momentOf(dashdone).at).toBe('dashdone');
  });

  it('says where a season stands, in words a person reads at a glance', () => {
    const fresh = homeOf({ season: newSeason(7) });
    expect(fresh).toMatchObject({ at: 'pacing', lap: 1, race: 1, rounds: SEASON_SHAPES.full.rounds, hull: 'needle', left: SEASON_SHAPES.full.rounds });
    expect(whereWords(fresh)).toBe(`Pacing lap 1 of ${PACING_LAPS}`);
    const home = homeOf(garage);
    expect(home.at === 'race' || home.at === 'solo').toBe(true);
    expect(home.race).toBe(garage.season.round + 1);
    expect(whereWords({ ...home, at: 'race' })).toBe(`Race ${home.race} of 16`);
    expect(seasonWords(home)).toBe('Needle · Club');
    // On a race's results, the race is the one just run, and what is left is counted from after it.
    const onResults = homeOf(results);
    expect(onResults.at).toBe('results');
    expect(onResults.race).toBe(results.season.round + 1);
    expect(onResults.left).toBe(16 - reachedOf(results).round);
    expect(whereWords(onResults)).toBe(`Race ${onResults.race} of 16 · results`);
    expect(whereWords(homeOf(dashdone))).toBe('The dash · results');
    // A sprint says so, and counts its own races.
    const sprint = homeOf({ season: newSeason(3, { league: 'works', hull: 'anvil', length: 'sprint' }) });
    expect(sprint.rounds).toBe(SEASON_SHAPES.sprint.rounds);
    expect(seasonWords(sprint)).toBe('Anvil · Works · Sprint');
    expect(choiceOf(newSeason(3, { league: 'works', hull: 'anvil', length: 'sprint' }))).toEqual({ hull: 'anvil', league: 'works', length: 'sprint' });
  });
});

describe('New season over a season in progress', () => {
  it('says in numbers what giving it up pays, and pays exactly that, once', () => {
    const backend = memory();
    const store = createStore(backend);
    const begun = numberIn(store.profile);
    store.update(() => begun.profile);
    const run: Run = { season: midway(5), stand: { kind: 'results' }, id: begun.id };
    store.saveRun(run);
    const before = store.profile.renown;

    const said = previewEnd(store.profile, reachedOf(run), begun.id);
    // Asking changes nothing.
    expect(store.profile.renown).toBe(before);
    expect(said.earned.total).toBeGreaterThan(0);
    const sheet = giveUpSheet({ home: homeOf(run), paid: said, open: ['Podium habit'], next: { hull: 'anvil', league: 'works', length: 'full' } });
    const html = sheetHtml(sheet).replace(/\s+/g, ' ');
    expect(sheet.title).toBe('Give up this season?');
    expect(html).toContain(`${homeOf(run).left} races still to run`);
    expect(html).toContain(`+${said.earned.total.toLocaleString('en-GB')} Renown`);
    expect(html).toContain('1 contract not done</b>: Podium habit');
    expect(html).toContain('Anvil · Works');
    // Keeping it is the way on; giving it up is the quiet button.
    expect(sheet.actions).toEqual([
      { act: 'giveup', label: 'Give it up', quiet: true },
      { act: 'back', label: 'Keep it' },
    ]);

    const paid = giveUp(store, run, begun.id);
    expect(paid.applied?.paid).toBe(true);
    expect(paid.applied?.earned.total).toBe(said.earned.total);
    expect(store.profile.renown).toBe(before + said.earned.total);
    expect(createStore(backend).loadRun().run).toBeUndefined();
    // Asked again under the same number — a second tap, another visit — nothing is paid twice.
    const again = giveUp(store, run, begun.id);
    expect(again.applied?.paid).toBe(false);
    expect(store.profile.renown).toBe(before + said.earned.total);
  });
});

/** What the shell hands the screen. */
const faceOf = (profile: Profile, change: Partial<PreFace> = {}): PreFace => ({
  choice: profile.setup,
  look: profile.look,
  unlocks: unlocksOf(profile),
  pass: passOf(profile.renown),
  next: PASS_TIERS[passOf(profile.renown).tier],
  staged: false,
  rivals: fieldOf(7),
  ...change,
});

/** The screen, with a shell behind it that keeps the profile and the preview as main.ts does. */
function home(running?: Home, start: Profile = defaultProfile()) {
  document.body.innerHTML = '<div id="pre"></div>';
  const root = document.getElementById('pre') as HTMLElement;
  const calls: string[] = [];
  const held: { profile: Profile; preview: string | undefined; choice: PreFace['choice'] } = {
    profile: start,
    preview: undefined,
    choice: running === undefined ? start.setup : { hull: running.hull, league: running.league, length: running.length },
  };
  const again = (): void => pre.show(faceOf(held.profile, { choice: held.choice, running, preview: held.preview }));
  const pre = mountPreseason(root, {
    onHull: (hull) => {
      calls.push(`hull(${hull})`);
      held.choice = { ...held.choice, hull: hull as PreFace['choice']['hull'] };
      again();
    },
    onLeague: () => undefined,
    onLength: () => undefined,
    onLook: (change) => {
      calls.push('look');
      held.profile = withLook(held.profile, change);
      held.preview = undefined;
      again();
    },
    onPreview: (id) => {
      calls.push(`preview(${String(id)})`);
      held.preview = id;
      again();
    },
    onStart: () => calls.push('start'),
    onResume: () => calls.push('resume'),
    onPass: () => undefined,
    onProfile: () => undefined,
    onSettings: () => undefined,
    onTurn: () => undefined,
  });
  again();
  const tap = (selector: string): void => {
    const hit = root.querySelector<HTMLElement>(selector);
    if (hit === null) throw new Error(`nothing matches ${selector}`);
    hit.click();
  };
  /** What a thing says, its lines apart: a button's name and the lines under it, one space between each. */
  const text = (selector: string): string => {
    const el = root.querySelector(selector);
    const lines = el === null ? [] : el.children.length === 0 ? [el.textContent ?? ''] : [...el.children].map((child) => child.textContent ?? '');
    return lines.join(' ').replace(/\s+/g, ' ').trim();
  };
  return { root, calls, held, tap, text, pre };
}

describe('the home screen', () => {
  it('has no Continue with no season in progress: Start season, as it always was', () => {
    const { root, text } = home();
    expect(root.querySelector('[data-do="resume"]')).toBeNull();
    expect(text('[data-primary]')).toBe('Start season Needle · Rookie');
    expect(text('.ps-brand')).toBe('New season');
  });

  it('with a season in progress, Continue is the big button and says where it stands; New season is in the corner and asks', () => {
    const running = homeOf({ season: midway(6), id: 3 });
    const { root, calls, tap, text } = home(running);
    const go = root.querySelector('[data-primary]');
    expect(go?.getAttribute('data-do')).toBe('resume');
    expect(text('[data-primary]')).toBe(`Continue ${whereWords(running)} ${seasonWords(running)}`);
    expect(go?.getAttribute('aria-label')).toContain(whereWords(running));
    expect(text('.ps-alt')).toBe('New season asks first');
    expect(text('.ps-hulls h3 i')).toBe('yours this season');
    tap('[data-primary]');
    tap('.ps-alt');
    expect(calls).toEqual(['resume', 'start']);
  });

  it('makes the pickers the next season’s once another is picked: the big button is then New season, and Continue moves to the corner', () => {
    const running = homeOf({ season: midway(6), id: 3 });
    const { root, calls, tap, text } = home(running);
    tap('[data-do="pickhull"][data-k="anvil"]');
    expect(root.querySelector('[data-primary]')?.getAttribute('data-do')).toBe('start');
    expect(text('[data-primary]')).toBe('New season Anvil · Club');
    expect(text('.ps-alt')).toBe(`Continue ${whereWords(running)}`);
    expect(text('.ps-hulls h3 i')).toBe('for a new season');
    tap('.ps-alt');
    expect(calls.at(-1)).toBe('resume');
    // Back to the season's own: Continue is the big button again.
    tap('[data-do="pickhull"][data-k="needle"]');
    expect(root.querySelector('[data-primary]')?.getAttribute('data-do')).toBe('resume');
  });

  it('previews a locked look on the ship and keeps nothing; Start after it wears what is owned', () => {
    const { root, held, tap, text, calls } = home();
    const owned = held.profile;
    // A plate and a badge as well as a paint: each on the ship in the middle, none worn.
    for (const [tab, id] of [['paint', 'paint:bronze'], ['badge', 'emblem:nova'], ['number', 'plate:outline']] as const) {
      tap(`[data-do="looktab"][data-k="${tab}"]`);
      tap(`[data-do="look"][data-k="${id}"]`);
      expect(held.preview).toBe(id);
      expect(held.profile).toBe(owned);
      expect(root.querySelector('.ps-peek')).not.toBeNull();
      expect(text('.ps-peek i')).toMatch(/^Tier \d+ of the pass$/);
    }
    // The plate under the ship letters the number as the previewed plate does.
    expect(root.querySelector('.ps-plate .num')?.classList.contains('plate-outline')).toBe(true);
    expect(lookShown(owned.look, 'plate:outline').plate).toBe('outline');
    // A title is never a preview on a ship.
    expect(lookShown(owned.look, 'title:champion')).toBe(owned.look);
    tap('[data-do="start"]');
    expect(calls.at(-1)).toBe('start');
    // What the shell dresses the season's ship in is the profile's look, which the preview never touched.
    expect(held.profile.look.paint).toBe('cobalt');
    expect(lookFor('needle', liveryOf(held.profile.look)).primary).toBe(liveryOf(defaultProfile().look).primary);
  });

  it('says what unlocks a thing in words: the tier of the pass that gives it', () => {
    const { tap, text } = home(undefined, { ...defaultProfile(), renown: renownFor(3) });
    tap('[data-do="look"][data-k="paint:bronze"]');
    // Bronze is tier one: owned at tier three, so a tap wears it and there is nothing to preview.
    expect(text('.ps-peek')).toBe('');
    tap('[data-do="look"][data-k="paint:orchid"]');
    expect(text('.ps-peek b')).toBe('Orchid paint');
    expect(text('.ps-peek i')).toBe(`${unlocksOf({ ...defaultProfile(), renown: renownFor(3) }).hint('paint:orchid')} of the pass`);
    expect(text('.ps-peek [data-do="unpreview"]')).toBe('Back to yours');
  });
});

describe('a season whose last race, or whose cut, is on the sheet that was up', () => {
  /** A sprint run to just before the race that ends it for the player: the last race, or the cut. */
  function endingOn(cut: boolean): Run {
    for (let seed = 1; seed < 400; seed += 1) {
      let season: Season = newSeason(seed, { style: 'racer', league: 'club', length: 'sprint' });
      for (let guard = 0; guard < 80 && !season.over; guard += 1) {
        const next = runRound(season).season;
        if (next.over) {
          if ((next.racers.find((racer) => racer.isPlayer)?.out === true) === cut) return { season, stand: { kind: 'results' }, id: 1 };
          break;
        }
        season = next;
      }
    }
    throw new Error('no such season');
  }

  for (const cut of [false, true]) {
    it(`is said to be over, not given up, and paid its final place (${cut ? 'cut' : 'the last race'})`, () => {
      const run = endingOn(cut);
      const home = homeOf(run);
      expect(home.over).toBe(true);
      const said = previewEnd(numberIn(defaultProfile()).profile, reachedOf(run), 1);
      // What it is paid includes where it finished: it is no season given up.
      expect(said.earned.items.some((item) => item.key === 'final')).toBe(true);
      const sheet = giveUpSheet({ home, paid: said, open: ['Podium habit'], next: { hull: 'anvil', league: 'works', length: 'full' } });
      const html = sheetHtml(sheet).replace(/\s+/g, ' ');
      expect(html).not.toContain('paid no final place');
      expect(html).not.toContain('still to run');
      expect(html).not.toContain('not done');
      expect(sheet.title).toBe('This season is over');
      expect(html).toContain(`+${said.earned.total.toLocaleString('en-GB')} Renown`);
    });
  }

  it('is not over while races are left for the player', () => {
    expect(homeOf({ season: midway(3), id: 4 }).over).toBe(false);
  });
});

describe('the game open twice: Continue and Give it up read what is stored now', () => {
  const kept: Run = { season: midway(3), id: 4 };
  it('goes on from the stored season when it is this one, however far the other visit took it', () => {
    const further: Run = { season: playRound(kept.season, undefined, false, { film: false }).season, id: 4 };
    expect(continueOf(kept, kept)).toEqual({ at: 'go', run: kept });
    expect(continueOf(kept, further)).toEqual({ at: 'go', run: further });
  });

  it('never brings back a season the other visit gave up or ended: the home screen, or its sheet, as a load would', () => {
    const other: Run = { season: midway(2, 47), id: 5 };
    expect(continueOf(kept, undefined)).toEqual({ at: 'home' });
    expect(continueOf(kept, other)).toEqual({ at: 'home', run: other });
    const ended: Run = { season: { ...kept.season, over: true }, id: 4 };
    expect(continueOf(kept, ended)).toEqual({ at: 'over', run: ended });
  });

  it('puts the home screen right after a Give it up that found the store moved on: never with no season while one is stored', () => {
    const further: Run = { season: playRound(kept.season, undefined, false, { film: false }).season, id: 4 };
    // Flown on in the other visit: the same season, further on, to continue — not nothing, which would let Start begin a season over it unpaid.
    expect(refreshOf(kept, further)).toEqual({ at: 'home', run: further });
    const other: Run = { season: midway(2, 47), id: 5 };
    expect(refreshOf(kept, other)).toEqual({ at: 'home', run: other });
    expect(refreshOf(kept, undefined)).toEqual({ at: 'home' });
    const ended: Run = { season: { ...kept.season, over: true }, id: 4 };
    expect(refreshOf(kept, ended)).toEqual({ at: 'over', run: ended });
  });

  it('never begins a season over one begun in the other visit: Start finds it in progress and puts it on the screen', () => {
    expect(inProgress(kept)).toBe(kept);
    expect(inProgress(undefined)).toBeUndefined();
    // One that has ended was paid on its sheet; New season there is what lets it go.
    expect(inProgress({ season: { ...kept.season, over: true }, id: 4 })).toBeUndefined();
  });

  it('gives up only the season the sheet was about, as it was when the sheet said what it pays', () => {
    expect(sameRun(kept, { season: JSON.parse(JSON.stringify(kept.season)) as Season, id: 4 })).toBe(true);
    expect(sameRun(kept, undefined)).toBe(false);
    expect(sameRun(kept, { ...kept, id: 5 })).toBe(false);
    expect(sameRun(kept, { ...kept, stand: { kind: 'results' } })).toBe(false);
    expect(sameRun(kept, { season: playRound(kept.season, undefined, false, { film: false }).season, id: 4 })).toBe(false);
  });
});

describe('the place in the table', () => {
  it('is said once a race has been run, and not before: no "1st in the table" on a pacing lap', () => {
    const fresh = homeOf({ season: newSeason(7), id: 1 });
    expect(placeWords(fresh)).toBe('');
    const sheet = giveUpSheet({ home: fresh, paid: previewEnd(defaultProfile(), newSeason(7), 1), open: [], next: { hull: 'needle', league: 'club', length: 'full' } });
    expect(sheet.detail).not.toContain('in the table');
    expect(sheet.detail).toBe(`Needle · Club · Pacing lap 1 of ${PACING_LAPS}.`);
    const raced = homeOf({ season: midway(3), id: 1 });
    expect(placeWords(raced)).toMatch(/^\d+(st|nd|rd|th) in the table$/);
  });
});

describe('a trim previewed over a solid coat', () => {
  it('is shown laid on by the stripe everyone owns — over solid it would change nothing on the ship — and says so', () => {
    const solid = withLook(defaultProfile(), { pattern: 'solid' });
    expect(solid.look.pattern).toBe('solid');
    const shown = lookShown(solid.look, 'trim:ink');
    expect(shown).toMatchObject({ trim: 'ink', pattern: 'stripe' });
    // With a pattern worn, only the trim changes.
    expect(lookShown(defaultProfile().look, 'trim:ink')).toEqual({ ...defaultProfile().look, trim: 'ink' });
    const { tap, text, held } = home(undefined, solid);
    tap('[data-do="looktab"][data-k="trim"]');
    tap('[data-do="look"][data-k="trim:ink"]');
    expect(held.preview).toBe('trim:ink');
    expect(held.profile.look.pattern).toBe('solid');
    expect(text('.ps-kind[data-kind="trim"] i')).toBe('preview, striped');
  });
});

describe('a pattern previewed over a trim too near its paint to be seen', () => {
  it('is shown with a free trim that can be seen, and says which', () => {
    const near = withLook(defaultProfile(), { paint: 'sky', trim: 'ice' });
    expect(near.look).toMatchObject({ paint: 'sky', trim: 'ice' });
    const shown = lookShown(near.look, 'pattern:split');
    expect(shown.pattern).toBe('split');
    expect(shown.trim).toBe('white');
    const { tap, text, held } = home(undefined, near);
    tap('[data-do="looktab"][data-k="coat"]');
    tap('[data-do="look"][data-k="pattern:split"]');
    expect(held.profile.look.trim).toBe('ice');
    expect(text('.ps-kind[data-kind="pattern"] i')).toBe('preview, white trim');
  });
});
