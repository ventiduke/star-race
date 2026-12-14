// The parts bin every model in the 3D view is built from.
//
// Nothing here is loaded: every hull, gate and nozzle is generated, because a
// page that has to fetch forty megabytes of meshes before the first frame is
// not a page anybody opens twice on a phone. The style guide asks for
// hard-surface machines, and hard surfaces are what a few lofted sections and
// chamfered boxes are good at.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The palette, from the style guide. One place, so a ship and a gate agree. */
export const INK = {
  space: 0x06090f,
  carbon: 0x1c2026,
  gunmetal: 0x3a414a,
  ceramic: 0xe6e9ed,
  cyan: 0x38d9ff,
  cobalt: 0x1e88e5,
  orange: 0xe66a1f,
  crimson: 0xd7263d,
  amber: 0xf5a623,
  violet: 0x9b6bff,
  green: 0x6ee7a8,
} as const;

/** Ceramic as a hull wears it: white to the eye, and under the glow's threshold when lit. */
const CERAMIC_LIT = 0xc6cad0;

export type MatKey =
  | 'carbon'
  | 'gunmetal'
  | 'ceramic'
  | 'titanium'
  | 'glass'
  | 'primary'
  | 'accent'
  | 'dark'
  | 'glowCyan'
  | 'glowAmber'
  | 'glowViolet'
  | 'glowGreen'
  | 'glowRed'
  | 'hazard';

let weave: THREE.CanvasTexture | undefined;

/** A carbon weave, as a bump: the one texture a dark hull needs to catch light. */
function weaveTexture(): THREE.CanvasTexture {
  if (weave !== undefined) return weave;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const over = (x / cell + y / cell) % 2 === 0;
      const grad = over
        ? ctx.createLinearGradient(x, y, x + cell, y)
        : ctx.createLinearGradient(x, y, x, y + cell);
      grad.addColorStop(0, '#5a5a5a');
      grad.addColorStop(0.5, '#b0b0b0');
      grad.addColorStop(1, '#5a5a5a');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  weave = new THREE.CanvasTexture(canvas);
  weave.wrapS = THREE.RepeatWrapping;
  weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(6, 6);
  return weave;
}

/** The materials one ship is painted in. Two colours are the team's own. */
export function shipMaterials(
  primary: number,
  accent: number,
): Record<MatKey, THREE.Material> {
  const glow = (colour: number, strength = 2.6): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: colour,
      emissiveIntensity: strength,
      roughness: 0.4,
    });
  return {
    carbon: new THREE.MeshStandardMaterial({
      color: INK.carbon,
      roughness: 0.48,
      metalness: 0.55,
      bumpMap: weaveTexture(),
      bumpScale: 0.6,
    }),
    gunmetal: new THREE.MeshStandardMaterial({
      color: INK.gunmetal,
      roughness: 0.42,
      metalness: 0.85,
    }),
    // A step down from the palette's white: in full sun the palette's own
    // is brighter than anything that is meant to glow.
    ceramic: new THREE.MeshStandardMaterial({
      color: CERAMIC_LIT,
      roughness: 0.62,
      metalness: 0.08,
    }),
    titanium: new THREE.MeshStandardMaterial({
      color: 0x9aa0a8,
      roughness: 0.28,
      metalness: 1,
    }),
    glass: new THREE.MeshStandardMaterial({
      color: 0x0a1626,
      roughness: 0.06,
      metalness: 0.9,
      emissive: 0x0b2a44,
      emissiveIntensity: 0.5,
    }),
    primary: new THREE.MeshStandardMaterial({
      color: primary,
      roughness: 0.5,
      metalness: 0.35,
    }),
    accent: new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.45,
      metalness: 0.3,
      emissive: accent,
      emissiveIntensity: 0.12,
    }),
    dark: new THREE.MeshStandardMaterial({
      color: 0x0d1014,
      roughness: 0.8,
      metalness: 0.4,
    }),
    glowCyan: glow(INK.cyan),
    glowAmber: glow(INK.amber),
    glowViolet: glow(INK.violet),
    glowGreen: glow(INK.green),
    glowRed: glow(0xff4a3a),
    hazard: new THREE.MeshStandardMaterial({
      color: 0xf2c230,
      roughness: 0.6,
      metalness: 0.2,
    }),
  };
}

