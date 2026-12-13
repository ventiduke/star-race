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
import * as THREE from 'three';
import './ui/arena.css';

import { cssOf, lookOf } from '../render3d/livery';
import { Stage, type Quality, type ShipNow, type ShipSpec } from '../render3d/stage';
import { stretchOf, type Layout, type Stretch } from './sim/circuit';
import { aimAt, finishDash, stepDash, takesOf, type Dash, type DashShip } from './sim/dash';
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
  stow,
  unlockBench,
  unlockSlot,
  garageStats,
  type Garage,
} from './sim/garage';
import {
  chooseAugment,
  circuitOf,
  dashDue,
  endStage,
  newDash,
  newSeason,
  playerOf,
  playRound,
  soloDue,
  withPlayerGarage,
  type RoundResult,
  type Season,
  type StageEnd,
} from './sim/season';
import { BASE_TOP_SPEED, DT, FIELD, ROAD_HALF_WIDTH, START_HOLD, TICK_HZ } from './sim/tuning';
import { briefHtml, doneHtml, mountDashHud } from './ui/dash';
import { eventsBetween, kitOf, minesAt, reelOf, shipsAt, standingsAt, type Reel } from './ui/film';
import { createSound, type UiSound } from './ui/audio';
import { mountGarage } from './ui/garage';
import { mountRaceHud, type HudShip } from './ui/raceHud';
import { mountResults } from './ui/results';
import { STRETCH_NAME } from './ui/route';

const SAVE = 'star-race.arena.v12';
/**
 * How much bigger than life a ship is drawn with the whole circuit in view,
 * and the least it is ever drawn at. In between it follows the camera in, so
 * a ship is about the same size on screen however much road is showing.
 */
const SCALE_FULL = 5.4;
const SCALE_LEAST = 2;
/** The two ways to watch: from above, close enough to see every ship, and from behind your own. */
type View = 'pack' | 'chase';
const VIEWS: readonly View[] = ['pack', 'chase'];
const RATES = [1, 2, 4] as const;

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const app = $('app');
const view = $('view');
const canvas = $<HTMLCanvasElement>('stage');

const query = new URLSearchParams(window.location.search);
const wantedQuality = query.get('q');
const quality: Quality | undefined =
  wantedQuality === 'low' || wantedQuality === 'high' ? wantedQuality : undefined;

/** The sign that stands over each kind of stretch. */
const SIGNS: Record<Stretch, { text: string; colour: number }> = {
  debris: { text: 'DEBRIS · HULL DAMAGE', colour: 0xff965a },
  storm: { text: 'ION STORM · CHARGE', colour: 0xb48cff },
  well: { text: 'GRAVITY WELL', colour: 0xff7ad9 },
  dock: { text: 'PIT LANE · REPAIRS', colour: 0x5fe08f },
  salvage: { text: 'SALVAGE', colour: 0xf5c542 },
};

let stage: Stage | undefined;
try {
  if (Stage.supported()) stage = new Stage(canvas, quality);
} catch {
  stage = undefined;
}
app.classList.toggle('flat', stage === undefined);

type Label = { at: number; route: number; sector: number; text: string; kind: string };

/**
 * Every stretch of every road that is something — rock, storm, a well — and
 * where its label goes: the middle of it, on the road it is on.
 */
const labelsOf = (layout: Layout): Label[] =>
  layout.track.sectors.flatMap((sector) =>
    sector.routes.flatMap((route, index) => {
      // A road in several pieces of the same thing is labelled once, in the middle of all of it.
      const spans = new Map<string, { from: number; to: number; text: string }>();
      for (const band of route.bands) {
        const kind = stretchOf(band.properties);
        if (kind === undefined) continue;
        const text = STRETCH_NAME[kind].toUpperCase();
        const span = spans.get(kind);
        if (span === undefined) spans.set(kind, { from: band.start, to: band.end, text });
        else spans.set(kind, { from: Math.min(span.from, band.start), to: Math.max(span.to, band.end), text });
      }
      return [...spans].map(([kind, span]) => ({
        at: sector.start + ((span.from + span.to) / 2 / route.length) * (sector.end - sector.start),
        route: index,
        sector: sector.index,
        text: span.text,
        kind,
      }));
    }),
  );

