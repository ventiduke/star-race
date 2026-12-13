// The route screen: the circuit from above, and a card for every road on it.
//
// The circuit has four sides — north, south, east, west — and each has the
// ring through it and, as the season goes on, outings off it. This is where a
// way round is chosen: the map in the middle, and each side's roads on the
// side of the map they are on.
//
// What can be done here depends on the ship's navigation, because that is
// what navigation is for. With none, nothing: the ship takes a road at random
// at every fork, and this screen can only say so. The first step lets the
// racer choose, and measures every road for the ship in the garage. The
// second opens the outings a cut early. The third makes every outing give
// more, and shows where each rival means to go.

import { cssOf, lookOf } from '../../render3d/livery';
import type { Route, Sector } from '../../sim/track';
import type { ShipStats } from '../sim/build';
import { legalPlan, stretchOf, type Arm, type Fork, type Layout, type Stretch } from '../sim/circuit';
import { navPrice, type Garage } from '../sim/garage';
import { readArms, type ArmReading } from '../sim/route';
import { keenOf, reachOf, rivalPlan, stagesOpen, wanders, type Season } from '../sim/season';
import { CUT_AFTER, NAV_KEEN, NAV_OPENS } from '../sim/tuning';
import { CREDIT } from './icons';

/** A road's colour on the map and on its card. The ring is plain; an outing is its own. */
const ARM_COLOUR: Record<string, string> = {
  'The Long Bow': '#b6e86a',
  'The Sling': '#ff7ad9',
  'The Breakers': '#ff9a52',
  'The Ion Lane': '#b48cff',
  'The Pit Lane': '#5fe08f',
  'The Salvage Lane': '#f5c542',
};
const RING_COLOUR = '#9fd4e8';
const SPARE = ['#b6e86a', '#ff7ad9', '#ff9a52', '#b48cff'];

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

export const colourOf = (arm: Arm): string =>
  arm.route === 0 ? RING_COLOUR : (ARM_COLOUR[arm.name] ?? SPARE[arm.route % SPARE.length] ?? RING_COLOUR);

const NUMERAL = ['', 'I', 'II', 'III'];
export const navName = (nav: number): string => (nav <= 0 ? 'No nav' : `Nav ${NUMERAL[nav] ?? nav}`);
const ORDINAL = ['', 'first', 'second', 'third'];

/** The short name of a road: what fits on a button. */
export const shortName = (arm: Arm): string => arm.name.replace(/^The /, '');

/** The outings a plan takes, by name. None, if it stays on the ring all the way. */
export function outingsOf(layout: Layout, plan: readonly number[] | undefined, reach: number): Arm[] {
  const legal = legalPlan(layout, plan, reach);
  return layout.forks.flatMap((fork) => {
    const arm = fork.arms[legal[fork.sector] ?? 0];
    return arm === undefined || arm.route === 0 ? [] : [arm];
  });
}

