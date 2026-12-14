// What a ship gives off: exhaust, a wake, sparks, a shield, a shot.
//
// This is the layer that makes a build legible while it is flying. A boost is
// an amber plume twice the length of a cruise. A lift is the plume going out.
// A shield is a shell that flares when something lands on it and is simply not
// there once it has been spent. A damaged part throws sparks from where that
// part is bolted on. None of it is decoration: each one is a number from the
// film, drawn where the player is already looking.

import * as THREE from 'three';
import { INK } from './kit';
import { puffTexture } from './course';
import type { Nozzle } from './ships';

let plumeMap: THREE.CanvasTexture | undefined;

/** Bright at the nozzle, gone by the tip, soft at the edges. */
function plumeTexture(): THREE.CanvasTexture {
  if (plumeMap !== undefined) return plumeMap;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const along = ctx.createLinearGradient(0, 0, 0, 128);
  along.addColorStop(0, 'rgba(255,255,255,1)');
  along.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  along.addColorStop(0.6, 'rgba(255,255,255,0.2)');
  along.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 32, 128);
  plumeMap = new THREE.CanvasTexture(canvas);
  return plumeMap;
}

/** A cone with its mouth at the origin, running back along -x. */
function plumeGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(1, 0.12, 1, 14, 1, true);
  // Mouth (top) at x = 0, tip at x = -1; v runs 0 at the mouth to 1 at the tip.
  geometry.rotateZ(-Math.PI / 2);
  geometry.translate(-0.5, 0, 0);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setY(i, 1 - uv.getY(i));
  return geometry;
}

const PLUME = plumeGeometry();

/** One nozzle's exhaust: a hot core inside a coloured sheath. */
export class Plume {
  readonly group = new THREE.Group();
  private readonly core: THREE.Mesh;
  private readonly sheath: THREE.Mesh;
  private readonly sheathMaterial: THREE.MeshBasicMaterial;
  private readonly glow: THREE.Sprite;

  constructor(private readonly nozzle: Nozzle) {
    const base = {
      map: plumeTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    };
    this.sheathMaterial = new THREE.MeshBasicMaterial({ ...base, color: nozzle.tint ?? INK.cyan });
    this.sheath = new THREE.Mesh(PLUME, this.sheathMaterial);
    this.core = new THREE.Mesh(PLUME, new THREE.MeshBasicMaterial({ ...base, color: 0xffffff }));
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: puffTexture(),
        color: nozzle.tint ?? INK.cyan,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.group.position.copy(nozzle.position);
    this.group.add(this.sheath, this.core, this.glow);
    for (const mesh of [this.sheath, this.core]) mesh.frustumCulled = false;
  }

  /**
   * `power` is how hard this nozzle is burning, 0 to 1 and beyond for a boost;
   * `boost` turns it amber, which is the one colour change a player has to learn.
   */
  update(power: number, boost: boolean, time: number): void {
    const r = this.nozzle.radius;
    const flicker = 0.92 + 0.08 * Math.sin(time * 61 + this.nozzle.position.z * 9);
    const length = r * (1.2 + power * (this.nozzle.main ? 9 : 5)) * flicker;
    this.sheath.scale.set(length, r * 1.05, r * 1.05);
    this.core.scale.set(length * 0.55, r * 0.55, r * 0.55);
    const tint = boost ? INK.amber : (this.nozzle.tint ?? INK.cyan);
    this.sheathMaterial.color.setHex(tint);
    this.sheathMaterial.opacity = Math.min(1, 0.25 + power * 0.8);
    (this.core.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.2 + power);
    const glow = this.glow.material;
    glow.color.setHex(tint);
    glow.opacity = Math.min(1, 0.15 + power * 0.5);
    this.glow.scale.setScalar(r * (3 + power * 4));
  }

  dispose(): void {
    this.sheathMaterial.dispose();
    (this.core.material as THREE.Material).dispose();
    this.glow.material.dispose();
  }
}

