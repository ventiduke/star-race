// Who each racer is on screen: a chassis, two colours, a number and a team.
//
// Presentation only. The simulation knows a racer by an id and a build; which
// hull that build is bolted to changes nothing about how it flies. But a field
// of nine identical arrows is not a field, and the tracking bar needs a colour
// to point at — so every racer gets an identity here, in one place, that the
// 3D view, the timing tower and the garage all read.

export type Chassis = 'apex' | 'solaris' | 'twin';

/** How the paint takes the light. */
export const FINISHES = ['satin', 'gloss', 'matte', 'metal'] as const;
export type Finish = (typeof FINISHES)[number];

/** How the second colour is laid over the first. */
export const PATTERNS = ['solid', 'stripe', 'split', 'chevron', 'band'] as const;
export type Pattern = (typeof PATTERNS)[number];

/** The marks a ship can wear beside its number. Each is a few strokes: nothing is loaded. */
export const EMBLEMS = ['none', 'star', 'bolt', 'ring', 'chevron', 'diamond', 'wing', 'hex', 'cross', 'crescent', 'arrow', 'crown'] as const;
export type Emblem = (typeof EMBLEMS)[number];

/** How a number is lettered on a hull: slanted and heavy, upright, or its outline alone. */
export const PLATES = ['slant', 'block', 'outline'] as const;
export type Plate = (typeof PLATES)[number];

export interface ShipLook {
  readonly chassis: Chassis;
  readonly primary: number;
  readonly accent: number;
  readonly number: string;
  readonly team: string;
  /** A short tag for a timing tower: three letters, like a broadcast. */
  readonly tag: string;
  /** The finish of the body's paint. Satin, if not said. */
  readonly body?: Finish;
  /** How the accent is laid over the primary on the hull. Solid — no accent on it — if not said. */
  readonly pattern?: Pattern;
  /** The mark beside the number. None, if not said. */
  readonly emblem?: Emblem;
  /**
   * A mark of the wearer's own, in place of `emblem`: SVG path data in a box 24
   * square, filled. Empty, or not said, and `emblem` is what is worn.
   */
  readonly mark?: string;
  /** How the number is lettered. Slanted, if not said. */
  readonly plate?: Plate;
  /** The colour of everything written on the hull — number, mark, name. White, if not said: a pale hull wants it dark. */
  readonly ink?: number;
}

