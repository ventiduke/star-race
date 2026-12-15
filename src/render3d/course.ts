// The course: a ribbon of light hung in space, and the gates it runs through.
//
// The style guide is blunt about it — no asphalt, no guardrails, no ground.
// The golden path is a translucent ribbon, its two edges are the rails a ship
// is thrown across, and a checkpoint is a hexagonal gate big enough to give the
// eye something to judge speed against.
//
// Everything here is read off the same `Track` the simulation flew, through
// the same `heightOn` the old camera used, so the 3D view cannot disagree with
// the race about where a road is. Banking is the one thing added, and it is a
// drawing: the ribbon leans into a bend because a flat ribbon through a
// hairpin reads as a diagram rather than a road.

import * as THREE from 'three';
import {
  alongOf,
  bandIn,
  navFor,
  placeSmooth,
  routeOf,
  sectorOf,
  type Properties,
  type Route,
  type Sector,
  type Track,
} from '../sim/track';
import { PATH_HALF_WIDTH, TRACK_HALF_WIDTH } from '../sim/tuning';
import { heightOn, reliefOf, type Relief } from '../render/height';
import { INK, Kit, box, polygonRing, scatter, hashOf, shipMaterials, textTexture } from './kit';

/** How far a ribbon leans into a bend, and the most it ever leans. */
const BANK_GAIN = 14;
const BANK_MOST = 0.42;
/** How many samples either side the lean is smoothed over, so it eases in. */
const BANK_SMOOTH = 9;

/** How solid hung lettering is at reading distance. */
const SIGN_OPACITY = 0.9;
/** How many of its own widths away a sign is fully there; under half that it is gone. */
const SIGN_FADE = 2.6;

/** How many times its colour a lane light gives off: over 1, so it glows where there is a glow pass. */
const MOTE_GLOW = 2.2;

/** How big a gate is: comfortably wider than the corridor a ship can be thrown across. */
const GATE_RADIUS = 30;

/** Where something is in the 3D world, and which way the road under it faces. */
export interface Pose {
  readonly position: THREE.Vector3;
  /** Heading on the plane, radians anticlockwise, as the simulation has it. */
  readonly heading: number;
  /** Lean of the road here: positive drops the left edge. */
  readonly bank: number;
  /** Climb of the road here, as an angle. */
  readonly slope: number;
}

/** What the player may see of each road: plainly, as a hint, or not at all. */
/** How a circuit's road is drawn, where that is not the classic game's way. */
export interface RoadOptions {
  readonly halfWidth?: number;
  readonly corridor?: boolean;
  readonly glow?: number;
  /**
   * What the sign over a stretch says. A ruleset that means something else by
   * a stretch than the classic game does says so here.
   */
  readonly signs?: (properties: Properties) => { text: string; colour: number } | undefined;
  /**
   * How far beyond the edge of the road a debris field's rock is scattered.
   * Wide, for a circuit with nothing beside it; narrow where there is another
   * road there.
   */
  readonly debrisSpread?: number;
  /**
   * How many lanes are marked across the road, with a line between each pair.
   * None, if not said: an ordinary road has only its middle marked.
   */
  readonly lanes?: number;
  /**
   * Which sectors get a gate standing over where they start. All of them, if
   * not said: a circuit cut into many small sectors says which cuts matter.
   */
  readonly gates?: readonly number[];
  /** What a gate other than the line's is called. `SECTOR n`, if not said. */
  readonly gateText?: (sector: number) => string | undefined;
  /**
   * Where this circuit is: the name of a sky in `sky.ts`. The track's own
   * name, if not said — which is right for a game with a track for every
   * place, and wrong for one that flies the same ring in four of them.
   */
  readonly venue?: string;
  /**
   * The colour a kind of space tints its road, where that is not the classic
   * game's: `shadow` there is a dark stretch, and meant to be hard to see.
   */
  readonly tints?: Readonly<Record<string, number>>;
  /**
   * Whether something beside a stretch is pulling at it. One that is, is
   * drawn with its lines sliding across the road toward the inside of the
   * bend it is on, which is where that thing stands.
   */
  readonly pulls?: (properties: Properties) => boolean;
}

