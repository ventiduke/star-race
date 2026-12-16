// A silhouette for every part, by name.
//
// `ships.ts` builds a chassis and bolts things to it. What a thing looks like
// when it is not one of the classic game's components is decided here: a
// ruleset names a **shape** for each of its parts (`KitItem.shape`) and a
// colour for it to glow in (`KitItem.glow`), and this file knows how to build
// each shape out of the same lofts, tubes and plates everything else is made
// of. Nothing here knows what a part does, or what game it is from.
//
// The rule for a shape is one idea, readable at sixty pixels: a ring of small
// nozzles, a long barrel, a dish, a claw. Where it goes is decided by its
// **family** — drives at the tail, wings' things on the wings, guns under
// them — which is the first word of a fallback too: a shape nobody has drawn
// yet is drawn as its family's plain one, in its own colour, in the right
// place, so a new part is never a hole in the model.

import * as THREE from 'three';
import { Kit, box, loft, plate, tube } from './kit';
import type { Nozzle } from './ships';

type V3 = readonly [number, number, number];

/** Where on a hull each family of shape goes. Mirrored families give the +z side. */
export type Family = 'drive' | 'aero' | 'bulwark' | 'arms' | 'tech' | 'nav';

/** Where a chassis takes each family, in order of fitting. */
export interface Hardpoints {
  /** Drives: the main bell's place first, then wherever else thrust can go. */
  readonly drive: readonly V3[];
  /** Mirrored across z: each is the +z one of a pair. */
  readonly aero: readonly V3[];
  readonly bulwark: readonly V3[];
  /** Mirrored across z. */
  readonly arms: readonly V3[];
  readonly tech: readonly V3[];
  readonly nav: readonly V3[];
  /** Half the hull's width where armour would hang, and how low its belly is. */
  readonly beam: number;
  readonly keel: number;
}

interface Ctx {
  readonly kit: Kit;
  readonly nozzles: Nozzle[];
  readonly at: V3;
  /** One to three: how many stars the part has. */
  readonly level: number;
  /** 1 at one star, a little more at each star after. */
  readonly grow: number;
  /** How many of its family were fitted before it: the first drive is the big one. */
  readonly nth: number;
  readonly points: Hardpoints;
}

type Shape = (c: Ctx) => void;

const lens = (radius: number): THREE.BufferGeometry => tube(radius, radius, 0.06, 12);
const ringX = (radius: number, thick: number, sides = 20): THREE.BufferGeometry => {
  const g = new THREE.TorusGeometry(radius, thick, 6, sides);
  g.rotateY(Math.PI / 2);
  return g;
};
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** The same thing on both sides of the ship. `side` is +1 or -1; build with z times it. */
const both = (body: (side: number) => void): void => {
  body(1);
  body(-1);
};

/** A main engine's exhaust, for a drive that is one. Later drives are smaller and idle less. */
const burn = (c: Ctx, back: number, radius: number, dy = 0, dz = 0): void => {
  c.nozzles.push({
    position: new THREE.Vector3(c.at[0] - back, c.at[1] + dy, c.at[2] + dz),
    radius,
    main: true,
  });
};

/** A plain bell: a throat, a skirt and a lit mouth. */
const bell = (c: Ctx, radius: number, length: number, dy = 0, dz = 0): void => {
  const [x, y, z] = c.at;
  c.kit.add(tube(radius * 0.62, radius * 0.78, length * 0.5, 12), 'gunmetal', [x - length * 0.25, y + dy, z + dz]);
  c.kit.add(tube(radius * 0.72, radius, length * 0.6, 14), 'titanium', [x - length * 0.75, y + dy, z + dz]);
  c.kit.add(lens(radius * 0.8), 'glow', [x - length * 0.92, y + dy, z + dz]);
  burn(c, length * 1.02, radius * 0.95, dy, dz);
};

// A drive after the first is drawn at this share of its size: there is one main engine.
const second = (c: Ctx): number => (c.nth === 0 ? 1 : 0.62) * c.grow;