const LOOKS: Record<string, ShipLook> = {
  player: {
    chassis: 'apex',
    primary: 0x1e88e5,
    accent: 0x38d9ff,
    number: '07',
    team: 'Apex Racing',
    tag: 'YOU',
    pattern: 'stripe',
    emblem: 'star',
  },
  // The rivals, in the order the roster names them (`RIVALS` in `src/arena/sim/season.ts`):
  // a team is called after its pilot, so the tag on the tower is the name in the table.
  // The chassis is the hull the rival flies there: apex is the Needle, solaris the Lantern, twin the Anvil.
  'rival-1': {
    chassis: 'twin',
    primary: 0xd7263d,
    accent: 0xffffff,
    number: '44',
    team: 'Ardo Corse',
    tag: 'ARD',
    pattern: 'chevron',
    emblem: 'bolt',
  },
  'rival-2': {
    chassis: 'twin',
    primary: 0x2f8f4e,
    accent: 0x0d1014,
    number: '90',
    team: 'Rook Black',
    tag: 'ROO',
    pattern: 'band',
    emblem: 'hex',
  },
  'rival-3': {
    chassis: 'apex',
    primary: 0x9b6bff,
    accent: 0xf5a623,
    number: '19',
    team: 'Kest Grand Prix',
    tag: 'KES',
    pattern: 'stripe',
    emblem: 'crown',
  },
  'rival-4': {
    chassis: 'solaris',
    primary: 0xc8ccd2,
    accent: 0xd7263d,
    number: '88',
    team: 'Crane Heavy',
    tag: 'CRA',
    pattern: 'band',
    emblem: 'cross',
  },
  'rival-5': {
    chassis: 'solaris',
    primary: 0xe64fa3,
    accent: 0x1e88e5,
    number: '63',
    team: 'Rell Dynamics',
    tag: 'REL',
    pattern: 'band',
    emblem: 'ring',
  },
  'rival-6': {
    chassis: 'apex',
    primary: 0x1fb89a,
    accent: 0x6ee7a8,
    number: '05',
    team: 'Delune Orbital',
    tag: 'DEL',
    pattern: 'split',
    emblem: 'wing',
  },
  'rival-7': {
    chassis: 'apex',
    primary: 0xf2c230,
    accent: 0x1c2026,
    number: '31',
    team: 'Vale Haulage',
    tag: 'VAL',
    pattern: 'chevron',
    emblem: 'arrow',
  },
  'rival-8': {
    chassis: 'solaris',
    primary: 0xe66a1f,
    accent: 0xf5a623,
    number: '12',
    team: 'Solaris Works',
    tag: 'KYR',
    pattern: 'solid',
    emblem: 'crescent',
  },
  'rival-9': {
    chassis: 'twin',
    primary: 0x9be22d,
    accent: 0x1c2026,
    number: '27',
    team: 'Tarrow Voidworks',
    tag: 'TAR',
    pattern: 'stripe',
    emblem: 'diamond',
  },
  // Three more since the roster was twelve and a season nine of them. The colour space between the
  // nine and the player's paints is nearly full: these three are the light ones left, each at least
  // 0.13 OKLab from every rival and the paints' clearance from every paint (`tests/arena/meta.test.ts`).
  // A pale hull is lettered dark.
  'rival-10': {
    chassis: 'twin',
    primary: 0xffff46,
    accent: 0x1c2026,
    number: '58',
    team: 'Garrow Reserve',
    tag: 'GAR',
    pattern: 'band',
    emblem: 'chevron',
    ink: 0x0d1014,
  },
  'rival-11': {
    chassis: 'apex',
    primary: 0x00ffdc,
    accent: 0x0d1014,
    number: '71',
    team: 'Sendra Cadence',
    tag: 'SEN',
    pattern: 'chevron',
    emblem: 'arrow',
    ink: 0x0d1014,
  },
  'rival-12': {
    chassis: 'solaris',
    primary: 0xffffff,
    accent: 0x9b6bff,
    number: '36',
    team: 'Halloway Open',
    tag: 'HAL',
    pattern: 'split',
    emblem: 'star',
    ink: 0x0d1014,
  },
  // The two ships a pacing lap is run against: plain, and the same as each other.
  'pace-1': {
    chassis: 'twin',
    primary: 0x8a95a3,
    accent: 0x3a414a,
    number: 'P1',
    team: 'Pace ship',
    tag: 'PCA',
  },
  'pace-2': {
    chassis: 'twin',
    primary: 0x6b7480,
    accent: 0x3a414a,
    number: 'P2',
    team: 'Pace ship',
    tag: 'PCB',
  },
};

const FALLBACK: readonly ShipLook[] = Object.values(LOOKS);

/** The look the player has before choosing one: the game's own. */
export const PLAYER_LOOK: ShipLook = LOOKS['player'] as ShipLook;

let mine: ShipLook | undefined;

/**
 * The look the player chose, or undefined for the one the game comes with.
 * Presentation only: the simulation never hears of it. Everything that draws
 * the player — the stage, the tower, the garage's diagram, the route sheet,
 * the dash, the results — asks `lookOf('player')` and gets this.
 */
export function setPlayerLook(look: ShipLook | undefined): void {
  mine = look;
}

/** The look a racer flies under. Stable for an id, whatever the roster does. */
export function lookOf(id: string): ShipLook {
  if (id === 'player' && mine !== undefined) return mine;
  const known = LOOKS[id];
  if (known !== undefined) return known;
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return FALLBACK[1 + (h % (FALLBACK.length - 1))] as ShipLook;
}

/**
 * Everything about a look that changes what its model is, as one string: two
 * looks with the same key are the same ship to draw, and a model is rebuilt
 * when its key changes and not before.
 */
export function lookKey(look: ShipLook): string {
  return [
    look.chassis,
    look.primary.toString(16),
    look.accent.toString(16),
    look.body ?? 'satin',
    look.pattern ?? 'solid',
    look.emblem ?? 'none',
    look.number,
    look.team,
    look.mark ?? '',
    look.plate ?? 'slant',
    (look.ink ?? 0xffffff).toString(16),
  ].join('|');
}

/** A team colour as CSS, for the parts of the screen that are not WebGL. */
export function cssOf(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}
