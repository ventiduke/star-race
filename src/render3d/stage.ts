// The 3D view of a race: one WebGL scene, fed the same film the old canvas was.
//
// It reads and never writes. Everything it draws is a number that was already
// in the film or the track — where a ship is, what it has fitted, what it is
// doing with its throttle — and nothing it does can reach back into a race.
// That is the same wall `src/render` has always stood behind; this is a second
// room on the same side of it.
//
// It also has a second job the canvas never had: the **studio**, a turntable
// for the garage, so a build is something you can look at and not only read.

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { shortestTurn, type Track } from '../sim/track';
import { PATH_HALF_WIDTH, SPEED_PER_THRUST } from '../sim/tuning';
import { Course, type Pose, type RoadOptions, type RouteSight } from './course';
import { Chunks, Marks, Plume, ShieldShell, Shot, Sparks, Streaks, Trail, fixtureMesh } from './fx';
import { INK } from './kit';
import { lookKey, lookOf, type ShipLook } from './livery';
import { buildShip, type KitItem, type Mounted, type ShipModel } from './ships';
import { STATUS, type Burst } from './status';
import { Sky } from './sky';

export { STATUS, type Burst, type BurstKind } from './status';

export type CameraMode = 'auto' | 'chase' | 'tv' | 'orbit' | 'arena' | 'pack';
export type Quality = 'high' | 'low';

/** Who is racing, which only changes between segments. */
export interface ShipSpec {
  readonly id: string;
  readonly isPlayer: boolean;
  readonly build: readonly KitItem[];
  /** What its shields hold when full, so what is left can be drawn as a share. */
  readonly shieldMax: number;
  /** How many slots its hull has, which is how much hull is drawn. As many as it has parts, if not said. */
  readonly slots?: number;
}

/** One ship at the instant being drawn. All of it is read off the film. */
export interface ShipNow {
  readonly distance: number;
  readonly route: number;
  readonly offset: number;
  readonly yaw: number;
  readonly speed: number;
  readonly wide: boolean;
  readonly throttle: number;
  readonly steer: number;
  readonly boosting: boolean;
  readonly towing: boolean;
  readonly shields: number;
  readonly parts: readonly number[];
  /** 1 on the tick something landed, falling to 0. */
  readonly struck: number;
  readonly wake: readonly { distance: number; offset: number; route: number }[];
  /** A shot it has in flight: who at, how far through its flight, and what kind. */
  readonly shot?: { target: number; age: number; kind: string } | undefined;
  /** What it is in, as bits of `STATUS`. Nothing, if left out. */
  readonly status?: number;
  /** What has just gone off at it. */
  readonly bursts?: readonly Burst[];
}

export interface FixtureNow {
  readonly kind: 'mine' | 'black-hole' | 'well';
  readonly distance: number;
  readonly route: number;
  readonly offset: number;
  readonly mine: boolean;
  /** How much bigger than it was made it is drawn: for a camera a long way off. Life size, if not said. */
  readonly scale?: number;
  /** The colour a well is drawn in: the colour its sign is written in. */
  readonly tint?: number;
}

export interface FrameInput {
  readonly ships: readonly ShipNow[];
  readonly fixtures: readonly FixtureNow[];
  readonly sight: RouteSight;
  /** Film seconds since the last frame: the camera lags by film time, not wall time. */
  readonly filmSeconds: number;
  /** Wall-clock seconds since the last frame, for things that are only paint. */
  readonly seconds: number;
  readonly width: number;
  readonly height: number;
  readonly camera: CameraMode;
  readonly studio: boolean;
  /**
   * How much bigger than life the ships are drawn. From a camera that takes in
   * the whole circuit a ship at its true size is a few pixels, so the arena
   * view draws them like pieces on a board.
   */
  readonly shipScale?: number;
  /** The caller has already put every ship in a lane of its own. */
  readonly ownLanes?: boolean;
  /**
   * For the arena camera: how much of each edge of the view is spoken for by
   * the screen's own furniture, as shares of the width and height. The
   * circuit is fitted into what is left.
   */
  readonly inset?: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  /**
   * Whether each ship stands on a ring of its team's colour. From above a
   * ship is a few dozen pixels and a badge laid over it hides it; a ring on
   * the road under it says whose it is and leaves the ship to be looked at.
   * Off, if not said.
   */
  readonly rings?: boolean;
  /** Which ship the cameras watch. The player's, if not said. */
  readonly focus?: number;
  /**
   * For the trackside camera: stand at the camera nearest this distance round
   * the lap and stay there, rather than cutting from one to the next as the
   * ship goes round. How a finish is watched: from beside the line.
   */
  readonly tvAt?: number;
}

/** The arena camera: a long lens from high up, so the circuit reads as a board. */
const ARENA_FOV = 24;
/** The pack camera: road shown beyond the outermost ships, the least it will frame, and how slowly it moves. */
const PACK_MARGIN = 55;
const PACK_EASE = 0.9;
/** It never comes closer than this share of all the way out, however bunched the ships are. */
const PACK_CLOSEST = 0.3;
/** How steeply it looks down: more on a tall screen, where depth is the long way. */
const ARENA_PITCH_WIDE = (54 * Math.PI) / 180;
const ARENA_PITCH_TALL = (70 * Math.PI) / 180;

/** How far above the ribbon a ship floats. */
/**
 * The glow. Enough that an engine and a gate edge read as light; little enough
 * that a gate filling the frame as the ship goes through it does not wash the
 * whole picture its colour, which at strength 0.55 and radius 0.6 it did.
 *
 * The threshold is 1: what glows is what gives off light — an engine, a lens,
 * a rail — and never a hull that is merely white and in the sun. At 0.88 a
 * lit ceramic hull was over it, and a white ship was a white blur.
 */
const BLOOM = { strength: 0.34, radius: 0.32, threshold: 1 } as const;
/**
 * On the turntable the camera is a ship's length from the ship, and the light
 * off a glossy or a polished hull in a pale paint is most of the picture: at
 * the strength a race is drawn with, seen 2026-12-15, a Sky hull in gloss was a
 * white bar and an Orchid one in metal a flare over its own nose. A little is
 * kept, so the engines still glow.
 */
const STUDIO_BLOOM = 0.08;

const HOVER = 2.1;
/** Ships fly one line; each is drawn in its own lane so three are three. */
const LANE = PATH_HALF_WIDTH * 0.5;
const LANES = [0, -LANE, LANE, -LANE * 2, LANE * 2] as const;

const CHASE_BACK = 15;
const CHASE_UP = 5.6;
const CHASE_AHEAD = 16;

/** The colours of what happens to a ship: the ones its HUD chips are already in. */
const TONE = {
  good: 0x5bd38c,
  sling: 0x38d9ff,
  bad: 0xff5a5a,
  safe: 0xdff6ff,
  storm: 0xb48cff,
  laser: 0xff5a4a,
  missile: 0xffb04a,
  mine: 0xff4a9a,
  emp: 0xbfefff,
  fire: 0xfff0c0,
  tempo: 0xffffff,
  vault: 0xf5c542,
  debris: 0xff965a,
} as const;

