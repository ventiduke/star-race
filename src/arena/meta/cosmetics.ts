// What a ship can be made to look like, and what of it has to be earned.
//
// **Nothing here changes a race.** A paint, a badge, a title: the simulation
// never hears of any of them. Hulls change play, and are therefore not here
// and never locked.
//
// Seven kinds. Six are looks on the ship and come from the tiers of the pass
// (`PASS_TIERS`); the seventh, a title, is a word under the player's name and
// comes from what they have done (`TITLES`, read off the records).
//
//   paint    the hull's main colour. Twelve, three free. Every one is a colour
//            no rival flies: see `PAINT_CLEAR`.
//   trim     the second colour, laid over the first by the pattern. Five, two free.
//   finish   how the paint takes the light. Four, one free.
//   pattern  how the trim is laid on the hull. Five, two free.
//   emblem   the badge beside the number. Twelve and "none"; two free.
//   plate    how the number is lettered. Three, one free.
//   title    from records: never a tier.
//
// **Every key is one the renderer can be handed.** `finish` and `pattern` keys
// are `render3d/livery.ts`'s own `FINISHES` and `PATTERNS`, and a test holds
// them to it (this folder may not import the renderer). A badge is path data,
// drawn here; `star` and `chevron` are also glyphs the renderer has. What a
// look is to the renderer is `liveryOf`.
//
// What a fresh profile wears is the game's own livery as it was before any of
// this existed — cobalt, an ice stripe, a star, 07 — so nobody's ship changes
// the day the pass arrives.

import { contrast, distance } from './colour';
import { PASS } from './numbers';

export const KINDS = ['paint', 'trim', 'finish', 'pattern', 'emblem', 'plate', 'title'] as const;
export type Kind = (typeof KINDS)[number];

/** What a tier gives: every kind but a title. */
export const TIER_KINDS = ['paint', 'trim', 'finish', 'pattern', 'emblem', 'plate'] as const;
export type TierKind = (typeof TIER_KINDS)[number];

/**
 * What each kind is called on a screen. The badge is an `emblem` to the code
 * and to the renderer, and a "Badge" to the player — who already knows an
 * emblem as an augment that counts toward a set.
 */
export const KIND_NAME: Readonly<Record<Kind, string>> = {
  paint: 'Paint',
  trim: 'Trim',
  finish: 'Finish',
  pattern: 'Pattern',
  emblem: 'Badge',
  plate: 'Number plate',
  title: 'Title',
};

/** The name of anything that can be owned: its kind, a colon, its key. */
export type UnlockId = `${Kind}:${string}`;

/** One thing in the catalogue, whatever its kind. */
export interface Item {
  readonly id: UnlockId;
  readonly kind: Kind;
  readonly key: string;
  readonly name: string;
  /** Owned from the start. */
  readonly free: boolean;
  /** A paint's or a trim's colour, 0xRRGGBB. */
  readonly colour?: number;
  /** A badge's glyph: SVG path data in a box `EMBLEM_BOX` square, filled, non-zero winding. */
  readonly path?: string;
  /** A title: how it is earned, in a few words. */
  readonly how?: string;
}

// ---------------------------------------------------------------------------
// Paint
// ---------------------------------------------------------------------------

/**
 * How far, in OKLab, a paint has to be from every rival's primary colour, and
 * from every other paint. The two nearest rivals (red and orange) are 0.130
 * apart, and they are told apart; every paint is further than that from
 * anybody. Measured 2026-12-15 against the nine rivals of `livery.ts`: the
 * nearest any paint comes to a rival is 0.144 (Coral to the orange), and to
 * another paint 0.126 (Lagoon to Indigo).
 */
export const PAINT_CLEAR = 0.14;
export const PAINT_APART = 0.12;
/** The page a colour has to be read on, and the least contrast it may have there. */
export const PAGE = 0x06090f;
export const PAINT_CONTRAST = 3.5;

