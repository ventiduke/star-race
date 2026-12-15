// What a part does, in words: the same few facts wherever a part is described —
// the garage's strip in full sentences, a card in the shop in as few words as
// will still carry the number. Every one of them is the sim's `partFacts`
// (describe.ts), written from the part's numbers; this file only lays them out.

import { partFacts } from '../sim/describe';
import { CLASS_NAME, CLASS_ROLE, FACTION_NAME, type PartClass, type PartDef, type StatKey } from '../sim/parts';
import { KIT } from '../sim/tuning';
import { FACTION_ICON } from './icons';

export const STATS: readonly StatKey[] = ['speed', 'accel', 'grip', 'hull', 'shield', 'reactor'];

/** What a part does at a star, as a short list of facts. */
export const factsOf = (part: PartDef, star: 1 | 2 | 3): string[] => partFacts(part, star).map((fact) => fact.long);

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

/**
 * What a part does at a star, for a card that has to be read at a glance
 * beside four others: its numbers as chips, whatever else it does in a short
 * line each, and what its type lets the ship do as a tag. Nothing `factsOf`
 * says is left out — only said shorter.
 */
export function cardFactsOf(part: PartDef, star: 1 | 2 | 3): { chips: Chip[]; lines: string[]; tags: string[] } {
  const chips: Chip[] = [];
  const lines: string[] = [];
  const tags: string[] = [];
  for (const fact of partFacts(part, star)) {
    if (fact.stat !== undefined) chips.push({ key: fact.stat, value: fact.value ?? 0 });
    // What the type is, said of every one of them, and short enough to stand beside a number.
    else if (fact.key === 'type') tags.push(fact.short);
    else lines.push(fact.short);
  }
  return { chips, lines, tags };
}

/** A part's class colour, as the `--k` every part-coloured thing reads. */
export const classStyle = (cls: PartClass): string => `style="--k: var(--${cls})"`;

/** A part's type, and its faction as a button that opens what that set pays. */
export const tiesOf = (part: PartDef): string =>
  `<i class="typ" ${classStyle(part.cls)} title="${CLASS_ROLE[part.cls]}">${CLASS_NAME[part.cls]}</i>` +
  `<button class="lnk" data-do="league" data-k="${part.faction}"><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]}</button>`;
