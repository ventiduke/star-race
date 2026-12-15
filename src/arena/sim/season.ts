// A season: ten racers, sixteen races in four stages, and two cuts.
//
// Everybody races everybody, every round — one grid, one race, the whole field
// on the road at once. Points by finishing place. The race that ends the
// second stage and the race that ends the third each put out the three
// racers with the fewest points, so the field goes ten, seven and a final
// four, and the last race counts double.
//
// In the middle of each stage, a solo run: everybody flies a straight strip
// of obstacles, one at a time, against the clock, for money and no points.
// After the last race of each stage but the last — and after its cut — the
// dash: a road that forks to sixteen rewards, steered by hand.
//
// Before any of that, three pacing laps: the player alone against two pace
// ships, slower than a bare hull, for a winner's pay and no points. Every
// rival is paid the same and shops the same, off the track, so when the first
// race starts all ten have had four visits to the shop — one before each
// lap, and one before the race — and a ship to show for it.
//
// The cut is the risk that makes saving a decision. Banked credits earn
// interest and a slot bought early is a bigger ship all season — but both
// spend races being slower than a racer who bought parts, and the cut does not
// care why a racer is last.

import { makeRng } from '../../sim/rng';
import { augmentById, dealAugments } from './augments';
import type { Style } from './bots';
import { brainOf, handicapOf, STOCK_LEAGUE, type Brain, type League, type Visit } from './brain';
import { effectOf, setsOf, starsOf } from './build';
import { DEFAULT_HULL, HULL_IDS, type HullId } from './hulls';
import { FACTIONS, partById, type Faction } from './parts';
import { circuitFor, soloAfter, stageOf, stageStart, type Layout, type Plan } from './circuit';
import {
  applyGrant,
  garageStats,
  newGarage,
  NO_PAYOUT,
  payoutFor,
  payoutOf,
  reroll,
  slotWouldCount,
  supplyGrant,
  takeAugment,
  takesMod,
  xpNeeded,
  type Garage,
  type Payout,
} from './garage';
import { augmentGrant, creditsIn, creditsOf, dashGrant, type Grant, type GrantLine } from './grant';
import { dealRewards, finishDash, startDash, takesOf, type Dash, type DashTake, type PrizeKind, type Reward } from './dash';
import { runRace, type Entrant, type Race, type RaceEvent, type ShipFrame } from './race';
import { stripFor, type Strip } from './strip';
import { bestPlan } from './route';
import {
  AUGMENT_CHOICES,
  CREDIT_HORIZON,
  CREDIT_WORTH,
  CUT_MARGIN,
  DASH_WORTH,
  DASH_WORTH_AT_RISK,
  DASH_WORTH_OWNED,
  DEFAULT_LENGTH,
  FIELD,
  LANES,
  LANE_ALONE,
  PACE_HANDICAP,
  PACING_LAPS,
  PACING_LENGTH,
  POINTS,
  SEASON_SHAPES,
  SIM_RACES,
  SOLO_LANE,
  SOLO_PRIZE,
  SOLO_SWAY,
  XP_PER_RACE,
  FULL_SEASON,
  type SeasonLength,
  type SeasonShape,
} from './tuning';

/** What a racer took from a dash. */
export interface DashPrize {
  readonly kind: PrizeKind;
  readonly amount: number;
  readonly part?: string;
  /** It did not reach one of its own in time: this was one of what was left. */
  readonly leftover: boolean;
}

/**
 * What a racer did, counted as the season goes: everything a results sheet, a
 * record book or a reward for *what was done* needs that the table does not
 * say. Nothing in the simulation reads it back — it is written and never
 * consulted, so it cannot change a race.
 */
export interface Ledger {
  /** Races won, and races finished in the first three (a win is both). */
  readonly wins: number;
  readonly podiums: number;
  /** Wrecks it caused, wrecks it had, and races in which it did neither. */
  readonly wrecksDealt: number;
  readonly wrecksTaken: number;
  readonly cleanRaces: number;
  /** Ships it passed on the road, over every race. */
  readonly passes: number;
  /** How long each race took it, in seconds, in order: beside `places`. */
  readonly times: readonly number[];
  /** Where it finished each solo run it flew, in order. */
  readonly solos: readonly number[];
  /** What it took from each dash it flew, in order. */
  readonly dashes: readonly DashPrize[];
  /** Cuts that fell while it was racing and did not take it, and the credits it held as each fell. */
  readonly cutsSurvived: number;
  readonly bankedAtCuts: readonly number[];
  /** Credits paid to it: races, pacing laps, solo runs, the dash, and augments that hand money over. */
  readonly earned: number;
  /** The most mods it took to a grid, the most of them with three stars, and the highest level of each set it raced with. */
  readonly mods: number;
  readonly threeStars: number;
  readonly sets: Readonly<Record<Faction, number>>;
}

export const NEW_LEDGER: Ledger = {
  wins: 0,
  podiums: 0,
  wrecksDealt: 0,
  wrecksTaken: 0,
  cleanRaces: 0,
  passes: 0,
  times: [],
  solos: [],
  dashes: [],
  cutsSurvived: 0,
  bankedAtCuts: [],
  earned: 0,
  mods: 0,
  threeStars: 0,
  sets: Object.fromEntries(FACTIONS.map((faction) => [faction, 0])) as Record<Faction, number>,
};

export interface Racer {
  readonly id: string;
  readonly name: string;
  readonly isPlayer: boolean;
  /** How it shops. The player has none: the player shops. */
  readonly style: Style | undefined;
  readonly garage: Garage;
  readonly points: number;
  readonly out: boolean;
  /** Where it finished each race it ran, in order. */
  readonly places: readonly number[];
  /** What it did, counted: see `Ledger`. */
  readonly ledger: Ledger;
}

export interface Season {
  readonly seed: number;
  /** How well the rivals shop: chosen before the season, and kept. */
  readonly league: League;
  /**
   * How long it is: a sprint, or absent for the full season — and every
   * season saved before there was a choice is a full one.
   */
  readonly length?: SeasonLength;
  /** The race about to be run, from 0. */
  readonly round: number;
  readonly racers: readonly Racer[];
  readonly over: boolean;
  /** Pacing laps still to be run before the first race. */
  readonly pacing: number;
  /** Solo runs flown so far: one in the middle of each stage. */
  readonly solos: number;
  /** The last race of a stage has been run — and its cut, if it had one, has fallen — and its dash has not been flown. */
  readonly dash?: boolean;
  /**
   * Augments the player has been offered and not yet chosen between. While
   * this is here the season is waiting on `chooseAugment`, not on a race.
   */
  readonly offer?: readonly string[];
}

/** A rival of the roster. `wild` is the one whose house is dealt by the season: see `fieldOf`. */
export interface RivalDef {
  readonly id: string;
  readonly name: string;
  readonly style: Style | 'wild';
  readonly hull: HullId;
}

