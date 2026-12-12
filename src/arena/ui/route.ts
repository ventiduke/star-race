// The route screen: the circuit from above, and a card for every way round it.
//
// Each end of the circuit can be flown three ways, and this is where one is
// chosen. The map shows where every road goes; the cards say what each is,
// and — to a ship with the navigation to read them — what it would do for the
// ship in the garage right now, and who else is going that way.
//
// What is shown depends on the navigation system, because that is what one is
// for. With none: the charted roads, in words. With the first: the dim road
// too, and every arm measured for this ship. With the second: every road, and
// where each rival means to go.

import { cssOf, lookOf } from '../../render3d/livery';
import type { Route, Sector } from '../../sim/track';
import type { ShipStats } from '../sim/build';
import { legalPlan, type Arm, type Fork, type Layout } from '../sim/circuit';
import { garageStats, navPrice, type Garage } from '../sim/garage';
import { bestPlan, readArms, type ArmReading } from '../sim/route';
import type { Season } from '../sim/season';
import { CREDIT } from './icons';

/** A road's colour on the map and on its card. The ring is plain; an arm is its own. */
const ARM_COLOUR: Record<string, string> = {
  'The Long Bow': '#5fe08f',
  'The Sling': '#ff7ad9',
  'The Breakers': '#ff9a52',
  'The Ion Lane': '#b48cff',
};
const RING_COLOUR = '#9fd4e8';
const SPARE = ['#5fe08f', '#ff7ad9', '#ff9a52', '#b48cff'];

export const colourOf = (arm: Arm): string =>
  arm.route === 0 ? RING_COLOUR : (ARM_COLOUR[arm.name] ?? SPARE[arm.route % SPARE.length] ?? RING_COLOUR);

const NUMERAL = ['', 'I', 'II', 'III'];
export const navName = (nav: number): string => (nav <= 0 ? 'No nav' : `Nav ${NUMERAL[nav] ?? nav}`);

/** The short name of a road: what fits on a button. */
export const shortName = (arm: Arm): string => arm.name.replace(/^The /, '');

/** The names of the roads a plan takes, fork by fork. */
export function planNames(layout: Layout, garage: Garage): string[] {
  const plan = legalPlan(layout, garage.plan, garage.nav);
  return layout.forks.map((fork) => shortName(fork.arms[plan[fork.sector] ?? 0] ?? (fork.arms[0] as Arm)));
}

/** What buying the next system would open, and what it would show. */
function nextNav(layout: Layout, nav: number): string {
  const opened = layout.forks
    .flatMap((fork) => fork.arms)
    .filter((arm) => arm.nav === nav + 1)
    .map((arm) => arm.name);
  const opens = opened.length === 0 ? '' : `Opens ${opened.join(' and ')}. `;
  return nav === 0
    ? `${opens}Measures every road for the ship you have.`
    : `${opens}Shows which way every rival is going.`;
}

const HAVE = [
  'No system: you can plan the charted roads, from what is written on them.',
  'Every road is measured for your ship. One is still uncharted.',
  'Every road is open and measured, and you can see where the rivals are going.',
];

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

const BAND_CLASS: Record<string, string> = { debris: 'debris', nebula: 'storm' };

/** The stretches of a road that are something: rock, storm, or a well. */
function bands(route: Route): string {
  return route.bands
    .map((band) => {
      const kind =
        BAND_CLASS[band.properties.environment ?? ''] ?? ((band.properties.pocket ?? 0) > 0 ? 'well' : '');
      return kind === '' ? '' : `<polyline class="band ${kind}" points="${points(route, band.start, band.end)}"/>`;
    })
    .join('');
}

function mapHtml(layout: Layout, plan: readonly number[], nav: number): string {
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
        // A stretch with one road: it is simply the circuit.
        over.push(`<polyline class="road on" style="--k:${RING_COLOUR}" points="${points(route)}"/>${bands(route)}`);
        return;
      }
      const chosen = (plan[sector.index] ?? 0) === index;
      // One grade past the system it is a rumour; further than that it is not on the map.
      if (arm.nav > nav + 1) return;
      const state = arm.nav > nav ? 'shut' : chosen ? 'on' : 'open';
      const line = `<polyline class="road ${state}" style="--k:${colourOf(arm)}" points="${points(route)}"/>${arm.nav > nav ? '' : bands(route)}`;
      (chosen ? over : under).push(line);
      if (arm.nav <= nav) {
        hits.push(
          `<polyline class="hit" data-do="arm" data-s="${sector.index}" data-r="${index}" points="${points(route)}"/>`,
        );
      }
    });
  });

  // The line, and which way round: an arrow down the front straight.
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
  bits.push(
    reading.tight > 0
      ? `<span class="n">${reading.tight} tight ${reading.tight === 1 ? 'corner' : 'corners'}</span>`
      : '<span class="n good">no tight corners</span>',
  );
  if (reading.charge >= 0.5) bits.push(`<span class="n storm">+${Math.round(reading.charge)}s charge</span>`);
  return bits.join('');
}