/** The wake: where the ship has just been, as a ribbon that fades behind it. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private readonly positions: Float32Array;
  private readonly alphas: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();

  constructor(
    private readonly length: number,
    colour: number,
  ) {
    this.positions = new Float32Array(length * 2 * 3);
    this.alphas = new Float32Array(length * 2);
    const indices: number[] = [];
    for (let i = 0; i + 1 < length; i += 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    const sides = new Float32Array(length * 2);
    for (let i = 0; i < length; i += 1) {
      sides[i * 2] = 1;
      sides[i * 2 + 1] = -1;
    }
    this.geometry.setAttribute('aSide', new THREE.BufferAttribute(sides, 1));
    this.geometry.setIndex(indices);
    const material = new THREE.ShaderMaterial({
      uniforms: { uColour: { value: new THREE.Color(colour) } },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aSide;
        varying float vAlpha;
        varying float vSide;
        void main() {
          vAlpha = aAlpha;
          vSide = aSide;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColour;
        varying float vAlpha;
        varying float vSide;
        void main() {
          // Soft across its width: a wake, not a strip of tape.
          float soft = 1.0 - abs(vSide);
          gl_FragColor = vec4(uColour * vAlpha * soft * soft * 1.6, 1.0);
          // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /** `points` oldest first; `left` is each point's left, so the ribbon has width. */
  set(points: readonly THREE.Vector3[], lefts: readonly THREE.Vector3[], width: number, strength: number): void {
    const n = this.length;
    const have = points.length;
    for (let i = 0; i < n; i += 1) {
      const at = Math.min(have - 1, Math.max(0, have - n + i));
      const p = points[at];
      const l = lefts[at];
      if (p === undefined || l === undefined) continue;
      const t = i / (n - 1);
      const half = width * (0.25 + 0.75 * t);
      this.positions.set([p.x + l.x * half, p.y + l.y * half, p.z + l.z * half], i * 6);
      this.positions.set([p.x - l.x * half, p.y - l.y * half, p.z - l.z * half], i * 6 + 3);
      const alpha = t * t * strength;
      this.alphas[i * 2] = alpha;
      this.alphas[i * 2 + 1] = alpha;
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** A pool of sparks. One draw call for every spark in the race. */
export class Sparks {
  readonly points: THREE.Points;
  private readonly count = 700;
  private readonly position: Float32Array;
  private readonly velocity: Float32Array;
  private readonly colour: Float32Array;
  private readonly life: Float32Array;
  private readonly span: Float32Array;
  private next = 0;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    this.position = new Float32Array(this.count * 3);
    this.velocity = new Float32Array(this.count * 3);
    this.colour = new Float32Array(this.count * 4);
    this.life = new Float32Array(this.count);
    this.span = new Float32Array(this.count).fill(1);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3));
    this.geometry.setAttribute('aColour', new THREE.BufferAttribute(this.colour, 4));
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPixel: { value: 1 }, uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColour;
        uniform float uPixel;
        uniform float uScale;
        varying vec4 vColour;
        void main() {
          vColour = aColour;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(uScale * 0.16 * aColour.a / max(1.0, -mv.z), 1.0, 14.0) * uPixel;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec4 vColour;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = 1.0 - smoothstep(0.0, 0.5, d);
          gl_FragColor = vec4(vColour.rgb * a * vColour.a * 2.0, 1.0);
          // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  emit(at: THREE.Vector3, velocity: THREE.Vector3, spread: number, colour: number, life: number, count = 1): void {
    const c = new THREE.Color(colour);
    for (let n = 0; n < count; n += 1) {
      const i = this.next;
      this.next = (this.next + 1) % this.count;
      this.position.set([at.x, at.y, at.z], i * 3);
      this.velocity.set(
        [
          velocity.x + (Math.random() - 0.5) * spread,
          velocity.y + (Math.random() - 0.5) * spread,
          velocity.z + (Math.random() - 0.5) * spread,
        ],
        i * 3,
      );
      this.colour.set([c.r, c.g, c.b, 1], i * 4);
      this.life[i] = life * (0.6 + Math.random() * 0.6);
      this.span[i] = this.life[i] as number;
    }
  }

  update(seconds: number, pixelRatio: number, viewHeight: number): void {
    for (let i = 0; i < this.count; i += 1) {
      const life = this.life[i] as number;
      if (life <= 0) {
        this.colour[i * 4 + 3] = 0;
        continue;
      }
      const left = life - seconds;
      this.life[i] = left;
      for (let k = 0; k < 3; k += 1) {
        this.position[i * 3 + k] =
          (this.position[i * 3 + k] as number) + (this.velocity[i * 3 + k] as number) * seconds;
        this.velocity[i * 3 + k] = (this.velocity[i * 3 + k] as number) * (1 - Math.min(1, seconds * 1.5));
      }
      this.colour[i * 4 + 3] = Math.max(0, left / (this.span[i] as number));
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aColour') as THREE.BufferAttribute).needsUpdate = true;
    (this.material.uniforms.uPixel as { value: number }).value = pixelRatio;
    (this.material.uniforms.uScale as { value: number }).value = viewHeight;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

const SHIELD_VERTEX = /* glsl */ `
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec3 vObject;
  void main() {
    vObject = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormalV = normalize(normalMatrix * normal);
    vViewV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const SHIELD_FRAGMENT = /* glsl */ `
  uniform vec3 uColour;
  uniform float uLevel;
  uniform float uFlash;
  uniform float uTime;
  varying vec3 vNormalV;
  varying vec3 vViewV;
  varying vec3 vObject;

  // Distance to the nearest edge of a hexagonal tiling.
  float hex(vec2 p) {
    p.x *= 1.1547;
    p.y += mod(floor(p.x), 2.0) * 0.5;
    p = abs(fract(p) - 0.5);
    return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
  }

  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vNormalV), normalize(vViewV))), 4.0);
    vec3 n = normalize(vObject);
    vec2 uv = vec2(atan(n.z, n.x) * 2.2, n.y * 3.4);
    float cell = 1.0 - smoothstep(0.0, 0.09, hex(uv * 2.0));
    float sweep = 0.5 + 0.5 * sin(n.x * 5.0 - uTime * 2.0);
    // Holding, it is an outline and a whisper of cells; it is only a wall when hit.
    float a = rim * (0.02 + 0.13 * uLevel) + cell * (0.006 * uLevel + 0.5 * uFlash) * (0.5 + sweep);
    a += uFlash * (0.2 + rim * 0.9);
    gl_FragColor = vec4(mix(uColour, vec3(1.0), uFlash * 0.6) * a, 1.0);
    // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** A shield, as a shell round the ship. Faint while it holds, bright when hit. */
