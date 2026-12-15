// The Pass: a track of tiers walked along by playing. Renown in, a tier out.
//
// No timers, no expiry, nothing to buy: Renown only ever goes up, a tier is
// reached when the Renown for it has been earned, and what a tier gives is a
// look (`PASS_TIERS` in `cosmetics.ts`). Past the last tier the bar counts laps.

import { PASS_TIERS, type Reward } from './cosmetics';
import { PASS } from './numbers';

/** What tier `n` costs, from 1. */
export const tierCost = (n: number): number => PASS.base + PASS.step * n;

/** The Renown that reaches tier `n`: the cost of every tier up to it. 0 for tier 0. */
export const renownFor = (n: number): number => PASS.base * n + (PASS.step * n * (n + 1)) / 2;

/** The Renown the whole pass takes. */
export const PASS_TOTAL = renownFor(PASS.tiers);

export interface PassState {
  /** Tiers reached, 0 to `PASS.tiers`. */
  readonly tier: number;
  /** Renown earned toward the next tier — or, past the last, toward the next lap. */
  readonly into: number;
  /** What the next tier, or the next lap, costs in all. `into / need` is the bar. */
  readonly need: number;
  /** Laps of the pass finished after the last tier. */
  readonly laps: number;
  /** Whether every tier has been reached. */
  readonly full: boolean;
}

/** Where an amount of Renown stands on the pass. Anything that is not a number, or is below nothing, is nothing. */
export function passOf(renown: number): PassState {
  const have = Number.isFinite(renown) ? Math.max(0, Math.floor(renown)) : 0;
  if (have >= PASS_TOTAL) {
    const over = have - PASS_TOTAL;
    return { tier: PASS.tiers, into: over % PASS.lap, need: PASS.lap, laps: Math.floor(over / PASS.lap), full: true };
  }
  let tier = 0;
  while (renownFor(tier + 1) <= have) tier += 1;
  return { tier, into: have - renownFor(tier), need: tierCost(tier + 1), laps: 0, full: false };
}

/** What walking from one amount of Renown to another gives: every tier passed on the way, in order. */
export function rewardsBetween(before: number, after: number): readonly Reward[] {
  const from = passOf(before).tier;
  const to = passOf(after).tier;
  return PASS_TIERS.filter((reward) => reward.tier > from && reward.tier <= to);
}

/** The next thing the pass gives, or undefined when every tier has been reached. */
export const nextReward = (renown: number): Reward | undefined => PASS_TIERS[passOf(renown).tier];
