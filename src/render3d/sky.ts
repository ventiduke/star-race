// What a circuit is flown in front of.
//
// The style guide asks for grounded astronomy — crisp stars, plausible
// atmospheres, one hero landmark per circuit — and for the scale contrast that
// sells speed: a ship covering its own length in a sixtieth of a second, in
// front of something that will not visibly move all race.
//
// So the sky is its own scene, drawn first and centred on the camera. Nothing
// in it ever gets nearer or further; it only turns. Everything is a shader on
// a sphere or a quad, because a planet that had to be downloaded would be the
// biggest thing on the page.

import * as THREE from 'three';
import { Kit, box, hashOf, scatter, shipMaterials, tube, INK } from './kit';
import { puffTexture } from './course';

/** How far the bodies sit from the camera. Only their angular size matters. */
const FAR = 900;

type BodyKind = 'gas' | 'ice' | 'terra' | 'lava' | 'moon';

interface BodySpec {
  readonly kind: BodyKind;
  /** Where in the sky, as a direction: azimuth round the horizon, elevation above it. */
  readonly azimuth: number;
  readonly elevation: number;
  /** Angular radius, as a fraction of the distance. */
  readonly size: number;
  readonly rings?: boolean;
  readonly tilt?: number;
  readonly seed?: number;
  /**
   * How much of its light a body keeps, 1 if not said. A giant that fills the
   * frame behind a road made of light has to be turned down, or a long lens
   * pointed at it shows the planet and nothing racing across it.
   */
  readonly shade?: number;
  /** How much of their light its rings keep, 1 if not said: for rings a camera behind a ship looks along. */
  readonly ringShade?: number;
}

export interface Venue {
  /** One line for the broadcast caption. */
  readonly caption: string;
  readonly sun: { azimuth: number; elevation: number; colour: number; size: number };
  readonly bodies: readonly BodySpec[];
  /** `shade` is how much of its light the disc keeps, 1 if not said. */
  readonly blackHole?: { azimuth: number; elevation: number; size: number; shade?: number };
  readonly station?: { azimuth: number; elevation: number };
  /**
   * The galaxy, edge on: a band of dust and far stars right round the sky. It
   * goes through the direction given, leaning that many radians off level there.
   */
  readonly band?: { azimuth: number; elevation: number; lean: number };
  /** Loose rock near the circuit: none, a scattering, or a belt. */
  readonly rocks: number;
  /** The colour space is lit with from below, off the track. */
  readonly bounce: number;
}

