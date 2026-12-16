// The arena game: garage, race, results, and round again.
//
// The same shape as everything else in this repo. The rules are pure and live
// in ./sim; a race is computed whole the moment it is asked for; this file
// only decides what is on screen and moves a cursor through a film.

import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import './ui/tokens.css';
import './ui/arena.css';
import './ui/sheets.css';
import './ui/shop.css';
import './ui/preseason.css';
import './ui/pass.css';
import './ui/settings.css';

import { cssOf, lookOf, setPlayerLook, type ShipLook } from '../render3d/livery';
import type { FixtureNow, Quality, ShipSpec, Stage } from '../render3d/stage';
import { canFullscreen, createWake, isInstalled, isTouch, toggleFullscreen } from './app/device';
import {
  choiceFrom,
  hasSeen,
  passFor,
  RATES,
  unlocksOf,
  VIEWS,
  withLook,
  withSeen,
  withSettings,
  STOCK_CHOICE,
  withSetup,
  withSwap,
  contractsNow,
  resetProfile,
  TAUGHT,
  withTipsAgain,
  type Coach,
  type SeasonChoice,
  type View,
} from './app/profile';
import { bootOf, choiceOf, continueOf, homeOf, inProgress, momentOf, reachedOf, refreshOf, runRound, sameRun } from './app/run';
import { stretchesOf, wellOffset } from './app/roadside';
import { venueOf } from './app/venue';
import { canDraw3d, loadStage } from './app/stageLoader';
import { browserBackend, createStore, type Run, type Stand } from './app/store';
import { stretchOf, type Layout, type Stretch } from './sim/circuit';
import { DEFAULT_HULL, hullFrom, type HullId } from './sim/hulls';
import { aimAt, finishDash, shouldBrake, stepDash, takesOf, targetOf, type Dash, type DashTake } from './sim/dash';
import {
  buy,
  buyBench,
  buyXp,
  fit,
  paySim,
  planArm,
  reroll,
  sell,
  sellBench,
  sellLoose,
  stow,
  unlockBench,
  unlockSlot,
  garageStats,
  interestOn,
  type Garage,
} from './sim/garage';
import { perksOf } from './sim/augments';
import {
  chooseAugment,
  fieldOf,
  lengthOf,
  shapeOf,
  circuitOf,
  phaseOf,
  endStage,
  newDash,
  newSeason,
  playerOf,
  soloDue,
  withPlayerGarage,
  type RoundResult,
  type Season,
  type StageEnd,
} from './sim/season';
import { BASE_TOP_SPEED, INTEREST_MOST, COPIES_FOR, DASH_PACE, DT, FIELD, HULL_TRAITS, ROAD_HALF_WIDTH, SOLO_LANE, START_HOLD, START_SLOTS, TICK_HZ } from './sim/tuning';
import { dashDoneSheet, drawDash, mountDashHud, rewardAt } from './ui/dash';
import { eventsBetween, kitOf, minesAt, reelOf, shipsAt, standingsAt, type Reel } from './ui/film';
import { createSound, type UiSound } from './ui/audio';
import { mountGarage, type GarageFace } from './ui/garage';
import { itemOf, liveryOf, type Look } from './meta/cosmetics';
import { nextReward } from './meta/pass';
import { endSeason, giveUp, numberSeason as countSeason, previewEnd, type SeasonEnd } from './app/seasonEnd';
import { badgeOf, lookFor, setPlayerTitle, titleShown } from './ui/looks';
import { passSheet, profileSheet, roundRenown, type RoundRenown } from './ui/pass';
import { summaryOf } from './sim/summary';
import { earnedSoFar } from './meta/renown';
import { clearOf, inside, mountRaceHud, type HudShip } from './ui/raceHud';
import { augmentSheet, resultSheet } from './ui/results';
import { seasonSheet } from './ui/summary';
import { STRETCH_NAME } from './ui/route';
import { lookShown, mountPreseason, tabOf, type LookTab } from './ui/preseason';
import { mountSheets } from './ui/sheet';
import { codexSheet, giveUpSheet, nudgeSheet, resetSheet, settingsSheet, type Unspent } from './ui/settings';
import { mountCoach } from './ui/coach';
import { refusalOf } from './ui/shop';

/**
 * How much bigger than life a ship is drawn with the whole circuit in view,
 * and the least it is ever drawn at. In between it follows the camera in, so
 * a ship is about the same size on screen however much road is showing.
 */
const SCALE_FULL = 5.4;
const SCALE_LEAST = 2;
/** In a solo run, where a ship has to fit in its lane. */
const SCALE_SOLO = 1.5;
/** From beside the track, on a long lens: a little over life size, so a ship fills what the lens frames. */
const SCALE_TRACKSIDE = 1.4;
/**
 * What is pulling at a gravity well is drawn this many times the size it was
 * made: it is looked at from the height the whole circuit is. Where it stands
 * is `wellOffset` in `app/roadside.ts`.
 */
const WELL_SCALE = 3.4;
/**
 * The finish is watched from beside the line: for this long before a ship
 * crosses it and this long after, in seconds of film. Once for whoever wins
 * and once for the player.
 */
const FINISH_BEFORE = 2.2;
const FINISH_AFTER = 0.9;
/** On the screen a season starts from: how much of its window, each side, the turntable is told it has to spare. */
const STAND_FILL = 0.12;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const app = $('app');
const view = $('view');
const canvas = $<HTMLCanvasElement>('stage');

// What is kept between visits: the season being played, and the player's own settings.
const store = createStore(browserBackend());

const query = new URLSearchParams(window.location.search);
const wantedQuality = query.get('q');
/**
 * How much the stage draws: what the address asks for, else what the player
 * chose, else what the machine can do. Read when the stage is built, which is
 * the first race: a choice made in the settings before then is the one it
 * starts on.
 */
const qualityNow = (): Quality | undefined =>
  wantedQuality === 'low' || wantedQuality === 'high'
    ? wantedQuality
    : store.profile.settings.quality === 'auto'
      ? undefined
      : store.profile.settings.quality;

/** The sign that stands over each kind of stretch. */
const SIGNS: Record<Stretch, { text: string; colour: number }> = {
  debris: { text: 'DEBRIS · HULL DAMAGE', colour: 0xff965a },
  storm: { text: 'ION STORM · CHARGE', colour: 0xb48cff },
  well: { text: 'GRAVITY WELL', colour: 0xff7ad9 },
  dock: { text: 'PIT LANE · REPAIRS', colour: 0x5fe08f },
  salvage: { text: 'SALVAGE', colour: 0xf5c542 },
};

/**
 * The 3D stage. It is most of what the game weighs, and the garage, the shop,
 * the route sheet and the dash draw none of it — so none of them fetches it.
 * It is asked for when there is a race to watch: the first press of Race, or
 * coming back to a race's results. That race waits for it, behind a veil; every
 * one after finds it here. (To fetch it ahead of time instead, while the player
 * is in the garage, is one call to `wantStage()` after the first render.)
 */
let stage: Stage | undefined;
let stageAsked: Promise<void> | undefined;
function wantStage(): Promise<void> {
  stageAsked ??= loadStage(canvas, qualityNow()).then((loaded) => {
    stage = loaded?.stage;
    // Where there is no 3D view the race is told by its HUD alone.
    app.classList.toggle('flat', stage === undefined);
    // A device that could draw it and did not get it — the link dropped — asks again at the next race.
    if (stage === undefined && canDraw3d()) stageAsked = undefined;
  });
  return stageAsked;
}

type Label = { at: number; route: number; sector: number; text: string; kind: string };

/**
 * Every stretch of every road that is something — rock, storm, a well — and
 * where its label goes: the middle of it, on the road it is on.
 */
const labelsOf = (layout: Layout): Label[] =>
  stretchesOf(layout).map((stretch) => ({
    at: stretch.at,
    route: stretch.route,
    sector: stretch.sector,
    text: STRETCH_NAME[stretch.kind].toUpperCase(),
    kind: stretch.kind,
  }));

