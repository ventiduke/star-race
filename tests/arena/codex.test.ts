// The codex: every word the game uses for its own things, each in a sentence
// or two, with the game's own numbers in it.

import { describe, expect, it } from 'vitest';
import { PASS, RENOWN } from '../../src/arena/meta/numbers';
import { COPIES_FOR, CUT_AFTER, DASH_AFTER, INTEREST_MOST, INTEREST_PER, MOST_SLOTS, PACING_LAPS, SOLO_PRIZE, START_SLOTS } from '../../src/arena/sim/tuning';
import { codex, codexIds } from '../../src/arena/ui/codex';

const entry = (id: string) => codex().flatMap((group) => group.entries).find((one) => one.id === id);

describe('the codex', () => {
  it('has every word the game uses for its own things, once each', () => {
    const ids = codexIds();
    for (const id of ['part', 'mod', 'spare', 'star', 'kit', 'bench', 'slot', 'type', 'faction', 'set', 'step', 'hull', 'credits', 'interest', 'reroll', 'xp', 'pacing', 'points', 'stage', 'solo', 'dash', 'cut', 'augment', 'emblem', 'fork', 'league', 'renown', 'tier', 'contract']) {
      expect(ids).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('says each in a sentence or two, with nothing left unfilled', () => {
    for (const group of codex()) {
      for (const one of group.entries) {
        const sentences = one.text.split(/[.!?](?:\s|$)/).filter((part) => part.trim() !== '');
        expect(sentences.length, one.id).toBeLessThanOrEqual(2);
        expect(one.text, one.id).not.toMatch(/undefined|NaN|\[object/);
        expect(one.text, one.id).not.toMatch(/</);
      }
    }
  });

  it('says the rules’ own numbers', () => {
    expect(entry('star')?.text).toContain(`at ${COPIES_FOR[1]} copies`);
    expect(entry('slot')?.text).toContain(`${START_SLOTS} to start, ${MOST_SLOTS} at most`);
    expect(entry('interest')?.text).toContain(`${INTEREST_PER} held`);
    expect(entry('interest')?.text).toContain(`up to ${INTEREST_MOST}`);
    expect(entry('cut')?.text).toContain(CUT_AFTER.join(' and '));
    expect(entry('dash')?.text).toContain(`After races ${DASH_AFTER.slice(0, -1).join(', ')}`);
    expect(entry('solo')?.text).toContain(SOLO_PRIZE.join(', '));
    expect(entry('tier')?.text).toContain(`has ${PASS.tiers}`);
    expect(entry('renown')?.text).toContain(`${RENOWN.race[0]} for a win`);
    // Found in review: the first season on a hull pays too, and the entry left it out.
    expect(entry('renown')?.text).toContain(`first season on a hull (${RENOWN.hull})`);
    // And an augment raises the cap on interest: the entry's cap is not the whole story.
    expect(entry('interest')?.text).toMatch(/augment can raise/);
    expect(entry('pacing')?.text.toLowerCase()).toContain(['no', 'one', 'two', 'three', 'four'][PACING_LAPS] ?? String(PACING_LAPS));
  });
});
