// The ships, and what is bolted to them.
//
// The style guide's rule is that an upgrade is **physically mounted and
// visibly distinct on the hull rather than hidden in a stat menu**. So a model
// is two things: a chassis, which is who the racer is, and the modules on its
// hardpoints, which are read straight off the build the simulation was given.
// Fit a second shield and there are two emitters on the spine; take a part to
// level three and it is bigger, finned and brighter.
//
// Three chassis, deliberately unalike in silhouette: an aerospace prototype
// with wings it does not need, a pressurised sphere in a thruster ring, and a
// boxy twin-hull. A ship has to be told from its rivals at forty pixels.

import * as THREE from 'three';
import { componentById } from '../sim/ship';

/**
 * One thing bolted to a ship, as the model needs to know it. A `Fitted` from
 * the simulation is one of these; so is anything else that can say what family
 * of part it is, which is how a second ruleset gets its ships built by the same
 * hands without pretending its parts are the first one's.
 */
export interface KitItem {
  readonly componentId: string;
  readonly level: number;
  /** The family, when it is not a part `componentById` knows. */
  readonly category?: string;
  /**
   * What it looks like, for a ruleset whose parts are its own: the name of a
   * silhouette in `shapes.ts`, or of one nobody has drawn yet. With a shape,
   * `family` says where on the hull it goes and `glow` what colour it is lit in.
   */
  readonly shape?: string;
  readonly family?: Family;
  readonly glow?: number;
}
import {
  INK,
  Kit,
  SHEET,
  box,
  liverySheet,
  loft,
  plate,
  polygonRing,
  sheetPlate,
  shipMaterials,
  tube,
  type MatKey,
} from './kit';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Pattern, ShipLook } from './livery';
import { isFamily, mountShape, type Family, type Hardpoints } from './shapes';

/** Somewhere an exhaust comes out, in the ship's own space (+x is forward). */
export interface Nozzle {
  readonly position: THREE.Vector3;
  readonly radius: number;
  /** The main engine answers the throttle; the rest idle and steer. */
  readonly main: boolean;
  /** A dark matter engine burns violet. */
  readonly tint?: number;
}

/** One fitted part as the screen can point at it. */
export interface Mounted {
  /** Its index in the build, which is how the film names its condition. */
  readonly index: number;
  readonly componentId: string;
  readonly category: string;
  readonly level: number;
  /** Where on the hull it sits: where a leader line ends and a spark starts. */
  readonly anchor: THREE.Vector3;
}

export interface ShipModel {
  readonly root: THREE.Group;
  readonly nozzles: readonly Nozzle[];
  readonly mounted: readonly Mounted[];
  /** Roughly how big it is, for the shield bubble and the camera. */
  readonly radius: number;
  /**
   * How much of its light and colour it has, 1 whole to 0 out: a wreck is a
   * dark hull with its lamps off for as long as it lies there.
   */
  dim(share: number): void;
  dispose(): void;
}

type V3 = readonly [number, number, number];

/** Where a chassis takes each family of module. Pairs are mirrored across z. */
interface Sockets {
  readonly engine: V3;
  readonly thrusters: V3;
  readonly shields: readonly V3[];
  readonly crew: V3;
  readonly navigation: V3;
  readonly weapons: V3;
  readonly utility: readonly V3[];
  readonly collection: V3;
  /** Where the shapes of another ruleset go. */
  readonly points: Hardpoints;
}

/**
 * How many slots a hull shows it has. A ship grows at the same counts the
 * garage's diagram does: a bay at four, a second pair of surfaces at five, a
 * wider stance at six, and the full machine at eight.
 */
const STEPS = [4, 5, 6, 8] as const;
const stepOf = (slots: number): number => STEPS.filter((at) => slots >= at).length;

const lens = (radius: number): THREE.BufferGeometry => tube(radius, radius, 0.06, 12);

// ---------------------------------------------------------------------------
// Chassis
// ---------------------------------------------------------------------------

