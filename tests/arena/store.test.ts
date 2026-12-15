import { describe, expect, it } from 'vitest';
import {
  applySeason,
  beginSeason,
  choiceFrom,
  DEFAULT_CHOICE,
  DEFAULT_SETTINGS,
  defaultProfile,
  hasSeen,
  LEAGUE_IDS,
  migrateProfile,
  PROFILE_VERSION,
  resetProfile,
  STOCK_CHOICE,
  withSeen,
  withSettings,
  withSetup,
} from '../../src/arena/app/profile';
import { momentOf, reachedOf, runRound } from '../../src/arena/app/run';
import { createStore, isSeason, PROFILE_KEY, RUN_KEY, RUN_VERSION, type Backend } from '../../src/arena/app/store';
import { endSeason, numberSeason } from '../../src/arena/app/seasonEnd';
import { finishDash, takesOf } from '../../src/arena/sim/dash';
import { DEFAULT_HULL, HULL_IDS } from '../../src/arena/sim/hulls';
import { dashDue, endStage, newDash, newSeason, playRound, type Season } from '../../src/arena/sim/season';
import { summaryOf } from '../../src/arena/sim/summary';
import { DEFAULT_LEAGUE, FIRST_LEAGUE } from '../../src/arena/sim/tuning';

/** A storage that is a Map: what the browser's is, as far as the store can tell. */
function memory(start: Record<string, string> = {}): Backend & { readonly data: Map<string, string> } {
  const data = new Map(Object.entries(start));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

/** A season at the last race of its first stage, flown by a scripted buyer: the next race is followed by the dash. */
function stageEnd(): Season {
  let season = newSeason(11);
  for (let guard = 0; guard < 40; guard += 1) {
    const result = playRound(season, undefined, true);
    if (dashDue(result.season)) return season;
    season = result.season;
  }
  throw new Error('no stage end found');
}

describe('the season, kept', () => {
  it('comes back as it was saved, with its version inside', () => {
    const backend = memory();
    const season = newSeason(7);
    createStore(backend).saveRun({ season });
    const stored = JSON.parse(backend.data.get(RUN_KEY) ?? '') as { v: number };
    expect(stored.v).toBe(RUN_VERSION);
    // A second visit: a new store over the same storage.
    const loaded = createStore(backend).loadRun();
    expect(loaded.lost).toBe(false);
    expect(loaded.run?.season).toEqual(season);
    expect(loaded.run?.stand).toBeUndefined();
  });

  it('keeps the season\u2019s number beside it, and reads a run saved before seasons had one', () => {
    const backend = memory();
    const season = newSeason(7);
    createStore(backend).saveRun({ season, id: 4, stand: { kind: 'results' } });
    expect(createStore(backend).loadRun().run).toEqual({ season, id: 4, stand: { kind: 'results' } });
    // The number is not part of the season, and adding it did not change the shape of a run.
    expect(JSON.parse(backend.data.get(RUN_KEY) ?? '')).toEqual({ v: RUN_VERSION, season: JSON.parse(JSON.stringify(season)), stand: { kind: 'results' }, id: 4 });
    createStore(backend).saveRun({ season });
    expect(createStore(backend).loadRun().run).toEqual({ season });
    expect(createStore(backend).loadRun().run?.id).toBeUndefined();
    // A number that is not one is no number.
    for (const id of [0, -2, 1.5, '3', null, 2 ** 53, 1e308]) {
      backend.data.set(RUN_KEY, JSON.stringify({ v: RUN_VERSION, season, id }));
      expect(createStore(backend).loadRun().run).toEqual({ season });
    }
  });

  it('is nothing, and nothing lost, where there was never one', () => {
    expect(createStore(memory()).loadRun()).toEqual({ run: undefined, lost: false });
  });

  it('works with no storage at all', () => {
    const store = createStore(undefined);
    store.saveRun({ season: newSeason(1) });
    expect(store.loadRun()).toEqual({ run: undefined, lost: false });
    expect(store.update((profile) => withSettings(profile, { rate: 4 })).settings.rate).toBe(4);
  });

  it('survives a storage that throws', () => {
    const broken: Backend = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    const store = createStore(broken);
    expect(() => store.saveRun({ season: newSeason(1) })).not.toThrow();
    expect(store.loadRun().run).toBeUndefined();
    expect(() => store.clearRun()).not.toThrow();
  });

  it('says so when a season from an older shape of the game cannot be carried over, and removes its key', () => {
    const backend = memory({ 'star-race.arena.v14': JSON.stringify(newSeason(3)), 'star-race.arena.v9': '{}' });
    const store = createStore(backend);
    expect(store.loadRun()).toEqual({ run: undefined, lost: true });
    expect([...backend.data.keys()].filter((key) => key.startsWith('star-race.arena.'))).toEqual([]);
    // Said once: the next visit has nothing to say.
    expect(createStore(backend).loadRun().lost).toBe(false);
  });

  it('says so when the run is of another version, or is not a season, and drops it', () => {
    for (const text of [
      JSON.stringify({ v: RUN_VERSION + 1, season: newSeason(3) }),
      JSON.stringify({ v: RUN_VERSION, season: { seed: 3, racers: [] } }),
      '{"v":1,"season":{"seed":2,"racers":[',
      'null',
    ]) {
      const backend = memory({ [RUN_KEY]: text });
      expect(createStore(backend).loadRun()).toEqual({ run: undefined, lost: true });
      expect(backend.data.has(RUN_KEY)).toBe(false);
    }
  });

  it('keeps a finished season, for its sheet, until it is cleared — standing nowhere but there', () => {
    const over = { ...newSeason(3), over: true };
    const backend = memory({ [RUN_KEY]: JSON.stringify({ v: RUN_VERSION, season: over, id: 4, stand: { kind: 'results' } }) });
    expect(createStore(backend).loadRun()).toEqual({ run: { season: over, id: 4 }, lost: false });
    createStore(backend).clearRun();
    expect(createStore(backend).loadRun()).toEqual({ run: undefined, lost: false });
  });

  it('shows the end of a season again after a reload on its sheet, and pays it once', () => {
    const backend = memory();
    const first = createStore(backend);
    const begun = beginSeason(first.profile);
    first.update(() => begun.profile);
    // A season the player is cut from: nothing fitted and no points, so the first cut takes them.
    let season = newSeason(21, { league: 'club' });
    season = { ...season, racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, style: undefined } : racer)) };
    first.saveRun({ season, id: begun.id });
    while (!season.over) {
      season = playRound(season, undefined, false, { film: false }).season;
      first.saveRun({ season, id: begun.id });
    }
    const cut = season.racers.find((racer) => racer.isPlayer)?.out === true;
    // The season's sheet goes up: run to its end, and paid.
    const shown = endSeason(first, season, begun.id);
    expect(shown.applied?.paid).toBe(true);
    const renown = first.profile.renown;
    expect(renown).toBe(shown.applied?.earned.total);
    // The player was cut; the season it shows has still been flown to its last race, and somebody won it.
    expect(summaryOf(shown.final).complete).toBe(true);
    expect(summaryOf(shown.final).championName).toBeTruthy();
    expect(cut).toBe(true);
    expect(shown.final.racers.find((racer) => racer.isPlayer)?.out).toBe(true);

    // A reload on the sheet: the finished season is there to show again, under its number.
    const second = createStore(backend);
    const back = second.loadRun().run;
    expect(back?.season.over).toBe(true);
    expect(back?.id).toBe(begun.id);
    const again = endSeason(second, back?.season as Season, back?.id as number);
    // The same sheet: the same table, the same earnings, the same tiers — and nothing paid twice.
    expect(again.applied?.paid).toBe(false);
    expect(again.applied?.earned).toEqual(shown.applied?.earned);
    expect(again.applied?.unlocked).toEqual(shown.applied?.unlocked);
    expect(summaryOf(again.final).table).toEqual(summaryOf(shown.final).table);
    expect(second.profile.renown).toBe(renown);
    expect(createStore(backend).profile.renown).toBe(renown);

    // New season is pressed: the finished season is let go, and a reload finds nothing to show.
    second.clearRun();
    expect(createStore(backend).loadRun().run).toBeUndefined();
    expect(createStore(backend).profile.renown).toBe(renown);
  });

  it('is gone when it is cleared', () => {
    const backend = memory();
    const store = createStore(backend);
    store.saveRun({ season: newSeason(5) });
    store.clearRun();
    expect(backend.data.has(RUN_KEY)).toBe(false);
  });

  it('knows a season from something that is not one', () => {
    expect(isSeason(newSeason(1))).toBe(true);
    expect(isSeason(JSON.parse(JSON.stringify(newSeason(1))))).toBe(true);
    expect(isSeason(undefined)).toBe(false);
    expect(isSeason({ seed: 1, round: 0, pacing: 0, solos: 0, racers: [] })).toBe(false);
    const short = newSeason(1);
    expect(isSeason({ ...short, racers: short.racers.slice(1) })).toBe(false);
  });
});

