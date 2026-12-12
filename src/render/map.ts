// The track from above: the whole loop at once, every ship on it, and every
// way through every sector.
//
// This was the game's only view. It is now the small one — the chase camera
// answers "what is happening to me", and this answers "where am I in the race",
// which is the question a map is for. The drawing is unchanged; what is new is
// that it takes a rectangle rather than the whole canvas.

import {
  canonicalOf,
  effectOf,
  navFor,
  normalOf,
  placeOn,
  placeSmooth,
  routeOf,
  sampleAt,
  type Band,
  type Place,
  type Route,
  type Sample,
  type Track,
  type Vec,
} from '../sim/track';
import { PATH_HALF_WIDTH } from '../sim/tuning';
import {
  ENVIRONMENT_COLOURS,
  HAZARD,
  HOLE,
  MINE,
  POCKET,
  SHOT,
  SHIP_COLOURS,
  SHIP_WIDE,
  withAlpha,
  type FixtureView,
  type Rect,
  type RouteView,
  type ShipView,
} from './view';

/** How many recent positions the wake keeps. Structural: the length of a line. */
const TRAIL = 46;

/** How many past bends keep a mark on the track. */
const MARKS = 5;

/**
 * Ships fly the same line, so on screen they would sit on top of each other.
 * Each is nudged into its own lane — a drawing trick only: the simulation has
 * no lanes, and no ship can touch another.
 */
const LANE_STEP = PATH_HALF_WIDTH * 0.42;

const DEEP = '#0b1428';
const PATH = '#ffd166';
const PATH_EDGE = 'rgba(255, 209, 102, 0.22)';
const OFF_PATH = 'rgba(120, 150, 210, 0.16)';
/**
 * A split you can plan, and one you can only see is there. Green, and not a
 * colour any ship uses: a line you could take and a line a ship left behind
 * have to be tellable apart at a glance.
 */
const SPLIT = 'rgba(143, 216, 176, 0.6)';
const SPLIT_HINT = 'rgba(143, 216, 176, 0.22)';
const SPLIT_TAKEN = 'rgba(255, 209, 102, 0.85)';

export interface View {
  readonly scale: number;
  readonly centre: Vec;
  readonly width: number;
  readonly height: number;
  /** A landscape track on a portrait screen is turned a quarter turn to fit. */
  readonly rotate: boolean;
}

/** Fit the track's bounds to the canvas, turning it if that fills the screen better. */
export function fitView(track: Track, width: number, height: number): View {
  const margin = PATH_HALF_WIDTH * 4;
  const min = track.bounds.min;
  const max = track.bounds.max;
  const trackWidth = max.x - min.x + margin * 2;
  const trackHeight = max.y - min.y + margin * 2;
  const rotate = trackWidth > trackHeight !== width > height;
  const spanX = rotate ? trackHeight : trackWidth;
  const spanY = rotate ? trackWidth : trackHeight;
  return {
    scale: Math.min(width / spanX, height / spanY),
    centre: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 },
    width,
    height,
    rotate,
  };
}

/**
 * A world point on the panel.
 *
 * **The vertical axis is flipped**, because canvas y grows downward and the
 * world's grows up. Without that the whole map is mirrored — the shape still
 * looks like a plausible track, which is why it went unnoticed from V1 until
 * somebody compared a bend against the chase camera and found the Meridian
 * turning left in one view and right in the other. The chase camera was right.
 *
 * The quarter turn that fits a long track onto a tall panel was always right;
 * it is only the flip that was missing. Flipping both cancels out and changes
 * nothing, which is a mistake worth making once with a measurement in hand.
 */
export function project(view: View, p: Vec): Vec {
  let dx = p.x - view.centre.x;
  let dy = p.y - view.centre.y;
  if (view.rotate) {
    const held = dx;
    dx = dy;
    dy = -held;
  }
  return { x: view.width / 2 + dx * view.scale, y: view.height / 2 - dy * view.scale };
}