const VENUES: Record<string, Venue> = {
  'The Proving Ground': {
    caption: 'Low orbit · Tessaly shipyards',
    sun: { azimuth: 2.2, elevation: 0.5, colour: 0xfff1dc, size: 1 },
    bodies: [
      { kind: 'terra', azimuth: -0.5, elevation: -0.5, size: 0.62, seed: 3 },
      { kind: 'moon', azimuth: 1.1, elevation: 0.42, size: 0.045, seed: 9 },
    ],
    station: { azimuth: 0.55, elevation: 0.2 },
    rocks: 0,
    bounce: 0x2f6fb0,
  },
  'Kestrel Loop': {
    caption: 'Kestrel system · the ringed giant',
    sun: { azimuth: 0.9, elevation: 0.55, colour: 0xffe9c4, size: 0.8 },
    bodies: [
      { kind: 'gas', azimuth: -0.7, elevation: 0.22, size: 0.36, rings: true, tilt: 0.42, seed: 1 },
      { kind: 'moon', azimuth: -1.5, elevation: 0.1, size: 0.03, seed: 4 },
      { kind: 'moon', azimuth: 0.1, elevation: 0.34, size: 0.018, seed: 5 },
    ],
    rocks: 40,
    bounce: 0x38d9ff,
  },
  'Meridian Run': {
    caption: 'Meridian · sunward straight',
    sun: { azimuth: 0.3, elevation: 0.28, colour: 0xfff6e8, size: 2.4 },
    bodies: [
      { kind: 'ice', azimuth: 2.6, elevation: 0.3, size: 0.24, rings: true, tilt: -0.2, seed: 7 },
      { kind: 'moon', azimuth: -2.0, elevation: 0.2, size: 0.05, seed: 2 },
    ],
    rocks: 0,
    bounce: 0x38d9ff,
  },
  'Cinder Coil': {
    caption: 'The Cinder belt · molten moon',
    sun: { azimuth: -2.4, elevation: 0.4, colour: 0xffd6a8, size: 0.6 },
    bodies: [
      { kind: 'lava', azimuth: 0.6, elevation: 0.12, size: 0.42, seed: 6 },
      { kind: 'moon', azimuth: -0.9, elevation: 0.45, size: 0.04, seed: 8 },
    ],
    rocks: 260,
    bounce: 0xff7a3a,
  },
  'Tessaly Ring': {
    // Seen from above, mostly, so what is below the circuit is what is behind
    // it: Tessaly itself, turned down far enough that a road made of light
    // still reads across it, with its edge through the frame and the galaxy
    // over the rest. A ship is never lost against it; it is not lit enough to hide one.
    caption: 'Tessaly shipyards · the arena',
    sun: { azimuth: 2.3, elevation: 0.62, colour: 0xfff1dc, size: 0.9 },
    bodies: [
      { kind: 'terra', azimuth: 0.55, elevation: -1.16, size: 0.6, tilt: 0.35, seed: 31, shade: 0.24 },
      { kind: 'ice', azimuth: -1.2, elevation: 0.34, size: 0.2, rings: true, tilt: 0.3, seed: 21 },
      { kind: 'moon', azimuth: 0.9, elevation: 0.5, size: 0.04, seed: 22 },
      { kind: 'moon', azimuth: 2.25, elevation: -0.72, size: 0.022, seed: 27 },
    ],
    band: { azimuth: 1.75, elevation: -0.78, lean: -0.42 },
    rocks: 0,
    bounce: 0x2f6fb0,
  },
  // Three more places the same ring is flown, and one for the strip: each
  // written, like Tessaly's, for a camera that mostly looks down — so what
  // the place is lies under the circuit, turned down far enough to race across.
  'Halo Deep': {
    caption: 'Over the Halo rings',
    sun: { azimuth: 1.6, elevation: 0.5, colour: 0xffe2b8, size: 0.9 },
    bodies: [
      { kind: 'gas', azimuth: 0.35, elevation: -1.1, size: 0.72, rings: true, tilt: 0.32, seed: 11, shade: 0.24, ringShade: 0.6 },
      { kind: 'moon', azimuth: -1.0, elevation: 0.4, size: 0.035, seed: 12 },
      { kind: 'moon', azimuth: 2.4, elevation: -0.66, size: 0.03, seed: 13 },
    ],
    band: { azimuth: -1.2, elevation: -0.7, lean: 0.5 },
    rocks: 0,
    bounce: 0xf5c26b,
  },
  'Cinder Reach': {
    caption: 'The Cinder belt · over the molten moon',
    sun: { azimuth: -2.2, elevation: 0.46, colour: 0xffcf9c, size: 0.7 },
    bodies: [
      { kind: 'lava', azimuth: 0.7, elevation: -1.08, size: 0.56, tilt: 0.2, seed: 6, shade: 0.26 },
      { kind: 'gas', azimuth: -0.9, elevation: 0.3, size: 0.16, seed: 8 },
      { kind: 'moon', azimuth: 2.2, elevation: -0.6, size: 0.03, seed: 9 },
    ],
    band: { azimuth: 2.6, elevation: -0.72, lean: -0.3 },
    rocks: 0,
    bounce: 0xff7a3a,
  },
  'Umbra Gate': {
    caption: 'Umbra · the last four',
    // The sun is low over the far side of it, so the line between its day and
    // its night runs under the circuit: lower, and what is under the road is black.
    sun: { azimuth: 0.4, elevation: 0.62, colour: 0xcfe2ff, size: 0.8 },
    bodies: [
      { kind: 'ice', azimuth: 0.5, elevation: -1.14, size: 0.64, rings: true, tilt: -0.28, seed: 7, shade: 0.3 },
      { kind: 'moon', azimuth: 2.0, elevation: -0.7, size: 0.04, seed: 18 },
    ],
    // Smaller than Event Horizon's and well under its light: there it is the
    // circuit, here it is what is on the horizon — and at full heat its disc is a white bar.
    blackHole: { azimuth: -0.6, elevation: 0.26, size: 0.13, shade: 0.2 },
    band: { azimuth: 1.4, elevation: -0.8, lean: 0.36 },
    rocks: 0,
    bounce: 0x3a5cff,
  },
  'The Strip': {
    caption: 'The strip · open space',
    sun: { azimuth: 2.0, elevation: 0.56, colour: 0xfff1dc, size: 0.9 },
    bodies: [
      // No rings: ten lanes of thin lines are drawn over it, and lit bands under them are all that is seen.
      { kind: 'ice', azimuth: -0.2, elevation: -1.02, size: 0.46, tilt: 0.5, seed: 21, shade: 0.26 },
      { kind: 'moon', azimuth: 1.3, elevation: -0.74, size: 0.05, seed: 22 },
    ],
    band: { azimuth: 0.2, elevation: -0.84, lean: 0.18 },
    rocks: 0,
    bounce: 0x2f6fb0,
  },
  'Halo Ringway': {
    caption: 'Inside the Halo rings',
    sun: { azimuth: 1.8, elevation: 0.36, colour: 0xffecc8, size: 0.9 },
    bodies: [
      {
        kind: 'gas',
        azimuth: -0.3,
        elevation: -0.16,
        size: 0.82,
        rings: true,
        tilt: 0.1,
        seed: 11,
        shade: 0.2,
      },
      { kind: 'moon', azimuth: 2.6, elevation: 0.3, size: 0.03, seed: 12 },
    ],
    rocks: 320,
    bounce: 0xf5c26b,
  },
  'Event Horizon': {
    caption: 'Event Horizon · accretion limit',
    sun: { azimuth: -0.4, elevation: 0.3, colour: 0xffc98a, size: 0.0 },
    bodies: [{ kind: 'terra', azimuth: 2.3, elevation: -0.12, size: 0.3, seed: 14 }],
    blackHole: { azimuth: -0.4, elevation: 0.24, size: 0.2 },
    rocks: 70,
    bounce: 0xf5a623,
  },
  'Umbra Crossing': {
    caption: 'Umbra · the night side',
    sun: { azimuth: 0.2, elevation: 0.16, colour: 0xcfe2ff, size: 0.9 },
    bodies: [
      // Sat exactly over the sun: an eclipse, lit only round its edge.
      { kind: 'terra', azimuth: 0.2, elevation: 0.16, size: 0.5, seed: 17 },
      { kind: 'moon', azimuth: -2.2, elevation: 0.4, size: 0.035, seed: 18 },
    ],
    rocks: 20,
    bounce: 0x3a5cff,
  },
};