function armCard(
  fork: Fork,
  arm: Arm,
  reading: ArmReading | undefined,
  chosen: boolean,
  nav: number,
  going: readonly { id: string; tag: string; colour: string }[],
): string {
  const colour = colourOf(arm);
  if (arm.nav > nav + 1) {
    return `<div class="arm dark" style="--k:var(--dim)">
      <span class="ah"><i class="sw"></i><b>Uncharted</b><em class="lock">${navName(arm.nav)}</em></span>
      <span class="what">A road nobody without a better system can read.</span>
    </div>`;
  }
  const open = arm.nav <= nav;
  const state = !open
    ? `<em class="lock">Needs ${navName(arm.nav)}</em>`
    : chosen
      ? '<em class="flying">Your way</em>'
      : '';
  const read =
    !open || reading === undefined
      ? ''
      : nav >= 1
        ? `<span class="nums">${numbers(reading, arm.route === 0)}</span>`
        : '';
  const rivals =
    nav >= 2 && open
      ? `<span class="going">${
          going.length === 0
            ? '<i class="none">no rivals</i>'
            : going.map((g) => `<i style="--g:${g.colour}">${g.tag}</i>`).join('')
        }</span>`
      : '';
  const body = `<span class="ah"><i class="sw"></i><b>${arm.name}</b>${state}</span>
      <span class="what">${arm.what}</span>${read}${rivals}`;
  return open
    ? `<button class="arm ${chosen ? 'chosen' : ''}" style="--k:${colour}" data-do="arm" data-s="${fork.sector}" data-r="${arm.route}">${body}</button>`
    : `<div class="arm shut" style="--k:${colour}">${body}</div>`;
}

export function routeHtml(layout: Layout, season: Season, garage: Garage, stats: ShipStats): string {
  const nav = garage.nav;
  const plan = legalPlan(layout, garage.plan, nav);
  const readings = readArms(layout, stats, plan, nav);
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
        plan: bestPlan(layout, garageStats(racer.garage), racer.garage.nav),
      };
    });

  const column = (fork: Fork): string =>
    `<section class="fork">
      <h3>${fork.name}</h3>
      ${fork.arms
        .map((arm) =>
          armCard(
            fork,
            arm,
            readings.find((r) => r.fork === fork && r.arm === arm),
            (plan[fork.sector] ?? 0) === arm.route,
            nav,
            rivals.filter((rival) => (rival.plan[fork.sector] ?? 0) === arm.route),
          ),
        )
        .join('')}
    </section>`;

  // West on the left and east on the right, as they are on the map between them.
  const forks = [...layout.forks].sort((a, b) => {
    const x = (fork: Fork): number =>
      layout.track.sectors[fork.sector]?.routes[0]?.samples.reduce((sum, s) => sum + s.pos.x, 0) ?? 0;
    const n = (fork: Fork): number => layout.track.sectors[fork.sector]?.routes[0]?.samples.length ?? 1;
    return x(a) / n(a) - x(b) / n(b);
  });
  const half = Math.ceil(forks.length / 2);

  const upgrade =
    price === undefined
      ? ''
      : `<button class="navbuy" data-do="buynav" ${price > garage.credits ? 'disabled' : ''}>
          <b>${navName(nav + 1)} system · ${CREDIT} ${price}</b><em>${nextNav(layout, nav)}</em>
        </button>`;

  return `<div class="routesheet">
    <header>
      <b>Route</b>
      <span class="navlvl">${navName(nav)}</span>
      <span class="say">Each end of the circuit can be flown three ways. Tap a road to fly it; it is flown every lap.</span>
      <span class="cr">${CREDIT} ${garage.credits}</span>
      <button class="x" data-do="closeroute">Done</button>
    </header>
    <div class="routebody">
      <div class="forks">${forks.slice(0, half).map(column).join('')}</div>
      <div class="mid">
        <div class="map">${mapHtml(layout, plan, nav)}</div>
        <div class="key"><span class="k debris">debris · costs hull</span><span class="k storm">ion storm · charges abilities</span><span class="k well">gravity well · holds the turn</span></div>
        <div class="navbox">
          <p>${HAVE[Math.min(nav, HAVE.length - 1)]}</p>
          ${upgrade}
        </div>
      </div>
      <div class="forks">${forks.slice(half).map(column).join('')}</div>
    </div>
  </div>`;
}
