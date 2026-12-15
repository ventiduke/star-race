// DESIGN.md's tables of numbers, written from the code.
//
//   npm run design-tables          rewrite every block in DESIGN.md
//   npm run design-tables -- --check   exit 1 if any block differs from a fresh render
//
// Between `<!-- table:NAME -->` and `<!-- /table:NAME -->` in DESIGN.md is a
// table this script writes: the parts, the sets, the abilities, the augments,
// the hulls, the money, the shop's odds and the shape of a season, each from the same
// numbers the game is played by (`src/arena/sim`) and in the same words its
// cards use (`describe.ts`). Nothing between the markers is edited by hand:
// `tests/arena/design-tables.test.ts` fails when a committed block is not what
// this renders, so a number changed in `tuning.ts` or `parts.ts` without
// running this fails the suite. The prose round the tables is still written by
// hand, and says why; the tables say what.
//
// A script, not part of the game: it may use the filesystem and console. The
// rendering is pure, so the test can call it.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { AUGMENTS, HULL_AUGMENTS } from '../src/arena/sim/augments';
import { abilityFact, abilityWhen, augmentText, describeText, partFacts, setShort } from '../src/arena/sim/describe';
import { HULL_IDS, HULL_NAME } from '../src/arena/sim/hulls';
import { CLASSES, CLASS_NAME, FACTIONS, FACTION_NAME, FACTION_ROLE, PARTS, type PartDef } from '../src/arena/sim/parts';
import {
  BASE_INCOME,
  BENCH_COST,
  BENCH_MOST,
  BENCH_START,
  COPIES_FOR,
  FACTION_SETS,
  HIT_GAIN,
  HULL_TRAITS,
  HIT_SLOW,
  HIT_SLOW_TIME,
  INTEREST_MOST,
  INTEREST_PER,
  KIT,
  LEAGUES,
  MOST_SLOTS,
  PLACE_INCOME,
  POINTS,
  REROLL_COST,
  SEASON_SHAPES,
  SELL_LOSS,
  SET_SIZES,
  SHOP_ODDS,
  SHOP_SIZE,
  SIM_COST,
  SOLO_PRIZE,
  START_CREDITS,
  START_SLOTS,
  TIER_COST,
  XP_BUY,
  XP_COST,
  XP_FOR,
  XP_PER_RACE,
  type SeasonLength,
} from '../src/arena/sim/tuning';

export const DESIGN_FILE = 'DESIGN.md';

const CREDIT = '◈';
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const cell = (text: string): string => text.replace(/\|/g, '\\|');

function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]): string => `| ${cells.map(cell).join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

/** What a part does at a star, in its card's words, without its type's line. */
const partAt = (part: PartDef, star: 1 | 2 | 3): string =>
  partFacts(part, star)
    .filter((fact) => fact.key !== 'type')
    .map((fact) => fact.short)
    .join(' · ');

function partsTable(): string {
  const rows = CLASSES.flatMap((cls) =>
    PARTS.filter((part) => part.cls === cls).map((part) => [
      `**${part.name}**`,
      CLASS_NAME[part.cls],
      FACTION_NAME[part.faction],
      `${part.tier}`,
      `${CREDIT} ${TIER_COST[part.tier - 1] ?? 0}`,
      partAt(part, 1),
      partAt(part, 2),
      partAt(part, 3),
    ]),
  );
  return [
    table(['Part', 'Type', 'Faction', 'Tier', 'A copy', '★', '★★', '★★★'], rows),
    '',
    `A navigation part (type Nav) also lets its racer choose the road at every fork. A star takes ${KIT} more copies: ★ is ${COPIES_FOR[0]}, ★★ ${COPIES_FOR[1]}, ★★★ ${COPIES_FOR[2]}.`,
  ].join('\n');
}

/**
 * The six navigation parts, each with its one thing more: the same words as
 * their rows in the parts table, here beside the prose that says what a
 * navigator is. It was written by hand, and three of its six rows had kept a
 * part's old speed after the balance pass changed it.
 */
function navTable(): string {
  const rows = PARTS.filter((part) => part.cls === 'nav').map((part) => [
    `**${part.name}**`,
    FACTION_NAME[part.faction],
    `${part.tier}`,
    `${CREDIT} ${TIER_COST[part.tier - 1] ?? 0}`,
    partAt(part, 1),
    partAt(part, 2),
    partAt(part, 3),
  ]);
  return table(['Part', 'Faction', 'Tier', 'A copy', '★', '★★', '★★★'], rows);
}

function abilitiesTable(): string {
  const rows = PARTS.filter((part) => part.ability !== undefined).map((part) => {
    const ability = part.ability as NonNullable<PartDef['ability']>;
    return [
      `**${part.name}**`,
      `${ability.charge}s`,
      abilityWhen(ability).replace(/\.$/, ''),
      ability.power.join(' / '),
      abilityFact(ability, 1).long,
    ];
  });
  return [
    table(['Part', 'Charges in', 'Fires when', 'Power ★ / ★★ / ★★★', 'At ★'], rows),
    '',
    `Every weapon hit that gets past the shield to the hull also slows the ship it lands on by ${pct(HIT_SLOW)} for ${HIT_SLOW_TIME}s (a Forge set's scorch is the stronger of the two, and lands on a shield too), and gives the ship that landed it +${pct(HIT_GAIN)} top speed for as long.`,
  ].join('\n');
}

