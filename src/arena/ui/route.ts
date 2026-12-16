// The route screen: the circuit from above, and a card for every road on it.
//
// The circuit has four sides — north, south, east, west. A season starts on
// the ring alone; at the end of every stage some of the sides are dealt a fork, more of
// them each time and never the same ones made of the same things. This is
// where a way round is chosen: the map in the middle, and each side's roads on
// the side of the map they are on.
//
// What can be done here depends on what is fitted, because that is what a
// navigation part is for. With none on the ship, nothing: it takes a road at
// random at every fork, and this screen can only say so. With one, the racer
// chooses, and every road is measured for the ship in the garage. The Race
// Uplink also shows where each rival means to go.

import { cssOf, lookOf } from '../../render3d/livery';
import type { Route, Sector } from '../../sim/track';
import type { ShipStats } from '../sim/build';
import { growthOf, legalPlan, stageOf, stretchOf, type Arm, type Fork, type Layout, type Stretch } from '../sim/circuit';
import type { Garage } from '../sim/garage';
import { partById } from '../sim/parts';
import { readArms, type ArmReading } from '../sim/route';
import { rivalPlan, shapeOf, type Rehearsal, type Season } from '../sim/season';
import { OBSTACLE_ASKS, OBSTACLE_NAME, type Strip } from '../sim/strip';
import { FULL_SEASON, SIM_COST, SIM_RACES, SOLO_PRIZE, type SeasonShape } from '../sim/tuning';
import { CREDIT } from './icons';

const RING_COLOUR = '#9fd4e8';
/** A road that is only a road. */
const PLAIN_COLOUR = '#b6e86a';

/** What a stretch is called, and the colour it is drawn in. */
export const STRETCH_NAME: Record<Stretch, string> = {
  debris: 'Debris',
  storm: 'Ion storm',
  well: 'Gravity well',
  dock: 'Repairs',
  salvage: 'Salvage',
};
export const STRETCH_COLOUR: Record<Stretch, string> = {
  debris: '#ff9a52',
  storm: '#b48cff',
  well: '#ff7ad9',
  dock: '#5fe08f',
  salvage: '#f5c542',
};

/** A road's colour on the map and on its card: the ring is plain, an outing is the colour of what it is made of. */
export const colourOf = (arm: Arm): string =>
  arm.route === 0 ? RING_COLOUR : arm.stretch === undefined ? PLAIN_COLOUR : STRETCH_COLOUR[arm.stretch];

const SIDE_NAME: Record<string, string> = { south: 'South', east: 'East', north: 'North', west: 'West' };

/** The short name of a road: what fits on a button. */
export const shortName = (arm: Arm): string => arm.name.replace(/^The /, '');

/** The outings a plan takes, by name. None, if it stays on the ring all the way. */
export function outingsOf(layout: Layout, plan: readonly number[] | undefined): Arm[] {
  const legal = legalPlan(layout, plan);
  return layout.forks.flatMap((fork) => {
    const arm = fork.arms[legal[fork.sector] ?? 0];
    return arm === undefined || arm.route === 0 ? [] : [arm];
  });
}

/** What the Route button says under its name. */
export function routeLine(layout: Layout, stats: ShipStats, garage: Garage, shape: SeasonShape = FULL_SEASON): string {
  if (layout.forks.length === 0) return `forks after race ${shape.stageEnd[0]}`;
  if (stats.nav <= 0) return 'no nav · at random';
  const taken = outingsOf(layout, garage.plan);
  return taken.length === 0 ? 'the ring' : taken.map(shortName).join(' · ');
}

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------

function points(route: Route, from = 0, to = Infinity): string {
  const out: string[] = [];
  route.samples.forEach((sample, i) => {
    const along = route.cum[i] as number;
    if (along < from - 1.5 || along > to + 1.5) return;
    out.push(`${sample.pos.x.toFixed(1)},${(-sample.pos.y).toFixed(1)}`);
  });
  return out.join(' ');
}

/** The stretches of a road that are something, each in its colour. */
function bands(route: Route): string {
  return route.bands
    .map((band) => {
      const kind = stretchOf(band.properties);
      return kind === undefined
        ? ''
        : `<polyline class="band ${kind}" style="--b:${STRETCH_COLOUR[kind]}" points="${points(route, band.start, band.end)}"/>`;
    })
    .join('');
}

