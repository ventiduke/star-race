// How far apart two colours are to an eye, and how well one stands on another.
//
// The timing tower tells ten ships apart by a bar four pixels wide, so a paint
// the player can wear has to be a colour nobody else has — and "nobody else
// has" needs a number. OKLab is a space in which equal distances look about
// equally different; the two nearest rivals (red and orange) are 0.13 apart in
// it. Contrast is WCAG's, against the page.
//
// Pure arithmetic: a colour is a number, 0xRRGGBB, as the renderer has them.

export type Lab = readonly [number, number, number];

const channel = (colour: number, shift: number): number => ((colour >> shift) & 0xff) / 255;
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** A colour in OKLab: lightness, green-red, blue-yellow. */
export function oklab(colour: number): Lab {
  const r = linear(channel(colour, 16));
  const g = linear(channel(colour, 8));
  const b = linear(channel(colour, 0));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** How different two colours look: 0 is the same, about 0.02 is just visible, 1 is black against white. */
export function distance(a: number, b: number): number {
  const [l1, a1, b1] = oklab(a);
  const [l2, a2, b2] = oklab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** Relative luminance, 0 to 1. */
export function luminance(colour: number): number {
  return 0.2126 * linear(channel(colour, 16)) + 0.7152 * linear(channel(colour, 8)) + 0.0722 * linear(channel(colour, 0));
}

/** WCAG contrast of one colour on another: 1 is none, 21 is black on white. */
export function contrast(a: number, b: number): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A colour as CSS. */
export const cssOf = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
