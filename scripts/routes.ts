/**
 * What every split on every track trades, measured rather than guessed.
 *
 * S4 balanced every split on the clock because the clock was the only thing a
 * road could differ by. A road can now be thick, dark, dangerous or worth
 * money, so a split is a trade in three currencies at once — and the backlog's
 * question, "how much pocket is a wide line worth?", cannot be answered by
 * looking at one of them.
 *
 * So this flies whole heats. For each track and each sector that forks, the
 * reference builds fly the heat once down the golden path and once with that
 * one sector's road changed, over several seeds, and what comes back is the
 * difference: **ticks, damage taken and salvage earned, per heat.** A heat
 * rather than a lap because a heat is what is paid, damage taken on the first
 * lap is flown with on the second, and both laps start from rest.
 *
 * Every road is flown whether or not the build could read it. That is the
 * point of the table: what a dark split is worth is the reason to buy the
 * system that reads it.
 *
 *   npx tsx scripts/routes.ts                 the trade tables, every track
 *   npx tsx scripts/routes.ts --track halo    one track, by any part of its name
 *   npx tsx scripts/routes.ts --seeds 24      more seeds a cell (default 12)
 *   npx tsx scripts/routes.ts --md            as Markdown, for BACKLOG.md
 *   npx tsx scripts/routes.ts --worth         what a tick is worth, from whole seasons
 */

import {
  leavePit,
  startField,
  stepField,
  type Entrant,
  type FieldState,
} from '../src/sim/field';
import { seedFrom } from '../src/sim/rng';
import {
  applyCut,
  botShopper,
  entrantFor,
  heatConfig,
  newSeason,
  nextUp,
  payFor,
  racerById,
  resolveHeat,
  settleHeat,
  settlePacing,
  type Finish,
  type Season,
} from '../src/sim/season';
import { resolveBuild, type Fitted } from '../src/sim/ship';
import {
  TRACKS,
  describeRoute,
  effectOf,
  type Route,
  type Sector,
  type Track,
} from '../src/sim/track';
import {
  CONDITION_PER_DAMAGE,
  LAPS_PER_HEAT,
  NAV_FOR_REPLAN,
  POCKET_PER,
  TICK_HZ,
} from '../src/sim/tuning';

const fit = (componentId: string, level = 1): Fitted => ({
  uid: componentId,
  componentId,
  level,
});

/**
 * The ships the table is flown in. Three points on the road a season takes a
 * garage down, and the one build that reads a black hole.
 */
const BUILDS: ReadonlyArray<readonly [string, readonly Fitted[]]> = [
  // The opening budget spent well — the build a par is measured in.
  ['opening', [fit('balanced-engine'), fit('nav-system')]],
  // A phase in: everything a level deeper, and something to soak a hit.
  ['mid', [fit('balanced-engine', 2), fit('nav-system', 2), fit('general-shields')]],
  // The last phase: as fast as an engine gets, flown as well as a ship can be.
  ['late', [fit('balanced-engine', 3), fit('nav-system', 3), fit('general-shields', 2)]],
  // The build black holes discriminate in favour of.
  ['dark', [fit('dark-matter-engine', 2), fit('nav-system', 2), fit('collector-shield')]],
];

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? (args[at + 1] ?? '') : undefined;
};
const SEEDS = Array.from({ length: Number(flag('seeds') ?? 12) }, (_, i) => `route${i}`);
const wanted = flag('track')?.toLowerCase();
const markdown = flag('md') !== undefined;

/** What one heat cost and paid. */
interface Heat {
  readonly ticks: number;
  /** Everything that got past nothing: what the shields soaked plus what broke. */
  readonly damage: number;
  readonly salvage: number;
}

/**
 * One ship, alone, for a whole heat — through the field rather than the bare
 * race, so the track's own mines and holes are on the road, the pit stop
 * happens, and the second lap is flown with whatever the first one broke.
 */