const SHAPES: Record<string, Shape> = {
  // -------------------------------------------------------------------------
  // Drives
  // -------------------------------------------------------------------------

  /** A ring of small nozzles round a hub: many little pushes. */
  'ion-thruster': (c) => {
    const s = second(c);
    const [x, y, z] = c.at;
    c.kit.add(tube(0.3 * s, 0.36 * s, 0.5 * s, 10), 'gunmetal', [x - 0.25 * s, y, z]);
    c.kit.add(tube(0.52 * s, 0.52 * s, 0.1 * s, 16), 'titanium', [x - 0.55 * s, y, z]);
    const count = 6;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const dy = Math.cos(a) * 0.36 * s;
      const dz = Math.sin(a) * 0.36 * s;
      c.kit.add(tube(0.09 * s, 0.13 * s, 0.26 * s, 8), 'titanium', [x - 0.7 * s, y + dy, z + dz]);
      c.kit.add(lens(0.1 * s), 'glow', [x - 0.84 * s, y + dy, z + dz]);
    }
    c.kit.add(lens(0.16 * s), 'glow', [x - 0.62 * s, y, z]);
    burn(c, 0.9 * s, 0.42 * s);
  },

  /** A short fat bell wound with coil: shove, not speed. */
  'torque-coil': (c) => {
    const s = second(c);
    const [x, y, z] = c.at;
    c.kit.add(tube(0.44 * s, 0.56 * s, 0.8 * s, 14), 'gunmetal', [x - 0.4 * s, y, z]);
    for (let i = 0; i < 3; i += 1) {
      c.kit.add(ringX((0.5 + i * 0.035) * s, 0.055 * s), 'glow', [x - (0.16 + i * 0.24) * s, y, z]);
    }
    c.kit.add(tube(0.5 * s, 0.6 * s, 0.16 * s, 14), 'titanium', [x - 0.86 * s, y, z]);
    c.kit.add(lens(0.46 * s), 'glow', [x - 0.93 * s, y, z]);
    burn(c, 1.0 * s, 0.52 * s);
  },

  /** A long pipe ending in open petals: the one that lights. */
  afterburner: (c) => {
    const s = second(c);
    const [x, y, z] = c.at;
    c.kit.add(tube(0.3 * s, 0.34 * s, 1.3 * s, 12), 'gunmetal', [x - 0.65 * s, y, z]);
    c.kit.add(ringX(0.36 * s, 0.045 * s), 'glow', [x - 1.0 * s, y, z]);
    const petals = 8;
    for (let i = 0; i < petals; i += 1) {
      const a = (i / petals) * Math.PI * 2;
      c.kit.add(
        box(0.52 * s, 0.03 * s, 0.24 * s),
        'titanium',
        [x - 1.5 * s, y + Math.cos(a) * 0.4 * s, z + Math.sin(a) * 0.4 * s],
        [a + Math.PI / 2, 0, 0.28],
      );
    }
    c.kit.add(lens(0.27 * s), 'glow', [x - 1.34 * s, y, z]);
    burn(c, 1.5 * s, 0.4 * s);
  },

  /** A sphere held in a cage: a small sun, and a short throat behind it. */
  'fusion-drive': (c) => {
    const s = second(c);
    const [x, y, z] = c.at;
    c.kit.add(tube(0.3 * s, 0.34 * s, 0.3 * s, 10), 'gunmetal', [x - 0.15 * s, y, z]);
    c.kit.add(new THREE.SphereGeometry(0.34 * s, 14, 10), 'glow', [x - 0.62 * s, y, z]);
    for (const turn of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const cage = new THREE.TorusGeometry(0.46 * s, 0.04 * s, 6, 22);
      cage.rotateX(turn);
      c.kit.add(cage, 'titanium', [x - 0.62 * s, y, z]);
    }
    c.kit.add(ringX(0.46 * s, 0.05 * s), 'gunmetal', [x - 0.62 * s, y, z]);
    c.kit.add(tube(0.26 * s, 0.4 * s, 0.34 * s, 12), 'titanium', [x - 1.2 * s, y, z]);
    burn(c, 1.4 * s, 0.4 * s);
  },

  /** A bell with a flyball governor standing on it: two weights on arms, holding the engine back. */
  governor: (c) => {
    const s = second(c);
    const [x, y, z] = c.at;
    bell(c, 0.36 * s, 1.0 * s);
    c.kit.add(box(0.05, 0.36 * s, 0.05), 'gunmetal', [x - 0.3 * s, y + 0.36 * s, z]);
    both((side) => {
      c.kit.add(box(0.04, 0.04, 0.3 * s), 'titanium', [x - 0.3 * s, y + 0.5 * s, z + side * 0.14 * s], [side * 0.6, 0, 0]);
      c.kit.add(new THREE.SphereGeometry(0.08 * s, 8, 6), 'glow', [x - 0.3 * s, y + 0.42 * s, z + side * 0.28 * s]);
    });
  },

  /** A heavy wheel turning about the engine's axis, its rim lit, and a small bell behind. */
  flywheel: (c) => {
    const s = second(c);
    const [x, y, z] = c.at;
    const wheel = new THREE.CylinderGeometry(0.55 * s, 0.55 * s, 0.14 * s, 20);
    wheel.rotateZ(Math.PI / 2);
    c.kit.add(wheel, 'titanium', [x - 0.3 * s, y, z]);
    c.kit.add(ringX(0.56 * s, 0.04 * s, 24), 'glow', [x - 0.3 * s, y, z]);
    c.kit.add(tube(0.14 * s, 0.14 * s, 0.3 * s, 8), 'gunmetal', [x - 0.3 * s, y, z]);
    bell(c, 0.28 * s, 0.9 * s);
  },

  drive: (c) => {
    const s = second(c);
    bell(c, 0.34 * s, 1.1 * s, 0, 0.3 * s);
    bell(c, 0.34 * s, 1.1 * s, 0, -0.3 * s);
  },

  // -------------------------------------------------------------------------
  // Aero: on the wings, both sides
  // -------------------------------------------------------------------------

  /** Fins standing on the tips. */
  winglets: (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const h = 0.8 * c.grow;
      c.kit.add(
        plate(
          [
            [0.5, 0],
            [-0.55, 0],
            [-0.85, h],
            [-0.3, h],
          ],
          0.06,
        ),
        'primary',
        [x, y, z * side],
        [-Math.PI / 2, 0, 0],
      );
      c.kit.add(box(0.5, 0.05, 0.07), 'glow', [x - 0.58, y + h, z * side]);
    }),

  /** Flaps split open on the trailing edge, one up and one down. */
  'air-brake': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const w = 0.7 * c.grow;
      for (const up of [1, -1]) {
        c.kit.add(box(0.5, 0.04, w), 'gunmetal', [x - 0.2, y + up * 0.14, z * side], [0, 0, up * -0.55]);
        c.kit.add(box(0.06, 0.04, w), 'glow', [x - 0.42, y + up * 0.27, z * side], [0, 0, up * -0.55]);
      }
      c.kit.add(tube(0.07, 0.07, 0.12, 8), 'titanium', [x + 0.04, y, z * side]);
    }),

  /** A ring turning about a lit core. */
  gyro: (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const r = 0.3 * c.grow;
      const outer = new THREE.TorusGeometry(r, 0.045, 6, 20);
      outer.rotateX(Math.PI / 2 - 0.35);
      c.kit.add(outer, 'titanium', [x, y + 0.3, z * side]);
      const inner = new THREE.TorusGeometry(r * 0.66, 0.035, 6, 16);
      inner.rotateZ(0.5);
      c.kit.add(inner, 'gunmetal', [x, y + 0.3, z * side]);
      c.kit.add(new THREE.SphereGeometry(r * 0.3, 8, 6), 'glow', [x, y + 0.3, z * side]);
      c.kit.add(box(0.08, 0.3, 0.08), 'gunmetal', [x, y + 0.1, z * side]);
    }),

  /** Skirts along the belly, with the light they trap. */
  'ground-effect': (c) =>
    both((side) => {
      const [x] = c.at;
      const out = c.points.beam * 0.9;
      const len = 2.0 * c.grow;
      c.kit.add(box(len, 0.22, 0.05), 'dark', [x * 0.2 - 0.3, c.points.keel - 0.08, out * side]);
      c.kit.add(box(len * 0.92, 0.04, 0.07), 'glow', [x * 0.2 - 0.3, c.points.keel - 0.2, out * side]);
    }),

  /** A deep fin hung under each wing, with a weight at its foot. */
  keel: (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const h = 0.6 * c.grow;
      c.kit.add(box(0.5, h, 0.05), 'primary', [x - 0.1, y - h / 2, z * side]);
      const bulb = new THREE.SphereGeometry(0.1, 8, 6);
      bulb.scale(2.2, 1, 1);
      c.kit.add(bulb, 'gunmetal', [x - 0.1, y - h, z * side]);
      c.kit.add(box(0.5, 0.04, 0.07), 'glow', [x - 0.1, y - h * 0.5, z * side]);
    }),

  /** Three slats in a row along each wing, each tipped a little more. */
  'trim-vanes': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const w = 0.5 * c.grow;
      for (let i = 0; i < 3; i += 1) {
        c.kit.add(box(0.22, 0.03, w), 'primary', [x + 0.3 - i * 0.3, y + 0.1 + i * 0.04, z * side], [0, 0, -0.3]);
        c.kit.add(box(0.03, 0.035, w), 'glow', [x + 0.2 - i * 0.3, y + 0.07 + i * 0.04, z * side], [0, 0, -0.3]);
      }
    }),

  aero: (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      c.kit.add(box(0.5, 0.05, 0.4 * c.grow), 'primary', [x, y + 0.05, z * side]);
      c.kit.add(box(0.08, 0.06, 0.4 * c.grow), 'glow', [x - 0.28, y + 0.05, z * side]);
    }),

  // -------------------------------------------------------------------------
  // Bulwark
  // -------------------------------------------------------------------------

  /** Slabs hung on the flanks. */
  'hull-plating': (c) =>
    both((side) => {
      const [x] = c.at;
      const out = c.points.beam + 0.07;
      const len = 1.5 * c.grow;
      c.kit.add(box(len, 0.44, 0.09), 'gunmetal', [x, c.points.keel + 0.3, out * side], [side * 0.12, 0, 0]);
      c.kit.add(box(len * 0.42, 0.34, 0.1), 'dark', [x + len * 0.24, c.points.keel + 0.3, (out + 0.03) * side], [side * 0.12, 0, 0]);
      c.kit.add(box(len * 0.9, 0.05, 0.11), 'glow', [x, c.points.keel + 0.55, (out + 0.01) * side]);
    }),

  /** An emitter: a ball of light on a hexagonal foot. */
  'shield-cell': (c) => {
    const [x, y, z] = c.at;
    const up = y < 0 ? -1 : 1;
    const r = 0.22 * c.grow;
    c.kit.add(tube(r * 1.5, r * 1.8, 0.08, 6), 'gunmetal', c.at, [0, 0, (Math.PI / 2) * up]);
    c.kit.add(new THREE.SphereGeometry(r, 12, 8), 'glow', [x, y + (0.06 + r * 0.6) * up, z]);
    const hoop = new THREE.TorusGeometry(r * 1.35, 0.03, 6, 18);
    hoop.rotateX(Math.PI / 2);
    c.kit.add(hoop, 'titanium', [x, y + (0.06 + r * 0.6) * up, z]);
  },

  /** A small machine docked on the back, rotors folded out. */
  'repair-drone': (c) => {
    const [x, y, z] = c.at;
    const up = y < 0 ? -1 : 1;
    const s = c.grow;
    c.kit.add(box(0.4 * s, 0.14, 0.3 * s), 'ceramic', [x, y + 0.14 * up, z]);
    c.kit.add(box(0.1, 0.06, 0.2 * s), 'glow', [x + 0.2 * s, y + 0.15 * up, z]);
    for (const dx of [-0.24, 0.24]) {
      for (const dz of [-0.26, 0.26]) {
        const rotor = new THREE.TorusGeometry(0.12 * s, 0.022, 5, 12);
        rotor.rotateX(Math.PI / 2);
        c.kit.add(rotor, 'titanium', [x + dx * s, y + 0.2 * up, z + dz * s]);
      }
    }
    c.kit.add(box(0.06, 0.1, 0.06), 'gunmetal', [x, y + 0.05 * up, z]);
  },

  /** Tiles, each tipped a little, with the charge showing in the gaps. */
  'reactive-armor': (c) => {
    const [x, y, z] = c.at;
    const up = y < 0 ? -1 : 1;
    const s = c.grow;
    c.kit.add(box(0.82 * s, 0.03, 0.56 * s), 'glow', [x, y + 0.05 * up, z]);
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        c.kit.add(
          box(0.23 * s, 0.07, 0.24 * s),
          (i + j) % 2 === 0 ? 'gunmetal' : 'titanium',
          [x + (i - 1) * 0.27 * s, y + 0.1 * up, z + (j - 0.5) * 0.28 * s],
          [(j - 0.5) * 0.3, 0, (i - 1) * 0.12],
        );
      }
    }
  },

  /** A strapped box with its lock lit. */
  strongbox: (c) => {
    const [x, y, z] = c.at;
    const up = y < 0 ? -1 : 1;
    const s = c.grow;
    c.kit.add(box(0.5 * s, 0.3 * s, 0.4 * s), 'gunmetal', [x, y + 0.15 * s * up, z]);
    for (const dx of [-0.15, 0.15]) c.kit.add(box(0.05, 0.32 * s, 0.42 * s), 'titanium', [x + dx * s, y + 0.15 * s * up, z]);
    c.kit.add(box(0.06, 0.1, 0.1), 'glow', [x + 0.26 * s, y + 0.15 * s * up, z]);
  },

  /** Two hoops over the back and a rail joining them: a roll cage. */
  'crash-cage': (c) => {
    const [x, y, z] = c.at;
    const up = y < 0 ? -1 : 1;
    const s = c.grow;
    for (const dx of [-0.3, 0.3]) {
      const hoop = new THREE.TorusGeometry(0.34 * s, 0.035, 5, 14, Math.PI);
      hoop.rotateY(Math.PI / 2);
      if (up < 0) hoop.rotateX(Math.PI);
      c.kit.add(hoop, 'titanium', [x + dx * s, y, z]);
    }
    c.kit.add(box(0.7 * s, 0.04, 0.04), 'titanium', [x, y + 0.34 * s * up, z]);
    c.kit.add(box(0.6 * s, 0.03, 0.05), 'glow', [x, y + 0.37 * s * up, z]);
  },

  bulwark: (c) => {
    const [x, y, z] = c.at;
    const up = y < 0 ? -1 : 1;
    c.kit.add(tube(0.3, 0.36, 0.08, 6), 'gunmetal', c.at, [0, 0, (Math.PI / 2) * up]);
    c.kit.add(new THREE.OctahedronGeometry(0.2 * c.grow), 'glow', [x, y + 0.2 * up, z]);
  },

  // -------------------------------------------------------------------------
  // Arms: under the wings, both sides
  // -------------------------------------------------------------------------

  /** A long thin barrel. */
  'pulse-laser': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const len = 1.5 * c.grow;
      c.kit.add(box(0.5, 0.16, 0.16), 'gunmetal', [x, y, z * side]);
      c.kit.add(tube(0.04, 0.05, len, 8), 'titanium', [x + 0.25 + len / 2, y, z * side]);
      c.kit.add(tube(0.075, 0.075, 0.12, 8), 'glow', [x + 0.25 + len, y, z * side]);
      c.kit.add(ringX(0.08, 0.02, 10), 'glow', [x + 0.25 + len * 0.5, y, z * side]);
    }),

  /** A drum of mines across the tail, the next one showing. */
  'mine-layer': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const s = c.grow;
      const drum = new THREE.CylinderGeometry(0.22 * s, 0.22 * s, 0.34 * s, 12);
      drum.rotateX(Math.PI / 2);
      c.kit.add(drum, 'gunmetal', [x - 0.9, y, z * side]);
      c.kit.add(new THREE.IcosahedronGeometry(0.14 * s, 0), 'glow', [x - 1.14, y - 0.04, z * side]);
      c.kit.add(box(0.5, 0.06, 0.1), 'dark', [x - 0.6, y + 0.06, z * side]);
    }),

  /** A box of tubes with the warheads looking out. */
  'missile-rack': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const level = c.level;
      c.kit.add(box(0.95, 0.2, 0.2 + level * 0.1), 'gunmetal', [x, y, z * side]);
      for (let i = 0; i < level + 1; i += 1) {
        const dz = (i - level / 2) * 0.13;
        c.kit.add(tube(0.045, 0.045, 0.3, 8), 'ceramic', [x + 0.5, y - 0.02, z * side + dz]);
        c.kit.add(new THREE.ConeGeometry(0.05, 0.14, 8), 'glow', [x + 0.72, y - 0.02, z * side + dz], [0, 0, -Math.PI / 2]);
      }
    }),

  /** A dark ball wound three ways with coil. */
  emp: (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const r = 0.2 * c.grow;
      c.kit.add(box(0.08, 0.2, 0.08), 'gunmetal', [x, y + 0.02, z * side]);
      c.kit.add(new THREE.SphereGeometry(r, 10, 8), 'dark', [x, y - 0.16 - r * 0.4, z * side]);
      for (const turn of [0, Math.PI / 2]) {
        const coil = new THREE.TorusGeometry(r * 1.12, 0.03, 5, 16);
        coil.rotateY(turn);
        c.kit.add(coil, 'glow', [x, y - 0.16 - r * 0.4, z * side]);
      }
      const flat = new THREE.TorusGeometry(r * 1.12, 0.03, 5, 16);
      flat.rotateX(Math.PI / 2);
      c.kit.add(flat, 'glow', [x, y - 0.16 - r * 0.4, z * side]);
    }),

  /** A short barrel with a hook hung off its muzzle. */
  'bounty-hook': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const len = 0.9 * c.grow;
      c.kit.add(box(0.4, 0.14, 0.14), 'gunmetal', [x, y, z * side]);
      c.kit.add(tube(0.05, 0.05, len, 8), 'titanium', [x + 0.2 + len / 2, y, z * side]);
      c.kit.add(new THREE.TorusGeometry(0.12, 0.03, 5, 12, Math.PI * 1.3), 'hazard', [x + 0.26 + len, y - 0.12, z * side]);
      c.kit.add(new THREE.SphereGeometry(0.05, 6, 5), 'glow', [x + 0.2 + len, y, z * side]);
    }),

  /** A thin lance with a forked, lit tip and rings of charge along it. */
  'shock-lance': (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      const len = 1.2 * c.grow;
      c.kit.add(tube(0.09, 0.06, 0.5, 8), 'gunmetal', [x, y, z * side]);
      c.kit.add(tube(0.03, 0.03, len, 6), 'titanium', [x + 0.25 + len / 2, y, z * side]);
      for (const dy of [-0.07, 0.07]) c.kit.add(box(0.3, 0.025, 0.025), 'glow', [x + 0.3 + len, y + dy, z * side]);
      for (const share of [0.3, 0.6]) c.kit.add(ringX(0.07, 0.018, 10), 'glow', [x + 0.25 + len * share, y, z * side]);
    }),

  arms: (c) =>
    both((side) => {
      const [x, y, z] = c.at;
      c.kit.add(box(0.7, 0.18, 0.2), 'gunmetal', [x, y, z * side]);
      c.kit.add(box(0.1, 0.06, 0.22), 'glow', [x + 0.3, y, z * side]);
    }),

  // -------------------------------------------------------------------------
  // Tech
  // -------------------------------------------------------------------------

  /** A cell with cooling fins down its length. */
  capacitor: (c) => {
    const [x, y, z] = c.at;
    const len = 0.7 * c.grow;
    c.kit.add(tube(0.13, 0.13, len, 10), 'gunmetal', [x, y + 0.08, z]);
    for (let i = 0; i < 5; i += 1) {
      c.kit.add(tube(0.2, 0.2, 0.03, 10), 'titanium', [x - len * 0.4 + i * len * 0.2, y + 0.08, z]);
    }
    c.kit.add(lens(0.11), 'glow', [x + len / 2 + 0.02, y + 0.08, z]);
    c.kit.add(lens(0.11), 'glow', [x - len / 2 - 0.02, y + 0.08, z]);
  },

  /** A mouth open to the front. */
  'tow-scoop': (c) => {
    const [x, y, z] = c.at;
    const s = c.grow;
    c.kit.add(tube(0.3 * s, 0.14 * s, 0.6 * s, 12, true), 'gunmetal', [x + 0.1, y + 0.1, z]);
    c.kit.add(ringX(0.3 * s, 0.04, 16), 'glow', [x + 0.4 * s, y + 0.1, z]);
    c.kit.add(lens(0.13 * s), 'dark', [x - 0.16 * s, y + 0.1, z]);
  },

  /** A cluster of masts at different heights. */
  jammer: (c) => {
    const [x, y, z] = c.at;
    c.kit.add(box(0.4, 0.07, 0.26), 'gunmetal', [x, y + 0.03, z]);
    const masts: readonly [number, number, number][] = [
      [-0.12, 0.5, -0.07],
      [0, 0.74, 0.06],
      [0.13, 0.36, -0.04],
    ];
    for (const [dx, h, dz] of masts) {
      const tall = h * c.grow;
      c.kit.add(box(0.03, tall, 0.03), 'titanium', [x + dx, y + tall / 2, z + dz]);
      c.kit.add(box(0.14, 0.025, 0.025), 'titanium', [x + dx, y + tall * 0.7, z + dz]);
      c.kit.add(new THREE.SphereGeometry(0.045, 6, 5), 'glow', [x + dx, y + tall, z + dz]);
    }
  },

  /** A jointed arm ending in a claw. */
  'salvage-rig': (c) => {
    const [x, y, z] = c.at;
    const s = c.grow;
    const out = z >= 0 ? 1 : -1;
    c.kit.add(box(0.2, 0.12, 0.2), 'gunmetal', [x, y + 0.04, z]);
    c.kit.add(box(0.07, 0.07, 0.5 * s), 'hazard', [x, y + 0.2, z + out * 0.22 * s], [out * 0.5, 0, 0]);
    c.kit.add(new THREE.SphereGeometry(0.07, 8, 6), 'glow', [x, y + 0.33, z + out * 0.44 * s]);
    c.kit.add(box(0.5 * s, 0.06, 0.06), 'hazard', [x + 0.22 * s, y + 0.27, z + out * 0.46 * s], [0, 0, -0.25]);
    for (const dz of [-0.07, 0.07]) {
      c.kit.add(box(0.2, 0.035, 0.035), 'titanium', [x + 0.52 * s, y + 0.17, z + out * 0.46 * s + dz], [0, dz * 4, -0.7]);
    }
  },

  /** A stack of slabs, each turned a little on the one below: the books. */
  ledger: (c) => {
    const [x, y, z] = c.at;
    const s = c.grow;
    for (let i = 0; i < 4; i += 1) {
      c.kit.add(box(0.42 * s - i * 0.04, 0.05, 0.3 * s - i * 0.02), i % 2 === 0 ? 'ceramic' : 'gunmetal', [x + i * 0.02, y + 0.03 + i * 0.06, z], [0, i * 0.12, 0]);
    }
    c.kit.add(box(0.06, 0.05, 0.24 * s), 'glow', [x + 0.2 * s, y + 0.27, z]);
  },

  /** A dial standing on a post, facing forward, its rim lit and one hand on it. */
  'pace-clock': (c) => {
    const [x, y, z] = c.at;
    const r = 0.22 * c.grow;
    c.kit.add(box(0.06, 0.1, 0.06), 'gunmetal', [x, y + 0.05, z]);
    c.kit.add(tube(r, r, 0.06, 16), 'ceramic', [x, y + r + 0.08, z]);
    c.kit.add(ringX(r, 0.025, 18), 'glow', [x + 0.035, y + r + 0.08, z]);
    c.kit.add(box(0.02, r * 0.8, 0.03), 'dark', [x + 0.04, y + r + 0.08 + r * 0.3, z], [0.6, 0, 0]);
  },

  tech: (c) => {
    const [x, y, z] = c.at;
    c.kit.add(
      loft(
        [
          { x: 0.4, w: 0.09, h: 0.08 },
          { x: 0.22, w: 0.16, h: 0.13 },
          { x: -0.3, w: 0.16, h: 0.13 },
          { x: -0.44, w: 0.09, h: 0.08 },
        ],
        8,
      ),
      'ceramic',
      [x, y + 0.08, z],
    );
    c.kit.add(box(0.06, 0.28, 0.34), 'glow', [x, y + 0.08, z]);
  },

  // -------------------------------------------------------------------------
  // Navigation: on the nose
  // -------------------------------------------------------------------------

  /** A dish, looking up the road. */
  'debris-scanner': (c) => {
    const [x, y, z] = c.at;
    const r = 0.26 * c.grow;
    c.kit.add(box(0.06, 0.2, 0.06), 'gunmetal', [x, y + 0.1, z]);
    c.kit.add(
      new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.3),
      'titanium',
      [x + 0.02, y + 0.26, z],
      [0, 0, Math.PI / 2 + 0.5],
    );
    c.kit.add(new THREE.SphereGeometry(0.05, 6, 5), 'glow', [x + 0.16, y + 0.34, z]);
  },

  /** A tall whip with crossbars: it talks to somebody far away. */
  'race-uplink': (c) => {
    const [x, y, z] = c.at;
    const tall = 0.9 * c.grow;
    c.kit.add(box(0.18, 0.06, 0.18), 'gunmetal', [x, y + 0.03, z]);
    c.kit.add(box(0.03, tall, 0.03), 'titanium', [x, y + tall / 2, z], [0, 0, 0.14]);
    for (const share of [0.45, 0.7]) {
      c.kit.add(box(0.03, 0.03, 0.3 * (1.1 - share)), 'titanium', [x - tall * share * 0.14, y + tall * share, z]);
    }
    c.kit.add(new THREE.SphereGeometry(0.055, 6, 5), 'glow', [x - tall * 0.14, y + tall, z]);
  },

  /** A dome with a lit band: it is working something out. */
  'evasion-plotter': (c) => {
    const [x, y, z] = c.at;
    const r = 0.2 * c.grow;
    c.kit.add(new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 'ceramic', [x, y + 0.02, z]);
    const band = new THREE.TorusGeometry(r * 1.02, 0.03, 5, 18);
    band.rotateX(Math.PI / 2);
    c.kit.add(band, 'glow', [x, y + 0.06, z]);
    c.kit.add(box(0.1, 0.05, 0.1), 'glow', [x, y + r + 0.01, z]);
  },

  /** A probe run out ahead of the nose. */
  prospector: (c) => {
    const [x, y, z] = c.at;
    const len = 1.0 * c.grow;
    c.kit.add(tube(0.025, 0.04, len, 6), 'titanium', [x + len / 2, y + 0.02, z]);
    c.kit.add(new THREE.OctahedronGeometry(0.09), 'glow', [x + len, y + 0.02, z]);
    c.kit.add(box(0.03, 0.2, 0.03), 'titanium', [x + len * 0.6, y + 0.02, z]);
    c.kit.add(box(0.03, 0.03, 0.2), 'titanium', [x + len * 0.6, y + 0.02, z]);
  },

  /** Two posts and a barrier across them. */
  tollgate: (c) => {
    const [x, y, z] = c.at;
    const s = c.grow;
    for (const dz of [-0.16, 0.16]) c.kit.add(box(0.05, 0.32 * s, 0.05), 'titanium', [x, y + 0.16 * s, z + dz * s]);
    c.kit.add(box(0.04, 0.04, 0.5 * s), 'hazard', [x, y + 0.3 * s, z]);
    c.kit.add(new THREE.SphereGeometry(0.05, 6, 5), 'glow', [x, y + 0.34 * s, z + 0.16 * s]);
  },

  /** A low blade run along the nose with a lit line down it, and ticks across. */
  'racing-line': (c) => {
    const [x, y, z] = c.at;
    const len = 0.9 * c.grow;
    c.kit.add(box(len, 0.04, 0.12), 'gunmetal', [x + len / 2, y + 0.02, z]);
    c.kit.add(box(len * 0.9, 0.03, 0.04), 'glow', [x + len / 2, y + 0.05, z]);
    for (const share of [0.25, 0.5, 0.75]) c.kit.add(box(0.03, 0.03, 0.2), 'glow', [x + len * share, y + 0.05, z]);
  },

  nav: (c) => {
    const [x, y, z] = c.at;
    c.kit.add(box(0.3, 0.06, 0.26), 'gunmetal', c.at);
    c.kit.add(new THREE.SphereGeometry(0.06 * c.grow, 6, 5), 'glow', [x, y + 0.1, z]);
  },
};

