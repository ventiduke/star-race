// Contracts: three things to go and do, each a plain question asked of one
// season's summary.
//
// A contract is a predicate with a progress number: how much of it this
// season has done, and how much it wants. Nothing is carried from one season
// to the next — a contract that was not finished starts again. When a season
// is paid, the contracts it finished pay and are replaced by the next from a
// deck; one not done in `CONTRACT.seasons` seasons goes back in the deck and
// is replaced the same way. One contract may be swapped for the next, free,
// between seasons (`withSwap` in profile.ts says why not during one).
//
// **The deck.** Every contract once, shuffled by the repository's seeded
// generator from the number of the deck, and dealt in order by a counter the
// profile keeps: the same counter always deals the same contract, a contract
// that is already on the board is passed over, and every contract comes round
// once before any comes twice. The first deck starts with the three a new
// profile is given, already dealt, so none of them comes straight back.
//
// **Set aside, not lost.** A contract that names the one hull or league that
// can finish it (`only`) is set aside by a season that cannot (`fitFor`), and
// is the first dealt to a season that can. Without this and the seasons each
// is given, a player who never swapped ended with three contracts nobody
// could finish on the board for good: 0.11 finished a season in the middle of
// a Club field, against 1.54 with them (`npm run arena:renown`, the career
// column; DESIGN.md, "How fast it goes").
//
// **Only what a summary can honestly say.** Wrecking three rivals in one race,
// gaining five places from the grid, winning from the back row and winning a
// title without a reroll were all wanted and are not here: the season keeps
// its wrecks as a total, and keeps neither a grid nor a count of rerolls. A
// six-set is not here: with 36 parts it is a commitment a season seldom
// makes, and the scripts the deck is measured with never do.

import { makeRng } from '../../sim/rng';
import type { League } from '../sim/brain';
import { HULL_IDS, HULL_NAME, type HullId } from '../sim/hulls';
import type { SeasonSummary } from '../sim/summary';
import { LEAGUES, MOST_SLOTS } from '../sim/tuning';
import { CONTRACT } from './numbers';

export interface Progress {
  /** How much of it the season has done: never more than `need`. */
  readonly have: number;
  readonly need: number;
  readonly done: boolean;
}

export interface Contract {
  readonly id: string;
  readonly name: string;
  /** What to do, in a line. */
  readonly text: string;
  /** What it pays, before the league multiplies it. */
  readonly renown: number;
  /** Counted on what is held, so it can be undone before the season ends (selling a mod drops stars). */
  readonly held?: true;
  /** The one hull, or the one league, a season has to be flown on or in to finish it. Any, if not said. */
  readonly only?: { readonly hull?: HullId; readonly league?: League };
  /** How far one season has got with it: what it has, and what is wanted. */
  readonly measure: (summary: SeasonSummary) => readonly [have: number, need: number];
  /**
   * A full season's work: a sprint, with about half the races, seldom or never
   * finishes it (measured: see `PACING`). The pass says so beside it while a
   * sprint is chosen or flown; a sprint that does finish one is paid for it.
   */
  readonly full?: true;
}

/** How many contracts are active at a time. */
export const ACTIVE = 3;

const yes = (held: boolean): readonly [number, number] => [held ? 1 : 0, 1];
const most = (values: readonly number[]): number =>
  values.reduce((a, b) => Math.max(a, b), 0);