/** The circuit from above. `tap` is what a tap on a road is called: the route screen's roads are `arm`. */
export function mapHtml(layout: Layout, plan: readonly number[], lost: boolean, tap = 'arm'): string {
  const { min, max } = layout.track.bounds;
  const pad = 46;
  const view = `${(min.x - pad).toFixed(0)} ${(-max.y - pad).toFixed(0)} ${(max.x - min.x + pad * 2).toFixed(0)} ${(max.y - min.y + pad * 2).toFixed(0)}`;
  const forkOf = new Map(layout.forks.map((fork) => [fork.sector, fork]));

  const under: string[] = [];
  const over: string[] = [];
  const hits: string[] = [];
  layout.track.sectors.forEach((sector: Sector) => {
    const fork = forkOf.get(sector.index);
    sector.routes.forEach((route, index) => {
      const arm = fork?.arms[index];
      if (fork === undefined || arm === undefined) {
        over.push(`<polyline class="road on" style="--k:${RING_COLOUR}" points="${points(route)}"/>${bands(route)}`);
        return;
      }
      // A ship with no navigation has chosen nothing: every road is as likely as another.
      const chosen = !lost && (plan[sector.index] ?? 0) === index;
      const state = chosen ? 'on' : lost ? 'maybe' : 'open';
      const line = `<polyline class="road ${state}" style="--k:${colourOf(arm)}" points="${points(route)}"/>${bands(route)}`;
      (chosen ? over : under).push(line);
      if (!lost) {
        hits.push(
          `<polyline class="hit" data-do="${tap}" data-s="${sector.index}" data-r="${index}" points="${points(route)}"/>`,
        );
      }
    });
  });

  // The line, and which way round: an arrow down the south straight.
  const line = layout.track.samples[0];
  const start =
    line === undefined
      ? ''
      : `<line class="startline" x1="${line.pos.x}" y1="${-line.pos.y - 30}" x2="${line.pos.x}" y2="${-line.pos.y + 30}"/>
         <polygon class="arrow" points="${line.pos.x + 60},${-line.pos.y - 16} ${line.pos.x + 60},${-line.pos.y + 16} ${line.pos.x + 96},${-line.pos.y}"/>`;

  return `<svg viewBox="${view}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="The circuit from above">
    ${under.join('')}${over.join('')}${start}${hits.reverse().join('')}
  </svg>`;
}

// ---------------------------------------------------------------------------
// The cards
// ---------------------------------------------------------------------------

function numbers(reading: ArmReading, ring: boolean): string {
  const bits: string[] = [];
  if (!ring) {
    const s = reading.seconds;
    bits.push(
      Math.abs(s) < 0.05
        ? '<span class="n even">ring pace</span>'
        : `<span class="n ${s < 0 ? 'good' : 'bad'}">${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(1)}s a lap</span>`,
    );
  }
  if (reading.hull >= 0.5) bits.push(`<span class="n hull">−${Math.round(reading.hull)} hull</span>`);
  if (reading.mend >= 0.5) bits.push(`<span class="n good">mends ${Math.round(reading.mend)}</span>`);
  if (reading.pay > 0) bits.push(`<span class="n gold">+${reading.pay} credit a lap</span>`);
  if (reading.tight > 0) bits.push(`<span class="n">${reading.tight} tight</span>`);
  else if (!ring && reading.fork.arms[0] !== undefined && reading.arm.stretch === undefined) {
    bits.push('<span class="n good">no tight corners</span>');
  }
  if (reading.charge >= 0.5) bits.push(`<span class="n storm">+${Math.round(reading.charge)}s charge</span>`);
  return bits.join('');
}

function armCard(
  fork: Fork,
  arm: Arm,
  reading: ArmReading | undefined,
  chosen: boolean,
  lost: boolean,
  going: readonly { id: string; tag: string; colour: string }[] | undefined,
): string {
  const colour = colourOf(arm);
  const state = lost ? '<em class="maybe">At random</em>' : chosen ? '<em class="flying">Your way</em>' : '';
  // Measured only for a ship with the navigation to measure it.
  const read = reading === undefined ? '' : `<span class="nums">${numbers(reading, arm.route === 0)}</span>`;
  const rivals =
    going === undefined
      ? ''
      : `<span class="going">${
          going.length === 0
            ? '<i class="none">no rivals</i>'
            : going.map((g) => `<i style="--g:${g.colour}">${g.tag}</i>`).join('')
        }</span>`;
  const body = `<span class="ah"><b>${shortName(arm)}</b>${state}</span>
      <span class="what">${arm.what}</span>${read}${rivals}`;
  // Without navigation there is nothing to tap: the road is there, and it is not a choice.
  if (lost) return `<div class="arm maybe" style="--k:${colour}">${body}</div>`;
  return `<button class="arm ${chosen ? 'chosen' : ''}" style="--k:${colour}" data-do="arm" data-s="${fork.sector}" data-r="${arm.route}">${body}</button>`;
}