/**
 * The roster: twelve rivals, in the order their liveries were drawn, of whom
 * a season puts nine on the grid (`fieldOf`). Five lean on a class, six on a
 * faction — one for each — and one, the wildcard, builds a different house
 * every season; so that over a few seasons the field shows a player what
 * every set in the game looks like when somebody goes for it.
 *
 * Each flies a hull, four to each, and a season takes three of each hull's
 * four. Each hull's four have strong and weak shoppers among them — so that
 * nobody watches every Lantern lose and takes the hull for the reason. The
 * natural pairs are kept: the Drift works on the Needle, the Aegis works on
 * the Lantern, Unbreakable on the Anvil, the Vault works on the Anvil that
 * carries money best, the Tempo works on the Needle that is quickest to full.
 */
export const RIVALS: readonly RivalDef[] = [
  { id: 'rival-1', name: 'Vex Ardo', style: 'gunner', hull: 'anvil' },
  { id: 'rival-2', name: 'Sable Rook', style: 'tank', hull: 'anvil' },
  { id: 'rival-3', name: 'Juno Kest', style: 'racer', hull: 'needle' },
  { id: 'rival-4', name: 'Ilsa Crane', style: 'cornerer', hull: 'lantern' },
  { id: 'rival-5', name: 'Mott Rell', style: 'engineer', hull: 'lantern' },
  { id: 'rival-6', name: 'Cass Delune', style: 'helix', hull: 'needle' },
  { id: 'rival-7', name: 'Orrin Vale', style: 'drift', hull: 'needle' },
  { id: 'rival-8', name: 'Thessa Kyre', style: 'aegis', hull: 'lantern' },
  { id: 'rival-9', name: 'Nyx Tarrow', style: 'forge', hull: 'anvil' },
  // Since the roster was twelve (2026-12-15).
  { id: 'rival-10', name: 'Pell Garrow', style: 'vault', hull: 'anvil' },
  { id: 'rival-11', name: 'Lio Sendra', style: 'tempo', hull: 'needle' },
  { id: 'rival-12', name: 'Wren Halloway', style: 'wild', hull: 'lantern' },
];

/** The houses a wildcard can build: one style for each faction. */
export const HOUSES: readonly Style[] = ['helix', 'forge', 'aegis', 'drift', 'vault', 'tempo'];

/** A rival on a season's grid: its own style, or for the wildcard the house the season dealt it. */
export interface Rival {
  readonly id: string;
  readonly name: string;
  readonly style: Style;
  readonly hull: HullId;
  /** The wildcard: its style is this season's, and the next season's may be another. */
  readonly wild?: true;
}

const fieldSeed = (seed: number): number => (seed ^ 0x7f4a7c15) >>> 0;

/**
 * The nine a season puts on the grid, by its seed: from each hull's four,
 * three — so there are always three of each hull — in the roster's order. The
 * wildcard, when it is drawn, builds one of the houses that nobody else on
 * this grid builds (any of the six, if every one is taken). The same seed is
 * always the same nine, whatever is chosen before the season; and it is the
 * only throw of these dice, so nothing else a season deals moves with it.
 */
export function fieldOf(seed: number): readonly Rival[] {
  const rng = makeRng(fieldSeed(seed));
  const benched = new Set<string>();
  for (const hull of HULL_IDS) {
    const four = RIVALS.filter((rival) => rival.hull === hull);
    const out = four[Math.floor(rng.unitInterval() * four.length)];
    if (out !== undefined && four.length > (FIELD - 1) / HULL_IDS.length) benched.add(out.id);
  }
  const drawn = RIVALS.filter((rival) => !benched.has(rival.id));
  const built = new Set(drawn.map((rival) => rival.style));
  const open = HOUSES.filter((house) => !built.has(house));
  const from = open.length > 0 ? open : HOUSES;
  const house = from[Math.floor(rng.unitInterval() * from.length)] as Style;
  return drawn.slice(0, FIELD - 1).map((rival) =>
    rival.style === 'wild' ? { ...rival, style: house, wild: true } : { ...rival, style: rival.style },
  );
}

/** Whether a racer is the wildcard: the rival whose house is the season's to deal. */
export const isWild = (id: string): boolean => RIVALS.some((rival) => rival.id === id && rival.style === 'wild');

/** How long a season is: a sprint, or the full season. */
export const lengthOf = (season: Pick<Season, 'length'>): SeasonLength => season.length ?? DEFAULT_LENGTH;

/** The shape of the season being played: its stages, and when everything happens in it. */
export const shapeOf = (season: Pick<Season, 'length'>): SeasonShape => SEASON_SHAPES[lengthOf(season)];

/** The fields a season keeps whatever happens to it, for a season rebuilt rather than spread: how long it is. */
const kept = (season: Season): Pick<Season, 'length'> => (season.length === undefined ? {} : { length: season.length });