/** The circuit on the stage, and the labels that go with it. It changes after every cut. */
let labels: Label[] = [];
/** What stands beside the road: a hole at every gravity well, so a well is a thing and not a tint. */
let wells: FixtureNow[] = [];
let staged: Layout | undefined;
/** Half the width of the road on the stage: the strip is ten lanes wide, and what is beside it is beside all of them. */
let roadEdge = ROAD_HALF_WIDTH;
/** Where the circuit on the stage is, as the HUD says it: nothing for the strip, which is nowhere in particular. */
let venue: string | undefined;
/** A place asked for by a script, to look at any sky under any race (`__arena.venue`). */
let venueAsked: string | undefined;
function showCircuit(layout: Layout, round: number, solo = false): void {
  if (staged === layout) return;
  staged = layout;
  labels = labelsOf(layout);
  // Each stage of a season is flown somewhere else. The strip has a sky of its own, under its own name.
  venue = solo ? undefined : (venueAsked ?? venueOf(round, shapeOf(season)));
  const edge = solo ? (FIELD * SOLO_LANE) / 2 : ROAD_HALF_WIDTH;
  roadEdge = edge;
  wells = stretchesOf(layout)
    .filter((stretch) => stretch.kind === 'well')
    .map((well) => ({
      kind: 'well' as const,
      distance: well.at,
      route: well.route,
      offset: wellOffset(layout, well, edge),
      mine: false,
      scale: WELL_SCALE,
      tint: SIGNS.well.colour,
    }));
  stage?.setTrack(layout.track, {
    ...(venue === undefined ? {} : { venue }),
    // A well is not a dark stretch here: it is the colour of its sign, and it pulls.
    tints: { shadow: SIGNS.well.colour },
    pulls: (properties) => stretchOf(properties) === 'well',
    // The strip is a lane for every ship, side by side: wider than a road, and marked.
    halfWidth: solo ? (FIELD * SOLO_LANE) / 2 : ROAD_HALF_WIDTH,
    ...(solo ? { lanes: FIELD } : {}),
    corridor: false,
    glow: 2.4,
    // What a stretch of this circuit is, in this game's words.
    signs: (properties) => {
      const kind = stretchOf(properties);
      return kind === undefined ? undefined : SIGNS[kind];
    },
    // Rock kept close to the road it is on: there may be another road beside it.
    debrisSpread: 12,
    // A gate at the line, and one where each fork begins: the cuts that are
    // choices. On the strip, one at the line and one where the run ends.
    gates: solo ? [0, 1] : [0, ...layout.forks.map((fork) => fork.sector)],
    gateText: (sector) => {
      if (solo) return sector === 1 ? 'FINISH' : undefined;
      const fork = layout.forks.find((f) => f.sector === sector);
      return fork === undefined ? undefined : `${fork.name.toUpperCase()} FORK`;
    },
  });
}

// ---------------------------------------------------------------------------
// The season, and keeping it
// ---------------------------------------------------------------------------

function freshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/**
 * A look put on the player's ship for a script's turntable, in place of the
 * one they chose: nothing, almost always. What the player chose — paint, trim,
 * finish, pattern, badge, number — is in the profile (`profile.look`), and the
 * screen that changes it there calls `dress`.
 */
let paint: Partial<Omit<ShipLook, 'chassis'>> | undefined;

/**
 * The player's ship is the hull the season is flown on, in the look the
 * profile holds. Said to the one place every screen asks (`lookOf('player')`),
 * whenever a season is started, picked up or put in place.
 */
function dress(of: Season): void {
  setPlayerLook(lookFor(hullFrom(playerOf(of).garage.augments) ?? DEFAULT_HULL, paint ?? liveryOf(store.profile.look)));
  setPlayerTitle(titleShown(store.profile.look.title));
}

/** What a round did for the pass: the season before it and after it, read against the profile's contracts. */
const renownOfRound = (before: Season, after: Season): RoundRenown => roundRenown(store.profile, summaryOf(before), summaryOf(after));

/**
 * The number of the season being played (the profile's `beginSeason`): what the pass pays
 * it by, once. 0 until there is a season — the one that stands in while the
 * new-season sheet is up is never numbered, never saved and never paid.
 */
let seasonId = 0;

/** Take the next number for a season: the profile counts it. */
const numberSeason = (): number => countSeason(store);

/** Keep the season, with its number, and where it stands if that is not the garage. */
function keep(stand?: Stand): void {
  store.saveRun({ season, id: seasonId, ...(stand === undefined ? {} : { stand }) });
}

/**
 * Pay a season into the profile: Renown, records, titles, contracts
 * (`app/seasonEnd.ts`). A season the player was cut from is run to its end
 * without them first — a few races with no film, on this thread — so that it
 * has a champion and a final place. Paid once, however often this is called
 * for the same number; a season with no number is not paid. What comes back
 * is what the season's sheet says.
 */
const paySeason = (of: Season, id: number): SeasonEnd => endSeason(store, of, id);

/** A new season on the hull and in the league chosen, kept from the moment it exists: a reload must find this one, not deal another. */
function startSeason(seed: number, setup: SeasonChoice): Season {
  const fresh = newSeason(seed, { hull: setup.hull, league: setup.league, length: setup.length });
  seasonId = numberSeason();
  store.saveRun({ season: fresh, id: seasonId });
  dress(fresh);
  return fresh;
}

/** The season moved: keep it. Every change to it goes through here. */
function commit(next: Season): void {
  season = next;
  dress(season);
  keep();
}

// ---------------------------------------------------------------------------
// Sound. Nothing exists until the first tap: a browser will not let it.
// ---------------------------------------------------------------------------

const sound = createSound(store.profile.settings.sound);
app.classList.toggle('muted', !sound.on);
window.addEventListener('pointerdown', () => sound.unlock(), { capture: true });

/** What a button sounds like, by what it does. Buying and selling are heard where the money moves. */
const TAP: Record<string, UiSound> = {
  openshop: 'open',
  openroute: 'open',
  closeshop: 'close',
  closeroute: 'close',
  offer: 'pick',
  hint: 'close',
  arm: 'pick',
  slot: 'pick',
  bench: 'pick',
  racer: 'pick',
  augment: 'pick',
  pickhull: 'pick',
  pickleague: 'pick',
  picklength: 'pick',
  look: 'pick',
  pass: 'open',
  start: 'race',
  resume: 'race',
  home: 'close',
  unpreview: 'close',
  preview: 'pick',
  hull: 'pick',
  settings: 'open',
  codex: 'open',
  set: 'pick',
  'coach-x': 'close',
};
/**
 * Whether the tap being handled has already been heard: a buy, a sale, a
 * refusal and an augment each have a sound of their own, and a tap is one
 * sound, not two on top of each other.
 */
let spoke = false;
/** The last few of those sounds, newest last: as near as a script gets to hearing them. */
const heard: UiSound[] = [];
function ui(kind: UiSound): void {
  heard.push(kind);
  if (heard.length > 12) heard.shift();
  sound.ui(kind);
}
function say(kind: UiSound): void {
  spoke = true;
  ui(kind);
}
// On the way back up, after whatever the tap did: it clicks only if nothing else spoke.
document.addEventListener('click', (event) => {
  const heard = spoke;
  spoke = false;
  if (heard) return;
  const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('button, [data-do]');
  if (hit === null || hit === undefined) return;
  const what = hit.dataset['do'] ?? '';
  if (what === 'openshop') shopLooked = true;
  // The switch should not click itself off.
  if (what === 'sound') return;
  ui(TAP[what] ?? 'tap');
});

function flipSound(): void {
  const now = sound.toggle();
  store.update((profile) => withSettings(profile, { sound: now }));
  app.classList.toggle('muted', !now);
  if (now) sound.unlock();
}

// A phone left alone for the length of a race dims and locks: not while one is playing.
const wake = createWake();

// What was being played, if anything was; and whether a season was there that this game can no longer read.
const found = store.loadRun();
const askedSeed = query.get('seed');
/** A season asked for by its seed in the address is that season: begun, or picked up where it was left. */
const wanted = askedSeed === null || askedSeed === '' ? undefined : Number(askedSeed) >>> 0;
/**
 * What this load opens on (`bootOf`): the home screen — the screen a season starts from — whatever was saved, unless
 * the season saved has ended (its sheet) or the address names a season by its seed (straight into that one).
 */
const boot = bootOf(found.run, wanted);
/** A season picked up as it stands at load: on its own sheet, or straight back into it for its seed. */
const resumed = boot.at === 'over' || boot.at === 'resume' ? boot.run : undefined;
/**
 * The season in progress while the home screen is up: what Continue picks up, exactly where it was left. Set at a
 * load that has one and by the garage's Home; nothing while a season is being played, and nothing with none to go on.
 */
let held: Run | undefined = boot.at === 'home' ? boot.run : undefined;

/**
 * What a season is started with: the hull and the league. It opens on what was
 * chosen last time. An address that names a seed may name these too
 * (`?seed=7&hull=anvil&league=works`); a seed alone is the usual hull in the
 * usual league, whoever opens it, so that a seed is one season and not one
 * for each player's habits.
 */
let choice: SeasonChoice =
  wanted !== undefined
    ? choiceFrom(query.get('hull'), query.get('league'), STOCK_CHOICE, query.get('length'))
    : held !== undefined
      ? choiceOf(held.season)
      : store.profile.setup;
/**
 * On the home screen no season is begun until it is asked for. With none in progress this one stands in — never
 * saved, never drawn — so that everything below has a season to read; with one, it is that one, to go on with.
 */
const asking = boot.at === 'home';
// A season asked for by its seed, with another one in the middle of being played: that one is given up, and paid for what was done in it.
if (boot.at === 'seed' && boot.giveUp?.id !== undefined) paySeason(reachedOf(boot.giveUp), boot.giveUp.id);
let season: Season = resumed?.season ?? held?.season ?? (asking ? newSeason(1, choice) : startSeason(wanted ?? freshSeed(), choice));
{
  // Picked up: under its own number, or — saved before seasons had numbers — under one given now.
  const kept = resumed ?? held;
  if (kept !== undefined) {
    seasonId = kept.id ?? numberSeason();
    if (kept.id === undefined) store.saveRun({ ...kept, id: seasonId });
    if (held !== undefined) held = { ...held, id: seasonId };
  }
}
dress(season);
/**
 * What is on screen. `setup` is the sheet a season starts from; `loading` is a
 * race that has been run and is waiting for the stage to arrive; `results` and
 * `dashdone` are a sheet over what was just watched; `over` is the end of a
 * season.
 */