export class ShieldShell {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(radius: number, colour: number) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: SHIELD_VERTEX,
      fragmentShader: SHIELD_FRAGMENT,
      uniforms: {
        uColour: { value: new THREE.Color(colour) },
        uLevel: { value: 1 },
        uFlash: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 3), this.material);
    this.mesh.scale.set(1.18, 0.6, 1);
    this.mesh.renderOrder = 5;
  }

  /** `level` is what is left of the shield, 0 to 1; `flash` is a hit landing. */
  update(level: number, flash: number, time: number): void {
    this.mesh.visible = level > 0.01 || flash > 0.01;
    (this.material.uniforms.uLevel as { value: number }).value = level;
    (this.material.uniforms.uFlash as { value: number }).value = flash;
    (this.material.uniforms.uTime as { value: number }).value = time;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/** Dust the camera flies through, drawn as streaks: what speed looks like in a vacuum. */
export class Streaks {
  readonly lines: THREE.LineSegments;
  private readonly count = 260;
  private readonly seeds: Float32Array;
  private readonly positions: Float32Array;
  private readonly colours: Float32Array;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly last = new THREE.Vector3();
  private primed = false;

  constructor() {
    this.seeds = new Float32Array(this.count * 3);
    for (let i = 0; i < this.seeds.length; i += 1) this.seeds[i] = Math.random();
    this.positions = new Float32Array(this.count * 6);
    this.colours = new Float32Array(this.count * 6);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colours, 3));
    const material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.lines = new THREE.LineSegments(this.geometry, material);
    this.lines.frustumCulled = false;
  }

  update(camera: THREE.Camera, seconds: number): void {
    const box = 90;
    const eye = camera.position;
    const moved = this.primed ? eye.clone().sub(this.last) : new THREE.Vector3();
    this.primed = true;
    this.last.copy(eye);
    // A cut moves the camera a long way in one frame; that is not speed.
    if (moved.length() > 40) moved.set(0, 0, 0);
    const speed = moved.length() / Math.max(1e-3, seconds);
    const stretch = Math.min(1.6, speed / 90) * 0.06;
    const glow = Math.min(1, speed / 70) * 0.5;
    for (let i = 0; i < this.count; i += 1) {
      // Each mote lives in a box that tiles space, so there are always some near.
      const wrap = (seed: number, at: number): number =>
        at + (((seed * box - at) % box) + box) % box - box / 2;
      const x = wrap(this.seeds[i * 3] as number, eye.x);
      const y = wrap(this.seeds[i * 3 + 1] as number, eye.y);
      const z = wrap(this.seeds[i * 3 + 2] as number, eye.z);
      const tail = moved.clone().multiplyScalar(-stretch / Math.max(1e-3, seconds) + 0);
      this.positions.set([x, y, z, x + tail.x, y + tail.y, z + tail.z], i * 6);
      this.colours.set([glow * 0.6, glow * 0.9, glow, 0, 0, 0], i * 6);
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}

/**
 * What is pulling at a gravity well, made to be looked down on from the height
 * a whole circuit is seen from: a hole, a bright edge to it, and a disc of
 * arms winding in, in the colour the well's sign is written in. The arms are
 * the point — a plain ring turning looks like a ring standing still.
 */
function wellMesh(tint: number): THREE.Group {
  const group = new THREE.Group();
  const colour = new THREE.Color(tint);
  const hole = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  // A ring whose outer edge is wound on round the inner one, lit at the inside and dark at the outside.
  // It starts a little out from the hole: looked down on at a slant, a disc that
  // touched it would cross the near half of it, and the hole would not be black.
  const [inner, outer, wound, arms, steps] = [4.4, 11, 1.5, 3, 72];
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const arm = (0.5 + 0.5 * Math.sin(angle * arms)) ** 2;
    positions.push(Math.cos(angle) * inner, Math.sin(angle) * inner, 0);
    positions.push(Math.cos(angle - wound) * outer, Math.sin(angle - wound) * outer, 0);
    // A little over its own colour along an arm and no more: light enough to
    // be seen over a lit planet, not so much that the glow pass fills the hole.
    const lit = 0.3 + 0.9 * arm;
    colours.push(colour.r * lit, colour.g * lit, colour.b * lit, 0, 0, 0);
    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  const disc = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  disc.rotation.x = -Math.PI / 2 + 0.12;
  disc.name = 'spin';
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(3.45, 0.22, 8, 40),
    // No brighter than white: an edge that glows fills the hole it is the edge of.
    new THREE.MeshBasicMaterial({ color: colour.clone().lerp(new THREE.Color(0xffffff), 0.55) }),
  );
  rim.name = 'face';
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: puffTexture(),
      color: tint,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  glow.scale.setScalar(30);
  group.add(glow, disc, hole, rim);
  return group;
}