/** Whether a sky has been written for a name, rather than one being drawn from it. */
export const hasSky = (name: string): boolean => Object.hasOwn(VENUES, name);

/** A venue for any track: the authored one, or one drawn from its name. */
export function venueOf(name: string): Venue {
  const known = VENUES[name];
  if (known !== undefined) return known;
  const random = scatter(hashOf(name));
  const kinds: readonly BodyKind[] = ['gas', 'ice', 'terra', 'lava'];
  return {
    caption: name,
    sun: {
      azimuth: random() * 6,
      elevation: 0.3 + random() * 0.3,
      colour: 0xfff0d8,
      size: 0.8,
    },
    bodies: [
      {
        kind: kinds[Math.floor(random() * kinds.length)] as BodyKind,
        azimuth: random() * 6,
        elevation: random() * 0.3,
        size: 0.25 + random() * 0.3,
        rings: random() < 0.4,
        tilt: random() - 0.5,
        seed: Math.floor(random() * 99),
      },
    ],
    rocks: Math.floor(random() * 120),
    bounce: INK.cyan,
  };
}

const direction = (azimuth: number, elevation: number): THREE.Vector3 =>
  new THREE.Vector3(
    Math.cos(elevation) * Math.cos(azimuth),
    Math.sin(elevation),
    -Math.cos(elevation) * Math.sin(azimuth),
  );

const NOISE = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
          mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
          mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.03 + 11.7;
      a *= 0.5;
    }
    return v;
  }
