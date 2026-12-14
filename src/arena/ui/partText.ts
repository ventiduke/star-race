// What a part does, in words: the same few facts wherever a part is described —
// the garage's strip in full sentences, a card in the shop in as few words as
// will still carry the number.

import { CLASS_NAME, CLASS_ROLE, FACTION_NAME, STAT_NAME, type PartClass, type PartDef, type StatKey } from '../sim/parts';
import { KIT, SIM_COST, SIM_RACES } from '../sim/tuning';
import { CREDIT, FACTION_ICON } from './icons';

export const STATS: readonly StatKey[] = ['speed', 'accel', 'grip', 'hull', 'shield', 'reactor'];

const ABILITY_VERB: Record<string, string> = {
  boost: 's burn',
  repair: ' hull',
  laser: ' damage',
  missile: ' damage',
  mine: ' damage',
  emp: ' damage to all nearby',
};

/** What a part does at a star, as a short list of facts. */
export function factsOf(part: PartDef, star: 1 | 2 | 3): string[] {
  const facts: string[] = [];
  for (const key of STATS) {
    const values = part.stats?.[key];
    if (values !== undefined) facts.push(`+${values[star - 1]} ${STAT_NAME[key]}`);
  }
  if (part.ability !== undefined) {
    const { ability } = part;
    facts.push(
      `${ability.power[star - 1]}${ABILITY_VERB[ability.id] ?? ''} every ${ability.charge}s` +
        (ability.range === undefined ? '' : ` · reach ${ability.range}`),
    );
  }
  if (part.passive !== undefined) {
    const v = part.passive.value[star - 1] as number;
    const text: Record<string, string> = {
      brakes: `brakes ${Math.round(v * 100)}% harder`,
      steady: v === 0 ? 'never runs wide' : `runs wide ${Math.round((1 - v) * 100)}% less`,
      reflect: `throws back ${Math.round(v * 100)}% of weapon damage`,
      scoop: `tow ${Math.round(v * 100)}% stronger`,
      jam: `${Math.round(v * 100)}% of shots at it miss`,
      salvage: `+${v} ${CREDIT} after every race`,
      scan: `threads ${Math.round(v * 100)}% of debris fields untouched`,
      dodge: `${Math.round(v * 100)}% of all enemy fire misses — mines and pulses too`,
      survey: `outings give ×${v} — repairs, charge, the sling — and salvage pays double`,
      scout: `the Route screen shows where every rival is going, and can simulate the race: ${SIM_RACES} runs for ${CREDIT} ${SIM_COST}`,
    };
    facts.push(text[part.passive.id] ?? '');
  }
  // Said last and of every one of them: it is what the type is.
  if (part.cls === 'nav') facts.push('Nav: fitted, you choose your road at every fork');
  return facts;
}

/** A number of things, as the word for it: a rule is said in words, and the number in it is the sim's. */
const NUMBER_WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'] as const;
export const wordOf = (n: number): string => NUMBER_WORD[n] ?? String(n);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The rule of the shop, in two sentences: what a first copy does, and what the spares are for. */
export const RULE_LINE = `Buy a part and it fits. ${capital(wordOf(KIT))} spares add a star.`;

/** One number a part adds to the ship. */
export interface Chip {
  readonly key: StatKey;
  readonly value: number;
}

const ABILITY_SHORT: Record<string, (power: number, charge: number, range: number | undefined) => string> = {
  boost: (power, charge) => `Burns ${power}s every ${charge}s`,
  repair: (power, charge) => `Mends ${power} hull every ${charge}s`,
  laser: (power, charge, range) => `${power} damage every ${charge}s · reach ${range}`,
  missile: (power, charge, range) => `${power} damage every ${charge}s · reach ${range}`,
  mine: (power, charge) => `Mine: ${power} damage every ${charge}s`,
  emp: (power, charge, range) => `${power} damage to all within ${range} every ${charge}s`,
};

const PASSIVE_SHORT: Record<string, (v: number) => string> = {
  brakes: (v) => `Brakes ${Math.round(v * 100)}% harder`,
  steady: (v) => (v === 0 ? 'Never runs wide' : `Runs wide ${Math.round((1 - v) * 100)}% less`),
  reflect: (v) => `Throws back ${Math.round(v * 100)}% of weapon damage`,
  scoop: (v) => `Tow ${Math.round(v * 100)}% stronger`,
  jam: (v) => `${Math.round(v * 100)}% of shots at it miss`,
  salvage: (v) => `+${v} ${CREDIT} after every race`,
  scan: (v) => `Threads ${Math.round(v * 100)}% of debris fields`,
  dodge: (v) => `${Math.round(v * 100)}% of all enemy fire misses`,
  survey: (v) => `Outings give ×${v} · salvage pays double`,
  // What a simulation costs is on the button that runs one, and in `factsOf`: a card has two lines for this.
  scout: () => "Shows rivals' roads · simulates the race",
};

/**
 * What a part does at a star, for a card that has to be read at a glance
 * beside four others: its numbers as chips, whatever else it does in a short
 * line each, and what its type lets the ship do as a tag. Nothing `factsOf`
 * says is left out — only said shorter.
 */
export function cardFactsOf(part: PartDef, star: 1 | 2 | 3): { chips: Chip[]; lines: string[]; tags: string[] } {
  const chips: Chip[] = [];
  for (const key of STATS) {
    const values = part.stats?.[key];
    if (values !== undefined) chips.push({ key, value: values[star - 1] as number });
  }
  const lines: string[] = [];
  if (part.ability !== undefined) {
    const { ability } = part;
    const power = ability.power[star - 1] as number;
    lines.push(ABILITY_SHORT[ability.id]?.(power, ability.charge, ability.range) ?? `${power} every ${ability.charge}s`);
  }
  if (part.passive !== undefined) {
    const said = PASSIVE_SHORT[part.passive.id]?.(part.passive.value[star - 1] as number);
    if (said !== undefined) lines.push(said);
  }
  // What the type is, said of every one of them, and short enough to stand beside a number.
  const tags = part.cls === 'nav' ? ['Choose your road'] : [];
  return { chips, lines, tags };
}

/** A part's class colour, as the `--k` every part-coloured thing reads. */
export const classStyle = (cls: PartClass): string => `style="--k: var(--${cls})"`;

/** A part's type, and its faction as a button that opens what that set pays. */
export const tiesOf = (part: PartDef): string =>
  `<i class="typ" ${classStyle(part.cls)} title="${CLASS_ROLE[part.cls]}">${CLASS_NAME[part.cls]}</i>` +
  `<button class="lnk" data-do="league" data-k="${part.faction}"><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]}</button>`;
