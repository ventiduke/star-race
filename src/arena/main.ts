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
import { Stage, type Quality, type ShipSpec } from '../render3d/stage';
import { ARENA, TESSALY_RING } from './sim/circuit';
import {
  addSlot,
  buy,
  buyNav,
  fit,
  planArm,
  reroll,
  sell,
  sellBench,
  stow,
  type Garage,
} from './sim/garage';
import {
  chooseAugment,
  newSeason,
  playerOf,
  playRound,
  withPlayerGarage,
  type RoundResult,
  type Season,
} from './sim/season';
import { FIELD, ROAD_HALF_WIDTH, START_HOLD, TICK_HZ } from './sim/tuning';
import { eventsBetween, kitOf, minesAt, reelOf, shipsAt, standingsAt, type Reel } from './ui/film';
import { mountGarage } from './ui/garage';
import { mountRaceHud, type HudShip } from './ui/raceHud';
import { mountResults } from './ui/results';

const SAVE = 'star-race.arena.v6';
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

let stage: Stage | undefined;
try {
  if (Stage.supported()) stage = new Stage(canvas, quality);
} catch {
  stage = undefined;
}
app.classList.toggle('flat', stage === undefined);
stage?.setTrack(TESSALY_RING, {
  halfWidth: ROAD_HALF_WIDTH,
  corridor: false,
  glow: 2.4,
  // What a stretch of this circuit is, in this game's words.
  signs: (properties) =>
    properties.environment === 'debris'
      ? { text: 'DEBRIS · HULL DAMAGE', colour: 0xff965a }
      : properties.environment === 'nebula'
        ? { text: 'ION STORM · CHARGE', colour: 0xb48cff }
        : (properties.pocket ?? 0) > 0
          ? { text: 'GRAVITY WELL', colour: 0x5fe08f }
          : undefined,
});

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
        season.racers.every(
          (racer) =>
            Array.isArray(racer.garage?.augments) &&
            Array.isArray(racer.garage?.bench) &&
            Array.isArray(racer.garage?.plan) &&
            typeof racer.garage?.nav === 'number',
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

let season = load();
let mode: 'garage' | 'race' | 'results' | 'over' = 'garage';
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
  onSlot: () => shop(addSlot),
  onReroll: () => shop((g) => reroll(g, season.seed ^ 0x51ed)),
  onArm: (sector, route) => shop((g) => planArm(g, sector, route)),
  onNav: () => shop(buyNav),
  onRace: startRace,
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
    season = chooseAugment(season, id);
    save();
    results.hide();
    toGarage();
  },
});

function setScreen(screen: 'garage' | 'race'): void {
  app.classList.toggle('garage', screen === 'garage');
  app.classList.toggle('race', screen === 'race');
}

function shop(change: (g: Garage) => Garage): void {
  season = withPlayerGarage(season, change(playerOf(season).garage));
  save();
  garage.render(season);
}

function toGarage(): void {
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

function beginFilm(result: RoundResult): void {
  reel = reelOf(result.race, ARENA);
  cursor = 0;
  paused = false;
  mode = 'race';
  setScreen('race');
  stage?.setField(
    result.entrants.map((entrant, i) => specOf(entrant.id, entrant.parts, result.race.stats[i]?.shield ?? 0)),
  );
  const ships: HudShip[] = result.entrants.map((entrant, i) => {
    const look = lookOf(entrant.id);
    const stats = result.race.stats[i];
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
  pending = playRound(season, ARENA);
  beginFilm(pending);
}

// ---------------------------------------------------------------------------
// The frame
// ---------------------------------------------------------------------------

const ABOVE = new THREE.Vector3(0, 2.6, 0);
let previous = performance.now();

/**
 * Every stretch of every road that is something — rock, storm, a well — and
 * where its label goes: the middle of it, on the road it is on.
 */
const STRETCHES: readonly { at: number; route: number; text: string; kind: string }[] =
  TESSALY_RING.sectors.flatMap((sector) =>
    sector.routes.flatMap((route, index) => {
      // A road in several pieces of the same thing is labelled once, in the middle of all of it.
      const spans = new Map<string, { from: number; to: number; text: string }>();
      for (const band of route.bands) {
        const kind =
          band.properties.environment === 'debris'
            ? 'debris'
            : band.properties.environment === 'nebula'
              ? 'storm'
              : (band.properties.pocket ?? 0) > 0
                ? 'well'
                : undefined;
        if (kind === undefined) continue;
        const text = kind === 'debris' ? 'DEBRIS' : kind === 'storm' ? 'ION STORM' : 'GRAVITY WELL';
        const span = spans.get(kind);
        if (span === undefined) spans.set(kind, { from: band.start, to: band.end, text });
        else spans.set(kind, { from: Math.min(span.from, band.start), to: Math.max(span.to, band.end), text });
      }
      return [...spans].map(([kind, span]) => ({
        at: sector.start + ((span.from + span.to) / 2 / route.length) * (sector.end - sector.start),
        route: index,
        text: span.text,
        kind,
      }));
    }),
  );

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
    if (!paused) cursor = Math.min(race.ticks - 1, cursor + elapsed * TICK_HZ * rate);
    // Events are told as the film reaches them, never ahead of it.
    // A jump — a skip, a seek — tells none of what it jumped over.
    if (cursor - before < TICK_HZ) {
      for (const event of eventsBetween(reel, before, cursor)) hud.event(event);
    }

    const me = Math.max(0, pending.entrants.findIndex((entrant) => entrant.id === 'player'));
    const ships = shipsAt(reel, cursor);
    stage?.frame({
      ships,
      fixtures: minesAt(reel, cursor, me),
      // Every road is drawn; the ones the player is flying run with light.
      sight: { planned: race.plans[me] ?? TESSALY_RING.sectors.map(() => 0), nav: 3 },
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
          : STRETCHES.map((s) => {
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
      results.show(pending);
    }
  } else if (mode === 'results' && reel !== undefined && pending !== undefined) {
    // The finish, held, behind the results.
    stage?.frame({
      ships: shipsAt(reel, reel.race.ticks - 1),
      fixtures: [],
      sight: { planned: TESSALY_RING.sectors.map(() => 0), nav: 3 },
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
    cursor,
    ticks: reel?.race.ticks,
    credits: playerOf(season).garage.credits,
    parts: playerOf(season).garage.parts,
    nav: playerOf(season).garage.nav,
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
};