/** The aerospace prototype: a wheel-less endurance racer. */
function apex(kit: Kit, nozzles: Nozzle[], step: number): Sockets {
  // Fuselage, flat-bellied, rising to a spine behind the canopy.
  kit.add(
    loft(
      [
        { x: 2.35, w: 0.3, h: 0.17, y: -0.03, belly: 1 },
        { x: 1.4, w: 0.55, h: 0.33, y: 0.02, belly: 1 },
        { x: 0.4, w: 0.7, h: 0.46, y: 0.08, belly: 1 },
        { x: -0.8, w: 0.8, h: 0.45, y: 0.08, belly: 1 },
        { x: -1.9, w: 0.72, h: 0.36, y: 0.05, belly: 1 },
        { x: -2.6, w: 0.54, h: 0.27, y: 0.04, belly: 1 },
      ],
      8,
    ),
    'body',
  );
  // The nose is the team's colour: the first thing a rival sees of you.
  kit.add(
    loft(
      [
        { x: 3.15, w: 0.07, h: 0.05, y: -0.06, belly: 1 },
        { x: 2.75, w: 0.21, h: 0.12, y: -0.04, belly: 1 },
        { x: 2.33, w: 0.31, h: 0.18, y: -0.03, belly: 1 },
      ],
      8,
    ),
    'primary',
  );
  // Canopy.
  kit.add(new THREE.SphereGeometry(1, 18, 10), 'glass', [0.95, 0.3, 0], [0, 0, 0], [
    0.95, 0.3, 0.4,
  ]);
  kit.add(box(0.9, 0.05, 0.06), 'gunmetal', [0.95, 0.56, 0]);

  for (const side of [1, -1]) {
    // Main plane, swept, with a leading edge in the team colour.
    kit.add(
      plate(
        [
          [0.95, 0.55 * side],
          [-1.15, 2.55 * side],
          [-2.0, 2.55 * side],
          [-1.95, 0.55 * side],
        ],
        0.09,
      ),
      'body',
      [0, 0.0, 0],
    );
    kit.add(
      plate(
        [
          [0.98, 0.58 * side],
          [-1.13, 2.58 * side],
          [-1.36, 2.58 * side],
          [0.62, 0.58 * side],
        ],
        0.1,
      ),
      'accent',
      [0, 0.004, 0],
    );
    // Winglet.
    kit.add(
      plate(
        [
          [-1.15, 0],
          [-2.05, 0],
          [-2.3, 0.72],
          [-1.9, 0.72],
        ],
        0.06,
      ),
      'carbon',
      [0, 0.03, 2.55 * side],
      [-Math.PI / 2, 0, 0],
    );
    // Nacelle: the auxiliary engines every Apex carries.
    kit.add(
      loft(
        [
          { x: -0.1, w: 0.2, h: 0.2 },
          { x: -0.5, w: 0.31, h: 0.31 },
          { x: -1.9, w: 0.3, h: 0.3 },
          { x: -2.25, w: 0.24, h: 0.24 },
        ],
        12,
        true,
      ),
      'gunmetal',
      [0, 0.06, 1.28 * side],
    );
    kit.add(tube(0.26, 0.21, 0.32, 14), 'titanium', [-2.38, 0.06, 1.28 * side]);
    kit.add(lens(0.18), 'glowCyan', [-2.5, 0.06, 1.28 * side]);
    kit.add(tube(0.18, 0.18, 0.05, 12), 'dark', [-0.08, 0.06, 1.28 * side]);
    nozzles.push({
      position: new THREE.Vector3(-2.55, 0.06, 1.28 * side),
      radius: 0.2,
      main: false,
    });
    // Shoulder intake.
    kit.add(box(0.7, 0.16, 0.3), 'primary', [-0.35, 0.5, 0.48 * side], [0, 0, 0.06]);
    kit.add(box(0.06, 0.12, 0.26), 'dark', [0.01, 0.5, 0.48 * side]);
    // Tail fin, canted out.
    kit.add(
      plate(
        [
          [-1.55, 0],
          [-2.55, 0],
          [-2.85, 0.78],
          [-2.3, 0.78],
        ],
        0.06,
      ),
      'carbon',
      [0, 0.3, 0.62 * side],
      [-Math.PI / 2 + 0.22 * side, 0, 0],
    );
    // Belly strip: the cool light off the track, built in.
    kit.add(box(2.2, 0.03, 0.05), 'glowCyan', [-0.3, -0.21, 0.42 * side]);
  }
  // Rear wing across the fins.
  kit.add(box(0.62, 0.06, 2.3), 'carbon', [-2.58, 1.06, 0]);
  kit.add(box(0.1, 0.07, 2.3), 'primary', [-2.3, 1.065, 0]);

  // A ship with more slots is more ship.
  if (step >= 1) {
    // An engine bay: shoulders either side of the tail.
    for (const side of [1, -1]) {
      kit.add(box(1.0, 0.34, 0.2), 'gunmetal', [-2.05, 0.08, 0.72 * side]);
      kit.add(box(0.5, 0.36, 0.22), 'primary', [-1.7, 0.08, 0.72 * side]);
      kit.add(box(0.06, 0.26, 0.16), 'dark', [-2.56, 0.08, 0.72 * side]);
    }
  }
  if (step >= 2) {
    // Canards on the nose.
    for (const side of [1, -1]) {
      kit.add(
        plate(
          [
            [2.25, 0.28 * side],
            [1.75, 1.0 * side],
            [1.45, 1.0 * side],
            [1.6, 0.3 * side],
          ],
          0.06,
        ),
        'body',
        [0, 0.0, 0],
      );
    }
  }
  if (step >= 3) {
    // A second, lower pair of planes behind the first.
    for (const side of [1, -1]) {
      kit.add(
        plate(
          [
            [-1.5, 0.6 * side],
            [-2.55, 1.95 * side],
            [-2.95, 1.95 * side],
            [-2.6, 0.6 * side],
          ],
          0.07,
        ),
        'body',
        [0, -0.16, 0],
      );
      kit.add(box(0.5, 0.04, 0.06), 'glowCyan', [-2.72, -0.12, 1.95 * side]);
    }
  }
  if (step >= 4) {
    // A spine down the back and a keel under it.
    kit.add(
      loft(
        [
          { x: -0.2, w: 0.1, h: 0.08, y: 0.52 },
          { x: -1.0, w: 0.18, h: 0.16, y: 0.56 },
          { x: -2.3, w: 0.14, h: 0.12, y: 0.44 },
        ],
        6,
      ),
      'body',
    );
    kit.add(box(1.8, 0.18, 0.08), 'gunmetal', [-0.9, -0.28, 0]);
    kit.add(box(1.6, 0.03, 0.1), 'glowCyan', [-0.9, -0.38, 0]);
  }

  return {
    points: {
      drive: [
        [-2.6, 0.06, 0],
        [-2.2, 0.62, 0],
        [-2.5, -0.02, 0.36],
        [-2.5, -0.02, -0.36],
      ],
      aero: [
        [-1.55, 0.1, 2.6],
        [-1.75, 0.1, 1.9],
        [-2.3, 1.1, 1.2],
        [0.2, 0.08, 0.95],
      ],
      bulwark: [
        [-0.55, 0.56, 0],
        [-1.45, 0.47, 0],
        [0.2, -0.24, 0],
        [-2.0, 0.42, 0],
      ],
      arms: [
        [-0.75, -0.12, 1.85],
        [-0.55, -0.12, 0.98],
        [0.55, 0.06, 0.62],
        [-1.25, -0.12, 2.3],
      ],
      tech: [
        [-0.9, 0.3, 0.86],
        [-0.9, 0.3, -0.86],
        [-1.7, 0.3, 0.6],
        [-1.7, 0.3, -0.6],
      ],
      nav: [
        [1.95, 0.24, 0],
        [2.5, 0.08, 0],
        [1.5, 0.06, 0.44],
        [1.5, 0.06, -0.44],
      ],
      beam: 0.72,
      keel: -0.2,
    },
    engine: [-2.6, 0.06, 0],
    thrusters: [-1.55, 0.06, 2.62],
    shields: [
      [-0.55, 0.56, 0],
      [-1.45, 0.47, 0],
      [0.2, -0.24, 0],
    ],
    crew: [0.05, 0.56, 0],
    navigation: [1.95, 0.24, 0],
    weapons: [-0.75, -0.12, 1.85],
    utility: [
      [-0.9, 0.3, 0.86],
      [-0.9, 0.3, -0.86],
    ],
    collection: [0.9, -0.24, 0],
  };
}

