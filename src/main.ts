// Where real time meets the game, and the only place that knows which screen
// the player is looking at.
//
// A **segment** — the stretch between two decision points, today one lap — is
// computed in full before any of it is shown. Wall-clock time then advances a
// playback cursor through that film. The simulation takes no input during a
// segment, so this is the same race either way; what it buys is that the
// result exists before the playback does, and that a heat could as easily be
// resolved somewhere else and watched here.
//
// Knowing the film's length up front is also what fixes how long it takes to
// watch: the cursor moves at whatever rate fits a whole race into thirty
// seconds (`src/ui/playback.ts`), so the wall clock the player spends is the
// same whatever the ship did with its ticks.
//
// Two screens: the **race**, which is playback, and the **garage**, which is
// every decision. You can open the garage while a segment plays, but nothing
// you buy or fit reaches the ship until the next decision point — the segment
// on screen was settled before you opened it.
//
// Around both sits a **season**. A heat is no longer the whole game: the
// season says which track you are on and who you are racing, and it is the
// thing that carries credits, points, slots and parts from one heat to the
// next. Only the player's own group is watched — every other group is resolved
// by the same simulation with nobody looking, which is what makes a standings
// table mean anything.

import {
  drawField,
  insetRect,
  newScene,
  type FixtureView,
  type ShipView,
} from './render/draw';
import { drawMap } from './render/map';
import { grantsOf } from './sim/ability';
import { botOrders } from './sim/bot';
import { debriefOf } from './sim/debrief';
import type { Garage } from './sim/garage';
import {
  leavePit,
  startField,
  type Command,
  type Entrant,
  type FieldConfig,
} from './sim/field';
import { seedFrom } from './sim/rng';
import {
  frameAt,
  frameBetween,
  recordSegment,
  swingsBy,
  wakeAt,
  type Segment,
} from './sim/segment';
import {
  applyCut,
  entrantFor,
  finishesOf,
  heatConfig,
  newSeason,
  nextUp,
  offerSeed,
  playerIsOut,
  racerById,
  resolveHeat,
  settleHeat,
  pacingPay,
  settlePacing,
  type Finish,
  type Season,
} from './sim/season';
import { TRACKS } from './sim/track';
import { carryCondition, componentById, resolveBuild, slotsOf, type Fitted } from './sim/ship';
import { TICK_HZ } from './sim/tuning';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import * as THREE from 'three';
import { differenceOf, mountBoard } from './ui/board';
import { mountControls } from './ui/controls';
import { mountDebrief, type DebriefView } from './ui/debrief';
import { mountHud, type HudFrame, type HudLabel, type HudTag } from './ui/hud';
import { msPerTick, REAL_MS_PER_TICK } from './ui/playback';
import { labelFor, raceReadout } from './ui/readout';
import { mountSeason } from './ui/season';
import { calloutsOf, type Callout } from './ui/story';
import { cssOf, lookOf } from './render3d/livery';
import {
  Stage,
  type CameraMode,
  type FixtureNow,
  type Quality,
  type ShipNow,
  type ShipSpec,
} from './render3d/stage';

const app = document.getElementById('app') as HTMLElement;
const viewBox = document.getElementById('view') as HTMLElement;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
const panel = document.getElementById('panel') as HTMLElement;

/**
 * The 3D view, where the device can draw one. `?view=2d` asks for the flat
 * canvas instead, and `?q=high|low` pins how much the 3D view draws — both for
 * a script that wants the same picture twice, and for a player whose device
 * guessed wrong.
 */
const query = new URLSearchParams(window.location.search);
const wantedTrack = query.get('track')?.toLowerCase();
const previewTrack =
  wantedTrack === undefined
    ? undefined
    : TRACKS.find((track) => track.name.toLowerCase().includes(wantedTrack));
const stage = openStage();
app.classList.add(stage === undefined ? 'flat' : 'three');

function openStage(): Stage | undefined {
  if (query.get('view') === '2d' || !Stage.supported()) return undefined;
  const asked = query.get('q');
  const quality: Quality | undefined = asked === 'high' || asked === 'low' ? asked : undefined;
  try {
    return new Stage(document.getElementById('stage') as HTMLCanvasElement, quality);
  } catch {
    // A context that will not open is a device for the flat view, not an error.
    return undefined;
  }
}