/** The longest run of wins in a row. */
export const winRun = (places: readonly number[]): number => {
  let best = 0;
  let run = 0;
  for (const place of places) {
    run = place === 1 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};
// What each pays is beside it, in three sizes: small for the ones a season
// that goes well does without trying, large for the ones that have to be
// built or raced for. See `PACING` below for what they were measured against.
const SMALL = 40;
const MIDDLE = 50;
const LARGE = 55;

/** A hull's hours are flown up to the first cut of the season they are flown in: race 8 of a full season, race 6 of a sprint. */
const onHull = (hull: HullId): Contract => ({
  id: `hull-${hull}`,
  name: `${HULL_NAME[hull]} hours`,
  text: `Fly the ${HULL_NAME[hull]} to the first cut`,
  renown: SMALL,
  only: { hull },
  measure: (s) => [s.hull === hull ? Math.min(s.races, s.firstCut) : 0, s.firstCut],
});

/**
 * PACING, as measured 2026-12-15 on the game as released: 100 seasons a row,
 * seeds 1000 on, a ladder script in the seat (`npm run arena:renown`). The
 * share of seasons in which each contract would have been finished had it
 * been active, for a casual buyer who rerolls in Rookie (top four 86 seasons
 * in a hundred), for one of the field's own brains in Club (45: the middle of
 * the field) and in Works (57), and for the searcher in Club (78):
 *
 *                 Rookie casual  Club rival  Club searcher  Works rival
 *   first-cut             94%        74%        89%        86%
 *   solo-five             80%        76%        95%        78%
 *   full-ship             15%        99%       100%       100%     (100% for anybody who buys experience)
 *   dash-mod              91%        64%        88%        79%
 *   three-sets            49%        95%       100%       100%
 *   win                   89%        63%        93%        73%
 *   podiums               90%        64%        91%        84%
 *   distance              86%        45%        78%        57%
 *   top-half              89%        54%        80%        69%
 *   solo-win              69%        43%        81%        51%
 *   dash-all              84%        45%        77%        55%     (flown by an autopilot: a hand may do worse)
 *   three-star           100%        61%        93%        78%
 *   nine-slots             2%        87%        98%        93%
 *   four-set              20%        77%        66%        72%
 *   clean                 74%        34%        34%        57%
 *   wrecker               52%        34%        46%        22%
 *   passes                94%        81%        95%        92%
 *   stars                 95%        52%        65%        60%
 *   hat-trick             78%        28%        74%        36%
 *   back-to-back          77%        28%        63%        25%
 *   final-podium          78%        30%        57%        36%
 *   champion              60%        11%        36%         7%
 *   two-fours              0%        17%        20%        10%
 *   banker                 1%         0%         0%         0%     (nobody who spends has 30 at a cut: it has to be meant)
 *   works-four              —          —          —        57%
 *
 * The dearest pays 55. Before the league, and before any contract, a season
 * pays the middle of the Club field 318 on average (`numbers.ts`), so no
 * contract is worth more than a fifth of one; the Works rival is paid 354
 * and the Rookie casual 473. Of a season that ends strictly mid-table, fourth
 * to seventh, with its own two contracts counted, the dearest is about a
 * seventh. The dearest paid 60 until there were six factions: the twelve Club
 * seasons `pacing.test.ts` flies then paid 294 (a fifth of it 58.8), because
 * with 36 parts a ship holds fewer stars and finishes fewer sets of four —
 * the Club rival finishes four-set in 52 seasons of a hundred (77 before),
 * two-fours in 1 (17), stars in 33 (52), hat-trick in 23 (28). The rest of
 * this table is as measured with four factions.
 *
 * A SPRINT (nine races, one cut, one dash), measured the same way, 60
 * seasons, 2026-12-15: every contract can be finished in one, and one is
 * seldom enough that the pass says so (`full`): `stars`, 5% of sprints for
 * the Club rival and 10% for the searcher (33% and 65% of full seasons).
 * The rest move less: passes 48% (81%), clean 23% (34%), hat-trick 12%
 * (23%), three-star 45% (61%); a sprint's one dash makes dash-all nearly
 * certain, and its 9 slots and its set of four come as often as a full
 * season's (four-set 53%, nine-slots 100%). The distance, dash-all,
 * final-podium and a hull's hours are asked of the season's own length:
 * every race of it, every dash of it, its last race, its first cut.
 *
 * Wanted, and not here because a season does not finish them often enough to
 * be worth a place: a whole season unwrecked (27% in Rookie, none in a
 * hundred in Club or Works — it is a title instead).
 */
export const CONTRACTS: readonly Contract[] = [
  {
    id: 'first-cut',
    name: 'Still here',
    text: 'Survive the first cut',
    renown: SMALL,
    measure: (s) => [Math.min(s.cutsSurvived, 1), 1],
  },
  {
    id: 'solo-five',
    name: 'Clear road',
    text: 'Finish two solo runs in the first five',
    renown: SMALL,
    measure: (s) => [Math.min(s.soloTopFive, 2), 2],
  },
  {
    id: 'full-ship',
    name: 'Full ship',
    text: 'Take eight mods to a grid',
    renown: SMALL,
    measure: (s) => [Math.min(s.modsRaced, 8), 8],
  },
  {
    id: 'dash-mod',
    name: 'Finders keepers',
    text: 'Take a mod from a dash',
    renown: SMALL,
    measure: (s) => [Math.min(s.dashKinds.part, 1), 1],
  },
  {
    id: 'three-sets',
    name: 'Three flags',
    text: 'Race three different sets in one season',
    renown: SMALL,
    measure: (s) => [Math.min(s.sets.length, 3), 3],
  },
  {
    id: 'win',
    name: 'First past the line',
    text: 'Win a race',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.wins, 1), 1],
  },
  {
    id: 'podiums',
    name: 'On the steps',
    text: 'Finish three races in the first three',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.podiums, 3), 3],
  },
  {
    id: 'distance',
    name: 'The whole distance',
    text: 'Survive every cut and fly every race',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.races, s.rounds), s.rounds],
  },
  {
    id: 'top-half',
    name: 'Top half',
    text: 'Finish the season fifth or better',
    renown: MIDDLE,
    measure: (s) => yes(s.complete && s.races > 0 && s.rank <= 5),
  },
  {
    id: 'solo-win',
    name: 'Alone and fastest',
    text: 'Win a solo run',
    renown: MIDDLE,
    measure: (s) => yes(s.soloPlaces.includes(1)),
  },
  {
    id: 'dash-all',
    name: 'Every prize',
    text: 'Reach a reward of your own in every dash',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.dashRewards, s.dashCount), s.dashCount],
  },
  {
    id: 'three-star',
    name: 'Three stars',
    text: 'Race a three-star mod',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.threeStarsRaced, 1), 1],
  },
  {
    id: 'nine-slots',
    name: 'Nine slots',
    text: `End a season with ${MOST_SLOTS} slots`,
    renown: MIDDLE,
    measure: (s) => [Math.min(s.slots, MOST_SLOTS), MOST_SLOTS],
  },
  {
    id: 'four-set',
    name: 'Four of a kind',
    text: 'Race a set of four',
    renown: MIDDLE,
    measure: (s) => [Math.min(most(s.sets.map((set) => set.level)), 2), 2],
  },
  {
    id: 'clean',
    name: 'Clean hands',
    text: 'Six races without wrecking or being wrecked',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.cleanRaces, 6), 6],
  },
  {
    id: 'wrecker',
    name: 'Wrecking crew',
    text: 'Wreck four rivals in a season',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.wrecksDealt, 4), 4],
  },
  {
    id: 'passes',
    name: 'Coming through',
    text: 'Pass 80 ships in a season',
    renown: MIDDLE,
    measure: (s) => [Math.min(s.passes, 80), 80],
  },
  {
    id: 'stars',
    name: 'Constellation',
    text: 'End a season holding 15 stars',
    renown: MIDDLE,
    held: true,
    full: true,
    measure: (s) => [Math.min(s.stars, 15), 15],
  },
  {
    id: 'hat-trick',
    name: 'Hat-trick',
    text: 'Win three races in a season',
    renown: LARGE,
    measure: (s) => [Math.min(s.wins, 3), 3],
  },
  {
    id: 'back-to-back',
    name: 'And again',
    text: 'Win two races running',
    renown: LARGE,
    measure: (s) => [Math.min(winRun(s.places), 2), 2],
  },
  {
    id: 'final-podium',
    name: 'Last race, first three',
    text: 'Finish the final race in the first three',
    renown: LARGE,
    measure: (s) => yes(s.races >= s.rounds && (s.places[s.rounds - 1] ?? 99) <= 3),
  },
  {
    id: 'champion',
    name: 'The title',
    text: 'Win the championship',
    renown: LARGE,
    measure: (s) => yes(s.champion),
  },
  {
    id: 'two-fours',
    name: 'Two houses',
    text: 'Race two different sets of four',
    renown: LARGE,
    measure: (s) => [Math.min(s.sets.filter((set) => set.level >= 2).length, 2), 2],
  },
  {
    id: 'banker',
    name: 'Money in the bank',
    text: 'Survive a cut holding 30 credits',
    renown: LARGE,
    measure: (s) => [Math.min(most(s.bankedAtCuts), 30), 30],
  },
  {
    id: 'works-four',
    name: 'Works papers',
    text: `Finish a ${LEAGUES.works.name} season in the top four`,
    renown: LARGE,
    only: { league: 'works' },
    measure: (s) => yes(s.league === 'works' && s.complete && s.races > 0 && s.rank <= 4),
  },
  ...HULL_IDS.map(onHull),
];