/** The sphere: vacuum-only engineering, no fake wings. */
function solaris(kit: Kit, nozzles: Nozzle[], step: number): Sockets {
  const core = 1.0;
  kit.add(new THREE.IcosahedronGeometry(core, 3), 'body');
  // Bands in the team's second colour, on two meridians.
  kit.add(new THREE.TorusGeometry(core + 0.005, 0.085, 6, 36), 'accent');
  kit.add(
    new THREE.TorusGeometry(core + 0.005, 0.06, 6, 36),
    'accent',
    [0, 0, 0],
    [Math.PI / 2, 0, 0],
  );
  // The visor the crew looks out of.
  kit.add(
    new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    'glass',
    [0.72, 0.1, 0],
    [0, 0, -Math.PI / 2],
    [1, 0.6, 1],
  );
  kit.add(new THREE.TorusGeometry(0.5, 0.05, 6, 20), 'gunmetal', [0.72, 0.1, 0], [
    0,
    Math.PI / 2,
    0,
  ]);

  // The thruster ring: an octagon of trusses with a pod on every corner.
  const ring = 1.85;
  polygonRing(kit, 'gunmetal', ring * Math.cos(Math.PI / 8), 8, 0.09, 0.09, Math.PI / 8);
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    const y = Math.cos(a) * ring;
    const z = Math.sin(a) * ring;
    kit.at(
      [0, y, z],
      () => {
        kit.add(box(0.62, 0.5, 0.58), i % 2 === 0 ? 'ceramic' : 'gunmetal');
        kit.add(box(0.2, 0.52, 0.6), i % 2 === 0 ? 'primary' : 'dark', [0.18, 0, 0]);
        for (const off of [-0.14, 0.14]) {
          kit.add(tube(0.1, 0.085, 0.1, 10), 'titanium', [-0.34, 0, off]);
          kit.add(lens(0.07), 'glowCyan', [-0.38, 0, off]);
        }
      },
      [a, 0, 0],
    );
    nozzles.push({ position: new THREE.Vector3(-0.42, y, z), radius: 0.15, main: false });
    // A spoke back to the core on the four cardinal pods.
    if (i % 2 === 0) {
      kit.add(
        box(0.12, ring - core - 0.2, 0.12),
        'gunmetal',
        [0, Math.cos(a) * (core + ring - 0.1) * 0.5, Math.sin(a) * (core + ring - 0.1) * 0.5],
        [a, 0, 0],
      );
    }
  }
  // Hazard panel, because it is that kind of machine.
  kit.add(box(0.03, 0.22, 0.4), 'hazard', [0.2, -0.55, 0.82], [0.6, 0.1, 0]);

  // A ship with more slots is more ship.
  if (step >= 1) {
    // A collar round the waist, behind the visor.
    kit.add(new THREE.TorusGeometry(core + 0.1, 0.1, 6, 36), 'gunmetal', [-0.25, 0, 0], [0, Math.PI / 2, 0]);
  }
  if (step >= 2) {
    // Spokes to the four corner pods as well.
    for (let i = 1; i < 8; i += 2) {
      const a = (i / 8) * Math.PI * 2;
      kit.add(
        box(0.09, ring - core - 0.2, 0.09),
        'titanium',
        [0, Math.cos(a) * (core + ring - 0.1) * 0.5, Math.sin(a) * (core + ring - 0.1) * 0.5],
        [a, 0, 0],
      );
    }
  }
  if (step >= 3) {
    // A second ring, set back: the machine is deeper than it was.
    polygonRing(kit, 'gunmetal', (ring - 0.3) * Math.cos(Math.PI / 8), 8, 0.07, 0.07, Math.PI / 8);
    kit.at([-0.7, 0, 0], () => polygonRing(kit, 'titanium', (ring - 0.2) * Math.cos(Math.PI / 8), 8, 0.08, 0.1, Math.PI / 8));
    for (const a of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      kit.add(box(0.7, 0.08, 0.08), 'gunmetal', [-0.35, Math.cos(a) * (ring - 0.2), Math.sin(a) * (ring - 0.2)]);
    }
  }
  if (step >= 4) {
    // A brow round the visor and a fairing aft: it has stopped being a ball in a hoop.
    kit.add(new THREE.TorusGeometry(0.66, 0.07, 6, 24), 'titanium', [0.74, 0.06, 0], [0, Math.PI / 2, 0]);
    for (const side of [1, -1]) kit.add(box(0.5, 0.06, 0.5), 'primary', [0.5, 0.2, 1.02 * side], [side * 0.5, 0, 0]);
    kit.add(tube(0.7, 0.4, 0.6, 12), 'gunmetal', [-1.05, 0, 0]);
    kit.add(new THREE.TorusGeometry(0.42, 0.04, 6, 20), 'glowCyan', [-1.36, 0, 0], [0, Math.PI / 2, 0]);
  }

  return {
    points: {
      drive: [
        [-0.96, 0, 0],
        [-0.6, 0.92, 0],
        [-0.6, -0.92, 0],
        [-0.6, 0, 0.92],
      ],
      aero: [
        [0.1, 0, ring + 0.36],
        [0.1, ring * 0.71, ring * 0.71 + 0.3],
        [0.1, -ring * 0.71, ring * 0.71 + 0.3],
        [-0.5, 0, ring + 0.3],
      ],
      bulwark: [
        [0.2, 1.02, 0],
        [0.2, -1.02, 0],
        [-0.45, 0.94, 0],
        [-0.45, -0.94, 0],
      ],
      arms: [
        [0.42, 0.62, ring * 0.71],
        [0.42, -0.62, ring * 0.71],
        [0.5, 0.2, ring + 0.1],
        [0.5, -0.2, ring + 0.1],
      ],
      tech: [
        [-0.3, 0.72, 0.68],
        [-0.3, 0.72, -0.68],
        [-0.3, -0.72, 0.68],
        [-0.3, -0.72, -0.68],
      ],
      nav: [
        [0.5, 0.86, 0],
        [0.98, -0.3, 0],
        [0.62, 0.6, 0.5],
        [0.62, 0.6, -0.5],
      ],
      beam: 1.0,
      keel: -0.7,
    },
    engine: [-0.96, 0, 0],
    thrusters: [0.1, 0, ring + 0.36],
    shields: [
      [0.2, 1.02, 0],
      [0.2, -1.02, 0],
      [-0.5, 0.7, 0.6],
    ],
    crew: [0.3, 0.72, 0.55],
    navigation: [0.86, -0.42, 0],
    weapons: [0.42, 0.62, ring * 0.71],
    utility: [
      [-0.35, -0.7, 0.62],
      [-0.35, -0.7, -0.62],
    ],
    collection: [0.3, -0.98, 0],
  };
}