/**
 * Something on the road or beside it: a mine that pulses, the classic game's
 * hole with a disc round it, or what stands at a gravity well (`tint` is its
 * colour).
 */
export function fixtureMesh(kind: 'mine' | 'black-hole' | 'well', own: boolean, tint = 0xb07cff): THREE.Group {
  if (kind === 'well') return wellMesh(tint);
  const group = new THREE.Group();
  if (kind === 'mine') {
    const colour = own ? INK.cyan : 0xff4a5a;
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.5, metalness: 0.8, flatShading: true }),
    );
    const spikes = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.1, 0),
      new THREE.MeshBasicMaterial({ color: colour, wireframe: true }),
    );
    spikes.name = 'pulse';
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: puffTexture(),
        color: colour,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.scale.setScalar(13);
    // How far it reaches, as a ring on the road: you can see your line go through it or past.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(18.4, 19.4, 48),
      new THREE.MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -2.4;
    group.add(core, spikes, glow, ring);
  } else {
    const hole = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x000000 }),
    );
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 9.5, 48),
      new THREE.MeshBasicMaterial({
        color: 0xb07cff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    disc.rotation.x = -Math.PI / 2 + 0.25;
    disc.name = 'spin';
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.16, 8, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
    );
    rim.name = 'face';
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: puffTexture(),
        color: 0x7a4cff,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.scale.setScalar(34);
    group.add(glow, disc, hole, rim);
  }
  return group;
}

/**
 * A shot between two ships. A laser is a bar of light from one to the other
 * for as long as it burns; a missile is a bright head that travels, with a
 * tail behind it.
 */
export class Shot {
  readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private readonly head: THREE.Sprite;