let mode: 'setup' | 'garage' | 'loading' | 'race' | 'results' | 'over' | 'dash' | 'dashdone' = 'garage';
let pending: RoundResult | undefined;
let reel: Reel | undefined;
let cursor = 0;
/** The stretches of a film that are watched from beside the line, and which ship each is about. */
let cuts: { from: number; to: number; focus: number }[] = [];
/** Where on the lap the line a race ends on is: where the trackside camera stands for the finish. */
let lineAt = 0;
/** How many more frames the stage draws behind a sheet before it rests. */
let behind = 0;
// How the last film was watched is how the next one starts.
let rate = store.profile.settings.rate;
let paused = false;
let camera: View = store.profile.settings.camera;

/** Things said once, in the garage's strip, and put away with a tap. */
let lostNotice = found.lost;
const HINT_TEXT: Record<'howto' | 'install', string> = {
  // Said after the coach marks, which have said how buying works (`ui/coach.ts`): this is the rest of it.
  howto: 'Tap anything to see what it is. Tap a part, then where it should go.',
  install: 'This browser cannot go full screen. For the whole screen, add the game to your Home Screen from the Share menu.',
};
function faceOf(): GarageFace {
  const profile = store.profile;
  const full = canFullscreen();
  const hint = lostNotice
    ? { id: 'lost', text: 'Your last season could not be carried over: the game has changed since it was saved. This is a new one.' }
    : // The how-to line comes after the first season's coach marks have shown the way to a race: one thing said at a time.
      !hasSeen(profile, 'howto') && hasSeen(profile, 'race')
      ? { id: 'howto', text: HINT_TEXT.howto }
      : !full && isTouch() && !isInstalled() && !hasSeen(profile, 'install')
        ? { id: 'install', text: HINT_TEXT.install }
        : undefined;
  // The season's three contracts and how far it has got with each: read off the season as it stands, every draw.
  const contracts = contractsNow(profile, summaryOf(season));
  return hint === undefined ? { canFull: full, contracts } : { canFull: full, hint, contracts };
}

// ---------------------------------------------------------------------------
// The three screens
// ---------------------------------------------------------------------------

const garage = mountGarage(
  {
    top: $('top'),
    side: $('side'),
    over: $('over'),
    rail: $('rail'),
    deck: $('deck'),
    shop: $('shop'),
    route: $('route'),
  },
  {
  onBuy: (offer) => shop((g) => buy(g, offer)),
  onSell: (where, index) =>
    shop((g) => (where === 'bench' ? sellBench(g, index) : where === 'loose' ? sellLoose(g, index) : sell(g, index))),
  onStow: (slot) => shop((g) => stow(g, slot)),
  onFit: (bench, slot) => shop((g) => fit(g, bench, slot)),
  onXp: () => shop(buyXp),
  onUnlock: (what) => shop(what === 'bench' ? unlockBench : unlockSlot),
  onBench: () => shop(buyBench),
  onReroll: () => shop((g) => reroll(g, season.seed ^ 0x51ed)),
  onArm: (sector, route) => shop((g) => planArm(g, sector, route)),
  onRace: () => startRace(),
  onSimulate: () => shop(paySim),
  onFull: toggleFullscreen,
  onSound: flipSound,
  onHome: () => goHome(),
  onHint: (id) => {
    if (id === 'lost') lostNotice = false;
    else if (id === 'howto' || id === 'install') store.update((profile) => withSeen(profile, id));
    garage.render(season);
  },
  onPass: () => openPass(),
  onSettings: () => openSettings(),
  onCodex: (word) => openCodex(word),
  face: faceOf,
  },
);

const hud = mountRaceHud($('hud'), {
  onRate: () => {
    rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length] ?? 1;
    store.update((profile) => withSettings(profile, { rate }));
  },
  onPause: () => {
    paused = !paused;
  },
  onCamera: () => {
    camera = VIEWS[(VIEWS.indexOf(camera) + 1) % VIEWS.length] ?? 'pack';
    store.update((profile) => withSettings(profile, { camera }));
  },
  onSkip: () => {
    if (reel !== undefined) cursor = reel.race.ticks - 1;
    stage?.jump();
  },
  onSound: flipSound,
});

/** The one owner of the sheet layer: results, the augment choice, the dash's result, the end of a season. */
const sheets = mountSheets($('modal'));

/**
 * The first season's coach marks (`ui/coach.ts`): said on the garage, in the
 * shop and on a race's results, and nowhere while another sheet is up.
 */
const coach = mountCoach($('coach'), {
  seen: () => store.profile.seen,
  see: (mark: Coach) => {
    store.update((profile) => withSeen(profile, mark));
    // The garage's how-to line waits on the marks: drawn again once the tap that put one away has done its work.
    if (mode === 'garage') window.requestAnimationFrame(() => mode === 'garage' && garage.render(season));
  },
  screen: () =>
    mode === 'results'
      ? 'results'
      : mode !== 'garage' || sheets.isOpen
        ? undefined
        : document.querySelector('#shop.on') !== null
          ? 'shop'
          : document.querySelector('#route.on') !== null
            ? undefined
            : 'garage',
});

/** What a race said. Continue is the only way on; the film can be watched again first. */
function showResults(result: RoundResult): void {
  mode = 'results';
  // The finish is drawn behind the sheet once, and kept: nobody can see it move.
  behind = 3;
  sound.scene('results');
  // The season the race was run from is the one still held: `pending.season` is the one after it.
  sheets.open(resultSheet(result, renownOfRound(season, result.season)), (act) => {
    if (pending === undefined) return;
    if (act === 'replay') {
      sheets.close();
      toFilm(pending);
    } else if (act === 'continue') {
      const next = pending.season;
      pending = undefined;
      reel = undefined;
      sheets.close();
      commit(next);
      if (season.over) finishSeason();
      else toGarage();
    }
  });
}

/**
 * The season is over. The one place that happens, whichever way it ended: on
 * the last race, or on a cut. What a finished season is worth — a summary, a
 * record, the pass — is added here.
 */
function finishSeason(): void {
  mode = 'over';
  hud.stop();
  setScreen('garage');
  garage.clear();
  // The season stays kept until New season: a reload here comes back to this sheet, and pays nothing twice.
  const end = paySeason(season, seasonId);
  const show = (animate: boolean): void =>
    sheets.open(seasonSheet({ final: end.final, applied: end.applied, look: store.profile.look, animate }), (act, key) => {
      if (act === 'wearit') {
        // One tap to wear a thing the season gave: kept at once, and the sheet says it is worn.
        const next = putOn(key);
        if (next) say('pick');
        else say('no');
        show(false);
      } else if (act === 'new') {
        store.clearRun();
        sheets.close();
        askSetup();
      }
    });
  show(true);
}

/** Wear a thing by its id (`paint:bronze`, `title:club`): kept in the profile, and on the ship. False, and nothing changed, for a thing not owned. */
function putOn(id: string): boolean {
  const item = itemOf(id);
  if (item === undefined) return false;
  store.update((profile) => withLook(profile, { [item.kind]: item.key }));
  // On the screen a season starts from, the ship on the stand is the hull picked there, not the last season's.
  if (mode === 'setup') {
    if (unlocksOf(store.profile).has(id)) previewing = undefined;
    setPlayerTitle(titleShown(store.profile.look.title));
    showSetup();
  } else {
    dress(season);
  }
  return (store.profile.look as unknown as Record<string, string>)[item.kind] === item.key;
}

/**
 * The screen a season starts from (`ui/preseason.ts`): the hull, the league
 * and what the ship looks like, with the ship turning in the middle of it.
 * What is worn is kept in the profile the instant it is put on; the hull and
 * the league are kept when the season is started.
 */
const pre = mountPreseason($('pre'), {
  onHull: (hull) => choose({ hull }),
  onLeague: (league) => choose({ league }),
  onLength: (length) => choose({ length }),
  onLook: (change) => wear(change),
  onPreview: (id) => preview(id),
  onStart: () => beginSeason(),
  onResume: () => carryOn(),
  onPass: () => openPass(),
  onProfile: () => openProfile(),
  onSettings: () => openSettings(),
  onTurn: (by) => {
    if (by === undefined) stage?.poseStudio();
    else stage?.turnStudio(by);
  },
});

/**
 * The pass (`ui/pass.ts`): the thirty tiers, the three contracts and the free
 * swap. From the screen a season starts from it is about the season to come —
 * the hull and league picked, and contracts not yet begun; during a season,
 * about the season being flown.
 */