export const PAINTS = [
  { key: 'cobalt', name: 'Cobalt', colour: 0x1e88e5, free: true },
  { key: 'sky', name: 'Sky', colour: 0x3cc3ff, free: true },
  { key: 'heather', name: 'Heather', colour: 0xa596c3, free: true },
  { key: 'bronze', name: 'Bronze', colour: 0x965a00, free: false },
  { key: 'orchid', name: 'Orchid', colour: 0xff96ff, free: false },
  { key: 'olive', name: 'Olive', colour: 0xa5a500, free: false },
  { key: 'mulberry', name: 'Mulberry', colour: 0x875a87, free: false },
  { key: 'indigo', name: 'Indigo', colour: 0x4b4bff, free: false },
  { key: 'coral', name: 'Coral', colour: 0xff9696, free: false },
  { key: 'magenta', name: 'Magenta', colour: 0xf000ff, free: false },
  { key: 'lagoon', name: 'Lagoon', colour: 0x007896, free: false },
  { key: 'amethyst', name: 'Amethyst', colour: 0xb400c3, free: false },
] as const;
export type PaintKey = (typeof PAINTS)[number]['key'];

// ---------------------------------------------------------------------------
// Trim: the second colour. A rival may have the same one — a ship is told by
// its paint — so these are chosen to sit well on the paints, not to be unique.
// ---------------------------------------------------------------------------

export const TRIMS = [
  { key: 'ice', name: 'Ice', colour: 0x38d9ff, free: true },
  { key: 'white', name: 'White', colour: 0xffffff, free: true },
  { key: 'ink', name: 'Ink', colour: 0x14181e, free: false },
  { key: 'gilt', name: 'Gilt', colour: 0xf5c542, free: false },
  { key: 'ember', name: 'Ember', colour: 0xff5a36, free: false },
] as const;
export type TrimKey = (typeof TRIMS)[number]['key'];

/** A trim nearer its paint than this is a pattern nobody can see. */
export const TRIM_SHOWS = 0.12;

// ---------------------------------------------------------------------------
// Finish and pattern: the renderer's own, by its own keys.
// ---------------------------------------------------------------------------

export const FINISHES = [
  { key: 'satin', name: 'Satin', free: true },
  { key: 'matte', name: 'Matte', free: false },
  { key: 'gloss', name: 'Gloss', free: false },
  { key: 'metal', name: 'Polished metal', free: false },
] as const;
export type FinishKey = (typeof FINISHES)[number]['key'];

export const PATTERNS = [
  { key: 'solid', name: 'Solid', free: true },
  { key: 'stripe', name: 'Stripe', free: true },
  { key: 'split', name: 'Split', free: false },
  { key: 'chevron', name: 'Chevrons', free: false },
  { key: 'band', name: 'Band', free: false },
] as const;
export type PatternKey = (typeof PATTERNS)[number]['key'];

// ---------------------------------------------------------------------------
// Badges. Each is a few filled shapes in a 24 by 24 box, made here from
// points, so that the same data is an `<svg><path d>` on a sheet and a
// `Path2D` on the hull's canvas. Winding is non-zero, the default of both:
// every solid shape goes the same way round and a hole goes the other.
// ---------------------------------------------------------------------------

export const EMBLEM_BOX = 24;

type Point = readonly [number, number];

const n = (value: number): string => String(Math.round(value * 100) / 100);
/** Twice the area of a polygon, signed: positive is clockwise on a screen, where y goes down. */
const turnOf = (points: readonly Point[]): number =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] as Point;
    return sum + (x * ny - nx * y);
  }, 0);
const path = (points: readonly Point[]): string => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
/** A solid polygon: clockwise, whichever way its points were written. */
const solid = (points: readonly Point[]): string => path(turnOf(points) >= 0 ? points : [...points].reverse());
/** A circle, or with `hole` a circle cut out of whatever is round it. */
const disc = (cx: number, cy: number, r: number, hole = false): string => {
  const sweep = hole ? 0 : 1;
  return `M${n(cx - r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 ${sweep} ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 ${sweep} ${n(cx - r)} ${n(cy)}Z`;
};
/** An ellipse turned by `tilt` degrees, or a hole of that shape. */
const oval = (cx: number, cy: number, rx: number, ry: number, tilt: number, hole = false): string => {
  const a = (tilt * Math.PI) / 180;
  const dx = Math.cos(a) * rx;
  const dy = Math.sin(a) * rx;
  const sweep = hole ? 0 : 1;
  const arc = `A${n(rx)} ${n(ry)} ${n(tilt)} 1 ${sweep}`;
  return `M${n(cx - dx)} ${n(cy - dy)}${arc} ${n(cx + dx)} ${n(cy + dy)}${arc} ${n(cx - dx)} ${n(cy - dy)}Z`;
};
/** Points round the middle of the box, the first straight up. */
const around = (count: number, radius: (i: number) => number, cx = 12, cy = 12): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2;
    return [cx + Math.cos(a) * radius(i), cy + Math.sin(a) * radius(i)] as const;
  });