/** The circuit on the stage, and the labels that go with it. It changes after every cut. */
let labels: Label[] = [];
let staged: Layout | undefined;
function showCircuit(layout: Layout, solo = false): void {
  if (staged === layout) return;
  staged = layout;
  labels = labelsOf(layout);
  stage?.setTrack(layout.track, {
    halfWidth: ROAD_HALF_WIDTH,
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

function load(): Season {
  const asked = query.get('seed');
  if (asked !== null && asked !== '') return newSeason(Number(asked) >>> 0);
  try {
    const saved = window.localStorage.getItem(SAVE);
    if (saved !== null) {
      const season = JSON.parse(saved) as Season;
      const whole =
        Array.isArray(season.racers) &&
        season.racers.length === FIELD &&
        typeof season.round === 'number' &&
        typeof season.pacing === 'number' &&
        typeof season.solos === 'number' &&
        season.racers.every(
          (racer) =>
            Array.isArray(racer.garage?.augments) &&
            Array.isArray(racer.garage?.bench) &&
            Array.isArray(racer.garage?.plan) &&
            typeof racer.garage?.benchSlots === 'number' &&
            typeof racer.garage?.sims === 'number' &&
            typeof racer.garage?.xp === 'number',
        );
      if (whole && !season.over) return season;
    }
  } catch {
    // A save that will not read is a save that is not there.
  }
  return newSeason(freshSeed());
}

function save(): void {
  try {
    window.localStorage.setItem(SAVE, JSON.stringify(season));
  } catch {
    // Private mode, or full: the season simply does not survive a reload.
  }
}

// ---------------------------------------------------------------------------
// Sound. Nothing exists until the first tap: a browser will not let it.
// ---------------------------------------------------------------------------

const sound = createSound();
app.classList.toggle('muted', !sound.on);
window.addEventListener('pointerdown', () => sound.unlock(), { capture: true });

/** What a button sounds like, by what it does. Buying and selling are heard where the money moves. */
const TAP: Record<string, UiSound> = {
  openshop: 'open',
  openroute: 'open',
  closeshop: 'close',
  closeroute: 'close',
  offer: 'pick',
  arm: 'pick',
  slot: 'pick',
  bench: 'pick',
  racer: 'pick',
  augment: 'pick',
};
document.addEventListener(
  'click',
  (event) => {
    const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('button, [data-do]');
    if (hit === null || hit === undefined) return;
    const what = hit.dataset['do'] ?? '';
    // The race has a sound of its own, and the switch should not click itself off.
    if (what === 'race' || what === 'sound') return;
    sound.ui(TAP[what] ?? 'tap');
  },
  true,
);

function flipSound(): void {
  const now = sound.toggle();
  app.classList.toggle('muted', !now);
  if (now) sound.unlock();
}

let season = load();
let mode: 'garage' | 'race' | 'results' | 'over' | 'brief' | 'dash' | 'dashdone' = 'garage';
let pending: RoundResult | undefined;
let reel: Reel | undefined;
let cursor = 0;
let rate: (typeof RATES)[number] = 1;
let paused = false;
let camera: View = 'pack';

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
  onSell: (where, index) => shop((g) => (where === 'bench' ? sellBench(g, index) : sell(g, index))),
  onStow: (slot) => shop((g) => stow(g, slot)),
  onFit: (bench, slot) => shop((g) => fit(g, bench, slot)),
  onXp: () => shop(buyXp),
  onUnlock: (what) => shop(what === 'bench' ? unlockBench : unlockSlot),
  onBench: () => shop(buyBench),
  onReroll: () => shop((g) => reroll(g, season.seed ^ 0x51ed)),
  onArm: (sector, route) => shop((g) => planArm(g, sector, route)),
  onRace: startRace,
  onSimulate: () => shop(paySim),
  onFull: () => {
    // Full screen first: a page may only ask for an orientation once it has
    // the whole screen, and some phones will not let it ask at all.
    const root = document.documentElement;
    const lock = (): void => {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (kind: string) => Promise<void>;
      };
      orientation.lock?.('landscape').catch(() => undefined);
    };
    if (document.fullscreenElement !== null) void document.exitFullscreen();
    else root.requestFullscreen?.().then(lock, () => undefined);
  },
  onSound: flipSound,
  },
);