const BY_ID: ReadonlyMap<string, Contract> = new Map(
  CONTRACTS.map((contract) => [contract.id, contract]),
);

export const contractOf = (id: string): Contract | undefined => BY_ID.get(id);

/** How far a season has got with a contract. */
export function progressOf(contract: Contract, summary: SeasonSummary): Progress {
  const [got, need] = contract.measure(summary);
  const have = Math.max(0, Math.min(got, need));
  return { have, need, done: have >= need };
}

/** Whether a season on this hull, in this league, can finish a contract at all. */
export const canFinish = (contract: Contract, season: SeasonOf): boolean =>
  (contract.only?.hull === undefined || contract.only.hull === season.hull) &&
  (contract.only?.league === undefined || contract.only.league === season.league);

/** What a season is, as far as the contracts care: the hull it is flown on and the league it is flown in. */
export interface SeasonOf {
  readonly hull: HullId;
  readonly league: League;
}

/**
 * What a profile has to do before any deck is dealt: three a first season can
 * reach, each pointing at a different part of the game — the cut, the solo
 * run, and a ship with eight mods on it, which cannot be had without buying
 * experience: the one button a new player is slowest to find.
 */
export const STARTERS: readonly string[] = ['first-cut', 'solo-five', 'full-ship'];

/**
 * Deck `k`: every contract once, in an order that is the same for everybody.
 * The first deck starts with the three every profile starts on — they have
 * been dealt — so that none of them comes straight back as a fourth.
 */