/** What the Route button says under its name. */
export function routeLine(layout: Layout, garage: Garage, round: number): string {
  const reach = reachOf(garage, round);
  if (reach <= 0) return `opens after race ${CUT_AFTER[0]}`;
  if (wanders(garage)) return 'no nav · at random';
  const taken = outingsOf(layout, garage.plan, reach);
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

function mapHtml(layout: Layout, plan: readonly number[], reach: number, lost: boolean): string {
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
      // A ship with no navigation has chosen nothing: every open road is as likely as another.
      const chosen = !lost && (plan[sector.index] ?? 0) === index;
      const open = arm.stage <= reach;
      const state = !open ? 'shut' : chosen ? 'on' : lost ? 'maybe' : 'open';
      const line = `<polyline class="road ${state}" style="--k:${colourOf(arm)}" points="${points(route)}"/>${open ? bands(route) : ''}`;
      (chosen ? over : under).push(line);
      if (open && !lost) {
        hits.push(
          `<polyline class="hit" data-do="arm" data-s="${sector.index}" data-r="${index}" points="${points(route)}"/>`,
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
  nav: number,
  opened: number,
  going: readonly { id: string; tag: string; colour: string }[],
): string {
  const colour = colourOf(arm);
  const early = nav >= NAV_OPENS ? 1 : 0;
  const open = arm.stage <= opened + early;
  const lost = nav <= 0 && opened > 0;
  // When it opens for this ship: the second step of navigation is a cut's head start.
  const cut = Math.max(1, arm.stage - early);
  const state = !open
    ? `<em class="lock">After cut ${cut}</em>`
    : lost
      ? '<em class="maybe">At random</em>'
      : chosen
        ? '<em class="flying">Your way</em>'
        : '';
  const sooner =
    !open && early === 0 && arm.stage <= opened + 1
      ? `<span class="sooner">${navName(NAV_OPENS)} opens it now</span>`
      : '';
  const read = open && reading !== undefined && nav >= 1 ? `<span class="nums">${numbers(reading, arm.route === 0)}</span>` : '';
  const rivals =
    nav >= NAV_KEEN && open
      ? `<span class="going">${
          going.length === 0
            ? '<i class="none">no rivals</i>'
            : going.map((g) => `<i style="--g:${g.colour}">${g.tag}</i>`).join('')
        }</span>`
      : '';
  const body = `<span class="ah"><b>${shortName(arm)}</b>${state}</span>
      <span class="what">${arm.what}</span>${sooner}${read}${rivals}`;
  if (!open) return `<div class="arm shut" style="--k:${colour}">${body}</div>`;
  // Without navigation there is nothing to tap: the road is there, and it is not a choice.
  if (lost) return `<div class="arm maybe" style="--k:${colour}">${body}</div>`;
  return `<button class="arm ${chosen ? 'chosen' : ''}" style="--k:${colour}" data-do="arm" data-s="${fork.sector}" data-r="${arm.route}">${body}</button>`;
}

export function routeHtml(layout: Layout, season: Season, garage: Garage, stats: ShipStats): string {
  const nav = garage.nav;
  const opened = stagesOpen(season.round);
  const reach = reachOf(garage, season.round);
  // Lost only once there is somewhere to be lost: on the ring alone there is one road.
  const lost = wanders(garage) && reach > 0;
  const plan = legalPlan(layout, garage.plan, reach);
  const readings = readArms(layout, stats, plan, reach, keenOf(garage));
  const price = navPrice(garage);

  // Where everybody else is going, for a system good enough to know.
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

  const side = (id: string): string => {
    const fork = layout.forks.find((f) => f.id === id);
    if (fork === undefined) return '';
    return `<section class="fork ${id}">
      <h3>${fork.name}</h3>
      <div class="arms">${fork.arms
        .map((arm) =>
          armCard(
            fork,
            arm,
            readings.find((r) => r.fork === fork && r.arm === arm),
            (plan[fork.sector] ?? 0) === arm.route,
            nav,
            opened,
            rivals.filter((rival) => rival.plan !== undefined && (rival.plan[fork.sector] ?? 0) === arm.route),
          ),
        )
        .join('')}</div>
    </section>`;
  };

  // What the season has opened, and what comes next.
  const total = Math.max(0, ...layout.forks.flatMap((fork) => fork.arms.map((arm) => arm.stage)));
  const nextCut = CUT_AFTER[opened];
  const grows =
    opened >= total
      ? 'Every road is open.'
      : opened === 0
        ? `Only the ring until race ${nextCut} is run. Then the circuit grows after every cut.`
        : `The circuit grew at the ${ORDINAL[opened] ?? ''} cut, and grows again after race ${nextCut}.`;
  const says = lost
    ? `<b class="lost">No navigation: at every fork your ship takes a road at random — a different way each race.</b> ${navName(1)} lets you choose.`
    : wanders(garage)
      ? `${grows} Without navigation a ship takes a road at random when it does.`
      : `${grows} Tap a road to fly it.`;

  // What the next step would do, in the order the steps do it: choose, open, enhance.
  const early = nav >= NAV_OPENS ? 1 : 0;
  const opens = layout.forks
    .flatMap((fork) => fork.arms)
    .filter((arm) => arm.stage === opened + early + 1)
    .map(shortName);
  const wandering = rivals.filter((rival) => rival.plan === undefined).length;
  const NEXT = [
    'Choose your roads, and see each measured for your ship',
    `Opens the outings a cut early${opens.length === 0 ? '' : `: ${opens.join(', ')} now`}`,
    'Every outing gives more — double salvage, half again the repairs and charge — and shows where rivals go',
  ];
  const upgrade =
    price === undefined
      ? nav >= NAV_KEEN && wandering > 0
        ? `<span class="navnote">${wandering} ${wandering === 1 ? 'rival has' : 'rivals have'} no navigation: nobody knows where they will go.</span>`
        : ''
      : `<button class="navbuy ${lost ? 'urge' : ''}" data-do="buynav" ${price > garage.credits ? 'disabled' : ''}>
          <b>${navName(nav + 1)} · ${CREDIT} ${price}</b>
          <em>${NEXT[Math.min(nav, NEXT.length - 1)]}</em>
        </button>`;

  return `<div class="routesheet">
    <header>
      <b>Route</b>
      <span class="navlvl">${navName(nav)}</span>
      <span class="say">${says}</span>
      ${upgrade}
      <span class="cr">${CREDIT} ${garage.credits}</span>
      <button class="x" data-do="closeroute">Done</button>
    </header>
    <div class="routebody">
      ${side('west')}
      <div class="mid">
        ${side('north')}
        <div class="map">${mapHtml(layout, plan, reach, lost)}</div>
        ${side('south')}
      </div>
      ${side('east')}
    </div>
  </div>`;
}
