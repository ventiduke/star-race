import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { CHASSIS, lookFor } from '../../src/arena/ui/looks';
import { HULL_IDS } from '../../src/arena/sim/hulls';
import { RIVALS } from '../../src/arena/sim/season';
import { distance } from '../../src/arena/meta/colour';
import {
  EMBLEMS,
  FINISHES,
  PATTERNS,
  PLATES,
  PLAYER_LOOK,
  lookKey,
  lookOf,
  setPlayerLook,
  type ShipLook,
} from '../../src/render3d/livery';

/**
 * Who a racer is on screen. The stage, the tower, the garage's diagram, the
 * route sheet, the dash and the results all ask `lookOf(id)` and nothing else,
 * so what is pinned here is that one question: the player's answer can be
 * changed, nobody else's can, and a changed answer is a different model.
 */

afterEach(() => setPlayerLook(undefined));

describe('the look a racer flies under', () => {
  it('is the game\'s own for the player until one is chosen, and the chosen one after', () => {
    expect(lookOf('player')).toBe(PLAYER_LOOK);
    const chosen: ShipLook = { ...PLAYER_LOOK, primary: 0xff00aa, pattern: 'chevron', emblem: 'bolt', body: 'gloss' };
    setPlayerLook(chosen);
    expect(lookOf('player')).toBe(chosen);
    setPlayerLook(undefined);
    expect(lookOf('player')).toBe(PLAYER_LOOK);
  });

  it('never changes a rival, whatever the player chooses', () => {
    const before = RIVALS.map((rival) => lookOf(rival.id));
    setPlayerLook({ ...PLAYER_LOOK, primary: 0x123456, chassis: 'twin' });
    expect(RIVALS.map((rival) => lookOf(rival.id))).toEqual(before);
    expect(lookOf('pace-1')).toEqual(lookOf('pace-1'));
  });

  it('gives an id nobody has met a look, and the same one every time', () => {
    const first = lookOf('somebody-new');
    expect(first).toBe(lookOf('somebody-new'));
    expect(first).not.toBe(PLAYER_LOOK);
  });

  it('tells every rival of the pool apart by colour, whichever nine a season draws', () => {
    const colours = new Set(RIVALS.map((rival) => lookOf(rival.id).primary));
    expect(colours.size).toBe(RIVALS.length);
    expect(colours.has(PLAYER_LOOK.primary)).toBe(false);
    // Every two of the twelve at least 0.13 apart in OKLab: the nearest are Vex Ardo's red and Thessa Kyre's
    // orange, 0.130, the pair the pool was drawn up against.
    for (const a of RIVALS) {
      for (const b of RIVALS) {
        if (a !== b) expect(distance(lookOf(a.id).primary, lookOf(b.id).primary), `${a.name} against ${b.name}`).toBeGreaterThanOrEqual(0.13);
      }
    }
  });
});

describe('lookKey: what makes a model a different model', () => {
  it('is the same for the same look, however it was put together', () => {
    expect(lookKey({ ...PLAYER_LOOK })).toBe(lookKey(PLAYER_LOOK));
    // What is left out is what it defaults to.
    const plain: ShipLook = { chassis: 'apex', primary: 1, accent: 2, number: '1', team: 'T', tag: 'TTT' };
    expect(lookKey(plain)).toBe(lookKey({ ...plain, body: 'satin', pattern: 'solid', emblem: 'none', mark: '', plate: 'slant' }));
  });

  it('changes with everything that is painted or built: chassis, both colours, finish, pattern, mark, number, team', () => {
    const base: ShipLook = { chassis: 'apex', primary: 0x112233, accent: 0x445566, number: '07', team: 'A', tag: 'AAA' };
    const changes: Partial<ShipLook>[] = [
      { chassis: 'twin' },
      { chassis: 'solaris' },
      { primary: 0x112234 },
      { accent: 0x445567 },
      { number: '08' },
      { team: 'B' },
      ...FINISHES.filter((f) => f !== 'satin').map((body) => ({ body })),
      ...PATTERNS.filter((p) => p !== 'solid').map((pattern) => ({ pattern })),
      ...EMBLEMS.filter((e) => e !== 'none').map((emblem) => ({ emblem })),
      // A mark of the wearer's own, and how the number is lettered: both are painted on the hull.
      { mark: 'M2 2L22 2L12 22Z' },
      ...PLATES.filter((p) => p !== 'slant').map((plate) => ({ plate })),
    ];
    const keys = new Set([lookKey(base), ...changes.map((change) => lookKey({ ...base, ...change }))]);
    expect(keys.size).toBe(changes.length + 1);
  });

  it('does not change with the tower tag, which is not on the model', () => {
    expect(lookKey({ ...PLAYER_LOOK, tag: 'ZZZ' })).toBe(lookKey(PLAYER_LOOK));
  });

  it('offers five patterns, four finishes and a dozen marks', () => {
    expect(PATTERNS).toEqual(['solid', 'stripe', 'split', 'chevron', 'band']);
    expect(FINISHES).toHaveLength(4);
    expect(EMBLEMS).toHaveLength(12);
  });
});

describe('the hull a season is flown on is the chassis that is drawn', () => {
  it('has a chassis for every hull, and no two hulls share one', () => {
    expect(Object.keys(CHASSIS).sort()).toEqual([...HULL_IDS].sort());
    expect(new Set(Object.values(CHASSIS)).size).toBe(HULL_IDS.length);
    expect(CHASSIS).toEqual({ needle: 'apex', lantern: 'solaris', anvil: 'twin' });
  });

  it('draws every rival on the hull the simulation gives it', () => {
    for (const rival of RIVALS) {
      expect(lookOf(rival.id).chassis, rival.name).toBe(CHASSIS[rival.hull]);
    }
  });

  it('dresses the player in the season\'s hull and the chosen paint, and keeps who they are', () => {
    for (const hull of HULL_IDS) {
      const look = lookFor(hull);
      expect(look.chassis).toBe(CHASSIS[hull]);
      expect(look.tag).toBe('YOU');
      expect(look.primary).toBe(PLAYER_LOOK.primary);
    }
    const painted = lookFor('anvil', { primary: 0xabcdef, pattern: 'band', emblem: 'crown', body: 'metal', number: '99' });
    expect(painted).toMatchObject({ chassis: 'twin', primary: 0xabcdef, pattern: 'band', emblem: 'crown', body: 'metal', number: '99' });
    // The paint never chooses the hull: that is the season's.
    expect(lookFor('lantern', painted as Partial<ShipLook>).chassis).toBe('solaris');
  });
});

describe('livery.ts is presentation with no renderer in it', () => {
  it('imports nothing, so every screen can ask it without fetching three.js', () => {
    const source = readFileSync(new URL('../../src/render3d/livery.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/^\s*import\s/m);
  });
});