/** The twin-hull: two boxes, a truss and no apology. */
function twin(kit: Kit, nozzles: Nozzle[], step: number): Sockets {
  const half = 1.18;
  for (const side of [1, -1]) {
    kit.add(
      loft(
        [
          { x: 2.7, w: 0.2, h: 0.16, y: -0.02, belly: 1 },
          { x: 2.1, w: 0.42, h: 0.34, belly: 1 },
          { x: -1.6, w: 0.46, h: 0.4, belly: 1 },
          { x: -2.3, w: 0.4, h: 0.34, belly: 1 },
        ],
        8,
      ),
      'body',
      [0, 0, half * side],
    );
    kit.add(
      loft(
        [
          { x: 2.72, w: 0.21, h: 0.17, y: -0.02, belly: 1 },
          { x: 2.3, w: 0.38, h: 0.3, belly: 1 },
          { x: 1.9, w: 0.435, h: 0.35, belly: 1 },
        ],
        8,
      ),
      'primary',
      [0, 0, half * side],
    );
    // Slab armour along the outside, and a stripe.
    kit.add(box(2.6, 0.5, 0.08), 'gunmetal', [-0.2, 0, (half + 0.44) * side]);
    kit.add(box(1.2, 0.12, 0.09), 'accent', [-0.6, 0.1, (half + 0.45) * side]);
    // The thruster pack: four lenses in a square housing.
    kit.add(box(0.5, 0.86, 0.94), 'gunmetal', [-2.45, 0, half * side]);
    for (const y of [-0.2, 0.2]) {
      for (const z of [-0.22, 0.22]) {
        kit.add(tube(0.15, 0.13, 0.14, 10), 'titanium', [-2.74, y, half * side + z]);
        kit.add(lens(0.11), 'glowCyan', [-2.8, y, half * side + z]);
      }
    }
    nozzles.push({
      position: new THREE.Vector3(-2.86, 0, half * side),
      radius: 0.32,
      main: false,
    });
    kit.add(box(3.2, 0.03, 0.05), 'glowCyan', [-0.2, -0.3, half * side]);
  }
  // Trusses between the hulls.
  for (const x of [1.3, -0.1, -1.5]) {
    kit.add(box(0.14, 0.14, half * 2), 'gunmetal', [x, 0.05, 0]);
    kit.add(box(0.1, 0.1, half * 2.2), 'dark', [x - 0.3, -0.1, 0], [0, 0.26, 0]);
  }
  // The crew pod, slung between.
  kit.add(
    loft(
      [
        { x: 1.9, w: 0.22, h: 0.18, y: 0.2, belly: 1 },
        { x: 1.3, w: 0.5, h: 0.36, y: 0.24, belly: 1 },
        { x: -0.4, w: 0.56, h: 0.4, y: 0.26, belly: 1 },
        { x: -1.0, w: 0.4, h: 0.3, y: 0.24, belly: 1 },
      ],
      8,
    ),
    'carbon',
  );
  kit.add(new THREE.SphereGeometry(1, 14, 8), 'glass', [1.15, 0.5, 0], [0, 0, 0], [
    0.6, 0.2, 0.34,
  ]);

  // A ship with more slots is more ship.
  if (step >= 1) {
    // A deck between the hulls, aft: something to stand an engine on.
    kit.add(box(1.5, 0.08, half * 2 - 0.7), 'body', [-1.45, 0.2, 0]);
    kit.add(box(1.5, 0.1, 0.12), 'gunmetal', [-1.45, 0.14, 0]);
  }
  if (step >= 2) {
    // Bow planes off each hull.
    for (const side of [1, -1]) {
      kit.add(
        plate(
          [
            [2.3, (half + 0.3) * side],
            [1.7, (half + 1.05) * side],
            [1.35, (half + 1.05) * side],
            [1.5, (half + 0.4) * side],
          ],
          0.07,
        ),
        'body',
      );
    }
  }
  if (step >= 3) {
    // Outriggers: a sponson outside each hull.
    for (const side of [1, -1]) {
      kit.add(
        loft(
          [
            { x: 0.7, w: 0.1, h: 0.1 },
            { x: 0.2, w: 0.22, h: 0.2 },
            { x: -1.5, w: 0.22, h: 0.2 },
            { x: -1.9, w: 0.14, h: 0.14 },
          ],
          8,
        ),
        'body',
        [0, -0.04, (half + 0.86) * side],
      );
      kit.add(box(0.9, 0.08, 0.5), 'gunmetal', [-0.6, -0.04, (half + 0.6) * side]);
    }
  }
  if (step >= 4) {
    // Tail booms and a fin on each: it has a back end now.
    for (const side of [1, -1]) {
      kit.add(
        plate(
          [
            [-1.9, 0],
            [-2.7, 0],
            [-2.95, 0.56],
            [-2.5, 0.56],
          ],
          0.07,
        ),
        'carbon',
        [0, 0.36, half * side],
        [-Math.PI / 2, 0, 0],
      );
    }
    kit.add(box(0.4, 0.06, half * 2 + 0.2), 'primary', [-2.72, 0.93, 0]);
  }

  return {
    points: {
      drive: [
        [-1.0, 0.24, 0],
        [-1.7, 0.36, 0],
        [-2.2, 0.5, half],
        [-2.2, 0.5, -half],
      ],
      aero: [
        [0.6, 0.02, half + 0.6],
        [-0.9, 0.02, half + 0.6],
        [-1.9, 0.44, half],
        [1.7, 0.1, half + 0.2],
      ],
      bulwark: [
        [0.1, 0.68, 0],
        [-0.6, 0.42, half],
        [-0.6, 0.42, -half],
        [0.9, 0.38, half],
      ],
      arms: [
        [1.2, 0.36, half],
        [0.4, -0.3, half],
        [1.3, -0.06, half + 0.5],
        [0.2, 0.42, half],
      ],
      tech: [
        [-1.2, 0.42, half],
        [-1.2, 0.42, -half],
        [-0.3, 0.42, half],
        [-0.3, 0.42, -half],
      ],
      nav: [
        [2.0, 0.36, half],
        [2.0, 0.36, -half],
        [1.75, 0.44, 0],
        [0.9, 0.66, 0],
      ],
      beam: half + 0.44,
      keel: -0.22,
    },
    engine: [-1.0, 0.24, 0],
    thrusters: [0.6, 0, half + 0.55],
    shields: [
      [0.1, 0.68, 0],
      [-0.6, 0.42, half],
      [-0.6, 0.42, -half],
    ],
    crew: [0.5, 0.68, 0],
    navigation: [2.0, 0.36, half],
    weapons: [1.2, 0.36, half],
    utility: [
      [-1.2, 0.42, half],
      [-1.2, 0.42, -half],
    ],
    collection: [0.4, -0.2, 0],
  };
}

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------