`;

const BODY_VERTEX = /* glsl */ `
  varying vec3 vObject;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  void main() {
    vObject = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewW = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const BODY_FRAGMENT = /* glsl */ `
  uniform vec3 uSun;
  uniform float uKind;
  uniform float uSeed;
  uniform float uTime;
  uniform float uDetail;
  uniform float uShade;
  varying vec3 vObject;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  ${NOISE}

  void main() {
    vec3 n = normalize(vNormalW);
    // A world seen from low orbit needs its features at the scale you see them.
    vec3 p = normalize(vObject) * uDetail;
    float sun = dot(n, uSun);
    float lit = smoothstep(-0.12, 0.5, sun);
    float rim = pow(1.0 - max(dot(n, vViewW), 0.0), 3.0);
    vec3 colour;
    vec3 glow = vec3(0.0);

    if (uKind < 0.5) {
      // Gas giant: bands by latitude, sheared by slow turbulence.
      float warp = fbm(p * vec3(2.0, 7.0, 2.0) + uSeed) * 0.5;
      float band = p.y * 7.5 + warp * 2.2 + fbm(p * 3.0 + uSeed * 2.0) * 0.6;
      float t = 0.5 + 0.5 * sin(band * 3.14159);
      vec3 a = vec3(0.82, 0.68, 0.48);
      vec3 b = vec3(0.56, 0.40, 0.27);
      vec3 c = vec3(0.93, 0.86, 0.72);
      colour = mix(a, b, smoothstep(0.2, 0.8, t));
      colour = mix(colour, c, smoothstep(0.75, 1.0, fbm(vec3(band * 0.7, p.x * 2.0, uSeed))));
      // A storm, because every giant has one.
      vec2 spot = (p.xy - vec2(0.35, -0.28)) * vec2(1.0, 2.2);
      colour = mix(colour, vec3(0.78, 0.42, 0.26), 1.0 - smoothstep(0.05, 0.16, length(spot)));
      glow = vec3(0.9, 0.75, 0.5) * rim * 0.25 * lit;
    } else if (uKind < 1.5) {
      // Ice giant: almost featureless, which is the point of one.
      float band = p.y * 5.0 + fbm(p * 2.0 + uSeed) * 0.8;
      colour = mix(vec3(0.30, 0.56, 0.72), vec3(0.52, 0.78, 0.86), 0.5 + 0.5 * sin(band * 3.0));
      glow = vec3(0.5, 0.8, 1.0) * rim * 0.4 * lit;
    } else if (uKind < 2.5) {
      // Terrestrial: ocean, land, weather, and air you can see edge-on.
      float land = fbm(p * 2.4 + uSeed);
      float coast = smoothstep(0.5, 0.56, land);
      vec3 ocean = mix(vec3(0.02, 0.10, 0.26), vec3(0.04, 0.24, 0.42), fbm(p * 6.0));
      vec3 ground = mix(vec3(0.16, 0.30, 0.14), vec3(0.46, 0.38, 0.24), fbm(p * 5.0 + 4.0));
      ground = mix(ground, vec3(0.9), smoothstep(0.78, 0.9, abs(p.y) / uDetail));
      colour = mix(ocean, ground, coast);
      float cloud = fbm(p * 3.6 + vec3(uTime * 0.004, 0.0, uSeed));
      cloud = smoothstep(0.54, 0.8, cloud + 0.16 * fbm(p * 14.0) - 0.04);
      colour = mix(colour, vec3(0.86), cloud * 0.7);
      // Forward scatter: the air lights up when the sun is behind the planet.
      float back = pow(max(dot(-vViewW, uSun), 0.0), 6.0);
      glow = vec3(0.35, 0.62, 1.0) * rim * (0.5 * lit + 2.2 * back);
    } else if (uKind < 3.5) {
      // Molten moon: dark crust, and what is under it showing through.
      float crust = fbm(p * 4.0 + uSeed);
      float crack = abs(fbm(p * 6.0 + uSeed * 3.0) - 0.5);
      crack = 1.0 - smoothstep(0.0, 0.045, crack);
      colour = mix(vec3(0.10, 0.08, 0.07), vec3(0.24, 0.19, 0.16), crust);
      // Turned down with the rest of it: under a circuit, cracks at full heat are brighter than the road.
      glow = vec3(1.0, 0.36, 0.06) * crack * (0.6 + 0.4 * fbm(p * 9.0 + uTime * 0.05)) * 1.6 * uShade;
    } else {
      // An airless moon.
      float crater = fbm(p * 7.0 + uSeed);
      colour = mix(vec3(0.34), vec3(0.62, 0.60, 0.57), crater);
    }

    // Kept under the bloom threshold: a planet that glows is a lamp, not a planet.
    vec3 shade = colour * (lit * 0.52 + 0.008) * uShade;
    gl_FragColor = vec4(shade + glow, 1.0);
    // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RING_FRAGMENT = /* glsl */ `
  uniform vec3 uSun;
  uniform float uSeed;
  uniform float uPlanet;
  uniform float uShade;
  varying vec3 vObject;
  varying vec3 vNormalW;
  varying vec3 vViewW;
  ${NOISE}
  void main() {
    float r = length(vObject.xy);
    float t = (r - uPlanet * 1.25) / (uPlanet * 1.15);
    if (t < 0.0 || t > 1.0) discard;
    float bands = fbm(vec3(r * 60.0 / uPlanet, uSeed, 0.0));
    float fine = noise(vec3(r * 400.0 / uPlanet, 3.0, uSeed));
    float gap = smoothstep(0.02, 0.06, abs(t - 0.58)) * smoothstep(0.0, 0.03, abs(t - 0.2));
    float density = (0.25 + 0.75 * bands) * (0.7 + 0.3 * fine) * gap;
    density *= smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.9, 1.0, t));
    // The planet's shadow falls across the far side of the rings.
    vec3 sunLocal = normalize(uSun);
    float along = dot(vObject, sunLocal);
    float miss = length(vObject - sunLocal * along);
    float shadow = (along < 0.0 && miss < uPlanet) ? 0.08 : 1.0;
    vec3 colour = mix(vec3(0.62, 0.52, 0.40), vec3(0.88, 0.80, 0.66), bands);
    // Dimmer than the planet they circle. A circuit can sit right over a ring,
    // and lit ice at full brightness is then the whole picture and the road is gone.
    gl_FragColor = vec4(colour * shadow * 0.4 * uShade, density * 0.8);
    // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const HOLE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uShade;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 uv = (vUv - 0.5) * 9.0;
    float r = length(uv);
    // The disc, seen nearly edge-on: an ellipse, brighter on the side coming at us.
    // Not called "flat": that is a keyword in GLSL ES 3, and the shader will not compile.
    vec2 squash = vec2(uv.x, uv.y / 0.17);
    float rd = length(squash);
    float angle = atan(squash.y, squash.x);
    float swirl = fbm(vec3(angle * 2.0 + log(rd) * 3.0 - uTime * 0.25, rd * 1.6, 0.0));
    float disc = smoothstep(1.35, 1.75, rd) * (1.0 - smoothstep(2.6, 4.4, rd));
    disc *= 0.45 + 0.9 * swirl;
    float doppler = 1.0 - 0.55 * (uv.x / 4.4);
    // The far side of the disc, bent up and over the hole by its own gravity.
    float halo = smoothstep(1.02, 1.12, r) * (1.0 - smoothstep(1.2, 1.75, r));
    halo *= 0.5 + 0.7 * fbm(vec3(atan(uv.y, uv.x) * 3.0 - uTime * 0.2, r * 4.0, 2.0));
    halo *= 0.75 + 0.25 * sign(uv.y);
    float ring = 1.0 - smoothstep(0.0, 0.035, abs(r - 1.04));
    // In front of the hole the disc still shows; behind it, the hole wins.
    float front = step(uv.y, 0.0);
    float hole = smoothstep(0.98, 1.02, r);
    float bright = disc * doppler * mix(hole, 1.0, front) + halo * hole * doppler * 0.9 + ring * 0.9;
    vec3 hot = mix(vec3(0.96, 0.52, 0.12), vec3(1.0, 0.93, 0.78), clamp(bright * 0.8, 0.0, 1.0));
    float alpha = clamp(bright + (1.0 - hole), 0.0, 1.0);
    alpha = max(alpha, (1.0 - smoothstep(0.9, 1.0, r)));
    gl_FragColor = vec4(hot * bright * 2.2 * uShade, alpha);
    // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Sky {
  readonly scene = new THREE.Scene();
  /** Which way the light comes from, for whoever lights the foreground. */
  readonly sunDirection: THREE.Vector3;
  readonly sunColour: THREE.Color;
  readonly venue: Venue;
  /** Loose rock near the circuit, in the foreground's own space. */
  readonly rocks: THREE.InstancedMesh | undefined;

  private readonly root = new THREE.Group();
  private readonly clocks: { value: number }[] = [];
  private readonly turning: THREE.Object3D[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  constructor(trackName: string, centre: THREE.Vector3, span: number) {
    const venue = venueOf(trackName);
    this.venue = venue;
    this.sunDirection = direction(venue.sun.azimuth, venue.sun.elevation);
    this.sunColour = new THREE.Color(venue.sun.colour);
    // The backdrop is the scene's own, so it is cleared in the space the frame is drawn in.
    this.scene.background = new THREE.Color(INK.space);
    this.scene.add(this.root);

    this.buildStars(hashOf(trackName));
    if (venue.band !== undefined) this.buildBand(venue.band, hashOf(trackName));
    if (venue.sun.size > 0) this.buildSun();
    for (const body of venue.bodies) this.buildBody(body);
    if (venue.blackHole !== undefined) this.buildHole(venue.blackHole);
    if (venue.station !== undefined) this.buildStation(venue.station);
    this.rocks = venue.rocks > 0 ? this.buildRocks(centre, span, hashOf(trackName)) : undefined;
  }

  private buildStars(seed: number): void {
    const random = scatter(seed ^ 0x51a5);
    const count = 3200;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const z = random() * 2 - 1;
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      // A faint band, so the sky has a grain to it rather than being even static.
      const squeeze = random() < 0.45 ? 0.28 : 1;
      positions[i * 3] = r * Math.cos(a) * FAR * 1.4;
      positions[i * 3 + 1] = z * squeeze * FAR * 1.4;
      positions[i * 3 + 2] = r * Math.sin(a) * FAR * 1.4;
      const bright = random();
      sizes[i] = 0.7 + bright * bright * bright * 3.4;
      const warm = random();
      colours[i * 3] = 0.8 + warm * 0.2;
      colours[i * 3 + 1] = 0.84 + random() * 0.12;
      colours[i * 3 + 2] = 1.0 - warm * 0.25;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
    const material = new THREE.ShaderMaterial({
      uniforms: { uPixel: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec3 aColour;
        uniform float uPixel;
        varying vec3 vColour;
        void main() {
          vColour = aColour;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixel;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColour;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = 1.0 - smoothstep(0.1, 0.5, d);
          gl_FragColor = vec4(vColour * a * 0.9, 1.0);
          // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      // Tested, so a planet hides the stars behind it.
      depthTest: true,
      transparent: true,
    });
    const stars = new THREE.Points(geometry, material);
    stars.rotation.set(0.5, 0, 0.35);
    stars.frustumCulled = false;
    stars.renderOrder = -10;
    this.starMaterial = material;
    this.disposables.push(geometry, material);
    this.root.add(stars);
  }

  private starMaterial: THREE.ShaderMaterial | undefined;

  /**
   * The galaxy seen from inside it: a great circle of soft light with dark
   * lanes in it, a bulge where its middle is, and the far stars that are too
   * many to be points. Sprites, not a shader over the whole sky — forty quads
   * cost a phone nothing, and a noise function on every pixel does.
   */
  private buildBand(spec: { azimuth: number; elevation: number; lean: number }, seed: number): void {
    const random = scatter(seed ^ 0x9a1a);
    const through = direction(spec.azimuth, spec.elevation);
    const east = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), through).normalize();
    const north = new THREE.Vector3().crossVectors(through, east).normalize();
    const along = east.clone().multiplyScalar(Math.cos(spec.lean)).addScaledVector(north, Math.sin(spec.lean));
    const pole = new THREE.Vector3().crossVectors(through, along).normalize();
    /** A point on the band: an angle round it from `through`, and an angle off its plane. */
    const on = (round: number, off: number): THREE.Vector3 =>
      through
        .clone()
        .multiplyScalar(Math.cos(round))
        .addScaledVector(along, Math.sin(round))
        .multiplyScalar(Math.cos(off))
        .addScaledVector(pole, Math.sin(off));

    const puff = puffTexture();
    this.disposables.push(puff);
    const glow = (colour: number, opacity: number): THREE.SpriteMaterial => {
      const material = new THREE.SpriteMaterial({
        map: puff,
        color: colour,
        transparent: true,
        opacity,
        depthWrite: false,
        // Tested, so a planet hides the galaxy behind it.
        depthTest: true,
        blending: THREE.AdditiveBlending,
      });
      this.disposables.push(material);
      return material;
    };
    const far = FAR * 1.3;
    const cloud = (material: THREE.SpriteMaterial, round: number, off: number, size: number): void => {
      const sprite = new THREE.Sprite(material);
      sprite.position.copy(on(round, off)).multiplyScalar(far);
      sprite.scale.setScalar(size);
      sprite.renderOrder = -9;
      this.root.add(sprite);
    };

    // The disc: blue-white, all the way round, thicker and warmer toward the middle.
    const blue = glow(0x4a6fd0, 0.075);
    const violet = glow(0x7a55c8, 0.06);
    const warm = glow(0xd09a6a, 0.07);
    const core = glow(0xffe2b8, 0.1);
    for (let i = 0; i < 54; i += 1) {
      const round = (i / 54) * Math.PI * 2 + (random() - 0.5) * 0.1;
      // How near the middle of the galaxy this is: 1 at it, 0 on the far side.
      const middle = Math.max(0, Math.cos(round - 0.35));
      const off = (random() - 0.5) * (0.1 + 0.16 * middle);
      cloud(random() < 0.6 ? blue : violet, round, off, 300 + random() * 260 + 220 * middle);
      if (middle > 0.55 && random() < 0.8) cloud(warm, round, off * 0.6, 240 + random() * 200);
    }
    for (let i = 0; i < 5; i += 1) cloud(core, 0.35 + (random() - 0.5) * 0.3, (random() - 0.5) * 0.06, 260 + random() * 180);

    // The stars of it: far more than the sky's own, small, and all near its plane.
    const count = 3600;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const round = random() * Math.PI * 2;
      const middle = Math.max(0, Math.cos(round - 0.35));
      // Two randoms multiplied: most of them close in, a few well out.
      const off = (random() - 0.5) * random() * (0.5 + 0.5 * middle);
      const p = on(round, off).multiplyScalar(FAR * 1.4);
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      sizes[i] = 0.6 + random() * random() * 1.6;
      const tint = random();
      colours[i * 3] = 0.62 + tint * 0.3;
      colours[i * 3 + 1] = 0.66 + random() * 0.2;
      colours[i * 3 + 2] = 0.9 - tint * 0.25;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aColour', new THREE.BufferAttribute(colours, 3));
    if (this.starMaterial !== undefined) {
      const stars = new THREE.Points(geometry, this.starMaterial);
      stars.frustumCulled = false;
      stars.renderOrder = -10;
      this.root.add(stars);
    }
    this.disposables.push(geometry);
  }

  private buildSun(): void {
    const sun = this.venue.sun;
    const core = new THREE.SpriteMaterial({
      map: puffTexture(),
      color: sun.colour,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const glow = core.clone();
    glow.opacity = 0.35;
    this.disposables.push(core, glow);
    const at = this.sunDirection.clone().multiplyScalar(FAR * 1.2);
    const disc = new THREE.Sprite(core);
    disc.position.copy(at);
    disc.scale.setScalar(70 * sun.size);
    disc.renderOrder = -9;
    const halo = new THREE.Sprite(glow);
    halo.position.copy(at);
    halo.scale.setScalar(420 * sun.size);
    halo.renderOrder = -9;
    this.root.add(halo, disc);
  }

  private buildBody(spec: BodySpec): void {
    const radius = spec.size * FAR;
    const at = direction(spec.azimuth, spec.elevation).multiplyScalar(FAR);
    const kind = { gas: 0, ice: 1, terra: 2, lava: 3, moon: 4 }[spec.kind];
    const clock = { value: 0 };
    this.clocks.push(clock);
    const material = new THREE.ShaderMaterial({
      vertexShader: BODY_VERTEX,
      fragmentShader: BODY_FRAGMENT,
      uniforms: {
        uSun: { value: this.sunDirection },
        uKind: { value: kind },
        uSeed: { value: (spec.seed ?? 1) * 1.37 },
        uTime: clock,
        uDetail: { value: spec.size > 0.5 ? 2.2 : 1 },
        uShade: { value: spec.shade ?? 1 },
      },
    });
    const geometry = new THREE.SphereGeometry(radius, 64, 40);
    const body = new THREE.Mesh(geometry, material);
    const holder = new THREE.Group();
    holder.position.copy(at);
    holder.rotation.set(spec.tilt ?? 0.2, 0, (spec.tilt ?? 0.2) * 0.6);
    holder.add(body);
    this.turning.push(body);
    this.disposables.push(material, geometry);

    if (spec.rings === true) {
      const ringGeometry = new THREE.RingGeometry(radius * 1.25, radius * 2.4, 128, 1);
      const ringMaterial = new THREE.ShaderMaterial({
        vertexShader: BODY_VERTEX,
        fragmentShader: RING_FRAGMENT,
        uniforms: {
          // The ring's shader works in the ring's own space, so the sun has to be put into it.
          uSun: { value: new THREE.Vector3() },
          uSeed: { value: (spec.seed ?? 1) * 0.73 },
          uPlanet: { value: radius },
          uShade: { value: spec.ringShade ?? 1 },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.rotation.x = Math.PI / 2;
      holder.add(ring);
      holder.updateMatrixWorld(true);
      const inverse = new THREE.Matrix4().copy(ring.matrixWorld).invert();
      (ringMaterial.uniforms.uSun as { value: THREE.Vector3 }).value
        .copy(this.sunDirection)
        .transformDirection(inverse);
      this.disposables.push(ringGeometry, ringMaterial);
    }
    this.root.add(holder);
  }

  private buildHole(spec: { azimuth: number; elevation: number; size: number; shade?: number }): void {
    const clock = { value: 0 };
    this.clocks.push(clock);
    const material = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: HOLE_FRAGMENT,
      uniforms: { uTime: clock, uShade: { value: spec.shade ?? 1 } },
      transparent: true,
      depthWrite: false,
    });
    const size = spec.size * FAR * 9;
    const geometry = new THREE.PlaneGeometry(size, size);
    const hole = new THREE.Mesh(geometry, material);
    hole.position.copy(direction(spec.azimuth, spec.elevation).multiplyScalar(FAR * 0.98));
    hole.lookAt(0, 0, 0);
    hole.rotateZ(0.3);
    hole.renderOrder = -5;
    this.disposables.push(material, geometry);
    this.root.add(hole);
  }

  /** A shipyard, far enough off to be a silhouette with lights on. */
  private buildStation(spec: { azimuth: number; elevation: number }): void {
    const materials = shipMaterials();
    const kit = new Kit();
    kit.add(box(60, 3, 3), 'gunmetal');
    kit.add(box(3, 34, 3), 'gunmetal', [-8, 0, 0]);
    kit.add(tube(6, 6, 22, 14), 'ceramic', [14, 0, 0]);
    kit.add(tube(4, 4, 16, 12), 'gunmetal', [-26, 0, 0]);
    for (const y of [-14, 14]) {
      kit.add(box(18, 0.4, 9), 'carbon', [-8, y, 6]);
      kit.add(box(18, 0.4, 9), 'carbon', [-8, y, -6]);
    }
    kit.add(new THREE.TorusGeometry(13, 1.2, 8, 28), 'ceramic', [14, 0, 0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 6; i += 1) {
      kit.add(box(0.8, 0.8, 0.8), i % 2 === 0 ? 'glowCyan' : 'glowAmber', [-28 + i * 11, 2.2, 0]);
    }
    const station = kit.finish(materials);
    station.position.copy(direction(spec.azimuth, spec.elevation).multiplyScalar(FAR * 0.9));
    station.rotation.set(0.4, 0.7, 0.2);
    station.scale.setScalar(1.6);
    this.turning.push(station);
    this.disposables.push(...Object.values(materials));
    station.traverse((child) => {
      if (child instanceof THREE.Mesh) this.disposables.push(child.geometry);
    });
    // It needs a light of its own: the sky scene has none.
    const lamp = new THREE.DirectionalLight(this.sunColour, 3);
    lamp.position.copy(this.sunDirection);
    this.scene.add(lamp, new THREE.AmbientLight(0x223044, 1.2));
    this.root.add(station);
  }

  private buildRocks(centre: THREE.Vector3, span: number, seed: number): THREE.InstancedMesh {
    const random = scatter(seed ^ 0x90c5);
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    // Knock every vertex about a bit: a sphere is not a rock.
    const position = geometry.getAttribute('position');
    const bump = scatter(7);
    const seen = new Map<string, number>();
    for (let i = 0; i < position.count; i += 1) {
      const key = `${position.getX(i).toFixed(3)},${position.getY(i).toFixed(3)},${position.getZ(i).toFixed(3)}`;
      let k = seen.get(key);
      if (k === undefined) {
        k = 0.72 + bump() * 0.5;
        seen.set(key, k);
      }
      position.setXYZ(i, position.getX(i) * k, position.getY(i) * k, position.getZ(i) * k);
    }
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: 0x57493f,
      roughness: 0.95,
      metalness: 0.05,
      flatShading: true,
    });
    const count = this.venue.rocks;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const reach = span * 0.9 + 260;
    for (let i = 0; i < count; i += 1) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * reach;
      // Mostly above and below the plane the race is on, so nothing sits on a road.
      const lift = (random() < 0.5 ? -1 : 1) * (26 + random() * random() * 240);
      const size = 2 + random() * random() * 26;
      mesh.setMatrixAt(
        i,
        new THREE.Matrix4().compose(
          new THREE.Vector3(centre.x + Math.cos(a) * r, lift, centre.z + Math.sin(a) * r),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * 6, random() * 6, random() * 6)),
          new THREE.Vector3(size, size * (0.6 + random() * 0.5), size * (0.7 + random() * 0.5)),
        ),
      );
    }
    mesh.frustumCulled = false;
    this.disposables.push(geometry, material);
    return mesh;
  }

  /** Keep the sky centred on the eye, and let the slow things turn. */
  update(camera: THREE.Camera, time: number, pixelRatio: number): void {
    this.root.position.copy(camera.position);
    for (const clock of this.clocks) clock.value = time;
    for (const body of this.turning) body.rotation.y = time * 0.004;
    if (this.starMaterial !== undefined)
      (this.starMaterial.uniforms.uPixel as { value: number }).value = pixelRatio;
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
    this.rocks?.removeFromParent();
  }
}