const racerSeed = (seed: number, index: number): number =>
  (seed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;

const raceSeed = (seed: number, round: number): number =>
  (seed ^ Math.imul(round + 1, 0xc2b2ae35)) >>> 0;

const augmentSeed = (seed: number, round: number, index: number): number =>
  (seed ^ Math.imul(round * 31 + index + 7, 0x27d4eb2f)) >>> 0;

/** Whether a racer is a person: the player, with nobody's style shopping for them. */
export const isHuman = (racer: Racer): boolean => racer.isPlayer && racer.style === undefined;

/**
 * Whose brain shops for a racer, and chooses for it: nobody's, for a person.
 * The rivals' own is `stockBrains`; a tool hands in another to put any
 * judgement it likes in any seat.
 */
export type Brains = (racer: Racer, season: Season) => Brain | undefined;

/** A rival's brain is its style's, in the season's league; a person has none. */
export const stockBrains: Brains = (racer, season) =>
  racer.style === undefined ? undefined : brainOf(racer.style, season.league);

/** What a racer's brain is told about the visit it is making, or the choice it is asked for. */
function visitOf(season: Season, racer: Racer, layout: Layout): Visit {
  const index = season.racers.findIndex((r) => r.id === racer.id);
  const rounds = shapeOf(season).rounds;
  return {
    round: season.round,
    seed: racerSeed(season.seed, index),
    layout,
    risk: atRisk(season, racer),
    ...(rounds === FULL_SEASON.rounds ? {} : { rounds }),
  };
}

/**
 * **The one door to the shop.** Everybody who has a brain and is still in
 * visits the shop for the race about to be run: the nine rivals, and a bot in
 * the player's seat with them. This is the only place a brain is sent
 * shopping, and it is called once for each thing the season does — so nobody
 * goes twice. (A bot in the seat used to, once here and once more as its race
 * began, and every balance table's seat row was a racer with two visits a
 * round.)
 */
function visitShop(season: Season, brains: Brains): Season {
  const layout = circuitOf(season);
  return {
    ...season,
    racers: season.racers.map((racer) => {
      const brain = racer.out ? undefined : brains(racer, season);
      return brain === undefined ? racer : { ...racer, garage: brain.shop(racer.garage, visitOf(season, racer, layout)) };
    }),
  };
}

/** What is chosen before a season: everything about it that is not the seed. */
export interface SeasonSetup {
  /** The hull the player flies. `DEFAULT_HULL` if left out. */
  readonly hull?: HullId;
  /** A bot in the player's seat: how the balance harness plays a season nobody is watching. */
  readonly style?: Style;
  /** Pacing laps before the first race. */
  readonly pacing?: number;
  /** How well the rivals shop. `DEFAULT_LEAGUE` if left out. */
  readonly league?: League;
  /** How long the season is: `DEFAULT_LENGTH`, the full season, if left out. */
  readonly length?: SeasonLength;
  /**
   * Whose brains shop before the first lap: the rivals' own, if left out. A
   * season is plain data and keeps no brain, so a tool that hands one in here
   * hands the same one to every `playRound` (`RoundOptions.brains`).
   */
  readonly brains?: Brains;
}

/**
 * A new season. Only what changes play is in the setup: a ship's paint, its
 * finish and its number never reach the simulation. Choosing a hull changes
 * no dice — the same seed deals every racer the same shops whichever hull
 * the player took.
 */
export function newSeason(seed: number, setup?: SeasonSetup): Season;
/** As it was called before there was anything to set up: a style for the seat, and the pacing laps. */
export function newSeason(seed: number, playerStyle?: Style, pacing?: number): Season;
export function newSeason(seed: number, first?: SeasonSetup | Style, laps?: number): Season {
  const setup: SeasonSetup = typeof first === 'string' ? { style: first } : (first ?? {});
  const pacing = laps ?? setup.pacing ?? PACING_LAPS;
  const racers: Racer[] = [
    { id: 'player', name: 'You', isPlayer: true, style: setup.style, hull: setup.hull ?? DEFAULT_HULL },
    ...fieldOf(seed).map((rival) => ({ id: rival.id, name: rival.name, style: rival.style, hull: rival.hull, isPlayer: false })),
  ].map(({ hull, ...who }, index) => ({
    ...who,
    garage: newGarage(racerSeed(seed, index), hull),
    points: 0,
    out: false,
    places: [],
    ledger: NEW_LEDGER,
  }));
  // The rivals shop first, so their ships can be looked at before the player buys.
  return visitShop(
    {
      seed,
      league: setup.league ?? STOCK_LEAGUE,
      ...(setup.length === undefined || setup.length === DEFAULT_LENGTH ? {} : { length: setup.length }),
      round: 0,
      racers,
      over: false,
      pacing,
      solos: 0,
    },
    setup.brains ?? stockBrains,
  );
}

/**
 * The circuit the race the season is waiting on is flown on. The ring alone
 * for the first stage; in every stage after, forks — more of them each time,
 * and dealt afresh.
 */
export const circuitOf = (season: Season): Layout => circuitFor(season.seed, season.round, shapeOf(season));

/**
 * Whether the next thing the season does is a solo run and not a race: once
 * in each stage, when this many of its races have been run.
 */
export const soloDue = (season: Season): boolean => {
  const shape = shapeOf(season);
  const stage = stageOf(season.round, shape);
  return (
    season.pacing === 0 &&
    !season.over &&
    season.round - stageStart(stage, shape) === soloAfter(stage, shape) &&
    season.solos === stage
  );
};

/** The strip the stage the season is in flies its solo run on. */
export const stripOf = (season: Season): Strip => stripFor(season.seed, stageOf(season.round, shapeOf(season)));

/** With no navigation part fitted a ship takes whatever road it comes to. */
export const wanders = (garage: Garage): boolean => garageStats(garage).nav <= 0;

/**
 * Whether a racer is near enough to the cut that a place matters more to it
 * than anything a place could be traded for: a cut is still to come, and it
 * is within `CUT_MARGIN` places of the ones that would go — or nobody has
 * raced yet, and then nobody has a place and everybody is at risk. The one
 * rule, for the road a rival takes and for the reward it goes after.
 */
export function atRisk(season: Season, racer: Racer): boolean {
  const shape = shapeOf(season);
  if (!shape.cutAfter.some((cut) => cut > season.round)) return false;
  if (racer.places.length === 0) return true;
  const table = standings(season).filter((r) => !r.out);
  const next = shape.cutAfter.find((cut) => cut > season.round) ?? 0;
  return table.findIndex((r) => r.id === racer.id) >= table.length - cutSize(next - 1, shape) - CUT_MARGIN;
}

/**
 * The way a rival goes in the race the season is waiting on: the best it can
 * reach, for the ship it has and the money it wants.
 *
 * Money is worth what is left of the season to spend it in — and nothing at
 * all to a racer who is near enough to the cut that the place it would give up
 * for it might be the one that keeps it in. A rival that did not know that
 * took the Salvage Lane straight out of the season.
 *
 * Undefined for a rival with no navigation part fitted: it has no plan, and
 * nobody — itself included — knows which way it will go until it has gone.
 */
export function rivalPlan(
  season: Season,
  racer: Racer,
  layout: Layout = circuitOf(season),
  brains: Brains = stockBrains,
): Plan | undefined {
  const { garage } = racer;
  if (wanders(garage)) return undefined;
  const { round } = season;
  const greed = brains(racer, season)?.greed(garage, visitOf(season, racer, layout)) ?? 1;
  const left = Math.min(CREDIT_HORIZON, Math.max(0, shapeOf(season).rounds - 1 - round));
  const credit = atRisk(season, racer) ? 0 : CREDIT_WORTH * greed * left;
  return bestPlan(layout, garageStats(garage), credit);
}

/**
 * A racer as the race wants it. A rival flies the best way round open to it,
 * worked out for the ship it has; a person flies the way they planned.
 */
export function entrantOf(season: Season, racer: Racer, layout: Layout, brains: Brains = stockBrains): Entrant {
  const { garage } = racer;
  const held = heldTo(season, racer);
  return {
    id: racer.id,
    name: racer.name,
    parts: garage.parts,
    augments: garage.augments,
    // Toward a set, with Reserves; nothing otherwise.
    ...(garage.bench.length === 0 ? {} : { bench: garage.bench }),
    plan: racer.style === undefined ? garage.plan : (rivalPlan(season, racer, layout, brains) ?? []),
    ...(held === undefined ? {} : { handicap: held }),
    ...carried(garage),
  };
}

/**
 * What a racer takes into a race from the garage beyond its ship: the money it
 * holds (a hoard is paid on it), and any momentum carried — only while the
 * ship still carries it: a six sold down in the garage after a race does not
 * race on the momentum that race left.
 */
function carried(garage: Garage): Pick<Entrant, 'purse' | 'momentum'> {
  return {
    purse: garage.credits + (garage.vault ?? 0),
    ...(garage.momentum === undefined || !garageStats(garage).carry ? {} : { momentum: garage.momentum }),
  };
}

/** Experience a racer's mods and augments hand over after every race (a Ledger, a Scholar), by name. */
function studied(garage: Garage): GrantLine[] {
  const fromParts = garage.parts.flatMap((owned) => {
    const xp = effectOf(owned).study;
    return xp === undefined ? [] : [{ gives: 'xp', from: 'race', label: partById(owned.id).name, amount: xp } as const];
  });
  const fromAugments = garage.augments.flatMap((id) => {
    const augment = augmentById(id);
    const xp = augment.gives?.study;
    return xp === undefined ? [] : [{ gives: 'xp', from: 'augment', label: augment.name, amount: xp } as const];
  });
  return [...fromParts, ...fromAugments];
}

/**
 * The share of its pace a racer is held to: nothing for the player's seat,
 * ever, and for a rival only in a league that declares one (`LEAGUES.pace`).
 */
export const heldTo = (season: Season, racer: Racer): number | undefined =>
  racer.isPlayer ? undefined : handicapOf(season.league);

export const PACE_SHIPS: readonly Entrant[] = [
  { id: 'pace-1', name: 'Pace ship A', parts: [], handicap: PACE_HANDICAP },
  { id: 'pace-2', name: 'Pace ship B', parts: [], handicap: PACE_HANDICAP },
];

/** Racers still in, best first: points, then the better last result. */
export function standings(season: Season): readonly Racer[] {
  const last = (racer: Racer): number => racer.places[racer.places.length - 1] ?? 99;
  return [...season.racers].sort((a, b) => {
    if (a.out !== b.out) return a.out ? 1 : -1;
    if (b.points !== a.points) return b.points - a.points;
    return last(a) - last(b);
  });
}

export const activeRacers = (season: Season): readonly Racer[] =>
  season.racers.filter((racer) => !racer.out);

/** What every championship race of the stage the season is in pays on top: a sprint's purse, and nothing in a full season. */
export const purseOf = (season: Season): number => {
  const shape = shapeOf(season);
  return shape.stages[stageOf(season.round, shape)]?.purse ?? 0;
};

// Each of these is asked of a round of a season of some shape: the full
// season's, unless told otherwise (`shapeOf`).

/** Is a cut due after the race about to be run? */
export const cutAfter = (round: number, shape: SeasonShape = FULL_SEASON): boolean => shape.cutAfter.includes(round + 1);

/** How many the cut after the race about to be run takes: that stage's, or nobody. */
export const cutSize = (round: number, shape: SeasonShape = FULL_SEASON): number =>
  cutAfter(round, shape) ? (shape.stages[stageOf(round, shape)]?.cut ?? 0) : 0;

/** Does a stage end with the race about to be run? The next stage begins after it. */
export const stageEnds = (round: number, shape: SeasonShape = FULL_SEASON): boolean => shape.stageEnd.includes(round + 1);

/** Is the race about to be run followed by the dash — after the cut, at the stages that have one? */
export const dashAfter = (round: number, shape: SeasonShape = FULL_SEASON): boolean => shape.dashAfter.includes(round + 1);

export const isFinal = (round: number, shape: SeasonShape = FULL_SEASON): boolean => round === shape.rounds - 1;

/** What the points of the race about to be run count for: its stage's weight if it is that stage's last race, and once otherwise. */
export const weightOf = (round: number, shape: SeasonShape = FULL_SEASON): number => {
  const stage = stageOf(round, shape);
  const last = stageStart(stage, shape) + (shape.stages[stage]?.races ?? 0) - 1;
  return round === last ? (shape.stages[stage]?.weight ?? 1) : 1;
};

/** What the season is waiting on. */
export type Phase = 'pacing' | 'race' | 'solo' | 'dash' | 'augment' | 'over';

/**
 * What the season is waiting on, in the one order it is asked: nothing, when
 * it is over; a choice of augment; the dash at the end of a stage; a pacing
 * lap; the solo run in the middle of a stage; and otherwise a race.
 * `playRound`, the rehearsal and the page all go by this, so that none of
 * them can ask in another order.
 */
export function phaseOf(season: Season): Phase {
  if (season.over) return 'over';
  if (season.offer !== undefined) return 'augment';
  if (dashDue(season)) return 'dash';
  if (season.pacing > 0) return 'pacing';
  if (soloDue(season)) return 'solo';
  return 'race';
}

/**
 * The grid for the race about to be run: racer ids, pole first.
 *
 * The championship in reverse — the leader starts at the back — because a
 * race where the fastest ship starts in front is a procession, and because
 * it hands the racers who are behind a little of what they need. The first
 * race has no championship, so it is drawn from the seed.
 */
export function gridOf(season: Season): readonly string[] {
  const active = activeRacers(season);
  if (season.round === 0) {
    const rng = makeRng(raceSeed(season.seed, 99));
    const deck = active.map((racer) => racer.id);
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng.unitInterval() * (i + 1));
      const held = deck[i] as string;
      deck[i] = deck[j] as string;
      deck[j] = held;
    }
    return deck;
  }
  return [...standings(season)]
    .filter((racer) => !racer.out)
    .reverse()
    .map((racer) => racer.id);
}

