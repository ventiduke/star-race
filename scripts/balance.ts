// The season-level balance harness.
//
// Everything in this game has been measured on the clock over a single heat:
// how many ticks a part gains you, against a rival built the same way. That is
// the wrong unit and it has been the wrong unit since S5. **A season pays by
// place and the cut is on points.** A part that wins races while losing time is
// a good part and a heat-clock measurement calls it bad; a part that gains ten
// ticks and never changes a finishing order is a bad part and the same
// measurement calls it good.
//
// So this runs whole seasons. A **policy** is a way of spending credits — the
// thing the player actually decides — and what comes back is how often each one
// survives the cuts and wins the season, against rivals shopping as they always
// have. Nothing here is in `src/`: it is a measuring instrument, it imports the
// simulation and never changes it.
//
//   npm run balance                  every policy, 24 seasons each
//   npm run balance -- --seasons 60  more of them
//   npm run balance -- --only armed,engines
//   npm run balance -- --jobs 1      on one core; it spreads over four by default

import {
  buy,
  buyProgress,
  buyResearch,
  fit,
  newGarage,
  progressPrice,
  researchNeeded,
  researched,
  slotsFree,
  upgrade,
  type Garage,
} from '../src/sim/garage';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { COMPONENTS } from '../src/sim/ship';
import {
  applyCut,
  botShopper,
  cutSize,
  entrantFor,
  groupsFor,
  heatConfig,
  newSeason,
  nextUp,
  pacingPay,
  playerIsOut,
  racerById,
  resolveHeat,
  settleHeat,
  settlePacing,
  table,
  trackAt,
  type Racer,
  type Season,
  type Shopper,
} from '../src/sim/season';
import { makeRng } from '../src/sim/rng';
import type { Track } from '../src/sim/track';
import { HEATS_PER_PHASE, PHASES, ROSTER } from '../src/sim/tuning';

/**
 * How a player spends. A policy is a **build they are shopping toward** — a
 * short list of parts and the level they want each at — because that is what a
 * player actually holds in their head. It buys toward that list, deepens it, and
 * when the build is finished it stops and banks, since credits held earn
 * interest and spending to zero is not automatically right.
 *
 * Deliberately *not* how the first version of this worked. That one bought the
 * first affordable thing on a list every heat, and since slots grow by one per
 * finish, every policy ended the season with eleven balanced engines bolted on
 * and the differences between them washed out. That is a real dynamic and it is
 * measured below as `engine-spam` — but it is the thing being tested, not the
 * way to test it.
 */
interface Want {
  readonly id: string;
  /** The level to take it to. */
  readonly level: number;
}

interface Policy {
  readonly name: string;
  readonly note: string;
  readonly want: readonly Want[];
  /** Fill every spare slot with this, the way a player with credits to burn would. */
  readonly filler?: string;
}

/** Shop one step toward the build this policy wants, then hold. */
function shopToward(garage: Garage, policy: Policy): Garage {
  let next = garage;

  for (const want of policy.want) {
    // Owned? Deepen it toward the level wanted. Not owned? Buy and fit it.
    const at = next.fitted.findIndex((item) => item.componentId === want.id);
    if (at < 0) {
      const before = next;
      next = buy(next, want.id);
      if (next === before) continue;
      const fitted = fit(next, next.shelf.length - 1);
      // Bought but would not go on — a second engine, now that a ship carries
      // one. Put the credits back and move down the list. Leaving it on the
      // shelf meant buying the same unfittable part again every heat, which
      // emptied a policy's purse into nothing and read as the policy being
      // bad: `handling` finished a season on two parts and won 0 of 72.
      // Fourth time this file has turned a change it did not know about into a
      // table that looked like a result.
      next = fitted === next ? before : fitted;
      continue;
    }
    // Deepening is copies now, not credits: a level is bought by breaking
    // spares of the same component down, two for the second and four for the
    // third. A policy that kept paying at the counter would simply never reach
    // level 2, so this is not a harness embellishment — it is the only route.
    for (let step = 0; step < 3; step += 1) {
      const item = next.fitted[at];
      if (item === undefined || item.level >= want.level) break;
      const need = researchNeeded(item.level);
      if (need === undefined) break;
      let bought = next;
      for (let n = 0; n < need; n += 1) {
        if (researched(bought, want.id, item.level)) break;
        const before = bought;
        bought = buyResearch(bought, want.id);
        if (bought === before) break;
      }
      const up = upgrade(bought, at);
      // Could not afford the copies: keep the research banked and stop here.
      if (up === bought) {
        next = bought;
        break;
      }
      next = up;
    }
  }

  if (policy.filler !== undefined) {
    for (let n = 0; n < 4 && slotsFree(next) > 0; n += 1) {
      const before = next;
      next = buy(next, policy.filler);
      if (next === before) break;
      const fitted = fit(next, next.shelf.length - 1);
      // The ship carries one engine, so a filler engine now simply will not go
      // on. Buying more of them would be burning credits into a shelf nobody
      // can use, which is a measurement of nothing.
      if (fitted === next) {
        next = before;
        break;
      }
      next = fitted;
    }
  }

  // Credits with nowhere to go buy room instead. Not a policy's idea — every
  // policy does it — because it is the move the shop now offers when a build is
  // out of slots, and a harness where nobody takes it measures a world where
  // credits pile up unspent. That is the third time this file has had to learn
  // that a policy which has stopped spending is not a policy spending
  // differently: engine-spam ended a season on 473 credits it could not use.
  for (let n = 0; n < 6 && slotsFree(next) <= 0 && next.credits >= progressPrice(next); n += 1) {
    const before = next;
    next = buyProgress(next);
    if (next === before) break;
  }
  return next;
}