/** Which camera the 3D view is on. The player's call; the director's by default. */
let cameraMode: CameraMode = 'auto';
/** The film stopped where it is, by the player. */
let paused = false;
/** How many times faster than the broadcast pace the film is running. */
let rate = 1;
/** What happened in the segment on screen, worked out once when it was recorded. */
let callouts: readonly Callout[] = [];

/** Every lap of the heat being watched, and the orders the player flew each on. */
let heatFilm: Segment[] = [];
let flown: Command[] = [];
/** The debrief of the heat just finished, kept so a replay can come back to it. */
let lastDebrief: DebriefView | undefined;
/** The player asked to watch the last lap again; the debrief returns when it ends. */
let replaying = false;

const debriefPanel = mountDebrief(viewBox, {
  onNext: () => {
    debriefPanel.hide();
    step();
  },
  onReplay: () => {
    debriefPanel.hide();
    replaying = true;
    paused = false;
    cursor = 0;
    blend = 0;
  },
});

const hud = mountHud(document.getElementById('hud') as HTMLElement, {
  onCamera: (mode) => {
    cameraMode = mode;
  },
  onSeek: (share) => {
    if (segment !== undefined) {
      cursor = Math.max(0, Math.min(segment.ticks - 1, Math.round((segment.ticks - 1) * share)));
      blend = 0;
    }
  },
  onPause: () => {
    paused = !paused;
  },
  onSpeed: () => {
    rate = rate === 1 ? 2 : rate === 2 ? 4 : 1;
  },
});

/** How many frames of film the wake is drawn from. */
const WAKE = 60;

/**
 * How long a shot and a hit stay on screen. Both are one tick in the
 * simulation, which is a sixtieth of a second — long enough to happen and far
 * too short to see. These are drawing numbers, not tuning: nothing in the sim
 * reads them.
 */
const SHOT_HOLD = 14;
const HIT_HOLD = 26;

let season: Season = newSeason(seedFrom('kestrel'));
let config: FieldConfig;
let entrants: readonly Entrant[];
/** One lap alone against par, rather than a heat against anyone. */
let pacing = false;
/** What to say about a result the standings cannot describe. */
let note: string | undefined;

/** The segment being played, and how far through it we are. */
let segment: Segment | undefined;
let cursor = 0;
/**
 * How far past that tick the wall clock has got, 0 to 1. The screen never
 * refreshes in step with the tick, so without this the leftover time is thrown
 * away and the ship advances one tick on some frames and none on others.
 */
let blend = 0;
/** Set once a finished heat has been paid for, so it pays only once. */
let paid = false;

const controls = mountControls(panel, {
  onGo: () => step(),
  onNewHeat: () => startSeason(),
  onSkip: () => {
    if (segment !== undefined) cursor = segment.ticks - 1;
  },
});

const seasonPanel = mountSeason(controls.seasonSlot);

const board = mountBoard(
  controls.boardSlot,
  () => garageOf(),
  (next) => {
    setGarage(next);
    board.render(next);
    seasonPanel.render(season);
    // Fitting a navigation system changes what the route planner can read.
    controls.setNav(resolveBuild(next.fitted).nav);
    // Fitting a mine rack is what makes a place to lay one worth showing.
    controls.setMines(rackLevel(next.fitted));
    controls.setAbilities(grantsOf(next.fitted).map((g) => g.id));
  },
  // Where the season is, plus how many rerolls have already been taken, so a
  // replayed season sees the same windows in the same order.
  () => offerSeed(season.seed, season.phase, season.heat) + garageOf().rerolls + 1,
);

/** The player's garage, which the season owns and everything else borrows. */
function garageOf(): Garage {
  return racerById(season, 'player')?.garage ?? newSeason(0).racers[0]!.garage;
}

function setGarage(next: Garage): void {
  season = {
    ...season,
    racers: season.racers.map((racer) =>
      racer.isPlayer ? { ...racer, garage: next } : racer,
    ),
  };
}