function heat(
  track: Track,
  build: readonly Fitted[],
  routes: readonly number[],
  seed: string,
): Heat {
  const entrant: Entrant = {
    id: 'probe',
    name: 'probe',
    // Reads everything, so that no road is refused: what a split is worth to a
    // ship that cannot plan it is exactly what this table is for. The ship is
    // still *flown* by the navigation its build has — the race resolves its
    // stats from the build, tick by tick.
    stats: { ...resolveBuild(build), nav: NAV_FOR_REPLAN },
    build,
    isPlayer: false,
  };
  const orders = [{ routes }];
  const config = { track, laps: LAPS_PER_HEAT, seed: seedFrom(seed) };
  let field: FieldState = startField([entrant], orders, track);
  let damage = 0;

  for (let lap = 0; lap < config.laps; lap += 1) {
    for (let i = 0; i < 60_000 && field.phase === 'racing'; i += 1) {
      const before = field.ships[0]?.state;
      field = stepField(field, config);
      const after = field.ships[0]?.state;
      if (before === undefined || after === undefined) continue;
      damage += Math.max(0, before.shields - after.shields);
      after.condition.parts.forEach((now, part) => {
        const was = before.condition.parts[part] ?? now;
        if (now < was) damage += (was - now) / CONDITION_PER_DAMAGE;
      });
    }
    if (field.phase === 'pit') field = leavePit(field, orders, track);
  }
  const ship = field.ships[0];
  return {
    ticks: ship?.totalTicks ?? 0,
    damage,
    salvage: ship?.state.salvage ?? 0,
  };
}

function mean(track: Track, build: readonly Fitted[], routes: readonly number[]): Heat {
  const runs = SEEDS.map((seed) => heat(track, build, routes, seed));
  const over = (pick: (h: Heat) => number): number =>
    runs.reduce((sum, h) => sum + pick(h), 0) / runs.length;
  return {
    ticks: over((h) => h.ticks),
    damage: over((h) => h.damage),
    salvage: over((h) => h.salvage),
  };
}

/** What a road says about itself, in a few words. */
function saysOf(track: Track, sector: Sector, index: number): string {
  const route = sector.routes[index] as Route;
  const said: string[] = [];
  for (const band of route.bands) {
    const effect = effectOf(band.properties);
    const span = band.end - band.start;
    const env = band.properties.environment;
    if (env !== undefined && env !== 'open') said.push(`${env} ${span.toFixed(0)}u`);
    if ((band.properties.hazard ?? 0) > 0 && env !== 'debris') {
      said.push(`hazard ${effect.hazard}`);
    }
    if (effect.pocket > 0) {
      said.push(
        `pocket ${effect.pocket}×${span.toFixed(0)}u = ${((effect.pocket * span) / POCKET_PER).toFixed(0)}/lap`,
      );
    }
  }
  for (const fixture of track.fixtures) {
    if (fixture.sector === sector.index && fixture.route === index) {
      said.push(`${fixture.kind} ${fixture.power}`);
    }
  }
  return said.length === 0 ? 'open road' : said.join(', ');
}

const tightest = (bends: readonly { radius: number }[]): number =>
  bends.reduce((least, b) => Math.min(least, b.radius), Infinity);

const signed = (value: number, digits = 0): string =>
  `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`;