const DISC = { inner: 0, outer: 1 } as const;
const RING = { inner: 0.84, outer: 0.97 } as const;
const HAIR = { inner: 0.93, outer: 0.99 } as const;

const has = (now: ShipNow, bit: number): boolean => ((now.status ?? 0) & bit) !== 0;
/** Fast out, slow to stop: how a blast spreads. */
const spread = (age: number): number => 1 - (1 - age) * (1 - age);

/** One ship on the stage: its model, and everything it gives off. */
class Actor {
  readonly holder = new THREE.Group();
  readonly model: ShipModel;
  readonly look: ShipLook;
  private readonly plumes: Plume[] = [];
  private readonly trail: Trail;
  private readonly shield: ShieldShell | undefined;
  readonly shot = new Shot();
  readonly signature: string;
  pose: Pose | undefined;
  /** Where on the road it is, under the hull: where its rings are drawn. */
  readonly ground = new THREE.Vector3();
  private bob = Math.random() * 6;

  constructor(
    readonly spec: ShipSpec,
    scene: THREE.Object3D,
    readonly index = 0,
  ) {
    this.look = lookOf(spec.id);
    this.signature = signatureOf(spec);
    this.model = buildShip(this.look, spec.build, spec.slots ?? spec.build.length);
    this.holder.rotation.order = 'YZX';
    this.holder.add(this.model.root);
    for (const nozzle of this.model.nozzles) {
      const plume = new Plume(nozzle);
      this.plumes.push(plume);
      this.holder.add(plume.group);
    }
    if (spec.shieldMax > 0) {
      const collector = spec.build.some((item) => item.componentId === 'collector-shield');
      this.shield = new ShieldShell(this.model.radius * 1.12, collector ? INK.green : INK.cyan);
      this.holder.add(this.shield.mesh);
    }
    this.trail = new Trail(28, this.look.primary);
    scene.add(this.holder, this.trail.mesh, this.shot.group);
  }