describe('a round, committed when it is run', () => {
  it('comes back to the results of the same race, not to the garage', () => {
    const backend = memory();
    const season = newSeason(7);
    // Race is pressed: the race is run, and that it was run is stored with the season it was run from.
    const result = runRound(season);
    createStore(backend).saveRun({ season, stand: { kind: 'results' } });

    const loaded = createStore(backend).loadRun();
    expect(loaded.run?.stand).toEqual({ kind: 'results' });
    const moment = momentOf(loaded.run as NonNullable<typeof loaded.run>);
    expect(moment.at).toBe('results');
    if (moment.at !== 'results') return;
    // The same race, to the tick: the same order, the same payout, and the same season after it.
    expect(moment.result.race.order).toEqual(result.race.order);
    expect(moment.result.race.ticks).toBe(result.race.ticks);
    expect(moment.result.payouts).toEqual(result.payouts);
    expect(moment.result.season).toEqual(result.season);
  });

  it('is the garage when nothing had been run', () => {
    const season = newSeason(7);
    expect(momentOf({ season })).toEqual({ at: 'garage', season });
  });

  it('keeps what a dash gave, which cannot be worked out again', () => {
    const backend = memory();
    const before = stageEnd();
    const season = runRound(before).season;
    expect(dashDue(season)).toBe(true);
    const takes = takesOf(finishDash(newDash(season)));
    createStore(backend).saveRun({ season, stand: { kind: 'dashdone', takes } });

    const loaded = createStore(backend).loadRun();
    const moment = momentOf(loaded.run as NonNullable<typeof loaded.run>);
    expect(moment.at).toBe('dashdone');
    if (moment.at !== 'dashdone') return;
    expect(moment.takes).toEqual(takes);
    expect(moment.end.season).toEqual(endStage(season, takes).season);
  });

  it('drops a stand that does not fit its season, and keeps the season', () => {
    const season = newSeason(7);
    // A dash result beside a season that has no dash due, and a stand that is not one.
    for (const stand of [{ kind: 'dashdone', takes: [] }, { kind: 'nonsense' }, 'results']) {
      const backend = memory({ [RUN_KEY]: JSON.stringify({ v: RUN_VERSION, season, stand }) });
      const loaded = createStore(backend).loadRun();
      expect(loaded.lost).toBe(false);
      expect(loaded.run).toEqual({ season });
    }
  });
});