/**
 * Collects geometry by material and bakes it into one mesh each, so a ship of
 * sixty parts is half a dozen draw calls rather than sixty.
 */
export class Kit {
  private readonly bins = new Map<MatKey, THREE.BufferGeometry[]>();
  private readonly stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Everything added inside `body` is placed relative to this transform. */
  at(
    position: readonly [number, number, number],
    body: () => void,
    rotation: readonly [number, number, number] = [0, 0, 0],
    scale: number | readonly [number, number, number] = 1,
  ): void {
    const s = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale;
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...s),
    );
    const top = this.stack[this.stack.length - 1] as THREE.Matrix4;
    this.stack.push(top.clone().multiply(local));
    body();
    this.stack.pop();
  }

  add(
    geometry: THREE.BufferGeometry,
    material: MatKey,
    position: readonly [number, number, number] = [0, 0, 0],
    rotation: readonly [number, number, number] = [0, 0, 0],
    scale: number | readonly [number, number, number] = 1,
  ): void {
    const s = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale;
    const local = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...s),
    );
    const top = this.stack[this.stack.length - 1] as THREE.Matrix4;
    // Non-indexed and stripped to what every part has, or merging refuses.
    const flat = geometry.index === null ? geometry.clone() : geometry.toNonIndexed();
    for (const name of Object.keys(flat.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv')
        flat.deleteAttribute(name);
    }
    if (flat.getAttribute('uv') === undefined) {
      const count = flat.getAttribute('position').count;
      flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    flat.applyMatrix4(top.clone().multiply(local));
    const bin = this.bins.get(material) ?? [];
    bin.push(flat);
    this.bins.set(material, bin);
  }

  /** Bake it. The kit is spent afterwards. */
  finish(materials: Record<MatKey, THREE.Material>): THREE.Group {
    const group = new THREE.Group();
    for (const [key, parts] of this.bins) {
      const merged = mergeGeometries(parts, false);
      if (merged === null) continue;
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.name = key;
      group.add(mesh);
      for (const part of parts) part.dispose();
    }
    this.bins.clear();
    return group;
  }
}

/** One cross-section of a lofted body, at a station along its length. */
export interface Station {
  /** Where along the body's own long axis (+x is forward). */
  readonly x: number;
  /** Half-width (z) and half-height (y) of the section. */
  readonly w: number;
  readonly h: number;
  /** Lifts the whole section, so a spine can rise toward a canopy. */
  readonly y?: number;
  /** How flat the underside is, 0 round to 1 flat. */
  readonly belly?: number;
}

/**
 * A body lofted through cross-sections. Each section is an n-gon; with eight
 * sides and flat shading it is a chamfered hull, with sixteen and smooth
 * normals it is a nacelle.
 */