/** How deep a mine rack the player has fitted, or 0 for none. */
function rackLevel(fitted: readonly Fitted[]): number {
  return fitted.reduce(
    (best, item) =>
      item.componentId === 'gravity-mine' ? Math.max(best, item.level) : best,
    0,
  );
}

/** The player's ship as the garage has it, carrying whatever damage it has. */
function playerEntrant(): Entrant {
  const me = racerById(season, 'player');
  if (me === undefined) throw new Error('the season has no player');
  return entrantFor(me);
}

/** Every ship's orders for a lap, decided before the lap that consumes it. */
function ordersFor(lap: number): Command[] {
  return entrants.map((entrant) =>
    entrant.isPlayer
      ? {
          routes: controls.settings.routes,
          place: controls.settings.place,
        }
      : botOrders(entrant, config.track, config.seed, lap),
  );
}

/**
 * The Go button. During a heat it starts the next lap; once the heat has been
 * settled it moves the season on; once the season is over it starts another.
 */
function step(): void {
  if (nextUp(season).kind === 'over') {
    startSeason();
    return;
  }
  const film = segment;
  if (film !== undefined && film.end.phase === 'done' && paid) {
    startNext();
    return;
  }
  nextSegment();
}

/** Start a season from scratch, on whatever the seed box says. */
function startSeason(): void {
  season = newSeason(seedFrom(controls.settings.seed));
  startNext();
}

/**
 * Set the game up for whatever the season is waiting for: the pacing lap, a
 * heat, the cut, or nothing because it is over.
 */
function startNext(): void {
  const up = nextUp(season);
  segment = undefined;
  cursor = 0;
  blend = 0;
  paid = false;
  note = undefined;
  heatFilm = [];
  flown = [];
  lastDebrief = undefined;
  replaying = false;
  debriefPanel.hide();

  if (up.kind === 'cut') {
    season = applyCut(season);
    startNext();
    return;
  }
  if (up.kind === 'over') {
    controls.toGarage();
    board.render(garageOf());
    seasonPanel.render(season);
    controls.setSeason(nextUp(season).kind, playerIsOut(season));
    return;
  }

  // One heat's races all share a seed, so every group meets the same bends.
  const seed = season.seed + season.phase * 9973 + season.heat * 131;
  pacing = up.kind === 'pacing';
  // `?track=halo` flies the pacing lap on a circuit of your choosing. It is for
  // looking at one, not for playing a season: the heats still go where they go.
  const track = pacing && previewTrack !== undefined ? previewTrack : up.track;
  config = pacing ? { track, laps: 1, seed } : heatConfig(track, seed);
  entrants =
    up.kind === 'heat'
      ? (up.groups[0] ?? []).map((id) => entrantOfId(id))
      : [playerEntrant()];

  controls.setTrack(track);
  controls.setNav(resolveBuild(garageOf().fitted).nav);
  controls.setMines(rackLevel(garageOf().fitted));
  controls.setAbilities(grantsOf(garageOf().fitted).map((g) => g.id));
  controls.setSeason(up.kind, false);
  controls.toGarage();
  board.render(garageOf());
  seasonPanel.render(season);
}

/** A racer by id, as an entrant. Every id in a group is one of the roster. */
function entrantOfId(id: string): Entrant {
  const racer = racerById(season, id);
  if (racer === undefined) throw new Error(`no racer ${id}`);
  return entrantFor(racer);
}

/**
 * The watched race is over. Everything the player did not see happens here:
 * the other groups are resolved by the same simulation, and the season takes
 * the lot — purse, points, a slot, interest, and a shopping trip per rival.
 */