  constructor() {
    const geometry = new THREE.CylinderGeometry(0.12, 0.12, 1, 6, 1, true);
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, 0, 0.5);
    this.beam = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: 0xffe08a,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.head = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: puffTexture(),
        color: 0xffe08a,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.beam.frustumCulled = false;
    this.group.add(this.beam, this.head);
    this.group.visible = false;
  }

  /**
   * `age` runs 0 at the trigger to 1 when it lands. A beam joins the two
   * ships for as long as it holds; a missile is a head that travels. `scale`
   * is how much bigger than life the ships are drawn: a shot between two
   * ships drawn five times their size is drawn five times its own, or it is a
   * hair between two boards.
   */
  update(from: THREE.Vector3, to: THREE.Vector3, age: number, beam: boolean, colour: number, scale = 1): void {
    this.group.visible = true;
    const head = beam ? to.clone() : from.clone().lerp(to, Math.min(1, age));
    if (!beam) head.y += Math.sin(Math.min(1, age) * Math.PI) * 2.2 * scale;
    const tailAt = beam ? from.clone() : from.clone().lerp(to, Math.max(0, age - 0.34));
    this.beam.position.copy(tailAt);
    this.beam.lookAt(head);
    const length = tailAt.distanceTo(head);
    const thick = (beam ? 2.4 : 1.7) * scale;
    this.beam.scale.set(thick, thick, Math.max(0.01, length));
    const material = this.beam.material as THREE.MeshBasicMaterial;
    material.color.setHex(colour);
    material.opacity = beam ? 0.6 + 0.3 * Math.sin(age * 40) : 0.75;
    this.head.position.copy(head);
    this.head.material.color.setHex(colour);
    this.head.scale.setScalar((beam ? 3.4 : 5.5) * scale);
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    this.beam.geometry.dispose();
    (this.beam.material as THREE.Material).dispose();
    this.head.material.dispose();
  }
}

/** How a mark is drawn inside its square: a ring between two radii, cut into dashes or not, turning or not. */
export interface MarkShape {
  /** Where the ring starts and ends, as shares of the mark's radius. From 0 it is a soft disc. */
  readonly inner: number;
  readonly outer: number;
  /** How many dashes the ring is cut into; none if left out. */
  readonly dashes?: number;
  /** How fast the dashes go round, turns a second. */
  readonly spin?: number;
}

const MARK_MOST = 224;

/**
 * Every ring and flash in the race, in one draw call.
 *
 * A ring on the road under a ship says what the ship is in — a surge, a
 * slingshot, a slowing, the moment after a wreck when nothing can touch it. A
 * ring that grows from a wreck is the wreck. A flash at a muzzle and a ring at
 * the far end are a shot leaving and landing. They are all the same thing to
 * a graphics card: a square with a ring drawn in it, lying on the road or
 * turned to the camera, in a colour. So they are one instanced mesh, filled
 * again every frame from what the film says is happening at that instant —
 * nothing here remembers anything, which is why a film can be paused, skipped
 * and run backwards under it.
 */
export class Marks {
  readonly mesh: THREE.InstancedMesh;
  private readonly colour: THREE.InstancedBufferAttribute;
  private readonly shape: THREE.InstancedBufferAttribute;
  private readonly material: THREE.ShaderMaterial;
  private readonly matrix = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly painted: boolean;
  private count = 0;

