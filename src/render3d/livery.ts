// Who each racer is on screen: a chassis, two colours, a number and a team.
//
// Presentation only. The simulation knows a racer by an id and a build; which
// hull that build is bolted to changes nothing about how it flies. But a field
// of nine identical arrows is not a field, and the tracking bar needs a colour
// to point at — so every racer gets an identity here, in one place, that the
// 3D view, the timing tower and the garage all read.

export type Chassis = 'apex' | 'solaris' | 'twin';

export interface ShipLook {
  readonly chassis: Chassis;
  readonly primary: number;
  readonly accent: number;
  readonly number: string;
  readonly team: string;
  /** A short tag for a timing tower: three letters, like a broadcast. */
  readonly tag: string;
}

const LOOKS: Record<string, ShipLook> = {
  player: {
    chassis: 'apex',
    primary: 0x1e88e5,
    accent: 0x38d9ff,
    number: '07',
    team: 'Apex Racing',
    tag: 'YOU',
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
  },
  'rival-2': {
    chassis: 'twin',
    primary: 0x2f8f4e,
    accent: 0x0d1014,
    number: '90',
    team: 'Rook Black',
    tag: 'ROO',
  },
  'rival-3': {
    chassis: 'apex',
    primary: 0x9b6bff,
    accent: 0xf5a623,
    number: '19',
    team: 'Kest Grand Prix',
    tag: 'KES',
  },
  'rival-4': {
    chassis: 'solaris',
    primary: 0xc8ccd2,
    accent: 0xd7263d,
    number: '88',
    team: 'Crane Heavy',
    tag: 'CRA',
  },
  'rival-5': {
    chassis: 'solaris',
    primary: 0xe64fa3,
    accent: 0x1e88e5,
    number: '63',
    team: 'Rell Dynamics',
    tag: 'REL',
  },
  'rival-6': {
    chassis: 'apex',
    primary: 0x1fb89a,
    accent: 0x6ee7a8,
    number: '05',
    team: 'Delune Orbital',
    tag: 'DEL',
  },
  'rival-7': {
    chassis: 'apex',
    primary: 0xf2c230,
    accent: 0x1c2026,
    number: '31',
    team: 'Vale Haulage',
    tag: 'VAL',
  },
  'rival-8': {
    chassis: 'solaris',
    primary: 0xe66a1f,
    accent: 0xf5a623,
    number: '12',
    team: 'Solaris Works',
    tag: 'KYR',
  },
  'rival-9': {
    chassis: 'twin',
    primary: 0x9be22d,
    accent: 0x1c2026,
    number: '27',
    team: 'Tarrow Voidworks',
    tag: 'TAR',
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

/** The look a racer flies under. Stable for an id, whatever the roster does. */
export function lookOf(id: string): ShipLook {
  const known = LOOKS[id];
  if (known !== undefined) return known;
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return FALLBACK[1 + (h % (FALLBACK.length - 1))] as ShipLook;
}

/** A team colour as CSS, for the parts of the screen that are not WebGL. */
export function cssOf(colour: number): string {
  return `#${colour.toString(16).padStart(6, '0')}`;
}