/**
 * Every policy is a **whole ship**, not a core and a pile of unspent credits.
 * The first version gave each one three parts; they finished shopping by the
 * third heat and banked three hundred credits while the degenerate build kept
 * buying, so the measurement was reading "stopped shopping" and calling it
 * "spent differently". A policy's list now runs longer than the season can pay
 * for, so credits are the constraint for all of them and what differs is the
 * order they are spent in — which is the decision the game is actually asking
 * about.
 */
const POLICIES: readonly Policy[] = [
  {
    name: 'engines',
    note: 'depth: the generalist engine first, and a plain ship round it',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-engineers', level: 3 },
      { id: 'general-shields', level: 3 },
      { id: 'vector-thrusters', level: 3 },
    ],
  },
  {
    name: 'engine-spam',
    note: 'the degenerate one: a cheap engine in every slot the season hands you',
    want: [{ id: 'balanced-engine', level: 3 }],
    filler: 'balanced-engine',
  },
  {
    name: 'speed',
    note: 'thrust at the cost of grip, flown hard, with thrusters to catch it',
    want: [
      { id: 'speed-engine', level: 3 },
      { id: 'crew-mercenaries', level: 3 },
      { id: 'vector-thrusters', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'handling',
    note: 'grip, and a burner behind dampeners for the straights it lacks',
    want: [
      { id: 'handling-engine', level: 3 },
      { id: 'crew-engineers', level: 3 },
      { id: 'afterburner', level: 3 },
      { id: 'inertia-dampeners', level: 3 },
    ],
  },
  {
    name: 'armed',
    note: 'an engine, a missile rack and the crew that works it',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-mercenaries', level: 3 },
      { id: 'missile-rack', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'mines',
    note: 'an engine and mines, laid before the heat',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-mercenaries', level: 3 },
      { id: 'gravity-mine', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'tractor',
    note: 'the tether: hold the ship ahead back and be towed by it',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-mercenaries', level: 3 },
      { id: 'tractor-beam', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'collector',
    note: 'salvage: a collector shield, and rivals to be shot at by',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-engineers', level: 3 },
      { id: 'collector-shield', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'nav',
    note: 'the route: a navigation system first, and androids to read it',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'nav-system', level: 3 },
      { id: 'crew-androids', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'shields',
    note: 'survive everything: deep shields and a crew that rebuilds',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-nanites', level: 3 },
      { id: 'general-shields', level: 3 },
      { id: 'inertia-dampeners', level: 3 },
    ],
  },
  {
    name: 'dark',
    note: 'black holes: the engine that reads them and a collector to gather',
    want: [
      { id: 'dark-matter-engine', level: 3 },
      { id: 'crew-engineers', level: 3 },
      { id: 'collector-shield', level: 3 },
      { id: 'vector-thrusters', level: 3 },
    ],
  },
  {
    name: 'pilot',
    note: 'the crew before the ship: the best pilots there are, taken deep first',
    want: [
      { id: 'crew-androids', level: 3 },
      { id: 'balanced-engine', level: 3 },
      { id: 'general-shields', level: 3 },
      { id: 'vector-thrusters', level: 3 },
    ],
  },
  {
    name: 'thrusters',
    note: 'the cheap ship: a plain engine, and what it saves spent on thrusters and a fourth part',
    want: [
      { id: 'standard-engine', level: 3 },
      { id: 'crew-engineers', level: 3 },
      { id: 'vector-thrusters', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'overdrive',
    note: 'burn the drive and rebuild it in flight: a burner, nanites and dampeners',
    want: [
      { id: 'speed-engine', level: 3 },
      { id: 'crew-nanites', level: 3 },
      { id: 'afterburner', level: 3 },
      { id: 'inertia-dampeners', level: 3 },
    ],
  },
  {
    name: 'dampened',
    note: 'a hard-flying crew kept fresh: mercenaries behind deep dampeners',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-mercenaries', level: 3 },
      { id: 'inertia-dampeners', level: 3 },
      { id: 'vector-thrusters', level: 3 },
    ],
  },
  {
    name: 'deflector',
    note: 'turn it back on them: a deflector over a plain shield to keep it up',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-engineers', level: 3 },
      { id: 'deflector-shields', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'autopilot',
    note: 'nobody flies it: scientists for the prices, and the best system to do the flying',
    want: [
      { id: 'balanced-engine', level: 3 },
      { id: 'nav-system', level: 3 },
      { id: 'crew-scientists', level: 3 },
      { id: 'general-shields', level: 3 },
    ],
  },
  {
    name: 'wide',
    note: 'room instead of depth: nanites for cheap slots, and level two of everything first',
    want: [
      { id: 'balanced-engine', level: 2 },
      { id: 'crew-nanites', level: 2 },
      { id: 'vector-thrusters', level: 2 },
      { id: 'general-shields', level: 2 },
      { id: 'inertia-dampeners', level: 2 },
      { id: 'afterburner', level: 2 },
      { id: 'nav-system', level: 2 },
      { id: 'balanced-engine', level: 3 },
      { id: 'crew-nanites', level: 3 },
      { id: 'vector-thrusters', level: 3 },
      { id: 'afterburner', level: 3 },
    ],
  },
  {
    name: 'bot',
    note: 'the control: a rival, shopping as rivals do',
    want: [],
  },
];

/** What one season did to one policy. */
interface Run {
  readonly won: boolean;
  readonly cutsSurvived: number;
  readonly points: number;
  readonly place: number;
  readonly credits: number;
  readonly build: string;
  /** The components it ended the season flying, for the census of winners. */
  readonly parts: readonly string[];
  /** Every heat it raced: the track, and where it came. */
  readonly heats: readonly { readonly track: string; readonly place: number }[];
}

const shopperFor =
  (policy: Policy): Shopper =>
  (racer, track, s) =>
    policy.name === 'bot' ? botShopper(racer, track, s) : shopToward(racer.garage, policy);

/**
 * One season. The player follows `policy`; every rival follows one of
 * `against`, dealt round the roster. When `against` is empty the rivals are
 * bots, which is the old measurement and a weaker one — a coherent build beats
 * a bot at almost anything, so a field of bots says only that the player
 * shopped on purpose.
 */
function playSeason(
  policy: Policy,
  seed: number,
  against: readonly Policy[] = [],
): Run {
  let season: Season = newSeason(seed);
  let cutsSurvived = 0;

  // Deal the rivals their policies, offset by the seed so the same policy is
  // not always in the same seat.
  const dealt = new Map<string, Policy>();
  season.racers.forEach((racer, i) => {
    if (racer.isPlayer || against.length === 0) return;
    dealt.set(racer.id, against[(i + seed) % against.length] as Policy);
  });
  const shop: Shopper = (racer, track, s) => {
    const theirs = dealt.get(racer.id);
    return theirs === undefined
      ? botShopper(racer, track, s)
      : shopperFor(theirs)(racer, track, s);
  };

  const shopPlayer = (track: Track): void => {
    const me = racerById(season, 'player');
    if (me === undefined) return;
    const after =
      policy.name === 'bot'
        ? botShopper(me, track, seed)
        : shopToward(me.garage, policy);
    season = {
      ...season,
      racers: season.racers.map((r) => (r.isPlayer ? { ...r, garage: after } : r)),
    };
  };

  for (let guard = 0; guard < 128; guard += 1) {
    const up = nextUp(season);
    if (up.kind === 'over') break;
    if (up.kind === 'cut') {
      season = applyCut(season);
      if (!playerIsOut(season)) cutsSurvived += 1;
      continue;
    }
    if (up.kind === 'pacing') {
      shopPlayer(up.track);
      // Flown, not assumed. It used to be `par * 1.06` — "a competent lap, not
      // a heroic one" — which is always over par whatever par is, so every
      // policy took `PACING_BASE` and nothing else, and what a policy had
      // bought by the pacing lap could not pay it back. That is the same shape
      // as the four lies this harness has told before: a policy that cannot
      // earn reads exactly like a policy that is worse.
      //
      // A par is now the reference lap plus the whole pacing bonus, so this is
      // worth up to `PACING_CAP` and the ships that earn it are the ones that
      // bought an engine and a navigation system first.
      const me = racerById(season, 'player');
      const flown = resolveHeat([entrantFor(me as never)], {
        track: up.track,
        laps: 1,
        seed: season.seed + season.phase * 7 + season.heat,
      });
      season = settlePacing(
        season,
        flown[0]?.ticks ?? up.track.par,
        up.track.par,
      );
      continue;
    }
    shopPlayer(up.track);
    const config = heatConfig(up.track, season.seed + season.phase * 7 + season.heat);
    const results = up.groups.map((group) =>
      resolveHeat(
        group.map((id) => entrantFor(racerById(season, id) as never)),
        config,
      ),
    );
    season = settleHeat(season, results, shop);
  }

  const ranked = table(season);
  const me = racerById(season, 'player');
  return {
    won: me?.out !== true && ranked[0]?.id === 'player',
    cutsSurvived,
    points: me?.points ?? 0,
    place: ranked.findIndex((r) => r.id === 'player') + 1,
    credits: me?.garage.credits ?? 0,
    build: (me?.garage.fitted ?? []).map((item) => `${tag(item.componentId)}${item.level}`).join('+'),
    parts: (me?.garage.fitted ?? []).map((item) => item.componentId),
    heats: season.log.flatMap((heat) => {
      const mine = heat.places.find((row) => row.id === 'player');
      return mine === undefined ? [] : [{ track: heat.track, place: mine.place }];
    }),
  };
}

/**
 * A component's name, short enough for a build to fit on a line and long
 * enough to tell two of them apart. The first word alone turned the speed
 * engine and the standard engine into different things and four crews into one.
 */
const tag = (componentId: string): string =>
  componentId.startsWith('crew-')
    ? componentId.slice(5, 9)
    : componentId.replace(/-(engine|system|shields?|rack|beam|mine|thrusters|dampeners)$/, '').slice(0, 9);

/**
 * One season where **every seat follows a policy from the first credit**.
 *
 * `playSeason` above puts a policy in the player's seat and deals the others
 * to the rivals — but a rival's garage is opened by a bot before the harness
 * ever sees it, and only the player flies the pacing lap. So a rival "following
 * `armed`" was a bot's opening build (often the wrong engine, which then cannot
 * be replaced, because a ship carries one) funded with up to ninety credits
 * less than the seat it was being compared against. Measured, ten different
 * policies each won more than half their seasons from the player's seat, which
 * is not ten good builds: it is one good seat. Sixth time this file has
 * reported a funding difference as a difference in builds.
 *
 * Here the nine seats are nine players. Each opens with its own policy's
 * shopping, each flies the pacing lap and is paid for it, each shops again
 * before every heat. What comes back is who won the season, so a policy's
 * wins are a **share** — nine policies of equal strength win a ninth each.
 */
function playField(seed: number, seats: readonly Policy[]): readonly Seat[] {
  let season: Season = newSeason(seed);
  const policyOf = new Map<string, Policy>();
  season.racers.forEach((racer, i) => policyOf.set(racer.id, seats[i % seats.length] as Policy));
  const cuts = new Map<string, number>();

  const shopAll = (track: Track): void => {
    season = {
      ...season,
      racers: season.racers.map((racer) =>
        racer.out
          ? racer
          : { ...racer, garage: shopperFor(policyOf.get(racer.id) as Policy)(racer, track, seed) },
      ),
    };
  };

  // Everybody opens from an empty garage. A rival arrives already shopped by a
  // bot, which is the thing this function exists not to measure.
  season = {
    ...season,
    racers: season.racers.map((racer) => ({ ...racer, garage: newGarage() })),
  };

  for (let guard = 0; guard < 128; guard += 1) {
    if (season.phase >= PHASES) break;
    const opening = trackAt(season.seed, season.phase, season.heat);
    if (!season.paced) {
      shopAll(opening);
      // Flown by all nine and paid to all nine: the pacing lap funds whoever
      // flies it best, and that has to be true of every seat or it is the
      // player's seat being measured again.
      const paid = new Map<string, number>();
      for (const racer of season.racers) {
        const flown = resolveHeat([entrantFor(racer)], {
          track: opening,
          laps: 1,
          seed: season.seed + season.phase * 7 + season.heat,
        });
        paid.set(racer.id, pacingPay(flown[0]?.ticks ?? opening.par, opening.par));
      }
      season = {
        ...season,
        paced: true,
        racers: season.racers.map((racer) => ({
          ...racer,
          garage: {
            ...racer.garage,
            credits: racer.garage.credits + (paid.get(racer.id) ?? 0),
          },
        })),
      };
      continue;
    }
    if (season.heat >= HEATS_PER_PHASE) {
      if (cutSize(season) <= 0) break;
      season = applyCut(season);
      for (const racer of season.racers) {
        if (!racer.out) cuts.set(racer.id, (cuts.get(racer.id) ?? 0) + 1);
      }
      continue;
    }
    shopAll(opening);
    const config = heatConfig(opening, season.seed + season.phase * 7 + season.heat);
    const results = groupsFor(season).map((group) =>
      resolveHeat(
        group.map((id) => entrantFor(racerById(season, id) as Racer)),
        config,
      ),
    );
    // Nobody shops inside the settlement: every seat shops at the top of the
    // loop, the player's included, so they all shop at the same moment.
    season = settleHeat(season, results, (racer) => racer.garage);
  }

  const ranked = table(season);
  return season.racers.map((racer) => {
    const policy = policyOf.get(racer.id) as Policy;
    return {
      policy: policy.name,
      won: ranked[0]?.id === racer.id,
      cutsSurvived: cuts.get(racer.id) ?? 0,
      points: racer.points,
      place: ranked.findIndex((r) => r.id === racer.id) + 1,
      credits: racer.garage.credits,
      build: racer.garage.fitted.map((item) => `${tag(item.componentId)}${item.level}`).join('+'),
      parts: racer.garage.fitted.map((item) => item.componentId),
      heats: season.log.flatMap((heat) => {
        const mine = heat.places.find((row) => row.id === racer.id);
        return mine === undefined ? [] : [{ track: heat.track, place: mine.place }];
      }),
    };
  });
}

/** One seat of one season of `playField`: a `Run`, and whose it was. */
interface Seat extends Run {
  readonly policy: string;
}

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const seasons = Number(flag('seasons') ?? 27);
const only = flag('only')?.split(',');
/**
 * `--vs policies` (the default) is the fair one: nine seats, nine policies,
 * and a win is a share. `--vs bots` is the game as it ships — a policy in the
 * player's seat against rivals shopping as rivals do — and is the weaker
 * measurement, because a coherent build beats a bot at almost anything.
 * `--vs seat` is the old one, kept so its tables can be reproduced: a policy
 * in the player's seat against the other policies dealt to bot-opened rivals.
 */
const versus = flag('vs') ?? 'policies';
/**
 * Who races. `engine-spam` cannot be built any more — a ship carries one
 * engine — so it is left out of the field unless asked for by name; it would
 * only be a seat nobody is in.
 */
const pool =
  only === undefined
    ? POLICIES.filter((p) => p.name !== 'engine-spam')
    : POLICIES.filter((p) => only.includes(p.name));
const chosen = only === undefined ? POLICIES : pool;
const rivals =
  versus === 'bots' ? [] : POLICIES.filter((p) => p.name !== 'bot' && p.name !== 'engine-spam');
/**
 * How many processes to spread the work over. A season is about a second, so
 * the whole table is a coffee on one core and a glance on four. Every season
 * is seeded by its own index and nothing else, so the table is the same
 * however it is cut up.
 */
const jobs = Math.max(1, Number(flag('jobs') ?? Math.min(4, availableParallelism())));

/** One policy's row of the table, as it crosses a process boundary. */
interface Row {
  readonly name: string;
  readonly seasons: number;
  readonly wins: number;
  readonly survived: number;
  readonly points: number;
  readonly place: number;
  readonly credits: number;
  readonly build: string;
  /** How many of its winning seasons each component was aboard for. */
  readonly winners: Readonly<Record<string, number>>;
  /** By track: heats raced, heats won, and the places added up. */
  readonly tracks: Readonly<Record<string, { heats: number; wins: number; place: number }>>;
}

function rowOf(name: string, runs: readonly Run[]): Row {
  const mean = (f: (r: Run) => number): number =>
    runs.reduce((sum, r) => sum + f(r), 0) / Math.max(1, runs.length);
  const winners: Record<string, number> = {};
  const tracks: Record<string, { heats: number; wins: number; place: number }> = {};
  for (const run of runs) {
    if (run.won) {
      for (const id of new Set(run.parts)) winners[id] = (winners[id] ?? 0) + 1;
    }
    for (const heat of run.heats) {
      const row = (tracks[heat.track] ??= { heats: 0, wins: 0, place: 0 });
      row.heats += 1;
      row.place += heat.place;
      if (heat.place === 1) row.wins += 1;
    }
  }
  return {
    name,
    seasons: runs.length,
    wins: runs.filter((r) => r.won).length,
    survived: runs.filter((r) => r.cutsSurvived >= PHASES - 1).length,
    points: mean((r) => r.points),
    place: mean((r) => r.place),
    credits: mean((r) => r.credits),
    build: runs[runs.length - 1]?.build ?? '',
    winners,
    tracks,
  };
}

/**
 * Who sits where in season `index`.
 *
 * The pool is dealt in cycles: each cycle shuffles it on a seed and then hands
 * out nine consecutive names at a time, wrapping, until the pool has been
 * walked nine times. So every policy races exactly nine seasons a cycle,
 * against a different eight each time, and `--seasons 72` is eight cycles. The
 * seats within a season are shuffled too, because the player's seat is not
 * quite like the others and no policy should live in it.
 */
function seatsFor(index: number): readonly Policy[] {
  // Fewer policies than seats: the rest of the field is bots, which is what a
  // seat nobody asked about ought to be.
  const bot = POLICIES.find((p) => p.name === 'bot') as Policy;
  if (pool.length < ROSTER) {
    return [...pool, ...Array.from({ length: ROSTER - pool.length }, () => bot)];
  }
  const cycle = Math.floor(index / pool.length);
  const order = shuffled(pool, 7919 * (cycle + 1));
  const start = ((index % pool.length) * ROSTER) % pool.length;
  const seats = Array.from(
    { length: ROSTER },
    (_, j) => order[(start + j) % order.length] as Policy,
  );
  return shuffled(seats, 104729 * (index + 1));
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const rng = makeRng(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.unitInterval() * (i + 1));
    const held = out[i] as T;
    out[i] = out[j] as T;
    out[j] = held;
  }
  return out;
}

/** How many seasons the field mode runs so that every policy races `seasons` of them. */
const fieldSeasons =
  pool.length < ROSTER ? seasons : Math.ceil((seasons * pool.length) / ROSTER);

/** The work, as a list of units a shard can be handed a slice of. */
const units: readonly number[] =
  versus === 'policies'
    ? Array.from({ length: fieldSeasons }, (_, i) => i)
    : chosen.map((_, i) => i);

/** Do some of the work, and say what happened as plain data. */
function work(slice: readonly number[]): Seat[] {
  if (versus === 'policies') {
    return slice.flatMap((index) => [...playField(index * 101 + 13, seatsFor(index))]);
  }
  return slice.flatMap((at) => {
    const policy = chosen[at] as Policy;
    return Array.from({ length: seasons }, (_, i) => ({
      ...playSeason(policy, i * 101 + 13, rivals),
      policy: policy.name,
    }));
  });
}

/** Run a share of the work in another process and read it back. */
function shard(slice: readonly number[]): Promise<Seat[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [...process.execArgv, process.argv[1] as string, ...args, '--units', slice.join(',')],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) reject(new Error(`a shard of the harness exited ${code}`));
      else resolve(JSON.parse(out) as Seat[]);
    });
  });
}