/** Heat-sink fins round a nozzle: the guide's "denser detailing" for a deeper part. */
function fins(kit: Kit, at: V3, radius: number, length: number, count: number): void {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    kit.add(
      box(length, 0.16, 0.035),
      'gunmetal',
      [at[0], at[1] + Math.cos(a) * radius, at[2] + Math.sin(a) * radius],
      [a, 0, 0],
    );
  }
}

function mountEngine(
  kit: Kit,
  nozzles: Nozzle[],
  id: string,
  level: number,
  at: V3,
): void {
  const grow = 1 + 0.14 * (level - 1);
  const bell = (
    z: number,
    y: number,
    radius: number,
    length: number,
    glow: MatKey = 'glowCyan',
    tint?: number,
  ): void => {
    const x = at[0];
    kit.add(tube(radius * 0.62, radius * 0.78, length * 0.5, 14), 'gunmetal', [
      x - length * 0.25,
      at[1] + y,
      at[2] + z,
    ]);
    kit.add(tube(radius * 0.72, radius, length * 0.6, 16), 'titanium', [
      x - length * 0.75,
      at[1] + y,
      at[2] + z,
    ]);
    kit.add(lens(radius * 0.8), glow, [x - length * 0.92, at[1] + y, at[2] + z]);
    if (level >= 2)
      fins(kit, [x - length * 0.3, at[1] + y, at[2] + z], radius * 0.86, length * 0.5, level * 4);
    nozzles.push({
      position: new THREE.Vector3(x - length * 1.02, at[1] + y, at[2] + z),
      radius: radius * 0.95,
      main: true,
      ...(tint === undefined ? {} : { tint }),
    });
  };

  if (id === 'speed-engine') {
    // One long bell, and boosters either side of it once it is deep enough.
    bell(0, 0, 0.5 * grow, 1.5 * grow);
    if (level >= 3) {
      bell(0.62, 0, 0.22, 1.0, 'glowAmber');
      bell(-0.62, 0, 0.22, 1.0, 'glowAmber');
    }
  } else if (id === 'handling-engine') {
    // Two small bells set wide, with vanes between: an engine that steers.
    bell(0.42, 0, 0.3 * grow, 0.95 * grow);
    bell(-0.42, 0, 0.3 * grow, 0.95 * grow);
    kit.add(box(0.7 * grow, 0.5 * grow, 0.05), 'primary', [at[0] - 0.55, at[1], at[2]]);
    if (level >= 3)
      kit.add(box(0.7, 0.05, 1.3), 'primary', [at[0] - 0.55, at[1] + 0.36, at[2]]);
  } else if (id === 'dark-matter-engine') {
    // A containment ring round something that should not be looked at.
    kit.add(tube(0.4, 0.46, 0.5, 14), 'gunmetal', [at[0] - 0.2, at[1], at[2]]);
    kit.add(
      new THREE.TorusGeometry(0.5 * grow, 0.09, 8, 24),
      'titanium',
      [at[0] - 0.62, at[1], at[2]],
      [0, Math.PI / 2, 0],
    );
    kit.add(new THREE.SphereGeometry(0.24 * grow, 12, 8), 'dark', [
      at[0] - 0.62,
      at[1],
      at[2],
    ]);
    kit.add(
      new THREE.TorusGeometry(0.33 * grow, 0.035, 6, 24),
      'glowViolet',
      [at[0] - 0.62, at[1], at[2]],
      [0, Math.PI / 2, 0],
    );
    if (level >= 2) fins(kit, [at[0] - 0.3, at[1], at[2]], 0.5, 0.5, level * 4);
    nozzles.push({
      position: new THREE.Vector3(at[0] - 0.8, at[1], at[2]),
      radius: 0.42 * grow,
      main: true,
      tint: 0x9b6bff,
    });
  } else {
    // The balanced engine, and anything this file has not met yet: twin bells.
    bell(0.3, 0, 0.36 * grow, 1.15 * grow);
    bell(-0.3, 0, 0.36 * grow, 1.15 * grow);
  }
}

/** A vector pod on each side: the auxiliary thruster socket. */
function mountThrusters(kit: Kit, nozzles: Nozzle[], level: number, at: V3): void {
  for (const side of [1, -1]) {
    const z = at[2] * side;
    kit.add(
      loft(
        [
          { x: 0.5, w: 0.1, h: 0.1 },
          { x: 0.2, w: 0.2, h: 0.2 },
          { x: -0.5, w: 0.2, h: 0.2 },
          { x: -0.7, w: 0.15, h: 0.15 },
        ],
        10,
        true,
      ),
      'titanium',
      [at[0], at[1], z],
    );
    kit.add(box(0.3, 0.06, 0.44), 'accent', [at[0] - 0.1, at[1], z]);
    for (let i = 0; i < level; i += 1) {
      const y = at[1] + (i - (level - 1) / 2) * 0.24;
      kit.add(tube(0.085, 0.07, 0.12, 8), 'gunmetal', [at[0] - 0.76, y, z]);
      kit.add(lens(0.06), 'glowCyan', [at[0] - 0.82, y, z]);
    }
    nozzles.push({
      position: new THREE.Vector3(at[0] - 0.86, at[1], z),
      radius: 0.1 + level * 0.03,
      main: false,
    });
  }
}