function settleWatched(): void {
  const film = segment;
  if (film === undefined) return;
  const title = pacing
    ? `Pacing lap · ${config.track.name}`
    : `Phase ${season.phase + 1} · Heat ${season.heat + 1} · ${config.track.name}`;
  if (pacing) {
    const ticks = film.end.ships[0]?.totalTicks ?? config.track.par;
    const par = config.track.par;
    const paid = pacingPay(ticks, par);
    const margin = (Math.abs(par - ticks) / TICK_HZ).toFixed(2);
    note =
      ticks <= par
        ? `Pacing lap — ${margin}s under par, and ${paid} credits for it.`
        : `Pacing lap — ${margin}s over par. ${paid} credits for turning up.`;
    season = settlePacing(season, ticks, par);
  } else {
    const up = nextUp(season);
    const others =
      up.kind === 'heat'
        ? up.groups.slice(1).map((ids) => resolveHeat(ids.map(entrantOfId), config))
        : [];
    const watched: readonly Finish[] = finishesOf(film.end);
    season = settleHeat(season, [watched, ...others]);
  }
  board.render(garageOf());
  seasonPanel.render(season);

  // The debrief flies the heat again once per fitted part, which is real work:
  // it waits a frame, so the finish is on screen before the page stops to think.
  const laps = heatFilm;
  const field = entrants;
  const orders = flown;
  const flownConfig = config;
  const said = note;
  window.setTimeout(() => {
    if (segment !== film) return;
    const debrief = debriefOf(
      laps,
      flownConfig.track,
      field,
      flownConfig,
      (entrant, lap) =>
        entrant.isPlayer
          ? (orders[Math.min(lap, orders.length - 1)] as Command)
          : botOrders(entrant, flownConfig.track, flownConfig.seed, lap),
      'player',
    );
    lastDebrief = {
      title,
      note: said,
      debrief,
      build: field.find((entrant) => entrant.isPlayer)?.build ?? [],
      next: nextUp(season).kind === 'over' ? 'New season' : 'To the garage',
    };
    debriefPanel.show(lastDebrief);
  }, 60);
}

/**
 * Compute and start the next segment. The player's ship is rebuilt from the
 * garage here and nowhere else, which is what makes a purchase mid-playback
 * land on the next lap rather than this one — and its damage is carried onto
 * the parts it still has.
 */
function nextSegment(): void {
  const previous = segment;
  const before = entrants.find((e) => e.isPlayer)?.build ?? [];
  const player = playerEntrant();
  entrants = entrants.map((entrant) => (entrant.isPlayer ? player : entrant));

  // Kept as flown, so the debrief can fly this heat again exactly as it was run.
  flown.push({
    routes: [...controls.settings.routes],
    place: controls.settings.place,
  });
  if (previous === undefined) {
    segment = recordSegment(startField(entrants, ordersFor(0), config.track), config);
  } else {
    const carried = leavePit(previous.end, ordersFor(previous.end.lap + 1), config.track);
    const ships = carried.ships.map((ship) =>
      ship.entrant.isPlayer
        ? {
            ...ship,
            entrant: player,
            state: {
              ...ship.state,
              condition: carryCondition(before, ship.state.condition, player.build ?? []),
              stats: player.stats,
              shields: player.stats.shields,
            },
          }
        : ship,
    );
    segment = recordSegment({ ...carried, ships }, config);
  }
  heatFilm.push(segment);
  cursor = 0;
  blend = 0;
  paused = false;
  replaying = false;
  debriefPanel.hide();
  callouts = calloutsOf(segment, config.track, entrants);
  controls.seal();
  controls.toRace();
}

startSeason();

/** What the two views keep between frames: the camera's lag, and the sky. */
const scene = newScene();