/** A small swept wing, nose up. */
const dart = (cx: number, cy: number, s: number): Point[] => [
  [cx, cy - s],
  [cx + s, cy + s],
  [cx, cy + s * 0.45],
  [cx - s, cy + s],
];
/** The rays of the Corona: eight thin triangles standing off a disc. */
const rays = (): string =>
  Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    const at = (r: number, off: number): Point => [12 + Math.cos(a + off) * r, 12 + Math.sin(a + off) * r];
    return solid([at(11.4, 0), at(6.8, 0.2), at(6.8, -0.2)]);
  }).join('');

export const EMBLEMS = [
  { key: 'none', name: 'No badge', free: true, path: '' },
  // These two are drawn as `render3d/kit.ts` draws its own `star` and `chevron`: the same points.
  { key: 'star', name: 'Star', free: true, path: solid(around(10, (i) => (i % 2 === 0 ? 10.56 : 4.32))) },
  {
    key: 'chevron',
    name: 'Chevron',
    free: true,
    path: [0, 6.24]
      .map((dy) => solid([[12, 2.88 + dy], [21.6, 12 + dy], [21.6, 15.84 + dy], [12, 7.2 + dy], [2.4, 15.84 + dy], [2.4, 12 + dy]]))
      .join(''),
  },
  { key: 'spark', name: 'Spark', free: false, path: solid(around(8, (i) => (i % 2 === 0 ? 11 : 3.4))) },
  { key: 'delta', name: 'Delta', free: false, path: solid([[12, 2], [21.5, 21], [12, 16.5], [2.5, 21]]) },
  {
    key: 'rails',
    name: 'Rails',
    free: false,
    path: solid([[7.5, 3], [11.5, 3], [7, 21], [3, 21]]) + solid([[17, 3], [21, 3], [16.5, 21], [12.5, 21]]),
  },
  {
    key: 'gate',
    name: 'Gate',
    free: false,
    path: solid([[3, 21], [3, 8], [8, 3], [16, 3], [21, 8], [21, 21], [17, 21], [17, 9.6], [14.4, 7], [9.6, 7], [7, 9.6], [7, 21]]),
  },
  { key: 'pennant', name: 'Pennant', free: false, path: solid([[4, 2], [6.4, 2], [6.4, 22], [4, 22]]) + solid([[8, 3], [21.5, 8.2], [8, 13.4]]) },
  { key: 'flight', name: 'Flight', free: false, path: solid(dart(12, 6.8, 4.6)) + solid(dart(5.6, 16.6, 4.2)) + solid(dart(18.4, 16.6, 4.2)) },
  { key: 'comet', name: 'Comet', free: false, path: disc(16.5, 7.5, 4.6) + solid([[13.3, 4.3], [19.7, 10.7], [2, 22]]) },
  { key: 'orbit', name: 'Orbit', free: false, path: oval(12, 12, 11, 5.2, -32) + oval(12, 12, 8.8, 3.1, -32, true) + disc(12, 12, 2.7) },
  { key: 'corona', name: 'Corona', free: false, path: disc(12, 12, 4.7) + rays() },
  { key: 'nova', name: 'Nova', free: false, path: solid(around(16, (i) => (i % 2 === 1 ? 3.7 : i % 4 === 0 ? 11.4 : 7.4))) },
] as const;
export type EmblemKey = (typeof EMBLEMS)[number]['key'];

/** The badges the renderer already has a glyph of its own for, by its own name: these need nothing new to be on a hull. */
export const RENDERER_EMBLEMS: readonly EmblemKey[] = ['none', 'star', 'chevron'];

// ---------------------------------------------------------------------------
// Number plates: how the two digits are lettered, on the hull and in the tower.
// ---------------------------------------------------------------------------

export const PLATES = [
  // What the hull's number is today: slanted and heavy.
  { key: 'slant', name: 'Slant', free: true },
  { key: 'block', name: 'Block', free: false },
  { key: 'outline', name: 'Outline', free: false },
] as const;
export type PlateKey = (typeof PLATES)[number]['key'];

// ---------------------------------------------------------------------------
// Titles: a word under the player's name. From records, never from a tier —
// `profile.ts` says when each has been earned.
// ---------------------------------------------------------------------------

