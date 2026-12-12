import { describe, expect, it } from 'vitest';
import { placeLabels, stars, type HudLabel } from '../../src/ui/hud';

/**
 * The callout layout is the one part of the broadcast layer with an answer
 * that is right or wrong rather than liked or not: a label that sits on top of
 * another, or hangs off the edge of a phone, says nothing about the part it is
 * tethered to.
 */

const label = (x: number, y: number, title = 'part'): HudLabel => ({
  x,
  y,
  title,
  stars: 1,
  note: '',
  tone: '',
});

/** Five parts on a ship a few pixels long: the knot the layout exists to untie. */
const knot = (cx: number, cy: number): HudLabel[] => [
  label(cx - 14, cy - 3, 'engine'),
  label(cx - 6, cy + 4, 'shield'),
  label(cx, cy - 2, 'crew'),
  label(cx + 7, cy + 3, 'nav'),
  label(cx + 15, cy - 4, 'rack'),
];

const VIEWS: ReadonlyArray<readonly [string, number, number]> = [
  ['desktop', 1280, 720],
  ['phone, portrait', 390, 520],
  ['phone, landscape', 780, 300],
];

describe('placeLabels', () => {
  it('places nothing when there is nothing to name', () => {
    expect(placeLabels([], { x: 100, y: 100 }, 800, 600)).toEqual([]);
  });

  it.each(VIEWS)('keeps every label and loses none (%s)', (_, width, height) => {
    const labels = knot(width / 2, height / 2);
    const placed = placeLabels(labels, { x: width / 2, y: height / 2 }, width, height);
    expect(placed.map((p) => p.label.title).sort()).toEqual(labels.map((l) => l.title).sort());
  });

  it.each(VIEWS)('never stacks two labels on one spot (%s)', (_, width, height) => {
    const placed = placeLabels(knot(width / 2, height / 2), { x: width / 2, y: height / 2 }, width, height);
    for (const side of ['left', 'right'] as const) {
      const ys = placed.filter((p) => p.side === side).map((p) => p.y);
      for (let i = 1; i < ys.length; i += 1) {
        // A full label's height apart, at least: the gap is the layout's own.
        expect((ys[i] as number) - (ys[i - 1] as number)).toBeGreaterThan(20);
      }
    }
  });

  it.each(VIEWS)('holds the labels inside the view (%s)', (_, width, height) => {
    // The ship in a corner is the case that pushes a column off the edge.
    for (const focus of [
      { x: width / 2, y: height / 2 },
      { x: 12, y: 12 },
      { x: width - 12, y: height - 12 },
    ]) {
      const placed = placeLabels(knot(focus.x, focus.y), focus, width, height);
      for (const p of placed) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(width);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(height);
      }
    }
  });

  it('never puts more than one over half the labels on a side', () => {
    // Every part to the left of the ship: they must not all go left.
    const labels = [0, 1, 2, 3, 4].map((i) => label(100 + i, 300 + i * 2, `p${i}`));
    const placed = placeLabels(labels, { x: 640, y: 300 }, 1280, 720);
    expect(placed.filter((p) => p.side === 'left')).toHaveLength(3);
    expect(placed.filter((p) => p.side === 'right')).toHaveLength(2);
  });

  it('puts a part on the side of the ship it is on', () => {
    const placed = placeLabels(
      [label(600, 300, 'port'), label(680, 300, 'starboard')],
      { x: 640, y: 300 },
      1280,
      720,
    );
    expect(placed.find((p) => p.label.title === 'port')?.side).toBe('left');
    expect(placed.find((p) => p.label.title === 'starboard')?.side).toBe('right');
  });

  it('stands the labels further out when asked to', () => {
    const labels = knot(640, 360);
    const focus = { x: 640, y: 360 };
    const near = placeLabels(labels, focus, 1280, 720, 0.1);
    const far = placeLabels(labels, focus, 1280, 720, 0.25);
    const reach = (placed: ReturnType<typeof placeLabels>): number =>
      Math.max(...placed.map((p) => Math.abs(p.x - focus.x)));
    expect(reach(far)).toBeGreaterThan(reach(near));
  });
});

describe('stars', () => {
  it('fills what is earned and dims the rest', () => {
    expect(stars(2)).toBe('★★<s>★</s>');
    expect(stars(0)).toBe('<s>★★★</s>');
    expect(stars(3)).toBe('★★★<s></s>');
  });

  it('does not break on a level past the top', () => {
    expect(stars(4)).toBe('★★★★<s></s>');
  });
});