export interface RouteSight {
  readonly planned: readonly number[];
  readonly nav: number;
}

const ENV_TINT: Record<string, THREE.Color> = {
  open: new THREE.Color(INK.cyan),
  nebula: new THREE.Color(0xa06bff),
  debris: new THREE.Color(0xff8a4a),
  shadow: new THREE.Color(0x24345e),
};

const RIBBON_VERTEX = /* glsl */ `
  attribute vec3 aTint;
  attribute vec3 aPay;
  attribute float aMark;
  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vPay;
  varying float vMark;
  varying float vDist;
  void main() {
    vUv = uv;
    vTint = aTint;
    vPay = aPay;
    vMark = aMark;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vDist = distance(world.xyz, cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uBright;
  uniform float uFlow;
  uniform float uCorridor;
  uniform float uLanes;
  uniform float uPaid;
  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vPay;
  varying float vMark;
  varying float vDist;

  float line(float at, float width) {
    return 1.0 - smoothstep(0.0, width, abs(at));
  }

  void main() {
    float ax = abs(vUv.x);
    float fade = mix(1.0, 0.22, smoothstep(260.0, 1500.0, vDist));
    vec3 colour = vTint;
    float alpha;

    if (uCorridor > 0.5) {
      // Off the path: a field barely there, so being out in it is legible.
      float hatch = line(fract((vUv.y + vUv.x * 26.0) / 14.0) - 0.5, 0.035);
      float wall = smoothstep(0.93, 1.0, ax);
      alpha = (0.0015 + hatch * 0.006 + wall * 0.07) * smoothstep(0.34, 0.4, ax);
      fade *= 1.0 - smoothstep(180.0, 520.0, vDist);
    } else {
      float rail = smoothstep(0.9, 0.95, ax) * (1.0 - smoothstep(0.985, 1.0, ax));
      float tick = 0.7 + 0.3 * step(0.5, fract(vUv.y / 6.0));
      float centre = line(ax, 0.022) * step(0.45, fract(vUv.y / 10.0));
      float lanes = line(ax - 0.5, 0.012) * 0.1;
      // A road marked into lanes: a line between each pair, and none down the middle that is not one of them.
      if (uLanes > 1.5) {
        float across = (vUv.x * 0.5 + 0.5) * uLanes;
        lanes = line(fract(across + 0.5) - 0.5, 0.06) * 0.55 * step(0.35, fract(vUv.y / 9.0));
        lanes *= step(0.5, across) * step(across, uLanes - 0.5);
        centre = 0.0;
      }
      float rung = line(fract(vUv.y / 18.0) - 0.5, 0.008) * 0.07;
      // Pulses running up the road the way the race goes: on the line you planned.
      float run = fract(vUv.y / 34.0 - uTime * 0.9);
      float chevron = smoothstep(0.0, 0.05, run) * (1.0 - smoothstep(0.05, 0.4, run));
      float flow = chevron * (1.0 - ax) * 0.045 * uFlow;
      float body = 0.008 + 0.022 * ax * ax;

      // A stretch that bites is hatched; one that pays shimmers.
      if (vMark > 0.5 && vMark < 1.5) {
        float hatch = step(0.5, fract((vUv.y + vUv.x * 9.0) / 5.0));
        body += hatch * 0.035 * smoothstep(0.6, 0.9, ax);
        colour = mix(colour, vec3(1.0, 0.42, 0.16), 0.55);
      } else if (vMark > 1.5 && vMark < 2.5) {
        // In the colour of what it pays, and more of it, where a ruleset has
        // lanes that pay different things: a dock and a salvage lane are not the same lane.
        float glint = 0.5 + 0.5 * sin(vUv.y * 0.9 + uTime * 3.0);
        rail *= 0.7 + 0.6 * glint;
        body += 0.012 * uPaid;
        colour = mix(colour, vPay, 0.6 + 0.15 * uPaid);
      } else if (vMark > 2.5) {
        // Something beside the road is pulling: its lines slide across, toward it.
        float toward = vMark > 3.5 ? -1.0 : 1.0;
        float slide = line(fract(vUv.x * toward * 2.5 - uTime * 0.45) - 0.5, 0.07);
        body += slide * 0.05 * (1.0 - ax * ax) + 0.01;
        rail *= 0.8 + 0.4 * sin(uTime * 2.0 + vUv.y * 0.2);
      }

      alpha = body + rail * 0.62 * tick + centre * 0.4 + lanes + rung + flow;
      // A rail is the colour of its stretch: lifted a little toward white, never to it.
      colour = mix(colour, vec3(1.0), rail * 0.14 + centre * 0.3);
    }
    gl_FragColor = vec4(colour * alpha * fade * uBright, 1.0);
    // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface Road {
  readonly sector: number;
  readonly route: number;
  readonly material: THREE.ShaderMaterial;
  readonly meshes: readonly THREE.Mesh[];
}

const toWorld = (x: number, y: number, height: number): THREE.Vector3 =>
  new THREE.Vector3(x, height, -y);

/** The road's left, in the 3D world, for a heading on the plane. */
const leftOf = (heading: number): THREE.Vector3 =>
  new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading));

export class Course {
  readonly group = new THREE.Group();
  readonly relief: Relief;
  /** Where the track sits, so the sky and the cameras can frame it. */
  readonly centre: THREE.Vector3;
  readonly span: number;

  private readonly roads: Road[] = [];
  private readonly banks = new Map<string, readonly number[]>();
  private readonly mainBank: number[];
  private readonly signs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  /** Half the width of the road as drawn. */
  readonly halfWidth: number;
  private readonly corridor: boolean;
  /** How much brighter than usual the road is drawn: for a camera that stands a long way off. */
  private readonly glow: number;

  private readonly wording: (properties: Properties) => { text: string; colour: number } | undefined;
  /**
   * Whether the signs are a ruleset's own. One that has them has lanes that
   * pay different things, each drawn in its sign's colour; the classic game
   * has one kind of pocket, and it is the green it always was.
   */
  private readonly ownSigns: boolean;
  private readonly debrisSpread: number;
  private readonly lanes: number;
  private readonly gated: readonly number[] | undefined;
  private readonly gateText: ((sector: number) => string | undefined) | undefined;
  private readonly tints: Readonly<Record<string, number>>;
  private readonly pulls: ((properties: Properties) => boolean) | undefined;

  constructor(
    readonly track: Track,
    /**
     * How the road is drawn, where that is not the classic game's way: a
     * wider ribbon, and no corridor beside it for a ruleset that has none.
     */
    options: RoadOptions = {},
  ) {
    this.wording = options.signs ?? Course.wordsFor;
    this.ownSigns = options.signs !== undefined;
    this.debrisSpread = options.debrisSpread ?? 46;
    this.lanes = options.lanes ?? 0;
    this.gated = options.gates;
    this.gateText = options.gateText;
    this.tints = options.tints ?? {};
    this.pulls = options.pulls;
    this.halfWidth = options.halfWidth ?? PATH_HALF_WIDTH;
    this.corridor = options.corridor ?? true;
    this.glow = options.glow ?? 1;
    this.relief = reliefOf(track);
    const { min, max } = track.bounds;
    this.centre = toWorld((min.x + max.x) / 2, (min.y + max.y) / 2, 0);
    this.span = Math.max(max.x - min.x, max.y - min.y);

    this.mainBank = this.bankOfMain();
    track.sectors.forEach((sector) => {
      sector.routes.forEach((route, index) => {
        this.banks.set(`${sector.index}:${index}`, this.bankOfRoute(sector, route, index));
      });
    });

    track.sectors.forEach((sector) => {
      sector.routes.forEach((route, index) => this.buildRoad(sector, route, index));
    });
    this.buildGates();
    this.buildDressing();
  }

  // -------------------------------------------------------------------------
  // Where things are
  // -------------------------------------------------------------------------

  /**
   * Raw lean for a bend: tighter leans further, and never past the limit. A
   * road wider than the bend is tight does not lean at all: its inside edge
   * is already at the middle of the bend, and leaning a plank that wide
   * stands one side of it on end.
   */
  private leanFor(radius: number, turn: number): number {
    if (radius <= 0 || turn === 0 || this.halfWidth > radius * 0.9) return 0;
    return turn * Math.min(BANK_MOST, BANK_GAIN / radius);
  }

  /** The golden path's lean, smoothed right round the lap so no seam shows. */
  private bankOfMain(): number[] {
    const samples = this.track.samples;
    const raw = samples.map((s) => this.leanFor(s.radius, s.turn));
    const count = raw.length;
    return raw.map((_, i) => {
      let sum = 0;
      for (let k = -BANK_SMOOTH; k <= BANK_SMOOTH; k += 1) {
        sum += raw[(((i + k) % count) + count) % count] as number;
      }
      return sum / (BANK_SMOOTH * 2 + 1);
    });
  }

  private mainBankAt(distance: number): number {
    const length = this.track.length;
    const wrapped = ((distance % length) + length) % length;
    const exact = (wrapped / length) * this.mainBank.length;
    const low = Math.floor(exact) % this.mainBank.length;
    const high = (low + 1) % this.mainBank.length;
    const t = exact - Math.floor(exact);
    return (this.mainBank[low] as number) * (1 - t) + (this.mainBank[high] as number) * t;
  }

  /**
   * A route's lean at each of its samples. The golden path reads the lap-wide
   * profile; a split smooths its own and is eased onto the golden path's at
   * both checkpoints, because that is where a ship changes road.
   */
  private bankOfRoute(sector: Sector, route: Route, index: number): readonly number[] {
    const span = sector.end - sector.start;
    if (index === 0) {
      return route.cum.map((along) =>
        this.mainBankAt(sector.start + (route.length <= 0 ? 0 : (along / route.length) * span)),
      );
    }
    const raw = route.samples.map((s) => this.leanFor(s.radius, s.turn));
    const smooth = raw.map((_, i) => {
      let sum = 0;
      let n = 0;
      for (let k = -BANK_SMOOTH; k <= BANK_SMOOTH; k += 1) {
        const v = raw[i + k];
        if (v !== undefined) {
          sum += v;
          n += 1;
        }
      }
      return n === 0 ? 0 : sum / n;
    });
    const taper = 40;
    const atStart = this.mainBankAt(sector.start);
    const atEnd = this.mainBankAt(sector.end - 1e-6);
    return smooth.map((value, i) => {
      const along = route.cum[i] as number;
      const a = Math.min(1, along / taper);
      const b = Math.min(1, (route.length - along) / taper);
      return (value * a + atStart * (1 - a)) * b + atEnd * (1 - b);
    });
  }

  private bankOn(sector: number, route: number, line: Route, along: number): number {
    const table = this.banks.get(`${sector}:${route}`);
    if (table === undefined || table.length === 0) return 0;
    const cum = line.cum;
    let low = 0;
    let high = cum.length - 1;
    if (along <= 0) return table[0] as number;
    if (along >= (cum[high] as number)) return table[high] as number;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if ((cum[mid] as number) <= along) low = mid;
      else high = mid - 1;
    }
    const next = Math.min(low + 1, table.length - 1);
    const gap = (cum[next] as number) - (cum[low] as number);
    const t = gap <= 0 ? 0 : (along - (cum[low] as number)) / gap;
    return (table[low] as number) * (1 - t) + (table[next] as number) * t;
  }

  /**
   * Where a ship is. The same three numbers the film holds — how far round,
   * which way through the sector, how far off the line — plus how high above
   * the road to float.
   */
  pose(distance: number, routeIndex: number, offset = 0, hover = 0): Pose {
    const track = this.track;
    const sector = sectorOf(track, distance);
    const route = routeOf(sector, routeIndex);
    const index = sector.routes.indexOf(route);
    const along = alongOf(track, sector, route, distance);
    const at = placeSmooth(track, distance, index);
    const height = heightOn(this.relief, sector.index, index, along);
    const bank = this.bankOn(sector.index, index, route, along);
    const ahead = heightOn(this.relief, sector.index, index, Math.min(route.length, along + 3));
    const behind = heightOn(this.relief, sector.index, index, Math.max(0, along - 3));
    const left = leftOf(at.heading);
    const position = toWorld(at.pos.x, at.pos.y, height)
      .addScaledVector(left, offset * Math.cos(bank))
      .add(new THREE.Vector3(0, -offset * Math.sin(bank) + hover, 0));
    return { position, heading: at.heading, bank, slope: Math.atan2(ahead - behind, 6) };
  }

  // -------------------------------------------------------------------------
  // The ribbon
  // -------------------------------------------------------------------------

  private buildRoad(sector: Sector, route: Route, index: number): void {
    const material = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERTEX,
      fragmentShader: RIBBON_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uBright: { value: 1 },
        uFlow: { value: 0 },
        uCorridor: { value: 0 },
        uLanes: { value: this.lanes },
        uPaid: { value: this.ownSigns ? 1 : 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const corridor = material.clone();
    (corridor.uniforms.uCorridor as { value: number }).value = 1;
    // The two share a clock and a brightness, so one write moves both.
    corridor.uniforms.uTime = material.uniforms.uTime as THREE.IUniform;
    corridor.uniforms.uBright = material.uniforms.uBright as THREE.IUniform;

    const strip = (halfWidth: number): THREE.BufferGeometry => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const tints: number[] = [];
      const pays: number[] = [];
      const marks: number[] = [];
      const indices: number[] = [];
      const bank = this.banks.get(`${sector.index}:${index}`) ?? [];
      // The last place each edge was let go forward to. Round a bend tighter
      // than the road is wide, the inside edge of a road drawn by stepping
      // sideways from its middle runs backwards and the ribbon folds through
      // itself; held where it was until the road has come round, it is a fan.
      const kept: (THREE.Vector3 | undefined)[] = [undefined, undefined];
      const paid = new THREE.Color();
      // Which way a stretch that is pulled is pulled: toward the inside of the
      // bend it is on, added up along it. 3 is to the left and 4 to the right.
      let turned = 0;
      route.samples.forEach((sample, i) => {
        const properties = bandIn(route.bands, route.cum[i] as number)?.properties;
        if (properties !== undefined && this.pulls?.(properties) === true) turned += sample.turn;
      });
      const pulled = turned < 0 ? 4 : 3;
      route.samples.forEach((sample, i) => {
        const along = route.cum[i] as number;
        const height = heightOn(this.relief, sector.index, index, along);
        const lean = bank[i] ?? 0;
        const left = leftOf(sample.heading);
        const centre = toWorld(sample.pos.x, sample.pos.y, height);
        const properties = bandIn(route.bands, along)?.properties;
        const environment = properties?.environment ?? 'open';
        const said = this.tints[environment];
        const tint = said !== undefined ? new THREE.Color(said) : (ENV_TINT[environment] ?? ENV_TINT.open);
        const paying = (properties?.pocket ?? 0) > 0;
        const mark =
          (properties?.hazard ?? 0) > 0 ? 1 : paying ? 2 : properties !== undefined && this.pulls?.(properties) === true ? pulled : 0;
        // What it pays is said in the colour its sign is written in.
        if (this.ownSigns && paying && properties !== undefined) paid.setHex(this.wording(properties)?.colour ?? INK.green);
        else paid.setRGB(0.43, 0.91, 0.66);
        const forward = new THREE.Vector3(Math.cos(sample.heading), 0, -Math.sin(sample.heading));
        [1, -1].forEach((side, which) => {
          const out = side * halfWidth;
          let p = centre
            .clone()
            .addScaledVector(left, out * Math.cos(lean))
            .add(new THREE.Vector3(0, -out * Math.sin(lean), 0));
          const last = kept[which];
          if (last !== undefined && p.clone().sub(last).dot(forward) < 0) p = new THREE.Vector3(last.x, p.y, last.z);
          kept[which] = p;
          positions.push(p.x, p.y, p.z);
          uvs.push(side, along);
          tints.push((tint as THREE.Color).r, (tint as THREE.Color).g, (tint as THREE.Color).b);
          pays.push(paid.r, paid.g, paid.b);
          marks.push(mark);
        });
        if (i > 0) {
          const a = (i - 1) * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('aTint', new THREE.Float32BufferAttribute(tints, 3));
      geometry.setAttribute('aPay', new THREE.Float32BufferAttribute(pays, 3));
      geometry.setAttribute('aMark', new THREE.Float32BufferAttribute(marks, 1));
      geometry.setIndex(indices);
      this.disposables.push(geometry);
      return geometry;
    };

    const path = new THREE.Mesh(strip(this.halfWidth), material);
    const field = new THREE.Mesh(strip(Math.max(TRACK_HALF_WIDTH, this.halfWidth * 1.5)), corridor);
    field.visible = this.corridor;
    for (const mesh of [path, field]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
    }
    this.disposables.push(material, corridor);
    this.roads.push({ sector: sector.index, route: index, material, meshes: [path, field] });
  }

  /**
   * Draw each road as the player is allowed to know it: the line they planned
   * runs with light, a road they could have planned is plain, one a grade past
   * their navigation is a hint, and anything darker is not there at all.
   */
  setSight(sight: RouteSight): void {
    for (const road of this.roads) {
      const sector = this.track.sectors[road.sector] as Sector;
      const route = sector.routes[road.route] as Route;
      const planned = (sight.planned[road.sector] ?? 0) === road.route;
      const needs = navFor(route.grade);
      let bright: number;
      if (road.route === 0 || needs <= sight.nav) bright = planned ? 1 : 0.5;
      else if (needs <= sight.nav + 1) bright = 0.14;
      else bright = 0;
      (road.material.uniforms.uBright as { value: number }).value = bright * this.glow;
      (road.material.uniforms.uFlow as { value: number }).value = planned ? 1 : 0;
      road.meshes.forEach((mesh, i) => {
        // The second mesh is the corridor, which some circuits do not have.
        mesh.visible = bright > 0 && (i === 0 || this.corridor);
      });
    }
  }

  // -------------------------------------------------------------------------
  // Gates
  // -------------------------------------------------------------------------

  private buildGates(): void {
    const materials = shipMaterials();
    this.disposables.push(...Object.values(materials));
    const sectors = this.track.sectors;

    sectors.forEach((sector, i) => {
      if (this.gated !== undefined && !this.gated.includes(i)) return;
      const at = this.pose(sector.start + 0.01, 0);
      const first = i === 0;
      const kit = new Kit();
      const base = Math.max(GATE_RADIUS, this.halfWidth * 1.7);
      const radius = first ? base * 1.12 : base;
      polygonRing(kit, 'gunmetal', radius, 6, 3.2, first ? 5 : 3.4, Math.PI / 6);
      polygonRing(kit, 'glowCyan', radius - 1.9, 6, 0.45, 0.6, Math.PI / 6);
      polygonRing(kit, 'dark', radius + 1.9, 6, 0.6, first ? 6 : 4.2, Math.PI / 6);
      // A block on every corner, because a hexagon of bare struts reads as wire.
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2;
        const r = radius / Math.cos(Math.PI / 6);
        kit.add(
          box(first ? 6.5 : 4.6, 5.2, 5.2),
          'gunmetal',
          [0, Math.cos(a) * r, Math.sin(a) * r],
          [a, 0, 0],
        );
        kit.add(
          box(first ? 6.7 : 4.8, 1.1, 1.6),
          k % 2 === 0 ? 'glowCyan' : 'titanium',
          [0, Math.cos(a) * (r - 2.2), Math.sin(a) * (r - 2.2)],
          [a, 0, 0],
        );
      }
      if (first) {
        // The line itself gets a second, inner ring: the one gate that matters most.
        polygonRing(kit, 'glowAmber', radius - 4.2, 6, 0.3, 0.5, Math.PI / 6);
      }
      const gate = kit.finish(materials);
      gate.position.copy(at.position);
      gate.rotation.set(0, at.heading, 0);
      gate.traverse((child) => {
        if (child instanceof THREE.Mesh) this.disposables.push(child.geometry);
      });
      this.group.add(gate);

      // What the gate is called, facing whoever is arriving.
      const text = first ? 'START / FINISH' : (this.gateText?.(i) ?? `SECTOR ${i + 1}`);
      const sign = this.sign(text, first ? 30 : 20, first ? INK.amber : INK.cyan);
      sign.position.copy(at.position).add(new THREE.Vector3(0, radius * 0.62, 0));
      sign.rotation.set(0, at.heading - Math.PI / 2, 0);
      this.group.add(sign);
    });
  }

  /** Holographic lettering hung in space. */
  private sign(
    text: string,
    width: number,
    colour: number,
  ): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const texture = textTexture(text, { width: 1024, height: 128, italic: false });
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: colour,
      transparent: true,
      opacity: SIGN_OPACITY,
      depthWrite: false,
      // One-sided: lettering read from behind is lettering read backwards.
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    const geometry = new THREE.PlaneGeometry(width, width / 8);
    this.disposables.push(texture, material, geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 3;
    this.signs.push(mesh);
    return mesh;
  }

  // -------------------------------------------------------------------------
  // What a stretch of road is like, stood up where a ship can see it coming
  // -------------------------------------------------------------------------

  private static wordsFor(properties: Properties): { text: string; colour: number } | undefined {
    const parts: string[] = [];
    let colour: number = INK.cyan;
    const environment = properties.environment ?? 'open';
    if (environment === 'nebula') {
      parts.push('NEBULA · LOW GRIP');
      colour = 0xb48cff;
    } else if (environment === 'debris') {
      parts.push('DEBRIS · HULL DAMAGE');
      colour = 0xff965a;
    } else if (environment === 'shadow') {
      parts.push('SHADOW · BLIND BENDS');
      colour = 0x7d92d6;
    }
    if ((properties.hazard ?? 0) > 0) {
      parts.push('HAZARD');
      colour = 0xff783c;
    }
    if ((properties.pocket ?? 0) > 0) {
      parts.push(`SALVAGE +${properties.pocket}`);
      if (parts.length === 1) colour = INK.green;
    }
    return parts.length === 0 ? undefined : { text: parts.join('  ·  '), colour };
  }

  private buildDressing(): void {
    const random = scatter(hashOf(this.track.name));
    const puff = puffTexture();
    this.disposables.push(puff);

    const rocks: THREE.Matrix4[] = [];
    const motes: THREE.Matrix4[] = [];
    const moteColours: number[] = [];

    this.track.sectors.forEach((sector) => {
      sector.routes.forEach((route, index) => {
        for (const band of route.bands) {
          const words = this.wording(band.properties);
          const canonical = (along: number): number =>
            sector.start +
            (route.length <= 0 ? 0 : (along / route.length) * (sector.end - sector.start));
          if (words !== undefined) {
            const at = this.pose(canonical(band.start + 2), index, 0, 15);
            const sign = this.sign(words.text, Math.min(46, 8 + words.text.length * 1.5), words.colour);
            sign.position.copy(at.position);
            sign.rotation.set(0, at.heading - Math.PI / 2, 0);
            this.group.add(sign);
          }
          const environment = band.properties.environment ?? 'open';
          const length = band.end - band.start;

          if (environment === 'nebula') {
            const material = new THREE.SpriteMaterial({
              map: puff,
              color: 0x7a4cff,
              transparent: true,
              opacity: 0.11,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            });
            this.disposables.push(material);
            for (let along = band.start; along < band.end; along += 16) {
              const at = this.pose(canonical(along), index, (random() - 0.5) * 70, random() * 16 - 3);
              const sprite = new THREE.Sprite(material);
              sprite.position.copy(at.position);
              sprite.scale.setScalar(38 + random() * 46);
              sprite.renderOrder = 1;
              this.group.add(sprite);
            }
          }
          if (environment === 'debris') {
            for (let n = 0; n < length / 3.5; n += 1) {
              const along = band.start + random() * length;
              const side = random() < 0.5 ? -1 : 1;
              const out = side * (this.halfWidth + 2 + random() * random() * this.debrisSpread);
              const at = this.pose(canonical(along), index, out, (random() - 0.5) * 16);
              const size = 0.6 + random() * random() * 4.2;
              rocks.push(
                new THREE.Matrix4().compose(
                  at.position,
                  new THREE.Quaternion().setFromEuler(
                    new THREE.Euler(random() * 6, random() * 6, random() * 6),
                  ),
                  new THREE.Vector3(size, size * (0.6 + random() * 0.6), size),
                ),
              );
            }
          }
          if ((band.properties.pocket ?? 0) > 0) {
            for (let along = band.start + 6; along < band.end; along += 14) {
              for (const side of [-1, 1]) {
                const at = this.pose(canonical(along), index, side * (this.halfWidth - 2.5), 2.6);
                motes.push(
                  new THREE.Matrix4().compose(
                    at.position,
                    new THREE.Quaternion(),
                    new THREE.Vector3(0.5, 0.8, 0.5),
                  ),
                );
                moteColours.push(this.ownSigns ? (words?.colour ?? INK.green) : INK.green);
              }
            }
          }
        }
      });
    });

    if (rocks.length > 0) {
      const geometry = new THREE.IcosahedronGeometry(1, 0);
      const material = new THREE.MeshStandardMaterial({
        color: 0x4a4038,
        roughness: 0.95,
        metalness: 0.05,
        flatShading: true,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, rocks.length);
      rocks.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.frustumCulled = false;
      this.disposables.push(geometry, material);
      this.group.add(mesh);
    }
    if (motes.length > 0) {
      const geometry = new THREE.OctahedronGeometry(1, 0);
      // Unlit, each in the colour of the lane it marks, and bright enough to glow.
      const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.InstancedMesh(geometry, material, motes.length);
      const colour = new THREE.Color();
      motes.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, colour.setHex(moteColours[i] ?? INK.green).multiplyScalar(MOTE_GLOW));
      });
      mesh.frustumCulled = false;
      this.disposables.push(geometry, material);
      this.group.add(mesh);
    }
  }

  update(time: number, eye?: THREE.Vector3): void {
    for (const road of this.roads) {
      (road.material.uniforms.uTime as { value: number }).value = time;
    }
    if (eye === undefined) return;
    // A sign is for reading on the way in. One the camera is about to fly
    // through is a wall of glowing letters across the whole picture, so it
    // thins out as the eye closes on it and is gone before it arrives.
    for (const sign of this.signs) {
      const reach = sign.geometry.parameters.width * SIGN_FADE;
      const near = THREE.MathUtils.smoothstep(sign.position.distanceTo(eye), reach * 0.45, reach);
      sign.material.opacity = SIGN_OPACITY * near;
      sign.visible = near > 0.01;
    }
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
    this.group.removeFromParent();
  }
}

let puffCache: THREE.CanvasTexture | undefined;

/** A soft round blob: nebula, glow, flash. Shared, so it is made once. */
export function puffTexture(): THREE.CanvasTexture {
  if (puffCache !== undefined) return puffCache;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  puffCache = new THREE.CanvasTexture(canvas);
  // Never disposed with a course: the next track wants it too.
  puffCache.dispose = () => undefined;
  return puffCache;
}