export const TITLES = [
  { key: 'rookie', name: 'Rookie', free: true, how: '' },
  { key: 'club', name: 'Club Racer', free: false, how: 'Reach the final in Club' },
  { key: 'works', name: 'Works Driver', free: false, how: 'Top four in Works' },
  { key: 'champion', name: 'Champion', free: false, how: 'Win a title' },
  { key: 'double', name: 'Double Champion', free: false, how: 'Win two titles' },
  { key: 'works-champion', name: 'Works Champion', free: false, how: 'Win a Works title' },
  { key: 'untouchable', name: 'Untouchable', free: false, how: 'A whole season unwrecked' },
  { key: 'tycoon', name: 'Tycoon', free: false, how: 'End a season with 60 banked' },
  { key: 'needle', name: 'Needlepoint', free: false, how: 'Win a title on the Needle' },
  { key: 'lantern', name: 'Lamplighter', free: false, how: 'Win a title on the Lantern' },
  { key: 'anvil', name: 'Ironsmith', free: false, how: 'Win a title on the Anvil' },
] as const;
export type TitleKey = (typeof TITLES)[number]['key'];

// ---------------------------------------------------------------------------
// The catalogue as one list, and the tiers.
// ---------------------------------------------------------------------------

const TABLES: Readonly<Record<Kind, readonly { key: string; name: string; free: boolean; colour?: number; path?: string; how?: string }[]>> = {
  paint: PAINTS,
  trim: TRIMS,
  finish: FINISHES,
  pattern: PATTERNS,
  emblem: EMBLEMS,
  plate: PLATES,
  title: TITLES,
};

export const idOf = (kind: Kind, key: string): UnlockId => `${kind}:${key}`;

/** Everything there is to own, kind by kind. */
export const CATALOGUE: readonly Item[] = KINDS.flatMap((kind) =>
  TABLES[kind].map((row) => ({
    id: idOf(kind, row.key),
    kind,
    key: row.key,
    name: row.name,
    free: row.free,
    ...(row.colour === undefined ? {} : { colour: row.colour }),
    ...(row.path === undefined ? {} : { path: row.path }),
    ...(row.how === undefined ? {} : { how: row.how }),
  })),
);

const BY_ID: ReadonlyMap<string, Item> = new Map(CATALOGUE.map((item) => [item.id, item]));

/** The catalogue's entry for an id, or undefined for one this game does not have. */
export const itemOf = (id: string): Item | undefined => BY_ID.get(id);

/** Everything of one kind, in the order it is offered. */
export const itemsOf = (kind: Kind): readonly Item[] => CATALOGUE.filter((item) => item.kind === kind);

/** Whether a kind has a thing of this key. */
export const hasKey = (kind: Kind, key: unknown): key is string => typeof key === 'string' && BY_ID.has(`${kind}:${key}`);

export interface Reward {
  /** The tier that gives it, from 1. */
  readonly tier: number;
  readonly id: UnlockId;
}

/**
 * THE TIERS. One reward a tier, thirty of them: nine paints, ten badges,
 * three patterns, three trims, three finishes and two plates — everything in
 * the catalogue that is not free and not a title, once each (a test holds it
 * to that).
 *
 * The order: the first three tiers are three different kinds (a paint, a
 * pattern, a badge), every kind has been seen by tier ten and none is first
 * seen more than three tiers after the one before it, no two tiers running
 * give the same kind, and the last is the finish that changes every paint
 * there is.
 */
const TIER_ORDER: readonly UnlockId[] = [
  'paint:bronze',
  'pattern:split',
  'emblem:spark',
  'trim:ink',
  'paint:orchid',
  'emblem:delta',
  'finish:matte',
  'paint:olive',
  'emblem:rails',
  'plate:block',
  'paint:mulberry',
  'emblem:gate',
  'pattern:chevron',
  'paint:indigo',
  'emblem:pennant',
  'trim:gilt',
  'paint:coral',
  'emblem:flight',
  'finish:gloss',
  'paint:magenta',
  'emblem:comet',
  'pattern:band',
  'paint:lagoon',
  'emblem:orbit',
  'plate:outline',
  'paint:amethyst',
  'emblem:corona',
  'trim:ember',
  'emblem:nova',
  'finish:metal',
];

export const PASS_TIERS: readonly Reward[] = TIER_ORDER.slice(0, PASS.tiers).map((id, i) => ({ tier: i + 1, id }));