/** Draw the whole loop into a rectangle of the canvas. */
export function drawMap(
  ctx: CanvasRenderingContext2D,
  track: Track,
  ships: readonly ShipView[],
  routes: RouteView,
  fixtures: readonly FixtureView[],
  rect: Rect,
  /** What is painted behind the loop. `null` leaves whatever is already there. */
  backdrop: string | null = DEEP,
): void {
  const { width, height } = rect;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, width, height);
  ctx.clip();
  ctx.translate(rect.x, rect.y);

  const view = fitView(track, width, height);
  if (backdrop !== null) {
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, width, height);
  }

  const ribbon = (lineWidth: number, style: string): void => {
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const p = project(view, s.pos);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = style;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  // The space either side of the path, then the path, then its two edges —
  // the lines the ship is thrown across, so crossing one reads as an event.
  ribbon(PATH_HALF_WIDTH * 6 * view.scale, OFF_PATH);
  ribbon(PATH_HALF_WIDTH * 2 * view.scale, PATH_EDGE);
  // What the road is made of, before the line down the middle of it. A nebula
  // has to be recognisable from up here, because the map is where a player
  // decides whether the long way round one is worth the time it costs.
  paintBands(ctx, view, track.samples, track.length, track.bands);
  ribbon(Math.max(1.5, PATH_HALF_WIDTH * 0.4 * view.scale), PATH);
  edge(ctx, view, track, PATH_HALF_WIDTH);
  edge(ctx, view, track, -PATH_HALF_WIDTH);

  // The splits. A line you can plan is drawn; one a grade beyond your
  // navigation is a hint that something turns off here and no more than that;
  // anything further out you cannot see at all, which is what buying a better
  // system is for.
  for (const sector of track.sectors) {
    sector.routes.forEach((route, index) => {
      if (index === 0) return;
      const need = navFor(route.grade);
      if (need > routes.nav + 1) return;
      const readable = need <= routes.nav;
      const taken = readable && routes.planned[sector.index] === index;
      // A split you can read shows what it is made of too — which is how a
      // road that is longer but pays, or shorter but bites, can be chosen on
      // anything other than the clock.
      if (readable) paintBands(ctx, view, route.samples, route.length, route.bands);
      splitLine(
        ctx,
        view,
        route,
        taken ? SPLIT_TAKEN : readable ? SPLIT : SPLIT_HINT,
        taken ? 1.1 : 0.7,
        readable ? [] : [6, 7],
      );
    });
  }

  // Checkpoints.
  ctx.lineWidth = Math.max(1, view.scale);
  ctx.strokeStyle = 'rgba(232, 238, 255, 0.5)';
  for (const distance of track.checkpoints) {
    const s = sampleAt(track, distance);
    const n = normalOf(s);
    const reach = PATH_HALF_WIDTH * 2.2;
    const a = project(view, { x: s.pos.x + n.x * reach, y: s.pos.y + n.y * reach });
    const b = project(view, { x: s.pos.x - n.x * reach, y: s.pos.y - n.y * reach });
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // What is lying on the road, under the ships: a ship must never be hidden by
  // the thing that is about to hit it.
  for (const fixture of fixtures) drawFixture(ctx, view, track, fixture);

  // Rivals first, the player last, so the player's ship is never hidden.
  const order = ships
    .map((ship, i) => ({
      ship,
      colour: ship.colour ?? (SHIP_COLOURS[i % SHIP_COLOURS.length] as string),
      lane: (i - (ships.length - 1) / 2) * LANE_STEP,
    }))
    .sort((a, b) => Number(a.ship.isPlayer) - Number(b.ship.isPlayer));
  // Shots first, so a tracer runs under the ships at both ends of it.
  for (const shot of ships) {
    if (shot.shotAt === undefined) continue;
    const target = ships[shot.shotAt];
    if (target === undefined) continue;
    tracer(ctx, view, track, shot, target);
  }
  for (const { ship, colour, lane } of order) {
    if (ship.struck > 0) flash(ctx, view, track, ship, LANE_STEP);
    drawShip(ctx, view, track, ship, colour, lane);
  }

  ctx.restore();
}

/**
 * Where a ship is on the map, offset and drawing lane and all. The interpolated
 * place carries a heading rather than a sample, so the normal comes from the
 * heading — the same left-of-travel vector `normalOf` gives a sample.
 */
function shipAt(track: Track, ship: ShipView, lane = 0): Vec {
  const at = placeSmooth(track, ship.distance, ship.route);
  const out = ship.offset + lane;
  return {
    x: at.pos.x - Math.sin(at.heading) * out,
    y: at.pos.y + Math.cos(at.heading) * out,
  };
}

/** The line a shot took, from whoever fired to whoever it was aimed at. */
function tracer(
  ctx: CanvasRenderingContext2D,
  view: View,
  track: Track,
  from: ShipView,
  to: ShipView,
): void {
  const a = project(view, shipAt(track, from));
  const b = project(view, shipAt(track, to));
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = withAlpha(SHOT, 0.55);
  ctx.lineWidth = Math.max(1, view.scale * 0.7);
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** A ring where something landed, fading out over the ticks after it. */
function flash(
  ctx: CanvasRenderingContext2D,
  view: View,
  track: Track,
  ship: ShipView,
  lane: number,
): void {
  const p = project(view, shipAt(track, ship, lane));
  const size = Math.max(4, view.scale * 5) * (1 + (1 - ship.struck) * 1.6);
  ctx.beginPath();
  ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
  ctx.strokeStyle = withAlpha(SHOT, 0.85 * ship.struck);
  ctx.lineWidth = Math.max(1, view.scale * 0.9);
  ctx.stroke();
}

/**
 * A mine or a black hole where it actually sits. Drawn as a ring rather than a
 * blob so the road under it stays readable — you are meant to see what you are
 * about to fly into, and where the line goes past it.
 */
function drawFixture(
  ctx: CanvasRenderingContext2D,
  view: View,
  track: Track,
  fixture: FixtureView,
): void {
  // A fixture does not move, so the snapped sample is the right one: there is
  // nothing here for the smoothing to smooth.
  const at = placeOn(track, fixture.distance, fixture.route);
  const n = normalOf(at);
  const p = project(view, {
    x: at.pos.x + n.x * fixture.offset,
    y: at.pos.y + n.y * fixture.offset,
  });
  const colour = fixture.kind === 'mine' ? MINE : HOLE;
  const size = Math.max(3, view.scale * (fixture.kind === 'mine' ? 3.5 : 6));
  ctx.beginPath();
  ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
  ctx.strokeStyle = withAlpha(colour, fixture.mine ? 0.55 : 0.9);
  ctx.lineWidth = Math.max(1, view.scale * 0.8);
  ctx.stroke();
  if (fixture.kind === 'black-hole') {
    ctx.beginPath();
    ctx.arc(p.x, p.y, size * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = withAlpha(colour, 0.5);
    ctx.fill();
  }
}

/**
 * One ship: the marks its recent bends left, its wake, the tether back to the
 * line it should be on, and the ship itself. A rival is drawn quieter than the
 * player, so a glance finds the player first.
 */
/**
 * Which way the ship's marker points, **on screen**.
 *
 * Found by projecting a step along the ship's own heading and taking the angle
 * between the two screen points — never by handing a world heading to
 * `ctx.rotate`. A world heading turns anticlockwise and a canvas angle turns
 * clockwise, so the two are mirror images, and the map's projection flips the
 * vertical axis on top of that and may turn the whole thing a quarter.
 *
 * It used to pass the heading straight in, with a `- π/2` bolted on for the
 * rotated case. That was wrong twice and the two wrongs cancelled: the
 * projection was mirrored too, so the marker happened to line up. Fixing the
 * projection left the marker as the only thing still mirrored, and the ship
 * flew round the lap pointing backwards. Asking the projection is the version
 * that cannot come apart again — it is right for the flip, right for the
 * quarter turn, and needs no special case for either.
 */
export function shipFacing(view: View, here: Place, out: number, yaw = 0): number {
  const n = { x: -Math.sin(here.heading), y: Math.cos(here.heading) };
  const at = { x: here.pos.x + n.x * out, y: here.pos.y + n.y * out };
  // The hull points along the road's heading less its yaw: positive yaw moves
  // a ship toward less offset, and offset is measured to the left.
  const aim = here.heading - yaw;
  const ahead = {
    x: at.x + Math.cos(aim) * STEP_AHEAD,
    y: at.y + Math.sin(aim) * STEP_AHEAD,
  };
  const from = project(view, at);
  const to = project(view, ahead);
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** How far along its heading the step is taken. Any positive distance would do. */
const STEP_AHEAD = 6;

function drawShip(
  ctx: CanvasRenderingContext2D,
  view: View,
  track: Track,
  ship: ShipView,
  colour: string,
  lane: number,
): void {
  const isPlayer = ship.isPlayer;
  const fade = isPlayer ? 1 : 0.6;

  if (isPlayer) {
    const marks = ship.swings.slice(-MARKS);
    marks.forEach((swing, i) => {
      if (swing.swing <= 0.5) return;
      const age = (i + 1) / marks.length;
      // The bend is remembered in its own route's distances, so it has to be
      // put back onto the lap before it can be drawn.
      const sector = track.sectors[swing.sector];
      if (sector === undefined) return;
      const line = routeOf(sector, swing.route);
      const at = placeOn(track, canonicalOf(sector, line, swing.bendStart), swing.route);
      const n = normalOf(at);
      const out = -at.turn * Math.min(swing.swing, PATH_HALF_WIDTH * 3);
      const mark = project(view, { x: at.pos.x + n.x * out, y: at.pos.y + n.y * out });
      ctx.beginPath();
      ctx.arc(mark.x, mark.y, Math.max(2, view.scale * 1.8), 0, Math.PI * 2);
      ctx.fillStyle = swing.wentWide
        ? `rgba(255,122,107,${0.15 + age * 0.55})`
        : `rgba(255,209,102,${0.1 + age * 0.3})`;
      ctx.fill();
    });
  }

  if (ship.wake.length > 1) {
    ctx.beginPath();
    ship.wake.slice(-TRAIL).forEach((point, i) => {
      const at = placeOn(track, point.distance, point.route);
      const n = normalOf(at);
      const p = project(view, {
        x: at.pos.x + n.x * (point.offset + lane),
        y: at.pos.y + n.y * (point.offset + lane),
      });
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = withAlpha(ship.wide ? SHIP_WIDE : colour, 0.35 * fade);
    ctx.lineWidth = Math.max(1.5, view.scale * 2);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Interpolated, not snapped: at map scale a snapped ship only jitters by a
  // pixel, but it is the same staircase the chase camera had and it is free
  // to be rid of.
  const here = placeSmooth(track, ship.distance, ship.route);
  const n = { x: -Math.sin(here.heading), y: Math.cos(here.heading) };
  const p = project(view, {
    x: here.pos.x + n.x * (ship.offset + lane),
    y: here.pos.y + n.y * (ship.offset + lane),
  });
  const facing = shipFacing(view, here, ship.offset + lane, ship.yaw);
  const size = Math.max(isPlayer ? 7 : 6, (isPlayer ? 5 : 4.2) * view.scale);

  if (Math.abs(ship.offset) > 0.5) {
    const onPath = project(view, {
      x: here.pos.x + n.x * lane,
      y: here.pos.y + n.y * lane,
    });
    ctx.beginPath();
    ctx.moveTo(onPath.x, onPath.y);
    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = withAlpha(
      ship.wide ? SHIP_WIDE : colour,
      (ship.wide ? 0.55 : 0.3) * fade,
    );
    ctx.lineWidth = Math.max(1, view.scale * 0.8);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(facing);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, size * 0.62);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.7, -size * 0.62);
  ctx.closePath();
  ctx.fillStyle = ship.wide ? SHIP_WIDE : colour;
  ctx.globalAlpha = fade;
  ctx.fill();
  if (isPlayer) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(232,238,255,0.85)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}

/**
 * The stretches of a line that say something about themselves.
 *
 * Bands are in the line's own distances and its samples are evenly spaced, so a
 * band is a slice of the sample array — which is why the line's length is
 * passed in rather than measured here.
 */
function paintBands(
  ctx: CanvasRenderingContext2D,
  view: View,
  samples: readonly Sample[],
  length: number,
  bands: readonly Band[],
): void {
  if (bands.length === 0 || length <= 0 || samples.length < 2) return;
  for (const band of bands) {
    const from = Math.max(0, Math.floor((band.start / length) * (samples.length - 1)));
    const to = Math.min(
      samples.length - 1,
      Math.ceil((band.end / length) * (samples.length - 1)),
    );
    if (to <= from) continue;
    const stroke = (style: string, width: number, dash: readonly number[]): void => {
      ctx.beginPath();
      for (let i = from; i <= to; i += 1) {
        const p = project(view, (samples[i] as Sample).pos);
        if (i === from) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.setLineDash(dash as number[]);
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
    };
    // Laid over whatever road it is on, so a split still reads as a split
    // underneath it. `open` is transparent: it has nothing to say.
    const environment = band.properties.environment ?? 'open';
    if (environment !== 'open') {
      stroke(
        withAlpha(ENVIRONMENT_COLOURS[environment], environment === 'shadow' ? 0.66 : 0.32),
        PATH_HALF_WIDTH * 2 * view.scale,
        [],
      );
    }
    // Pocket and hazard are numbers rather than places, so they edge the
    // stretch instead of colouring it: a stretch can be a nebula *and* pay, and
    // one colour cannot say both.
    const effect = effectOf(band.properties);
    if (effect.pocket > 0) {
      stroke(withAlpha(POCKET, 0.7), Math.max(1.2, PATH_HALF_WIDTH * 0.9 * view.scale), [3, 5]);
    }
    if (effect.hazard > 0) {
      stroke(withAlpha(HAZARD, 0.8), Math.max(1, PATH_HALF_WIDTH * 0.4 * view.scale), [2, 6]);
    }
  }
}

/** One edge of the golden path, offset from the centreline. */
function edge(
  ctx: CanvasRenderingContext2D,
  view: View,
  track: Track,
  offset: number,
): void {
  ctx.beginPath();
  track.samples.forEach((s, i) => {
    const n = normalOf(s);
    const p = project(view, { x: s.pos.x + n.x * offset, y: s.pos.y + n.y * offset });
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.lineWidth = Math.max(1, view.scale * 0.6);
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
  ctx.stroke();
}

/** One split, drawn as the line it is. */
function splitLine(
  ctx: CanvasRenderingContext2D,
  view: View,
  route: Route,
  style: string,
  weight: number,
  dash: readonly number[],
): void {
  ctx.beginPath();
  route.samples.forEach((sample, i) => {
    const p = project(view, sample.pos);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.setLineDash(dash as number[]);
  ctx.lineWidth = Math.max(1.2, PATH_HALF_WIDTH * 0.3 * weight * view.scale);
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.setLineDash([]);
}
