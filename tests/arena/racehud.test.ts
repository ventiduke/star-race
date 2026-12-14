import { describe, expect, it } from 'vitest';
import { clearOf, inside, type Box } from '../../src/arena/ui/raceHud';

/**
 * What rides on the picture keeps out from under what stands on it. The
 * running order, the buttons and the player's panel are rectangles of the
 * view; a ship's tag and a stretch's label are points; and the rule is two
 * small functions that can be held to it without a page.
 */

const TOWER: Box = { x0: 8, y0: 8, x1: 140, y1: 240 };
const BUTTONS: Box = { x0: 556, y0: 8, x1: 836, y1: 52 };
const PANEL: Box = { x0: 169, y0: 322, x1: 675, y1: 382 };
const ALL = [TOWER, BUTTONS, PANEL];

describe('keeping out of the furniture', () => {
  it('knows a point under a box from one beside it, with a margin', () => {
    expect(inside(60, 100, ALL)).toBe(TOWER);
    expect(inside(600, 30, ALL)).toBe(BUTTONS);
    expect(inside(400, 350, ALL)).toBe(PANEL);
    expect(inside(400, 200, ALL)).toBeUndefined();
    expect(inside(150, 100, ALL)).toBeUndefined();
    expect(inside(150, 100, ALL, 16)).toBe(TOWER);
  });

  it('leaves a point that is clear exactly where it was', () => {
    expect(clearOf(400, 200, ALL, 16)).toEqual({ x: 400, y: 200 });
  });

  it('moves a point out by the shortest way, and far enough to be clear', () => {
    // Just inside the right edge of the order: out to the right.
    expect(clearOf(130, 100, ALL, 16)).toEqual({ x: 156, y: 100 });
    // Just under the top of the panel: up, above it.
    expect(clearOf(400, 330, ALL, 16)).toEqual({ x: 400, y: 306 });
    // Under the buttons, near their bottom edge: down, below them.
    expect(clearOf(700, 48, ALL, 16)).toEqual({ x: 700, y: 68 });
  });

  it('ends clear of every box, wherever it began', () => {
    for (let x = 0; x <= 844; x += 13) {
      for (let y = 0; y <= 390; y += 11) {
        const at = clearOf(x, y, ALL, 12);
        expect(inside(at.x, at.y, ALL, 11.99), `${x},${y} → ${at.x},${at.y}`).toBeUndefined();
      }
    }
  });
});