const TIER_OF: ReadonlyMap<string, number> = new Map(PASS_TIERS.map((reward) => [reward.id, reward.tier]));

/** The tier that gives a thing, or undefined if no tier does: it is free, or a title, or not in the game. */
export const tierOf = (id: string): number | undefined => TIER_OF.get(id);

// ---------------------------------------------------------------------------
// A look: what has been chosen, as keys; and what that is to the renderer.
// ---------------------------------------------------------------------------

/** What the player has chosen to look like. Every field is a key of its table; the number is two digits. */
export interface Look {
  readonly paint: PaintKey;
  readonly trim: TrimKey;
  readonly finish: FinishKey;
  readonly pattern: PatternKey;
  readonly emblem: EmblemKey;
  readonly plate: PlateKey;
  readonly number: string;
  readonly title: TitleKey;
}

/** The game's own livery, as it was before there was anything to choose: all of it free. */
export const DEFAULT_LOOK: Look = {
  paint: 'cobalt',
  trim: 'ice',
  finish: 'satin',
  pattern: 'stripe',
  emblem: 'star',
  plate: 'slant',
  number: '07',
  title: 'rookie',
};

/** The parts of a look that are things in the catalogue: all of it but the number. */
export const LOOK_KINDS = ['paint', 'trim', 'finish', 'pattern', 'emblem', 'plate', 'title'] as const satisfies readonly Kind[];

const colourOf = (kind: 'paint' | 'trim', key: string): number => itemOf(idOf(kind, key))?.colour ?? 0xffffff;

/** Whether a trim can be seen on a paint. A screen may still offer one that cannot; it should say so. */
export const trimShows = (paint: PaintKey, trim: TrimKey): boolean => distance(colourOf('paint', paint), colourOf('trim', trim)) >= TRIM_SHOWS;

/**
 * A look as the renderer takes one: hand this to `lookFor(hull, …)` in
 * `ui/looks.ts`. `primary`, `accent`, `body`, `pattern` and `number` are
 * fields `ShipLook` has today. `emblem` is set only for a badge the renderer
 * has a glyph of its own for; every badge's path is in `mark` (empty for
 * none), `plate` is how the number is lettered and `ink` what it is all
 * written in.
 */
export interface Livery {
  readonly primary: number;
  readonly accent: number;
  readonly body: FinishKey;
  readonly pattern: PatternKey;
  readonly number: string;
  readonly emblem?: 'none' | 'star' | 'chevron';
  readonly mark: string;
  readonly plate: PlateKey;
  /** What the number, the badge and the name are written in on the hull: white, or dark on a paint too pale for white. */
  readonly ink: number;
}

/** What is written on a hull is white, as it always was — unless white on the paint has less contrast than this. */
export const INK_FLIPS = 2.2;
export const INK = { light: 0xffffff, dark: 0x10141a } as const;

export function liveryOf(look: Look): Livery {
  const known = (RENDERER_EMBLEMS as readonly string[]).includes(look.emblem) ? (look.emblem as 'none' | 'star' | 'chevron') : undefined;
  return {
    primary: colourOf('paint', look.paint),
    accent: colourOf('trim', look.trim),
    body: look.finish,
    pattern: look.pattern,
    number: look.number,
    ...(known === undefined ? {} : { emblem: known }),
    mark: itemOf(idOf('emblem', look.emblem))?.path ?? '',
    plate: look.plate,
    ink: contrast(INK.light, colourOf('paint', look.paint)) < INK_FLIPS ? INK.dark : INK.light,
  };
}

/** Two digits out of anything: "7" is "07", and what is not a number from 0 to 99 is the default. */
export function numberFrom(value: unknown, fallback: string = DEFAULT_LOOK.number): string {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,2}$/.test(text)) return fallback;
  return text.padStart(2, '0');
}

/**
 * The number `by` steps on from this one, round from 99 to 00, passing over
 * any that somebody else has (`taken`: the rivals' numbers, which only the
 * renderer knows).
 */
export function stepNumber(number: string, by: number, taken: readonly string[] = []): string {
  const start = Number(numberFrom(number));
  const dir = by < 0 ? -1 : 1;
  let at = (((start + Math.trunc(by)) % 100) + 100) % 100;
  for (let guard = 0; guard < 100; guard += 1) {
    const text = String(at).padStart(2, '0');
    if (!taken.includes(text)) return text;
    at = (((at + dir) % 100) + 100) % 100;
  }
  return numberFrom(number);
}