// Tapping the small view swaps it with the big one. The chase camera answers a
// different question from the map, and which one you want changes lap by lap.
canvas.addEventListener('click', (event) => {
  // With the 3D view up the flat canvas is the map, and a tap makes it big.
  if (stage !== undefined) {
    canvas.classList.toggle('big');
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const inset = insetRect(rect.width, rect.height);
  const inside =
    x >= inset.x &&
    x <= inset.x + inset.width &&
    y >= inset.y &&
    y <= inset.y + inset.height;
  if (inside) scene.big = scene.big === 'chase' ? 'map' : 'chase';
});

let sized = { width: 0, height: 0 };

/** Match the backing store to the canvas, which changes height with the screen. */
function resize(width: number, height: number): void {
  if (width === sized.width && height === sized.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  sized = { width, height };
}

/**
 * Never advance more than this much wall clock in one frame: a backgrounded
 * tab must not come back and lurch. A duration rather than a count of ticks,
 * because how many ticks it is depends on how fast the film is playing.
 */
const MOST_MS_PER_FRAME = 8 * REAL_MS_PER_TICK;

/** A script can stop the film where it is, to look at one instant of it. */
let held = false;

let previousTime = performance.now();
let accumulator = 0;

/** What the renderer draws: the film at the cursor, not the simulation. */
function views(): readonly ShipView[] {
  if (segment === undefined) return [];
  return segment.frames.map((_, ship) => {
    const wake = wakeAt(segment as Segment, ship, cursor, WAKE);
    const now = frameBetween(segment as Segment, ship, cursor, blend);
    // A shot and a hit are one tick each. Look back over the last few so the
    // screen can hold them long enough to be seen.
    let shotAt: number | undefined;
    let struck = 0;
    for (let back = 0; back <= HIT_HOLD; back += 1) {
      const was = frameAt(segment as Segment, ship, cursor - back);
      if (shotAt === undefined && back <= SHOT_HOLD && was?.firedAt !== undefined) {
        const lane = entrants.findIndex((e) => e.id === was.firedAt);
        if (lane >= 0) shotAt = lane;
      }
      if (struck === 0 && was?.hit !== undefined) struck = 1 - back / HIT_HOLD;
    }
    return {
      distance: now?.distance ?? 0,
      route: now?.route ?? 0,
      offset: now?.offset ?? 0,
      yaw: now?.yaw ?? 0,
      wide: now?.wide ?? false,
      isPlayer: entrants[ship]?.isPlayer ?? false,
      colour: cssOf(lookOf(entrants[ship]?.id ?? '').primary),
      wake,
      swings: swingsBy(segment as Segment, ship, cursor),
      shotAt,
      struck,
    };
  });
}

/**
 * What is lying on the track at the tick being watched. Read off the film like
 * everything else, so the road shows the mines that had been laid by then and
 * not the ones that are coming.
 */
function fixtureViews(): readonly FixtureView[] {
  if (segment === undefined) return [];
  const at = Math.max(0, Math.min(segment.fixtures.length - 1, cursor));
  return (segment.fixtures[at] ?? []).map((fixture) => ({
    kind: fixture.kind,
    distance: fixture.distance,
    route: fixture.route,
    offset: fixture.offset,
    mine: fixture.owner === 'player',
  }));
}

/** Who is on the grid, as the 3D view needs them: an identity and a build. */
function specs(): readonly ShipSpec[] {
  return entrants.map((entrant) => ({
    id: entrant.id,
    isPlayer: entrant.isPlayer,
    build: entrant.build ?? [],
    shieldMax: entrant.stats.shields,
  }));
}

/** The ship on the garage's turntable: the build as the garage holds it now. */
function studioSpec(): ShipSpec {
  const fitted = garageOf().fitted;
  return {
    id: 'player',
    isPlayer: true,
    build: fitted,
    shieldMax: resolveBuild(fitted).shields,
  };
}

/** Every ship at the instant on screen, with what the 3D view draws off it. */
function shipsNow(): readonly ShipNow[] {
  const film = segment;
  if (film === undefined) return [];
  return film.frames.map((_, ship) => {
    const now = frameBetween(film, ship, cursor, blend);
    let shot: ShipNow['shot'];
    let struck = 0;
    for (let back = 0; back <= HIT_HOLD; back += 1) {
      const was = frameAt(film, ship, cursor - back);
      if (shot === undefined && back <= SHOT_HOLD && was?.firedAt !== undefined) {
        const target = entrants.findIndex((e) => e.id === was.firedAt);
        if (target >= 0) {
          shot = { target, age: back / SHOT_HOLD, kind: was.fired ?? 'missile' };
        }
      }
      if (struck === 0 && was?.hit !== undefined) struck = 1 - back / HIT_HOLD;
    }
    return {
      distance: now?.distance ?? 0,
      route: now?.route ?? 0,
      offset: now?.offset ?? 0,
      yaw: now?.yaw ?? 0,
      speed: now?.speed ?? 0,
      wide: now?.wide ?? false,
      throttle: now?.throttle ?? 0,
      steer: now?.steer ?? 0,
      boosting: now?.boosting ?? false,
      towing: now?.towing ?? false,
      shields: now?.shields ?? 0,
      parts: now?.parts ?? [],
      struck,
      wake: wakeAt(film, ship, cursor, WAKE),
      shot,
    };
  });
}

/** How long, in wall-clock milliseconds, a line stays on the radio. */
const RADIO_MS = 2600;
/** How long the ship's parts are all named as a segment opens. */
const INTRO_MS = 4200;
/** Further than this a rival's name is not worth putting on screen. */
const TAG_REACH = 420;

const ORIGIN = new THREE.Vector3();
const ABOVE = new THREE.Vector3(0, 3.4, 0);

/**
 * What the broadcast layer draws this frame. In the garage it is the ship on
 * its stand with every part named; in a race it is the timing, the player's
 * own numbers, and a label on whichever part is doing something.
 */
function hudFrame(
  studio: boolean,
  width: number,
  height: number,
  perTick: number,
  atRest: boolean,
): HudFrame {
  if (stage === undefined) return { mode: 'off', width, height, labels: [], focus: { x: 0, y: 0 } };

  if (studio) {
    const garage = garageOf();
    const centre = stage.screenOf(0, ORIGIN, true);
    const labels: HudLabel[] = [];
    for (const mounted of stage.mountedOn(0, true)) {
      const item = garage.fitted[mounted.index];
      if (item === undefined) continue;
      const at = stage.screenOf(0, mounted.anchor, true);
      const worth = differenceOf(
        garage.fitted.filter((_, i) => i !== mounted.index),
        [item],
      );
      labels.push({
        x: at.x,
        y: at.y,
        title: componentById(item.componentId)?.name ?? item.componentId,
        stars: item.level,
        note: worth.nothing ? 'Adding nothing here' : worth.text,
        tone: worth.nothing ? 'idle' : '',
      });
    }
    const look = lookOf('player');
    const used = garage.fitted.reduce((sum, item) => sum + slotsOf(item), 0);
    return {
      mode: 'studio',
      width,
      height,
      labels,
      focus: { x: centre.x, y: centre.y },
      studio: {
        title: `${look.team} · #${look.number}`,
        sub:
          garage.fitted.length === 0
            ? 'Bare chassis — nothing fitted'
            : `${used}/${garage.slots} slots fitted`,
      },
    };
  }

  const film = segment;
  if (film === undefined) return { mode: 'off', width, height, labels: [], focus: { x: 0, y: 0 } };

  const me = Math.max(
    0,
    entrants.findIndex((entrant) => entrant.isPlayer),
  );
  const { race, parts, gaps, places } = raceReadout({
    segment: film,
    cursor,
    blend,
    entrants,
    track: config.track,
    laps: config.laps,
    pacing,
    venue: stage.venueCaption,
    callouts,
    radioHold: RADIO_MS / perTick,
    camera: cameraMode,
    paused,
    rate,
  });

  // A label on any part that is firing or has just been hit — and on all of
  // them as the lap opens, so the first thing a race says is what you brought.
  const centre = stage.screenOf(me, ORIGIN);
  // Counted in film, not on the clock: a slow device or a pause must not eat it.
  const intro = !atRest && cursor * perTick < INTRO_MS;
  const labels: HudLabel[] = [];
  if (centre.visible && centre.depth < 90) {
    for (const mounted of stage.mountedOn(me)) {
      const part = parts[mounted.index];
      if (part === undefined) continue;
      if (!intro && part.state === '') continue;
      const at = stage.screenOf(me, mounted.anchor);
      labels.push(labelFor(part, at));
    }
  }

  const tags: HudTag[] = [];
  entrants.forEach((entrant, i) => {
    if (i === me) return;
    const at = stage.screenOf(i, ABOVE);
    if (!at.visible || at.depth > TAG_REACH) return;
    const look = lookOf(entrant.id);
    tags.push({
      x: at.x,
      y: at.y,
      text: `P${places[i] ?? ''} ${look.tag}`,
      gap: (gaps[i] ?? '') === 'Leader' ? '' : (gaps[i] ?? ''),
      colour: cssOf(look.primary),
    });
  });

  return {
    mode: 'race',
    width,
    height,
    labels,
    focus: { x: centre.x, y: centre.y },
    race: { ...race, tags },
  };
}

function frame(now: number): void {
  const elapsed = now - previousTime;
  accumulator += elapsed;
  previousTime = now;

  // The segment has played out: its end is the decision point.
  const film = segment;
  // Not a sixtieth of a second: the film is played at whatever rate fits the
  // race into one viewing length, and the length of this one is known because
  // it was flown before it was shown.
  const perTick =
    (film === undefined ? REAL_MS_PER_TICK : msPerTick(film.ticks, config.laps)) / rate;
  const most = Math.max(1, Math.floor(MOST_MS_PER_FRAME / perTick));

  const playing = film !== undefined && cursor < film.ticks - 1 && !held && !paused;
  if (held || paused) accumulator = 0;
  if (playing) {
    let ticks = 0;
    while (accumulator >= perTick && ticks < most) {
      cursor += 1;
      accumulator -= perTick;
      ticks += 1;
    }
  }
  if (accumulator > perTick * most) accumulator = 0;
  // Whatever is left over is where between two ticks the ship actually is.
  blend = playing ? Math.min(1, accumulator / perTick) : 0;

  const atRest = film !== undefined && cursor >= film.ticks - 1;
  if (atRest && film.end.phase === 'done' && !paid) {
    paid = true;
    settleWatched();
  }
  // A replay ends where the heat did: back at what it said.
  if (atRest && replaying && lastDebrief !== undefined) {
    replaying = false;
    debriefPanel.show(lastDebrief);
  }

  const sight = {
    planned: controls.settings.routes,
    nav: resolveBuild(garageOf().fitted).nav,
  };
  // In film seconds, not wall-clock ones: the camera lags the ship by a
  // time, so at double speed it has to catch up twice as fast to hold the
  // same shot. Clamped either way, because a backgrounded tab comes back
  // with a huge gap and the camera must ease in rather than teleport.
  const filmSeconds = Math.min(0.1, ((elapsed / 1000) * REAL_MS_PER_TICK) / perTick);
  const rect = canvas.getBoundingClientRect();
  resize(rect.width, rect.height);

  if (stage === undefined) {
    drawField(ctx, config.track, views(), sight, fixtureViews(), scene, filmSeconds, rect.width, rect.height);
    // No broadcast layer without a stage to hang it on: the panel below carries the race.
    hud.update(hudFrame(false, rect.width, rect.height, perTick, atRest));
  } else {
    const studio = controls.screen === 'garage';
    const box = viewBox.getBoundingClientRect();
    stage.setTrack(config.track);
    if (film !== undefined) stage.setField(specs());
    if (studio) stage.setStudio(studioSpec());
    stage.frame({
      ships: shipsNow(),
      fixtures: fixtureViews() as readonly FixtureNow[],
      sight,
      filmSeconds,
      seconds: Math.min(0.1, elapsed / 1000),
      width: box.width,
      height: box.height,
      camera: cameraMode,
      studio,
    });
    // The flat canvas is the circuit map now: the whole loop, in the corner.
    if (!studio && rect.width > 0) {
      ctx.clearRect(0, 0, rect.width, rect.height);
      drawMap(ctx, config.track, views(), sight, fixtureViews(), {
        x: 0,
        y: 0,
        width: rect.width,
        height: rect.height,
      }, null);
    }
    hud.update(hudFrame(studio, box.width, box.height, perTick, atRest));
  }
  controls.update({
    field: segment?.end,
    live: segment === undefined ? undefined : { segment, cursor },
    settled: atRest,
    done: atRest && film?.end.phase === 'done',
    note,
  });
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// For a script: what is on screen, and a way to put a particular thing there.
declare global {
  interface Window {
    __race?: unknown;
  }
}
window.__race = {
  stage,
  state: () => ({
    screen: controls.screen,
    track: config.track.name,
    cursor,
    ticks: segment?.ticks,
    phase: segment?.end.phase,
    camera: cameraMode,
    stats: stage?.stats(),
  }),
  setCamera: (mode: CameraMode) => {
    cameraMode = mode;
  },
  seek: (share: number) => {
    if (segment !== undefined) cursor = Math.floor((segment.ticks - 1) * share);
  },
  hold: (on: boolean) => {
    held = on;
  },
};