function openPass(): void {
  // On the home screen with a season in progress, the pass is about that season: its contracts, and no swap.
  const between = mode === 'setup' && held === undefined;
  const hull = between ? choice.hull : (hullFrom(playerOf(season).garage.augments) ?? DEFAULT_HULL);
  const league = between ? choice.league : season.league;
  // Between seasons the contracts are measured against a season nothing has been flown in.
  const progress = summaryOf(between ? newSeason(1, choice) : season);
  sheets.open(passSheet({ profile: store.profile, hull, league, progress, running: !between, previewable: mode === 'setup' }), (act, key) => {
    // The swap is made between seasons (`withSwap` says why): during one, the sheet offers none, and none is made.
    if (act === 'swap' && between) {
      const was = store.profile;
      store.update((profile) => withSwap(profile, Number(key), progress));
      say(store.profile === was ? 'no' : 'pick');
      openPass();
    } else if (act === 'profile') {
      openProfile();
    } else if (act === 'preview' && mode === 'setup') {
      // A tier not reached, looked at on the ship: the sheet goes, and the ship wears it, as a preview.
      sheets.close();
      preview(key);
    } else if (act === 'codex') {
      openCodex('renown', openPass);
    } else if (act === 'close') {
      sheets.close();
      // The garage under it says the same three contracts, and whatever was swapped.
      if (mode === 'garage') garage.render(season);
    }
  });
}

// ---------------------------------------------------------------------------
// Settings, the codex, and starting again
// ---------------------------------------------------------------------------

/** The settings (`ui/settings.ts`): from the garage's gear and the gear on the screen a season starts from. */
function openSettings(): void {
  const profile = store.profile;
  sheets.open(
    settingsSheet({
      settings: { ...profile.settings, sound: sound.on },
      taught: TAUGHT.some((hint) => hasSeen(profile, hint)),
      canFull: canFullscreen(),
      full: document.fullscreenElement !== null,
      ...(stage === undefined ? {} : { drawing: stage.currentQuality }),
    }),
    (act, key) => {
      if (act === 'set') {
        setting(key);
        openSettings();
      } else if (act === 'tips') {
        store.update(withTipsAgain);
        openSettings();
        coach.refresh();
      } else if (act === 'reset') {
        openReset();
      } else if (act === 'codex') {
        openCodex(undefined, openSettings);
      } else if (act === 'close') {
        sheets.close();
        if (mode === 'garage') garage.render(season);
      }
    },
  );
}

/** One switch on the settings sheet, as `name:value`: kept in the profile, and in force at once where it can be. */
function setting(key: string): void {
  const [name, value] = key.split(':');
  if (name === 'sound') {
    if ((value === 'on') !== sound.on) flipSound();
  } else if (name === 'quality' && (value === 'auto' || value === 'low' || value === 'high')) {
    store.update((profile) => withSettings(profile, { quality: value }));
    // In force now, on a stage that has arrived (one that has not is built on it): Low or High is held, whatever
    // the frame rate; Auto starts again from everything and gives less to draw if the phone cannot keep up.
    if (value === 'auto') stage?.setQuality('high', false);
    else stage?.setQuality(value, true);
  } else if (name === 'camera' && (value === 'pack' || value === 'chase')) {
    camera = value;
    store.update((profile) => withSettings(profile, { camera }));
  } else if (name === 'rate') {
    const next = RATES.find((r) => String(r) === value);
    if (next !== undefined) {
      rate = next;
      store.update((profile) => withSettings(profile, { rate }));
    }
  } else if (name === 'nudge') {
    store.update((profile) => withSettings(profile, { nudge: value === 'on' }));
  } else if (name === 'full') {
    if ((value === 'on') !== (document.fullscreenElement !== null)) {
      toggleFullscreen();
      // The screen says it is full once it is: the sheet is drawn again then.
      document.addEventListener('fullscreenchange', () => document.querySelector('#modal .sh-settings') !== null && openSettings(), { once: true });
    }
  }
}

/** The codex, at a word if one is asked for; Back goes to wherever it was opened from, or shuts it. */
function openCodex(word?: string, back?: () => void): void {
  sheets.open(codexSheet(word), (act) => {
    if (act !== 'close') return;
    if (back !== undefined) back();
    else sheets.close();
  });
  if (word !== undefined) document.querySelector(`#modal [data-term="${word}"]`)?.scrollIntoView({ block: 'center' });
}

/** Starting again, asked first and said in full; done, it is the screen a season starts from, as the first time. */
function openReset(): void {
  const running =
    mode === 'setup' && held === undefined
      ? undefined
      : { round: season.round, over: season.over, earned: earnedSoFar(summaryOf(season)), rounds: shapeOf(season).rounds };
  sheets.open(resetSheet(store.profile, running), (act) => {
    if (act === 'back') {
      openSettings();
      return;
    }
    if (act !== 'reset') return;
    // The season being played goes with it, unpaid: its number was the old profile's.
    store.clearRun();
    held = undefined;
    store.update(resetProfile);
    say('sell');
    sheets.close();
    choice = store.profile.setup;
    dress(season);
    askSetup();
  });
}

/** Whether the shop has been opened since the last race: Race asks first only when it has not. */
let shopLooked = false;

/** What Race asks about, if it asks: credits that would buy something in a shop that has not been looked at. */
function unspentOf(): Unspent | undefined {
  const garage = playerOf(season).garage;
  const within = garage.shop.filter((id, i) => id !== null && refusalOf(garage, i) === undefined).length;
  if (within === 0) return undefined;
  const more = perksOf(garage.augments).interest;
  const solo = soloDue(season);
  return {
    credits: garage.credits,
    within,
    interest: solo ? 0 : interestOn(garage.credits, more),
    cap: INTEREST_MOST + more,
    solo,
    go: season.pacing > 0 ? 'Pacing lap' : solo ? 'Solo run' : 'Race',
  };
}

/** The question, asked: race all the same, go to the shop, or race and never be asked again. */
function askUnspent(unspent: Unspent): void {
  sheets.open(nudgeSheet(unspent), (act) => {
    sheets.close();
    if (act === 'shop') {
      shopLooked = true;
      garage.openShop();
    } else if (act === 'race' || act === 'never') {
      if (act === 'never') store.update((profile) => withSettings(profile, { nudge: false }));
      startRace(true);
    }
  });
}

/** The profile (`ui/pass.ts`): records, and the titles to choose which to wear. Reached from the pass, and back to it. */
function openProfile(): void {
  sheets.open(profileSheet(store.profile), (act, key) => {
    if (act === 'wearit') {
      say(putOn(key) ? 'pick' : 'no');
      openProfile();
    } else if (act === 'pass') {
      openPass();
    } else if (act === 'close') {
      sheets.close();
    }
  });
}

/** The screen again, with what is chosen now: after every pick, and when the turntable arrives. */
function showSetup(): void {
  if (mode !== 'setup') return;
  // The ship on the stand is the hull that is picked, in what the profile wears — with a thing not owned on it while it is previewed.
  setPlayerLook(lookFor(choice.hull, paint ?? liveryOf(lookShown(store.profile.look, previewing))));
  turntable = {
    // As a season starts it: three slots and nothing in them. The Lantern has its shield up — its rule is in the picture.
    spec: { id: 'player', isPlayer: true, build: [], shieldMax: choice.hull === 'lantern' ? HULL_TRAITS.lantern.gives.shield : 0, slots: START_SLOTS },
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  };
  const staged = stage !== undefined;
  app.classList.toggle('staged', staged);
  pre.show({
    choice,
    look: store.profile.look,
    unlocks: unlocksOf(store.profile),
    pass: passFor(store.profile),
    next: nextReward(store.profile.renown),
    staged,
    // Whose grid the big button leads to: the season in progress while it says Continue, else the one it would start.
    rivals: fieldOf(held !== undefined && sameAsHeld() ? held.season.seed : nextSeed),
    running: held === undefined ? undefined : homeOf(held),
    preview: previewing,
  });
}

/** Whether what is picked is what the season in progress is flown on: the big button is then Continue. */
const sameAsHeld = (): boolean => {
  if (held === undefined) return false;
  const own = choiceOf(held.season);
  return own.hull === choice.hull && own.league === choice.league && own.length === choice.length;
};

/**
 * A thing not owned, on the ship to be looked at, by its id: or none, to go back to what is worn. Never kept, never
 * raced; it ends when the screen is left. Anything that is owned, or is not a look on the ship, is no preview.
 */
let previewing: string | undefined;
function preview(id: string | undefined): void {
  if (mode !== 'setup') return;
  const item = id === undefined ? undefined : itemOf(id);
  previewing = item === undefined || item.kind === 'title' || unlocksOf(store.profile).has(item.id) ? undefined : item.id;
  if (item !== undefined && previewing !== undefined) pre.open(tabOf(item.kind));
  showSetup();
}

/** Put something on: kept in the profile at once. A thing that is not owned is not put on (`withLook`). */
function wear(change: Partial<Look>): void {
  if (mode !== 'setup') return;
  store.update((profile) => withLook(profile, change));
  // Something owned put on: whatever was being looked at is put back.
  previewing = undefined;
  showSetup();
}

/**
 * Before a season: the screen that asks for a hull, a league and a look.
 * Nothing is begun, and no season saved, until Start. The one way into a new
 * season that was not asked for by its seed.
 */