function tradeTable(track: Track): void {
  const main = track.sectors.map(() => 0);
  const base = BUILDS.map(([, build]) => mean(track, build, main));

  const head =
    `${track.name} — ${track.length.toFixed(0)} units · ${track.sectors.length} sectors · ` +
    `tightest r${tightest(track.bends)} · par ${track.par}`;

  if (markdown) {
    console.log(`\n**${head}**\n`);
    console.log(
      `| Road | Grade | Shape | What it says | ${BUILDS.map(([name]) => name).join(' | ')} |`,
    );
    console.log(`| --- | --- | --- | --- | ${BUILDS.map(() => '---').join(' | ')} |`);
    console.log(
      `| _the golden path, whole heat_ | | | | ` +
        base
          .map(
            (b) =>
              `${b.ticks.toFixed(0)}t · dmg ${b.damage.toFixed(0)} · ${b.salvage.toFixed(0)}cr`,
          )
          .join(' | ') +
        ' |',
    );
  } else {
    console.log(`\n${'═'.repeat(100)}\n${head}`);
    console.log(
      `  the golden path, a whole heat (${LAPS_PER_HEAT} laps):  ` +
        base
          .map(
            (b, i) =>
              `${BUILDS[i]?.[0]} ${b.ticks.toFixed(0)}t (${(b.ticks / TICK_HZ).toFixed(0)}s) ` +
              `dmg ${b.damage.toFixed(1)} sal ${b.salvage.toFixed(1)}`,
          )
          .join('  ·  '),
    );
  }

  for (const sector of track.sectors) {
    const mainRoad = sector.routes[0] as Route;
    if (!markdown) {
      console.log(
        `\n  sector ${sector.index + 1} · main ${mainRoad.length.toFixed(0)}u · ` +
          `tightest r${tightest(mainRoad.bends)} · ${saysOf(track, sector, 0)}`,
      );
    } else {
      console.log(
        `| S${sector.index + 1} main | clear | ${mainRoad.length.toFixed(0)}u · r${tightest(mainRoad.bends)} | ` +
          `${saysOf(track, sector, 0)} | ${BUILDS.map(() => '—').join(' | ')} |`,
      );
    }
    sector.routes.forEach((route, index) => {
      if (index === 0) return;
      const routes = main.map((_, s) => (s === sector.index ? index : 0));
      const cells = BUILDS.map(([, build], b) => {
        const flown = mean(track, build, routes);
        const was = base[b] as Heat;
        return {
          ticks: flown.ticks - was.ticks,
          damage: flown.damage - was.damage,
          salvage: flown.salvage - was.salvage,
        };
      });
      const shape = `${describeRoute(sector, route)} · r${tightest(route.bends)}`;
      if (markdown) {
        console.log(
          `| S${sector.index + 1} **${route.name}** | ${route.grade} | ${shape} | ` +
            `${saysOf(track, sector, index)} | ` +
            cells
              .map(
                (c) =>
                  `${signed(c.ticks)}t · ${signed(c.damage)} dmg · ${signed(c.salvage)}cr`,
              )
              .join(' | ') +
            ' |',
        );
        return;
      }
      console.log(
        `    ${route.name.padEnd(22)} ${route.grade.padEnd(5)} ${shape.padEnd(34)} ${saysOf(track, sector, index)}`,
      );
      console.log(
        '      ' +
          cells
            .map(
              (c, i) =>
                `${(BUILDS[i]?.[0] ?? '').padEnd(7)} ${signed(c.ticks).padStart(5)}t ` +
                `${signed(c.damage, 1).padStart(6)}dmg ${signed(c.salvage, 1).padStart(6)}cr`,
            )
            .join('   '),
      );
    });
  }
}

// ---------------------------------------------------------------------------
// What a tick is worth.
//
// A pocket pays credits and a detour costs ticks, and the two only meet at the
// finish: ticks become credits and points by changing a finishing order, or
// they become nothing at all. So the exchange rate is not a tuning constant —
// it is how tightly the field finishes, and that is measured here by playing
// whole seasons of rivals and asking, of every ship in every heat, what it
// would have been paid had it been t ticks slower.
// ---------------------------------------------------------------------------

/** A whole season of rivals, handing every group's finish to whoever is counting. */
function seasonOfBots(
  seed: number,
  onGroup: (phase: number, finish: readonly Finish[]) => void,
): void {
  let season: Season = newSeason(seed);
  const shopPlayer = (track: Track): void => {
    const me = racerById(season, 'player');
    if (me === undefined) return;
    const garage = botShopper(me, track, seed);
    season = {
      ...season,
      racers: season.racers.map((r) => (r.isPlayer ? { ...r, garage } : r)),
    };
  };
  for (let guard = 0; guard < 128; guard += 1) {
    const up = nextUp(season);
    if (up.kind === 'over') break;
    if (up.kind === 'cut') {
      season = applyCut(season);
      continue;
    }
    shopPlayer(up.track);
    if (up.kind === 'pacing') {
      season = settlePacing(season, up.track.par, up.track.par);
      continue;
    }
    const config = heatConfig(up.track, season.seed + season.phase * 7 + season.heat);
    const results = up.groups.map((group) =>
      resolveHeat(
        group.map((id) => entrantFor(racerById(season, id) as never)),
        config,
      ),
    );
    for (const finish of results) onGroup(season.phase, finish);
    season = settleHeat(season, results);
  }
}