function mountShield(kit: Kit, id: string, level: number, at: V3): void {
  const glow: MatKey =
    id === 'collector-shield' ? 'glowGreen' : id.includes('deflect') ? 'glowAmber' : 'glowCyan';
  const size = 0.2 + level * 0.05;
  const up = at[1] < 0 ? -1 : 1;
  kit.add(tube(size * 1.5, size * 1.7, 0.08, 6), 'gunmetal', at, [0, 0, (Math.PI / 2) * up]);
  if (id === 'collector-shield') {
    // A dish, because it keeps what hits it.
    kit.add(
      new THREE.SphereGeometry(size * 1.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.4),
      'titanium',
      [at[0], at[1] + (0.06 + size * 1.5) * up, at[2]],
      [up > 0 ? Math.PI : 0, 0, 0],
    );
    kit.add(new THREE.SphereGeometry(size * 0.45, 8, 6), glow, [
      at[0],
      at[1] + 0.2 * up,
      at[2],
    ]);
  } else if (id.includes('deflect')) {
    // Angled plates round an emitter: it turns things away rather than soaking them.
    for (let i = 0; i < 3 + level; i += 1) {
      const a = (i / (3 + level)) * Math.PI * 2;
      kit.add(
        box(0.05, size * 1.3, size * 0.9),
        'titanium',
        [at[0] + Math.cos(a) * size * 1.2, at[1] + size * 0.7 * up, at[2] + Math.sin(a) * size * 1.2],
        [0, -a, 0.5 * up],
      );
    }
    kit.add(new THREE.OctahedronGeometry(size * 0.6), glow, [
      at[0],
      at[1] + size * 0.8 * up,
      at[2],
    ]);
  } else {
    kit.add(new THREE.SphereGeometry(size, 12, 8), glow, [at[0], at[1] + 0.06 * up, at[2]]);
  }
  for (let i = 0; i < (level - 1) * 3; i += 1) {
    const a = (i / ((level - 1) * 3)) * Math.PI * 2;
    kit.add(
      box(0.05, 0.14, 0.05),
      'titanium',
      [at[0] + Math.cos(a) * size * 1.5, at[1] + 0.07 * up, at[2] + Math.sin(a) * size * 1.5],
    );
  }
}

const CREW_GLOW: Record<string, MatKey> = {
  'crew-engineers': 'glowAmber',
  'crew-androids': 'glowViolet',
  'crew-scientists': 'glowCyan',
  'crew-nanites': 'glowGreen',
  'crew-mercenaries': 'glowRed',
};

/** The crew module: a pod on the spine, lit in the colour of who is in it. */
function mountCrew(kit: Kit, id: string, level: number, at: V3): void {
  const glow = CREW_GLOW[id] ?? 'glowCyan';
  const length = 0.5 + level * 0.12;
  kit.add(box(length, 0.16, 0.44), id === 'crew-scientists' ? 'ceramic' : 'gunmetal', [
    at[0] - length / 2,
    at[1] + 0.07,
    at[2],
  ]);
  for (let i = 0; i < level; i += 1) {
    kit.add(box(0.1, 0.05, 0.46), glow, [at[0] - 0.12 - i * 0.18, at[1] + 0.12, at[2]]);
  }
  if (id === 'crew-androids')
    kit.add(box(0.05, 0.4, 0.05), 'titanium', [at[0] - length + 0.1, at[1] + 0.3, at[2]]);
  if (id === 'crew-mercenaries') {
    kit.add(box(length * 0.9, 0.2, 0.06), 'dark', [at[0] - length / 2, at[1] + 0.09, at[2] + 0.25]);
    kit.add(box(length * 0.9, 0.2, 0.06), 'dark', [at[0] - length / 2, at[1] + 0.09, at[2] - 0.25]);
  }
}

/** Antennae and a dish: a navigation system is a thing that looks ahead. */
function mountNav(kit: Kit, level: number, at: V3): void {
  kit.add(box(0.36, 0.06, 0.3), 'gunmetal', at);
  kit.add(
    new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.2),
    'titanium',
    [at[0], at[1] + 0.26, at[2]],
    [Math.PI, 0, -0.5],
  );
  kit.add(new THREE.SphereGeometry(0.045, 6, 6), 'glowAmber', [at[0] + 0.05, at[1] + 0.2, at[2]]);
  for (let i = 1; i < level; i += 1) {
    const z = (i % 2 === 0 ? 1 : -1) * 0.16;
    kit.add(box(0.025, 0.34 + i * 0.1, 0.025), 'titanium', [
      at[0] - 0.12 * i,
      at[1] + 0.2 + i * 0.05,
      at[2] + z,
    ]);
    kit.add(new THREE.SphereGeometry(0.035, 6, 6), 'glowAmber', [
      at[0] - 0.12 * i,
      at[1] + 0.38 + i * 0.1,
      at[2] + z,
    ]);
  }
}

function mountWeapon(kit: Kit, id: string, level: number, at: V3): void {
  for (const side of [1, -1]) {
    const z = at[2] * side;
    if (id === 'missile-rack') {
      kit.add(box(0.95, 0.2, 0.2 + level * 0.1), 'gunmetal', [at[0], at[1], z]);
      for (let i = 0; i < level + 1; i += 1) {
        const dz = (i - level / 2) * 0.13;
        kit.add(tube(0.045, 0.045, 0.3, 8), 'ceramic', [at[0] + 0.5, at[1] - 0.02, z + dz]);
        kit.add(new THREE.ConeGeometry(0.045, 0.12, 8), 'glowRed', [at[0] + 0.7, at[1] - 0.02, z + dz], [
          0,
          0,
          -Math.PI / 2,
        ]);
      }
    } else if (id === 'gravity-mine') {
      // A drum of mines, dropped out of the back.
      kit.add(tube(0.2, 0.2, 0.5 + level * 0.1, 10), 'gunmetal', [at[0] - 0.5, at[1], z]);
      for (let i = 0; i < level; i += 1) {
        kit.add(new THREE.IcosahedronGeometry(0.1, 0), 'glowRed', [
          at[0] - 0.85 - i * 0.02,
          at[1] + (i - (level - 1) / 2) * 0.16,
          z,
        ]);
      }
    } else if (id === 'tractor-beam') {
      // Prongs round an emitter, pointing up the road.
      kit.add(box(0.6, 0.14, 0.16), 'gunmetal', [at[0], at[1], z]);
      for (const dy of [-0.09, 0.09]) {
        kit.add(box(0.5 + level * 0.1, 0.03, 0.03), 'titanium', [at[0] + 0.45, at[1] + dy, z]);
      }
      kit.add(new THREE.SphereGeometry(0.06 + level * 0.015, 8, 6), 'glowAmber', [
        at[0] + 0.38,
        at[1],
        z,
      ]);
    } else {
      kit.add(box(0.7, 0.18, 0.2), 'gunmetal', [at[0], at[1], z]);
      kit.add(box(0.1, 0.06, 0.22), 'glowRed', [at[0] + 0.3, at[1], z]);
    }
  }
}