async function gather(): Promise<Row[]> {
  let seats: Seat[];
  if (jobs <= 1 || units.length <= 1) {
    seats = work(units);
  } else {
    const slices: number[][] = Array.from({ length: Math.min(jobs, units.length) }, () => []);
    units.forEach((unit, i) => slices[i % slices.length]?.push(unit));
    seats = (await Promise.all(slices.map(shard))).flat();
  }
  const names = [...new Set(seats.map((seat) => seat.policy))];
  return names.map((name) =>
    rowOf(
      name,
      seats.filter((seat) => seat.policy === name),
    ),
  );
}

function report(rows: readonly Row[]): void {
  const how =
    versus === 'policies'
      ? `every seat a policy · ${fieldSeasons} seasons, so a fair share of them is ${(100 / ROSTER).toFixed(0)}%`
      : versus === 'bots'
        ? 'a policy in the player\'s seat · rivals: bots'
        : `a policy in the player's seat · rivals: the other ${rivals.length}, opened by a bot`;
  console.log(`${PHASES} phases · ${how}\n`);
  console.log('policy      won             survived both   mean pts   mean place   credits left');
  console.log('─'.repeat(84));
  const ranked = [...rows].sort(
    (a, b) => b.wins / b.seasons - a.wins / a.seasons || a.place - b.place,
  );
  for (const row of ranked) {
    const share = `${((100 * row.wins) / Math.max(1, row.seasons)).toFixed(0)}%`;
    console.log(
      `${row.name.padEnd(11)} ${`${row.wins}/${row.seasons}`.padStart(7)} ${share.padStart(4)}` +
        `      ${`${row.survived}/${row.seasons}`.padStart(7)}` +
        `       ${row.points.toFixed(0).padStart(4)}` +
        `        ${row.place.toFixed(2).padStart(5)}` +
        `          ${row.credits.toFixed(0).padStart(4)}`,
    );
  }

  // A season is drawn across tracks, so a specialist that is the answer to one
  // of them and a liability on the rest reads, in the table above, exactly
  // like a build that is simply bad. This is the table that tells them apart.
  const names = [...new Set(rows.flatMap((row) => Object.keys(row.tracks)))];
  console.log('\nheats won by track — the share won, and the mean place of three:');
  console.log(''.padEnd(12) + names.map((n) => n.slice(0, 16).padStart(18)).join(''));
  for (const row of ranked) {
    console.log(
      row.name.padEnd(12) +
        names
          .map((n) => {
            const t = row.tracks[n];
            return (
              t === undefined
                ? '—'
                : `${((100 * t.wins) / t.heats).toFixed(0)}% · ${(t.place / t.heats).toFixed(2)}`
            ).padStart(18);
          })
          .join(''),
    );
  }

  // Which parts were aboard when a season was won. A stocked component in no
  // winning build is either a part with no job or a part no policy here flies,
  // and the second has to be ruled out before the first is believed.
  const total = rows.reduce((sum, row) => sum + row.wins, 0);
  const aboard = new Map<string, number>();
  for (const row of rows) {
    for (const [id, n] of Object.entries(row.winners)) aboard.set(id, (aboard.get(id) ?? 0) + n);
  }
  console.log(`\naboard a winning build, of ${total} seasons won:`);
  for (const component of [...COMPONENTS].sort(
    (a, b) => (aboard.get(b.id) ?? 0) - (aboard.get(a.id) ?? 0),
  )) {
    const wanted = POLICIES.some((p) => p.want.some((w) => w.id === component.id));
    console.log(
      `  ${component.name.padEnd(26)} ${String(aboard.get(component.id) ?? 0).padStart(3)}` +
        (wanted ? '' : '   (no policy here shops for it)'),
    );
  }

  console.log('\nwhat each policy buys, and what it ended the last season as:');
  for (const row of ranked) {
    const policy = POLICIES.find((p) => p.name === row.name);
    console.log(`  ${row.name.padEnd(11)} ${policy?.note ?? ''}`);
    console.log(`  ${''.padEnd(11)} → ${row.build || '(nothing fitted)'}`);
  }
}

const slice = flag('units');
if (slice !== undefined) {
  // A shard: its seats out as data, for the process that asked.
  process.stdout.write(JSON.stringify(work(slice.split(',').map(Number))));
} else {
  report(await gather());
}