const hud = mountRaceHud($('hud'), {
  onRate: () => {
    rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length] ?? 1;
  },
  onPause: () => {
    paused = !paused;
  },
  onCamera: () => {
    camera = VIEWS[(VIEWS.indexOf(camera) + 1) % VIEWS.length] ?? 'pack';
  },
  onSkip: () => {
    if (reel !== undefined) cursor = reel.race.ticks - 1;
    stage?.jump();
  },
  onSound: flipSound,
});

const results = mountResults($('modal'), {
  onContinue: () => {
    if (pending === undefined) return;
    season = pending.season;
    pending = undefined;
    reel = undefined;
    save();
    results.hide();
    if (season.over) {
      mode = 'over';
      setScreen('garage');
      garage.clear();
      results.over(season);
      window.localStorage.removeItem(SAVE);
    } else {
      toGarage();
    }
  },
  onReplay: () => {
    if (reel === undefined || pending === undefined) return;
    results.hide();
    beginFilm(pending);
  },
  onNewSeason: () => {
    season = newSeason(freshSeed());
    save();
    results.hide();
    toGarage();
  },
  onAugment: (id) => {
    sound.ui('augment');
    season = chooseAugment(season, id);
    save();
    results.hide();
    toGarage();
  },
});

function setScreen(screen: 'garage' | 'race'): void {
  sound.scene(screen);
  app.classList.toggle('garage', screen === 'garage');
  app.classList.toggle('race', screen === 'race');
}

function shop(change: (g: Garage) => Garage): void {
  const before = playerOf(season).garage;
  const after = change(before);
  // Money going out is something bought; money coming in is something sold.
  if (after.credits < before.credits) sound.ui('buy');
  else if (after.credits > before.credits) sound.ui('sell');
  else if (after === before) sound.ui('no');
  season = withPlayerGarage(season, after);
  save();
  garage.render(season);
}

function toGarage(): void {
  // The last race of a stage has been run: the dash comes before anything else, and the cut after it.
  if (dashDue(season)) {
    toBrief();
    return;
  }
  mode = 'garage';
  hud.stop();
  setScreen('garage');
  garage.render(season);
  // A cut has just fallen: the season is waiting on a choice before anything else.
  if (season.offer !== undefined) results.augments(season.offer);
}

function specOf(id: string, parts: Parameters<typeof kitOf>[0], shield: number): ShipSpec {
  return { id, isPlayer: id === 'player', build: kitOf(parts), shieldMax: shield };
}

/** Who is in the film being shown: everybody in a race; in a solo run, the player and nobody else. */
let filmEntrants: RoundResult['entrants'] = [];

function beginFilm(result: RoundResult): void {
  showCircuit(result.layout, result.solo !== undefined);
  // A solo run is flown alone and is shown alone: one ship on the strip. The others' times are in the results.
  const own = result.solo !== undefined ? result.alone : undefined;
  const race = own ?? result.race;
  filmEntrants = own === undefined ? result.entrants : result.entrants.filter((entrant) => entrant.id === 'player');
  reel = reelOf(race, result.layout);
  cursor = 0;
  paused = false;
  mode = 'race';
  setScreen('race');
  stage?.setField(
    filmEntrants.map((entrant, i) => specOf(entrant.id, entrant.parts, race.stats[i]?.shield ?? 0)),
  );
  const ships: HudShip[] = filmEntrants.map((entrant, i) => {
    const look = lookOf(entrant.id);
    const stats = race.stats[i];
    return {
      name: entrant.name,
      tag: look.tag,
      colour: cssOf(look.primary),
      isPlayer: entrant.id === 'player',
      hull: stats?.hull ?? 100,
      shield: stats?.shield ?? 0,
      abilities: (stats?.abilities ?? []).map((a) => ({ name: a.part.name, cls: a.part.cls })),
    };
  });
  hud.start(ships);
}