/** A pod for anything this file does not know the shape of yet. */
function mountUtility(kit: Kit, id: string, level: number, at: V3): void {
  const glow: MatKey = id.includes('damp')
    ? 'glowViolet'
    : id.includes('burn') || id.includes('over')
      ? 'glowAmber'
      : id.includes('collect') || id.includes('scoop')
        ? 'glowGreen'
        : 'glowCyan';
  kit.add(
    loft(
      [
        { x: 0.45, w: 0.1, h: 0.08 },
        { x: 0.25, w: 0.17, h: 0.14 },
        { x: -0.35, w: 0.17, h: 0.14 },
        { x: -0.5, w: 0.1, h: 0.08 },
      ],
      8,
    ),
    'ceramic',
    at,
  );
  for (let i = 0; i < level; i += 1) {
    kit.add(box(0.06, 0.3, 0.36), glow, [at[0] + 0.15 - i * 0.16, at[1], at[2]], [0, 0, 0], [
      1, 1, 1,
    ]);
  }
}

// ---------------------------------------------------------------------------

/** What the underside of every hull is: bare weave, whatever is painted over the top. */
const BELLY = INK.carbon;

/**
 * How a look's paint is laid on its hull. The belly is carbon; everything a
 * camera above or behind can see is the team's primary, with the accent over
 * it in one of five ways. Measured in the ship's own space, so a pattern is
 * the same shape on whatever is added to the hull as it grows.
 */
export function coatOf(look: ShipLook): (at: THREE.Vector3, normal: THREE.Vector3) => number {
  const pattern: Pattern = look.pattern ?? 'solid';
  const { primary, accent, chassis } = look;
  // Along the ship, as a share of its length; across it, from the middle of its hull.
  const length = chassis === 'solaris' ? 1 : 2.8;
  const twinHalf = 1.18;
  return (at, normal) => {
    if (normal.y < -0.4) return BELLY;
    const across = chassis === 'twin' ? Math.abs(at.z) - twinHalf : at.z;
    const along = at.x / length;
    switch (pattern) {
      case 'stripe':
        return Math.abs(across) < (chassis === 'solaris' ? 0.24 : 0.15) ? accent : primary;
      case 'split':
        return at.z < 0 ? accent : primary;
      case 'chevron': {
        // Two bars swept back from the centre line.
        const k = along + Math.abs(across) * (chassis === 'solaris' ? 0.5 : 0.26);
        return (k > 0.0 && k < 0.14) || (k > -0.36 && k < -0.26) ? accent : primary;
      }
      case 'band':
        return along > -0.42 && along < -0.14 ? accent : primary;
      default:
        return primary;
    }
  };
}