function setsTable(): string {
  const head = ['Faction', 'What it is about', ...SET_SIZES.map((size) => `${size} of them`)];
  const rows = FACTIONS.map((faction) => [
    `**${FACTION_NAME[faction]}**`,
    FACTION_ROLE[faction],
    ...FACTION_SETS[faction].map((_, k) => setShort(faction, k + 1)),
  ]);
  return table(head, rows);
}

function hullsTable(): string {
  const rows = HULL_IDS.map((hull) => [`**${HULL_NAME[hull]}**`, HULL_TRAITS[hull].name, describeText(HULL_TRAITS[hull].gives)]);
  return table(['Hull', 'Its rule', 'What it does'], rows);
}

function augmentsTable(): string {
  const rows = [...AUGMENTS, ...HULL_AUGMENTS].map((augment) => [
    `**${augment.name}**`,
    augment.kind,
    augmentText(augment),
  ]);
  return table(['Augment', 'Kind', 'What it does'], rows);
}

function moneyTable(): string {
  const rows: string[][] = [
    ['Credits to start a season', `${CREDIT} ${START_CREDITS}`],
    ['Paid to everybody who starts a race', `${CREDIT} ${BASE_INCOME}`],
    ['On top, by place (1st, 2nd, …)', PLACE_INCOME.join(', ')],
    ['Interest', `${CREDIT} 1 for every ${INTEREST_PER} held as a race starts, up to ${INTEREST_MOST}`],
    ['A copy of a part, by tier', TIER_COST.map((c, k) => `tier ${k + 1}: ${CREDIT} ${c}`).join(', ')],
    ['A mod at ★★ / ★★★, in all', TIER_COST.map((c) => `${CREDIT} ${c * COPIES_FOR[1]} / ${c * COPIES_FOR[2]}`).join(', ')],
    ['A reroll of the shop', `${CREDIT} ${REROLL_COST}, ${SHOP_SIZE} cards`],
    ['Selling a mod', `what its copies cost, less ${SELL_LOSS}; a spare sells for what it cost`],
    ['Experience', `${XP_PER_RACE} a race; ${XP_BUY} for ${CREDIT} ${XP_COST}`],
    ['Experience for each slot after the first three', XP_FOR.join(', ')],
    ['Slots', `${START_SLOTS} to start, ${MOST_SLOTS} at most`],
    ['The bench', `${BENCH_START} places to start, ${BENCH_MOST} at most; one more for ${CREDIT} ${BENCH_COST.join(', ')}`],
    ['A solo run pays, by place', SOLO_PRIZE.join(', ')],
    ['A simulation (with a Race Uplink)', `${CREDIT} ${SIM_COST}`],
    ['Championship points, by place', POINTS.join(', ')],
  ];
  return table(['What', 'How much'], rows);
}

function oddsTable(): string {
  const rows = Object.entries(SHOP_ODDS).map(([slots, odds]) => [`${slots}`, ...odds.map(pct)]);
  return table(['Slots', 'Tier 1', 'Tier 2', 'Tier 3'], rows);
}