function askSetup(): void {
  mode = 'setup';
  // An address that named a season has had it: a reload from here is to come back to the season begun next, not to
  // give that one up for the named one again.
  const url = new URL(window.location.href);
  const named = ['seed', 'hull', 'league', 'length'].filter((key) => url.searchParams.has(key));
  if (named.length > 0) {
    for (const key of named) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, '', url);
  }
  hud.stop();
  setScreen('garage');
  garage.clear();
  app.classList.add('pre');
  nextSeed = freshSeed();
  previewing = undefined;
  // With a season in progress the pickers open on its own hull, league and length: Continue is the big button.
  if (held !== undefined) choice = choiceOf(held.season);
  /** A hull or a league picked: the screen again, with it lit. Anything that is not one changes nothing. */
  choose = (pick) => {
    if (mode !== 'setup') return;
    choice = choiceFrom(pick.hull ?? choice.hull, pick.league ?? choice.league, choice, pick.length ?? choice.length);
    showSetup();
  };
  showSetup();
  // The turntable is the 3D stage: asked for now, and the drawing stands in until it is here.
  void wantStage().then(showSetup);
}
let choose: (pick: { hull?: string; league?: string; length?: string }) => void = () => undefined;

/** The screen a season starts from is put away: the season has begun, or a script has put another in its place. */
function leaveSetup(): void {
  previewing = undefined;
  pre.hide();
  turntable = undefined;
  app.classList.remove('pre', 'staged');
}

/**
 * The seed of the season the screen will start: drawn when the screen goes
 * up, so that the grid it shows is the grid Start begins.
 */
let nextSeed = freshSeed();

/** A new season, on what was chosen — which is remembered for the next one. `seed` is for a script that wants a known season. */
function beginSeason(seed: number = nextSeed): void {
  if (mode !== 'setup') return;
  // A season begun in another visit while this one showed nothing to continue: put on the screen, not begun over.
  const other = held === undefined ? inProgress(store.loadRun().run) : undefined;
  if (other !== undefined) {
    settle({ at: 'home', run: other });
    return;
  }
  // A season in progress is never given up by accident: asked first, in numbers.
  if (held !== undefined) {
    askGiveUp(seed);
    return;
  }
  store.update((profile) => withSetup(profile, choice));
  sheets.close();
  leaveSetup();
  season = startSeason(seed, choice);
  toGarage();
}

/**
 * New season with a season in progress: a sheet that says what is given up and what it is paid for what was done.
 * Given up, it is paid — once, by its number — and the new season starts on what is picked.
 */
function askGiveUp(seed: number): void {
  const run = held;
  if (run === undefined) return;
  const id = run.id ?? seasonId;
  const reached = reachedOf(run);
  const paid = previewEnd(store.profile, reached, id);
  const open = contractsNow(store.profile, summaryOf(reached))
    .filter((row) => !row.progress.done)
    .map((row) => row.contract.name);
  sheets.open(giveUpSheet({ home: homeOf(run), paid, open, next: choice }), (act) => {
    if (act === 'back') {
      sheets.close();
      return;
    }
    if (act !== 'giveup' || held !== run) return;
    // The game may be open twice: if the season stored is no longer the one this sheet was about, as it was when the
    // sheet said what it pays, nothing is given up — the screen is put right instead, and the player asked again.
    if (!sameRun(run, store.loadRun().run)) {
      sheets.close();
      settle(refreshOf(run, store.loadRun().run));
      return;
    }
    // Paid once, by its number, what the sheet said; and let go.
    giveUp(store, run, id);
    held = undefined;
    say('sell');
    sheets.close();
    beginSeason(seed);
  });
}

/** The home screen's Continue: the season in progress, picked up exactly where it was left, in the look worn now. */
function carryOn(): void {
  if (mode !== 'setup' || held === undefined) return;
  // What is stored now, not what this visit last saw: another visit may have flown it on, given it up or ended it.
  const now = continueOf(held, store.loadRun().run);
  if (now.at !== 'go') {
    settle(now);
    return;
  }
  const run = now.run;
  held = undefined;
  sheets.close();
  leaveSetup();
  season = run.season;
  seasonId = run.id ?? seasonId;
  dress(season);
  pickUp(run);
}

/**
 * Continue found the season it was about gone from the store — given up, or ended, in another visit: the screen is put
 * right as a load would put it, and nothing is saved over the season that is there now.
 */
function settle(now: ReturnType<typeof refreshOf>): void {
  say('no');
  if (now.at === 'over') {
    held = undefined;
    sheets.close();
    leaveSetup();
    season = now.run.season;
    seasonId = now.run.id ?? 0;
    dress(season);
    finishSeason();
    return;
  }
  held = now.at === 'home' ? now.run : undefined;
  if (held !== undefined) choice = choiceOf(held.season);
  if (held?.id !== undefined) seasonId = held.id;
  showSetup();
}

/** A season picked up as it was saved: on a sheet if a race or a dash had been run, else in the garage (or what it waits on). */
function pickUp(run: Run): void {
  const moment = momentOf(run);
  if (moment.at === 'results') {
    resumeResults(moment.result);
  } else if (moment.at === 'dashdone') {
    hud.stop();
    garage.clear();
    setScreen('race');
    app.classList.add('dashing');
    showDashDone(moment.takes, moment.end);
  } else {
    toGarage();
  }
}

/** From the garage to the home screen: the season is kept as it is, and Continue there comes back to it. Never mid-race. */
function goHome(): void {
  if (mode !== 'garage' || season.over) return;
  sheets.close();
  keep();
  held = { season, id: seasonId };
  askSetup();
}

function setScreen(screen: 'garage' | 'race'): void {
  sound.scene(screen);
  app.classList.toggle('garage', screen === 'garage');
  app.classList.toggle('race', screen === 'race');
}

function shop(change: (g: Garage) => Garage): void {
  if (mode !== 'garage') return;
  const before = playerOf(season).garage;
  const after = change(before);
  // Money going out is something bought; money coming in is something sold.
  if (after.credits < before.credits) say('buy');
  else if (after.credits > before.credits) say('sell');
  else if (after === before) say('no');
  commit(withPlayerGarage(season, after));
  garage.render(season);
}

function toGarage(): void {
  const phase = phaseOf(season);
  // The last race of a stage has been run, and its cut has fallen: the dash comes before anything else.
  if (phase === 'dash') {
    toBrief();
    return;
  }
  mode = 'garage';
  hud.stop();
  setScreen('garage');
  garage.render(season);
  // A stage has just ended: the season is waiting on a choice before anything else.
  if (phase === 'augment' && season.offer !== undefined) {
    sheets.open(augmentSheet(season.offer), (act, id) => {
      if (act !== 'augment') return;
      say('augment');
      sheets.close();
      commit(chooseAugment(season, id));
      toGarage();
    });
  }
}

/** A ship as the stage builds it: what is fitted, and how many slots its hull has grown to hold. */
function specOf(id: string, parts: Parameters<typeof kitOf>[0], shield: number): ShipSpec {
  const slots = season.racers.find((racer) => racer.id === id)?.garage.slots;
  return { id, isPlayer: id === 'player', build: kitOf(parts), shieldMax: shield, ...(slots === undefined ? {} : { slots }) };
}

/** Put a race on the stage: its circuit, its ships, and the film of it. Nothing moves yet. */
function stageFilm(result: RoundResult): void {
  showCircuit(result.layout, result.round, result.solo !== undefined);
  const race = result.race;
  reel = reelOf(race, result.layout);
  stage?.setField(
    result.entrants.map((entrant, i) => specOf(entrant.id, entrant.parts, race.stats[i]?.shield ?? 0)),
  );
}

function beginFilm(result: RoundResult): void {
  stageFilm(result);
  const race = result.race;
  const filmEntrants = result.entrants;
  cursor = 0;
  // The finish, from beside the line: the winner's, and then the player's own.
  const mine = filmEntrants.findIndex((entrant) => entrant.id === 'player');
  const crossed = race.events.filter((event) => event.kind === 'finish');
  const window = (event: { tick: number; ship: number } | undefined): { from: number; to: number; focus: number }[] =>
    event === undefined
      ? []
      : [{ from: event.tick - FINISH_BEFORE * TICK_HZ, to: event.tick + FINISH_AFTER * TICK_HZ, focus: event.ship }];
  cuts = [...window(crossed[0]), ...window(crossed.find((event) => event.ship === mine && event !== crossed[0]))];
  // A solo run ends where its strip does, not where it began.
  lineAt = result.solo === undefined ? 0 : (result.layout.track.sectors[1]?.start ?? 0);
  paused = false;
  mode = 'race';
  setScreen('race');
  const ships: HudShip[] = filmEntrants.map((entrant, i) => {
    const look = lookOf(entrant.id);
    const stats = race.stats[i];
    return {
      name: entrant.name,
      tag: look.tag,
      colour: cssOf(look.primary),
      badge: badgeOf(entrant.id),
      isPlayer: entrant.id === 'player',
      hull: stats?.hull ?? 100,
      shield: stats?.shield ?? 0,
      abilities: (stats?.abilities ?? []).map((a) => ({ name: a.part.name, cls: a.part.cls })),
    };
  });
  hud.start(ships, venue);
}

