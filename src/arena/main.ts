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
import { addSlot, buy, garageStats, reroll, sell, type Garage } from './sim/garage';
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

const SAVE = 'star-race.arena.v3';
/**
 * How much bigger than life a ship is drawn with the whole circuit in view,
 * and the least it is ever drawn at. In between it follows the camera in, so
 * a ship is about the same size on screen however much road is showing.
 */
const SCALE_FULL = 5.4;
const SCALE_LEAST = 2;
type View = 'pack' | 'arena' | 'chase';
const VIEWS: readonly View[] = ['pack', 'arena', 'chase'];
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
stage?.setTrack(TESSALY_RING, { halfWidth: ROAD_HALF_WIDTH, corridor: false, glow: 2.4 });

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
        season.racers.every((racer) => Array.isArray(racer.garage?.augments));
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

const garage = mountGarage($('top'), $('rail'), $('over'), $('deck'), $('shop'), {
  onBuy: (offer) => shop((g) => buy(g, offer)),
  onSell: (slot) => shop((g) => sell(g, slot)),
  onSlot: () => shop(addSlot),
  onReroll: () => shop((g) => reroll(g, season.seed ^ 0x51ed)),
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
});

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
  reel = reelOf(result.race, ARENA.length);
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

/** The middle of each debris field, in units from the line: where its label goes. */
const DEBRIS_AT: readonly number[] = (() => {
  const spots: number[] = [];
  let start = -1;
  for (let i = 0; i <= ARENA.length; i += 1) {
    const rough = i < ARENA.length && ARENA.debris[i] === 1;
    if (rough && start < 0) start = i;
    if (!rough && start >= 0) {
      spots.push((start + i) / 2);
      start = -1;
    }
  }
  return spots;
})();

type Spot = { x: number; y: number; visible: boolean };

/** How much of the bottom of the ship's view its numbers cover, as a share of its height. */
function statsShare(viewHeight: number): number {
  const stats = document.querySelector('#over .stats');
  if (stats === null || viewHeight <= 0) return 0;
  return stats.getBoundingClientRect().height / viewHeight;
}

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
      sight: { planned: TESSALY_RING.sectors.map(() => 0), nav: 3 },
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
          : DEBRIS_AT.map((at) => ({ ...stage.screenAt(at, 0, 2), text: 'DEBRIS' })),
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
  } else if (stage !== undefined) {
    // The garage: the player's ship on the stand, with whatever is fitted.
    const mine = playerOf(season).garage;
    stage.setStudio(specOf('player', mine.parts, garageStats(mine).shield));
    stage.frame({
      ships: [],
      fixtures: [],
      sight: { planned: [], nav: 0 },
      filmSeconds: 0,
      seconds: elapsed,
      width: box.width,
      height: box.height,
      camera: 'arena',
      studio: true,
      // The ship's numbers are drawn over the bottom of this view: keep the ship above them.
      inset: {
        top: 0,
        right: 0,
        left: 0,
        bottom: Math.min(0.6, $('over').getBoundingClientRect().height > 0 ? statsShare(box.height) : 0),
      },
    });
  }
  requestAnimationFrame(frame);
}

toGarage();
requestAnimationFrame(frame);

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
  },
  seek: (share: number) => {
    if (reel !== undefined) cursor = Math.max(0, Math.min(reel.race.ticks - 2, share * reel.race.ticks));
  },
  hold: (on: boolean) => {
    paused = on;
  },
  camera: (next: View) => {
    camera = next;
  },
};