export interface RoundResult {
  readonly season: Season;
  readonly race: Race;
  /** Who was in the race, in the race's own ship order. */
  readonly entrants: readonly Entrant[];
  /** Per ship: what it was paid, and the points it scored. */
  readonly payouts: readonly Payout[];
  readonly scored: readonly number[];
  /** Who the cut took after this race: nobody, most races. */
  readonly cuts: readonly string[];
  readonly round: number;
  /** The circuit it was flown on. */
  readonly layout: Layout;
  /** Which pacing lap this was, from 1 — and so that it was not a race. */
  readonly pacing?: number;
  /** Which solo run this was, from 1, and what was in the way — and so that it was not a race either. */
  readonly solo?: number;
  readonly strip?: Strip;
  /** The dash that followed this race, when it was flown without waiting. Any cut fell before it. */
  readonly dash?: StageEnd;
}

/** Swap the player's garage for a new one: every shop action goes through here. */
export function withPlayerGarage(season: Season, garage: Garage): Season {
  return {
    ...season,
    racers: season.racers.map((racer) => (racer.isPlayer ? { ...racer, garage } : racer)),
  };
}

export const playerOf = (season: Season): Racer =>
  season.racers.find((racer) => racer.isPlayer) as Racer;

/**
 * A pacing lap: the player against the two pace ships, and nothing scored.
 * Everyone is paid as a winner — the player for winning, the rivals for the
 * laps they are taken to have run somewhere else — and everyone shops.
 */
function playPacing(season: Season, layout: Layout, options: RoundOptions): RoundResult {
  const lap = PACING_LAPS - season.pacing + 1;
  const me = playerOf(season);
  const entrants: Entrant[] = [entrantOf(season, me, layout, options.brains), ...PACE_SHIPS];
  // The player on pole: it is their lap.
  const race = runRace(layout, entrants, raceSeed(season.seed, 200 + lap), {
    grid: entrants.map((_, i) => i),
    laps: PACING_LENGTH,
    film: options.film,
  });

  const place = race.reports[0]?.place ?? 1;
  const payouts: Payout[] = entrants.map((_, ship) =>
    ship === 0
      ? payoutFor(me.garage, place, race.reports[0]?.salvaged ?? 0)
      : NO_PAYOUT,
  );
  const racers = season.racers.map((racer, index) => {
    const pay = racer.isPlayer ? (payouts[0] as Payout) : payoutFor(racer.garage, 1);
    // Paid, and a little more experienced: a pacing lap counts for that as a race does.
    const paid = give(racer, [...creditsOf(pay), raceXp]);
    return { ...paid, garage: reroll(paid.garage, racerSeed(season.seed, index), true) };
  });

  const next: Season = { ...season, racers, pacing: season.pacing - 1 };
  return {
    season: visitShop(next, options.brains ?? stockBrains),
    race,
    entrants,
    payouts,
    scored: entrants.map(() => 0),
    cuts: [],
    round: season.round,
    layout,
    pacing: lap,
  };
}