/** What the simulator has to say, and whether it is still about the ship and the route as they are. */
export interface SimState {
  readonly said: Rehearsal | undefined;
  readonly stale: boolean;
}

const nth = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** A rehearsal, in a line: where it finished each time, and what it cost. */
function simLine(sim: SimState): string {
  const said = sim.said;
  if (said === undefined) return '';
  const tally = new Map<number, number>();
  for (const place of said.places) tally.set(place, (tally.get(place) ?? 0) + 1);
  const spread = [...tally]
    .sort((a, b) => a[0] - b[0])
    .map(([place, times]) => `<i class="${place <= 3 ? 'top' : ''}">${nth(place)}<s>×${times}</s></i>`)
    .join('');
  const first = said.winners[0];
  const who = (id: string): string => (id === 'player' ? 'you' : lookOf(id).tag);
  const wins = said.winners.slice(0, 3).map((w) => `${who(w.id)} ${w.wins}`).join(' · ');
  return `<div class="simsaid ${sim.stale ? 'stale' : ''}">
      <b>${said.races} races</b>
      <span class="spread">${spread}</span>
      <span>average <b>${said.place.toFixed(1)}</b></span>
      <span>${said.behind < 0.05 ? 'level with the winner' : `${said.behind.toFixed(1)}s behind the winner`}</span>
      <span>${said.wrecks.toFixed(1)} wrecks · ${said.wide.toFixed(1)} wide a race</span>
      <span>${said.points.toFixed(1)} points${said.road > 0 ? ` · ${said.road.toFixed(1)} ${CREDIT} off the road` : ''}</span>
      ${first === undefined ? '' : `<span>wins: ${wins}</span>`}
      ${sim.stale ? '<em>your ship or route has changed since</em>' : ''}
    </div>`;
}

const SIDE_SAYS: Record<string, string> = { south: 'south straight', north: 'north straight', east: 'east end', west: 'west end' };
const GROWN_SAYS: Record<string, string> = { plain: 'longer', debris: 'a debris field', storm: 'an ion storm', well: 'a gravity well' };

/** What has been added to the ring so far, in a sentence. Nothing, before the first cut. */
export function grownLine(layout: Layout): string {
  if (layout.grown.length === 0) return '';
  const bits = layout.grown.map(
    (g) => `${SIDE_SAYS[g.side] ?? g.side} +${growthOf(g.side)}${g.effect === 'plain' ? '' : `, ${GROWN_SAYS[g.effect] ?? g.effect}`}`,
  );
  return `The ring has grown: ${bits.join('; ')}.`;
}

/** The route screen before a solo run: there is nothing to choose, so it says what is in the way. */
function soloHtml(strip: Strip, garage: Garage): string {
  const cards = strip.obstacles
    .map(
      (obstacle, i) => `<div class="arm maybe" style="--k:${obstacle === 'slalom' ? RING_COLOUR : STRETCH_COLOUR[obstacle]}">
        <span class="ah"><b>${i + 1} · ${OBSTACLE_NAME[obstacle]}</b></span><span class="what">${OBSTACLE_ASKS[obstacle]}</span></div>`,
    )
    .join('');
  return `<div class="routesheet">
    <header>
      <b>Solo run</b>
      <span class="say">Everybody flies the strip alone, against the clock: no tow, nobody to shoot and nobody shooting. No points — it pays ${SOLO_PRIZE.join(' / ')} ${CREDIT} to the fastest ${SOLO_PRIZE.length}. Nothing to choose: fit the ship for what is in the way.</span>
      <span class="cr">${CREDIT} ${garage.credits}</span>
      <button class="x" data-do="closeroute">Done</button>
    </header>
    <div class="solostrip">${cards}</div>
  </div>`;
}