/** Build a ship: who it is, everything fitted to it, and how many slots its hull has grown to hold. */
export function buildShip(look: ShipLook, build: readonly KitItem[], slots: number = build.length): ShipModel {
  const materials = shipMaterials(look.body ?? 'satin');
  const kit = new Kit({
    primary: look.primary,
    accent: look.accent,
    coat: coatOf(look),
    // A hull of one colour has no edge to find; a patterned one is looked at closely enough to find its narrowest bar.
    ...((look.pattern ?? 'solid') === 'solid' ? {} : { coatDetail: 0.12 }),
  });
  const nozzles: Nozzle[] = [];
  const mounted: Mounted[] = [];
  const step = stepOf(slots);

  const sockets =
    look.chassis === 'solaris'
      ? solaris(kit, nozzles, step)
      : look.chassis === 'twin'
        ? twin(kit, nozzles, step)
        : apex(kit, nozzles, step);

  // Each family fills its own sockets in order; a second shield takes the
  // second shield socket, and a third makes do with the last one there is.
  const used: Record<string, number> = {};
  let engines = 0;
  build.forEach((item, index) => {
    // A part of another ruleset: it says what it looks like and which family's place it takes.
    if (item.shape !== undefined) {
      const family: Family = item.family ?? (isFamily(item.shape) ? item.shape : 'tech');
      const nth = used[family] ?? 0;
      used[family] = nth + 1;
      if (family === 'drive') engines += 1;
      const at = mountShape(kit, nozzles, sockets.points, family, item.shape, item.level, nth, item.glow ?? INK.cyan);
      mounted.push({ index, componentId: item.componentId, category: family, level: item.level, anchor: new THREE.Vector3(...at) });
      return;
    }
    const category: string =
      item.category ?? componentById(item.componentId)?.category ?? 'utility';
    const nth = used[category] ?? 0;
    used[category] = nth + 1;
    const pick = (list: readonly V3[]): V3 =>
      list[Math.min(nth, list.length - 1)] as V3;

    let anchor: V3;
    if (category === 'engine') {
      anchor = sockets.engine;
      mountEngine(kit, nozzles, item.componentId, item.level, anchor);
      engines += 1;
      anchor = [anchor[0] - 0.6, anchor[1], anchor[2]];
    } else if (category === 'thrusters') {
      anchor = sockets.thrusters;
      mountThrusters(kit, nozzles, item.level, anchor);
    } else if (category === 'shields') {
      anchor = pick(sockets.shields);
      mountShield(kit, item.componentId, item.level, anchor);
    } else if (category === 'crew') {
      anchor = [sockets.crew[0] - nth * 0.7, sockets.crew[1], sockets.crew[2]];
      mountCrew(kit, item.componentId, item.level, anchor);
    } else if (category === 'navigation') {
      anchor = [sockets.navigation[0] - nth * 0.5, sockets.navigation[1], sockets.navigation[2]];
      mountNav(kit, item.level, anchor);
    } else if (category === 'weapons') {
      anchor = [sockets.weapons[0] - nth * 0.3, sockets.weapons[1] - nth * 0.24, sockets.weapons[2]];
      mountWeapon(kit, item.componentId, item.level, anchor);
    } else {
      anchor = category === 'collection' ? sockets.collection : pick(sockets.utility);
      mountUtility(kit, item.componentId, item.level, anchor);
    }
    mounted.push({
      index,
      componentId: item.componentId,
      category,
      level: item.level,
      anchor: new THREE.Vector3(...anchor),
    });
  });

  // No engine fitted: the hull still flies, on a stub that looks like one.
  if (engines === 0) {
    const at = sockets.engine;
    kit.add(tube(0.2, 0.24, 0.4, 10), 'dark', [at[0] - 0.15, at[1], at[2]]);
    nozzles.push({
      position: new THREE.Vector3(at[0] - 0.4, at[1], at[2]),
      radius: 0.2,
      main: true,
    });
  }

  const root = kit.finish(materials);

  // Livery: a number, a mark and a name where a camera behind or above can
  // read them — all of it one sheet and one mesh.
  const own = look.mark ?? '';
  const sheet = liverySheet(look.number, look.team, look.emblem ?? 'none', own, look.plate ?? 'slant');
  const plates: THREE.BufferGeometry[] = [];
  const marked = own !== '' || (look.emblem !== undefined && look.emblem !== 'none');
  const flat: V3 = [-Math.PI / 2, 0, -Math.PI / 2];
  if (look.chassis === 'apex') {
    plates.push(sheetPlate(SHEET.number, 0.95, 0.5, [-1.2, 0.105, 1.6], [-Math.PI / 2, 0, Math.PI / 2 - 0.75]));
    plates.push(sheetPlate(SHEET.number, 0.95, 0.5, [-1.2, 0.105, -1.6], [-Math.PI / 2, 0, Math.PI / 2 + 0.75]));
    plates.push(sheetPlate(SHEET.team, 1.9, 0.34, [-2.62, 1.1, 0], flat));
    if (marked) plates.push(sheetPlate(SHEET.emblem, 0.42, 0.42, [2.05, 0.17, 0], flat));
  } else if (look.chassis === 'solaris') {
    plates.push(sheetPlate(SHEET.number, 0.5, 0.26, [0.12, 1.85 + 0.26, 0], flat));
    plates.push(sheetPlate(SHEET.number, 0.46, 0.24, [0.12, 0, 1.85 + 0.3], [0, 0, 0]));
    plates.push(sheetPlate(SHEET.number, 0.46, 0.24, [0.12, 0, -1.85 - 0.3], [0, Math.PI, 0]));
    if (marked) plates.push(sheetPlate(SHEET.emblem, 0.5, 0.5, [-0.28, 0.985, 0], [-Math.PI / 2 - 0.28, 0, -Math.PI / 2], ));
  } else {
    plates.push(sheetPlate(SHEET.number, 0.9, 0.46, [0.3, 0.41, 1.18], flat));
    plates.push(sheetPlate(SHEET.number, 0.9, 0.46, [0.3, 0.41, -1.18], flat));
    plates.push(sheetPlate(SHEET.team, 1.7, 0.3, [-0.2, 0.05, 1.18 + 0.49], [0, 0, 0]));
    plates.push(sheetPlate(SHEET.team, 1.7, 0.3, [-0.2, 0.05, -1.18 - 0.49], [0, Math.PI, 0]));
    if (marked) {
      plates.push(sheetPlate(SHEET.emblem, 0.4, 0.4, [1.3, 0.36, 1.18], flat));
      plates.push(sheetPlate(SHEET.emblem, 0.4, 0.4, [1.3, 0.36, -1.18], flat));
    }
  }
  // The sheet is drawn in white and takes its colour here: white, unless the look says what it is written in.
  const ink = look.ink ?? 0xffffff;
  const lettering = new THREE.MeshStandardMaterial({
    map: sheet,
    color: ink,
    transparent: true,
    roughness: 0.5,
    metalness: 0.1,
    emissive: ink,
    emissiveMap: sheet,
    emissiveIntensity: 0.25,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const written = mergeGeometries(plates, false);
  for (const one of plates) one.dispose();
  if (written !== null) {
    const mesh = new THREE.Mesh(written, lettering);
    mesh.name = 'livery';
    root.add(mesh);
  }

  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = false;
      child.frustumCulled = false;
    }
  });

  const scale = look.chassis === 'solaris' ? 0.86 : 1;
  root.scale.setScalar(scale);
  for (const nozzle of nozzles) nozzle.position.multiplyScalar(scale);
  for (const part of mounted) part.anchor.multiplyScalar(scale);

  // What each material is when the ship is whole, so it can be dimmed and brought back.
  const lit = [...Object.values(materials), lettering].map((material) => {
    const m = material as THREE.MeshStandardMaterial;
    return { m, colour: m.color.clone(), emissive: m.emissive === undefined ? undefined : m.emissiveIntensity };
  });
  let shown = 1;

  return {
    root,
    nozzles,
    mounted,
    radius: look.chassis === 'solaris' ? 2.4 : 3.3,
    dim(share) {
      const next = Math.max(0, Math.min(1, share));
      if (Math.abs(next - shown) < 0.01) return;
      shown = next;
      for (const { m, colour, emissive } of lit) {
        // The lamps go out altogether; the hull goes to soot, not to nothing.
        const keep = m === materials.glow ? next * next : 0.22 + 0.78 * next;
        m.color.copy(colour).multiplyScalar(keep);
        if (emissive !== undefined) m.emissiveIntensity = emissive * next;
      }
    },
    dispose() {
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      });
      for (const material of Object.values(materials)) material.dispose();
      lettering.dispose();
      sheet.dispose();
    },
  };
}