/**
 * The middle of the lane a ship has on the strip: the first beside the middle
 * of the road, the next the other side of it, and so on outward.
 */
export const soloLane = (ship: number): number =>
  ((LANES[ship % LANES.length] ?? 0) / (LANES[0] ?? 1)) * (SOLO_LANE / 2);

/**
 * Separate runs, shown as one: every ship's own film laid beside the others',
 * so that ten runs flown one at a time can be watched as ten ships on a strip.
 * Nothing in it is anything two ships did to each other, because nothing was.
 */
function together(runs: readonly Race[]): Race {
  const ticks = Math.max(0, ...runs.map((run) => run.ticks));
  const frames: ShipFrame[][] = [];
  // No film was kept of the runs: there is nothing to lay side by side.
  const filmed = runs.every((run) => run.frames.length === run.ticks);
  for (let tick = 0; tick < ticks && filmed; tick += 1) {
    frames.push(
      runs.map((run, ship) => {
        // A ship that has finished its own film stays where its film left it.
        const frame = run.frames[Math.min(tick, run.ticks - 1)]?.[0] as ShipFrame;
        // Each flew down the middle of an empty road; shown together, each has a lane of its own.
        const sway = Math.max(-SOLO_SWAY, Math.min(SOLO_SWAY, frame.off - (LANES[0] ?? 0) * LANE_ALONE));
        return { ...frame, off: soloLane(ship) + sway };
      }),
    );
  }
  const events: RaceEvent[] = runs
    .flatMap((run, ship) =>
      // One "go" for all of them, and no ship was ever passed: the rest is each ship's own.
      run.events
        .filter((event) => event.kind !== 'go' && event.kind !== 'pass')
        .map((event): RaceEvent => ({ ...event, ship } as RaceEvent)),
    )
    .concat(runs[0]?.events.filter((event) => event.kind === 'go') ?? [])
    .sort((a, b) => a.tick - b.tick);
  const time = (ship: number): number => runs[ship]?.reports[0]?.time ?? Infinity;
  const order = runs.map((_, ship) => ship).sort((a, b) => time(a) - time(b));
  return {
    laps: 1,
    ticks,
    frames,
    events,
    mines: [],
    order,
    reports: runs.map((run, ship) => ({ ...(run.reports[0] as Race['reports'][number]), ship, place: order.indexOf(ship) + 1 })),
    stats: runs.map((run) => run.stats[0] as Race['stats'][number]),
    plans: runs.map((run) => run.plans[0] as Plan),
  };
}

/**
 * A solo run: everybody still in flies the strip alone, on the same dice, and
 * the clock puts them in order. It pays by place and scores nothing; nobody
 * is cut for it; and everybody is dealt a new shop after it, as after a race.
 */
function playSolo(season: Season, options: RoundOptions): RoundResult {
  const strip = stripOf(season);
  const active = activeRacers(season);
  const entrants: Entrant[] = active.map((racer) => {
    const held = heldTo(season, racer);
    return {
      id: racer.id,
      name: racer.name,
      parts: racer.garage.parts,
      augments: racer.garage.augments,
      ...(held === undefined ? {} : { handicap: held }),
      purse: racer.garage.credits + (racer.garage.vault ?? 0),
    };
  });
  const seed = raceSeed(season.seed, 500 + season.solos);
  const runs = entrants.map((entrant) =>
    runRace(strip.layout, [entrant], seed, { laps: 1, distance: strip.distance, film: options.film }),
  );
  const race = together(runs);

  const prize = (ship: number): number => SOLO_PRIZE[(race.reports[ship]?.place ?? 99) - 1] ?? 0;
  const payouts: Payout[] = entrants.map((_, ship) =>
    payoutOf([{ kind: 'prize', label: 'solo run', amount: prize(ship) }]),
  );
  const racers = season.racers.map((racer, index) => {
    const ship = entrants.findIndex((entrant) => entrant.id === racer.id);
    if (ship < 0) return racer;
    const flown = { ...racer, ledger: { ...racer.ledger, solos: [...racer.ledger.solos, race.reports[ship]?.place ?? entrants.length] } };
    const paid = give(flown, creditsOf(payouts[ship] as Payout));
    return { ...paid, garage: reroll(paid.garage, racerSeed(season.seed, index), true) };
  });
  const next: Season = { ...season, racers, solos: season.solos + 1 };
  return {
    season: visitShop(next, options.brains ?? stockBrains),
    race,
    entrants,
    payouts,
    scored: entrants.map(() => 0),
    cuts: [],
    round: season.round,
    layout: strip.layout,
    solo: season.solos + 1,
    strip,
  };
}

/** What a simulation says: the race about to be run, run several times on other dice, for one ship. */
export interface Rehearsal {
  readonly races: number;
  /** Where it finished, each time. */
  readonly places: readonly number[];
  readonly place: number;
  /** Seconds behind the winner, on average; nothing when it won. */
  readonly behind: number;
  readonly wrecks: number;
  readonly wide: number;
  /** Points and credits off the road, on average. */
  readonly points: number;
  readonly road: number;
  /** Who won, how often: racer ids, most often first. */
  readonly winners: readonly { readonly id: string; readonly wins: number }[];
}

/**
 * Run the race the season is waiting on, `SIM_RACES` times, and say how it
 * went for the player — with the ship and the route as they are now, the
 * rivals' ships as they are, and the rivals that steer going where they mean
 * to. Never on the dice the real race will use: it is a rehearsal, not a
 * look at the answer. `turn` is which rehearsal this is, so that the next is
 * different again.
 *
 * Nothing if what comes next is not a race.
 */
export function rehearse(season: Season, turn: number, layout: Layout = circuitOf(season)): Rehearsal | undefined {
  if (phaseOf(season) !== 'race') return undefined;
  const active = activeRacers(season);
  const entrants: Entrant[] = active.map((racer) => entrantOf(season, racer, layout));
  const me = entrants.findIndex((entrant) => entrant.id === playerOf(season).id);
  if (me < 0) return undefined;
  const grid = gridOf(season).map((id) => entrants.findIndex((entrant) => entrant.id === id));
  const weight = weightOf(season.round, shapeOf(season));
  const places: number[] = [];
  const wins = new Map<string, number>();
  let behind = 0;
  let wrecks = 0;
  let wide = 0;
  let points = 0;
  let road = 0;
  for (let i = 0; i < SIM_RACES; i += 1) {
    // A rehearsal is read, never watched: no film is kept of it.
    const race = runRace(layout, entrants, raceSeed(season.seed, 9000 + season.round * 131 + turn * 17 + i), {
      grid,
      film: false,
    });
    const report = race.reports[me];
    const winner = race.reports.find((r) => r.place === 1);
    if (report === undefined) continue;
    places.push(report.place);
    behind += Math.max(0, report.time - (winner?.time ?? report.time));
    wrecks += report.wrecks;
    wide += report.wide;
    points += (POINTS[report.place - 1] ?? 0) * weight;
    road += report.salvaged;
    const first = entrants[winner?.ship ?? -1]?.id;
    if (first !== undefined) wins.set(first, (wins.get(first) ?? 0) + 1);
  }
  const n = Math.max(1, places.length);
  return {
    races: places.length,
    places,
    place: places.reduce((sum, place) => sum + place, 0) / n,
    behind: behind / n,
    wrecks: wrecks / n,
    wide: wide / n,
    points: points / n,
    road: road / n,
    winners: [...wins].map(([id, count]) => ({ id, wins: count })).sort((a, b) => b.wins - a.wins),
  };
}