export function routeHtml(
  layout: Layout,
  season: Season,
  garage: Garage,
  stats: ShipStats,
  sim: SimState = { said: undefined, stale: false },
  solo?: Strip,
): string {
  if (solo !== undefined) return soloHtml(solo, garage);
  const forked = layout.forks.length > 0;
  const fitted = garage.parts.map((owned) => partById(owned.id)).filter((part) => part.cls === 'nav');
  const benched = garage.bench.map((owned) => partById(owned.id)).filter((part) => part.cls === 'nav');
  const steers = stats.nav > 0;
  // Lost only once there is somewhere to be lost: on the ring alone there is one road.
  const lost = !steers && forked;
  const plan = legalPlan(layout, garage.plan);
  const readings = steers ? readArms(layout, stats, plan) : [];

  // Where everybody else is going, for a ship that listens in.
  const rivals = season.racers
    .filter((racer) => !racer.isPlayer && !racer.out)
    .map((racer) => {
      const look = lookOf(racer.id);
      return {
        id: racer.id,
        tag: look.tag,
        colour: cssOf(look.primary),
        plan: rivalPlan(season, racer, layout),
      };
    });
  const shown = steers && stats.scout;

  const side = (id: string): string => {
    const fork = layout.forks.find((f) => f.id === id);
    if (fork === undefined) {
      // A side with no fork this time is still a side: say so, where its cards would be.
      return forked ? `<section class="fork ${id} bare"><h3>${SIDE_NAME[id] ?? id}</h3><p>No fork here this stage.</p></section>` : '';
    }
    return `<section class="fork ${id}">
      <h3>${fork.name}</h3>
      <div class="arms">${fork.arms
        .map((arm) =>
          armCard(
            fork,
            arm,
            readings.find((r) => r.fork === fork && r.arm === arm),
            (plan[fork.sector] ?? 0) === arm.route,
            lost,
            shown
              ? rivals.filter((rival) => rival.plan !== undefined && (rival.plan[fork.sector] ?? 0) === arm.route)
              : undefined,
          ),
        )
        .join('')}</div>
    </section>`;
  };

  // What the season has dealt, and when it deals again.
  const shape = shapeOf(season);
  const stage = stageOf(season.round, shape);
  const nextCut = shape.stageEnd[stage];
  const again = nextCut === undefined ? 'The last deal of the season.' : `Dealt again after race ${nextCut}.`;
  const grows = !forked
    ? `Only the ring until race ${nextCut ?? shape.stageEnd[0]} is run. At the end of every stage the circuit is dealt forks: new roads, different each time.`
    : `${layout.forks.length} ${layout.forks.length === 1 ? 'fork' : 'forks'} this stage. ${again}`;
  const onBench = benched[0];
  // What the circuit is made of, which is what a ship is built for: it is said on this sheet and nowhere else.
  const made = `${layout.track.name}: ${Math.round(layout.makeup.straight * 100)}% straights, ${Math.round(layout.makeup.corner * 100)}% corners.`;
  // Before the first forks are dealt there is one road and nothing to choose: the ring has the sheet to
  // itself, and what is coming is said under it.
  const coming = `${grows} ${steers ? 'Your Nav part will let you choose your roads when it is.' : 'A ship with no Nav part fitted will take each fork at random.'}`;
  const says = lost
    ? `<b class="lost">No Nav part fitted: at every fork your ship takes a road at random — a different way each race.</b> ${
        onBench === undefined ? 'Buy a Nav part in the shop and fit it to choose.' : `Your ${onBench.name} is on the bench: fit it to choose.`
      }`
    : !forked
      ? made
      : `Tap a road to fly it. ${made}`;
  // What the season has done to the circuit: said on the map, where it can be seen.
  // (With no Nav part the bar has something more urgent to say, and the circuit's make-up goes here instead.)
  const mapSays = `${lost ? made : ''} ${forked ? grows : coming} ${grownLine(layout)}`.replace(/\s+/g, ' ').trim();

  const wandering = rivals.filter((rival) => rival.plan === undefined).length;
  const note =
    shown && forked && wandering > 0
      ? `<span class="navnote">${wandering} ${wandering === 1 ? 'rival has' : 'rivals have'} no Nav part: nobody knows where they will go.</span>`
      : '';
  // The simulator: the Race Uplink's other half. A race only — a pacing lap is won anyway.
  const simulate =
    stats.scout && season.pacing === 0
      ? `<button class="simbtn" data-do="simulate" ${garage.credits < SIM_COST ? 'disabled' : ''}><b>Simulate</b><em>${SIM_RACES} races · ${CREDIT} ${SIM_COST}</em></button>`
      : '';

  return `<div class="routesheet">
    <header>
      <b>Route</b>
      <span class="navlvl ${steers ? '' : 'none'}">${fitted.length === 0 ? 'No Nav part' : fitted.map((part) => part.name).join(' · ')}</span>
      <span class="say">${says}</span>
      ${note}
      ${simulate}
      <span class="cr">${CREDIT} ${garage.credits}</span>
      <button class="x" data-do="closeroute">Done</button>
    </header>
    ${simLine(sim)}
    <div class="routebody${forked ? '' : ' ring'}">
      ${side('west')}
      <div class="mid">
        ${side('north')}
        <div class="map">${mapHtml(layout, plan, lost)}${mapSays === '' ? '' : `<span class="mapsay">${mapSays}</span>`}</div>
        ${side('south')}
      </div>
      ${side('east')}
    </div>
  </div>`;
}
