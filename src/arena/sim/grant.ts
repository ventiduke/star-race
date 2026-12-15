// What a racer is given: one shape, and one function that hands it over.
//
// A race pays credits by the line, scores points and adds experience; a solo
// run pays a prize; a dash hands over points, credits, experience or a copy of
// a part; an augment hands over credits, a slot or a free reroll the moment it
// is taken. All of it is a `Grant` — a list of lines, each one thing given,
// how much, and what it was for, in words — and all of it is handed over by
// `applyGrant` (garage.ts; `give` in season.ts adds the points and the ledger),
// so that what a racer has earned is counted the same way whatever paid it,
// and a new kind of reward (a season pass, a title) is a line and not a fifth
// way of paying. This file only builds grants: it imports nothing but types.

import type { AugmentDef } from './augments';
import type { DashTake } from './dash';
import type { Payout } from './garage';

/** What a line hands over. */
export type Given = 'credits' | 'points' | 'xp' | 'mod' | 'slot' | 'rerolls';

/** One thing given, and what for. */
export interface GrantLine {
  readonly gives: Given;
  /**
   * Where it came from: for credits from a race the payout's own kind
   * (`race`, `place`, `interest`, `salvage`, `augment`, `road`, `prize`);
   * otherwise `race`, `dash` or `augment`.
   */
  readonly from: string;
  /** What gave it, as it would be said: "race", "interest", "dash", or a part or augment by name. */
  readonly label: string;
  readonly amount: number;
  /** For a `mod`: the part a copy of which is given. */
  readonly mod?: string;
}

export type Grant = readonly GrantLine[];

/** A payout's lines, as credits given. */
export const creditsOf = (payout: Payout): GrantLine[] =>
  payout.lines.map((line) => ({ gives: 'credits', from: line.kind, label: line.label, amount: line.amount }));

/** What a dash reward hands over. */
export const dashGrant = (take: DashTake): GrantLine =>
  take.kind === 'part'
    ? { gives: 'mod', from: 'dash', label: 'dash', amount: 1, ...(take.part === undefined ? {} : { mod: take.part }) }
    : { gives: take.kind, from: 'dash', label: 'dash', amount: take.amount };

/** What an augment hands over the moment it is taken: what it gives from then on is its `Effect`, not this. */
export function augmentGrant(augment: AugmentDef): GrantLine[] {
  const lines: GrantLine[] = [];
  const say = { from: 'augment', label: augment.name } as const;
  if (augment.credits !== undefined) lines.push({ gives: 'credits', ...say, amount: augment.credits });
  if (augment.slot === true) lines.push({ gives: 'slot', ...say, amount: 1 });
  // A free reroll in every shop from now on starts with this one.
  if (augment.gives?.rerolls !== undefined) lines.push({ gives: 'rerolls', ...say, amount: augment.gives.rerolls });
  return lines;
}

/** The credits a grant hands over in so many words. (A copy of a part cashed in for credits is found only by giving it.) */
export const creditsIn = (grant: Grant): number =>
  grant.reduce((sum, line) => sum + (line.gives === 'credits' ? line.amount : 0), 0);