/** How a round is run, where that is anybody's choice. */
export interface RoundOptions {
  /**
   * Whether the race keeps its film. A season nobody watches runs the same
   * without one — every result the same, `race.frames` empty — in about half
   * the time. Left out, it is kept.
   */
  readonly film?: boolean | undefined;
  /** Whose brains shop and choose: the rivals' own, if left out. See `Brains`. */
  readonly brains?: Brains | undefined;
}

/**
 * Run whatever the season is waiting on. With `hold`, the last race of a
 * stage leaves the dash that follows it unflown — `dashDue` — for a person to
 * fly; without, the dash is flown by autopilots there and then.
 *
 * Asked for a round while the season waits on a person — a dash unflown, an
 * augment unchosen — it does that for them first and then runs the round:
 * nothing a person was owed is lost by not having been taken. Asked for one
 * when the season is over, it throws.
 *
 * **The cut falls on the race, not on the dash.** It used to fall after the
 * dash, on the table as the prizes left it, and the owner found that bad: a
 * reward run and then out. Now whoever the cut takes is gone before the dash
 * is lined up, and nobody flies one for a prize they will not get to use.
 */
export function playRound(
  season: Season,
  layout: Layout = circuitOf(season),
  hold = false,
  options: RoundOptions = {},
): RoundResult {
  switch (phaseOf(season)) {
    case 'over':
      // Nothing is left to run. Said loudly: a seventeenth race, scored and paid, is not a thing to do quietly.
      throw new Error('The season is over: there is no round left to play.');
    case 'augment':
      // An augment left unchosen, and somebody asks for the next round: one is taken for them.
      return playRound(chooseFor(season), layout, hold, options);
    case 'dash':
      // A dash left waiting, and somebody asks for the next round: fly it for them.
      return playRound(endStage(season, takesOf(finishDash(newDash(season, undefined, options))), options).season, undefined, hold, options);
    case 'pacing':
      return playPacing(season, layout, options);
    case 'solo':
      return playSolo(season, options);
    case 'race':
      break;
  }
  // Everybody has shopped already: a person in the garage, and everybody else when the round before ended.
  const active = activeRacers(season);
  const brains = options.brains ?? stockBrains;
  const entrants: Entrant[] = active.map((racer) => entrantOf(season, racer, layout, brains));
  const grid = gridOf(season).map((id) => entrants.findIndex((entrant) => entrant.id === id));
  const race = runRace(layout, entrants, raceSeed(season.seed, season.round), { grid, film: options.film });

  const shape = shapeOf(season);
  const weight = weightOf(season.round, shape);
  const payouts: Payout[] = [];
  const scored: number[] = [];
  // Where the race stands in the season, for the vault: a stage ending with it, and a stage end still to come.
  const ending = stageEnds(season.round, shape);
  const banking = shape.stageEnd.some((end) => end >= season.round + 1);
  const racers = season.racers.map((racer) => {
    const ship = entrants.findIndex((entrant) => entrant.id === racer.id);
    if (ship < 0) return racer;
    const report = race.reports[ship];
    const place = report?.place ?? entrants.length;
    const facts = {
      wrecks: report?.wrecks ?? 0,
      caused: report?.wrecksCaused ?? 0,
      gained: Math.max(0, grid.indexOf(ship) + 1 - place),
      stageEnds: ending,
      banking,
      purse: purseOf(season),
    };
    const payout = payoutFor(racer.garage, place, report?.salvaged ?? 0, facts);
    const points = (POINTS[place - 1] ?? 0) * weight;
    payouts[ship] = payout;
    scored[ship] = points;
    const ran = { ...racer, places: [...racer.places, place], ledger: raced(racer, place, report) };
    const paid = give(ran, [{ gives: 'points', from: 'race', label: 'race', amount: points }, ...creditsOf(payout), raceXp, ...studied(racer.garage)]);
    // A Tempo six: the momentum it ended on is where the next race starts. Anyone else carries none.
    const keeps = garageStats(racer.garage).carry;
    if (keeps) return { ...paid, garage: { ...paid.garage, momentum: report?.momentum ?? 0 } };
    if (paid.garage.momentum === undefined) return paid;
    const rest: { -readonly [K in keyof Garage]?: Garage[K] } = { ...paid.garage };
    delete rest.momentum;
    return { ...paid, garage: rest as Garage };
  });

  const round = season.round + 1;
  // Not every stage ends in a cut: the first does not, so that everybody sees a whole one.
  const table = standings({ ...season, racers }).filter((racer) => !racer.out);
  const cutting = cutSize(season.round, shape);
  const cuts = cutting > 0 ? table.slice(-cutting).map((racer) => racer.id) : [];
  const stay = racers.map((racer) => {
    if (cuts.includes(racer.id)) return { ...racer, out: true };
    // In the race a cut fell on, and still here: that is a cut survived, and what was in the bank as it fell.
    if (cuts.length === 0 || racer.out || !entrants.some((entrant) => entrant.id === racer.id)) return racer;
    return {
      ...racer,
      ledger: {
        ...racer.ledger,
        cutsSurvived: racer.ledger.cutsSurvived + 1,
        bankedAtCuts: [...racer.ledger.bankedAtCuts, racer.garage.credits],
      },
    };
  });
  // A person who is cut by this race has no season left to play: it stops
  // here, for them to be told, and `finishSeason` runs the rest of it without
  // them. A bot in the player's seat is cut like any rival and the season
  // runs on, so that a season nobody is watching is a whole one whoever went
  // out of it.
  const playerOut = stay.some((racer) => isHuman(racer) && cuts.includes(racer.id));
  const after: Season = {
    seed: season.seed,
    league: season.league,
    ...kept(season),
    round,
    racers: stay,
    over: playerOut,
    pacing: 0,
    solos: season.solos,
  };
  const result = { race, entrants, payouts, scored, cuts, round: season.round, layout };
  // Cut, and the season is over: there is no dash for a racer who is out.
  if (playerOut) return { ...result, season: after };

  // The last race of a stage but the last: the dash, for everybody the cut
  // left. A person flies it themselves, so the season stops here and waits.
  if (dashAfter(season.round, shape)) {
    if (hold) return { ...result, season: { ...after, dash: true } };
    const ended = endStage({ ...after, dash: true }, takesOf(finishDash(newDash({ ...after, dash: true }, undefined, options))), options);
    return { ...result, season: ended.season, dash: ended };
  }
  // The last race of a stage with no dash after it (a sprint's): the stage ends all the same.
  if (ending) return { ...result, season: closeStage(after, options) };

  const over = round >= shape.rounds;
  // A free look at a new shop for everyone still in.
  const next: Season = {
    ...after,
    over,
    racers: stay.map((racer, index) =>
      racer.out || over ? racer : { ...racer, garage: reroll(racer.garage, racerSeed(season.seed, index), true) },
    ),
  };
  return { ...result, season: over ? next : visitShop(next, brains) };
}