function deckOf(k: number): readonly string[] {
  const rng = makeRng((0xc0417ac7 ^ Math.imul(k + 1, 0x9e3779b9)) >>> 0);
  const deck = CONTRACTS.map((contract) => contract.id).filter(
    (id) => k > 0 || !STARTERS.includes(id),
  );
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.unitInterval() * (i + 1));
    [deck[i], deck[j]] = [deck[j] as string, deck[i] as string];
  }
  return k > 0 ? deck : [...STARTERS, ...deck];
}

/**
 * The next contract from the deck: the one the counter deals, or the first
 * after it that is not one of `avoid`. `counter` comes back moved past
 * whatever was dealt.
 */
export function drawContract(
  counter: number,
  avoid: readonly string[],
): { readonly id: string; readonly counter: number } {
  const size = CONTRACTS.length;
  let at = Number.isFinite(counter) ? Math.max(0, Math.floor(counter)) : 0;
  // Two decks is enough to pass over anything that can be avoided and still find one.
  for (let guard = 0; guard < size * 2; guard += 1) {
    const id = deckOf(Math.floor(at / size))[at % size] as string;
    at += 1;
    if (!avoid.includes(id)) return { id, counter: at };
  }
  return { id: (CONTRACTS[0] as Contract).id, counter: at };
}