function startRace(): void {
  if (mode !== 'garage' || season.over || season.offer !== undefined) return;
  // The whole race, now. What follows is only watching it.
  // A person flies the dash at the end of a stage themselves: the season waits there for them.
  pending = playRound(season, undefined, true);
  sound.ui('race');
  beginFilm(pending);
}

// ---------------------------------------------------------------------------
// The dash: the one part of the game that is flown by hand
// ---------------------------------------------------------------------------

const routeRoot = $('route');
const modalRoot = $('modal');
const dashHud = mountDashHud($('hud'));
let dash: Dash | undefined;
/** Which of the dash's ships is the player's. */
let dashMine = 0;
/** Wall-clock time not yet turned into ticks, and how long since the player's own dash ended. */
let dashOwed = 0;
let dashAfter = 0;
let dashEnded: StageEnd | undefined;
/** Where each ship has just been, for the light it trails. */
let dashWake: { distance: number; offset: number; route: number }[][] = [];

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
  if (mode !== 'dash') return;
  const box = view.getBoundingClientRect();
  fingers.set(event.pointerId, event.clientX - box.left < box.width / 2 ? 'left' : 'right');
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

function drawBrief(): void {
  if (dash === undefined) return;
  routeRoot.innerHTML = briefHtml(season, dash, dashMine);
  routeRoot.classList.add('on');
}

/** Before the dash: the prizes, and the choice of one. */
function toBrief(): void {
  mode = 'brief';
  hud.stop();
  setScreen('garage');
  garage.clear();
  dash = newDash(season);
  dashMine = Math.max(0, dash.ships.findIndex((ship) => ship.id === 'player'));
  dashEnded = undefined;
  drawBrief();
}

routeRoot.addEventListener('click', (event) => {
  if (mode !== 'brief' || dash === undefined) return;
  const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-do]');
  const what = hit?.dataset['do'];
  if (what === 'prize') {
    dash = aimAt(dash, dashMine, Number(hit?.dataset['k']));
    drawBrief();
  } else if (what === 'dashroad') {
    // A tap on the map: the road off the ring at that fork is its prize.
    const sector = Number(hit?.dataset['s']);
    const route = Number(hit?.dataset['r']);
    const prize = dash.prizes.findIndex((p) => p.sector === sector && p.route === route);
    if (prize >= 0) {
      dash = aimAt(dash, dashMine, prize);
      drawBrief();
    }
  } else if (what === 'dashgo') {
    beginDash();
  }
});

function beginDash(): void {
  if (dash === undefined) return;
  routeRoot.classList.remove('on');
  routeRoot.innerHTML = '';
  mode = 'dash';
  dashOwed = 0;
  dashAfter = 0;
  dashWake = dash.ships.map(() => []);
  fingers.clear();
  keys.clear();
  setScreen('race');
  showCircuit(dash.layout);
  stage?.setField(
    dash.ships.map((ship) => {
      const racer = season.racers.find((r) => r.id === ship.id);
      return specOf(ship.id, racer?.garage.parts ?? [], 0);
    }),
  );
  stage?.jump();
  sound.ui('race');
}

/** Which road a dash ship is on: the one its plan has through the sector it is in. */
function dashRoute(of: Dash, ship: DashShip): number {
  if (ship.d < 0) return 0;
  const unit = Math.floor(ship.d) % of.layout.length;
  return ship.plan[(of.layout.road[unit] as number) >> 3] ?? 0;
}

function dashShips(of: Dash): ShipNow[] {
  return of.ships.map((ship, s) => {
    const length = of.layout.length;
    const distance = ((ship.d % length) + length) % length;
    return {
      distance,
      route: dashRoute(of, ship),
      offset: ship.off,
      yaw: 0,
      speed: (ship.v / BASE_TOP_SPEED) * 1.1,
      wide: ship.sliding,
      // Waiting to be let go, or done and stopped: the engine is idle.
      throttle: of.tick < ship.start || (ship.done >= 0 && ship.v <= 0) ? 0 : ship.braking ? 0.15 : 1,
      steer: ship.steer,
      boosting: false,
      towing: false,
      shields: 0,
      parts: [],
      struck: 0,
      wake: ship.v > 5 ? (dashWake[s] ?? []) : [],
    };
  });
}