/** A racer's ledger with one more race in it: what it did. What it was paid is counted as it is given (`give`). */
function raced(racer: Racer, place: number, report: Race['reports'][number] | undefined): Ledger {
  const was = racer.ledger;
  const { parts, augments, bench } = racer.garage;
  const dealt = report?.wrecksCaused ?? 0;
  const taken = report?.wrecks ?? 0;
  const sets = { ...was.sets };
  for (const set of setsOf(parts, augments, bench).leagues) sets[set.key] = Math.max(sets[set.key], set.level);
  return {
    ...was,
    wins: was.wins + (place === 1 ? 1 : 0),
    podiums: was.podiums + (place <= 3 ? 1 : 0),
    wrecksDealt: was.wrecksDealt + dealt,
    wrecksTaken: was.wrecksTaken + taken,
    cleanRaces: was.cleanRaces + (dealt === 0 && taken === 0 ? 1 : 0),
    passes: was.passes + (report?.passes ?? 0),
    times: [...was.times, report?.time ?? 0],
    mods: Math.max(was.mods, parts.length),
    threeStars: Math.max(was.threeStars, parts.filter((part) => starsOf(part.copies) === 3).length),
    sets,
  };
}

// ---------------------------------------------------------------------------
// The dash, and the end of a stage
// ---------------------------------------------------------------------------

/** Whether the season is waiting on a dash: the last race of a stage has been run, and any cut it had has fallen. */
export const dashDue = (season: Season): boolean => season.dash === true && !season.over;

/** What is at the end of each road of the dash the season is waiting on: dealt for the stage that has just been raced. */
export const dashOf = (season: Season): Reward[] =>
  dealRewards(season.seed, stageOf(Math.max(0, season.round - 1), shapeOf(season)));

/** The order they are let go in: the bottom of the table first. That is the head start. */
export const dashOrder = (season: Season): readonly Racer[] =>
  [...standings(season)].filter((racer) => !racer.out).reverse();

/**
 * What each reward is worth to a racer. A credit is a credit; a copy of a part
 * is what it would have cost and half as much again, and more again if it is a
 * spare toward a star on a mod the racer already has — unless that mod has
 * every star, or there is nowhere to put the copy, and then it is the credits
 * it would be paid out as;
 * experience is nothing to a ship with nothing left to unlock; and a racer
 * who would be near the next cut, as the table stands, wants points above
 * anything.
 */
export function dashWorth(season: Season, racer: Racer, rewards: readonly Reward[]): number[] {
  const risk = atRisk(season, racer);
  const owned = new Set([...racer.garage.parts, ...racer.garage.bench].map((part) => part.id));
  return rewards.map((reward) => {
    if (reward.kind === 'points') return reward.amount * (risk ? DASH_WORTH_AT_RISK : DASH_WORTH.points);
    if (reward.kind === 'xp') return xpNeeded(racer.garage) === undefined ? 0 : reward.amount * DASH_WORTH.xp;
    if (reward.kind === 'part') {
      const id = reward.part ?? '';
      // Every star already, or nowhere to stand it: it would be paid out in credits, and is worth what they are.
      if (id === '' || !takesMod(racer.garage, id)) return reward.amount * DASH_WORTH.credits;
      return reward.amount * DASH_WORTH.part * (owned.has(id) ? DASH_WORTH_OWNED : 1);
    }
    return reward.amount * DASH_WORTH.credits;
  });
}

/**
 * Which reward each racer sets off for, in the order they are let go: the one
 * worth most to it that no racer ahead of it in the queue is already going
 * for. They are let go first, so they would be there first.
 *
 * **Unless it has the nerve, and the legs.** A rival whose brain has some
 * (`Brain.nerve`), who wants most a reward somebody ahead is already going
 * for, and whose ship is the quicker of the two, will that often go for it
 * anyway — on the dash's own dice — and is in `bold`. It races whoever is
 * ahead to it, and if it loses it has what is left.
 */
export function dashAims(
  season: Season,
  rewards: readonly Reward[],
  brains: Brains = stockBrains,
): { targets: Map<string, number>; bold: Set<string> } {
  /** Each reward somebody is going for, and the top speed of whoever it is. */
  const wanted = new Map<number, number>();
  const targets = new Map<string, number>();
  const bold = new Set<string>();
  const dice = makeRng(raceSeed(season.seed, 700 + season.round)).fork(5501);
  for (const racer of dashOrder(season)) {
    const worth = dashWorth(season, racer, rewards);
    let best = -1;
    let most = -Infinity;
    let top = -1;
    let topWorth = -Infinity;
    worth.forEach((value, leaf) => {
      if (value > topWorth) {
        topWorth = value;
        top = leaf;
      }
      if (wanted.has(leaf) || value <= most) return;
      most = value;
      best = leaf;
    });
    // One throw a racer whether it is used or not, so one racer's nerve never moves another's dice.
    const dared = dice.unitInterval() < (brains(racer, season)?.nerve ?? 0);
    const speed = garageStats(racer.garage).speed;
    if (dared && top >= 0 && top !== best && topWorth > most && speed > (wanted.get(top) ?? Infinity)) {
      targets.set(racer.id, top);
      bold.add(racer.id);
      continue;
    }
    targets.set(racer.id, Math.max(0, best));
    if (best >= 0) wanted.set(best, speed);
  }
  return { targets, bold };
}

/** Which reward each racer sets off for: see `dashAims`. */
export const dashTargets = (season: Season, rewards: readonly Reward[], brains: Brains = stockBrains): Map<string, number> =>
  dashAims(season, rewards, brains).targets;

/**
 * The dash, lined up. A person in the player's seat flies their own ship, for
 * the reward they chose — `target`, counted from the left — or, if they chose
 * nothing, the one a rival in their place would go for.
 */
export function newDash(season: Season, target?: number, options: RoundOptions = {}): Dash {
  const brains = options.brains ?? stockBrains;
  const rewards = dashOf(season);
  const { targets, bold } = dashAims(season, rewards, brains);
  return startDash(
    rewards,
    dashOrder(season).map((racer) => {
      const brain = brains(racer, season);
      return {
        id: racer.id,
        stats: garageStats(racer.garage),
        target: racer.isPlayer && target !== undefined ? target : (targets.get(racer.id) ?? 0),
        worth: dashWorth(season, racer, rewards),
        human: isHuman(racer),
        ...(bold.has(racer.id) ? { bold: true } : {}),
        ...(brain === undefined ? {} : { brakes: brain.brakes }),
      };
    }),
    raceSeed(season.seed, 700 + season.round),
  );
}

/** What the end of a stage did: the dash's prizes, handed over. */
export interface StageEnd {
  readonly season: Season;
  readonly takes: readonly DashTake[];
}

/**
 * The end of a stage: everybody is given what they took in the dash, and then
 * a new shop, augments, and the rivals to theirs. Nobody is cut here: the cut,
 * at the stages that have one, fell on the race before the dash was flown.
 */