const FAMILIES: readonly Family[] = ['drive', 'aero', 'bulwark', 'arms', 'tech', 'nav'];

/** Whether a name is one of the six families: the plain shape every chassis can take. */
export const isFamily = (name: string): name is Family => (FAMILIES as readonly string[]).includes(name);

/** Every shape this file can build, by name. */
export const SHAPE_NAMES: readonly string[] = Object.keys(SHAPES);

/**
 * Bolt one shape on. `family` says where; `shape` says what, and falls back to
 * the family's own when nobody has drawn it. Returns where it went, for a
 * label or a spark.
 */
export function mountShape(
  kit: Kit,
  nozzles: Nozzle[],
  points: Hardpoints,
  family: Family,
  shape: string,
  level: number,
  nth: number,
  glow: number,
): V3 {
  const list = points[family];
  const base = list[Math.min(nth, list.length - 1)] as V3;
  // More of a family than a chassis has places for: each one a step further back.
  const over = Math.max(0, nth - (list.length - 1));
  const at = add(base, [-0.38 * over, 0, 0]);
  kit.tone = glow;
  (SHAPES[shape] ?? (SHAPES[family] as Shape))({
    kit,
    nozzles,
    at,
    level,
    grow: 1 + 0.16 * (Math.max(1, Math.min(3, level)) - 1),
    nth,
    points,
  });
  // A star is a pip of the part's own light beside it: two stars, one pip; three, two.
  for (let i = 1; i < level; i += 1) {
    kit.add(box(0.09, 0.05, 0.09), 'glow', [at[0] - 0.1 - i * 0.16, at[1] + (at[1] < 0 ? -0.05 : 0.05), Math.abs(at[2]) < 0.05 ? 0.16 : at[2] * 0.9]);
  }
  return at;
}