/** The dash is flown: give everybody what they took, let the cut fall, and say so. */
function endDash(): void {
  if (dash === undefined) return;
  const takes = takesOf(finishDash(dash));
  const before = season;
  dashEnded = endStage(season, takes);
  mode = 'dashdone';
  sound.engine(undefined, true);
  sound.scene('results');
  const mine = takes.find((take) => take.id === 'player');
  sound.ui(mine?.kind !== undefined && mine.amount > 0 ? 'augment' : 'no');
  modalRoot.innerHTML = doneHtml(before, takes, dashEnded.cuts);
  modalRoot.classList.add('on');
}

modalRoot.addEventListener('click', (event) => {
  if (mode !== 'dashdone' || dashEnded === undefined) return;
  const hit = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-do="dashdone"]');
  if (hit === null || hit === undefined) return;
  season = dashEnded.season;
  dashEnded = undefined;
  dash = undefined;
  dashHud.stop();
  modalRoot.classList.remove('on');
  modalRoot.innerHTML = '';
  save();
  if (season.over) {
    mode = 'over';
    setScreen('garage');
    garage.clear();
    results.over(season);
    window.localStorage.removeItem(SAVE);
  } else {
    toGarage();
  }
});

// ---------------------------------------------------------------------------
// The frame
// ---------------------------------------------------------------------------

const ABOVE = new THREE.Vector3(0, 2.6, 0);
let previous = performance.now();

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