  /**
   * `painted` marks are laid over what is under them, like paint; the others
   * are light and add to it. A flash is light. A ring that has to stay a
   * team's colour on a road that is itself lit is paint: light on light goes
   * white, whatever colour either was.
   */
  constructor(painted = false) {
    const geometry = new THREE.PlaneGeometry(2, 2);
    geometry.rotateX(-Math.PI / 2);
    this.colour = new THREE.InstancedBufferAttribute(new Float32Array(MARK_MOST * 4), 4);
    this.shape = new THREE.InstancedBufferAttribute(new Float32Array(MARK_MOST * 4), 4);
    this.colour.setUsage(THREE.DynamicDrawUsage);
    this.shape.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aColour', this.colour);
    geometry.setAttribute('aShape', this.shape);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColour;
        attribute vec4 aShape;
        varying vec2 vAt;
        varying vec3 vColour;
        varying vec4 vShape;
        void main() {
          vAt = position.xz;
          vColour = aColour.rgb;
          vShape = aShape;
          vec4 mv;
          if (aColour.a > 0.5) {
            // Turned to the camera: the middle is placed, and the corners are laid out on the screen.
            mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            mv.xy += position.xz * length(instanceMatrix[0].xyz);
          } else {
            mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          }
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vAt;
        varying vec3 vColour;
        varying vec4 vShape;
        void main() {
          float r = length(vAt);
          float edge = 0.035;
          float a;
          if (vShape.x <= 0.0) {
            a = 1.0 - smoothstep(0.0, vShape.y, r);
            a *= a;
          } else {
            a = smoothstep(vShape.x - edge, vShape.x, r) * (1.0 - smoothstep(vShape.y, vShape.y + edge, r));
          }
          if (vShape.z > 0.5) {
            float turn = atan(vAt.y, vAt.x) / 6.2831853 + uTime * vShape.w;
            a *= smoothstep(0.2, 0.27, abs(fract(turn * vShape.z) - 0.5));
          }
          gl_FragColor = ${painted ? 'vec4(vColour, min(1.0, a * vShape.w))' : 'vec4(vColour * a, 1.0)'};
          // Graded here when the frame goes straight to the screen; left alone when a composer will grade it.
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: painted ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.painted = painted;
    this.mesh = new THREE.InstancedMesh(geometry, this.material, MARK_MOST);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Start a frame: everything drawn last frame is forgotten. */
  begin(): void {
    this.count = 0;
  }

  private put(at: THREE.Vector3, radius: number, colour: number, strength: number, shape: MarkShape, facing: boolean): void {
    if (this.count >= MARK_MOST || strength <= 0.004 || radius <= 0) return;
    const i = this.count;
    this.count += 1;
    this.matrix.makeScale(radius, radius, radius).setPosition(at);
    this.mesh.setMatrixAt(i, this.matrix);
    // Light is brighter the stronger it is; paint is the colour it is, and only more or less solid.
    this.tint.setHex(colour).multiplyScalar(this.painted ? 1 : strength);
    this.colour.setXYZW(i, this.tint.r, this.tint.g, this.tint.b, facing ? 1 : 0);
    this.shape.setXYZW(i, shape.inner, shape.outer, this.painted ? 0 : (shape.dashes ?? 0), this.painted ? strength : (shape.spin ?? 0));
  }

  /** A mark lying flat, on the road. */
  ground(at: THREE.Vector3, radius: number, colour: number, strength: number, shape: MarkShape): void {
    this.put(at, radius, colour, strength, shape, false);
  }

  /** A mark turned to the camera: a flash, a puff of smoke, a sphere seen as its outline. */
  face(at: THREE.Vector3, radius: number, colour: number, strength: number, shape: MarkShape): void {
    this.put(at, radius, colour, strength, shape, true);
  }

  /** End a frame: what was put is what is drawn. */
  end(time: number): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    (this.material.uniforms.uTime as { value: number }).value = time;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.colour.needsUpdate = true;
    this.shape.needsUpdate = true;
  }

  get drawn(): number {
    return this.count;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

const CHUNK_MOST = 60;
/** How many pieces come off one wreck. */
export const CHUNKS_EACH = 10;

/**
 * What comes off a wreck: a handful of pieces of hull thrown out and
 * tumbling, hot at first. One mesh for every wreck in the race, placed from
 * how long ago each wreck was — so, like the marks, it can be paused and
 * skipped under.
 */
export class Chunks {
  readonly mesh: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly size = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private count = 0;

  constructor() {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.5, flatShading: true });
    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), material, CHUNK_MOST);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  begin(): void {
    this.count = 0;
  }

  /**
   * The pieces of one wreck. `age` is 0 at the wreck to 1 when the last piece
   * is gone; `seed` makes each ship's pieces its own; `colour` is the hull's.
   */
  burst(origin: THREE.Vector3, age: number, seed: number, colour: number, scale: number): void {
    const out = 1 - Math.exp(-3.2 * age);
    for (let k = 0; k < CHUNKS_EACH && this.count < CHUNK_MOST; k += 1) {
      // A cheap hash to a direction: the same pieces go the same way every time the film is here.
      const h = Math.sin((seed + 1) * 12.9898 + k * 78.233) * 43758.5453;
      const a = (h - Math.floor(h)) * Math.PI * 2;
      const g = Math.sin((seed + 1) * 4.123 + k * 9.731) * 0.5 + 0.5;
      const reach = (5 + g * 7) * scale * out;
      this.at.set(origin.x + Math.cos(a) * reach, origin.y + (0.6 + g * 2.4) * scale * Math.sin(age * Math.PI), origin.z + Math.sin(a) * reach);
      this.axis.set(Math.cos(a * 3), g - 0.5, Math.sin(a * 2)).normalize();
      this.turn.setFromAxisAngle(this.axis, age * (6 + g * 10));
      const big = (0.28 + g * 0.42) * scale * (1 - age * 0.75);
      this.size.set(big, big * 0.5, big * 0.8);
      this.matrix.compose(this.at, this.turn, this.size);
      this.mesh.setMatrixAt(this.count, this.matrix);
      // Hot off the hull, soot by the time it stops.
      const hot = Math.max(0, 1 - age * 2.4);
      this.tint.setHex(colour).multiplyScalar(0.35 * (1 - hot)).add(new THREE.Color(0xff7a2a).multiplyScalar(hot * 2.2));
      this.mesh.setColorAt(this.count, this.tint);
      this.count += 1;
    }
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor !== null) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