/** What each ship of a finished group was paid: purse and points, by id. */
function paidTo(ticks: readonly number[]): { purse: number; points: number }[] {
  const order = ticks.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t);
  const winner = order[0]?.t ?? 0;
  const paid: { purse: number; points: number }[] = [];
  order.forEach((row, place) => {
    paid[row.i] = payFor(place + 1, row.t - winner);
  });
  return paid;
}

function worthTable(): void {
  const seasons = Number(flag('seasons') ?? 16);
  const LATER = [10, 20, 40, 80, 160, 320];
  const phases = new Map<
    number,
    { ships: number; heatTicks: number; gaps: number[]; purse: number[]; points: number[] }
  >();

  for (let s = 0; s < seasons; s += 1) {
    seasonOfBots(s * 101 + 13, (phase, finish) => {
      const row = phases.get(phase) ?? {
        ships: 0,
        heatTicks: 0,
        gaps: [],
        purse: LATER.map(() => 0),
        points: LATER.map(() => 0),
      };
      phases.set(phase, row);
      const ticks = finish.map((f) => f.ticks);
      const was = paidTo(ticks);
      for (let i = 1; i < ticks.length; i += 1) {
        row.gaps.push((ticks[i] as number) - (ticks[i - 1] as number));
      }
      ticks.forEach((own, ship) => {
        row.ships += 1;
        row.heatTicks += own;
        LATER.forEach((later, column) => {
          const now = paidTo(ticks.map((t, i) => (i === ship ? t + later : t)));
          row.purse[column] =
            (row.purse[column] ?? 0) + (was[ship]?.purse ?? 0) - (now[ship]?.purse ?? 0);
          row.points[column] =
            (row.points[column] ?? 0) + (was[ship]?.points ?? 0) - (now[ship]?.points ?? 0);
        });
      });
    });
  }

  console.log(
    `\n  What being later costs, on average over every ship of every heat of ${seasons} seasons of rivals.`,
  );
  console.log(
    '  A detour only costs anything when it changes a finishing order or a margin, so this is',
  );
  console.log('  how tightly the field finishes, read as an exchange rate.\n');
  console.log(
    '  phase   heat (ticks)   gap to next place (quartiles)   ' +
      LATER.map((t) => `+${t}t`.padStart(13)).join(''),
  );
  for (const [phase, row] of [...phases.entries()].sort((a, b) => a[0] - b[0])) {
    const gaps = [...row.gaps].sort((a, b) => a - b);
    const at = (q: number): number => gaps[Math.floor(q * (gaps.length - 1))] ?? 0;
    console.log(
      `  ${String(phase + 1).padEnd(7)} ${(row.heatTicks / row.ships).toFixed(0).padStart(8)}       ` +
        `${`${at(0.25)} / ${at(0.5)} / ${at(0.75)}`.padEnd(28)}   ` +
        LATER.map(
          (_, c) =>
            `${((row.purse[c] ?? 0) / row.ships).toFixed(1)}cr ${((row.points[c] ?? 0) / row.ships).toFixed(2)}pt`.padStart(
              13,
            ),
        ).join(''),
    );
  }
  console.log('');
}

if (flag('worth') !== undefined) {
  worthTable();
} else {
  for (const track of TRACKS) {
    if (wanted !== undefined && !track.name.toLowerCase().includes(wanted)) continue;
    tradeTable(track);
  }
  console.log('');
}
