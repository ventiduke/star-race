// The codex: every word the game uses for its own things, each said in a
// sentence or two — and, where there is a number in it, the number is the
// game's own, read from where the rules keep it, as describe.ts does for a
// part. Retune a rule and the codex says the new one.
//
// Reached from the settings sheet, from the shop's bar and from the pass: the
// three places its words are used most. Each entry has an id, so a screen can
// open the codex at the word it is about.
//
// Pure: strings only. The page draws them.

import { CONTRACT, PASS, RENOWN } from '../meta/numbers';
import { CONTRACTS } from '../meta/contracts';
import { AUGMENTS } from '../sim/augments';
import { CREDIT, hullText } from '../sim/describe';
import { costOf } from '../sim/garage';
import { HULL_IDS, HULL_NAME } from '../sim/hulls';
import { CLASSES, CLASS_NAME, FACTIONS, FACTION_NAME, PARTS } from '../sim/parts';
import {
  AUGMENT_CHOICES,
  BASE_INCOME,
  BENCH_COST,
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  CUT_AFTER,
  CUT_COUNT,
  DASH_AFTER,
  DASH_FORKS,
  DASH_TIMER,
  FIELD,
  FINAL_WEIGHT,
  FORKS_BY_STAGE,
  INTEREST_MOST,
  INTEREST_PER,
  KIT,
  LEAGUES,
  MOST_SLOTS,
  PACE_HANDICAP,
  PACING_LAPS,
  PLACE_INCOME,
  POINTS,
  REROLL_COST,
  ROUNDS,
  SELL_LOSS,
  SET_SIZES,
  SHOP_SIZE,
  SOLO_PRIZE,
  STAGES,
  START_SLOTS,
  XP_BUY,
  XP_COST,
  XP_FOR,
  XP_PER_RACE,
} from '../sim/tuning';
import { wordOf } from './partText';

/** One word, and what it means. */
export interface CodexEntry {
  /** For a screen to open the codex at it. */
  readonly id: string;
  readonly word: string;
  /** A sentence or two. Plain text. */
  readonly text: string;
}

export interface CodexGroup {
  readonly name: string;
  readonly entries: readonly CodexEntry[];
}

/** A few things as a phrase: "a", "a and b", "a, b and c". */
const listed = (things: readonly (string | number)[]): string =>
  things.length <= 1 ? String(things[0] ?? '') : `${things.slice(0, -1).join(', ')} and ${String(things[things.length - 1])}`;
const stars = (n: number): string => '★'.repeat(n);
/** A rule's sentence run into another: its first letter small, unless it is a number's sign. */
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const unique = (values: readonly number[]): number[] => [...new Set(values)].sort((a, b) => a - b);
/** "2, 3 or 4". */
const either = (values: readonly number[]): string =>
  values.length <= 1 ? String(values[0] ?? '') : `${values.slice(0, -1).join(', ')} or ${String(values[values.length - 1])}`;
