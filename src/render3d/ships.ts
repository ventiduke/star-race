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
  /** What it looks like, for a ruleset whose parts are its own. Nothing is drawn from it yet. */
  readonly shape?: string;
}
import {
  Kit,
  box,
  decal,
  loft,
  plate,
  polygonRing,
  shipMaterials,
  textTexture,
  tube,
  type MatKey,
} from './kit';
import type { ShipLook } from './livery';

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
}

const lens = (radius: number): THREE.BufferGeometry => tube(radius, radius, 0.06, 12);

// ---------------------------------------------------------------------------
// Chassis
// ---------------------------------------------------------------------------

/** The aerospace prototype: a wheel-less endurance racer. */
function apex(kit: Kit, nozzles: Nozzle[]): Sockets {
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
    'carbon',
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
      'carbon',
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
      'primary',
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

  return {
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
function solaris(kit: Kit, nozzles: Nozzle[]): Sockets {
  const core = 1.0;
  kit.add(new THREE.IcosahedronGeometry(core, 3), 'ceramic');
  // Bands in the team colour, on two meridians.
  kit.add(new THREE.TorusGeometry(core + 0.005, 0.085, 6, 36), 'primary');
  kit.add(
    new THREE.TorusGeometry(core + 0.005, 0.06, 6, 36),
    'primary',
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

  return {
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
function twin(kit: Kit, nozzles: Nozzle[]): Sockets {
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
      'ceramic',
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

  return {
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

/** Build a ship: who it is, and everything fitted to it. */
export function buildShip(look: ShipLook, build: readonly KitItem[], slots: number = build.length): ShipModel {
  // How many slots the hull has is known here; the hull does not grow with them yet.
  void slots;
  const materials = shipMaterials(look.primary, look.accent);
  const kit = new Kit();
  const nozzles: Nozzle[] = [];
  const mounted: Mounted[] = [];

  const sockets =
    look.chassis === 'solaris'
      ? solaris(kit, nozzles)
      : look.chassis === 'twin'
        ? twin(kit, nozzles)
        : apex(kit, nozzles);

  // Each family fills its own sockets in order; a second shield takes the
  // second shield socket, and a third makes do with the last one there is.
  const used: Record<string, number> = {};
  let engines = 0;
  build.forEach((item, index) => {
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
  const textures: THREE.Texture[] = [];

  // Livery: a number where a camera behind or above can read it.
  const numberTexture = textTexture(look.number, { colour: '#ffffff' });
  const nameTexture = textTexture(look.team.toUpperCase(), {
    colour: '#ffffff',
    width: 512,
    height: 96,
  });
  textures.push(numberTexture, nameTexture);
  const place = (mesh: THREE.Mesh, p: V3, r: V3): void => {
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    root.add(mesh);
  };
  if (look.chassis === 'apex') {
    place(decal(numberTexture, 0.95, 0.5, 0.25), [-1.2, 0.105, 1.6], [-Math.PI / 2, 0, Math.PI / 2 - 0.75]);
    place(decal(numberTexture, 0.95, 0.5, 0.25), [-1.2, 0.105, -1.6], [-Math.PI / 2, 0, Math.PI / 2 + 0.75]);
    place(decal(nameTexture, 1.9, 0.34, 0.2), [-2.62, 1.1, 0], [-Math.PI / 2, 0, -Math.PI / 2]);
  } else if (look.chassis === 'solaris') {
    place(decal(numberTexture, 0.5, 0.26, 0.25), [0.12, 1.85 + 0.26, 0], [-Math.PI / 2, 0, -Math.PI / 2]);
    place(decal(numberTexture, 0.46, 0.24, 0.25), [0.12, 0, 1.85 + 0.3], [0, 0, 0]);
    place(decal(numberTexture, 0.46, 0.24, 0.25), [0.12, 0, -1.85 - 0.3], [0, Math.PI, 0]);
  } else {
    place(decal(numberTexture, 0.9, 0.46, 0.25), [0.3, 0.41, 1.18], [-Math.PI / 2, 0, -Math.PI / 2]);
    place(decal(numberTexture, 0.9, 0.46, 0.25), [0.3, 0.41, -1.18], [-Math.PI / 2, 0, -Math.PI / 2]);
    place(decal(nameTexture, 1.7, 0.3, 0.2), [-0.2, 0.05, 1.18 + 0.49], [0, 0, 0]);
    place(decal(nameTexture, 1.7, 0.3, 0.2), [-0.2, 0.05, -1.18 - 0.49], [0, Math.PI, 0]);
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

  return {
    root,
    nozzles,
    mounted,
    radius: look.chassis === 'solaris' ? 2.4 : 3.3,
    dispose() {
      root.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.geometry.dispose();
          if (!Object.values(materials).includes(child.material as THREE.Material))
            (child.material as THREE.Material).dispose();
        }
      });
      for (const material of Object.values(materials)) material.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}