/** What is active, and where the deck stands. */
export interface ContractState {
  /** The contracts to do: `ACTIVE` of them, no two the same. */
  readonly active: readonly string[];
  /** Place by place, the seasons each active contract has been paid without being done: it goes at `CONTRACT.seasons`. */
  readonly held: readonly number[];
  /**
   * Contracts set aside, oldest first: dealt — or on the board — for a season
   * that could not finish them (another hull's hours, a league's papers).
   * Not lost: they are the first dealt again, to a season that can.
   */
  readonly aside: readonly string[];
  /** How many have been dealt from the deck. */
  readonly drawn: number;
  /** Whether this season's free swap has been used. */
  readonly swapped: boolean;
}

const FRESH: readonly number[] = Array.from({ length: ACTIVE }, () => 0);

export const NEW_CONTRACTS: ContractState = {
  active: STARTERS,
  held: FRESH,
  aside: [],
  drawn: STARTERS.length,
  swapped: false,
};

/** Where a dealing stands while places are being filled: what is set aside, and the deck's counter. */
interface Dealing {
  aside: string[];
  drawn: number;
}

/**
 * One contract for a place: the oldest set aside that `fits` and is not one of
 * `avoid`; else the next from the deck that is neither, any it passes that do
 * not fit being set aside on the way.
 */
function deal(
  dealing: Dealing,
  avoid: readonly string[],
  fits: (contract: Contract) => boolean,
): string {
  const back = dealing.aside.findIndex(
    (id) =>
      !avoid.includes(id) &&
      contractOf(id) !== undefined &&
      fits(contractOf(id) as Contract),
  );
  if (back >= 0) return dealing.aside.splice(back, 1)[0] as string;
  const skip = [...avoid, ...dealing.aside];
  // Only a handful of contracts can be unfit for a season: this always ends long before the guard.
  for (let guard = 0; guard <= CONTRACTS.length; guard += 1) {
    const next = drawContract(dealing.drawn, skip);
    dealing.drawn = next.counter;
    const contract = contractOf(next.id);
    if (contract !== undefined && fits(contract)) return next.id;
    dealing.aside.push(next.id);
    skip.push(next.id);
  }
  return (
    CONTRACTS.find((contract) => !skip.includes(contract.id) && fits(contract)) ??
    (CONTRACTS[0] as Contract)
  ).id;
}

const ANY = (): boolean => true;

/** A contract state out of anything: unknown and repeated contracts go, and the deck fills the places they leave. */
export function contractsFrom(value: unknown): ContractState {
  const raw =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  if (raw === undefined) return NEW_CONTRACTS;
  const list = Array.isArray(raw['active']) ? (raw['active'] as unknown[]) : [];
  const heldRaw = Array.isArray(raw['held']) ? (raw['held'] as unknown[]) : [];
  const active: string[] = [];
  const held: number[] = [];
  list.forEach((id, i) => {
    if (
      typeof id === 'string' &&
      BY_ID.has(id) &&
      !active.includes(id) &&
      active.length < ACTIVE
    ) {
      active.push(id);
      const seasons = heldRaw[i];
      held.push(
        typeof seasons === 'number' && Number.isFinite(seasons)
          ? Math.max(0, Math.min(CONTRACT.seasons - 1, Math.floor(seasons)))
          : 0,
      );
    }
  });
  const asideRaw = Array.isArray(raw['aside']) ? (raw['aside'] as unknown[]) : [];
  const aside: string[] = [];
  for (const id of asideRaw)
    if (
      typeof id === 'string' &&
      BY_ID.has(id) &&
      !active.includes(id) &&
      !aside.includes(id)
    )
      aside.push(id);
  const drawnRaw = raw['drawn'];
  const dealing: Dealing = {
    aside,
    drawn:
      typeof drawnRaw === 'number' && Number.isFinite(drawnRaw)
        ? Math.max(0, Math.floor(drawnRaw))
        : 0,
  };
  while (active.length < ACTIVE) {
    active.push(deal(dealing, active, ANY));
    held.push(0);
  }
  return {
    active,
    held,
    aside: dealing.aside,
    drawn: dealing.drawn,
    swapped: raw['swapped'] === true,
  };
}