export function endStage(season: Season, takes: readonly DashTake[], options: RoundOptions = {}): StageEnd {
  if (!dashDue(season)) return { season, takes: [] };
  const racers = season.racers.map((taker) => {
    const take = takes.find((t) => t.id === taker.id);
    if (take === undefined || take.amount <= 0 || taker.out) return taker;
    const prize: DashPrize = {
      kind: take.kind,
      amount: take.amount,
      leftover: take.leftover,
      ...(take.part === undefined ? {} : { part: take.part }),
    };
    // A copy with nowhere to go is paid out (`gain`): credits, from the dash, like any it hands over as credits.
    return give({ ...taker, ledger: { ...taker.ledger, dashes: [...taker.ledger.dashes, prize] } }, [dashGrant(take)]);
  });
  return { season: closeStage({ ...season, racers }, options), takes };
}

/**
 * What every stage but the last ends with, dash or no dash: plans for a
 * circuit that is about to be dealt again are dropped, everybody still in is
 * dealt a new shop, and everybody still in is offered augments — a rival takes
 * one on the spot, and the season waits for a person's choice.
 */
function closeStage(season: Season, options: RoundOptions): Season {
  const brains = options.brains ?? stockBrains;
  const { round } = season;
  // The circuit is dealt again for the new stage: a plan made for the old one is a plan for nothing.
  let racers = season.racers.map((racer) => (racer.out ? racer : { ...racer, garage: { ...racer.garage, plan: [] } }));
  const over = round >= shapeOf(season).rounds;

  // A free look at a new shop for everyone still in.
  racers = racers.map((racer, index) =>
    racer.out || over
      ? racer
      : { ...racer, garage: reroll(racer.garage, racerSeed(season.seed, index), true) },
  );

  // A Supply Line delivers: a copy of the mod nearest its next star, to everyone still in who holds one.
  racers = racers.map((racer) => (racer.out || over ? racer : supplied(racer)));

  // At the end of a stage, everyone still in is offered augments. A rival takes
  // one on the spot; a person is shown theirs, and the season waits for the choice.
  let offer: readonly string[] | undefined;
  if (!over) {
    const dealing: Season = { ...season, racers };
    const layout = circuitOf(dealing);
    racers = racers.map((racer, index) => {
      if (racer.out) return racer;
      const dealt = dealAugments(
        racer.garage.augments,
        slotWouldCount(racer.garage),
        makeRng(augmentSeed(season.seed, round - 1, index)),
        AUGMENT_CHOICES,
      );
      const brain = brains(racer, dealing);
      if (brain === undefined) {
        offer = dealt;
        return racer;
      }
      const taken = brain.augment(racer.garage, dealt, visitOf(dealing, racer, layout));
      return taken === undefined ? racer : withAugment(racer, taken);
    });
  }

  const next: Season = {
    seed: season.seed,
    league: season.league,
    ...kept(season),
    round,
    racers,
    over,
    pacing: 0,
    solos: season.solos,
    ...(offer === undefined ? {} : { offer }),
  };
  return over ? next : visitShop(next, brains);
}

/** A racer holding a Supply Line, given what it delivers at a stage end (`supplyGrant`); anybody else as they are. */
function supplied(racer: Racer): Racer {
  const grant = supplyGrant(racer.garage);
  if (grant.length === 0) return racer;
  const { garage, earned } = applyGrant(racer.garage, grant);
  return { ...racer, garage, ledger: { ...racer.ledger, earned: racer.ledger.earned + earned } };
}

/** A racer with an augment taken: whatever it hands over is handed over (`takeAugment`), and money it hands over is money earned. */
const withAugment = (racer: Racer, id: string): Racer =>
  racer.garage.augments.includes(id)
    ? racer
    : {
        ...racer,
        garage: takeAugment(racer.garage, id),
        ledger: { ...racer.ledger, earned: racer.ledger.earned + creditsIn(augmentGrant(augmentById(id))) },
      };

/** The experience a race or a pacing lap is worth. */
const raceXp: GrantLine = { gives: 'xp', from: 'race', label: 'race', amount: XP_PER_RACE };

/**
 * Hand a racer what it is given (grant.ts), by the one rule `applyGrant`
 * keeps: the garage takes what is the garage's, the points go on the table,
 * and every credit it came to is counted as earned.
 */
export function give(racer: Racer, grant: Grant): Racer {
  if (grant.length === 0) return racer;
  const { garage, points, earned } = applyGrant(racer.garage, grant);
  return { ...racer, points: racer.points + points, garage, ledger: { ...racer.ledger, earned: racer.ledger.earned + earned } };
}

/** The player takes one of the augments on offer, and the season moves on. */
export function chooseAugment(season: Season, id: string): Season {
  if (season.offer === undefined || !season.offer.includes(id)) return season;
  // Rebuilt without the offer, rather than with it set to nothing: a season
  // that is not waiting on a choice has no such field at all.
  return {
    seed: season.seed,
    league: season.league,
    ...kept(season),
    round: season.round,
    racers: season.racers.map((racer) => (racer.isPlayer ? withAugment(racer, id) : racer)),
    over: season.over,
    pacing: season.pacing,
    solos: season.solos,
  };
}

/** Whose judgement stands in for a person's when the season has to choose for them. */
const STAND_IN: Style = 'allrounder';

/**
 * **The rest of a season, run without the person who was cut from it.** A
 * person who is cut is told so and their season stops (`over`, with races
 * still to run). This runs what is left — the dash for those still in, their
 * augments and their shops, every race to the last — with nobody watching, so
 * that there is a champion to name and a final table to show. The person's
 * own row is untouched: their rank is where the cut left them.
 *
 * The same season back if it is not one of those: still being played, or
 * already run to its end.
 */
export function finishSeason(season: Season, options: RoundOptions = {}): Season {
  const shape = shapeOf(season);
  const cut = season.over && season.round < shape.rounds && season.racers.some((racer) => isHuman(racer) && racer.out);
  if (!cut) return season;
  // The race the cut fell on ended a stage, and what follows it — the dash, or the stage's end without one — never came.
  let now: Season = { ...season, over: false };
  if (dashAfter(season.round - 1, shape)) now = { ...now, dash: true };
  else if (stageEnds(season.round - 1, shape)) now = closeStage(now, { ...options, film: false });
  for (let guard = 0; guard < shape.rounds * 3 && !now.over; guard += 1) {
    now = playRound(now, undefined, false, { ...options, film: false }).season;
  }
  return now;
}

/** Who won a season that has been run to its end, or nobody if it has not. */
export const championOf = (season: Season): Racer | undefined =>
  season.over && season.round >= shapeOf(season).rounds ? standings(season)[0] : undefined;

/**
 * The season chooses an augment for a person who has not: the one a rival with
 * no particular leaning would take. For anything that runs a person's season
 * on without them — a script, a test, a season finished headless — so that
 * what they were offered is never simply dropped.
 */
export function chooseFor(season: Season): Season {
  if (season.offer === undefined) return season;
  const me = playerOf(season);
  const taken =
    brainOf(STAND_IN, season.league).augment(me.garage, season.offer, visitOf(season, me, circuitOf(season))) ?? season.offer[0];
  return taken === undefined ? season : chooseAugment(season, taken);
}