/** Watch a race that has been run, as soon as there is a stage to watch it on. */
function toFilm(result: RoundResult): void {
  mode = 'loading';
  app.classList.add('loading');
  void wantStage().then(() => {
    app.classList.remove('loading');
    if (mode === 'loading' && pending === result) beginFilm(result);
  });
}

function startRace(asked = false): void {
  // Only what the garage's button starts: a race, a pacing lap or a solo run — never past the end, nor over a choice or a dash owed.
  const phase = phaseOf(season);
  if (mode !== 'garage' || phase === 'over' || phase === 'augment' || phase === 'dash') return;
  // Credits that would buy something, and a shop not looked at since the last race: asked once, unless the player said never.
  const unspent = asked || shopLooked || !store.profile.settings.nudge ? undefined : unspentOf();
  if (unspent !== undefined) {
    askUnspent(unspent);
    return;
  }
  shopLooked = false;
  // The whole race, now. What follows is only watching it.
  // A person flies the dash at the end of a stage themselves: the season waits there for them.
  pending = runRound(season);
  // And it is run for good: coming back finds its results, not the garage and the same dice.
  keep({ kind: 'results' });
  say('race');
  toFilm(pending);
}

/** Coming back to a race that had been run: straight to what it said, with the finish behind it when the stage arrives. */
function resumeResults(result: RoundResult): void {
  pending = result;
  hud.stop();
  garage.clear();
  setScreen('race');
  showResults(result);
  void wantStage().then(() => {
    if (pending === result && mode === 'results') {
      stageFilm(result);
      behind = 3;
    }
  });
}

// ---------------------------------------------------------------------------
// The dash: the one part of the game that is flown by hand, and a mode of its own
// ---------------------------------------------------------------------------

const dashCanvas = $<HTMLCanvasElement>('dashmap');
const dashHud = mountDashHud($('hud'));
let dash: Dash | undefined;
/** Which of the dash's ships is the player's. */
let dashMine = 0;
/** Whether the clock is running: before it, a reward is tapped to choose it. */
let dashStarted = false;
/** Wall-clock time not yet turned into ticks, and how long since the player's own dash ended. */
let dashOwed = 0;
let dashAfter = 0;
let dashEnded: StageEnd | undefined;

/** Which sides of the screen are held: by a finger each, by the arrow keys, or by a script. */
const fingers = new Map<number, 'left' | 'right'>();
const keys = new Set<string>();
let scripted: { left: boolean; right: boolean } | undefined;
function pressed(): { left: boolean; right: boolean } {
  if (scripted !== undefined) return scripted;
  const sides = [...fingers.values()];
  const brake = keys.has(' ') || keys.has('ArrowDown') || keys.has('s');
  return {
    left: brake || sides.includes('left') || keys.has('ArrowLeft') || keys.has('a'),
    right: brake || sides.includes('right') || keys.has('ArrowRight') || keys.has('d'),
  };
}
view.addEventListener('pointerdown', (event) => {
  if (mode !== 'dash' || dash === undefined) return;
  const box = view.getBoundingClientRect();
  const x = event.clientX - box.left;
  if (!dashStarted) {
    // Before the start a tap is a choice: the reward under it.
    const leaf = rewardAt(x, event.clientY - box.top, box.width, box.height);
    if (leaf >= 0) {
      dash = aimAt(dash, dashMine, leaf);
      say('pick');
    }
    return;
  }
  fingers.set(event.pointerId, x < box.width / 2 ? 'left' : 'right');
  event.preventDefault();
});
for (const kind of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
  view.addEventListener(kind, (event) => fingers.delete(event.pointerId));
}
// A finger held down is steering, not asking for a menu.
view.addEventListener('contextmenu', (event) => {
  if (mode === 'dash') event.preventDefault();
});
window.addEventListener('keydown', (event) => {
  if (mode !== 'dash') return;
  keys.add(event.key);
  if (event.key.startsWith('Arrow') || event.key === ' ') event.preventDefault();
});
window.addEventListener('keyup', (event) => keys.delete(event.key));
window.addEventListener('blur', () => {
  fingers.clear();
  keys.clear();
});

/** The dash: the picture first, with nothing moving, to choose a reward on. */
function toBrief(): void {
  mode = 'dash';
  hud.stop();
  garage.clear();
  dash = newDash(season);
  dashMine = Math.max(0, dash.ships.findIndex((ship) => ship.id === 'player'));
  dashStarted = false;
  dashOwed = 0;
  dashAfter = 0;
  dashEnded = undefined;
  fingers.clear();
  keys.clear();
  setScreen('race');
  app.classList.add('dashing');
  sound.engine(undefined, false);
}

/** Start the clock. */
function beginDash(): void {
  if (dash === undefined || dashStarted) return;
  dashStarted = true;
  dashOwed = 0;
  say('race');
}

$('hud').addEventListener('click', (event) => {
  if (mode !== 'dash') return;
  const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-do="dashgo"]');
  if (hit !== null && hit !== undefined) beginDash();
});

/** The dash is flown: give everybody what they took, and say so. */
function endDash(): void {
  if (dash === undefined) return;
  const takes = takesOf(finishDash(dash));
  // Flown, and for good: it was flown by hand, so what was taken is what is kept.
  keep({ kind: 'dashdone', takes });
  const mine = takes.find((take) => take.id === 'player');
  ui(mine !== undefined && !mine.leftover ? 'augment' : 'no');
  showDashDone(takes, endStage(season, takes));
}

/** What everybody took from the dash. Continue is the only way on. */
function showDashDone(takes: readonly DashTake[], end: StageEnd): void {
  dashEnded = end;
  mode = 'dashdone';
  sound.scene('results');
  sheets.open(dashDoneSheet(season, end.season, takes, renownOfRound(season, end.season)), (act) => {
    if (act !== 'dashdone' || dashEnded === undefined) return;
    const next = dashEnded.season;
    dashEnded = undefined;
    dash = undefined;
    dashHud.stop();
    app.classList.remove('dashing');
    sheets.close();
    commit(next);
    if (season.over) finishSeason();
    else toGarage();
  });
}

// ---------------------------------------------------------------------------
// The frame
// ---------------------------------------------------------------------------

let previous = performance.now();

/**
 * The turntable: a ship stood on the stage's stand and looked at, where there
 * is no race. Nothing in the game shows it yet; the screen a season will start
 * from does, and until then a script can (`__arena.studio`). While it is set
 * the stage draws the stand, fitted to the part of the view `inset` leaves free.
 */
let turntable: { spec: ShipSpec; inset: { top: number; right: number; bottom: number; left: number } } | undefined;

type Spot = { x: number; y: number; visible: boolean };

/**
 * Tags that would sit on top of each other are nudged apart. On the grid and
 * in a pack six ships are within a few pixels, and six numbers in one place
 * are no numbers at all.
 */