  update(
    course: Course,
    now: ShipNow,
    lane: number,
    time: number,
    seconds: number,
    sparks: Sparks,
    scale = 1,
    marks?: Marks,
    /** Where the ring of its team's colour is painted, if it stands on one. */
    rings?: Marks,
  ): void {
    const hover = HOVER * (0.6 + 0.4 * scale);
    const pose = course.pose(now.distance, now.route, now.offset + lane, hover);
    this.holder.scale.setScalar(scale);
    this.pose = pose;
    this.ground.copy(pose.position);
    this.ground.y -= hover - 0.3;
    this.bob += seconds * 2.2;
    this.holder.position.copy(pose.position);
    this.holder.position.y += Math.sin(this.bob) * 0.12;
    // Yaw is the slide: the hull points where it is going to, not where the road
    // goes. Positive yaw points the nose right of the road, so it comes off the heading.
    this.holder.rotation.set(
      -pose.bank - now.steer * 0.22,
      pose.heading - now.yaw,
      pose.slope + (now.throttle - 0.5) * 0.03,
    );

    const down = has(now, STATUS.wrecked);
    // A wreck is a dark hull with its lamps out, for as long as it lies there.
    this.model.dim(down ? 0 : 1);

    const top = SPEED_PER_THRUST * 1.6;
    const pace = Math.min(1, now.speed / top);
    for (const plume of this.plumes) {
      const main = this.model.nozzles[this.plumes.indexOf(plume)]?.main ?? false;
      const power = down
        ? 0
        : main
          ? now.throttle * (0.5 + 0.5 * pace) * (now.boosting ? 1.9 : 1)
          : 0.25 + 0.25 * now.throttle + 0.5 * Math.abs(now.steer);
      plume.group.visible = !down;
      plume.update(power, now.boosting && main, time);
    }

    this.shield?.update(
      this.spec.shieldMax <= 0 || down ? 0 : Math.max(0, Math.min(1, now.shields / this.spec.shieldMax)),
      down ? 0 : now.struck,
      time,
    );

    // The wake, read off the film: every other frame is plenty for a ribbon.
    const points: THREE.Vector3[] = [];
    const lefts: THREE.Vector3[] = [];
    for (let i = now.wake.length % 2; i < now.wake.length; i += 2) {
      const was = now.wake[i];
      if (was === undefined) continue;
      const p = course.pose(was.distance, was.route, was.offset + lane, HOVER - 0.3);
      points.push(p.position);
      lefts.push(new THREE.Vector3(-Math.sin(p.heading), 0, -Math.cos(p.heading)));
    }
    points.push(pose.position.clone());
    lefts.push(new THREE.Vector3(-Math.sin(pose.heading), 0, -Math.cos(pose.heading)));
    this.trail.set(points, lefts, 1.1 * scale, down ? 0 : 0.12 + 0.3 * pace + (now.boosting ? 0.6 : 0));

    // Off the path it scrapes: sparks from under the hull, thrown backwards.
    const back = new THREE.Vector3(-Math.cos(pose.heading), 0, Math.sin(pose.heading));
    if (now.wide && seconds > 0) {
      const under = pose.position.clone().add(new THREE.Vector3(0, -0.8, 0));
      sparks.emit(under, back.clone().multiplyScalar(18 + now.speed * 30), 9, 0xff8a3a, 0.5, 2);
    }
    // A hurt part throws sparks from where it is bolted on.
    for (const part of this.model.mounted) {
      const condition = now.parts[part.index] ?? 1;
      if (condition < 0.7 && Math.random() < (1 - condition) * 0.5) {
        const at = this.holder.localToWorld(part.anchor.clone());
        sparks.emit(at, back.clone().multiplyScalar(10), 5, condition < 0.35 ? 0xff4a3a : 0xffc04a, 0.45);
      }
    }
    if (now.struck > 0.92) {
      sparks.emit(pose.position, back.clone().multiplyScalar(8), 26, 0xfff0c0, 0.7, 14);
    }
    if (seconds > 0) {
      // In a storm it crackles; in a dock, mending rises off it; in the rock, chips fly.
      const about = (): THREE.Vector3 =>
        pose.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3 * scale, Math.random() * scale, (Math.random() - 0.5) * 3 * scale));
      if (has(now, STATUS.storm) && Math.random() < 0.5) sparks.emit(about(), new THREE.Vector3(0, 2, 0), 14 * scale, TONE.storm, 0.22, 2);
      if (has(now, STATUS.dock) && Math.random() < 0.5) sparks.emit(about(), new THREE.Vector3(0, 9 * scale, 0), 3, TONE.good, 0.7, 1);
      if (has(now, STATUS.debris) && Math.random() < 0.35) sparks.emit(about(), back.clone().multiplyScalar(14), 12 * scale, TONE.debris, 0.4, 2);
      if (down && Math.random() < 0.3) sparks.emit(about(), new THREE.Vector3(0, 5 * scale, 0), 5 * scale, 0xff7a2a, 0.5, 1);
    }

    if (marks === undefined) return;
    const reach = this.model.radius * scale;
    if (now.struck > 0.01 && !down) marks.face(pose.position, (2 + (1 - now.struck) * 5) * scale, TONE.fire, now.struck * now.struck * 0.9, DISC);
    // Whose ship it is, on the road under it: the player's is the one with two rings.
    if (rings !== undefined) {
      rings.ground(this.ground, reach * 1.12, this.look.primary, down ? 0.35 : 0.9, { inner: 0.8, outer: 0.97 });
      if (this.spec.isPlayer) rings.ground(this.ground, reach * 1.32, 0xffffff, 0.85, HAIR);
    }
    // What it is in.
    if (has(now, STATUS.surge)) marks.ground(this.ground, reach * 1.55, TONE.good, 0.9, { inner: 0.86, outer: 0.98, dashes: 10, spin: 0.8 });
    if (has(now, STATUS.sling)) {
      const beat = (time * 1.4) % 1;
      marks.ground(this.ground, reach * 1.7, TONE.sling, 0.8, HAIR);
      marks.ground(this.ground, reach * (1.7 + beat * 0.7), TONE.sling, 0.7 * (1 - beat), HAIR);
    }
    // Full momentum: a solid white band close in. Money: a gold ring of long dashes, slowly turning.
    if (has(now, STATUS.tempo)) marks.ground(this.ground, reach * 1.25, TONE.tempo, 0.75, { inner: 0.9, outer: 0.99 });
    if (has(now, STATUS.vault)) marks.ground(this.ground, reach * 1.62, TONE.vault, 0.7, { inner: 0.9, outer: 0.98, dashes: 6, spin: 0.25 });
    if (has(now, STATUS.slowed)) marks.ground(this.ground, reach * 1.45, TONE.bad, 1.0, { inner: 0.8, outer: 0.98, dashes: 4, spin: -0.2 });
    if (has(now, STATUS.safe) && !down) marks.ground(this.ground, reach * 1.9, TONE.safe, 0.5, { inner: 0.93, outer: 0.99, dashes: 22, spin: 0.12 });
    if (down) {
      // Smoke, lit from below by what is burning: four puffs, each rising and thinning in its turn.
      for (let k = 0; k < 4; k += 1) {
        const rise = (time * 0.45 + k / 4 + this.index * 0.37) % 1;
        const at = pose.position.clone();
        at.y += rise * 9 * scale;
        at.x += Math.sin(k * 2.4 + this.index) * rise * 2 * scale;
        marks.face(at, (1.6 + rise * 3.4) * scale, 0xb0683c, 0.34 * (1 - rise) * Math.min(1, rise * 6), DISC);
      }
    }
  }

  /** What has just gone off at this ship, drawn from how long ago it was. */
  bursts(now: ShipNow, marks: Marks, chunks: Chunks, scale: number, low: boolean): void {
    const pose = this.pose;
    if (pose === undefined) return;
    const at = pose.position;
    const reach = this.model.radius * scale;
    const nose = at.clone().add(new THREE.Vector3(Math.cos(pose.heading), 0, -Math.sin(pose.heading)).multiplyScalar(reach * 0.9));
    for (const burst of now.bursts ?? []) {
      const age = Math.max(0, Math.min(1, burst.age));
      const fade = (1 - age) * (1 - age);
      switch (burst.kind) {
        case 'wreck':
          marks.face(at, (5 + 9 * age) * scale, TONE.fire, Math.max(0, 1 - age * 3.2) * 1.6, DISC);
          marks.ground(this.ground, reach * (1 + 5.5 * spread(age)), 0xffb060, fade * 1.5, RING);
          marks.ground(this.ground, reach * (1 + 3.2 * spread(age)), this.look.primary, fade * 1.1, HAIR);
          if (!low) chunks.burst(at, age, this.index, this.look.primary, scale);
          break;
        case 'laser':
          marks.face(at, (1.6 + 2.6 * age) * scale, TONE.laser, fade * 1.3, DISC);
          marks.ground(this.ground, reach * (0.8 + 1.2 * spread(age)), TONE.laser, fade, HAIR);
          break;
        case 'missile':
          marks.face(at, (3 + 5 * age) * scale, TONE.missile, fade * 1.5, DISC);
          marks.ground(this.ground, reach * (1 + 2.6 * spread(age)), TONE.missile, fade * 1.2, RING);
          break;
        case 'mine':
          // The ring it was lying in wait as, snapping shut on whoever flew into it.
          marks.ground(this.ground, 1 + 19 * (1 - spread(age)), TONE.mine, 0.5 + age, RING);
          marks.face(at, (2 + 6 * age) * scale, TONE.mine, fade * 1.5, DISC);
          break;
        case 'emp':
          marks.face(at, reach * (1.1 + 0.5 * age), TONE.emp, fade * 1.2, { inner: 0.8, outer: 0.98, dashes: 9, spin: 2 });
          break;
        case 'debris':
          marks.ground(this.ground, reach * (0.6 + 0.9 * spread(age)), TONE.debris, fade * 0.8, HAIR);
          break;
        case 'fire-laser':
          marks.face(nose, 2.2 * scale, TONE.laser, fade * 1.4, DISC);
          break;
        case 'fire-missile':
          marks.face(nose, (2.4 + 2 * age) * scale, TONE.missile, fade * 1.3, DISC);
          break;
        case 'fire-mine':
          marks.ground(this.ground, reach * (0.5 + age), TONE.mine, fade, RING);
          break;
        case 'fire-emp': {
          // A pulse: a ring out along the road as far as it reaches, and the ball of it over the ship.
          const far = burst.size ?? 60;
          marks.ground(this.ground, Math.max(reach, far * spread(age)), TONE.emp, fade * 1.5, HAIR);
          marks.face(at, reach * (1 + 2.5 * spread(age)), TONE.emp, fade * 0.9, { inner: 0.86, outer: 0.99 });
          marks.face(at, reach * 1.2, TONE.emp, Math.max(0, 1 - age * 3) * 1.2, DISC);
          break;
        }
        case 'restart':
          marks.face(at, reach * (0.8 + 0.9 * age), INK.cyan, fade * 1.1, RING);
          break;
        default:
          break;
      }
    }
  }

  dispose(): void {
    this.holder.removeFromParent();
    this.trail.mesh.removeFromParent();
    this.shot.group.removeFromParent();
    this.model.dispose();
    for (const plume of this.plumes) plume.dispose();
    this.trail.dispose();
    this.shield?.dispose();
    this.shot.dispose();
  }
}

/**
 * Everything that decides what a ship's model is: who it is, the look it
 * flies under (so a change of paint rebuilds it), how much hull it has grown,
 * and what is bolted on.
 */
