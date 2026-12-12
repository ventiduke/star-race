// What happened in a segment, as the broadcast layer wants it: a short line for
// the radio, a tone for the colour, the part it was about, and when.
//
// The simulation's own account of a race is `momentsOf` in `src/sim/debrief.ts`
// — that is where "ran wide, and why" is worked out, and it never reads ahead of
// the tick it describes. This file only turns those into words on a screen: who
// says it, what colour it is, and whether it earns a mark on the film strip.

import { momentsOf, type Moment, type MomentKind } from '../sim/debrief';
import type { Entrant } from '../sim/field';
import type { Segment } from '../sim/segment';
import type { Track } from '../sim/track';
import type { Tone } from './hud';

export interface Callout {
  readonly tick: number;
  /** Index into the field. */
  readonly ship: number;
  readonly kind: MomentKind;
  readonly tone: Tone;
  /** Who is speaking: the pit wall, race control, the ship's own systems. */
  readonly who: string;
  readonly text: string;
  /** The part it is about, as an index into that ship's build. */
  readonly part?: number | undefined;
  /** Worth a mark on the film strip, not only a line on the radio. */
  readonly marked: boolean;
  /** How much it matters: a louder line is not talked over by a quieter one. */
  readonly weight: number;
}

/** Who says each kind of thing, how loud it is, and whether the strip keeps it. */
const VOICE: Record<MomentKind, { who: string; weight: number; marked: boolean }> = {
  wide: { who: 'Pit wall', weight: 3, marked: true },
  wall: { who: 'Pit wall', weight: 4, marked: true },
  recovered: { who: 'Pit wall', weight: 1, marked: false },
  'crew-spent': { who: 'Crew', weight: 3, marked: true },
  'crew-back': { who: 'Crew', weight: 1, marked: false },
  'shields-down': { who: 'Systems', weight: 3, marked: true },
  'shields-back': { who: 'Systems', weight: 1, marked: false },
  'part-hit': { who: 'Systems', weight: 4, marked: true },
  fired: { who: 'Systems', weight: 3, marked: true },
  hit: { who: 'Race control', weight: 4, marked: true },
  boost: { who: 'Systems', weight: 3, marked: true },
  overtake: { who: 'Race control', weight: 3, marked: true },
  overtaken: { who: 'Race control', weight: 3, marked: true },
  sector: { who: 'Timing', weight: 2, marked: false },
  salvage: { who: 'Systems', weight: 2, marked: true },
  'charge-full': { who: 'Systems', weight: 1, marked: false },
};

/** The kinds that are the ship spending something it bought, whatever came of it. */
const SPENT: ReadonlySet<MomentKind> = new Set(['fired', 'boost']);

function toneOf(moment: Moment): Tone {
  if (SPENT.has(moment.kind)) return 'hot';
  if (moment.tone === 'good') return 'good';
  if (moment.tone === 'bad') {
    // Losing the line is a warning; being hit or broken is the red.
    return moment.kind === 'wide' || moment.kind === 'overtaken' || moment.kind === 'crew-spent'
      ? 'warn'
      : 'bad';
  }
  return '';
}

/** Every callout of a segment, in the order they happen. */
export function calloutsOf(
  segment: Segment,
  track: Track,
  entrants: readonly Entrant[],
): readonly Callout[] {
  return momentsOf(segment, track, entrants).map((moment) => {
    const voice = VOICE[moment.kind];
    return {
      tick: moment.tick,
      ship: moment.ship,
      kind: moment.kind,
      tone: toneOf(moment),
      who: voice.who,
      // The cause rides with the event: "ran wide" is a fact, the why is the lesson.
      text: moment.why === undefined ? moment.text : `${moment.text} — ${moment.why}`,
      part: moment.part,
      marked: voice.marked,
      weight: voice.weight,
    };
  });
}