function frame(now: number): void {
  const elapsed = Math.min(0.1, Math.max(0, (now - previous) / 1000));
  previous = now;
  const box = view.getBoundingClientRect();
  const tall = box.height > box.width;

  if (mode === 'race' && reel !== undefined && pending !== undefined) {
    const race = reel.race;
    const before = cursor;
    const me = Math.max(0, filmEntrants.findIndex((entrant) => entrant.id === 'player'));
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

    const ships = shipsAt(reel, cursor);
    stage?.frame({
      ships,
      fixtures: minesAt(reel, cursor, me),
      // Every road on this circuit is drawn; the ones the player is flying run with light.
      sight: { planned: race.plans[me] ?? pending.layout.track.sectors.map(() => 0), nav: 3 },
      filmSeconds: paused ? 0 : elapsed * rate,
      seconds: elapsed,
      width: box.width,
      height: box.height,
      camera,
      studio: false,
      shipScale:
        camera === 'chase'
          ? 1
          : Math.max(SCALE_LEAST, SCALE_FULL * Math.pow(stage?.zoom ?? 1, 0.8)),
      ownLanes: true,
      // What the screen's own furniture covers: the order along the top or
      // down the side, and the player's numbers along the bottom.
      inset: tall
        ? { top: 0.13, right: 0.02, bottom: 0.19, left: 0.02 }
        : { top: 0.12, right: 0.02, bottom: 0.2, left: 0.17 },
    });

    const tick = Math.floor(cursor);
    const done = cursor >= race.ticks - 1;
    hud.update({
      standings: standingsAt(reel, cursor),
      frames: race.frames[tick] ?? [],
      screen: spread(
        ships.map((_, i) =>
          stage === undefined ? { x: 0, y: 0, visible: false } : stage.screenOf(i, ABOVE),
        ),
        camera === 'chase' ? 0 : 23,
      ),
      marks:
        stage === undefined || camera === 'chase'
          ? []
          : labels.map((s) => {
              const spot = stage.screenAt(s.at, 0, 2, s.route);
              // Not under the running order: a label there names nothing anybody can see.
              const clear = tall ? spot.y > box.height * 0.13 : spot.x > box.width * 0.17 + 30;
              return { ...spot, visible: spot.visible && clear, text: s.text, kind: s.kind };
            }),
      laps: race.laps,
      phase: cursor < START_HOLD * TICK_HZ ? 'hold' : done ? 'done' : 'racing',
      rate,
      paused,
      camera,
      progress: cursor / Math.max(1, race.ticks - 1),
    });

    if (done) {
      mode = 'results';
      sound.scene('results');
      results.show(pending);
    }
  } else if (mode === 'results' && reel !== undefined && pending !== undefined) {
    // The finish, held, behind the results.
    stage?.frame({
      ships: shipsAt(reel, reel.race.ticks - 1),
      fixtures: [],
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
    // Wall-clock time into whole ticks, and never so many at once that a stall becomes a leap.
    dashOwed = Math.min(0.25, dashOwed + elapsed);
    const hands = pressed();
    while (dashOwed >= DT && !dash.over) {
      dash = stepDash(dash, hands);
      dashOwed -= DT;
    }
    const mine = dash.ships[dashMine];
    dash.ships.forEach((ship, s) => {
      const trail = dashWake[s];
      if (trail === undefined) return;
      const length = dash?.layout.length ?? 1;
      trail.push({ distance: ((ship.d % length) + length) % length, offset: ship.off, route: dash === undefined ? 0 : dashRoute(dash, ship) });
      if (trail.length > 8) trail.shift();
    });
    sound.engine(mine === undefined || dash.tick < mine.start ? 0.05 : mine.v / BASE_TOP_SPEED, true);
    stage?.frame({
      ships: dashShips(dash),
      fixtures: [],
      // The way to the prize the player chose runs with light; every other road is there, and nearly dark.
      sight: { planned: mine?.plan ?? [], nav: 3, dim: 0.1 },
      filmSeconds: elapsed,
      seconds: elapsed,
      width: box.width,
      height: box.height,
      // Always from behind the ship: it is being flown.
      camera: 'chase',
      studio: false,
      shipScale: 1,
      ownLanes: true,
    });
    dashHud.update({
      dash,
      mine: dashMine,
      left: hands.left,
      right: hands.right,
      // A prize is signed when it is coming up, not from across the circuit.
      marks: dash.prizes.map((prize) => {
        const gap = prize.at - (mine?.d ?? 0);
        return stage === undefined || gap < -5 || gap > 480
          ? { x: 0, y: 0, visible: false }
          : stage.screenAt(prize.at, 0, 9, prize.route);
      }),
    });
    // A moment to see what was taken, and then what everybody else got.
    if ((mine?.done ?? 0) >= 0 || dash.over) dashAfter += elapsed;
    if (dashAfter > 1.6 || dash.over) endDash();
  }
  // The garage draws nothing here: its ship is a diagram, and the page draws that.
  requestAnimationFrame(frame);
}

toGarage();
requestAnimationFrame(frame);

// The ship's diagram stands on its tail in a tall space and lies down in a wide one.
window.addEventListener('resize', () => {
  if (mode === 'garage') garage.render(season);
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
    credits: playerOf(season).garage.credits,
    parts: playerOf(season).garage.parts,
    nav: garageStats(playerOf(season).garage).nav,
    forks: circuitOf(season).forks.map((fork) => ({ side: fork.id, arms: fork.arms.map((arm) => arm.name) })),
    plan: playerOf(season).garage.plan,
    flown: reel?.race.plans,
    quality: stage?.currentQuality,
    camera,
    zoom: stage?.zoom,
  }),
  /** The ticks at which a kind of event happens, so a script can go and look at one. */
  ticksOf: (kind: string, what?: string) =>
    (reel?.race.events ?? [])
      .filter((event) => event.kind === kind && (what === undefined || ('what' in event && event.what === what)))
      .map((event) => event.tick),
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
  /** The dash, for a script: what the player's ship is doing, and a way to hold its two buttons down. */
  dash: () => {
    const mine = dash?.ships[dashMine];
    return dash === undefined || mine === undefined
      ? undefined
      : {
          tick: dash.tick,
          over: dash.over,
          start: mine.start,
          target: mine.target,
          d: mine.d,
          v: mine.v,
          off: mine.off,
          took: mine.took,
          got: mine.got,
          plan: mine.plan,
          prizes: dash.prizes.map((prize, p) => ({ side: prize.side, kind: prize.kind, turn: prize.turn, gate: prize.gate, at: prize.at, taken: dash?.taken[p] })),
        };
  },
  press: (left: boolean, right: boolean) => {
    scripted = { left, right };
  },
  release: () => {
    scripted = undefined;
  },
  /** Whether sound is on, and how loud it is this instant. */
  sound: () => ({ on: sound.on, level: sound.level() }),
};
