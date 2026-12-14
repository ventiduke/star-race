// What a part does, in words: the same few facts wherever a part is described —
// the garage's strip, the shop's detail panel.

import { CLASS_NAME, CLASS_ROLE, FACTION_NAME, STAT_NAME, type PartClass, type PartDef, type StatKey } from '../sim/parts';
import { SIM_COST, SIM_RACES } from '../sim/tuning';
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

/** A part's class colour, as the `--k` every part-coloured thing reads. */
export const classStyle = (cls: PartClass): string => `style="--k: var(--${cls})"`;

/** A part's type, and its faction as a button that opens what that set pays. */
export const tiesOf = (part: PartDef): string =>
  `<i class="typ" ${classStyle(part.cls)} title="${CLASS_ROLE[part.cls]}">${CLASS_NAME[part.cls]}</i>` +
  `<button class="lnk" data-do="league" data-k="${part.faction}"><i class="fi">${FACTION_ICON[part.faction]}</i>${FACTION_NAME[part.faction]}</button>`;