export function loft(
  stations: readonly Station[],
  sides = 8,
  smooth = false,
): THREE.BufferGeometry {
  const ring = (s: Station): THREE.Vector3[] => {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < sides; i += 1) {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      let y = Math.sin(a) * s.h;
      if (y < 0) y *= 1 - (s.belly ?? 0) * 0.55;
      points.push(new THREE.Vector3(s.x, y + (s.y ?? 0), Math.cos(a) * s.w));
    }
    return points;
  };
  const rings = stations.map(ring);
  const positions: number[] = [];
  const push = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let r = 0; r + 1 < rings.length; r += 1) {
    const here = rings[r] as THREE.Vector3[];
    const next = rings[r + 1] as THREE.Vector3[];
    for (let i = 0; i < sides; i += 1) {
      const j = (i + 1) % sides;
      const a = here[i] as THREE.Vector3;
      const b = here[j] as THREE.Vector3;
      const c = next[i] as THREE.Vector3;
      const d = next[j] as THREE.Vector3;
      push(a, b, c);
      push(b, d, c);
    }
  }
  // Caps, fanned from the middle of each end.
  const cap = (points: THREE.Vector3[], flip: boolean): void => {
    const mid = points
      .reduce((sum, p) => sum.add(p), new THREE.Vector3())
      .multiplyScalar(1 / points.length);
    for (let i = 0; i < sides; i += 1) {
      const a = points[i] as THREE.Vector3;
      const b = points[(i + 1) % sides] as THREE.Vector3;
      if (flip) push(mid, a, b);
      else push(mid, b, a);
    }
  };
  cap(rings[0] as THREE.Vector3[], false);
  cap(rings[rings.length - 1] as THREE.Vector3[], true);

  let geometry: THREE.BufferGeometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (smooth) {
    // Welding by position is what turns facets into a curve.
    geometry = mergeVerticesByPosition(geometry);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function mergeVerticesByPosition(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position');
  const seen = new Map<string, number>();
  const unique: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
    let at = seen.get(key);
    if (at === undefined) {
      at = unique.length / 3;
      unique.push(x, y, z);
      seen.set(key, at);
    }
    index.push(at);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(unique, 3));
  out.setIndex(index);
  return out;
}

/**
 * A flat plate cut to a planform and given a little thickness: wings, fins,
 * stabilisers. Points are (x, z) pairs; the plate lies in the xz plane.
 */
export function plate(
  outline: readonly (readonly [number, number])[],
  thickness: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  outline.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.3,
    bevelSize: thickness * 0.3,
    bevelSegments: 1,
  });
  // Extruded along +z out of the xy plane; lay it down so it lies in xz.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, thickness / 2, 0);
  return geometry;
}

export const box = (x: number, y: number, z: number): THREE.BufferGeometry =>
  new THREE.BoxGeometry(x, y, z);

/** A cylinder lying along x, which is how every engine on a ship wants it. */
export function tube(
  radiusFront: number,
  radiusBack: number,
  length: number,
  sides = 14,
  open = false,
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(
    radiusFront,
    radiusBack,
    length,
    sides,
    1,
    open,
  );
  geometry.rotateZ(-Math.PI / 2);
  return geometry;
}

/** A regular polygon ring of struts, in the yz plane: gates and thruster rings. */
export function polygonRing(
  kit: Kit,
  material: MatKey,
  radius: number,
  sides: number,
  thickness: number,
  depth: number,
  spin = 0,
): void {
  const side = 2 * radius * Math.tan(Math.PI / sides);
  for (let i = 0; i < sides; i += 1) {
    const a = spin + (i / sides) * Math.PI * 2;
    kit.add(
      box(depth, thickness, side + thickness * 0.5),
      material,
      [0, Math.cos(a) * radius, Math.sin(a) * radius],
      [a, 0, 0],
    );
  }
}

/** Text drawn to a texture: liveries, numbers, signage. */
export function textTexture(
  text: string,
  options: {
    colour?: string;
    background?: string;
    font?: string;
    width?: number;
    height?: number;
    italic?: boolean;
  } = {},
): THREE.CanvasTexture {
  const width = options.width ?? 256;
  const height = options.height ?? 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  if (options.background !== undefined) {
    ctx.fillStyle = options.background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = options.colour ?? '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = height * 0.78;
  const family = options.font ?? '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  const style = options.italic === false ? '' : 'italic ';
  ctx.font = `${style}800 ${size}px ${family}`;
  const wide = ctx.measureText(text).width;
  if (wide > width * 0.92) {
    size *= (width * 0.92) / wide;
    ctx.font = `${style}800 ${size}px ${family}`;
  }
  ctx.fillText(text, width / 2, height / 2 + size * 0.04);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A decal: a small textured plate sat just proud of a surface. */
export function decal(
  texture: THREE.Texture,
  width: number,
  height: number,
  emissive = 0,
): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    roughness: 0.5,
    metalness: 0.1,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: emissive,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

/** A seeded stream for scenery. The simulation has its own; this is paint. */
export function scatter(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

export function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