/**
 * The contracts as a season sees them: each one on the board that this season
 * cannot finish is set aside, and its place dealt again — the oldest set aside
 * that this season can finish, or the next from the deck that it can. The same
 * state back when every one fits. Pure, and the same for the same season, so
 * the screen a season starts from, the garage, the results and the pay all
 * read the same three.
 */
export function fitFor(state: ContractState, season: SeasonOf): ContractState {
  const fits = (contract: Contract): boolean => canFinish(contract, season);
  const unfit = (id: string): boolean => {
    const contract = contractOf(id);
    return contract !== undefined && !fits(contract);
  };
  if (!state.active.some(unfit)) return state;
  const dealing: Dealing = { aside: [...state.aside], drawn: state.drawn };
  const active = [...state.active];
  const held = [...state.held];
  active.forEach((id, slot) => {
    if (!unfit(id)) return;
    dealing.aside.push(id);
    active[slot] = deal(dealing, active, fits);
    held[slot] = 0;
  });
  return { ...state, active, held, aside: dealing.aside, drawn: dealing.drawn };
}

/** The contracts a season finished, of those that are active. */
export const finishedBy = (
  state: ContractState,
  summary: SeasonSummary,
): readonly Contract[] =>
  state.active.flatMap((id) => {
    const contract = contractOf(id);
    return contract !== undefined && progressOf(contract, summary).done ? [contract] : [];
  });

/** A place on the board that changed hands when a season was paid: what was there, and what is now. */
export interface Change {
  readonly id: string;
  readonly by: string;
}

/**
 * A season has been paid: every contract in `done` gives its place to the
 * next — the oldest set aside, or the next from the deck; never one that is
 * active, nor one that has just been finished — and the free swap comes back.
 * Every other contract has been held a season longer, if `aged` (a season in
 * which no round was flown is not counted), and one that has now been held
 * `CONTRACT.seasons` goes back in the deck, its place dealt again: `rested`.
 */
export function replaceDone(
  state: ContractState,
  done: readonly string[],
  aged = true,
): {
  readonly state: ContractState;
  readonly replaced: readonly Change[];
  readonly rested: readonly Change[];
} {
  const dealing: Dealing = { aside: [...state.aside], drawn: state.drawn };
  const active = [...state.active];
  const held = active.map((_, slot) => state.held[slot] ?? 0);
  const replaced: Change[] = [];
  const rested: Change[] = [];
  // Nothing that was on the board comes straight back onto it: not what was finished, nor what was rested.
  const was = [...state.active];
  active.forEach((id, slot) => {
    if (done.includes(id)) {
      const by = deal(dealing, [...active, ...was], ANY);
      active[slot] = by;
      held[slot] = 0;
      replaced.push({ id, by });
      return;
    }
    const seasons = (held[slot] ?? 0) + (aged ? 1 : 0);
    if (seasons < CONTRACT.seasons) {
      held[slot] = seasons;
      return;
    }
    const by = deal(dealing, [...active, ...was], ANY);
    active[slot] = by;
    held[slot] = 0;
    rested.push({ id, by });
  });
  return {
    state: { active, held, aside: dealing.aside, drawn: dealing.drawn, swapped: false },
    replaced,
    rested,
  };
}

/**
 * Swap the contract in a place for the next one this season can finish: once
 * a season, free. The one swapped away goes back in the deck. The same state
 * back if the swap has been used, or there is no such place.
 */
export function swapContract(
  state: ContractState,
  slot: number,
  season?: SeasonOf,
): ContractState {
  if (state.swapped || !Number.isInteger(slot) || slot < 0 || slot >= state.active.length)
    return state;
  const dealing: Dealing = { aside: [...state.aside], drawn: state.drawn };
  const was = state.active[slot] as string;
  const by = deal(
    dealing,
    [...state.active, was],
    season === undefined ? ANY : (contract) => canFinish(contract, season),
  );
  return {
    active: state.active.map((id, i) => (i === slot ? by : id)),
    held: state.active.map((_, i) => (i === slot ? 0 : (state.held[i] ?? 0))),
    aside: dealing.aside,
    drawn: dealing.drawn,
    swapped: true,
  };
}
