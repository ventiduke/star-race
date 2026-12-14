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

/** Something on the road: a mine that pulses, or a hole with a disc round it. */
export function fixtureMesh(kind: 'mine' | 'black-hole', own: boolean): THREE.Group {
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

/** A shot between two ships: a streak with a bright head. */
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
   * `age` runs 0 at the trigger to 1 when it lands. A beam (tractor) joins the
   * two ships for as long as it holds; a missile is a head that travels.
   */
  update(from: THREE.Vector3, to: THREE.Vector3, age: number, beam: boolean, colour: number): void {
    this.group.visible = true;
    const head = beam ? to.clone() : from.clone().lerp(to, Math.min(1, age));
    if (!beam) head.y += Math.sin(Math.min(1, age) * Math.PI) * 2.2;
    const tailAt = beam ? from.clone() : from.clone().lerp(to, Math.max(0, age - 0.28));
    this.beam.position.copy(tailAt);
    this.beam.lookAt(head);
    const length = tailAt.distanceTo(head);
    this.beam.scale.set(beam ? 2.2 : 1.4, beam ? 2.2 : 1.4, Math.max(0.01, length));
    const material = this.beam.material as THREE.MeshBasicMaterial;
    material.color.setHex(colour);
    material.opacity = beam ? 0.55 + 0.25 * Math.sin(age * 40) : 0.9;
    this.head.position.copy(head);
    this.head.material.color.setHex(colour);
    this.head.scale.setScalar(beam ? 3 : 4.5);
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