function spread(spots: readonly Spot[], least: number): Spot[] {
  const out = spots.map((spot) => ({ ...spot }));
  for (let round = 0; round < 4; round += 1) {
    for (let i = 0; i < out.length; i += 1) {
      for (let j = i + 1; j < out.length; j += 1) {
        const a = out[i] as Spot;
        const b = out[j] as Spot;
        if (!a.visible || !b.visible) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const gap = Math.hypot(dx, dy);
        if (gap >= least) continue;
        if (gap < 0.01) {
          dx = 0;
          dy = 1;
        } else {
          dx /= gap;
          dy /= gap;
        }
        const push = (least - gap) / 2;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }
  return out;
}

/**
 * Where the names of the stretches go. Beside the road, not on it, so no ship
 * is ever under one; out of the way of the order, the buttons and the panel;
 * and never on top of each other or of a ship — where two would be, the one
 * nearer the middle of the picture is kept.
 */
function placeLabels(
  on: Stage,
  taken: ReturnType<typeof hud.furniture>,
  hulls: readonly { x: number; y: number; visible: boolean; clear: number }[],
  width: number,
): { x: number; y: number; visible: boolean; text: string; kind: string }[] {
  const placed: { x: number; y: number; half: number }[] = [];
  return labels
    .map((label) => {
      // A well's name is across the road from what is pulling at it.
      const hole = label.kind === 'well' ? wells.find((well) => well.distance === label.at && well.route === label.route) : undefined;
      const spot = on.screenAt(label.at, (roadEdge + 9) * (hole === undefined ? 1 : -Math.sign(hole.offset)), 2, label.route);
      // About what its lettering takes: the stylesheet's ten pixels, spaced, and its padding.
      const half = label.text.length * 4.3 + 8;
      return { label, spot, half, off: Math.abs(spot.x - width / 2) };
    })
    .sort((a, b) => a.off - b.off)
    .map(({ label, spot, half }) => {
      const free =
        spot.visible &&
        [-half, 0, half].every((dx) => inside(spot.x + dx, spot.y, taken, 9) === undefined) &&
        placed.every((other) => Math.abs(other.x - spot.x) > other.half + half + 4 || Math.abs(other.y - spot.y) > 18) &&
        hulls.every((hull) => !hull.visible || Math.abs(hull.x - spot.x) > half + hull.clear || Math.abs(hull.y - spot.y) > 10 + hull.clear);
      if (free) placed.push({ x: spot.x, y: spot.y, half });
      return { x: spot.x, y: spot.y, visible: free, text: label.text, kind: label.kind };
    });
}

function frame(now: number): void {
  const elapsed = Math.min(0.1, Math.max(0, (now - previous) / 1000));
  previous = now;
  const box = view.getBoundingClientRect();
  const tall = box.height > box.width;

  if (mode === 'race' && reel !== undefined && pending !== undefined) {
    const race = reel.race;
    const before = cursor;
    const me = Math.max(0, pending.entrants.findIndex((entrant) => entrant.id === 'player'));
    if (!paused) cursor = Math.min(race.ticks - 1, cursor + elapsed * TICK_HZ * rate);
    // Events are told as the film reaches them, never ahead of it.
    // A jump — a skip, a seek — tells none of what it jumped over.
    if (cursor - before < TICK_HZ) {
      for (const event of eventsBetween(reel, before, cursor)) {
        hud.event(event);
        sound.event(event, me);
      }
      // The lights: a beep every half second until they go out.
      const half = TICK_HZ / 2;
      if (cursor < START_HOLD * TICK_HZ - 1 && (before === 0 || Math.floor(before / half) !== Math.floor(cursor / half))) {
        sound.ready();
      }
    }
    const flying = race.frames[Math.floor(cursor)]?.[me];
    sound.engine(
      paused || flying === undefined || cursor >= race.ticks - 1 ? undefined : flying.v / BASE_TOP_SPEED,
      camera === 'chase',
    );

    // How it is looked at this instant: round the whole circuit while the
    // lights count, from beside the line for a finish, and otherwise as chosen.
    const holding = cursor < START_HOLD * TICK_HZ;
    const cut = holding ? undefined : cuts.find((one) => cursor >= one.from && cursor <= one.to);
    const showing = holding ? 'orbit' : cut !== undefined ? 'tv' : camera;
    const ships = shipsAt(reel, cursor);
    stage?.frame({
      ships,
      fixtures: [...wells, ...minesAt(reel, cursor, me)],
      // Every road on this circuit is drawn; the ones the player is flying run with light.
      sight: { planned: race.plans[me] ?? pending.layout.track.sectors.map(() => 0), nav: 3 },
      filmSeconds: paused ? 0 : elapsed * rate,
      seconds: elapsed,
      width: box.width,
      height: box.height,
      camera: showing,
      studio: false,
      ...(cut === undefined ? {} : { focus: cut.focus, tvAt: lineAt }),
      // In a solo run every ship has a lane of its own to stay inside: drawn nearer its real size.
      shipScale:
        showing === 'chase'
          ? 1
          : showing === 'tv'
            ? SCALE_TRACKSIDE
            : pending.solo !== undefined
              ? SCALE_SOLO
              : showing === 'orbit'
                ? SCALE_FULL
                : Math.max(SCALE_LEAST, SCALE_FULL * Math.pow(stage?.zoom ?? 1, 0.8)),
      ownLanes: true,
      // From above, each ship stands on a ring of its team's colour.
      rings: showing === 'pack' || showing === 'orbit',
      // What the screen's own furniture covers: the order along the top or
      // down the side, and the player's numbers along the bottom.
      inset: tall
        ? { top: 0.13, right: 0.02, bottom: 0.19, left: 0.02 }
        : { top: 0.12, right: 0.02, bottom: 0.2, left: 0.17 },
    });

    const tick = Math.floor(cursor);
    const done = cursor >= race.ticks - 1;
    // What stands on the view: nothing that rides on the picture goes under it.
    const taken = hud.furniture();
    const hulls = ships.map((_, i) => stage?.tagOf(i) ?? { x: 0, y: 0, visible: false, clear: 0 });
    // A tag rides above its ship, clear of it. From far off, where a ship is a speck, there are none.
    const tags = spread(
      hulls.map((hull) => ({ x: hull.x, y: hull.y - hull.clear - 3, visible: hull.visible && showing !== 'orbit' })),
      showing === 'pack' ? 23 : 0,
    ).map((tag, i) => {
      const hull = hulls[i];
      // A ship under the running order or the panel has no tag; one beside them has its tag beside them too.
      if (!tag.visible || hull === undefined || inside(hull.x, hull.y, taken) !== undefined) return { ...tag, visible: false };
      return { ...clearOf(tag.x, tag.y, taken, 16), visible: true };
    });
    hud.update({
      standings: standingsAt(reel, cursor),
      frames: race.frames[tick] ?? [],
      screen: tags,
      marks: stage === undefined || showing !== 'pack' ? [] : placeLabels(stage, taken, hulls, box.width),
      laps: race.laps,
      phase: holding ? 'hold' : done ? 'done' : 'racing',
      rate,
      paused,
      camera: showing === 'pack' ? 'pack' : 'chase',
      setting: camera,
      progress: cursor / Math.max(1, race.ticks - 1),
    });

    if (done) showResults(pending);
  } else if (mode === 'results' && reel !== undefined && pending !== undefined && stage !== undefined && behind > 0) {
    // The finish, held, behind the results: drawn, and then left. A sheet is
    // over it and nothing in it moves, so drawing it sixty times a second was
    // a whole race's work for a picture nobody can see change.
    behind -= 1;
    stage.frame({
      ships: shipsAt(reel, reel.race.ticks - 1),
      fixtures: wells,
      sight: { planned: pending.layout.track.sectors.map(() => 0), nav: 3 },
      filmSeconds: 0,
      seconds: elapsed,
      width: box.width,
      height: box.height,
      camera: 'arena',
      studio: false,
      shipScale: SCALE_FULL,
      ownLanes: true,
    });
  }
  if (mode === 'dash' && dash !== undefined) {
    const hands = pressed();
    if (dashStarted) {
      // Wall-clock time into whole ticks, and never so many at once that a stall becomes a leap.
      dashOwed = Math.min(0.25, dashOwed + elapsed);
      while (dashOwed >= DT && !dash.over) {
        dash = stepDash(dash, hands);
        dashOwed -= DT;
      }
    }
    const mine = dash.ships[dashMine];
    // The canvas is as many pixels as the screen has, not as many as the page says.
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(box.width * ratio);
    const h = Math.round(box.height * ratio);
    if (dashCanvas.width !== w || dashCanvas.height !== h) {
      dashCanvas.width = w;
      dashCanvas.height = h;
    }
    const ctx = dashCanvas.getContext('2d');
    if (ctx !== null) {
      drawDash(ctx, { dash, mine: dashMine, started: dashStarted, width: box.width, height: box.height, ratio });
    }
    dashHud.update({
      dash,
      mine: dashMine,
      started: dashStarted,
      left: hands.left,
      right: hands.right,
    });
    sound.engine(
      !dashStarted || mine === undefined || dash.tick < mine.start || mine.done >= 0 ? undefined : mine.v / (BASE_TOP_SPEED * DASH_PACE),
      false,
    );
    // A moment to see what was taken, and then what everybody else got.
    if (dashStarted && ((mine?.done ?? -1) >= 0 || dash.over)) dashAfter += elapsed;
    if (dashAfter > 1.8) endDash();
  }
  if (turntable !== undefined && stage !== undefined && mode !== 'race') {
    const size = canvas.getBoundingClientRect();
    // On the screen a season starts from, the ship stands in the window that screen leaves for it.
    const window_ = mode === 'setup' ? pre.stand() : undefined;
    if (window_ !== undefined && size.width > 0 && size.height > 0) {
      // The stage leaves a third of the room it is given round the ship, for a ship seen alone. Here the
      // window has panels for a frame, so it is told the window is a little bigger than it is: the ship fills it.
      const wide = (window_.right - window_.left) * STAND_FILL;
      const high = (window_.bottom - window_.top) * STAND_FILL;
      turntable.inset = {
        top: Math.max(0, (window_.top - high - size.top) / size.height),
        right: Math.max(0, (size.right - window_.right - wide) / size.width),
        bottom: Math.max(0, (size.bottom - window_.bottom - high) / size.height),
        left: Math.max(0, (window_.left - wide - size.left) / size.width),
      };
    }
    stage.setStudio(turntable.spec);
    stage.frame({
      ships: [],
      fixtures: [],
      sight: { planned: [], nav: 0 },
      filmSeconds: 0,
      seconds: elapsed,
      width: size.width,
      height: size.height,
      camera: 'orbit',
      studio: true,
      inset: turntable.inset,
    });
  }
  // The garage draws nothing here: its ship is a diagram, and the page draws that.
  // While something is playing the screen stays on; a film that is paused may sleep.
  wake.hold((mode === 'race' && !paused) || (mode === 'dash' && dashStarted));
  requestAnimationFrame(frame);
}

// Every load opens on the home screen, with Continue if a season is in progress — except a season that has ended,
// which is on its own sheet, and a season named by its seed in the address, which is picked up or begun at once.
if (asking) {
  askSetup();
} else if (season.over) {
  finishSeason();
} else if (resumed !== undefined) {
  pickUp(resumed);
} else {
  toGarage();
}
requestAnimationFrame(frame);

// The ship's diagram stands on its tail in a tall space and lies down in a wide one.
window.addEventListener('resize', () => {
  if (mode === 'garage') garage.render(season);
  // A sheet's backdrop is drawn again at the new size.
  behind = 3;
});

// For a script: what is on screen, and a way to put a particular moment there.
declare global {
  interface Window {
    __arena?: unknown;
  }
}
window.__arena = {
  state: () => ({
    mode,
    round: season.round,
    solo: soloDue(season),
    cursor,
    ticks: reel?.race.ticks,
    /** The hull and the league of the season being played; in `setup`, `choice` is what is picked so far. */
    hull: hullFrom(playerOf(season).garage.augments),
    league: season.league,
    length: lengthOf(season),
    choice,
    /** What the player's ship wears (the profile's look, as keys), where the pass stands, and on the screen a season starts from, the group of looks that is open. */
    look: store.profile.look,
    pass: passFor(store.profile),
    lookTab: mode === 'setup' ? pre.tab : undefined,
    /** On the home screen, the season Continue picks up and where it stands (`app/run.ts`'s `Home`); null with none. */
    home: held === undefined ? null : homeOf(held),
    /** The thing not owned that is on the ship as a preview, by its id; null with none. */
    preview: previewing ?? null,
    credits: playerOf(season).garage.credits,
    parts: playerOf(season).garage.parts,
    nav: garageStats(playerOf(season).garage).nav,
    forks: circuitOf(season).forks.map((fork) => ({ side: fork.id, arms: fork.arms.map((arm) => arm.name) })),
    plan: playerOf(season).garage.plan,
    flown: reel?.race.plans,
    quality: stage?.currentQuality,
    /** Where the circuit on the stage is, once a race has been staged; nothing on the strip. */
    venue,
    /** What the last frame cost the stage: draw calls and triangles, the whole frame. */
    draw: stage?.stats(),
    camera,
    rate,
    zoom: stage?.zoom,
    /** Whether the 3D stage has arrived, and whether the screen is being kept awake. */
    stage: stage !== undefined,
    awake: wake.held,
    sheet: sheets.isOpen,
  }),
  /** Put a season in place of the one being played, as if it had been saved here: for a script that wants a particular screen. */
  open: (next: Season) => {
    sheets.close();
    held = undefined;
    leaveSetup();
    hud.stop();
    dashHud.stop();
    app.classList.remove('dashing', 'loading');
    pending = undefined;
    reel = undefined;
    dash = undefined;
    dashEnded = undefined;
    // A season of its own, with a number of its own: whatever was being played is not paid as this one.
    seasonId = numberSeason();
    commit(next);
    if (season.over) finishSeason();
    else toGarage();
  },
  /** The screen a season starts from, as "New season" puts it up. Nothing is begun until `start`. */
  setup: () => {
    sheets.close();
    dashHud.stop();
    app.classList.remove('dashing', 'loading');
    pending = undefined;
    reel = undefined;
    dash = undefined;
    dashEnded = undefined;
    // As New season would: a season that had ended is let go. One in progress is kept, to Continue, as Home keeps it.
    if (season.over) {
      store.clearRun();
      held = undefined;
    } else if (mode !== 'setup') {
      const kept = store.loadRun().run;
      held = kept !== undefined && !kept.season.over ? kept : undefined;
    }
    askSetup();
  },
  /** On the home screen: Continue, as its button does. */
  continue: () => carryOn(),
  /** From the garage: Home, as the button in its bar does. */
  home: () => goHome(),
  /** On that screen: pick a hull, a league, a length ('full' or 'sprint'), or any of them — by id, as `state().choice` gives them. */
  choose: (pick: { hull?: string; league?: string; length?: string }) => choose(pick),
  /**
   * On that screen: wear something, as a tap on it would — by its id
   * (`'paint:sky'`, `'emblem:spark'`, `'plate:block'`), or a number
   * (`{ number: '42' }`). True if it is now worn; false, and nothing worn
   * changed, for a thing that is not owned — which is previewed instead, as a
   * tap on it does (`state().preview`). `state().look` says what is worn.
   */
  wear: (what: string | { number: string | number }) => {
    if (mode !== 'setup') return false;
    if (typeof what === 'string') return pre.wear(what);
    wear({ number: String(what.number) });
    return store.profile.look.number === String(what.number).padStart(2, '0');
  },
  /** On that screen: open one of the five groups of looks (`paint`, `trim`, `coat`, `badge`, `number`). */
  lookTab: (tab: LookTab) => pre.open(tab),
  /** On that screen: hold the ship on its turntable at an angle, in radians; with none, let it turn by itself again. */
  turn: (angle?: number) => stage?.poseStudio(angle),
  /** On that screen: Start — with a season in progress, New season, which asks first. A seed makes it a known season. */
  start: (seed?: number) => beginSeason(seed === undefined ? undefined : seed >>> 0),
  /** The ticks at which a kind of event happens, so a script can go and look at one. */
  ticksOf: (kind: string, what?: string) =>
    (reel?.race.events ?? [])
      .filter((event) => event.kind === kind && (what === undefined || ('what' in event && event.what === what)))
      .map((event) => event.tick),
  /**
   * The ticks at which the player's ship is `before` short of a stretch of a
   * kind — a well, a storm, a dock — once each time it comes round: to go and
   * look at one from behind the ship, whichever road it is on.
   */
  ticksNear: (kind: string, before = 80) => {
    const found: number[] = [];
    if (reel === undefined) return found;
    const { race, length } = reel;
    const mine = Math.max(0, pending?.entrants.findIndex((entrant) => entrant.id === 'player') ?? 0);
    for (const label of labels.filter((one) => one.kind === kind)) {
      let was = false;
      race.frames.forEach((frames, tick) => {
        const d = frames[mine]?.d ?? -1;
        const short = (((label.at - d) % length) + length) % length;
        const near = d >= 0 && short <= before && short > before - 30;
        if (near && !was) found.push(tick);
        was = near;
      });
    }
    return found.sort((a, b) => a - b);
  },
  seekTick: (tick: number) => {
    if (reel !== undefined) cursor = Math.max(0, Math.min(reel.race.ticks - 2, tick));
    stage?.jump();
  },
  seek: (share: number) => {
    if (reel !== undefined) cursor = Math.max(0, Math.min(reel.race.ticks - 2, share * reel.race.ticks));
    stage?.jump();
  },
  hold: (on: boolean) => {
    paused = on;
  },
  camera: (next: View) => {
    camera = next;
  },
  /** Stage every race from now on at one place, whatever its stage: to look at any sky under any race. Nothing, to stop. */
  venue: (name?: string) => {
    venueAsked = name;
    staged = undefined;
  },
  /** The dash, for a script: what the player's ship is doing, a way to choose a reward and start, and a way to hold its two buttons down. */
  dash: () => {
    const mine = dash?.ships[dashMine];
    return dash === undefined || mine === undefined
      ? undefined
      : {
          started: dashStarted,
          tick: dash.tick,
          over: dash.over,
          start: mine.start,
          target: targetOf(mine),
          turns: mine.turns,
          level: mine.level,
          s: mine.s,
          v: mine.v,
          got: mine.got,
          late: mine.late,
          done: mine.done,
          brake: shouldBrake(mine),
          rewards: dash.rewards.map((reward, leaf) => ({ kind: reward.kind, amount: reward.amount, part: reward.part, taken: dash?.claimed[leaf] })),
        };
  },
  aim: (leaf: number) => {
    if (dash !== undefined && !dashStarted) dash = aimAt(dash, dashMine, leaf);
  },
  go: () => beginDash(),
  press: (left: boolean, right: boolean) => {
    scripted = { left, right };
  },
  release: () => {
    scripted = undefined;
  },
  /**
   * The turntable, for a script: a hull, a build as `[part, stars]` pairs, how
   * many slots, a look, the part of the view to leave free, and an angle to
   * hold it at. `false` puts it away. The page shows the stage over the garage
   * while it is up.
   */
  studio: (
    what:
      | false
      | {
          hull?: HullId;
          parts?: readonly (readonly [string, number])[];
          slots?: number;
          look?: Partial<Omit<ShipLook, 'chassis'>>;
          inset?: { top: number; right: number; bottom: number; left: number };
          angle?: number;
        },
  ) => {
    app.classList.toggle('studio', what !== false);
    if (what === false) {
      turntable = undefined;
      paint = undefined;
      dress(season);
      return;
    }
    paint = what.look ?? {};
    setPlayerLook(lookFor(what.hull ?? hullFrom(playerOf(season).garage.augments) ?? DEFAULT_HULL, paint));
    const parts = (what.parts ?? []).map(([id, stars]) => ({ id, copies: COPIES_FOR[Math.max(0, Math.min(2, stars - 1))] ?? 1 }));
    turntable = {
      spec: { id: 'player', isPlayer: true, build: kitOf(parts), shieldMax: 0, slots: what.slots ?? parts.length },
      inset: what.inset ?? { top: 0, right: 0, bottom: 0, left: 0 },
    };
    void wantStage().then(() => stage?.poseStudio(what.angle));
  },
  /** Whether sound is on, how loud it is this instant, and the last few sounds a tap or a purchase made. */
  sound: () => ({ on: sound.on, level: sound.level(), heard: [...heard] }),
};