const ordinal = (n: number): string => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** Every word, in the four groups a player meets them in: the ship, the money, the season, and the pass. */
export function codex(): readonly CodexGroup[] {
  const prices = unique(PARTS.map((part) => costOf(part.id)));
  const two = SET_SIZES[0];
  const four = SET_SIZES[SET_SIZES.length - 1] ?? two;
  const placePay = PLACE_INCOME.map((pay, i) => ({ pay, place: i + 1 })).filter((one) => one.pay > 0);
  const contractPay = unique(CONTRACTS.map((contract) => contract.renown));
  const firstForks = FORKS_BY_STAGE.findIndex((n) => n > 0);
  const forks = FORKS_BY_STAGE.filter((n) => n > 0);
  const leagues = Object.values(LEAGUES);
  const solo = STAGES[0]?.solo ?? 0;
  const grows = STAGES.filter((stage) => stage.grows).length;
  // How many are left after each cut, from the whole field: ten, seven, four.
  const left = STAGES.filter((stage) => stage.cut > 0).reduce<number[]>((sizes, stage) => [...sizes, (sizes[sizes.length - 1] ?? FIELD) - stage.cut], [FIELD]);
  const emblems = AUGMENTS.filter((augment) => augment.kind === 'emblem').length;
  const raceRenown = RENOWN.race;

  return [
    {
      name: 'Your ship',
      entries: [
        {
          id: 'part',
          word: 'Part',
          text: `What the shop sells, one copy at a time, for ${CREDIT} ${either(prices)}. There are ${PARTS.length}: one of each type from each faction.`,
        },
        {
          id: 'mod',
          word: 'Mod',
          text: `The first copy of a part: a ${stars(1)} mod that goes straight into the first free slot and races. With no slot free it waits on the bench.`,
        },
        {
          id: 'spare',
          word: 'Spare',
          text: `Another copy of a mod you have. It waits on the bench, a place each, and does nothing while it waits.`,
        },
        {
          id: 'star',
          word: 'Star',
          text: `${capital(wordOf(KIT))} spares fold into their mod for another star: ${stars(2)} at ${COPIES_FOR[1]} copies, ${stars(3)} at ${COPIES_FOR[2]}. A mod with every star is not dealt again.`,
        },
        {
          id: 'kit',
          word: 'Kit',
          text: `The ${wordOf(KIT)} spares a star takes. The copy that finishes a kit needs no free place: it gives places back.`,
        },
        {
          id: 'slot',
          word: 'Slot',
          text: `A place on the ship for one mod: ${START_SLOTS} to start, ${MOST_SLOTS} at most. Each level earns a slot or a bench place.`,
        },
        {
          id: 'bench',
          word: 'Bench',
          text: `Where spares, and mods with no slot, wait: ${BENCH_START} places to start, ${BENCH_MOST} at most (a level, or ${CREDIT} ${BENCH_COST[0]}). Nothing on it races or counts toward a set.`,
        },
        {
          id: 'type',
          word: 'Type',
          text: `What a part does, and its colour: ${listed(CLASSES.map((cls) => CLASS_NAME[cls]))}. Flying several of one type pays nothing extra.`,
        },
        {
          id: 'faction',
          word: 'Faction',
          text: `Who built a part, and its shape: ${listed(FACTIONS.map((faction) => FACTION_NAME[faction]))}. Each makes one part of every type.`,
        },
        {
          id: 'set',
          word: 'Set',
          text: `${capital(wordOf(two))} mods of one faction on the ship pay a bonus, and ${wordOf(four)} pay more. A set counts each mod once whatever its stars, an emblem as one, and never the bench.`,
        },
        {
          id: 'step',
          word: 'Set step',
          text: `One level of a set: "${FACTION_NAME[FACTIONS[0] ?? 'helix']} 1/${two}" on a card is how many you fly toward the next step, and the words after it are what that step gives. The step at ${wordOf(four)} replaces the one at ${wordOf(two)}.`,
        },
        {
          id: 'hull',
          word: 'Hull',
          text: `Chosen before a season, kept for all of it, and never locked. ${HULL_IDS.map((hull) => `${HULL_NAME[hull]}: ${lower(hullText(hull).replace(/\.$/, ''))}`).join('; ')}.`,
        },
      ],
    },
    {
      name: 'Money',
      entries: [
        {
          id: 'credits',
          word: `Credits ${CREDIT}`,
          text: `What parts are bought with. Every race pays ${BASE_INCOME}, and ${listed(placePay.map((one) => one.pay))} more for ${listed(placePay.map((one) => ordinal(one.place)))}.`,
        },
        {
          id: 'interest',
          word: 'Interest',
          text: `Every ${CREDIT} ${INTEREST_PER} held when a race is paid earns 1 more, up to ${INTEREST_MOST} (an augment can raise that). Saving is a choice, not a mistake.`,
        },
        {
          id: 'reroll',
          word: 'Reroll',
          text: `${CREDIT} ${REROLL_COST} for ${wordOf(SHOP_SIZE)} new offers in place of the ones in the shop. The shop is dealt afresh after every race anyway.`,
        },
        {
          id: 'xp',
          word: 'XP and level',
          text: `Every race and warm-up gives ${XP_PER_RACE} XP, and ${CREDIT} ${XP_COST} buys ${XP_BUY}. A level takes ${either(XP_FOR.slice(0, 3))} XP and more after, and unlocks a slot or a bench place.`,
        },
        {
          id: 'sell',
          word: 'Sell',
          text: `A mod sells for what its copies cost, less ${SELL_LOSS}, and its spares go with it. A spare on its own sells for what it cost.`,
        },
      ],
    },
    {
      name: 'The season',
      entries: [
        {
          id: 'pacing',
          word: 'Pacing lap',
          text: `${capital(wordOf(PACING_LAPS))} warm-up laps before race 1, against two pace ships held to ${Math.round(PACE_HANDICAP * 100)}% pace: you win every one. Each pays a winner's money and scores nothing.`,
        },
        {
          id: 'points',
          word: 'Points',
          text: `A race scores ${POINTS.slice(0, 3).join(', ')} … ${POINTS[POINTS.length - 1] ?? 1} by place, and the last race ${FINAL_WEIGHT === 2 ? 'counts double' : `counts ×${FINAL_WEIGHT}`}. The most points after race ${ROUNDS} is champion.`,
        },
        {
          id: 'stage',
          word: 'Stage',
          text: `${capital(wordOf(STAGES[0]?.races ?? 0))} races; ${wordOf(STAGES.length)} stages make the season's ${ROUNDS}. The ring grows in the middle of the first ${wordOf(grows)}, and every stage but the last ends with the dash and an augment.`,
        },
        {
          id: 'solo',
          word: 'Solo run',
          text: `After ${wordOf(solo)} of a stage's races, every ship flies a straight strip of obstacles alone, against the clock. No points; the fastest ${wordOf(SOLO_PRIZE.length)} are paid ${SOLO_PRIZE.join(', ')}.`,
        },
        {
          id: 'dash',
          word: 'Dash',
          text: `After races ${listed(DASH_AFTER)}: a road seen from above that forks into ${2 ** DASH_FORKS} rewards, one ship to each, in ${DASH_TIMER} seconds. You steer it: left, right, both to brake.`,
        },
        {
          id: 'cut',
          word: 'Cut',
          text: `After races ${listed(CUT_AFTER)} the ${wordOf(CUT_COUNT)} with the fewest points are out: ${left.join(', then ')} ships. The season is flown to its end without them.`,
        },
        {
          id: 'augment',
          word: 'Augment',
          text: `At the end of each stage but the last, everyone still in is offered ${AUGMENT_CHOICES} and keeps one for the rest of the season.`,
        },
        {
          id: 'emblem',
          word: 'Emblem',
          text: `An augment, one for each of the ${wordOf(emblems)} factions, that counts as one more mod of it toward its set.`,
        },
        {
          id: 'fork',
          word: 'Fork',
          text: `From stage ${firstForks + 1} the circuit forks on ${listed(forks)} sides, dealt afresh each stage. A Nav part lets you choose the way; with none, a ship takes one at random.`,
        },
        {
          id: 'league',
          word: 'League',
          text: `How well the rivals shop: ${listed(leagues.map((league) => `${league.name} (Renown ×${league.renown})`))}. The same pay and parts in each.`,
        },
      ],
    },
    {
      name: 'The pass',
      entries: [
        {
          id: 'renown',
          word: 'Renown',
          text: `Earned by every race (${raceRenown[0]} for a win), solo run, dash reward, cut survived (${RENOWN.cut}), final place, contract and first season on a hull (${RENOWN.hull}), times the league, and paid into the pass when the season ends. It never changes a race.`,
        },
        {
          id: 'tier',
          word: 'Tier',
          text: `The pass has ${PASS.tiers}: tier n costs ${PASS.base} + ${PASS.step}·n Renown and gives one thing to wear. After the last, every ${PASS.lap} Renown is a lap of the pass.`,
        },
        {
          id: 'contract',
          word: 'Contract',
          text: `Three at a time, each asking something of one season, for ${either(contractPay)} Renown. One not done in ${wordOf(CONTRACT.seasons)} seasons goes back in the deck; one may be swapped, free, before a season.`,
        },
      ],
    },
  ];
}

/** Every entry, by its id: for a screen that opens the codex at a word. */
export const codexIds = (): readonly string[] => codex().flatMap((group) => group.entries.map((entry) => entry.id));