function seasonTable(length: SeasonLength): string {
  const shape = SEASON_SHAPES[length];
  let after = 0;
  const rows = shape.stages.map((stage, k) => {
    const from = after + 1;
    after += stage.races;
    const last = k === shape.stages.length - 1;
    const end: string[] = [];
    if (stage.cut > 0) end.push(`the ${stage.cut} with fewest points are cut`);
    if (stage.dash) end.push('the dash');
    if (!last) end.push('an augment each, new forks');
    else end.push('the season ends');
    return [
      `${k + 1}`,
      `${from}–${after}`,
      `${stage.forks}`,
      stage.grows ? 'yes' : 'no',
      `after race ${from + stage.solo - 1}`,
      stage.weight === 1 ? '×1' : `last race ×${stage.weight}`,
      stage.purse > 0 ? `${CREDIT} ${stage.purse} a race` : '—',
      end.join('; '),
    ];
  });
  return table(['Stage', 'Races', 'Forked sides', 'Ring grows', 'Solo run', 'Points', 'Purse', 'After its last race'], rows);
}

function leaguesTable(): string {
  const all = Object.values(LEAGUES);
  const row = (what: string, say: (league: (typeof all)[number]) => string): string[] => [what, ...all.map(say)];
  const yes = (v: number): string => (v === 1 ? 'yes' : 'no');
  const rows = [
    row('Buys experience (`levels`)', (l) => (l.levels === 1 ? 'yes' : '**never**')),
    row('Paid rerolls a visit, at most (`rerolls`)', (l) => `${l.rerolls}`),
    row('How wrong it is about a part (`misjudge`)', (l) => `${l.misjudge}`),
    row('What it wrongly believes a part is worth (`fancy`, seconds a race a star, one standard deviation)', (l) => `${l.fancy}`),
    row('How much of what a lap does not show it believes (`spread`)', (l) => (l.spread === 1 ? 'all of it' : `${l.spread}`)),
    row('How far it goes to be itself (`pride`, seconds a race a star)', (l) => `${l.pride}`),
    row('Sells and swaps (`sells`)', (l) => yes(l.sells)),
    row('Spends down before the end (`spends`)', (l) => yes(l.spends)),
    row('Credits it never spends (`idle`)', (l) => `${l.idle}`),
    row('Wants a navigator from visit (`navFrom`, from 0)', (l) => `${l.navFrom}`),
    row('Held to a share of its pace (`pace`)', (l) => (l.pace === 1 ? 'no' : `**${pct(l.pace)}**`)),
    row('Renown multiplied by (`renown`)', (l) => `${l.renown}`),
  ];
  return table(['', ...all.map((l) => l.name)], rows);
}

/** Every block, by name: what goes between its markers. */
export function renderTables(): Readonly<Record<string, string>> {
  return {
    parts: partsTable(),
    nav: navTable(),
    abilities: abilitiesTable(),
    sets: setsTable(),
    hulls: hullsTable(),
    augments: augmentsTable(),
    money: moneyTable(),
    'shop-odds': oddsTable(),
    'season-full': seasonTable('full'),
    'season-sprint': seasonTable('sprint'),
    leagues: leaguesTable(),
  };
}

const MARK = /<!-- table:([a-z-]+) -->\n([\s\S]*?)<!-- \/table:\1 -->/g;

/** The blocks a document holds now, by name. */
export function blocksIn(text: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const match of text.matchAll(MARK)) found[match[1] as string] = (match[2] as string).replace(/\n$/, '');
  return found;
}

/** The document with every block it has written again. A block it does not know is an error. */
export function withTables(text: string, tables = renderTables()): string {
  return text.replace(MARK, (_, name: string) => {
    const body = tables[name];
    if (body === undefined) throw new Error(`DESIGN.md has a block nobody renders: ${name}`);
    return `<!-- table:${name} -->\n${body}\n<!-- /table:${name} -->`;
  });
}

function main(): void {
  const text = readFileSync(DESIGN_FILE, 'utf8');
  const tables = renderTables();
  const missing = Object.keys(tables).filter((name) => !(name in blocksIn(text)));
  if (missing.length > 0) console.warn(`DESIGN.md has no block for: ${missing.join(', ')}`);
  const fresh = withTables(text, tables);
  if (process.argv.includes('--check')) {
    if (fresh !== text) {
      console.error('DESIGN.md: a table differs from the code. Run `npm run design-tables`.');
      process.exit(1);
    }
    console.log('DESIGN.md: every table is what the code says.');
    return;
  }
  writeFileSync(DESIGN_FILE, fresh);
  console.log(fresh === text ? 'DESIGN.md: no table changed.' : 'DESIGN.md: tables written again.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