function signatureOf(spec: ShipSpec): string {
  return `${spec.id}|${lookKey(lookOf(spec.id))}|${spec.slots ?? spec.build.length}|${spec.shieldMax > 0 ? 's' : ''}|${spec.build
    .map((item) => `${item.componentId}:${item.level}:${item.shape ?? ''}`)
    .join(',')}`;
}

/** A place a broadcast camera stands, and the stretch of lap it covers. */
interface Spot {
  readonly at: number;
  readonly position: THREE.Vector3;
}

export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.5, 6000);
  private composer: EffectComposer | undefined;
  private bloom: UnrealBloomPass | undefined;
  private skyPass: RenderPass | undefined;
  private quality: Quality;

  private course: Course | undefined;
  private sky: Sky | undefined;
  private actors: Actor[] = [];
  private readonly sparks = new Sparks();
  private readonly streaks = new Streaks();
  private readonly marks = new Marks();
  /** The rings ships stand on: paint, where everything in `marks` is light. */
  private readonly rings = new Marks(true);
  private readonly chunks = new Chunks();
  private readonly fixtures = new Map<string, THREE.Group>();
  private spots: Spot[] = [];

  private readonly sun = new THREE.DirectionalLight(0xffffff, 3.2);
  private readonly bounce = new THREE.DirectionalLight(INK.cyan, 0.9);
  private readonly rim = new THREE.DirectionalLight(0xbfd9ff, 1.1);

  // The studio.
  private readonly studio = new THREE.Group();
  private studioActor: Actor | undefined;
  private studioSpin = 0.6;

  // What the camera remembers between frames.
  private settled = false;
  private camHeading = 0;
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private cut: { mode: 'chase' | 'tv'; left: number } = { mode: 'chase', left: 7 };
  private activeSpot: Spot | undefined;
  private time = 0;
  private size = { width: 0, height: 0, ratio: 0 };

  // Frame cost, so a slow device can be given less to draw.
  private slow = 0;
  private frames = 0;
  private fixedQuality: boolean;

  constructor(
    readonly canvas: HTMLCanvasElement,
    quality?: Quality,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      // For the picture drawn straight to the screen (low quality): with a
      // composer the frame is anti-aliased in its own target, and this is
      // only the resolve of one full-screen quad.
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.autoClear = false;
    // Counted over the whole frame — the sky, the world and every pass after — not the last pass alone.
    this.renderer.info.autoReset = false;
    this.fixedQuality = quality !== undefined;
    this.quality = quality ?? 'high';

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();

    this.scene.add(this.sun, this.sun.target, this.bounce, this.bounce.target, this.rim, this.rim.target);
    this.scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x05070c, 0.28));
    this.bounce.position.set(0, -1, 0);
    this.scene.add(this.sparks.points, this.streaks.lines, this.rings.mesh, this.marks.mesh, this.chunks.mesh);
    this.buildStudio();
  }

  /** True if this device can draw the 3D view at all. */
  static supported(): boolean {
    try {
      const probe = document.createElement('canvas');
      return probe.getContext('webgl2') !== null;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Setting the scene
  // -------------------------------------------------------------------------

  setTrack(track: Track, road: RoadOptions = {}): void {
    if (this.course?.track === track) return;
    this.course?.dispose();
    if (this.sky?.rocks !== undefined) this.sky.rocks.removeFromParent();
    this.sky?.dispose();

    this.course = new Course(track, road);
    this.arena = undefined;
    this.packEye = undefined;
    this.scene.add(this.course.group);
    this.sky = new Sky(road.venue ?? track.name, this.course.centre, this.course.span);
    if (this.sky.rocks !== undefined) this.scene.add(this.sky.rocks);

    this.sun.color.copy(this.sky.sunColour);
    this.sun.position.copy(this.sky.sunDirection);
    this.bounce.color.setHex(this.sky.venue.bounce);
    this.spots = this.placeSpots(track);
    this.settled = false;
    this.activeSpot = undefined;
    if (this.skyPass !== undefined) this.skyPass.scene = this.sky.scene;
    for (const group of this.fixtures.values()) this.dropFixture(group);
    this.fixtures.clear();
  }

  /** The caption for where this circuit is. */
  get venueCaption(): string {
    return this.sky?.venue.caption ?? '';
  }

  /** Who is on the grid. Models are rebuilt only when a build really changed. */
  setField(specs: readonly ShipSpec[]): void {
    const same =
      specs.length === this.actors.length &&
      specs.every((spec, i) => this.actors[i]?.signature === signatureOf(spec));
    if (same) return;
    for (const actor of this.actors) actor.dispose();
    this.actors = specs.map((spec, i) => new Actor(spec, this.scene, i));
    this.settled = false;
  }

  /** The ship on the turntable. */
  setStudio(spec: ShipSpec): void {
    if (this.studioActor?.signature === signatureOf(spec)) return;
    this.studioActor?.dispose();
    this.studioActor = new Actor(spec, this.studio);
    this.studioActor.holder.position.set(0, 1.9, 0);
  }

  private buildStudio(): void {
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(7.4, 7.8, 0.5, 64),
      new THREE.MeshStandardMaterial({ color: 0x0b0d11, roughness: 0.82, metalness: 0.35 }),
    );
    deck.position.y = -0.25;
    const ringMaterial = new THREE.MeshBasicMaterial({ color: INK.cyan });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.05, 0.05, 6, 96), ringMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.03;
    const inner = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.025, 6, 72), ringMaterial);
    inner.rotation.x = Math.PI / 2;
    inner.position.y = 0.03;
    const ticks = new THREE.Group();
    for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(i % 3 === 0 ? 0.6 : 0.28, 0.02, 0.04),
        new THREE.MeshBasicMaterial({ color: 0x3a414a }),
      );
      tick.position.set(Math.cos(a) * 6.3, 0.03, Math.sin(a) * 6.3);
      tick.rotation.y = -a;
      ticks.add(tick);
    }
    this.studio.add(deck, ring, inner, ticks);
    this.studio.visible = false;
    // Far from any circuit, so the two never share a frame.
    this.studio.position.set(0, -4000, 0);
    this.scene.add(this.studio);
  }

  /** Where the broadcast cameras stand: outside every real bend, and off each gate. */
  private placeSpots(track: Track): Spot[] {
    const course = this.course as Course;
    const spots: Spot[] = [];
    for (const bend of track.bends) {
      const mid = (bend.start + bend.end) / 2;
      const pose = course.pose(mid, 0, -bend.turn * 44, 12);
      spots.push({ at: mid, position: pose.position });
    }
    for (const sector of track.sectors) {
      const mid = sector.start + Math.min(60, (sector.end - sector.start) * 0.25);
      const pose = course.pose(mid, 0, sector.index % 2 === 0 ? 38 : -38, 9);
      spots.push({ at: mid, position: pose.position });
    }
    return spots.sort((a, b) => a.at - b.at);
  }

  // -------------------------------------------------------------------------
  // A frame
  // -------------------------------------------------------------------------

  private resize(width: number, height: number): void {
    const cap = this.quality === 'high' ? 2 : 1.25;
    const ratio = Math.min(window.devicePixelRatio || 1, cap);
    if (this.size.width === width && this.size.height === height && this.size.ratio === ratio) return;
    this.size = { width, height, ratio };
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.buildComposer();
  }

  private buildComposer(): void {
    this.composer?.dispose();
    this.composer = undefined;
    this.bloom = undefined;
    this.skyPass = undefined;
    if (this.quality !== 'high') return;
    const { width, height, ratio } = this.size;
    const target = new THREE.WebGLRenderTarget(
      Math.max(2, Math.round(width * ratio)),
      Math.max(2, Math.round(height * ratio)),
      { type: THREE.HalfFloatType, samples: 4 },
    );
    const composer = new EffectComposer(this.renderer, target);
    this.skyPass = new RenderPass(this.sky?.scene ?? new THREE.Scene(), this.camera);
    const world = new RenderPass(this.scene, this.camera);
    world.clear = false;
    world.clearDepth = true;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), BLOOM.strength, BLOOM.radius, BLOOM.threshold);
    composer.addPass(this.skyPass);
    composer.addPass(world);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  frame(input: FrameInput): void {
    if (input.width < 2 || input.height < 2) return;
    this.resize(input.width, input.height);
    const seconds = Math.min(0.1, Math.max(0, input.seconds));
    this.time += seconds;
    const started = performance.now();
    this.renderer.info.reset();

    const course = this.course;
    const studio = input.studio && this.studioActor !== undefined;
    this.studio.visible = studio;
    if (course !== undefined) course.group.visible = !studio;
    for (const actor of this.actors) {
      actor.holder.visible = !studio;
    }

    this.marks.begin();
    this.rings.begin();
    this.chunks.begin();
    if (studio) {
      this.frameStudio(seconds, input.inset ?? { top: 0, right: 0, bottom: 0, left: 0 });
    } else if (course !== undefined) {
      course.setSight(input.sight);
      course.update(this.time, this.camera.position);
      this.frameRace(course, input, seconds);
    }

    this.marks.end(this.time);
    this.rings.end(this.time);
    this.chunks.end();
    this.sparks.update(seconds, this.size.ratio, input.height);
    this.sky?.update(this.camera, this.time, this.size.ratio);

    if (this.composer !== undefined) {
      if (this.bloom !== undefined) this.bloom.strength = studio ? STUDIO_BLOOM : BLOOM.strength;
      this.composer.render(seconds);
    } else {
      if (this.sky !== undefined) this.renderer.render(this.sky.scene, this.camera);
      else this.renderer.clear();
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);
    }

    // A device that cannot keep up is given less to draw, once, and told nothing.
    if (!this.fixedQuality && this.quality === 'high') {
      this.frames += 1;
      if (performance.now() - started > 26 || seconds > 0.045) this.slow += 1;
      if (this.frames === 90) {
        if (this.slow > 45) this.setQuality('low');
        this.frames = 0;
        this.slow = 0;
      }
    }
  }

  /**
   * Draw at this quality. `held`, if said: true keeps it whatever the frame
   * rate (the player chose it); false lets a device that cannot keep up be
   * given less again, as when no quality was asked for.
   */
  setQuality(quality: Quality, held?: boolean): void {
    if (held !== undefined) {
      this.fixedQuality = held;
      this.frames = 0;
      this.slow = 0;
    }
    if (this.quality === quality) return;
    this.quality = quality;
    this.size = { width: 0, height: 0, ratio: 0 };
  }

  get currentQuality(): Quality {
    return this.quality;
  }

  /**
   * Turn the turntable to an angle and hold it there — for a finger dragging
   * it, or a script that wants one side. With no angle it turns by itself again.
   */
  poseStudio(angle?: number): void {
    this.studioHeld = angle !== undefined;
    if (angle !== undefined) this.studioSpin = angle;
  }

  /**
   * Turn the turntable by an angle from where it is, and hold it: a finger
   * dragging the ship round. `poseStudio()` lets it go.
   */
  turnStudio(by: number): void {
    this.studioHeld = true;
    this.studioSpin += by;
  }

  private studioHeld = false;

  /**
   * The turntable. The ship is fitted to the part of the view the screen's
   * own furniture leaves free — `inset`, as shares of each edge — and stands
   * in the middle of it, so a panel down one side or along the bottom moves
   * the ship over rather than covering it.
   */
  private frameStudio(seconds: number, inset: { top: number; right: number; bottom: number; left: number }): void {
    const actor = this.studioActor as Actor;
    if (!this.studioHeld) this.studioSpin += seconds * 0.22;
    const centre = this.studio.position;
    const fov = 34;
    const tanV = Math.tan((fov * Math.PI) / 360);
    const tanH = tanV * this.camera.aspect;
    const freeW = Math.max(0.15, 1 - inset.left - inset.right);
    const freeH = Math.max(0.15, 1 - inset.top - inset.bottom);
    // Far enough back that the ship fits whichever way it is turned: its length across, about half that up.
    const reach = actor.model.radius * 1.5;
    const distance = Math.max(reach / (tanH * freeW), (reach * 0.7) / (tanV * freeH));
    const lift = 0.32;
    const eye = new THREE.Vector3(
      centre.x + Math.cos(this.studioSpin) * distance * Math.cos(lift),
      centre.y + 1.75 + distance * Math.sin(lift),
      centre.z + Math.sin(this.studioSpin) * distance * Math.cos(lift),
    );
    const at = new THREE.Vector3(centre.x, centre.y + 1.75, centre.z);
    this.camera.fov = fov;
    if (this.camera.view !== null) this.camera.clearViewOffset();
    this.camera.position.copy(eye);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(at);
    // Slid sideways and up, without turning, until the ship is in the middle of what is free.
    const across = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.camera.position
      .addScaledVector(across, -(inset.left - inset.right) * tanH * distance)
      .addScaledVector(up, -(inset.bottom - inset.top) * tanV * distance);
    this.camera.updateProjectionMatrix();
    this.placeRim();
    // Idle on the stand: engines ticking over, shields up.
    const idle: ShipNow = {
      distance: 0,
      route: 0,
      offset: 0,
      yaw: 0,
      speed: 0.2,
      wide: false,
      throttle: 0.16,
      steer: 0,
      boosting: false,
      towing: false,
      shields: actor.spec.shieldMax,
      parts: [],
      struck: 0,
      wake: [],
    };
    this.updateStudioActor(actor, idle);
    this.streaks.lines.visible = false;
  }

  private updateStudioActor(actor: Actor, idle: ShipNow): void {
    // The studio has no course, so the actor is posed by hand and only its
    // exhaust and shield are driven.
    const fake = {
      pose: () => ({
        position: new THREE.Vector3(0, 1.9, 0),
        heading: 0,
        bank: 0,
        slope: 0,
      }),
    } as unknown as Course;
    actor.update(fake, idle, 0, this.time, 0, this.sparks);
    actor.holder.position.set(0, 1.9 + Math.sin(this.time * 1.3) * 0.08, 0);
  }

  private frameRace(course: Course, input: FrameInput, seconds: number): void {
    const lanes = input.ships.length === 1 || input.ownLanes === true ? [] : LANES;
    const scale = input.shipScale ?? 1;
    const rings = input.rings === true ? this.rings : undefined;
    input.ships.forEach((now, i) => {
      const actor = this.actors[i];
      if (actor === undefined) return;
      actor.update(course, now, lanes[i] ?? 0, this.time, seconds, this.sparks, scale, this.marks, rings);
      actor.bursts(now, this.marks, this.chunks, scale, this.quality === 'low');
    });
    // Shots are drawn once both ends have been placed this frame.
    input.ships.forEach((now, i) => {
      const actor = this.actors[i];
      if (actor === undefined) return;
      const target = now.shot === undefined ? undefined : this.actors[now.shot.target];
      if (now.shot === undefined || target?.pose === undefined || actor.pose === undefined) {
        actor.shot.hide();
        return;
      }
      const beam = now.shot.kind === 'tractor' || now.shot.kind === 'laser';
      actor.shot.update(
        actor.pose.position,
        target.pose.position,
        now.shot.age,
        beam,
        now.shot.kind === 'tractor' ? INK.amber : now.shot.kind === 'missile' ? TONE.missile : TONE.laser,
        scale,
      );
    });
    this.placeFixtures(course, input.fixtures);

    const player =
      input.focus ??
      Math.max(
        0,
        this.actors.findIndex((actor) => actor.spec.isPlayer),
      );
    const me = this.actors[player];
    const now = input.ships[player];
    if (me?.pose !== undefined && now !== undefined) {
      this.aim(course, me.pose, now, input, seconds);
    }
    this.placeRim();
    // Dust streaks are the feel of riding with the ship; from a tower they are noise.
    this.streaks.lines.visible = this.lastMode === 'chase';
    if (input.camera === 'arena' || input.camera === 'pack') this.streaks.lines.visible = false;
    this.streaks.update(this.camera, seconds);
  }

  private placeFixtures(course: Course, fixtures: readonly FixtureNow[]): void {
    const live = new Set<string>();
    for (const fixture of fixtures) {
      const key = `${fixture.kind}:${fixture.distance.toFixed(1)}:${fixture.route}:${fixture.offset.toFixed(1)}`;
      live.add(key);
      let group = this.fixtures.get(key);
      if (group === undefined) {
        group = fixtureMesh(fixture.kind, fixture.mine, fixture.tint);
        const pose = course.pose(fixture.distance, fixture.route, fixture.offset, 2.4 * (fixture.scale ?? 1));
        group.position.copy(pose.position);
        group.scale.setScalar(fixture.scale ?? 1);
        this.scene.add(group);
        this.fixtures.set(key, group);
      }
      const pulse = group.getObjectByName('pulse');
      if (pulse !== undefined) {
        pulse.scale.setScalar(1 + 0.18 * Math.sin(this.time * 5));
        pulse.rotation.y = this.time * 0.8;
      }
      const spin = group.getObjectByName('spin');
      if (spin !== undefined) spin.rotation.z = this.time * 1.4;
      group.getObjectByName('face')?.lookAt(this.camera.position);
    }
    for (const [key, group] of this.fixtures) {
      if (!live.has(key)) {
        this.dropFixture(group);
        this.fixtures.delete(key);
      }
    }
  }

  /** Take a fixture off the stage and give back what it was made of. */
  private dropFixture(group: THREE.Group): void {
    group.removeFromParent();
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) child.geometry.dispose();
      if (child instanceof THREE.Mesh || child instanceof THREE.Sprite) (child.material as THREE.Material).dispose();
    });
  }

  /** The rim light rides with the camera: it is there to cut a dark hull out of a dark sky. */
  private placeRim(): void {
    const side = new THREE.Vector3(1, 0.5, 0).applyQuaternion(this.camera.quaternion);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.rim.position.copy(forward.multiplyScalar(2).add(side));
    this.rim.target.position.set(0, 0, 0);
  }

  // -------------------------------------------------------------------------
  // The cameras
  // -------------------------------------------------------------------------

  private aim(course: Course, pose: Pose, now: ShipNow, input: FrameInput, seconds: number): void {
    const film = Math.min(0.25, Math.max(0, input.filmSeconds));
    let mode: 'chase' | 'tv' | 'orbit' | 'arena' | 'pack';
    if (input.camera === 'auto') {
      this.cut.left -= seconds;
      const lap = course.track.length;
      const round = ((now.distance % lap) + lap) % lap;
      // Start and finish are watched from behind the ship: that is where the result is.
      const pinned = round < lap * 0.04 || round > lap * 0.9 || now.struck > 0 || now.shot !== undefined;
      if (pinned) {
        if (this.cut.mode !== 'chase') this.cut = { mode: 'chase', left: 4 };
      } else if (this.cut.left <= 0) {
        this.cut =
          this.cut.mode === 'chase' ? { mode: 'tv', left: 4.2 } : { mode: 'chase', left: 7.5 };
        if (this.cut.mode === 'tv') this.activeSpot = undefined;
      }
      mode = this.cut.mode;
    } else {
      mode = input.camera;
    }

    const forward = (heading: number): THREE.Vector3 =>
      new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading));

    if (!this.settled) this.camHeading = pose.heading;
    this.camHeading += shortestTurn(this.camHeading, pose.heading) * (1 - Math.exp(-film / 0.14));

    let eye: THREE.Vector3;
    let look: THREE.Vector3;
    let fov: number;
    let roll = 0;
    let lift = 0;
    let snap = !this.settled;

    if (mode === 'arena' || mode === 'pack') {
      const inset = input.inset ?? { top: 0, right: 0, bottom: 0, left: 0 };
      const whole = this.arenaView(course, inset);
      const reach = whole.eye.distanceTo(whole.look);
      let want = whole.eye;
      this.zoom = 1;
      if (mode === 'pack') {
        // The same camera, the same way up, come down to where the ships are.
        const dir = whole.eye.clone().sub(whole.look).normalize();
        const pack = this.packView(dir, inset, reach);
        if (pack !== undefined) want = pack;
      }
      const jumped = this.packEye !== undefined && this.packEye.distanceTo(want) > reach * 0.45;
      if (this.packEye === undefined || mode === 'arena' || this.lastMode !== mode || jumped) {
        // Nowhere to ease from — or the film was skipped, and easing across
        // half a circuit would show a second of nothing.
        this.packEye = want.clone();
      } else {
        // Eased, and slowly: a camera that follows six ships exactly twitches
        // every time one of them changes its mind.
        const step = Math.max(seconds, film);
        this.packEye.lerp(want, 1 - Math.exp(-step / PACK_EASE));
      }
      eye = this.packEye.clone();
      // The direction never changes, so where it looks is wherever that leads.
      look = eye.clone().add(whole.look.clone().sub(whole.eye));
      this.zoom = Math.min(1, (eye.y - 0) / Math.max(1, whole.eye.y));
      fov = ARENA_FOV;
      // Its own easing is above; the shared one below would ease it twice.
      snap = true;
    } else if (mode === 'tv' && this.spots.length > 0) {
      const lap = course.track.length;
      const round = ((now.distance % lap) + lap) % lap;
      const ahead = (spot: Spot): number => (((spot.at - round) % lap) + lap) % lap;
      const current = this.activeSpot;
      // Hold a camera until the ship is well past it, then cut to the next one up the road.
      const passed = current === undefined ? true : ahead(current) > 60 && ahead(current) < lap - 55;
      if (input.tvAt !== undefined) {
        // Told where to stand: the camera nearest there, whichever way round.
        const want = ((input.tvAt % lap) + lap) % lap;
        const off = (spot: Spot): number => {
          const gap = Math.abs(spot.at - want);
          return Math.min(gap, lap - gap);
        };
        const best = this.spots.reduce((a, b) => (off(b) < off(a) ? b : a));
        if (best !== current) {
          this.activeSpot = best;
          snap = true;
        }
      } else if (passed) {
        let best: Spot | undefined;
        for (const spot of this.spots) {
          const gap = ahead(spot);
          if (gap > 30 && (best === undefined || gap < ahead(best))) best = spot;
        }
        if (best !== undefined && best !== current) {
          this.activeSpot = best;
          snap = true;
        }
      }
      const spot = this.activeSpot ?? (this.spots[0] as Spot);
      eye = spot.position.clone();
      look = pose.position.clone();
      const distance = eye.distanceTo(look);
      fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(11 / distance)), 7, 50);
    } else if (mode === 'orbit') {
      const a = this.time * 0.12;
      const reach = course.span * 0.46 + 90;
      eye = course.centre.clone().add(new THREE.Vector3(Math.cos(a) * reach, reach * 0.55, Math.sin(a) * reach));
      look = course.centre.clone().lerp(pose.position, 0.35);
      fov = 50;
    } else {
      const f = forward(this.camHeading);
      // The eye leans a little toward the inside of where the ship has drifted.
      const base = course.pose(now.distance, now.route, now.offset * 0.55, HOVER);
      // A tall screen sees less to either side, so the eye stands further back.
      const tall = this.camera.aspect < 1 ? 1 + (1 - this.camera.aspect) * 1.3 : 1;
      eye = base.position
        .clone()
        .addScaledVector(f, -CHASE_BACK * tall)
        .add(new THREE.Vector3(0, CHASE_UP * (0.6 + 0.4 * tall), 0));
      look = pose.position.clone().addScaledVector(f, CHASE_AHEAD).add(new THREE.Vector3(0, 1.2, 0));
      // Look along the climb, so a hill has a direction.
      look.y += Math.tan(pose.slope) * CHASE_AHEAD * 0.6;
      fov = 60 + (now.boosting ? 9 : 0) + Math.min(6, now.speed * 4);
      // The eye leans with the road, the same way the hull does: a banked bend
      // is one you are in, not one you are watching.
      roll = pose.bank * 0.45;
      if (mode !== this.lastMode) snap = true;
      // What is drawn over the bottom of the view covers the ship if the ship
      // is where the lens points. The picture is slid up by half of what is
      // covered — the lens is not tilted, so the horizon stays where it was.
      lift = (input.inset?.bottom ?? 0) * 0.5;
    }
    if (mode !== this.lastMode) snap = true;
    this.lastMode = mode;

    if (snap) {
      this.eye.copy(eye);
      this.look.copy(look);
      this.camera.fov = fov;
      this.settled = true;
    } else {
      const share = 1 - Math.exp(-film / (mode === 'chase' ? 0.07 : 0.2));
      this.eye.lerp(eye, mode === 'tv' ? 1 : share);
      this.look.lerp(look, 1 - Math.exp(-film / 0.09));
      this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-seconds / 0.25));
    }
    this.camera.position.copy(this.eye);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.look);
    if (roll !== 0) this.camera.rotateZ(roll);
    const { width, height } = this.size;
    if (lift > 0) this.camera.setViewOffset(width, height, 0, lift * height, width, height);
    else if (this.camera.view !== null) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private lastMode: 'chase' | 'tv' | 'orbit' | 'arena' | 'pack' = 'chase';

  private packEye: THREE.Vector3 | undefined;
  /**
   * How far in the arena camera is, as a share of all the way out: 1 is the
   * whole circuit. The caller draws ships smaller as it comes in, so a ship is
   * about the same size on screen wherever the camera is.
   */
  zoom = 1;

  /**
   * Where the camera would stand to frame every ship, looking the way `dir`
   * says: over the middle of them, and as close as still shows them all with
   * road to spare. Undefined when there is nobody to frame.
   */
  private packView(
    dir: THREE.Vector3,
    inset: { top: number; right: number; bottom: number; left: number },
    reach: number,
  ): THREE.Vector3 | undefined {
    const poses = this.actors.map((actor) => actor.pose?.position).filter((p) => p !== undefined);
    if (poses.length === 0) return undefined;
    const aspect = this.size.width / Math.max(1, this.size.height);
    const forward = dir.clone().negate();
    const across = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(across, forward).normalize();

    let a0 = Infinity;
    let a1 = -Infinity;
    let b0 = Infinity;
    let b1 = -Infinity;
    let near = Infinity;
    let far = -Infinity;
    for (const p of poses) {
      const a = p.dot(across);
      const b = p.dot(up);
      const c = p.dot(forward);
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      b0 = Math.min(b0, b);
      b1 = Math.max(b1, b);
      near = Math.min(near, c);
      far = Math.max(far, c);
    }
    const tanV = Math.tan((ARENA_FOV * Math.PI) / 360);
    const tanH = tanV * aspect;
    // The part of the view the screen's furniture leaves free, in the camera's own units.
    const freeW = 1 - inset.left - inset.right;
    const freeH = 1 - inset.top - inset.bottom;
    const halfA = (a1 - a0) / 2 + PACK_MARGIN;
    const halfB = (b1 - b0) / 2 + PACK_MARGIN * 0.7;
    // Far enough that the widest pair of ships is inside the free part of the view.
    const depth = Math.max(halfA / (tanH * freeW), halfB / (tanV * freeH)) + (far - near) / 2;
    const distance = Math.min(reach, Math.max(reach * PACK_CLOSEST, depth));
    // All the way out is the whole circuit, and that view is already worked out.
    if (distance >= reach * 0.96) return undefined;

    // Over the middle of them, shifted so that middle sits in the middle of what is free.
    const shiftX = (inset.left - inset.right) * tanH * distance;
    const shiftY = (inset.bottom - inset.top) * tanV * distance;
    const mid = (near + far) / 2;
    return new THREE.Vector3()
      .addScaledVector(across, (a0 + a1) / 2 - shiftX)
      .addScaledVector(up, (b0 + b1) / 2 - shiftY)
      .addScaledVector(forward, mid - distance);
  }

  /**
   * The film has been moved, not played: the next frame is somewhere else, and
   * the camera should simply be there rather than fly across to it.
   */
  jump(): void {
    this.packEye = undefined;
    this.settled = false;
  }

  private arena: { key: string; eye: THREE.Vector3; look: THREE.Vector3 } | undefined;

  /**
   * Where the arena camera stands: high, on a long lens, turned so the long
   * side of the circuit lies along the long side of the screen, and exactly
   * far enough back that the whole loop fits in the part of the view the
   * screen's furniture leaves free. Worked out once per circuit and size.
   */
  private arenaView(
    course: Course,
    inset: { top: number; right: number; bottom: number; left: number },
  ): { eye: THREE.Vector3; look: THREE.Vector3 } {
    const { width, height } = this.size;
    const key = `${course.track.name}|${width}x${height}|${inset.top},${inset.right},${inset.bottom},${inset.left}`;
    if (this.arena?.key === key) return this.arena;

    const { min, max } = course.track.bounds;
    const pad = 16;
    const points: THREE.Vector3[] = [];
    for (const x of [min.x - pad, max.x + pad]) {
      for (const y of [min.y - pad, max.y + pad]) {
        for (const h of [0, 9]) points.push(new THREE.Vector3(x, h, -y));
      }
    }
    const aspect = width / Math.max(1, height);
    const lyingWide = max.x - min.x >= max.y - min.y;
    // Looking along the circuit's long side when the screen is tall, across it when wide.
    const alongX = (aspect < 1) === lyingWide;
    const pitch = aspect < 1 ? ARENA_PITCH_TALL : ARENA_PITCH_WIDE;
    const dir = alongX
      ? new THREE.Vector3(-Math.cos(pitch), Math.sin(pitch), 0)
      : new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));

    const probe = new THREE.PerspectiveCamera(ARENA_FOV, aspect, 1, 20000);
    const look = new THREE.Vector3((min.x + max.x) / 2, 0, -(min.y + max.y) / 2);
    const left = -1 + 2 * inset.left;
    const right = 1 - 2 * inset.right;
    const top = 1 - 2 * inset.top;
    const bottom = -1 + 2 * inset.bottom;

    const box = (distance: number): { x0: number; x1: number; y0: number; y1: number } => {
      probe.position.copy(look).addScaledVector(dir, distance);
      probe.lookAt(look);
      probe.updateMatrixWorld(true);
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const point of points) {
        const p = point.clone().project(probe);
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      return { x0, x1, y0, y1 };
    };

    let distance = 600;
    const half = Math.tan((ARENA_FOV * Math.PI) / 360);
    for (let round = 0; round < 6; round += 1) {
      // Back until it fits...
      let near = 20;
      let far = 8000;
      for (let i = 0; i < 28; i += 1) {
        const mid = (near + far) / 2;
        const b = box(mid);
        if (b.x1 - b.x0 <= right - left && b.y1 - b.y0 <= top - bottom) far = mid;
        else near = mid;
      }
      distance = far;
      // ...then sideways until it is in the middle of what is free.
      const b = box(distance);
      const offX = (b.x0 + b.x1) / 2 - (left + right) / 2;
      const offY = (b.y0 + b.y1) / 2 - (bottom + top) / 2;
      const across = new THREE.Vector3(1, 0, 0).applyQuaternion(probe.quaternion);
      const away = new THREE.Vector3(0, 0, -1).applyQuaternion(probe.quaternion);
      away.y = 0;
      away.normalize();
      look
        .addScaledVector(across, offX * half * distance * aspect)
        .addScaledVector(away, (offY * half * distance) / Math.sin(pitch));
    }
    const eye = look.clone().addScaledVector(dir, distance);
    this.arena = { key, eye, look: look.clone() };
    return this.arena;
  }

  // -------------------------------------------------------------------------
  // For the layer of the screen that is not WebGL
  // -------------------------------------------------------------------------

  /**
   * Where a ship (or a point on it) is on screen, in CSS pixels — which is how
   * a label gets tethered to the part it is naming.
   */
  screenOf(
    ship: number,
    local?: THREE.Vector3,
    studio = false,
  ): { x: number; y: number; visible: boolean; depth: number } {
    const actor = studio ? this.studioActor : this.actors[ship];
    if (actor === undefined) return { x: 0, y: 0, visible: false, depth: 0 };
    actor.holder.updateWorldMatrix(true, false);
    const world = actor.holder.localToWorld((local ?? new THREE.Vector3()).clone());
    const depth = world.distanceTo(this.camera.position);
    const p = world.project(this.camera);
    return {
      x: (p.x * 0.5 + 0.5) * this.size.width,
      y: (-p.y * 0.5 + 0.5) * this.size.height,
      visible: p.z < 1 && p.z > -1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1,
      depth,
    };
  }

  /**
   * Where a ship's tag goes: over the middle of the ship, and `clear` pixels
   * above that is the top of the ship as it is drawn — so a tag can ride above
   * a ship instead of on it, however big the ship is on screen.
   */
  tagOf(ship: number): { x: number; y: number; visible: boolean; clear: number } {
    const actor = this.actors[ship];
    if (actor === undefined) return { x: 0, y: 0, visible: false, clear: 0 };
    const at = this.screenOf(ship);
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const pixels = (actor.model.radius * actor.holder.scale.x * this.size.height) / (2 * Math.max(1, at.depth) * tan);
    return { x: at.x, y: at.y, visible: at.visible, clear: pixels * 0.8 };
  }

  /** Where a point on the road is on screen: for a label that belongs to the track. */
  screenAt(
    distance: number,
    offset = 0,
    hover = 0,
    route = 0,
  ): { x: number; y: number; visible: boolean } {
    if (this.course === undefined) return { x: 0, y: 0, visible: false };
    const p = this.course.pose(distance, route, offset, hover).position.project(this.camera);
    return {
      x: (p.x * 0.5 + 0.5) * this.size.width,
      y: (-p.y * 0.5 + 0.5) * this.size.height,
      visible: p.z < 1 && p.z > -1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1,
    };
  }

  /** What is bolted to a ship, and where. */
  mountedOn(ship: number, studio = false): readonly Mounted[] {
    return (studio ? this.studioActor : this.actors[ship])?.model.mounted ?? [];
  }

  /** What the last frame cost, for a script that wants to know. */
  stats(): { calls: number; triangles: number; quality: Quality } {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      quality: this.quality,
    };
  }
}