describe('the profile', () => {
  it('starts as the defaults and writes nothing until something changes', () => {
    const backend = memory();
    const store = createStore(backend);
    expect(store.profile).toEqual(defaultProfile());
    expect(backend.data.has(PROFILE_KEY)).toBe(false);
  });

  it('is kept when it is changed, and read back by the next visit', () => {
    const backend = memory();
    createStore(backend).update((profile) => withSeen(withSettings(profile, { rate: 4, camera: 'chase', sound: false }), 'howto'));
    const again = createStore(backend).profile;
    expect(again.v).toBe(PROFILE_VERSION);
    expect(again.settings).toEqual({ ...DEFAULT_SETTINGS, rate: 4, camera: 'chase', sound: false });
    expect(hasSeen(again, 'howto')).toBe(true);
    expect(hasSeen(again, 'install')).toBe(false);
  });

  it('pays a season into the profile once, across visits, by the number kept with the run', () => {
    const backend = memory();
    const first = createStore(backend);
    // A season is started: the profile counts it, and the run carries the number.
    const begun = beginSeason(first.profile);
    first.update(() => begun.profile);
    let season = newSeason(1000, { style: 'racer', league: 'club' });
    first.saveRun({ season, id: begun.id });
    while (!season.over) season = playRound(season, undefined, false, { film: false }).season;
    // Another visit: the number comes back with the run, and the season is paid under it.
    const second = createStore(backend);
    const id = second.loadRun().run?.id;
    expect(id).toBe(1);
    const paid = applySeason(second.profile, summaryOf(season), id as number);
    expect(paid.paid).toBe(true);
    expect(paid.earned.total).toBeGreaterThan(0);
    second.update(() => paid.profile);
    // And another, before the run was cleared: nothing is paid twice, and the sheet can be shown again.
    const third = createStore(backend);
    expect(third.profile).toEqual(paid.profile);
    const again = applySeason(third.profile, summaryOf(season), id as number);
    expect(again.paid).toBe(false);
    expect(again.profile).toBe(third.profile);
    expect(again.earned).toEqual(paid.earned);
    expect(third.update(() => again.profile)).toBe(third.profile);
    // The next season is another number.
    expect(beginSeason(third.profile).id).toBe(2);
  });

  it('gives two visits open at once two numbers, and pays both seasons into one profile', () => {
    // Found in review: the game open twice (a tab and the Home Screen) each held the profile it read at the start,
    // so both numbered their season 1 — the second was then never paid — and each wrote its own Renown over the other's.
    const backend = memory();
    const tab = createStore(backend);
    const home = createStore(backend);
    const a = numberSeason(tab);
    const b = numberSeason(home);
    expect(b).not.toBe(a);
    let one = newSeason(1000, { style: 'racer', league: 'club' });
    let two = newSeason(1001, { style: 'racer', league: 'rookie' });
    while (!one.over) one = playRound(one, undefined, false, { film: false }).season;
    while (!two.over) two = playRound(two, undefined, false, { film: false }).season;
    const paidA = endSeason(tab, one, a).applied;
    const paidB = endSeason(home, two, b).applied;
    expect(paidA?.paid).toBe(true);
    expect(paidB?.paid).toBe(true);
    const stored = createStore(backend).profile;
    expect(stored.renown).toBe((paidA?.earned.total ?? 0) + (paidB?.earned.total ?? 0));
    expect(stored.records.seasons).toBe(2);
    // And a setting changed in one is not undone by the other.
    tab.update((profile) => withSettings(profile, { sound: false }));
    home.update((profile) => withSeen(profile, 'howto'));
    const both = createStore(backend).profile;
    expect(both.settings.sound).toBe(false);
    expect(hasSeen(both, 'howto')).toBe(true);
    expect(both.renown).toBe(stored.renown);
  });

  it('pays the first season after a reset, while another visit flies on a season from before it', () => {
    // Found in review: a reset started the count of seasons again from one. The game open twice — a season being flown
    // at home, the profile reset in a tab — and the season at home was paid into the new profile under number 1; the
    // tab's own first season after the reset was then number 1 too, taken as paid, and never paid.
    const backend = memory();
    const tab = createStore(backend);
    const home = createStore(backend);
    const before = numberSeason(home);
    tab.clearRun();
    tab.update(resetProfile);
    let old = newSeason(1000, { style: 'racer', league: 'club' });
    while (!old.over) old = playRound(old, undefined, false, { film: false }).season;
    // The season from before the reset goes unpaid, as the reset said it would.
    expect(endSeason(home, old, before).applied?.paid).toBe(false);
    expect(createStore(backend).profile.renown).toBe(0);
    const after = numberSeason(tab);
    expect(after).not.toBe(before);
    let next = newSeason(1001, { style: 'racer', league: 'rookie' });
    while (!next.over) next = playRound(next, undefined, false, { film: false }).season;
    const paid = endSeason(tab, next, after).applied;
    expect(paid?.paid).toBe(true);
    expect(createStore(backend).profile.renown).toBe(paid?.earned.total);
  });

  it('is never dropped by anything that happens to the season', () => {
    const backend = memory({ 'star-race.arena.v14': '{"broken":' });
    const store = createStore(backend);
    store.update((profile) => withSettings(profile, { quality: 'low' }));
    // A season of another version, a season that will not read, a season cleared.
    backend.data.set(RUN_KEY, JSON.stringify({ v: 999, season: {} }));
    expect(store.loadRun().lost).toBe(true);
    store.saveRun({ season: newSeason(2) });
    store.clearRun();
    expect(createStore(backend).profile.settings.quality).toBe('low');
  });

  it('carries the old sound switch in, once, and removes its key', () => {
    const backend = memory({ 'star-race.sound': '0' });
    expect(createStore(backend).profile.settings.sound).toBe(false);
    expect(backend.data.has('star-race.sound')).toBe(false);
    expect(createStore(backend).profile.settings.sound).toBe(false);
  });

  it('migrates anything it is handed into a whole profile', () => {
    expect(migrateProfile(undefined)).toEqual(defaultProfile());
    expect(migrateProfile('nonsense')).toEqual(defaultProfile());
    expect(migrateProfile([])).toEqual(defaultProfile());
    // Fields this version does not know, and values it does not allow, take their defaults; the rest is kept.
    const migrated = migrateProfile({
      v: 0,
      settings: { sound: false, rate: 3, camera: 'orbit', quality: 'high', haptics: true },
      seen: ['howto', 'howto', 'something-later'],
      pass: { tier: 4 },
    });
    // Everything the pass keeps is there too, from nothing: `tests/arena/meta.test.ts` reads those fields.
    expect(migrated).toEqual({
      ...defaultProfile(),
      v: PROFILE_VERSION,
      settings: { sound: false, rate: 1, camera: 'pack', quality: 'high', nudge: true },
      seen: ['howto'],
      setup: DEFAULT_CHOICE,
    });
  });

  it('remembers the hull and the league last chosen, and takes the usual ones for anything it does not know', () => {
    // The first time, the sheet opens on the first league, which is not the one the tools fly.
    expect(defaultProfile().setup).toEqual({ hull: DEFAULT_HULL, league: FIRST_LEAGUE, length: 'full' });
    expect(STOCK_CHOICE).toEqual({ hull: DEFAULT_HULL, league: DEFAULT_LEAGUE, length: 'full' });
    // A profile written before there was anything to choose gains the usual choice and loses nothing.
    const old = migrateProfile({ v: 1, settings: { sound: false }, seen: ['howto'] });
    expect(old.setup).toEqual(DEFAULT_CHOICE);
    expect(old.settings.sound).toBe(false);
    expect(old.seen).toEqual(['howto']);
    // What it knows is kept; a hull or a league this game does not have is not.
    expect(migrateProfile({ setup: { hull: 'anvil', league: 'works' } }).setup).toEqual({ hull: 'anvil', league: 'works', length: 'full' });
    expect(migrateProfile({ setup: { hull: 'anvil', league: 'works', length: 'sprint' } }).setup).toEqual({ hull: 'anvil', league: 'works', length: 'sprint' });
    expect(migrateProfile({ setup: { hull: 'anvil', league: 'works', length: 'marathon' } }).setup.length).toBe('full');
    expect(migrateProfile({ setup: { hull: 'dreadnought', league: 'rookie', paint: 3 } }).setup).toEqual({ hull: DEFAULT_HULL, league: 'rookie', length: 'full' });
    expect(migrateProfile({ setup: 'anvil' }).setup).toEqual(DEFAULT_CHOICE);
    // Every hull and every league there is can be chosen and comes back.
    for (const hull of HULL_IDS) {
      for (const league of LEAGUE_IDS) {
        for (const length of ['full', 'sprint'] as const) {
          const backend = memory();
          createStore(backend).update((profile) => withSetup(profile, { hull, league, length }));
          expect(createStore(backend).profile.setup).toEqual({ hull, league, length });
        }
      }
    }
    // Choosing the same again is not a change, and writes nothing.
    const same = defaultProfile();
    expect(withSetup(same, DEFAULT_CHOICE)).toBe(same);
    // And the words of an address are read the same way: what is not a hull or a league is the fallback.
    expect(choiceFrom('lantern', null)).toEqual({ hull: 'lantern', league: FIRST_LEAGUE, length: 'full' });
    expect(choiceFrom('lantern', null, STOCK_CHOICE)).toEqual({ hull: 'lantern', league: DEFAULT_LEAGUE, length: 'full' });
    expect(choiceFrom('', 'WORKS', { hull: 'anvil', league: 'rookie', length: 'sprint' })).toEqual({ hull: 'anvil', league: 'rookie', length: 'sprint' });
    expect(choiceFrom('anvil', 'works', STOCK_CHOICE, 'sprint')).toEqual({ hull: 'anvil', league: 'works', length: 'sprint' });
  });

  it('reads a profile that will not parse as a new one, and does not throw', () => {
    const backend = memory({ [PROFILE_KEY]: '{"v":1,"settings":' });
    expect(createStore(backend).profile).toEqual(defaultProfile());
  });
});

describe('what is kept when storage says no', () => {
  it('keeps every change this visit made when no write is taken', () => {
    const backend = memory({ [PROFILE_KEY]: JSON.stringify(defaultProfile()) });
    const store = createStore({ ...backend, setItem: () => { throw new Error('quota'); } });
    store.update((profile) => withSettings(profile, { sound: false }));
    store.update((profile) => withSetup(profile, { hull: 'anvil', league: 'works', length: 'full' }));
    // Before: the second change read the stored profile back as somebody else's, and the first was lost.
    expect(store.profile.settings.sound).toBe(false);
    expect(store.profile.setup).toEqual({ hull: 'anvil', league: 'works', length: 'full' });
  });
});

describe('a season given up', () => {
  it('is paid as far as it got: a race whose results are up has been flown', () => {
    const season = newSeason(5);
    const flown = runRound(season).season;
    expect(reachedOf({ season, stand: { kind: 'results' } })).toEqual(flown);
    expect(reachedOf({ season })).toBe(season);
    expect(flown).not.toEqual(season);
  });
});
